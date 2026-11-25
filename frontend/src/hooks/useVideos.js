import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { videosApi } from '../api/videos';

export function useVideos(page = 1, limit = 20) {
  return useQuery({
    queryKey: ['videos', page, limit],
    queryFn: () => videosApi.getVideos(page, limit),
    placeholderData: (prev) => prev, // keep previous data while fetching next page
  });
}

export function useVideo(id) {
  return useQuery({
    queryKey: ['video', id],
    queryFn: () => videosApi.getVideo(id),
    enabled: !!id,
  });
}

export function useDeleteVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => videosApi.deleteVideo(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['videos'] });
    },
  });
}

export function useProcessVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => videosApi.processVideo(id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ['video', id] });
      queryClient.invalidateQueries({ queryKey: ['videos'] });
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}
