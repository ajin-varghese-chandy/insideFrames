import { format, formatDistanceToNow, parseISO, isValid } from 'date-fns';

/**
 * Format a byte count to a human-readable string.
 * e.g. 1536 → "1.5 KB"
 */
export function formatBytes(bytes, decimals = 1) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
}

/**
 * Format seconds to HH:MM:SS or MM:SS.
 * e.g. 3723 → "1:02:03"
 */
export function formatDuration(seconds) {
  if (!seconds && seconds !== 0) return '--:--';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;

  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${m}:${String(sec).padStart(2, '0')}`;
}

/**
 * Format a timestamp (seconds from video start) to MM:SS.
 */
export function formatTimestamp(seconds) {
  return formatDuration(seconds);
}

/**
 * Format a date string or Date to a readable date.
 * e.g. "2024-01-15T10:30:00Z" → "Jan 15, 2024"
 */
export function formatDate(dateInput) {
  if (!dateInput) return '—';
  try {
    const date = typeof dateInput === 'string' ? parseISO(dateInput) : dateInput;
    if (!isValid(date)) return '—';
    return format(date, 'MMM d, yyyy');
  } catch {
    return '—';
  }
}

/**
 * Format a date string to a full datetime.
 * e.g. "Jan 15, 2024 at 10:30 AM"
 */
export function formatDateTime(dateInput) {
  if (!dateInput) return '—';
  try {
    const date = typeof dateInput === 'string' ? parseISO(dateInput) : dateInput;
    if (!isValid(date)) return '—';
    return format(date, "MMM d, yyyy 'at' h:mm a");
  } catch {
    return '—';
  }
}

/**
 * Format a date as relative time.
 * e.g. "3 hours ago"
 */
export function formatRelative(dateInput) {
  if (!dateInput) return '—';
  try {
    const date = typeof dateInput === 'string' ? parseISO(dateInput) : dateInput;
    if (!isValid(date)) return '—';
    return formatDistanceToNow(date, { addSuffix: true });
  } catch {
    return '—';
  }
}

/**
 * Format a resolution object or string.
 * e.g. { width: 1920, height: 1080 } → "1920×1080"
 */
export function formatResolution(resolution) {
  if (!resolution) return '—';
  if (typeof resolution === 'string') return resolution;
  if (resolution.width && resolution.height) {
    return `${resolution.width}×${resolution.height}`;
  }
  return '—';
}

/**
 * Format a confidence value (0–1) to a percentage string.
 * e.g. 0.876 → "87.6%"
 */
export function formatConfidence(value) {
  if (value === null || value === undefined) return '—';
  return `${(value * 100).toFixed(1)}%`;
}
