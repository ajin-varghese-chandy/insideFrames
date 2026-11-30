import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ChevronDown, Clock, History, LayoutGrid, List, Search } from 'lucide-react';
import { useSearch, useSearchHistory, useSearchVideos } from '../hooks/useSearch';
import SearchForm from '../components/search/SearchForm';
import SearchResultCard from '../components/search/SearchResultCard';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import Pagination from '../components/common/Pagination';
import PageHeader from '../components/layout/PageHeader';
import { formatRelative } from '../utils/formatters';
import { EMPTY_FILTERS, describeSearchPayload, payloadToFormFilters } from '../utils/searchFilters';

const RESULTS_PER_PAGE = 12;
const VIEW_OPTIONS = [
  { value: 'grid', label: 'Grid view', Icon: LayoutGrid },
  { value: 'list', label: 'List view', Icon: List },
];

export default function SearchPage() {
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [view, setView] = useState('grid');
  const firstFilterRef = useRef(null);
  const resultsRef = useRef(null);

  const library = useSearchVideos();
  const { data: results, isFetching, isError, error, filters, page, runSearch, refetch } = useSearch(RESULTS_PER_PAGE);
  const { data: history, isError: historyError, isPending: historyPending, refetch: retryHistory } = useSearchHistory();

  const matches = results?.results ?? [];
  const total = results?.pagination?.total ?? 0;
  const lastResult = (page - 1) * RESULTS_PER_PAGE + matches.length;
  const chips = describeSearchPayload(filters);
  const recent = history?.history?.slice(0, 10) ?? [];

  const focusResults = () => {
    requestAnimationFrame(() => resultsRef.current?.focus());
  };

  const handleSearch = (criteria) => {
    setAdvancedOpen(false);
    runSearch(criteria, 1);
    focusResults();
  };

  const handlePageChange = (nextPage) => {
    runSearch(filters, nextPage);
    focusResults();
  };

  const refineFilters = () => {
    setAdvancedOpen(true);
    firstFilterRef.current?.focus();
  };

  const resultsGrid = view === 'list' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3';

  return (
    <div className="space-y-5">
      <PageHeader title="Search footage" breadcrumb="Search" description="Find people, vehicles, and other detected objects in your videos." />

      <SearchForm
        library={library}
        filters={draft}
        onChange={setDraft}
        onSearch={handleSearch}
        isLoading={isFetching}
        advancedOpen={advancedOpen}
        onToggleAdvanced={() => setAdvancedOpen((open) => !open)}
        focusRef={firstFilterRef}
      />

      <details className="group rounded-xl border border-gray-200 bg-white shadow-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 [&::-webkit-details-marker]:hidden">
          <History size={16} aria-hidden="true" />
          Recent searches
          <ChevronDown size={16} aria-hidden="true" className="ml-auto group-open:rotate-180" />
        </summary>
        <div className="border-t border-gray-200 p-3">
          {historyPending && <p role="status" className="px-2 py-1 text-sm text-gray-600">Loading recent searches…</p>}
          {historyError && (
            <div className="flex flex-wrap items-center gap-2 px-2 text-sm text-gray-600">
              Couldn’t load recent searches.
              <Button type="button" variant="ghost" size="sm" onClick={() => retryHistory()}>Retry</Button>
            </div>
          )}
          {!historyPending && !historyError && recent.length === 0 && (
            <p className="px-2 py-1 text-sm text-gray-600">Your searches will appear here.</p>
          )}
          {recent.length > 0 && (
            <ul className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
              {recent.map((item) => {
                const labels = describeSearchPayload(item.query).map(({ label }) => label);
                return (
                  <li key={item._id ?? item.id} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(payloadToFormFilters(item.query));
                        handleSearch(item.query);
                      }}
                      className="flex h-full w-full items-start gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-left hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
                    >
                      <Clock size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-gray-500" />
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-medium text-gray-900">
                          {labels.join(' · ') || 'Any object'}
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
          )}
        </div>
      </details>

      <section aria-labelledby="search-results-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              ref={resultsRef}
              tabIndex={-1}
              id="search-results-heading"
              className="scroll-mt-4 rounded text-lg font-semibold text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              Search results
            </h2>
            <p role="status" className="text-sm text-gray-600">
              {isFetching && 'Searching videos…'}
              {!isFetching && isError && 'Search failed'}
              {!isFetching && !isError && results && (
                matches.length
                  ? `Showing ${lastResult - matches.length + 1}–${lastResult} of ${total.toLocaleString()} matches`
                  : '0 matches'
              )}
            </p>
          </div>
          {matches.length > 0 && (
            <div role="group" aria-label="Results layout" className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1">
              {VIEW_OPTIONS.map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setView(value)}
                  aria-label={label}
                  aria-pressed={view === value}
                  title={label}
                  className={`rounded-md p-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 ${
                    view === value ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <Icon size={16} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>

        {filters && (
          <ul aria-label="Applied filters" className="flex flex-wrap gap-1.5">
            {(chips.length ? chips : [{ key: 'any', label: 'Any object · All videos' }]).map(({ key, label }) => (
              <li key={key} className="max-w-full break-words rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                {label}
              </li>
            ))}
          </ul>
        )}

        {isFetching && (
          <div aria-hidden="true" className={`grid gap-4 ${resultsGrid}`}>
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className={`overflow-hidden rounded-xl border border-gray-200 bg-white ${view === 'list' ? 'sm:flex' : ''}`}>
                <div className={`aspect-video bg-gray-100 motion-safe:animate-pulse ${view === 'list' ? 'sm:w-48' : ''}`} />
                <div className="flex-1 space-y-3 p-4">
                  <div className="h-4 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse" />
                  <div className="h-3 w-1/2 rounded bg-gray-100 motion-safe:animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        )}

        {isError && !isFetching && (
          <EmptyState
            icon={AlertCircle}
            title="Couldn’t complete the search"
            description={error?.response?.data?.message ?? 'Try again to reload your results.'}
            action={<Button type="button" variant="secondary" onClick={() => refetch()}>Retry search</Button>}
          />
        )}

        {!filters && (
          <EmptyState
            icon={Search}
            title={library.total === 0 ? 'No videos to search' : 'Ready to search'}
            description={library.total === 0
              ? 'Upload and process a video to search its detections.'
              : 'Choose an object type above, then select Search footage.'}
            action={library.total === 0 && <Link to="/" className="text-sm font-medium text-blue-700 hover:underline">Go to video library</Link>}
          />
        )}

        {!isFetching && !isError && results && matches.length === 0 && (
          <EmptyState
            icon={Search}
            title="No matching detections"
            description="Try searching more videos, choosing Any object, or lowering the minimum confidence."
            action={<Button type="button" variant="secondary" onClick={refineFilters}>Refine filters</Button>}
          />
        )}

        {!isFetching && !isError && matches.length > 0 && (
          <>
            <div className={`grid gap-4 ${resultsGrid}`}>
              {matches.map((result, index) => (
                <SearchResultCard key={result._id ?? result.id ?? result.detection_id ?? index} result={result} layout={view} />
              ))}
            </div>
            <Pagination page={page} totalPages={results.pagination.pages} onPageChange={handlePageChange} className="pt-2" />
          </>
        )}
      </section>
    </div>
  );
}
