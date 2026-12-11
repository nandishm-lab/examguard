import cv2
import numpy as np

try:
    import mediapipe as mp
    HAS_MEDIAPIPE = hasattr(mp, "solutions")
except Exception:
    HAS_MEDIAPIPE = False


class AIProctorEngine:
    def __init__(self):
        self.engine_name = "opencv_fallback"
        self.face_mesh = None

        if HAS_MEDIAPIPE:
            try:
                self.face_mesh = mp.solutions.face_mesh.FaceMesh(
                    static_image_mode=False,
                    max_num_faces=5,
                    refine_landmarks=True,
                    min_detection_confidence=0.4,
                    min_tracking_confidence=0.4,
                )
                self.engine_name = "mediapipe"
            except Exception as exc:
                print(f"MediaPipe init failed ({exc}); using OpenCV fallback.")

        self.frontal_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )
        self.profile_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_profileface.xml"
        )

    def _estimate_head_pose(self, landmarks, img_w, img_h):
        # 3D canonical face model points
        model_points = np.array([
            (0.0, 0.0, 0.0),          # Nose tip (1)
            (0.0, -330.0, -65.0),     # Chin (152)
            (-225.0, 170.0, -135.0),  # Left eye left corner (33)
            (225.0, 170.0, -135.0),   # Right eye right corner (263)
            (-150.0, -150.0, -125.0), # Left mouth corner (61)
            (150.0, -150.0, -125.0),  # Right mouth corner (291)
        ], dtype=np.float64)

        image_points = np.array([
            (landmarks[1].x * img_w, landmarks[1].y * img_h),
            (landmarks[152].x * img_w, landmarks[152].y * img_h),
            (landmarks[33].x * img_w, landmarks[33].y * img_h),
            (landmarks[263].x * img_w, landmarks[263].y * img_h),
            (landmarks[61].x * img_w, landmarks[61].y * img_h),
            (landmarks[291].x * img_w, landmarks[291].y * img_h),
        ], dtype=np.float64)

        focal_length = img_w
        center = (img_w / 2.0, img_h / 2.0)
        camera_matrix = np.array([
            [focal_length, 0, center[0]],
            [0, focal_length, center[1]],
            [0, 0, 1],
        ], dtype=np.float64)

        dist_coeffs = np.zeros((4, 1))
        success, rot_vec, _ = cv2.solvePnP(
            model_points, image_points, camera_matrix, dist_coeffs, flags=cv2.SOLVEPNP_ITERATIVE
        )
        if not success:
            return 0.0, 0.0

        rot_mat, _ = cv2.Rodrigues(rot_vec)
        angles, _, _, _, _, _ = cv2.RQDecomp3x3(rot_mat)
        pitch = float(angles[0])
        yaw = float(angles[1])
        return yaw, pitch

    def _estimate_gaze(self, landmarks):
        # Iris center (468) relative to left eye corners (33, 133)
        left_corner = landmarks[33].x
        right_corner = landmarks[133].x
        iris_x = landmarks[468].x
        eye_width = max(abs(right_corner - left_corner), 1e-5)
        ratio = (iris_x - left_corner) / eye_width

        if ratio < 0.35:
            return "RIGHT"  # Mirrored webcam feed
        if ratio > 0.65:
            return "LEFT"
        return "CENTER"

    def analyze_frame(self, frame):
        h, w, _ = frame.shape
        violation = None
        yaw, pitch = 0.0, 0.0
        gaze = "CENTER"
        face_count = 0

        if self.engine_name == "mediapipe" and self.face_mesh is not None:
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            results = self.face_mesh.process(rgb)

            if results.multi_face_landmarks:
                face_count = len(results.multi_face_landmarks)

                if face_count > 1:
                    violation = "MULTIPLE_FACES"
                else:
                    lm = results.multi_face_landmarks[0].landmark
                    yaw, pitch = self._estimate_head_pose(lm, w, h)
                    gaze = self._estimate_gaze(lm)

                    # Sensitive thresholds so turning triggers before face leaves frame
                    if yaw <= -18.0:
                        violation = "HEAD_TURNED_LEFT"
                    elif yaw >= 18.0:
                        violation = "HEAD_TURNED_RIGHT"
                    elif pitch >= 16.0:
                        violation = "HEAD_LOOKING_UP"
                    elif pitch <= -16.0:
                        violation = "HEAD_LOOKING_DOWN"
                    elif gaze == "LEFT":
                        violation = "GAZE_LOOKING_LEFT"
                    elif gaze == "RIGHT":
                        violation = "GAZE_LOOKING_RIGHT"
            else:
                violation = "NO_FACE"
        else:
            # OpenCV fallback supporting frontal + left/right profile + smaller background faces
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            gray = cv2.equalizeHist(gray)

            frontal = self.frontal_cascade.detectMultiScale(
                gray, scaleFactor=1.1, minNeighbors=4, minSize=(40, 40)
            )
            face_count = len(frontal)

            if face_count > 1:
                violation = "MULTIPLE_FACES"
            elif face_count == 0:
                left_prof = self.profile_cascade.detectMultiScale(
                    gray, scaleFactor=1.1, minNeighbors=4, minSize=(40, 40)
                )
                right_prof = self.profile_cascade.detectMultiScale(
                    cv2.flip(gray, 1), scaleFactor=1.1, minNeighbors=4, minSize=(40, 40)
                )
                if len(left_prof) > 0:
                    face_count = 1
                    yaw = -25.0
                    violation = "HEAD_TURNED_LEFT"
                elif len(right_prof) > 0:
                    face_count = 1
                    yaw = 25.0
                    violation = "HEAD_TURNED_RIGHT"
                else:
                    violation = "NO_FACE"

        return {
            "face_count": face_count,
            "yaw": round(yaw, 1),
            "pitch": round(pitch, 1),
            "gaze": gaze,
            "violation": violation,
            "engine": self.engine_name,
        }