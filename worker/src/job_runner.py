"""
Job lifecycle management: claiming jobs, updating progress/stage,
cancellation checks, and pipeline orchestration.
"""
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from bson import ObjectId
from pymongo.database import Database

logger = logging.getLogger(__name__)

# A job whose progress has not been written for this long is assumed to belong
# to a dead worker and is put back on the queue.
STALE_JOB_MINUTES = int(os.getenv("JOB_STALE_MINUTES", "15"))


# ---------------------------------------------------------------------------
# Job claiming
# ---------------------------------------------------------------------------

def claim_job(db: Database) -> Optional[Dict[str, Any]]:
    """Atomically claim one queued job (oldest first)."""
    now = datetime.now(timezone.utc)
    job = db.jobs.find_one_and_update(
        {"status": "queued"},
        {"$set": {
            "status":    "processing",
            "claimedAt": now,
            "workerPid": os.getpid(),
            "updatedAt": now,
        }},
        sort=[("createdAt", 1)],
        return_document=False,
    )
    if job:
        logger.info("Claimed job %s (video=%s)", job["_id"], job.get("videoId"))
    return job


# ---------------------------------------------------------------------------
# Progress / stage updates
# ---------------------------------------------------------------------------

def update_progress(
    job_id: str,
    progress: int,
    *,
    stage: Optional[str] = None,
    status: Optional[str] = None,
    db: Database,
) -> None:
    """
    Update progress (0-100), and optionally stage label and status.

    stage examples:
      "Extracting metadata"
      "Generating thumbnail"
      "Extracting frames"
      "Loading AI model"
      "Detecting objects · frame 12 / 48"
      "Saving results"
      "Complete"
    """
    fields: Dict[str, Any] = {
        "progress":  progress,
        "updatedAt": datetime.now(timezone.utc),
    }
    if stage  is not None: fields["stage"]  = stage
    if status is not None: fields["status"] = status

    db.jobs.update_one(
        {"_id": ObjectId(job_id)},
        {"$set": fields},
    )
    logger.debug("Job %s — %d%% [%s] %s", job_id, progress, stage or "", status or "")


def cancel_check(job_id: str, db: Database) -> bool:
    """Return True if the job has been externally cancelled."""
    doc = db.jobs.find_one({"_id": ObjectId(job_id)}, {"status": 1})
    if doc and doc.get("status") == "cancelled":
        logger.info("Cancellation detected for job %s.", job_id)
        return True
    return False


# ---------------------------------------------------------------------------
# Stale-job recovery
# ---------------------------------------------------------------------------

def requeue_stale_jobs(db: Database) -> int:
    """
    Return jobs stuck in `processing` (dead worker, OOM kill, container
    restart) to the queue. Progress updates bump `updatedAt`, so a job that is
    genuinely running is never considered stale.

    Returns the number of jobs requeued.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=STALE_JOB_MINUTES)

    stale = list(db.jobs.find(
        {"status": "processing", "updatedAt": {"$lt": cutoff}},
        {"_id": 1, "videoId": 1},
    ))
    if not stale:
        return 0

    requeued = 0
    now = datetime.now(timezone.utc)
    for job in stale:
        result = db.jobs.update_one(
            {"_id": job["_id"], "status": "processing"},
            {
                "$set": {
                    "status":     "queued",
                    "stage":      "Requeued after stale worker timeout",
                    "errorLog":   f"Previous worker stopped responding for more than {STALE_JOB_MINUTES} minutes",
                    "claimedAt":  None,
                    "workerPid":  None,
                    "updatedAt":  now,
                }
            },
        )
        if not result.modified_count:
            continue

        if job.get("videoId"):
            db.videos.update_one(
                {"_id": job["videoId"], "processingStatus": "processing"},
                {"$set": {"processingStatus": "queued"}},
            )
        logger.warning("Requeued stale job %s", job["_id"])
        requeued += 1

    return requeued


# ---------------------------------------------------------------------------
# Orchestrator
# ---------------------------------------------------------------------------

def run_job(job: Dict[str, Any], db: Database) -> None:
    job_id = str(job["_id"])
    kind = job.get("kind") or "video"
    logger.info("Starting job %s (kind=%s)", job_id, kind)
    update_progress(job_id, 0, stage="Starting", db=db)

    if kind in ("face_enroll", "face_search"):
        from .face_tasks import process_face_job
        process_face_job(job, db)
        # face_search sets its own final state; this is a no-op overwrite for
        # it and the completion signal for face_enroll.
        update_progress(job_id, 100, stage="Complete", status="completed", db=db)
        logger.info("Job %s finished successfully.", job_id)
        return

    if kind == "face_extract":
        from .face_tasks import extract_faces_from_video
        extract_faces_from_video(job, db)
        logger.info("Job %s finished successfully.", job_id)
        return

    from .video_processor import process_video
    process_video(job, db)
    logger.info("Job %s finished successfully.", job_id)


def mark_job_failed(job_id: str, error: str, db: Database) -> None:
    now = datetime.now(timezone.utc)
    db.jobs.update_one(
        {"_id": ObjectId(job_id)},
        {"$set": {
            "status":    "failed",
            "errorLog":  error,
            "stage":     "Failed",
            "failedAt":  now,
            "updatedAt": now,
        }},
    )
    logger.error("Job %s failed: %s", job_id, error)
