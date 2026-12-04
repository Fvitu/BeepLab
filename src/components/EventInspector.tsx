'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { CopyPlus, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { BeepEvent } from '@/lib/beep-parser';
import { COMMON_NOTE_OPTIONS, type EventEditPatch } from '@/lib/script-sync';

interface EventInspectorProps {
  events: BeepEvent[];
  activeEventIndex: number;
  onSelectEvent: (index: number) => void;
  onUpdateEvent: (index: number, patch: EventEditPatch, audition?: boolean) => void;
  onDuplicateEvent: (index: number) => void;
  onDeleteEvent: (index: number) => void;
}

type FilterMode = 'all' | 'tones' | 'rests';

export const EventInspector = memo(function EventInspector({
  events,
  activeEventIndex,
  onSelectEvent,
  onUpdateEvent,
  onDuplicateEvent,
  onDeleteEvent,
}: EventInspectorProps) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [autoFollow, setAutoFollow] = useState(true);
  const activeRowRef = useRef<HTMLTableRowElement | null>(null);

  const selectedEvent =
    activeEventIndex >= 0 ? events[activeEventIndex] ?? null : events[0] ?? null;
  const selectedIndex = selectedEvent ? selectedEvent.index : -1;

  const filteredEvents = useMemo(
    () =>
      events.filter((ev) => {
        if (filter === 'tones') return !ev.isRest;
        if (filter === 'rests') return ev.isRest;
        return true;
      }),
    [events, filter]
  );

  useEffect(() => {
    if (autoFollow && activeEventIndex >= 0 && activeRowRef.current) {
      activeRowRef.current.scrollIntoView({
        block: 'nearest',
        behavior: 'auto',
      });
    }
  }, [activeEventIndex, autoFollow]);

  const shiftSemitone = (semitones: number) => {
    if (!selectedEvent || selectedIndex < 0) return;
    const baseFreq = selectedEvent.isRest ? 440 : selectedEvent.frequency;
    const nextFreq = Number(
      Math.max(20, Math.min(20000, baseFreq * Math.pow(2, semitones / 12))).toFixed(2)
    );
    onUpdateEvent(selectedIndex, { frequency: nextFreq }, true);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[#11141A] border border-[#232936] rounded-lg overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-[#232936] bg-[#141820]">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] font-medium text-[#94A3B8] uppercase tracking-wider">
            Event Debugger &amp; Editor
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#1E2430] text-[#7C8798]">
            {filteredEvents.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[#0A0C0F] border border-[#232936] rounded p-0.5 font-mono text-[10px]">
            {(['all', 'tones', 'rests'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilter(mode)}
                className={`px-2 py-0.5 rounded capitalize transition-colors ${
                  filter === mode
                    ? 'bg-[#1E2430] text-[#F1F5F9]'
                    : 'text-[#64748B] hover:text-[#94A3B8]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAutoFollow((v) => !v)}
            className={`px-2 py-0.5 rounded border font-mono text-[10px] transition-colors ${
              autoFollow
                ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]'
                : 'border-[#232936] bg-[#0A0C0F] text-[#64748B] hover:text-[#94A3B8]'
            }`}
          >
            Follow
          </button>
        </div>
      </div>

      {/* Selected Event Live Editor Bar */}
      {selectedEvent && (
        <div className="px-3 py-2 border-b border-[#232936] bg-[#0E1218] flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[11px] font-semibold text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/30 px-1.5 py-0.5 rounded">
              #{selectedEvent.index + 1}
            </span>
            {selectedEvent.sourceRef.kind === 'dynamic' && (
              <span
                className="font-mono text-[10px] text-[#7C8798]"
                title="Editing a loop-generated note converts the loop into editable beep commands"
              >
                (loop)
              </span>
            )}
          </div>

          {/* Frequency + Semitone + Note Picker */}
          <div className="flex items-center gap-1">
            <label className="font-mono text-[10px] text-[#7C8798] uppercase">Hz</label>
            <input
              type="number"
              min={1}
              max={20000}
              step="any"
              value={selectedEvent.isRest ? 1 : Number(selectedEvent.frequency.toFixed(3))}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val >= 0) {
                  onUpdateEvent(selectedIndex, { frequency: val }, false);
                }
              }}
              className="w-20 bg-[#0A0C0F] border border-[#232936] focus:border-[#38BDF8] rounded px-1.5 py-0.5 font-mono text-xs text-[#F1F5F9] focus:outline-none tabular-nums"
            />
            <button
              type="button"
              onClick={() => shiftSemitone(-1)}
              className="px-1.5 py-0.5 rounded bg-[#181C24] hover:bg-[#232936] font-mono text-[10px] text-[#94A3B8] hover:text-[#F1F5F9]"
              title="Down 1 semitone"
            >
              -1st
            </button>
            <button
              type="button"
              onClick={() => shiftSemitone(1)}
              className="px-1.5 py-0.5 rounded bg-[#181C24] hover:bg-[#232936] font-mono text-[10px] text-[#94A3B8] hover:text-[#F1F5F9]"
              title="Up 1 semitone"
            >
              +1st
            </button>
            <select
              value={selectedEvent.isRest ? 'REST' : selectedEvent.note?.full ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'REST') {
                  onUpdateEvent(selectedIndex, { frequency: 1 }, false);
                  return;
                }
                const found = COMMON_NOTE_OPTIONS.find((n) => n.label === val);
                if (found) {
                  onUpdateEvent(selectedIndex, { frequency: found.freq }, true);
                }
              }}
              aria-label="Musical note"
              className="bg-[#0A0C0F] border border-[#232936] focus:border-[#38BDF8] rounded px-1.5 py-0.5 font-mono text-xs text-[#38BDF8] focus:outline-none"
            >
              <option value="REST">REST</option>
              {!selectedEvent.isRest &&
                selectedEvent.note &&
                !COMMON_NOTE_OPTIONS.some((n) => n.label === selectedEvent.note?.full) && (
                  <option value={selectedEvent.note.full}>{selectedEvent.note.full}</option>
                )}
              {COMMON_NOTE_OPTIONS.map((opt) => (
                <option key={opt.label} value={opt.label}>
                  {opt.label} ({Math.round(opt.freq)}Hz)
                </option>
              ))}
            </select>
          </div>

          {/* Length (ms) */}
          <div className="flex items-center gap-1">
            <label className="font-mono text-[10px] text-[#7C8798] uppercase">Len</label>
            <input
              type="number"
              min={1}
              max={60000}
              step={10}
              value={selectedEvent.durationMs}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val >= 1) {
                  onUpdateEvent(selectedIndex, { durationMs: val }, false);
                }
              }}
              className="w-16 bg-[#0A0C0F] border border-[#232936] focus:border-[#38BDF8] rounded px-1.5 py-0.5 font-mono text-xs text-[#F1F5F9] focus:outline-none tabular-nums"
            />
            <span className="font-mono text-[10px] text-[#64748B]">ms</span>
          </div>

          {/* Delay (ms) */}
          <div className="flex items-center gap-1">
            <label className="font-mono text-[10px] text-[#7C8798] uppercase">Delay</label>
            <input
              type="number"
              min={0}
              max={60000}
              step={10}
              value={selectedEvent.delayAfterMs}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val >= 0) {
                  onUpdateEvent(selectedIndex, { delayAfterMs: val }, false);
                }
              }}
              className="w-14 bg-[#0A0C0F] border border-[#232936] focus:border-[#38BDF8] rounded px-1.5 py-0.5 font-mono text-xs text-[#F1F5F9] focus:outline-none tabular-nums"
            />
            <span className="font-mono text-[10px] text-[#64748B]">ms</span>
          </div>

          {/* Actions: Rest toggle, Duplicate, Delete */}
          <div className="flex items-center gap-1 ml-auto">
            <button
              type="button"
              onClick={() =>
                onUpdateEvent(
                  selectedIndex,
                  { frequency: selectedEvent.isRest ? 440 : 1 },
                  !selectedEvent.isRest ? false : true
                )
              }
              className={`flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[10px] transition-colors ${
                selectedEvent.isRest
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-[#232936] bg-[#181C24] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
              title={selectedEvent.isRest ? 'Convert rest to 440Hz tone' : 'Convert tone to silent rest'}
            >
              {selectedEvent.isRest ? (
                <>
                  <VolumeX className="w-3 h-3" />
                  <span>Rest</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3 h-3" />
                  <span>Tone</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onDuplicateEvent(selectedIndex)}
              className="p-1 rounded border border-[#232936] bg-[#181C24] hover:bg-[#232936] text-[#94A3B8] hover:text-[#38BDF8] transition-colors"
              title="Duplicate note after this one"
            >
              <CopyPlus className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onDeleteEvent(selectedIndex)}
              className="p-1 rounded border border-[#232936] bg-[#181C24] hover:bg-[#232936] text-[#94A3B8] hover:text-rose-400 transition-colors"
              title="Delete note"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="flex-1 overflow-auto bg-[#0A0C0F]">
        {filteredEvents.length === 0 ? (
          <div className="flex items-center justify-center h-full p-6 font-mono text-xs text-[#64748B]">
            No events to inspect. Paste a beep script or pick a preset above.
          </div>
        ) : (
          <table className="w-full text-left border-collapse font-mono text-[11.5px]">
            <thead className="sticky top-0 bg-[#141820] text-[#7C8798] border-b border-[#232936] z-10">
              <tr>
                <th className="py-1.5 px-2.5 font-medium w-12">#</th>
                <th className="py-1.5 px-2.5 font-medium">Start</th>
                <th className="py-1.5 px-2.5 font-medium">Freq</th>
                <th className="py-1.5 px-2.5 font-medium">Note</th>
                <th className="py-1.5 px-2.5 font-medium">Len</th>
                <th className="py-1.5 px-2.5 font-medium">Delay</th>
                <th className="py-1.5 px-2.5 font-medium text-right">Line</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171B24]">
              {filteredEvents.map((ev) => {
                const isActive = ev.index === selectedIndex;
                return (
                  <tr
                    key={ev.index}
                    ref={ev.index === activeEventIndex ? activeRowRef : undefined}
                    onClick={() => onSelectEvent(ev.index)}
                    className={`cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#38BDF8]/15 text-[#F1F5F9]'
                        : ev.isRest
                          ? 'text-[#64748B] hover:bg-[#141820]'
                          : 'text-[#CBD5E1] hover:bg-[#141820]'
                    }`}
                  >
                    <td className="py-1 px-2.5 tabular-nums text-[#64748B]">
                      {ev.index + 1}
                    </td>
                    <td className="py-1 px-2.5 tabular-nums">
                      {(ev.startMs / 1000).toFixed(2)}s
                    </td>
                    <td
                      className={`py-1 px-2.5 tabular-nums font-medium ${
                        isActive
                          ? 'text-[#F59E0B]'
                          : ev.isRest
                            ? 'text-[#475569]'
                            : 'text-[#38BDF8]'
                      }`}
                    >
                      {ev.isRest ? 'REST' : `${Number(ev.frequency.toFixed(2))} Hz`}
                    </td>
                    <td className="py-1 px-2.5 tabular-nums">
                      {ev.note ? ev.note.full : '—'}
                    </td>
                    <td className="py-1 px-2.5 tabular-nums">{ev.durationMs}ms</td>
                    <td className="py-1 px-2.5 tabular-nums text-[#64748B]">
                      {ev.delayAfterMs > 0 ? `${ev.delayAfterMs}ms` : '—'}
                    </td>
                    <td className="py-1 px-2.5 tabular-nums text-right text-[#64748B]">
                      L{ev.sourceLine}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
});
