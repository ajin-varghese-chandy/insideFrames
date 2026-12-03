"""
Persistence helpers: saving detections, thumbnails, and video status to MongoDB.
"""
import logging
import os
import shutil
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import cv2
import numpy as np
from bson import ObjectId
from pymongo.database import Database

from .config import Config

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Detection persistence
# ---------------------------------------------------------------------------

def save_detection(db: Database, detection_data: Dict[str, Any]) -> str:
    """
    Insert a single detection document.  Returns the inserted _id as a string.
    """
    result = db.detections.insert_one(detection_data)
    return str(result.inserted_id)


def bulk_save_detections(
    db: Database,
    detections_list: List[Dict[str, Any]],
) -> int:
    """
    Insert many detection documents in one round-trip.
    Returns the number of inserted documents (0 if list is empty).
    """
    if not detections_list:
        return 0
    result = db.detections.insert_many(detections_list, ordered=False)
    count = len(result.inserted_ids)
    logger.info("Bulk-inserted %d detections.", count)
    return count


def bulk_save_incidents(db: Database, incidents_list: List[Dict[str, Any]]) -> int:
    """Insert incident documents in one round-trip."""
    if not incidents_list:
        return 0
    result = db.incidents.insert_many(incidents_list, ordered=False)
    logger.info("Bulk-inserted %d incidents.", len(result.inserted_ids))
    return len(result.inserted_ids)


def save_transcript(
    db: Database,
    video_id: str,
    job_id: str,
    user_id: Optional[str],
    transcript: Dict[str, Any],
) -> None:
    """
    Upsert the speech transcript for a video and mirror its state on the video
    document. The worker replaces the previous transcript on every successful
    run so a reprocess never leaves two competing versions.
    """
    now = datetime.now(timezone.utc)
    oid = ObjectId(video_id)
    segments = transcript.get("segments") or []
    text = transcript.get("text") or ""

    doc: Dict[str, Any] = {
        "videoId": oid,
        "jobId": ObjectId(job_id),
        "userId": ObjectId(user_id) if user_id else None,
        "language": transcript.get("language"),
        "languageProbability": transcript.get("languageProbability"),
        "duration": transcript.get("duration"),
        "model": transcript.get("model"),
        "text": text,
        "segments": segments,
        "segmentCount": len(segments),
        "wordCount": transcript.get("wordCount", len(text.split())),
        "updatedAt": now,
    }

    db.transcripts.update_one(
        {"videoId": oid},
        {"$set": doc, "$setOnInsert": {"createdAt": now}},
        upsert=True,
    )

    db.videos.update_one(
        {"_id": oid},
        {
            "$set": {
                "hasTranscript": bool(text),
                "transcriptStatus": "completed",
                "transcriptLanguage": transcript.get("language"),
                "transcriptSegmentCount": len(segments),
            },
            "$unset": {"transcriptError": ""},
        },
    )
    logger.info(
        "Saved transcript for video %s: %d segment(s), %d word(s).",
        video_id, len(segments), len(text.split()),
    )


def purge_previous_results(db: Database, video_id: str, current_job_id: str = None) -> Dict[str, int]:
    """
    Delete detections/incidents belonging to earlier analysis runs of a video.

    Re-analysing a video must replace its results, not append a second set on
    top of the old one (which duplicated detections and incidents on every
    reprocess).
    """
    oid = ObjectId(video_id)
    removed_detections = db.detections.delete_many({"videoId": oid}).deleted_count
    removed_incidents = db.incidents.delete_many({"videoId": oid}).deleted_count
    removed_faces = db.facesamples.delete_many({"videoId": oid}).deleted_count

    # Clean up face crops saved for earlier runs of this video.
    try:
        for job in db.jobs.find({"videoId": oid}, {"_id": 1}):
            jid = str(job["_id"])
            if current_job_id and jid == str(current_job_id):
                continue
            # Never delete a directory that still backs face samples. If the
            # database delete above missed a row (or the samples were written by
            # another pass), removing the files would leave broken thumbnails.
            if db.facesamples.count_documents({"jobId": job["_id"]}, limit=1):
                continue
            sample_dir = os.path.join(Config.FACE_DIR, "samples", jid)
            if os.path.isdir(sample_dir):
                shutil.rmtree(sample_dir, ignore_errors=True)
    except Exception as exc:
        logger.warning("Could not remove face sample dirs for video %s: %s", video_id, exc)

    if removed_detections or removed_incidents or removed_faces:
        logger.info(
            "Purged previous results for video %s: %d detections, %d incidents, %d faces.",
            video_id, removed_detections, removed_incidents, removed_faces,
        )
    return {
        "detections": removed_detections,
        "incidents": removed_incidents,
        "faces": removed_faces,
    }


# ---------------------------------------------------------------------------
# Thumbnail persistence
# ---------------------------------------------------------------------------

def save_thumbnail(
    frame: np.ndarray,
    bbox: List[float],
    output_path: str,
) -> bool:
    """
    Crop *bbox* from *frame* and write a JPEG to *output_path*.

    Returns True on success, False if the crop is degenerate.
    """
    h_frame, w_frame = frame.shape[:2]
    x, y, w, h = [int(v) for v in bbox]

    x1, x2 = max(0, x), min(w_frame, x + w)
    y1, y2 = max(0, y), min(h_frame, y + h)

    if x2 <= x1 or y2 <= y1:
        logger.warning("Degenerate bbox, skipping thumbnail: %s", bbox)
        return False

    crop = frame[y1:y2, x1:x2]
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)

    success = cv2.imwrite(output_path, crop, [cv2.IMWRITE_JPEG_QUALITY, 85])
    if not success:
        logger.error("cv2.imwrite failed for %s", output_path)
    return success


# ---------------------------------------------------------------------------
# Video document updates
# ---------------------------------------------------------------------------

def update_video_status(
    db: Database,
    video_id: str,
    status: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    """
    Update the processingStatus (and optional metadata fields) of a video document.
    """
    update: Dict[str, Any] = {"processingStatus": status}
    if metadata:
        update.update(metadata)

    db.videos.update_one(
        {"_id": ObjectId(video_id)},
        {"$set": update},
    )
    logger.debug("Video %s → processingStatus=%s", video_id, status)
