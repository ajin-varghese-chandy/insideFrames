import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowDown, ArrowUpDown, Cpu, XCircle, AlertCircle, RefreshCw,
  Clock, Play, ListVideo, Layers, ChevronDown, ChevronUp, Siren, Scissors,
  Info, Filter, Activity, Car, AlertTriangle, ScanFace, Eye, EyeOff, Pencil, Search,
} from 'lucide-react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { useVideo, useProcessVideo } from '../hooks/useVideos';
import { useCancelJob } from '../hooks/useJob';
import { useUpdateIncident, useAddIncidentNote } from '../hooks/useIncidents';
import Button from '../components/common/Button';
import Badge, { StatusBadge } from '../components/common/Badge';
import Spinner from '../components/common/Spinner';
import VideoMetaBadges from '../components/video/VideoMetaBadges';
import TagEditor from '../components/common/TagEditor';
import ProcessingStatus from '../components/video/ProcessingStatus';
import IncidentCard from '../components/detection/IncidentCard';
import IncidentDetailModal from '../components/detection/IncidentDetailModal';
import BoundingBoxOverlay from '../components/detection/BoundingBoxOverlay';
import TrackTimeline from '../components/detection/TrackTimeline';
import VideoPlayer from '../components/video/VideoPlayer';
import VideoEditModal from '../components/video/VideoEditModal';
import ProcessModal from '../components/video/ProcessModal';
import EmptyState from '../components/common/EmptyState';
import ClipModal from '../components/common/ClipModal';
import PageHeader from '../components/layout/PageHeader';
import { detectionsApi } from '../api/detections';
import { videosApi } from '../api/videos';
import { incidentsApi } from '../api/incidents';
import { playbackApi } from '../api/playback';
import { formatRelative, formatTimestamp, formatConfidence } from '../utils/formatters';
import { detectionThumbnailUrl } from '../utils/thumbnails';
import { getObjectTypeStyle } from '../utils/colors';
import { isPersonType, isVehicleType } from '../utils/objectClasses';
import { incidentClipWindow } from '../utils/incidents';

const TABS = [
  { id: 'incidents',  label: 'Incidents',  icon: Siren     },
  { id: 'detections', label: 'Detections', icon: ListVideo },
  { id: 'events',     label: 'Events',     icon: Layers    },
];

const INCIDENT_TYPE_FILTERS = [
  { id: 'all',      label: 'All',       icon: Siren         },
  { id: 'fall',     label: 'Falls',     icon: Activity      },
  { id: 'accident', label: 'Accidents', icon: Car           },
  { id: 'other',    label: 'Other',     icon: AlertTriangle },
];

const INCIDENT_SORTS = [
  { value: 'time-asc',        label: 'Time · earliest first' },
  { value: 'time-desc',       label: 'Time · latest first'   },
  { value: 'confidence-desc', label: 'Confidence · high to low' },
  { value: 'confidence-asc',  label: 'Confidence · low to high' },
];

const NAV_ITEMS = [
  { id: 'player',     label: 'Player',     icon: Play      },
  { id: 'timeline',   label: 'Timeline',   icon: Clock     },
  { id: 'incidents',  label: 'Incidents',  icon: Siren,     tab: true },
  { id: 'detections', label: 'Detections', icon: ListVideo, tab: true },
  { id: 'events',     label: 'Events',     icon: Layers,    tab: true },
  { id: 'details',    label: 'Details',    icon: Info      },
];

// Sections watched by the scroll-spy (the analysis tabs all live in one section).
const SPY_IDS = ['player', 'timeline', 'analysis'];
const SPY_OFFSET = 150;   // px below the viewport top where a section becomes active


/**
 * Tracks which section is currently at the top of the scroll container so the
 * quick-nav can highlight it. Scroll events are captured on the document so
 * the app's <main> scroller is picked up too.
 */
function useActiveSection(ids) {
  const [active, setActive] = useState(ids[0]);

  useEffect(() => {
    let frame = null;

    const update = () => {
      frame = null;
      let current = ids[0];
      ids.forEach((id) => {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= SPY_OFFSET) current = id;
      });
      setActive(current);
    };

    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(update);
    };

    update();
    document.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [ids]);

  return active;
}

function NavCount({ value, active }) {
  if (value == null) return null;
  return (
    <span
      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
        active ? 'bg-white/20 text-white dark:bg-blue-800 dark:text-white' : 'bg-gray-200/70 text-gray-500 dark:bg-slate-700 dark:text-slate-100'
      }`}
    >
      {value}
    </span>
  );
}

export default function VideoDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('incidents');
  const [currentTime, setCurrentTime] = useState(0);
  const [playerDuration, setPlayerDuration] = useState(0);
  const [incidentType, setIncidentType] = useState('all');
  const [incidentSort, setIncidentSort] = useState('time-asc');
  const [manualNav, setManualNav] = useState(null);
  const videoRef = useRef(null);
  const navTimer = useRef(null);

  // Clip modal & detail/edit/process modal states
  const [clipTarget, setClipTarget] = useState(null);   // { incident?, startTime, endTime, title? }
  const [processModalMode, setProcessModalMode] = useState(null); // 'process' | 'reprocess' | null
  const [editOpen, setEditOpen] = useState(false);
  const [incidentDetail, setIncidentDetail] = useState(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [detTypeFilter, setDetTypeFilter] = useState('all');
  const [detSearch, setDetSearch] = useState('');

  // data shape: { video: {...} }
  const { data: videoData, isLoading: videoLoading, isError: videoError, refetch } = useVideo(id);
  const video = videoData?.video;

  const processMutation = useProcessVideo();
  const cancelMutation  = useCancelJob();
  const updateIncidentMutation = useUpdateIncident();
  const addIncidentNoteMutation = useAddIncidentNote();

  const queryClient = useQueryClient();
  const [faceJobId, setFaceJobId] = useState(null);

  const tagMutation = useMutation({
    mutationFn: (tags) => videosApi.updateVideo(id, { tags }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['video', id] });
      queryClient.invalidateQueries({ queryKey: ['videos'] });
    },
  });

  const extractFacesMutation = useMutation({
    mutationFn: (id) => videosApi.extractFaces(id),
    onSuccess: (data) => {
      setFaceJobId(data.job._id);
    },
    onError: (err) => {
      console.error('extract faces failed', err?.response?.data?.message || err.message);
    },
  });

  // Poll the face-extraction job
  const { data: faceJobData } = useQuery({
    queryKey: ['faceJob', faceJobId],
    queryFn: async () => {
      const { jobsApi } = await import('../api/jobs');
      return jobsApi.getJob(faceJobId);
    },
    enabled: !!faceJobId,
    refetchInterval: (q) => {
      const j = q.state.data?.job;
      if (!j) return false;
      return j.status === 'queued' || j.status === 'processing' ? 2000 : false;
    },
  });
  const faceJob = faceJobData?.job;

  React.useEffect(() => {
    if (faceJob && (faceJob.status === 'completed' || faceJob.status === 'failed')) {
      queryClient.invalidateQueries({ queryKey: ['detections', id] });
      queryClient.invalidateQueries({ queryKey: ['events', id] });
      queryClient.invalidateQueries({ queryKey: ['video', id] });
    }
  }, [faceJob?.status, id, queryClient, faceJob]);

  const triageIncident = (incident, patch) =>
    updateIncidentMutation.mutate(
      { id: incident._id, ...patch },
      {
        onSuccess: (res) => {
          if (incidentDetail && res?.incident) setIncidentDetail(res.incident);
        },
      }
    );

  const addIncidentNote = (incident, text, options = {}) => {
    addIncidentNoteMutation.mutate(
      { id: incident._id, text },
      {
        onSuccess: (res) => {
          if (incidentDetail && res?.notes) {
            setIncidentDetail((prev) => (prev ? { ...prev, notes: res.notes } : prev));
          }
          options.onSuccess?.(res);
        },
      }
    );
  };

  // Poll for the active job for this video — fast poll while active
  const { data: jobsData } = useQuery({
    queryKey: ['jobs', { videoId: id }],
    queryFn: async () => {
      const { jobsApi } = await import('../api/jobs');
      return jobsApi.getJobs({ videoId: id, limit: 20 });
    },
    enabled: !!id,
    refetchInterval: (query) => {
      const jobs = query.state.data?.jobs ?? [];
      const active = jobs.some(
        (j) => String(j.videoId?._id ?? j.videoId) === String(id) &&
               (j.status === 'queued' || j.status === 'processing')
      );
      return active ? 1500 : 8000;   // 1.5 s while active, 8 s otherwise
    },
  });

  // Find the latest video-analysis job for this video
  const job = (jobsData?.jobs ?? [])
    .filter((j) => String(j.videoId?._id ?? j.videoId) === String(id) && (j.kind ?? 'video') === 'video')
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];

  // Refetch video when job completes to update processingStatus badge
  const prevJobStatus = React.useRef(null);
  React.useEffect(() => {
    if (!job) return;
    if (prevJobStatus.current && prevJobStatus.current !== job.status &&
        (job.status === 'completed' || job.status === 'failed')) {
      refetch();
      // A reprocess replaces the analysis results, so drop the cached views.
      queryClient.invalidateQueries({ queryKey: ['detections', id] });
      queryClient.invalidateQueries({ queryKey: ['events', id] });
      queryClient.invalidateQueries({ queryKey: ['incidents', id] });
    }
    prevJobStatus.current = job.status;
    // Intentionally keyed on the status string only: the job object is rebuilt
    // on every poll, and restarting this effect each time would be redundant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.status]);

  const status    = video?.processingStatus ?? 'pending';
  const canProcess = !['queued', 'processing', 'completed'].includes(status);
  const canCancel  = job && ['queued', 'processing'].includes(job.status);

  // Timeline + Detections tab — both use the same full fetch (limit 2000)
  const { data: timelineData, isLoading: detectionsLoading } = useQuery({
    queryKey: ['detections', id, 'timeline'],
    queryFn: () => detectionsApi.getDetections(id, { limit: 2000 }),
    enabled: !!id,
  });

  // Events (grouped tracks) — loaded on demand; the nav badge appears once loaded.
  const { data: eventsData, isLoading: eventsLoading } = useQuery({
    queryKey: ['events', id],
    queryFn: () => detectionsApi.getEvents(id),
    enabled: !!id && activeTab === 'events',
  });

  // Incidents (falls, accidents) — loaded up-front so the summary/nav can show counts.
  const { data: incidentsData, isLoading: incidentsLoading } = useQuery({
    queryKey: ['incidents', id],
    queryFn: () => incidentsApi.getIncidents(id),
    enabled: !!id,
  });

  const timelineItems   = useMemo(() => timelineData?.detections ?? [], [timelineData]);
  const events          = eventsData?.events ?? [];
  const incidents       = useMemo(() => incidentsData?.incidents ?? [], [incidentsData]);

  // Group all detections by trackId for the Detections tab
  const groupedByTrack = useMemo(() => {
    const map = new Map();
    for (const det of timelineItems) {
      const key = det.trackId ?? `notrack-${det._id}`;
      if (!map.has(key)) {
        map.set(key, {
          trackId: det.trackId,
          objectType: det.objectType,
          dets: [],
          firstSeen: det.timestamp,
          lastSeen: det.timestamp,
          bestThumb: det.thumbnailPath,
          bestConf: det.confidence ?? 0,
          attributes: det.attributes ?? {},
          face: det.face ?? null,
        });
      }
      const grp = map.get(key);
      grp.dets.push(det);
      if (det.timestamp < grp.firstSeen) grp.firstSeen = det.timestamp;
      if (det.timestamp > grp.lastSeen) grp.lastSeen = det.timestamp;
      if (det.face?.personName && !grp.face?.personName) {
        grp.face = det.face;
      }
      if ((det.confidence ?? 0) > grp.bestConf) {
        grp.bestConf = det.confidence ?? 0;
        grp.bestThumb = det.thumbnailPath;
        grp.attributes = det.attributes ?? grp.attributes;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.firstSeen - b.firstSeen);
  }, [timelineItems]);

  const detectionTypeCounts = useMemo(() => {
    const counts = { all: groupedByTrack.length };
    for (const grp of groupedByTrack) {
      const t = grp.objectType || 'other';
      counts[t] = (counts[t] ?? 0) + 1;
    }
    return counts;
  }, [groupedByTrack]);

  const visibleTracks = useMemo(() => {
    const q = detSearch.trim().toLowerCase();
    return groupedByTrack.filter((grp) => {
      if (detTypeFilter !== 'all' && grp.objectType !== detTypeFilter) return false;
      if (!q) return true;
      const trackMatch = String(grp.trackId || '').toLowerCase().includes(q);
      const typeMatch = String(grp.objectType || '').toLowerCase().includes(q);
      const faceMatch = String(grp.face?.personName || '').toLowerCase().includes(q);
      const colorMatch = Object.values(grp.attributes || {}).some((v) =>
        String(v || '').toLowerCase().includes(q)
      );
      return trackMatch || typeMatch || faceMatch || colorMatch;
    });
  }, [groupedByTrack, detTypeFilter, detSearch]);

  // Active detections near the current playhead for the BoundingBoxOverlay
  const activeFrameDetections = useMemo(() => {
    if (!showBoxes || timelineItems.length === 0) return [];
    const interval = job?.settings?.frameInterval ?? 2;
    const maxWindow = Math.max(1.25, interval * 0.65);

    let bestTimestamp = null;
    let bestDiff = Infinity;
    for (const det of timelineItems) {
      const diff = Math.abs(det.timestamp - currentTime);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestTimestamp = det.timestamp;
      }
    }
    if (bestTimestamp === null || bestDiff > maxWindow) return [];
    return timelineItems.filter((det) => Math.abs(det.timestamp - bestTimestamp) < 0.05);
  }, [showBoxes, timelineItems, currentTime, job?.settings?.frameInterval]);

  const incidentCounts = useMemo(() => {
    const counts = { all: incidents.length, fall: 0, accident: 0, other: 0 };
    incidents.forEach((inc) => {
      if (counts[inc.type] != null) counts[inc.type] += 1;
    });
    return counts;
  }, [incidents]);

  const visibleIncidents = useMemo(() => {
    const list = incidentType === 'all'
      ? incidents
      : incidents.filter((inc) => inc.type === incidentType);

    return [...list].sort((a, b) => {
      switch (incidentSort) {
        case 'time-desc':       return b.timestamp - a.timestamp;
        case 'confidence-desc': return (b.confidence ?? 0) - (a.confidence ?? 0);
        case 'confidence-asc':  return (a.confidence ?? 0) - (b.confidence ?? 0);
        default:                return a.timestamp - b.timestamp;
      }
    });
  }, [incidents, incidentType, incidentSort]);

  const navCounts = {
    incidents:  incidentsData ? incidents.length : null,
    detections: timelineData ? groupedByTrack.length : null,
    events:     eventsData ? events.length : null,
  };

  const activeSection = useActiveSection(SPY_IDS);
  const activeNavId = manualNav ?? (activeSection === 'analysis' ? activeTab : activeSection);

  // Seek to ?t= on mount
  useEffect(() => {
    const t = parseFloat(searchParams.get('t'));
    if (!isNaN(t) && videoRef.current?.seekTo) {
      videoRef.current.seekTo(t);
    }
  }, [searchParams, videoLoading]);

  useEffect(() => () => clearTimeout(navTimer.current), []);

  const scrollToSection = (sectionId) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const goToNav = (item) => {
    if (item.tab) setActiveTab(item.id);
    setManualNav(item.id);
    scrollToSection(item.tab ? 'analysis' : item.id);
    clearTimeout(navTimer.current);
    navTimer.current = setTimeout(() => setManualNav(null), 1200);
  };

  const handleSeek = (seconds) => {
    videoRef.current?.seekTo?.(seconds);
    videoRef.current?.play?.();
  };

  // Dragging the timeline should follow the pointer without starting playback.
  const handleScrub = (seconds) => {
    videoRef.current?.seekTo?.(seconds);
  };

  const openClipAtPlayhead = () => setClipTarget({
    startTime: Math.max(0, currentTime - 5),
    endTime: currentTime + 10,
  });

  if (videoLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner size="lg" color="blue" />
      </div>
    );
  }

  if (videoError || !video) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <AlertCircle size={40} className="text-red-400" />
        <p className="font-semibold text-gray-800">Video not found</p>
        <Button variant="secondary" icon={ArrowLeft} onClick={() => navigate('/')}>
          Back to dashboard
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={video.originalName}
        breadcrumb="Video detail"
        description={<>
          Added {formatRelative(video.createdAt)}
          {video.duration ? ` · ${formatTimestamp(video.duration)}` : ''}
          {video.cameraName ? ` · ${video.cameraName}` : ''}
        </>}
      >
        <div className="flex items-center gap-2">
          <StatusBadge status={status} />
          <Button size="sm" variant="secondary" icon={Scissors} onClick={openClipAtPlayhead}>
            Create clip
          </Button>
        </div>
      </PageHeader>

      {/* Quick navigation — sticks while scrolling the page */}
      <nav
        aria-label="Jump to a section"
        className="sticky top-0 z-40 -mx-4 md:-mx-6 border-b border-gray-200/70 bg-gray-50/95 px-4 py-2 backdrop-blur dark:border-slate-700 dark:bg-slate-950/95 md:px-6"
      >
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const { id: navId, label, icon: Icon } = item;
            const isActive = activeNavId === navId;
            return (
              <button
                key={navId}
                type="button"
                onClick={() => goToNav(item)}
                aria-current={isActive ? 'true' : undefined}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-600 hover:bg-white hover:text-gray-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon size={14} />
                {label}
                <NavCount value={navCounts[navId]} active={isActive} />
              </button>
            );
          })}

          <span className="ml-auto hidden shrink-0 pl-3 text-[11px] text-gray-400 lg:inline">
            {formatTimestamp(currentTime)} / {formatTimestamp(video.duration || playerDuration || 0)}
          </span>
        </div>
      </nav>

      {/* Player first */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section id="player" className="scroll-mt-24 space-y-4 xl:col-span-2">
          <div className="aspect-video overflow-hidden rounded-xl bg-black shadow-lg">
            <VideoPlayer
              ref={videoRef}
              key={id}
              className="h-full w-full"
              src={playbackApi.streamUrl(id)}
              onTimeUpdate={setCurrentTime}
              onDuration={setPlayerDuration}
              renderOverlay={(renderRect) => (
                <BoundingBoxOverlay
                  detections={activeFrameDetections}
                  renderRect={renderRect}
                  videoResolution={video.resolution}
                />
              )}
            />
          </div>

          {/* Playhead + clip controls under the player */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 bg-white px-4 py-2.5 shadow-sm">
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <Clock size={14} className="text-blue-500" />
              <span className="font-medium tabular-nums text-gray-700">
                {formatTimestamp(currentTime)}
              </span>
              <span className="text-gray-300">/</span>
              <span className="tabular-nums">
                {formatTimestamp(video.duration || playerDuration || 0)}
              </span>
              {timelineItems.length > 0 && showBoxes && activeFrameDetections.length > 0 && (
                <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                  {activeFrameDetections.length} box{activeFrameDetections.length === 1 ? '' : 'es'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {timelineItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowBoxes((v) => !v)}
                  aria-pressed={showBoxes}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    showBoxes
                      ? 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                      : 'text-gray-500 hover:bg-gray-50 hover:text-gray-700'
                  }`}
                  title="Toggle detection bounding boxes on video"
                >
                  {showBoxes ? <Eye size={13} /> : <EyeOff size={13} />}
                  Boxes
                </button>
              )}
              <button
                type="button"
                onClick={() => scrollToSection('timeline')}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-700"
              >
                <ArrowDown size={13} />
                Timeline
              </button>
              <Button size="sm" variant="secondary" icon={Scissors} onClick={openClipAtPlayhead}>
                Create clip from here
              </Button>
            </div>
          </div>
        </section>

        {/* Right: metadata + processing */}
        <aside id="details" className="scroll-mt-24 space-y-4">
          <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">Video information</h3>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800"
                title="Edit video metadata"
              >
                <Pencil size={12} />
                Edit
              </button>
            </div>
            <VideoMetaBadges video={video} />
          </div>

          <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-semibold text-gray-900">Tags</h3>
            <TagEditor
              tags={video.tags || []}
              onChange={(tags) => tagMutation.mutate(tags)}
              disabled={tagMutation.isPending}
            />
            {tagMutation.isPending && <p className="mt-2 text-xs text-gray-500">Saving tags…</p>}
          </div>

          <div className="space-y-4 rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-900">Processing</h3>

            {job && <ProcessingStatus job={job} />}
            {!job && (
              <p className="text-sm text-gray-500">
                {status === 'completed' ? 'Processing complete.' : 'Not yet processed.'}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {canProcess && (
                <Button
                  icon={Cpu}
                  size="sm"
                  onClick={() => setProcessModalMode('process')}
                  isLoading={processMutation.isPending}
                  className="flex-1"
                >
                  Start processing
                </Button>
              )}
              {status === 'completed' && (
                <Button
                  icon={RefreshCw}
                  size="sm"
                  variant="secondary"
                  onClick={() => setProcessModalMode('reprocess')}
                  disabled={canCancel}
                  isLoading={processMutation.isPending}
                >
                  Reprocess
                </Button>
              )}
              {status === 'completed' && (
                <Button
                  icon={ScanFace}
                  size="sm"
                  variant="secondary"
                  onClick={() => extractFacesMutation.mutate(id)}
                  isLoading={extractFacesMutation.isPending || faceJob?.status === 'queued' || faceJob?.status === 'processing'}
                >
                  {faceJob?.status === 'queued' || faceJob?.status === 'processing'
                    ? `Extracting faces… ${faceJob?.progress ?? 0}%`
                    : 'Extract faces'}
                </Button>
              )}
              {canCancel && (
                <Button
                  variant="danger"
                  size="sm"
                  icon={XCircle}
                  onClick={() => cancelMutation.mutate(job._id)}
                  isLoading={cancelMutation.isPending}
                >
                  Cancel
                </Button>
              )}
              <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refetch}>
                Refresh
              </Button>
            </div>

            {processMutation.isError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                {processMutation.error?.response?.data?.message ?? 'Failed to start processing.'}
              </p>
            )}
          </div>
        </aside>
      </div>

      {/* Timeline — explore the video right below the player */}
      <section
        id="timeline"
        className="scroll-mt-24 rounded-xl border border-gray-100 bg-white p-4 shadow-sm sm:p-5"
      >
        <TrackTimeline
          detections={timelineItems}
          duration={video.duration || playerDuration || 0}
          currentTime={currentTime}
          onSeek={handleSeek}
          onScrub={handleScrub}
        />
      </section>

      {/* Incidents / detections / events */}
      <section
        id="analysis"
        className="scroll-mt-24 overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm"
      >
        <div role="tablist" aria-label="Detection views" className="flex border-b border-gray-100">
          {TABS.map(({ id: tabId, label, icon: Icon }) => {
            const isActive = activeTab === tabId;
            const count = navCounts[tabId];
            return (
              <button
                key={tabId}
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTab(tabId);
                  setManualNav(tabId);
                  clearTimeout(navTimer.current);
                  navTimer.current = setTimeout(() => setManualNav(null), 1200);
                }}
                className={`flex flex-1 items-center justify-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors sm:flex-none ${
                  isActive
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:bg-gray-50 hover:text-gray-700'
                }`}
              >
                <Icon size={16} />
                {label}
                {count != null && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      isActive ? 'bg-blue-50 text-blue-600 dark:bg-blue-900 dark:text-blue-100' : 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-100'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="p-4">
          {activeTab === 'incidents' && (
            <div className="space-y-4">
              {incidentsLoading ? (
                <div className="flex justify-center py-10"><Spinner size="md" /></div>
              ) : incidents.length === 0 ? (
                <EmptyState
                  icon={Siren}
                  title="No incidents detected"
                  description={
                    status === 'completed'
                      ? 'No falls, collisions, or anomalies were detected in this video.'
                      : 'Process this video to detect incidents like falls and vehicle accidents.'
                  }
                />
              ) : (
                <>
                  {/* Filters + sort */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {INCIDENT_TYPE_FILTERS.map(({ id: typeId, label, icon: Icon }) => {
                        const isActive = incidentType === typeId;
                        const count = incidentCounts[typeId] ?? 0;
                        return (
                          <button
                            key={typeId}
                            type="button"
                            onClick={() => setIncidentType(typeId)}
                            aria-pressed={isActive}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                              isActive
                                ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                            } ${!isActive && count === 0 && typeId !== 'all' ? 'opacity-50' : ''}`}
                          >
                            <Icon size={13} />
                            {label}
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                                isActive ? 'bg-white/20 text-white dark:bg-blue-800 dark:text-white' : 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-100'
                              }`}
                            >
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <label className="flex items-center gap-1.5 text-xs text-gray-500">
                      <ArrowUpDown size={13} />
                      <span className="hidden sm:inline">Sort</span>
                      <select
                        value={incidentSort}
                        onChange={(e) => setIncidentSort(e.target.value)}
                        className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
                      >
                        {INCIDENT_SORTS.map(({ value, label }) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <p className="text-xs text-gray-400">
                    Showing {visibleIncidents.length} of {incidents.length} incident
                    {incidents.length !== 1 ? 's' : ''}
                  </p>

                  {visibleIncidents.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-gray-200 py-10 text-center">
                      <Filter size={20} className="text-gray-300" />
                      <p className="text-sm font-medium text-gray-500">No incidents match these filters</p>
                      <button
                        type="button"
                        onClick={() => setIncidentType('all')}
                        className="text-xs font-medium text-blue-600 transition-colors hover:text-blue-800"
                      >
                        Clear filter
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {visibleIncidents.map((inc) => (
                        <IncidentCard
                          key={inc._id}
                          incident={inc}
                          onJump={handleSeek}
                          onTriage={triageIncident}
                          onOpenDetails={(incident) => setIncidentDetail(incident)}
                          isTriaging={
                            updateIncidentMutation.isPending &&
                            updateIncidentMutation.variables?.id === inc._id
                          }
                          onMakeClip={(incident) => {
                            const window = incidentClipWindow(
                              incident,
                              video?.duration || playerDuration || 0
                            );
                            setClipTarget({
                              incident,
                              startTime: window.start,
                              endTime: window.end,
                            });
                          }}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'detections' && (
            <div className="space-y-3">
              {detectionsLoading ? (
                <div className="flex justify-center py-10"><Spinner size="md" /></div>
              ) : groupedByTrack.length === 0 ? (
                <EmptyState
                  icon={ListVideo}
                  title="No detections"
                  description={
                    status === 'completed'
                      ? 'No objects were detected in this video.'
                      : 'Process this video to generate detections.'
                  }
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {Object.entries(detectionTypeCounts).map(([typeKey, count]) => {
                        const active = detTypeFilter === typeKey;
                        return (
                          <button
                            key={typeKey}
                            type="button"
                            onClick={() => setDetTypeFilter(typeKey)}
                            aria-pressed={active}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                              active
                                ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                            }`}
                          >
                            {typeKey === 'all' ? 'All' : typeKey}
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                                active ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'
                              }`}
                            >
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative w-full sm:w-56">
                      <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input
                        type="search"
                        value={detSearch}
                        onChange={(e) => setDetSearch(e.target.value)}
                        placeholder="Filter by track, person, color…"
                        aria-label="Filter detections"
                        className="w-full rounded-lg border border-gray-200 bg-white py-1.5 pl-8 pr-3 text-xs text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <p className="text-xs text-gray-400">
                    Showing {visibleTracks.length} of {groupedByTrack.length} object{groupedByTrack.length !== 1 ? 's' : ''}
                    {' · '}{timelineItems.length} total frame detection{timelineItems.length !== 1 ? 's' : ''}
                  </p>
                  {visibleTracks.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-gray-200 py-8 text-center">
                      <Filter size={18} className="text-gray-300" />
                      <p className="text-sm font-medium text-gray-500">No objects match these filters</p>
                      <button
                        type="button"
                        onClick={() => { setDetTypeFilter('all'); setDetSearch(''); }}
                        className="text-xs font-medium text-blue-600 hover:text-blue-800"
                      >
                        Clear filters
                      </button>
                    </div>
                  ) : (
                    visibleTracks.map((grp) => (
                      <DetectionGroup
                        key={grp.trackId ?? grp.dets[0]?._id}
                        group={grp}
                        onSeek={handleSeek}
                      />
                    ))
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'events' && (
            <div className="space-y-3">
              {eventsLoading ? (
                <div className="flex justify-center py-10"><Spinner size="md" /></div>
              ) : events.length === 0 ? (
                <EmptyState icon={Layers} title="No events" description="Object track events appear here after processing." />
              ) : (
                events.map((event) => (
                  <EventRow key={event._id} event={event} onSeek={handleSeek} />
                ))
              )}
            </div>
          )}
        </div>
      </section>

      {/* Clip modal — create / play / download / save */}
      <ClipModal
        isOpen={!!clipTarget}
        onClose={() => setClipTarget(null)}
        videoId={id}
        incident={clipTarget?.incident}
        initialStartTime={clipTarget?.startTime}
        initialEndTime={clipTarget?.endTime}
        duration={video.duration || playerDuration || 0}
      />

      {/* Edit video metadata modal */}
      <VideoEditModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        video={video}
      />

      {/* Incident detail / notes modal */}
      <IncidentDetailModal
        incident={
          incidentDetail
            ? incidents.find((i) => i._id === incidentDetail._id) ?? incidentDetail
            : null
        }
        onClose={() => setIncidentDetail(null)}
        onTriage={triageIncident}
        onNote={addIncidentNote}
        pending={updateIncidentMutation.isPending}
        notePending={addIncidentNoteMutation.isPending}
        onJumpToPlayer={handleSeek}
      />

      {/* Process / Reprocess settings modal */}
      <ProcessModal
        isOpen={!!processModalMode}
        onClose={() => setProcessModalMode(null)}
        isReprocess={processModalMode === 'reprocess'}
        isLoading={processMutation.isPending}
        initialSettings={job?.settings}
        onConfirm={(settings) => {
          setProcessModalMode(null);
          processMutation.mutate({ id, settings });
        }}
      />
    </div>
  );
}

function EventRow({ event, onSeek }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="overflow-hidden rounded-xl border border-gray-100">
      <button
        className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-gray-50"
        onClick={() => setExpanded((e) => !e)}
      >
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium capitalize text-gray-800">{event.objectType}</span>
          <span className="text-xs text-gray-400">Track #{event._id}</span>
          <span className="text-xs text-gray-400">· {event.frameCount ?? 0} frames</span>
          <span className="text-xs text-gray-400">
            · {event.firstSeen?.toFixed?.(1) ?? 0}s – {event.lastSeen?.toFixed?.(1) ?? 0}s
          </span>
        </div>
        {expanded ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
      </button>

      {expanded && (
        <div className="border-t border-gray-50 px-4 py-3">
          <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
            <span>Avg confidence: {((event.avgConfidence ?? 0) * 100).toFixed(0)}%</span>
            {event.attributes?.shirtColor && <span>Shirt: {event.attributes.shirtColor}</span>}
            {event.attributes?.hairColor  && <span>Hair: {event.attributes.hairColor}</span>}
            {event.attributes?.hairType   && <span>Hair type: {event.attributes.hairType}</span>}
            {event.attributes?.skinColor  && <span>Skin: {event.attributes.skinColor}</span>}
            {event.attributes?.vehicleColor && <span>Vehicle color: {event.attributes.vehicleColor}</span>}
            {event.face?.personName && (
              <span className="col-span-2 inline-flex items-center gap-1 font-medium text-green-700">
                <ScanFace size={12} />
                {event.face.personName}
                {event.face.similarity != null && (
                  <span className="font-normal text-green-600">
                    ({Math.round(event.face.similarity * 100)}% match)
                  </span>
                )}
              </span>
            )}
          </div>
          <button
            onClick={() => onSeek?.(event.firstSeen ?? 0)}
            className="mt-3 text-xs text-blue-600 transition-colors hover:text-blue-800"
          >
            Jump to first appearance →
          </button>
        </div>
      )}
    </div>
  );
}

// ── DetectionGroup: one collapsible card per unique trackId ──────────────────
function DetectionGroup({ group, onSeek }) {
  const [expanded, setExpanded] = useState(false);
  const [imgError, setImgError] = useState(false);

  const thumbUrl = detectionThumbnailUrl(group.bestThumb);
  const style    = getObjectTypeStyle(group.objectType);
  const attrs    = group.attributes ?? {};
  const isPerson  = isPersonType(group.objectType);
  const isVehicle = isVehicleType(group.objectType);

  const duration = group.lastSeen - group.firstSeen;

  return (
    <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
      {/* Summary row */}
      <button
        className="flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-gray-50"
        onClick={() => setExpanded((e) => !e)}
      >
        {/* Thumbnail */}
        <div className="h-14 w-16 flex-shrink-0 overflow-hidden rounded-lg bg-gray-900">
          {thumbUrl && !imgError ? (
            <img
              src={thumbUrl}
              alt={group.objectType}
              className="h-full w-full object-cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <div
              className="flex h-full w-full items-center justify-center text-xs font-bold uppercase"
              style={{ color: style.hex, backgroundColor: style.soft }}
            >
              {group.objectType.slice(0, 3)}
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="rounded-full px-2 py-0.5 text-xs font-semibold capitalize"
              style={{ backgroundColor: style.soft, color: style.hex }}
            >
              {group.objectType}
            </span>
            {group.face?.personName && (
              <Badge variant="green" size="sm">
                <ScanFace size={11} />
                {group.face.personName}
                {group.face.similarity != null && (
                  <span className="opacity-75">
                    {Math.round(group.face.similarity * 100)}%
                  </span>
                )}
              </Badge>
            )}
            <span className="text-xs text-gray-400">Track #{group.trackId}</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-3 text-xs text-gray-500">
            <span>{group.dets.length} frame{group.dets.length !== 1 ? 's' : ''}</span>
            <span>
              {formatTimestamp(group.firstSeen)}
              {duration > 0 ? ` – ${formatTimestamp(group.lastSeen)}` : ''}
            </span>
            <span>Best conf: {formatConfidence(group.bestConf)}</span>
            {isPerson && attrs.shirtColor && attrs.shirtColor !== 'unknown' && (
              <span>Shirt: {attrs.shirtColor}</span>
            )}
            {isPerson && attrs.pantColor && attrs.pantColor !== 'unknown' && (
              <span>Pants: {attrs.pantColor}</span>
            )}
            {isPerson && attrs.hairColor && attrs.hairColor !== 'unknown' && (
              <span>Hair: {attrs.hairColor}{attrs.hairType && attrs.hairType !== 'unknown' ? ` (${attrs.hairType})` : ''}</span>
            )}
            {isPerson && attrs.skinColor && attrs.skinColor !== 'unknown' && (
              <span>Skin: {attrs.skinColor}</span>
            )}
            {isVehicle && attrs.vehicleColor && attrs.vehicleColor !== 'unknown' && (
              <span>Color: {attrs.vehicleColor}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onSeek?.(group.firstSeen); }}
            className="text-xs text-blue-600 hover:text-blue-800 transition-colors whitespace-nowrap"
          >
            Jump →
          </button>
          {expanded
            ? <ChevronUp size={16} className="text-gray-400" />
            : <ChevronDown size={16} className="text-gray-400" />}
        </div>
      </button>

      {/* Expanded: individual frame detections */}
      {expanded && (
        <div className="border-t border-gray-100 divide-y divide-gray-50 max-h-72 overflow-y-auto">
          {group.dets.map((det) => (
            <div key={det._id} className="flex items-center justify-between px-4 py-2 hover:bg-gray-50">
              <span className="text-xs text-gray-500 tabular-nums">
                Frame {det.frameNumber} · {formatTimestamp(det.timestamp)}
              </span>
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-400">
                  {formatConfidence(det.confidence)}
                </span>
                <button
                  type="button"
                  onClick={() => onSeek?.(det.timestamp)}
                  className="text-xs text-blue-500 hover:text-blue-700"
                >
                  Seek
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
