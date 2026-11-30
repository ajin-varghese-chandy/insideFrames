"""
Standalone checks for the duplicate-track merger.

No pytest required — run with:  python worker/test_track_merger.py

Uses synthetic detections only (no database, no model), covering the cases
that matter for the Events tab:

  * one object split into two ids after a gap           → merge
  * two ids alive on the same box at the same time      → merge
  * a chain of three fragments of one object            → merge
  * two people in different clothes at the same place   → keep apart
  * a fragment that reappears far away                  → keep apart
  * a fragment that reappears much later                → keep apart
  * a person and a vehicle at the same place            → keep apart
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from src.track_merger import merge_duplicate_tracks


def det(track_id, timestamp, frame, x, y=100, w=60, h=120,
        object_type="person", **attributes):
    return {
        "trackId": track_id,
        "timestamp": timestamp,
        "frameNumber": frame,
        "objectType": object_type,
        "boundingBox": {"x": x, "y": y, "width": w, "height": h},
        "attributes": attributes,
    }


def track_ids(detections):
    return [d["trackId"] for d in detections]


def check(name, detections, expected_tracks):
    stats = merge_duplicate_tracks(detections)
    found = len(set(track_ids(detections)))
    status = "ok " if found == expected_tracks else "FAIL"
    print(f"[{status}] {name}: {found} track(s) "
          f"(groups merged {stats.groups_merged}, records {stats.records_reassigned})")
    if found != expected_tracks:
        print("       track ids:", track_ids(detections))
        raise SystemExit(1)


# 1. Fragmented person: id 1 ends at t=4, id 2 resumes at t=8 a little further on.
check(
    "fragment after a gap",
    [
        det("1", 0, 0, 100), det("1", 2, 1, 110), det("1", 4, 2, 120),
        det("2", 8, 4, 150), det("2", 10, 5, 160),
    ],
    expected_tracks=1,
)

# 2. Two ids covering the same box on the same frames (tracker reset).
check(
    "concurrent duplicate ids",
    [
        det("3", 0, 0, 100), det("3", 2, 1, 100), det("3", 4, 2, 100),
        det("4", 0, 0, 102), det("4", 2, 1, 101), det("4", 4, 2, 100),
    ],
    expected_tracks=1,
)

# 3. Three consecutive fragments of one object.
check(
    "chain of three fragments",
    [det("13", 0, 0, 100), det("14", 3, 1, 120), det("15", 6, 2, 140)],
    expected_tracks=1,
)

# 4. Two different people (different shirt colours) at the same place/time.
check(
    "different people, different clothes",
    [
        det("5", 0, 0, 100, shirtColor="red"),
        det("5", 2, 1, 105, shirtColor="red"),
        det("6", 0, 0, 102, shirtColor="blue"),
        det("6", 2, 1, 103, shirtColor="blue"),
    ],
    expected_tracks=2,
)

# 5. A fragment that reappears on the other side of the frame.
check(
    "far-away fragment",
    [det("7", 0, 0, 10), det("7", 2, 1, 10), det("8", 4, 2, 600)],
    expected_tracks=2,
)

# 6. A fragment that reappears much later.
check(
    "fragment after a long gap",
    [det("11", 0, 0, 100), det("12", 40, 20, 100)],
    expected_tracks=2,
)

# 7. Different object types at the same place.
check(
    "person vs vehicle",
    [
        det("9", 0, 0, 100, object_type="person"),
        det("10", 2, 1, 100, object_type="car"),
    ],
    expected_tracks=2,
)

print("\nAll track-merger checks passed.")
