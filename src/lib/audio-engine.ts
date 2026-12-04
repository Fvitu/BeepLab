import type { BeepEvent } from './beep-parser';

export type WaveformType = 'square' | 'sawtooth' | 'triangle' | 'sine';

export interface PlaybackOptions {
  waveform: WaveformType;
  volume: number; // 0.0 to 1.0
  playbackRate: number; // 0.25 to 2.0
  speakerFilter: boolean;
  muteSubAudible: boolean;
  loop: boolean;
}

export interface EngineState {
  isPlaying: boolean;
  currentTimeMs: number;
  activeEventIndex: number;
}

export class BeepAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private highpass: BiquadFilterNode | null = null;

  private activeNodes: Set<{ osc: OscillatorNode; gain: GainNode }> = new Set();
  private rafId: number | null = null;
  private nextScheduleIndex = 0;
  private readonly lookaheadSec = 1.5;

  private events: BeepEvent[] = [];
  private totalDurationMs = 0;
  private options: PlaybackOptions = {
    waveform: 'square',
    volume: 0.35,
    playbackRate: 1,
    speakerFilter: true,
    muteSubAudible: true,
    loop: false,
  };

  private isPlaying = false;
  private playStartCtxTime = 0;
  private playOffsetMs = 0;
  private pausedAtMs = 0;
  private onStateChange?: (state: EngineState) => void;

  constructor(onStateChange?: (state: EngineState) => void) {
    this.onStateChange = onStateChange;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.65;

      this.highpass = this.ctx.createBiquadFilter();
      this.highpass.type = 'highpass';
      this.highpass.frequency.value = 120;

      this.lowpass = this.ctx.createBiquadFilter();
      this.lowpass.type = 'lowpass';
      this.lowpass.frequency.value = this.options.speakerFilter ? 4200 : 20000;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.options.volume;

      this.highpass.connect(this.lowpass);
      this.lowpass.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public setEvents(events: BeepEvent[], totalDurationMs: number) {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) {
      this.stop();
    }
    this.events = events;
    this.totalDurationMs = totalDurationMs;
    this.pausedAtMs = 0;
    this.emitState(0, -1);
  }

  public updateOptions(partial: Partial<PlaybackOptions>) {
    const rateChanged = partial.playbackRate !== undefined && partial.playbackRate !== this.options.playbackRate;
    const waveChanged = partial.waveform !== undefined && partial.waveform !== this.options.waveform;
    const muteChanged = partial.muteSubAudible !== undefined && partial.muteSubAudible !== this.options.muteSubAudible;

    this.options = { ...this.options, ...partial };

    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.options.volume, this.ctx.currentTime, 0.015);
    }

    if (this.lowpass && this.ctx) {
      this.lowpass.frequency.setTargetAtTime(
        this.options.speakerFilter ? 4200 : 20000,
        this.ctx.currentTime,
        0.02
      );
    }

    if (this.isPlaying && (rateChanged || waveChanged || muteChanged)) {
      const currentMs = this.getCurrentScriptTimeMs();
      this.playFrom(currentMs);
    }
  }

  public getCurrentScriptTimeMs(): number {
    if (!this.isPlaying || !this.ctx) {
      return this.pausedAtMs;
    }
    const elapsedRealMs = (this.ctx.currentTime - this.playStartCtxTime) * 1000;
    return this.playOffsetMs + elapsedRealMs * this.options.playbackRate;
  }

  public play() {
    if (this.events.length === 0 || this.totalDurationMs <= 0) return;
    const startMs = this.pausedAtMs >= this.totalDurationMs ? 0 : this.pausedAtMs;
    this.playFrom(startMs);
  }

  public pause() {
    if (!this.isPlaying) return;
    this.pausedAtMs = Math.min(this.totalDurationMs, this.getCurrentScriptTimeMs());
    this.clearScheduledAudio();
    this.isPlaying = false;
    const idx = this.findEventIndexAt(this.pausedAtMs);
    this.emitState(this.pausedAtMs, idx);
  }

  public stop() {
    this.clearScheduledAudio();
    this.isPlaying = false;
    this.pausedAtMs = 0;
    this.emitState(0, -1);
  }

  public seekToTime(ms: number) {
    const clamped = Math.max(0, Math.min(this.totalDurationMs, ms));
    if (this.isPlaying) {
      this.playFrom(clamped);
    } else {
      this.pausedAtMs = clamped;
      const idx = this.findEventIndexAt(clamped);
      this.emitState(clamped, idx);
    }
  }

  public seekToEvent(index: number, audition = true) {
    const ev = this.events[index];
    if (!ev) return;
    if (this.isPlaying) {
      this.playFrom(ev.startMs);
    } else {
      this.pausedAtMs = ev.startMs;
      this.emitState(ev.startMs, index);
      if (audition) {
        this.auditionEvent(ev);
      }
    }
  }

  public auditionEvent(ev: BeepEvent) {
    if (ev.isRest && this.options.muteSubAudible) return;
    if (ev.frequency <= 0) return;
    const ctx = this.ensureContext();
    if (!this.highpass) return;

    const now = ctx.currentTime;
    const durSec = Math.min(0.45, Math.max(0.03, ev.durationMs / 1000));
    this.scheduleOscillator(ctx, ev.frequency, now, durSec);
  }

  private playFrom(offsetMs: number) {
    const ctx = this.ensureContext();
    if (!this.highpass) return;

    this.clearScheduledAudio();
    this.isPlaying = true;
    this.playOffsetMs = offsetMs;
    this.playStartCtxTime = ctx.currentTime + 0.02; // 20ms lookahead buffer

    // Find first event whose end > offsetMs
    let idx = 0;
    while (idx < this.events.length && this.events[idx].startMs + this.events[idx].durationMs <= offsetMs) {
      idx++;
    }
    this.nextScheduleIndex = idx;

    this.scheduleAhead();
    this.startTrackingLoop();
  }

  private scheduleAhead() {
    if (!this.isPlaying || !this.ctx || !this.highpass) return;

    const rate = this.options.playbackRate;
    const horizonCtxTime = this.ctx.currentTime + this.lookaheadSec;

    while (this.nextScheduleIndex < this.events.length) {
      const ev = this.events[this.nextScheduleIndex];
      const evEndMs = ev.startMs + ev.durationMs;
      const clippedStartMs = Math.max(ev.startMs, this.playOffsetMs);
      const startSec = this.playStartCtxTime + (clippedStartMs - this.playOffsetMs) / 1000 / rate;

      if (startSec > horizonCtxTime) {
        break;
      }

      this.nextScheduleIndex++;

      const shouldMute = ev.frequency <= 0 || (ev.isRest && this.options.muteSubAudible);
      if (shouldMute) continue;

      const remainingDurMs = evEndMs - clippedStartMs;
      if (remainingDurMs <= 0) continue;

      const durSec = remainingDurMs / 1000 / rate;
      this.scheduleOscillator(this.ctx, ev.frequency, startSec, durSec);
    }
  }

  private scheduleOscillator(ctx: AudioContext, freq: number, startSec: number, durSec: number) {
    if (!this.highpass) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = this.options.waveform;
    osc.frequency.setValueAtTime(Math.max(1, freq), startSec);

    const attack = Math.min(0.003, durSec * 0.25);
    const release = Math.min(0.004, durSec * 0.25);

    gain.gain.setValueAtTime(0.0001, startSec);
    gain.gain.linearRampToValueAtTime(1.0, startSec + attack);
    gain.gain.setValueAtTime(1.0, Math.max(startSec + attack, startSec + durSec - release));
    gain.gain.linearRampToValueAtTime(0.0001, startSec + durSec);

    osc.connect(gain);
    gain.connect(this.highpass);

    const nodePair = { osc, gain };
    this.activeNodes.add(nodePair);
    osc.onended = () => {
      this.activeNodes.delete(nodePair);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    };

    osc.start(startSec);
    osc.stop(startSec + durSec + 0.005);
  }

  private clearScheduledAudio() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const pair of this.activeNodes) {
      pair.osc.onended = null;
      try {
        pair.osc.stop();
        pair.osc.disconnect();
      } catch {
        // Ignore already-stopped oscillators
      }
      try {
        pair.gain.disconnect();
      } catch {
        // Ignore
      }
    }
    this.activeNodes.clear();
  }

  private startTrackingLoop() {
    const tick = () => {
      if (!this.isPlaying) return;
      const currentMs = this.getCurrentScriptTimeMs();

      if (currentMs >= this.totalDurationMs) {
        if (this.options.loop && this.totalDurationMs > 0) {
          this.playFrom(0);
          return;
        }
        this.stop();
        return;
      }

      this.scheduleAhead();
      const idx = this.findEventIndexAt(Math.max(0, currentMs));
      this.emitState(Math.max(0, currentMs), idx);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private findEventIndexAt(ms: number): number {
    if (this.events.length === 0) return -1;
    let lo = 0;
    let hi = this.events.length - 1;
    let best = -1;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const ev = this.events[mid];
      if (ev.startMs <= ms) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  }

  private emitState(currentTimeMs: number, activeEventIndex: number) {
    this.onStateChange?.({
      isPlaying: this.isPlaying,
      currentTimeMs,
      activeEventIndex,
    });
  }

  public dispose() {
    this.clearScheduledAudio();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

/**
 * Renders the parsed BeepEvent sequence offline and returns a standard 16-bit PCM WAV Blob.
 */
export async function renderEventsToWav(
  events: BeepEvent[],
  totalDurationMs: number,
  options: Pick<PlaybackOptions, 'waveform' | 'volume' | 'playbackRate' | 'speakerFilter' | 'muteSubAudible'>
): Promise<Blob> {
  const sampleRate = 44100;
  const durationSec = Math.max(0.1, totalDurationMs / 1000 / options.playbackRate + 0.05);
  const offline = new OfflineAudioContext(1, Math.ceil(sampleRate * durationSec), sampleRate);

  const highpass = offline.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 120;

  const lowpass = offline.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = options.speakerFilter ? 4200 : 20000;

  const master = offline.createGain();
  master.gain.value = options.volume;

  highpass.connect(lowpass);
  lowpass.connect(master);
  master.connect(offline.destination);

  for (const ev of events) {
    if (ev.frequency <= 0 || (ev.isRest && options.muteSubAudible)) continue;
    const startSec = ev.startMs / 1000 / options.playbackRate;
    const durSec = ev.durationMs / 1000 / options.playbackRate;
    if (durSec <= 0) continue;

    const osc = offline.createOscillator();
    const gain = offline.createGain();
    osc.type = options.waveform;
    osc.frequency.setValueAtTime(ev.frequency, startSec);

    const attack = Math.min(0.003, durSec * 0.25);
    const release = Math.min(0.004, durSec * 0.25);
    gain.gain.setValueAtTime(0.0001, startSec);
    gain.gain.linearRampToValueAtTime(1.0, startSec + attack);
    gain.gain.setValueAtTime(1.0, Math.max(startSec + attack, startSec + durSec - release));
    gain.gain.linearRampToValueAtTime(0.0001, startSec + durSec);

    osc.connect(gain);
    gain.connect(highpass);
    osc.start(startSec);
    osc.stop(startSec + durSec + 0.005);
  }

  const buffer = await offline.startRendering();
  return audioBufferToWavBlob(buffer);
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const dataLength = samples.length * numChannels * 2;
  const arrayBuffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}
