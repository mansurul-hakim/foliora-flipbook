/**
 * Zero-asset procedural Web Audio sound helper.
 * Produces an ultra-subtle realistic paper-rustle sound on page flips when enabled.
 * Always off unless the user explicitly enables Sound Effects.
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled && !this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (enabled && this.ctx?.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public playPageFlip(): void {
    if (!this.enabled || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const ctx = this.ctx;
    const duration = 0.19;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Shaped filtered noise mimicking crisp paper sliding across paper
    let last = 0;
    for (let i = 0; i < sampleCount; i++) {
      const t = i / sampleCount;
      const envelope = Math.sin(t * Math.PI) * Math.pow(1 - t, 0.65);
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * envelope * 0.22;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(920, ctx.currentTime + duration);
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.value = 0.45;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  }
}

export const ambientAudio = new AmbientAudioEngine();
