/**
 * Zero-asset, ultra-lightweight procedural Web Audio engine (~0 KB media files, 100% offline):
 * - Gentle, realistic papery page-flip rustle (soft fingertip lift -> airy mid-arc glide -> feather-soft settle, zero harsh slap)
 * - Non-repeating Calm Woodland Nature ambience (zero rain hiss, zero noticeable loop pattern):
 *   1. Soft swaying tree leaves & organic wind gusts ("gach dular sound")
 *   2. Quiet ambient small-bird chirping & soft distant responses ("choto pakhir kichirmichir")
 *   3. Occasional distant soothing larger-bird calls (wood-dove/ghughu coo, distant cuckoo, woodland flute bird)
 * Both sounds stay OFF until the user explicitly enables them.
 */

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private flipEnabled = false;

  // Calm Woodland & Birds Ambience state
  private natureEnabled = false;
  private natureVolume = 0.45;
  private natureSessionId = 0;
  private natureMasterGain: GainNode | null = null;
  private birdBusInput: GainNode | null = null;
  private natureSources: AudioBufferSourceNode[] = [];
  private natureTimers: number[] = [];
  private windSwellGain: GainNode | null = null;
  private leafShimmerGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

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
        Math.max(0.0001, this.natureVolume * 0.48),
        now,
        0.09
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
   * Creates a seamless prime-duration soft pink-noise buffer (no audible click or short periodicity).
   */
  private createSeamlessNoiseBuffer(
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
      let b4 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        b3 = 0.85 * b3 + white * 0.095;
        b4 = 0.55 * b4 + white * 0.14;
        out[i] = (b0 + b1 + b2 + b3 + b4) * 0.34;
      }
      const fade = Math.floor(ctx.sampleRate * 0.25);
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

    this.stopNatureAmbience(true);
    const sessionId = ++this.natureSessionId;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(
      Math.max(0.001, this.natureVolume * 0.48),
      ctx.currentTime + 0.8
    );
    masterGain.connect(ctx.destination);
    this.natureMasterGain = masterGain;

    // ------------------------------------------------------------------
    // Layer 1: Gentle Swaying Tree Leaves & Woodland Breeze (zero rain hiss!)
    // Uses two prime-length buffers (7.3s & 11.1s) + irregular stochastic wind gusts
    // ------------------------------------------------------------------
    const breezeBuf = this.createSeamlessNoiseBuffer(ctx, 7.3);
    const leafBuf = this.createSeamlessNoiseBuffer(ctx, 11.1);

    // Warm hollow air moving softly through branches
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = breezeBuf;
    breezeSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 320;
    windFilter.Q.value = 0.95;

    const windWarmLp = ctx.createBiquadFilter();
    windWarmLp.type = 'lowpass';
    windWarmLp.frequency.value = 720;

    const windSwellGain = ctx.createGain();
    windSwellGain.gain.value = 0.16;

    breezeSrc.connect(windFilter);
    windFilter.connect(windWarmLp);
    windWarmLp.connect(windSwellGain);
    windSwellGain.connect(masterGain);

    // Delicate tree-leaf rustle (only audible during gentle passing gusts, fades to calm!)
    const leafSrc = ctx.createBufferSource();
    leafSrc.buffer = leafBuf;
    leafSrc.loop = true;
    leafSrc.playbackRate.value = 0.94;

    const leafBp = ctx.createBiquadFilter();
    leafBp.type = 'bandpass';
    leafBp.frequency.value = 1850;
    leafBp.Q.value = 1.15;

    const leafLp = ctx.createBiquadFilter();
    leafLp.type = 'lowpass';
    leafLp.frequency.value = 3400;

    const leafShimmerGain = ctx.createGain();
    leafShimmerGain.gain.value = 0.045;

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
    // Shared Soft Woodland Air Reverb Bus for Distant Birds
    // ------------------------------------------------------------------
    const birdBus = ctx.createGain();
    birdBus.gain.value = 1.0;

    const birdDistanceLp = ctx.createBiquadFilter();
    birdDistanceLp.type = 'lowpass';
    birdDistanceLp.frequency.value = 5400;

    // Subtle open-air woodland echo (gentle stereo depth so birds sound outdoors among trees)
    const delayL = ctx.createDelay(0.6);
    delayL.delayTime.value = 0.17;
    const delayR = ctx.createDelay(0.6);
    delayR.delayTime.value = 0.26;

    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 2200;

    const echoGain = ctx.createGain();
    echoGain.gain.value = 0.22;

    birdBus.connect(birdDistanceLp);
    birdDistanceLp.connect(masterGain);

    birdDistanceLp.connect(delayL);
    delayL.connect(echoFilter);
    birdDistanceLp.connect(delayR);
    delayR.connect(echoFilter);
    echoFilter.connect(echoGain);
    echoGain.connect(masterGain);

    this.birdBusInput = birdBus;

    // Kick off independent non-repeating stochastic schedulers
    this.runWindGustCycle(sessionId);
    this.scheduleTimer(sessionId, randRange(650, 1700), () =>
      this.runSmallBirdCycle(sessionId)
    );
    this.scheduleTimer(sessionId, randRange(3800, 7200), () =>
      this.runLargeBirdCycle(sessionId)
    );
  }

  /**
   * Organic non-repeating tree-breeze gusts: gently swells leaf rustle for 3–6s,
   * then settles back into calm woodland air for 4–10s.
   */
  private runWindGustCycle(sessionId: number): void {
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
    const riseSec = randRange(2.4, 5.2);
    const holdSec = randRange(0.8, 2.6);
    const fallSec = randRange(3.2, 6.4);
    const calmPauseSec = randRange(2.5, 7.5);

    const gustStrength = randRange(0.55, 1.0);
    const peakWind = 0.14 + gustStrength * 0.2;
    const peakLeaf = 0.03 + gustStrength * 0.075;
    const peakFreq = 290 + gustStrength * 230;

    this.windSwellGain.gain.setTargetAtTime(peakWind, now, riseSec * 0.42);
    this.leafShimmerGain.gain.setTargetAtTime(peakLeaf, now, riseSec * 0.48);
    this.windFilter.frequency.setTargetAtTime(peakFreq, now, riseSec * 0.45);

    const fallStart = now + riseSec + holdSec;
    this.windSwellGain.gain.setTargetAtTime(
      randRange(0.08, 0.14),
      fallStart,
      fallSec * 0.45
    );
    this.leafShimmerGain.gain.setTargetAtTime(
      randRange(0.015, 0.035),
      fallStart,
      fallSec * 0.42
    );
    this.windFilter.frequency.setTargetAtTime(
      randRange(235, 310),
      fallStart,
      fallSec * 0.48
    );

    const totalMs = (riseSec + holdSec + fallSec + calmPauseSec) * 1000;
    this.scheduleTimer(sessionId, totalMs, () =>
      this.runWindGustCycle(sessionId)
    );
  }

  /**
   * Connects a mono/stereo sound node into the bird bus with subtle random stereo panning.
   */
  private createBirdPanner(ctx: AudioContext, pan: number): AudioNode {
    if (!this.birdBusInput) return ctx.destination;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      panner.connect(this.birdBusInput);
      return panner;
    }
    return this.birdBusInput;
  }

  /**
   * Synthesizes a single delicate organic small-bird chirp note using soft FM syrinx modulation.
   */
  private playChirpNote(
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
    osc.frequency.exponentialRampToValueAtTime(fMid, startTime + dur * 0.42);
    osc.frequency.exponentialRampToValueAtTime(fEnd, startTime + dur);

    // Subtle soft second harmonic gives real airy bird-throat warmth without harsh beepiness
    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(fStart * 2.0, startTime);
    overtone.frequency.exponentialRampToValueAtTime(
      fMid * 2.0,
      startTime + dur * 0.42
    );
    overtone.frequency.exponentialRampToValueAtTime(
      fEnd * 2.0,
      startTime + dur
    );

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.08;

    let modOsc: OscillatorNode | null = null;
    if (vibratoHz > 0 && vibratoDepth > 0) {
      modOsc = ctx.createOscillator();
      modOsc.type = 'sine';
      modOsc.frequency.value = vibratoHz;
      const modGain = ctx.createGain();
      modGain.gain.value = vibratoDepth;
      modOsc.connect(modGain);
      modGain.connect(osc.frequency);
      modOsc.start(startTime);
      modOsc.stop(startTime + dur + 0.03);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.0008, peakGain),
      startTime + Math.min(0.022, dur * 0.25)
    );
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    env.connect(dest);

    osc.start(startTime);
    overtone.start(startTime);
    osc.stop(startTime + dur + 0.03);
    overtone.stop(startTime + dur + 0.03);
  }

  /**
   * Quiet ambient small-bird chirping ("choto sound er kichirmichir"):
   * Randomly picks among 6 distinct woodland songbird micro-phrases, varying pitch, stereo side,
   * rhythm, and occasional gentle far-off reply chirps so it never feels patterned.
   */
  private triggerSmallBirdPhrase(panOverride?: number, volScale = 1): void {
    if (!this.ctx || !this.birdBusInput) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.03;
    const pan = panOverride ?? randRange(-0.82, 0.82);
    const dest = this.createBirdPanner(ctx, pan);
    const vol = randRange(0.035, 0.085) * volScale;
    const pattern = Math.floor(Math.random() * 6);

    if (pattern === 0) {
      // Soft rising single meadow peep
      const base = randRange(2900, 4100);
      this.playChirpNote(
        ctx,
        dest,
        now,
        randRange(0.075, 0.12),
        base * 0.86,
        base * 1.14,
        base * 1.02,
        vol
      );
    } else if (pattern === 1) {
      // Delicate 2-note titmouse tweet-tweet
      const base = randRange(3100, 4400);
      const gap = randRange(0.11, 0.17);
      this.playChirpNote(
        ctx,
        dest,
        now,
        0.075,
        base * 0.92,
        base * 1.16,
        base * 0.96,
        vol
      );
      this.playChirpNote(
        ctx,
        dest,
        now + gap,
        0.085,
        base * 0.96,
        base * 1.22,
        base * 1.04,
        vol * 0.88
      );
    } else if (pattern === 2) {
      // Tiny quick 3-4 note kichir-michir warbler chatter
      const base = randRange(2750, 3900);
      const count = Math.random() > 0.45 ? 3 : 4;
      let t = now;
      for (let i = 0; i < count; i++) {
        const d = randRange(0.055, 0.085);
        const shift = randRange(0.92, 1.14);
        this.playChirpNote(
          ctx,
          dest,
          t,
          d,
          base * shift * 0.9,
          base * shift * 1.18,
          base * shift * 0.95,
          vol * (0.78 + Math.random() * 0.25)
        );
        t += d + randRange(0.04, 0.09);
      }
    } else if (pattern === 3) {
      // Gentle falling songbird trill
      const base = randRange(3400, 4600);
      this.playChirpNote(
        ctx,
        dest,
        now,
        randRange(0.15, 0.22),
        base * 1.1,
        base * 0.98,
        base * 0.82,
        vol * 0.85,
        randRange(26, 38),
        randRange(85, 145)
      );
    } else if (pattern === 4) {
      // Distant quiet double-peep with soft inflection
      const base = randRange(2500, 3500);
      this.playChirpNote(
        ctx,
        dest,
        now,
        0.09,
        base,
        base * 1.12,
        base * 0.92,
        vol * 0.82
      );
      this.playChirpNote(
        ctx,
        dest,
        now + randRange(0.15, 0.24),
        0.11,
        base * 1.04,
        base * 0.9,
        base * 0.82,
        vol * 0.72
      );
    } else {
      // Airy fluttering sparrow chirp pair
      const base = randRange(3200, 4300);
      this.playChirpNote(
        ctx,
        dest,
        now,
        0.06,
        base * 1.08,
        base * 0.88,
        base * 0.96,
        vol * 0.75,
        34,
        90
      );
      this.playChirpNote(
        ctx,
        dest,
        now + randRange(0.09, 0.14),
        0.07,
        base * 1.02,
        base * 1.18,
        base * 0.94,
        vol * 0.85
      );
    }
  }

  private runSmallBirdCycle(sessionId: number): void {
    if (!this.natureEnabled || this.natureSessionId !== sessionId) return;

    const pan = randRange(-0.82, 0.82);
    this.triggerSmallBirdPhrase(pan, 1.0);

    // ~38% chance another distant small bird gently answers from the opposite side of the trees
    if (Math.random() < 0.38) {
      const replyPan = -pan * randRange(0.45, 0.95);
      this.scheduleTimer(sessionId, randRange(420, 1250), () => {
        this.triggerSmallBirdPhrase(replyPan, randRange(0.55, 0.85));
      });
    }

    // Irregular natural spacing (sometimes brief quiet chatter, sometimes peaceful 5-7s silence)
    const nextMs =
      Math.random() < 0.25 ? randRange(1200, 2300) : randRange(2600, 6800);
    this.scheduleTimer(sessionId, nextMs, () =>
      this.runSmallBirdCycle(sessionId)
    );
  }

  /**
   * Occasional gentle distant larger bird calls ("ektu por por halka boro pakhi"):
   * Wood-dove/Ghughu warm cooing, distant mellow cuckoo, or soft woodland oriole call.
   */
  private triggerLargeBirdCall(): void {
    if (!this.ctx || !this.birdBusInput) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.05;
    const pan = randRange(-0.72, 0.72);
    const dest = this.createBirdPanner(ctx, pan);

    // Extra soft distance lowpass so larger bird feels naturally far out in the trees
    const distLp = ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    distLp.frequency.value = 1650;
    distLp.connect(dest);

    const species = Math.floor(Math.random() * 3);

    if (species === 0) {
      // Soft Wood-Dove / Ghughu coo: warm soothing "coo ... coo-COO-coo"
      const base = randRange(415, 485);
      const v = randRange(0.11, 0.16);
      this.playChirpNote(
        ctx,
        distLp,
        now,
        0.34,
        base * 0.94,
        base * 1.04,
        base * 0.96,
        v * 0.85,
        16,
        6
      );
      this.playChirpNote(
        ctx,
        distLp,
        now + 0.56,
        0.24,
        base * 0.96,
        base * 1.12,
        base * 1.02,
        v,
        18,
        7
      );
      this.playChirpNote(
        ctx,
        distLp,
        now + 0.86,
        0.46,
        base * 1.02,
        base * 0.95,
        base * 0.86,
        v * 0.8,
        14,
        5
      );
    } else if (species === 1) {
      // Distant mellow cuckoo / hollow woodland two-note call
      const hi = randRange(620, 710);
      const lo = hi * randRange(0.76, 0.81);
      const v = randRange(0.085, 0.13);
      this.playChirpNote(
        ctx,
        distLp,
        now,
        0.21,
        hi * 0.97,
        hi,
        hi * 0.98,
        v,
        6,
        3
      );
      this.playChirpNote(
        ctx,
        distLp,
        now + 0.34,
        0.3,
        lo * 1.02,
        lo,
        lo * 0.96,
        v * 0.88,
        5,
        3
      );
    } else {
      // Soft distant woodland oriole / mellow 3-note breeze call
      const base = randRange(860, 1020);
      const v = randRange(0.065, 0.105);
      this.playChirpNote(
        ctx,
        distLp,
        now,
        0.19,
        base * 0.92,
        base * 1.16,
        base * 1.08,
        v * 0.9
      );
      this.playChirpNote(
        ctx,
        distLp,
        now + 0.24,
        0.22,
        base * 1.14,
        base * 1.24,
        base * 1.02,
        v
      );
      this.playChirpNote(
        ctx,
        distLp,
        now + 0.52,
        0.32,
        base * 1.0,
        base * 0.88,
        base * 0.82,
        v * 0.78
      );
    }
  }

  private runLargeBirdCycle(sessionId: number): void {
    if (!this.natureEnabled || this.natureSessionId !== sessionId) return;

    this.triggerLargeBirdCall();

    // Unpredictable peaceful pauses between distant larger bird calls (10s to 24s)
    const nextMs = randRange(10000, 24000);
    this.scheduleTimer(sessionId, nextMs, () =>
      this.runLargeBirdCycle(sessionId)
    );
  }

  private stopNatureAmbience(immediate = false): void {
    this.natureSessionId++;
    this.clearAllTimers();

    const oldSources = this.natureSources;
    const oldMaster = this.natureMasterGain;
    this.natureSources = [];
    this.natureMasterGain = null;
    this.birdBusInput = null;
    this.windSwellGain = null;
    this.leafShimmerGain = null;
    this.windFilter = null;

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
    const fadeSec = immediate ? 0.03 : 0.45;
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
    }, Math.ceil(fadeSec * 1000) + 50);
  }

  /**
   * Gentle, authentic real-book page-flip sound (~0.54s):
   * - Soft dry fingertip paper-edge lift (smooth gradual fade-in, zero harsh click/slap)
   * - Delicate airy sheet sweep across warm paper formants (1.2kHz–2.9kHz)
   * - Whisper-soft cushioned paper-on-paper settle exhale (NO dull "thash" bass thump!)
   * - Subtle organic pitch & duration variation so every turn feels alive.
   */
  public playPageFlip(): void {
    if (!this.flipEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = randRange(0.51, 0.59);
    const pitchVar = randRange(0.93, 1.07);
    const sampleCount = Math.floor(ctx.sampleRate * dur);

    // Synthesize fine natural cellulose paper friction noise (silky, airy, zero harsh transient)
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let p0 = 0;
    let p1 = 0;
    let p2 = 0;
    let prev = 0;
    for (let i = 0; i < sampleCount; i++) {
      const t = i / sampleCount;

      // Three overlapping smooth paper phases:
      // 1) Gentle thumb-lift rustle (0.00 -> 0.22)
      const liftEnv =
        t < 0.24 ? Math.pow(Math.sin((t / 0.24) * Math.PI), 1.5) * 0.42 : 0;
      // 2) Main graceful slow sheet-through-air glide (0.08 -> 0.84)
      const glideT = Math.max(0, Math.min(1, (t - 0.06) / 0.78));
      const glideEnv = Math.pow(Math.sin(glideT * Math.PI), 1.65) * 0.82;
      // 3) Feather-soft air-cushion kiss as page rests onto the stack (0.62 -> 1.00)
      const kissT = Math.max(0, Math.min(1, (t - 0.62) / 0.38));
      const kissEnv = Math.pow(Math.sin(kissT * Math.PI), 1.8) * 0.36;

      // Subtle fine fiber flutter modulation (makes it sound like real paper, not steady white noise)
      const flutter =
        0.86 +
        0.09 * Math.sin(t * 42.0 * pitchVar) +
        0.05 * Math.sin(t * 97.0 + 1.1);

      const white = Math.random() * 2 - 1;
      // Pink-tinted airy paper noise + subtle high-frequency crisp cellulose texture
      p0 = 0.96 * p0 + white * 0.08;
      p1 = 0.82 * p1 + white * 0.22;
      p2 = 0.45 * p2 + white * 0.55;
      const fiber = (white - prev) * 0.22;
      prev = white;

      const paperGrain = p0 * 0.28 + p1 * 0.42 + p2 * 0.34 + fiber;
      data[i] = paperGrain * (liftEnv + glideEnv + kissEnv) * flutter * 0.22;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    // Remove muddy low-end completely (eliminates any "thash" slap!)
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 540 * pitchVar;
    hp.Q.value = 0.6;

    // Primary resonant paper-body sweep: lifts bright -> glides airy -> settles soft
    const bodyBp = ctx.createBiquadFilter();
    bodyBp.type = 'bandpass';
    bodyBp.frequency.setValueAtTime(1650 * pitchVar, now);
    bodyBp.frequency.exponentialRampToValueAtTime(2450 * pitchVar, now + dur * 0.36);
    bodyBp.frequency.exponentialRampToValueAtTime(1180 * pitchVar, now + dur * 0.82);
    bodyBp.frequency.exponentialRampToValueAtTime(920 * pitchVar, now + dur);
    bodyBp.Q.value = 0.72;

    // Delicate airy top-shimmer for authentic thin-paper rustle
    const airShelf = ctx.createBiquadFilter();
    airShelf.type = 'highshelf';
    airShelf.frequency.value = 3200;
    airShelf.gain.value = 2.5;

    const smoothLp = ctx.createBiquadFilter();
    smoothLp.type = 'lowpass';
    smoothLp.frequency.value = 5800;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.46, now + 0.055);
    gain.gain.setValueAtTime(0.46, now + dur * 0.74);
    gain.gain.linearRampToValueAtTime(0.0001, now + dur);

    src.connect(hp);
    hp.connect(bodyBp);
    bodyBp.connect(airShelf);
    airShelf.connect(smoothLp);
    smoothLp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }
}

export const ambientAudio = new AmbientAudioEngine();
