import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Siren, Activity, Car, AlertTriangle, Play, Scissors, Check, CheckCheck,
  XCircle, SearchX, ArrowUpDown, Filter, MessageSquare, ExternalLink,
  UserCheck, AlertCircle, ChevronDown, ChevronUp,
} from 'lucide-react';

import Badge from '../components/common/Badge';
import Button from '../components/common/Button';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import Pagination from '../components/common/Pagination';
import Modal from '../components/common/Modal';
import ClipModal from '../components/common/ClipModal';

import { useIncidentQueue, useUpdateIncident, useAddIncidentNote } from '../hooks/useIncidents';
import { detectionThumbnailUrl } from '../utils/thumbnails';
import { formatRelative, formatTimestamp, formatDateTime } from '../utils/formatters';
import {
  reviewStatusMeta, severityMeta, incidentTypeMeta,
  REVIEW_STATUS_OPTIONS, SEVERITY_OPTIONS, INCIDENT_TYPE_OPTIONS, SORT_OPTIONS,
} from '../utils/incidents';

const PER_PAGE = 12;

const TYPE_ICONS = { fall: Activity, accident: Car, other: AlertTriangle };

const STATUS_FILTERS = [
  { value: 'open', label: 'Open' },
  { value: 'new', label: 'New' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'investigating', label: 'Investigating' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

function StatusBadge({ status }) {
  const meta = reviewStatusMeta(status);
  return <Badge variant={meta.variant} size="sm">{meta.label}</Badge>;
}

function SeverityBadge({ severity }) {
  const meta = severityMeta(severity);
  return <Badge variant={meta.variant} size="sm" dot>{meta.label}</Badge>;
}

function StatCard({ label, value, tone = 'gray', active, onClick }) {
  const tones = {
    gray:   'text-gray-700 bg-gray-50 border-gray-200',
    blue:   'text-blue-700 bg-blue-50 border-blue-100',
    indigo: 'text-indigo-700 bg-indigo-50 border-indigo-100',
    yellow: 'text-yellow-700 bg-yellow-50 border-yellow-100',
    green:  'text-green-700 bg-green-50 border-green-100',
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-xl border p-3 text-left transition-all ${
        active ? 'ring-2 ring-indigo-500 ring-offset-1' : 'hover:shadow-sm'
      } ${tones[tone] ?? tones.gray}`}
    >
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs font-medium opacity-80">{label}</p>
    </button>
  );
}

function IncidentQueueCard({ incident, onOpen, onTriage, pending, onMakeClip }) {
  const [imgError, setImgError] = useState(false);
  const navigate = useNavigate();

  const typeMeta = incidentTypeMeta(incident.type);
  const TypeIcon = TYPE_ICONS[incident.type] ?? TypeIconsFallback;
  const video = incident.videoId;
  const thumbUrl = detectionThumbnailUrl(incident.thumbnailPath);
  const isOpen = incident.reviewStatus !== 'resolved' && incident.reviewStatus !== 'dismissed';

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition-shadow hover:shadow-md">
      <div className="relative aspect-video w-full overflow-hidden bg-gray-900">
        {thumbUrl && !imgError ? (
          <img
            src={thumbUrl}
            alt={typeMeta.label}
            loading="lazy"
            className="h-full w-full object-cover"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <TypeIcon size={30} className="text-gray-600" />
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/0" />

        <div className="absolute left-2 top-2 flex items-center gap-1.5">
          <Badge variant={typeMeta.variant} size="sm">{typeMeta.label}</Badge>
          <StatusBadge status={incident.reviewStatus} />
        </div>

        <span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-sm">
          {Math.round((incident.confidence ?? 0) * 100)}%
        </span>

        <button
          type="button"
          onClick={() => navigate(`/videos/${video?._id ?? video}?t=${incident.timestamp}`)}
          className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-1 font-mono text-[11px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/80"
          title="Open video at this moment"
        >
          <Play size={11} />
          {formatTimestamp(incident.timestamp)}
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-gray-900" title={video?.originalName}>
              {video?.originalName ?? 'Unknown video'}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-gray-500">
              {[video?.cameraName, video?.location].filter(Boolean).join(' · ') || 'No camera info'}
            </p>
          </div>
          <SeverityBadge severity={incident.severity} />
        </div>

        <p className="line-clamp-2 text-xs text-gray-500">
          {incident.description || 'Incident detected during analysis.'}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-[11px] text-gray-400">
          <span>{formatRelative(incident.createdAt)}</span>
          <span className="truncate">
            {incident.assignee?.email ? `→ ${incident.assignee.email}` : 'Unassigned'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 border-t border-gray-50 pt-2">
          <Button size="xs" variant="secondary" onClick={() => onOpen(incident)} className="flex-1">
            Details
          </Button>
          {isOpen && incident.reviewStatus === 'new' && (
            <Button
              size="xs"
              variant="secondary"
              icon={Check}
              isLoading={pending}
              onClick={() => onTriage(incident, { reviewStatus: 'acknowledged' })}
              title="Acknowledge"
            >
              Ack
            </Button>
          )}
          <Button
            size="xs"
            variant="ghost"
            icon={Scissors}
            onClick={() => onMakeClip(incident)}
            title="Create a clip"
          />
          {isOpen && (
            <Button
              size="xs"
              variant="ghost"
              icon={XCircle}
              isLoading={pending}
              onClick={() => onTriage(incident, { reviewStatus: 'dismissed' })}
              className="text-red-400 hover:bg-red-50 hover:text-red-600"
              title="Dismiss as false positive"
            />
          )}
        </div>
      </div>
    </article>
  );
}

// Keeps the fallback icon out of the hot path above.
function TypeIconsFallback(props) {
  return <AlertTriangle {...props} />;
}

function IncidentDetailModal({ incident, onClose, onTriage, onNote, pending, notePending }) {
  const [note, setNote] = useState('');
  const [showNotes, setShowNotes] = useState(true);

  if (!incident) return null;

  const video = incident.videoId;
  const typeMeta = incidentTypeMeta(incident.type);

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
          <StatusBadge status={incident.reviewStatus} />
          <SeverityBadge severity={incident.severity} />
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
                value={incident.severity}
                onChange={(e) => onTriage(incident, { severity: e.target.value })}
                className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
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

            <Button
              size="xs"
              variant="ghost"
              icon={ExternalLink}
              onClick={() => window.open(`/videos/${video?._id ?? video}?t=${incident.timestamp}`, '_blank')}
            >
              Open in player
            </Button>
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
                  className="min-h-[42px] flex-1 resize-y rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-700 focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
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

export default function IncidentsPage() {
  const [status, setStatus] = useState('open');
  const [type, setType] = useState('all');
  const [severity, setSeverity] = useState('all');
  const [assignee, setAssignee] = useState('all');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const [detail, setDetail] = useState(null);
  const [clipTarget, setClipTarget] = useState(null);

  const params = useMemo(() => ({
    status,
    type,
    severity,
    assignee,
    sort,
    page,
    limit: PER_PAGE,
  }), [status, type, severity, assignee, sort, page]);

  const { data, isLoading, isError, error, isFetching } = useIncidentQueue(params);
  const updateMutation = useUpdateIncident();
  const noteMutation = useAddIncidentNote();

  const incidents = data?.incidents ?? [];
  const counts = data?.counts ?? { total: 0, byStatus: {}, byType: {} };
  const totalPages = data?.pagination?.pages ?? 1;
  const total = data?.pagination?.total ?? 0;

  const pendingId = updateMutation.isPending ? updateMutation.variables?.id : null;
  const notePendingId = noteMutation.isPending ? noteMutation.variables?.id : null;

  // Keep the open modal in sync with refreshed queue data.
  const openIncident = detail
    ? incidents.find((i) => i._id === detail._id) ?? detail
    : null;

  const changeFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const triage = (incident, patch, options = {}) => {
    updateMutation.mutate(
      { id: incident._id, ...patch },
      {
        onSuccess: (res) => {
          if (detail && res?.incident) setDetail(res.incident);
          options.onSuccess?.(res);
        },
      }
    );
  };

  const addNote = (incident, text, options = {}) => {
    noteMutation.mutate({ id: incident._id, text }, options);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Incident Review</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Triage detected falls, accidents and anomalies across every video.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          {isFetching && !isLoading && <Spinner size="sm" color="indigo" />}
          <span className="rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-600">
            {total} matching
          </span>
          {counts.total > 0 && (
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-600">
              {counts.byStatus?.new ?? 0} new
            </span>
          )}
        </div>
      </div>

      {/* Status summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard
          label="Open"
          value={Math.max(0, counts.total - (counts.byStatus?.dismissed ?? 0) - (counts.byStatus?.resolved ?? 0))}
          tone="blue"
          active={status === 'open'}
          onClick={() => changeFilter(setStatus)('open')}
        />
        <StatCard label="New" value={counts.byStatus?.new ?? 0} tone="blue" active={status === 'new'} onClick={() => changeFilter(setStatus)('new')} />
        <StatCard label="Acknowledged" value={counts.byStatus?.acknowledged ?? 0} tone="indigo" active={status === 'acknowledged'} onClick={() => changeFilter(setStatus)('acknowledged')} />
        <StatCard label="Investigating" value={counts.byStatus?.investigating ?? 0} tone="yellow" active={status === 'investigating'} onClick={() => changeFilter(setStatus)('investigating')} />
        <StatCard label="Resolved" value={counts.byStatus?.resolved ?? 0} tone="green" active={status === 'resolved'} onClick={() => changeFilter(setStatus)('resolved')} />
        <StatCard label="Dismissed" value={counts.byStatus?.dismissed ?? 0} tone="gray" active={status === 'dismissed'} onClick={() => changeFilter(setStatus)('dismissed')} />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => changeFilter(setStatus)(value)}
              aria-pressed={status === value}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                status === value
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <Filter size={13} className="hidden sm:block" />

          <select
            value={type}
            onChange={(e) => changeFilter(setType)(e.target.value)}
            aria-label="Filter by type"
            className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
          >
            <option value="all">All types</option>
            {INCIDENT_TYPE_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>

          <select
            value={severity}
            onChange={(e) => changeFilter(setSeverity)(e.target.value)}
            aria-label="Filter by severity"
            className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
          >
            <option value="all">All severities</option>
            {SEVERITY_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>

          <select
            value={assignee}
            onChange={(e) => changeFilter(setAssignee)(e.target.value)}
            aria-label="Filter by assignee"
            className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
          >
            <option value="all">Anyone</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
          </select>

          <label className="flex items-center gap-1.5">
            <ArrowUpDown size={13} />
            <select
              value={sort}
              onChange={(e) => changeFilter(setSort)(e.target.value)}
              aria-label="Sort incidents"
              className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
            >
              {SORT_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-20">
          <Spinner size="lg" color="indigo" />
        </div>
      )}

      {/* Error */}
      {isError && !isLoading && (
        <div className="flex flex-col items-center justify-center gap-3 py-16">
          <AlertCircle size={36} className="text-red-400" />
          <p className="font-medium text-gray-700">Failed to load incidents</p>
          <p className="text-sm text-gray-500">{error?.response?.data?.message ?? error?.message}</p>
        </div>
      )}

      {/* Empty */}
      {!isLoading && !isError && incidents.length === 0 && (
        <EmptyState
          icon={status === 'resolved' || status === 'dismissed' ? SearchX : Siren}
          title={counts.total === 0 ? 'No incidents detected yet' : 'Nothing in this filter'}
          description={
            counts.total === 0
              ? 'Process a video and detected falls or accidents will appear here for review.'
              : 'Try a different status, type or severity filter.'
          }
        />
      )}

      {/* Grid */}
      {!isLoading && incidents.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {incidents.map((incident) => (
              <IncidentQueueCard
                key={incident._id}
                incident={incident}
                pending={pendingId === incident._id}
                onOpen={setDetail}
                onTriage={triage}
                onMakeClip={(inc) => setClipTarget(inc)}
              />
            ))}
          </div>

          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} className="pt-2" />
        </>
      )}

      {/* Detail / triage modal */}
      <IncidentDetailModal
        incident={openIncident}
        onClose={() => setDetail(null)}
        onTriage={triage}
        onNote={addNote}
        pending={!!pendingId}
        notePending={!!notePendingId}
      />

      {/* Clip creation */}
      <ClipModal
        isOpen={!!clipTarget}
        onClose={() => setClipTarget(null)}
        videoId={clipTarget?.videoId?._id ?? clipTarget?.videoId}
        incident={clipTarget}
        initialStartTime={clipTarget ? Math.max(0, clipTarget.timestamp - 5) : undefined}
        initialEndTime={clipTarget ? (clipTarget.endTime ?? clipTarget.timestamp + 15) + 5 : undefined}
        duration={clipTarget?.videoId?.duration ?? 0}
      />
    </div>
  );
}
