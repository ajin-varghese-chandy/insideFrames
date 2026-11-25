/**
 * Shared labels/variants for incident types, review statuses and severities.
 * Icons live in the components so this module stays plain data.
 */

export const REVIEW_STATUS_META = {
  new:           { label: 'New',           variant: 'blue'   },
  acknowledged:  { label: 'Acknowledged',  variant: 'indigo' },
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
