// Hybrid audio engine using the uploaded PhishDesk MP3 sound effects
// paired with subtle Web Audio cues for threat verdicts and quiz feedback.

export const AUDIO_FILES = {
  radar: '/assets/aistudio/wefgf-radar-425737_8644538c.mp3',
  shield: '/assets/aistudio/vadim_makes_sound-sci-fi-energy-shield-activation-3-614162_eaf73bbc.mp3',
  whoosh: '/assets/aistudio/dragon-studio-whoosh-cinematic-376875_ea7eefa6.mp3',
  click: '/assets/aistudio/audley_fergine-ui-mouse-click-366460_e61d0f6c.mp3',
} as const;

export type SoundName =
  | 'click'
  | 'nav'
  | 'whoosh'
  | 'radarPing'
  | 'shieldActivate'
  | 'scanSweep'
  | 'safe'
  | 'suspicious'
  | 'alert'
  | 'submit'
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
}

export const SOUND_CATALOG: SoundMeta[] = [
  { id: 'radarPing', label: 'Radar Ping', description: 'Uploaded sonar pulse for scans & shield radar', accent: 'primary', custom: true },
  { id: 'shieldActivate', label: 'Shield Activation', description: 'Uploaded energy shield power-up cue', accent: 'primary', custom: true },
  { id: 'whoosh', label: 'Cinematic Whoosh', description: 'Uploaded transition swoosh for views & sweeps', accent: 'secondary', custom: true },
  { id: 'click', label: 'UI Mouse Click', description: 'Uploaded tactile click for buttons & filters', accent: 'secondary', custom: true },
  { id: 'safe', label: 'Verified Safe', description: 'Energy shield cue + harmonic safe chord', accent: 'primary' },
  { id: 'suspicious', label: 'Suspicious Warning', description: 'Cautious double-tone warning interval', accent: 'secondary' },
  { id: 'alert', label: 'High-Risk Threat Alert', description: 'Urgent radar warning + alarm pulse', accent: 'error' },
  { id: 'submit', label: 'Report Submitted', description: 'Shield activation + confirmation pulse', accent: 'primary' },
  { id: 'quizCorrect', label: 'Quiz Correct', description: 'Bright chime for accurate defense picks', accent: 'primary' },
  { id: 'quizWrong', label: 'Quiz Retry', description: 'Muted tone for incorrect answers', accent: 'error' },
];

type AudioFileKey = keyof typeof AUDIO_FILES;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private scanTimer: number | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.65;
  private buffers = new Map<AudioFileKey, HTMLAudioElement>();

  constructor() {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('phishdesk_sound_enabled');
      if (saved !== null) {
        this.enabled = saved === 'true';
      }
      const savedVol = window.localStorage.getItem('phishdesk_sound_volume');
      if (savedVol !== null) {
        const parsed = Number(savedVol);
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 1) {
          this.volume = parsed;
        }
      }
      this.preloadFiles();
    }
  }

  private preloadFiles(): void {
    (Object.keys(AUDIO_FILES) as AudioFileKey[]).forEach((key) => {
      const audio = new Audio(AUDIO_FILES[key]);
      audio.preload = 'auto';
      audio.volume = this.volume;
      this.buffers.set(key, audio);
    });
  }

  private playFile(key: AudioFileKey, volumeScale = 1, playbackRate = 1): void {
    if (typeof window === 'undefined') return;
    try {
      const src = AUDIO_FILES[key];
      const base = this.buffers.get(key);
      const node = base ? (base.cloneNode(true) as HTMLAudioElement) : new Audio(src);
      node.volume = Math.max(0, Math.min(1, this.volume * volumeScale));
      node.playbackRate = playbackRate;
      node.play().catch(() => {});
    } catch {
      // Ignore autoplay restriction errors before user gesture
    }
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
      this.masterGain.gain.setTargetAtTime(this.volume * 0.55, this.ctx.currentTime, 0.02);
    }
    this.buffers.forEach((audio) => {
      audio.volume = this.volume;
    });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('phishdesk_sound_volume', String(this.volume));
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 0.55;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    startOffset = 0,
    attack = 0.008,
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
    osc.stop(now + duration + 0.02);
  }

  public startScanLoop(): void {
    if (!this.enabled) return;
    this.stopScanLoop();
    this.playFile('whoosh', 0.65, 1.05);
    this.playFile('radar', 0.85, 1);
    this.scanTimer = window.setInterval(() => {
      if (this.enabled) {
        this.playFile('radar', 0.65, 1.04);
      }
    }, 1800);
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
        this.playFile('click', 0.75, 1);
        break;

      case 'nav':
        this.playFile('whoosh', 0.45, 1.15);
        break;

      case 'whoosh':
        this.playFile('whoosh', 0.85, 1);
        break;

      case 'radarPing':
        this.playFile('radar', 0.9, 1);
        break;

      case 'shieldActivate':
        this.playFile('shield', 0.9, 1);
        break;

      case 'toggleOn':
        this.playFile('shield', 0.65, 1.08);
        break;

      case 'toggleOff':
        this.playFile('click', 0.7, 0.8);
        break;

      case 'scanSweep':
        this.playFile('whoosh', 0.75, 1.0);
        this.playFile('radar', 0.8, 1.0);
        break;

      case 'safe':
        this.playFile('shield', 0.6, 1.05);
        this.tone(523.25, 523.25, 0.3, 'sine', 0.16, 0.08);
        this.tone(659.25, 659.25, 0.36, 'sine', 0.15, 0.16);
        this.tone(783.99, 783.99, 0.48, 'sine', 0.14, 0.24);
        break;

      case 'suspicious':
        this.playFile('radar', 0.55, 0.9);
        this.tone(466.16, 440, 0.18, 'triangle', 0.2, 0.05);
        this.tone(392, 370, 0.28, 'triangle', 0.18, 0.24);
        break;

      case 'alert':
        this.playFile('radar', 0.65, 1.05);
        this.tone(880, 620, 0.16, 'sawtooth', 0.13, 0, 0.01);
        this.tone(880, 620, 0.16, 'sawtooth', 0.13, 0.19, 0.01);
        this.tone(220, 155, 0.36, 'triangle', 0.2, 0.38, 0.02);
        break;

      case 'submit':
        this.playFile('shield', 0.8, 1);
        this.tone(523.25, 659.25, 0.18, 'sine', 0.14, 0.12);
        this.tone(783.99, 1046.5, 0.26, 'sine', 0.14, 0.24);
        break;

      case 'quizCorrect':
        this.playFile('shield', 0.55, 1.12);
        this.tone(587.33, 587.33, 0.16, 'sine', 0.18, 0.04);
        this.tone(880, 880, 0.32, 'sine', 0.18, 0.12);
        break;

      case 'quizWrong':
        this.playFile('click', 0.6, 0.72);
        this.tone(260, 195, 0.22, 'sawtooth', 0.1, 0);
        this.tone(195, 165, 0.26, 'triangle', 0.14, 0.14);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
