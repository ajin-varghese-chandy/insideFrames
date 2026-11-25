import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { incidentsApi } from '../api/incidents';

/**
 * Cross-video incident review queue.
 * Auto-refreshes so newly processed incidents appear without a manual reload.
 */
export function useIncidentQueue(params) {
  return useQuery({
    queryKey: ['incidentQueue', params],
    queryFn: () => incidentsApi.listIncidentQueue(params),
    refetchInterval: 30_000,
    placeholderData: (prev) => prev,
  });
}

export function useUpdateIncident() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...patch }) => incidentsApi.updateIncident(id, patch),
    onSuccess: () => {
      // Review queue + per-video incident lists + detail modal
      queryClient.invalidateQueries({ queryKey: ['incidentQueue'] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      queryClient.invalidateQueries({ queryKey: ['incident'] });
    },
  });
}

export function useAddIncidentNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, text }) => incidentsApi.addNote(id, text),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incidentQueue'] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      queryClient.invalidateQueries({ queryKey: ['incident'] });
    },
  });
}
