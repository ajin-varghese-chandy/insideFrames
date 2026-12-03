import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Check, Clock, Copy, Mic, Search, Subtitles } from 'lucide-react';
import Button from '../common/Button';
import EmptyState from '../common/EmptyState';
import Spinner from '../common/Spinner';
import { videosApi } from '../../api/videos';
import { formatTimestamp } from '../../utils/formatters';

const LANGUAGE_NAMES = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  hi: 'Hindi',
  ml: 'Malayalam',
  ta: 'Tamil',
  te: 'Telugu',
  kn: 'Kannada',
  bn: 'Bengali',
  mr: 'Marathi',
  gu: 'Gujarati',
  pa: 'Punjabi',
  ur: 'Urdu',
  ar: 'Arabic',
  zh: 'Chinese',
  ja: 'Japanese',
  ko: 'Korean',
  ru: 'Russian',
};

function languageLabel(code) {
  if (!code) return 'Auto-detected';
  return LANGUAGE_NAMES[code.toLowerCase()] ?? code.toUpperCase();
}

export default function TranscriptPanel({ videoId, videoStatus, currentTime = 0, onSeek }) {
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['transcript', videoId],
    queryFn: () => videosApi.getTranscript(videoId),
    enabled: Boolean(videoId),
    staleTime: 60_000,
  });

  const transcript = data?.transcript;
  const transcriptStatus = data?.video?.transcriptStatus ?? 'none';
  const transcriptError = data?.video?.transcriptError ?? null;
  const segments = useMemo(() => transcript?.segments ?? [], [transcript]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return segments;
    return segments.filter((segment) => segment.text.toLowerCase().includes(term));
  }, [segments, search]);

  const copyTranscript = async () => {
    if (!transcript?.text) return;
    try {
      await navigator.clipboard.writeText(transcript.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard permissions are optional.
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Spinner size="md" />
      </div>
    );
  }

  if (isError) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="Couldn’t load the transcript"
        description="Try again to reload the transcript for this video."
        action={
          <Button type="button" variant="secondary" onClick={() => refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  if (!transcript) {
    const status = transcriptStatus;
    const isProcessing = status === 'processing' || videoStatus === 'processing' || videoStatus === 'queued';

    let title = 'No transcript yet';
    let description = 'Process this video to transcribe the speech in it.';

    if (isProcessing) {
      title = 'Transcription in progress';
      description = 'The transcript will appear here when processing finishes.';
    } else if (status === 'unavailable') {
      title = 'No audio track';
      description = 'This video has no audio stream, so there is no speech to transcribe.';
    } else if (status === 'failed') {
      title = 'Transcription failed';
      description = transcriptError
        ? `Speech could not be transcribed: ${transcriptError}`
        : 'The rest of the analysis finished, but speech could not be transcribed. Reprocess the video to try again.';
    } else if (status === 'completed') {
      title = 'No speech detected';
      description = 'The video was transcribed, but no spoken words were found.';
    }

    return <EmptyState icon={Subtitles} title={title} description={description} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 font-medium text-blue-700">
            <Mic size={12} aria-hidden="true" />
            {languageLabel(transcript.language)}
          </span>
          <span>{segments.length.toLocaleString()} segments</span>
          <span>·</span>
          <span>{transcript.wordCount?.toLocaleString?.() ?? 0} words</span>
          {transcript.model && (
            <>
              <span>·</span>
              <span>AssemblyAI{transcript.model ? ` ${transcript.model}` : ''}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copyTranscript}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy transcript'}
          </button>
        </div>
      </div>

      <div className="relative">
        <Search
          size={14}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search within this transcript…"
          aria-label="Search within this transcript"
          className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 py-10 text-center">
          <p className="text-sm font-medium text-gray-500">No transcript lines match “{search}”.</p>
          <button
            type="button"
            onClick={() => setSearch('')}
            className="mt-1 text-xs font-medium text-blue-600 hover:text-blue-800"
          >
            Clear search
          </button>
        </div>
      ) : (
        <ul className="max-h-[32rem] divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-100">
          {filtered.map((segment) => {
            const isActive =
              currentTime >= segment.start && currentTime < Math.max(segment.end, segment.start + 0.1);
            return (
              <li key={segment.id ?? `${segment.start}-${segment.end}`}>
                <button
                  type="button"
                  onClick={() => onSeek?.(segment.start)}
                  aria-current={isActive ? 'true' : undefined}
                  className={`flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors ${
                    isActive ? 'bg-blue-50' : 'hover:bg-gray-50'
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                      isActive ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    <Clock size={10} aria-hidden="true" />
                    {formatTimestamp(segment.start)}
                  </span>
                  <span className="min-w-0 flex-1 text-sm leading-relaxed text-gray-700">
                    {segment.text}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-gray-400">
        Click any line to jump to that moment in the player. Search a word to filter the transcript.
      </p>
    </div>
  );
}
