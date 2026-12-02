import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Film, Play, Download, Trash2, AlertCircle, Clock, MapPin, Pencil, Search, ExternalLink, Tag } from 'lucide-react';
import TagEditor from '../components/common/TagEditor';
import Button from '../components/common/Button';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import Modal from '../components/common/Modal';
import Pagination from '../components/common/Pagination';
import VideoPlayer from '../components/video/VideoPlayer';
import PageHeader from '../components/layout/PageHeader';
import { clipsApi } from '../api/incidents';
import { formatTimestamp, formatRelative } from '../utils/formatters';

export default function SavedClipsPage() {
  const queryClient = useQueryClient();
  const [playing, setPlaying] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [tagging, setTagging] = useState(null);
  const [tagDraft, setTagDraft] = useState([]);
  const [brokenThumbs, setBrokenThumbs] = useState({});
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params = {
    page,
    limit: 12,
    ...(debouncedQuery ? { q: debouncedQuery } : {}),
  };

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['clips', params],
    queryFn: () => clipsApi.listClips(params),
    placeholderData: (prev) => prev,
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, title }) => clipsApi.updateClip(id, { title }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clips'] });
      setRenaming(null);
    },
  });

  const tagMutation = useMutation({
    mutationFn: ({ id, tags }) => clipsApi.updateClip(id, { tags }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clips'] });
      setTagging(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => clipsApi.deleteClip(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['clips'] }),
  });

  const clips = data?.clips ?? [];
  const totalPages = Math.max(1, data?.pagination?.pages ?? 1);

  const openRename = (clip) => {
    setRenaming(clip);
    setRenameTitle(clip.title || '');
    renameMutation.reset();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Saved Clips" description="Review, rename, and download saved excerpts from your videos.">
        <div className="relative w-full sm:w-64">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Filter clips by title…"
            aria-label="Filter clips"
            className="w-full rounded-lg border border-gray-200 bg-white py-1.5 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </PageHeader>

      {isLoading && (
        <div className="flex items-center justify-center py-20">
          <Spinner size="lg" color="blue" />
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
          title={debouncedQuery ? 'No matching clips' : 'No saved clips yet'}
          description={
            debouncedQuery
              ? 'Try a different search term.'
              : "Create clips from incidents or the video timeline — they'll appear here for later viewing and download."
          }
          action={
            debouncedQuery && (
              <Button variant="secondary" onClick={() => setSearchInput('')}>
                Clear search
              </Button>
            )
          }
        />
      )}

      {clips.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {clips.map((clip) => (
              <div
                key={clip._id}
                className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden hover:shadow-md transition-shadow flex flex-col"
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
                <div className="p-3 space-y-2 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-gray-900 truncate" title={clip.title}>
                      {clip.title}
                    </p>
                    <button
                      type="button"
                      onClick={() => openRename(clip)}
                      className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                      title="Rename clip"
                      aria-label="Rename clip"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setTagging(clip); setTagDraft(clip.tags || []); }}
                      className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                      title="Tag clip"
                      aria-label="Tag clip"
                    >
                      <Tag size={12} />
                    </button>
                  </div>
                  {clip.tags?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {clip.tags.map((t) => (
                        <span key={t} className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}

                  {clip.videoId?._id ? (
                    <Link
                      to={`/videos/${clip.videoId._id}?t=${clip.startTime}`}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline truncate"
                    >
                      <ExternalLink size={11} className="shrink-0" />
                      <span className="truncate">{clip.videoId.originalName}</span>
                    </Link>
                  ) : (
                    <p className="text-xs text-gray-500 truncate">Unknown video</p>
                  )}

                  {(clip.videoId?.location || clip.videoId?.cameraName) && (
                    <p className="text-xs text-gray-400 flex items-center gap-1">
                      <MapPin size={10} />
                      {[clip.videoId.cameraName, clip.videoId.location].filter(Boolean).join(' · ')}
                    </p>
                  )}

                  <p className="text-xs text-gray-400">Saved {formatRelative(clip.createdAt)}</p>

                  <div className="mt-auto flex items-center gap-1.5 pt-2">
                    <Button
                      size="xs"
                      icon={Play}
                      onClick={() => setPlaying(clip)}
                      className="flex-1"
                    >
                      Play
                    </Button>
                    <a href={clipsApi.savedClipUrl(clip._id, true)} download>
                      <Button size="xs" variant="secondary" icon={Download} title="Download MP4" />
                    </a>
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={Trash2}
                      onClick={() => deleteMutation.mutate(clip._id)}
                      isLoading={deleteMutation.isPending && deleteMutation.variables === clip._id}
                      className="text-red-400 hover:text-red-600 hover:bg-red-50"
                      title="Delete clip"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          )}
        </>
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
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
              <span>
                {formatTimestamp(playing.startTime)} → {formatTimestamp(playing.endTime)}
                {' '}({Math.round(playing.endTime - playing.startTime)}s)
              </span>
              <div className="flex items-center gap-2">
                {playing.videoId?._id && (
                  <Link to={`/videos/${playing.videoId._id}?t=${playing.startTime}`}>
                    <Button size="xs" variant="ghost" icon={ExternalLink}>
                      Open source video
                    </Button>
                  </Link>
                )}
                <a href={clipsApi.savedClipUrl(playing._id, true)} download>
                  <Button size="xs" variant="secondary" icon={Download}>
                    Download
                  </Button>
                </a>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Rename modal */}
      <Modal
        isOpen={!!renaming}
        onClose={() => setRenaming(null)}
        title="Rename clip"
        size="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!renameTitle.trim() || !renaming) return;
            renameMutation.mutate({ id: renaming._id, title: renameTitle.trim() });
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="rename-clip-title" className="mb-1 block text-xs font-medium text-gray-700">
              Title
            </label>
            <input
              id="rename-clip-title"
              type="text"
              value={renameTitle}
              onChange={(e) => setRenameTitle(e.target.value)}
              required
              maxLength={200}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {renameMutation.isError && (
            <p className="text-xs text-red-600">
              {renameMutation.error?.response?.data?.message ?? 'Could not rename clip'}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRenaming(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={renameMutation.isPending} disabled={!renameTitle.trim()}>
              Save
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(tagging)} title="Tag clip" onClose={() => setTagging(null)}>
        <div className="space-y-4">
          <TagEditor tags={tagDraft} onChange={setTagDraft} />
          {tagMutation.isError && (
            <p className="text-sm text-red-700">
              {tagMutation.error?.response?.data?.message ?? 'Could not update tags'}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTagging(null)}>Cancel</Button>
            <Button
              isLoading={tagMutation.isPending}
              onClick={() => tagging && tagMutation.mutate({ id: tagging._id, tags: tagDraft })}
            >
              Save tags
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
