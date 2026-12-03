import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Clock, History, Search, Subtitles } from 'lucide-react';
import Button from '../common/Button';
import EmptyState from '../common/EmptyState';
import Pagination from '../common/Pagination';
import Spinner from '../common/Spinner';
import TranscriptResultCard from './TranscriptResultCard';
import { useSearchHistory, useTranscriptSearch } from '../../hooks/useSearch';
import { formatRelative } from '../../utils/formatters';

const RESULTS_PER_PAGE = 20;

const FIELD_CLASS =
  'min-h-10 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';
const LABEL_CLASS = 'block space-y-1.5 text-sm font-medium text-gray-700';

export default function TranscriptSearchPanel({ library }) {
  const [term, setTerm] = useState('');
  const [videoId, setVideoId] = useState('');
  const [date, setDate] = useState('');
  const [camera, setCamera] = useState('');

  const {
    data,
    isFetching,
    isError,
    error,
    query,
    filters,
    page,
    runSearch,
    refetch,
  } = useTranscriptSearch(RESULTS_PER_PAGE);

  const { data: historyData } = useSearchHistory();
  const recent = useMemo(
    () =>
      (historyData?.history ?? [])
        .filter((item) => item.source === 'transcript')
        .slice(0, 8),
    [historyData]
  );

  const results = data?.results ?? [];
  const total = data?.pagination?.total ?? 0;
  const lastResult = (page - 1) * RESULTS_PER_PAGE + results.length;

  const buildFilters = () => {
    const next = {};
    if (videoId) next.videoIds = [videoId];
    if (date) next.dateRange = { start: date, end: `${date}T23:59:59.999Z` };
    if (camera.trim()) next.cameraLocation = camera.trim();
    return next;
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmed = term.trim();
    if (!trimmed) return;
    runSearch(trimmed, buildFilters(), 1);
  };

  const applyRecent = (item) => {
    const nextTerm = item.query?.transcript ?? item.prompt ?? '';
    const nextFilters = item.query ?? {};
    setTerm(nextTerm);
    setVideoId(nextFilters.videoIds?.[0] ? String(nextFilters.videoIds[0]) : '');
    setDate(
      nextFilters.dateRange?.start
        ? String(nextFilters.dateRange.start).slice(0, 10)
        : ''
    );
    setCamera(nextFilters.cameraLocation ?? '');
    runSearch(nextTerm, {
      videoIds: nextFilters.videoIds?.length ? nextFilters.videoIds : undefined,
      dateRange: nextFilters.dateRange?.start ? nextFilters.dateRange : undefined,
      cameraLocation: nextFilters.cameraLocation || undefined,
    });
  };

  const handlePageChange = (nextPage) => {
    runSearch(query, filters, nextPage);
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        aria-label="Transcript search"
        className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
      >
        <div className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className={`${LABEL_CLASS} sm:col-span-2`}>
              <span>Words spoken in the video</span>
              <div className="relative">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={term}
                  onChange={(event) => setTerm(event.target.value)}
                  placeholder="e.g. good morning, welcome back, the meeting starts"
                  className={`${FIELD_CLASS} pl-9`}
                  maxLength={200}
                />
              </div>
            </label>

            <label className={LABEL_CLASS}>
              <span>Video</span>
              <select
                value={videoId}
                onChange={(event) => setVideoId(event.target.value)}
                className={FIELD_CLASS}
              >
                <option value="">All videos</option>
                {library.videos.map((video) => (
                  <option key={video._id ?? video.id} value={video._id ?? video.id}>
                    {video.originalName ?? video.name}
                    {video.hasTranscript ? '' : ' (no transcript)'}
                  </option>
                ))}
              </select>
            </label>

            <label className={LABEL_CLASS}>
              <span>Recording date</span>
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className={FIELD_CLASS}
              />
            </label>

            <label className={`${LABEL_CLASS} sm:col-span-2`}>
              <span>Source or location</span>
              <input
                type="search"
                value={camera}
                onChange={(event) => setCamera(event.target.value)}
                placeholder="e.g. Scene 2, Main stage, Kitchen"
                className={FIELD_CLASS}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button type="submit" isLoading={isFetching} icon={Search}>
              {isFetching ? 'Searching…' : 'Search transcript'}
            </Button>
            {(term || videoId || date || camera) && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setTerm('');
                  setVideoId('');
                  setDate('');
                  setCamera('');
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>
      </form>

      {recent.length > 0 && (
        <details className="group rounded-xl border border-gray-200 bg-white shadow-sm">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 [&::-webkit-details-marker]:hidden">
            <History size={16} aria-hidden="true" />
            Recent transcript searches
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">
              {recent.length}
            </span>
          </summary>
          <div className="border-t border-gray-200 p-3">
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {recent.map((item) => {
                const itemId = item._id ?? item.id;
                return (
                  <li key={itemId} className="group/hist relative min-w-0">
                    <button
                      type="button"
                      onClick={() => applyRecent(item)}
                      className="flex h-full w-full items-start gap-2 rounded-lg border border-gray-200 px-3 py-2.5 pr-8 text-left hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
                    >
                      <Clock size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-gray-500" />
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-medium text-gray-900">
                          “{item.query?.transcript ?? item.prompt}”
                        </span>
                        <span className="mt-1 block text-xs text-gray-600">
                          {formatRelative(item.createdAt)} · {item.resultCount ?? 0} matches
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </details>
      )}

      <section aria-labelledby="transcript-results-heading" className="space-y-3">
        <div>
          <h2 id="transcript-results-heading" className="text-lg font-semibold text-gray-900">
            Transcript results
          </h2>
          <p role="status" className="text-sm text-gray-600">
            {isFetching && 'Searching transcripts…'}
            {!isFetching && isError && 'Transcript search failed'}
            {!isFetching && !isError && filters && (
              results.length
                ? `Showing ${lastResult - results.length + 1}–${lastResult} of ${total.toLocaleString()} spoken matches`
                : '0 matches'
            )}
          </p>
        </div>

        {isFetching && (
          <div className="flex justify-center rounded-xl border border-gray-100 bg-white py-12">
            <Spinner size="md" color="blue" />
          </div>
        )}

        {isError && !isFetching && (
          <EmptyState
            icon={AlertCircle}
            title="Couldn’t search the transcripts"
            description={error?.response?.data?.message ?? 'Try again to reload the results.'}
            action={
              <Button type="button" variant="secondary" onClick={() => refetch()}>
                Retry search
              </Button>
            }
          />
        )}

        {!filters && !isFetching && (
          <EmptyState
            icon={Subtitles}
            title={library.total === 0 ? 'No videos to search' : 'Search what was said'}
            description={
              library.total === 0
                ? 'Upload and process a video to generate its transcript.'
                : 'Transcription runs during video processing. Search a word or phrase to jump straight to the moment it was spoken.'
            }
            action={
              library.total === 0 && (
                <Link
                  to="/dashboard"
                  className="text-sm font-medium text-blue-700 hover:underline"
                >
                  Go to video library
                </Link>
              )
            }
          />
        )}

        {!isFetching && !isError && filters && results.length === 0 && (
          <EmptyState
            icon={Subtitles}
            title="No spoken matches"
            description="Try a different word or phrase, search all videos, or remove the date and location filters."
            action={
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setVideoId('');
                  setDate('');
                  setCamera('');
                  runSearch(query, {}, 1);
                }}
              >
                Clear filters
              </Button>
            }
          />
        )}

        {!isFetching && !isError && results.length > 0 && (
          <>
            <div className="space-y-3">
              {results.map((result, index) => (
                <TranscriptResultCard
                  key={`${result._id}-${result.segmentId}-${index}`}
                  result={result}
                  query={query}
                />
              ))}
            </div>
            <Pagination
              page={page}
              totalPages={data.pagination.pages}
              onPageChange={handlePageChange}
              className="pt-2"
            />
          </>
        )}
      </section>
    </div>
  );
}
