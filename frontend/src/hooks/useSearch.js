import { useState } from 'react';
import { hashKey, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { searchApi } from '../api/search';
import { videosApi } from '../api/videos';

export function useSearch(limit) {
  const [{ filters, page }, setSearch] = useState({ filters: null, page: 1 });
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['search', filters, page, limit],
    queryFn: async () => {
      const results = await searchApi.search(filters, page, limit);
      if (page === 1) queryClient.invalidateQueries({ queryKey: ['searchHistory'] });
      return results;
    },
    enabled: filters !== null,
    retry: false,
  });

  const runSearch = (nextFilters, nextPage) => {
    if (page === nextPage && hashKey([filters]) === hashKey([nextFilters])) {
      query.refetch();
      return;
    }
    setSearch({ filters: nextFilters, page: nextPage });
  };

  return { ...query, filters, page, runSearch };
}

export function useTranscriptSearch(limit = 25) {
  const [{ query: term, filters, page }, setSearch] = useState({
    query: '',
    filters: null,
    page: 1,
  });

  const result = useQuery({
    queryKey: ['transcriptSearch', term, filters, page, limit],
    queryFn: () =>
      searchApi.searchTranscript(
        { query: term, ...(filters ?? {}) },
        page,
        limit
      ),
    enabled: Boolean(term && filters),
    retry: false,
  });

  const runSearch = (nextTerm, nextFilters, nextPage = 1) => {
    const trimmed = String(nextTerm ?? '').trim();
    if (!trimmed) return;
    setSearch({ query: trimmed, filters: nextFilters ?? {}, page: nextPage });
  };

  return { ...result, query: term, filters, page, runSearch };
}

export function useAiSearch() {
  return useMutation({
    mutationFn: (query) => searchApi.aiSearch(query),
  });
}

export function useSearchHistory() {
  return useQuery({
    queryKey: ['searchHistory'],
    queryFn: () => searchApi.getSearchHistory(),
    staleTime: 60_000,
  });
}

export function useDeleteSearchHistoryItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => searchApi.deleteHistoryItem(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['searchHistory'] });
    },
  });
}

export function useClearSearchHistory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => searchApi.clearHistory(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['searchHistory'] });
    },
  });
}

export function useSearchVideos() {
  const query = useInfiniteQuery({
    queryKey: ['videos', 'search'],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => videosApi.getVideos(pageParam, 100),
    getNextPageParam: ({ pagination }) => pagination.page < pagination.pages ? pagination.page + 1 : undefined,
  });

  return {
    ...query,
    videos: query.data?.pages.flatMap((page) => page.videos) ?? [],
    total: query.data?.pages[0]?.pagination.total,
  };
}
