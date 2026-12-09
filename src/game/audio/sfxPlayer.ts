import { playSfx } from './sfxBank';

/**
 * Live SFX output for gameplay cues. One lazily created AudioContext behind a master gain; browsers start it
 * suspended until the first key or click, so it is resumed on the first user gesture. Every call is
 * best-effort: no audio device (headless harness, blocked autoplay) simply means no sound.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let unlockBound = false;

function ensureContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = typeof window !== 'undefined' ? window.AudioContext : undefined;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Resume audio on the first user gesture (autoplay policy). Safe to call more than once. */
export function bindAudioUnlock(): void {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    const c = ensureContext();
    if (c && c.state === 'suspended') void c.resume().catch(() => {});
  };
  window.addEventListener('keydown', unlock, { once: true });
  window.addEventListener('pointerdown', unlock, { once: true });
}

/** Play a registered sfx id now (no-op if audio is unavailable or still locked). */
export function playGameSfx(id: string): void {
  // The context is only created by a user gesture, so nothing nags about autoplay before the player acts.
  const c = ctx;
  if (!c || !master || c.state !== 'running') return;
  try {
    playSfx(c, id, master);
  } catch {
    /* unknown id or audio failure: never break gameplay over a sound */
  }
}
