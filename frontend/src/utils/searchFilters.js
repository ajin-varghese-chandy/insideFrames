// Helpers shared between the search form and the search page so the two
// stay in sync (filters shown in the form == criteria actually searched).

export const EMPTY_FILTERS = {
  video_ids:    [],
  date:         '',
  time_start:   '',
  time_end:     '',
  object_types: [],
  shirt_color:  '',
  pant_color:   '',
  skin_color:   '',
  hair_color:   '',
  hair_type:    '',
  vehicle_color: '',
  min_confidence: 0.3,
  camera:       '',
  location:     '',
};

const CAP = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

export function buildSearchPayload(filters) {
  const payload = {};

  if (filters.video_ids.length)   payload.videoIds      = filters.video_ids;
  if (filters.date)                payload.dateRange     = { start: filters.date, end: filters.date };
  if (filters.time_start || filters.time_end)
    payload.timeRange = { start: filters.time_start, end: filters.time_end };
  if (filters.object_types.length) payload.objectType   = filters.object_types[0].toLowerCase();
  if (filters.shirt_color)         payload.shirtColor   = filters.shirt_color;
  if (filters.pant_color)          payload.pantColor    = filters.pant_color;
  if (filters.skin_color)          payload.skinColor    = filters.skin_color;
  if (filters.hair_color)          payload.hairColor    = filters.hair_color;
  if (filters.hair_type)           payload.hairType     = filters.hair_type;
  if (filters.vehicle_color)       payload.vehicleColor = filters.vehicle_color;
  if (filters.min_confidence !== 0) payload.minConfidence = filters.min_confidence;
  if (filters.camera || filters.location)
    payload.cameraLocation = filters.camera || filters.location;

  return payload;
}

export function payloadToFormFilters(q = {}) {
  return {
    ...EMPTY_FILTERS,
    video_ids:    q.videoIds ?? [],
    date:         q.dateRange?.start ?? '',
    time_start:   q.timeRange?.start ?? '',
    time_end:     q.timeRange?.end ?? '',
    object_types: q.objectType ? [CAP(q.objectType)] : [],
    shirt_color:  q.shirtColor ?? '',
    pant_color:   q.pantColor ?? '',
    skin_color:   q.skinColor ?? '',
    hair_color:   q.hairColor ?? '',
    hair_type:    q.hairType ?? '',
    vehicle_color: q.vehicleColor ?? '',
    min_confidence: q.minConfidence != null ? q.minConfidence : EMPTY_FILTERS.min_confidence,
    camera:       q.cameraLocation ?? '',
    location:     '',
  };
}

export function describeSearchPayload(filters) {
  if (!filters) return [];
  const chips = [];

  if (filters.objectType) chips.push({ key: 'objectType', label: CAP(filters.objectType) });
  if (filters.videoIds?.length)
    chips.push({ key: 'videoIds', label: `${filters.videoIds.length} video${filters.videoIds.length > 1 ? 's' : ''}` });
  if (filters.dateRange?.start) chips.push({ key: 'dateRange', label: `Date ${filters.dateRange.start}` });
  if (filters.timeRange?.start || filters.timeRange?.end)
    chips.push({ key: 'timeRange', label: `Time ${filters.timeRange.start || '00:00'}–${filters.timeRange.end || '23:59'}` });
  if (filters.shirtColor) chips.push({ key: 'shirtColor', label: `Shirt ${CAP(filters.shirtColor)}` });
  if (filters.pantColor) chips.push({ key: 'pantColor', label: `Pants ${CAP(filters.pantColor)}` });
  if (filters.hairColor) chips.push({ key: 'hairColor', label: `Hair ${CAP(filters.hairColor)}` });
  if (filters.hairType) chips.push({ key: 'hairType', label: `Hair ${CAP(filters.hairType)}` });
  if (filters.skinColor) chips.push({ key: 'skinColor', label: `Skin ${CAP(filters.skinColor)}` });
  if (filters.vehicleColor) chips.push({ key: 'vehicleColor', label: `Vehicle ${CAP(filters.vehicleColor)}` });
  if (filters.cameraLocation) chips.push({ key: 'cameraLocation', label: filters.cameraLocation });
  if (filters.minConfidence != null)
    chips.push({ key: 'minConfidence', label: `≥ ${Math.round(filters.minConfidence * 100)}% confidence` });

  return chips;
}

export function describeHistoryQuery(q = {}) {
  const parts = [];
  if (q.objectType) parts.push(CAP(q.objectType));
  if (q.shirtColor) parts.push(`shirt ${q.shirtColor}`);
  if (q.hairColor) parts.push(`hair ${q.hairColor}`);
  if (q.vehicleColor) parts.push(`vehicle ${q.vehicleColor}`);
  if (q.cameraLocation) parts.push(q.cameraLocation);
  if (q.minConfidence != null) parts.push(`≥${Math.round(q.minConfidence * 100)}%`);
  if (q.videoIds?.length) parts.push(`${q.videoIds.length} video${q.videoIds.length > 1 ? 's' : ''}`);
  if (q.dateRange?.start) parts.push(q.dateRange.start);
  if (q.timeRange?.start) parts.push(`${q.timeRange.start}–${q.timeRange.end || '23:59'}`);
  return parts.length ? parts.join(' · ') : 'All detections';
}
