export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface ParserDiagnostic {
  line: number;
  severity: DiagnosticSeverity;
  message: string;
}

export interface NoteInfo {
  name: string;
  octave: number;
  full: string;
  midi: number;
  cents: number;
}

export interface EventSourceRef {
  kind: 'beep' | 'sleep' | 'dynamic';
  commandIndex?: number;
  segmentIndex?: number;
  isRepeated?: boolean;
  line: number;
}

export interface BeepEvent {
  index: number;
  /** Start time in milliseconds from beginning of script */
  startMs: number;
  /** Sounding duration in milliseconds */
  durationMs: number;
  /** Trailing silence/delay in milliseconds after this tone */
  delayAfterMs: number;
  /** Frequency in Hz (0 for sleep rests) */
  frequency: number;
  /** True if this is a rest (sleep or sub-audible frequency <= 15Hz) */
  isRest: boolean;
  /** Musical note info if frequency > 15Hz */
  note: NoteInfo | null;
  /** 1-based source line number in the script */
  sourceLine: number;
  /** Raw command or segment label for debugging */
  sourceText: string;
  /** Reference back to source script for live editing */
  sourceRef: EventSourceRef;
}

export interface ParseResult {
  events: BeepEvent[];
  totalDurationMs: number;
  toneCount: number;
  restCount: number;
  diagnostics: ParserDiagnostic[];
  stats: {
    linesProcessed: number;
    beepInvocations: number;
    loopsExpanded: number;
    minFreq: number;
    maxFreq: number;
  };
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/**
 * Converts a frequency in Hz to the nearest equal-temperament musical note (A4 = 440Hz).
 */
export function freqToNote(freq: number): NoteInfo | null {
  if (!Number.isFinite(freq) || freq <= 15) return null;
  const midiFloat = 69 + 12 * Math.log2(freq / 440);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const noteIndex = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const name = NOTE_NAMES[noteIndex];
  return {
    name,
    octave,
    full: `${name}${octave}`,
    midi,
    cents,
  };
}

interface LogicalLine {
  text: string;
  lineNumber: number;
}

/**
 * Joins backslash line continuations and strips comments while preserving 1-based line numbers.
 */
function preprocessLines(script: string): LogicalLine[] {
  const rawLines = script.replace(/\r\n?/g, '\n').split('\n');
  const result: LogicalLine[] = [];
  let buffer = '';
  let startLine = 1;

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const lineNum = i + 1;

    if (buffer === '') {
      startLine = lineNum;
    }

    if (raw.endsWith('\\') && !raw.endsWith('\\\\')) {
      buffer += raw.slice(0, -1) + ' ';
      continue;
    }

    buffer += raw;
    result.push({ text: buffer, lineNumber: startLine });
    buffer = '';
  }

  if (buffer !== '') {
    result.push({ text: buffer, lineNumber: startLine });
  }

  return result;
}

/**
 * Splits a shell line by `;` outside of quotes and comments.
 */
function splitStatements(line: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let escaped = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }

    if (ch === '\\' && !inSingle) {
      current += ch;
      escaped = true;
      continue;
    }

    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }

    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }

    if (ch === '#' && !inSingle && !inDouble) {
      // Comment starts here if at start of token or preceded by whitespace
      if (current.trim() === '' || /\s$/.test(current)) {
        break;
      }
    }

    if (ch === ';' && !inSingle && !inDouble) {
      if (current.trim()) {
        statements.push(current.trim());
      }
      current = '';
      continue;
    }

    current += ch;
  }

  if (current.trim()) {
    statements.push(current.trim());
  }

  return statements;
}

/**
 * Evaluates simple integer/float arithmetic expressions safely (no eval).
 */
function evalArithmetic(expr: string, vars: Record<string, string>): number {
  const substituted = expr.replace(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g, (_, name) => {
    const val = vars[name];
    if (val !== undefined && /^-?\d+(\.\d+)?$/.test(val.trim())) {
      return val.trim();
    }
    return '0';
  });

  // Tokenize numbers, operators, parens
  const tokens = substituted.match(/\d+(?:\.\d+)?|[+\-*/%()]|\S/g);
  if (!tokens) return 0;

  let pos = 0;

  function parseExpr(): number {
    let left = parseTerm();
    while (pos < tokens!.length && (tokens![pos] === '+' || tokens![pos] === '-')) {
      const op = tokens![pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (pos < tokens!.length && (tokens![pos] === '*' || tokens![pos] === '/' || tokens![pos] === '%')) {
      const op = tokens![pos++];
      const right = parseFactor();
      if (op === '*') left *= right;
      else if (op === '/') left = right === 0 ? 0 : left / right;
      else left = right === 0 ? 0 : left % right;
    }
    return left;
  }

  function parseFactor(): number {
    if (pos >= tokens!.length) return 0;
    const tok = tokens![pos];
    if (tok === '+') {
      pos++;
      return parseFactor();
    }
    if (tok === '-') {
      pos++;
      return -parseFactor();
    }
    if (tok === '(') {
      pos++;
      const val = parseExpr();
      if (tokens![pos] === ')') pos++;
      return val;
    }
    const num = Number(tok);
    pos++;
    return Number.isFinite(num) ? num : 0;
  }

  return parseExpr();
}

/**
 * Expands $VAR, ${VAR}, $((expr)), and $(seq ...) inside a string.
 */
function expandVariables(input: string, vars: Record<string, string>): string {
  let out = '';
  let i = 0;

  while (i < input.length) {
    if (input[i] === '\\' && i + 1 < input.length) {
      out += input[i + 1];
      i += 2;
      continue;
    }

    if (input[i] === '$') {
      // $(( ... ))
      if (input.slice(i, i + 3) === '$((') {
        const end = input.indexOf('))', i + 3);
        if (end !== -1) {
          const expr = input.slice(i + 3, end);
          out += String(evalArithmetic(expr, vars));
          i = end + 2;
          continue;
        }
      }

      // $(seq ...)
      if (input.slice(i, i + 2) === '$(') {
        const end = input.indexOf(')', i + 2);
        if (end !== -1) {
          const inner = input.slice(i + 2, end).trim();
          if (inner.startsWith('seq ')) {
            out += expandSeq(inner.slice(4).trim(), vars).join(' ');
            i = end + 1;
            continue;
          }
        }
      }

      // ${VAR}
      if (input[i + 1] === '{') {
        const end = input.indexOf('}', i + 2);
        if (end !== -1) {
          const name = input.slice(i + 2, end);
          out += vars[name] ?? '';
          i = end + 1;
          continue;
        }
      }

      // $VAR
      const match = input.slice(i + 1).match(/^[A-Za-z_][A-Za-z0-9_]*/);
      if (match) {
        const name = match[0];
        out += vars[name] ?? '';
        i += 1 + name.length;
        continue;
      }
    }

    out += input[i];
    i++;
  }

  return out;
}

function expandSeq(argsStr: string, vars: Record<string, string>): string[] {
  const parts = expandVariables(argsStr, vars).trim().split(/\s+/).map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return [];
  let start = 1;
  let step = 1;
  let end = 1;

  if (parts.length === 1) {
    end = parts[0];
  } else if (parts.length === 2) {
    [start, end] = parts;
    step = start <= end ? 1 : -1;
  } else if (parts.length >= 3) {
    [start, step, end] = parts;
  }

  if (step === 0) return [];
  const res: string[] = [];
  const maxItems = 2000;
  if (step > 0) {
    for (let v = start; v <= end && res.length < maxItems; v += step) {
      res.push(String(Number(v.toFixed(6))));
    }
  } else {
    for (let v = start; v >= end && res.length < maxItems; v += step) {
      res.push(String(Number(v.toFixed(6))));
    }
  }
  return res;
}

/**
 * Tokenizes a shell command into arguments, performing quote removal and variable expansion.
 */
function tokenizeCommand(cmd: string, vars: Record<string, string>): string[] {
  const tokens: string[] = [];
  let current = '';
  let hasToken = false;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i];

    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      } else {
        current += ch;
      }
      hasToken = true;
      continue;
    }

    if (inDouble) {
      if (ch === '"') {
        inDouble = false;
      } else if (ch === '\\' && i + 1 < cmd.length) {
        const next = cmd[i + 1];
        if (next === '"' || next === '\\' || next === '$') {
          current += next;
          i++;
        } else {
          current += ch;
        }
      } else if (ch === '$') {
        // Expand variable inline
        const rest = cmd.slice(i);
        if (rest.startsWith('$((')) {
          const end = rest.indexOf('))');
          if (end !== -1) {
            current += String(evalArithmetic(rest.slice(3, end), vars));
            i += end + 1;
            hasToken = true;
            continue;
          }
        } else if (rest.startsWith('${')) {
          const end = rest.indexOf('}');
          if (end !== -1) {
            current += vars[rest.slice(2, end)] ?? '';
            i += end;
            hasToken = true;
            continue;
          }
        } else {
          const m = rest.slice(1).match(/^[A-Za-z_][A-Za-z0-9_]*/);
          if (m) {
            current += vars[m[0]] ?? '';
            i += m[0].length;
            hasToken = true;
            continue;
          }
        }
        current += ch;
      } else {
        current += ch;
      }
      hasToken = true;
      continue;
    }

    // Unquoted
    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      hasToken = true;
      continue;
    }

    if (ch === '"') {
      inDouble = true;
      hasToken = true;
      continue;
    }

    if (ch === '\\' && i + 1 < cmd.length) {
      current += cmd[i + 1];
      i++;
      hasToken = true;
      continue;
    }

    if (ch === '$') {
      const rest = cmd.slice(i);
      if (rest.startsWith('$((')) {
        const end = rest.indexOf('))');
        if (end !== -1) {
          current += String(evalArithmetic(rest.slice(3, end), vars));
          i += end + 1;
          hasToken = true;
          continue;
        }
      } else if (rest.startsWith('$(')) {
        const end = rest.indexOf(')');
        if (end !== -1) {
          const inner = rest.slice(2, end).trim();
          if (inner.startsWith('seq ')) {
            const seqItems = expandSeq(inner.slice(4).trim(), vars);
            if (seqItems.length > 0) {
              if (hasToken && current) {
                tokens.push(current + seqItems[0]);
                tokens.push(...seqItems.slice(1));
                current = '';
                hasToken = false;
              } else {
                tokens.push(...seqItems);
              }
            }
            i += end;
            continue;
          }
        }
      } else if (rest.startsWith('${')) {
        const end = rest.indexOf('}');
        if (end !== -1) {
          const expanded = vars[rest.slice(2, end)] ?? '';
          // Unquoted expansion splits on whitespace
          const parts = expanded.trim().split(/\s+/).filter(Boolean);
          if (parts.length > 1 && !hasToken) {
            tokens.push(...parts);
          } else if (parts.length > 0) {
            current += expanded;
            hasToken = true;
          }
          i += end;
          continue;
        }
      } else {
        const m = rest.slice(1).match(/^[A-Za-z_][A-Za-z0-9_]*/);
        if (m) {
          const expanded = vars[m[0]] ?? '';
          // Unquoted variable expansion performs word splitting (crucial for `beep $args`)
          const parts = expanded.trim().split(/\s+/).filter(Boolean);
          if (parts.length > 0) {
            if (hasToken && current) {
              tokens.push(current + parts[0]);
              tokens.push(...parts.slice(1));
              current = '';
              hasToken = false;
            } else {
              tokens.push(...parts);
            }
          }
          i += m[0].length;
          continue;
        }
      }
    }

    // Brace expansion {1..10} or {400..1600..100}
    if (ch === '{' && !hasToken) {
      const rest = cmd.slice(i);
      const braceMatch = rest.match(/^\{(-?\d+)\.\.(-?\d+)(?:\.\.(-?\d+))?\}(?=\s|$)/);
      if (braceMatch) {
        const start = Number(braceMatch[1]);
        const end = Number(braceMatch[2]);
        const step = braceMatch[3] ? Number(braceMatch[3]) : start <= end ? 1 : -1;
        if (step !== 0) {
          const maxItems = 2000;
          let count = 0;
          if (step > 0) {
            for (let v = start; v <= end && count < maxItems; v += step, count++) {
              tokens.push(String(v));
            }
          } else {
            for (let v = start; v >= end && count < maxItems; v += step, count++) {
              tokens.push(String(v));
            }
          }
        }
        i += braceMatch[0].length - 1;
        continue;
      }
    }

    current += ch;
    hasToken = true;
  }

  if (hasToken) {
    tokens.push(current);
  }

  return tokens;
}

interface ToneSpec {
  freq: number;
  length: number;
  delay: number;
  reps: number;
  delayAfterLast: boolean;
}

function defaultToneSpec(): ToneSpec {
  return {
    freq: 440,
    length: 200,
    delay: 100,
    reps: 1,
    delayAfterLast: false,
  };
}

/**
 * Parses a single `beep` invocation's argument list into ToneSpecs.
 */
function parseBeepArgs(
  args: string[],
  lineNumber: number,
  diagnostics: ParserDiagnostic[]
): ToneSpec[] {
  const specs: ToneSpec[] = [];
  let current = defaultToneSpec();
  let hasAnyFlag = false;

  const readNumber = (valStr: string | undefined, flag: string): number | null => {
    if (valStr === undefined) {
      diagnostics.push({
        line: lineNumber,
        severity: 'warning',
        message: `Flag ${flag} is missing a numeric value.`,
      });
      return null;
    }
    const num = Number(valStr);
    if (!Number.isFinite(num)) {
      diagnostics.push({
        line: lineNumber,
        severity: 'warning',
        message: `Invalid number "${valStr}" for ${flag}.`,
      });
      return null;
    }
    return num;
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '-n' || arg === '--new') {
      specs.push(current);
      current = defaultToneSpec();
      hasAnyFlag = true;
      continue;
    }

    // Long flags
    if (arg.startsWith('--frequency=')) {
      const n = readNumber(arg.slice(12), '--frequency');
      if (n !== null) current.freq = Math.max(0, Math.min(20000, n));
      hasAnyFlag = true;
      continue;
    }
    if (arg === '--frequency') {
      const n = readNumber(args[++i], '--frequency');
      if (n !== null) current.freq = Math.max(0, Math.min(20000, n));
      hasAnyFlag = true;
      continue;
    }
    if (arg.startsWith('--length=')) {
      const n = readNumber(arg.slice(9), '--length');
      if (n !== null) current.length = Math.max(0, n);
      hasAnyFlag = true;
      continue;
    }
    if (arg === '--length') {
      const n = readNumber(args[++i], '--length');
      if (n !== null) current.length = Math.max(0, n);
      hasAnyFlag = true;
      continue;
    }
    if (arg.startsWith('--delay=')) {
      const n = readNumber(arg.slice(8), '--delay');
      if (n !== null) {
        current.delay = Math.max(0, n);
        current.delayAfterLast = false;
      }
      hasAnyFlag = true;
      continue;
    }
    if (arg === '--delay') {
      const n = readNumber(args[++i], '--delay');
      if (n !== null) {
        current.delay = Math.max(0, n);
        current.delayAfterLast = false;
      }
      hasAnyFlag = true;
      continue;
    }
    if (arg.startsWith('--reps=')) {
      const n = readNumber(arg.slice(7), '--reps');
      if (n !== null) current.reps = Math.max(1, Math.floor(n));
      hasAnyFlag = true;
      continue;
    }
    if (arg === '--reps') {
      const n = readNumber(args[++i], '--reps');
      if (n !== null) current.reps = Math.max(1, Math.floor(n));
      hasAnyFlag = true;
      continue;
    }

    // Short flags: -f, -l, -d, -D, -r (with or without attached value like -f1059.274)
    if (arg.startsWith('-') && arg.length >= 2 && !arg.startsWith('--')) {
      const flagChar = arg[1];
      const attached = arg.length > 2 ? arg.slice(2) : undefined;

      if (flagChar === 'f') {
        const valStr = attached ?? args[++i];
        const n = readNumber(valStr, '-f');
        if (n !== null) current.freq = Math.max(0, Math.min(20000, n));
        hasAnyFlag = true;
        continue;
      }
      if (flagChar === 'l') {
        const valStr = attached ?? args[++i];
        const n = readNumber(valStr, '-l');
        if (n !== null) current.length = Math.max(0, n);
        hasAnyFlag = true;
        continue;
      }
      if (flagChar === 'd') {
        const valStr = attached ?? args[++i];
        const n = readNumber(valStr, '-d');
        if (n !== null) {
          current.delay = Math.max(0, n);
          current.delayAfterLast = false;
        }
        hasAnyFlag = true;
        continue;
      }
      if (flagChar === 'D') {
        const valStr = attached ?? args[++i];
        const n = readNumber(valStr, '-D');
        if (n !== null) {
          current.delay = Math.max(0, n);
          current.delayAfterLast = true;
        }
        hasAnyFlag = true;
        continue;
      }
      if (flagChar === 'r') {
        const valStr = attached ?? args[++i];
        const n = readNumber(valStr, '-r');
        if (n !== null) current.reps = Math.max(1, Math.floor(n));
        hasAnyFlag = true;
        continue;
      }
      if (flagChar === 's' || flagChar === 'c') {
        // -s / -c are stdin pass-through flags in Linux beep; ignore silently
        continue;
      }
    }
  }

  if (hasAnyFlag || args.length === 0) {
    specs.push(current);
  }

  return specs;
}

type StmtNode =
  | { type: 'cmd'; text: string; line: number }
  | { type: 'for'; varName: string; itemsExpr: string; body: StmtNode[]; line: number };

/**
 * Parses flattened statements into an AST supporting nested `for ... in ...; do ... done` loops.
 */
function buildAst(
  logicalLines: LogicalLine[],
  diagnostics: ParserDiagnostic[]
): StmtNode[] {
  const flat: { text: string; line: number }[] = [];
  for (const ll of logicalLines) {
    const stmts = splitStatements(ll.text);
    for (const s of stmts) {
      flat.push({ text: s, line: ll.lineNumber });
    }
  }

  let idx = 0;

  function parseBlock(stopOnDone: boolean): StmtNode[] {
    const nodes: StmtNode[] = [];

    while (idx < flat.length) {
      const { text, line } = flat[idx];

      if (text === 'done') {
        if (stopOnDone) {
          idx++;
          return nodes;
        } else {
          diagnostics.push({
            line,
            severity: 'warning',
            message: 'Unexpected "done" without matching "for".',
          });
          idx++;
          continue;
        }
      }

      const forMatch = text.match(/^for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+(.+)$/);
      if (forMatch) {
        const varName = forMatch[1];
        const itemsExpr = forMatch[2].trim();
        idx++;
        // Expect `do` as the next statement
        if (idx < flat.length && flat[idx].text === 'do') {
          idx++;
        } else {
          diagnostics.push({
            line,
            severity: 'warning',
            message: `Expected "do" after "for ${varName} in ...".`,
          });
        }
        const body = parseBlock(true);
        nodes.push({ type: 'for', varName, itemsExpr, body, line });
        continue;
      }

      if (text === 'do') {
        idx++;
        continue;
      }

      nodes.push({ type: 'cmd', text, line });
      idx++;
    }

    if (stopOnDone) {
      diagnostics.push({
        line: flat[flat.length - 1]?.line ?? 1,
        severity: 'error',
        message: 'Unclosed "for" loop: missing "done".',
      });
    }

    return nodes;
  }

  return parseBlock(false);
}

const MAX_EVENTS = 10000;
const MAX_LOOP_ITERATIONS = 5000;

/**
 * Parses a shell script (or raw beep commands) from ShaneMcC/beeps into a playable timeline of BeepEvents.
 */
export function parseBeepScript(script: string): ParseResult {
  const diagnostics: ParserDiagnostic[] = [];
  const logicalLines = preprocessLines(script);
  const ast = buildAst(logicalLines, diagnostics);

  const vars: Record<string, string> = {};
  const events: BeepEvent[] = [];
  let currentTimeMs = 0;
  let beepInvocations = 0;
  let staticBeepCmdCount = 0;
  let loopsExpanded = 0;
  let loopIterations = 0;
  let aborted = false;

  function emitTone(
    freq: number,
    durationMs: number,
    delayAfterMs: number,
    line: number,
    sourceText: string,
    sourceRef: EventSourceRef
  ) {
    if (events.length >= MAX_EVENTS) {
      if (!aborted) {
        aborted = true;
        diagnostics.push({
          line,
          severity: 'warning',
          message: `Event limit reached (${MAX_EVENTS} events). Truncating remainder for browser safety.`,
        });
      }
      return;
    }

    const isRest = freq <= 15;
    const note = isRest ? null : freqToNote(freq);

    events.push({
      index: events.length,
      startMs: currentTimeMs,
      durationMs,
      delayAfterMs,
      frequency: freq,
      isRest,
      note,
      sourceLine: line,
      sourceText,
      sourceRef,
    });

    currentTimeMs += durationMs + delayAfterMs;
  }

  function execNodes(nodes: StmtNode[], loopDepth = 0) {
    for (const node of nodes) {
      if (aborted) return;

      if (node.type === 'for') {
        loopsExpanded++;
        const items = tokenizeCommand(node.itemsExpr, vars);
        for (const item of items) {
          if (aborted) return;
          loopIterations++;
          if (loopIterations > MAX_LOOP_ITERATIONS) {
            aborted = true;
            diagnostics.push({
              line: node.line,
              severity: 'warning',
              message: `Loop iteration cap (${MAX_LOOP_ITERATIONS}) exceeded.`,
            });
            return;
          }
          vars[node.varName] = item;
          execNodes(node.body, loopDepth + 1);
        }
        continue;
      }

      // Command node
      const trimmed = node.text.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      // Variable assignment: VAR=value
      const assignMatch = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (assignMatch) {
        const varName = assignMatch[1];
        const rawVal = assignMatch[2].trim();
        if (
          (rawVal.startsWith('"') && rawVal.endsWith('"')) ||
          (rawVal.startsWith("'") && rawVal.endsWith("'"))
        ) {
          if (rawVal.startsWith("'")) {
            vars[varName] = rawVal.slice(1, -1);
          } else {
            vars[varName] = expandVariables(rawVal.slice(1, -1), vars);
          }
        } else {
          vars[varName] = expandVariables(rawVal, vars);
        }
        continue;
      }

      const tokens = tokenizeCommand(trimmed, vars);
      if (tokens.length === 0) continue;

      const cmdName = tokens[0];
      const isStatic = loopDepth === 0 && !trimmed.includes('$');

      if (cmdName === 'beep' || cmdName.endsWith('/beep')) {
        beepInvocations++;
        const cmdIdx = isStatic ? staticBeepCmdCount++ : undefined;
        const specs = parseBeepArgs(tokens.slice(1), node.line, diagnostics);
        for (let segIdx = 0; segIdx < specs.length; segIdx++) {
          const spec = specs[segIdx];
          const sourceRef: EventSourceRef = isStatic
            ? {
                kind: 'beep',
                commandIndex: cmdIdx,
                segmentIndex: segIdx,
                isRepeated: spec.reps > 1,
                line: node.line,
              }
            : { kind: 'dynamic', line: node.line };
          for (let r = 0; r < spec.reps; r++) {
            const isLastRep = r === spec.reps - 1;
            const delayAfter = !isLastRep || spec.delayAfterLast ? spec.delay : 0;
            const label =
              spec.freq <= 15
                ? `Rest ${spec.length}ms`
                : `${spec.freq}Hz · ${spec.length}ms`;
            emitTone(spec.freq, spec.length, delayAfter, node.line, label, sourceRef);
          }
        }
      } else if (cmdName === 'sleep') {
        const secs = Number(tokens[1]);
        if (Number.isFinite(secs) && secs > 0) {
          const ms = Math.round(secs * 1000);
          const sourceRef: EventSourceRef = isStatic
            ? { kind: 'sleep', line: node.line }
            : { kind: 'dynamic', line: node.line };
          emitTone(0, ms, 0, node.line, `sleep ${secs}s`, sourceRef);
        }
      } else if (cmdName === 'usleep') {
        const usecs = Number(tokens[1]);
        if (Number.isFinite(usecs) && usecs > 0) {
          const ms = Math.round(usecs / 1000);
          emitTone(0, ms, 0, node.line, `usleep ${usecs}`, {
            kind: 'dynamic',
            line: node.line,
          });
        }
      } else if (cmdName.startsWith('-')) {
        // User pasted raw flags without `beep` prefix
        beepInvocations++;
        const cmdIdx = isStatic ? staticBeepCmdCount++ : undefined;
        const specs = parseBeepArgs(tokens, node.line, diagnostics);
        for (let segIdx = 0; segIdx < specs.length; segIdx++) {
          const spec = specs[segIdx];
          const sourceRef: EventSourceRef = isStatic
            ? {
                kind: 'beep',
                commandIndex: cmdIdx,
                segmentIndex: segIdx,
                isRepeated: spec.reps > 1,
                line: node.line,
              }
            : { kind: 'dynamic', line: node.line };
          for (let r = 0; r < spec.reps; r++) {
            const isLastRep = r === spec.reps - 1;
            const delayAfter = !isLastRep || spec.delayAfterLast ? spec.delay : 0;
            const label =
              spec.freq <= 15
                ? `Rest ${spec.length}ms`
                : `${spec.freq}Hz · ${spec.length}ms`;
            emitTone(spec.freq, spec.length, delayAfter, node.line, label, sourceRef);
          }
        }
      }
    }
  }

  execNodes(ast);

  let toneCount = 0;
  let restCount = 0;
  let minFreq = Infinity;
  let maxFreq = 0;

  for (const ev of events) {
    if (ev.isRest) {
      restCount++;
    } else {
      toneCount++;
      if (ev.frequency < minFreq) minFreq = ev.frequency;
      if (ev.frequency > maxFreq) maxFreq = ev.frequency;
    }
  }

  if (toneCount === 0) {
    minFreq = 0;
  }

  if (events.length === 0 && script.trim().length > 0 && diagnostics.length === 0) {
    diagnostics.push({
      line: 1,
      severity: 'info',
      message: 'No `beep` commands or tone flags detected in the script.',
    });
  }

  return {
    events,
    totalDurationMs: currentTimeMs,
    toneCount,
    restCount,
    diagnostics,
    stats: {
      linesProcessed: logicalLines.length,
      beepInvocations,
      loopsExpanded,
      minFreq,
      maxFreq,
    },
  };
}
