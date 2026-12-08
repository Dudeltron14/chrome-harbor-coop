export interface FreeRoamContext {
  bestJumpMeters: number;
  lastJumpMeters: number;
  discoveredSecrets: Set<string>;
}

export function createFreeRoamContext(): FreeRoamContext {
  return {
    bestJumpMeters: 0,
    lastJumpMeters: 0,
    discoveredSecrets: new Set(),
  };
}

export function recordStuntJump(
  ctx: FreeRoamContext,
  distanceMeters: number,
  surfaceId: string,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void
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
