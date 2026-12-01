/**
 * Catalogue of object classes the YOLO detector can find (COCO-80).
 *
 * Defaults match the original analysis profile (people, vehicles and animals)
 * so existing videos keep the same results. Pick more groups when processing a
 * video to make detection fit any content — sport, wildlife, cooking, travel…
 */

export const OBJECT_CLASS_GROUPS = [
  {
    id: 'people',
    label: 'People',
    hint: 'person',
    classes: ['person'],
  },
  {
    id: 'vehicles',
    label: 'Vehicles',
    hint: 'Cars, bikes, trains, boats…',
    classes: ['car', 'motorcycle', 'truck', 'bus', 'bicycle', 'train', 'airplane', 'boat'],
  },
  {
    id: 'animals',
    label: 'Animals',
    hint: 'Pets, wildlife, farm animals',
    classes: ['bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe'],
  },
  {
    id: 'sports',
    label: 'Sports & play',
    hint: 'Balls, rackets, boards…',
    classes: ['sports ball', 'frisbee', 'skis', 'snowboard', 'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket'],
  },
  {
    id: 'accessories',
    label: 'Bags & accessories',
    hint: 'Backpacks, umbrellas, ties…',
    classes: ['backpack', 'umbrella', 'handbag', 'tie', 'suitcase'],
  },
  {
    id: 'food',
    label: 'Food & drink',
    hint: 'Meals, fruit, tableware',
    classes: ['banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl'],
  },
  {
    id: 'home',
    label: 'Home & furniture',
    hint: 'Rooms, appliances, decor',
    classes: ['chair', 'couch', 'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'clock', 'vase', 'book'],
  },
  {
    id: 'tech',
    label: 'Tech & personal',
    hint: 'Phones, laptops, small items',
    classes: ['laptop', 'mouse', 'remote', 'keyboard', 'cell phone', 'scissors', 'teddy bear', 'hair drier', 'toothbrush'],
  },
  {
    id: 'street',
    label: 'Street & signs',
    hint: 'Signals, meters, benches',
    classes: ['traffic light', 'fire hydrant', 'stop sign', 'parking meter', 'bench'],
  },
];

// Exactly the classes the worker detected before custom profiles existed.
export const DEFAULT_OBJECT_CLASSES = [
  'person', 'car', 'motorcycle', 'truck', 'bus', 'bicycle',
  'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'bear',
];

export const ALL_OBJECT_CLASSES = [
  ...new Set(OBJECT_CLASS_GROUPS.flatMap((group) => group.classes)),
];

export const VEHICLE_CLASSES = OBJECT_CLASS_GROUPS.find((group) => group.id === 'vehicles').classes;
export const ANIMAL_CLASSES = OBJECT_CLASS_GROUPS.find((group) => group.id === 'animals').classes;

export function normalizeObjectType(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function isPersonType(value) {
  const type = normalizeObjectType(value);
  return type === 'person' || type === 'people';
}

export function isVehicleType(value) {
  const type = normalizeObjectType(value);
  return type === 'vehicle' || VEHICLE_CLASSES.includes(type);
}

export function isAnimalType(value) {
  const type = normalizeObjectType(value);
  return type === 'animal' || ANIMAL_CLASSES.includes(type);
}

const LABEL_OVERRIDES = {
  tv: 'TV',
};

/** "sports ball" → "Sports Ball", "tv" → "TV" */
export function formatObjectType(value) {
  if (!value) return '';
  if (LABEL_OVERRIDES[value]) return LABEL_OVERRIDES[value];
  return value
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Options for the search form: aggregates first, then one optgroup per group. */
export const OBJECT_TYPE_AGGREGATES = [
  { value: '', label: 'Any object' },
  { value: 'Person', label: 'Person' },
  { value: 'Vehicle', label: 'Any vehicle' },
  { value: 'Animal', label: 'Any animal' },
  { value: 'Other', label: 'Other' },
];

export const OBJECT_TYPE_GROUPS = OBJECT_CLASS_GROUPS
  .filter((group) => group.id !== 'people')
  .map((group) => ({
    id: group.id,
    label: group.label,
    options: group.classes.map((value) => ({
      value: formatObjectType(value),
      label: formatObjectType(value),
    })),
  }));
