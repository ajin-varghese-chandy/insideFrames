import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Clock, ExternalLink, MapPin, Subtitles } from 'lucide-react';
import { formatTimestamp } from '../../utils/formatters';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlight(text, query) {
  const terms = String(query || '')
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeRegex);
  if (!terms.length) return text;

  const pattern = new RegExp(`(${terms.join('|')})`, 'gi');
  const parts = String(text).split(pattern);

  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <mark key={`${part}-${index}`} className="rounded bg-yellow-200 px-0.5 text-gray-900">
        {part}
      </mark>
    ) : (
      <React.Fragment key={`${part}-${index}`}>{part}</React.Fragment>
    )
  );
}

export default function TranscriptResultCard({ result, query }) {
  const navigate = useNavigate();
  const videoId = result.video?._id ?? result.videoId;
  const start = result.start ?? 0;
  const end = result.end ?? start;

  const openAt = () => {
    if (!videoId) return;
    navigate(`/videos/${videoId}?t=${start}`);
  };

  return (
    <article className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm transition-shadow hover:border-gray-200 hover:shadow-md">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          <Subtitles size={17} aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={openAt}
              className="max-w-full truncate text-sm font-semibold text-gray-900 hover:text-blue-700 hover:underline"
              title={result.video?.originalName}
            >
              {result.video?.originalName ?? 'Unknown video'}
            </button>
            <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2 py-0.5 font-mono text-[11px] text-gray-600">
              <Clock size={10} aria-hidden="true" />
              {formatTimestamp(start)}
              {end > start ? ` – ${formatTimestamp(end)}` : ''}
            </span>
            {result.language && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium uppercase text-blue-700">
                {result.language}
              </span>
            )}
            {result.video?.cameraName && (
              <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                <Camera size={11} className="text-gray-400" aria-hidden="true" />
                {result.video.cameraName}
              </span>
            )}
            {result.video?.location && (
              <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                <MapPin size={11} className="text-gray-400" aria-hidden="true" />
                {result.video.location}
              </span>
            )}
          </div>

          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700">
            {highlight(result.text, query)}
          </p>

          <button
            type="button"
            onClick={openAt}
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
          >
            Open video at {formatTimestamp(start)}
            <ExternalLink size={12} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
