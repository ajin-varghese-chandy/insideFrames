"""
Face detection + recognition using OpenCV's build-in DNN models.

  YuNet       — face detection (232 KB)
  SFace       — 128-d face embedding (~37 MB)

Both models ship in OpenCV Zoo and are downloaded on first use (or manually
with `python -m src.face_engine`). No extra pip dependency is required:
`opencv-python` (already in requirements) exposes `FaceDetectorYN` and
`FaceRecognizerSF` since 4.5.4.
"""
import logging
import os
import urllib.request
from typing import Any, Dict, List, Optional

import cv2
import numpy as np

from .config import Config

logger = logging.getLogger(__name__)

YUNET_URL = (
    "https://github.com/opencv/opencv_zoo/raw/main/models/"
    "face_detection_yunet/face_detection_yunet_2023mar.onnx"
)
SFACE_URL = (
    "https://github.com/opencv/opencv_zoo/raw/main/models/"
    "face_recognition_sface/face_recognition_sface_2021dec.onnx"
)

# Upscale crops smaller than this so small CCTV faces remain detectable.
_MIN_SEARCH_SIDE = 240
_MAX_UPSCALE = 4.0


def ensure_models() -> bool:
    """Download the two ONNX models if they are missing. Returns True when ready."""
    pairs = (
        (Config.FACE_DETECTOR_MODEL, YUNET_URL),
        (Config.FACE_RECOGNIZER_MODEL, SFACE_URL),
    )

    for path, url in pairs:
        if os.path.isfile(path) and os.path.getsize(path) > 0:
            continue

        if not Config.FACE_AUTO_DOWNLOAD:
            logger.warning("Face model missing and auto-download disabled: %s", path)
            return False

        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        logger.info("Downloading face model → %s", path)
        try:
            # urlretrieve follows GitHub's redirect to media.githubusercontent.com
            urllib.request.urlretrieve(url, path)
        except Exception as exc:
            logger.error("Could not download %s: %s", url, exc)
            if os.path.exists(path):
                os.remove(path)
            return False

    return True


def cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    """Cosine similarity between two L2-normalised (or raw) embeddings."""
    a = np.asarray(a, dtype=np.float32).ravel()
    b = np.asarray(b, dtype=np.float32).ravel()
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom == 0:
        return 0.0
    return float(np.dot(a, b) / denom)


class FaceEngine:
    def __init__(self) -> None:
        self._detector = None
        self._recognizer = None
        self._failed = False

    @property
    def enabled(self) -> bool:
        if not Config.FACE_ENABLED or self._failed:
            return False
        return self._load() is not None

    def _load(self):
        if self._detector is not None and self._recognizer is not None:
            return True
        if self._failed:
            return None

        try:
            if not ensure_models():
                self._failed = True
                return None

            self._detector = cv2.FaceDetectorYN.create(
                Config.FACE_DETECTOR_MODEL, "", (320, 320),
                score_threshold=Config.FACE_MIN_SCORE,
                nms_threshold=0.3,
                top_k=5000,
            )
            self._recognizer = cv2.FaceRecognizerSF.create(
                Config.FACE_RECOGNIZER_MODEL, ""
            )
            logger.info("Face engine ready (YuNet + SFace).")
            return True
        except Exception as exc:
            logger.error("Face engine unavailable: %s", exc)
            self._failed = True
            return None

    # ── Detection ──────────────────────────────────────────────────────────

    def detect(self, img: np.ndarray) -> List[np.ndarray]:
        """Return YuNet face rows (x, y, w, h, landmarks…, score)."""
        if not self._load():
            return []
        h, w = img.shape[:2]
        if h < 10 or w < 10:
            return []
        try:
            self._detector.setInputSize((w, h))
            _, faces = self._detector.detect(img)
        except Exception as exc:
            logger.debug("Face detect failed: %s", exc)
            return []
        if faces is None:
            return []
        return [f for f in faces if float(f[-1]) >= Config.FACE_MIN_SCORE]

    def best_face(self, img: np.ndarray) -> Optional[Dict[str, Any]]:
        """
        Detect the most confident face in *img*, returning its embedding and
        bounding box in the original image coordinates.
        """
        if not self._load() or img is None or img.size == 0:
            return None

        work = img
        scale = 1.0
        long_side = max(img.shape[:2])
        if 0 < long_side < _MIN_SEARCH_SIDE:
            scale = min(_MAX_UPSCALE, _MIN_SEARCH_SIDE / float(long_side))
            work = cv2.resize(
                img,
                (int(img.shape[1] * scale), int(img.shape[0] * scale)),
                interpolation=cv2.INTER_CUBIC,
            )

        faces = self.detect(work)
        if not faces:
            return None

        face = max(faces, key=lambda f: float(f[-1]))
        try:
            aligned = self._recognizer.alignCrop(work, face)
            feat = self._recognizer.feature(aligned).ravel().astype(np.float32)
            norm = float(np.linalg.norm(feat))
            if norm > 0:
                feat = feat / norm
        except Exception as exc:
            logger.debug("Face embedding failed: %s", exc)
            return None

        x, y, w, h = [float(v) / scale for v in face[:4]]
        return {
            "embedding": feat,
            "score": float(face[-1]),
            "bbox": (int(x), int(y), int(w), int(h)),
        }

    # ── Helpers ────────────────────────────────────────────────────────────

    @staticmethod
    def crop_face(img: np.ndarray, bbox, margin: float = 0.4) -> Optional[np.ndarray]:
        """Crop a face with a margin. Returns None for degenerate boxes."""
        ih, iw = img.shape[:2]
        x, y, w, h = [int(v) for v in bbox]
        mx, my = int(w * margin), int(h * margin)
        x1, y1 = max(0, x - mx), max(0, y - my)
        x2, y2 = min(iw, x + w + mx), min(ih, y + h + my)
        if x2 <= x1 or y2 <= y1:
            return None
        return img[y1:y2, x1:x2]

    def best_face_in_region(self, img: np.ndarray, region) -> Optional[Dict[str, Any]]:
        """
        Look for a face inside a person bounding box (x, y, w, h) — used by the
        video pipeline, where the whole frame is available.
        """
        x, y, w, h = [int(v) for v in region]
        ih, iw = img.shape[:2]
        x1, y1 = max(0, x), max(0, y)
        x2, y2 = min(iw, x + w), min(ih, y + h)
        if x2 <= x1 or y2 <= y1:
            return None
        return self.best_face(img[y1:y2, x1:x2])


_engine: Optional[FaceEngine] = None


def get_engine() -> FaceEngine:
    global _engine
    if _engine is None:
        _engine = FaceEngine()
    return _engine


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    ok = ensure_models()
    print("face models ready" if ok else "face models unavailable")
