import { SANDBOX_INFO } from '../data/economyConfig';
import type { SandboxHUDState } from '../data/types';

export type EventTone = 'info' | 'gold' | 'alert' | 'success';

/** Stunt-jump records & discovered secret stashes for the current session */
export interface StuntContext {
  bestJumpMeters: number;
  lastJumpMeters: number;
  discoveredSecrets: Set<string>;
}

/**
 * Chrome Harbor unified Sandbox session: HUD event log + stunt records.
 * (Replaces the old multi-mode ModeManager — there is only one mode.)
 */
export class SandboxSession {
  public stunts: StuntContext = { bestJumpMeters: 0, lastJumpMeters: 0, discoveredSecrets: new Set() };
  public eventLog: SandboxHUDState['eventLog'] = [];
  private nextEventId = 1;

  public pushEvent = (text: string, tone: EventTone = 'info'): void => {
    this.eventLog.unshift({ id: this.nextEventId++, text, tone, age: 0 });
    if (this.eventLog.length > 6) this.eventLog.pop();
  };

  public reset(): void {
    this.eventLog = [];
    this.pushEvent(`CHROME HARBOR ONLINE: ${SANDBOX_INFO.title}`, 'gold');
  }

  public tick(dt: number): void {
    for (const ev of this.eventLog) ev.age += dt;
    this.eventLog = this.eventLog.filter((e) => e.age < 14);
  }

  public buildHUDState(): SandboxHUDState {
    return {
      title: SANDBOX_INFO.title,
      subtitle: SANDBOX_INFO.subtitle,
      eventLog: [...this.eventLog],
    };
  }
}

export function recordStuntJump(
  ctx: StuntContext,
  distanceMeters: number,
  surfaceId: string,
  pushEvent: (text: string, tone?: EventTone) => void
): void {
  const rounded = Math.round(distanceMeters * 10) / 10;
  ctx.lastJumpMeters = rounded;
  const isNewRecord = rounded > ctx.bestJumpMeters;
  if (isNewRecord) ctx.bestJumpMeters = rounded;

  const roofBonus = surfaceId.startsWith('bldg_') ? ' ROOFTOP LANDING!' : '';
  pushEvent(
    `STUNT JUMP: ${rounded.toFixed(1)}m${roofBonus}${isNewRecord ? ' (NEW BEST!)' : ''}`,
    roofBonus ? 'gold' : 'info'
  );
}
