"""
Frame extraction and video metadata via FFmpeg / ffprobe subprocesses.
"""
import json
import logging
import os
import subprocess
from pathlib import Path
from typing import Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

# Type alias: (frame_number, timestamp_seconds, file_path)
FrameInfo = Tuple[int, float, str]


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def extract_frames(
    video_path: str,
    output_dir: str,
    interval_seconds: int = 2,
) -> List[FrameInfo]:
    """
    Extract one frame every *interval_seconds* from *video_path* into
    *output_dir* using FFmpeg.

    Returns a sorted list of (frame_number, timestamp_seconds, file_path).
    """
    os.makedirs(output_dir, exist_ok=True)
    pattern = os.path.join(output_dir, "frame_%06d.jpg")

    # fps=1/N  → one frame per N seconds
    vf_filter = f"fps=1/{interval_seconds}"

    cmd = [
        "ffmpeg",
        "-y",                  # overwrite without asking
        "-i", video_path,
        "-vf", vf_filter,
        "-q:v", "2",           # JPEG quality (2 = near-lossless)
        pattern,
    ]

    logger.info("Extracting frames: %s", " ".join(cmd))
    result = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if result.returncode != 0:
        logger.error("FFmpeg stderr:\n%s", result.stderr)
        raise RuntimeError(
            f"FFmpeg frame extraction failed (exit {result.returncode}). "
            f"See logs for stderr."
        )

    # Collect produced frames and derive timestamps
    frames: List[FrameInfo] = []
    output_path = Path(output_dir)
    for entry in sorted(output_path.glob("frame_*.jpg")):
        # frame_%06d.jpg → 1-based frame index
        stem = entry.stem  # "frame_000001"
        try:
            frame_num = int(stem.split("_")[1])
        except (IndexError, ValueError):
            continue
        # FFmpeg outputs frame N at t = (N-1) * interval_seconds
        timestamp = (frame_num - 1) * interval_seconds
        frames.append((frame_num, float(timestamp), str(entry)))

    logger.info("Extracted %d frames to %s", len(frames), output_dir)
    return frames


def extract_metadata(video_path: str) -> Dict[str, object]:
    """
    Use ffprobe to retrieve basic video metadata.

    Returns a dict with keys: duration (float, seconds), width (int),
    height (int), fps (float).
    """
    cmd = [
        "ffprobe",
        "-v", "quiet",
        "-print_format", "json",
        "-show_streams",
        "-show_format",
        video_path,
    ]

    logger.debug("Probing video: %s", " ".join(cmd))
    result = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if result.returncode != 0:
        logger.error("ffprobe stderr:\n%s", result.stderr)
        raise RuntimeError(
            f"ffprobe metadata extraction failed (exit {result.returncode})."
        )

    data = json.loads(result.stdout)
    video_stream = _first_video_stream(data.get("streams", []))
    fmt = data.get("format", {})

    duration = float(fmt.get("duration", 0) or 0)
    width: int = int(video_stream.get("width", 0)) if video_stream else 0
    height: int = int(video_stream.get("height", 0)) if video_stream else 0
    fps: float = _parse_fps(video_stream.get("r_frame_rate", "0/1") if video_stream else "0/1")

    metadata = {
        "duration": duration,
        "width": width,
        "height": height,
        "fps": fps,
    }
    logger.info("Video metadata: %s", metadata)
    return metadata


def extract_single_frame(
    video_path: str,
    output_path: str,
    timestamp_seconds: float,
) -> str:
    """
    Extract one frame at *timestamp_seconds* and save to *output_path*.
    Returns *output_path* on success.
    """
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-ss", str(timestamp_seconds),
        "-i", video_path,
        "-frames:v", "1",
        "-q:v", "2",
        output_path,
    ]
    result = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if result.returncode != 0:
        logger.error("FFmpeg single-frame stderr:\n%s", result.stderr)
        raise RuntimeError(
            f"FFmpeg single-frame extraction failed (exit {result.returncode})."
        )
    return output_path


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _first_video_stream(streams: List[Dict]) -> Optional[Dict]:
    for stream in streams:
        if stream.get("codec_type") == "video":
            return stream
    return None


def _parse_fps(r_frame_rate: str) -> float:
    """Parse FFmpeg rational FPS string like '30000/1001' into a float."""
    try:
        num_str, den_str = r_frame_rate.split("/")
        num, den = float(num_str), float(den_str)
        return num / den if den else 0.0
    except (ValueError, ZeroDivisionError):
        return 0.0
