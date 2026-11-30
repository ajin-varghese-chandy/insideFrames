import React, { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, BookmarkPlus, X, Clock, Video, RefreshCw, Check } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';
import VideoPlayer from '../video/VideoPlayer';
import { clipsApi } from '../../api/incidents';
import { formatTimestamp } from '../../utils/formatters';

function defaultTitle(incident, start, end) {
  if (incident?.type === 'fall') return 'Fall incident';
  if (incident?.type === 'accident') return 'Vehicle accident';
  return `Clip ${formatTimestamp(start)}–${formatTimestamp(end)}`;
}

/**
 * Clip creation studio.
 *
 * User controls the clip window (start/end, ±5s nudges), preview plays the
 * generated clip, and actions offer download + save-for-later.
 *
 * Props:
 *   isOpen, onClose
 *   videoId           — source video _id
 *   incident          — optional incident doc
 *   initialStartTime / initialEndTime — opening window
 *   duration          — video total duration (to clamp end)
 */
export default function ClipModal({
  isOpen,
  onClose,
  videoId,
  incident,
  initialStartTime = 0,
  initialEndTime = 15,
  duration = 0,
}) {
  const queryClient = useQueryClient();
  const [start, setStart] = useState(initialStartTime);
  const [end, setEnd] = useState(initialEndTime);
  const [title, setTitle] = useState('');
  const [clipKey, setClipKey] = useState(0);       // forces <video> remount on window change
  const [dirty, setDirty] = useState(false);        // window edited but not re-generated
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(true);

  // Reset state each time the modal opens
  useEffect(() => {
    if (isOpen) {
      const s = Math.max(0, initialStartTime);
      setStart(s);
      setEnd(initialEndTime);
      setTitle(defaultTitle(incident, s, initialEndTime));
      setClipKey((k) => k + 1);
      setDirty(false);
      setSaved(false);
      setError('');
      setGenerating(true);
    }
  }, [isOpen, initialStartTime, initialEndTime, incident]);

  if (!isOpen || !videoId) return null;

  const maxEnd = duration > 0 ? duration : end;
  const clipUrl = clipsApi.onDemandClipUrl(videoId, start, end);
  const downloadUrl = clipsApi.onDemandClipUrl(videoId, start, end, true);

  const clampStart = (v) => Math.max(0, Math.min(v, end - 1));
  const clampEnd = (v) => Math.max(start + 1, Math.min(v, maxEnd));

  const nudge = (which, delta) => {
    if (which === 'start') setStart((s) => { setDirty(true); return clampStart(s + delta); });
    else setEnd((e) => { setDirty(true); return clampEnd(e + delta); });
  };

  const setStartField = (v) => {
    const n = parseFloat(v);
    if (!isNaN(n)) { setStart(clampStart(n)); setDirty(true); }
  };
  const setEndField = (v) => {
    const n = parseFloat(v);
    if (!isNaN(n)) { setEnd(clampEnd(n)); setDirty(true); }
  };

  const regenerate = () => {
    setClipKey((k) => k + 1);
    setDirty(false);
    setSaved(false);
    setGenerating(true);
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await clipsApi.saveClip({
        videoId,
        incidentId: incident?._id,
        title: title.trim() || defaultTitle(incident, start, end),
        startTime: start,
        endTime:   end,
      });
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ['clips'] });
    } catch (err) {
      setError(err.response?.data?.message ?? 'Failed to save clip');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Clip studio" size="lg">
      <div className="space-y-4">
        {/* Incident context */}
        {incident && (
          <div className="flex items-center gap-2 text-sm bg-blue-50 text-blue-700 px-3 py-2 rounded-lg">
            <Video size={14} />
            <span className="font-medium capitalize">{incident.type}</span>
            <span className="text-blue-400">·</span>
            <span className="text-xs truncate">{incident.description}</span>
          </div>
        )}

        {/* ── Title ────────────────────────────────────────────── */}
        <div>
          <label htmlFor="clip-title" className="mb-1 block text-xs font-medium text-gray-600">
            Clip title
          </label>
          <input
            id="clip-title"
            type="text"
            value={title}
            onChange={(e) => { setTitle(e.target.value); setSaved(false); }}
            maxLength={200}
            placeholder="Enter a title for this clip"
            className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* ── Clip window controls ─────────────────────────────── */}
        <div className="bg-gray-50 border border-gray-100 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              Clip window
            </span>
            <span className="text-xs text-gray-500">
              Length: <span className="font-medium text-gray-800">{(end - start).toFixed(1)}s</span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {/* Start */}
            <div className="space-y-1.5">
              <label className="text-xs text-gray-500">Start (seconds)</label>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => nudge('start', -5)}
                  className="w-7 h-7 rounded-lg bg-white border border-gray-200 text-gray-600 hover:bg-gray-100"
                  title="-5s"
                >−</button>
                <input
                  type="number"
                  value={Math.round(start * 10) / 10}
                  onChange={(e) => setStartField(e.target.value)}
                  step={1}
                  min={0}
                  className="flex-1 min-w-0 w-full bg-white text-gray-900 px-2 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  onClick={() => nudge('start', 5)}
                  className="w-7 h-7 rounded-lg bg-white border border-gray-200 text-gray-600 hover:bg-gray-100"
                  title="+5s"
                >+</button>
              </div>
              <span className="text-xs text-gray-400">{formatTimestamp(start)}</span>
            </div>

            {/* End */}
            <div className="space-y-1.5">
              <label className="text-xs text-gray-500">End (seconds)</label>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => nudge('end', -5)}
                  className="w-7 h-7 rounded-lg bg-white border border-gray-200 text-gray-600 hover:bg-gray-100"
                  title="-5s"
                >−</button>
                <input
                  type="number"
                  value={Math.round(end * 10) / 10}
                  onChange={(e) => setEndField(e.target.value)}
                  step={1}
                  min={1}
                  className="flex-1 min-w-0 w-full bg-white text-gray-900 px-2 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  onClick={() => nudge('end', 5)}
                  className="w-7 h-7 rounded-lg bg-white border border-gray-200 text-gray-600 hover:bg-gray-100"
                  title="+5s"
                >+</button>
              </div>
              <span className="text-xs text-gray-400">{formatTimestamp(end)}</span>
            </div>
          </div>

          {/* Quick presets */}
          <div className="flex flex-wrap gap-1.5">
            {[10, 15, 30, 60].map((len) => (
              <button
                key={len}
                onClick={() => { setEnd(clampEnd(start + len)); setDirty(true); }}
                className={`text-xs px-2.5 py-1 rounded-full transition-colors ${
                  Math.round(end - start) === len
                    ? 'bg-blue-600 text-white'
                    : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {len}s
              </button>
            ))}
            <button
              onClick={() => { setStart(0); setEnd(maxEnd || 60); setDirty(true); }}
              className="text-xs px-2.5 py-1 rounded-full bg-white border border-gray-200 text-gray-600 hover:bg-gray-100"
            >
              Full video
            </button>
          </div>

          {dirty && (
            <Button
              size="sm"
              icon={RefreshCw}
              onClick={regenerate}
              className="w-full"
            >
              Regenerate clip
            </Button>
          )}
        </div>

        {/* ── Player ───────────────────────────────────────────── */}
        <div className="bg-black rounded-lg overflow-hidden aspect-video relative">
          {generating && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/70">
              <div className="w-8 h-8 border-2 border-blue-300 border-t-blue-600 rounded-full animate-spin" />
              <span className="text-xs text-gray-300">Cutting clip…</span>
            </div>
          )}
          <VideoPlayer
            key={clipKey}
            className="w-full h-full"
            src={clipUrl}
            autoPlay
            onLoadedData={() => setGenerating(false)}
            onError={() => { setGenerating(false); setError('Could not load the clip — check the time window.'); }}
          />
        </div>

        {error && (
          <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg border border-red-100">
            {error}
          </p>
        )}

        {/* ── Actions ───────────────────────────────────────────── */}
        <div className="flex flex-wrap gap-2">
          <a href={downloadUrl} download>
            <Button variant="secondary" icon={Download}>
              Download MP4
            </Button>
          </a>

          <Button
            icon={saved ? Check : BookmarkPlus}
            onClick={handleSave}
            isLoading={saving}
            disabled={saved}
            variant={saved ? 'success' : 'primary'}
          >
            {saved ? 'Saved ✓' : 'Save for later'}
          </Button>

          <Button variant="ghost" icon={X} onClick={onClose}>
            Close
          </Button>
        </div>

        <p className="text-xs text-gray-400 flex items-center gap-1">
          <Clock size={11} />
          {formatTimestamp(start)} → {formatTimestamp(end)} · {(end - start).toFixed(1)}s
        </p>
      </div>
    </Modal>
  );
}
