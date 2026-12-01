"""
Incident detection from detection tracks.

Events are inferred from *evidence accumulated over several samples*, not from
a single-frame threshold:

  falls      — an upright person track transitions to a horizontal, wider box
               and stays down (or the transition is unambiguous). Falling
               requires an upright history first, so somebody who is already on
               the ground when the video starts is never reported.
  accidents  — two distinct vehicle tracks overlap substantially *and* at
               least one of them loses speed, or both stay locked together
               after the impact. Vehicles that merely pass each other, parked
               vehicles and duplicate detections of the same vehicle are
               rejected.

Every incident carries its event window (``timestamp`` .. ``endTime``), the
tracks involved and a confidence derived from how strong the evidence is.
"""
from __future__ import annotations

import logging
import math
import os
import shutil
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from statistics import median
from typing import Any, Dict, List, Optional, Sequence, Tuple

from .config import Config

logger = logging.getLogger(__name__)

_VEHICLE_TYPES = {"car", "motorcycle", "truck", "bus", "bicycle"}

# ── Tunables (see config.py / .env.example) ────────────────────────────────
# Fall
FALL_UPRIGHT_RATIO      = Config.FALL_UPRIGHT_RATIO
FALL_LYING_RATIO        = Config.FALL_LYING_RATIO
FALL_MIN_HEIGHT_DROP    = Config.FALL_MIN_HEIGHT_DROP
FALL_MIN_RATIO_DROP     = Config.FALL_MIN_RATIO_DROP
FALL_MIN_UPRIGHT_SAMPLES = Config.FALL_MIN_UPRIGHT_SAMPLES
FALL_CONFIRM_SAMPLES    = Config.FALL_CONFIRM_SAMPLES
FALL_MIN_BBOX_HEIGHT    = Config.FALL_MIN_BBOX_HEIGHT
FALL_MIN_CONFIDENCE     = Config.FALL_MIN_CONFIDENCE
FALL_MAX_WINDOW         = Config.FALL_MAX_WINDOW

# Accident
ACCIDENT_MIN_IOU        = Config.ACCIDENT_MIN_IOU
ACCIDENT_MIN_CONTAINMENT = Config.ACCIDENT_MIN_CONTAINMENT
ACCIDENT_MIN_PRE_SPEED  = Config.ACCIDENT_MIN_PRE_SPEED
ACCIDENT_STOP_RATIO     = Config.ACCIDENT_STOP_RATIO
ACCIDENT_STOP_SPEED     = Config.ACCIDENT_STOP_SPEED
ACCIDENT_AFTERMATH      = Config.ACCIDENT_AFTERMATH
ACCIDENT_MIN_CONFIDENCE = Config.ACCIDENT_MIN_CONFIDENCE

# Strong / confirming evidence
_FALL_STRONG_HEIGHT_DROP = 0.50
_FALL_STRONG_RATIO       = 0.85
_ACCIDENT_STRONG_IOU     = 0.35
_ACCIDENT_STRONG_CONTAIN = 0.60
_DUPLICATE_IOU           = 0.80
_DUPLICATE_SIZE_RATIO    = 1.25


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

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

    interval = _median_interval(detections)
    video_end = max(
        (float(d.get("timestamp") or 0.0) for d in detections),
        default=0.0,
    ) + interval

    # ── Group detections by trackId, keep frame order ──────────────────────
    tracks: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for det in detections:
        tid = det.get("trackId")
        if tid:
            tracks[str(tid)].append(det)

    incidents: List[Dict[str, Any]] = []
    incidents.extend(_detect_falls(tracks, interval, video_end, thumbs_dir))
    incidents.extend(_detect_accidents(tracks, interval, video_end, thumbs_dir))

    # A pile-up produces one pair per vehicle combination — collapse events
    # that share a track and happen together into a single incident.
    incidents = _merge_collision_events(incidents, interval)
    incidents.sort(key=lambda inc: (inc["timestamp"], inc["type"]))

    # ── Persist ───────────────────────────────────────────────────────────
    for inc in incidents:
        inc["jobId"] = job_id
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
# Fall detection
# ---------------------------------------------------------------------------

def _detect_falls(
    tracks: Dict[str, List[Dict[str, Any]]],
    interval: float,
    video_end: float,
    thumbs_dir: str,
) -> List[Dict[str, Any]]:
    incidents: List[Dict[str, Any]] = []

    for tid, frames in tracks.items():
        if not frames or frames[0].get("objectType") != "person":
            continue

        samples = [
            s for s in _track_samples(frames, min_conf=0.25)
            if s.h >= FALL_MIN_BBOX_HEIGHT and s.w >= 12
        ]
        if len(samples) < FALL_MIN_UPRIGHT_SAMPLES + 1:
            continue

        upright_run: List[_Sample] = []

        for i, curr in enumerate(samples):
            if curr.ratio >= FALL_UPRIGHT_RATIO:
                upright_run.append(curr)
                if len(upright_run) > 4:
                    upright_run.pop(0)
                continue

            # Not upright. A person who is already on the ground has no
            # upright history and must not be treated as a fall.
            if len(upright_run) < FALL_MIN_UPRIGHT_SAMPLES:
                if curr.ratio <= FALL_LYING_RATIO + 0.10:
                    upright_run = []
                continue

            # Crouching / sitting / bending over is not a fall. Wait for the
            # body to actually become horizontal.
            if curr.ratio > FALL_LYING_RATIO:
                upright_run = []
                continue

            prev = upright_run[-1]
            prev_ratio = median(s.ratio for s in upright_run)
            prev_h = median(s.h for s in upright_run)
            prev_w = median(s.w for s in upright_run)

            height_drop = (prev_h - curr.h) / prev_h if prev_h > 0 else 0.0
            ratio_drop = prev_ratio - curr.ratio

            if (
                height_drop < FALL_MIN_HEIGHT_DROP
                and ratio_drop < FALL_MIN_RATIO_DROP
            ):
                upright_run = []
                continue

            lying_run, last_lying = _confirm_lying(
                samples[i + 1:], curr, prev_h, interval
            )
            strong = (
                height_drop >= _FALL_STRONG_HEIGHT_DROP
                and curr.ratio <= _FALL_STRONG_RATIO
                and (prev_w <= 0 or curr.w >= prev_w * 1.05)
            )
            if len(lying_run) < FALL_CONFIRM_SAMPLES and not strong:
                # A one-sample dip is tracker jitter, not a fall.
                upright_run = []
                continue

            # The fall happened between the last upright sample and the first
            # lying one. The midpoint is a less biased onset than either edge.
            onset = prev.t + max(0.0, (curr.t - prev.t) * 0.5)
            end = max(
                onset + 1.0,
                last_lying.t + min(interval, 2.0),
            )
            end = min(end, onset + FALL_MAX_WINDOW, video_end)

            ratio_score = _clamp(ratio_drop / max(0.60, prev_ratio * 0.60))
            drop_score = _clamp((height_drop - 0.15) / 0.55)
            width_score = _clamp((curr.w / prev_w - 1.0) / 0.60) if prev_w > 0 else 0.0
            persist_score = _clamp(len(lying_run) / max(2, FALL_CONFIRM_SAMPLES))
            det_score = _clamp((curr.confidence - 0.20) / 0.70)

            confidence = (
                0.38 * ratio_score
                + 0.27 * drop_score
                + 0.15 * width_score
                + 0.12 * persist_score
                + 0.08 * det_score
            )
            confidence = round(_clamp(confidence, FALL_MIN_CONFIDENCE, 0.96), 2)

            if confidence < FALL_MIN_CONFIDENCE:
                upright_run = []
                continue

            incidents.append(_mk_incident(
                kind="fall",
                timestamp=onset,
                end_time=end,
                track_ids=[tid],
                confidence=confidence,
                description=(
                    "Person fell — upright body became horizontal and stayed "
                    f"down (height −{height_drop * 100:.0f}%, "
                    f"{len(lying_run)} lying sample(s))"
                ),
                ref_detection=curr.raw,
                thumbs_dir=thumbs_dir,
            ))
            break   # one fall event per track

    return incidents


def _confirm_lying(
    after: Sequence[_Sample],
    first: _Sample,
    upright_height: float,
    interval: float,
) -> Tuple[List[_Sample], _Sample]:
    """Collect consecutive lying samples that confirm the transition."""
    lying = [first]
    last = first
    max_span = max(3.0 * interval, 6.0)

    for sample in after:
        if sample.t - first.t > max_span:
            break
        if (
            sample.ratio <= FALL_LYING_RATIO + 0.15
            and sample.h <= upright_height * 0.90
        ):
            lying.append(sample)
            last = sample
        else:
            break

    return lying, last


# ---------------------------------------------------------------------------
# Accident detection
# ---------------------------------------------------------------------------

def _detect_accidents(
    tracks: Dict[str, List[Dict[str, Any]]],
    interval: float,
    video_end: float,
    thumbs_dir: str,
) -> List[Dict[str, Any]]:
    vehicles: Dict[str, List[_Sample]] = {}
    for tid, frames in tracks.items():
        if not frames or frames[0].get("objectType") not in _VEHICLE_TYPES:
            continue
        samples = _track_samples(frames, min_conf=0.25)
        if len(samples) >= 2:
            vehicles[str(tid)] = samples

    ids = sorted(vehicles)
    incidents: List[Dict[str, Any]] = []
    pre_window = max(4.0, 2.0 * interval)
    post_window = max(4.0, 2.0 * interval)

    for i, a_id in enumerate(ids):
        a_samples = vehicles[a_id]
        a_by_frame = {s.frame: s for s in a_samples}

        for b_id in ids[i + 1:]:
            b_samples = vehicles[b_id]
            b_by_frame = {s.frame: s for s in b_samples}
            common_frames = sorted(set(a_by_frame) & set(b_by_frame))
            if not common_frames:
                continue
            common_times = [a_by_frame[frame].t for frame in common_frames]

            # Two ids that sit on the same box for most of their shared life
            # are duplicate detections of one vehicle — never a collision.
            if _is_duplicate_pair(a_by_frame, b_by_frame, common_frames):
                continue

            contacts: List[_Contact] = []
            for frame in common_frames:
                sa, sb = a_by_frame[frame], b_by_frame[frame]
                iou = _sample_iou(sa, sb)
                containment = _containment(sa, sb)
                touching = (
                    iou >= ACCIDENT_MIN_IOU
                    or containment >= ACCIDENT_MIN_CONTAINMENT
                )
                contacts.append(_Contact(
                    t=sa.t,
                    iou=iou,
                    containment=containment,
                    touching=touching,
                    best=sa if sa.confidence >= sb.confidence else sb,
                ))

            for run in _contact_runs(contacts, interval):
                event = _evaluate_collision(
                    run=run,
                    a_id=a_id,
                    b_id=b_id,
                    a_samples=a_samples,
                    b_samples=b_samples,
                    pre_window=pre_window,
                    post_window=post_window,
                    common_times=common_times,
                    interval=interval,
                    video_end=video_end,
                    thumbs_dir=thumbs_dir,
                )
                if event is not None:
                    incidents.append(event)

    return incidents


@dataclass
class _Contact:
    t: float
    iou: float
    containment: float
    touching: bool
    best: "_Sample"


def _contact_runs(contacts: Sequence[_Contact], interval: float) -> List[List[_Contact]]:
    """Group touching detections into runs, allowing a missed detection."""
    runs: List[List[_Contact]] = []
    current: List[_Contact] = []

    for contact in contacts:
        if not contact.touching:
            if current:
                runs.append(current)
                current = []
            continue

        if current and contact.t - current[-1].t > interval * 2.1:
            runs.append(current)
            current = []

        current.append(contact)

    if current:
        runs.append(current)
    return runs


def _evaluate_collision(
    *,
    run: Sequence[_Contact],
    a_id: str,
    b_id: str,
    a_samples: Sequence[_Sample],
    b_samples: Sequence[_Sample],
    pre_window: float,
    post_window: float,
    common_times: Sequence[float],
    interval: float,
    video_end: float,
    thumbs_dir: str,
) -> Optional[Dict[str, Any]]:
    start = run[0].t
    end = run[-1].t
    max_iou = max(c.iou for c in run)
    max_containment = max(c.containment for c in run)
    strongest = max(run, key=lambda c: (c.iou, c.containment, c.best.confidence))

    # Motion leading into the overlap, and motion after it. A real collision
    # shows a sharp speed loss; passing traffic keeps its speed.
    pre_a = _speed_over(a_samples, start - pre_window, start - 1e-6)
    pre_b = _speed_over(b_samples, start - pre_window, start - 1e-6)
    pre_known = [s for s in (pre_a, pre_b) if s is not None]
    pre_speed = max(pre_known) if pre_known else 0.0

    post_a = _speed_over(a_samples, start, start + post_window)
    post_b = _speed_over(b_samples, start, start + post_window)
    post_known = [s for s in (post_a, post_b) if s is not None]
    post_speed = max(post_known) if post_known else 0.0

    if pre_speed < ACCIDENT_MIN_PRE_SPEED:
        return None  # parked vehicles / queueing, not a collision

    stop_threshold = max(pre_speed * ACCIDENT_STOP_RATIO, ACCIDENT_STOP_SPEED)
    sustained = len(run) >= 2
    # A single sampled overlap is weak evidence. Only accept it when the
    # vehicles actually come to a stop — a passing car that briefly slows is
    # not a collision.
    if sustained:
        decelerated = bool(post_known) and post_speed <= stop_threshold
    else:
        decelerated = bool(post_known) and post_speed <= ACCIDENT_STOP_SPEED

    strong = (
        max_iou >= _ACCIDENT_STRONG_IOU
        or max_containment >= _ACCIDENT_STRONG_CONTAIN
    )

    # If the tracks end at the impact (common for a severe crash) there is no
    # post speed to measure — accept only strong, sustained contact.
    if not decelerated and not (strong and sustained and not post_known):
        return None

    overlap_score = _clamp(
        (max_iou - ACCIDENT_MIN_IOU) / max(0.30, 0.50 - ACCIDENT_MIN_IOU)
    )
    if max_containment > max_iou:
        overlap_score = max(
            overlap_score,
            _clamp((max_containment - 0.30) / 0.50),
        )

    if post_known:
        decel_score = _clamp(1.0 - post_speed / max(pre_speed, 1e-6))
    else:
        decel_score = 0.55

    evidence_score = _clamp(len(run) / 3.0)
    det_score = _clamp(
        sum(c.best.confidence for c in run) / len(run)
    )

    confidence = (
        0.40 * overlap_score
        + 0.30 * decel_score
        + 0.18 * evidence_score
        + 0.12 * det_score
    )
    confidence = round(_clamp(confidence, ACCIDENT_MIN_CONFIDENCE, 0.96), 2)
    if confidence < ACCIDENT_MIN_CONFIDENCE:
        return None

    # The impact happened between the last non-overlapping sample and the
    # first overlap sample — use the midpoint, not the later detection time.
    previous = [t for t in common_times if t < start - 1e-6]
    onset = start
    if previous:
        previous_t = max(previous)
        if start - previous_t <= interval * 2.5:
            onset = previous_t + (start - previous_t) * 0.5

    event_end = min(video_end, end + ACCIDENT_AFTERMATH)

    return _mk_incident(
        kind="accident",
        timestamp=onset,
        end_time=event_end,
        track_ids=[a_id, b_id],
        confidence=confidence,
        description=(
            "Possible vehicle collision — two vehicles overlapped "
            f"(IoU {max_iou:.2f}, {len(run)} sample(s)) and "
            + ("lost speed" if decelerated else "stopped being tracked")
        ),
        ref_detection=strongest.best.raw,
        thumbs_dir=thumbs_dir,
    )


def _merge_collision_events(
    incidents: List[Dict[str, Any]],
    interval: float,
) -> List[Dict[str, Any]]:
    """Collapse pair-wise collision events of the same pile-up into one."""
    accidents = [inc for inc in incidents if inc.get("type") == "accident"]
    others = [inc for inc in incidents if inc.get("type") != "accident"]
    if len(accidents) < 2:
        return incidents

    cooldown = max(3.0, interval * 1.5)
    merged: List[Dict[str, Any]] = []

    for event in sorted(accidents, key=lambda inc: inc["timestamp"]):
        target = None
        for candidate in merged:
            if event["timestamp"] - candidate["timestamp"] > cooldown:
                continue
            if set(event.get("involvedTrackIds", [])) & set(
                candidate.get("involvedTrackIds", [])
            ):
                target = candidate
                break

        if target is None:
            merged.append(event)
            continue

        track_ids = sorted(
            set(target.get("involvedTrackIds", []))
            | set(event.get("involvedTrackIds", []))
        )
        target["involvedTrackIds"] = track_ids
        target["endTime"] = max(target.get("endTime") or 0, event.get("endTime") or 0)
        target["confidence"] = max(
            target.get("confidence") or 0,
            event.get("confidence") or 0,
        )
        target["severity"] = _default_severity("accident", target["confidence"])
        target["description"] = (
            f"Possible multi-vehicle collision — {len(track_ids)} vehicles "
            "overlapped and lost speed"
        )

    return others + merged


# ---------------------------------------------------------------------------
# Incident document helpers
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

    timestamp = max(0.0, float(timestamp))
    end_time = max(timestamp, float(end_time))

    return {
        "type": kind,                      # fall | accident
        "timestamp": round(timestamp, 2),
        "endTime":    round(end_time, 2),
        "involvedTrackIds": track_ids,
        "confidence": round(float(confidence), 2),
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
    if kind in ("fall", "accident"):
        if confidence >= 0.85:
            return "critical"
        if confidence >= 0.70:
            return "high"
        if confidence >= 0.50:
            return "medium"
    return "low"


# ---------------------------------------------------------------------------
# Detection samples and geometry
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class _Sample:
    frame: int
    t: float
    x: float
    y: float
    w: float
    h: float
    confidence: float
    raw: Dict[str, Any]

    @property
    def ratio(self) -> float:
        return self.h / self.w if self.w > 0 else 0.0

    @property
    def cx(self) -> float:
        return self.x + self.w / 2.0

    @property
    def cy(self) -> float:
        return self.y + self.h / 2.0

    @property
    def area(self) -> float:
        return max(0.0, self.w) * max(0.0, self.h)

    @property
    def diag(self) -> float:
        return math.hypot(self.w, self.h)


def _make_sample(det: Dict[str, Any]) -> Optional[_Sample]:
    box = det.get("boundingBox") or {}
    try:
        x = float(box["x"])
        y = float(box["y"])
        w = float(box["width"])
        h = float(box["height"])
    except (KeyError, TypeError, ValueError):
        return None
    if w <= 0 or h <= 0:
        return None

    try:
        frame = int(det.get("frameNumber") or 0)
    except (TypeError, ValueError):
        frame = 0
    try:
        timestamp = float(det.get("timestamp") or 0.0)
    except (TypeError, ValueError):
        timestamp = 0.0
    try:
        confidence = float(det.get("confidence") or 1.0)
    except (TypeError, ValueError):
        confidence = 1.0

    return _Sample(
        frame=frame,
        t=timestamp,
        x=x, y=y, w=w, h=h,
        confidence=confidence,
        raw=det,
    )


def _track_samples(
    frames: Sequence[Dict[str, Any]],
    min_conf: float,
) -> List[_Sample]:
    """One sample per frame (highest confidence), sorted by time."""
    by_frame: Dict[int, _Sample] = {}
    for det in frames:
        sample = _make_sample(det)
        if sample is None or sample.confidence < min_conf:
            continue
        previous = by_frame.get(sample.frame)
        if previous is None or sample.confidence > previous.confidence:
            by_frame[sample.frame] = sample
    return sorted(by_frame.values(), key=lambda s: (s.t, s.frame))


def _median_interval(detections: Sequence[Dict[str, Any]]) -> float:
    times = sorted({
        round(float(d.get("timestamp") or 0.0), 3)
        for d in detections
    })
    if len(times) < 2:
        return 2.0
    diffs = [b - a for a, b in zip(times, times[1:]) if b - a > 1e-6]
    return median(diffs) if diffs else 2.0


def _speed_over(
    samples: Sequence[_Sample],
    start_t: float,
    end_t: float,
) -> Optional[float]:
    """Mean speed in bounding-box diagonals per second inside a time window."""
    window = [s for s in samples if start_t - 1e-6 <= s.t <= end_t + 1e-6]
    if len(window) < 2:
        return None

    first, last = window[0], window[-1]
    dt = last.t - first.t
    if dt <= 1e-6:
        return None

    diag = (first.diag + last.diag) / 2.0
    if diag <= 0:
        return None
    return math.hypot(last.cx - first.cx, last.cy - first.cy) / dt / diag


def _sample_iou(a: _Sample, b: _Sample) -> float:
    return _bbox_iou(
        {"x": a.x, "y": a.y, "width": a.w, "height": a.h},
        {"x": b.x, "y": b.y, "width": b.w, "height": b.h},
    )


def _is_duplicate_pair(
    a_by_frame: Dict[int, _Sample],
    b_by_frame: Dict[int, _Sample],
    common_frames: Sequence[int],
) -> bool:
    """
    True when two track ids cover the same box for most of their shared life.

    A collision also produces near-identical boxes, but only for the impact
    frames. Requiring the overlap to dominate the pair's whole history keeps
    duplicate tracker ids apart from real collisions.
    """
    if len(common_frames) < 3:
        return False

    identical = 0
    for frame in common_frames:
        sa, sb = a_by_frame[frame], b_by_frame[frame]
        if (
            _sample_iou(sa, sb) >= _DUPLICATE_IOU
            and _size_ratio(sa, sb) <= _DUPLICATE_SIZE_RATIO
            and _center_distance(sa, sb) <= 0.20 * max(sa.diag, sb.diag)
        ):
            identical += 1

    return identical >= 0.75 * len(common_frames)


def _containment(a: _Sample, b: _Sample) -> float:
    """Intersection over the smaller box — detects a vehicle driving into another."""
    ax1, ay1 = a.x, a.y
    ax2, ay2 = a.x + a.w, a.y + a.h
    bx1, by1 = b.x, b.y
    bx2, by2 = b.x + b.w, b.y + b.h

    iw = max(0.0, min(ax2, bx2) - max(ax1, bx1))
    ih = max(0.0, min(ay2, by2) - max(ay1, by1))
    intersection = iw * ih
    smaller = min(a.area, b.area)
    return intersection / smaller if smaller > 0 else 0.0


def _size_ratio(a: _Sample, b: _Sample) -> float:
    if a.area <= 0 or b.area <= 0:
        return float("inf")
    return max(a.area, b.area) / min(a.area, b.area)


def _center_distance(a: _Sample, b: _Sample) -> float:
    return math.hypot(a.cx - b.cx, a.cy - b.cy)


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, float(value)))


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
