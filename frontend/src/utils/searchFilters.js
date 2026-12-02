import { formatObjectType } from './objectClasses';

export const EMPTY_FILTERS = {
  video_ids: [],
  date: '',
  time_start: '',
  time_end: '',
  object_types: [],
  person_id: '',
  shirt_color: '',
  pant_color: '',
  skin_color: '',
  hair_color: '',
  hair_type: '',
  vehicle_color: '',
  min_confidence: 0.3,
  camera: '',
  tags: '',
};

const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);

export function buildSearchPayload(filters) {
  const payload = {};
  const camera = filters.camera.trim();

  if (filters.video_ids.length) payload.videoIds = filters.video_ids;
  if (filters.date) {
    payload.dateRange = { start: filters.date, end: `${filters.date}T23:59:59.999Z` };
  }
  if (filters.time_start || filters.time_end) {
    payload.timeRange = { start: filters.time_start, end: filters.time_end };
  }
  if (filters.object_types.length) payload.objectType = filters.object_types[0].toLowerCase();
  if (filters.person_id) payload.personId = filters.person_id;
  if (filters.shirt_color) payload.shirtColor = filters.shirt_color;
  if (filters.pant_color) payload.pantColor = filters.pant_color;
  if (filters.skin_color) payload.skinColor = filters.skin_color;
  if (filters.hair_color) payload.hairColor = filters.hair_color;
  if (filters.hair_type) payload.hairType = filters.hair_type;
  if (filters.vehicle_color) payload.vehicleColor = filters.vehicle_color;
  if (filters.min_confidence > 0) payload.minConfidence = filters.min_confidence;
  if (camera) payload.cameraLocation = camera;
  const tags = filters.tags
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tags.length) payload.tags = tags;

  return payload;
}

export function payloadToFormFilters(query = {}) {
  return {
    video_ids: query.videoIds ?? [],
    date: (query.dateRange?.start ?? query.dateRange?.end)?.slice(0, 10) ?? '',
    time_start: query.timeRange?.start ?? '',
    time_end: query.timeRange?.end ?? '',
    object_types: query.objectType ? [formatObjectType(query.objectType)] : [],
    person_id: query.personId ?? '',
    shirt_color: query.shirtColor || query.clothingColor || '',
    pant_color: query.pantColor ?? '',
    skin_color: query.skinColor ?? '',
    hair_color: query.hairColor ?? '',
    hair_type: query.hairType ?? '',
    vehicle_color: query.vehicleColor ?? '',
    min_confidence: query.minConfidence ?? 0,
    camera: query.cameraLocation ?? '',
    tags: Array.isArray(query.tags) ? query.tags.join(', ') : (query.tags ?? ''),
  };
}

export function describeSearchPayload(filters, peopleById = {}) {
  if (!filters) return [];

  const chips = [];
  const startDate = filters.dateRange?.start?.slice(0, 10);
  const endDate = filters.dateRange?.end?.slice(0, 10);
  const { start: startTime, end: endTime } = filters.timeRange ?? {};
  const attributes = [
    ['shirtColor', 'Shirt', filters.shirtColor || filters.clothingColor],
    ['pantColor', 'Pants', filters.pantColor],
    ['hairColor', 'Hair color', filters.hairColor],
    ['hairType', 'Hair type', filters.hairType],
    ['skinColor', 'Skin tone', filters.skinColor],
    ['vehicleColor', 'Vehicle color', filters.vehicleColor],
  ];

  if (filters.objectType) {
    const typeLabel = filters.objectType === 'vehicle'
      ? 'Any vehicle'
      : filters.objectType === 'animal'
      ? 'Any animal'
      : formatObjectType(filters.objectType);
    chips.push({ key: 'objectType', label: typeLabel });
  }
  if (filters.personId) {
    const personName = peopleById[filters.personId];
    chips.push({ key: 'personId', label: personName ? `Person: ${personName}` : 'Registered person' });
  }
  if (filters.videoIds?.length) {
    const count = filters.videoIds.length;
    chips.push({ key: 'videoIds', label: `${count} video${count === 1 ? '' : 's'}` });
  }
  if (startDate && endDate && startDate !== endDate) {
    chips.push({ key: 'dateRange', label: `Date ${startDate} to ${endDate}` });
  } else if (startDate || endDate) {
    chips.push({ key: 'dateRange', label: `Date ${startDate ?? endDate}` });
  }
  if (startTime || endTime) {
    chips.push({ key: 'timeRange', label: `Video time ${startTime || '00:00'}–${endTime || '23:59'}` });
  }
  for (const [key, label, value] of attributes) {
    if (value) chips.push({ key, label: `${label} ${capitalize(value)}` });
  }
  if (filters.cameraLocation) chips.push({ key: 'cameraLocation', label: filters.cameraLocation });
  if (filters.tags) {
    const tagList = Array.isArray(filters.tags) ? filters.tags : String(filters.tags).split(',').map((t) => t.trim()).filter(Boolean);
    tagList.forEach((tag) => chips.push({ key: 'tags', label: `Tag ${tag}` }));
  }
  if (filters.minConfidence > 0) {
    chips.push({ key: 'minConfidence', label: `${Math.round(filters.minConfidence * 100)}%+ confidence` });
  }

  return chips;
}
