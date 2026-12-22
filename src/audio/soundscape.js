// ============================================================================
//  src/audio/soundscape.js — Procedural Web Audio Soundscape for 广寒 · 月下宫殿
//  OWNER: @city
//
//  100% procedural (zero external audio files), reused noise buffers, minimal nodes:
//  - Layered altitude wind (valley rumble thinning into high-altitude eerie whistle)
//  - City: hushed crowd murmur, distant 更夫 wooden night-watch clappers, creaking
//    wooden signs, black canal water lapping, intimate warm paper-lantern crackle
//  - Stair: cold wind + occasional weathered granite grit trickle
//  - Plaza & Palace: dead silence punctuated only by slow bronze wind chimes
//    (synced to palace wind-bell gust wave) and a deep cold temple bell every ~40 s
//  - Sub-bass "moon hum" swelling whenever gazing toward the colossal moon
//  - Silent user-gesture unlock, M mute toggle, api { setMuted, duck(amount) }
// ============================================================================
import {
  createPinkNoiseBuffer,
  createCrackleBuffer,
  createBurstNoiseBuffer,
  createColdReverbIR,
} from './buffers.js';
import { createZoneEvaluator } from './zones.js';

// Cold sparse Chinese pentatonic frequencies (D5, E5, A5, B5, D6, E6) for bronze wind chimes
const CHIME_FREQS = [587.33, 659.25, 880.0, 987.77, 1174.66, 1318.51];

export async function build(ctx) {
  const { camera, world, registry } = ctx;
  const evalZones = createZoneEvaluator(world);

  // Runtime state
  let ac = null;
  let started = false;
  let muted = false;
  let duckAmount = 0; // 0 = full volume, 1 = fully ducked
  let prevGustSlope = 0;
  let prevGustVal = 0;

  // One-shot event countdowns (seconds)
  let nextClapperIn = 6.5;
  let nextCreakIn = 5.0;
  let nextGritIn = 3.5;
  let nextChimeIn = 4.0;
  let nextBellIn = 11.0; // first toll soon after reaching plaza/palace, then ~38–44 s!

  // Persistent node handles (built lazily on first user gesture)
  let nodes = null;
  let burstBuf = null;
  let lastZones = {
    city: 0, street: 0, canal: 0, stair: 0,
    plaza: 0, palace: 0, altitude: 0, moonLook: 0, dominant: 'vista',
  };

  function buildGraph(audioCtx) {
    const pinkBuf = createPinkNoiseBuffer(audioCtx, 6.0);
    const crackleBuf = createCrackleBuffer(audioCtx, 4.0);
    burstBuf = createBurstNoiseBuffer(audioCtx);
    const reverbIR = createColdReverbIR(audioCtx, 2.9);

    // Master chain: masterBus -> duckGain -> muteGain -> compressor -> destination
    const masterBus = audioCtx.createGain();
    masterBus.gain.value = 0.85;

    const duckGain = audioCtx.createGain();
    duckGain.gain.value = 1.0 - duckAmount;

    const muteGain = audioCtx.createGain();
    muteGain.gain.value = muted ? 0.0 : 1.0;

    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.015;
    comp.release.value = 0.25;

    masterBus.connect(duckGain);
    duckGain.connect(muteGain);
    muteGain.connect(comp);
    comp.connect(audioCtx.destination);

    // Shared cold-air reverb bus (1 ConvolverNode for chimes, temple bell, clappers, creaks)
    const reverbSend = audioCtx.createGain();
    reverbSend.gain.value = 0.42;
    const convolver = audioCtx.createConvolver();
    convolver.buffer = reverbIR;
    const reverbLP = audioCtx.createBiquadFilter();
    reverbLP.type = 'lowpass';
    reverbLP.frequency.value = 3800;
    reverbSend.connect(convolver);
    convolver.connect(reverbLP);
    reverbLP.connect(masterBus);

    // Shared looped pink noise source (feeds wind low, wind whistle, crowd murmur, canal water!)
    const pinkSrc = audioCtx.createBufferSource();
    pinkSrc.buffer = pinkBuf;
    pinkSrc.loop = true;

    // 1a) Valley / Canyon Low Wind
    const windLowFilter = audioCtx.createBiquadFilter();
    windLowFilter.type = 'bandpass';
    windLowFilter.frequency.value = 210;
    windLowFilter.Q.value = 1.1;
    const windLowGain = audioCtx.createGain();
    windLowGain.gain.value = 0.0001;
    pinkSrc.connect(windLowFilter);
    windLowFilter.connect(windLowGain);
    windLowGain.connect(masterBus);

    // 1b) High-Altitude Thin Whistling Wind
    const windHighFilter = audioCtx.createBiquadFilter();
    windHighFilter.type = 'bandpass';
    windHighFilter.frequency.value = 840;
    windHighFilter.Q.value = 7.5;
    const windHighGain = audioCtx.createGain();
    windHighGain.gain.value = 0.0001;
    pinkSrc.connect(windHighFilter);
    windHighFilter.connect(windHighGain);
    windHighGain.connect(masterBus);
    windHighGain.connect(reverbSend);

    // 2) City Low Hushed Crowd Murmur (dual formant bandpass pair)
    const murmurF1 = audioCtx.createBiquadFilter();
    murmurF1.type = 'bandpass';
    murmurF1.frequency.value = 260;
    murmurF1.Q.value = 2.6;
    const murmurF2 = audioCtx.createBiquadFilter();
    murmurF2.type = 'bandpass';
    murmurF2.frequency.value = 590;
    murmurF2.Q.value = 3.2;
    const murmurGain = audioCtx.createGain();
    murmurGain.gain.value = 0.0001;
    pinkSrc.connect(murmurF1);
    pinkSrc.connect(murmurF2);
    murmurF1.connect(murmurGain);
    murmurF2.connect(murmurGain);
    murmurGain.connect(masterBus);

    // 3) Black Canal Water Lapping (slow wave-filtered pink noise)
    const waterFilter = audioCtx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 460;
    waterFilter.Q.value = 1.6;
    const waterGain = audioCtx.createGain();
    waterGain.gain.value = 0.0001;
    pinkSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(masterBus);

    // 4) Warm Lantern Flame Crackle (reused crackle loop -> highpass + soft warm bandpass)
    const crackleSrc = audioCtx.createBufferSource();
    crackleSrc.buffer = crackleBuf;
    crackleSrc.loop = true;
    const crackleHP = audioCtx.createBiquadFilter();
    crackleHP.type = 'highpass';
    crackleHP.frequency.value = 1650;
    const crackleLP = audioCtx.createBiquadFilter();
    crackleLP.type = 'lowpass';
    crackleLP.frequency.value = 5400;
    const crackleGain = audioCtx.createGain();
    crackleGain.gain.value = 0.0001;
    crackleSrc.connect(crackleHP);
    crackleHP.connect(crackleLP);
    crackleLP.connect(crackleGain);
    crackleGain.connect(masterBus);

    // 5) Sub-Bass "Moon Hum" (eerie detuned deep harmonic drone swelling when facing the moon)
    const moonOsc1 = audioCtx.createOscillator();
    moonOsc1.type = 'sine';
    moonOsc1.frequency.value = 55.0; // A1
    const moonOsc2 = audioCtx.createOscillator();
    moonOsc2.type = 'triangle';
    moonOsc2.frequency.value = 82.55; // ~E2 slight slow beating
    const moonOsc3 = audioCtx.createOscillator();
    moonOsc3.type = 'sine';
    moonOsc3.frequency.value = 110.22; // ethereal upper beat shimmer

    const moonMix2 = audioCtx.createGain();
    moonMix2.gain.value = 0.34;
    const moonMix3 = audioCtx.createGain();
    moonMix3.gain.value = 0.14;
    const moonLP = audioCtx.createBiquadFilter();
    moonLP.type = 'lowpass';
    moonLP.frequency.value = 155;
    moonLP.Q.value = 1.4;
    const moonGain = audioCtx.createGain();
    moonGain.gain.value = 0.0001;

    moonOsc1.connect(moonLP);
    moonOsc2.connect(moonMix2); moonMix2.connect(moonLP);
    moonOsc3.connect(moonMix3); moonMix3.connect(moonLP);
    moonLP.connect(moonGain);
    moonGain.connect(masterBus);

    const now = audioCtx.currentTime;
    pinkSrc.start(now);
    crackleSrc.start(now);
    moonOsc1.start(now);
    moonOsc2.start(now);
    moonOsc3.start(now);

    return {
      masterBus,
      duckGain,
      muteGain,
      reverbSend,
      windLowFilter,
      windLowGain,
      windHighFilter,
      windHighGain,
      murmurF1,
      murmurGain,
      waterFilter,
      waterGain,
      crackleGain,
      moonLP,
      moonGain,
    };
  }

  // ---- One-Shot Procedural Event Synthesizers (lightweight, auto-GC'd) ----

  /**
   * Distant 更夫 (night-watchman) bamboo clapper (梆子): "tok... tok-tok!"
   */
  function triggerNightWatchClapper(vol) {
    if (!ac || !nodes || !burstBuf || vol < 0.01) return;
    const t0 = ac.currentTime + 0.02;
    // Traditional Chinese watch beat pattern: 1 hollow strike + pause + 2 quick strikes
    const beats = Math.random() < 0.55 ? [0.0, 0.58, 0.84] : [0.0, 0.46];
    const baseFreq = 760 + Math.random() * 140;

    for (let i = 0; i < beats.length; i++) {
      const bt = t0 + beats[i];
      const src = ac.createBufferSource();
      src.buffer = burstBuf;

      // Hollow bamboo resonance (dual tuned bandpass)
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = i === 0 ? baseFreq : baseFreq * 1.18;
      bp.Q.value = 12.0;

      const env = ac.createGain();
      const peak = vol * (i === 0 ? 0.24 : 0.19);
      env.gain.setValueAtTime(0.0001, bt);
      env.gain.linearRampToValueAtTime(peak, bt + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, bt + 0.095);

      src.connect(bp);
      bp.connect(env);
      env.connect(nodes.masterBus);
      env.connect(nodes.reverbSend);
      src.start(bt);
      src.stop(bt + 0.12);
    }
  }

  /**
   * Eerie creaking wooden shop sign / swaying awning pole in city breeze.
   */
  function triggerWoodCreak(vol) {
    if (!ac || !nodes || vol < 0.01) return;
    const t0 = ac.currentTime + 0.02;
    const dur = 0.42 + Math.random() * 0.45;
    const fStart = 185 + Math.random() * 110;
    const fPeak = fStart * (1.28 + Math.random() * 0.35);

    const osc = ac.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(fStart, t0);
    osc.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.48);
    osc.frequency.exponentialRampToValueAtTime(fStart * 0.82, t0 + dur);

    // Wood resonance bandpass
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620 + Math.random() * 340;
    bp.Q.value = 9.0;

    // Stick-slip stutter envelope
    const env = ac.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(vol * 0.045, t0 + dur * 0.22);
    env.gain.linearRampToValueAtTime(vol * 0.015, t0 + dur * 0.50);
    env.gain.linearRampToValueAtTime(vol * 0.038, t0 + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(bp);
    bp.connect(env);
    env.connect(nodes.masterBus);
    env.connect(nodes.reverbSend);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  /**
   * Dry granite grit / pebble trickle tumbling down the Great Stair steps in wind.
   */
  function triggerStoneGritTrickle(vol) {
    if (!ac || !nodes || !burstBuf || vol < 0.01) return;
    const t0 = ac.currentTime + 0.02;
    const grains = 5 + Math.floor(Math.random() * 6);
    let offset = 0;

    for (let i = 0; i < grains; i++) {
      const gt = t0 + offset;
      offset += 0.045 + Math.random() * 0.12;

      const src = ac.createBufferSource();
      src.buffer = burstBuf;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2400 + Math.random() * 3200;
      bp.Q.value = 3.5;

      const env = ac.createGain();
      const peak = vol * (0.04 + Math.random() * 0.065) * (1 - i / (grains + 2));
      const gDur = 0.016 + Math.random() * 0.028;
      env.gain.setValueAtTime(0.0001, gt);
      env.gain.linearRampToValueAtTime(peak, gt + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, gt + gDur);

      src.connect(bp);
      bp.connect(env);
      env.connect(nodes.masterBus);
      src.start(gt, Math.random() * 0.15, gDur + 0.01);
    }
  }

  /**
   * Slow icy bronze Wind Chime (广寒宫风铃), synced to palace eave-bell wind gusts.
   */
  function triggerWindChime(vol) {
    if (!ac || !nodes || vol < 0.01) return;
    const t0 = ac.currentTime + 0.02;
    const baseF = CHIME_FREQS[Math.floor(Math.random() * CHIME_FREQS.length)];
    // Bronze bell inharmonic overtone ratios
    const partials = [
      [1.0, 1.0, 3.6],
      [2.71, 0.32, 2.2],
      [4.88, 0.12, 1.3],
    ];

    for (const [ratio, amp, decay] of partials) {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = baseF * ratio + (Math.random() - 0.5) * 1.2;

      const env = ac.createGain();
      const peak = vol * 0.055 * amp;
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peak, t0 + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);

      osc.connect(env);
      env.connect(nodes.masterBus);
      env.connect(nodes.reverbSend);
      osc.start(t0);
      osc.stop(t0 + decay + 0.05);
    }
  }

  /**
   * Deep cold ancient temple-bell toll (广寒古钟) from the Palace every ~40 s.
   * Layered bronze hum fundamental + shimmering detuned beat pair + long icy tail.
   */
  function triggerTempleBell(vol) {
    if (!ac || !nodes || vol < 0.008) return;
    const t0 = ac.currentTime + 0.03;
    // Deep cold D2 (73.42 Hz) ancient bronze temple bell partials + classic beating shimmer
    const partials = [
      [73.42,  1.00, 13.5], // deep hum fundamental
      [74.05,  0.42, 12.0], // slow 0.63 Hz bronze beat shimmer!
      [110.00, 0.50, 10.5], // cold fifth / prime
      [174.61, 0.28,  8.0], // somber minor third
      [220.00, 0.16,  6.5],
      [221.45, 0.12,  5.8], // upper beating shimmer
      [349.23, 0.06,  3.8], // icy bronze strike sheen
    ];

    const bellBus = ac.createGain();
    bellBus.gain.value = 1.0;
    const bellLP = ac.createBiquadFilter();
    bellLP.type = 'lowpass';
    bellLP.frequency.setValueAtTime(1400, t0);
    bellLP.frequency.exponentialRampToValueAtTime(280, t0 + 9.0);
    bellBus.connect(bellLP);
    bellLP.connect(nodes.masterBus);
    bellLP.connect(nodes.reverbSend);

    for (const [freq, amp, decay] of partials) {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;

      const env = ac.createGain();
      const peak = vol * 0.18 * amp;
      env.gain.setValueAtTime(0.0001, t0);
      // Soft heavy wooden striking-beam swell
      env.gain.linearRampToValueAtTime(peak, t0 + 0.028);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);

      osc.connect(env);
      env.connect(bellBus);
      osc.start(t0);
      osc.stop(t0 + decay + 0.08);
    }

    // Soft muffled wooden mallet thud transient
    if (burstBuf) {
      const thud = ac.createBufferSource();
      thud.buffer = burstBuf;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 180;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol * 0.22, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      thud.connect(lp);
      lp.connect(g);
      g.connect(nodes.masterBus);
      g.connect(nodes.reverbSend);
      thud.start(t0);
      thud.stop(t0 + 0.18);
    }
  }

  /**
   * First-person surface-aware footstep foley (cobble/wet, bridge wood, granite stair, marble plaza, sanctum).
   */
  function playFootstep(surface = 'cobble', intensity = 0.7) {
    if (!ac || !nodes || !burstBuf || muted || ac.state !== 'running') return;
    const t0 = ac.currentTime + 0.008;
    const vol = Math.max(0.05, Math.min(1.0, intensity));

    // Low heel thump + high surface texture grit/splash
    const src = ac.createBufferSource();
    src.buffer = burstBuf;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    const env = ac.createGain();

    let freq = 620, q = 1.6, dur = 0.085, peak = 0.095 * vol, revAmt = 0.18;
    if (surface === 'bridge') {
      freq = 280 + Math.random() * 55; q = 3.2; dur = 0.11; peak = 0.11 * vol; revAmt = 0.22;
    } else if (surface === 'granite') {
      freq = 920 + Math.random() * 260; q = 2.0; dur = 0.075; peak = 0.09 * vol; revAmt = 0.28;
    } else if (surface === 'marble') {
      freq = 1380 + Math.random() * 340; q = 3.4; dur = 0.065; peak = 0.085 * vol; revAmt = 0.55;
    } else if (surface === 'sanctum') {
      freq = 540 + Math.random() * 140; q = 2.6; dur = 0.105; peak = 0.095 * vol; revAmt = 0.78;
    } else {
      // wet cobblestone in 晦城
      freq = 1050 + Math.random() * 480; q = 1.4; dur = 0.078; peak = 0.082 * vol; revAmt = 0.24;
    }
    bp.frequency.value = freq;
    bp.Q.value = q;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(nodes.masterBus);
    if (revAmt > 0.25) {
      const rSend = ac.createGain();
      rSend.gain.value = revAmt;
      env.connect(rSend);
      rSend.connect(nodes.reverbSend);
    }
    src.start(t0, Math.random() * 0.18, dur + 0.02);

    // Subtle resonant heel body on stone/wood
    const osc = ac.createOscillator();
    osc.type = 'sine';
    const heelF = surface === 'bridge' ? 98 : surface === 'sanctum' ? 84 : surface === 'marble' ? 148 : 118;
    osc.frequency.setValueAtTime(heelF * (0.94 + Math.random() * 0.12), t0);
    osc.frequency.exponentialRampToValueAtTime(36, t0 + 0.075);
    const og = ac.createGain();
    og.gain.setValueAtTime(0.0001, t0);
    og.gain.linearRampToValueAtTime(0.065 * vol, t0 + 0.008);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
    osc.connect(og);
    og.connect(nodes.masterBus);
    osc.start(t0);
    osc.stop(t0 + 0.09);
  }

  /**
   * Subtle bamboo pole / bronze ring clink when raising lantern or gathering cloak.
   */
  function playLanternAction(raised = true) {
    if (!ac || !nodes || muted || ac.state !== 'running') return;
    const t0 = ac.currentTime + 0.01;
    const f = raised ? 1960 : 1480;
    const osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, t0);
    osc.frequency.exponentialRampToValueAtTime(f * 0.92, t0 + 0.22);
    const env = ac.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(0.024, t0 + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
    osc.connect(env);
    env.connect(nodes.masterBus);
    env.connect(nodes.reverbSend);
    osc.start(t0);
    osc.stop(t0 + 0.28);
  }

  /**
   * Crystalline frost / granite fracture crackle as petrification nears.
   */
  function playFrostCrack(severity = 0.6) {
    if (!ac || !nodes || !burstBuf || muted || ac.state !== 'running') return;
    const t0 = ac.currentTime + 0.01;
    const clicks = 2 + Math.floor(severity * 3);
    for (let i = 0; i < clicks; i++) {
      const ct = t0 + i * (0.03 + Math.random() * 0.06);
      const src = ac.createBufferSource();
      src.buffer = burstBuf;
      const hp = ac.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 3200 + Math.random() * 2800;
      hp.Q.value = 5.5;
      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, ct);
      env.gain.linearRampToValueAtTime(0.045 * severity, ct + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, ct + 0.035);
      src.connect(hp);
      hp.connect(env);
      env.connect(nodes.masterBus);
      env.connect(nodes.reverbSend);
      src.start(ct, Math.random() * 0.15, 0.045);
    }
  }

  /**
   * Expressive narrative audio cues (jade memory chime, stele toll, sanctuary ember, deity chord, endings).
   */
  function playStoryCue(kind = 'echo') {
    if (!ac || !nodes || muted || ac.state !== 'running') return;
    const t0 = ac.currentTime + 0.02;

    // Signature motif of 《一样的月光》: Mother's knuckle knock — TWO SOFT, ONE HEAVY!
    if (kind === 'knock_two_soft_one_low') {
      const knocks = [
        { dt: 0.00, freq: 245, amp: 0.13, dur: 0.085 },
        { dt: 0.34, freq: 238, amp: 0.14, dur: 0.085 },
        { dt: 0.86, freq: 158, amp: 0.25, dur: 0.155 },
      ];
      for (const k of knocks) {
        const kt = t0 + k.dt;
        const osc = ac.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(k.freq, kt);
        osc.frequency.exponentialRampToValueAtTime(52, kt + k.dur);
        const og = ac.createGain();
        og.gain.setValueAtTime(0.0001, kt);
        og.gain.linearRampToValueAtTime(k.amp, kt + 0.006);
        og.gain.exponentialRampToValueAtTime(0.0001, kt + k.dur);
        osc.connect(og);
        og.connect(nodes.masterBus);
        og.connect(nodes.reverbSend);
        osc.start(kt);
        osc.stop(kt + k.dur + 0.03);

        if (burstBuf) {
          const src = ac.createBufferSource();
          src.buffer = burstBuf;
          const bp = ac.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = k.freq * 2.8;
          bp.Q.value = 3.2;
          const bg = ac.createGain();
          bg.gain.setValueAtTime(0.0001, kt);
          bg.gain.linearRampToValueAtTime(k.amp * 0.55, kt + 0.004);
          bg.gain.exponentialRampToValueAtTime(0.0001, kt + 0.048);
          src.connect(bp); bp.connect(bg);
          bg.connect(nodes.masterBus); bg.connect(nodes.reverbSend);
          src.start(kt, 0.02, 0.06);
        }
      }
      return;
    }

    if (kind === 'single_drop_on_stone' || kind === 'bronze_single_drop') {
      const f0 = kind === 'bronze_single_drop' ? 880 : 1240;
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.48, t0 + 0.09);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.075, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      osc.connect(g); g.connect(nodes.masterBus); g.connect(nodes.reverbSend);
      osc.start(t0); osc.stop(t0 + 0.45);
      return;
    }

    if (kind === 'stone_nail_scrape' || kind === 'coin_against_granite' || kind === 'axe_wood_resonance') {
      const baseF = kind === 'axe_wood_resonance' ? 195 : (kind === 'coin_against_granite' ? 1680 : 940);
      const osc = ac.createOscillator();
      osc.type = kind === 'axe_wood_resonance' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseF, t0);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.72, t0 + 0.65);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.055, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      osc.connect(g); g.connect(nodes.masterBus); g.connect(nodes.reverbSend);
      osc.start(t0); osc.stop(t0 + 0.95);
      return;
    }

    if (kind === 'stele' || kind === 'sanctuary') {
      // Warm resonant bronze-jade fifth
      const freqs = kind === 'sanctuary' ? [220.0, 329.63, 440.0, 659.25] : [146.83, 220.0, 293.66];
      freqs.forEach((f, idx) => {
        const osc = ac.createOscillator();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.value = f;
        const g = ac.createGain();
        const peak = (kind === 'sanctuary' ? 0.055 : 0.05) / (1 + idx * 0.35);
        const dur = kind === 'sanctuary' ? 3.8 : 4.5;
        g.gain.setValueAtTime(0.0001, t0 + idx * 0.08);
        g.gain.linearRampToValueAtTime(peak, t0 + idx * 0.08 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + idx * 0.08 + dur);
        osc.connect(g); g.connect(nodes.masterBus); g.connect(nodes.reverbSend);
        osc.start(t0 + idx * 0.08);
        osc.stop(t0 + idx * 0.08 + dur + 0.05);
      });
      return;
    }

    if (kind === 'goddess') {
      // Ethereal crystalline Tang pentatonic suspension (D4-A4-E5-F#5-B5)
      const freqs = [293.66, 440.0, 659.25, 987.77, 1174.66];
      freqs.forEach((f, idx) => {
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        const g = ac.createGain();
        const st = t0 + idx * 0.11;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.linearRampToValueAtTime(0.042 / (1 + idx * 0.25), st + 0.22);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 5.2);
        osc.connect(g); g.connect(nodes.masterBus); g.connect(nodes.reverbSend);
        osc.start(st);
        osc.stop(st + 5.3);
      });
      return;
    }

    if (kind === 'moongod' || kind === 'ending_shatter') {
      triggerTempleBell(kind === 'ending_shatter' ? 0.95 : 0.65);
      const freqs = kind === 'ending_shatter' ? [110.0, 164.81, 220.0, 587.33, 880.0] : [73.42, 110.0, 146.83, 220.0];
      freqs.forEach((f, idx) => {
        const osc = ac.createOscillator();
        osc.type = idx < 2 ? 'triangle' : 'sine';
        osc.frequency.value = f;
        const g = ac.createGain();
        const st = t0 + idx * 0.14;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.linearRampToValueAtTime(0.055 / (1 + idx * 0.3), st + 0.35);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 7.2);
        osc.connect(g); g.connect(nodes.masterBus); g.connect(nodes.reverbSend);
        osc.start(st);
        osc.stop(st + 7.4);
      });
      return;
    }

    if (kind === 'ending_lantern' || kind === 'ending_frost') {
      const freqs = kind === 'ending_lantern'
        ? [293.66, 369.99, 440.0, 587.33, 880.0]
        : [220.0, 293.66, 440.0, 659.25, 1318.51];
      freqs.forEach((f, idx) => {
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        const g = ac.createGain();
        const st = t0 + idx * 0.18;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.linearRampToValueAtTime(0.048 / (1 + idx * 0.22), st + 0.25);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 6.5);
        osc.connect(g); g.connect(nodes.masterBus); g.connect(nodes.reverbSend);
        osc.start(st);
        osc.stop(st + 6.7);
      });
      return;
    }

    // Default 'echo' / 'choice': delicate celadon-jade harmonic shimmer
    const base = kind === 'choice' ? 659.25 : CHIME_FREQS[Math.floor(Math.random() * CHIME_FREQS.length)];
    for (const [ratio, amp, dur] of [[1.0, 0.045, 2.4], [1.5, 0.022, 1.8], [2.0, 0.012, 1.2]]) {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = base * ratio;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(amp, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(nodes.masterBus); g.connect(nodes.reverbSend);
      osc.start(t0);
      osc.stop(t0 + dur + 0.04);
    }
  }

  // ---- Silent User-Gesture Audio Unlock ----
  function unlockAudio() {
    if (started && ac) {
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ac = new AC();
      nodes = buildGraph(ac);
      started = true;
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      // Clean up gesture listeners once AudioContext is created & running
      for (const ev of gestureEvents) {
        window.removeEventListener(ev, unlockAudio, true);
      }
    } catch {
      // Never throw if AudioContext blocked
    }
  }

  const gestureEvents = ['pointerdown', 'keydown', 'touchstart', 'click'];
  for (const ev of gestureEvents) {
    window.addEventListener(ev, unlockAudio, { capture: true, passive: true });
  }

  // ---- Mute Toggle on Key 'M' ----
  function applyMute(tc = 0.08) {
    if (!ac || !nodes) return;
    const now = ac.currentTime;
    nodes.muteGain.gain.cancelScheduledValues(now);
    nodes.muteGain.gain.setTargetAtTime(muted ? 0.0 : 1.0, now, tc);
  }

  function applyDuck(tc = 0.18) {
    if (!ac || !nodes) return;
    const now = ac.currentTime;
    const target = Math.max(0.04, 1.0 - duckAmount);
    nodes.duckGain.gain.cancelScheduledValues(now);
    nodes.duckGain.gain.setTargetAtTime(target, now, tc);
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'KeyM') {
      muted = !muted;
      applyMute(0.08);
      ctx.events?.dispatchEvent?.(new CustomEvent('audio-mute', { detail: { muted } }));
    }
  }
  window.addEventListener('keydown', onKeyDown);

  // ---- Per-Frame Spatial Mix & Event Scheduler ----
  function update(dt, t) {
    lastZones = evalZones(camera);

    if (!started || !ac || !nodes || ac.state !== 'running') return;
    const now = ac.currentTime;
    const z = lastZones;

    // Sync live to @palace's exposed bellState / getWindBellState() (#55), with seamless fallback
    const bellState = typeof registry?.palace?.getWindBellState === 'function'
      ? registry.palace.getWindBellState()
      : registry?.palace?.bellState;
    const palaceGust = bellState?.gust ?? (0.68 + 0.32 * Math.sin(t * 0.37) + 0.16 * Math.sin(t * 0.83 + 1.2));
    const palacePeak = Boolean(bellState?.peak);

    // 1) Layered Altitude Wind:
    //    - Valley/stair canyon low draft thins with altitude & drops nearly silent on the Moon Plaza
    //    - High-altitude icy whistle rises with elevation on the upper stair/peaks, whispers softly on plaza
    const plazaSilence = 1 - z.plaza * 0.86; // dead silence on the empty plaza!
    const lowWindMod = 0.72 + 0.28 * Math.sin(t * 0.23) + 0.14 * Math.sin(t * 0.61 + 1.4);
    const lowWindLevel = (0.16 * (1 - z.altitude * 0.68) + 0.14 * z.stair) * plazaSilence * lowWindMod;
    const lowWindFreq = 165 + z.altitude * 190 + z.stair * 65 + Math.sin(t * 0.31) * 35;

    const highWindMod = 0.65 + 0.35 * Math.sin(t * 0.29 + 0.8);
    const highWindLevel = (0.015 + 0.085 * z.altitude + 0.06 * z.stair) * (1 - z.plaza * 0.78) * highWindMod;
    const highWindFreq = 640 + z.altitude * 560 + Math.sin(t * 0.19) * 110;
    const highWindQ = 4.5 + z.altitude * 8.5;

    nodes.windLowGain.gain.setTargetAtTime(lowWindLevel, now, 0.25);
    nodes.windLowFilter.frequency.setTargetAtTime(lowWindFreq, now, 0.3);
    nodes.windHighGain.gain.setTargetAtTime(highWindLevel, now, 0.25);
    nodes.windHighFilter.frequency.setTargetAtTime(highWindFreq, now, 0.35);
    nodes.windHighFilter.Q.setTargetAtTime(highWindQ, now, 0.35);

    // 2) City Crowd Murmur (soft muffled voices beneath covered roofs)
    const murmurWave = 0.82 + 0.18 * Math.sin(t * 0.41 + 0.5) * Math.cos(t * 0.17);
    const murmurLevel = (z.city * 0.095 + z.street * 0.085) * murmurWave;
    nodes.murmurGain.gain.setTargetAtTime(murmurLevel, now, 0.3);
    nodes.murmurF1.frequency.setTargetAtTime(245 + Math.sin(t * 0.35) * 28, now, 0.4);

    // 3) Black Canal Water Lapping (rhythmic soft wavelets near canals)
    const lapWave = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.1 + Math.sin(t * 0.7)));
    const waterLevel = (z.canal * 0.16 + z.city * 0.025) * lapWave;
    nodes.waterGain.gain.setTargetAtTime(waterLevel, now, 0.18);
    nodes.waterFilter.frequency.setTargetAtTime(360 + lapWave * 380, now, 0.18);

    // 4) Faint Warm Lantern Flame Crackle (street intimacy)
    const crackleLevel = z.street * 0.14 + z.city * 0.02;
    nodes.crackleGain.gain.setTargetAtTime(crackleLevel, now, 0.22);

    // 5) Sub-Bass "Moon Hum" (swells when looking toward the giant moon!)
    const humPulse = 0.90 + 0.10 * Math.sin(t * 0.24);
    const moonHumLevel = (0.012 + z.plaza * 0.022 + z.moonLook * 0.175) * humPulse;
    nodes.moonGain.gain.setTargetAtTime(moonHumLevel, now, 0.35);
    nodes.moonLP.frequency.setTargetAtTime(115 + z.moonLook * 115, now, 0.35);

    // ---- One-Shot Spatial Sound Triggers ----
    if (!muted) {
      // A) 更夫 Night-watch wooden clappers in the City
      nextClapperIn -= dt;
      if (nextClapperIn <= 0) {
        if (z.city > 0.18) {
          triggerNightWatchClapper(z.city * (0.65 + 0.35 * z.street));
        }
        nextClapperIn = 9.5 + Math.random() * 8.5;
      }

      // B) Creaking wooden signs / awning poles in City streets
      nextCreakIn -= dt;
      if (nextCreakIn <= 0) {
        if (z.street > 0.15 || z.city > 0.45) {
          triggerWoodCreak(Math.max(z.street, z.city * 0.55));
        }
        nextCreakIn = 7.0 + Math.random() * 9.0;
      }

      // C) Dry stone grit trickle on the Great Stair
      nextGritIn -= dt;
      if (nextGritIn <= 0) {
        if (z.stair > 0.22) {
          triggerStoneGritTrickle(z.stair);
        }
        nextGritIn = 4.5 + Math.random() * 7.5;
      }

      // D) Very slow bronze Wind Chimes on Plaza / Palace — synced to @palace's live bellState gusts & peaks!
      nextChimeIn -= dt;
      const gustSlope = palaceGust - prevGustVal;
      const isGustCrest = palacePeak || (prevGustSlope > 0 && gustSlope <= 0 && palaceGust > 0.86);
      if ((nextChimeIn <= 0 && (isGustCrest || nextChimeIn < -4.0)) && (z.plaza > 0.18 || z.palace > 0.25)) {
        const chimeVol = Math.max(z.plaza * 0.65, z.palace) * (0.72 + 0.28 * palaceGust);
        triggerWindChime(chimeVol);
        nextChimeIn = 5.5 + Math.random() * 6.5;
      }
      prevGustSlope = gustSlope;
      prevGustVal = palaceGust;

      // E) Deep cold Temple-Bell toll from the Palace every ~40 s
      nextBellIn -= dt;
      if (nextBellIn <= 0) {
        const bellReach = Math.max(z.palace, z.plaza * 0.85, z.stair * 0.32 * z.altitude, 0.10);
        if (bellReach > 0.12) {
          triggerTempleBell(bellReach);
        }
        nextBellIn = 38.0 + Math.random() * 5.0; // ~40 s period
      }
    }
  }

  // Public API exposed as ctx.registry.audio
  const api = {
    setMuted(flag) {
      muted = Boolean(flag);
      applyMute(0.08);
      return muted;
    },
    isMuted() {
      return muted;
    },
    toggleMute() {
      return api.setMuted(!muted);
    },
    /**
     * Smoothly ducks the ambient soundscape by `amount` ∈ [0, 1] (0 = full, 0.8 = -14 dB duck).
     * Intended for @story during pilgrim heartbeat & petrification climax moments.
     */
    duck(amount = 0, timeConstant = 0.18) {
      duckAmount = Math.max(0, Math.min(1, Number(amount) || 0));
      applyDuck(timeConstant);
      return duckAmount;
    },
    getState() {
      return {
        unlocked: started && ac?.state === 'running',
        audioState: ac ? ac.state : 'uninitialized',
        muted,
        duckAmount,
        zones: { ...lastZones },
      };
    },
    // Helper for dev/testing or cinematic cues (only sounds once AudioContext is unlocked)
    triggerBell(vol = 0.9) { triggerTempleBell(vol); },
    triggerChime(vol = 0.8) { triggerWindChime(vol); },
    triggerClapper(vol = 0.8) { triggerNightWatchClapper(vol); },
    playFootstep,
    playLanternAction,
    playFrostCrack,
    playStoryCue,
    unlock: unlockAudio,
  };

  return { update, api };
}
