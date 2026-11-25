"""
Incident detection from detection tracks.

Analyses the collected per-frame detections and identifies:
  - falls      — person bbox aspect ratio collapses suddenly
                (standing person h/w ≈ 2-4; fallen person h/w < 1.0)
  - accidents  — two vehicle bboxes overlap (IoU spike) at a timestamp

Each incident gets a confidence, the involved track IDs, and a thumbnail
taken from the best detection at the incident timestamp.
"""
import logging
import os
import shutil
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Tuple

logger = logging.getLogger(__name__)

_VEHICLE_TYPES = {"car", "motorcycle", "truck", "bus", "bicycle"}

# Tunables
FALL_HW_RATIO_THRESHOLD = 0.9     # height/width below this = lying down
FALL_HW_DROP_FRACTION   = 0.45    # height dropped >45% frame-to-frame
ACCIDENT_IOU_THRESHOLD  = 0.12    # two vehicles overlapping


def detect_events(
    detections: List[Dict[str, Any]],
    thumbs_dir: str,
    db,
    job_id: str,
    video_id: str,
    persist: bool = True,
) -> List[Dict[str, Any]]:
    """
    Scan *detections* (already collected, in frame order) for incidents.

    When *persist* is true each incident is written to the `incidents`
    collection; the list of incident documents is always returned. The
    pipeline passes persist=False so it can replace an older run's results
    atomically at the end instead of appending duplicates.
    """
    if not detections:
        return []

    # ── Group detections by trackId, keep frame order ──────────────────────
    tracks: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for det in detections:
        tid = det.get("trackId")
        if tid:
            tracks[tid].append(det)
    for t in tracks.values():
        t.sort(key=lambda d: d["frameNumber"])

    incidents: List[Dict[str, Any]] = []
    det_index = {id(d): d for d in detections}

    # ── Fall detection ────────────────────────────────────────────────────
    for tid, frames in tracks.items():
        if not frames or frames[0].get("objectType") != "person":
            continue
        if len(frames) < 2:
            continue

        for prev, curr in zip(frames, frames[1:]):
            pw, ph = prev["boundingBox"]["width"], prev["boundingBox"]["height"]
            cw, ch = curr["boundingBox"]["width"], curr["boundingBox"]["height"]
            if pw <= 0 or ph <= 0 or cw <= 0 or ch <= 0:
                continue

            prev_ratio = ph / pw
            curr_ratio = ch / cw
            height_drop = (ph - ch) / ph

            was_upright  = prev_ratio >= 1.2
            now_horizontal = curr_ratio < FALL_HW_RATIO_THRESHOLD
            dropped_fast  = height_drop > FALL_HW_DROP_FRACTION

            if was_upright and (now_horizontal or dropped_fast):
                # confidence from bbox change magnitude
                magnitude = min(1.0, height_drop + abs(prev_ratio - curr_ratio) / 4)
                conf = 0.5 + 0.4 * magnitude

                incidents.append(_mk_incident(
                    kind="fall",
                    timestamp=curr["timestamp"],
                    end_time=curr["timestamp"] + 5,
                    track_ids=[tid],
                    confidence=round(conf, 2),
                    description="Person fell — body orientation changed from upright to horizontal",
                    ref_detection=curr,
                    thumbs_dir=thumbs_dir,
                ))
                break   # one fall event per track

    # ── Accident detection (vehicle overlap) ──────────────────────────────
    by_frame: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
    for det in detections:
        if det.get("objectType") in _VEHICLE_TYPES:
            by_frame[det["frameNumber"]].append(det)

    seen_pairs = set()
    for frame_num in sorted(by_frame.keys()):
        dets = by_frame[frame_num]
        for i in range(len(dets)):
            for j in range(i + 1, len(dets)):
                a, b = dets[i], dets[j]
                ta, tb = a.get("trackId"), b.get("trackId")
                if not ta or not tb or ta == tb:
                    continue
                iou = _bbox_iou(a["boundingBox"], b["boundingBox"])
                if iou > ACCIDENT_IOU_THRESHOLD and (ta, tb) not in seen_pairs:
                    seen_pairs.add((ta, tb))
                    conf = min(0.95, 0.55 + iou)
                    incidents.append(_mk_incident(
                        kind="accident",
                        timestamp=a["timestamp"],
                        end_time=b["timestamp"] + 8,
                        track_ids=[ta, tb],
                        confidence=round(conf, 2),
                        description=f"Possible vehicle collision — two tracks overlapped (IoU {iou:.2f})",
                        ref_detection=a if a["confidence"] >= b["confidence"] else b,
                        thumbs_dir=thumbs_dir,
                    ))

    # ── Persist ───────────────────────────────────────────────────────────
    for inc in incidents:
        inc["jobId"]   = job_id
        inc["videoId"] = _to_oid(video_id)
        inc["createdAt"] = datetime.now(timezone.utc)

    if incidents and persist:
        try:
            db.incidents.insert_many(incidents)
            logger.info("Detected %d incidents", len(incidents))
        except Exception as exc:
            logger.error("Failed to save incidents: %s", exc)
    return incidents


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _mk_incident(
    kind: str,
    timestamp: float,
    end_time: float,
    track_ids: List[str],
    confidence: float,
    description: str,
    ref_detection: Dict[str, Any],
    thumbs_dir: str,
) -> Dict[str, Any]:
    """Build an incident document, copying a thumbnail from the ref detection."""
    thumb_path = ref_detection.get("thumbnailPath")
    inc_thumb = None
    if thumb_path and os.path.isfile(thumb_path):
        ext = os.path.splitext(thumb_path)[1] or ".jpg"
        inc_thumb = os.path.join(
            thumbs_dir, f"incident_{kind}_{uuid.uuid4().hex[:8]}{ext}"
        )
        try:
            shutil.copy2(thumb_path, inc_thumb)
        except OSError:
            inc_thumb = None

    return {
        "type": kind,                      # fall | accident
        "timestamp": round(float(timestamp), 2),
        "endTime":    round(float(end_time), 2),
        "involvedTrackIds": track_ids,
        "confidence": confidence,
        "description": description,
        "thumbnailPath": inc_thumb,
        # Review workflow defaults (the dashboard triages from here)
        "reviewStatus": "new",
        "severity": _default_severity(kind, confidence),
        "assignee": None,
        "reviewedBy": None,
        "reviewedAt": None,
        "notes": [],
    }


def _default_severity(kind: str, confidence: float) -> str:
    """Initial severity guess; analysts can raise/lower it in the UI."""
    if kind in ("fall", "accident") and confidence >= 0.8:
        return "high"
    if kind in ("fall", "accident"):
        return "medium"
    return "low"


def _bbox_iou(a: Dict[str, float], b: Dict[str, float]) -> float:
    """IoU of two {x,y,width,height} boxes."""
    ax1, ay1 = a["x"], a["y"]
    ax2, ay2 = a["x"] + a["width"], a["y"] + a["height"]
    bx1, by1 = b["x"], b["y"]
    bx2, by2 = b["x"] + b["width"], b["y"] + b["height"]

    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    iw, ih = max(0, ix2 - ix1), max(0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0:
        return 0.0

    area_a = a["width"] * a["height"]
    area_b = b["width"] * b["height"]
    union = area_a + area_b - inter
    return inter / union if union > 0 else 0.0


def _to_oid(value):
    from bson import ObjectId
    if isinstance(value, ObjectId):
        return value
    try:
        return ObjectId(str(value))
    except Exception:
        return value
