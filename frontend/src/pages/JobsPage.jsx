import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Table, TableBody, TableCell, TableHead, TableHeadCell, TableRow } from 'flowbite-react';
import { AlertCircle, Briefcase, CheckCircle2, Clock, Loader, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { useJobs, useCancelJob, useRetryJob } from '../hooks/useJob';
import Badge, { StatusBadge } from '../components/common/Badge';
import Button from '../components/common/Button';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import MetricCard from '../components/common/MetricCard';
import Pagination from '../components/common/Pagination';
import PageHeader from '../components/layout/PageHeader';
import { formatRelative, formatDateTime } from '../utils/formatters';

const KIND_META = {
  video:        { label: 'Video analysis',  variant: 'blue'   },
  face_extract: { label: 'Face extraction', variant: 'purple' },
  face_enroll:  { label: 'Face enrolment',  variant: 'green'  },
  face_search:  { label: 'Face search',     variant: 'yellow' },
};

const STATUS_FILTERS = [
  { value: 'all', label: 'All statuses' },
  { value: 'processing', label: 'Processing' },
  { value: 'queued', label: 'Queued' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const KIND_FILTERS = [
  { value: 'all', label: 'All types' },
  { value: 'video', label: 'Video analysis' },
  { value: 'face_extract', label: 'Face extraction' },
  { value: 'face_enroll', label: 'Face enrolment' },
  { value: 'face_search', label: 'Face search' },
];

function ProgressBar({ progress, status }) {
  if (status === 'completed') {
    return (
      <div className="w-full bg-green-100 rounded-full h-1.5">
        <div className="bg-green-500 h-1.5 rounded-full w-full" />
      </div>
    );
  }
  if (status === 'failed' || status === 'cancelled') {
    return (
      <div className="w-full bg-gray-100 rounded-full h-1.5">
        <div className="bg-gray-300 h-1.5 rounded-full w-full" />
      </div>
    );
  }
  if (status === 'queued') {
    return (
      <div className="w-full bg-yellow-100 rounded-full h-1.5 overflow-hidden">
        <div className="bg-yellow-400 h-1.5 rounded-full w-1/12 animate-pulse" />
      </div>
    );
  }
  return (
    <div className="w-full bg-blue-100 rounded-full h-1.5 overflow-hidden">
      <div
        className="bg-blue-600 h-1.5 rounded-full transition-all duration-500"
        style={{ width: `${progress ?? 0}%` }}
      />
    </div>
  );
}

function JobTarget({ job }) {
  const kind = job.kind || 'video';
  if (job.videoId?._id) {
    return (
      <Link
        to={`/videos/${job.videoId._id}`}
        className="block max-w-xs truncate text-sm font-medium text-gray-900 hover:text-blue-600"
        title={job.videoId.originalName}
      >
        {job.videoId.originalName}
      </Link>
    );
  }
  if (kind === 'face_enroll') {
    return (
      <Link
        to="/dashboard/faces"
        className="block max-w-xs truncate text-sm font-medium text-gray-900 hover:text-blue-600"
      >
        {job.personId?.name ? `Person: ${job.personId.name}` : 'Face enrolment'}
      </Link>
    );
  }
  if (kind === 'face_search') {
    return (
      <Link
        to="/dashboard/faces"
        className="block max-w-xs truncate text-sm font-medium text-gray-900 hover:text-blue-600"
      >
        Photo face search
      </Link>
    );
  }
  return (
    <p className="text-sm font-medium text-gray-900 truncate max-w-xs">
      {`Job ${job._id}`}
    </p>
  );
}

function JobRow({ job, onCancel, onRetry, isCancelling, isRetrying }) {
  const canCancel = job.status === 'queued' || job.status === 'processing';
  const canRetry = job.status === 'failed' || job.status === 'cancelled';
  const kindMeta = KIND_META[job.kind || 'video'] ?? KIND_META.video;

  return (
    <TableRow className="bg-white transition-colors">
      {/* Target */}
      <TableCell className="px-4 py-3">
        <div>
          <JobTarget job={job} />
          <p className="text-xs text-gray-400 mt-0.5">ID: {job._id}</p>
        </div>
      </TableCell>

      {/* Type */}
      <TableCell className="px-4 py-3">
        <Badge variant={kindMeta.variant} size="sm">{kindMeta.label}</Badge>
      </TableCell>

      {/* Status */}
      <TableCell className="px-4 py-3">
        <StatusBadge status={job.status} />
      </TableCell>

      {/* Progress */}
      <TableCell className="px-4 py-3 w-48">
        <div className="space-y-1">
          <ProgressBar progress={job.progress} status={job.status} />
          {job.status === 'processing' && (
            <p className="text-xs text-gray-500 truncate max-w-[12rem]" title={job.stage}>
              {job.progress ?? 0}%{job.stage ? ` · ${job.stage}` : ''}
            </p>
          )}
          {job.status === 'failed' && job.errorLog && (
            <p className="text-xs text-red-600 truncate max-w-[12rem]" title={job.errorLog}>
              {job.errorLog}
            </p>
          )}
        </div>
      </TableCell>

      {/* Created */}
      <TableCell className="px-4 py-3">
        <div>
          <p className="text-xs text-gray-600">{formatRelative(job.createdAt)}</p>
          <p className="text-xs text-gray-400">{formatDateTime(job.createdAt)}</p>
        </div>
      </TableCell>

      {/* Updated */}
      <TableCell className="px-4 py-3">
        <p className="text-xs text-gray-500">{formatRelative(job.updatedAt ?? job.createdAt)}</p>
      </TableCell>

      {/* Actions */}
      <TableCell className="px-4 py-3">
        <div className="flex items-center gap-1.5">
          {canCancel && (
            <Button size="xs" variant="ghost" icon={XCircle}
              onClick={() => onCancel(job._id)} isLoading={isCancelling}
              className="text-red-400 hover:text-red-600 hover:bg-red-50">Cancel</Button>
          )}
          {canRetry && (
            <Button size="xs" variant="ghost" icon={RotateCcw}
              onClick={() => onRetry(job._id)} isLoading={isRetrying}
              className="text-blue-500 hover:text-blue-700 hover:bg-blue-50">Retry</Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

export default function JobsPage() {
  const [status, setStatus] = useState('all');
  const [kind, setKind] = useState('all');
  const [page, setPage] = useState(1);

  const params = {
    page,
    limit: 20,
    ...(status !== 'all' ? { status } : {}),
    ...(kind !== 'all' ? { kind } : {}),
  };

  const { data, isLoading, isError, error, refetch, isFetching } = useJobs(params);
  const cancelMutation = useCancelJob();
  const retryMutation = useRetryJob();

  const jobs = data?.jobs ?? [];
  const counts = data?.counts;
  const totalPages = Math.max(1, data?.pagination?.pages ?? 1);
  const totalJobs = counts?.total ?? data?.pagination?.total ?? jobs.length;
  const hasFilters = status !== 'all' || kind !== 'all';

  return (
    <div className="space-y-6">
      <PageHeader title="Processing Jobs" description="Monitor video analysis and face recognition jobs. Active jobs refresh automatically.">
        <Button
          variant="secondary"
          size="sm"
          icon={RefreshCw}
          onClick={refetch}
          isLoading={isFetching && !isLoading}
        >
          Refresh
        </Button>
      </PageHeader>

      {/* Status summary */}
      {data && totalJobs > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          {[
            { label: 'Total jobs', value: totalJobs, icon: Briefcase },
            { label: 'Processing', value: counts?.processing ?? 0, icon: Loader },
            { label: 'Queued', value: counts?.queued ?? 0, icon: Clock, iconClass: 'bg-yellow-50 text-yellow-700' },
            { label: 'Completed', value: counts?.completed ?? 0, icon: CheckCircle2, iconClass: 'bg-green-50 text-green-700' },
            { label: 'Failed', value: counts?.failed ?? 0, icon: XCircle, iconClass: 'bg-red-50 text-red-700' },
          ].map(({ label, ...metric }) => (
            <MetricCard key={label} label={label} {...metric} />
          ))}
        </div>
      )}

      {/* Filters */}
      {(totalJobs > 0 || hasFilters) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map(({ value, label }) => {
              const active = status === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => { setStatus(value); setPage(1); }}
                  aria-pressed={active}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                      : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <select
            aria-label="Filter by job type"
            value={kind}
            onChange={(e) => { setKind(e.target.value); setPage(1); }}
            className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 focus:border-blue-500 focus:outline-none"
          >
            {KIND_FILTERS.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-20">
          <Spinner size="lg" color="blue" />
        </div>
      )}

      {/* Error */}
      {isError && !isLoading && (
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <AlertCircle size={36} className="text-red-400" />
          <p className="font-medium text-gray-700">Failed to load jobs</p>
          <p className="text-sm text-gray-500">{error?.message}</p>
          <Button variant="secondary" onClick={refetch}>Try again</Button>
        </div>
      )}

      {/* Empty */}
      {!isLoading && !isError && jobs.length === 0 && (
        <EmptyState
          icon={Briefcase}
          title={hasFilters ? 'No matching jobs' : 'No jobs yet'}
          description={
            hasFilters
              ? 'Try clearing the status or type filters.'
              : 'Start processing a video from the dashboard to see jobs here.'
          }
          action={
            hasFilters && (
              <Button variant="secondary" onClick={() => { setStatus('all'); setKind('all'); setPage(1); }}>
                Clear filters
              </Button>
            )
          }
        />
      )}

      {/* Table */}
      {!isLoading && jobs.length > 0 && (
        <section aria-labelledby="job-queue" className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
            <h2 id="job-queue" className="text-lg font-semibold text-gray-900">Job queue</h2>
            <span className="text-sm text-gray-600">Page {page} of {totalPages}</span>
          </div>
          <div className="overflow-x-auto">
            <Table hoverable aria-labelledby="job-queue" theme={{ root: { shadow: 'hidden' } }}>
              <TableHead>
                <TableRow>
                  {['Target', 'Type', 'Status', 'Progress', 'Created', 'Updated', 'Actions'].map((label) => (
                    <TableHeadCell key={label} scope="col" className="bg-gray-50 px-4 py-3 text-gray-600">{label}</TableHeadCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody className="divide-y divide-gray-100">
                {jobs.map((job) => (
                  <JobRow
                    key={job._id}
                    job={job}
                    onCancel={(id) => cancelMutation.mutate(id)}
                    onRetry={(id) => retryMutation.mutate(id)}
                    isCancelling={cancelMutation.isPending && cancelMutation.variables === job._id}
                    isRetrying={retryMutation.isPending && retryMutation.variables === job._id}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            className="border-t border-gray-200 px-4 py-3"
          />
        </section>
      )}
    </div>
  );
}
