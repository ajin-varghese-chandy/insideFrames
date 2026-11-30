import React, { useState } from 'react';
import { AlertTriangle, Car, Activity, Play, Scissors, Check, XCircle } from 'lucide-react';
import Badge from '../common/Badge';
import Button from '../common/Button';
import { formatTimestamp } from '../../utils/formatters';
import { detectionThumbnailUrl } from '../../utils/thumbnails';
import { reviewStatusMeta, severityMeta } from '../../utils/incidents';

const TYPE_META = {
  fall: {
    label: 'Fall detected',
    variant: 'red',
    Icon: Activity,
    iconColor: 'text-red-500',
  },
  accident: {
    label: 'Vehicle accident',
    variant: 'orange',
    Icon: Car,
    iconColor: 'text-orange-500',
  },
  other: {
    label: 'Incident',
    variant: 'yellow',
    Icon: AlertTriangle,
    iconColor: 'text-yellow-500',
  },
};

export default function IncidentCard({ incident, onJump, onMakeClip, onTriage, onOpenDetails, isTriaging }) {
  const [imgError, setImgError] = useState(false);

  const meta = TYPE_META[incident.type] ?? TYPE_META.other;
  const { Icon, iconColor } = meta;
  const statusMeta = reviewStatusMeta(incident.reviewStatus);
  const sevMeta = severityMeta(incident.severity);

  const thumbUrl = detectionThumbnailUrl(incident.thumbnailPath);
  const end = incident.endTime ?? incident.timestamp + 15;
  const windowSeconds = Math.max(0, end - incident.timestamp);
  const canTriage = typeof onTriage === 'function';
  const isNew = (incident.reviewStatus ?? 'new') === 'new';
  const isClosed = ['resolved', 'dismissed'].includes(incident.reviewStatus ?? 'new');

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition-shadow hover:border-gray-200 hover:shadow-md">
      {/* Thumbnail */}
      <div className="relative aspect-video w-full overflow-hidden bg-gray-900">
        {thumbUrl && !imgError ? (
          <img
            src={thumbUrl}
            alt={meta.label}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Icon size={32} className={iconColor} />
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/0" />
        <div className="pointer-events-none absolute inset-0 bg-red-500/5" />

        <div className="absolute left-2.5 top-2.5">
          <Badge variant={meta.variant} size="sm" dot pulse>
            {meta.label}
          </Badge>
        </div>

        <div className="absolute right-2.5 top-2.5">
          <Badge variant={statusMeta.variant} size="sm">
            {statusMeta.label}
          </Badge>
        </div>

        <button
          type="button"
          onClick={() => onJump?.(incident.timestamp)}
          className="absolute bottom-2 left-2.5 inline-flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-1 font-mono text-[11px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/80"
          title="Jump to incident"
        >
          <Play size={11} />
          {formatTimestamp(incident.timestamp)}
        </button>

        <span className="absolute bottom-2 right-2.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-sm">
          {Math.round((incident.confidence ?? 0) * 100)}% match
        </span>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-2 p-3.5">
        <p className="line-clamp-2 text-xs text-gray-500">
          {incident.description ?? 'Incident detected during analysis.'}
        </p>

        {incident.involvedTrackIds?.length > 0 && (
          <p className="truncate text-[11px] text-gray-400">
            Tracks: {incident.involvedTrackIds.join(', ')}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={sevMeta.variant} size="sm" dot>{sevMeta.label} severity</Badge>
          {canTriage && !isClosed && (
            <div className="ml-auto flex items-center gap-2">
              {isNew && (
                <button
                  type="button"
                  disabled={isTriaging}
                  onClick={() => onTriage(incident, { reviewStatus: 'acknowledged' })}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 transition-colors hover:text-blue-800 disabled:opacity-50"
                >
                  <Check size={12} /> Acknowledge
                </button>
              )}
              <button
                type="button"
                disabled={isTriaging}
                onClick={() => onTriage(incident, { reviewStatus: 'dismissed' })}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-400 transition-colors hover:text-red-600 disabled:opacity-50"
                title="Mark as false positive"
              >
                <XCircle size={12} /> Dismiss
              </button>
            </div>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
          <span className="text-[11px] tabular-nums text-gray-400">
            {windowSeconds > 0 ? `${Math.round(windowSeconds)}s window` : 'Instant event'}
          </span>
          <div className="flex items-center gap-1.5">
            {onOpenDetails && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => onOpenDetails(incident)}
              >
                Details
              </Button>
            )}
            <Button
              size="xs"
              icon={Scissors}
              onClick={() => onMakeClip?.(incident)}
            >
              Clip
            </Button>
            <Button
              size="xs"
              variant="secondary"
              icon={Play}
              onClick={() => onJump?.(incident.timestamp)}
            >
              Jump
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}
