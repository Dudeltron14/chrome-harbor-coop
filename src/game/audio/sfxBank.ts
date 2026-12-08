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
 * Status: starter sounds only — not yet wired into gameplay events.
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
