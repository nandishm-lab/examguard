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

# 3D canonical face model points for OpenCV solvePnP head-pose estimation
MODEL_POINTS_3D = np.array(
    [
        (0.0, 0.0, 0.0),          # Nose tip (1)
        (0.0, -63.6, -12.5),      # Chin (152)
        (-43.3, 32.7, -26.0),     # Left eye outer corner (33)
        (43.3, 32.7, -26.0),      # Right eye outer corner (263)
        (-28.9, -28.9, -24.1),    # Left mouth corner (61)
        (28.9, -28.9, -24.1),     # Right mouth corner (291)
    ],
    dtype=np.float64,
)

POSE_INDICES = [1, 152, 33, 263, 61, 291]


class AIProctorEngine:
    def __init__(self):
        self.engine_name = "opencv_fallback"
        self.face_mesh = None
        self.face_landmarker = None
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
        image_points = np.array(
            [
                (landmarks[idx].x * img_w, landmarks[idx].y * img_h)
                for idx in POSE_INDICES
            ],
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
        dist_coeffs = np.zeros((4, 1))

        success, rot_vec, _ = cv2.solvePnP(
            MODEL_POINTS_3D,
            image_points,
            camera_matrix,
            dist_coeffs,
            flags=cv2.SOLVEPNP_ITERATIVE,
        )
        if not success:
            return 0.0, 0.0

        rot_mat, _ = cv2.Rodrigues(rot_vec)
        angles, _, _, _, _, _ = cv2.RQDecomp3x3(rot_mat)

        pitch = float(angles[0])
        yaw = float(angles[1])
        return round(yaw, 1), round(pitch, 1)

    def _estimate_gaze(self, landmarks):
        # Requires refined iris landmarks (indices 468 and 473)
        if len(landmarks) < 474:
            return "CENTER"

        # Left eye: outer=33, inner=133, iris=468
        l_outer = landmarks[33].x
        l_inner = landmarks[133].x
        l_iris = landmarks[468].x
        l_span = abs(l_inner - l_outer)

        # Right eye: inner=362, outer=263, iris=473
        r_inner = landmarks[362].x
        r_outer = landmarks[263].x
        r_iris = landmarks[473].x
        r_span = abs(r_outer - r_inner)

        if l_span < 1e-4 or r_span < 1e-4:
            return "CENTER"

        l_ratio = (l_iris - min(l_outer, l_inner)) / l_span
        r_ratio = (r_iris - min(r_inner, r_outer)) / r_span
        avg_ratio = (l_ratio + r_ratio) / 2.0

        if avg_ratio < 0.30:
            return "LOOKING_RIGHT"
        if avg_ratio > 0.70:
            return "LOOKING_LEFT"
        return "CENTER"

    def analyze_frame(self, bgr_frame):
        img_h, img_w = bgr_frame.shape[:2]

        # Downscale if larger than 640px wide to keep CPU load minimal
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
            # OpenCV Haar Cascade fallback (face presence & multi-face count)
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
            violations.append("NO_FACE")
        elif face_count > 1:
            violations.append("MULTIPLE_FACES")
        else:
            primary = faces_landmarks[0]
            yaw, pitch = self._estimate_head_pose(primary, img_w, img_h)
            gaze = self._estimate_gaze(primary)

            # Thresholds tuned to allow natural posture while catching clear turns
            if yaw > 24:
                violations.append("HEAD_TURNED_LEFT")
            elif yaw < -24:
                violations.append("HEAD_TURNED_RIGHT")

            if pitch > 22:
                violations.append("HEAD_LOOKING_UP")
            elif pitch < -22:
                violations.append("HEAD_LOOKING_DOWN")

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