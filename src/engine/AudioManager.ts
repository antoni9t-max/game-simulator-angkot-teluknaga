import type { LevelId, RadioStationId } from '../types/game';

export const RADIO_STATIONS: Array<{ id: RadioStationId; label: string; short: string; bpm: number }> = [
  { id: 'off', label: 'Radio Mati', short: 'OFF', bpm: 0 },
  { id: 'fm', label: 'Radio FM Live', short: 'FM', bpm: 0 },
  { id: 'dangdut', label: 'Dangdut Koplo', short: 'Koplo', bpm: 128 },
  { id: 'pop', label: 'Pop Santai', short: 'Pop', bpm: 108 },
  { id: 'lofi', label: 'Lo-Fi Pantai', short: 'Lo-Fi', bpm: 84 },
  { id: 'jazz', label: 'Jazz Sore', short: 'Jazz', bpm: 96 },
];

// Public streaming URLs for Indonesian/chill live radio fallback; gracefully falls back to offline synth
const LIVE_FM_URLS = [
  'https://stream.radiojar.com/4ywdgup3bnzuv', // Prambors FM Jakarta (may require CORS/network)
  'https://ssg.streamingmurah.com:8110/stream',
];

function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  const chData: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) chData.push(buffer.getChannelData(c));
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, chData[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

/**
 * Generates and downloads a real offline-playable stereo .WAV track for an unlocked level!
 */
export async function downloadLevelTrackWav(levelId: LevelId, fileName: string): Promise<boolean> {
  try {
    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!OfflineCtx) return false;
    const sampleRate = 22050;
    const duration = 12;
    const octx = new OfflineCtx(2, sampleRate * duration, sampleRate);
    const master = octx.createGain();
    master.gain.value = 0.5;
    master.connect(octx.destination);

    const bpm = levelId === 'teluknaga' ? 128 : levelId === 'tangerang' ? 110 : 94;
    const stepSec = 60 / bpm / 2;
    const totalSteps = Math.floor(duration / stepSec);
    const roots =
      levelId === 'teluknaga'
        ? [110, 98, 87.31, 82.41]
        : levelId === 'tangerang'
        ? [130.81, 98, 110, 87.31]
        : [146.83, 196, 130.81, 110];

    for (let s = 0; s < totalSteps; s++) {
      const t = s * stepSec;
      const bar = Math.floor(s / 8) % 4;
      const beat = s % 8;

      if (beat === 0 || beat === 4) {
        const kick = octx.createOscillator();
        const kg = octx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(130, t);
        kick.frequency.exponentialRampToValueAtTime(42, t + 0.14);
        kg.gain.setValueAtTime(0.45, t);
        kg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        kick.connect(kg).connect(master);
        kick.start(t);
        kick.stop(t + 0.2);
      }

      const bass = octx.createOscillator();
      const bg = octx.createGain();
      bass.type = levelId === 'teluknaga' ? 'sawtooth' : 'triangle';
      bass.frequency.setValueAtTime(roots[bar] * (beat % 2 === 1 && levelId === 'teluknaga' ? 1.5 : 1), t);
      bg.gain.setValueAtTime(0.18, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 0.9);
      bass.connect(bg).connect(master);
      bass.start(t);
      bass.stop(t + stepSec);

      if (beat === 0 || beat === 2 || beat === 3 || beat === 5 || beat === 6) {
        const lead = octx.createOscillator();
        const lg = octx.createGain();
        const mult = [4, 4.76, 5.34, 4, 3.56, 4.76, 5.34, 6][beat];
        lead.type = levelId === 'banten' ? 'sine' : 'triangle';
        lead.frequency.setValueAtTime(roots[bar] * mult * 0.5, t);
        lg.gain.setValueAtTime(0.11, t);
        lg.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 0.95);
        lead.connect(lg).connect(master);
        lead.start(t);
        lead.stop(t + stepSec);
      }
    }

    const rendered = await octx.startRendering();
    const blob = encodeWavFromAudioBuffer(rendered);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

/**
 * Zero-dependency Web Audio API procedural sound synthesizer & Angkot Radio
 * + Indonesian Web Speech API passenger/NPC callout system.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private volume = 0.65;
  private radioVolume = 0.55;
  private muted = false;
  private unlocked = false;

  // Procedural Radio sequencer & Live FM audio element state
  private radioStation: RadioStationId = 'off';
  private radioTimer: number | null = null;
  private radioStep = 0;
  private fmAudio: HTMLAudioElement | null = null;
  private fmUrlIdx = 0;
  private onFmFallback: ((msg: string) => void) | null = null;

  // Indonesian Voice Callout state
  private voiceEnabled = true;
  private cachedIdVoice: SpeechSynthesisVoice | null = null;
  private lastVoiceTime = 0;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.radioStation !== 'off' && this.radioTimer === null) {
        this.startRadioLoop();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Dedicated Radio/Music bus (independently controllable by player!)
    this.radioGain = this.ctx.createGain();
    this.radioGain.gain.value = this.radioVolume * 0.65;
    this.radioGain.connect(this.masterGain);

    // Engine dual oscillator hum
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.04;
    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 260;

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 52;

    this.engineSub = this.ctx.createOscillator();
    this.engineSub.type = 'triangle';
    this.engineSub.frequency.value = 26;

    this.engineOsc.connect(engFilter);
    this.engineSub.connect(engFilter);
    engFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();
    this.engineSub.start();

    // Rain noise loop buffer
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const out = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) out[i] = Math.random() * 2 - 1;

    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;

    this.rainFilter = this.ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 1400;
    this.rainFilter.Q.value = 0.7;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;

    rainSrc.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSrc.start();

    this.unlocked = true;

    if (this.radioStation !== 'off') {
      this.startRadioLoop();
    }
  }

  setVolume(vol: number, muted: boolean): void {
    this.volume = vol;
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : vol, this.ctx.currentTime, 0.04);
    }
    if (this.fmAudio) {
      this.fmAudio.volume = muted ? 0 : Math.min(1, vol * this.radioVolume);
    }
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  setRadioVolume(vol: number): void {
    this.radioVolume = Math.max(0, Math.min(1, vol));
    if (this.radioGain && this.ctx) {
      this.radioGain.gain.setTargetAtTime(this.radioVolume * 0.65, this.ctx.currentTime, 0.04);
    }
    if (this.fmAudio) {
      this.fmAudio.volume = this.muted ? 0 : Math.min(1, this.volume * this.radioVolume);
    }
  }

  getRadioVolume(): number {
    return this.radioVolume;
  }

  setFmFallbackHandler(cb: (msg: string) => void): void {
    this.onFmFallback = cb;
  }

  setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  getVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  // ── Angkot Radio / Musik Sequencer & Live FM ───────────────────────────────
  setRadioStation(station: RadioStationId): void {
    this.radioStation = station;
    this.stopRadioLoop();
    this.stopFmStream();
    if (station === 'fm') {
      this.unlock();
      this.startFmStream();
      return;
    }
    if (station !== 'off') {
      this.unlock();
      this.radioStep = 0;
      this.startRadioLoop();
    }
  }

  private startFmStream(): void {
    this.stopFmStream();
    try {
      const audio = new Audio(LIVE_FM_URLS[this.fmUrlIdx % LIVE_FM_URLS.length]);
      audio.volume = this.muted ? 0 : Math.min(1, this.volume * this.radioVolume);
      audio.preload = 'none';
      const fallbackToSynth = () => {
        if (this.radioStation !== 'fm') return;
        this.stopFmStream();
        this.fmUrlIdx = (this.fmUrlIdx + 1) % LIVE_FM_URLS.length;
        this.radioStation = 'dangdut';
        this.startRadioLoop();
        this.onFmFallback?.('Stream FM offline/diblokir — beralih ke Dangdut Koplo lokal.');
      };
      audio.addEventListener('error', fallbackToSynth, { once: true });
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(fallbackToSynth);
      }
      this.fmAudio = audio;
    } catch {
      this.radioStation = 'dangdut';
      this.startRadioLoop();
      this.onFmFallback?.('Radio FM dialihkan ke Dangdut Koplo lokal.');
    }
  }

  private stopFmStream(): void {
    if (this.fmAudio) {
      this.fmAudio.pause();
      this.fmAudio.src = '';
      this.fmAudio = null;
    }
  }

  getRadioStation(): RadioStationId {
    return this.radioStation;
  }

  private stopRadioLoop(): void {
    if (this.radioTimer !== null) {
      window.clearInterval(this.radioTimer);
      this.radioTimer = null;
    }
  }

  private startRadioLoop(): void {
    this.stopRadioLoop();
    const spec = RADIO_STATIONS.find((s) => s.id === this.radioStation);
    if (!spec || spec.bpm <= 0) return;
    // 8th-note grid interval in ms
    const stepMs = Math.round((60 / spec.bpm / 2) * 1000);
    this.playRadioStep(this.radioStep++);
    this.radioTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      this.playRadioStep(this.radioStep++);
    }, stepMs);
  }

  private playTone(
    freq: number,
    dur: number,
    gainPeak: number,
    type: OscillatorType,
    when: number,
    cutoff = 2400
  ): void {
    if (!this.ctx || !this.radioGain) return;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(cutoff, when);
    g.gain.setValueAtTime(0.0008, when);
    g.gain.linearRampToValueAtTime(gainPeak, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, when + dur);
    osc.connect(filt);
    filt.connect(g);
    g.connect(this.radioGain);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  private playDrum(kind: 'kick' | 'snare' | 'kendang' | 'hat', when: number, level = 1): void {
    if (!this.ctx || !this.radioGain) return;
    if (kind === 'kick') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, when);
      osc.frequency.exponentialRampToValueAtTime(42, when + 0.14);
      g.gain.setValueAtTime(0.32 * level, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.16);
      osc.connect(g);
      g.connect(this.radioGain);
      osc.start(when);
      osc.stop(when + 0.18);
    } else if (kind === 'kendang') {
      // Classic bouncy Indonesian "tak / dut" percussion!
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const isDut = Math.random() > 0.45;
      osc.frequency.setValueAtTime(isDut ? 230 : 410, when);
      osc.frequency.exponentialRampToValueAtTime(isDut ? 95 : 220, when + 0.09);
      g.gain.setValueAtTime(0.24 * level, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.11);
      osc.connect(g);
      g.connect(this.radioGain);
      osc.start(when);
      osc.stop(when + 0.12);
    } else {
      const len = Math.floor(this.ctx.sampleRate * (kind === 'snare' ? 0.11 : 0.04));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'highpass';
      filt.frequency.value = kind === 'snare' ? 1200 : 5200;
      const g = this.ctx.createGain();
      g.gain.value = (kind === 'snare' ? 0.14 : 0.06) * level;
      src.connect(filt);
      filt.connect(g);
      g.connect(this.radioGain);
      src.start(when);
    }
  }

  private playRadioStep(step: number): void {
    if (!this.ctx || !this.radioGain) return;
    const now = this.ctx.currentTime;
    const bar = Math.floor(step / 8) % 4;
    const beat = step % 8;

    if (this.radioStation === 'dangdut') {
      // Upbeat Koplo groove: Am - G - F - E
      const bassRoots = [110, 98, 87.31, 82.41];
      const leads = [
        [440, 523.25, 493.88, 440, 392, 440, 523.25, 587.33],
        [392, 440, 493.88, 392, 329.63, 392, 440, 493.88],
        [349.23, 440, 523.25, 440, 349.23, 392, 440, 349.23],
        [329.63, 392, 493.88, 440, 329.63, 293.66, 329.63, 440],
      ];
      if (beat === 0 || beat === 4) this.playDrum('kick', now, 0.95);
      if (beat === 2 || beat === 5 || beat === 7) this.playDrum('kendang', now, 0.9);
      if (beat % 2 === 1) this.playDrum('hat', now, 0.7);
      const bFreq = bassRoots[bar] * (beat % 2 === 1 ? 1.5 : 1);
      this.playTone(bFreq, 0.18, 0.2, 'sawtooth', now, 600);
      if (beat === 0 || beat === 2 || beat === 3 || beat === 5 || beat === 6) {
        this.playTone(leads[bar][beat], 0.16, 0.085, 'square', now, 1800);
      }
    } else if (this.radioStation === 'pop') {
      // Sunny Pop Santai: C - G - Am - F
      const chords = [
        [261.63, 329.63, 392],
        [196, 246.94, 293.66],
        [220, 261.63, 329.63],
        [174.61, 220, 261.63],
      ];
      const bass = [130.81, 98, 110, 87.31];
      if (beat === 0 || beat === 4) this.playDrum('kick', now, 0.8);
      if (beat === 2 || beat === 6) this.playDrum('snare', now, 0.75);
      if (beat % 2 === 0) this.playDrum('hat', now, 0.6);
      if (beat === 0 || beat === 3 || beat === 6) {
        chords[bar].forEach((n) => this.playTone(n, 0.36, 0.055, 'triangle', now, 1900));
      }
      if (beat === 0 || beat === 4 || beat === 6) {
        this.playTone(bass[bar], 0.24, 0.16, 'triangle', now, 500);
      }
    } else if (this.radioStation === 'lofi') {
      // Chill Lo-Fi Pantai: Dm7 - G7 - Cmaj7 - Am7
      const chords = [
        [293.66, 349.23, 440, 523.25],
        [196, 246.94, 293.66, 349.23],
        [261.63, 329.63, 392, 493.88],
        [220, 261.63, 329.63, 392],
      ];
      if (beat === 0 || beat === 5) this.playDrum('kick', now, 0.6);
      if (beat === 4) this.playDrum('snare', now, 0.45);
      if (beat === 0) {
        chords[bar].forEach((n) => this.playTone(n, 1.3, 0.048, 'sine', now, 950));
      }
      if (beat === 2 || beat === 6) {
        this.playTone(chords[bar][beat % 4] * 1.0, 0.45, 0.04, 'sine', now, 1100);
      }
    } else if (this.radioStation === 'jazz') {
      // Smooth Jazz Sore Tangerang
      const walk = [
        [130.81, 146.83, 164.81, 174.61],
        [196, 174.61, 164.81, 146.83],
        [110, 130.81, 146.83, 155.56],
        [146.83, 130.81, 123.47, 98],
      ];
      const stabs = [
        [261.63, 329.63, 392, 466.16],
        [246.94, 293.66, 349.23, 440],
        [220, 261.63, 329.63, 392],
        [220, 293.66, 349.23, 440],
      ];
      if (beat % 2 === 0) {
        this.playTone(walk[bar][beat / 2], 0.34, 0.16, 'triangle', now, 520);
        this.playDrum('hat', now, 0.55);
      }
      if (beat === 0 || beat === 3 || beat === 6) {
        stabs[bar].forEach((n) => this.playTone(n, 0.28, 0.042, 'sine', now, 1500));
      }
    }
  }

  // ── Indonesian NPC & Passenger Voice Callouts ("Bang! Angkot, Bang!" / "Bang, kiri, Bang!") ──
  speakIndonesian(text: string, role: 'warga' | 'penumpang' | 'supir' = 'warga'): void {
    if (!this.voiceEnabled || this.muted) return;
    const now = performance.now();
    if (now - this.lastVoiceTime < 2200) return;
    this.lastVoiceTime = now;

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      if (!this.cachedIdVoice) {
        const voices = synth.getVoices();
        this.cachedIdVoice =
          voices.find((v) => /id[-_]ID/i.test(v.lang)) ??
          voices.find((v) => /^id/i.test(v.lang) || /indones/i.test(v.name)) ??
          null;
      }
      if (synth.speaking) {
        synth.cancel();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'id-ID';
      if (this.cachedIdVoice) utter.voice = this.cachedIdVoice;
      utter.volume = Math.min(1, Math.max(0.25, this.volume * 1.15));
      if (role === 'warga') {
        utter.pitch = 1.06 + Math.random() * 0.18;
        utter.rate = 1.08;
      } else if (role === 'penumpang') {
        utter.pitch = 0.94 + Math.random() * 0.18;
        utter.rate = 1.04;
      } else {
        utter.pitch = 0.9;
        utter.rate = 1.02;
      }
      synth.speak(utter);
    } catch {
      // Ignore speech synthesis errors on restricted devices
    }
  }

  // ── Vehicle & Environment SFX ──────────────────────────────────────────────
  updateEngine(rpmRatio: number, throttle: number, active: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineSub || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const baseFreq = 42 + rpmRatio * 105;
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
    const targetGain = active ? 0.045 + throttle * 0.065 + rpmRatio * 0.035 : 0.015;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  updateRain(intensity: number): void {
    if (!this.ctx || !this.rainGain) return;
    this.rainGain.gain.setTargetAtTime(intensity * 0.14, this.ctx.currentTime, 0.3);
  }

  playHorn(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [418, 524].forEach((freq) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq * 1.6;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.025);
      gain.gain.setValueAtTime(0.14, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.34);
      gain.gain.setValueAtTime(0.14, now + 0.52);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.65);
    });
  }

  playDoorToggle(opening: boolean): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 180 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 320 : 120, now + 0.26);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  playSignalTick(on: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 920 : 710, now);
    g.gain.setValueAtTime(0.045, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playFareChime(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.001, now + i * 0.08);
      g.gain.linearRampToValueAtTime(0.16, now + i * 0.08 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.38);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.4);
    });
  }

  playThunder(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const dur = 2.0;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const env = Math.exp(-i / (this.ctx.sampleRate * 0.55));
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  playBump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playWaterSplash(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.65);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.25));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1100, now);
    filt.frequency.exponentialRampToValueAtTime(340, now + 0.6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    src.connect(filt).connect(g).connect(this.masterGain);
    src.start(now);
  }

  playGearShift(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.065);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playBrakeScreech(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1920, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.16);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1750;
    filt.Q.value = 5.5;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(filt).connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playPotholeThud(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.12);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  dispose(): void {
    this.stopRadioLoop();
    this.stopFmStream();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
