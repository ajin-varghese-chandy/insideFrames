"""
Miscellaneous utilities shared across the worker modules.
"""
import logging
import os
import shutil
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Directory helpers
# ---------------------------------------------------------------------------

def ensure_dir(path: str) -> str:
    """Create *path* (and parents) if it does not exist. Return the path."""
    os.makedirs(path, exist_ok=True)
    return path


def remove_dir(path: str) -> None:
    """Recursively remove *path*, ignoring errors."""
    try:
        if os.path.isdir(path):
            shutil.rmtree(path)
            logger.debug("Removed directory: %s", path)
    except Exception as exc:
        logger.warning("Could not remove directory %s: %s", path, exc)


# ---------------------------------------------------------------------------
# Logging setup
# ---------------------------------------------------------------------------

def configure_logging(level: int = logging.INFO) -> None:
    """Configure the root logger with a standard format."""
    logging.basicConfig(
        level=level,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        datefmt="%Y-%m-%dT%H:%M:%S",
    )


# ---------------------------------------------------------------------------
# Misc
# ---------------------------------------------------------------------------

def safe_int(value: Optional[object], default: int = 0) -> int:
    """Convert *value* to int, returning *default* on failure."""
    try:
        return int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default


def safe_float(value: Optional[object], default: float = 0.0) -> float:
    """Convert *value* to float, returning *default* on failure."""
    try:
        return float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default


def clamp(value: float, lo: float, hi: float) -> float:
    """Clamp *value* to [lo, hi]."""
    return max(lo, min(hi, value))
