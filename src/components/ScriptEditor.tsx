'use client';

import { memo, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, FileUp, Info, Trash2, XCircle } from 'lucide-react';
import type { ParserDiagnostic } from '@/lib/beep-parser';

interface ScriptEditorProps {
  value: string;
  onChange: (next: string) => void;
  activeLine: number | null;
  diagnostics: ParserDiagnostic[];
  stats: {
    linesProcessed: number;
    beepInvocations: number;
    loopsExpanded: number;
    minFreq: number;
    maxFreq: number;
  };
}

export const ScriptEditor = memo(function ScriptEditor({
  value,
  onChange,
  activeLine,
  diagnostics,
  stats,
}: ScriptEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const lines = useMemo(() => value.split('\n'), [value]);
  const diagByLine = useMemo(() => {
    const map = new Map<number, ParserDiagnostic[]>();
    for (const d of diagnostics) {
      const existing = map.get(d.line) ?? [];
      existing.push(d);
      map.set(d.line, existing);
    }
    return map;
  }, [diagnostics]);

  const handleScroll = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const text = await file.text();
    onChange(text);
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onChange(text);
    e.target.value = '';
  };

  return (
    <div
      className={`flex flex-col h-full bg-[#11141A] border rounded-lg overflow-hidden transition-colors ${
        isDragging ? 'border-[#38BDF8] bg-[#38BDF8]/5' : 'border-[#232936]'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#232936] bg-[#141820]">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[11px] font-medium text-[#94A3B8] uppercase tracking-wider">
            Shell Script
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#1E2430] text-[#7C8798]">
            sh / beep(1)
          </span>
        </div>

        <div className="flex items-center gap-1">
          <label
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1E2430] cursor-pointer transition-colors"
            title="Load .sh file"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Load</span>
            <input
              type="file"
              accept=".sh,.txt,.beep,text/plain"
              onChange={handleFilePick}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1E2430] transition-colors"
            title="Copy script"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => onChange('')}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono text-[#94A3B8] hover:text-rose-400 hover:bg-[#1E2430] transition-colors"
            title="Clear script"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Editor Body */}
      <div className="relative flex-1 flex min-h-0 bg-[#0A0C0F]">
        {/* Line Numbers Gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-11 shrink-0 py-3 bg-[#0D1015] border-r border-[#232936] overflow-hidden select-none font-mono text-[12px] leading-[20px] text-right pr-2 text-[#475569]"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const isActive = activeLine === lineNum;
            const lineDiags = diagByLine.get(lineNum);
            const hasErr = lineDiags?.some((d) => d.severity === 'error');
            const hasWarn = lineDiags?.some((d) => d.severity === 'warning');

            return (
              <div
                key={lineNum}
                className={`relative h-[20px] flex items-center justify-end gap-1 ${
                  isActive ? 'text-[#F59E0B] font-semibold' : ''
                }`}
              >
                {hasErr && (
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                )}
                {!hasErr && hasWarn && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                )}
                <span>{lineNum}</span>
              </div>
            );
          })}
        </div>

        {/* Textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          placeholder="#!/bin/sh&#10;# Paste your ShaneMcC/beeps script here or drop a .sh file..."
          className="flex-1 w-full h-full resize-none bg-transparent py-3 px-3 font-mono text-[12.5px] leading-[20px] text-[#E2E8F0] placeholder:text-[#475569] focus:outline-none whitespace-pre overflow-auto"
        />
      </div>

      {/* Diagnostics & Stats Footer */}
      <div className="border-t border-[#232936] bg-[#141820]">
        {diagnostics.length > 0 && (
          <div className="max-h-24 overflow-y-auto px-3 py-1.5 border-b border-[#232936] space-y-1 bg-[#0D1015]">
            {diagnostics.map((d, idx) => (
              <div key={idx} className="flex items-start gap-2 font-mono text-[11px]">
                {d.severity === 'error' && (
                  <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                )}
                {d.severity === 'warning' && (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                )}
                {d.severity === 'info' && (
                  <Info className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                )}
                <span className="text-[#64748B] shrink-0">L{d.line}</span>
                <span
                  className={
                    d.severity === 'error'
                      ? 'text-rose-300'
                      : d.severity === 'warning'
                        ? 'text-amber-200'
                        : 'text-[#94A3B8]'
                  }
                >
                  {d.message}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 font-mono text-[11px] text-[#7C8798]">
          <div className="flex items-center gap-3">
            <span>{stats.beepInvocations} cmd</span>
            {stats.loopsExpanded > 0 && <span>{stats.loopsExpanded} loops</span>}
            {stats.maxFreq > 0 && (
              <span>
                {Math.round(stats.minFreq)}–{Math.round(stats.maxFreq)} Hz
              </span>
            )}
          </div>
          <div>{lines.length} lines</div>
        </div>
      </div>
    </div>
  );
});
