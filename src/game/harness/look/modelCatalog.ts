import * as THREE from 'three';
import { GANGS } from '../../data/itemConfig';
import type { GangId, ItemKind, VehicleArchetypeId } from '../../data/types';
import { VEHICLE_ARCHETYPES } from '../../data/vehicleConfig';
import { createAgentRig, createItemRig, createVehicleRig } from '../../render/entityMeshes';
import { createItem } from '../../sim/itemSystem';
import { GameSimulation } from '../../sim/simulation';

/**
 * Everything the Look harness can put on the turntable: `npm run look -- model <id>`.
 *
 * Adding a new 3D model? Register a factory in CUSTOM_MODELS (id -> () => Object3D) so agents
 * can inspect it. Models must face +Z (game forward), stand on y = 0, and use metres.
 * Imported .glb/.gltf files need no registration: `npm run look -- model path/to/model.glb`.
 */
export const CUSTOM_MODELS: Record<string, () => THREE.Object3D> = {};

const ITEM_KINDS: ItemKind[] = ['cash_dirty', 'cyber_stash', 'vault_duffel', 'freight_pallet', 'garbage_bag', 'sidearm'];
const AGENT_LOOKS = ['player', 'police', 'civilian', 'fleet_driver', ...Object.keys(GANGS).map((g) => `gang:${g}`)];

export function listModelIds(): string[] {
  return [
    ...(Object.keys(VEHICLE_ARCHETYPES) as VehicleArchetypeId[]).flatMap((a) => [`vehicle:${a}`, `vehicle:${a}+ram`]),
    ...AGENT_LOOKS.map((a) => `agent:${a}`),
    ...ITEM_KINDS.map((k) => `item:${k}`),
    ...Object.keys(CUSTOM_MODELS),
  ];
}

let colorSource: GameSimulation | null = null;
/** Real in-game colours come from a throwaway simulation's spawned entities */
function sim(): GameSimulation {
  colorSource ??= new GameSimulation(`look-colors-${Date.now()}`);
  return colorSource;
}

export function buildModel(id: string): THREE.Object3D {
  if (CUSTOM_MODELS[id]) return CUSTOM_MODELS[id]();

  const [kind, rawArg = ''] = id.split(/:(.*)/s);
  if (kind === 'vehicle') {
    const [arch, mod] = rawArg.split('+') as [VehicleArchetypeId, string | undefined];
    if (!VEHICLE_ARCHETYPES[arch]) throw new Error(`Unknown vehicle archetype "${arch}". Try: ${Object.keys(VEHICLE_ARCHETYPES).join(', ')}`);
    const real = sim().vehicles.find((v) => v.archetype === arch);
    return createVehicleRig({
      archetype: arch,
      color: real?.color ?? 0x8899aa,
      accentColor: real?.accentColor ?? 0x00d4ff,
      hasRamBumper: mod === 'ram' || Boolean(real?.hasRamBumper),
    }).root;
  }
  if (kind === 'agent') {
    const agents = sim().agents;
    const match =
      rawArg === 'player'
        ? agents.find((a) => a.isLocal)
        : rawArg === 'police'
          ? agents.find((a) => a.isPolice)
          : rawArg === 'fleet_driver'
            ? agents.find((a) => a.isFleetDriver)
            : rawArg.startsWith('gang:')
              ? agents.find((a) => a.gang === (rawArg.slice(5) as GangId))
              : agents.find((a) => !a.isLocal && !a.isPolice && !a.gang && !a.isFleetDriver);
    const gang = rawArg.startsWith('gang:') ? GANGS[rawArg.slice(5) as GangId] : undefined;
    if (!match && !gang && rawArg !== 'fleet_driver') throw new Error(`Unknown agent look "${rawArg}". Try: ${AGENT_LOOKS.join(', ')}`);
    return createAgentRig(match?.suitColor ?? gang?.suit ?? 0x334155, match?.tieColor ?? gang?.tie ?? 0x94a3b8).root;
  }
  if (kind === 'item') {
    if (!ITEM_KINDS.includes(rawArg as ItemKind)) throw new Error(`Unknown item kind "${rawArg}". Try: ${ITEM_KINDS.join(', ')}`);
    // Item rigs pivot at their centre (ItemEntity.pos is the centre) — lift onto the grid for viewing
    const rig = createItemRig(createItem(rawArg, { x: 0, y: 0, z: 0 })).root;
    const box = new THREE.Box3().setFromObject(rig, true);
    const holder = new THREE.Group();
    rig.position.set(0, -box.min.y, 0);
    holder.add(rig);
    return holder;
  }
  throw new Error(`Unknown model "${id}". Run: npm run look -- list`);
}
