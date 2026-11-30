"""
ByteTrack wrapper using the BYTETracker bundled inside ultralytics.

supervision 0.19+ removed its own ByteTracker, so we use ultralytics'
copy which is always available when ultralytics >= 8 is installed.

The BYTETracker.update() API in recent ultralytics versions expects a
Results-like object exposing .conf, .cls, and .xywh with boolean
indexing support.  We provide a minimal stub (_FakeBoxes) that satisfies
exactly those requirements without any real YOLO Results object.

One tracker per object class
----------------------------
ByteTrack associates detections with tracks by IoU only — the class label is
never part of the matching cost.  With a single tracker, a person walking in
front of a parked car can therefore take over the car's track id (and the car
then comes back under a brand-new id), which is one of the ways one physical
object ends up split across several ids.

The wrapper keeps a separate tracker per class and gives all of them a shared
id counter, so a track id always belongs to the kind of object it was created
for and ids stay unique across classes.
"""
import itertools
import logging
from collections import defaultdict
from typing import Any, Dict, List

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


def _boxes_for(detections: List[Detection]) -> _FakeBoxes:
    """Build the tracker input for one class's detections."""
    xywh = np.array(
        [[d.bbox[0] + d.bbox[2] / 2, d.bbox[1] + d.bbox[3] / 2, d.bbox[2], d.bbox[3]]
         for d in detections],
        dtype=np.float32,
    ).reshape(-1, 4)
    conf = np.array([d.confidence for d in detections], dtype=np.float32)
    # The label is only carried through so tracks keep it; matching is per
    # class because each tracker only ever sees one class.
    cls = np.zeros(len(detections), dtype=np.float32)
    return _FakeBoxes(xywh=xywh, conf=conf, cls=cls)


# ---------------------------------------------------------------------------
# Public wrapper
# ---------------------------------------------------------------------------

class ByteTrackWrapper:
    """
    Maintains one BYTETracker per object class across frames.

    Call update(detections, frame) for every frame in sequence.
    Returns the same detections with track_id assigned.
    """

    def __init__(self) -> None:
        self._trackers: Dict[str, Any] = {}
        # Shared by every per-class tracker so ids never collide across classes.
        self._ids = itertools.count(1)
        self._frame = 0

    def update(
        self,
        detections: List[Detection],
        frame: np.ndarray,
    ) -> List[Detection]:
        """Update trackers; returns detections annotated with track_id."""
        # Advance the clock even on empty frames so lost tracks expire in real
        # time instead of after 30 frames that actually contained detections.
        self._frame += 1

        if not detections:
            for tracker in self._trackers.values():
                tracker.frame_id = self._frame
            return []

        by_class: Dict[str, List[Detection]] = defaultdict(list)
        for det in detections:
            by_class[det.class_name].append(det)

        result: List[Detection] = []

        for class_name, items in by_class.items():
            tracker = self._tracker_for(class_name)
            # Keep every tracker on the global frame clock, even when its
            # class is absent for a while, so lost tracks expire in real time.
            tracker.frame_id = self._frame - 1

            try:
                tracked = tracker.update(_boxes_for(items), frame)
            except Exception as exc:
                logger.warning(
                    "ByteTracker.update failed for %s: %s — skipping tracking",
                    class_name, exc,
                )
                for det in items:
                    det.track_id = None
                result.extend(items)
                continue

            if tracked is None or len(tracked) == 0:
                continue

            for row in tracked:
                x1, y1, x2, y2 = row[0], row[1], row[2], row[3]
                track_id = int(row[4])
                det_idx  = int(row[7]) if len(row) > 7 else -1

                # Prefer the original detection by det_idx; fall back to centroid match
                if 0 <= det_idx < len(items):
                    det = items[det_idx]
                else:
                    det = _match_by_centroid(items, x1, y1, x2, y2)

                if det is not None:
                    det.track_id = track_id
                    result.append(det)

        for tracker in self._trackers.values():
            tracker.frame_id = self._frame

        return result

    def reset(self) -> None:
        self._trackers = {}
        self._ids = itertools.count(1)
        self._frame = 0

    def _tracker_for(self, class_name: str) -> Any:
        tracker = self._trackers.get(class_name)
        if tracker is None:
            tracker = self._build()
            # ultralytics >= 8.4 keeps the id generator on the tracker
            # instance; point every instance at the same counter.
            tracker._ids = self._ids
            self._trackers[class_name] = tracker
        return tracker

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
