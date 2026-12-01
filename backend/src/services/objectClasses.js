'use strict';

/**
 * Object classes the YOLO worker can detect (COCO-80).
 *
 * The worker stores the class name it reports, so everything here is the
 * canonical, lower-case label used in `Detection.objectType`. The lists are
 * shared by search, AI search and the processing controller so all three
 * accept the same values.
 */

const COCO_CLASSES = [
  // People
  'person',
  // Vehicles
  'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat',
  // Street
  'traffic light', 'fire hydrant', 'stop sign', 'parking meter', 'bench',
  // Animals
  'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe',
  // Bags & accessories
  'backpack', 'umbrella', 'handbag', 'tie', 'suitcase',
  // Sports
  'frisbee', 'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat',
  'baseball glove', 'skateboard', 'surfboard', 'tennis racket',
  // Food & drink
  'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana',
  'apple', 'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza',
  'donut', 'cake',
  // Home & furniture
  'chair', 'couch', 'potted plant', 'bed', 'dining table', 'toilet', 'tv',
  'laptop', 'mouse', 'remote', 'keyboard', 'cell phone', 'microwave', 'oven',
  'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase',
  // Tech & personal
  'scissors', 'teddy bear', 'hair drier', 'toothbrush',
];

const VEHICLE_CLASSES = [
  'car', 'motorcycle', 'truck', 'bus', 'bicycle', 'train', 'airplane', 'boat',
];

const ANIMAL_CLASSES = [
  'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe',
];

// The classes the worker detected before class selection existed. Kept as the
// default so reprocessing an older video produces familiar results.
const DEFAULT_OBJECT_CLASSES = [
  'person', 'car', 'motorcycle', 'truck', 'bus', 'bicycle',
  'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'bear',
];

const COCO_CLASS_SET = new Set(COCO_CLASSES);

/**
 * Keep only known class names, lowercase, de-duplicated, in request order.
 * Returns an empty array when nothing valid was supplied.
 */
function normalizeObjectClasses(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const classes = [];
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const name = entry.trim().toLowerCase();
    if (!COCO_CLASS_SET.has(name) || seen.has(name)) continue;
    seen.add(name);
    classes.push(name);
  }
  return classes;
}

module.exports = {
  COCO_CLASSES,
  COCO_CLASS_SET,
  VEHICLE_CLASSES,
  ANIMAL_CLASSES,
  DEFAULT_OBJECT_CLASSES,
  normalizeObjectClasses,
};
