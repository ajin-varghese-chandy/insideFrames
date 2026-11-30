"""
Checks for worker fixes:
  - Animal COCO classes map to 'animal' (matching Detection schema & Search UI)
  - Enrolling a person retroactively matches existing FaceSample rows and
    updates all detections in matching tracks via UpdateMany.
"""
import os
import sys

import numpy as np
from bson import ObjectId
from pymongo import UpdateMany

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from src.face_tasks import _match_enrolled_person_to_samples
from src.object_detector import SUPPORTED_CLASS_MAP


def test_animal_class_mapping():
    for coco_name in ("bird", "cat", "dog", "horse", "sheep", "cow", "bear"):
        assert SUPPORTED_CLASS_MAP.get(coco_name) == "animal", (
            f"Expected {coco_name} -> animal, got {SUPPORTED_CLASS_MAP.get(coco_name)}"
        )
    assert SUPPORTED_CLASS_MAP["person"] == "person"
    assert SUPPORTED_CLASS_MAP["car"] == "car"


class _FakeCollection:
    def __init__(self, docs):
        self.docs = docs
        self.bulk_ops = []

    def find_one(self, query, projection=None):
        for d in self.docs:
            if d.get("_id") == query.get("_id"):
                return d
        return None

    def find(self, query, projection=None):
        class _Cursor(list):
            def limit(self, n):
                return self[:n]
        return _Cursor(self.docs)

    def bulk_write(self, ops, ordered=False):
        self.bulk_ops.extend(ops)


class _FakeDB:
    def __init__(self, people, facesamples):
        self.people = _FakeCollection(people)
        self.facesamples = _FakeCollection(facesamples)
        self.detections = _FakeCollection([])


def test_retroactive_face_matching():
    user_id = ObjectId()
    person_id = ObjectId()
    other_person_id = ObjectId()
    video_id = ObjectId()
    sample_match_id = ObjectId()
    sample_source_id = ObjectId()
    sample_stronger_other_id = ObjectId()

    emb = np.zeros(128, dtype=np.float32)
    emb[0] = 1.0

    other_emb = np.zeros(128, dtype=np.float32)
    other_emb[0] = 0.6
    other_emb[1] = 0.8

    db = _FakeDB(
        people=[{"_id": person_id, "userId": user_id, "name": "Alice"}],
        facesamples=[
            # Unmatched sample that matches Alice strongly
            {
                "_id": sample_match_id,
                "userId": user_id,
                "videoId": video_id,
                "trackId": "t-1",
                "personId": None,
                "similarity": None,
                "thumbnailPath": "faces/samples/j/t-1.jpg",
                "embedding": emb.tolist(),
            },
            # Source sample used to enroll Alice (even with lower cosine sim)
            {
                "_id": sample_source_id,
                "userId": user_id,
                "videoId": video_id,
                "trackId": "t-2",
                "personId": None,
                "similarity": None,
                "thumbnailPath": "faces/samples/j/t-2.jpg",
                "embedding": np.zeros(128, dtype=np.float32).tolist(),
            },
            # Sample already matched to someone else with higher similarity (0.99 > 0.6)
            {
                "_id": sample_stronger_other_id,
                "userId": user_id,
                "videoId": video_id,
                "trackId": "t-3",
                "personId": other_person_id,
                "similarity": 0.99,
                "thumbnailPath": "faces/samples/j/t-3.jpg",
                "embedding": other_emb.tolist(),
            },
        ],
    )

    matched = _match_enrolled_person_to_samples(
        db, person_id=person_id, embedding=emb, source_sample_id=str(sample_source_id)
    )
    assert matched == 2, f"Expected 2 matched samples, got {matched}"
    assert len(db.facesamples.bulk_ops) == 2
    assert len(db.detections.bulk_ops) == 2
    assert all(isinstance(op, UpdateMany) for op in db.detections.bulk_ops)


if __name__ == "__main__":
    test_animal_class_mapping()
    test_retroactive_face_matching()
    print("All worker fix checks passed.")
