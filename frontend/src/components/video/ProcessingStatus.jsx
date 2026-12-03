import React from 'react';
import {
  FileSearch, Image, Film, Cpu, ScanLine,
  Save, CheckCircle, Clock, XCircle, Layers, Siren, ScanFace,
  Subtitles, Mic,
} from 'lucide-react';
import { StatusBadge } from '../common/Badge';
import Spinner from '../common/Spinner';

// Map stage label prefixes → icon + colour
const STAGE_ICONS = [
  { match: 'Extracting metadata',  Icon: FileSearch, color: 'text-blue-500'   },
  { match: 'Generating thumbnail', Icon: Image,      color: 'text-purple-500' },
  { match: 'Transcribing audio',   Icon: Mic,        color: 'text-teal-500' },
  { match: 'Transcribed',          Icon: Subtitles,  color: 'text-teal-500' },
  { match: 'No audio track',       Icon: Subtitles,  color: 'text-gray-400' },
  { match: 'Transcription failed', Icon: Mic,        color: 'text-red-500' },
  { match: 'Transcription disabled', Icon: Mic,      color: 'text-gray-400' },
  { match: 'Extracting frames',    Icon: Film,       color: 'text-blue-500' },
  { match: 'Frames extracted',     Icon: Film,       color: 'text-blue-500' },
  { match: 'Loading AI model',     Icon: Cpu,        color: 'text-orange-500' },
  { match: 'AI model ready',       Icon: Cpu,        color: 'text-orange-500' },
  { match: 'Detecting objects',    Icon: ScanLine,   color: 'text-blue-600' },
  { match: 'Saving thumbnails',    Icon: Image,      color: 'text-blue-500'   },
  { match: 'Grouping',             Icon: Layers,     color: 'text-blue-500' },
  { match: 'Detecting incidents',  Icon: Siren,      color: 'text-amber-500'  },
  { match: 'Incidents analysed',   Icon: Siren,      color: 'text-amber-500'  },
  { match: 'Analysing faces',      Icon: ScanFace,   color: 'text-purple-500' },
  { match: 'Faces analysed',       Icon: ScanFace,   color: 'text-purple-500' },
  { match: 'Saving',               Icon: Save,       color: 'text-green-500'  },
  { match: 'Detections saved',     Icon: Save,       color: 'text-green-500'  },
  { match: 'Complete',             Icon: CheckCircle,color: 'text-green-600'  },
  { match: 'Failed',               Icon: XCircle,    color: 'text-red-500'    },
];

function getStageIcon(stage) {
  if (!stage) return { Icon: Clock, color: 'text-gray-400' };
  const entry = STAGE_ICONS.find(({ match }) =>
    stage.toLowerCase().startsWith(match.toLowerCase())
  );
  return entry ?? { Icon: Clock, color: 'text-gray-400' };
}

// Extract "12 / 48" numbers from a stage string like "Detecting objects · 12 / 48 frames"
function parseFrameProgress(stage) {
  const m = stage?.match(/(\d+)\s*\/\s*(\d+)/);
  if (!m) return null;
  return { done: parseInt(m[1], 10), total: parseInt(m[2], 10) };
}

export default function ProcessingStatus({ job, compact = false }) {
  if (!job) return null;

  const progress = job.progress ?? 0;
  const status   = job.status;
  const stage    = job.stage ?? '';
  const isActive = status === 'processing' || status === 'queued';

  const { Icon, color } = getStageIcon(stage);
  const frameProgress   = parseFrameProgress(stage);

  // ── Compact mode (used in VideoCard overlay etc.) ──────────────────────
  if (compact) {
    return (
      <div className="flex items-center gap-2">
        {isActive && <Spinner size="xs" color="blue" />}
        <StatusBadge status={status} size="sm" />
        {status === 'processing' && (
          <span className="text-xs text-gray-500">{progress}%</span>
        )}
      </div>
    );
  }

  // ── Full mode ──────────────────────────────────────────────────────────
  return (
    <div className="space-y-3">
      {/* Status row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isActive && <Spinner size="sm" color="blue" />}
          <StatusBadge status={status} />
        </div>
        {isActive && (
          <span className="text-sm font-semibold text-gray-700 tabular-nums">{progress}%</span>
        )}
      </div>

      {/* Stage label */}
      {stage && (
        <div className="flex items-center gap-2">
          <Icon size={15} className={`${color} flex-shrink-0 ${isActive && stage.startsWith('Detecting') ? 'animate-pulse' : ''}`} />
          <span className="text-sm text-gray-600 font-medium">{stage}</span>
        </div>
      )}

      {/* Main progress bar */}
      {(isActive || status === 'completed') && (
        <div className="space-y-1">
          <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                status === 'completed' ? 'bg-green-500' :
                status === 'queued'    ? 'bg-yellow-400 animate-pulse' :
                                         'bg-blue-600'
              }`}
              style={{ width: status === 'queued' ? '5%' : `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Frame-level sub-progress bar (shown while detecting) */}
      {frameProgress && isActive && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-gray-400">
            <span>Frames analysed</span>
            <span className="tabular-nums">{frameProgress.done} / {frameProgress.total}</span>
          </div>
          <div className="w-full bg-blue-50 rounded-full h-1.5 overflow-hidden">
            <div
              className="h-full bg-blue-400 rounded-full transition-all duration-300"
              style={{ width: `${(frameProgress.done / frameProgress.total) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* Stage step pills */}
      {isActive && (
        <StagePills currentStage={stage} />
      )}

      {/* Error */}
      {job.errorLog && (
        <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg border border-red-100">
          {job.errorLog}
        </p>
      )}
    </div>
  );
}

// ── Step indicator pills ───────────────────────────────────────────────────

const STEPS = [
  { label: 'Metadata',   match: 'metadata'  },
  { label: 'Thumbnail',  match: 'thumbnail' },
  { label: 'Transcript', match: 'transcri'  },
  { label: 'Frames',     match: 'frames'    },
  { label: 'AI Model',  match: 'model'     },
  { label: 'Detecting', match: 'detecting' },
  { label: 'Saving',    match: 'saving'    },
  { label: 'Done',      match: 'complete'  },
];

function StagePills({ currentStage }) {
  const lower = currentStage?.toLowerCase() ?? '';

  // Find which step we're currently on
  const currentIdx = STEPS.findIndex(({ match }) => lower.includes(match));

  return (
    <div className="flex items-center gap-1 flex-wrap pt-1">
      {STEPS.map((step, i) => {
        const done    = currentIdx > i;
        const active  = currentIdx === i;
        return (
          <span
            key={step.label}
            className={`text-xs px-2 py-0.5 rounded-full font-medium transition-colors ${
              done   ? 'bg-blue-100 text-blue-700' :
              active ? 'bg-blue-600 text-white' :
                       'bg-gray-100 text-gray-400'
            }`}
          >
            {step.label}
          </span>
        );
      })}
    </div>
  );
}
