import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Film, Play, Download, Trash2, AlertCircle, Clock, MapPin } from 'lucide-react';
import Button from '../components/common/Button';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import Modal from '../components/common/Modal';
import VideoPlayer from '../components/video/VideoPlayer';
import { clipsApi } from '../api/incidents';
import { formatTimestamp, formatRelative } from '../utils/formatters';

export default function SavedClipsPage() {
  const queryClient = useQueryClient();
  const [playing, setPlaying] = useState(null);
  const [brokenThumbs, setBrokenThumbs] = useState({});

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['clips'],
    queryFn: () => clipsApi.listClips(),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => clipsApi.deleteClip(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['clips'] }),
  });

  const clips = data?.clips ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Saved Clips</h2>
        <p className="text-sm text-gray-500 mt-0.5">
          Your library of clipped incidents and footage moments.
        </p>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-20">
          <Spinner size="lg" color="indigo" />
        </div>
      )}

      {isError && (
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <AlertCircle size={36} className="text-red-400" />
          <p className="font-medium text-gray-700">Failed to load clips</p>
          <p className="text-sm text-gray-500">{error?.message}</p>
        </div>
      )}

      {!isLoading && !isError && clips.length === 0 && (
        <EmptyState
          icon={Film}
          title="No saved clips yet"
          description="Create clips from incidents or the video timeline — they'll appear here for later viewing and download."
        />
      )}

      {clips.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {clips.map((clip) => (
            <div
              key={clip._id}
              className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden hover:shadow-md transition-shadow"
            >
              {/* Thumbnail / player area */}
              <div
                className="aspect-video bg-gray-900 relative cursor-pointer group overflow-hidden"
                onClick={() => setPlaying(clip)}
              >
                {(() => {
                  const thumbUrl = clipsApi.clipThumbnailUrl(clip);
                  return thumbUrl && !brokenThumbs[clip._id] ? (
                    <img
                      src={thumbUrl}
                      alt={clip.title}
                      className="w-full h-full object-cover"
                      onError={() => setBrokenThumbs((b) => ({ ...b, [clip._id]: true }))}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Film size={36} className="text-gray-600" />
                    </div>
                  );
                })()}

                {/* Hover play overlay */}
                <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/40 transition-colors">
                  <Play
                    size={36}
                    className="text-white/80 group-hover:text-white group-hover:scale-110 transition-all"
                  />
                </div>

                {/* Time window pill */}
                <div className="absolute bottom-2 left-2 bg-black/70 text-white text-xs px-2 py-0.5 rounded-md flex items-center gap-1">
                  <Clock size={10} />
                  {formatTimestamp(clip.startTime)} → {formatTimestamp(clip.endTime)}
                </div>
              </div>

              {/* Body */}
              <div className="p-3 space-y-2">
                <p className="text-sm font-semibold text-gray-900 truncate" title={clip.title}>
                  {clip.title}
                </p>

                <p className="text-xs text-gray-500 truncate">
                  {clip.videoId?.originalName ?? 'Unknown video'}
                </p>

                {(clip.videoId?.location || clip.videoId?.cameraName) && (
                  <p className="text-xs text-gray-400 flex items-center gap-1">
                    <MapPin size={10} />
                    {[clip.videoId.cameraName, clip.videoId.location].filter(Boolean).join(' · ')}
                  </p>
                )}

                <p className="text-xs text-gray-400">Saved {formatRelative(clip.createdAt)}</p>

                <div className="flex items-center gap-1.5 pt-1">
                  <Button
                    size="xs"
                    icon={Play}
                    onClick={() => setPlaying(clip)}
                    className="flex-1"
                  >
                    Play
                  </Button>
                  <a href={clipsApi.savedClipUrl(clip._id, true)} download>
                    <Button size="xs" variant="secondary" icon={Download} />
                  </a>
                  <Button
                    size="xs"
                    variant="ghost"
                    icon={Trash2}
                    onClick={() => deleteMutation.mutate(clip._id)}
                    isLoading={deleteMutation.isPending && deleteMutation.variables === clip._id}
                    className="text-red-400 hover:text-red-600 hover:bg-red-50"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Playback modal */}
      <Modal
        isOpen={!!playing}
        onClose={() => setPlaying(null)}
        title={playing?.title ?? 'Clip'}
        size="lg"
      >
        {playing && (
          <div className="space-y-3">
            <div className="bg-black rounded-lg overflow-hidden aspect-video">
              <VideoPlayer
                className="w-full h-full"
                src={clipsApi.savedClipUrl(playing._id)}
                autoPlay
              />
            </div>
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>
                {formatTimestamp(playing.startTime)} → {formatTimestamp(playing.endTime)}
                {' '}({Math.round(playing.endTime - playing.startTime)}s)
              </span>
              <a href={clipsApi.savedClipUrl(playing._id, true)} download>
                <Button size="xs" variant="secondary" icon={Download}>
                  Download
                </Button>
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
