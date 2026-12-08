import type { AgentState, EliminatorRole } from '../data/types';
import { distXZ } from '../sim/math';

export interface EliminatorContext {
  radarTimer: number;
  lastPing: {
    active: boolean;
    bearingDeg: number;
    distance: number;
    label: string;
    age: number;
  } | null;
  winner: string | null;
  eliminationsCount: number;
}

export function createEliminatorContext(): EliminatorContext {
  return {
    radarTimer: 2.5,
    lastPing: null,
    winner: null,
    eliminationsCount: 0,
  };
}

export function assignEliminatorRoles(
  agents: AgentState[],
  preferredLocalRole?: EliminatorRole
): void {
  const roles: EliminatorRole[] = ['eliminator', 'protector', 'civilian', 'civilian'];
  // Shuffle deterministically or randomly while ensuring 1 eliminator & 1 protector
  const pool = [...roles];
  const local = agents.find((a) => a.isLocal);
  const others = agents.filter((a) => !a.isLocal);

  if (local) {
    if (preferredLocalRole) {
      local.role = preferredLocalRole;
      const idx = pool.indexOf(preferredLocalRole);
      if (idx !== -1) pool.splice(idx, 1);
    } else {
      // Give local player either Protector or Eliminator (70/30) so gameplay is immediately exciting
      const pick: EliminatorRole = Math.random() < 0.55 ? 'protector' : 'eliminator';
      local.role = pick;
      const idx = pool.indexOf(pick);
      if (idx !== -1) pool.splice(idx, 1);
    }
  }

  for (let i = 0; i < others.length; i++) {
    others[i].role = pool[i % pool.length] ?? 'civilian';
  }
}

export function stepEliminatorMode(
  ctx: EliminatorContext,
  agents: AgentState[],
  dt: number,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void
): void {
  if (ctx.lastPing) {
    ctx.lastPing.age += dt;
    if (ctx.lastPing.age > 5.0) {
      ctx.lastPing.active = false;
    }
  }

  if (ctx.winner) return;

  const local = agents.find((a) => a.isLocal);
  const eliminator = agents.find((a) => a.role === 'eliminator');
  const livingTargets = agents.filter((a) => a.alive && a.role !== 'eliminator');

  // Check win conditions
  if (eliminator && !eliminator.alive) {
    ctx.winner = 'PROTECTORS & CIVILIANS WIN — Eliminator Neutralized!';
    pushEvent(ctx.winner, 'success');
    return;
  }
  if (livingTargets.length === 0) {
    ctx.winner = 'ELIMINATOR WINS — All Corporate Targets Eliminated!';
    pushEvent(ctx.winner, 'alert');
    return;
  }

  // Periodic tracking pulse every 6.5s
  ctx.radarTimer -= dt;
  if (ctx.radarTimer <= 0 && local) {
    ctx.radarTimer = 6.5;

    let tracked: AgentState | undefined;
    let label = 'SIGNAL';
    if (local.role === 'protector' && eliminator && eliminator.alive) {
      tracked = eliminator;
      label = 'SUSPECT ELIMINATOR';
    } else if (local.role === 'eliminator' && livingTargets.length > 0) {
      livingTargets.sort((a, b) => distXZ(local.pos, a.pos) - distXZ(local.pos, b.pos));
      tracked = livingTargets[0];
      label = 'NEAREST TARGET';
    } else if (eliminator && eliminator.alive) {
      tracked = eliminator;
      label = 'DANGER SIGNAL';
    }

    if (tracked) {
      const dx = tracked.pos.x - local.pos.x;
      const dz = tracked.pos.z - local.pos.z;
      const dist = Math.hypot(dx, dz);
      const bearingRad = Math.atan2(dx, -dz); // 0 = North (-Z), 90 = East (+X)
      const bearingDeg = ((bearingRad * 180) / Math.PI + 360) % 360;
      ctx.lastPing = {
        active: true,
        bearingDeg,
        distance: Math.round(dist),
        label,
        age: 0,
      };
      pushEvent(`TRACKING PULSE: ${label} ${Math.round(dist)}m bearing ${Math.round(bearingDeg)}°`, 'alert');
    }
  }
}

export function applyEliminatorTakedown(
  ctx: EliminatorContext,
  attacker: AgentState,
  victim: AgentState,
  damage: number,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void
): void {
  if (!victim.alive || ctx.winner) return;
  victim.health = Math.max(0, victim.health - damage);
  if (victim.health <= 0) {
    victim.alive = false;
    ctx.eliminationsCount++;
    const roleTag = victim.role.toUpperCase();
    pushEvent(`${victim.name} (${roleTag}) neutralized by ${attacker.name}!`, 'alert');
  }
}
