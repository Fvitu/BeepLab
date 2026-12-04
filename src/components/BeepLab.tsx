'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Square,
  Terminal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { parseBeepScript } from '@/lib/beep-parser';
import { SCRIPT_PRESETS } from '@/lib/presets';
import {
  BeepAudioEngine,
  renderEventsToWav,
  type WaveformType,
} from '@/lib/audio-engine';
import {
  deleteEventInScript,
  duplicateEventInScript,
  updateEventInScript,
  type EventEditPatch,
} from '@/lib/script-sync';
import { ScriptEditor } from './ScriptEditor';
import { Oscilloscope } from './Oscilloscope';
import { PianoRoll } from './PianoRoll';
import { EventInspector } from './EventInspector';

const WAVEFORMS: { value: WaveformType; label: string }[] = [
  { value: 'square', label: 'Square (PC)' },
  { value: 'sawtooth', label: 'Sawtooth' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'sine', label: 'Sine' },
];

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

export function BeepLab() {
  const [script, setScript] = useState<string>(SCRIPT_PRESETS[0].script);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(SCRIPT_PRESETS[0].id);

  // Audio & Transport State
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [activeEventIndex, setActiveEventIndex] = useState(-1);

  const [waveform, setWaveform] = useState<WaveformType>('square');
  const [volume, setVolume] = useState(0.35);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [speakerFilter, setSpeakerFilter] = useState(true);
  const [muteSubAudible, setMuteSubAudible] = useState(true);
  const [loop, setLoop] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const engineRef = useRef<BeepAudioEngine | null>(null);
  const workbenchRef = useRef<HTMLElement | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [leftPanePct, setLeftPanePct] = useState(44);
  const [isResizing, setIsResizing] = useState(false);

  useEffect(() => {
    if (!isResizing) return;

    const handlePointerMove = (e: PointerEvent) => {
      const el = workbenchRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const nextPct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPanePct(Math.max(22, Math.min(75, nextPct)));
    };

    const handlePointerUp = () => {
      setIsResizing(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isResizing]);

  const parsed = useMemo(() => parseBeepScript(script), [script]);

  // Initialize audio engine once
  useEffect(() => {
    const engine = new BeepAudioEngine((state) => {
      setIsPlaying(state.isPlaying);
      setCurrentTimeMs(state.currentTimeMs);
      setActiveEventIndex(state.activeEventIndex);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync parsed events to engine
  useEffect(() => {
    engineRef.current?.setEvents(parsed.events, parsed.totalDurationMs);
  }, [parsed.events, parsed.totalDurationMs]);

  // Sync audio options
  useEffect(() => {
    engineRef.current?.updateOptions({
      waveform,
      volume: isMuted ? 0 : volume,
      playbackRate,
      speakerFilter,
      muteSubAudible,
      loop,
    });
  }, [waveform, volume, isMuted, playbackRate, speakerFilter, muteSubAudible, loop]);

  const handlePlayPause = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isPlaying) {
      engine.pause();
    } else {
      engine.play();
      setAnalyser(engine.getAnalyser());
    }
  }, [isPlaying]);

  const handleStop = useCallback(() => {
    engineRef.current?.stop();
  }, []);

  const handleStep = useCallback(
    (delta: number) => {
      const engine = engineRef.current;
      if (!engine || parsed.events.length === 0) return;
      const nextIdx = Math.max(
        0,
        Math.min(parsed.events.length - 1, activeEventIndex + delta)
      );
      engine.seekToEvent(nextIdx, true);
      setAnalyser(engine.getAnalyser());
    },
    [activeEventIndex, parsed.events.length]
  );

  const handleSelectEvent = useCallback((index: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.seekToEvent(index, true);
    setAnalyser(engine.getAnalyser());
  }, []);

  const handleUpdateEvent = useCallback(
    (index: number, patch: EventEditPatch, audition = false) => {
      const nextScript = updateEventInScript(script, parsed.events, index, patch);
      if (nextScript === script) return;
      setScript(nextScript);
      setSelectedPresetId('custom');
      setActiveEventIndex(index);

      if (audition) {
        const nextParsed = parseBeepScript(nextScript);
        const ev = nextParsed.events[index];
        if (ev) {
          engineRef.current?.auditionEvent(ev);
          setAnalyser(engineRef.current?.getAnalyser() ?? null);
        }
      }
    },
    [script, parsed.events]
  );

  const handleDuplicateEvent = useCallback(
    (index: number) => {
      const nextScript = duplicateEventInScript(script, parsed.events, index);
      setScript(nextScript);
      setSelectedPresetId('custom');
      setActiveEventIndex(index + 1);
    },
    [script, parsed.events]
  );

  const handleDeleteEvent = useCallback(
    (index: number) => {
      const nextScript = deleteEventInScript(script, parsed.events, index);
      setScript(nextScript);
      setSelectedPresetId('custom');
      setActiveEventIndex((prev) => Math.max(0, Math.min(prev, parsed.events.length - 2)));
    },
    [script, parsed.events]
  );

  const handleSeekTime = useCallback((ms: number) => {
    engineRef.current?.seekToTime(ms);
  }, []);

  const handlePresetChange = (id: string) => {
    setSelectedPresetId(id);
    const preset = SCRIPT_PRESETS.find((p) => p.id === id);
    if (preset) {
      engineRef.current?.stop();
      setScript(preset.script);
    }
  };

  const handleExportWav = async () => {
    if (parsed.events.length === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const blob = await renderEventsToWav(parsed.events, parsed.totalDurationMs, {
        waveform,
        volume: isMuted ? 0 : volume,
        playbackRate,
        speakerFilter,
        muteSubAudible,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selectedPresetId || 'beeplab-export'}.wav`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  // Global keyboard shortcuts (when not focused inside textarea/input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handlePlayPause();
        return;
      }
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handlePlayPause();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleStep(1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleStep(-1);
      } else if (e.code === 'Escape') {
        e.preventDefault();
        handleStop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePlayPause, handleStep, handleStop]);

  const handleScriptChange = useCallback((next: string) => {
    setScript(next);
    setSelectedPresetId('custom');
  }, []);

  const activeEvent = activeEventIndex >= 0 ? parsed.events[activeEventIndex] ?? null : null;

  return (
    <div className="flex flex-col h-screen bg-[#0A0C0F] text-[#F1F5F9] overflow-hidden">
      {/* Top Workbench Header & Transport */}
      <header className="shrink-0 border-b border-[#232936] bg-[#11141A] px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand + Preset Picker */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded bg-[#38BDF8]/15 border border-[#38BDF8]/40 flex items-center justify-center text-[#38BDF8]">
                <Terminal className="w-4 h-4" />
              </div>
              <div>
                <h1 className="text-sm font-semibold tracking-tight leading-none">
                  BEEP<span className="text-[#38BDF8]">{'//'}</span>LAB
                </h1>
                <p className="text-[10px] font-mono text-[#7C8798] mt-0.5">
                  PC-Speaker Script Debugger
                </p>
              </div>
            </div>

            <div className="h-6 w-px bg-[#232936] hidden sm:block" />

            <select
              value={selectedPresetId}
              onChange={(e) => handlePresetChange(e.target.value)}
              aria-label="Script preset"
              className="bg-[#0A0C0F] border border-[#232936] rounded px-2.5 py-1.5 font-mono text-xs text-[#E2E8F0] focus:outline-none focus:border-[#38BDF8]"
            >
              {SCRIPT_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  Preset: {p.name}
                </option>
              ))}
              <option value="custom" disabled>
                Custom Script
              </option>
            </select>
          </div>

          {/* Transport Controls */}
          <div className="flex items-center gap-1.5 bg-[#0A0C0F] border border-[#232936] rounded-md p-1">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              disabled={parsed.events.length === 0}
              className="p-1.5 rounded text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1E2430] disabled:opacity-35 transition-colors"
              title="Step Back (Left Arrow)"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handlePlayPause}
              disabled={parsed.events.length === 0}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-mono text-xs font-medium transition-colors disabled:opacity-35 ${
                isPlaying
                  ? 'bg-[#F59E0B] text-[#0A0C0F] hover:bg-[#FBBF24]'
                  : 'bg-[#38BDF8] text-[#0A0C0F] hover:bg-[#7DD3FC]'
              }`}
              title="Play / Pause (Space or Cmd+Enter)"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={handleStop}
              disabled={!isPlaying && currentTimeMs === 0}
              className="p-1.5 rounded text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1E2430] disabled:opacity-35 transition-colors"
              title="Stop (Esc)"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => handleStep(1)}
              disabled={parsed.events.length === 0}
              className="p-1.5 rounded text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1E2430] disabled:opacity-35 transition-colors"
              title="Step Forward (Right Arrow)"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <div className="h-4 w-px bg-[#232936] mx-0.5" />

            <button
              type="button"
              onClick={() => setLoop((v) => !v)}
              className={`p-1.5 rounded transition-colors ${
                loop
                  ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                  : 'text-[#64748B] hover:text-[#94A3B8] hover:bg-[#1E2430]'
              }`}
              title="Loop playback"
            >
              <Repeat className="w-4 h-4" />
            </button>
          </div>

          {/* Synth & Export Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={waveform}
              onChange={(e) => setWaveform(e.target.value as WaveformType)}
              aria-label="Waveform"
              className="bg-[#0A0C0F] border border-[#232936] rounded px-2 py-1.5 font-mono text-xs text-[#E2E8F0] focus:outline-none focus:border-[#38BDF8]"
            >
              {WAVEFORMS.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </select>

            <select
              value={playbackRate}
              onChange={(e) => setPlaybackRate(Number(e.target.value))}
              aria-label="Playback speed"
              className="bg-[#0A0C0F] border border-[#232936] rounded px-2 py-1.5 font-mono text-xs text-[#E2E8F0] focus:outline-none focus:border-[#38BDF8]"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSpeakerFilter((v) => !v)}
              className={`px-2 py-1.5 rounded border font-mono text-[11px] transition-colors ${
                speakerFilter
                  ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]'
                  : 'border-[#232936] bg-[#0A0C0F] text-[#7C8798]'
              }`}
              title="Simulate PC speaker cabinet bandwidth (120Hz–4.2kHz)"
            >
              Cab Filter
            </button>

            <button
              type="button"
              onClick={() => setMuteSubAudible((v) => !v)}
              className={`px-2 py-1.5 rounded border font-mono text-[11px] transition-colors ${
                muteSubAudible
                  ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]'
                  : 'border-[#232936] bg-[#0A0C0F] text-[#7C8798]'
              }`}
              title="Treat frequencies <= 15Hz (like -f 1) as silent rests"
            >
              Mute &le;15Hz
            </button>

            {/* Volume */}
            <div className="flex items-center gap-1.5 bg-[#0A0C0F] border border-[#232936] rounded px-2 py-1">
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="text-[#94A3B8] hover:text-[#F1F5F9]"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  setIsMuted(false);
                  setVolume(Number(e.target.value));
                }}
                aria-label="Master volume"
                className="w-16 accent-[#38BDF8] cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={handleExportWav}
              disabled={parsed.events.length === 0 || isExporting}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#232936] bg-[#181C24] hover:bg-[#1E2430] text-[#E2E8F0] font-mono text-xs disabled:opacity-40 transition-colors"
              title="Render and download as 16-bit WAV"
            >
              <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>{isExporting ? 'Exporting...' : 'WAV'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Workbench */}
      <main
        ref={workbenchRef}
        style={{ '--left-pane': `${leftPanePct}%` } as React.CSSProperties}
        className={`flex-1 min-h-0 flex flex-col lg:flex-row gap-3 lg:gap-0 p-3 overflow-hidden ${
          isResizing ? 'select-none cursor-col-resize' : ''
        }`}
      >
        {/* Left: Script Editor */}
        <div className="min-h-0 h-1/2 lg:h-full w-full lg:w-[var(--left-pane)] lg:shrink-0 flex flex-col">
          <ScriptEditor
            value={script}
            onChange={handleScriptChange}
            activeLine={activeEvent?.sourceLine ?? null}
            diagnostics={parsed.diagnostics}
            stats={parsed.stats}
          />
        </div>

        {/* Resizer Handle (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize editor and inspector panels"
          aria-valuenow={Math.round(leftPanePct)}
          aria-valuemin={22}
          aria-valuemax={75}
          onPointerDown={(e) => {
            e.preventDefault();
            setIsResizing(true);
          }}
          onDoubleClick={() => setLeftPanePct(44)}
          title="Drag to resize panels (double-click to reset)"
          className="hidden lg:flex w-3 shrink-0 cursor-col-resize items-center justify-center group"
        >
          <div
            className={`w-1 h-12 rounded-full transition-colors ${
              isResizing
                ? 'bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.6)]'
                : 'bg-[#232936] group-hover:bg-[#38BDF8]/70'
            }`}
          />
        </div>

        {/* Right: Oscilloscope + Piano Roll + Event Inspector */}
        <div className="min-h-0 flex-1 min-w-0 flex flex-col gap-3">
          <Oscilloscope
            analyser={analyser}
            isPlaying={isPlaying}
            activeEvent={activeEvent}
            activeIndex={activeEventIndex}
            totalEvents={parsed.events.length}
            currentTimeMs={currentTimeMs}
            totalDurationMs={parsed.totalDurationMs}
            muteSubAudible={muteSubAudible}
          />

          <PianoRoll
            events={parsed.events}
            totalDurationMs={parsed.totalDurationMs}
            currentTimeMs={currentTimeMs}
            activeEventIndex={activeEventIndex}
            onSeekTime={handleSeekTime}
            onSelectEvent={handleSelectEvent}
          />

          <EventInspector
            events={parsed.events}
            activeEventIndex={activeEventIndex}
            onSelectEvent={handleSelectEvent}
            onUpdateEvent={handleUpdateEvent}
            onDuplicateEvent={handleDuplicateEvent}
            onDeleteEvent={handleDeleteEvent}
          />
        </div>
      </main>
    </div>
  );
}
