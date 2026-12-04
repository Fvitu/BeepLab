'use client';

import { memo, useEffect, useRef } from 'react';
import type { BeepEvent } from '@/lib/beep-parser';

interface OscilloscopeProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  activeEvent: BeepEvent | null;
  activeIndex: number;
  totalEvents: number;
  currentTimeMs: number;
  totalDurationMs: number;
  muteSubAudible: boolean;
}

function formatMs(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSecs = clamped / 1000;
  const mins = Math.floor(totalSecs / 60);
  const secs = (totalSecs % 60).toFixed(2).padStart(5, '0');
  return `${mins}:${secs}`;
}

export const Oscilloscope = memo(function Oscilloscope({
  analyser,
  isPlaying,
  activeEvent,
  activeIndex,
  totalEvents,
  currentTimeMs,
  totalDurationMs,
  muteSubAudible,
}: OscilloscopeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 0, h: 0, dpr: 1 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateSize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = Math.floor(rect.width * dpr);
      const h = Math.floor(rect.height * dpr);
      if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
        canvas.width = w;
        canvas.height = h;
      }
      sizeRef.current = { w: canvas.width, h: canvas.height, dpr };
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(canvas);

    let rafId = 0;
    const dataArray = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;

    const draw = () => {
      const { w, h, dpr } = sizeRef.current;
      if (w === 0 || h === 0) {
        if (isPlaying) rafId = requestAnimationFrame(draw);
        return;
      }

      ctx.clearRect(0, 0, w, h);

      // Background grid
      ctx.strokeStyle = 'rgba(35, 41, 54, 0.7)';
      ctx.lineWidth = 1;
      const cols = 8;
      const rows = 4;
      ctx.beginPath();
      for (let i = 1; i < cols; i++) {
        const x = Math.round((w / cols) * i) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let j = 1; j < rows; j++) {
        const y = Math.round((h / rows) * j) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Center zero-crossing line
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.15)';
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Waveform trace
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = isPlaying ? '#38BDF8' : '#475569';
      ctx.shadowColor = isPlaying ? 'rgba(56, 189, 248, 0.5)' : 'transparent';
      ctx.shadowBlur = isPlaying ? 8 * dpr : 0;
      ctx.beginPath();

      if (analyser && dataArray && isPlaying) {
        analyser.getByteTimeDomainData(dataArray);
        const sliceWidth = w / dataArray.length;
        let x = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const v = dataArray[i] / 128.0;
          const y = (v * h) / 2;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          x += sliceWidth;
        }
      } else {
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
      }

      ctx.stroke();
      ctx.shadowBlur = 0;

      if (isPlaying) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [analyser, isPlaying]);

  const isMutedRest = activeEvent ? activeEvent.isRest && muteSubAudible : false;
  const freqDisplay = activeEvent
    ? isMutedRest || activeEvent.frequency === 0
      ? 'REST'
      : `${Number(activeEvent.frequency.toFixed(2))} Hz`
    : '--- Hz';

  const noteDisplay = activeEvent?.note
    ? `${activeEvent.note.full}${activeEvent.note.cents === 0 ? '' : ` ${activeEvent.note.cents > 0 ? '+' : ''}${activeEvent.note.cents}c`}`
    : activeEvent?.isRest
      ? 'SILENCE'
      : '--';

  return (
    <div className="grid grid-cols-1 md:grid-cols-[1fr_280px] gap-3 bg-[#11141A] border border-[#232936] rounded-lg p-3">
      <div className="relative h-24 bg-[#0A0C0F] border border-[#232936] rounded overflow-hidden">
        <canvas ref={canvasRef} className="w-full h-full block" />
        <div className="absolute top-1.5 left-2.5 flex items-center gap-2 pointer-events-none">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isPlaying ? 'bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]' : 'bg-[#475569]'
            }`}
          />
          <span className="font-mono text-[10px] tracking-wider text-[#7C8798] uppercase">
            Scope
          </span>
        </div>
        <div className="absolute bottom-1.5 right-2.5 font-mono text-[11px] text-[#7C8798] pointer-events-none">
          {formatMs(currentTimeMs)} / {formatMs(totalDurationMs)}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 bg-[#0A0C0F] border border-[#232936] rounded p-2.5">
        <div>
          <div className="text-[10px] font-mono text-[#7C8798] uppercase tracking-wider">
            Frequency
          </div>
          <div className="font-mono text-base font-semibold text-[#F59E0B] tabular-nums truncate">
            {freqDisplay}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-mono text-[#7C8798] uppercase tracking-wider">
            Pitch
          </div>
          <div className="font-mono text-base font-semibold text-[#38BDF8] tabular-nums truncate">
            {noteDisplay}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-mono text-[#7C8798] uppercase tracking-wider">
            Duration
          </div>
          <div className="font-mono text-xs text-[#F1F5F9] tabular-nums">
            {activeEvent ? `${activeEvent.durationMs} ms` : '-- ms'}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-mono text-[#7C8798] uppercase tracking-wider">
            Event
          </div>
          <div className="font-mono text-xs text-[#F1F5F9] tabular-nums">
            {activeIndex >= 0 ? `#${activeIndex + 1} / ${totalEvents}` : `-- / ${totalEvents}`}
          </div>
        </div>
      </div>
    </div>
  );
});
