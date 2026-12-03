"""
Main video processing pipeline — optimised for CPU-only speed.

Key optimisations:
  - YOLO batch inference (batch=16, imgsz=320): ~30x faster than single-frame 640px.
  - Attribute analysis + thumbnail saves run in a ThreadPoolExecutor concurrently
    with the next YOLO batch — hides I/O and light CPU work behind inference.
  - Progress written every PROGRESS_EVERY frames to minimise Mongo round-trips.
  - Detailed stage labels let the frontend show exactly what is happening.
"""
import logging
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import cv2
from bson import ObjectId
from pymongo.database import Database

from .attribute_analyzer import analyze_person, analyze_vehicle
from .config import Config
from .event_detector import detect_events
from .face_tasks import analyse_video_faces, match_and_save_video_faces
from .frame_extractor import extract_frames, extract_metadata, extract_single_frame
from .job_runner import cancel_check, update_progress
from .object_detector import Detection, ObjectDetector
from .object_tracker import ByteTrackWrapper
from .result_saver import (
    bulk_save_detections,
    bulk_save_incidents,
    purge_previous_results,
    save_thumbnail,
    save_transcript,
    update_video_status,
)
from .track_merger import merge_duplicate_tracks
from .utils import ensure_dir, remove_dir

logger = logging.getLogger(__name__)

_VEHICLE_CLASSES = {"car", "motorcycle", "truck", "bus", "bicycle"}

BATCH_SIZE      = 1     # CPU: batching >1 adds overhead without speedup (no GPU parallelism)
IMGSZ           = 640   # 640 required — 320 misses small objects in high-resolution footage
PROGRESS_EVERY  = 3     # write progress to DB every N frames
THUMB_WORKERS   = 4     # thread pool size for thumbnail + attribute work


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def process_video(job_doc: Dict[str, Any], db: Database) -> None:
    job_id   = str(job_doc["_id"])
    video_id = str(job_doc["videoId"])
    settings = job_doc.get("settings", {})

    video_doc = db.videos.find_one({"_id": ObjectId(video_id)})
    if video_doc is None:
        raise ValueError(f"Video document not found: {video_id}")

    # Jobs normally carry the owner, but fall back to the video document so a
    # transcript is never written without a userId.
    user_id = str(job_doc.get("userId") or video_doc.get("userId") or "") or None

    video_path: str = video_doc.get("filePath", "")
    if not video_path or not os.path.isfile(video_path):
        raise FileNotFoundError(f"Video file not found: {video_path}")

    temp_base  = os.path.join(Config.TEMP_DIR, f"job_{job_id}")
    frames_dir = os.path.join(temp_base, "frames")
    thumbs_dir = os.path.join(Config.THUMBNAIL_DIR, job_id)
    ensure_dir(frames_dir)
    ensure_dir(thumbs_dir)

    try:
        _run_pipeline(job_id, video_id, user_id, video_path, frames_dir, thumbs_dir, settings, db)
    finally:
        remove_dir(temp_base)


# ---------------------------------------------------------------------------
# Pipeline
# ---------------------------------------------------------------------------

def _run_pipeline(
    job_id:     str,
    video_id:   str,
    user_id:    str,
    video_path: str,
    frames_dir: str,
    thumbs_dir: str,
    settings:   Dict[str, Any],
    db:         Database,
) -> None:
    # ── Stage 1: Metadata (0 → 5%) ───────────────────────────────────────
    update_progress(job_id, 0, stage="Extracting metadata", db=db)
    logger.info("[%s] Extracting metadata …", job_id)
    metadata = extract_metadata(video_path)
    duration: float = float(metadata.get("duration") or 0)

    update_video_status(db, video_id, "processing", {
        "duration": metadata["duration"],
        "resolution": {
            "width":  metadata["width"],
            "height": metadata["height"],
        },
        "fps": metadata["fps"],
    })
    update_progress(job_id, 5, stage="Metadata extracted", db=db)

    # ── Stage 2: Thumbnail (5 → 10%) ─────────────────────────────────────
    update_progress(job_id, 5, stage="Generating thumbnail", db=db)
    thumb_ts = duration * 0.10
    video_thumb_path = os.path.join(thumbs_dir, "video_thumb.jpg")
    try:
        extract_single_frame(video_path, video_thumb_path, thumb_ts)
        db.videos.update_one(
            {"_id": ObjectId(video_id)},
            {"$set": {"thumbnailPath": video_thumb_path}},
        )
    except Exception as exc:
        logger.warning("[%s] Thumbnail skipped: %s", job_id, exc)
    update_progress(job_id, 8, stage="Thumbnail ready", db=db)

    # ── Stage 3: Speech transcription (8 → 22%) ──────────────────────────
    transcript: Optional[Dict[str, Any]] = None
    if Config.TRANSCRIPTION_ENABLED:
        update_video_status(db, video_id, "processing", {
            "transcriptStatus": "processing",
            "transcriptError": None,
        })
        update_progress(job_id, 8, stage="Transcribing audio with AssemblyAI", db=db)
        logger.info("[%s] Transcribing audio with AssemblyAI …", job_id)

        try:
            from .transcriber import TranscriptionCancelled, transcribe_video

            transcript = transcribe_video(
                video_path,
                temp_base,
                duration=duration,
                progress_cb=lambda frac: update_progress(
                    job_id,
                    8 + int(frac * 14),
                    stage=f"Transcribing audio · {int(frac * 100)}%",
                    db=db,
                ),
                cancel_check=lambda: cancel_check(job_id, db),
            )

            if cancel_check(job_id, db):
                logger.info("[%s] Cancelled during transcription.", job_id)
                update_video_status(db, video_id, "cancelled")
                return

            if transcript is None:
                update_video_status(db, video_id, "processing", {
                    "transcriptStatus": "unavailable",
                    "transcriptError": None,
                })
                update_progress(job_id, 22, stage="No audio track · transcription skipped", db=db)
            else:
                update_progress(
                    job_id, 22,
                    stage=f"Transcribed · {transcript['segmentCount']} segments",
                    db=db,
                )
        except TranscriptionCancelled:
            logger.info("[%s] Cancelled during transcription.", job_id)
            update_video_status(db, video_id, "cancelled")
            return
        except Exception as exc:
            logger.warning("[%s] Transcription failed (non-fatal): %s", job_id, exc)
            update_video_status(db, video_id, "processing", {
                "transcriptStatus": "failed",
                "transcriptError": str(exc)[:500],
            })
            update_progress(job_id, 22, stage="Transcription failed · continuing", db=db)
    else:
        update_progress(job_id, 22, stage="Transcription disabled", db=db)

    # ── Stage 4: Frame extraction (22 → 35%) ─────────────────────────────
    interval = max(0.1, float(settings.get("frameInterval", Config.FRAME_INTERVAL)))
    update_progress(job_id, 22, stage=f"Extracting frames  (every {interval:g}s)", db=db)
    logger.info("[%s] Extracting frames every %gs …", job_id, interval)

    frames = extract_frames(video_path, frames_dir, interval_seconds=interval)

    if not frames:
        logger.warning("[%s] No frames extracted.", job_id)
        if transcript is not None:
            save_transcript(db, video_id, job_id, user_id, transcript)
        _finish(job_id, video_id, db)
        return

    total_frames = len(frames)
    update_progress(
        job_id, 35,
        stage=f"Frames extracted · {total_frames} frames",
        db=db,
    )
    logger.info("[%s] %d frames to process.", job_id, total_frames)

    # ── Stage 5: Load AI model (35 → 40%) ────────────────────────────────
    if cancel_check(job_id, db):
        update_video_status(db, video_id, "cancelled")
        return

    update_progress(job_id, 35, stage="Loading AI model", db=db)
    conf_threshold = float(settings.get("confidenceThreshold", Config.CONFIDENCE_THRESHOLD))
    object_classes = settings.get("objectClasses") or None
    detector = ObjectDetector(
        Config.YOLO_MODEL_PATH,
        conf_threshold,
        imgsz=IMGSZ,
        class_names=object_classes,
    )
    detector.warmup()   # load weights now, not on first batch
    update_progress(job_id, 40, stage="AI model ready", db=db)

    # ── Stage 6: Detection + tracking (40 → 88%) ─────────────────────────
    tracker             = ByteTrackWrapper()
    all_detections: List[Dict[str, Any]] = []
    progress_start, progress_end = 40, 88

    # Thread pool: attribute analysis + thumbnail saves run while next batch
    # is being prepared — hides I/O latency behind YOLO inference.
    with ThreadPoolExecutor(max_workers=THUMB_WORKERS) as pool:
        # pending = list of (future, partial_record); attributes filled in later
        pending: List[Tuple[Any, Dict[str, Any]]] = []

        for batch_start in range(0, total_frames, BATCH_SIZE):
            batch = frames[batch_start: batch_start + BATCH_SIZE]

            # Cancellation check at every batch boundary
            if cancel_check(job_id, db):
                logger.info("[%s] Cancelled at frame %d.", job_id, batch[0][0])
                update_video_status(db, video_id, "cancelled")
                return

            # Load frames from disk
            loaded: List[Tuple[int, float, str, Any]] = []
            for frame_num, timestamp, frame_path in batch:
                img = cv2.imread(frame_path)
                if img is None:
                    logger.warning("[%s] Unreadable frame: %s", job_id, frame_path)
                    continue
                loaded.append((frame_num, timestamp, frame_path, img))

            if not loaded:
                continue

            # Batch YOLO inference
            paths_batch      = [fp for _, _, fp, _ in loaded]
            batch_detections = detector.detect_batch(paths_batch)

            for (frame_num, timestamp, _, img), raw_dets in zip(loaded, batch_detections):
                img_h, img_w = img.shape[:2]
                tracked = tracker.update(raw_dets, img)

                for det in tracked:
                    thumb_filename = (
                        f"{frame_num:06d}_{det.class_name}_{uuid.uuid4().hex[:8]}.jpg"
                    )
                    thumb_path = os.path.join(thumbs_dir, thumb_filename)

                    # Capture loop variables for the closure
                    _img  = img.copy()
                    _bbox = det.bbox[:]
                    _cls  = det.class_name
                    _tp   = thumb_path

                    def _post(_img=_img, _bbox=_bbox, _cls=_cls, _tp=_tp):
                        attrs: Dict[str, Any] = {}
                        if _cls == "person":
                            attrs.update(analyze_person(_img, _bbox))
                        elif _cls in _VEHICLE_CLASSES:
                            attrs.update(analyze_vehicle(_img, _bbox))
                        save_thumbnail(_img, _bbox, _tp)
                        return attrs

                    future = pool.submit(_post)

                    record: Dict[str, Any] = {
                        "jobId":       ObjectId(job_id),
                        "videoId":     ObjectId(video_id),
                        "frameNumber": frame_num,
                        "timestamp":   timestamp,
                        "objectType":  det.class_name,
                        "trackId":     (str(det.track_id)
                                        if det.track_id is not None
                                        else str(uuid.uuid4())),
                        "boundingBox": {
                            "x":      det.bbox[0],
                            "y":      det.bbox[1],
                            "width":  det.bbox[2],
                            "height": det.bbox[3],
                        },
                        "frameSize": {
                            "width":  int(img_w),
                            "height": int(img_h),
                        },
                        "confidence":    det.confidence,
                        "attributes":    {},          # filled after future resolves
                        "thumbnailPath": thumb_path,
                        "createdAt":     datetime.now(timezone.utc),
                    }
                    pending.append((future, record))

            # Progress update
            frames_done = batch_start + len(batch)
            if frames_done % PROGRESS_EVERY == 0 or frames_done >= total_frames:
                pct = progress_start + int(
                    (frames_done / total_frames) * (progress_end - progress_start)
                )
                update_progress(
                    job_id, pct,
                    stage=f"Detecting objects · {frames_done} / {total_frames} frames",
                    db=db,
                )

        # Collect futures (attributes + thumbnails finish here)
        update_progress(job_id, 88, stage="Saving thumbnails", db=db)
        for future, record in pending:
            try:
                record["attributes"] = future.result(timeout=15)
            except Exception as exc:
                logger.warning("Post-process failed: %s", exc)
            all_detections.append(record)

    # ── Stage 5b: Merge duplicate tracks (88%) ───────────────────────────
    # ByteTrack fragments one object into several ids whenever it loses it.
    # Re-group those fragments under one canonical id *before* incidents and
    # faces are derived, so the Events tab shows one event per object.
    if Config.TRACK_MERGE_ENABLED and all_detections:
        update_progress(job_id, 88, stage="Grouping duplicate objects", db=db)
        try:
            max_gap = Config.TRACK_MERGE_MAX_GAP or None
            merge_stats = merge_duplicate_tracks(all_detections, max_gap=max_gap)
            logger.info(
                "[%s] Track merge: %d → %d tracks (%d group(s), %d detections re-grouped).",
                job_id,
                merge_stats.tracks_before,
                merge_stats.tracks_after,
                merge_stats.groups_merged,
                merge_stats.records_reassigned,
            )
        except Exception as exc:
            logger.warning("[%s] Track merging failed (non-fatal): %s", job_id, exc)

    # ── Stage 6: Incident detection (88 → 92%) ───────────────────────────
    update_progress(job_id, 88, stage="Detecting incidents", db=db)
    incidents: list = []
    try:
        incidents = detect_events(
            all_detections, thumbs_dir, db, job_id, video_id, persist=False,
        )
        logger.info("[%s] %d incidents detected.", job_id, len(incidents))
    except Exception as exc:
        logger.warning("[%s] Incident detection failed (non-fatal): %s", job_id, exc)
    update_progress(job_id, 92, stage="Incidents analysed", db=db)

    # ── Stage 7: Face analysis (92 → 94%) ────────────────────────────────
    # Done before results are written so a cancellation never purges the
    # previous run's data. No DB writes happen here.
    face_hits: List[Dict[str, Any]] = []
    if Config.FACE_ENABLED:
        update_progress(job_id, 92, stage="Analysing faces", db=db)
        try:
            face_hits = analyse_video_faces(
                all_detections,
                job_id,
                cancel_check=lambda: cancel_check(job_id, db),
            )
        except Exception as exc:
            logger.warning("[%s] Face analysis failed (non-fatal): %s", job_id, exc)
        update_progress(job_id, 94, stage="Faces analysed", db=db)

    # ── Stage 8: Save detections (94 → 97%) ──────────────────────────────
    # Re-check cancellation: the user may have hit Cancel while incidents were
    # being analysed. Never persist results for a job that was cancelled.
    if cancel_check(job_id, db):
        logger.info("[%s] Cancelled before saving results.", job_id)
        remove_dir(os.path.join(Config.FACE_DIR, "samples", job_id))
        update_video_status(db, video_id, "cancelled")
        return

    update_progress(job_id, 94, stage=f"Saving {len(all_detections)} detections", db=db)
    logger.info("[%s] Saving %d detections …", job_id, len(all_detections))
    # Replace, don't append: drop the results of any earlier run first.
    purge_previous_results(db, video_id, job_id)
    bulk_save_detections(db, all_detections)

    # Face samples and per-track face matches need the detections to exist first.
    if face_hits and user_id:
        try:
            match_and_save_video_faces(db, user_id, video_id, job_id, face_hits)
        except Exception as exc:
            logger.warning("[%s] Face matching failed (non-fatal): %s", job_id, exc)

    bulk_save_incidents(db, incidents)

    if transcript is not None:
        try:
            save_transcript(db, video_id, job_id, user_id, transcript)
        except Exception as exc:
            logger.warning("[%s] Transcript save failed (non-fatal): %s", job_id, exc)
            update_video_status(db, video_id, "processing", {
                "transcriptStatus": "failed",
                "transcriptError": str(exc)[:500],
            })

    update_progress(job_id, 97, stage="Results saved", db=db)

    # ── Stage 9: Finalise ─────────────────────────────────────────────────
    _finish(job_id, video_id, db)


def _finish(job_id: str, video_id: str, db: Database) -> None:
    # A cancel request can land between the last cancellation check and here.
    # Never let a cancelled job be reported as completed.
    job = db.jobs.find_one({"_id": ObjectId(job_id)}, {"status": 1})
    if job and job.get("status") == "cancelled":
        logger.info("[%s] Job was cancelled — not marking complete.", job_id)
        update_video_status(db, video_id, "cancelled")
        return

    update_progress(job_id, 100, stage="Complete", status="completed", db=db)
    update_video_status(db, video_id, "completed")
    logger.info("[%s] Processing complete.", job_id)
