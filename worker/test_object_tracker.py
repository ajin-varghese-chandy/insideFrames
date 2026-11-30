"""
Standalone checks for the per-class ByteTrack wrapper.

No pytest required — run with:  python worker/test_object_tracker.py

ByteTrack matches on IoU only, so a single class-agnostic tracker lets a person
walking in front of a parked car take over the car's id.  The wrapper keeps one
tracker per object class, which these checks verify:

  * a person never inherits a car's id,
  * an occluded car comes back under its original id,
  * ids stay unique across classes.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from src.object_detector import Detection
from src.object_tracker import ByteTrackWrapper

FRAME = np.zeros((480, 640, 3), dtype=np.uint8)


def det(class_name, box, confidence=0.9):
    return Detection(class_name=class_name, bbox=list(box), confidence=confidence)


# A car parked at x=100..300 with a person walking across its box, then the car
# detected again after being hidden for a few frames.
FRAMES = [
    [det("car", (100, 100, 200, 100)), det("person", (500, 100, 60, 120))],
    [det("person", (150, 100, 60, 120))],       # person over the car's box
    [det("person", (250, 100, 60, 120))],       # still over it
    [det("car", (102, 100, 200, 100))],         # car detected again
    [det("car", (104, 100, 200, 100)), det("person", (400, 100, 60, 120))],
]


def main():
    tracker = ByteTrackWrapper()
    ids_by_class = {}

    for index, detections in enumerate(FRAMES):
        tracked = tracker.update(detections, FRAME)
        pairs = [(d.class_name, d.track_id) for d in tracked]
        print(f"frame {index}: {pairs}")
        for class_name, track_id in pairs:
            assert track_id is not None, f"frame {index}: {class_name} has no id"
            ids_by_class.setdefault(class_name, set()).add(track_id)

    print("ids by class:", ids_by_class)
    assert ids_by_class.get("car"), "the car should be tracked"
    assert ids_by_class.get("person"), "the person should be tracked"
    assert len(ids_by_class["car"]) == 1, "the car must keep one id across the gap"
    assert ids_by_class["car"].isdisjoint(ids_by_class["person"]), \
        "a track id must never be shared between object classes"

    print("\nAll tracker checks passed.")


if __name__ == "__main__":
    main()
