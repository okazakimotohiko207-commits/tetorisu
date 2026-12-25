// Synthesized Web Audio API sound effects for crisp arcade feedback

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.55;

  setConfig(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainScale = 0.25,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    const peak = Math.max(0.001, this.volume * gainScale);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  move(): void {
    this.playTone(260, 240, 0.035, 'triangle', 0.11);
  }

  rotate(): void {
    this.playTone(420, 560, 0.055, 'sine', 0.16);
  }

  hold(): void {
    this.playTone(340, 480, 0.07, 'triangle', 0.15);
  }

  softDrop(): void {
    this.playTone(180, 140, 0.03, 'triangle', 0.09);
  }

  hardDrop(): void {
    this.playTone(190, 68, 0.1, 'triangle', 0.34);
    this.playTone(320, 110, 0.05, 'sine', 0.16);
  }

  lock(): void {
    this.playTone(150, 100, 0.055, 'triangle', 0.14);
  }

  clear(lines: number, combo: number): void {
    const pitchBoost = Math.pow(1.06, Math.min(combo, 10));
    if (lines >= 4) {
      // Tetris chord fanfare
      this.playTone(523.25 * pitchBoost, 523.25 * pitchBoost, 0.18, 'triangle', 0.25, 0);
      this.playTone(659.25 * pitchBoost, 659.25 * pitchBoost, 0.2, 'triangle', 0.23, 0.045);
      this.playTone(783.99 * pitchBoost, 783.99 * pitchBoost, 0.24, 'triangle', 0.24, 0.09);
      this.playTone(1046.5 * pitchBoost, 1046.5 * pitchBoost, 0.32, 'sine', 0.24, 0.14);
    } else if (lines === 3) {
      this.playTone(440 * pitchBoost, 440 * pitchBoost, 0.14, 'triangle', 0.22, 0);
      this.playTone(554.37 * pitchBoost, 554.37 * pitchBoost, 0.16, 'triangle', 0.2, 0.05);
      this.playTone(659.25 * pitchBoost, 659.25 * pitchBoost, 0.2, 'sine', 0.2, 0.1);
    } else if (lines === 2) {
      this.playTone(392 * pitchBoost, 392 * pitchBoost, 0.12, 'triangle', 0.2, 0);
      this.playTone(523.25 * pitchBoost, 523.25 * pitchBoost, 0.16, 'sine', 0.2, 0.05);
    } else {
      this.playTone(350 * pitchBoost, 460 * pitchBoost, 0.11, 'sine', 0.18);
    }
  }

  tSpin(): void {
    this.playTone(587.33, 880, 0.16, 'sine', 0.24, 0);
    this.playTone(880, 1174.66, 0.22, 'triangle', 0.22, 0.06);
  }

  garbageIn(): void {
    this.playTone(165, 92, 0.16, 'sawtooth', 0.16);
    this.playTone(125, 70, 0.18, 'triangle', 0.2, 0.04);
  }

  countdown(finalGo: boolean): void {
    if (finalGo) {
      this.playTone(880, 1046.5, 0.24, 'triangle', 0.26);
      this.playTone(587.33, 587.33, 0.18, 'sine', 0.18);
    } else {
      this.playTone(440, 440, 0.1, 'triangle', 0.2);
    }
  }

  victory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.26, 'triangle', 0.22, idx * 0.09);
    });
  }

  defeat(): void {
    this.playTone(329.63, 293.66, 0.24, 'triangle', 0.2, 0);
    this.playTone(261.63, 196.0, 0.36, 'triangle', 0.2, 0.14);
  }
}

export const soundEngine = new SoundEngine();
