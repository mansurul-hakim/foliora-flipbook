/**
 * Zero-asset procedural Web Audio sound helper.
 * - Richer, slightly longer (~0.42s) multi-stage realistic paper page-flip sound
 * - Pure non-musical Calm Nature ambience (soft woodland breeze & gentle rain patter)
 *   with independent On/Off toggle and smooth volume slider.
 * Both are off by default until the user enables them.
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private flipEnabled = false;

  // Calm Nature Ambience nodes (pure organic wind/rain — zero music)
  private natureEnabled = false;
  private natureVolume = 0.45;
  private natureMasterGain: GainNode | null = null;
  private natureSources: AudioBufferSourceNode[] = [];
  private natureLfos: OscillatorNode[] = [];

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setEnabled(enabled: boolean): void {
    this.flipEnabled = enabled;
    if (enabled) {
      this.ensureContext();
    }
  }

  public setNatureVolume(volume: number): void {
    this.natureVolume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.natureMasterGain && this.natureEnabled) {
      const now = this.ctx.currentTime;
      this.natureMasterGain.gain.cancelScheduledValues(now);
      this.natureMasterGain.gain.setTargetAtTime(
        this.natureVolume * 0.34,
        now,
        0.08
      );
    }
  }

  public setNatureEnabled(enabled: boolean): void {
    this.natureEnabled = enabled;
    if (enabled) {
      this.startNatureLoop();
    } else {
      this.stopNatureLoop();
    }
  }

  public stopAll(): void {
    this.flipEnabled = false;
    this.setNatureEnabled(false);
  }

  private startNatureLoop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Tear down any previous loop cleanly before creating a fresh one
    this.stopNatureLoop(true);

    // 4-second seamless organic pink-brown noise buffer (zero loop click)
    const length = Math.floor(ctx.sampleRate * 4.0);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        b3 = 0.85 * b3 + white * 0.095;
        b4 = 0.55 * b4 + white * 0.14;
        out[i] = (b0 + b1 + b2 + b3 + b4) * 0.35;
      }
      // Crossfade last 0.15s with start for completely seamless loop
      const fade = Math.floor(ctx.sampleRate * 0.15);
      for (let i = 0; i < fade; i++) {
        const w = i / fade;
        out[length - fade + i] =
          out[length - fade + i] * (1 - w) + out[i] * w;
      }
    }

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(
      Math.max(0.001, this.natureVolume * 0.34),
      ctx.currentTime + 0.55
    );
    masterGain.connect(ctx.destination);
    this.natureMasterGain = masterGain;

    // Layer 1: Gentle warm woodland breeze breathing softly through leaves
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = buffer;
    breezeSrc.loop = true;

    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = 340;
    breezeFilter.Q.value = 0.72;

    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.65;

    const breezeLfo = ctx.createOscillator();
    breezeLfo.type = 'sine';
    breezeLfo.frequency.value = 0.085; // ~11.8s natural slow wind breath
    const breezeLfoDepth = ctx.createGain();
    breezeLfoDepth.gain.value = 145;
    breezeLfo.connect(breezeLfoDepth);
    breezeLfoDepth.connect(breezeFilter.frequency);

    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(masterGain);

    // Layer 2: Soft whisper-light rain / distant forest mist shimmer
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buffer;
    rainSrc.loop = true;
    rainSrc.playbackRate.value = 1.13;

    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 480;

    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 1750;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.36;

    const rainLfo = ctx.createOscillator();
    rainLfo.type = 'sine';
    rainLfo.frequency.value = 0.13;
    const rainLfoDepth = ctx.createGain();
    rainLfoDepth.gain.value = 0.11;
    rainLfo.connect(rainLfoDepth);
    rainLfoDepth.connect(rainGain.gain);

    rainSrc.connect(rainHp);
    rainHp.connect(rainLp);
    rainLp.connect(rainGain);
    rainGain.connect(masterGain);

    breezeSrc.start();
    rainSrc.start();
    breezeLfo.start();
    rainLfo.start();

    this.natureSources = [breezeSrc, rainSrc];
    this.natureLfos = [breezeLfo, rainLfo];
  }

  private stopNatureLoop(immediate = false): void {
    const oldSources = this.natureSources;
    const oldLfos = this.natureLfos;
    const oldMaster = this.natureMasterGain;
    this.natureSources = [];
    this.natureLfos = [];
    this.natureMasterGain = null;

    if (!oldMaster || !this.ctx) {
      for (const s of oldSources) {
        try {
          s.stop();
        } catch {
          // ignore
        }
      }
      for (const l of oldLfos) {
        try {
          l.stop();
        } catch {
          // ignore
        }
      }
      return;
    }

    const now = this.ctx.currentTime;
    const fadeSec = immediate ? 0.02 : 0.35;
    oldMaster.gain.cancelScheduledValues(now);
    oldMaster.gain.setValueAtTime(Math.max(oldMaster.gain.value, 0.0001), now);
    oldMaster.gain.linearRampToValueAtTime(0.0001, now + fadeSec);

    window.setTimeout(() => {
      for (const s of oldSources) {
        try {
          s.stop();
          s.disconnect();
        } catch {
          // ignore
        }
      }
      for (const l of oldLfos) {
        try {
          l.stop();
          l.disconnect();
        } catch {
          // ignore
        }
      }
      try {
        oldMaster.disconnect();
      } catch {
        // ignore
      }
    }, Math.ceil(fadeSec * 1000) + 40);
  }

  /**
   * Multi-stage realistic paper page-flip sound (~0.42s):
   * soft finger-lift rustle -> airy sheet sweep -> warm cushioned page settle.
   */
  public playPageFlip(): void {
    if (!this.flipEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.42;
    const sampleCount = Math.floor(ctx.sampleRate * duration);

    // Stage 1: Smooth paper lift & airy turn sweep (0.00s -> 0.34s)
    const swishBuf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const swishData = swishBuf.getChannelData(0);
    let lp1 = 0;
    let lp2 = 0;
    for (let i = 0; i < sampleCount; i++) {
      const t = i / sampleCount;
      // Gentle attack, sustained mid-arc paper sweep, silky decay
      const attack = Math.min(1, t / 0.14);
      const decay = Math.pow(Math.max(0, 1 - t), 0.72);
      const arc = 0.65 + 0.35 * Math.sin(t * Math.PI * 1.4);
      const env = attack * decay * arc;

      const white = Math.random() * 2 - 1;
      lp1 = lp1 * 0.62 + white * 0.38;
      lp2 = lp2 * 0.8 + lp1 * 0.2;
      // Slight subtle paper fiber crinkle near the start
      const crinkle = t < 0.22 ? (white - lp1) * 0.24 : 0;
      swishData[i] = (lp2 * 0.85 + crinkle) * env * 0.32;
    }

    const swishSrc = ctx.createBufferSource();
    swishSrc.buffer = swishBuf;

    const swishFilter = ctx.createBiquadFilter();
    swishFilter.type = 'bandpass';
    swishFilter.frequency.setValueAtTime(1950, now);
    swishFilter.frequency.exponentialRampToValueAtTime(840, now + 0.24);
    swishFilter.frequency.exponentialRampToValueAtTime(1180, now + duration);
    swishFilter.Q.value = 0.78;

    const swishGain = ctx.createGain();
    swishGain.gain.setValueAtTime(0.56, now);

    swishSrc.connect(swishFilter);
    swishFilter.connect(swishGain);
    swishGain.connect(ctx.destination);
    swishSrc.start(now);

    // Stage 2: Soft cushioned paper settle puff right as the sheet lands (~0.24s -> 0.42s)
    const settleDur = 0.19;
    const settleSamples = Math.floor(ctx.sampleRate * settleDur);
    const settleBuf = ctx.createBuffer(1, settleSamples, ctx.sampleRate);
    const settleData = settleBuf.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < settleSamples; i++) {
      const t = i / settleSamples;
      const env = Math.sin(t * Math.PI) * Math.pow(1 - t, 1.15);
      brown = brown * 0.88 + (Math.random() * 2 - 1) * 0.12;
      settleData[i] = brown * env * 0.28;
    }

    const settleSrc = ctx.createBufferSource();
    settleSrc.buffer = settleBuf;

    const settleFilter = ctx.createBiquadFilter();
    settleFilter.type = 'lowpass';
    settleFilter.frequency.setValueAtTime(440, now + 0.22);

    const settleGain = ctx.createGain();
    settleGain.gain.value = 0.5;

    settleSrc.connect(settleFilter);
    settleFilter.connect(settleGain);
    settleGain.connect(ctx.destination);
    settleSrc.start(now + 0.22);
  }
}

export const ambientAudio = new AmbientAudioEngine();
