'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import type { BeepEvent } from '@/lib/beep-parser';

interface PianoRollProps {
  events: BeepEvent[];
  totalDurationMs: number;
  currentTimeMs: number;
  activeEventIndex: number;
  onSeekTime: (ms: number) => void;
  onSelectEvent: (index: number) => void;
}

export const PianoRoll = memo(function PianoRoll({
  events,
  totalDurationMs,
  currentTimeMs,
  activeEventIndex,
  onSeekTime,
  onSelectEvent,
}: PianoRollProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playheadCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  // Compute frequency range in log space for clean pitch mapping (memoized)
  const { minFreq, maxFreq, logMin, logMax } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (!e.isRest && e.frequency > 0) {
        if (e.frequency < min) min = e.frequency;
        if (e.frequency > max) max = e.frequency;
      }
    }
    const minF = min !== Infinity ? Math.max(20, min * 0.85) : 100;
    const maxF = max !== -Infinity ? Math.min(20000, max * 1.15) : 2000;
    return {
      minFreq: minF,
      maxFreq: maxF,
      logMin: Math.log2(minF),
      logMax: Math.log2(Math.max(minF + 10, maxF)),
    };
  }, [events]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const update = () => {
      setContainerSize({ w: container.clientWidth, h: container.clientHeight });
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  const width = Math.max(containerSize.w, Math.floor(containerSize.w * zoom));
  const height = containerSize.h;

  // Draw notes & grid ONLY when events, activeEventIndex, zoom, or size change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.floor(width * dpr);
    const targetH = Math.floor(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const padTop = 10;
    const padBottom = 22;
    const plotHeight = Math.max(20, height - padTop - padBottom);
    const dur = Math.max(1, totalDurationMs);

    // Subtle horizontal pitch guide lines
    ctx.strokeStyle = 'rgba(35, 41, 54, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const y = Math.round(padTop + (plotHeight / 4) * i) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // Rest lane separator
    const restY = height - padBottom + 4;
    ctx.strokeStyle = 'rgba(35, 41, 54, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, restY);
    ctx.lineTo(width, restY);
    ctx.stroke();

    // Draw events
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const x = (ev.startMs / dur) * width;
      const w = Math.max(2, (ev.durationMs / dur) * width);
      const isActive = i === activeEventIndex;

      if (ev.isRest) {
        ctx.fillStyle = isActive ? '#F59E0B' : 'rgba(124, 135, 152, 0.35)';
        ctx.fillRect(x, restY + 4, w, 6);
        continue;
      }

      const logF = Math.log2(Math.max(minFreq, Math.min(maxFreq, ev.frequency)));
      const norm = (logF - logMin) / (logMax - logMin);
      const barH = 7;
      const y = padTop + (1 - norm) * (plotHeight - barH);

      if (isActive) {
        ctx.fillStyle = '#F59E0B';
        ctx.shadowColor = 'rgba(245, 158, 11, 0.6)';
        ctx.shadowBlur = 8;
      } else {
        ctx.fillStyle = '#38BDF8';
        ctx.shadowBlur = 0;
      }

      ctx.beginPath();
      ctx.roundRect(x, y, w, barH, 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }, [events, totalDurationMs, activeEventIndex, width, height, logMin, logMax, minFreq, maxFreq]);

  // Draw playhead overlay ONLY (fast 1-line clear + stroke at 60fps)
  useEffect(() => {
    const canvas = playheadCanvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.floor(width * dpr);
    const targetH = Math.floor(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const dur = Math.max(1, totalDurationMs);
    const playX = (currentTimeMs / dur) * width;
    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(playX, 0);
    ctx.lineTo(playX, height);
    ctx.stroke();
  }, [currentTimeMs, totalDurationMs, width, height]);

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas || totalDurationMs <= 0) return;

      const rect = canvas.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickMs = (clickX / rect.width) * totalDurationMs;

      // Check if user clicked directly on an event
      const hitIndex = events.findIndex(
        (ev) => clickMs >= ev.startMs && clickMs <= ev.startMs + Math.max(ev.durationMs, 15)
      );
      if (hitIndex !== -1) {
        onSelectEvent(hitIndex);
      } else {
        onSeekTime(clickMs);
      }
    },
    [events, totalDurationMs, onSelectEvent, onSeekTime]
  );

  return (
    <div className="flex flex-col bg-[#11141A] border border-[#232936] rounded-lg overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#232936] bg-[#141820]">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] font-medium text-[#94A3B8] uppercase tracking-wider">
            Piano Roll Timeline
          </span>
          <span className="font-mono text-[10px] text-[#64748B]">
            Click any note to jump &amp; audition
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z / 1.5).toFixed(2))))}
            className="p-1 rounded hover:bg-[#1E2430] text-[#94A3B8] hover:text-[#F1F5F9] transition-colors"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] text-[#94A3B8] w-10 text-center">
            {zoom.toFixed(1)}x
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(8, Number((z * 1.5).toFixed(2))))}
            className="p-1 rounded hover:bg-[#1E2430] text-[#94A3B8] hover:text-[#F1F5F9] transition-colors"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative h-36 bg-[#0A0C0F] overflow-x-auto overflow-y-hidden cursor-crosshair"
      >
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          className="block h-full"
        />
        <canvas
          ref={playheadCanvasRef}
          className="pointer-events-none absolute top-0 left-0 block h-full"
        />
      </div>
    </div>
  );
});
