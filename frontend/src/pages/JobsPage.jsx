import React from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeadCell, TableRow } from 'flowbite-react';
import { AlertCircle, Briefcase, CheckCircle2, Clock, Loader, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { useJobs, useCancelJob, useRetryJob } from '../hooks/useJob';
import { StatusBadge } from '../components/common/Badge';
import Button from '../components/common/Button';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import MetricCard from '../components/common/MetricCard';
import PageHeader from '../components/layout/PageHeader';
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
    <div className="w-full bg-blue-100 rounded-full h-1.5 overflow-hidden">
      <div
        className="bg-blue-600 h-1.5 rounded-full transition-all duration-500"
        style={{ width: `${progress ?? 0}%` }}
      />
    </div>
  );
}

function JobRow({ job, onCancel, onRetry, isCancelling, isRetrying }) {
  const canCancel = job.status === 'queued' || job.status === 'processing';
  const canRetry = job.status === 'failed';

  return (
    <TableRow className="bg-white transition-colors">
      {/* Video name */}
      <TableCell className="px-4 py-3">
        <div>
          <p className="text-sm font-medium text-gray-900 truncate max-w-xs">
            {job.videoId?.originalName ?? `Job ${job._id}`}
          </p>
          <p className="text-xs text-gray-400 mt-0.5">ID: {job._id}</p>
        </div>
      </TableCell>

      {/* Status */}
      <TableCell className="px-4 py-3">
        <StatusBadge status={job.status} />
      </TableCell>

      {/* Progress */}
      <TableCell className="px-4 py-3 w-40">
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
      <PageHeader title="Processing Jobs" description="Monitor video analysis jobs. Active jobs refresh automatically.">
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
      {jobs.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          {[
            { label: 'Total jobs', value: jobs.length, icon: Briefcase },
            { label: 'Processing', value: statusCounts.processing ?? 0, icon: Loader },
            { label: 'Queued', value: statusCounts.queued ?? 0, icon: Clock, iconClass: 'bg-yellow-50 text-yellow-700' },
            { label: 'Completed', value: statusCounts.completed ?? 0, icon: CheckCircle2, iconClass: 'bg-green-50 text-green-700' },
            { label: 'Failed', value: statusCounts.failed ?? 0, icon: XCircle, iconClass: 'bg-red-50 text-red-700' },
          ].map(({ label, ...metric }) => (
            <MetricCard key={label} label={label} {...metric} />
          ))}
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
          title="No jobs yet"
          description="Start processing a video from the dashboard to see jobs here."
        />
      )}

      {/* Table */}
      {!isLoading && jobs.length > 0 && (
        <section aria-labelledby="job-queue" className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <h2 id="job-queue" className="border-b border-gray-200 px-5 py-4 text-lg font-semibold text-gray-900">Job queue</h2>
          <div className="overflow-x-auto">
            <Table hoverable aria-labelledby="job-queue" theme={{ root: { shadow: 'hidden' } }}>
              <TableHead>
                <TableRow>
                  {['Video', 'Status', 'Progress', 'Created', 'Updated', 'Actions'].map((label) => (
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
        </section>
      )}
    </div>
  );
}
