"""
Merge duplicate object tracks produced by the tracker.

ByteTrack only keeps a track alive while an object is continuously matched.
A missed detection, a short occlusion, or a tracker reset makes the same
physical object come back under a *new* track id.  The pipeline also assigns
a random id to every detection the tracker could not match, which turns a
single missed match into a brand-new "event".  The result is one object
reported as several events / detections.

This module looks at the complete set of detections for a video and groups
tracks that are really the same object:

  * fragmented tracks — one track ends and another starts nearby within a few
    frame intervals (with a constant-velocity prediction between the two), or
  * concurrent tracks — two ids are active on the same bounding box for
    several frames.

Tracks are merged only when their object type matches, their sizes are
comparable and their appearance attributes do not contradict each other.
The rewrite is done in place: every detection of a duplicate track gets the
canonical track id, so the existing `/events` grouping collapses them into
one event.
"""
import logging
import math
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Tuple

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Tunables
# ---------------------------------------------------------------------------

# A fragment may start at most this many frame intervals after the previous
# track ended (auto: 8 × the video's sampling interval, clamped).
# Increased from 5 → 8 to handle longer occlusions in CCTV/traffic footage.
MAX_GAP_INTERVALS = 8.0
MIN_MAX_GAP_SECONDS = 4.0
MAX_MAX_GAP_SECONDS = 30.0

# How far the predicted centre may be from the next track's first centre,
# expressed in bounding-box diagonals.  Uses the *smaller* of the two boxes,
# so a large nearby object cannot pull in a small distant one.
# Increased from 0.75 → 1.5 to handle fast-moving vehicles in traffic footage.
CENTER_TOLERANCE_FACTOR = 1.5

# Concurrent tracks must overlap this much on at least this many frames.
CONCURRENT_IOU_THRESHOLD = 0.40
MIN_CONCURRENT_FRAMES = 2

# Reject pairs whose typical box area differs by more than this factor.
# Increased from 2.5 → 4.0 — vehicles vary significantly in bbox size as they
# approach / recede from the camera.
MAX_AREA_RATIO = 4.0

# Appearance keys used as a veto when two tracks disagree.  Even a single
# sample is enough to veto: merging two differently coloured objects is worse
# than leaving a fragment unmerged.
_APPEARANCE_KEYS: Dict[str, Tuple[str, ...]] = {
    "person":     ("shirtColor", "pantColor"),
    "car":        ("vehicleColor",),
    "motorcycle": ("vehicleColor",),
    "truck":      ("vehicleColor",),
    "bus":        ("vehicleColor",),
    "bicycle":    ("vehicleColor",),
}
MIN_ATTR_VOTES = 1


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

@dataclass
class MergeStats:
    """Summary of a merge pass, useful for progress logs."""
    tracks_before: int = 0
    tracks_after: int = 0
    groups_merged: int = 0
    records_reassigned: int = 0


@dataclass
class _Track:
    key: str
    object_type: str
    track_id: str
    dets: List[Dict[str, Any]]
    first: float
    last: float
    count: int
    median_diag: float
    median_area: float
    attrs: Dict[str, Tuple[str, int]] = field(default_factory=dict)
    by_frame: Dict[int, Dict[str, Any]] = field(default_factory=dict)


def merge_duplicate_tracks(
    detections: List[Dict[str, Any]],
    *,
    max_gap: Optional[float] = None,
    center_factor: float = CENTER_TOLERANCE_FACTOR,
    concurrent_iou: float = CONCURRENT_IOU_THRESHOLD,
    min_concurrent_frames: int = MIN_CONCURRENT_FRAMES,
    max_area_ratio: float = MAX_AREA_RATIO,
) -> MergeStats:
    """
    Detect duplicate tracks in *detections* and rewrite them to one track id.

    *detections* are the per-frame records built by the pipeline; the dicts
    are modified in place.  Returns :class:`MergeStats`.

    ``max_gap`` is the maximum number of seconds between the end of one track
    and the start of another for them to be considered a continuation.  When
    omitted it is derived from the video's sampling interval.
    """
    stats = MergeStats()
    tracks = _build_tracks(detections)
    stats.tracks_before = len(tracks)
    if len(tracks) < 2:
        stats.tracks_after = len(tracks)
        return stats

    interval = _sampling_interval(tracks)
    if max_gap is not None and max_gap <= 0:
        max_gap = None
    # A max_gap of 0 (or None) means "derive from the sampling interval" —
    # 0 is the documented sentinel for "auto" (see Config.TRACK_MERGE_MAX_GAP).
    gap_limit = max_gap if (max_gap is not None and max_gap > 0) else _auto_max_gap(interval)

    parent = {track.key: track.key for track in tracks}

    def find(key: str) -> str:
        root = key
        while parent[root] != root:
            root = parent[root]
        while parent[key] != root:
            parent[key], key = root, parent[key]
        return root

    def union(a: str, b: str) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    # Tracks are sorted by first appearance, so a sweep only compares tracks
    # whose time ranges are close enough to be the same object.
    tracks.sort(key=lambda t: (t.first, t.key))
    for i, a in enumerate(tracks):
        for j in range(i + 1, len(tracks)):
            b = tracks[j]
            if b.first - a.last > gap_limit:
                break
            if find(a.key) == find(b.key):
                continue
            if _is_duplicate(
                a, b,
                gap_limit=gap_limit,
                center_factor=center_factor,
                concurrent_iou=concurrent_iou,
                min_concurrent_frames=min_concurrent_frames,
                max_area_ratio=max_area_ratio,
            ):
                union(a.key, b.key)

    groups: Dict[str, List[_Track]] = defaultdict(list)
    for track in tracks:
        groups[find(track.key)].append(track)

    for members in groups.values():
        if len(members) < 2:
            continue

        canonical = max(members, key=lambda t: (t.count, -t.first))
        canonical_id = canonical.track_id

        for track in members:
            if track is canonical:
                continue
            for det in track.dets:
                if det.get("trackId") != canonical_id:
                    det["trackId"] = canonical_id
                    stats.records_reassigned += 1

        stats.groups_merged += 1
        logger.debug(
            "Merged tracks %s → %s (%d detections)",
            ", ".join(sorted(t.track_id for t in members)),
            canonical_id,
            sum(t.count for t in members),
        )

    stats.tracks_after = len(groups)
    return stats


# ---------------------------------------------------------------------------
# Track construction
# ---------------------------------------------------------------------------

def _build_tracks(detections: Iterable[Dict[str, Any]]) -> List[_Track]:
    grouped: Dict[Tuple[str, str, str], List[Dict[str, Any]]] = defaultdict(list)
    for det in detections:
        track_id = det.get("trackId")
        object_type = det.get("objectType")
        if track_id is None or not object_type:
            continue
        video_id = str(det.get("videoId") or "")
        grouped[(video_id, str(object_type), str(track_id))].append(det)

    tracks: List[_Track] = []
    for (video_id, object_type, track_id), dets in grouped.items():
        track_id = str(track_id)
        dets.sort(key=lambda d: (float(d.get("timestamp") or 0.0),
                                 int(d.get("frameNumber") or 0)))
        diags = [diag for diag in (_bbox_diag(d.get("boundingBox")) for d in dets) if diag > 0]
        areas = [area for area in (_bbox_area(d.get("boundingBox")) for d in dets) if area > 0]

        by_frame: Dict[int, Dict[str, Any]] = {}
        for det in dets:
            frame = int(det.get("frameNumber") or 0)
            by_frame.setdefault(frame, det)

        tracks.append(_Track(
            key=f"{video_id}:{object_type}:{track_id}",
            object_type=object_type,
            track_id=track_id,
            dets=dets,
            first=float(dets[0].get("timestamp") or 0.0),
            last=float(dets[-1].get("timestamp") or 0.0),
            count=len(dets),
            median_diag=_median(diags),
            median_area=_median(areas),
            attrs=_majority_attributes(dets),
            by_frame=by_frame,
        ))
    return tracks


def _majority_attributes(dets: Iterable[Dict[str, Any]]) -> Dict[str, Tuple[str, int]]:
    votes: Dict[str, Counter] = defaultdict(Counter)
    for det in dets:
        attrs = det.get("attributes") or {}
        for key, value in attrs.items():
            if value and value != "unknown":
                votes[key][str(value)] += 1
    return {
        key: (counter.most_common(1)[0][0], counter.most_common(1)[0][1])
        for key, counter in votes.items()
        if counter
    }


# ---------------------------------------------------------------------------
# Duplicate test
# ---------------------------------------------------------------------------

def _is_duplicate(
    a: _Track,
    b: _Track,
    *,
    gap_limit: float,
    center_factor: float,
    concurrent_iou: float,
    min_concurrent_frames: int,
    max_area_ratio: float,
) -> bool:
    # a.first <= b.first (the sweep guarantees it)
    if a.object_type != b.object_type:
        return False
    if not _comparable_size(a, b, max_area_ratio):
        return False
    if _appearance_conflict(a, b):
        return False

    # Use frame numbers, not timestamps: two detections at the same timestamp
    # are concurrent (same frame), not a continuation.
    a_last_frame = max(a.by_frame) if a.by_frame else -1
    b_first_frame = min(b.by_frame) if b.by_frame else 2 ** 31
    if b_first_frame > a_last_frame:
        return _continues(a, b, gap_limit, center_factor)
    return _is_concurrent(a, b, concurrent_iou, min_concurrent_frames)


def _comparable_size(a: _Track, b: _Track, max_area_ratio: float) -> bool:
    if a.median_area <= 0 or b.median_area <= 0:
        return True
    ratio = max(a.median_area, b.median_area) / min(a.median_area, b.median_area)
    return ratio <= max_area_ratio


def _appearance_conflict(a: _Track, b: _Track) -> bool:
    for key in _APPEARANCE_KEYS.get(a.object_type, ()):
        value_a, votes_a = a.attrs.get(key, (None, 0))
        value_b, votes_b = b.attrs.get(key, (None, 0))
        if (
            value_a and value_b
            and value_a != value_b
            and votes_a >= MIN_ATTR_VOTES
            and votes_b >= MIN_ATTR_VOTES
        ):
            return True
    return False


def _continues(
    a: _Track,
    b: _Track,
    gap_limit: float,
    center_factor: float,
) -> bool:
    """True when *b* looks like *a* re-acquired after a short gap."""
    gap = b.first - a.last
    if gap > gap_limit:
        return False

    # The smaller box bounds the tolerance: the same object keeps a similar
    # size, while a big nearby object must not absorb a small distant one.
    if a.median_diag > 0 and b.median_diag > 0:
        diag = min(a.median_diag, b.median_diag)
    else:
        diag = max(a.median_diag, b.median_diag, 1.0)
    tolerance = center_factor * diag

    last_center = _center(a.dets[-1].get("boundingBox"))
    first_center = _center(b.dets[0].get("boundingBox"))
    if last_center is None or first_center is None:
        return False

    if len(a.dets) < 2:
        # No motion history — only a very close re-detection is believable.
        return _distance(last_center, first_center) <= tolerance

    # With motion history the prediction is authoritative; a large prediction
    # error means the object did not continue on its previous trajectory.
    predicted = _predict_center(a, b.first, gap_limit, diag)
    return _distance(predicted, first_center) <= tolerance


def _predict_center(
    track: _Track,
    target_time: float,
    max_step: float,
    diag: float,
) -> Tuple[float, float]:
    """Constant-velocity prediction of where *track* is at *target_time*."""
    last = track.dets[-1]
    last_center = _center(last.get("boundingBox"))
    if last_center is None:
        return (0.0, 0.0)

    if len(track.dets) < 2:
        return last_center

    last_time = float(last.get("timestamp") or 0.0)
    for previous in reversed(track.dets[:-1]):
        previous_center = _center(previous.get("boundingBox"))
        if previous_center is None:
            continue
        dt = last_time - float(previous.get("timestamp") or 0.0)
        if dt <= 1e-6:
            continue

        vx = (last_center[0] - previous_center[0]) / dt
        vy = (last_center[1] - previous_center[1]) / dt

        # Ignore implausible velocities (tracker jitter / id swaps).
        speed = math.hypot(vx, vy)
        max_speed = 4.0 * diag
        if speed > max_speed > 0:
            scale = max_speed / speed
            vx *= scale
            vy *= scale

        step = min(max(target_time - last_time, 0.0), max_step)
        return (last_center[0] + vx * step, last_center[1] + vy * step)

    return last_center


def _is_concurrent(
    a: _Track,
    b: _Track,
    iou_threshold: float,
    min_frames: int,
) -> bool:
    """True when two ids cover the same box on several common frames."""
    common = set(a.by_frame) & set(b.by_frame)
    if not common:
        return False

    matched = 0
    for frame in common:
        iou = _iou(a.by_frame[frame].get("boundingBox"),
                   b.by_frame[frame].get("boundingBox"))
        if iou >= iou_threshold:
            matched += 1

    if matched < min_frames:
        return False

    # A short duplicate id that lives inside a long track is still a duplicate.
    return matched >= 0.30 * min(len(a.by_frame), len(b.by_frame))


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def _center(box: Optional[Dict[str, float]]) -> Optional[Tuple[float, float]]:
    if not box:
        return None
    try:
        return (
            float(box["x"]) + float(box["width"]) / 2.0,
            float(box["y"]) + float(box["height"]) / 2.0,
        )
    except (KeyError, TypeError, ValueError):
        return None


def _bbox_diag(box: Optional[Dict[str, float]]) -> float:
    if not box:
        return 0.0
    try:
        return math.hypot(float(box["width"]), float(box["height"]))
    except (KeyError, TypeError, ValueError):
        return 0.0


def _bbox_area(box: Optional[Dict[str, float]]) -> float:
    if not box:
        return 0.0
    try:
        return max(0.0, float(box["width"])) * max(0.0, float(box["height"]))
    except (KeyError, TypeError, ValueError):
        return 0.0


def _iou(a: Optional[Dict[str, float]], b: Optional[Dict[str, float]]) -> float:
    if not a or not b:
        return 0.0
    try:
        ax1, ay1 = float(a["x"]), float(a["y"])
        ax2, ay2 = ax1 + float(a["width"]), ay1 + float(a["height"])
        bx1, by1 = float(b["x"]), float(b["y"])
        bx2, by2 = bx1 + float(b["width"]), by1 + float(b["height"])
    except (KeyError, TypeError, ValueError):
        return 0.0

    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0:
        return 0.0

    union = _bbox_area(a) + _bbox_area(b) - inter
    return inter / union if union > 0 else 0.0


def _distance(p: Tuple[float, float], q: Tuple[float, float]) -> float:
    return math.hypot(p[0] - q[0], p[1] - q[1])


def _median(values: List[float]) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    middle = len(ordered) // 2
    if len(ordered) % 2:
        return float(ordered[middle])
    return (ordered[middle - 1] + ordered[middle]) / 2.0


# ---------------------------------------------------------------------------
# Timing helpers
# ---------------------------------------------------------------------------

def _sampling_interval(tracks: List[_Track]) -> float:
    """Median time between consecutive sampled frames (seconds)."""
    times = sorted({round(det_time, 3)
                    for track in tracks
                    for det_time in (float(d.get("timestamp") or 0.0) for d in track.dets)})
    if len(times) < 2:
        return 2.0

    diffs = [b - a for a, b in zip(times, times[1:]) if b - a > 1e-6]
    return _median(diffs) if diffs else 2.0


def _auto_max_gap(interval: float) -> float:
    return max(MIN_MAX_GAP_SECONDS,
               min(MAX_MAX_GAP_SECONDS, MAX_GAP_INTERVALS * interval))
