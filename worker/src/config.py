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

    # ── Frame extraction ───────────────────────────────────────────────────
    # JPEG quality passed to FFmpeg (-q:v). Lower = smaller/faster to encode;
    # 4 is visually indistinguishable from 2 for detection/thumbnails.
    FRAME_EXTRACT_QUALITY: int = int(os.getenv("FRAME_EXTRACT_QUALITY", "4"))
    # Downscale frames wider than this during extraction (0 = keep source size).
    # YOLO runs at IMGSZ=640, so feeding 4K/1080p frames only wastes encode time.
    FRAME_EXTRACT_MAX_WIDTH: int = int(os.getenv("FRAME_EXTRACT_MAX_WIDTH", "1280"))
    # Decode only keyframes (huge speedup when the GOP matches the sampling
    # interval, but may duplicate a frame if a 2s window has no keyframe).
    FRAME_EXTRACT_KEYFRAMES_ONLY: bool = os.getenv("FRAME_EXTRACT_KEYFRAMES_ONLY", "0") in ("1", "true", "True")

    # ── Duplicate track merging ─────────────────────────────────────────────
    # ByteTrack splits one object into several track ids when it loses it.
    # This pass re-groups those ids under one canonical track before results
    # are saved. Set TRACK_MERGE_ENABLED=0 to keep the raw tracker ids.
    TRACK_MERGE_ENABLED: bool = os.getenv("TRACK_MERGE_ENABLED", "1") not in ("0", "false", "False")
    # Max seconds between the end of one track and the start of its continuation.
    # 0 (default) derives it from the frame interval.
    TRACK_MERGE_MAX_GAP: float = float(os.getenv("TRACK_MERGE_MAX_GAP", "0"))

    # ── Speech transcription (AssemblyAI) ──────────────────────────────────
    # Transcription runs before frame extraction. Set TRANSCRIPTION_ENABLED=0
    # to skip it entirely; a missing key/dependency only fails this stage,
    # never the whole job.
    TRANSCRIPTION_ENABLED: bool = os.getenv("TRANSCRIPTION_ENABLED", "1") not in ("0", "false", "False")
    ASSEMBLYAI_API_KEY: str = os.getenv("ASSEMBLYAI_API_KEY", "").strip()
    ASSEMBLYAI_API_URL: str = os.getenv("ASSEMBLYAI_API_URL", "https://api.assemblyai.com").strip()
    # Empty = auto-detect the spoken language; otherwise an ISO code (en, es, ml).
    ASSEMBLYAI_LANGUAGE: str = os.getenv("ASSEMBLYAI_LANGUAGE", "").strip()
    # Empty = use the API default speech model.
    ASSEMBLYAI_SPEECH_MODEL: str = os.getenv("ASSEMBLYAI_SPEECH_MODEL", "").strip()
    # Speaker diarization: labels each transcript segment with a speaker.
    ASSEMBLYAI_SPEAKER_LABELS: bool = os.getenv("ASSEMBLYAI_SPEAKER_LABELS", "0") not in ("0", "false", "False")
    ASSEMBLYAI_POLL_INTERVAL: float = float(os.getenv("ASSEMBLYAI_POLL_INTERVAL", "3"))
    # Maximum seconds to wait for a transcript before giving up.
    ASSEMBLYAI_TIMEOUT: int = int(os.getenv("ASSEMBLYAI_TIMEOUT", "3600"))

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

    # ── Incident detection ─────────────────────────────────────────────────
    # Fall: bbox height/width above this means upright, below means lying.
    FALL_UPRIGHT_RATIO: float = float(os.getenv("FALL_UPRIGHT_RATIO", "1.20"))
    FALL_LYING_RATIO: float = float(os.getenv("FALL_LYING_RATIO", "0.95"))
    # Minimum height drop / ratio drop between the upright baseline and the
    # first lying sample for a transition to be considered.
    FALL_MIN_HEIGHT_DROP: float = float(os.getenv("FALL_MIN_HEIGHT_DROP", "0.40"))
    FALL_MIN_RATIO_DROP: float = float(os.getenv("FALL_MIN_RATIO_DROP", "0.45"))
    # Upright samples required before the transition (prevents already-lying
    # people from being reported) and lying samples required to confirm it.
    FALL_MIN_UPRIGHT_SAMPLES: int = int(os.getenv("FALL_MIN_UPRIGHT_SAMPLES", "2"))
    FALL_CONFIRM_SAMPLES: int = int(os.getenv("FALL_CONFIRM_SAMPLES", "2"))
    # Ignore boxes smaller than this — orientation is unreliable at that size.
    FALL_MIN_BBOX_HEIGHT: float = float(os.getenv("FALL_MIN_BBOX_HEIGHT", "40"))
    # Incidents below this confidence are not reported.
    FALL_MIN_CONFIDENCE: float = float(os.getenv("FALL_MIN_CONFIDENCE", "0.40"))
    # Longest incident window reported for a fall (seconds).
    FALL_MAX_WINDOW: float = float(os.getenv("FALL_MAX_WINDOW", "15"))

    # Accident: overlap needed between two vehicle tracks, minimum speed
    # leading into the overlap (bbox diagonals / second), and how much a
    # vehicle must slow for the overlap to count as a collision.
    ACCIDENT_MIN_IOU: float = float(os.getenv("ACCIDENT_MIN_IOU", "0.15"))
    ACCIDENT_MIN_CONTAINMENT: float = float(os.getenv("ACCIDENT_MIN_CONTAINMENT", "0.35"))
    ACCIDENT_MIN_PRE_SPEED: float = float(os.getenv("ACCIDENT_MIN_PRE_SPEED", "0.10"))
    ACCIDENT_STOP_RATIO: float = float(os.getenv("ACCIDENT_STOP_RATIO", "0.65"))
    ACCIDENT_STOP_SPEED: float = float(os.getenv("ACCIDENT_STOP_SPEED", "0.05"))
    # Seconds of aftermath included in the incident window after impact.
    ACCIDENT_AFTERMATH: float = float(os.getenv("ACCIDENT_AFTERMATH", "5"))
    ACCIDENT_MIN_CONFIDENCE: float = float(os.getenv("ACCIDENT_MIN_CONFIDENCE", "0.40"))

    # Derived: database name is the path component of the URI
    @classmethod
    def db_name(cls) -> str:
        """Extract the database name from the MongoDB URI."""
        uri = cls.MONGODB_URI
        # Last segment after the final '/' (strip query string if present)
        path = uri.split("/")[-1].split("?")[0]
        return path if path else "videoai"
