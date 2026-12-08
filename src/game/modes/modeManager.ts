import { MODE_DEFINITIONS } from '../data/modeConfig';
import type { CorpId, GameModeId, ModeHUDState } from '../data/types';
import { createDealModeContext, type DealModeContext } from './dealMode';
import { createEliminatorContext, type EliminatorContext } from './eliminatorMode';
import { createFreeRoamContext, type FreeRoamContext } from './freeRoamMode';

export class ModeManager {
  public currentMode: GameModeId = 'career';
  public timerSeconds: number | null = MODE_DEFINITIONS.career.roundDurationSec;
  public corpFunds: Record<CorpId, number> = {
    goldmen: 15000,
    monsota: 15000,
    oxs: 15000,
    syndicate: 0,
  };
  public dealCtx: DealModeContext = createDealModeContext();
  public eliminatorCtx: EliminatorContext = createEliminatorContext();
  public freeRoamCtx: FreeRoamContext = createFreeRoamContext();
  public roundWinner: string | null = null;
  public eventLog: ModeHUDState['eventLog'] = [];
  private nextEventId = 1;

  public pushEvent = (text: string, tone: 'info' | 'gold' | 'alert' | 'success' = 'info'): void => {
    this.eventLog.unshift({ id: this.nextEventId++, text, tone, age: 0 });
    if (this.eventLog.length > 6) this.eventLog.pop();
  };

  public resetForMode(mode: GameModeId): void {
    const def = MODE_DEFINITIONS[mode];
    this.currentMode = mode;
    this.timerSeconds = def.roundDurationSec;
    this.corpFunds = {
      goldmen: def.startingCleanCash + def.startingDirtyCash,
      monsota: 15000,
      oxs: 15000,
      syndicate: 0,
    };
    this.dealCtx = createDealModeContext();
    this.eliminatorCtx = createEliminatorContext();
    this.roundWinner = null;
    this.eventLog = [];
    this.pushEvent(`MODE ACTIVE: ${def.title}`, 'gold');
  }

  public tick(dt: number): void {
    for (const ev of this.eventLog) ev.age += dt;
    this.eventLog = this.eventLog.filter((e) => e.age < 14);

    if (this.timerSeconds !== null && !this.roundWinner) {
      this.timerSeconds = Math.max(0, this.timerSeconds - dt);
      if (this.timerSeconds <= 0) {
        if (this.currentMode === 'deal') {
          const sorted = (['goldmen', 'monsota', 'oxs'] as CorpId[]).sort((a, b) => this.corpFunds[b] - this.corpFunds[a]);
          const top = sorted[0];
          this.roundWinner = `${top.toUpperCase()} WINS QUARTER ($${this.corpFunds[top].toLocaleString()})`;
        } else if (this.currentMode === 'eliminator') {
          this.roundWinner = this.eliminatorCtx.winner ?? 'TIME EXPIRED — CIVILIANS SURVIVED!';
        }
        if (this.roundWinner) this.pushEvent(this.roundWinner, 'success');
      }
    }
  }

  public buildHUDState(localRole: ModeHUDState['localRole']): ModeHUDState {
    const def = MODE_DEFINITIONS[this.currentMode];
    let eliminatorStatusText = '';
    if (this.currentMode === 'eliminator' && localRole) {
      if (localRole === 'eliminator') eliminatorStatusText = 'SECRET ROLE: ELIMINATOR — Hunt rivals before time expires.';
      else if (localRole === 'protector') eliminatorStatusText = 'SECRET ROLE: PROTECTOR — Follow radar pulses to stop the Eliminator.';
      else eliminatorStatusText = 'SECRET ROLE: CIVILIAN EXEC — Stay alert and survive.';
    }

    return {
      mode: this.currentMode,
      modeTitle: def.title,
      subtitle: def.subtitle,
      timerSeconds: this.timerSeconds,
      corpFunds: { ...this.corpFunds },
      activeContract: this.currentMode === 'deal' || this.currentMode === 'career' ? this.dealCtx.activeContract : null,
      localRole: this.currentMode === 'eliminator' ? localRole : null,
      eliminatorStatusText,
      radarPing: this.currentMode === 'eliminator' ? this.eliminatorCtx.lastPing : null,
      stuntStats: {
        bestJumpMeters: this.freeRoamCtx.bestJumpMeters,
        lastJumpMeters: this.freeRoamCtx.lastJumpMeters,
        secretDiscovered: this.freeRoamCtx.discoveredSecrets.size > 0,
      },
      roundWinner: this.roundWinner ?? this.eliminatorCtx.winner,
      eventLog: [...this.eventLog],
    };
  }
}
