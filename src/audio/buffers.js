// ============================================================================
//  src/audio/buffers.js — Pre-generated reusable procedural AudioBuffers
//  Zero external audio files; shared across all soundscape layers to keep CPU low.
// ============================================================================

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Seamless looping stereo pink noise (Paul Kellet's 3-pole/7-pole approximation)
 * with end-to-start crossfade so looped wind/water/murmur never clicks.
 */
export function createPinkNoiseBuffer(audioCtx, durationSec = 6.0) {
  const sr = audioCtx.sampleRate;
  const len = Math.floor(sr * durationSec);
  const fadeLen = Math.floor(sr * 0.25);
  const buf = audioCtx.createBuffer(2, len, sr);
  const rand = mulberry32(4109);

  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    const raw = new Float32Array(len + fadeLen);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = rand() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    // Crossfade tail into start for seamless loop
    for (let i = 0; i < len; i++) {
      if (i < fadeLen) {
        const t = i / fadeLen;
        out[i] = raw[i] * t + raw[len + i] * (1 - t);
      } else {
        out[i] = raw[i];
      }
    }
  }
  return buf;
}

/**
 * Seamless sparse crackle & white-grain noise buffer (for flame crackle & stone grit).
 */
export function createCrackleBuffer(audioCtx, durationSec = 4.0) {
  const sr = audioCtx.sampleRate;
  const len = Math.floor(sr * durationSec);
  const buf = audioCtx.createBuffer(2, len, sr);
  const rand = mulberry32(8821);

  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const r = rand();
      // Subtle warm flicker hiss + rare tiny crisp flame micro-pops
      let s = (rand() * 2 - 1) * 0.08;
      if (r > 0.9988) {
        s += (rand() * 2 - 1) * (0.45 + rand() * 0.55);
      }
      // Slight soft smoothing to avoid digital harshness
      prev = prev * 0.35 + s * 0.65;
      out[i] = prev;
    }
  }
  return buf;
}

/**
 * Short 0.35s stereo white noise buffer reused by one-shot transients (clappers, grit, bell strike).
 */
export function createBurstNoiseBuffer(audioCtx) {
  const sr = audioCtx.sampleRate;
  const len = Math.floor(sr * 0.35);
  const buf = audioCtx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const rand = mulberry32(31415);
  for (let i = 0; i < len; i++) out[i] = rand() * 2 - 1;
  return buf;
}

/**
 * Cold moonlit stone-courtyard / canyon impulse response (2.9 s) for shared ConvolverNode.
 * Early stone slapback reflections + long chilly diffused tail.
 */
export function createColdReverbIR(audioCtx, durationSec = 2.9) {
  const sr = audioCtx.sampleRate;
  const len = Math.floor(sr * durationSec);
  const buf = audioCtx.createBuffer(2, len, sr);
  const rand = mulberry32(7733);

  const earlyTaps = [0.022, 0.047, 0.081, 0.125, 0.185];
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.pow(1 - i / len, 2.8) * Math.exp(-t * 1.15);
      const n = (rand() * 2 - 1) * env;
      // Gently darken late tail while keeping crisp cold air shimmer early on
      const damp = 0.25 + 0.55 * (i / len);
      lp = lp * damp + n * (1 - damp);
      out[i] = lp * 0.55;
    }
    for (let k = 0; k < earlyTaps.length; k++) {
      const idx = Math.floor((earlyTaps[k] + ch * 0.007) * sr);
      if (idx < len) out[idx] += (0.28 / (k + 1)) * (k % 2 === 0 ? 1 : -1);
    }
  }
  return buf;
}
