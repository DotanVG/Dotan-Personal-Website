import type { ContactSurface } from "./physics";

/** Warm, short resonances. No downloads or file decoders on the interaction path. */
const palette = {
  floor: [127, 410, 0.13, 0.36, 0.16],
  ceiling: [220, 601, 0.13, 0.47, 0.21],
  wall: [168, 510, 0.12, 0.48, 0.25],
  table: [231, 667, 0.17, 0.28, 0.26],
  board: [349, 1140, 0.19, 0.34, 0.42],
  arcade: [183, 543, 0.20, 0.38, 0.30],
  glass: [516, 1610, 0.17, 0.39, 0.56],
  metal: [405, 1120, 0.19, 0.38, 0.53],
  latch: [260, 810, 0.075, 0.6, 0.54],
  coin: [2139, 3780, 0.26, 0.17, 0.86],
  soft: [104, 248, 0.09, 0.17, 0.11],
  rubber: [84, 160, 0.18, 0.10, 0.14],
  snap: [138, 773, 0.19, 0.65, 0.66],
  shatter: [1550, 2570, 0.43, 0.59, 0.93],
} as const;
export type RoomCue = keyof typeof palette;
const IMPACT_MIN = 0.62;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export function impactCue(surface: ContactSurface, kind: string, speed: number) {
  if (speed < IMPACT_MIN || !Number.isFinite(speed)) return null;
  const strength = clamp01((speed - IMPACT_MIN) / 5);
  const rubber = kind === "ball";
  return {
    cue: surface,
    rubber,
    strength: 0.16 + 0.84 * Math.pow(strength, 0.62),
  };
}

export function renderCue(cue: RoomCue, variant: number, sampleRate: number) {
  const [low, high, duration, noiseMix, bright] = palette[cue];
  const data = new Float32Array(Math.ceil(duration * sampleRate));
  let seed = (cue.charCodeAt(0) * 65537 + variant * 38177) >>> 0;
  let smooth = 0;
  const offset = 0.94 + 0.06 * variant;
  const particle = [0, 0.018, 0.047, 0.086, 0.152, 0.187];
  for (let i = 0; i < data.length; i++) {
    const t = i / sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    smooth += (noise - smooth) * bright;
    const ringing = Math.sin(2 * Math.PI * low * offset * t) * Math.exp(-t / (duration * 0.23))
      + 0.42 * Math.sin(2 * Math.PI * high * offset * t) * Math.exp(-t / (duration * 0.12));
    let burst = smooth * Math.exp(-t / (cue === "snap" ? 0.013 : duration * 0.16));
    if (cue === "shatter") {
      burst = 0;
      for (let j = 0; j < particle.length; j++) {
        const age = t - particle[j] * (1 + variant * 0.06);
        if (age < 0) continue;
        const env = Math.min(1, age * 700) * Math.exp(-age / (0.034 + j * 0.004)) * (1 - j * 0.1);
        burst += env * (smooth * 0.52 + Math.sin(2 * Math.PI * (high - j * 289) * offset * age) * 0.15);
      }
    }
    const attack = Math.min(1, t * 440);
    const tail = Math.min(1, (duration - t) * 140);
    data[i] = (ringing * (1 - noiseMix) + burst * noiseMix) * 0.63 * attack * tail;
  }
  return data;
}

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };
const MAX_VOICES = 7;
const SETTINGS = "man-cave-audio-v1";
type Settings = { volume: number; muted: boolean };

/** One room audio bus, with gesture activation, one-shots, and a quiet disco loop. */
export class AudioManager {
  private context?: AudioContext;
  private discoActive = false;
  private discoBuffer?: Promise<AudioBuffer>;
  private discoSource?: AudioBufferSourceNode;
  private bus?: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private voices = new Set<AudioBufferSourceNode>();
  private last = new Map<string, number>();
  private variation = 0;
  private enabled = false;
  private hidden = false;
  private failed = false;
  private settings: Settings = { volume: 0.68, muted: false };

  mount() {
    this.enabled = true;
    this.hidden = document.hidden;
    this.failed = false;
    try {
      const stored = JSON.parse(localStorage.getItem(SETTINGS) ?? "null") as Settings | null;
      if (stored && typeof stored.volume === "number" && Number.isFinite(stored.volume) && typeof stored.muted === "boolean") {
        this.settings = { volume: clamp01(stored.volume), muted: stored.muted };
      }
    } catch { /* Browser may deny storage. */ }
    return this.settings;
  }

  update(settings: Settings) {
    this.settings = settings;
    this.applyGain();
    this.syncDisco();
    if (settings.muted || settings.volume === 0) this.stopVoices();
    try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch { /* Session only. */ }
  }

  unlock() {
    if (!this.enabled || this.hidden || this.failed || this.settings.muted || this.settings.volume === 0) return;
    try {
      if (!this.context) {
        const Context = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
        if (!Context) { this.failed = true; return; }
        const context = this.context = new Context();
        context.addEventListener("statechange", this.syncDisco);
        this.bus = context.createGain();
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -8;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.08;
        limiter.ratio.value = 9;
        this.bus.connect(limiter);
        limiter.connect(context.destination);
        this.applyGain();
      }
      this.syncDisco();
      if (this.context.state !== "running" && this.context.state !== "closed") void this.context.resume().catch(() => {});
    } catch { this.failed = true; }
  }

  visibility(hidden: boolean) {
    this.hidden = hidden;
    this.syncDisco();
    if (hidden) {
      this.stopVoices();
      void this.context?.suspend().catch(() => {});
    } else if (this.context) this.unlock();
  }

  impact(id: string, kind: string, surface: ContactSurface, speed: number) {
    const hit = impactCue(surface, kind, speed);
    if (!hit || !this.allowed(id + ":" + surface, 0.11)) return;
    this.play(hit.cue, hit.strength * (hit.rubber ? 0.62 : 1), 0.90 + hit.strength * 0.13);
    if (hit.rubber) this.play("rubber", hit.strength * 0.74, 0.88 + hit.strength * 0.19);
  }

  breakage(id: string, cue: "snap" | "shatter") {
    if (this.allowed(id + ":" + cue, 0.25)) this.play(cue, cue === "snap" ? 0.90 : 1, 1);
  }

  cabinet(cue: "latch" | "coin") {
    if (this.allowed(cue, 0.055)) this.play(cue, cue === "coin" ? 0.32 : 0.46, 1);
  }

  dispose() {
    this.enabled = false;
    this.discoActive = false;
    this.stopDisco();
    this.discoBuffer = undefined;
    this.context?.removeEventListener("statechange", this.syncDisco);
    this.stopVoices();
    this.buffers.clear();
    this.last.clear();
    this.bus?.disconnect();
    void this.context?.close().catch(() => {});
    this.bus = undefined;
    this.context = undefined;
  }

  setDisco(active: boolean) {
    this.discoActive = active;
    this.syncDisco();
  }

  private stopDisco() {
    const source = this.discoSource;
    this.discoSource = undefined;
    if (!source) return;
    source.stop();
    source.disconnect();
  }

  private canPlayDisco(ctx: AudioContext) {
    return this.context === ctx && ctx.state === "running" && this.enabled &&
      this.discoActive && !this.hidden && !this.settings.muted && this.settings.volume > 0;
  }

  private syncDisco = () => {
    const ctx = this.context;
    if (!ctx || !this.canPlayDisco(ctx)) {
      this.stopDisco();
      return;
    }
    if (this.discoSource) return;
    const pending = this.discoBuffer ??= fetch("/audio/man-cave-disco.mp3")
      .then((response) => {
        if (!response.ok) throw new Error("Disco audio unavailable");
        return response.arrayBuffer();
      }).then((bytes) => ctx.decodeAudioData(bytes));
    void pending.then((buffer) => {
      if (!this.canPlayDisco(ctx) || !this.bus || this.discoSource) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 0.28;
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      gain.connect(this.bus);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start();
      this.discoSource = source;
    }).catch(() => {
      if (this.discoBuffer === pending) this.discoBuffer = undefined;
    });
  };

  private applyGain() {
    if (!this.bus || !this.context) return;
    this.bus.gain.setTargetAtTime(this.settings.muted ? 0 : this.settings.volume ** 2, this.context.currentTime, 0.02);
  }

  private allowed(key: string, debounce: number) {
    if (!this.context || this.context.state !== "running" || !this.enabled || this.hidden ||
      this.settings.muted || this.settings.volume === 0) return false;
    const now = this.context.currentTime;
    if (now - (this.last.get(key) ?? -Infinity) < debounce) return false;
    this.last.set(key, now);
    return true;
  }

  private stopVoices() {
    for (const voice of this.voices) {
      try { voice.stop(); } catch { /* Already ended. */ }
    }
    this.voices.clear();
  }

  private play(cue: RoomCue, strength: number, pitch: number) {
    const ctx = this.context;
    if (!ctx || !this.bus) return;
    const variant = this.variation++ % 3;
    const key = cue + ":" + variant;
    let buffer = this.buffers.get(key);
    if (!buffer) {
      const sampleRate = 22050;
      const samples = renderCue(cue, variant, sampleRate);
      buffer = ctx.createBuffer(1, samples.length, sampleRate);
      buffer.getChannelData(0).set(samples);
      this.buffers.set(key, buffer);
    }
    if (this.voices.size >= MAX_VOICES) {
      const oldest = this.voices.values().next().value;
      if (oldest) {
        this.voices.delete(oldest);
        try { oldest.stop(); } catch { /* Already ended. */ }
      }
    }
    const input = ctx.createBufferSource();
    const amp = ctx.createGain();
    input.buffer = buffer;
    input.playbackRate.value = pitch * (0.97 + Math.random() * 0.06);
    amp.gain.value = strength * (0.23 + Math.random() * 0.035);
    input.connect(amp);
    amp.connect(this.bus);
    this.voices.add(input);
    input.onended = () => {
      this.voices.delete(input);
      input.disconnect();
      amp.disconnect();
    };
    input.start();
  }
}

export const roomAudio = new AudioManager();
