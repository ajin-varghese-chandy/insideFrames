import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { searchApi } from '../api/search';

export function useSearch() {
  const [filters, setFilters] = useState(null);

  const query = useQuery({
    queryKey: ['search', filters],
    queryFn: () => searchApi.search(filters),
    enabled: filters !== null,
    staleTime: 30_000,
  });

  const runSearch = (newFilters) => {
    setFilters(newFilters);
  };

  return {
    ...query,
    filters,
    runSearch,
  };
}

export function useSearchHistory() {
  return useQuery({
    queryKey: ['searchHistory'],
    queryFn: () => searchApi.getSearchHistory(),
    staleTime: 60_000,
  });
}
