"""
Configuration loader. All settings are read from environment variables
(populated via .env at startup).
"""
import os
from dotenv import load_dotenv

load_dotenv()


def _require(key: str) -> str:
    value = os.getenv(key)
    if not value:
        raise EnvironmentError(f"Required environment variable '{key}' is not set.")
    return value


class Config:
    MONGODB_URI: str = os.getenv("MONGODB_URI", "mongodb://localhost:27017/videoai")
    YOLO_MODEL_PATH: str = os.getenv("YOLO_MODEL_PATH", "models/yolov8n.pt")
    FRAME_INTERVAL: int = int(os.getenv("FRAME_INTERVAL", "2"))
    CONFIDENCE_THRESHOLD: float = float(os.getenv("CONFIDENCE_THRESHOLD", "0.4"))
    THUMBNAIL_DIR: str = os.getenv("THUMBNAIL_DIR", "../backend/uploads/thumbnails")
    TEMP_DIR: str = os.getenv("TEMP_DIR", "temp")
    WORKER_POLL_INTERVAL: int = int(os.getenv("WORKER_POLL_INTERVAL", "5"))

    # ── Face recognition (OpenCV YuNet + SFace, no extra dependencies) ──────
    FACE_ENABLED: bool = os.getenv("FACE_ENABLED", "1") not in ("0", "false", "False")
    FACE_AUTO_DOWNLOAD: bool = os.getenv("FACE_AUTO_DOWNLOAD", "1") not in ("0", "false", "False")
    FACE_MODEL_DIR: str = os.getenv("FACE_MODEL_DIR", "models")
    FACE_DETECTOR_MODEL: str = os.getenv(
        "FACE_DETECTOR_MODEL",
        os.path.join(os.getenv("FACE_MODEL_DIR", "models"), "face_detection_yunet_2023mar.onnx"),
    )
    FACE_RECOGNIZER_MODEL: str = os.getenv(
        "FACE_RECOGNIZER_MODEL",
        os.path.join(os.getenv("FACE_MODEL_DIR", "models"), "face_recognition_sface_2021dec.onnx"),
    )
    FACE_DIR: str = os.getenv("FACE_DIR", "../backend/uploads/faces")
    # Cosine similarity above which two faces are considered the same person
    FACE_MATCH_THRESHOLD: float = float(os.getenv("FACE_MATCH_THRESHOLD", "0.40"))
    # Minimum YuNet detection score accepted for a face
    FACE_MIN_SCORE: float = float(os.getenv("FACE_MIN_SCORE", "0.60"))
    # How many person crops per track to try when tagging faces in a video
    FACE_SAMPLES_PER_TRACK: int = int(os.getenv("FACE_SAMPLES_PER_TRACK", "3"))

    # Derived: database name is the path component of the URI
    @classmethod
    def db_name(cls) -> str:
        """Extract the database name from the MongoDB URI."""
        uri = cls.MONGODB_URI
        # Last segment after the final '/' (strip query string if present)
        path = uri.split("/")[-1].split("?")[0]
        return path if path else "videoai"
