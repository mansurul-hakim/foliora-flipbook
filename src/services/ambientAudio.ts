/*!
 * Foliora Flipbook — Procedural Audio & Environment Soundscape Engine
 * Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 * All rights reserved.
 */
import type { LightingMode } from '../types/book';

/**
 * Zero-asset, ultra-lightweight (~0 KB media files, 100% offline) procedural Web Audio engine:
 * - Intimate, slow, velvety real-paper page flip (zero sharp "rifle" crack or bass slap!)
 * - Environment-aware, sophisticated, non-repeating Village Nature Soundscapes:
 *   - Day (`window` / `room`): Quiet village stillness, sparse far-off birds ("theke theke"),
 *     and rare gentle tree-leaves breeze every ~1–2 minutes.
 *   - Evening (`lamp`): Calm twilight transition with fading dusk birds & gentle early crickets.
 *   - Night (`candle` / `dark`): Peaceful village night with soft distant jhi-jhi poka / crickets,
 *     far-off night owl / distant pond frog, and rare cool night breeze.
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
  private natureVolume = 0.45;
  private activeProfile: SoundscapeProfile = 'day';
  private natureSessionId = 0;

  private natureMasterGain: GainNode | null = null;
  private ambientBusInput: GainNode | null = null;
  private natureSources: AudioBufferSourceNode[] = [];
  private natureTimers: number[] = [];
  private windSwellGain: GainNode | null = null;
  private leafShimmerGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private nightChorusGain: GainNode | null = null;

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
        Math.max(0.0001, this.natureVolume * 0.42),
        now,
        0.12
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

  private scheduleTimer(sessionId: number, delayMs: number, fn: () => void): void {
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
   * Generates a silky, seamless prime-duration warm pink-brown noise buffer.
   */
  private createSeamlessSoftNoiseBuffer(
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
        b0 = 0.996 * b0 + white * 0.025;
        b1 = 0.982 * b1 + white * 0.032;
        b2 = 0.935 * b2 + white * 0.046;
        b3 = 0.78 * b3 + white * 0.072;
        out[i] = (b0 + b1 + b2 + b3) * 0.3;
      }
      const fade = Math.floor(ctx.sampleRate * 0.35);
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

    // Gentle fade-out of any prior profile before starting new session
    this.stopNatureAmbience(false);
    const sessionId = ++this.natureSessionId;
    const profile = this.activeProfile;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(
      Math.max(0.001, this.natureVolume * 0.42),
      ctx.currentTime + 1.15
    );
    masterGain.connect(ctx.destination);
    this.natureMasterGain = masterGain;

    // ------------------------------------------------------------------
    // Layer 1: Calm Village Air & Rare Tree-Leaves Breeze (every ~1–2 mins!)
    // Almost silent at rest — zero constant blowing wind or rain hiss!
    // ------------------------------------------------------------------
    const breezeBuf = this.createSeamlessSoftNoiseBuffer(ctx, 9.7);
    const leafBuf = this.createSeamlessSoftNoiseBuffer(ctx, 13.1);

    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = breezeBuf;
    breezeSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 260;
    windFilter.Q.value = 0.85;

    const windLp = ctx.createBiquadFilter();
    windLp.type = 'lowpass';
    windLp.frequency.value = 540;

    // Barely-there open-air serenity floor (0.016 — quiet calm room, never noisy wind!)
    const windSwellGain = ctx.createGain();
    windSwellGain.gain.value = 0.016;

    breezeSrc.connect(windFilter);
    windFilter.connect(windLp);
    windLp.connect(windSwellGain);
    windSwellGain.connect(masterGain);

    // Subtle mango/bamboo leaf rustle — stays near 0 when calm, gently swells once every ~1-2 min
    const leafSrc = ctx.createBufferSource();
    leafSrc.buffer = leafBuf;
    leafSrc.loop = true;
    leafSrc.playbackRate.value = 0.91;

    const leafBp = ctx.createBiquadFilter();
    leafBp.type = 'bandpass';
    leafBp.frequency.value = 1480;
    leafBp.Q.value = 1.25;

    const leafLp = ctx.createBiquadFilter();
    leafLp.type = 'lowpass';
    leafLp.frequency.value = 2500;

    const leafShimmerGain = ctx.createGain();
    leafShimmerGain.gain.value = 0.002;

    leafSrc.connect(leafBp);
    leafBp.connect(leafLp);
    leafLp.connect(leafShimmerGain);
    leafShimmerGain.connect(masterGain);

    breezeSrc.start();
    leafSrc.start();
    this.natureSources = [breezeSrc, leafSrc];
    this.windFilter = windFilter;
    this.windSwellGain = windSwellGain;
    this.leafShimmerGain = leafShimmerGain;

    // ------------------------------------------------------------------
    // Layer 2 (Night & Evening only): Whisper-soft Distant Jhi-Jhi Chorus Bed
    // ------------------------------------------------------------------
    if (profile === 'night' || profile === 'evening') {
      const chorusSrc = ctx.createBufferSource();
      chorusSrc.buffer = leafBuf;
      chorusSrc.loop = true;
      chorusSrc.playbackRate.value = 1.07;

      const chorusBp1 = ctx.createBiquadFilter();
      chorusBp1.type = 'bandpass';
      chorusBp1.frequency.value = 4350;
      chorusBp1.Q.value = 9.5;

      const chorusLp = ctx.createBiquadFilter();
      chorusLp.type = 'lowpass';
      chorusLp.frequency.value = 5400;

      const nightChorusGain = ctx.createGain();
      nightChorusGain.gain.value = profile === 'night' ? 0.018 : 0.007;

      chorusSrc.connect(chorusBp1);
      chorusBp1.connect(chorusLp);
      chorusLp.connect(nightChorusGain);
      nightChorusGain.connect(masterGain);

      chorusSrc.start();
      this.natureSources.push(chorusSrc);
      this.nightChorusGain = nightChorusGain;

      this.runNightChorusBreath(sessionId, profile);
    }

    // ------------------------------------------------------------------
    // Shared Far-Field Outdoor Air Bus (gentle distance lowpass + soft natural open-air echo)
    // Makes birds & night crickets sound genuinely far away outside a quiet window!
    // ------------------------------------------------------------------
    const ambientBus = ctx.createGain();
    ambientBus.gain.value = 1.0;

    const airLp = ctx.createBiquadFilter();
    airLp.type = 'lowpass';
    airLp.frequency.value = profile === 'night' ? 4800 : 3900;

    const delayL = ctx.createDelay(0.7);
    delayL.delayTime.value = 0.21;
    const delayR = ctx.createDelay(0.7);
    delayR.delayTime.value = 0.34;

    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 1900;

    const echoGain = ctx.createGain();
    echoGain.gain.value = 0.26;

    ambientBus.connect(airLp);
    airLp.connect(masterGain);

    airLp.connect(delayL);
    delayL.connect(echoLp);
    airLp.connect(delayR);
    delayR.connect(echoLp);
    echoLp.connect(echoGain);
    echoGain.connect(masterGain);

    this.ambientBusInput = ambientBus;

    // Schedule the first gentle tree breeze after 18–35s, then every ~55–125s (1–2 minutes!)
    this.scheduleTimer(sessionId, randRange(18000, 35000), () =>
      this.runRareTreeBreezeCycle(sessionId)
    );

    if (profile === 'day') {
      // Quiet village daytime: sparse far-off small birds + occasional lone wood-dove / doel
      this.scheduleTimer(sessionId, randRange(1400, 3400), () =>
        this.runDaySmallBirdCycle(sessionId)
      );
      this.scheduleTimer(sessionId, randRange(7500, 14500), () =>
        this.runDayLargeBirdCycle(sessionId)
      );
    } else if (profile === 'evening') {
      // Calm dusk veranda: early gentle distant cricket + rare fading evening bird
      this.scheduleTimer(sessionId, randRange(1200, 2800), () =>
        this.runNightCricketCycle(sessionId, -0.58, 4180, 0.58)
      );
      this.scheduleTimer(sessionId, randRange(9000, 19000), () =>
        this.runDayLargeBirdCycle(sessionId, 0.55)
      );
    } else {
      // Authentic Village Night (Candlelight / Dark Room):
      // Two independent far-garden jhi-jhi crickets + occasional distant owl / pond frog
      this.scheduleTimer(sessionId, randRange(700, 1900), () =>
        this.runNightCricketCycle(sessionId, -0.68, 4160, 0.92)
      );
      this.scheduleTimer(sessionId, randRange(3600, 7200), () =>
        this.runNightCricketCycle(sessionId, 0.64, 4490, 0.72)
      );
      this.scheduleTimer(sessionId, randRange(11000, 22000), () =>
        this.runNightWildlifeCycle(sessionId)
      );
    }
  }

  /**
   * Rare, unhurried village tree-leaves breeze occurring roughly every 1–2 minutes (55–125s):
   * swells softly through distant branches for ~9–14s, then returns to calm stillness.
   */
  private runRareTreeBreezeCycle(sessionId: number): void {
    if (
      !this.natureEnabled ||
      this.natureSessionId !== sessionId ||
      !this.ctx ||
      !this.windSwellGain ||
      !this.leafShimmerGain ||
      !this.windFilter
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const riseSec = randRange(3.6, 5.8);
    const holdSec = randRange(1.4, 3.0);
    const fallSec = randRange(4.8, 7.6);
    const intensity = randRange(0.55, 1.0);

    // Subtle, tasteful gust — NEVER overpowering!
    this.windSwellGain.gain.setTargetAtTime(
      0.036 + intensity * 0.038,
      now,
      riseSec * 0.45
    );
    this.leafShimmerGain.gain.setTargetAtTime(
      0.014 + intensity * 0.022,
      now,
      riseSec * 0.5
    );
    this.windFilter.frequency.setTargetAtTime(
      300 + intensity * 140,
      now,
      riseSec * 0.5
    );

    const fallAt = now + riseSec + holdSec;
    this.windSwellGain.gain.setTargetAtTime(0.014, fallAt, fallSec * 0.45);
    this.leafShimmerGain.gain.setTargetAtTime(0.002, fallAt, fallSec * 0.4);
    this.windFilter.frequency.setTargetAtTime(250, fallAt, fallSec * 0.5);

    // Wait ~55 to 125 seconds before the next gentle passing breeze
    const calmWaitMs = randRange(55000, 125000);
    this.scheduleTimer(
      sessionId,
      (riseSec + holdSec + fallSec) * 1000 + calmWaitMs,
      () => this.runRareTreeBreezeCycle(sessionId)
    );
  }

  /**
   * Slowly modulates the subtle far-off nighttime jhi-jhi cicada shimmer so it breathes naturally.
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
    const base = profile === 'night' ? 0.018 : 0.006;
    const target = base * randRange(0.55, 1.45);
    const durSec = randRange(7, 16);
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
   * Synthesizes a soft, breathy far-field organic tone with gentle air attack & decay
   * (zero harsh beep or synthetic squareness).
   */
  private playOrganicTone(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    dur: number,
    fStart: number,
    fMid: number,
    fEnd: number,
    peakGain: number,
    vibratoHz = 0,
    vibratoDepth = 0
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(fMid, startTime + dur * 0.45);
    osc.frequency.exponentialRampToValueAtTime(fEnd, startTime + dur);

    if (vibratoHz > 0 && vibratoDepth > 0) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = vibratoHz;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = vibratoDepth;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(startTime);
      lfo.stop(startTime + dur + 0.04);
    }

    const env = ctx.createGain();
    const atk = Math.min(dur * 0.34, 0.045);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.0004, peakGain),
      startTime + atk
    );
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.04);
  }

  /**
   * Sparse, delicate far-off village small birds ("theke theke halka pakhir dak"):
   * Quiet, airy, distant, and spaced naturally with calm silences in between.
   */
  private triggerDaySmallBird(panOverride?: number, volScale = 1): void {
    if (!this.ctx || !this.ambientBusInput) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.04;
    const pan = panOverride ?? randRange(-0.8, 0.8);
    const dest = this.createAmbientPanner(ctx, pan);

    const distFilter = ctx.createBiquadFilter();
    distFilter.type = 'lowpass';
    distFilter.frequency.value = randRange(2700, 3600);
    distFilter.connect(dest);

    const vol = randRange(0.018, 0.042) * volScale;
    const motif = Math.floor(Math.random() * 5);

    if (motif === 0) {
      // Quiet single distant garden peep
      const f = randRange(2550, 3350);
      this.playOrganicTone(
        ctx,
        distFilter,
        now,
        randRange(0.09, 0.14),
        f * 0.9,
        f * 1.12,
        f * 0.98,
        vol
      );
    } else if (motif === 1) {
      // Soft two-note village weaver/sparrow chirp
      const f = randRange(2750, 3550);
      this.playOrganicTone(
        ctx,
        distFilter,
        now,
        0.085,
        f * 0.92,
        f * 1.14,
        f * 0.95,
        vol
      );
      this.playOrganicTone(
        ctx,
        distFilter,
        now + randRange(0.15, 0.24),
        0.095,
        f * 0.96,
        f * 1.18,
        f * 1.0,
        vol * 0.82
      );
    } else if (motif === 2) {
      // Delicate 3-note Doel / Magpie-Robin distant phrase
      const f = randRange(2200, 2900);
      this.playOrganicTone(
        ctx,
        distFilter,
        now,
        0.13,
        f * 0.88,
        f * 1.12,
        f * 1.06,
        vol * 0.9
      );
      this.playOrganicTone(
        ctx,
        distFilter,
        now + 0.18,
        0.14,
        f * 1.08,
        f * 1.24,
        f * 1.02,
        vol
      );
      this.playOrganicTone(
        ctx,
        distFilter,
        now + 0.37,
        0.18,
        f * 0.98,
        f * 0.86,
        f * 0.82,
        vol * 0.72
      );
    } else if (motif === 3) {
      // Whisper-soft tiny descending leaf-warbler trill
      const f = randRange(2900, 3650);
      this.playOrganicTone(
        ctx,
        distFilter,
        now,
        randRange(0.16, 0.23),
        f * 1.06,
        f * 0.96,
        f * 0.84,
        vol * 0.78,
        randRange(22, 32),
        randRange(55, 95)
      );
    } else {
      // Subtle 3-peep far-off kichir-michir murmur
      const f = randRange(2500, 3200);
      let t = now;
      for (let i = 0; i < 3; i++) {
        const d = randRange(0.065, 0.095);
        const s = randRange(0.93, 1.1);
        this.playOrganicTone(
          ctx,
          distFilter,
          t,
          d,
          f * s * 0.92,
          f * s * 1.13,
          f * s * 0.95,
          vol * randRange(0.65, 0.95)
        );
        t += d + randRange(0.07, 0.14);
      }
    }
  }

  private runDaySmallBirdCycle(sessionId: number): void {
    if (!this.natureEnabled || this.natureSessionId !== sessionId) return;

    const pan = randRange(-0.8, 0.8);
    this.triggerDaySmallBird(pan, 1.0);

    // Occasional soft distant answer from another tree (30% chance)
    if (Math.random() < 0.3) {
      this.scheduleTimer(sessionId, randRange(900, 2100), () => {
        this.triggerDaySmallBird(-pan * randRange(0.5, 0.95), randRange(0.55, 0.8));
      });
    }

    // Peaceful unhurried gaps (7s to 20s) — never overcrowded or forced!
    const nextMs = randRange(7000, 20000);
    this.scheduleTimer(sessionId, nextMs, () =>
      this.runDaySmallBirdCycle(sessionId)
    );
  }

  /**
   * Lone distant village wood-dove ("ghughu") or mellow woodland bird call every ~24–52s.
   */
  private triggerDayLargeBird(volScale = 1): void {
    if (!this.ctx || !this.ambientBusInput) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.05;
    const pan = randRange(-0.72, 0.72);
    const dest = this.createAmbientPanner(ctx, pan);

    const distLp = ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    distLp.frequency.value = 1350;
    distLp.connect(dest);

    const species = Math.random();
    if (species < 0.55) {
      // Nostalgic Village Wood-Dove / Ghughu: velvety soft "coo ... coo-COO-coo"
      const base = randRange(410, 465);
      const v = randRange(0.055, 0.088) * volScale;
      this.playOrganicTone(
        ctx,
        distLp,
        now,
        0.38,
        base * 0.95,
        base * 1.03,
        base * 0.95,
        v * 0.82,
        14,
        4.5
      );
      this.playOrganicTone(
        ctx,
        distLp,
        now + 0.62,
        0.26,
        base * 0.96,
        base * 1.1,
        base * 1.01,
        v,
        15,
        5
      );
      this.playOrganicTone(
        ctx,
        distLp,
        now + 0.94,
        0.52,
        base * 1.01,
        base * 0.94,
        base * 0.86,
        v * 0.78,
        12,
        4
      );
    } else {
      // Soft far-away woodland cuckoo / kokil-like two-note hollow breeze call
      const hi = randRange(590, 665);
      const lo = hi * randRange(0.77, 0.81);
      const v = randRange(0.042, 0.07) * volScale;
      this.playOrganicTone(
        ctx,
        distLp,
        now,
        0.24,
        hi * 0.98,
        hi,
        hi * 0.97,
        v,
        5,
        2.5
      );
      this.playOrganicTone(
        ctx,
        distLp,
        now + 0.39,
        0.34,
        lo * 1.01,
        lo,
        lo * 0.95,
        v * 0.85,
        5,
        2.5
      );
    }
  }

  private runDayLargeBirdCycle(sessionId: number, volScale = 1): void {
    if (!this.natureEnabled || this.natureSessionId !== sessionId) return;
    this.triggerDayLargeBird(volScale);
    const nextMs = randRange(24000, 52000);
    this.scheduleTimer(sessionId, nextMs, () =>
      this.runDayLargeBirdCycle(sessionId, volScale)
    );
  }

  /**
   * Authentic Village Night Cricket / Jhi-Jhi Poka stridulation:
   * Plays a gentle 3–4 micro-pulse chirp ("chri-chri-chri"), repeats calmly for 2–5 beats,
   * then pauses organically so two distant crickets drift naturally without looping.
   */
  private playCricketChirp(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    carrierHz: number,
    peakGain: number
  ): void {
    const pulses = Math.random() > 0.35 ? 4 : 3;
    const pulseDur = 0.024;
    const pulseGap = 0.019;
    const totalDur = pulses * (pulseDur + pulseGap) + 0.04;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(carrierHz, startTime);
    osc.frequency.linearRampToValueAtTime(
      carrierHz * 0.992,
      startTime + totalDur
    );

    // Subtle warm harmonic gives organic insect wing-rubbing texture
    const harm = ctx.createOscillator();
    harm.type = 'sine';
    harm.frequency.value = carrierHz * 1.5;
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.14;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);

    let t = startTime;
    for (let i = 0; i < pulses; i++) {
      const pGain = peakGain * (i === 0 ? 0.78 : i === pulses - 1 ? 0.72 : 1.0);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(pGain, t + 0.006);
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
    cricketLp.frequency.value = 4700;
    cricketLp.connect(dest);

    // 2 to 5 gentle rhythmic chirps per phrase, then a natural quiet pause
    const chirpCount = Math.floor(randRange(2, 5.9));
    const cadence = randRange(0.58, 0.88);
    const hz = baseHz * randRange(0.985, 1.015);
    const vol = randRange(0.018, 0.032) * volScale;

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
      Math.random() < 0.35 ? randRange(2200, 5200) : randRange(6500, 16500);
    this.scheduleTimer(sessionId, phraseMs + restMs, () =>
      this.runNightCricketCycle(sessionId, panBase, baseHz, volScale)
    );
  }

  /**
   * Occasional gentle far-off village nighttime wildlife every ~25–58s:
   * soft distant woodland owl ("hu... hu-huuu") or mellow distant pond frog.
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
    const pan = randRange(-0.76, 0.76);
    const dest = this.createAmbientPanner(ctx, pan);

    const distLp = ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    distLp.frequency.value = 1100;
    distLp.connect(dest);

    if (Math.random() < 0.55) {
      // Soft far-away woodland owl: gentle hollow "hu ... huuu"
      const f = randRange(340, 405);
      const v = randRange(0.038, 0.062);
      this.playOrganicTone(
        ctx,
        distLp,
        now,
        0.34,
        f * 0.96,
        f * 1.02,
        f * 0.94,
        v * 0.85,
        6,
        2.5
      );
      this.playOrganicTone(
        ctx,
        distLp,
        now + 0.78,
        0.62,
        f * 1.0,
        f * 0.93,
        f * 0.84,
        v,
        5.5,
        3
      );
    } else {
      // Very gentle far-off village pond frog ("beng-er halka dak"): soft low woody trill
      const f = randRange(230, 285);
      const v = randRange(0.032, 0.052);
      for (let i = 0; i < 2; i++) {
        this.playOrganicTone(
          ctx,
          distLp,
          now + i * randRange(0.68, 0.86),
          0.22,
          f * 0.92,
          f * 1.18,
          f * 1.04,
          v * (i === 0 ? 1 : 0.82),
          28,
          14
        );
      }
    }

    this.scheduleTimer(sessionId, randRange(26000, 58000), () =>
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
    this.windSwellGain = null;
    this.leafShimmerGain = null;
    this.windFilter = null;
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
    const fadeSec = immediate ? 0.03 : 0.65;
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
