"""
Face jobs: enrolling a person from a photo, searching by photo, and matching
faces found during video analysis against enrolled people.
"""
import logging
import os
import re
import shutil
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

import cv2
import numpy as np
from bson import ObjectId
from pymongo import UpdateMany, UpdateOne
from pymongo.database import Database

from .config import Config
from .face_engine import cosine_similarity, get_engine

logger = logging.getLogger(__name__)


def _progress(job_id: str, pct: int, stage: str, db: Database) -> None:
    from .job_runner import update_progress
    update_progress(job_id, pct, stage=stage, db=db)


def _save_crop(img: np.ndarray, out_path: str) -> Optional[str]:
    try:
        os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
        if cv2.imwrite(out_path, img):
            return out_path
    except Exception as exc:
        logger.warning("Could not save face crop %s: %s", out_path, exc)
    return None


# ---------------------------------------------------------------------------
# Dispatch
# ---------------------------------------------------------------------------

def process_face_job(job: Dict[str, Any], db: Database) -> None:
    kind = job.get("kind")
    if kind == "face_enroll":
        enroll_person(job, db)
    elif kind == "face_search":
        search_face(job, db)
    else:
        raise ValueError(f"Unknown face job kind: {kind}")


# ---------------------------------------------------------------------------
# Enrolment: photo → embedding on the person document
# ---------------------------------------------------------------------------

def enroll_person(job: Dict[str, Any], db: Database) -> None:
    job_id = str(job["_id"])
    payload = job.get("payload") or {}
    person_id = payload.get("personId") or job.get("personId")
    image_path = payload.get("imagePath")

    if not person_id or not image_path:
        raise ValueError("face_enroll job requires payload.personId and payload.imagePath")

    _progress(job_id, 10, "Loading photo", db)

    img = cv2.imread(image_path)
    if img is None:
        _mark_person_failed(db, person_id, "Could not read the uploaded image")
        raise ValueError(f"Could not read image: {image_path}")

    _progress(job_id, 40, "Detecting face", db)
    engine = get_engine()
    face = engine.best_face(img)
    if face is None:
        _mark_person_failed(db, person_id, "No face detected — try a clearer, front-facing photo")
        raise ValueError("No face detected in the uploaded image")

    _progress(job_id, 75, "Saving face template", db)

    portrait_path = os.path.join(Config.FACE_DIR, "people", f"{person_id}.jpg")
    crop = engine.crop_face(img, face["bbox"], margin=0.45)
    portrait = _save_crop(crop, portrait_path) if crop is not None else None

    embedding_list = [float(v) for v in face["embedding"]]
    now = datetime.now(timezone.utc)

    db.people.update_one(
        {"_id": ObjectId(person_id)},
        {"$set": {
            "status": "ready",
            "embedding": embedding_list,
            "faceScore": round(face["score"], 4),
            "thumbnailPath": portrait,
            "error": None,
            "updatedAt": now,
        }},
    )

    _progress(job_id, 90, "Matching existing face samples", db)
    matched_existing = _match_enrolled_person_to_samples(
        db,
        person_id=ObjectId(person_id),
        embedding=face["embedding"],
        source_sample_id=payload.get("sourceSampleId"),
    )

    _progress(job_id, 100, "Face registered", db)
    logger.info(
        "[%s] Enrolled person %s (score %.2f, matched %d existing sample(s)).",
        job_id, person_id, face["score"], matched_existing,
    )


def _match_enrolled_person_to_samples(
    db: Database,
    person_id: ObjectId,
    embedding: np.ndarray,
    source_sample_id: Optional[str] = None,
) -> int:
    """
    Match a newly enrolled person against already-extracted face samples for
    the same user, updating FaceSample and Detection tags without needing to
    re-run face extraction on every video.
    """
    person = db.people.find_one({"_id": person_id}, {"userId": 1, "name": 1})
    if not person or not person.get("userId"):
        return 0

    user_oid = person["userId"]
    person_name = person.get("name") or "Unknown"
    threshold = Config.FACE_MATCH_THRESHOLD

    samples = list(db.facesamples.find(
        {"userId": user_oid, "embedding.0": {"$exists": True}},
        {
            "videoId": 1, "trackId": 1, "personId": 1,
            "similarity": 1, "thumbnailPath": 1, "embedding": 1,
        },
    ).limit(50000))

    sample_updates: List[UpdateOne] = []
    detection_updates: List[UpdateOne] = []

    for sample in samples:
        is_source = source_sample_id and str(sample["_id"]) == str(source_sample_id)
        sim = cosine_similarity(embedding, sample["embedding"])
        if not is_source and sim < threshold:
            continue

        current_sim = sample.get("similarity") or 0.0
        # Only take over an already-matched sample if this is a stronger match
        # (or it was already tagged as this person / is the source sample).
        if (
            not is_source
            and sample.get("personId") is not None
            and sample.get("personId") != person_id
            and sim <= current_sim
        ):
            continue

        rounded_sim = round(max(sim, threshold) if is_source else sim, 4)
        sample_updates.append(UpdateOne(
            {"_id": sample["_id"]},
            {"$set": {
                "personId": person_id,
                "personName": person_name,
                "similarity": rounded_sim,
            }},
        ))

        if sample.get("videoId") and sample.get("trackId"):
            detection_updates.append(UpdateMany(
                {"videoId": sample["videoId"], "trackId": sample["trackId"]},
                {"$set": {"face": {
                    "thumbnailPath": sample.get("thumbnailPath"),
                    "similarity": rounded_sim,
                    "personId": person_id,
                    "personName": person_name,
                }}},
            ))

    if sample_updates:
        try:
            db.facesamples.bulk_write(sample_updates, ordered=False)
        except Exception as exc:
            logger.warning("Could not update existing face samples for %s: %s", person_id, exc)

    if detection_updates:
        try:
            db.detections.bulk_write(detection_updates, ordered=False)
        except Exception as exc:
            logger.warning("Could not update detections for %s: %s", person_id, exc)

    return len(sample_updates)


def _mark_person_failed(db: Database, person_id: str, message: str) -> None:
    try:
        db.people.update_one(
            {"_id": ObjectId(person_id)},
            {"$set": {
                "status": "failed",
                "error": message,
                "updatedAt": datetime.now(timezone.utc),
            }},
        )
    except Exception as exc:
        logger.warning("Could not mark person %s failed: %s", person_id, exc)


# ---------------------------------------------------------------------------
# Search: photo → similar enrolled people + appearances in processed videos
# ---------------------------------------------------------------------------

def search_face(job: Dict[str, Any], db: Database) -> None:
    job_id = str(job["_id"])
    payload = job.get("payload") or {}
    image_path = payload.get("imagePath")
    if not image_path:
        raise ValueError("face_search job requires payload.imagePath")

    _progress(job_id, 10, "Loading photo", db)
    img = cv2.imread(image_path)
    if img is None:
        raise ValueError(f"Could not read image: {image_path}")

    _progress(job_id, 35, "Detecting face", db)
    engine = get_engine()
    face = engine.best_face(img)
    if face is None:
        raise ValueError("No face detected in the uploaded image — try a clearer photo")

    query_embedding = face["embedding"]

    # Save the query face so the UI can show what was searched for.
    query_thumb = os.path.join(Config.FACE_DIR, "queries", f"{job_id}.jpg")
    crop = engine.crop_face(img, face["bbox"], margin=0.4)
    query_thumb_path = _save_crop(crop, query_thumb) if crop is not None else None

    _progress(job_id, 60, "Matching against registered people", db)
    user_oid = ObjectId(str(job["userId"]))
    threshold = Config.FACE_MATCH_THRESHOLD

    people = list(db.people.find({
        "userId": user_oid,
        "status": "ready",
        "embedding.0": {"$exists": True},
    }))
    people_matches = []
    for person in people:
        sim = cosine_similarity(query_embedding, person["embedding"])
        if sim >= threshold:
            people_matches.append({
                "personId": str(person["_id"]),
                "name": person.get("name", "Unknown"),
                "similarity": round(sim, 4),
                "thumbnailPath": person.get("thumbnailPath"),
            })
    people_matches.sort(key=lambda m: m["similarity"], reverse=True)

    _progress(job_id, 80, "Searching processed footage", db)

    samples = list(db.facesamples.find(
        {"userId": user_oid, "embedding.0": {"$exists": True}},
        {
            "videoId": 1, "personId": 1, "personName": 1, "trackId": 1,
            "timestamp": 1, "thumbnailPath": 1, "embedding": 1,
        },
    ).limit(50000))

    appearances = []
    for sample in samples:
        sim = cosine_similarity(query_embedding, sample["embedding"])
        if sim >= threshold:
            appearances.append({
                "sampleId": str(sample["_id"]),
                "videoId": str(sample.get("videoId")) if sample.get("videoId") else None,
                "personId": str(sample["personId"]) if sample.get("personId") else None,
                "personName": sample.get("personName"),
                "trackId": sample.get("trackId"),
                "timestamp": sample.get("timestamp"),
                "thumbnailPath": sample.get("thumbnailPath"),
                "similarity": round(sim, 4),
            })

    appearances.sort(key=lambda a: a["similarity"], reverse=True)
    appearances = appearances[:60]

    # Attach video metadata so the UI can render a useful card.
    video_ids = list({ObjectId(a["videoId"]) for a in appearances if a["videoId"]})
    videos = {}
    if video_ids:
        for v in db.videos.find(
            {"_id": {"$in": video_ids}},
            {"originalName": 1, "cameraName": 1, "location": 1, "duration": 1},
        ):
            videos[str(v["_id"])] = {
                "originalName": v.get("originalName"),
                "cameraName": v.get("cameraName"),
                "location": v.get("location"),
                "duration": v.get("duration"),
            }
    for appearance in appearances:
        appearance["video"] = videos.get(appearance["videoId"])

    results = {
        "queryThumbnailPath": query_thumb_path,
        "faceScore": round(face["score"], 4),
        "threshold": threshold,
        "people": people_matches[:5],
        "appearances": appearances,
        "appearancesScanned": len(samples),
    }

    db.jobs.update_one(
        {"_id": ObjectId(job_id)},
        {"$set": {
            "results": results,
            "progress": 100,
            "stage": "Complete",
            "status": "completed",
            "completedAt": datetime.now(timezone.utc),
            "updatedAt": datetime.now(timezone.utc),
        }},
    )
    logger.info(
        "[%s] Face search: %d people, %d appearances (scanned %d).",
        job_id, len(people_matches), len(appearances), len(samples),
    )


# ---------------------------------------------------------------------------
# Video pipeline: find faces in person crops, then match + save
# ---------------------------------------------------------------------------

def _evenly_spaced(items: List[Any], count: int) -> List[Any]:
    """Pick at most *count* items spread evenly across the list."""
    if count <= 0 or not items:
        return []
    if len(items) <= count:
        return items
    step = len(items) / float(count)
    return [items[min(len(items) - 1, int(i * step))] for i in range(count)]


def _safe_name(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]", "_", str(value))[:60]


def analyse_video_faces(
    detections: List[Dict[str, Any]],
    job_id: str,
    cancel_check: Optional[Callable[[], bool]] = None,
) -> List[Dict[str, Any]]:
    """
    Look for one good face per person track.

    The pipeline already wrote a JPEG crop of every person detection, so this
    reads those crops instead of re-decoding the video. Up to
    FACE_SAMPLES_PER_TRACK crops are tried per track and the highest-scoring
    face wins.

    Returns hits: {trackId, frameNumber, timestamp, embedding, score,
    thumbnailPath}. No database writes — the caller decides whether to persist.
    """
    if not Config.FACE_ENABLED or not detections:
        return []

    engine = get_engine()
    if not engine.enabled:
        return []

    by_track: Dict[str, List[Dict[str, Any]]] = {}
    for det in detections:
        if det.get("objectType") != "person":
            continue
        if not det.get("thumbnailPath"):
            continue
        by_track.setdefault(str(det.get("trackId")), []).append(det)

    if not by_track:
        return []

    out_dir = os.path.join(Config.FACE_DIR, "samples", job_id)
    os.makedirs(out_dir, exist_ok=True)

    hits: List[Dict[str, Any]] = []
    for track_id, items in by_track.items():
        if cancel_check and cancel_check():
            logger.info("Face analysis cancelled for job %s.", job_id)
            return hits

        items.sort(key=lambda d: (d.get("frameNumber") or 0))
        best: Optional[Dict[str, Any]] = None

        for det in _evenly_spaced(items, Config.FACE_SAMPLES_PER_TRACK):
            img = cv2.imread(det["thumbnailPath"])
            if img is None:
                continue
            face = engine.best_face(img)
            if face is None:
                continue
            if best is None or face["score"] > best["score"]:
                best = {**face, "_det": det}

        if best is None:
            continue

        det = best["_det"]
        img = cv2.imread(det["thumbnailPath"])
        if img is None:
            continue
        crop = engine.crop_face(img, best["bbox"], margin=0.5)
        if crop is None:
            continue

        filename = f"{_safe_name(track_id)}_{det.get('frameNumber', 0):06d}.jpg"
        thumb_path = os.path.join(out_dir, filename)
        os.makedirs(os.path.dirname(thumb_path), exist_ok=True)
        if not cv2.imwrite(thumb_path, crop, [cv2.IMWRITE_JPEG_QUALITY, 90]):
            continue

        hits.append({
            "trackId": track_id,
            "frameNumber": det.get("frameNumber"),
            "timestamp": det.get("timestamp"),
            "embedding": [float(v) for v in best["embedding"]],
            "score": float(best["score"]),
            "thumbnailPath": thumb_path,
        })

    logger.info(
        "Face analysis for job %s: %d face(s) from %d person track(s).",
        job_id, len(hits), len(by_track),
    )
    return hits


def match_and_save_video_faces(
    db: Database,
    user_id: str,
    video_id: str,
    job_id: str,
    hits: List[Dict[str, Any]],
) -> int:
    """
    Persist face samples found during analysis and tag the matching detections.

    *hits* items: {trackId, frameNumber, timestamp, embedding, score, thumbnailPath}
    """
    if not hits:
        return 0

    try:
        user_oid = ObjectId(str(user_id))
        video_oid = ObjectId(str(video_id))
        job_oid = ObjectId(str(job_id))
    except Exception:
        return 0

    people = list(db.people.find({
        "userId": user_oid,
        "status": "ready",
        "embedding.0": {"$exists": True},
    }))
    threshold = Config.FACE_MATCH_THRESHOLD
    now = datetime.now(timezone.utc)

    samples = []
    detection_updates = []

    for hit in hits:
        embedding = np.asarray(hit["embedding"], dtype=np.float32)

        best_id = None
        best_name = None
        best_sim = 0.0
        for person in people:
            sim = cosine_similarity(embedding, person["embedding"])
            if sim > best_sim:
                best_sim = sim
                best_id = person["_id"]
                best_name = person.get("name")

        matched = best_sim >= threshold
        person_id = best_id if matched else None
        person_name = best_name if matched else None
        similarity = round(best_sim, 4) if matched else None

        samples.append({
            "userId": user_oid,
            "personId": person_id,
            "personName": person_name,
            "videoId": video_oid,
            "jobId": job_oid,
            "trackId": hit.get("trackId"),
            "frameNumber": hit.get("frameNumber"),
            "timestamp": hit.get("timestamp"),
            "embedding": [float(v) for v in embedding],
            "thumbnailPath": hit.get("thumbnailPath"),
            "score": round(float(hit.get("score", 0)), 4),
            "similarity": similarity,
            "source": "video",
            "createdAt": now,
        })

        detection_updates.append(UpdateMany(
            {
                "videoId": video_oid,
                "trackId": hit.get("trackId"),
            },
            {"$set": {"face": {
                "thumbnailPath": hit.get("thumbnailPath"),
                "similarity": similarity,
                "personId": person_id,
                "personName": person_name,
            }}},
        ))

    if samples:
        try:
            db.facesamples.insert_many(samples, ordered=False)
        except Exception as exc:
            logger.warning("Could not save face samples: %s", exc)

    if detection_updates:
        try:
            db.detections.bulk_write(detection_updates, ordered=False)
        except Exception as exc:
            logger.warning("Could not tag detections with face matches: %s", exc)

    matched_count = sum(1 for s in samples if s["personId"] is not None)
    logger.info("Face samples: %d saved, %d matched to registered people.", len(samples), matched_count)
    return matched_count


# ---------------------------------------------------------------------------
# Lightweight pass: extract faces from an already-processed video
# ---------------------------------------------------------------------------

def extract_faces_from_video(job: Dict[str, Any], db: Database) -> int:
    """
    Read the detections already stored for a video, run face detection on the
    person crops, and save/match face samples. Does not re-run YOLO or touch
    detections, incidents, or clips.
    """
    from .job_runner import update_progress

    job_id = str(job["_id"])
    video_id = str(job["videoId"])
    user_id = str(job["userId"])

    update_progress(job_id, 5, stage="Loading detections", db=db)

    detections = list(db.detections.find({"videoId": ObjectId(video_id)}))
    if not detections:
        raise ValueError("No detections found for this video; process it first.")

    update_progress(job_id, 15, stage=f"Analysing {len(detections)} detections", db=db)

    def cancel():
        from .job_runner import cancel_check
        return cancel_check(job_id, db)

    hits = analyse_video_faces(detections, job_id, cancel_check=cancel)

    update_progress(job_id, 60, stage="Matching against registered people", db=db)

    # Replace any face samples from a previous extraction pass.
    db.facesamples.delete_many({"videoId": ObjectId(video_id)})
    try:
        for j in db.jobs.find({"videoId": ObjectId(video_id)}, {"_id": 1}):
            # Never delete the directory that this run is about to populate:
            # analyse_video_faces() already wrote the crops there.
            if str(j["_id"]) == str(job_id):
                continue
            # And never delete one that still backs face samples in the database.
            if db.facesamples.count_documents({"jobId": j["_id"]}, limit=1):
                continue
            sample_dir = os.path.join(Config.FACE_DIR, "samples", str(j["_id"]))
            if os.path.isdir(sample_dir):
                shutil.rmtree(sample_dir, ignore_errors=True)
    except Exception as exc:
        logger.warning("Could not remove old face sample dirs: %s", exc)

    if cancel():
        update_progress(job_id, 60, stage="Cancelled", status="cancelled", db=db)
        raise ValueError("Cancelled")

    # Clear stale face tags before applying the fresh matches.
    db.detections.update_many({"videoId": ObjectId(video_id)}, {"$unset": {"face": ""}})
    matched = match_and_save_video_faces(db, user_id, video_id, job_id, hits)

    update_progress(job_id, 100, stage="Complete", status="completed", db=db)
    logger.info(
        "Face extraction for video %s: %d face(s), %d matched.",
        video_id, len(hits), matched,
    )
    return matched
