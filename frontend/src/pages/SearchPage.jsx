import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  History, ChevronDown, ChevronUp, Search, Clock, AlertCircle,
  LayoutGrid, List, ArrowRight,
} from 'lucide-react';
import { useSearch, useSearchHistory } from '../hooks/useSearch';
import { useVideos } from '../hooks/useVideos';
import SearchForm from '../components/search/SearchForm';
import SearchResultCard from '../components/search/SearchResultCard';
import EmptyState from '../components/common/EmptyState';
import Pagination from '../components/common/Pagination';
import { formatRelative } from '../utils/formatters';
import {
  payloadToFormFilters,
  describeSearchPayload,
  describeHistoryQuery,
} from '../utils/searchFilters';

const RESULTS_PER_PAGE = 12;

function SearchResultSkeleton({ layout }) {
  const isList = layout === 'list';
  return (
    <div className={`overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm ${isList ? 'flex flex-col sm:flex-row' : ''}`}>
      <div className={`${isList ? 'sm:w-48' : ''} aspect-video w-full animate-pulse bg-gray-100`} />
      <div className="flex-1 space-y-3 p-3.5">
        <div className="h-4 w-3/4 animate-pulse rounded bg-gray-100" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-gray-100" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-gray-100" />
        <div className="h-8 w-full animate-pulse rounded bg-gray-100" />
      </div>
    </div>
  );
}

export default function SearchPage() {
  const [historyOpen, setHistoryOpen] = useState(true);
  const [page, setPage] = useState(1);
  const [view, setView] = useState('grid');
  const [presetFilters, setPresetFilters] = useState(null);
  const resultsRef = useRef(null);

  const { data: videosData } = useVideos(1, 100);
  const videos = videosData?.videos ?? [];

  const { data: results, isLoading, isError, error, filters, runSearch } = useSearch();
  const { data: history } = useSearchHistory();

  const allResults = results?.results ?? [];
  const total = results?.pagination?.total ?? 0;
  const totalPages = results?.pagination?.pages ?? 1;

  const hasSearched = results !== undefined;
  const activeChips = useMemo(() => describeSearchPayload(filters), [filters]);

  const searchHistory = history?.history ?? [];

  const handleSearch = (f) => {
    setPage(1);
    runSearch({ ...f, page: 1, limit: RESULTS_PER_PAGE });
    // scroll to results on small screens
    if (window.innerWidth < 1024) {
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    }
  };

  const handlePageChange = (p) => {
    setPage(p);
    runSearch({ ...filters, page: p, limit: RESULTS_PER_PAGE });
    if (window.innerWidth < 1024) {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleHistoryClick = (item) => {
    const formFilters = payloadToFormFilters(item.query);
    setPresetFilters(formFilters);
    handleSearch(item.query);
  };

  // Auto-open history once it loads if it has items
  useEffect(() => {
    if (searchHistory.length === 0) setHistoryOpen(false);
  }, [searchHistory.length]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Search</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Find people, vehicles and objects across your whole video library.
          </p>
        </div>
        {videos.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span className="rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-600">
              {videos.length} video{videos.length !== 1 ? 's' : ''} in library
            </span>
            {hasSearched && total > 0 && (
              <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-600">
                {total} match{total !== 1 ? 'es' : ''}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        {/* Sidebar: form + history */}
        <div className="space-y-4 lg:col-span-1">
          <div className="lg:sticky lg:top-6 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-1">
            <SearchForm
              videos={videos}
              onSearch={handleSearch}
              isLoading={isLoading}
              externalFilters={presetFilters}
            />

            {/* Search history */}
            <div className="mt-4 overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
              <button
                type="button"
                className="flex w-full items-center justify-between px-4 py-3 transition-colors hover:bg-gray-50"
                onClick={() => setHistoryOpen((o) => !o)}
              >
                <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
                  <History size={15} className="text-gray-400" />
                  Search history
                  {searchHistory.length > 0 && (
                    <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500">
                      {searchHistory.length}
                    </span>
                  )}
                </div>
                {historyOpen ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
              </button>

              {historyOpen && (
                <div className="max-h-72 overflow-y-auto border-t border-gray-100">
                  {searchHistory.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-gray-400">No search history yet</p>
                  ) : (
                    searchHistory.slice(0, 10).map((item, i) => (
                      <button
                        key={item.id ?? item._id ?? i}
                        type="button"
                        onClick={() => handleHistoryClick(item)}
                        className="group flex w-full items-start gap-2 border-b border-gray-50 px-4 py-3 text-left transition-colors last:border-0 hover:bg-gray-50"
                      >
                        <Clock size={11} className="mt-0.5 flex-shrink-0 text-gray-400" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-gray-700 group-hover:text-indigo-600">
                            {describeHistoryQuery(item.query)}
                          </p>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-gray-400">
                            <span>{formatRelative(item.createdAt)}</span>
                            {item.resultCount != null && (
                              <span className="rounded-full bg-gray-100 px-1.5 py-0.5 font-medium text-gray-500">
                                {item.resultCount} result{item.resultCount !== 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        </div>
                        <ArrowRight size={12} className="mt-0.5 flex-shrink-0 text-gray-300 transition-colors group-hover:text-indigo-500" />
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Results area */}
        <div ref={resultsRef} className="space-y-4 lg:col-span-3">
          {/* Results toolbar */}
          {hasSearched && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 bg-white px-4 py-2.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-gray-700">
                  {total > 0
                    ? `${total} result${total !== 1 ? 's' : ''} found`
                    : 'No results found'}
                </span>
                {activeChips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeChips.map((chip) => (
                      <span
                        key={chip.key}
                        className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-600"
                      >
                        {chip.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setView('grid')}
                  aria-pressed={view === 'grid'}
                  title="Grid view"
                  className={`rounded-md p-1.5 transition-colors ${
                    view === 'grid' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'
                  }`}
                >
                  <LayoutGrid size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setView('list')}
                  aria-pressed={view === 'list'}
                  title="List view"
                  className={`rounded-md p-1.5 transition-colors ${
                    view === 'list' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'
                  }`}
                >
                  <List size={15} />
                </button>
              </div>
            </div>
          )}

          {/* Loading skeletons */}
          {isLoading && (
            <div className={`grid gap-4 ${view === 'list' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'}`}>
              {Array.from({ length: 6 }).map((_, i) => (
                <SearchResultSkeleton key={i} layout={view} />
              ))}
            </div>
          )}

          {/* Error */}
          {isError && !isLoading && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-red-100 bg-red-50 py-16">
              <AlertCircle size={36} className="text-red-400" />
              <p className="font-medium text-gray-700">Search failed</p>
              <p className="text-sm text-gray-500">{error?.response?.data?.message ?? error?.message}</p>
            </div>
          )}

          {/* No query yet */}
          {!isLoading && !isError && !hasSearched && (
            <EmptyState
              icon={Search}
              title="Run a search"
              description="Set your filters on the left and click Search to find objects across your videos."
            />
          )}

          {/* No results */}
          {!isLoading && !isError && hasSearched && allResults.length === 0 && (
            <EmptyState
              icon={Search}
              title="No results"
              description="Try adjusting your filters — lower the confidence threshold, broaden the object types, or search across more videos."
              action={
                <button
                  type="button"
                  onClick={() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
                >
                  Refine filters →
                </button>
              }
            />
          )}

          {/* Results grid / list */}
          {!isLoading && allResults.length > 0 && (
            <>
              <div className={`grid gap-4 ${view === 'list' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'}`}>
                {allResults.map((result, i) => (
                  <SearchResultCard
                    key={result.id ?? result.detection_id ?? i}
                    result={result}
                    layout={view}
                  />
                ))}
              </div>
              <Pagination
                page={page}
                totalPages={totalPages}
                onPageChange={handlePageChange}
                className="pt-2"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
