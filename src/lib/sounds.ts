// Zero-delay Web Audio Buffer Engine for PhishDesk.
// Uses silence-trimmed, loudness-normalized MP3s pre-decoded into AudioBuffers
// (plus sample-level dead-air trimming) and crisp synthesized tactical cues.

export const AUDIO_FILES = {
  radar: '/assets/aistudio/trimmed/radar.mp3',
  radarPing: '/assets/aistudio/trimmed/radar_ping.mp3',
  shield: '/assets/aistudio/trimmed/shield.mp3',
  whoosh: '/assets/aistudio/trimmed/whoosh.mp3',
  click: '/assets/aistudio/trimmed/click.mp3',
} as const;

export type SoundName =
  | 'click'
  | 'tap'
  | 'nav'
  | 'whoosh'
  | 'radarPing'
  | 'radarBurst'
  | 'shieldActivate'
  | 'scanSweep'
  | 'scanTick'
  | 'complete'
  | 'safe'
  | 'suspicious'
  | 'alert'
  | 'error'
  | 'submit'
  | 'copy'
  | 'reset'
  | 'streak'
  | 'quizCorrect'
  | 'quizWrong'
  | 'toggleOn'
  | 'toggleOff';

export interface SoundMeta {
  id: SoundName;
  label: string;
  description: string;
  accent: 'primary' | 'secondary' | 'error';
  custom?: boolean;
  isNew?: boolean;
}

export const SOUND_CATALOG: SoundMeta[] = [
  { id: 'click', label: 'UI Click (Trimmed)', description: 'Zero-gap 70ms tactile click for buttons & options', accent: 'secondary', custom: true },
  { id: 'radarPing', label: 'Single Radar Ping', description: 'Tight 190ms sonar pulse extracted from your radar MP3', accent: 'primary', custom: true, isNew: true },
  { id: 'radarBurst', label: 'Radar Burst (Trimmed)', description: 'Dead-air stripped multi-ping radar sweep', accent: 'primary', custom: true },
  { id: 'shieldActivate', label: 'Shield Activation (Trimmed)', description: 'Trimmed & normalized energy shield power-up', accent: 'primary', custom: true },
  { id: 'whoosh', label: 'Cinematic Whoosh (Trimmed)', description: '288ms leading silence removed for instant transitions', accent: 'secondary', custom: true },
  { id: 'tap', label: 'Micro Option Tap', description: 'Ultra-snappy synthesized switch for tabs & filters', accent: 'secondary', isNew: true },
  { id: 'scanTick', label: 'Scan Progress Tick', description: 'Subtle milestone pulse at 25% / 50% / 75%', accent: 'primary', isNew: true },
  { id: 'complete', label: 'Scan 100% Complete', description: 'Clean emerald chime when processing finishes', accent: 'primary', isNew: true },
  { id: 'copy', label: 'Copy Snap', description: 'Crisp pop when copying links, IDs, or reports', accent: 'primary', isNew: true },
  { id: 'streak', label: 'Practice Streak', description: 'Rising harmonic arpeggio for streaks & combos', accent: 'primary', isNew: true },
  { id: 'error', label: 'Validation Error', description: 'Short low buzz for invalid links or empty fields', accent: 'error', isNew: true },
  { id: 'reset', label: 'Clear / Reset', description: 'Gentle downward tick for clearing filters & resets', accent: 'secondary', isNew: true },
  { id: 'safe', label: 'Verified Safe', description: 'Shield cue + harmonic safe chord', accent: 'primary' },
  { id: 'suspicious', label: 'Suspicious Warning', description: 'Cautious double-tone warning interval', accent: 'secondary' },
  { id: 'alert', label: 'High-Risk Threat Alert', description: 'Urgent radar warning + alarm pulse', accent: 'error' },
  { id: 'submit', label: 'Report Submitted', description: 'Shield activation + confirmation sweep', accent: 'primary' },
  { id: 'quizCorrect', label: 'Quiz Correct', description: 'Bright chime for accurate defense picks', accent: 'primary' },
  { id: 'quizWrong', label: 'Quiz Retry', description: 'Muted tone for incorrect answers', accent: 'error' },
];

type AudioFileKey = keyof typeof AUDIO_FILES;

/**
 * Strips any remaining leading/trailing silence at the PCM sample level
 * so playback starts at the exact first audible sample with zero latency.
 */
function trimBufferSilence(
  ctx: AudioContext,
  buffer: AudioBuffer,
  threshold = 0.004,
): AudioBuffer {
  const numChannels = buffer.numberOfChannels;
  const length = buffer.length;
  let startSample = 0;
  let endSample = length - 1;

  outerStart: for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      if (Math.abs(buffer.getChannelData(ch)[i]) > threshold) {
        startSample = Math.max(0, i - 8);
        break outerStart;
      }
    }
  }

  outerEnd: for (let i = length - 1; i > startSample; i--) {
    for (let ch = 0; ch < numChannels; ch++) {
      if (Math.abs(buffer.getChannelData(ch)[i]) > threshold) {
        endSample = Math.min(length - 1, i + 16);
        break outerEnd;
      }
    }
  }

  const trimmedLength = Math.max(1, endSample - startSample + 1);
  if (trimmedLength >= length - 32) return buffer;

  const trimmed = ctx.createBuffer(numChannels, trimmedLength, buffer.sampleRate);
  for (let ch = 0; ch < numChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = trimmed.getChannelData(ch);
    dst.set(src.subarray(startSample, endSample + 1));
  }
  return trimmed;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private scanTimer: number | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.7;
  private audioBuffers = new Map<AudioFileKey, AudioBuffer>();
  private loadingPromise: Promise<void> | null = null;
  private fallbackEls = new Map<AudioFileKey, HTMLAudioElement>();

  constructor() {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('phishdesk_sound_enabled');
      if (saved !== null) this.enabled = saved === 'true';
      const savedVol = window.localStorage.getItem('phishdesk_sound_volume');
      if (savedVol !== null) {
        const parsed = Number(savedVol);
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 1) {
          this.volume = parsed;
        }
      }

      // Immediately unlock AudioContext & preload decoded buffers on very first interaction
      const unlock = () => {
        this.ensureContext();
        this.preloadBuffers();
      };
      window.addEventListener('pointerdown', unlock, { passive: true, once: true });
      window.addEventListener('touchstart', unlock, { passive: true, once: true });
      window.addEventListener('keydown', unlock, { passive: true, once: true });

      // Begin pre-fetching raw fallback elements immediately
      (Object.keys(AUDIO_FILES) as AudioFileKey[]).forEach((key) => {
        const el = new Audio(AUDIO_FILES[key]);
        el.preload = 'auto';
        el.volume = this.volume;
        this.fallbackEls.set(key, el);
      });
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 0.85;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loadingPromise) {
      this.preloadBuffers();
    }
    return this.ctx;
  }

  private preloadBuffers(): void {
    if (this.loadingPromise || typeof window === 'undefined') return;
    const ctx = this.ctx;
    if (!ctx) return;

    this.loadingPromise = Promise.all(
      (Object.keys(AUDIO_FILES) as AudioFileKey[]).map(async (key) => {
        try {
          const res = await fetch(AUDIO_FILES[key]);
          if (!res.ok) return;
          const arrayBuf = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arrayBuf);
          this.audioBuffers.set(key, trimBufferSilence(ctx, decoded));
        } catch {
          // Fallback HTMLAudioElement stays available
        }
      }),
    ).then(() => undefined);
  }

  private playBuffer(key: AudioFileKey, volumeScale = 1, playbackRate = 1, startOffset = 0): void {
    if (typeof window === 'undefined') return;
    const ctx = this.ensureContext();
    const buf = this.audioBuffers.get(key);

    if (ctx && this.masterGain && buf) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = playbackRate;
        const gain = ctx.createGain();
        gain.gain.value = Math.max(0, Math.min(1.5, volumeScale));
        src.connect(gain);
        gain.connect(this.masterGain);
        src.start(ctx.currentTime + startOffset);
        return;
      } catch {
        // fall through to element fallback
      }
    }

    // Immediate fallback if buffer is still decoding on the very first millisecond
    try {
      const base = this.fallbackEls.get(key);
      const node = base ? (base.cloneNode(true) as HTMLAudioElement) : new Audio(AUDIO_FILES[key]);
      node.volume = Math.max(0, Math.min(1, this.volume * volumeScale));
      node.playbackRate = playbackRate;
      node.play().catch(() => {});
    } catch {
      // ignore autoplay block before gesture
    }
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    startOffset = 0,
    attack = 0.004,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.015);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('phishdesk_sound_enabled', String(next));
    }
    if (!next) {
      this.stopScanLoop();
    } else {
      this.play('toggleOn', true);
    }
  }

  public setVolume(next: number): void {
    this.volume = Math.max(0, Math.min(1, next));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.85, this.ctx.currentTime, 0.01);
    }
    this.fallbackEls.forEach((audio) => {
      audio.volume = this.volume;
    });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('phishdesk_sound_volume', String(this.volume));
    }
  }

  public startScanLoop(): void {
    if (!this.enabled) return;
    this.stopScanLoop();
    this.playBuffer('whoosh', 0.55, 1.15);
    this.playBuffer('radarPing', 0.85, 1);
    this.scanTimer = window.setInterval(() => {
      if (this.enabled) {
        this.playBuffer('radarPing', 0.6, 1.08);
      }
    }, 950);
  }

  public stopScanLoop(): void {
    if (this.scanTimer !== null) {
      window.clearInterval(this.scanTimer);
      this.scanTimer = null;
    }
  }

  public play(name: SoundName, force = false): void {
    if (!force && !this.enabled) return;

    switch (name) {
      case 'click':
        this.playBuffer('click', 0.85, 1.0);
        this.tone(1600, 900, 0.028, 'triangle', 0.07, 0, 0.002);
        break;

      case 'tap':
        // Instant zero-latency tactile tick for chips, tabs & filters
        this.tone(1240, 620, 0.04, 'sine', 0.14, 0, 0.002);
        this.playBuffer('click', 0.45, 1.18);
        break;

      case 'nav':
        this.playBuffer('whoosh', 0.45, 1.25);
        this.tone(680, 960, 0.06, 'sine', 0.08, 0, 0.003);
        break;

      case 'whoosh':
        this.playBuffer('whoosh', 0.85, 1.05);
        break;

      case 'radarPing':
        this.playBuffer('radarPing', 0.95, 1.0);
        break;

      case 'radarBurst':
        this.playBuffer('radar', 0.9, 1.0);
        break;

      case 'shieldActivate':
        this.playBuffer('shield', 0.9, 1.05);
        break;

      case 'scanTick':
        // Subtle crisp live progress milestone tick
        this.tone(880, 1180, 0.05, 'sine', 0.09, 0, 0.002);
        break;

      case 'complete':
        // Emerald 100% completion confirmation chime
        this.tone(659.25, 659.25, 0.14, 'sine', 0.16, 0, 0.003);
        this.tone(987.77, 1046.5, 0.24, 'sine', 0.18, 0.07, 0.003);
        break;

      case 'copy':
        this.tone(1040, 1560, 0.065, 'triangle', 0.13, 0, 0.002);
        this.playBuffer('click', 0.5, 1.28);
        break;

      case 'reset':
        this.tone(620, 310, 0.09, 'sine', 0.11, 0, 0.002);
        break;

      case 'streak':
        this.tone(523.25, 523.25, 0.11, 'triangle', 0.16, 0, 0.003);
        this.tone(659.25, 659.25, 0.12, 'triangle', 0.16, 0.065, 0.003);
        this.tone(783.99, 783.99, 0.14, 'triangle', 0.17, 0.13, 0.003);
        this.tone(1046.5, 1046.5, 0.24, 'sine', 0.19, 0.195, 0.003);
        break;

      case 'error':
        this.tone(190, 130, 0.14, 'sawtooth', 0.12, 0, 0.003);
        this.tone(150, 110, 0.16, 'triangle', 0.14, 0.09, 0.003);
        break;

      case 'toggleOn':
        this.playBuffer('shield', 0.65, 1.12);
        this.tone(660, 990, 0.09, 'sine', 0.11, 0, 0.003);
        break;

      case 'toggleOff':
        this.playBuffer('click', 0.7, 0.78);
        this.tone(480, 260, 0.08, 'sine', 0.09, 0, 0.003);
        break;

      case 'scanSweep':
        this.playBuffer('whoosh', 0.7, 1.15);
        this.playBuffer('radarPing', 0.85, 1.0);
        break;

      case 'safe':
        this.playBuffer('shield', 0.55, 1.08);
        this.tone(523.25, 523.25, 0.24, 'sine', 0.15, 0.0, 0.004);
        this.tone(659.25, 659.25, 0.28, 'sine', 0.15, 0.08, 0.004);
        this.tone(783.99, 783.99, 0.36, 'sine', 0.14, 0.16, 0.004);
        break;

      case 'suspicious':
        this.playBuffer('radarPing', 0.6, 0.88);
        this.tone(466.16, 440, 0.14, 'triangle', 0.18, 0.0, 0.003);
        this.tone(392, 370, 0.2, 'triangle', 0.17, 0.16, 0.003);
        break;

      case 'alert':
        this.playBuffer('radarPing', 0.7, 1.08);
        this.tone(880, 620, 0.13, 'sawtooth', 0.13, 0, 0.003);
        this.tone(880, 620, 0.13, 'sawtooth', 0.13, 0.15, 0.003);
        this.tone(220, 155, 0.28, 'triangle', 0.18, 0.31, 0.006);
        break;

      case 'submit':
        this.playBuffer('shield', 0.75, 1.05);
        this.tone(523.25, 659.25, 0.15, 'sine', 0.14, 0.04, 0.003);
        this.tone(783.99, 1046.5, 0.24, 'sine', 0.15, 0.14, 0.003);
        break;

      case 'quizCorrect':
        this.tone(587.33, 587.33, 0.12, 'sine', 0.17, 0, 0.003);
        this.tone(880, 880, 0.26, 'sine', 0.18, 0.075, 0.003);
        this.playBuffer('radarPing', 0.35, 1.35, 0.02);
        break;

      case 'quizWrong':
        this.playBuffer('click', 0.55, 0.7);
        this.tone(260, 190, 0.16, 'sawtooth', 0.1, 0, 0.003);
        this.tone(190, 155, 0.22, 'triangle', 0.14, 0.11, 0.003);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
