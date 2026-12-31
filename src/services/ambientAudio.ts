/*!
 * Foliora Flipbook — Procedural Audio & Environment Soundscape Engine
 * Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 * All rights reserved.
 */
import type { LightingMode } from '../types/book';

/**
 * Zero-asset, ultra-lightweight (~0 KB media files, 100% offline) procedural Web Audio engine:
 * - Intimate, slow, velvety real-paper page flip (clear, realistic volume — zero "rifle" crack!)
 * - Environment-aware, 100% organic, ZERO-piano-tone Village Nature Soundscapes:
 *   - Day (`window` / `room`): Clearly audible calm countryside air, silky stereo-drifting
 *     breeze & fluttering tree leaves, sparse fast-gliding village birds & breathy distant dove.
 *   - Evening (`lamp`): Warm twilight breeze & leaves, early distant crickets, rare dusk bird.
 *   - Night (`candle` / `dark`): Cozy audible village night with breathing jhi-jhi poka chorus,
 *     independent stereo field crickets, organic distant pond frog, and smooth cool night breeze.
 */

export type SoundscapeProfile = 'day' | 'evening' | 'night';

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function getSoundscapeProfile(mode: LightingMode): SoundscapeProfile {
  if (mode === 'candle' || mode === 'dark') return 'night';
  if (mode === 'lamp') return 'evening';
  return 'day';
}

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private flipEnabled = false;

  // Environment-aware Village Ambience state
  private natureEnabled = false;
  private natureVolume = 0.55;
  private activeProfile: SoundscapeProfile = 'day';
  private natureSessionId = 0;

  private natureMasterGain: GainNode | null = null;
  private ambientBusInput: GainNode | null = null;
  private natureSources: AudioBufferSourceNode[] = [];
  private natureTimers: number[] = [];

  // Multi-layered Wind & Tree-Leaves Nodes
  private airBedGain: GainNode | null = null;
  private breezeBodyGain: GainNode | null = null;
  private breezeBodyFilter: BiquadFilterNode | null = null;
  private breezePan: StereoPannerNode | null = null;
  private leafRustleGain: GainNode | null = null;
  private leafRustleFilter: BiquadFilterNode | null = null;
  private leafPan: StereoPannerNode | null = null;

  // Night Jhi-Jhi Chorus Nodes
  private nightChorusGain: GainNode | null = null;

  // Cached short noise buffer for breathy dove / frog / bird air transients
  private breathNoiseBuf: AudioBuffer | null = null;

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

  private getBreathNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.breathNoiseBuf && this.breathNoiseBuf.sampleRate === ctx.sampleRate) {
      return this.breathNoiseBuf;
    }
    const len = Math.floor(ctx.sampleRate * 2.0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.96 * b0 + w * 0.14;
      b1 = 0.82 * b1 + w * 0.24;
      out[i] = (b0 + b1) * 0.85;
    }
    this.breathNoiseBuf = buf;
    return buf;
  }

  private computeMasterGain(): number {
    if (this.natureVolume <= 0.001) return 0.0001;
    // Perceptual curve so 40-60% is comfortably audible and 100% is rich & full without clipping
    return Math.pow(this.natureVolume, 0.82) * 1.28;
  }

  public setEnabled(enabled: boolean): void {
    this.flipEnabled = enabled;
    if (enabled) {
      this.ensureContext();
    }
  }

  public setEnvironmentMode(mode: LightingMode): void {
    const nextProfile = getSoundscapeProfile(mode);
    if (nextProfile === this.activeProfile) return;
    this.activeProfile = nextProfile;
    if (this.natureEnabled) {
      // Smoothly crossfade into the new environment's Day / Dusk / Night soundscape
      this.startNatureAmbience();
    }
  }

  public setNatureVolume(volume: number): void {
    this.natureVolume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.natureMasterGain && this.natureEnabled) {
      const now = this.ctx.currentTime;
      this.natureMasterGain.gain.cancelScheduledValues(now);
      this.natureMasterGain.gain.setTargetAtTime(
        this.computeMasterGain(),
        now,
        0.1
      );
    }
  }

  public setNatureEnabled(enabled: boolean): void {
    this.natureEnabled = enabled;
    if (enabled) {
      this.startNatureAmbience();
    } else {
      this.stopNatureAmbience();
    }
  }

  public stopAll(): void {
    this.flipEnabled = false;
    this.setNatureEnabled(false);
  }

  private scheduleTimer(
    sessionId: number,
    delayMs: number,
    fn: () => void
  ): void {
    const id = window.setTimeout(() => {
      this.natureTimers = this.natureTimers.filter((t) => t !== id);
      if (!this.natureEnabled || this.natureSessionId !== sessionId) return;
      fn();
    }, delayMs);
    this.natureTimers.push(id);
  }

  private clearAllTimers(): void {
    for (const id of this.natureTimers) {
      window.clearTimeout(id);
    }
    this.natureTimers = [];
  }

  /**
   * Generates a silky, seamless stereo warm pink-brown noise buffer normalized to full clean RMS.
   */
  private createSeamlessAirBuffer(
    ctx: AudioContext,
    durationSec: number
  ): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.996 * b0 + white * 0.032;
        b1 = 0.98 * b1 + white * 0.044;
        b2 = 0.92 * b2 + white * 0.068;
        b3 = 0.74 * b3 + white * 0.095;
        out[i] = (b0 + b1 + b2 + b3) * 0.58;
      }
      const fade = Math.floor(ctx.sampleRate * 0.45);
      for (let i = 0; i < fade; i++) {
        const w = i / fade;
        out[length - fade + i] =
          out[length - fade + i] * (1 - w) + out[i] * w;
      }
    }
    return buffer;
  }

  /**
   * Generates an organic stereo rustling-leaves buffer: pink air modulated by
   * multi-rate slow + fluttering micro-envelopes so wind through branches sounds like
   * real leaves brushing together (never flat rain or TV static!).
   */
  private createSeamlessLeafFlutterBuffer(
    ctx: AudioContext,
    durationSec: number
  ): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buffer.getChannelData(ch);
      let p0 = 0;
      let p1 = 0;
      let flutterEnv = 0.6;
      let flutterTarget = 0.6;
      let flutterStep = 0;
      const phaseOffset = ch * 2.13;

      for (let i = 0; i < length; i++) {
        const t = i / ctx.sampleRate;
        // Organic irregular flutter (branches & leaf clusters shifting every 45–160ms)
        if (--flutterStep <= 0) {
          flutterStep = Math.floor(ctx.sampleRate * randRange(0.045, 0.165));
          flutterTarget = randRange(0.32, 1.15);
        }
        flutterEnv += (flutterTarget - flutterEnv) * 0.0028;

        // Gentle breathing wave across canopy
        const sway =
          0.74 +
          0.18 * Math.sin(t * 0.95 + phaseOffset) +
          0.12 * Math.sin(t * 2.35 + phaseOffset * 1.7);

        const white = Math.random() * 2 - 1;
        p0 = 0.94 * p0 + white * 0.16;
        p1 = 0.68 * p1 + white * 0.34;

        out[i] = (p0 * 0.55 + p1 * 0.45) * flutterEnv * sway * 0.72;
      }

      const fade = Math.floor(ctx.sampleRate * 0.5);
      for (let i = 0; i < fade; i++) {
        const w = i / fade;
        out[length - fade + i] =
          out[length - fade + i] * (1 - w) + out[i] * w;
      }
    }
    return buffer;
  }

  private startNatureAmbience(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopNatureAmbience(false);
    const sessionId = ++this.natureSessionId;
    const profile = this.activeProfile;

    // Gentle transparent limiter prevents clipping even at 100% volume while keeping sound rich
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 18;
    limiter.ratio.value = 3.2;
    limiter.attack.value = 0.012;
    limiter.release.value = 0.24;
    limiter.connect(ctx.destination);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(
      this.computeMasterGain(),
      ctx.currentTime + 1.1
    );
    masterGain.connect(limiter);
    this.natureMasterGain = masterGain;

    // ------------------------------------------------------------------
    // Layer 1A: Warm Audible Open-Countryside Air Bed (calm, natural room tone)
    // ------------------------------------------------------------------
    const airBuf = this.createSeamlessAirBuffer(ctx, 11.3);
    const leafBuf = this.createSeamlessLeafFlutterBuffer(ctx, 14.9);

    const airBedSrc = ctx.createBufferSource();
    airBedSrc.buffer = airBuf;
    airBedSrc.loop = true;

    const airBedHp = ctx.createBiquadFilter();
    airBedHp.type = 'highpass';
    airBedHp.frequency.value = 75;

    const airBedLp = ctx.createBiquadFilter();
    airBedLp.type = 'lowpass';
    airBedLp.frequency.value = 420;

    const airBedGain = ctx.createGain();
    airBedGain.gain.value = profile === 'night' ? 0.14 : 0.17;

    airBedSrc.connect(airBedHp);
    airBedHp.connect(airBedLp);
    airBedLp.connect(airBedGain);
    airBedGain.connect(masterGain);

    // ------------------------------------------------------------------
    // Layer 1B: Smooth Passing Breeze Body ("halka batasher dhaka")
    // Gently swells & glides left-to-right when a breeze passes outside
    // ------------------------------------------------------------------
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = airBuf;
    breezeSrc.loop = true;
    breezeSrc.playbackRate.value = 0.91;

    const breezeBodyFilter = ctx.createBiquadFilter();
    breezeBodyFilter.type = 'bandpass';
    breezeBodyFilter.frequency.value = 260;
    breezeBodyFilter.Q.value = 0.72;

    const breezeLp = ctx.createBiquadFilter();
    breezeLp.type = 'lowpass';
    breezeLp.frequency.value = 680;

    const breezeBodyGain = ctx.createGain();
    breezeBodyGain.gain.value = 0.09;

    const breezePan =
      typeof ctx.createStereoPanner === 'function'
        ? ctx.createStereoPanner()
        : null;

    breezeSrc.connect(breezeBodyFilter);
    breezeBodyFilter.connect(breezeLp);
    breezeLp.connect(breezeBodyGain);
    if (breezePan) {
      breezePan.pan.value = -0.15;
      breezeBodyGain.connect(breezePan);
      breezePan.connect(masterGain);
    } else {
      breezeBodyGain.connect(masterGain);
    }

    // ------------------------------------------------------------------
    // Layer 1C: Realistic Rustling Tree Leaves ("gach norle patar shobdo")
    // Multi-rate organic leaf flutter — quiet whisper at rest, lush rustle in a breeze!
    // ------------------------------------------------------------------
    const leafSrc = ctx.createBufferSource();
    leafSrc.buffer = leafBuf;
    leafSrc.loop = true;

    const leafHp = ctx.createBiquadFilter();
    leafHp.type = 'highpass';
    leafHp.frequency.value = 520;

    const leafRustleFilter = ctx.createBiquadFilter();
    leafRustleFilter.type = 'bandpass';
    leafRustleFilter.frequency.value = 1420;
    leafRustleFilter.Q.value = 0.78;

    const leafTopLp = ctx.createBiquadFilter();
    leafTopLp.type = 'lowpass';
    leafTopLp.frequency.value = 3400;

    const leafRustleGain = ctx.createGain();
    leafRustleGain.gain.value = profile === 'night' ? 0.045 : 0.068;

    const leafPan =
      typeof ctx.createStereoPanner === 'function'
        ? ctx.createStereoPanner()
        : null;

    leafSrc.connect(leafHp);
    leafHp.connect(leafRustleFilter);
    leafRustleFilter.connect(leafTopLp);
    leafTopLp.connect(leafRustleGain);
    if (leafPan) {
      leafPan.pan.value = 0.12;
      leafRustleGain.connect(leafPan);
      leafPan.connect(masterGain);
    } else {
      leafRustleGain.connect(masterGain);
    }

    airBedSrc.start();
    breezeSrc.start();
    leafSrc.start();
    this.natureSources = [airBedSrc, breezeSrc, leafSrc];
    this.airBedGain = airBedGain;
    this.breezeBodyGain = breezeBodyGain;
    this.breezeBodyFilter = breezeBodyFilter;
    this.breezePan = breezePan;
    this.leafRustleGain = leafRustleGain;
    this.leafRustleFilter = leafRustleFilter;
    this.leafPan = leafPan;

    // ------------------------------------------------------------------
    // Layer 2 (Night & Evening only): Rich Distant Jhi-Jhi Poka Chorus Bed
    // Dual stereo-offset natural insect bands — clearly audible & cozy!
    // ------------------------------------------------------------------
    if (profile === 'night' || profile === 'evening') {
      const chorusSrcL = ctx.createBufferSource();
      chorusSrcL.buffer = leafBuf;
      chorusSrcL.loop = true;
      chorusSrcL.playbackRate.value = 1.12;

      const chorusBpL = ctx.createBiquadFilter();
      chorusBpL.type = 'bandpass';
      chorusBpL.frequency.value = 4150;
      chorusBpL.Q.value = 7.5;

      const chorusSrcR = ctx.createBufferSource();
      chorusSrcR.buffer = airBuf;
      chorusSrcR.loop = true;
      chorusSrcR.playbackRate.value = 1.24;

      const chorusBpR = ctx.createBiquadFilter();
      chorusBpR.type = 'bandpass';
      chorusBpR.frequency.value = 4720;
      chorusBpR.Q.value = 8.5;

      const chorusLp = ctx.createBiquadFilter();
      chorusLp.type = 'lowpass';
      chorusLp.frequency.value = 5600;

      const nightChorusGain = ctx.createGain();
      nightChorusGain.gain.value = profile === 'night' ? 0.24 : 0.085;

      chorusSrcL.connect(chorusBpL);
      chorusBpL.connect(chorusLp);
      chorusSrcR.connect(chorusBpR);
      chorusBpR.connect(chorusLp);
      chorusLp.connect(nightChorusGain);
      nightChorusGain.connect(masterGain);

      chorusSrcL.start();
      chorusSrcR.start();
      this.natureSources.push(chorusSrcL, chorusSrcR);
      this.nightChorusGain = nightChorusGain;

      this.runNightChorusBreath(sessionId, profile);
    }

    // ------------------------------------------------------------------
    // Shared Outdoor Far-Field Bus (soft natural open-air acoustics — zero musical reverb!)
    // ------------------------------------------------------------------
    const ambientBus = ctx.createGain();
    ambientBus.gain.value = 1.0;

    const airLp = ctx.createBiquadFilter();
    airLp.type = 'lowpass';
    airLp.frequency.value = profile === 'night' ? 5200 : 4500;

    const delayL = ctx.createDelay(0.5);
    delayL.delayTime.value = 0.14;
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 1800;
    const echoGain = ctx.createGain();
    echoGain.gain.value = 0.15;

    ambientBus.connect(airLp);
    airLp.connect(masterGain);
    airLp.connect(delayL);
    delayL.connect(echoLp);
    echoLp.connect(echoGain);
    echoGain.connect(masterGain);

    this.ambientBusInput = ambientBus;

    // Gentle first tree-breeze arrives in 5–10s so user immediately feels smooth swaying trees,
    // then unhurried natural breezes every ~30–68 seconds!
    this.scheduleTimer(sessionId, randRange(5000, 10000), () =>
      this.runSmoothTreeBreezeCycle(sessionId, profile)
    );

    if (profile === 'day') {
      this.scheduleTimer(sessionId, randRange(1200, 2800), () =>
        this.runDaySmallBirdCycle(sessionId)
      );
      this.scheduleTimer(sessionId, randRange(10000, 19000), () =>
        this.runBreathyDoveCycle(sessionId, 1.0)
      );
    } else if (profile === 'evening') {
      this.scheduleTimer(sessionId, randRange(1000, 2600), () =>
        this.runNightCricketCycle(sessionId, -0.58, 4180, 0.72)
      );
      this.scheduleTimer(sessionId, randRange(6500, 14000), () =>
        this.runDaySmallBirdCycle(sessionId, 0.65)
      );
    } else {
      // Authentic Village Night (Candlelight / Dark Room):
      // Two independent far-garden jhi-jhi crickets + rare organic distant pond frog
      this.scheduleTimer(sessionId, randRange(600, 1800), () =>
        this.runNightCricketCycle(sessionId, -0.66, 4180, 1.0)
      );
      this.scheduleTimer(sessionId, randRange(3200, 6500), () =>
        this.runNightCricketCycle(sessionId, 0.62, 4520, 0.82)
      );
      this.scheduleTimer(sessionId, randRange(14000, 28000), () =>
        this.runNightPondFrogCycle(sessionId)
      );
    }
  }

  /**
   * Smooth, realistic passing wind & swaying tree-leaves cycle:
   * 1. Soft air current swells first and drifts gently across stereo left <-> right
   * 2. ~0.75s later, canopy leaves catch the gust and rustle smoothly with natural pitch lift
   * 3. Gentle secondary breeze breath, then long silky fade back to serene village stillness
   */
  private runSmoothTreeBreezeCycle(
    sessionId: number,
    profile: SoundscapeProfile
  ): void {
    if (
      !this.natureEnabled ||
      this.natureSessionId !== sessionId ||
      !this.ctx ||
      !this.airBedGain ||
      !this.breezeBodyGain ||
      !this.breezeBodyFilter ||
      !this.leafRustleGain ||
      !this.leafRustleFilter
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const isNight = profile === 'night';
    const intensity = randRange(0.55, 1.0);
    const riseSec = randRange(3.8, 5.8);
    const holdSec = randRange(1.8, 3.6);
    const fallSec = randRange(5.6, 8.8);
    const leafLag = 0.75;

    // Gentle stereo wind travel (passes from one side of the trees to the other!)
    const startPan = Math.random() > 0.5 ? -0.52 : 0.52;
    const endPan = -startPan * randRange(0.65, 1.0);
    if (this.breezePan) {
      this.breezePan.pan.setValueAtTime(startPan, now);
      this.breezePan.pan.linearRampToValueAtTime(
        endPan,
        now + riseSec + holdSec + fallSec * 0.7
      );
    }
    if (this.leafPan) {
      this.leafPan.pan.setValueAtTime(startPan * 0.85, now + leafLag);
      this.leafPan.pan.linearRampToValueAtTime(
        endPan * 0.9,
        now + leafLag + riseSec + holdSec + fallSec * 0.7
      );
    }

    const breezePeak = (isNight ? 0.28 : 0.38) * (0.65 + intensity * 0.55);
    const leafPeak = (isNight ? 0.22 : 0.34) * (0.65 + intensity * 0.6);

    // 1. Air body swells smoothly first
    this.airBedGain.gain.setTargetAtTime(
      (isNight ? 0.2 : 0.26) + intensity * 0.08,
      now,
      riseSec * 0.48
    );
    this.breezeBodyGain.gain.setTargetAtTime(breezePeak, now, riseSec * 0.45);
    this.breezeBodyFilter.frequency.setTargetAtTime(
      320 + intensity * 190,
      now,
      riseSec * 0.5
    );

    // 2. Tree leaves catch the breeze slightly after the air arrives -> ultra-realistic swaying!
    this.leafRustleGain.gain.setTargetAtTime(
      leafPeak,
      now + leafLag,
      riseSec * 0.46
    );
    this.leafRustleFilter.frequency.setTargetAtTime(
      1680 + intensity * 560,
      now + leafLag,
      riseSec * 0.52
    );

    // 3. Soft settling back to calm open air
    const fallAt = now + riseSec + holdSec;
    this.airBedGain.gain.setTargetAtTime(
      isNight ? 0.14 : 0.17,
      fallAt,
      fallSec * 0.46
    );
    this.breezeBodyGain.gain.setTargetAtTime(0.085, fallAt, fallSec * 0.44);
    this.breezeBodyFilter.frequency.setTargetAtTime(255, fallAt, fallSec * 0.5);
    this.leafRustleGain.gain.setTargetAtTime(
      isNight ? 0.045 : 0.068,
      fallAt + 0.5,
      fallSec * 0.45
    );
    this.leafRustleFilter.frequency.setTargetAtTime(
      1380,
      fallAt + 0.5,
      fallSec * 0.5
    );

    // Unhurried calm pause (~32 to 72 seconds) before the next passing tree breeze
    const calmWaitMs = randRange(32000, 72000);
    this.scheduleTimer(
      sessionId,
      (riseSec + holdSec + fallSec) * 1000 + calmWaitMs,
      () => this.runSmoothTreeBreezeCycle(sessionId, profile)
    );
  }

  /**
   * Slowly breathes the far-off nighttime jhi-jhi poka chorus so it feels alive & natural.
   */
  private runNightChorusBreath(
    sessionId: number,
    profile: SoundscapeProfile
  ): void {
    if (
      !this.natureEnabled ||
      this.natureSessionId !== sessionId ||
      !this.ctx ||
      !this.nightChorusGain
    ) {
      return;
    }
    const base = profile === 'night' ? 0.24 : 0.085;
    const target = base * randRange(0.7, 1.32);
    const durSec = randRange(6, 14);
    this.nightChorusGain.gain.setTargetAtTime(
      target,
      this.ctx.currentTime,
      durSec * 0.4
    );
    this.scheduleTimer(sessionId, durSec * 1000, () =>
      this.runNightChorusBreath(sessionId, profile)
    );
  }

  private createAmbientPanner(ctx: AudioContext, pan: number): AudioNode {
    if (!this.ambientBusInput) return ctx.destination;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      panner.connect(this.ambientBusInput);
      return panner;
    }
    return this.ambientBusInput;
  }

  /**
   * Bio-acoustic fast-gliding bird syrinx chirp:
   * Always sweeps rapidly across high bird frequencies (2.6kHz–4.4kHz) with micro pitch inflection
   * and tiny breathy air attack — sounds 100% like a real outdoor bird, NEVER like a piano key!
   */
  private playBirdChirp(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    dur: number,
    fStart: number,
    fPeak: number,
    fEnd: number,
    peakGain: number,
    trillHz = 0,
    trillDepth = 0
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(fPeak, startTime + dur * 0.36);
    osc.frequency.exponentialRampToValueAtTime(fEnd, startTime + dur);

    if (trillHz > 0 && trillDepth > 0) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = trillHz;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = trillDepth;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(startTime);
      lfo.stop(startTime + dur + 0.03);
    }

    const env = ctx.createGain();
    const atk = Math.min(dur * 0.25, 0.018);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.0005, peakGain),
      startTime + atk
    );
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.03);

    // Subtle organic air-puff overtone (removes pure synthetic sine smoothness!)
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = this.getBreathNoiseBuffer(ctx);
    const airBp = ctx.createBiquadFilter();
    airBp.type = 'bandpass';
    airBp.frequency.value = (fStart + fPeak) * 0.52;
    airBp.Q.value = 6.5;
    const airEnv = ctx.createGain();
    airEnv.gain.setValueAtTime(0.0001, startTime);
    airEnv.gain.linearRampToValueAtTime(peakGain * 0.28, startTime + atk);
    airEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    airSrc.connect(airBp);
    airBp.connect(airEnv);
    airEnv.connect(dest);
    airSrc.start(startTime, Math.random() * 1.1, dur + 0.02);
  }

  /**
   * Sparse, realistic distant village small birds ("theke theke pakhir kichirmichir"):
   * Strictly fast, organic high-register chirps — ZERO steady musical/piano notes!
   */
  private triggerDaySmallBird(panOverride?: number, volScale = 1): void {
    if (!this.ctx || !this.ambientBusInput) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.04;
    const pan = panOverride ?? randRange(-0.82, 0.82);
    const dest = this.createAmbientPanner(ctx, pan);

    const distFilter = ctx.createBiquadFilter();
    distFilter.type = 'lowpass';
    distFilter.frequency.value = randRange(3400, 4400);
    distFilter.connect(dest);

    const vol = randRange(0.11, 0.19) * volScale;
    const motif = Math.floor(Math.random() * 5);

    if (motif === 0) {
      // Crisp quick distant garden sparrow chirp ("cheep!")
      const f = randRange(3100, 3950);
      this.playBirdChirp(
        ctx,
        distFilter,
        now,
        randRange(0.055, 0.085),
        f * 0.78,
        f * 1.24,
        f * 0.82,
        vol
      );
    } else if (motif === 1) {
      // Quick double sparrow/tailorbird ("chwit-chwit")
      const f = randRange(3250, 4100);
      this.playBirdChirp(
        ctx,
        distFilter,
        now,
        0.062,
        f * 0.76,
        f * 1.22,
        f * 0.84,
        vol
      );
      this.playBirdChirp(
        ctx,
        distFilter,
        now + randRange(0.11, 0.17),
        0.068,
        f * 0.82,
        f * 1.28,
        f * 0.86,
        vol * 0.86
      );
    } else if (motif === 2) {
      // Rapid 3-chirp village bulbul flutter (fast sweeping glides — non-musical!)
      const f = randRange(2750, 3450);
      this.playBirdChirp(
        ctx,
        distFilter,
        now,
        0.072,
        f * 0.74,
        f * 1.18,
        f * 0.9,
        vol * 0.92
      );
      this.playBirdChirp(
        ctx,
        distFilter,
        now + 0.095,
        0.068,
        f * 0.92,
        f * 1.32,
        f * 0.84,
        vol
      );
      this.playBirdChirp(
        ctx,
        distFilter,
        now + 0.19,
        0.095,
        f * 1.05,
        f * 0.78,
        f * 0.68,
        vol * 0.78
      );
    } else if (motif === 3) {
      // Soft rapid leaf-warbler / weaver trill
      const f = randRange(3200, 4050);
      this.playBirdChirp(
        ctx,
        distFilter,
        now,
        randRange(0.11, 0.16),
        f * 1.12,
        f * 0.88,
        f * 0.72,
        vol * 0.84,
        randRange(32, 46),
        randRange(140, 240)
      );
    } else {
      // Natural 3-to-4 peep far-off kichirmichir chatter
      const f = randRange(2900, 3650);
      let t = now;
      const count = Math.random() > 0.5 ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const d = randRange(0.045, 0.072);
        const s = randRange(0.9, 1.14);
        this.playBirdChirp(
          ctx,
          distFilter,
          t,
          d,
          f * s * 0.78,
          f * s * 1.24,
          f * s * 0.82,
          vol * randRange(0.65, 0.96)
        );
        t += d + randRange(0.055, 0.115);
      }
    }
  }

  private runDaySmallBirdCycle(sessionId: number, volScale = 1): void {
    if (!this.natureEnabled || this.natureSessionId !== sessionId) return;

    const pan = randRange(-0.8, 0.8);
    this.triggerDaySmallBird(pan, volScale);

    // Occasional soft distant answer from another tree (34% chance)
    if (Math.random() < 0.34) {
      this.scheduleTimer(sessionId, randRange(750, 1950), () => {
        this.triggerDaySmallBird(
          -pan * randRange(0.5, 0.95),
          volScale * randRange(0.55, 0.82)
        );
      });
    }

    // Calm natural spacing ("ektu por por"): 6s to 18s
    const nextMs = randRange(6000, 18000);
    this.scheduleTimer(sessionId, nextMs, () =>
      this.runDaySmallBirdCycle(sessionId, volScale)
    );
  }

  /**
   * 100% Noise-Driven Breathy Village Dove ("ghughu") — ZERO sine-wave / piano tone!
   * Sculpted purely from narrow-bandpass filtered breath noise with subtle 24Hz throat flutter.
   */
  private playBreathyCoo(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    dur: number,
    freqHz: number,
    peakGain: number
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getBreathNoiseBuffer(ctx);
    src.loop = true;

    const bp1 = ctx.createBiquadFilter();
    bp1.type = 'bandpass';
    bp1.frequency.setValueAtTime(freqHz * 0.93, startTime);
    bp1.frequency.exponentialRampToValueAtTime(
      freqHz * 1.05,
      startTime + dur * 0.42
    );
    bp1.frequency.exponentialRampToValueAtTime(
      freqHz * 0.89,
      startTime + dur
    );
    bp1.Q.value = 18;

    const bp2 = ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.value = freqHz;
    bp2.Q.value = 11;

    // Subtle organic throat trill (24Hz AM) makes it sound like a living feathered dove!
    const tremGain = ctx.createGain();
    tremGain.gain.value = 0.82;
    const tremOsc = ctx.createOscillator();
    tremOsc.frequency.value = randRange(22, 28);
    const tremDepth = ctx.createGain();
    tremDepth.gain.value = 0.18;
    tremOsc.connect(tremDepth);
    tremDepth.connect(tremGain.gain);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + dur * 0.32);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    src.connect(bp1);
    bp1.connect(bp2);
    bp2.connect(tremGain);
    tremGain.connect(env);
    env.connect(dest);

    src.start(startTime, Math.random() * 1.2, dur + 0.04);
    tremOsc.start(startTime);
    tremOsc.stop(startTime + dur + 0.04);
  }

  private runBreathyDoveCycle(sessionId: number, volScale = 1): void {
    if (
      !this.natureEnabled ||
      this.natureSessionId !== sessionId ||
      !this.ctx ||
      !this.ambientBusInput
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime + 0.05;
    const dest = this.createAmbientPanner(ctx, randRange(-0.74, 0.74));
    const base = randRange(440, 495);
    const v = randRange(0.28, 0.42) * volScale;

    // Soft breathy 3-syllable village wood-dove ("ghu ... ghu-ghuuu")
    this.playBreathyCoo(ctx, dest, now, 0.34, base * 0.96, v * 0.8);
    this.playBreathyCoo(ctx, dest, now + 0.56, 0.24, base * 1.05, v);
    this.playBreathyCoo(ctx, dest, now + 0.86, 0.46, base * 0.92, v * 0.76);

    this.scheduleTimer(sessionId, randRange(28000, 58000), () =>
      this.runBreathyDoveCycle(sessionId, volScale)
    );
  }

  /**
   * Authentic Village Night Cricket / Jhi-Jhi Poka stridulation:
   * Crisp high-frequency wing-rubbing micro-pulses ("chri-chri-chri"), ZERO musical pitch.
   */
  private playCricketChirp(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    carrierHz: number,
    peakGain: number
  ): void {
    const pulses = Math.random() > 0.35 ? 4 : 3;
    const pulseDur = 0.023;
    const pulseGap = 0.018;
    const totalDur = pulses * (pulseDur + pulseGap) + 0.04;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(carrierHz, startTime);
    osc.frequency.linearRampToValueAtTime(
      carrierHz * 0.992,
      startTime + totalDur
    );

    const harm = ctx.createOscillator();
    harm.type = 'sine';
    harm.frequency.value = carrierHz * 1.5;
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.16;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);

    let t = startTime;
    for (let i = 0; i < pulses; i++) {
      const pGain = peakGain * (i === 0 ? 0.78 : i === pulses - 1 ? 0.72 : 1.0);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(pGain, t + 0.005);
      env.gain.linearRampToValueAtTime(0.0001, t + pulseDur);
      t += pulseDur + pulseGap;
    }

    osc.connect(env);
    harm.connect(harmGain);
    harmGain.connect(env);
    env.connect(dest);

    osc.start(startTime);
    harm.start(startTime);
    osc.stop(startTime + totalDur + 0.03);
    harm.stop(startTime + totalDur + 0.03);
  }

  private runNightCricketCycle(
    sessionId: number,
    panBase: number,
    baseHz: number,
    volScale: number
  ): void {
    if (
      !this.natureEnabled ||
      this.natureSessionId !== sessionId ||
      !this.ctx ||
      !this.ambientBusInput
    ) {
      return;
    }

    const ctx = this.ctx;
    const pan = panBase + randRange(-0.14, 0.14);
    const dest = this.createAmbientPanner(ctx, pan);

    const cricketLp = ctx.createBiquadFilter();
    cricketLp.type = 'lowpass';
    cricketLp.frequency.value = 4900;
    cricketLp.connect(dest);

    const chirpCount = Math.floor(randRange(2, 5.9));
    const cadence = randRange(0.55, 0.86);
    const hz = baseHz * randRange(0.985, 1.015);
    const vol = randRange(0.085, 0.145) * volScale;

    let t = ctx.currentTime + 0.04;
    for (let i = 0; i < chirpCount; i++) {
      this.playCricketChirp(
        ctx,
        cricketLp,
        t,
        hz * randRange(0.996, 1.004),
        vol * randRange(0.85, 1.08)
      );
      t += cadence * randRange(0.94, 1.06);
    }

    const phraseMs = chirpCount * cadence * 1000;
    const restMs =
      Math.random() < 0.38 ? randRange(2000, 4800) : randRange(5800, 14500);
    this.scheduleTimer(sessionId, phraseMs + restMs, () =>
      this.runNightCricketCycle(sessionId, panBase, baseHz, volScale)
    );
  }

  /**
   * 100% Organic Noise-Croak Distant Village Pond Frog (zero piano/sine owl!):
   * Sculpted from raspy pulse-modulated filtered noise ("krrk ... krrk") far away in the night.
   */
  private runNightPondFrogCycle(sessionId: number): void {
    if (
      !this.natureEnabled ||
      this.natureSessionId !== sessionId ||
      !this.ctx ||
      !this.ambientBusInput
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime + 0.05;
    const dest = this.createAmbientPanner(ctx, randRange(-0.76, 0.76));
    const f = randRange(260, 340);
    const vol = randRange(0.18, 0.28);

    const calls = Math.random() > 0.45 ? 2 : 1;
    for (let i = 0; i < calls; i++) {
      const start = now + i * randRange(0.62, 0.85);
      const dur = randRange(0.18, 0.25);

      const src = ctx.createBufferSource();
      src.buffer = this.getBreathNoiseBuffer(ctx);
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f * 0.85, start);
      bp.frequency.exponentialRampToValueAtTime(f * 1.18, start + dur * 0.6);
      bp.frequency.exponentialRampToValueAtTime(f * 0.96, start + dur);
      bp.Q.value = 9.5;

      // Rapid 36Hz raspy amphibian croak pulse modulation
      const raspGain = ctx.createGain();
      raspGain.gain.value = 0.55;
      const raspOsc = ctx.createOscillator();
      raspOsc.frequency.value = randRange(32, 40);
      const raspDepth = ctx.createGain();
      raspDepth.gain.value = 0.45;
      raspOsc.connect(raspDepth);
      raspDepth.connect(raspGain.gain);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(vol * (i === 0 ? 1 : 0.8), start + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      src.connect(bp);
      bp.connect(raspGain);
      raspGain.connect(env);
      env.connect(dest);

      src.start(start, Math.random() * 1.0, dur + 0.03);
      raspOsc.start(start);
      raspOsc.stop(start + dur + 0.03);
    }

    this.scheduleTimer(sessionId, randRange(28000, 62000), () =>
      this.runNightPondFrogCycle(sessionId)
    );
  }

  private stopNatureAmbience(immediate = false): void {
    this.natureSessionId++;
    this.clearAllTimers();

    const oldSources = this.natureSources;
    const oldMaster = this.natureMasterGain;
    this.natureSources = [];
    this.natureMasterGain = null;
    this.ambientBusInput = null;
    this.airBedGain = null;
    this.breezeBodyGain = null;
    this.breezeBodyFilter = null;
    this.breezePan = null;
    this.leafRustleGain = null;
    this.leafRustleFilter = null;
    this.leafPan = null;
    this.nightChorusGain = null;

    if (!oldMaster || !this.ctx) {
      for (const s of oldSources) {
        try {
          s.stop();
        } catch {
          // ignore
        }
      }
      return;
    }

    const now = this.ctx.currentTime;
    const fadeSec = immediate ? 0.03 : 0.6;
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
      try {
        oldMaster.disconnect();
      } catch {
        // ignore
      }
    }, Math.ceil(fadeSec * 1000) + 60);
  }

  /**
   * Slow, velvety, clearly audible real-book page-flip sound (~0.60s):
   * - Smooth 150ms fade-in & warm cotton-paper spectrum (ZERO sharp "rifle" crack!)
   * - Properly RMS-normalized so the gentle paper glide is comfortably heard on speakers & phones
   */
  public playPageFlip(): void {
    if (!this.flipEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = randRange(0.56, 0.64);
    const pitchVar = randRange(0.94, 1.06);
    const sampleCount = Math.floor(ctx.sampleRate * dur);

    // Pure velvety smoothed paper-friction noise normalized cleanly for crisp, soft presence
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let peak = 0.0001;

    for (let i = 0; i < sampleCount; i++) {
      const t = i / sampleCount;

      // Ultra-smooth slow bell envelope: soft fingertip lift -> unhurried airy arc -> feather settle
      const smoothBell = Math.pow(Math.sin(t * Math.PI), 1.65);
      const paperWave =
        0.78 +
        0.15 * Math.sin(t * Math.PI * 2.15 - 0.3) +
        0.07 * Math.sin(t * 17.5 * pitchVar);

      const white = Math.random() * 2 - 1;
      s1 = s1 * 0.85 + white * 0.15;
      s2 = s2 * 0.72 + s1 * 0.28;
      s3 = s3 * 0.52 + s2 * 0.48;

      const sample = s3 * smoothBell * paperWave;
      data[i] = sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }

    // Normalize smoothed buffer peak cleanly to 0.85 (fixes overly quiet attenuation!)
    const norm = 0.85 / peak;
    for (let i = 0; i < sampleCount; i++) {
      data[i] *= norm;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    // Clean warm paper body (no muddy thump, no harsh crackle)
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 360 * pitchVar;
    hp.Q.value = 0.65;

    // Slow smooth resonant air-formant sweep following the page-turn arc
    const bodyBp = ctx.createBiquadFilter();
    bodyBp.type = 'bandpass';
    bodyBp.frequency.setValueAtTime(1180 * pitchVar, now);
    bodyBp.frequency.exponentialRampToValueAtTime(
      1580 * pitchVar,
      now + dur * 0.34
    );
    bodyBp.frequency.exponentialRampToValueAtTime(
      780 * pitchVar,
      now + dur * 0.78
    );
    bodyBp.frequency.exponentialRampToValueAtTime(560 * pitchVar, now + dur);
    bodyBp.Q.value = 0.72;

    // Gentle high roll-off keeps paper velvety & silky
    const warmLp = ctx.createBiquadFilter();
    warmLp.type = 'lowpass';
    warmLp.frequency.setValueAtTime(2450 * pitchVar, now);
    warmLp.frequency.exponentialRampToValueAtTime(1600 * pitchVar, now + dur);

    // Clear, comfortable, tactile real-book gain envelope
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.56, now + dur * 0.25);
    gain.gain.setValueAtTime(0.56, now + dur * 0.54);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(hp);
    hp.connect(bodyBp);
    bodyBp.connect(warmLp);
    warmLp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }
}

export const ambientAudio = new AmbientAudioEngine();
