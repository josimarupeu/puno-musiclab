export type JyhhInstrumentTimbre = 'zampona' | 'quena' | 'charango' | 'bombo' | 'saxofon';

class JyhhSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sequenceTimer: number | null = null;
  private volume = 0.75;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const JyhhAudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new JyhhAudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setVolume(jyhhVal: number) {
    this.volume = Math.max(0, Math.min(1, jyhhVal));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public playMetronomeClick(jyhhAccent: boolean) {
    const jyhhCtx = this.ensureContext();
    if (!this.masterGain) return;
    const jyhhNow = jyhhCtx.currentTime;
    const jyhhOsc = jyhhCtx.createOscillator();
    const jyhhGain = jyhhCtx.createGain();

    jyhhOsc.type = jyhhAccent ? 'triangle' : 'sine';
    jyhhOsc.frequency.setValueAtTime(jyhhAccent ? 1180 : 780, jyhhNow);
    jyhhOsc.frequency.exponentialRampToValueAtTime(jyhhAccent ? 620 : 440, jyhhNow + 0.045);

    jyhhGain.gain.setValueAtTime(jyhhAccent ? 0.55 : 0.32, jyhhNow);
    jyhhGain.gain.exponentialRampToValueAtTime(0.001, jyhhNow + 0.06);

    jyhhOsc.connect(jyhhGain);
    jyhhGain.connect(this.masterGain);
    jyhhOsc.start(jyhhNow);
    jyhhOsc.stop(jyhhNow + 0.065);
  }

  public playNote(jyhhFreq: number, jyhhDurationSec = 0.35, jyhhTimbre: JyhhInstrumentTimbre = 'zampona') {
    const jyhhCtx = this.ensureContext();
    if (!this.masterGain) return;
    const jyhhNow = jyhhCtx.currentTime;

    if (jyhhTimbre === 'bombo') {
      const jyhhOsc = jyhhCtx.createOscillator();
      const jyhhGain = jyhhCtx.createGain();
      jyhhOsc.type = 'sine';
      jyhhOsc.frequency.setValueAtTime(115, jyhhNow);
      jyhhOsc.frequency.exponentialRampToValueAtTime(46, jyhhNow + 0.18);
      jyhhGain.gain.setValueAtTime(0.75, jyhhNow);
      jyhhGain.gain.exponentialRampToValueAtTime(0.001, jyhhNow + 0.32);
      jyhhOsc.connect(jyhhGain);
      jyhhGain.connect(this.masterGain);
      jyhhOsc.start(jyhhNow);
      jyhhOsc.stop(jyhhNow + 0.34);
      return;
    }

    const jyhhOsc = jyhhCtx.createOscillator();
    const jyhhSubOsc = jyhhCtx.createOscillator();
    const jyhhFilter = jyhhCtx.createBiquadFilter();
    const jyhhGain = jyhhCtx.createGain();

    if (jyhhTimbre === 'charango') {
      jyhhOsc.type = 'triangle';
      jyhhSubOsc.type = 'sine';
      jyhhOsc.frequency.setValueAtTime(jyhhFreq, jyhhNow);
      jyhhSubOsc.frequency.setValueAtTime(jyhhFreq * 2, jyhhNow);
      jyhhFilter.type = 'lowpass';
      jyhhFilter.frequency.setValueAtTime(2400, jyhhNow);
      jyhhFilter.frequency.exponentialRampToValueAtTime(850, jyhhNow + jyhhDurationSec);
      jyhhGain.gain.setValueAtTime(0.001, jyhhNow);
      jyhhGain.gain.linearRampToValueAtTime(0.32, jyhhNow + 0.012);
      jyhhGain.gain.exponentialRampToValueAtTime(0.001, jyhhNow + jyhhDurationSec);
    } else if (jyhhTimbre === 'saxofon') {
      jyhhOsc.type = 'sawtooth';
      jyhhSubOsc.type = 'triangle';
      jyhhOsc.frequency.setValueAtTime(jyhhFreq, jyhhNow);
      jyhhSubOsc.frequency.setValueAtTime(jyhhFreq, jyhhNow);
      jyhhFilter.type = 'lowpass';
      jyhhFilter.frequency.setValueAtTime(1400, jyhhNow);
      jyhhGain.gain.setValueAtTime(0.001, jyhhNow);
      jyhhGain.gain.linearRampToValueAtTime(0.24, jyhhNow + 0.04);
      jyhhGain.gain.setValueAtTime(0.22, jyhhNow + Math.max(0.05, jyhhDurationSec - 0.06));
      jyhhGain.gain.exponentialRampToValueAtTime(0.001, jyhhNow + jyhhDurationSec);
    } else {
      jyhhOsc.type = 'sine';
      jyhhSubOsc.type = 'triangle';
      jyhhOsc.frequency.setValueAtTime(jyhhFreq, jyhhNow);
      jyhhSubOsc.frequency.setValueAtTime(jyhhFreq * 2.002, jyhhNow);
      jyhhFilter.type = 'lowpass';
      jyhhFilter.frequency.setValueAtTime(jyhhTimbre === 'quena' ? 2100 : 1600, jyhhNow);
      jyhhGain.gain.setValueAtTime(0.001, jyhhNow);
      jyhhGain.gain.linearRampToValueAtTime(0.34, jyhhNow + 0.045);
      jyhhGain.gain.setValueAtTime(0.28, jyhhNow + Math.max(0.05, jyhhDurationSec - 0.08));
      jyhhGain.gain.exponentialRampToValueAtTime(0.001, jyhhNow + jyhhDurationSec);
    }

    const jyhhSubGain = jyhhCtx.createGain();
    jyhhSubGain.gain.value = jyhhTimbre === 'charango' ? 0.35 : 0.16;

    jyhhOsc.connect(jyhhFilter);
    jyhhSubOsc.connect(jyhhSubGain);
    jyhhSubGain.connect(jyhhFilter);
    jyhhFilter.connect(jyhhGain);
    jyhhGain.connect(this.masterGain);

    jyhhOsc.start(jyhhNow);
    jyhhSubOsc.start(jyhhNow);
    jyhhOsc.stop(jyhhNow + jyhhDurationSec + 0.03);
    jyhhSubOsc.stop(jyhhNow + jyhhDurationSec + 0.03);
  }

  public stopSequence() {
    if (this.sequenceTimer !== null) {
      window.clearInterval(this.sequenceTimer);
      this.sequenceTimer = null;
    }
  }

  public playDemoForTimbre(jyhhTimbre: JyhhInstrumentTimbre) {
    this.stopSequence();
    const jyhhNotes =
      jyhhTimbre === 'bombo'
        ? [110, 110, 110, 110, 110, 110]
        : [329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 493.88, 392.0];
    let jyhhIdx = 0;
    this.playNote(jyhhNotes[jyhhIdx], 0.28, jyhhTimbre);
    jyhhIdx++;
    this.sequenceTimer = window.setInterval(() => {
      if (jyhhIdx >= jyhhNotes.length) {
        this.stopSequence();
        return;
      }
      this.playNote(jyhhNotes[jyhhIdx], 0.28, jyhhTimbre);
      jyhhIdx++;
    }, 290);
  }
}

export const jyhhSoundEngine = new JyhhSoundEngine();

export const JYHH_TRACK_MELODIES: Record<
  string,
  { notes: number[]; timbre: JyhhInstrumentTimbre; baseBpm: number; durationSec: number }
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
