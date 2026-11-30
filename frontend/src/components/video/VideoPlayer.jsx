import React, {
  forwardRef, useCallback, useEffect, useImperativeHandle,
  useRef, useState, memo,
} from 'react';
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX,
  Maximize, Minimize, Gauge, Check,
} from 'lucide-react';

const SPEEDS = [0.5, 0.75, 1, 1.5, 2];
const HIDE_DELAY = 2600;   // ms of inactivity before controls fade out

const fmt = (s) => {
  if (!Number.isFinite(s)) return '0:00';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${m}:${String(sec).padStart(2, '0')}`;
};

/**
 * Smooth custom video player.
 *
 * Props:
 *   src          – media URL
 *   poster       – poster image URL
 *   autoPlay     – bool
 *   onTimeUpdate – (currentTimeSeconds)
 *   onEnded      – ()
 *   className    – extra classes for the wrapper
 *
 * Ref API (used by parents to seek programmatically):
 *   seekTo(seconds), play(), pause(), getCurrentTime()
 */
const VideoPlayer = forwardRef(function VideoPlayer(
  { src, poster, autoPlay = false, onTimeUpdate, onDuration, onEnded,
    onReady, onError, renderOverlay, className = '' },
  ref,
) {
  const videoEl   = useRef(null);
  const wrapRef   = useRef(null);
  const hideTimer = useRef(null);
  const wasPlaying = useRef(false);

  const [playing, setPlaying]     = useState(false);
  const [current, setCurrent]    = useState(0);
  const [duration, setDuration]  = useState(0);
  const [buffered, setBuffered]  = useState(0);
  const [volume, setVolume]     = useState(1);
  const [muted, setMuted]       = useState(false);
  const [speed, setSpeed]       = useState(1);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [scrubTime, setScrubTime] = useState(null);   // hover preview time
  const [waiting, setWaiting]     = useState(false);   // buffering spinner
  const [renderRect, setRenderRect] = useState(null);

  const measureVideoRect = useCallback(() => {
    const wrap = wrapRef.current;
    const v = videoEl.current;
    if (!wrap || !v) return;
    const cw = wrap.clientWidth;
    const ch = wrap.clientHeight;
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    if (!cw || !ch || !vw || !vh) {
      setRenderRect(cw && ch ? { left: 0, top: 0, width: cw, height: ch } : null);
      return;
    }
    const containerRatio = cw / ch;
    const videoRatio = vw / vh;
    let width, height, left, top;
    if (videoRatio > containerRatio) {
      width = cw;
      height = cw / videoRatio;
      left = 0;
      top = (ch - height) / 2;
    } else {
      height = ch;
      width = ch * videoRatio;
      left = (cw - width) / 2;
      top = 0;
    }
    setRenderRect({ left, top, width, height });
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => measureVideoRect());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [measureVideoRect]);

  // ── External API ─────────────────────────────────────────────────────
  useImperativeHandle(ref, () => ({
    seekTo: (seconds) => {
      const v = videoEl.current;
      if (v && Number.isFinite(seconds)) v.currentTime = Math.max(0, seconds);
    },
    play:  () => videoEl.current?.play?.(),
    pause: () => videoEl.current?.pause?.(),
    getCurrentTime: () => videoEl.current?.currentTime ?? 0,
    getElement: () => videoEl.current,
  }), []);

  // ── Controls auto-hide ───────────────────────────────────────────────
  const poke = useCallback(() => {
    setControlsVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      const v = videoEl.current;
      if (v && !v.paused && !speedOpen) setControlsVisible(false);
    }, HIDE_DELAY);
  }, [speedOpen]);

  useEffect(() => {
    poke();
    return () => hideTimer.current && clearTimeout(hideTimer.current);
  }, [poke]);

  // ── Fullscreen tracking ──────────────────────────────────────────────
  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // ── Keyboard shortcuts (only when wrapper is hovered/focused) ────────
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const onKey = (e) => {
      if (!document.fullscreenElement && !wrap.contains(document.activeElement) && !wrap.matches(':hover')) return;
      switch (e.key) {
        case ' ': case 'k': e.preventDefault(); togglePlay(); break;
        case 'ArrowLeft':  e.preventDefault(); skip(-10); break;
        case 'ArrowRight': e.preventDefault(); skip(10); break;
        case 'm': toggleMute(); break;
        case 'f': toggleFullscreen(); break;
        default: return;
      }
      poke();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── Media event handlers ─────────────────────────────────────────────
  const onLoadedMeta = (e) => {
    const d = e.currentTarget.duration || 0;
    setDuration(d);
    onDuration?.(d);
    measureVideoRect();
  };

  const onTime = (e) => {
    const t = e.currentTarget.currentTime;
    setCurrent(t);
    onTimeUpdate?.(t);

    // buffered end
    const v = e.currentTarget;
    if (v.buffered.length > 0) {
      setBuffered(v.buffered.end(v.buffered.length - 1));
    }
  };

  const onPlayState  = () => { setPlaying(true);  poke(); };
  const onPauseState = () => { setPlaying(false); setControlsVisible(true); };

  const togglePlay = () => {
    const v = videoEl.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  const skip = (delta) => {
    const v = videoEl.current;
    if (v) v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
  };

  const toggleMute = () => {
    const v = videoEl.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  const setVol = (val) => {
    const v = videoEl.current;
    if (!v) return;
    v.volume = val;
    v.muted = val === 0;
    setVolume(val);
    setMuted(val === 0);
  };

  const applySpeed = (s) => {
    const v = videoEl.current;
    if (v) v.playbackRate = s;
    setSpeed(s);
    setSpeedOpen(false);
    poke();
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else wrapRef.current?.requestFullscreen?.().catch(() => {});
  };

  // ── Seek bar interactions ────────────────────────────────────────────
  const barRef = useRef(null);

  const posFromEvent = (e) => {
    const bar = barRef.current;
    if (!bar || !duration) return 0;
    const rect = bar.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  };

  const seekFromEvent = (e) => {
    const v = videoEl.current;
    if (v && duration) v.currentTime = posFromEvent(e) * duration;
  };

  const startDragSeek = (e) => {
    e.preventDefault();
    seekFromEvent(e);
    wasPlaying.current = !videoEl.current?.paused;
    videoEl.current?.pause();

    const move = (ev) => seekFromEvent(ev);
    const up = (ev) => {
      seekFromEvent(ev);
      if (wasPlaying.current) videoEl.current?.play().catch(() => {});
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const pct = duration ? (current / duration) * 100 : 0;
  const bufPct = duration ? (buffered / duration) * 100 : 0;
  const hoverPct = scrubTime != null ? (scrubTime / (duration || 1)) * 100 : 0;

  return (
    <div
      ref={wrapRef}
      className={`relative bg-black group select-none overflow-hidden ${className}`}
      onMouseMove={poke}
      onMouseLeave={() => playing && !speedOpen && setControlsVisible(false)}
    >
      {/* ── Video surface ─────────────────────────────────────────── */}
      <video
        ref={videoEl}
        src={src}
        poster={poster}
        autoPlay={autoPlay}
        preload="metadata"
        className="w-full h-full object-contain cursor-pointer"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onLoadedMetadata={onLoadedMeta}
        onTimeUpdate={onTime}
        onPlay={onPlayState}
        onPause={onPauseState}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onLoadedData={onReady}
        onError={onError}
        onEnded={onEnded}
      >
        Your browser does not support HTML5 video.
      </video>

      {/* Optional overlay (e.g. bounding boxes) positioned over the rendered video rect */}
      {renderOverlay && renderRect && renderOverlay(renderRect)}

      {/* Center play button (when paused) */}
      {!playing && !waiting && (
        <button
          onClick={togglePlay}
          className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-white/15 backdrop-blur-sm border border-white/30 flex items-center justify-center transition-all duration-300 hover:bg-white/25 hover:scale-110"
          aria-label="Play"
        >
          <Play size={28} className="text-white ml-1" />
        </button>
      )}

      {/* Buffering spinner */}
      {waiting && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-12 h-12 border-[3px] border-white/25 border-t-white rounded-full animate-spin" />
        </div>
      )}

      {/* ── Controls bar ──────────────────────────────────────────── */}
      <div
        className={`absolute left-0 right-0 bottom-0 transition-all duration-300 ${
          controlsVisible
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        {/* Seek bar */}
        <div
          ref={barRef}
          className="relative h-6 flex items-center cursor-pointer px-3 group/bar"
          onMouseDown={startDragSeek}
          onMouseMove={(e) =>
            duration && setScrubTime(posFromEvent(e) * duration)
          }
          onMouseLeave={() => setScrubTime(null)}
        >
          {/* hover time tooltip */}
          {scrubTime != null && (
            <div
              className="absolute bottom-full mb-1.5 bg-black/85 text-white text-xs px-1.5 py-0.5 rounded pointer-events-none"
              style={{ left: `calc(${hoverPct}% - 18px)` }}
            >
              {fmt(scrubTime)}
            </div>
          )}

          {/* track */}
          <div className="relative w-full h-1.5 bg-white/25 rounded-full group-hover/bar:h-2.5 transition-all duration-150">
            {/* buffered */}
            <div
              className="absolute inset-y-0 left-0 bg-white/30 rounded-full"
              style={{ width: `${bufPct}%` }}
            />
            {/* played */}
            <div
              className="absolute inset-y-0 left-0 bg-blue-500 rounded-full"
              style={{ width: `${pct}%` }}
            />
            {/* thumb */}
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 bg-blue-500 border-2 border-white rounded-full shadow transition-transform duration-150 group-hover/bar:scale-110"
              style={{ left: `${pct}%` }}
            />
          </div>
        </div>

        {/* Buttons row */}
        <div className="flex items-center gap-1 px-3 pb-2.5 pt-0.5 bg-gradient-to-t from-black/80 to-transparent">
          <button onClick={togglePlay} className="p-1.5 text-white/90 hover:text-white transition-colors" aria-label="Play/Pause">
            {playing ? <Pause size={20} /> : <Play size={20} />}
          </button>

          <button onClick={() => skip(-10)} className="p-1.5 text-white/90 hover:text-white transition-colors" aria-label="Back 10s" title="Back 10s (←)">
            <SkipBack size={18} />
          </button>
          <button onClick={() => skip(10)} className="p-1.5 text-white/90 hover:text-white transition-colors" aria-label="Forward 10s" title="Forward 10s (→)">
            <SkipForward size={18} />
          </button>

          {/* Volume */}
          <div className="flex items-center group/vol">
            <button onClick={toggleMute} className="p-1.5 text-white/90 hover:text-white transition-colors" aria-label="Mute">
              {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => setVol(parseFloat(e.target.value))}
              className="w-0 opacity-0 group-hover/vol:w-20 group-hover/vol:opacity-100 transition-all duration-200 accent-blue-500 h-1 ml-1"
              aria-label="Volume"
            />
          </div>

          {/* Time */}
          <span className="ml-2 text-xs text-white/90 font-medium tabular-nums">
            {fmt(current)} <span className="text-white/40">/ {fmt(duration)}</span>
          </span>

          <div className="flex-1" />

          {/* Speed */}
          <div className="relative">
            <button
              onClick={() => setSpeedOpen((o) => !o)}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                speedOpen ? 'bg-white/20 text-white' : 'text-white/90 hover:text-white'
              }`}
              aria-label="Playback speed"
              title="Playback speed"
            >
              <Gauge size={15} />
              {speed}×
            </button>

            {speedOpen && (
              <div className="absolute bottom-full mb-2 right-0 bg-black/90 backdrop-blur rounded-lg overflow-hidden shadow-xl animate-in fade-in slide-in-from-bottom-2 duration-150">
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    onClick={() => applySpeed(s)}
                    className="flex items-center gap-2 w-full px-4 py-1.5 text-xs text-white/85 hover:bg-white/10 transition-colors"
                  >
                    {speed === s && <Check size={12} className="text-blue-400" />}
                    {speed !== s && <span className="w-3" />}
                    {s}×
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className="p-1.5 text-white/90 hover:text-white transition-colors"
            aria-label="Fullscreen"
            title="Fullscreen (f)"
          >
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        </div>
      </div>
    </div>
  );
});

export default memo(VideoPlayer);
