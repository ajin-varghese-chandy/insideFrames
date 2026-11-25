import React, { useState } from 'react';
import { Plus, Video, RefreshCw, AlertCircle } from 'lucide-react';
import { useVideos, useDeleteVideo, useProcessVideo } from '../hooks/useVideos';
import VideoCard from '../components/video/VideoCard';
import VideoUploadModal from '../components/video/VideoUploadModal';
import Button from '../components/common/Button';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import Pagination from '../components/common/Pagination';
import Modal from '../components/common/Modal';

export default function DashboardPage() {
  const [page, setPage] = useState(1);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useVideos(page, 12);
  const deleteMutation = useDeleteVideo();
  const processMutation = useProcessVideo();

  const videos = data?.videos ?? [];
  const total = data?.pagination?.total ?? 0;
  const totalPages = data?.pagination?.pages ?? 1;

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    await deleteMutation.mutateAsync(deleteTarget._id);
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Videos</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            {total > 0 ? `${total} video${total !== 1 ? 's' : ''} in your library` : 'Upload videos to get started'}
          </p>
        </div>
        <div className="flex items-center gap-2">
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
      </div>

      {/* Stats strip */}
      {videos.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Total videos', value: total },
            { label: 'Processing', value: videos.filter((v) => v.processingStatus === 'processing').length },
            { label: 'Completed',  value: videos.filter((v) => v.processingStatus === 'completed').length },
            { label: 'Failed',     value: videos.filter((v) => v.processingStatus === 'failed').length },
          ].map(({ label, value }) => (
            <div key={label} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
              <p className="text-xs text-gray-500 mb-1">{label}</p>
              <p className="text-2xl font-bold text-gray-900">{value}</p>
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
        <div className="flex flex-col items-center justify-center py-16 gap-4">
          <AlertCircle size={40} className="text-red-400" />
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
          title="No videos yet"
          description="Upload your first video to start analyzing footage with AI."
          action={
            <Button icon={Plus} onClick={() => setUploadOpen(true)}>
              Upload video
            </Button>
          }
        />
      )}

      {/* Video grid */}
      {!isLoading && videos.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {videos.map((video) => (
              <VideoCard
                key={video._id}
                video={video}
                onProcess={(id) => processMutation.mutate(id)}
                onDelete={(v) => setDeleteTarget(v)}
                isProcessing={processMutation.isPending && processMutation.variables === video._id}
                isDeleting={deleteMutation.isPending && deleteMutation.variables === video._id}
              />
            ))}
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            className="pt-4"
          />
        </>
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
