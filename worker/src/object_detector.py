"""
YOLOv8 object detection wrapper.

Loads the model once at module level (lazy) and exposes a simple
detect(frame_path) → List[Detection] interface.
"""
import logging
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np

logger = logging.getLogger(__name__)

# COCO class names we care about, mapped to our objectType label
SUPPORTED_CLASS_MAP: Dict[str, str] = {
    "person": "person",
    "car": "car",
    "motorcycle": "motorcycle",
    "truck": "truck",
    "bus": "bus",
    "bicycle": "bicycle",
    "bird": "animal",
    "cat": "animal",
    "dog": "animal",
    "horse": "animal",
    "sheep": "animal",
    "cow": "animal",
    "bear": "animal",
}


@dataclass
class Detection:
    """Single detection result from YOLO."""
    class_name: str          # our objectType label
    bbox: List[float]        # [x, y, w, h] in pixels (top-left origin)
    confidence: float
    # Populated by the tracker after update()
    track_id: Optional[int] = field(default=None)


class ObjectDetector:
    """
    Wraps a YOLOv8 model.  The heavy import and model load happen on the
    first call to ensure the worker starts quickly even without a GPU.
    """

    def __init__(self, model_path: str, confidence_threshold: float = 0.4,
                 imgsz: int = 320) -> None:
        self._model_path = model_path
        self._confidence_threshold = confidence_threshold
        self._imgsz = imgsz
        self._model = None  # loaded lazily

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def detect(self, frame_path: str) -> List[Detection]:
        """
        Run inference on a single *frame_path*.
        Returns detections for supported classes above the confidence threshold.
        """
        return self.detect_batch([frame_path])[0]

    def detect_batch(self, frame_paths: List[str]) -> List[List[Detection]]:
        """
        Run inference on a batch of frame paths in one YOLO forward pass.
        Returns a list of detection lists, one per input frame.
        """
        model = self._get_model()

        results = model(
            frame_paths,
            conf=self._confidence_threshold,
            imgsz=self._imgsz,
            verbose=False,
            stream=False,
        )

        all_detections: List[List[Detection]] = []
        for result in results:
            frame_dets: List[Detection] = []
            boxes = result.boxes
            if boxes is not None:
                class_ids  = boxes.cls.cpu().numpy().astype(int)
                confidences = boxes.conf.cpu().numpy().astype(float)
                xyxy        = boxes.xyxy.cpu().numpy()
                names: Dict[int, str] = result.names

                for cls_id, conf, box in zip(class_ids, confidences, xyxy):
                    raw_name   = names.get(int(cls_id), "")
                    object_type = SUPPORTED_CLASS_MAP.get(raw_name)
                    if object_type is None:
                        continue
                    x1, y1, x2, y2 = box
                    bbox = [float(x1), float(y1), float(x2 - x1), float(y2 - y1)]
                    frame_dets.append(Detection(
                        class_name=object_type,
                        bbox=bbox,
                        confidence=float(conf),
                    ))
            all_detections.append(frame_dets)

        logger.debug("Batch of %d frames → %d total detections",
                     len(frame_paths), sum(len(d) for d in all_detections))
        return all_detections

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _get_model(self):
        if self._model is None:
            self._model = self._load_model()
        return self._model

    def _load_model(self):
        try:
            from ultralytics import YOLO  # deferred import
        except ImportError as exc:
            raise ImportError(
                "ultralytics is not installed. "
                "Run: pip install ultralytics"
            ) from exc

        path = self._model_path
        if not os.path.isabs(path):
            # Resolve relative to the worker root (parent of src/)
            worker_root = Path(__file__).parent.parent
            path = str(worker_root / path)

        logger.info("Loading YOLO model from %s", path)
        model = YOLO(path)
        logger.info("YOLO model loaded.")
        return model
