/**
 * Pure-TS audio analysis so an agent can "hear" a sound through numbers and a spectrogram.
 * No DOM / Web Audio dependency here — works on raw Float32Array channels.
 */

export interface SoundReport {
  durationSec: number;
  sampleRate: number;
  channels: number;
  peakDbfs: number;
  rmsDbfs: number;
  crestDb: number;
  clippedSamples: number;
  dcOffset: number;
  leadingSilenceMs: number;
  trailingSilenceMs: number;
  attackMs: number;
  /** Time from peak until the envelope falls 40 dB below peak (null if it never does) */
  decay40dBMs: number | null;
  stereo: { balanceDb: number; correlation: number } | null;
  spectrum: {
    centroidHz: number;
    rolloff85Hz: number;
    /** Share of energy per band, in percent */
    bands: { sub_20_60: number; bass_60_250: number; lowMid_250_2k: number; highMid_2k_6k: number; air_6k_20k: number };
  };
  pitch: { hz: number; note: string; confidence: number } | null;
  /** Coarse timeline: loudness + dominant frequency per slice */
  timeline: { tSec: number; dbfs: number; dominantHz: number; note: string }[];
  character: string[];
  summary: string;
  warnings: string[];
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function noteName(hz: number): string {
  if (!(hz > 0)) return '-';
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  return `${NOTES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -120);
const r1 = (x: number) => Math.round(x * 10) / 10;

/** In-place radix-2 FFT. re/im length must be a power of two. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

export const FFT_SIZE = 2048;
export const HOP = 512;

/** Magnitude spectrogram frames (Hann window) of a mono signal */
export function spectrogram(mono: Float32Array): Float32Array[] {
  const frames: Float32Array[] = [];
  const win = new Float32Array(FFT_SIZE).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  for (let start = 0; start + FFT_SIZE <= Math.max(mono.length, FFT_SIZE); start += HOP) {
    const re = new Float32Array(FFT_SIZE);
    const im = new Float32Array(FFT_SIZE);
    for (let i = 0; i < FFT_SIZE; i++) re[i] = (mono[start + i] ?? 0) * win[i];
    fft(re, im);
    const mag = new Float32Array(FFT_SIZE / 2);
    for (let i = 0; i < mag.length; i++) mag[i] = Math.hypot(re[i], im[i]) / (FFT_SIZE / 4);
    frames.push(mag);
  }
  return frames;
}

function autocorrPitch(x: Float32Array, sr: number): { hz: number; confidence: number } | null {
  const minLag = Math.floor(sr / 2000);
  const maxLag = Math.floor(sr / 50);
  if (x.length < maxLag * 2) return null;
  let energy = 0;
  for (let i = 0; i < x.length; i++) energy += x[i] * x[i];
  if (energy < 1e-6) return null;
  let bestLag = -1;
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < x.length; i++) s += x[i] * x[i + lag];
    s /= energy;
    if (s > best) {
      best = s;
      bestLag = lag;
    }
  }
  return bestLag > 0 ? { hz: sr / bestLag, confidence: Math.max(0, Math.min(1, best)) } : null;
}

export function analyzeSound(channels: Float32Array[], sampleRate: number): SoundReport {
  const n = channels[0]?.length ?? 0;
  const mono = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) mono[i] += ch[i] / channels.length;

  let peak = 0;
  let sumSq = 0;
  let sum = 0;
  let clipped = 0;
  for (const ch of channels) {
    for (let i = 0; i < n; i++) {
      const a = Math.abs(ch[i]);
      if (a > peak) peak = a;
      if (a >= 0.999) clipped++;
    }
  }
  for (let i = 0; i < n; i++) {
    sumSq += mono[i] * mono[i];
    sum += mono[i];
  }
  const rms = Math.sqrt(sumSq / Math.max(1, n));

  // Envelope (5 ms RMS windows)
  const envWin = Math.max(1, Math.round(sampleRate * 0.005));
  const env: number[] = [];
  for (let i = 0; i < n; i += envWin) {
    let s = 0;
    const end = Math.min(n, i + envWin);
    for (let j = i; j < end; j++) s += mono[j] * mono[j];
    env.push(Math.sqrt(s / (end - i)));
  }
  const envMs = (idx: number) => (idx * envWin * 1000) / sampleRate;
  const envPeak = Math.max(...env, 0);
  const envPeakIdx = env.indexOf(envPeak);
  const silent = (v: number) => db(v) < -60;
  const firstSound = env.findIndex((v) => !silent(v));
  const lastSound = env.length - 1 - [...env].reverse().findIndex((v) => !silent(v));
  const attackIdx = env.findIndex((v) => v >= envPeak * 0.9);
  let decayIdx = -1;
  for (let i = envPeakIdx; i < env.length; i++) {
    if (db(env[i]) <= db(envPeak) - 40) {
      decayIdx = i;
      break;
    }
  }

  // Spectrum
  const frames = spectrogram(mono);
  const binHz = sampleRate / FFT_SIZE;
  const avg = new Float32Array(FFT_SIZE / 2);
  for (const f of frames) for (let i = 0; i < f.length; i++) avg[i] += (f[i] * f[i]) / frames.length;
  let total = 0;
  let weighted = 0;
  for (let i = 1; i < avg.length; i++) {
    total += avg[i];
    weighted += avg[i] * i * binHz;
  }
  let cum = 0;
  let rolloff = 0;
  for (let i = 1; i < avg.length; i++) {
    cum += avg[i];
    if (cum >= total * 0.85) {
      rolloff = i * binHz;
      break;
    }
  }
  const band = (lo: number, hi: number) => {
    let e = 0;
    for (let i = Math.ceil(lo / binHz); i < Math.min(avg.length, hi / binHz); i++) e += avg[i];
    return total > 0 ? Math.round((e / total) * 1000) / 10 : 0;
  };
  const centroid = total > 0 ? weighted / total : 0;

  // Timeline: 8 slices (fewer for very short sounds)
  const slices = Math.max(1, Math.min(8, frames.length));
  const timeline: SoundReport['timeline'] = [];
  for (let s = 0; s < slices; s++) {
    const f0 = Math.floor((s * frames.length) / slices);
    const f1 = Math.max(f0 + 1, Math.floor(((s + 1) * frames.length) / slices));
    const acc = new Float32Array(FFT_SIZE / 2);
    for (let f = f0; f < f1; f++) for (let i = 0; i < acc.length; i++) acc[i] += frames[f][i];
    let maxI = 1;
    for (let i = 2; i < acc.length; i++) if (acc[i] > acc[maxI]) maxI = i;
    const s0 = f0 * HOP;
    const s1 = Math.min(n, f1 * HOP + FFT_SIZE);
    let e = 0;
    for (let i = s0; i < s1; i++) e += mono[i] * mono[i];
    const sliceDb = db(Math.sqrt(e / Math.max(1, s1 - s0)));
    const dom = sliceDb < -60 ? 0 : Math.round(maxI * binHz);
    timeline.push({ tSec: Math.round((s0 / sampleRate) * 100) / 100, dbfs: r1(sliceDb), dominantHz: dom, note: noteName(dom) });
  }

  // Pitch on the loudest 4096-sample window
  const pw = Math.min(4096, n);
  const pStart = Math.max(0, Math.min(n - pw, envPeakIdx * envWin - pw / 4));
  const p = autocorrPitch(mono.subarray(pStart, pStart + pw), sampleRate);
  const pitch = p && p.confidence > 0.45 ? { hz: Math.round(p.hz * 10) / 10, note: noteName(p.hz), confidence: Math.round(p.confidence * 100) / 100 } : null;

  // Stereo
  let stereo: SoundReport['stereo'] = null;
  if (channels.length >= 2) {
    const [l, r] = channels;
    let ll = 0;
    let rr = 0;
    let lr = 0;
    for (let i = 0; i < n; i++) {
      ll += l[i] * l[i];
      rr += r[i] * r[i];
      lr += l[i] * r[i];
    }
    stereo = { balanceDb: r1(db(Math.sqrt(rr)) - db(Math.sqrt(ll))), correlation: ll && rr ? Math.round((lr / Math.sqrt(ll * rr)) * 100) / 100 : 0 };
  }

  const durationSec = n / sampleRate;
  const attackMs = attackIdx >= 0 && firstSound >= 0 ? envMs(attackIdx - firstSound) : 0;
  const bands = {
    sub_20_60: band(20, 60),
    bass_60_250: band(60, 250),
    lowMid_250_2k: band(250, 2000),
    highMid_2k_6k: band(2000, 6000),
    air_6k_20k: band(6000, 20000),
  };

  const character: string[] = [];
  const audibleSec = firstSound >= 0 ? envMs(lastSound - firstSound + 1) / 1000 : 0;
  character.push(audibleSec < 0.15 ? 'very short' : audibleSec < 0.6 ? 'short' : audibleSec < 2 ? 'medium length' : 'long');
  character.push(attackMs < 10 ? 'percussive attack' : attackMs < 60 ? 'quick attack' : 'slow swell');
  character.push(centroid < 400 ? 'dark/boomy' : centroid < 1500 ? 'warm' : centroid < 4000 ? 'bright' : 'very bright/hissy');
  character.push(pitch ? `tonal (~${pitch.note})` : 'noisy/unpitched');
  const doms = timeline.filter((t) => t.dominantHz > 0).map((t) => t.dominantHz);
  if (doms.length >= 3) {
    const rising = doms.every((d, i) => i === 0 || d >= doms[i - 1] * 0.97);
    const falling = doms.every((d, i) => i === 0 || d <= doms[i - 1] * 1.03);
    const spread = Math.max(...doms) / Math.max(1, Math.min(...doms));
    const top = doms.indexOf(Math.max(...doms));
    const arch =
      top > 0 && top < doms.length - 1 &&
      doms.slice(0, top + 1).every((d, i) => i === 0 || d >= doms[i - 1] * 0.97) &&
      doms.slice(top).every((d, i, arr) => i === 0 || d <= arr[i - 1] * 1.03);
    if (spread > 1.3) character.push(rising ? 'pitch rises' : falling ? 'pitch falls' : arch ? 'pitch rises then falls' : 'pitch sweeps/wobbles');
  }

  const warnings: string[] = [];
  if (peak === 0) warnings.push('Completely silent output.');
  else if (db(peak) < -30) warnings.push(`Very quiet: peak ${r1(db(peak))} dBFS.`);
  if (clipped > 0) warnings.push(`${clipped} clipped samples (>= 0 dBFS) — reduce gain.`);
  if (Math.abs(sum / Math.max(1, n)) > 0.01) warnings.push('DC offset present.');
  if (firstSound > 0 && envMs(firstSound) > 50) warnings.push(`${Math.round(envMs(firstSound))} ms of leading silence — sound will feel late.`);
  if (stereo && stereo.correlation < -0.3) warnings.push('Stereo channels are out of phase (cancels in mono).');
  if (lastSound === env.length - 1 && db(env[env.length - 1]) > -30) warnings.push('Sound is cut off abruptly at the end (no fade/tail).');

  const summary = `${character.join(', ')}; ${r1(audibleSec)}s audible, peak ${r1(db(peak))} dBFS, energy mostly in ${
    Object.entries(bands).sort((a, b) => b[1] - a[1])[0][0]
  }`;

  return {
    durationSec: r1(durationSec * 100) / 100,
    sampleRate,
    channels: channels.length,
    peakDbfs: r1(db(peak)),
    rmsDbfs: r1(db(rms)),
    crestDb: r1(db(peak) - db(rms)),
    clippedSamples: clipped,
    dcOffset: Math.round((sum / Math.max(1, n)) * 10000) / 10000,
    leadingSilenceMs: firstSound >= 0 ? Math.round(envMs(firstSound)) : Math.round(durationSec * 1000),
    trailingSilenceMs: firstSound >= 0 ? Math.round(envMs(env.length - 1 - lastSound)) : 0,
    attackMs: Math.round(attackMs),
    decay40dBMs: decayIdx >= 0 ? Math.round(envMs(decayIdx - envPeakIdx)) : null,
    stereo,
    spectrum: { centroidHz: Math.round(centroid), rolloff85Hz: Math.round(rolloff), bands },
    pitch,
    timeline,
    character,
    summary,
    warnings,
  };
}

/** 16-bit PCM WAV encoder */
export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array {
  const n = channels[0].length;
  const nc = channels.length;
  const buf = new ArrayBuffer(44 + n * nc * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * nc * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, nc, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * nc * 2, true);
  v.setUint16(32, nc * 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * nc * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < nc; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return new Uint8Array(buf);
}
