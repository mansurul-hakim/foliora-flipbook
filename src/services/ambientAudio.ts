/*!
 * Foliora Flipbook — Procedural Audio & Environment Soundscape Engine
 * Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 * All rights reserved.
 */
import type { LightingMode } from '../types/book';

/**
 * Zero-asset, ultra-lightweight (~0 KB media files, 100% offline) procedural Web Audio engine:
 * - Intimate, slow, velvety real-paper page flip (exact classic soft cotton-paper glide)
 * - Crystal-clean, ZERO-hiss ("no sho-sho / no rain") Environment-Aware Village Soundscapes:
 *   - Day (`window` / `room`): Pure quiet stillness between calls, clear natural small birds,
 *     occasional breathy village cuckoo (kokil) & wood-dove (ghughu), and rare soft passing
 *     breeze + swaying tree leaves that fade completely back to silence.
 *   - Evening (`lamp`): Peaceful dusk stillness with gentle early crickets, fading dove/birds,
 *     and rare soft evening breeze.
 *   - Night (`candle` / `dark`): Pure crisp village night — zero static hiss — layered with
 *     independent stereo jhi-jhi poka / field crickets, occasional breathy distant woodland owl
 *     & pond frog, and rare cool night tree breeze.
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
  private natureVolume = 0.58;
  private activeProfile: SoundscapeProfile = 'day';
  private natureSessionId = 0;

  private natureMasterGain: GainNode | null = null;
  private ambientBusInput: GainNode | null = null;
  private natureSources: AudioBufferSourceNode[] = [];
  private natureTimers: number[] = [];

  // Passing Breeze & Tree-Leaves Nodes (stay at 0.0001 pure silence between breezes!)
  private breezeBodyGain: GainNode | null = null;
  private breezeBodyFilter: BiquadFilterNode | null = null;
  private breezePan: StereoPannerNode | null = null;
  private leafRustleGain: GainNode | null = null;
  private leafRustleFilter: BiquadFilterNode | null = null;
  private leafPan: StereoPannerNode | null = null;

  // Cached short breath noise buffer for bird air attacks, dove, cuckoo, owl & frog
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
    if (
      this.breathNoiseBuf &&
      this.breathNoiseBuf.sampleRate === ctx.sampleRate
    ) {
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
    // Clear, natural dynamic range across slider without distortion
    return Math.pow(this.natureVolume, 0.85) * 1.18;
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
   * Generates a silky, warm pink-brown air buffer used strictly during occasional breezes.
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
        out[i] = (b0 + b1 + b2 + b3) * 0.56;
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
   * Generates an organic stereo fluttering tree-leaves buffer (only heard softly during breezes).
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
        if (--flutterStep <= 0) {
          flutterStep = Math.floor(ctx.sampleRate * randRange(0.05, 0.17));
          flutterTarget = randRange(0.32, 1.12);
        }
        flutterEnv += (flutterTarget - flutterEnv) * 0.0028;

        const sway =
          0.74 +
          0.18 * Math.sin(t * 0.92 + phaseOffset) +
          0.12 * Math.sin(t * 2.25 + phaseOffset * 1.7);

        const white = Math.random() * 2 - 1;
        p0 = 0.94 * p0 + white * 0.16;
        p1 = 0.72 * p1 + white * 0.28;

        out[i] = (p0 * 0.6 + p1 * 0.4) * flutterEnv * sway * 0.68;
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

    // Gentle transparent limiter keeps volume natural and distortion-free
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 18;
    limiter.ratio.value = 3.0;
    limiter.attack.value = 0.012;
    limiter.release.value = 0.24;
    limiter.connect(ctx.destination);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(
      this.computeMasterGain(),
      ctx.currentTime + 0.9
    );
    masterGain.connect(limiter);
    this.natureMasterGain = masterGain;

    // ------------------------------------------------------------------
    // Layer 1: Occasional Soft Passing Breeze & Swaying Tree Leaves ONLY
    // Starts & rests at 0.0001 (PURE SILENCE — ZERO constant "sho-sho" / rain sound!)
    // ------------------------------------------------------------------
    const airBuf = this.createSeamlessAirBuffer(ctx, 11.3);
    const leafBuf = this.createSeamlessLeafFlutterBuffer(ctx, 14.9);

    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = airBuf;
    breezeSrc.loop = true;
    breezeSrc.playbackRate.value = 0.9;

    const breezeBodyFilter = ctx.createBiquadFilter();
    breezeBodyFilter.type = 'bandpass';
    breezeBodyFilter.frequency.value = 230;
    breezeBodyFilter.Q.value = 0.8;

    const breezeLp = ctx.createBiquadFilter();
    breezeLp.type = 'lowpass';
    breezeLp.frequency.value = 500;

    const breezeBodyGain = ctx.createGain();
    breezeBodyGain.gain.value = 0.0001;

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

    const leafSrc = ctx.createBufferSource();
    leafSrc.buffer = leafBuf;
    leafSrc.loop = true;

    const leafHp = ctx.createBiquadFilter();
    leafHp.type = 'highpass';
    leafHp.frequency.value = 560;

    const leafRustleFilter = ctx.createBiquadFilter();
    leafRustleFilter.type = 'bandpass';
    leafRustleFilter.frequency.value = 1220;
    leafRustleFilter.Q.value = 0.95;

    // Strict 2100Hz lowpass guarantees smooth swaying leaves — NEVER rain/static hiss!
    const leafTopLp = ctx.createBiquadFilter();
    leafTopLp.type = 'lowpass';
    leafTopLp.frequency.value = 2100;

    const leafRustleGain = ctx.createGain();
    leafRustleGain.gain.value = 0.0001;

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

    breezeSrc.start();
    leafSrc.start();
    this.natureSources = [breezeSrc, leafSrc];
    this.breezeBodyGain = breezeBodyGain;
    this.breezeBodyFilter = breezeBodyFilter;
    this.breezePan = breezePan;
    this.leafRustleGain = leafRustleGain;
    this.leafRustleFilter = leafRustleFilter;
    this.leafPan = leafPan;

    // ------------------------------------------------------------------
    // Shared Far-Field Outdoor Bus (crisp natural distance without continuous noise)
    // ------------------------------------------------------------------
    const ambientBus = ctx.createGain();
    ambientBus.gain.value = 1.0;

    const airLp = ctx.createBiquadFilter();
    airLp.type = 'lowpass';
    airLp.frequency.value = profile === 'night' ? 5400 : 4500;

    const delayL = ctx.createDelay(0.5);
    delayL.delayTime.value = 0.13;
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 1750;
    const echoGain = ctx.createGain();
    echoGain.gain.value = 0.14;

    ambientBus.connect(airLp);
    airLp.connect(masterGain);
    airLp.connect(delayL);
    delayL.connect(echoLp);
    echoLp.connect(echoGain);
    echoGain.connect(masterGain);

    this.ambientBusInput = ambientBus;

    // Rare, smooth passing tree breeze (first one arrives softly after 14–24s, then every ~45–95s)
    this.scheduleTimer(sessionId, randRange(14000, 24000), () =>
      this.runSmoothTreeBreezeCycle(sessionId, profile)
    );

    if (profile === 'day') {
      // Quiet village daylight: clear natural small birds + occasional wood-dove & cuckoo (kokil)
      this.scheduleTimer(sessionId, randRange(900, 2400), () =>
        this.runDaySmallBirdCycle(sessionId)
      );
      this.scheduleTimer(sessionId, randRange(6500, 13000), () =>
        this.runDayLargeBirdCycle(sessionId, 1.0)
      );
    } else if (profile === 'evening') {
      // Calm dusk veranda: gentle early crickets + fading evening dove/small bird
      this.scheduleTimer(sessionId, randRange(800, 2200), () =>
        this.runNightCricketCycle(sessionId, -0.58, 4180, 0.72)
      );
      this.scheduleTimer(sessionId, randRange(5000, 11000), () =>
        this.runDaySmallBirdCycle(sessionId, 0.65)
      );
      this.scheduleTimer(sessionId, randRange(14000, 24000), () =>
        this.runDayLargeBirdCycle(sessionId, 0.68)
      );
    } else {
      // Pure Village Night (Candlelight / Dark Room — ZERO continuous sho-sho hiss!):
      // Three distinct stereo jhi-jhi poka / field crickets + occasional distant owl & pond frog
      this.scheduleTimer(sessionId, randRange(500, 1500), () =>
        this.runNightCricketCycle(sessionId, -0.68, 4160, 0.96)
      );
      this.scheduleTimer(sessionId, randRange(2400, 5200), () =>
        this.runNightCricketCycle(sessionId, 0.64, 4520, 0.8)
      );
      this.scheduleTimer(sessionId, randRange(4800, 9200), () =>
        this.runNightCricketCycle(sessionId, -0.18, 4860, 0.56)
      );
      this.scheduleTimer(sessionId, randRange(8500, 16500), () =>
        this.runNightWildlifeCycle(sessionId)
      );
    }
  }

  /**
   * Occasional gentle passing wind & swaying tree leaves:
   * Rises cleanly out of pure 0.0001 silence, glides gently across stereo trees,
   * then fades cleanly ALL THE WAY BACK to 0.0001 silence (zero constant sho-sho!).
   */
  private runSmoothTreeBreezeCycle(
    sessionId: number,
    profile: SoundscapeProfile
  ): void {
    if (
      !this.natureEnabled ||
      this.natureSessionId !== sessionId ||
      !this.ctx ||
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
    const riseSec = randRange(3.6, 5.4);
    const holdSec = randRange(1.4, 2.8);
    const fallSec = randRange(5.2, 8.0);
    const leafLag = 0.7;

    const startPan = Math.random() > 0.5 ? -0.5 : 0.5;
    const endPan = -startPan * randRange(0.65, 1.0);
    if (this.breezePan) {
      this.breezePan.pan.setValueAtTime(startPan, now);
      this.breezePan.pan.linearRampToValueAtTime(
        endPan,
        now + riseSec + holdSec + fallSec * 0.75
      );
    }
    if (this.leafPan) {
      this.leafPan.pan.setValueAtTime(startPan * 0.85, now + leafLag);
      this.leafPan.pan.linearRampToValueAtTime(
        endPan * 0.9,
        now + leafLag + riseSec + holdSec + fallSec * 0.75
      );
    }

    // Soft, realistic passing gust — NEVER loud or rain-like!
    const breezePeak = (isNight ? 0.14 : 0.19) * (0.65 + intensity * 0.45);
    const leafPeak = (isNight ? 0.11 : 0.16) * (0.65 + intensity * 0.45);

    this.breezeBodyGain.gain.setTargetAtTime(breezePeak, now, riseSec * 0.45);
    this.breezeBodyFilter.frequency.setTargetAtTime(
      270 + intensity * 120,
      now,
      riseSec * 0.5
    );

    this.leafRustleGain.gain.setTargetAtTime(
      leafPeak,
      now + leafLag,
      riseSec * 0.46
    );
    this.leafRustleFilter.frequency.setTargetAtTime(
      1320 + intensity * 320,
      now + leafLag,
      riseSec * 0.5
    );

    // Return smoothly all the way back to pure silence (0.0001)
    const fallAt = now + riseSec + holdSec;
    this.breezeBodyGain.gain.setTargetAtTime(0.0001, fallAt, fallSec * 0.38);
    this.breezeBodyFilter.frequency.setTargetAtTime(220, fallAt, fallSec * 0.45);
    this.leafRustleGain.gain.setTargetAtTime(
      0.0001,
      fallAt + 0.45,
      fallSec * 0.36
    );
    this.leafRustleFilter.frequency.setTargetAtTime(
      1180,
      fallAt + 0.45,
      fallSec * 0.45
    );

    const calmWaitMs = randRange(45000, 95000);
    this.scheduleTimer(
      sessionId,
      (riseSec + holdSec + fallSec) * 1000 + calmWaitMs,
      () => this.runSmoothTreeBreezeCycle(sessionId, profile)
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
   * Sweeps sharply across natural high bird registers (2.6kHz–4.4kHz) with breathy air attack.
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

    // Subtle organic air-puff overtone
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = this.getBreathNoiseBuffer(ctx);
    const airBp = ctx.createBiquadFilter();
    airBp.type = 'bandpass';
    airBp.frequency.value = (fStart + fPeak) * 0.52;
    airBp.Q.value = 6.5;
    const airEnv = ctx.createGain();
    airEnv.gain.setValueAtTime(0.0001, startTime);
    airEnv.gain.linearRampToValueAtTime(peakGain * 0.26, startTime + atk);
    airEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    airSrc.connect(airBp);
    airBp.connect(airEnv);
    airEnv.connect(dest);
    airSrc.start(startTime, Math.random() * 1.1, dur + 0.02);
  }

  /**
   * Sparse, realistic distant village small birds ("theke theke pakhir kichirmichir").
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

    if (Math.random() < 0.34) {
      this.scheduleTimer(sessionId, randRange(750, 1950), () => {
        this.triggerDaySmallBird(
          -pan * randRange(0.5, 0.95),
          volScale * randRange(0.55, 0.82)
        );
      });
    }

    const nextMs = randRange(6000, 17500);
    this.scheduleTimer(sessionId, nextMs, () =>
      this.runDaySmallBirdCycle(sessionId, volScale)
    );
  }

  /**
   * Sculpted breathy hollow bird-syrinx helper (used for Cuckoo & Owl):
   * Slow soft breathy onset (75–100ms, ZERO percussive piano pluck!) + layered filtered air breath
   * + subtle pitch glide so it unmistakably sounds like a living bird calling from distant trees.
   */
  private playBreathyHollowCall(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    dur: number,
    fStart: number,
    fMid: number,
    fEnd: number,
    peakGain: number,
    breathRatio = 0.55,
    vibratoHz = 5.5,
    vibratoDepth = 3.5
  ): void {
    const atk = Math.min(dur * 0.38, 0.095);

    // 1. Soft breathy windpipe core (slow swell — never plucked like a piano!)
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(fMid, startTime + dur * 0.45);
    osc.frequency.exponentialRampToValueAtTime(fEnd, startTime + dur);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = vibratoHz;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = vibratoDepth;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const coreEnv = ctx.createGain();
    coreEnv.gain.setValueAtTime(0.0001, startTime);
    coreEnv.gain.linearRampToValueAtTime(peakGain * 0.62, startTime + atk);
    coreEnv.gain.linearRampToValueAtTime(
      peakGain * 0.56,
      startTime + dur * 0.66
    );
    coreEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(coreEnv);
    coreEnv.connect(dest);
    osc.start(startTime);
    lfo.start(startTime);
    osc.stop(startTime + dur + 0.04);
    lfo.stop(startTime + dur + 0.04);

    // 2. Resonant breath-air sheath around the same formant (gives real avian hollow breath!)
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = this.getBreathNoiseBuffer(ctx);
    airSrc.loop = true;

    const airBp = ctx.createBiquadFilter();
    airBp.type = 'bandpass';
    airBp.frequency.setValueAtTime(fStart, startTime);
    airBp.frequency.exponentialRampToValueAtTime(fMid, startTime + dur * 0.45);
    airBp.frequency.exponentialRampToValueAtTime(fEnd, startTime + dur);
    airBp.Q.value = 14;

    const airEnv = ctx.createGain();
    airEnv.gain.setValueAtTime(0.0001, startTime);
    airEnv.gain.linearRampToValueAtTime(
      peakGain * breathRatio * 2.1,
      startTime + atk * 0.9
    );
    airEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    airSrc.connect(airBp);
    airBp.connect(airEnv);
    airEnv.connect(dest);
    airSrc.start(startTime, Math.random() * 1.1, dur + 0.04);
  }

  /**
   * 100% Noise-Driven Breathy Village Dove ("ghughu").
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
    bp1.frequency.exponentialRampToValueAtTime(freqHz * 0.89, startTime + dur);
    bp1.Q.value = 18;

    const bp2 = ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.value = freqHz;
    bp2.Q.value = 11;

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

  /**
   * Occasional Day Larger Village Birds: alternates naturally between
   * Breathy Woodland Cuckoo ("kokil / ku-huu") and Village Wood-Dove ("ghughu").
   */
  private runDayLargeBirdCycle(sessionId: number, volScale = 1): void {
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

    const distLp = ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    distLp.frequency.value = 1350;
    distLp.connect(dest);

    if (Math.random() < 0.5) {
      // Distant Village Cuckoo ("ku ... huu") — breathy hollow avian call, zero piano attack!
      const hi = randRange(620, 695);
      const lo = hi * randRange(0.76, 0.8);
      const v = randRange(0.11, 0.16) * volScale;

      this.playBreathyHollowCall(
        ctx,
        distLp,
        now,
        0.21,
        hi * 0.94,
        hi * 1.01,
        hi * 0.95,
        v,
        0.65,
        6,
        3
      );
      this.playBreathyHollowCall(
        ctx,
        distLp,
        now + 0.34,
        0.34,
        lo * 1.03,
        lo * 0.99,
        lo * 0.93,
        v * 0.88,
        0.7,
        5.5,
        3
      );
    } else {
      // Soft breathy 3-syllable Village Wood-Dove ("ghu ... ghu-ghuuu")
      const base = randRange(440, 495);
      const v = randRange(0.28, 0.4) * volScale;
      this.playBreathyCoo(ctx, distLp, now, 0.34, base * 0.96, v * 0.8);
      this.playBreathyCoo(ctx, distLp, now + 0.56, 0.24, base * 1.05, v);
      this.playBreathyCoo(
        ctx,
        distLp,
        now + 0.86,
        0.46,
        base * 0.92,
        v * 0.76
      );
    }

    this.scheduleTimer(sessionId, randRange(20000, 44000), () =>
      this.runDayLargeBirdCycle(sessionId, volScale)
    );
  }

  /**
   * Authentic Village Night Cricket / Jhi-Jhi Poka stridulation (zero background hiss!).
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
    cricketLp.frequency.value = 5200;
    cricketLp.connect(dest);

    const chirpCount = Math.floor(randRange(2, 6.2));
    const cadence = randRange(0.54, 0.85);
    const hz = baseHz * randRange(0.985, 1.015);
    const vol = randRange(0.09, 0.145) * volScale;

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
      Math.random() < 0.42 ? randRange(1800, 4400) : randRange(5200, 12500);
    this.scheduleTimer(sessionId, phraseMs + restMs, () =>
      this.runNightCricketCycle(sessionId, panBase, baseHz, volScale)
    );
  }

  /**
   * Occasional Night Village Wildlife: alternates between
   * Breathy Distant Woodland Owl ("hu ... huuu") and Organic Pond Frog ("krrk ... krrk").
   */
  private runNightWildlifeCycle(sessionId: number): void {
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

    const distLp = ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    distLp.frequency.value = 1150;
    distLp.connect(dest);

    if (Math.random() < 0.5) {
      // Distant Breathy Woodland Owl ("hu ... huuu") — soft slow breathy swell, never piano-like!
      const f = randRange(335, 395);
      const v = randRange(0.095, 0.14);
      this.playBreathyHollowCall(
        ctx,
        distLp,
        now,
        0.34,
        f * 0.94,
        f * 1.02,
        f * 0.93,
        v * 0.85,
        0.8,
        5.5,
        2.8
      );
      this.playBreathyHollowCall(
        ctx,
        distLp,
        now + 0.78,
        0.64,
        f * 1.0,
        f * 0.93,
        f * 0.84,
        v,
        0.85,
        5.2,
        3.2
      );
    } else {
      // Organic Noise-Croak Distant Pond Frog ("krrk ... krrk")
      const f = randRange(255, 330);
      const vol = randRange(0.18, 0.27);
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
        env.gain.linearRampToValueAtTime(
          vol * (i === 0 ? 1 : 0.8),
          start + 0.04
        );
        env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        src.connect(bp);
        bp.connect(raspGain);
        raspGain.connect(env);
        env.connect(distLp);

        src.start(start, Math.random() * 1.0, dur + 0.03);
        raspOsc.start(start);
        raspOsc.stop(start + dur + 0.03);
      }
    }

    this.scheduleTimer(sessionId, randRange(24000, 54000), () =>
      this.runNightWildlifeCycle(sessionId)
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
    this.breezeBodyGain = null;
    this.breezeBodyFilter = null;
    this.breezePan = null;
    this.leafRustleGain = null;
    this.leafRustleFilter = null;
    this.leafPan = null;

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
   * Slow, velvety, intimate real-book page-flip sound (~0.60s):
   * - ZERO sharp burst or "rifle" crack (smooth 150ms fade-in, steep >2.1kHz roll-off!)
   * - Warm matte cotton-paper air glide sweeping smoothly downward as the leaf settles
   * - Delicate, natural ASMR-grade softness with subtle organic variation every flip.
   */
  public playPageFlip(): void {
    if (!this.flipEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = randRange(0.56, 0.64);
    const pitchVar = randRange(0.94, 1.06);
    const sampleCount = Math.floor(ctx.sampleRate * dur);

    // Pure velvety heavily-smoothed paper friction noise (NO raw white-noise derivative!)
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    for (let i = 0; i < sampleCount; i++) {
      const t = i / sampleCount;

      // Ultra-smooth slow bell envelope: gentle fingertip slide -> unhurried airy arc -> feather settle
      const smoothBell = Math.pow(Math.sin(t * Math.PI), 1.85);
      // Tiny soft double-wave breathes naturally like thin paper curving through air
      const paperWave =
        0.78 +
        0.15 * Math.sin(t * Math.PI * 2.15 - 0.3) +
        0.07 * Math.sin(t * 19.0 * pitchVar);

      const white = Math.random() * 2 - 1;
      // Triple-cascaded low-pass pink/velvet noise -> completely eliminates metallic/rifle harshness!
      s1 = s1 * 0.88 + white * 0.12;
      s2 = s2 * 0.76 + s1 * 0.24;
      s3 = s3 * 0.58 + s2 * 0.42;

      data[i] = s3 * smoothBell * paperWave * 0.52;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    // Clean warm paper body (removes muddy bass thump AND harsh high hiss)
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 340 * pitchVar;
    hp.Q.value = 0.65;

    // Slow smooth resonant air-formant sweep following the 0.64s page turn arc
    const bodyBp = ctx.createBiquadFilter();
    bodyBp.type = 'bandpass';
    bodyBp.frequency.setValueAtTime(1180 * pitchVar, now);
    bodyBp.frequency.exponentialRampToValueAtTime(
      1520 * pitchVar,
      now + dur * 0.34
    );
    bodyBp.frequency.exponentialRampToValueAtTime(
      760 * pitchVar,
      now + dur * 0.78
    );
    bodyBp.frequency.exponentialRampToValueAtTime(540 * pitchVar, now + dur);
    bodyBp.Q.value = 0.82;

    // Steep gentle lowpass guarantees silky warmth with ZERO harsh crackle
    const warmLp = ctx.createBiquadFilter();
    warmLp.type = 'lowpass';
    warmLp.frequency.setValueAtTime(2200 * pitchVar, now);
    warmLp.frequency.exponentialRampToValueAtTime(1450 * pitchVar, now + dur);

    // Intimate, slow, quiet master envelope
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + dur * 0.26);
    gain.gain.setValueAtTime(0.24, now + dur * 0.52);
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
