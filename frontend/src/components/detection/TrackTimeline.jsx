import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, ImageOff,
} from 'lucide-react';
import { formatTimestamp, formatConfidence } from '../../utils/formatters';
import { getObjectTypeStyle } from '../../utils/colors';
import { detectionThumbnailUrl } from '../../utils/thumbnails';

const GUTTER = 96;          // px width of the sticky left label column (w-24)
const LANE_H = 44;          // px height of each object-type lane
const FILMSTRIP_H = 96;     // px height of the thumbnail strip
const RULER_H = 28;         // px height of the time ruler
const FILM_CELLS = 12;      // number of thumbnails sampled across the video
const ZOOM_LEVELS = [1, 1.5, 2, 3, 4];

const TYPE_LABELS = {
  person: 'Person',
  car: 'Car',
  motorcycle: 'Motorcycle',
  truck: 'Truck',
  bus: 'Bus',
  bicycle: 'Bicycle',
  animal: 'Animal',
  other: 'Other',
};

function normalizeType(raw) {
  const key = String(raw ?? 'other').toLowerCase();
  return TYPE_LABELS[key] ? key : 'other';
}

const labelFor = (type) => TYPE_LABELS[type] ?? 'Other';
const scoreFor = (det) => (det.thumb ? 2 : 0) + (det.conf || 0);

/**
 * Large detection timeline with a thumbnail filmstrip.
 *
 * - A thumbnail preview strip sampled across the video (click to jump)
 * - One lane per object type with merged "activity" segments
 * - Hover a marker/thumbnail for a preview card
 * - Click or drag anywhere on the timeline to scrub
 * - Type filters, prev/next detection navigation, and zoom with horizontal scroll
 *
 * Props:
 *   detections  - array of detection objects from the API
 *   duration    - video duration in seconds
 *   currentTime - current playback position in seconds
 *   onSeek      - called with seconds (jumps and starts playback)
 *   onScrub     - called with seconds while dragging (defaults to onSeek)
 */
export default function TrackTimeline({
  detections = [],
  duration = 0,
  currentTime = 0,
  onSeek,
  onScrub,
}) {
  const areaRef = useRef(null);
  const scrollRef = useRef(null);
  const draggingRef = useRef(false);

  const [zoomIdx, setZoomIdx] = useState(0);
  const [hidden, setHidden] = useState(() => new Set());
  const [hover, setHover] = useState(null);

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const zoom = ZOOM_LEVELS[zoomIdx];

  /* ── Normalise detections from the API ─────────────────────────────────── */
  const normalized = useMemo(
    () =>
      detections
        .map((det) => ({
          id: String(
            det._id ?? det.id ?? `${det.trackId ?? 'track'}-${det.timestamp ?? 0}-${det.frameNumber ?? 0}`
          ),
          type: normalizeType(det.objectType ?? det.object_type ?? det.type),
          ts: Number(det.timestamp_seconds ?? det.timestamp ?? 0),
          conf: Number(det.confidence ?? 0),
          trackId: det.trackId ?? null,
          thumb: detectionThumbnailUrl(det.thumbnailPath),
        }))
        .filter((det) => Number.isFinite(det.ts) && det.ts >= 0)
        .sort((a, b) => a.ts - b.ts),
    [detections]
  );

  /* ── Merge detections into activity segments, per object type ──────────── */
  const clustersByType = useMemo(() => {
    if (!safeDuration) return new Map();
    const gap = Math.max(0.75, safeDuration * 0.004);

    const grouped = new Map();
    normalized.forEach((det) => {
      if (!grouped.has(det.type)) grouped.set(det.type, []);
      grouped.get(det.type).push(det);
    });

    const result = new Map();
    grouped.forEach((list, type) => {
      const clusters = [];
      list.forEach((det) => {
        const last = clusters[clusters.length - 1];
        if (last && det.ts - last.end <= gap) {
          last.end = Math.max(last.end, det.ts);
          last.count += 1;
          last.items.push(det);
          if (scoreFor(det) > scoreFor(last.best)) last.best = det;
        } else {
          clusters.push({
            key: `${type}-${det.ts}-${clusters.length}`,
            type,
            start: det.ts,
            end: det.ts,
            count: 1,
            items: [det],
            best: det,
          });
        }
      });
      result.set(type, clusters);
    });
    return result;
  }, [normalized, safeDuration]);

  const types = useMemo(
    () =>
      Array.from(clustersByType.entries())
        .map(([type, clusters]) => ({
          type,
          count: clusters.reduce((sum, cluster) => sum + cluster.count, 0),
        }))
        .sort((a, b) => b.count - a.count),
    [clustersByType]
  );

  const lanes = useMemo(
    () => types.filter(({ type }) => !hidden.has(type)),
    [types, hidden]
  );

  const flatClusters = useMemo(
    () =>
      lanes
        .flatMap(({ type }) => clustersByType.get(type) ?? [])
        .sort((a, b) => a.start - b.start),
    [lanes, clustersByType]
  );

  /* ── Filmstrip: nearest thumbnail for each time bucket ──────────────────── */
  const filmCells = useMemo(() => {
    if (!safeDuration) return [];
    const pool = normalized.filter((det) => det.thumb);
    const used = new Set();

    return Array.from({ length: FILM_CELLS }, (_, i) => {
      const center = ((i + 0.5) / FILM_CELLS) * safeDuration;
      let best = null;
      let bestDist = Infinity;

      // Prefer a still-unused thumbnail so the strip stays varied…
      for (const det of pool) {
        if (used.has(det.id)) continue;
        const dist = Math.abs(det.ts - center);
        if (dist < bestDist) {
          best = det;
          bestDist = dist;
        }
      }
      // …but fall back to repeats when there are fewer thumbnails than cells.
      if (!best) {
        for (const det of pool) {
          const dist = Math.abs(det.ts - center);
          if (dist < bestDist) {
            best = det;
            bestDist = dist;
          }
        }
      }
      if (best) used.add(best.id);
      return { key: i, center, det: best };
    });
  }, [normalized, safeDuration]);

  const hasThumbnails = filmCells.some((cell) => cell.det);

  const ticks = useMemo(() => {
    if (!safeDuration) return [];
    return Array.from({ length: 7 }, (_, i) => ({
      ratio: i / 6,
      time: (safeDuration * i) / 6,
    }));
  }, [safeDuration]);

  const playheadPct = safeDuration
    ? Math.min(100, Math.max(0, (currentTime / safeDuration) * 100))
    : 0;

  /* ── Seeking / scrubbing ────────────────────────────────────────────────── */
  const timeAt = useCallback(
    (clientX) => {
      const el = areaRef.current;
      if (!el || !safeDuration) return null;
      const rect = el.getBoundingClientRect();
      if (!rect.width) return null;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return ratio * safeDuration;
    },
    [safeDuration]
  );

  const scrubTo = useCallback(
    (clientX) => {
      const time = timeAt(clientX);
      if (time != null) (onScrub ?? onSeek)?.(time);
    },
    [timeAt, onScrub, onSeek]
  );

  const handlePointerDown = (event) => {
    if (event.button !== 0) return;
    draggingRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    scrubTo(event.clientX);
  };

  const handlePointerMove = (event) => {
    if (draggingRef.current) scrubTo(event.clientX);
  };

  const stopScrub = () => {
    draggingRef.current = false;
  };

  /* ── Keep the playhead in view when zoomed in ──────────────────────────── */
  useEffect(() => {
    const scroller = scrollRef.current;
    const area = areaRef.current;
    if (!scroller || !area || !safeDuration || zoomIdx === 0) return;

    const areaWidth = area.getBoundingClientRect().width;
    if (!areaWidth) return;

    const x = GUTTER + (currentTime / safeDuration) * areaWidth;
    const viewLeft = scroller.scrollLeft;
    const viewRight = viewLeft + scroller.clientWidth;

    if (x < viewLeft + 40 || x > viewRight - 40) {
      scroller.scrollLeft = Math.max(0, x - scroller.clientWidth / 2);
    }
  }, [currentTime, safeDuration, zoomIdx]);

  const toggleType = (type) => {
    setHover(null);
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const jump = (direction) => {
    if (!flatClusters.length) return;
    if (direction > 0) {
      const next = flatClusters.find((cluster) => cluster.start > currentTime + 0.05);
      if (next) onSeek?.(next.start);
      return;
    }
    const prev = [...flatClusters].reverse().find((cluster) => cluster.start < currentTime - 0.05);
    if (prev) onSeek?.(prev.start);
  };

  const showHover = (event, cluster) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(120, Math.min(window.innerWidth - 120, rect.left + rect.width / 2));
    setHover({ x, y: rect.top, cluster });
  };

  /* ── Empty / unknown-duration state ────────────────────────────────────── */
  if (!safeDuration) {
    return (
      <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/60 px-6 py-10 text-center">
        <Clock size={22} className="mx-auto text-gray-300" />
        <p className="mt-2 text-sm font-medium text-gray-500">Timeline unavailable</p>
        <p className="mt-0.5 text-xs text-gray-400">
          The video duration has not been detected yet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <Clock size={18} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Detection timeline</h3>
            <p className="text-xs text-gray-400">
              {normalized.length.toLocaleString()} detection{normalized.length === 1 ? '' : 's'}
              {' · '}
              {types.length} object type{types.length === 1 ? '' : 's'}
              {' · '}
              {formatTimestamp(safeDuration)} video
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="rounded-lg border border-gray-100 bg-gray-50 px-2 py-1 font-mono text-xs font-semibold text-gray-700">
            {formatTimestamp(currentTime)}
            <span className="ml-1 font-normal text-gray-400">/ {formatTimestamp(safeDuration)}</span>
          </span>

          <div className="flex items-center rounded-lg border border-gray-100 bg-white">
            <button
              type="button"
              onClick={() => jump(-1)}
              disabled={!flatClusters.length}
              title="Previous detection"
              className="grid h-8 w-8 place-items-center rounded-l-lg text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-700 disabled:opacity-40"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="h-5 w-px bg-gray-100" />
            <button
              type="button"
              onClick={() => jump(1)}
              disabled={!flatClusters.length}
              title="Next detection"
              className="grid h-8 w-8 place-items-center rounded-r-lg text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-700 disabled:opacity-40"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="flex items-center rounded-lg border border-gray-100 bg-white">
            <button
              type="button"
              onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
              disabled={zoomIdx === 0}
              title="Zoom out"
              className="grid h-8 w-8 place-items-center rounded-l-lg text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-700 disabled:opacity-40"
            >
              <ZoomOut size={15} />
            </button>
            <span className="w-10 text-center text-[11px] font-semibold text-gray-600">
              {zoom}×
            </span>
            <button
              type="button"
              onClick={() => setZoomIdx((i) => Math.min(ZOOM_LEVELS.length - 1, i + 1))}
              disabled={zoomIdx === ZOOM_LEVELS.length - 1}
              title="Zoom in"
              className="grid h-8 w-8 place-items-center rounded-r-lg text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-700 disabled:opacity-40"
            >
              <ZoomIn size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Type filters */}
      <div className="flex flex-wrap items-center gap-2">
        {types.length === 0 && (
          <span className="text-xs text-gray-400">No detections to plot yet.</span>
        )}
        {types.map(({ type, count }) => {
          const style = getObjectTypeStyle(labelFor(type));
          const isHidden = hidden.has(type);
          return (
            <button
              key={type}
              type="button"
              onClick={() => toggleType(type)}
              aria-pressed={!isHidden}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                isHidden
                  ? 'border-gray-100 bg-gray-50 text-gray-400'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: isHidden ? '#d1d5db' : style.hex }}
              />
              <span className={isHidden ? 'line-through' : ''}>{labelFor(type)}</span>
              <span className="rounded-full bg-gray-100 px-1.5 text-[10px] font-medium text-gray-500">
                {count}
              </span>
            </button>
          );
        })}
        {hidden.size > 0 && (
          <button
            type="button"
            onClick={() => setHidden(new Set())}
            className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800"
          >
            Show all
          </button>
        )}
        {zoomIdx > 0 && (
          <span className="ml-auto hidden text-[11px] text-gray-400 sm:inline">
            Scroll horizontally to explore →
          </span>
        )}
      </div>

      {/* Timeline scroller */}
      <div
        ref={scrollRef}
        onScroll={() => hover && setHover(null)}
        className="overflow-x-auto overflow-y-hidden rounded-xl border border-gray-100 bg-white shadow-sm"
      >
        <div className="flex" style={{ width: `${zoom * 100}%`, minWidth: '100%' }}>
          {/* Sticky label gutter */}
          <div className="sticky left-0 z-30 w-24 shrink-0 border-r border-gray-100 bg-white/95 backdrop-blur">
            <div
              className="flex items-end px-2 pb-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400"
              style={{ height: FILMSTRIP_H }}
            >
              Preview
            </div>
            <div
              className="flex items-center px-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400"
              style={{ height: RULER_H }}
            >
              Time
            </div>
            {lanes.map(({ type }) => {
              const style = getObjectTypeStyle(labelFor(type));
              return (
                <div
                  key={type}
                  className="flex items-center justify-end gap-1.5 border-t border-gray-100 px-2"
                  style={{ height: LANE_H }}
                >
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: style.hex }} />
                  <span className="truncate text-[11px] font-medium text-gray-600">{labelFor(type)}</span>
                </div>
              );
            })}
            {lanes.length === 0 && (
              <div className="border-t border-gray-100" style={{ height: LANE_H }} />
            )}
          </div>

          {/* Time-scaled area */}
          <div
            ref={areaRef}
            className="relative flex-1 select-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={stopScrub}
            onPointerCancel={stopScrub}
            onPointerLeave={() => {
              if (draggingRef.current) stopScrub();
            }}
          >
            {/* Filmstrip */}
            <div
              className="relative overflow-hidden border-b border-gray-100 bg-gray-900"
              style={{ height: FILMSTRIP_H }}
            >
              {filmCells.map((cell, index) => {
                const det = cell.det;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    className="group absolute inset-y-0 overflow-hidden outline-none"
                    style={{ left: `${(index / FILM_CELLS) * 100}%`, width: `${100 / FILM_CELLS}%` }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => onSeek?.(det ? det.ts : cell.center)}
                    onMouseEnter={
                      det
                        ? (event) =>
                            showHover(event, {
                              type: det.type,
                              start: det.ts,
                              end: det.ts,
                              count: 1,
                              best: det,
                              items: [det],
                            })
                        : undefined
                    }
                    onMouseLeave={() => setHover(null)}
                    title={
                      det
                        ? `${labelFor(det.type)} · ${formatTimestamp(det.ts)}`
                        : `Jump to ${formatTimestamp(cell.center)}`
                    }
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-gray-800 to-gray-900" />
                    {det?.thumb && (
                      <img
                        src={det.thumb}
                        alt=""
                        loading="lazy"
                        draggable={false}
                        className="absolute inset-0 h-full w-full object-cover transition duration-200 group-hover:scale-105 group-hover:opacity-90"
                        onError={(event) => {
                          event.currentTarget.style.opacity = '0';
                        }}
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/0" />
                    <span className="absolute bottom-1.5 left-1.5 rounded bg-black/55 px-1 py-0.5 font-mono text-[10px] text-white/90">
                      {formatTimestamp(det ? det.ts : cell.center)}
                    </span>
                    <span className="absolute inset-y-0 right-0 w-px bg-black/40" />
                  </button>
                );
              })}

              {!hasThumbnails && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-xs text-gray-500">
                  <ImageOff size={14} /> No thumbnails available
                </div>
              )}
            </div>

            {/* Ruler */}
            <div
              className="relative border-b border-gray-100 bg-gray-50/80"
              style={{ height: RULER_H }}
            >
              {ticks.map((tick) => (
                <span
                  key={`line-${tick.ratio}`}
                  className="absolute inset-y-0 w-px bg-gray-200/80"
                  style={{ left: `${tick.ratio * 100}%` }}
                />
              ))}
              {ticks.map((tick, index) => {
                const isFirst = index === 0;
                const isLast = index === ticks.length - 1;
                return (
                  <div
                    key={`label-${tick.ratio}`}
                    className="absolute inset-y-0 flex items-center"
                    style={{
                      left: `${tick.ratio * 100}%`,
                      transform: isFirst ? 'none' : isLast ? 'translateX(-100%)' : 'translateX(-50%)',
                    }}
                  >
                    <span className="whitespace-nowrap px-1 font-mono text-[10px] text-gray-400">
                      {formatTimestamp(tick.time)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Object-type lanes */}
            {lanes.map(({ type }) => {
              const style = getObjectTypeStyle(labelFor(type));
              const clusters = clustersByType.get(type) ?? [];

              return (
                <div
                  key={type}
                  className="relative border-b border-gray-50"
                  style={{ height: LANE_H }}
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-gray-50/70 via-white to-gray-50/70" />
                  {ticks.map((tick) => (
                    <span
                      key={`grid-${tick.ratio}`}
                      className="absolute inset-y-0 w-px bg-gray-100/80"
                      style={{ left: `${tick.ratio * 100}%` }}
                    />
                  ))}

                  {clusters.map((cluster) => {
                    const left = (cluster.start / safeDuration) * 100;
                    const width = Math.max(
                      ((cluster.end - cluster.start) / safeDuration) * 100,
                      0.5
                    );

                    return (
                      <button
                        key={cluster.key}
                        type="button"
                        className="absolute top-1/2 z-10 flex h-6 -translate-y-1/2 items-center justify-center overflow-hidden rounded-md border shadow-sm transition hover:z-20 hover:brightness-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                        style={{
                          left: `${left}%`,
                          width: `${width}%`,
                          minWidth: 10,
                          backgroundColor: style.soft,
                          borderColor: style.hex,
                          color: style.hex,
                        }}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => {
                          setHover(null);
                          onSeek?.(cluster.start);
                        }}
                        onMouseEnter={(event) => showHover(event, cluster)}
                        onMouseLeave={() => setHover(null)}
                        title={`${labelFor(type)} · ${formatTimestamp(cluster.start)}${
                          cluster.count > 1 ? ` · ${cluster.count} detections` : ''
                        }`}
                      >
                        <span className="truncate px-1 text-[10px] font-semibold leading-none">
                          {cluster.count > 1 ? cluster.count : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}

            {lanes.length === 0 && (
              <div
                className="flex items-center justify-center border-b border-gray-50 text-xs text-gray-400"
                style={{ height: LANE_H }}
              >
                {types.length === 0
                  ? 'Process this video to see detections on the timeline.'
                  : 'All object types are hidden — enable one above.'}
              </div>
            )}

            {/* Playhead */}
            <div
              className="pointer-events-none absolute inset-y-0 z-20 w-px bg-indigo-500"
              style={{ left: `${playheadPct}%` }}
            >
              <div className="absolute -left-[5px] top-0 h-3 w-[11px] rounded-b-sm bg-indigo-500 shadow" />
              <div className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-indigo-500" />
            </div>
          </div>
        </div>
      </div>

      {/* Footer hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400">
        <span>Click or drag the timeline to scrub · click a marker to jump to it</span>
        <span className="hidden sm:inline">
          {normalized.length.toLocaleString()} detections ·{' '}
          {flatClusters.length.toLocaleString()} activity segments
        </span>
      </div>

      {/* Hover preview card */}
      {hover && (
        <div
          className="pointer-events-none fixed z-[100] -translate-x-1/2 -translate-y-full pb-2"
          style={{ left: hover.x, top: hover.y }}
        >
          <div className="w-44 overflow-hidden rounded-lg border border-white/10 bg-gray-900 shadow-xl">
            <div className="relative h-24 w-full bg-gray-800">
              {hover.cluster.best?.thumb ? (
                <img
                  src={hover.cluster.best.thumb}
                  alt=""
                  className="h-full w-full object-cover"
                  onError={(event) => {
                    event.currentTarget.style.opacity = '0';
                  }}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-gray-600">
                  <ImageOff size={20} />
                </div>
              )}
              <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {labelFor(hover.cluster.type)}
              </span>
            </div>
            <div className="space-y-0.5 px-2 py-1.5">
              <p className="font-mono text-[11px] text-white">
                {formatTimestamp(hover.cluster.start)}
                {hover.cluster.end > hover.cluster.start
                  ? ` – ${formatTimestamp(hover.cluster.end)}`
                  : ''}
              </p>
              <p className="text-[10px] text-gray-400">
                {hover.cluster.count > 1
                  ? `${hover.cluster.count} detections · best ${formatConfidence(hover.cluster.best?.conf)}`
                  : `Confidence ${formatConfidence(hover.cluster.best?.conf)}`}
              </p>
            </div>
          </div>
          <div className="mx-auto h-0 w-0 border-x-4 border-t-4 border-x-transparent border-t-gray-900" />
        </div>
      )}
    </div>
  );
}
