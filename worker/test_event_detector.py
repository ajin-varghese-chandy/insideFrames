"""
Standalone checks for incident detection heuristics.

No database and no model required — run with:

    python worker/test_event_detector.py

Synthetic detections cover the cases that matter for precision:

  * a real fall (upright → stays down)                → 1 fall
  * crouching / sitting                               → no incident
  * a one-frame bbox glitch                           → no incident
  * a person already lying when the video starts      → no incident
  * a person too small for a reliable aspect ratio    → no incident
  * a rear-end collision with heavy overlap           → 1 accident
  * two vehicles passing each other                   → no accident
  * two parked cars with overlapping boxes            → no accident
  * duplicate detections of one moving vehicle        → no accident
  * two collision pairs of the same pile-up           → merged into one
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from src.event_detector import _merge_collision_events, detect_events

VIDEO_ID = "64b000000000000000000000"


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def det(track_id, timestamp, frame, x, y, w, h, object_type="person", conf=0.9):
    return {
        "trackId": track_id,
        "timestamp": float(timestamp),
        "frameNumber": frame,
        "objectType": object_type,
        "boundingBox": {
            "x": float(x),
            "y": float(y),
            "width": float(w),
            "height": float(h),
        },
        "frameSize": {"width": 1280, "height": 720},
        "confidence": float(conf),
    }


def run(detections):
    with tempfile.TemporaryDirectory() as thumbs_dir:
        return detect_events(
            detections,
            thumbs_dir,
            db=None,
            job_id="test-job",
            video_id=VIDEO_ID,
            persist=False,
        )


def check(name, detections, expected_types, assertions=None):
    incidents = run(detections)
    types = [inc["type"] for inc in incidents]
    ok = types == expected_types
    print(f"[{'ok  ' if ok else 'FAIL'}] {name}: {types or 'no incidents'}")
    if not ok:
        for inc in incidents:
            print("       ", inc)
        raise SystemExit(1)
    if assertions:
        assertions(incidents)
    return incidents


# 1. True fall: upright for three samples, then horizontal for two.
check(
    "real fall",
    [
        det("fall-1", 0, 0, 500, 300, 60, 150),
        det("fall-1", 2, 1, 505, 305, 60, 148),
        det("fall-1", 4, 2, 510, 310, 62, 146),
        det("fall-1", 6, 3, 500, 380, 150, 80),
        det("fall-1", 8, 4, 498, 382, 155, 76),
    ],
    ["fall"],
    lambda inc: (
        _assert(inc[0]["timestamp"] == 5.0, f"onset should be the fall midpoint, got {inc[0]['timestamp']}"),
        _assert(inc[0]["endTime"] >= 9.5, f"window should cover the lying samples, got {inc[0]['endTime']}"),
        _assert(inc[0]["confidence"] >= 0.6, f"confidence too low: {inc[0]['confidence']}"),
    ),
)

# 2. Crouching: box changes but never becomes horizontal.
check(
    "crouch is not a fall",
    [
        det("crouch", 0, 0, 500, 300, 60, 150),
        det("crouch", 2, 1, 505, 305, 60, 148),
        det("crouch", 4, 2, 505, 350, 90, 100),
        det("crouch", 6, 3, 505, 360, 100, 95),
    ],
    [],
)

# 3. One-frame tracker glitch followed by an upright box again.
check(
    "one-frame glitch",
    [
        det("glitch", 0, 0, 500, 300, 60, 150),
        det("glitch", 2, 1, 505, 305, 60, 148),
        det("glitch", 4, 2, 510, 310, 62, 146),
        det("glitch", 6, 3, 500, 380, 140, 80),
        det("glitch", 8, 4, 505, 305, 60, 148),
    ],
    [],
)

# 4. Already on the ground at the beginning — no fall transition.
check(
    "already lying",
    [
        det("ground", 0, 0, 500, 380, 150, 80),
        det("ground", 2, 1, 498, 382, 155, 76),
        det("ground", 4, 2, 497, 383, 156, 75),
    ],
    [],
)

# 5. Far-away person: boxes are too small for orientation to be reliable.
check(
    "tiny person",
    [
        det("tiny", 0, 0, 500, 300, 12, 30),
        det("tiny", 2, 1, 500, 305, 12, 29),
        det("tiny", 4, 2, 500, 330, 30, 16),
        det("tiny", 6, 3, 500, 332, 31, 15),
    ],
    [],
)

# 6. Real rear-end collision: car A approaches, overlaps a stopped car, slows.
check(
    "rear-end collision",
    [
        det("carA", 0, 0, 100, 300, 120, 80, "car"),
        det("carA", 2, 1, 180, 300, 120, 80, "car"),
        det("carA", 4, 2, 260, 300, 120, 80, "car"),
        det("carA", 6, 3, 320, 300, 120, 80, "car"),
        det("carA", 8, 4, 390, 300, 120, 80, "car"),
        det("carA", 10, 5, 395, 300, 120, 80, "car"),
        det("carB", 0, 0, 380, 300, 120, 80, "car"),
        det("carB", 2, 1, 380, 300, 120, 80, "car"),
        det("carB", 4, 2, 380, 300, 120, 80, "car"),
        det("carB", 6, 3, 380, 300, 120, 80, "car"),
        det("carB", 8, 4, 380, 300, 120, 80, "car"),
        det("carB", 10, 5, 380, 300, 120, 80, "car"),
    ],
    ["accident"],
    lambda inc: (
        _assert(set(inc[0]["involvedTrackIds"]) == {"carA", "carB"}, "both cars should be involved"),
        _assert(inc[0]["timestamp"] <= 5.0, f"impact should be near the overlap onset, got {inc[0]['timestamp']}"),
        _assert(inc[0]["confidence"] >= 0.55, f"confidence too low: {inc[0]['confidence']}"),
    ),
)

# 7. Two vehicles passing in opposite directions — one sampled overlap, no slow-down.
check(
    "passing vehicles",
    [
        det("passA", t, i, x, 300, 120, 80, "car")
        for i, (t, x) in enumerate(((0, 100), (2, 220), (4, 340), (6, 460), (8, 580)))
    ] + [
        det("passB", t, i, x, 300, 120, 80, "car")
        for i, (t, x) in enumerate(((0, 1020), (2, 820), (4, 620), (6, 480), (8, 280)))
    ],
    [],
)

# 8. Parked cars whose boxes overlap due to perspective — nothing moves.
check(
    "parked overlapping cars",
    [
        det("park1", t, i, 380, 300, 120, 80, "car")
        for i, t in enumerate((0, 2, 4, 6))
    ] + [
        det("park2", t, i, 440, 300, 120, 80, "car")
        for i, t in enumerate((0, 2, 4, 6))
    ],
    [],
)

# 9. Duplicate detections of one moving vehicle (two ids on the same box).
check(
    "duplicate vehicle ids",
    [
        det("dup1", t, i, x, 300, 120, 80, "car")
        for i, (t, x) in enumerate(((0, 100), (2, 180), (4, 260), (6, 330)))
    ] + [
        det("dup2", t, i, x + 3, 300, 122, 81, "car")
        for i, (t, x) in enumerate(((0, 100), (2, 180), (4, 260), (6, 330)))
    ],
    [],
)

# 10. A three-car pile-up: two pair events that share a track are one incident.
merged = _merge_collision_events(
    [
        {
            "type": "accident",
            "timestamp": 6.0,
            "endTime": 11.0,
            "involvedTrackIds": ["a", "b"],
            "confidence": 0.7,
            "severity": "high",
            "description": "pair a-b",
        },
        {
            "type": "accident",
            "timestamp": 6.5,
            "endTime": 11.0,
            "involvedTrackIds": ["b", "c"],
            "confidence": 0.8,
            "severity": "high",
            "description": "pair b-c",
        },
        {
            "type": "fall",
            "timestamp": 1.0,
            "endTime": 6.0,
            "involvedTrackIds": ["walker"],
            "confidence": 0.9,
            "severity": "critical",
            "description": "unrelated fall",
        },
    ],
    interval=2.0,
)
accident_events = [e for e in merged if e["type"] == "accident"]
_assert(len(accident_events) == 1, "pile-up pairs should collapse into one accident")
_assert(
    set(accident_events[0]["involvedTrackIds"]) == {"a", "b", "c"},
    "the merged incident should list all three vehicles",
)
_assert(len(merged) == 2, "the unrelated fall must stay separate")
print("[ok  ] pile-up clustering: 2 pair events -> 1 accident")


print("\nAll incident-detection checks passed.")
