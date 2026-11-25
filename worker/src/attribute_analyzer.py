"""
Attribute analysis for detected person objects.

Extracts five attributes from person bounding-box crops:
  - shirtColor   – dominant color of the torso region
  - pantColor    – dominant color of the lower-body region
  - skinColor    – skin tone from the face/hand regions
  - hairColor    – dominant color of the top-of-head region
  - hairType     – straight | wavy | curly | bald

Vehicle detections get:
  - vehicleColor – dominant color of the full bbox
"""
import logging
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# HSV color palette
# (name, h_lo, h_hi, s_lo, s_hi, v_lo, v_hi)
# OpenCV: H 0-179, S/V 0-255
# ---------------------------------------------------------------------------

_COLOR_RANGES: List[Tuple[str, int, int, int, int, int, int]] = [
    # Achromatic (checked first — low saturation wins)
    ("white",   0,   179,  0,   40,  210, 255),
    ("black",   0,   179,  0,   255,   0,  45),
    ("gray",    0,   179,  0,   50,   46, 209),
    # Chromatic
    ("red",     0,   10,  100, 255,  70,  255),
    ("red",   160,  179,  100, 255,  70,  255),   # red wraps at 180
    ("orange",  11,  25,  100, 255,  70,  255),
    ("yellow",  26,  34,  100, 255,  70,  255),
    ("green",   35,  85,   40, 255,  40,  255),
    ("blue",    86, 130,   60, 255,  40,  255),
    ("purple", 131, 155,   60, 255,  40,  255),
    ("pink",   156, 179,   40, 180, 150,  255),
    ("brown",   10,  20,   60, 255,  20,  100),
]

# Skin tone HSV ranges (covers light→dark human skin)
_SKIN_RANGES: List[Tuple[str, int, int, int, int, int, int]] = [
    ("light",    0,  25,  25, 173, 160, 255),
    ("medium",   0,  25,  40, 180, 100, 200),
    ("dark",     0,  20,  30, 160,  40, 130),
    ("olive",    5,  25,  40, 160,  80, 180),
]

_COLOR_NAMES: List[str] = [
    "red", "orange", "yellow", "green", "blue",
    "purple", "pink", "white", "gray", "black", "brown",
]

_SKIN_TONE_NAMES: List[str] = ["light", "medium", "dark", "olive"]

# Hair color palette — same as general palette but add natural hair shades
_HAIR_COLOR_RANGES: List[Tuple[str, int, int, int, int, int, int]] = [
    ("black",   0,  179,   0, 255,   0,  50),
    ("white",   0,  179,   0,  40, 210, 255),
    ("gray",    0,  179,   0,  50,  46, 209),
    ("brown",   5,   25,  40, 200,  30, 160),
    ("blonde", 20,   35,  40, 180, 140, 255),
    ("red",     0,   15,  80, 255,  60, 200),
    ("auburn", 10,   20,  60, 200,  40, 150),
    ("blue",   86,  130,  80, 255,  60, 255),
    ("green",  35,   85,  60, 255,  60, 255),
    ("pink",  156,  179,  40, 180, 150, 255),
]

_HAIR_COLOR_NAMES: List[str] = [
    "black", "white", "gray", "brown", "blonde", "red", "auburn", "blue", "green", "pink"
]


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def analyze_person(frame: np.ndarray, bbox: List[float]) -> Dict[str, str]:
    """
    Analyze a person crop and return all five visual attributes.

    Returns a dict with keys:
      shirtColor, pantColor, skinColor, hairColor, hairType
    """
    h_frame, w_frame = frame.shape[:2]
    x, y, w, h = _safe_bbox(bbox, w_frame, h_frame)
    if w == 0 or h == 0:
        return _unknown_person_attrs()

    full_crop = frame[y: y + h, x: x + w]

    shirt_color = _dominant_color(
        _vertical_slice(full_crop, 0.20, 0.50),
        _COLOR_RANGES, _COLOR_NAMES
    )
    pant_color = _dominant_color(
        _vertical_slice(full_crop, 0.55, 0.95),
        _COLOR_RANGES, _COLOR_NAMES
    )
    hair_region = _vertical_slice(full_crop, 0.00, 0.18)
    hair_color = _dominant_color(hair_region, _HAIR_COLOR_RANGES, _HAIR_COLOR_NAMES)
    hair_type = _classify_hair_type(hair_region)
    skin_color = _estimate_skin_tone(full_crop, x, y, w, h)

    return {
        "shirtColor": shirt_color,
        "pantColor":  pant_color,
        "skinColor":  skin_color,
        "hairColor":  hair_color,
        "hairType":   hair_type,
    }


def analyze_vehicle(frame: np.ndarray, bbox: List[float]) -> Dict[str, str]:
    """
    Estimate the dominant color for a vehicle detection.
    Returns ``{"vehicleColor": "<name>"}``.
    """
    h_frame, w_frame = frame.shape[:2]
    x, y, w, h = _safe_bbox(bbox, w_frame, h_frame)
    roi = frame[y: y + h, x: x + w] if (w > 0 and h > 0) else None
    color = _dominant_color(roi, _COLOR_RANGES, _COLOR_NAMES) if roi is not None else "unknown"
    return {"vehicleColor": color}


# ---------------------------------------------------------------------------
# Crop helpers
# ---------------------------------------------------------------------------

def _safe_bbox(
    bbox: List[float], w_frame: int, h_frame: int
) -> Tuple[int, int, int, int]:
    """Clamp bbox [x, y, w, h] to frame boundaries and return int tuple."""
    bx, by, bw, bh = [int(v) for v in bbox]
    x = max(0, bx)
    y = max(0, by)
    w = min(w_frame - x, bw)
    h = min(h_frame - y, bh)
    return x, y, max(0, w), max(0, h)


def _vertical_slice(crop: np.ndarray, frac_top: float, frac_bot: float) -> Optional[np.ndarray]:
    """Return a vertical slice of *crop* between frac_top and frac_bot (0–1)."""
    if crop is None or crop.size == 0:
        return None
    h = crop.shape[0]
    y0 = max(0, int(h * frac_top))
    y1 = min(h, int(h * frac_bot))
    if y1 <= y0:
        return None
    return crop[y0:y1, :]


# ---------------------------------------------------------------------------
# Color analysis
# ---------------------------------------------------------------------------

def _dominant_color(
    roi: Optional[np.ndarray],
    color_ranges: List[Tuple],
    color_names: List[str],
    min_coverage: float = 0.05,
) -> str:
    """
    Map the dominant pixel color in *roi* (BGR) to a color name string.

    1. Downsample to 64×64.
    2. Convert to HSV.
    3. Tally pixel votes per color using the given ranges.
    4. Return the winning name or "unknown" if coverage < min_coverage.
    """
    if roi is None or roi.size == 0:
        return "unknown"

    thumb = cv2.resize(roi, (64, 64), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(thumb, cv2.COLOR_BGR2HSV)

    votes: Dict[str, int] = {name: 0 for name in color_names}
    total = hsv.shape[0] * hsv.shape[1]

    for entry in color_ranges:
        name, h_lo, h_hi, s_lo, s_hi, v_lo, v_hi = entry
        lower = np.array([h_lo, s_lo, v_lo], dtype=np.uint8)
        upper = np.array([h_hi, s_hi, v_hi], dtype=np.uint8)
        mask = cv2.inRange(hsv, lower, upper)
        votes[name] = votes.get(name, 0) + int(np.count_nonzero(mask))

    best = max(votes, key=lambda k: votes[k])
    if votes[best] < total * min_coverage:
        return "unknown"
    return best


def _estimate_skin_tone(
    full_crop: np.ndarray,
    x: int, y: int, w: int, h: int,
) -> str:
    """
    Estimate skin tone from the face region (top 20%) and exposed hand/arm
    areas, using an HSV skin-pixel mask then colour-range voting.
    """
    face_region = _vertical_slice(full_crop, 0.0, 0.22)
    if face_region is None or face_region.size == 0:
        return "unknown"

    thumb = cv2.resize(face_region, (64, 64), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(thumb, cv2.COLOR_BGR2HSV)

    # Build a broad skin-pixel mask first so we only vote on actual skin pixels
    skin_mask = cv2.inRange(
        hsv,
        np.array([0, 15, 50], dtype=np.uint8),
        np.array([25, 200, 255], dtype=np.uint8),
    )
    skin_pixels = int(np.count_nonzero(skin_mask))
    if skin_pixels < 10:
        return "unknown"

    votes: Dict[str, int] = {name: 0 for name in _SKIN_TONE_NAMES}
    for entry in _SKIN_RANGES:
        name, h_lo, h_hi, s_lo, s_hi, v_lo, v_hi = entry
        lower = np.array([h_lo, s_lo, v_lo], dtype=np.uint8)
        upper = np.array([h_hi, s_hi, v_hi], dtype=np.uint8)
        range_mask = cv2.inRange(hsv, lower, upper)
        combined = cv2.bitwise_and(range_mask, skin_mask)
        votes[name] += int(np.count_nonzero(combined))

    best = max(votes, key=lambda k: votes[k])
    if votes[best] == 0:
        return "unknown"
    return best


# ---------------------------------------------------------------------------
# Hair type classification
# ---------------------------------------------------------------------------

def _classify_hair_type(hair_region: Optional[np.ndarray]) -> str:
    """
    Classify hair texture as straight | wavy | curly | bald.

    Strategy:
    - Convert to grayscale.
    - If the region is very bright/uniform → bald or no hair visible.
    - Measure edge density with Canny: high edge density in a small area → curly.
    - Measure horizontal vs vertical edge ratio:
        mostly horizontal → straight, mixed → wavy, chaotic → curly.
    """
    if hair_region is None or hair_region.size == 0:
        return "unknown"

    # Minimum size guard
    if hair_region.shape[0] < 4 or hair_region.shape[1] < 4:
        return "unknown"

    gray = cv2.cvtColor(hair_region, cv2.COLOR_BGR2GRAY)
    thumb = cv2.resize(gray, (64, 32), interpolation=cv2.INTER_AREA)

    # --- Bald detection: very low edge count + bright region ---
    mean_v = float(np.mean(thumb))
    edges = cv2.Canny(thumb, 30, 90)
    edge_density = float(np.count_nonzero(edges)) / edges.size

    if edge_density < 0.03 and mean_v > 160:
        return "bald"

    if edge_density < 0.04:
        # Very little texture — likely bald or very short
        return "bald"

    # --- Edge direction via Sobel ---
    sobel_x = cv2.Sobel(thumb, cv2.CV_64F, 1, 0, ksize=3)
    sobel_y = cv2.Sobel(thumb, cv2.CV_64F, 0, 1, ksize=3)
    mag_x = float(np.mean(np.abs(sobel_x)))
    mag_y = float(np.mean(np.abs(sobel_y)))

    # High overall edge density = curly
    if edge_density > 0.25:
        return "curly"

    # Direction ratio: strong horizontal edges (sobel_y large) = straight hair hanging down
    ratio = mag_y / (mag_x + 1e-6)
    if ratio > 1.8:
        return "straight"
    if ratio > 1.1:
        return "wavy"
    return "curly"


# ---------------------------------------------------------------------------
# Fallback
# ---------------------------------------------------------------------------

def _unknown_person_attrs() -> Dict[str, str]:
    return {
        "shirtColor": "unknown",
        "pantColor":  "unknown",
        "skinColor":  "unknown",
        "hairColor":  "unknown",
        "hairType":   "unknown",
    }
