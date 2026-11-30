import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { videosApi } from '../api/videos';

export function useVideos(page = 1, limit = 20, filters = {}) {
  const params = { page, limit, ...filters };
  return useQuery({
    queryKey: ['videos', params],
    queryFn: () => videosApi.getVideos(params),
    placeholderData: (prev) => prev, // keep previous data while fetching next page
    refetchInterval: (query) => {
      const list = query.state.data?.videos;
      if (!Array.isArray(list)) return false;
      const active = list.some((v) => v.processingStatus === 'queued' || v.processingStatus === 'processing');
      return active ? 4000 : false;
    },
  });
}

export function useVideo(id) {
  return useQuery({
    queryKey: ['video', id],
    queryFn: () => videosApi.getVideo(id),
    enabled: !!id,
  });
}

export function useUpdateVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }) => videosApi.updateVideo(id, payload),
    onSuccess: (_data, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['video', id] });
      queryClient.invalidateQueries({ queryKey: ['videos'] });
    },
  });
}

export function useDeleteVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => videosApi.deleteVideo(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['videos'] });
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      queryClient.invalidateQueries({ queryKey: ['incidentQueue'] });
      queryClient.invalidateQueries({ queryKey: ['clips'] });
      queryClient.invalidateQueries({ queryKey: ['faces'] });
    },
  });
}

export function useProcessVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (arg) => {
      if (typeof arg === 'object' && arg !== null) {
        return videosApi.processVideo(arg.id, arg.settings);
      }
      return videosApi.processVideo(arg);
    },
    onSuccess: (_data, arg) => {
      const id = typeof arg === 'object' && arg !== null ? arg.id : arg;
      queryClient.invalidateQueries({ queryKey: ['video', id] });
      queryClient.invalidateQueries({ queryKey: ['videos'] });
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}
