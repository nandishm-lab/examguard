import os
import urllib.request
import cv2
import numpy as np

# Try importing MediaPipe (supports both legacy solutions API and modern Tasks API)
try:
    import mediapipe as mp
    HAS_MEDIAPIPE = True
except ImportError:
    mp = None
    HAS_MEDIAPIPE = False


MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/"
    "face_landmarker/face_landmarker/float16/1/face_landmarker.task"
)
MODEL_DIR = os.path.join(os.path.dirname(__file__), "models")
MODEL_PATH = os.path.join(MODEL_DIR, "face_landmarker.task")

# 3D canonical face points aligned to OpenCV camera axes (+X right, +Y down, +Z away from camera)
MODEL_POINTS_3D = np.array(
    [
        (0.0, 0.0, 0.0),          # Nose tip (1)
        (0.0, 63.6, 12.5),        # Chin (152)
        (-43.3, -32.7, 26.0),     # Left-side eye outer corner in image (33)
        (43.3, -32.7, 26.0),      # Right-side eye outer corner in image (263)
        (-28.9, 28.9, 24.1),      # Left-side mouth corner in image (61)
        (28.9, 28.9, 24.1),       # Right-side mouth corner in image (291)
    ],
    dtype=np.float64,
)

# Tuning thresholds (degrees for head pose, normalized ratio for iris gaze)
YAW_THRESHOLD = 32.0
PITCH_THRESHOLD = 28.0
GAZE_MIN_RATIO = 0.22
GAZE_MAX_RATIO = 0.78
EMA_ALPHA = 0.45  # Smooths single-frame jitter without adding noticeable lag


class AIProctorEngine:
    def __init__(self):
        self.engine_name = "opencv_fallback"
        self.face_mesh = None
        self.face_landmarker = None
        self.smooth_yaw = 0.0
        self.smooth_pitch = 0.0
        self.haar_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )

        if HAS_MEDIAPIPE:
            if hasattr(mp, "solutions") and hasattr(mp.solutions, "face_mesh"):
                self.face_mesh = mp.solutions.face_mesh.FaceMesh(
                    static_image_mode=False,
                    max_num_faces=3,
                    refine_landmarks=True,
                    min_detection_confidence=0.5,
                    min_tracking_confidence=0.5,
                )
                self.engine_name = "mediapipe_face_mesh"
            else:
                self._init_tasks_landmarker()

        print(f"ExamGuard AI Engine initialized using: {self.engine_name}")

    def _init_tasks_landmarker(self):
        try:
            os.makedirs(MODEL_DIR, exist_ok=True)
            if not os.path.exists(MODEL_PATH):
                print("Downloading lightweight face_landmarker.task (~3.7 MB)...")
                urllib.request.urlretrieve(MODEL_URL, MODEL_PATH)

            base_options = mp.tasks.BaseOptions(model_asset_path=MODEL_PATH)
            options = mp.tasks.vision.FaceLandmarkerOptions(
                base_options=base_options,
                running_mode=mp.tasks.vision.RunningMode.IMAGE,
                num_faces=3,
                min_face_detection_confidence=0.5,
            )
            self.face_landmarker = mp.tasks.vision.FaceLandmarker.create_from_options(
                options
            )
            self.engine_name = "mediapipe_tasks_landmarker"
        except Exception as exc:
            print(f"MediaPipe Tasks init failed ({exc}); using OpenCV Haar fallback.")
            self.engine_name = "opencv_fallback"

    def _estimate_head_pose(self, landmarks, img_w, img_h):
        # Keep eye and mouth pairs ordered left-to-right even if a camera driver mirrors video
        left_eye, right_eye = 33, 263
        if landmarks[left_eye].x > landmarks[right_eye].x:
            left_eye, right_eye = right_eye, left_eye

        left_mouth, right_mouth = 61, 291
        if landmarks[left_mouth].x > landmarks[right_mouth].x:
            left_mouth, right_mouth = right_mouth, left_mouth

        indices = [1, 152, left_eye, right_eye, left_mouth, right_mouth]
        image_points = np.array(
            [(landmarks[idx].x * img_w, landmarks[idx].y * img_h) for idx in indices],
            dtype=np.float64,
        )

        focal_length = float(img_w)
        center = (img_w / 2.0, img_h / 2.0)
        camera_matrix = np.array(
            [
                [focal_length, 0, center[0]],
                [0, focal_length, center[1]],
                [0, 0, 1],
            ],
            dtype=np.float64,
        )
        dist_coeffs = np.zeros((4, 1), dtype=np.float64)

        # Anchor initial guess to an upright frontal face to prevent 180-degree flips
        init_rvec = np.zeros((3, 1), dtype=np.float64)
        init_tvec = np.array([[0.0], [0.0], [500.0]], dtype=np.float64)

        success, rot_vec, _ = cv2.solvePnP(
            MODEL_POINTS_3D,
            image_points,
            camera_matrix,
            dist_coeffs,
            rvec=init_rvec,
            tvec=init_tvec,
            useExtrinsicGuess=True,
            flags=cv2.SOLVEPNP_ITERATIVE,
        )
        if not success:
            return round(self.smooth_yaw, 1), round(self.smooth_pitch, 1)

        rot_mat, _ = cv2.Rodrigues(rot_vec)
        angles, _, _, _, _, _ = cv2.RQDecomp3x3(rot_mat)

        raw_pitch = float(angles[0])
        raw_yaw = float(angles[1])

        self.smooth_yaw = (EMA_ALPHA * raw_yaw) + ((1.0 - EMA_ALPHA) * self.smooth_yaw)
        self.smooth_pitch = (EMA_ALPHA * raw_pitch) + ((1.0 - EMA_ALPHA) * self.smooth_pitch)

        return round(self.smooth_yaw, 1), round(self.smooth_pitch, 1)

    def _estimate_gaze(self, landmarks):
        if len(landmarks) < 474:
            return "CENTER"

        l_outer = landmarks[33].x
        l_inner = landmarks[133].x
        l_iris = landmarks[468].x
        l_span = abs(l_inner - l_outer)

        r_inner = landmarks[362].x
        r_outer = landmarks[263].x
        r_iris = landmarks[473].x
        r_span = abs(r_outer - r_inner)

        if l_span < 1e-4 or r_span < 1e-4:
            return "CENTER"

        l_ratio = (l_iris - min(l_outer, l_inner)) / l_span
        r_ratio = (r_iris - min(r_inner, r_outer)) / r_span
        avg_ratio = (l_ratio + r_ratio) / 2.0

        if avg_ratio < GAZE_MIN_RATIO:
            return "LOOKING_RIGHT"
        if avg_ratio > GAZE_MAX_RATIO:
            return "LOOKING_LEFT"
        return "CENTER"

    def analyze_frame(self, bgr_frame):
        img_h, img_w = bgr_frame.shape[:2]

        if img_w > 640:
            scale = 640.0 / img_w
            bgr_frame = cv2.resize(bgr_frame, (640, int(img_h * scale)))
            img_h, img_w = bgr_frame.shape[:2]

        rgb_frame = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2RGB)
        faces_landmarks = []

        if self.face_mesh is not None:
            result = self.face_mesh.process(rgb_frame)
            if result.multi_face_landmarks:
                faces_landmarks = [fl.landmark for fl in result.multi_face_landmarks]
        elif self.face_landmarker is not None:
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
            result = self.face_landmarker.detect(mp_image)
            if result.face_landmarks:
                faces_landmarks = result.face_landmarks
        else:
            gray = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2GRAY)
            detected = self.haar_cascade.detectMultiScale(
                gray, scaleFactor=1.2, minNeighbors=5, minSize=(60, 60)
            )
            face_count = len(detected)
            violations = []
            if face_count == 0:
                violations.append("NO_FACE")
            elif face_count > 1:
                violations.append("MULTIPLE_FACES")
            return {
                "faceCount": face_count,
                "status": "WARNING" if violations else "OK",
                "violations": violations,
                "headPose": {"yaw": 0.0, "pitch": 0.0},
                "gaze": "CENTER",
                "engine": self.engine_name,
            }

        face_count = len(faces_landmarks)
        violations = []
        yaw, pitch = 0.0, 0.0
        gaze = "CENTER"

        if face_count == 0:
            self.smooth_yaw, self.smooth_pitch = 0.0, 0.0
            violations.append("NO_FACE")
        elif face_count > 1:
            violations.append("MULTIPLE_FACES")
        else:
            primary = faces_landmarks[0]
            yaw, pitch = self._estimate_head_pose(primary, img_w, img_h)
            gaze = self._estimate_gaze(primary)

            if yaw > YAW_THRESHOLD:
                violations.append("HEAD_TURNED_RIGHT")
            elif yaw < -YAW_THRESHOLD:
                violations.append("HEAD_TURNED_LEFT")

            if pitch > PITCH_THRESHOLD:
                violations.append("HEAD_LOOKING_DOWN")
            elif pitch < -PITCH_THRESHOLD:
                violations.append("HEAD_LOOKING_UP")

            if gaze != "CENTER" and not violations:
                violations.append(f"GAZE_{gaze}")

        return {
            "faceCount": face_count,
            "status": "WARNING" if violations else "OK",
            "violations": violations,
            "headPose": {"yaw": yaw, "pitch": pitch},
            "gaze": gaze,
            "engine": self.engine_name,
        }