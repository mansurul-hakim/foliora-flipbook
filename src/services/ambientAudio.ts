/*!
 * Foliora Flipbook — Procedural Audio & Environment Soundscape Engine
 * Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 * All rights reserved.
 */
import type { LightingMode } from '../types/book';

/**
 * Zero-asset, ultra-lightweight (~0 KB media files, 100% offline) procedural Web Audio engine:
 * - Intimate, slow, velvety real-paper page flip (exact classic soft cotton-paper glide)
 * - Ultra-smooth, spacious, ZERO-hiss / ZERO-plane-rumble Environment-Aware Village Soundscapes:
 *   - Day (`window` / `room`): Pure quiet stillness between calls, natural small birds,
 *     occasional breathy village cuckoo (kokil) & wood-dove (ghughu), and feather-soft
 *     distant tree-leaves breeze (zero low-frequency airplane rumble!).
 *   - Evening (`lamp`): Calm dusk stillness with turn-taking soft crickets & rare fading bird.
 *   - Night (`candle` / `dark`): Smooth, unhurried, non-overlapping turn-taking night ambience —
 *     silky distant crickets (jhi-jhi poka), occasional soft distant owl or pond frog,
 *     and whisper-soft cool tree-leaves breeze.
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

  // Feather-soft Tree-Leaves Breeze ONLY (ZERO low-frequency airplane rumble!)
  private leafRustleGain: GainNode | null = null;
  private leafRustleFilter: BiquadFilterNode | null = null;

  // Cached short breath noise buffer for bird air attacks, dove, cuckoo, owl & frog
  private breathNoiseBuf: AudioBuffer | null = null;

  // Turn-taking night state (prevents overlapping/cluttered night calls!)
  private lastNightPanSide = 1;
  private nightCallsSinceWildlife = 0;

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
    return Math.pow(this.natureVolume, 0.85) * 1.15;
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
   * Generates a delicate, feather-soft stereo rustling-leaves buffer:
   * Pure airy canopy leaf whisper with subtle organic flutter (zero bass/airplane roar!).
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
      let flutterEnv = 0.55;
      let flutterTarget = 0.55;
      let flutterStep = 0;
      const phaseOffset = ch * 2.17;

      for (let i = 0; i < length; i++) {
        const t = i / ctx.sampleRate;
        if (--flutterStep <= 0) {
          flutterStep = Math.floor(ctx.sampleRate * randRange(0.06, 0.19));
          flutterTarget = randRange(0.36, 1.05);
        }
        flutterEnv += (flutterTarget - flutterEnv) * 0.0022;

        const sway =
          0.76 +
          0.16 * Math.sin(t * 0.85 + phaseOffset) +
          0.08 * Math.sin(t * 1.95 + phaseOffset * 1.6);

        const white = Math.random() * 2 - 1;
        p0 = 0.92 * p0 + white * 0.14;
        p1 = 0.72 * p1 + white * 0.24;

        out[i] = (p0 * 0.55 + p1 * 0.45) * flutterEnv * sway * 0.55;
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
    this.nightCallsSinceWildlife = 0;

    // Gentle transparent limiter keeps every sound silky & distortion-free
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 18;
    limiter.ratio.value = 3.0;
    limiter.attack.value = 0.015;
    limiter.release.value = 0.25;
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
    // Layer 1: Feather-Soft Occasional Tree-Leaves Breeze ONLY
    // - High-passed cleanly at 920Hz -> ZERO low-end jet / airplane roar!
    // - Low-passed cleanly at 2150Hz -> ZERO rain / static hiss!
    // - Rests at 0.0001 pure silence between breezes!
    // ------------------------------------------------------------------
    const leafBuf = this.createSeamlessLeafFlutterBuffer(ctx, 14.9);

    const leafSrc = ctx.createBufferSource();
    leafSrc.buffer = leafBuf;
    leafSrc.loop = true;

    const leafHp = ctx.createBiquadFilter();
    leafHp.type = 'highpass';
    leafHp.frequency.value = 920;
    leafHp.Q.value = 0.6;

    const leafRustleFilter = ctx.createBiquadFilter();
    leafRustleFilter.type = 'bandpass';
    leafRustleFilter.frequency.value = 1380;
    leafRustleFilter.Q.value = 0.85;

    const leafTopLp = ctx.createBiquadFilter();
    leafTopLp.type = 'lowpass';
    leafTopLp.frequency.value = 2150;

    const leafRustleGain = ctx.createGain();
    leafRustleGain.gain.value = 0.0001;

    leafSrc.connect(leafHp);
    leafHp.connect(leafRustleFilter);
    leafRustleFilter.connect(leafTopLp);
    leafTopLp.connect(leafRustleGain);
    leafRustleGain.connect(masterGain);

    leafSrc.start();
    this.natureSources = [leafSrc];
    this.leafRustleGain = leafRustleGain;
    this.leafRustleFilter = leafRustleFilter;

    // ------------------------------------------------------------------
    // Shared Far-Field Outdoor Bus (warm, natural distance)
    // ------------------------------------------------------------------
    const ambientBus = ctx.createGain();
    ambientBus.gain.value = 1.0;

    const airLp = ctx.createBiquadFilter();
    airLp.type = 'lowpass';
    airLp.frequency.value = profile === 'night' ? 4200 : 4400;

    const delayL = ctx.createDelay(0.5);
    delayL.delayTime.value = 0.14;
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 1650;
    const echoGain = ctx.createGain();
    echoGain.gain.value = 0.14;

    ambientBus.connect(airLp);
    airLp.connect(masterGain);
    airLp.connect(delayL);
    delayL.connect(echoLp);
    echoLp.connect(echoGain);
    echoGain.connect(masterGain);

    this.ambientBusInput = ambientBus;

    // Occasional feather-soft tree-leaves breeze (first at ~16–26s, then every ~50–105s)
    this.scheduleTimer(sessionId, randRange(16000, 26000), () =>
      this.runSoftLeafBreezeCycle(sessionId, profile)
    );

    if (profile === 'day') {
      this.scheduleTimer(sessionId, randRange(900, 2400), () =>
        this.runDaySmallBirdCycle(sessionId)
      );
      this.scheduleTimer(sessionId, randRange(7000, 14000), () =>
        this.runDayLargeBirdCycle(sessionId, 1.0)
      );
    } else if (profile === 'evening') {
      // Calm dusk veranda: single unhurried turn-taking soft cricket + occasional fading bird
      this.scheduleTimer(sessionId, randRange(1400, 3200), () =>
        this.runEveningConductor(sessionId)
      );
      this.scheduleTimer(sessionId, randRange(14000, 26000), () =>
        this.runDayLargeBirdCycle(sessionId, 0.65)
      );
    } else {
      // Serene Village Night (Candlelight / Dark Room):
      // Single turn-taking conductor -> ZERO overlapping clutter, silky-smooth crickets + owl/frog!
      this.scheduleTimer(sessionId, randRange(1100, 2400), () =>
        this.runNightConductor(sessionId)
      );
    }
  }

  /**
   * Feather-soft passing breeze through distant tree leaves:
   * Zero low-frequency rumble (never sounds like an airplane!), zero rain hiss —
   * just a delicate whisper of swaying leaves rising gently out of silence and melting back.
   */
  private runSoftLeafBreezeCycle(
    sessionId: number,
    profile: SoundscapeProfile
  ): void {
    if (
      !this.natureEnabled ||
      this.natureSessionId !== sessionId ||
      !this.ctx ||
      !this.leafRustleGain ||
      !this.leafRustleFilter
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const isNight = profile === 'night';
    const intensity = randRange(0.55, 1.0);
    const riseSec = randRange(3.2, 4.8);
    const holdSec = randRange(1.2, 2.4);
    const fallSec = randRange(4.8, 7.2);

    // Delicate, airy leaf rustle only (very soft — never roars like wind/plane!)
    const leafPeak = (isNight ? 0.055 : 0.075) * (0.65 + intensity * 0.45);

    this.leafRustleGain.gain.setTargetAtTime(leafPeak, now, riseSec * 0.46);
    this.leafRustleFilter.frequency.setTargetAtTime(
      1420 + intensity * 210,
      now,
      riseSec * 0.5
    );

    const fallAt = now + riseSec + holdSec;
    this.leafRustleGain.gain.setTargetAtTime(0.0001, fallAt, fallSec * 0.36);
    this.leafRustleFilter.frequency.setTargetAtTime(
      1280,
      fallAt,
      fallSec * 0.45
    );

    const calmWaitMs = randRange(50000, 105000);
    this.scheduleTimer(
      sessionId,
      (riseSec + holdSec + fallSec) * 1000 + calmWaitMs,
      () => this.runSoftLeafBreezeCycle(sessionId, profile)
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
   * Bio-acoustic fast-gliding bird syrinx chirp for Day birds.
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
   * Sculpted breathy hollow bird-syrinx helper (for Cuckoo & Owl):
   * Slow silky onset (ZERO piano pluck!) + warm breath sheath.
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
    breathRatio = 0.5,
    vibratoHz = 5.2,
    vibratoDepth = 2.8
  ): void {
    const atk = Math.min(dur * 0.4, 0.105);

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
      peakGain * 0.54,
      startTime + dur * 0.66
    );
    coreEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(coreEnv);
    coreEnv.connect(dest);
    osc.start(startTime);
    lfo.start(startTime);
    osc.stop(startTime + dur + 0.04);
    lfo.stop(startTime + dur + 0.04);

    const airSrc = ctx.createBufferSource();
    airSrc.buffer = this.getBreathNoiseBuffer(ctx);
    airSrc.loop = true;

    const airBp = ctx.createBiquadFilter();
    airBp.type = 'bandpass';
    airBp.frequency.setValueAtTime(fStart, startTime);
    airBp.frequency.exponentialRampToValueAtTime(fMid, startTime + dur * 0.45);
    airBp.frequency.exponentialRampToValueAtTime(fEnd, startTime + dur);
    airBp.Q.value = 15;

    const airEnv = ctx.createGain();
    airEnv.gain.setValueAtTime(0.0001, startTime);
    airEnv.gain.linearRampToValueAtTime(
      peakGain * breathRatio * 1.65,
      startTime + atk * 0.9
    );
    airEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    airSrc.connect(airBp);
    airBp.connect(airEnv);
    airEnv.connect(dest);
    airSrc.start(startTime, Math.random() * 1.1, dur + 0.04);
  }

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
      // Distant Village Cuckoo ("ku ... huu")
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
        0.6,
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
        0.65,
        5.5,
        3
      );
    } else {
      // Soft Village Wood-Dove ("ghu ... ghu-ghuuu")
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

    this.scheduleTimer(sessionId, randRange(22000, 46000), () =>
      this.runDayLargeBirdCycle(sessionId, volScale)
    );
  }

  /**
   * Silky, ultra-smooth distant Village Night Cricket ("jhi-jhi poka"):
   * - Soft rounded micro-pulses (14ms gentle rise + 22ms smooth fall — ZERO harsh robotic clicks!)
   * - Warm natural cricket register (3680–4080Hz, no shrill 6kHz overtone!)
   */
  private playSmoothCricketChirp(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    carrierHz: number,
    peakGain: number
  ): void {
    const pulses = Math.random() > 0.4 ? 3 : 4;
    const pulseDur = 0.036;
    const pulseGap = 0.022;
    const totalDur = pulses * (pulseDur + pulseGap) + 0.06;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(carrierHz, startTime);
    osc.frequency.linearRampToValueAtTime(
      carrierHz * 0.994,
      startTime + totalDur
    );

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);

    let t = startTime;
    for (let i = 0; i < pulses; i++) {
      const shape = i === 0 ? 0.65 : i === pulses - 1 ? 0.6 : 1.0;
      const pGain = peakGain * shape;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(pGain, t + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, t + pulseDur);
      t += pulseDur + pulseGap;
    }

    osc.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + totalDur + 0.03);
  }

  /**
   * Triggers ONE smooth, calm cricket phrase (2–3 soft rhythmic chirps) and returns its duration in ms.
   */
  private triggerOneSmoothCricketPhrase(volScale = 1): number {
    if (!this.ctx || !this.ambientBusInput) return 1500;
    const ctx = this.ctx;

    // Gently alternate left/right garden trees so sound breathes spatially without colliding
    this.lastNightPanSide = -this.lastNightPanSide;
    const pan = this.lastNightPanSide * randRange(0.32, 0.72);
    const dest = this.createAmbientPanner(ctx, pan);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 4050;
    lp.connect(dest);

    const chirpCount = Math.random() < 0.55 ? 2 : 3;
    const cadence = randRange(0.84, 1.16);
    const baseHz =
      this.lastNightPanSide < 0
        ? randRange(3680, 3860)
        : randRange(3900, 4080);
    const vol = randRange(0.042, 0.068) * volScale;

    let t = ctx.currentTime + 0.05;
    for (let i = 0; i < chirpCount; i++) {
      this.playSmoothCricketChirp(
        ctx,
        lp,
        t,
        baseHz * randRange(0.996, 1.004),
        vol * randRange(0.86, 1.05)
      );
      t += cadence * randRange(0.95, 1.05);
    }

    return Math.ceil(chirpCount * cadence * 1000);
  }

  /**
   * Triggers ONE smooth, soft far-off night owl OR gentle distant pond frog and returns duration ms.
   */
  private triggerOneSmoothNightWildlife(): number {
    if (!this.ctx || !this.ambientBusInput) return 1500;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.05;
    const dest = this.createAmbientPanner(ctx, randRange(-0.7, 0.7));

    const distLp = ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    distLp.frequency.value = 960;
    distLp.connect(dest);

    if (Math.random() < 0.52) {
      // Soft, velvety far-off woodland owl ("hu ... huuu")
      const f = randRange(335, 385);
      const v = randRange(0.068, 0.098);
      this.playBreathyHollowCall(
        ctx,
        distLp,
        now,
        0.38,
        f * 0.95,
        f * 1.01,
        f * 0.94,
        v * 0.82,
        0.52,
        4.8,
        2.2
      );
      this.playBreathyHollowCall(
        ctx,
        distLp,
        now + 0.88,
        0.68,
        f * 1.0,
        f * 0.93,
        f * 0.85,
        v,
        0.56,
        4.6,
        2.4
      );
      return 1750;
    } else {
      // Smooth, mellow distant pond frog (soft warm low trill — zero harsh static rasp!)
      const f = randRange(245, 305);
      const vol = randRange(0.11, 0.16);
      const calls = Math.random() > 0.5 ? 2 : 1;
      for (let i = 0; i < calls; i++) {
        const start = now + i * randRange(0.74, 0.95);
        const dur = randRange(0.22, 0.28);

        const src = ctx.createBufferSource();
        src.buffer = this.getBreathNoiseBuffer(ctx);
        src.loop = true;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(f * 0.88, start);
        bp.frequency.exponentialRampToValueAtTime(f * 1.12, start + dur * 0.6);
        bp.frequency.exponentialRampToValueAtTime(f * 0.96, start + dur);
        bp.Q.value = 11;

        const raspGain = ctx.createGain();
        raspGain.gain.value = 0.72;
        const raspOsc = ctx.createOscillator();
        raspOsc.frequency.value = randRange(26, 33);
        const raspDepth = ctx.createGain();
        raspDepth.gain.value = 0.26;
        raspOsc.connect(raspDepth);
        raspDepth.connect(raspGain.gain);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(
          vol * (i === 0 ? 1 : 0.8),
          start + 0.065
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
      return calls === 2 ? 1400 : 500;
    }
  }

  /**
   * Single turn-taking Evening Conductor: calm unhurried dusk cricket or soft dusk bird,
   * never overlapping!
   */
  private runEveningConductor(sessionId: number): void {
    if (!this.natureEnabled || this.natureSessionId !== sessionId) return;

    let durMs = 1500;
    if (Math.random() < 0.65) {
      durMs = this.triggerOneSmoothCricketPhrase(0.78);
    } else {
      this.triggerDaySmallBird(undefined, 0.58);
      durMs = 900;
    }

    const pauseMs = randRange(5500, 12500);
    this.scheduleTimer(sessionId, durMs + pauseMs, () =>
      this.runEveningConductor(sessionId)
    );
  }

  /**
   * Single turn-taking Night Conductor:
   * Strictly ONE gentle sound at a time (soft cricket phrase OR occasional distant owl/frog)
   * separated by peaceful 4.5–10.5s calm pauses — ZERO cluttered overlapping!
   */
  private runNightConductor(sessionId: number): void {
    if (!this.natureEnabled || this.natureSessionId !== sessionId) return;

    let durMs = 1800;
    this.nightCallsSinceWildlife++;

    if (this.nightCallsSinceWildlife >= 4 && Math.random() < 0.52) {
      this.nightCallsSinceWildlife = 0;
      durMs = this.triggerOneSmoothNightWildlife();
    } else {
      durMs = this.triggerOneSmoothCricketPhrase(1.0);
    }

    // Peaceful unhurried silence between night sounds (4.5s to 10.5s)
    const pauseMs = randRange(4500, 10500);
    this.scheduleTimer(sessionId, durMs + pauseMs, () =>
      this.runNightConductor(sessionId)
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
    this.leafRustleGain = null;
    this.leafRustleFilter = null;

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
