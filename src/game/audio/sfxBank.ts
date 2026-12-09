/**
 * Procedural Sound Effect Bank
 * ----------------------------
 * Every game sound is registered here by id. A sound is a small Web Audio graph rendered
 * into any BaseAudioContext, so the same definition plays live in the game (AudioContext)
 * and renders offline for the agent Look & Listen harness (OfflineAudioContext):
 *
 *   npm run look -- sound sfx:cash_in
 *
 * File-based sounds (.wav/.mp3/.ogg) can be checked the same way: `npm run look -- sound path/to/file.wav`.
 *
 * Live gameplay plays them through src/game/audio/sfxPlayer.ts (pickup, trunk load, payout).
 */

export interface SfxDef {
  description: string;
  /** Total length including tail, used to size offline renders */
  durationSec: number;
  render: (ctx: BaseAudioContext, out: AudioNode, t0: number) => void;
}

function envGain(ctx: BaseAudioContext, out: AudioNode, t0: number, attack: number, peak: number, release: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + release);
  g.connect(out);
  return g;
}

function tone(ctx: BaseAudioContext, out: AudioNode, type: OscillatorType, freq: number, t0: number, attack: number, peak: number, release: number): OscillatorNode {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  osc.connect(envGain(ctx, out, t0, attack, peak, release));
  osc.start(t0);
  osc.stop(t0 + attack + release + 0.02);
  return osc;
}

/** Short burst of filtered white noise (thuds, scuffs, cash-drawer rattle). */
function noise(ctx: BaseAudioContext, out: AudioNode, t0: number, dur: number, filter: BiquadFilterType, freq: number, peak: number, q = 0.8): void {
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 1234567;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    data[i] = (seed / 0x3fffffff - 1) * (1 - i / len);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f).connect(envGain(ctx, out, t0, 0.003, peak, dur));
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

export const SFX_BANK: Record<string, SfxDef> = {
  ui_click: {
    description: 'Short neon UI blip for HUD buttons and phone menus',
    durationSec: 0.12,
    render: (ctx, out, t0) => {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5200;
      lp.connect(out);
      tone(ctx, lp, 'square', 1760, t0, 0.002, 0.25, 0.06);
    },
  },
  cash_in: {
    description: 'Two-note coin chime when dirty or clean cash lands in the wallet',
    durationSec: 0.75,
    render: (ctx, out, t0) => {
      tone(ctx, out, 'triangle', 1318.5, t0, 0.004, 0.45, 0.22); // E6
      tone(ctx, out, 'triangle', 1975.5, t0 + 0.09, 0.004, 0.4, 0.55); // B6
      tone(ctx, out, 'sine', 3951, t0 + 0.09, 0.002, 0.08, 0.3); // shimmer overtone
    },
  },
  item_pickup: {
    description: 'Soft grab when the player lifts an item: cardboard scuff plus a short rising blip',
    durationSec: 0.3,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.12, 'bandpass', 1400, 0.32, 0.9);
      const osc = tone(ctx, out, 'triangle', 520, t0 + 0.02, 0.006, 0.16, 0.12);
      osc.frequency.exponentialRampToValueAtTime(880, t0 + 0.12);
    },
  },
  trunk_load: {
    description: 'Heavy cargo thump as a crate lands in a trunk or van hold',
    durationSec: 0.45,
    render: (ctx, out, t0) => {
      const osc = tone(ctx, out, 'sine', 140, t0, 0.004, 0.75, 0.3);
      osc.frequency.exponentialRampToValueAtTime(52, t0 + 0.22);
      noise(ctx, out, t0, 0.16, 'lowpass', 700, 0.5);
      noise(ctx, out, t0 + 0.05, 0.09, 'bandpass', 2600, 0.08, 1.4); // wood creak tick
    },
  },
  payout_register: {
    description: 'Cash-register ka-ching for a job payout: drawer rattle, bell and a bright two-note chime',
    durationSec: 1.3,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.09, 'bandpass', 3200, 0.22, 1.2); // key clack
      noise(ctx, out, t0 + 0.08, 0.18, 'lowpass', 900, 0.3); // drawer slide
      tone(ctx, out, 'triangle', 2093, t0 + 0.12, 0.003, 0.32, 0.9); // bell C7
      tone(ctx, out, 'sine', 4186, t0 + 0.12, 0.002, 0.1, 0.5);
      tone(ctx, out, 'triangle', 1318.5, t0 + 0.26, 0.004, 0.34, 0.35); // E6
      tone(ctx, out, 'triangle', 1975.5, t0 + 0.35, 0.004, 0.3, 0.8); // B6
    },
  },
  pistol_shot: {
    description: '9mm pistol shot outdoors: sharp crack, chest thump and a short street slap-back',
    durationSec: 0.75,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.05, 'highpass', 2200, 0.5, 0.7); // supersonic crack
      noise(ctx, out, t0, 0.16, 'lowpass', 1400, 0.42); // muzzle blast body
      const thump = tone(ctx, out, 'sine', 120, t0, 0.002, 0.42, 0.14);
      thump.frequency.exponentialRampToValueAtTime(42, t0 + 0.12);
      noise(ctx, out, t0 + 0.006, 0.03, 'bandpass', 5200, 0.14, 2.5); // slide clack
      noise(ctx, out, t0 + 0.09, 0.55, 'bandpass', 700, 0.12, 0.6); // reflection off the buildings
    },
  },
  pistol_dry: {
    description: 'Empty pistol: a dry metallic hammer click',
    durationSec: 0.12,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.025, 'bandpass', 4200, 0.55, 3);
      tone(ctx, out, 'square', 2300, t0, 0.001, 0.06, 0.02);
      noise(ctx, out, t0 + 0.035, 0.02, 'bandpass', 3000, 0.25, 3); // spring settle
    },
  },
  hit_marker: {
    description: 'Hit confirmation tick when a shot lands on a person',
    durationSec: 0.12,
    render: (ctx, out, t0) => {
      tone(ctx, out, 'triangle', 1900, t0, 0.001, 0.28, 0.06);
      noise(ctx, out, t0, 0.03, 'bandpass', 3400, 0.18, 2);
    },
  },
  siren_wail: {
    description: 'Harbor police siren wail (one up-down sweep) heard when heat rises',
    durationSec: 1.7,
    render: (ctx, out, t0) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(620, t0);
      osc.frequency.linearRampToValueAtTime(1380, t0 + 0.75);
      osc.frequency.linearRampToValueAtTime(620, t0 + 1.5);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.08);
      g.gain.setValueAtTime(0.35, t0 + 1.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.65);
      osc.connect(bp).connect(g).connect(out);
      osc.start(t0);
      osc.stop(t0 + 1.7);
    },
  },
};

/** Play a registered sound live (for gameplay wiring) */
export function playSfx(ctx: AudioContext, id: keyof typeof SFX_BANK | string, out: AudioNode = ctx.destination): void {
  const def = SFX_BANK[id];
  if (!def) throw new Error(`Unknown sfx id: ${id}`);
  def.render(ctx, out, ctx.currentTime + 0.005);
}
