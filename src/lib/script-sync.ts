import type { BeepEvent } from './beep-parser';

export interface EventEditPatch {
  frequency?: number;
  durationMs?: number;
  delayAfterMs?: number;
}

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  D: 2,
  'D#': 3,
  E: 4,
  F: 5,
  'F#': 6,
  G: 7,
  'G#': 8,
  A: 9,
  'A#': 10,
  B: 11,
};

/**
 * Converts a note name like "A4" or "C#5" into Hz (A4 = 440Hz).
 */
export function noteToFreq(noteStr: string): number | null {
  const m = noteStr.match(/^([A-G]#?)(-?\d)$/);
  if (!m) return null;
  const semitone = NOTE_SEMITONES[m[1]];
  const octave = Number(m[2]);
  if (semitone === undefined || !Number.isFinite(octave)) return null;
  const midi = (octave + 1) * 12 + semitone;
  return Number((440 * Math.pow(2, (midi - 69) / 12)).toFixed(3));
}

export const COMMON_NOTE_OPTIONS: { label: string; freq: number }[] = (() => {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const list: { label: string; freq: number }[] = [];
  for (let oct = 2; oct <= 6; oct++) {
    for (const n of names) {
      const label = `${n}${oct}`;
      const freq = noteToFreq(label);
      if (freq !== null) {
        list.push({ label, freq });
      }
    }
  }
  return list;
})();

interface SegmentSpan {
  /** Start of this segment's flags (after `-n ` if not first) */
  start: number;
  /** End of this segment's flags */
  end: number;
  /** Start of the `-n` separator before this segment, if any */
  sepStart?: number;
  /** End of the `-n` separator after this segment, if any */
  nextSepEnd?: number;
}

interface CommandSpan {
  cmdStart: number;
  cmdEnd: number;
  segments: SegmentSpan[];
}

/**
 * Finds all static top-level `beep` command spans and their `-n` segments in raw script text.
 */
function findStaticBeepCommands(script: string): CommandSpan[] {
  const commands: CommandSpan[] = [];
  const len = script.length;
  let i = 0;

  while (i < len) {
    // Skip leading whitespace
    while (i < len && /[ \t\r\n]/.test(script[i])) i++;
    if (i >= len) break;

    // Skip comments
    if (script[i] === '#') {
      while (i < len && script[i] !== '\n') i++;
      continue;
    }

    // Read one logical statement (supporting backslash-newline continuations and `;`)
    const stmtStart = i;
    let inSingle = false;
    let inDouble = false;
    while (i < len) {
      const ch = script[i];
      if (ch === '\\' && !inSingle && i + 1 < len) {
        i += 2;
        continue;
      }
      if (ch === "'" && !inDouble) {
        inSingle = !inSingle;
        i++;
        continue;
      }
      if (ch === '"' && !inSingle) {
        inDouble = !inDouble;
        i++;
        continue;
      }
      if (!inSingle && !inDouble && (ch === '\n' || ch === ';')) {
        break;
      }
      if (!inSingle && !inDouble && ch === '#' && (i === stmtStart || /\s/.test(script[i - 1]))) {
        while (i < len && script[i] !== '\n') i++;
        break;
      }
      i++;
    }
    const stmtEnd = i;
    if (i < len && (script[i] === '\n' || script[i] === ';')) i++;

    const rawStmt = script.slice(stmtStart, stmtEnd);
    const trimmed = rawStmt.trim();
    if (!trimmed || trimmed.includes('$')) continue;

    // Check if it's a beep command or raw flags
    const firstWordMatch = rawStmt.match(/^\s*((?:\S*\/)?beep|-\S+)/);
    if (!firstWordMatch) continue;

    const firstWord = firstWordMatch[1];
    const isBeepKeyword = firstWord === 'beep' || firstWord.endsWith('/beep');
    const isRawFlags = firstWord.startsWith('-');
    if (!isBeepKeyword && !isRawFlags) continue;

    // Tokenize arguments with exact offsets inside `script`
    let scanPos = stmtStart + rawStmt.indexOf(firstWord);
    if (isBeepKeyword) {
      scanPos += firstWord.length;
    }

    const argTokens: { text: string; start: number; end: number }[] = [];
    while (scanPos < stmtEnd) {
      // Skip whitespace and backslash-newline
      while (scanPos < stmtEnd) {
        if (script[scanPos] === '\\' && script[scanPos + 1] === '\n') {
          scanPos += 2;
          continue;
        }
        if (/\s/.test(script[scanPos])) {
          scanPos++;
          continue;
        }
        break;
      }
      if (scanPos >= stmtEnd) break;

      const tokStart = scanPos;
      while (scanPos < stmtEnd && !/\s/.test(script[scanPos])) {
        if (script[scanPos] === '\\' && script[scanPos + 1] === '\n') break;
        scanPos++;
      }
      const tokEnd = scanPos;
      if (tokEnd > tokStart) {
        argTokens.push({ text: script.slice(tokStart, tokEnd), start: tokStart, end: tokEnd });
      }
    }

    // Group argTokens into `-n` / `--new` segments
    const segments: SegmentSpan[] = [];
    let segStart: number | null = null;
    let segEnd: number | null = null;
    let pendingSepStart: number | undefined;

    for (const tok of argTokens) {
      if (tok.text === '-n' || tok.text === '--new') {
        if (segStart !== null && segEnd !== null) {
          segments.push({
            start: segStart,
            end: segEnd,
            sepStart: pendingSepStart,
          });
        } else if (segments.length === 0) {
          // Leading -n before any flags
          segments.push({
            start: tok.start,
            end: tok.start,
            sepStart: pendingSepStart,
          });
        }
        pendingSepStart = tok.start;
        segStart = null;
        segEnd = null;
      } else {
        if (segStart === null) segStart = tok.start;
        segEnd = tok.end;
      }
    }

    if (segStart !== null && segEnd !== null) {
      segments.push({
        start: segStart,
        end: segEnd,
        sepStart: pendingSepStart,
      });
    } else if (argTokens.length === 0) {
      segments.push({ start: stmtEnd, end: stmtEnd });
    }

    // Link nextSepEnd for clean deletion of first segment
    for (let s = 0; s < segments.length - 1; s++) {
      if (segments[s + 1].sepStart !== undefined) {
        segments[s].nextSepEnd = segments[s + 1].start;
      }
    }

    commands.push({
      cmdStart: stmtStart,
      cmdEnd: stmtEnd,
      segments,
    });
  }

  return commands;
}

function formatSegmentFlags(
  freq: number,
  durationMs: number,
  delayAfterMs: number,
  compact = false
): string {
  const fVal = freq <= 0 ? 1 : Number(freq.toFixed(3));
  const lVal = Math.max(1, Math.round(durationMs));
  const dVal = Math.max(0, Math.round(delayAfterMs));

  const fPart = compact ? `-f${fVal}` : `-f ${fVal}`;
  const lPart = compact ? `-l${lVal}` : `-l ${lVal}`;
  const dPart = dVal > 0 ? (compact ? ` -D${dVal}` : ` -D ${dVal}`) : '';

  return `${fPart} ${lPart}${dPart}`;
}

/**
 * Converts any list of BeepEvents into a clean, editable `#!/bin/sh` beep script.
 */
export function materializeEventsToScript(events: BeepEvent[]): string {
  if (events.length === 0) return '#!/bin/sh\n';
  const lines: string[] = ['#!/bin/sh'];
  const chunkSize = 6;

  for (let i = 0; i < events.length; i += chunkSize) {
    const chunk = events.slice(i, i + chunkSize);
    const segs = chunk.map((ev) =>
      formatSegmentFlags(ev.isRest ? 1 : ev.frequency, ev.durationMs, ev.delayAfterMs)
    );
    lines.push(`beep ${segs.join(' -n ')}`);
  }

  return lines.join('\n');
}

/**
 * Updates a single event in the script, preserving comments and formatting for static `beep` scripts.
 * Falls back to materializing dynamic/loop scripts when edited.
 */
export function updateEventInScript(
  script: string,
  events: BeepEvent[],
  eventIndex: number,
  patch: EventEditPatch
): string {
  const target = events[eventIndex];
  if (!target) return script;

  const nextFreq = patch.frequency !== undefined ? patch.frequency : target.frequency;
  const nextDur = patch.durationMs !== undefined ? patch.durationMs : target.durationMs;
  const nextDelay = patch.delayAfterMs !== undefined ? patch.delayAfterMs : target.delayAfterMs;

  if (target.sourceRef.kind === 'beep' && !target.sourceRef.isRepeated) {
    const cmds = findStaticBeepCommands(script);
    const cmd = cmds[target.sourceRef.commandIndex ?? -1];
    const seg = cmd?.segments[target.sourceRef.segmentIndex ?? -1];
    if (seg) {
      const original = script.slice(seg.start, seg.end);
      const isCompact = /-f\d/.test(original) || /-l\d/.test(original);
      const replacement = formatSegmentFlags(nextFreq, nextDur, nextDelay, isCompact);
      return script.slice(0, seg.start) + replacement + script.slice(seg.end);
    }
  }

  if (target.sourceRef.kind === 'sleep') {
    const lines = script.split('\n');
    const lineIdx = target.sourceRef.line - 1;
    if (lines[lineIdx] !== undefined) {
      const secs = Number((Math.max(10, nextDur) / 1000).toFixed(3));
      lines[lineIdx] = lines[lineIdx].replace(/sleep\s+[\d.]+/, `sleep ${secs}`);
      return lines.join('\n');
    }
  }

  // Fallback for dynamic/loop scripts: materialize and apply edit
  const updatedEvents = events.map((ev, idx) =>
    idx === eventIndex
      ? {
          ...ev,
          frequency: nextFreq,
          isRest: nextFreq <= 15,
          durationMs: nextDur,
          delayAfterMs: nextDelay,
        }
      : ev
  );
  return materializeEventsToScript(updatedEvents);
}

/**
 * Deletes an event from the script.
 */
export function deleteEventInScript(
  script: string,
  events: BeepEvent[],
  eventIndex: number
): string {
  const target = events[eventIndex];
  if (!target) return script;

  if (target.sourceRef.kind === 'beep' && !target.sourceRef.isRepeated) {
    const cmds = findStaticBeepCommands(script);
    const cmd = cmds[target.sourceRef.commandIndex ?? -1];
    const segIdx = target.sourceRef.segmentIndex ?? -1;
    const seg = cmd?.segments[segIdx];
    if (cmd && seg) {
      if (cmd.segments.length === 1) {
        // Remove entire command line
        const before = script.slice(0, cmd.cmdStart).replace(/[ \t]+$/, '');
        const after = script.slice(cmd.cmdEnd).replace(/^\r?\n/, '');
        return before + (before && after ? '\n' : '') + after;
      }
      if (seg.sepStart !== undefined) {
        // Remove `-n <segment>`
        return script.slice(0, seg.sepStart).trimEnd() + ' ' + script.slice(seg.end).trimStart();
      }
      if (seg.nextSepEnd !== undefined) {
        // First segment: remove `<segment> -n `
        return script.slice(0, seg.start) + script.slice(seg.nextSepEnd);
      }
    }
  }

  const remaining = events.filter((_, idx) => idx !== eventIndex);
  return materializeEventsToScript(remaining);
}

/**
 * Duplicates an event right after itself in the script.
 */
export function duplicateEventInScript(
  script: string,
  events: BeepEvent[],
  eventIndex: number
): string {
  const target = events[eventIndex];
  if (!target) return script;

  if (target.sourceRef.kind === 'beep' && !target.sourceRef.isRepeated) {
    const cmds = findStaticBeepCommands(script);
    const cmd = cmds[target.sourceRef.commandIndex ?? -1];
    const seg = cmd?.segments[target.sourceRef.segmentIndex ?? -1];
    if (seg) {
      const original = script.slice(seg.start, seg.end);
      const isCompact = /-f\d/.test(original) || /-l\d/.test(original);
      const cloneFlags = formatSegmentFlags(
        target.isRest ? 1 : target.frequency,
        target.durationMs,
        target.delayAfterMs,
        isCompact
      );
      return script.slice(0, seg.end) + ` -n ${cloneFlags}` + script.slice(seg.end);
    }
  }

  const cloned = [
    ...events.slice(0, eventIndex + 1),
    target,
    ...events.slice(eventIndex + 1),
  ];
  return materializeEventsToScript(cloned);
}
