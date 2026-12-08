import { MODE_DEFINITIONS } from '../data/modeConfig';
import type { GameModeId, ModeHUDState } from '../data/types';
import { createFreeRoamContext, type FreeRoamContext } from './freeRoamMode';

export class ModeManager {
  public currentMode: GameModeId = 'sandbox';
  public freeRoamCtx: FreeRoamContext = createFreeRoamContext();
  public eventLog: ModeHUDState['eventLog'] = [];
  private nextEventId = 1;

  public pushEvent = (text: string, tone: 'info' | 'gold' | 'alert' | 'success' = 'info'): void => {
    this.eventLog.unshift({ id: this.nextEventId++, text, tone, age: 0 });
    if (this.eventLog.length > 6) this.eventLog.pop();
  };

  public resetForMode(mode: GameModeId = 'sandbox'): void {
    const def = MODE_DEFINITIONS[mode];
    this.currentMode = mode;
    this.eventLog = [];
    this.pushEvent(`CHROME HARBOR ONLINE: ${def.title}`, 'gold');
  }

  public tick(dt: number): void {
    for (const ev of this.eventLog) ev.age += dt;
    this.eventLog = this.eventLog.filter((e) => e.age < 14);
  }

  public buildHUDState(): ModeHUDState {
    const def = MODE_DEFINITIONS[this.currentMode];
    return {
      mode: this.currentMode,
      modeTitle: def.title,
      subtitle: def.subtitle,
      stuntStats: {
        bestJumpMeters: this.freeRoamCtx.bestJumpMeters,
        lastJumpMeters: this.freeRoamCtx.lastJumpMeters,
        secretDiscovered: this.freeRoamCtx.discoveredSecrets.size > 0,
      },
      eventLog: [...this.eventLog],
    };
  }
}
