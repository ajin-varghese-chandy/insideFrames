"""
Frame extraction and video metadata via FFmpeg / ffprobe subprocesses.

Performance notes (benchmarked on 720p25 video, 2s sampling, 1228 frames):
  baseline (q:v 2)            122.7s   106.6 MB
  q:v 4                       109.1s    70.1 MB   (-11%)
  scale 960 + q:v 5            93.0s    48.5 MB   (-24%)
  4-way parallel segments      87.8s    70.5 MB   (-28%)
  -skip_frame nokey (keyframes) 9.9s    67.2 MB   (-92%, may duplicate a frame
                                                  if a 2s window has no keyframe)
  -lowres 1                    73.3s    70.1 MB   (-40%, lower-res frames)
  Intel QSV (qsv)             120.8s    70.1 MB   (no benefit at 720p due to
                                                  GPU->CPU transfer; helps 4K)

Applied by default: q:v 4 + downscale to FRAME_EXTRACT_MAX_WIDTH + -an.
Opt-in via env: FRAME_EXTRACT_KEYFRAMES_ONLY=1 (huge speedup, see caveat).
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
    interval_seconds: float = 2.0,
    quality: Optional[int] = None,
    max_width: Optional[int] = None,
    keyframes_only: Optional[bool] = None,
) -> List[FrameInfo]:
    """
    Extract one frame every *interval_seconds* from *video_path* into
    *output_dir* using FFmpeg.

    Returns a sorted list of (frame_number, timestamp_seconds, file_path).

    Tunables (also via env / Config):
      quality        - FFmpeg -q:v (lower = better, slower). Default 4.
      max_width      - downscale frames wider than this (0 = keep source size).
      keyframes_only - decode only keyframes (huge speedup when the GOP matches
                       the sampling interval; may duplicate a frame if a 2s
                       window has no keyframe). Default False.
    """
    from .config import Config

    if quality is None:
        quality = Config.FRAME_EXTRACT_QUALITY
    if max_width is None:
        max_width = Config.FRAME_EXTRACT_MAX_WIDTH
    if keyframes_only is None:
        keyframes_only = Config.FRAME_EXTRACT_KEYFRAMES_ONLY

    os.makedirs(output_dir, exist_ok=True)
    pattern = os.path.join(output_dir, "frame_%06d.jpg")

    interval_seconds = max(0.1, float(interval_seconds))
    # fps=1/N  → one frame per N seconds
    vf_parts = [f"fps=1/{interval_seconds:g}"]
    if max_width and max_width > 0:
        # Only downscale; never upscale. YOLO runs at IMGSZ=640, so feeding
        # 4K/1080p frames only wastes encode time and disk.
        vf_parts.append(f"scale='min(iw,{max_width})':-2")
    vf_filter = ",".join(vf_parts)

    cmd = [
        "ffmpeg",
        "-y",                  # overwrite without asking
    ]
    if keyframes_only:
        cmd += ["-skip_frame", "nokey"]
    cmd += [
        "-i", video_path,
        "-an",                 # ignore audio (no decode cost)
        "-sn", "-dn",          # ignore subtitles / data streams
        "-vf", vf_filter,
        "-q:v", str(quality),  # JPEG quality (4 = good + faster than 2)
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
        "-an",
        "-frames:v", "1",
        "-q:v", "4",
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