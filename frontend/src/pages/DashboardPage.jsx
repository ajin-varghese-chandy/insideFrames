import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader, Plus, RefreshCw, Search, Video, XCircle } from 'lucide-react';
import { useVideos, useDeleteVideo, useProcessVideo } from '../hooks/useVideos';
import VideoCard from '../components/video/VideoCard';
import VideoUploadModal from '../components/video/VideoUploadModal';
import Button from '../components/common/Button';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import Pagination from '../components/common/Pagination';
import Modal from '../components/common/Modal';
import MetricCard from '../components/common/MetricCard';
import PageHeader from '../components/layout/PageHeader';

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'completed', label: 'Completed' },
  { value: 'processing', label: 'Processing' },
  { value: 'queued', label: 'Queued' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
];

export default function DashboardPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const filterParams = {
    ...(status !== 'all' ? { status } : {}),
    ...(debouncedQuery ? { q: debouncedQuery } : {}),
  };

  const { data, isLoading, isError, error, refetch, isFetching } = useVideos(page, 12, filterParams);
  const deleteMutation = useDeleteVideo();
  const processMutation = useProcessVideo();

  const videos = data?.videos ?? [];
  const counts = data?.counts;
  const total = counts?.total ?? data?.pagination?.total ?? 0;
  const filteredTotal = data?.pagination?.total ?? videos.length;
  const totalPages = Math.max(1, data?.pagination?.pages ?? 1);
  const activeCount = (counts?.processing ?? 0) + (counts?.queued ?? 0);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    await deleteMutation.mutateAsync(deleteTarget._id);
    setDeleteTarget(null);
  };

  const hasFilters = status !== 'all' || !!debouncedQuery;

  return (
    <div className="space-y-6">
      <PageHeader dashboard title="Dashboard" description="Upload footage and monitor video analysis.">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            onClick={refetch}
            isLoading={isFetching && !isLoading}
          >
            Refresh
          </Button>
          <Button
            icon={Plus}
            onClick={() => setUploadOpen(true)}
            size="sm"
          >
            Upload video
          </Button>
        </div>
      </PageHeader>

      {data && (
        <section aria-label="Video summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          {[
            { label: 'Total videos', value: total, icon: Video },
            { label: 'Active', value: activeCount, icon: Loader },
            { label: 'Completed', value: counts?.completed ?? 0, icon: CheckCircle2, iconClass: 'bg-green-50 text-green-700' },
            { label: 'Failed', value: counts?.failed ?? 0, icon: XCircle, iconClass: 'bg-red-50 text-red-700' },
          ].map(({ label, ...metric }) => (
            <MetricCard key={label} label={label} {...metric} />
          ))}
        </section>
      )}

      {/* Filter & search bar */}
      {(total > 0 || hasFilters) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map(({ value, label }) => {
              const active = status === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setStatus(value);
                    setPage(1);
                  }}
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

          <div className="relative w-full sm:w-64">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Filter by name, camera, location…"
              aria-label="Filter videos"
              className="w-full rounded-lg border border-gray-200 bg-white py-1.5 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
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
        <div className="flex flex-col items-center justify-center py-16 gap-4">
          <AlertCircle size={40} className="text-red-500" />
          <div className="text-center">
            <p className="font-semibold text-gray-800">Failed to load videos</p>
            <p className="text-sm text-gray-500 mt-1">{error?.message ?? 'Unknown error'}</p>
          </div>
          <Button variant="secondary" onClick={refetch}>Try again</Button>
        </div>
      )}

      {/* Empty */}
      {!isLoading && !isError && videos.length === 0 && (
        <EmptyState
          icon={Video}
          title={hasFilters ? 'No matching videos' : 'No videos yet'}
          description={
            hasFilters
              ? 'Try clearing your search or choosing a different status filter.'
              : 'Upload your first video to start analyzing footage with AI.'
          }
          action={
            hasFilters ? (
              <Button variant="secondary" onClick={() => { setStatus('all'); setSearchInput(''); setPage(1); }}>
                Clear filters
              </Button>
            ) : (
              <Button icon={Plus} onClick={() => setUploadOpen(true)}>
                Upload video
              </Button>
            )
          }
        />
      )}

      {/* Video grid */}
      {!isLoading && videos.length > 0 && (
        <section aria-labelledby="video-library" className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-5 py-4">
            <h2 id="video-library" className="text-lg font-semibold text-gray-900">
              Video library
              {hasFilters && (
                <span className="ml-2 text-sm font-normal text-gray-500">
                  ({filteredTotal} matching)
                </span>
              )}
            </h2>
            <span className="text-sm text-gray-600">Page {page} of {totalPages}</span>
          </div>
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {videos.map((video) => (
              <VideoCard
                key={video._id}
                video={video}
                onProcess={(id) => processMutation.mutate(id)}
                onDelete={(v) => setDeleteTarget(v)}
                isProcessing={
                  processMutation.isPending &&
                  (processMutation.variables === video._id || processMutation.variables?.id === video._id)
                }
                isDeleting={deleteMutation.isPending && deleteMutation.variables === video._id}
              />
            ))}
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            className="border-t border-gray-200 px-4 py-3"
          />
        </section>
      )}

      {/* Upload modal */}
      <VideoUploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
      />

      {/* Delete confirmation */}
      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete video"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleDeleteConfirm}
              isLoading={deleteMutation.isPending}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          Are you sure you want to delete{' '}
          <span className="font-semibold text-gray-900">"{deleteTarget?.originalName}"</span>?
          This will also delete all associated detections and jobs.
        </p>
      </Modal>
    </div>
  );
}
