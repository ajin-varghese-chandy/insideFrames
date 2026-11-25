import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { jobsApi } from '../api/jobs';

export function useJobs(params) {
  return useQuery({
    queryKey: ['jobs', params],
    queryFn: () => jobsApi.getJobs(params),
    // data is now { jobs: [...], pagination: {...} }
    refetchInterval: (query) => {
      const jobs = query.state.data?.jobs;
      if (!Array.isArray(jobs)) return false;
      const hasActive = jobs.some((j) => j.status === 'queued' || j.status === 'processing');
      return hasActive ? 5000 : false;
    },
  });
}

export function useJob(id) {
  return useQuery({
    queryKey: ['job', id],
    queryFn: () => jobsApi.getJob(id),
    enabled: !!id,
    // data is now { job: {...} }
    refetchInterval: (query) => {
      const job = query.state.data?.job;
      if (!job) return false;
      return job.status === 'queued' || job.status === 'processing' ? 3000 : false;
    },
  });
}

export function useCancelJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => jobsApi.cancelJob(id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ['job', id] });
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      queryClient.invalidateQueries({ queryKey: ['videos'] });
    },
  });
}

export function useRetryJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => jobsApi.retryJob(id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ['job', id] });
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      queryClient.invalidateQueries({ queryKey: ['videos'] });
    },
  });
}
