"""
ByteTrack wrapper using the BYTETracker bundled inside ultralytics.

supervision 0.19+ removed its own ByteTracker, so we use ultralytics'
copy which is always available when ultralytics >= 8 is installed.

The BYTETracker.update() API in recent ultralytics versions expects a
Results-like object exposing .conf, .cls, and .xywh with boolean
indexing support.  We provide a minimal stub (_FakeBoxes) that satisfies
exactly those requirements without any real YOLO Results object.
"""
import logging
from typing import List

import numpy as np

from .object_detector import Detection

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Tracker config
# ---------------------------------------------------------------------------

class _Args:
    track_high_thresh: float = 0.25
    track_low_thresh:  float = 0.05
    new_track_thresh:  float = 0.25
    track_buffer:      int   = 30
    match_thresh:      float = 0.8
    fuse_score:        bool  = False


# ---------------------------------------------------------------------------
# Minimal Boxes stub accepted by BYTETracker._split_detections
# ---------------------------------------------------------------------------

class _FakeBoxes:
    """
    Mimics the subset of ultralytics Boxes that BYTETracker reads:
      .conf      ndarray (N,)
      .cls       ndarray (N,)
      .xywh      ndarray (N,4)   – cx, cy, w, h
    Supports boolean indexing so the tracker can split high/low confidence.
    """

    def __init__(
        self,
        xywh: np.ndarray,   # (N,4)
        conf: np.ndarray,   # (N,)
        cls:  np.ndarray,   # (N,)
    ) -> None:
        self._xywh = xywh
        self._conf = conf
        self._cls  = cls

    # Boolean-index support
    def __getitem__(self, mask: np.ndarray) -> "_FakeBoxes":
        return _FakeBoxes(self._xywh[mask], self._conf[mask], self._cls[mask])

    def __len__(self) -> int:
        return len(self._conf)

    @property
    def conf(self) -> np.ndarray:
        return self._conf

    @property
    def cls(self) -> np.ndarray:
        return self._cls

    @property
    def xywh(self) -> np.ndarray:
        return self._xywh


# ---------------------------------------------------------------------------
# Public wrapper
# ---------------------------------------------------------------------------

class ByteTrackWrapper:
    """
    Maintains a BYTETracker across frames.

    Call update(detections, frame) for every frame in sequence.
    Returns the same detections with track_id assigned.
    """

    def __init__(self) -> None:
        self._tracker = self._build()

    def update(
        self,
        detections: List[Detection],
        frame: np.ndarray,
    ) -> List[Detection]:
        """Update tracker; returns detections annotated with track_id."""
        if not detections:
            return []

        # Build _FakeBoxes from our Detection list
        xywh_list, conf_list, cls_list = [], [], []
        for det in detections:
            x, y, w, h = det.bbox
            xywh_list.append([x + w / 2, y + h / 2, w, h])   # cx, cy, w, h
            conf_list.append(det.confidence)
            cls_list.append(0)

        fake = _FakeBoxes(
            xywh = np.array(xywh_list, dtype=np.float32),
            conf = np.array(conf_list,  dtype=np.float32),
            cls  = np.array(cls_list,   dtype=np.float32),
        )

        try:
            # Returns ndarray (N, 8): [x1, y1, x2, y2, track_id, score, cls, det_idx]
            tracked = self._tracker.update(fake, frame)
        except Exception as exc:
            logger.warning("ByteTracker.update failed: %s — skipping tracking", exc)
            for det in detections:
                det.track_id = None
            return detections

        if tracked is None or len(tracked) == 0:
            return []

        result: List[Detection] = []
        for row in tracked:
            x1, y1, x2, y2 = row[0], row[1], row[2], row[3]
            track_id = int(row[4])
            det_idx  = int(row[7]) if len(row) > 7 else -1

            # Prefer the original detection by det_idx; fall back to centroid match
            if 0 <= det_idx < len(detections):
                det = detections[det_idx]
            else:
                det = _match_by_centroid(detections, x1, y1, x2, y2)

            if det is not None:
                det.track_id = track_id
                result.append(det)

        return result

    def reset(self) -> None:
        self._tracker = self._build()

    @staticmethod
    def _build():
        try:
            from ultralytics.trackers.byte_tracker import BYTETracker
        except ImportError as exc:
            raise ImportError(
                "BYTETracker not found — make sure ultralytics >= 8 is installed."
            ) from exc
        return BYTETracker(_Args())


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

def _match_by_centroid(
    detections: List[Detection],
    x1: float, y1: float, x2: float, y2: float,
) -> "Detection | None":
    if not detections:
        return None
    tx, ty = (x1 + x2) / 2, (y1 + y2) / 2
    best, best_d = None, float("inf")
    for det in detections:
        bx, by, bw, bh = det.bbox
        d = (bx + bw / 2 - tx) ** 2 + (by + bh / 2 - ty) ** 2
        if d < best_d:
            best_d, best = d, det
    return best
