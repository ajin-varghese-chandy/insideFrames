import React, { useState } from 'react';
import {
  Check, CheckCheck, ExternalLink, UserCheck, MessageSquare,
  ChevronDown, ChevronUp,
} from 'lucide-react';
import Badge from '../common/Badge';
import Button from '../common/Button';
import Modal from '../common/Modal';
import { formatRelative, formatTimestamp, formatDateTime } from '../../utils/formatters';
import {
  reviewStatusMeta, severityMeta, incidentTypeMeta,
  REVIEW_STATUS_OPTIONS, SEVERITY_OPTIONS,
} from '../../utils/incidents';

export default function IncidentDetailModal({
  incident,
  onClose,
  onTriage,
  onNote,
  pending,
  notePending,
  onJumpToPlayer,
}) {
  const [note, setNote] = useState('');
  const [showNotes, setShowNotes] = useState(true);

  if (!incident) return null;

  const video = incident.videoId;
  const videoId = video?._id ?? video;
  const typeMeta = incidentTypeMeta(incident.type);
  const statusMeta = reviewStatusMeta(incident.reviewStatus);
  const sevMeta = severityMeta(incident.severity);

  const submitNote = (e) => {
    e.preventDefault();
    const text = note.trim();
    if (!text) return;
    onNote(incident, text, { onSuccess: () => setNote('') });
  };

  return (
    <Modal isOpen onClose={onClose} title="Incident details" size="lg">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={typeMeta.variant}>{typeMeta.label}</Badge>
          <Badge variant={statusMeta.variant} size="sm">{statusMeta.label}</Badge>
          <Badge variant={sevMeta.variant} size="sm" dot>{sevMeta.label}</Badge>
          <span className="ml-auto text-xs text-gray-400">
            {Math.round((incident.confidence ?? 0) * 100)}% confidence
          </span>
        </div>

        <p className="text-sm text-gray-600">
          {incident.description || 'Incident detected during analysis.'}
        </p>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-gray-100 bg-gray-50/60 p-4 text-xs">
          <div>
            <dt className="text-gray-400">Video</dt>
            <dd className="mt-0.5 font-medium text-gray-800">{video?.originalName ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-400">Camera / location</dt>
            <dd className="mt-0.5 font-medium text-gray-800">
              {[video?.cameraName, video?.location].filter(Boolean).join(' · ') || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-gray-400">Incident time</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-gray-800">
              {formatTimestamp(incident.timestamp)}
              {incident.endTime ? ` – ${formatTimestamp(incident.endTime)}` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-gray-400">Tracks</dt>
            <dd className="mt-0.5 font-medium text-gray-800">
              {incident.involvedTrackIds?.length ? incident.involvedTrackIds.join(', ') : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-gray-400">Assignee</dt>
            <dd className="mt-0.5 font-medium text-gray-800">{incident.assignee?.email || 'Unassigned'}</dd>
          </div>
          <div>
            <dt className="text-gray-400">Reviewed</dt>
            <dd className="mt-0.5 font-medium text-gray-800">
              {incident.reviewedAt
                ? `${formatDateTime(incident.reviewedAt)}${incident.reviewedBy?.email ? ` · ${incident.reviewedBy.email}` : ''}`
                : 'Not reviewed'}
            </dd>
          </div>
        </dl>

        {/* Triage */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Triage</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {REVIEW_STATUS_OPTIONS.map(({ value, label }) => (
              <Button
                key={value}
                size="xs"
                variant={incident.reviewStatus === value ? 'primary' : 'secondary'}
                isLoading={pending}
                onClick={() => onTriage(incident, { reviewStatus: value })}
                icon={value === 'acknowledged' ? Check : value === 'resolved' ? CheckCheck : undefined}
              >
                {label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <label className="flex items-center gap-1.5 text-xs text-gray-500">
              Severity
              <select
                value={incident.severity || 'medium'}
                onChange={(e) => onTriage(incident, { severity: e.target.value })}
                className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
              >
                {SEVERITY_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>

            <Button
              size="xs"
              variant="secondary"
              icon={UserCheck}
              isLoading={pending}
              onClick={() => onTriage(incident, { assigneeId: 'me' })}
            >
              Assign to me
            </Button>
            {incident.assignee && (
              <Button
                size="xs"
                variant="ghost"
                isLoading={pending}
                onClick={() => onTriage(incident, { assigneeId: null })}
              >
                Unassign
              </Button>
            )}

            {onJumpToPlayer ? (
              <Button
                size="xs"
                variant="ghost"
                icon={ExternalLink}
                onClick={() => {
                  onJumpToPlayer(incident.timestamp);
                  onClose();
                }}
              >
                Jump to moment
              </Button>
            ) : (
              <Button
                size="xs"
                variant="ghost"
                icon={ExternalLink}
                onClick={() => window.open(`/videos/${videoId}?t=${incident.timestamp}`, '_blank')}
              >
                Open in player
              </Button>
            )}
          </div>
        </div>

        {/* Notes */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowNotes((s) => !s)}
            className="flex w-full items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-400 transition-colors hover:text-gray-600"
          >
            <MessageSquare size={13} />
            Notes · {incident.notes?.length ?? 0}
            {showNotes ? <ChevronUp size={14} className="ml-auto" /> : <ChevronDown size={14} className="ml-auto" />}
          </button>

          {showNotes && (
            <>
              {incident.notes?.length > 0 ? (
                <ul className="max-h-52 space-y-2 overflow-y-auto">
                  {incident.notes.map((n) => (
                    <li key={n._id ?? `${n.createdAt}-${n.text}`} className="rounded-lg border border-gray-100 bg-white p-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400">
                        <span className="truncate">{n.authorEmail || 'Unknown user'}</span>
                        <span className="shrink-0">{formatRelative(n.createdAt)}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-gray-700">{n.text}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-gray-400">No notes yet.</p>
              )}

              <form onSubmit={submitNote} className="flex items-start gap-2">
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  placeholder="Add an investigation note…"
                  className="min-h-[42px] flex-1 resize-y rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-700 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
                />
                <Button size="xs" type="submit" isLoading={notePending} disabled={!note.trim()}>
                  Add note
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
