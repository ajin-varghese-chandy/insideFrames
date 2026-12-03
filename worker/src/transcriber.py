"""
Speech transcription with AssemblyAI.

The audio track is extracted to a compact mono AAC file, uploaded to
AssemblyAI's pre-recorded transcription API, and the job is polled until it
completes. Transcription is best-effort: callers treat a failure as a
non-fatal pipeline error and keep the visual analysis results.
"""
import logging
import os
import subprocess
import time
from typing import Any, Callable, Dict, List, Optional

import requests

from .config import Config

logger = logging.getLogger(__name__)

ProgressCallback = Callable[[float], None]
CancelCheck = Callable[[], bool]

# Word timings are grouped into readable lines for the transcript panel.
_MAX_SEGMENT_SECONDS = 8.0
_MAX_SEGMENT_WORDS = 32
_SENTENCE_ENDINGS = (".", "!", "?", "…", "।", "。", "?", "!")


class TranscriptionCancelled(Exception):
    """Raised when the job is cancelled while AssemblyAI is processing."""


# ---------------------------------------------------------------------------
# Audio helpers
# ---------------------------------------------------------------------------

def has_audio_stream(video_path: str) -> bool:
    """Return True when the file contains at least one audio stream."""
    cmd = [
        "ffprobe",
        "-v", "error",
        "-select_streams", "a:0",
        "-show_entries", "stream=index",
        "-of", "csv=p=0",
        video_path,
    ]
    try:
        result = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
    except FileNotFoundError:
        # ffprobe is already required by the pipeline; let extraction report it.
        logger.warning("ffprobe not found — assuming the video has audio.")
        return True

    if result.returncode != 0:
        logger.warning("ffprobe audio probe failed: %s", result.stderr.strip())
        return True

    return bool(result.stdout.strip())


def extract_audio(video_path: str, output_path: str) -> str:
    """Decode the first audio stream to compact mono 16 kHz AAC for upload."""
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-i", video_path,
        "-map", "0:a:0",
        "-vn",
        "-ac", "1",
        "-ar", "16000",
        "-c:a", "aac",
        "-b:a", "64k",
        output_path,
    ]
    logger.info("Extracting audio: %s", " ".join(cmd))
    result = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if result.returncode != 0:
        logger.error("FFmpeg audio extraction stderr:\n%s", result.stderr)
        raise RuntimeError(
            f"FFmpeg audio extraction failed (exit {result.returncode})."
        )
    return output_path


# ---------------------------------------------------------------------------
# AssemblyAI API
# ---------------------------------------------------------------------------

def _api_url(path: str) -> str:
    return f"{Config.ASSEMBLYAI_API_URL.rstrip('/')}{path}"


def _headers() -> Dict[str, str]:
    if not Config.ASSEMBLYAI_API_KEY:
        raise RuntimeError(
            "ASSEMBLYAI_API_KEY is not set. Add it to the worker .env file to "
            "enable speech transcription."
        )
    return {"authorization": Config.ASSEMBLYAI_API_KEY}


def _raise_for_error(response: requests.Response, action: str) -> None:
    if response.status_code < 400:
        return
    detail = (response.text or "").strip()
    if len(detail) > 500:
        detail = f"{detail[:500]}…"
    raise RuntimeError(
        f"AssemblyAI {action} failed (HTTP {response.status_code}): {detail}"
    )


class _UploadReader:
    """File wrapper that reports byte progress and stops on cancellation."""

    def __init__(
        self,
        file_obj: Any,
        total: int,
        on_progress: Optional[ProgressCallback],
        cancel_check: Optional[CancelCheck],
    ) -> None:
        self._file = file_obj
        self._total = total
        self._on_progress = on_progress
        self._cancel_check = cancel_check
        self._sent = 0
        self._last_pct = -2

    def __len__(self) -> int:
        return self._total

    def tell(self) -> int:
        return self._file.tell()

    def seek(self, *args: Any) -> int:
        return self._file.seek(*args)

    def read(self, size: int = -1) -> bytes:
        if self._cancel_check and self._cancel_check():
            raise TranscriptionCancelled()
        chunk = self._file.read(size)
        if chunk and self._total:
            self._sent += len(chunk)
            pct = int((self._sent * 100) / self._total)
            if self._on_progress and pct >= self._last_pct + 2:
                self._last_pct = pct
                try:
                    self._on_progress(min(1.0, pct / 100.0))
                except Exception:
                    logger.debug("Upload progress callback failed", exc_info=True)
        return chunk


def _upload_audio(
    audio_path: str,
    progress_cb: Optional[ProgressCallback] = None,
    cancel_check: Optional[CancelCheck] = None,
) -> str:
    """Upload a local audio file and return its temporary AssemblyAI URL."""
    total = os.path.getsize(audio_path)
    logger.info(
        "Uploading audio to AssemblyAI: %s (%.1f MB)",
        audio_path,
        total / (1024 * 1024),
    )
    headers = _headers()
    headers["content-type"] = "application/octet-stream"
    with open(audio_path, "rb") as audio_file:
        reader = _UploadReader(audio_file, total, progress_cb, cancel_check)
        response = requests.post(
            _api_url("/v2/upload"),
            headers=headers,
            data=reader,
            timeout=600,
        )
    _raise_for_error(response, "audio upload")
    upload_url = (response.json() or {}).get("upload_url")
    if not upload_url:
        raise RuntimeError("AssemblyAI upload response did not include an upload_url.")
    return upload_url


def _submit_transcript(audio_url: str) -> str:
    """Create a transcription job and return its id."""
    payload: Dict[str, Any] = {"audio_url": audio_url}
    if Config.ASSEMBLYAI_LANGUAGE:
        payload["language_code"] = Config.ASSEMBLYAI_LANGUAGE
    else:
        payload["language_detection"] = True
    if Config.ASSEMBLYAI_SPEECH_MODEL:
        payload["speech_model"] = Config.ASSEMBLYAI_SPEECH_MODEL
    if Config.ASSEMBLYAI_SPEAKER_LABELS:
        payload["speaker_labels"] = True

    response = requests.post(
        _api_url("/v2/transcript"),
        headers=_headers(),
        json=payload,
        timeout=60,
    )
    _raise_for_error(response, "transcription request")
    data = response.json() or {}
    transcript_id = data.get("id")
    if not transcript_id:
        raise RuntimeError("AssemblyAI transcription response did not include an id.")
    return transcript_id


def _delete_transcript(transcript_id: str) -> None:
    """Best-effort cleanup so cancelled jobs do not linger in the account."""
    try:
        requests.delete(
            _api_url(f"/v2/transcript/{transcript_id}"),
            headers=_headers(),
            timeout=30,
        )
    except Exception:
        logger.debug(
            "Could not delete AssemblyAI transcript %s", transcript_id, exc_info=True
        )


def _poll_transcript(
    transcript_id: str,
    duration: float,
    progress_cb: Optional[ProgressCallback],
    cancel_check: Optional[CancelCheck],
    *,
    progress_start: float = 0.0,
) -> Dict[str, Any]:
    """Poll the transcript until it completes, reporting an estimated progress."""
    started = time.monotonic()
    # AssemblyAI does not expose a percentage. Estimate from audio length so
    # the UI keeps moving, and always finish at 100% when the job completes.
    estimate = max(20.0, float(duration or 0.0) * 0.12)
    span = max(0.0, 1.0 - progress_start)
    last_reported = -1

    while True:
        if cancel_check and cancel_check():
            _delete_transcript(transcript_id)
            raise TranscriptionCancelled()

        response = requests.get(
            _api_url(f"/v2/transcript/{transcript_id}"),
            headers=_headers(),
            timeout=60,
        )
        _raise_for_error(response, "transcription polling")
        data = response.json() or {}
        status = data.get("status")

        if status == "completed":
            if progress_cb:
                try:
                    progress_cb(1.0)
                except Exception:
                    logger.debug("Transcript progress callback failed", exc_info=True)
            return data

        if status == "error":
            raise RuntimeError(
                f"AssemblyAI transcription failed: {data.get('error') or 'unknown error'}"
            )

        elapsed = time.monotonic() - started
        if Config.ASSEMBLYAI_TIMEOUT and elapsed > Config.ASSEMBLYAI_TIMEOUT:
            _delete_transcript(transcript_id)
            raise RuntimeError(
                f"AssemblyAI transcription timed out after "
                f"{Config.ASSEMBLYAI_TIMEOUT}s."
            )

        if progress_cb:
            pct = max(0, min(95, int((elapsed / estimate) * 95)))
            if pct >= last_reported + 2:
                last_reported = pct
                try:
                    progress_cb(progress_start + (pct / 100.0) * span)
                except Exception:
                    # Progress reporting must never abort transcription.
                    logger.debug("Transcript progress callback failed", exc_info=True)

        time.sleep(max(0.5, Config.ASSEMBLYAI_POLL_INTERVAL))


# ---------------------------------------------------------------------------
# Result shaping
# ---------------------------------------------------------------------------

def _make_segment(
    index: int,
    start_ms: float,
    end_ms: float,
    text: str,
    speaker: Optional[str] = None,
) -> Dict[str, Any]:
    segment: Dict[str, Any] = {
        "id": index,
        "start": round(float(start_ms) / 1000.0, 3),
        "end": round(float(end_ms) / 1000.0, 3),
        "text": text,
    }
    if speaker:
        segment["speaker"] = speaker
    return segment


def _segments_from_utterances(utterances: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    segments: List[Dict[str, Any]] = []
    for utterance in utterances:
        text = (utterance.get("text") or "").strip()
        if not text:
            continue
        segments.append(
            _make_segment(
                len(segments) + 1,
                utterance.get("start", 0),
                utterance.get("end", utterance.get("start", 0)),
                text,
                utterance.get("speaker"),
            )
        )
    return segments


def _segments_from_words(words: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Group word timings into short, readable transcript lines."""
    segments: List[Dict[str, Any]] = []
    current: List[str] = []
    start_ms: Optional[float] = None
    end_ms: Optional[float] = None
    speaker: Optional[str] = None

    def flush() -> None:
        nonlocal current, start_ms, end_ms, speaker
        if current and start_ms is not None:
            segments.append(
                _make_segment(
                    len(segments) + 1,
                    start_ms,
                    end_ms if end_ms is not None else start_ms,
                    " ".join(current),
                    speaker,
                )
            )
        current = []
        start_ms = None
        end_ms = None
        speaker = None

    for word in words:
        text = (word.get("punctuated_word") or word.get("text") or "").strip()
        if not text:
            continue

        word_speaker = word.get("speaker")
        if current and word_speaker and speaker and word_speaker != speaker:
            flush()

        if start_ms is None:
            start_ms = word.get("start", 0)
            speaker = word_speaker

        current.append(text)
        end_ms = word.get("end", start_ms)
        joined = " ".join(current)
        elapsed_s = (float(end_ms) - float(start_ms)) / 1000.0

        if (
            elapsed_s >= _MAX_SEGMENT_SECONDS
            or len(current) >= _MAX_SEGMENT_WORDS
            or joined.endswith(_SENTENCE_ENDINGS)
        ):
            flush()

    flush()
    return segments


def _build_transcript(
    data: Dict[str, Any], fallback_duration: float
) -> Dict[str, Any]:
    words = data.get("words") or []
    utterances = data.get("utterances") or []

    if utterances:
        segments = _segments_from_utterances(utterances)
    elif words:
        segments = _segments_from_words(words)
    else:
        segments = []

    total_duration = (
        data.get("audio_duration") or fallback_duration or None
    )
    full_text = (data.get("text") or "").strip()

    if not segments and full_text:
        segments = [
            _make_segment(
                1,
                0,
                float(total_duration or 0) * 1000.0,
                full_text,
            )
        ]

    if not full_text:
        full_text = " ".join(segment["text"] for segment in segments)

    language_confidence = data.get("language_confidence")
    return {
        "language": data.get("language_code") or data.get("language"),
        "languageProbability": (
            float(language_confidence) if language_confidence is not None else None
        ),
        "duration": total_duration,
        "model": data.get("speech_model"),
        "text": full_text,
        "segments": segments,
        "segmentCount": len(segments),
        "wordCount": len(words) if words else len(full_text.split()),
    }


# ---------------------------------------------------------------------------
# Transcription
# ---------------------------------------------------------------------------

def transcribe_video(
    video_path: str,
    work_dir: str,
    *,
    duration: float = 0.0,
    progress_cb: Optional[ProgressCallback] = None,
    cancel_check: Optional[CancelCheck] = None,
) -> Optional[Dict[str, Any]]:
    """
    Transcribe *video_path* and return a document ready to persist.

    Returns None when the file has no audio stream. Raises
    TranscriptionCancelled when *cancel_check* reports a cancellation.
    """
    if not has_audio_stream(video_path):
        logger.info("No audio stream in %s — skipping transcription.", video_path)
        return None

    if cancel_check and cancel_check():
        raise TranscriptionCancelled()

    audio_path = os.path.join(work_dir, "audio.m4a")

    try:
        extract_audio(video_path, audio_path)

        if cancel_check and cancel_check():
            raise TranscriptionCancelled()

        audio_url = _upload_audio(
            audio_path,
            progress_cb=(
                (lambda frac: progress_cb(frac * 0.45)) if progress_cb else None
            ),
            cancel_check=cancel_check,
        )

        if cancel_check and cancel_check():
            raise TranscriptionCancelled()

        transcript_id = _submit_transcript(audio_url)
        logger.info("AssemblyAI transcript %s submitted.", transcript_id)

        if cancel_check and cancel_check():
            _delete_transcript(transcript_id)
            raise TranscriptionCancelled()

        data = _poll_transcript(
            transcript_id,
            duration,
            progress_cb,
            cancel_check,
            progress_start=0.45,
        )
        transcript = _build_transcript(data, duration)

        logger.info(
            "Transcribed %d segment(s), language=%s (AssemblyAI %s).",
            transcript["segmentCount"],
            transcript["language"] or "unknown",
            transcript_id,
        )
        return transcript
    finally:
        try:
            if os.path.isfile(audio_path):
                os.remove(audio_path)
        except OSError as exc:
            logger.warning("Could not remove temporary audio %s: %s", audio_path, exc)
