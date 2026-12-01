/**
 * Shared labels/variants for incident types, review statuses and severities.
 * Icons live in the components so this module stays plain data.
 */

export const REVIEW_STATUS_META = {
  new:           { label: 'New',           variant: 'blue'   },
  acknowledged:  { label: 'Acknowledged',  variant: 'blue' },
  investigating: { label: 'Investigating', variant: 'yellow' },
  resolved:      { label: 'Resolved',      variant: 'green'  },
  dismissed:     { label: 'Dismissed',     variant: 'gray'   },
};

export const SEVERITY_META = {
  low:      { label: 'Low',      variant: 'gray'   },
  medium:   { label: 'Medium',   variant: 'yellow' },
  high:     { label: 'High',     variant: 'orange' },
  critical: { label: 'Critical', variant: 'red'    },
};

export const INCIDENT_TYPE_META = {
  fall:     { label: 'Fall',     variant: 'red'    },
  accident: { label: 'Accident', variant: 'orange' },
  other:    { label: 'Incident', variant: 'yellow' },
};

export const REVIEW_STATUS_OPTIONS = [
  { value: 'new',           label: 'New' },
  { value: 'acknowledged',  label: 'Acknowledged' },
  { value: 'investigating', label: 'Investigating' },
  { value: 'resolved',      label: 'Resolved' },
  { value: 'dismissed',     label: 'Dismissed' },
];

export const SEVERITY_OPTIONS = [
  { value: 'low',      label: 'Low' },
  { value: 'medium',   label: 'Medium' },
  { value: 'high',     label: 'High' },
  { value: 'critical', label: 'Critical' },
];

export const INCIDENT_TYPE_OPTIONS = [
  { value: 'fall',     label: 'Fall' },
  { value: 'accident', label: 'Accident' },
  { value: 'other',    label: 'Other' },
];

export const SORT_OPTIONS = [
  { value: 'newest',          label: 'Newest first' },
  { value: 'oldest',          label: 'Oldest first' },
  { value: 'time-asc',        label: 'Incident time · earliest' },
  { value: 'time-desc',       label: 'Incident time · latest' },
  { value: 'confidence-desc', label: 'Confidence · high to low' },
];

export function reviewStatusMeta(status) {
  return REVIEW_STATUS_META[status] ?? REVIEW_STATUS_META.new;
}

export function severityMeta(severity) {
  return SEVERITY_META[severity] ?? SEVERITY_META.medium;
}

export function incidentTypeMeta(type) {
  return INCIDENT_TYPE_META[type] ?? INCIDENT_TYPE_META.other;
}

/**
 * Suggested clip window around an incident.
 *
 * Uses the incident's own event window (timestamp .. endTime) and adds a
 * consistent pre-roll / post-roll. Clamping to the source duration keeps the
 * integration from requesting frames that do not exist — FFmpeg then cuts
 * exactly the window shown in the Clip Studio.
 */
export const INCIDENT_CLIP_PRE_ROLL = 4;
export const INCIDENT_CLIP_POST_ROLL = 5;
export const INCIDENT_CLIP_MIN_SECONDS = 4;

export function incidentClipWindow(incident, duration = 0) {
  const timestamp = Math.max(0, Number(incident?.timestamp) || 0);
  const rawEnd = Number(incident?.endTime);
  const eventEnd = Number.isFinite(rawEnd) && rawEnd > timestamp
    ? rawEnd
    : timestamp + 2;
  const sourceDuration = Math.max(0, Number(duration) || 0);

  let start = Math.max(0, timestamp - INCIDENT_CLIP_PRE_ROLL);
  let end = Math.max(
    start + INCIDENT_CLIP_MIN_SECONDS,
    eventEnd + INCIDENT_CLIP_POST_ROLL
  );

  if (sourceDuration > 0) {
    start = Math.min(start, Math.max(0, sourceDuration - 1));
    end = Math.min(Math.max(start + INCIDENT_CLIP_MIN_SECONDS, end), sourceDuration);
  }
  if (end <= start) {
    end = start + INCIDENT_CLIP_MIN_SECONDS;
  }

  return {
    start: Math.round(start * 100) / 100,
    end: Math.round(end * 100) / 100,
  };
}
