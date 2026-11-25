"""
Video AI Worker — entry point.

Polls MongoDB for queued jobs, claims them atomically, and runs the
full processing pipeline.  Handles SIGINT / SIGTERM for graceful shutdown.
"""
import logging
import signal
import sys
import time
import traceback

from src.config import Config
from src.db import close_client, get_db
from src.job_runner import claim_job, mark_job_failed, requeue_stale_jobs, run_job
from src.utils import configure_logging

configure_logging(logging.INFO)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Shutdown flag
# ---------------------------------------------------------------------------

_shutdown = False


def _handle_signal(signum: int, _frame: object) -> None:
    global _shutdown
    sig_name = signal.Signals(signum).name
    logger.info("Received %s — shutting down after current job …", sig_name)
    _shutdown = True


signal.signal(signal.SIGINT, _handle_signal)
signal.signal(signal.SIGTERM, _handle_signal)


# ---------------------------------------------------------------------------
# Main loop
# ---------------------------------------------------------------------------

def main() -> None:
    logger.info(
        "Worker started (PID=%d, poll=%ds).",
        __import__("os").getpid(),
        Config.WORKER_POLL_INTERVAL,
    )

    try:
        db = get_db()
    except Exception as exc:
        logger.critical("Cannot connect to MongoDB: %s", exc)
        sys.exit(1)

    while not _shutdown:
        job = None
        try:
            job = claim_job(db)
        except Exception as exc:
            logger.error("Error polling for jobs: %s", exc)

        if job is None:
            # Queue is empty — recover any jobs abandoned by dead workers,
            # then wait and try again.
            try:
                if requeue_stale_jobs(db):
                    continue   # try to claim the recovered job right away
            except Exception as exc:
                logger.error("Stale-job recovery failed: %s", exc)

            logger.debug("No queued jobs found. Sleeping %ds …", Config.WORKER_POLL_INTERVAL)
            _interruptible_sleep(Config.WORKER_POLL_INTERVAL)
            continue

        job_id = str(job["_id"])
        try:
            run_job(job, db)
        except Exception as exc:
            error_detail = traceback.format_exc()
            logger.error("Job %s failed:\n%s", job_id, error_detail)
            try:
                mark_job_failed(job_id, str(exc), db)
            except Exception as db_exc:
                logger.error(
                    "Could not mark job %s as failed: %s", job_id, db_exc
                )

    logger.info("Worker shutdown complete.")
    close_client()


def _interruptible_sleep(seconds: int) -> None:
    """Sleep in 1-second increments so SIGINT is noticed promptly."""
    for _ in range(seconds):
        if _shutdown:
            break
        time.sleep(1)


if __name__ == "__main__":
    main()
