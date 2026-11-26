// Puno MusicLab · Autor: JYHH · 2026
export type InstrumentTimbre = 'zampona' | 'quena' | 'charango' | 'bombo' | 'saxofon';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sequenceTimer: number | null = null;
  private volume = 0.75;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setVolume(val: number) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public playMetronomeClick(accent: boolean) {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = accent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(accent ? 1180 : 780, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 620 : 440, now + 0.045);

    gain.gain.setValueAtTime(accent ? 0.55 : 0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playNote(freq: number, durationSec = 0.35, timbre: InstrumentTimbre = 'zampona') {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const now = ctx.currentTime;

    if (timbre === 'bombo') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(46, now + 0.18);
      gain.gain.setValueAtTime(0.75, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.34);
      return;
    }

    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    if (timbre === 'charango') {
      osc.type = 'triangle';
      subOsc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      subOsc.frequency.setValueAtTime(freq * 2, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(850, now + durationSec);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    } else if (timbre === 'saxofon') {
      osc.type = 'sawtooth';
      subOsc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      subOsc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.04);
      gain.gain.setValueAtTime(0.22, now + Math.max(0.05, durationSec - 0.06));
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    } else {
      // Zampona / Quena warm breathy tone
      osc.type = 'sine';
      subOsc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      subOsc.frequency.setValueAtTime(freq * 2.002, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(timbre === 'quena' ? 2100 : 1600, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.34, now + 0.045);
      gain.gain.setValueAtTime(0.28, now + Math.max(0.05, durationSec - 0.08));
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    }

    const subGain = ctx.createGain();
    subGain.gain.value = timbre === 'charango' ? 0.35 : 0.16;

    osc.connect(filter);
    subOsc.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    subOsc.start(now);
    osc.stop(now + durationSec + 0.03);
    subOsc.stop(now + durationSec + 0.03);
  }

  public stopSequence() {
    if (this.sequenceTimer !== null) {
      window.clearInterval(this.sequenceTimer);
      this.sequenceTimer = null;
    }
  }

  public playDemoForTimbre(timbre: InstrumentTimbre) {
    this.stopSequence();
    // Andean E minor pentatonic: E4, G4, A4, B4, D5, E5
    const notes =
      timbre === 'bombo'
        ? [110, 110, 110, 110, 110, 110]
        : [329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 493.88, 392.0];
    let idx = 0;
    this.playNote(notes[idx], 0.28, timbre);
    idx++;
    this.sequenceTimer = window.setInterval(() => {
      if (idx >= notes.length) {
        this.stopSequence();
        return;
      }
      this.playNote(notes[idx], 0.28, timbre);
      idx++;
    }, 290);
  }
}

export const soundEngine = new SoundEngine();

export const TRACK_MELODIES: Record<
  string,
  { notes: number[]; timbre: InstrumentTimbre; baseBpm: number; durationSec: number }
> = {
  'sikuri-taquile': {
    notes: [329.63, 392.0, 440.0, 493.88, 440.0, 392.0, 329.63, 293.66, 329.63, 440.0, 493.88, 587.33, 493.88, 440.0, 392.0, 329.63],
    timbre: 'zampona',
    baseBpm: 72,
    durationSec: 165,
  },
  'solo-arca': {
    notes: [392.0, 0, 493.88, 0, 392.0, 0, 329.63, 0, 440.0, 0, 587.33, 0, 440.0, 0, 329.63, 0],
    timbre: 'zampona',
    baseBpm: 72,
    durationSec: 165,
  },
  'huayno-charango': {
    notes: [440.0, 523.25, 659.25, 523.25, 440.0, 392.0, 329.63, 392.0, 440.0, 523.25, 587.33, 523.25, 440.0, 392.0, 440.0, 440.0],
    timbre: 'charango',
    baseBpm: 84,
    durationSec: 110,
  },
  'bombo-andino': {
    notes: [110, 110, 0, 110, 110, 110, 0, 110, 110, 110, 0, 110, 110, 110, 110, 0],
    timbre: 'bombo',
    baseBpm: 90,
    durationSec: 190,
  },
};
