import React from 'react';
import { RefreshCw, XCircle, RotateCcw, Briefcase, AlertCircle } from 'lucide-react';
import { useJobs, useCancelJob, useRetryJob } from '../hooks/useJob';
import { StatusBadge } from '../components/common/Badge';
import Button from '../components/common/Button';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import { formatRelative, formatDateTime } from '../utils/formatters';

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
  // processing
  return (
    <div className="w-full bg-indigo-100 rounded-full h-1.5 overflow-hidden">
      <div
        className="bg-indigo-600 h-1.5 rounded-full transition-all duration-500"
        style={{ width: `${progress ?? 0}%` }}
      />
    </div>
  );
}

function JobRow({ job, onCancel, onRetry, isCancelling, isRetrying }) {
  const canCancel = job.status === 'queued' || job.status === 'processing';
  const canRetry = job.status === 'failed';

  return (
    <tr className="hover:bg-gray-50 transition-colors">
      {/* Video name */}
      <td className="px-4 py-3">
        <div>
          <p className="text-sm font-medium text-gray-900 truncate max-w-xs">
            {job.videoId?.originalName ?? `Job ${job._id}`}
          </p>
          <p className="text-xs text-gray-400 mt-0.5">ID: {job._id}</p>
        </div>
      </td>

      {/* Status */}
      <td className="px-4 py-3">
        <StatusBadge status={job.status} />
      </td>

      {/* Progress */}
      <td className="px-4 py-3 w-40">
        <div className="space-y-1">
          <ProgressBar progress={job.progress} status={job.status} />
          {job.status === 'processing' && (
            <p className="text-xs text-gray-500">{job.progress ?? 0}%</p>
          )}
          {job.status === 'failed' && job.errorLog && (
            <p className="text-xs text-red-600 truncate max-w-xs" title={job.errorLog}>
              {job.errorLog}
            </p>
          )}
        </div>
      </td>

      {/* Created */}
      <td className="px-4 py-3">
        <div>
          <p className="text-xs text-gray-600">{formatRelative(job.createdAt)}</p>
          <p className="text-xs text-gray-400">{formatDateTime(job.createdAt)}</p>
        </div>
      </td>

      {/* Updated */}
      <td className="px-4 py-3">
        <p className="text-xs text-gray-500">{formatRelative(job.updatedAt ?? job.createdAt)}</p>
      </td>

      {/* Actions */}
      <td className="px-4 py-3">
        <div className="flex items-center gap-1.5">
          {canCancel && (
            <Button size="xs" variant="ghost" icon={XCircle}
              onClick={() => onCancel(job._id)} isLoading={isCancelling}
              className="text-red-400 hover:text-red-600 hover:bg-red-50">Cancel</Button>
          )}
          {canRetry && (
            <Button size="xs" variant="ghost" icon={RotateCcw}
              onClick={() => onRetry(job._id)} isLoading={isRetrying}
              className="text-indigo-500 hover:text-indigo-700 hover:bg-indigo-50">Retry</Button>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function JobsPage() {
  const { data, isLoading, isError, error, refetch, isFetching } = useJobs();
  const cancelMutation = useCancelJob();
  const retryMutation = useRetryJob();

  const jobs = data?.jobs ?? [];

  const statusCounts = jobs.reduce((acc, j) => {
    acc[j.status] = (acc[j.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Processing Jobs</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Monitor video analysis jobs. Active jobs refresh automatically.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={RefreshCw}
          onClick={refetch}
          isLoading={isFetching && !isLoading}
        >
          Refresh
        </Button>
      </div>

      {/* Status summary */}
      {jobs.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Total',      count: jobs.length,                        color: 'text-gray-700',   bg: 'bg-gray-50',   border: 'border-gray-200' },
            { label: 'Processing', count: statusCounts.processing ?? 0,       color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-100' },
            { label: 'Queued',     count: statusCounts.queued ?? 0,           color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-100' },
            { label: 'Completed',  count: statusCounts.completed ?? 0,        color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-100' },
            { label: 'Failed',     count: statusCounts.failed ?? 0,           color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-100' },
          ].map(({ label, count, color, bg, border }) => (
            <div key={label} className={`${bg} border ${border} rounded-xl p-3 text-center`}>
              <p className={`text-xl font-bold ${color}`}>{count}</p>
              <p className="text-xs text-gray-500 mt-0.5">{label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-20">
          <Spinner size="lg" color="indigo" />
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
          title="No jobs yet"
          description="Start processing a video from the dashboard to see jobs here."
        />
      )}

      {/* Table */}
      {!isLoading && jobs.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Video</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Status</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Progress</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Created</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Updated</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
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
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
