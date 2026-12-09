import { CameraRig } from '../render/cameraRig';
import { addDowntownPrototype } from '../data/downtownPrototype';
import { findStreetLampPositions, isInsideRoad } from '../data/streetLamps';
import { buildShotFloorBoxes, castRay } from '../sim/ballistics';
import { stepAgentOnFoot } from '../sim/agentPhysics';
import { createEmptyPlayerInput } from '../sim/botAI';
import { buildSolidColliders, querySupportSurface } from '../sim/math';
import { findConnectedRoadPath } from '../sim/pathfinding';
import { validateCitySpatialInvariants } from '../sim/spatialValidator';
import { stepVehiclePhysics } from '../sim/vehiclePhysics';
import { AgentHarness } from './agentHarness';
import { CITY_CONFIG } from '../data/cityConfig';
import { GameSimulation } from '../sim/simulation';
import { RACK_CATALOG } from '../data/itemConfig';

/**
 * Playable scenario tests: each one plays a real gameplay loop through the agent harness
 * (autopilot + button presses, same inputs as a human) and asserts the outcome.
 * Cheats are only used for setup that would otherwise take minutes of grinding.
 *
 *   npm run test:scenarios            # all scenarios
 *   npm run test:scenarios -- fence   # only scenarios whose name contains "fence"
 */

type Obs = ReturnType<AgentHarness['observe']>;

class AssertionFailed extends Error {}

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

function arrived(h: AgentHarness, target: string, opts: Parameters<AgentHarness['goto']>[1] = {}): void {
  const r = h.goto(target, { timeoutSec: 150, ...opts });
  expect(r.status === 'arrived', `goto ${target} -> ${r.status} (${r.distanceRemaining}m left${r.note ? `, ${r.note}` : ''})`);
}

const nearestItem = (o: Obs, kind: string) => o.nearby.items.find((i) => i.kind === kind);

interface Scenario {
  name: string;
  /** World seed; defaults to 1337. Use the seed from an issue's repro to replay it. */
  seed?: number;
  run: (h: AgentHarness) => void;
}

const scenarios: Scenario[] = [
  {
    name: 'alder point: the Wren Passage is walkable through the backyard and gate',
    run: (h) => {
      const city = addDowntownPrototype(h.sim.city);
      const pavement = (id: string) => city.decks.find((deck) => deck.id === id)!;
      const upper = pavement('alder_cut_through_upper');
      const turn = pavement('alder_cut_through_turn');
      const lower = pavement('alder_cut_through_lower');
      const colliders = buildSolidColliders(city);
      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      foot.pos = { x: upper.x - upper.width / 2 - 1, y: 0, z: upper.z };
      const input = { ...createEmptyPlayerInput(), throttle: 0.55 };
      const walk = (yaw: number, reached: () => boolean) => {
        foot.yaw = yaw;
        foot.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 900 && !reached(); i++) stepAgentOnFoot(foot, input, city, colliders, 1 / 60);
        expect(reached(), `pedestrian hit a shortcut obstruction at ${JSON.stringify(foot.pos)}`);
      };
      walk(Math.PI / 2, () => foot.pos.x >= turn.x);
      walk(Math.PI, () => foot.pos.z <= lower.z);
      walk(-Math.PI / 2, () => foot.pos.x <= lower.x - lower.width / 2);

      const footway = pavement('alder_court_footway');
      const courtGate = pavement('alder_court_side_gate');
      foot.pos = { x: footway.x, y: 0, z: footway.z + footway.depth / 2 + 1 };
      walk(Math.PI, () => foot.pos.z <= courtGate.z);
      walk(Math.PI / 2, () => foot.pos.x >= courtGate.x + courtGate.width / 2);
    },
  },
  {
    name: 'tideline boardwalk: cross the hotel roof and recover a short jump to the service lane',
    run: (h) => {
      const city = addDowntownPrototype(h.sim.city);
      const colliders = buildSolidColliders(city);
      const ramp = (id: string) => city.ramps.find((item) => item.id === id)!;
      const entrance = ramp('tideline_garage_ramp');
      const descent = ramp('tideline_roof_return');
      const jump = ramp('tideline_lower_yard_jump');
      const serviceRoad = city.roads.find(({ id }) => id === 'tideline_service_lane')!;
      const car = h.sim.getLocalVehicle()!;
      const input = { ...createEmptyPlayerInput(), throttle: 0.4 };
      const drive = (yaw: number, reached: () => boolean) => {
        car.yaw = yaw;
        car.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 900 && !reached(); i++) stepVehiclePhysics(car, input, city, colliders, 1 / 60);
        expect(reached(), `car stalled at ${JSON.stringify(car.pos)}`);
      };
      car.pos = { x: entrance.x + entrance.length / 2 + 4, y: entrance.baseY, z: entrance.z };
      drive(-Math.PI / 2, () => car.pos.x <= descent.x);
      expect(Math.abs(car.pos.y - entrance.topY) < 0.1, 'car should drive across the service bridge and onto the hotel');
      drive(Math.PI, () => car.pos.z <= serviceRoad.z + 1);
      expect(car.pos.y < 0.1, 'hotel descent should lead onto the service lane');

      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      foot.pos = { x: entrance.x + entrance.length / 2 + 2, y: entrance.baseY, z: entrance.z };
      foot.yaw = -Math.PI / 2;
      const walkInput = { ...input, throttle: 1 };
      for (let i = 0; i < 1200 && foot.pos.x > descent.x; i++) stepAgentOnFoot(foot, walkInput, city, colliders, 1 / 60);
      expect(foot.pos.x <= descent.x && Math.abs(foot.pos.y - descent.topY) < 0.1, 'bridge should also be walkable');
      foot.yaw = Math.PI;
      foot.vel = { x: 0, y: 0, z: 0 };
      for (let i = 0; i < 1200 && foot.pos.z > serviceRoad.z + 1; i++) stepAgentOnFoot(foot, walkInput, city, colliders, 1 / 60);
      expect(foot.pos.z <= serviceRoad.z + 1 && foot.pos.y < 0.1, 'pedestrians should walk down to the service lane');

      car.pos = { x: jump.x, y: jump.baseY, z: jump.z + jump.length / 2 + 2 };
      let airborne = false;
      drive(Math.PI, () => {
        airborne ||= !car.grounded;
        return airborne && car.grounded;
      });
      expect(car.pos.z < jump.z - jump.length / 2 && car.pos.y < 0.1, 'short jump should land in the lower yard');
      drive(Math.PI, () => car.pos.z <= serviceRoad.z + 1);
    },
  },
  {
    name: 'alder point: the cul-de-sac is connected and street lamps clear all roads',
    run: (h) => {
      const exchange = addDowntownPrototype(h.sim.city);
      const arrival = exchange.roadGraph.find(({ id }) => id === 'exchange_0_0')!;
      const court = exchange.roadGraph.find(({ id }) => id === 'alder_court')!;
      const route = findConnectedRoadPath(exchange, { ...arrival, y: 0 }, { ...court, y: 0 });
      expect(route?.at(-1)?.id === court.id, 'Alder Court should be routable from North Exchange');
      for (let i = 1; i < route.length; i++) {
        const start = route[i - 1];
        const end = route[i];
        for (let sample = 0; sample <= 10; sample++) {
          const t = sample / 10;
          const x = start.x + (end.x - start.x) * t;
          const z = start.z + (end.z - start.z) * t;
          expect(exchange.roads.some((road) => isInsideRoad(road, x, z)), `route leaves the pavement between ${start.id} and ${end.id}`);
        }
      }
      for (const city of [h.sim.city, exchange]) {
        const lamps = findStreetLampPositions(city);
        expect(lamps.length > 30, 'the city should retain working street lighting');
        for (const lamp of lamps) {
          expect(!city.roads.some((road) => isInsideRoad(road, lamp.x, lamp.z, 0.55)), 'a generated street lamp overlaps a road');
        }
      }
      const lamps = findStreetLampPositions(exchange);
      expect(lamps.some((lamp) => Math.hypot(lamp.x - court.x, lamp.z - court.z) < 25), 'Alder Court should have curbside lighting');
      const apron = exchange.decks.find(({ id }) => id === 'exchange_print_loading')!;
      expect(lamps.every((lamp) =>
        Math.abs(lamp.x - apron.x) > apron.width / 2 + 0.55 || Math.abs(lamp.z - apron.z) > apron.depth / 2 + 0.55
      ), 'Union Press needs a clear loading apron');
      const obstructed = validateCitySpatialInvariants({
        ...exchange,
        props: [...exchange.props, {
          id: 'apron_test_lamp', kind: 'lamp', x: apron.x, z: apron.z, baseY: apron.topY,
          width: 0.4, depth: 0.4, height: 6.5, yaw: 0, color: 0, solid: false,
        }],
      });
      expect(obstructed.issues.some(({ code, entityId }) => code === 'LAMP_BLOCKS_ROAD' && entityId === 'apron_test_lamp'),
        'spatial validation should reject authored lamps on a loading apron');
    },
  },
  {
    name: 'north exchange: patrons can enter quick stops and leave through the stockroom',
    run: (h) => {
      const city = addDowntownPrototype(h.sim.city);
      const colliders = buildSolidColliders(city);
      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      const shops = city.sites.filter((site) => site.district === 'North Exchange' && site.tierHint === 'quick_stop');
      expect(shops.length === 3, 'North Exchange should have three walkable shops');
      for (const shop of shops) {
        const front = shop.nodes.front_entry;
        const rear = shop.nodes.back_entry;
        foot.yaw = front.yaw;
        foot.pos = { x: front.x, y: front.baseY, z: front.z + 1.5 };
        foot.vel = { x: 0, y: 0, z: 0 };
        let visited = false;
        for (let i = 0; i < 450 && foot.pos.z > rear.z - 1; i++) {
          stepAgentOnFoot(foot, input, city, colliders, 1 / 60);
          visited ||= foot.insideBuildingId === shop.id;
        }
        expect(visited && foot.pos.z <= rear.z - 1 && foot.insideBuildingId === null, `should walk through both doors of ${shop.id}`);
      }
    },
  },
  {
    name: 'north exchange: streets and garage-to-rooftop route pass spatial checks',
    run: (h) => {
      const city = addDowntownPrototype(h.sim.city);
      const report = validateCitySpatialInvariants(city);
      expect(report.passed, report.issues.map((issue) => issue.message).join('\n'));
      expect(city.landingStrips?.length === 4, 'expect the public airstrip and three island strips');
      const mainland = city.roadGraph.find(({ id }) => id === 'lighthouse_shore')!;
      const island = city.roadGraph.find(({ id }) => id === 'lighthouse_strip_junction')!;
      expect(findConnectedRoadPath(city, { ...mainland, y: 0 }, { ...island, y: 0 })?.length === 2, 'the lighthouse island should be attached to the road graph by the causeway');
      for (let x = mainland.x; x <= island.x; x++) {
        expect(!querySupportSurface(city, x, mainland.z, 0).isWater, 'the causeway needs continuous ground contact');
      }
      const roof = city.sites.find(({ id }) => id === 'exchange_roof')!.nodes.terrace;
      expect(querySupportSurface(city, roof.x, roof.z, roof.baseY).surfaceId === 'exchange_roof', 'terrace needs driveable support');
      const car = h.sim.getLocalVehicle()!;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 0.4 };
      const ramp = city.ramps.find(({ id }) => id === 'exchange_garage_ramp')!;
      const drive = (yaw: number, done: () => boolean) => {
        car.yaw = yaw;
        car.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 600 && !done(); i++) stepVehiclePhysics(car, input, city, colliders, 1 / 60);
        expect(done(), `car stalled at ${JSON.stringify(car.pos)}`);
      };
      car.pos = { x: ramp.x, y: ramp.baseY, z: ramp.z + ramp.length / 2 + 4 };
      drive(Math.PI, () => car.pos.z <= roof.z);
      expect(Math.abs(car.pos.y - roof.baseY) < 0.1, 'car should climb from the street onto the garage deck');
      drive(Math.PI / 2, () => car.pos.x >= roof.x);
      expect(Math.abs(car.pos.y - roof.baseY) < 0.1, 'car should cross the connector onto the terrace');
      const descent = city.ramps.find(({ id }) => id === 'exchange_terrace_return')!;
      drive(0, () => car.pos.z > descent.z + descent.length / 2 + 1);
      expect(car.pos.y < 0.15, 'car should return to street height');

      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      foot.pos = { x: ramp.x, y: ramp.baseY, z: ramp.z + ramp.length / 2 + 2 };
      const walk = (yaw: number, done: () => boolean) => {
        foot.yaw = yaw;
        foot.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 900 && !done(); i++) {
          stepAgentOnFoot(foot, { ...input, throttle: 1 }, city, colliders, 1 / 60);
        }
        expect(done(), `pedestrian stalled at ${JSON.stringify(foot.pos)}`);
      };
      walk(Math.PI, () => foot.pos.z <= roof.z);
      walk(Math.PI / 2, () => foot.pos.x >= roof.x);
      expect(Math.abs(foot.pos.y - roof.baseY) < 0.1, 'pedestrian should reach the terrace');
      walk(0, () => foot.pos.z > descent.z + descent.length / 2 + 1);
      expect(foot.pos.y < 0.15, 'pedestrian should return to street height');

      const jump = city.ramps.find(({ id }) => id === 'exchange_drop_ramp')!;
      car.pos = { x: jump.x, y: jump.baseY, z: jump.z + jump.length / 2 + 2 };
      let launched = false;
      drive(Math.PI, () => {
        launched ||= !car.grounded;
        return launched && car.grounded;
      });
      expect(car.pos.z < jump.z - jump.length / 2 && car.pos.y < 0.15, 'short jump should land on the lower recovery lane');

      const portRamp = city.ramps.find(({ id }) => id === 'port_crane_entry')!;
      const portReturn = city.ramps.find(({ id }) => id === 'port_crane_return')!;
      car.pos = { x: portRamp.x - portRamp.length / 2 - 3, y: portRamp.baseY, z: portRamp.z };
      drive(Math.PI / 2, () => car.pos.x >= (portRamp.x + portReturn.x) / 2);
      expect(Math.abs(car.pos.y - portRamp.topY) < 0.1, 'car should climb above the container yard');
      drive(Math.PI / 2, () => car.pos.x > portReturn.x + portReturn.length / 2 + 1);
      expect(car.pos.y < 0.15, 'container yard return should reach the street');
    },
  },
  {
    name: 'terrain: both faces of a heightfield cell support actors above the waterline',
    run: (h) => {
      const city = {
        ...h.sim.city,
        buildings: [], decks: [], ramps: [], bridges: [],
        waterY: 0,
        terrain: { minX: 0, minZ: 0, cellSize: 10, columns: 2, rows: 2, heights: [-2, 2, 2, 10] },
      };
      expect(querySupportSurface(city, 2, 2, 20).isWater, 'the low coast should be underwater');
      expect(Math.abs(querySupportSurface(city, 5, 2, 20).y - 0.8) < 1e-6, 'the first triangle should interpolate the shore');
      expect(Math.abs(querySupportSurface(city, 8, 8, 20).y - 6.8) < 1e-6, 'the second triangle should interpolate the hill');
      expect(querySupportSurface(city, 11, 2, 20).isWater, 'outside the heightfield should be sea');
      const car = h.sim.getLocalVehicle()!;
      car.lastSafePos = { x: city.terrain.cellSize / 2, y: 0.8, z: city.terrain.cellSize / 5 };
      car.pos = { x: car.lastSafePos.x - 3, y: city.waterY, z: car.lastSafePos.z };
      stepVehiclePhysics(car, createEmptyPlayerInput(), city, [], 1 / 60);
      expect(car.pos.x === car.lastSafePos.x && car.pos.z === car.lastSafePos.z, 'splash should return to the last grounded shore point');
    },
  },
  {
    name: 'placements: spatial validation rejects blocked and disconnected entries',
    run: (h) => {
      const city = h.sim.city;
      const blocked = validateCitySpatialInvariants({
        ...city,
        props: [...city.props, {
          id: 'fence_approach_obstruction', kind: 'crate', width: 2, depth: 2, height: 2, color: 0, solid: true,
          ...city.sites.find((site) => site.id === city.placements.fence.siteId)!.nodes.front_entry,
        }],
      });
      expect(blocked.issues.some(({ code }) => code === 'SITE_ENTRY_BLOCKED'), 'should reject a crate in the entrance');
      const disconnected = validateCitySpatialInvariants({
        ...city,
        roadGraph: city.roadGraph.map((node) => ({ ...node, neighbors: [] })),
      });
      expect(disconnected.issues.some(({ code }) => code === 'SITE_ENTRY_UNREACHABLE'), 'should reject a disconnected entrance');
    },
  },
  {
    name: 'placements: spatial validation rejects missing Sites and nodes',
    run: (h) => {
      const city = h.sim.city;
      const report = validateCitySpatialInvariants({
        ...city,
        placements: {
          ...city.placements,
          fence: { ...city.placements.fence, nodeId: 'missing_node' },
          spawn_police_1: { ...city.placements.spawn_police_1, siteId: 'missing_site' },
        },
      });
      expect(!report.passed, 'invalid placements should fail spatial validation');
      const invalidFeatures = report.issues.filter((issue) => issue.code === 'INVALID_PLACEMENT').map((issue) => issue.entityId);
      expect(invalidFeatures.includes('fence') && invalidFeatures.includes('spawn_police_1'), 'report should identify both invalid placements');
    },
  },
  {
    name: 'placements: the simulation resolves features against the running map',
    run: () => {
      const base = CITY_CONFIG;
      const source = base.sites.find((site) => site.id === base.placements.litter_waterfront.siteId)!.nodes.pickup;
      const moved = { ...source, x: source.x + 3, z: source.z - 2 };
      const city = {
        ...base,
        sites: [...base.sites, { id: 'scenario_litter_site', district: 'Scenario', tierHint: 'exterior' as const, nodes: { pickup: moved } }],
        placements: { ...base.placements, litter_waterfront: { siteId: 'scenario_litter_site', nodeId: 'pickup' } },
      };
      const sim = new GameSimulation('scenario-running-map', undefined, city);
      const bags = sim.items.filter((item) => item.kind === 'garbage_bag');
      const at = (p: { x: number; z: number }) => bags.some((bag) => Math.hypot(bag.pos.x - p.x, bag.pos.z - p.z) < 0.01);
      expect(at(moved), 'litter should spawn at the running map\'s placement');
      expect(!at(source), 'litter should not fall back to the default Site');
    },
  },
  {
    name: 'boot: fresh career, spatial OK, starter kit',
    run: (h) => {
      expect(h.sim.spatialReport.passed, 'spatial validation failed at boot');
      const o = h.observe();
      expect(o.player.mode === 'driving' && o.vehicle?.id === 'spawn_player_sedan', 'should start in the crew sedan');
      expect(o.wallet.dirty === 5000 && o.wallet.clean === 4500, `unexpected starting wallet ${JSON.stringify(o.wallet)}`);
      expect(o.player.hands[0].includes('Sidearm') && o.player.hands.slice(1).every((s) => s === 'empty'), `starter hands ${o.player.hands}`);
      expect(o.player.zone === 'outskirts' && o.heat === 0, 'should start safe in the Outskirts');
      const owned = h.sim.vehicles.filter((v) => v.isPersonalOwned && v.archetype !== 'truck').map((v) => v.archetype);
      expect(owned.length === 1 && owned[0] === 'sedan', `should start with only the sedan, got ${owned}`);
      const id = h.cheatGiveVehicle('van');
      expect(h.sim.vehicles.some((v) => v.id === id && v.archetype === 'van'), 'cheatGiveVehicle did not add a van');
      h.sim.hideoutToggleSmuggling();
      expect(!h.sim.career.aiFleetSmuggling, 'smuggling must stay disabled');
      expect(/^\d\d:\d\d$/.test(h.observe().wallet.clock), 'observe should expose the in-game clock');
    },
  },
  {
    name: 'recycling: grab bag, scoop litter, cash in for clean cash',
    run: (h) => {
      arrived(h, 'recycling');
      h.press('enter_exit');
      h.press('interact'); // free garbage bag
      let o = h.observe();
      const bagSlot = o.player.hands.findIndex((s) => s.includes('Scrap Bag'));
      expect(bagSlot >= 0, `no garbage bag in hands: ${o.player.hands}`);
      h.press(`slot_${bagSlot + 1}` as 'slot_1'); // free bag lands in an empty slot — make it the active hand
      const litter = h.sim.items.find((i) => i.kind === 'garbage_bag' && !i.consumed && !i.holderId && (i.trashCount ?? 0) > 0 && i.pos.z > 100);
      expect(litter, 'no outskirts litter bag found');
      arrived(h, litter.id, { radius: 2 });
      h.press('interact');
      o = h.observe();
      expect(o.events.some((e) => e.includes('Collected city litter')), `scoop failed: ${o.events}`);
      arrived(h, 'recycling');
      const before = h.sim.career.cleanCash;
      h.press('interact');
      expect(h.sim.career.cleanCash === before + 600, `expected +$600 clean, got ${h.sim.career.cleanCash - before}`);
    },
  },
  {
    name: 'freight: van + trunk loading, drive the pallet to the docks, get paid',
    run: (h) => {
      // Sedans can't carry bulk freight; a new career has to get a van (cheat = stand-in for buying/borrowing one)
      h.press('enter_exit');
      const vanId = h.cheatGiveVehicle('van');
      arrived(h, vanId, { radius: 3 });
      h.press('enter_exit');
      expect(h.observe().vehicle?.id === vanId, 'did not get into the van');
      h.menu('accept_freight');
      let o = h.observe();
      expect(o.job?.kind === 'pallet', `expected pallet job, got ${JSON.stringify(o.job)}`);
      arrived(h, 'job', { fast: true }); // drive to pickup
      h.press('enter_exit');
      o = h.observe();
      const pallet = nearestItem(o, 'freight_pallet');
      expect(pallet, 'pallet not spawned at pickup');
      arrived(h, pallet.id, { radius: 2 });
      h.press('interact');
      expect(h.observe().player.hands.some((s) => s.includes('Freight Pallet')), 'pallet not in hands');
      arrived(h, `rear:${vanId}`, { radius: 1.2 });
      h.press('interact'); // opens the trunk
      h.press('interact'); // loads the held pallet
      expect(h.sim.vehicles.find((v) => v.id === vanId)!.trunkSlots.length === 1, `pallet not loaded in trunk: ${h.observe().events}`);
      arrived(h, vanId, { radius: 2.5 });
      h.press('enter_exit');
      h.wait(0.2);
      expect(h.observe().job?.pickedUp, `pallet not registered as picked up: ${h.observe().events}`);
      const before = h.sim.career.cleanCash;
      arrived(h, 'job', { fast: true, timeoutSec: 240 }); // drive to the dropoff
      h.wait(0.2);
      expect(h.sim.career.cleanCash > before, 'no freight payout');
      expect(h.sim.career.activeFreightJob === null, 'job should be complete');
    },
  },
  {
    name: 'hideout services: refill, repair and ram bumper only charge for real work on your own vehicle',
    run: (h) => {
      const cash = () => h.sim.career.cleanCash + h.sim.career.dirtyCash;
      const lastEvent = () => h.observe().events.at(-1) ?? '';
      const sedan = h.sim.getLocalVehicle()!;
      const pistol = h.sim.items.find((i) => i.kind === 'sidearm' && i.holderId === h.sim.getLocalAgent().id)!;

      // Pistol refill: a full magazine costs nothing; a partly empty one costs $350
      let before = cash();
      h.menu('buy_sidearm');
      expect(cash() === before && lastEvent().includes('already full'), `full magazine refill: charged $${before - cash()}, "${lastEvent()}"`);
      pistol.ammo = 5;
      h.menu('buy_sidearm');
      expect(cash() === before - 350 && pistol.ammo === 12, `refill should cost $350 and fill to 12, charged $${before - cash()}, ammo ${pistol.ammo}`);

      // Repair & Respray: free refusal at full health, $800 when damaged
      before = cash();
      h.menu('repair_respray');
      expect(cash() === before && lastEvent().includes('perfect shape'), `repair at full health: charged $${before - cash()}, "${lastEvent()}"`);
      sedan.health = 40;
      h.menu('repair_respray');
      expect(cash() === before - 800 && sedan.health === sedan.maxHealth, `repair should cost $800, charged $${before - cash()}`);

      // Ram bumper: your fleet's box truck is parked across the Outskirts at the freight yard, so sitting in the sedan fits nothing
      const freightTruck = h.sim.vehicles.find((v) => v.archetype === 'truck')!;
      before = cash();
      h.menu('ram_bumper');
      expect(cash() === before && !freightTruck.hasRamBumper, `ram bumper went to someone else's truck (charged $${before - cash()})`);
      h.press('enter_exit');
      const vanId = h.cheatGiveVehicle('van');
      const van = h.sim.vehicles.find((v) => v.id === vanId)!;
      h.menu('ram_bumper');
      expect(van.hasRamBumper && cash() === before - 2500 && lastEvent().includes(van.label), `bumper should go on your parked ${van.label}: "${lastEvent()}"`);

      // On foot, far from every vehicle you own: nothing to repair, nothing charged
      sedan.health = 40;
      const me = h.sim.getLocalAgent();
      h.cheatTeleport(me.pos.x + 60, me.pos.z);
      before = cash();
      h.menu('repair_respray');
      expect(cash() === before && sedan.health === 40, `repaired a car ${Math.round(Math.hypot(sedan.pos.x - me.pos.x, sedan.pos.z - me.pos.z))} m away`);
    },
  },
  {
    name: 'freight: a pallet in hand cannot ride in the sedan cabin',
    run: (h) => {
      h.menu('accept_freight');
      expect(h.observe().job?.kind === 'pallet', `expected pallet job, got ${JSON.stringify(h.observe().job)}`);
      arrived(h, 'job', { fast: true }); // drive the starter sedan to the pickup
      const sedanId = h.observe().vehicle!.id;
      h.press('enter_exit');
      const pallet = nearestItem(h.observe(), 'freight_pallet');
      expect(pallet, 'pallet not spawned at pickup');
      arrived(h, pallet.id, { radius: 2 });
      h.press('interact');
      let o = h.observe();
      expect(o.player.hands.some((s) => s.includes('Freight Pallet')), 'pallet not in hands');
      expect(o.events.some((e) => e.includes('PALLET IN HAND')) && !o.events.some((e) => e.includes('PALLET LOADED')), `pickup should not claim the pallet is loaded: ${o.events}`);
      arrived(h, sedanId, { radius: 2.5 });
      h.press('enter_exit');
      o = h.observe();
      expect(o.player.mode === 'on_foot', 'should stay on foot while holding the pallet');
      expect(o.events.some((e) => e.includes('Load it in the trunk first')), `refusal message missing: ${o.events}`);
      expect(o.player.hands.some((s) => s.includes('Freight Pallet')), 'pallet should stay in hand');
      // Walking it all the way still delivers, but for less than a trunk run would pay
      const contract = h.sim.career.activeFreightJob!.payoutClean;
      const before = h.sim.career.cleanCash;
      arrived(h, 'job', { timeoutSec: 240 });
      h.wait(0.2);
      const paid = h.sim.career.cleanCash - before;
      expect(paid > 0 && paid < contract * 0.8, `hand delivery should pay under 80% of $${contract}, paid $${paid}`);
    },
  },
  {
    name: 'ram: a hard crash never knocks the pistol out of the player\'s hands',
    seed: 7, // issue #50 repro: a gang car rams the crew sedan on the way to the first freight pickup
    run: (h) => {
      expect(h.observe().player.hands.some((s) => s.includes('Sidearm')), 'should start holding the pistol');
      h.menu('accept_freight');
      arrived(h, 'job', { fast: true });
      const o = h.observe();
      expect((o.vehicle?.health ?? 100) < 80, `repro needs a hard crash on the way (sedan health ${o.vehicle?.health})`);
      expect(o.player.hands.some((s) => s.includes('Sidearm')), `pistol should stay in hand: ${o.player.hands} ${o.events}`);
      expect(!o.events.some((e) => e.includes('RAM IMPACT') && e.includes('Runner')), `player should not drop anything: ${o.events}`);
    },
  },
  {
    name: 'chop shop: steal a burner, deliver it, cooldown blocks repeat',
    run: (h) => {
      h.press('enter_exit');
      arrived(h, 'spawn_burner_2', { radius: 3 });
      h.press('enter_exit');
      expect(h.observe().vehicle?.stolen, 'should be driving the stolen burner');
      arrived(h, 'chop_shop', { fast: true, timeoutSec: 200 });
      const before = h.sim.career.cleanCash;
      h.press('interact');
      expect(h.sim.career.cleanCash === before + 150, `chop payout ${h.sim.career.cleanCash - before}`);
      // Second delivery right away must be refused
      const burner = h.sim.vehicles.find((v) => v.id === 'spawn_burner_2')!;
      const chop = h.sim.city.freightNodes.find((n) => n.kind === 'chop_shop')!;
      burner.pos = { x: chop.x, y: 0, z: chop.z };
      h.press('enter_exit');
      h.press('interact');
      expect(h.sim.career.cleanCash === before + 150, 'chop cooldown did not block a repeat delivery');
    },
  },
  {
    name: 'heist -> fence: lab vault yields a crate that sells for dirty cash',
    run: (h) => {
      h.cheatGiveTool('keycard');
      h.cheatGiveTool('jammer');
      arrived(h, 'heist_synchem_lab', { fast: true, timeoutSec: 200 });
      h.press('interact');
      expect(h.observe().heist, 'lab heist did not start');
      h.wait(7.5);
      let o = h.observe();
      expect(o.player.hands.some((s) => s.includes('Cyber-Tech Stash')), `no stash crate: ${o.events}`);
      expect(o.heat >= 1, 'heist should raise heat');
      const before = h.sim.career.dirtyCash;
      const r = h.goto('fence', { fast: true, timeoutSec: 200 });
      expect(r.status === 'arrived' || r.status === 'busted', `goto fence -> ${r.status}`);
      if (r.status === 'busted') return; // getting caught is a legitimate outcome
      h.press('interact');
      o = h.observe();
      expect(h.sim.career.dirtyCash === before + 16000, `fence paid ${h.sim.career.dirtyCash - before}: ${o.events}`);
    },
  },
  {
    name: 'heat: roadblocks route around, outskirts cools heat to 0',
    run: (h) => {
      arrived(h, '0,40', { fast: true, timeoutSec: 120 }); // drive into the city (Waterfront Blvd)
      h.cheatHeat(3);
      let o = h.observe();
      expect(o.blockedBridges.length === 2, `expected 2 blocked bridges, got ${o.blockedBridges}`);
      arrived(h, 'bay_1', { fast: true, timeoutSec: 240 });
      o = h.observe();
      expect(o.player.zone === 'outskirts', 'did not reach the outskirts');
      h.wait(20);
      expect(h.sim.career.heat === 0, `heat should cool to 0 in outskirts, is ${h.sim.career.heat}`);
    },
  },
  {
    name: 'hideout: dirty cash stacks bank inside Bay 1',
    run: (h) => {
      h.press('enter_exit');
      h.cheatGiveItem('cash_dirty');
      arrived(h, 'hideout');
      const before = h.sim.career.dirtyCash;
      h.press('interact');
      expect(h.sim.career.dirtyCash === before + 5000, `hideout banked ${h.sim.career.dirtyCash - before}`);
    },
  },
  {
    name: 'contracts: replacing an active job needs a second press',
    run: (h) => {
      h.menu('accept_freight');
      const first = h.sim.career.activeFreightJob!;
      h.menu('accept_freight');
      expect(h.sim.career.activeFreightJob === first, 'one press should not replace the active job');
      expect(h.observe().events.some((e) => e.includes('Press Accept again')), `should ask to confirm: ${h.observe().events}`);
      h.menu('accept_freight');
      const second = h.sim.career.activeFreightJob!;
      expect(second !== first, 'the confirming press should replace the job');
      // The confirmation expires: a later single press asks again
      h.wait(10);
      h.menu('accept_freight');
      expect(h.sim.career.activeFreightJob === second, 'an expired confirmation should not replace the job');
    },
  },
  {
    name: 'hand-off: never offered to a hostile driver',
    run: (h) => {
      h.press('enter_exit');
      const gangCar = h.sim.vehicles.find((v) => v.driverId && h.sim.agents.find((a) => a.id === v.driverId && a.isBot && !a.isPolice))!;
      const driver = h.sim.agents.find((a) => a.id === gangCar.driverId)!;
      const handOffPrompt = () => {
        h.cheatTeleport(gangCar.pos.x + 3, gangCar.pos.z);
        return h.observe().prompt ?? '';
      };
      expect(handOffPrompt().includes(`Hand off`), `a friendly driver should be offered the hand-off, prompt "${handOffPrompt()}"`);
      driver.botHostileToLocal = true;
      expect(!handOffPrompt().includes('Hand off'), `hostile driver still offered a hand-off: "${handOffPrompt()}"`);
      h.press('hand_off');
      expect(h.observe().player.hands.some((s) => s.includes('Sidearm')), 'the pistol should not go to a hostile driver');
    },
  },
  {
    name: 'racks: printers stop with the day clock in the Outskirts',
    run: (h) => {
      h.cheatCash(undefined, 20000);
      h.menu('buy_rack:money_printer');
      const printer = h.sim.career.racks.find((r) => r.kind === 'money_printer');
      expect(printer, `printer not bought: ${h.observe().events}`);
      const clockBefore = h.sim.career.dayTimeSec;
      h.wait(145); // the issue's repro: parked at the hideout with the clock frozen
      expect(h.sim.career.dayTimeSec === clockBefore, 'the day clock should stay paused in the Outskirts');
      expect(printer!.outputReady === 0 && printer!.progress === 0, `printer produced while the clock was paused (ready ${printer!.outputReady}, progress ${printer!.progress.toFixed(2)})`);
    },
  },
  {
    name: 'racks: one printer over one in-game day returns roughly its price',
    run: (h) => {
      h.cheatCash(undefined, 20000);
      h.menu('buy_rack:money_printer');
      const printer = h.sim.career.racks.find((r) => r.kind === 'money_printer')!;
      h.press('enter_exit');
      const cityNode = h.sim.city.roadGraph.find((n) => n.zone === 'city')!;
      h.cheatTeleport(cityNode.x, cityNode.z);
      h.wait(h.sim.career.dayLengthSec + 1);
      const earned = printer.outputReady * RACK_CATALOG.money_printer.yieldDirty;
      const price = RACK_CATALOG.money_printer.costDirty;
      expect(earned >= price * 0.8 && earned <= price * 1.2, `one day of printing made $${earned} on a $${price} printer`);
    },
  },
  {
    name: 'on foot: D strafes right, movement eases in, Space jumps and lands',
    run: (h) => {
      h.press('enter_exit');
      h.hold({ throttle: 1 }, 1.5); // step clear of the sedan
      h.wait(0.5);
      const me = h.sim.getLocalAgent();
      // Easing: one tick of W is well short of full walking speed.
      h.hold({ throttle: 1 }, 1 / 60);
      const v1 = Math.hypot(me.vel.x, me.vel.z);
      expect(v1 > 0.1 && v1 < 2, `first-tick speed should ease in, got ${v1.toFixed(2)} m/s`);
      h.wait(0.5);
      // D = +strafe = the player's right-hand side, (-cos yaw, sin yaw) for forward (sin yaw, cos yaw).
      const start = { ...me.pos };
      h.hold({ strafe: 1 }, 0.6);
      const moved = (me.pos.x - start.x) * -Math.cos(me.yaw) + (me.pos.z - start.z) * Math.sin(me.yaw);
      expect(moved > 1.5, `D should strafe right, moved ${moved.toFixed(2)} m along the right-hand side`);
      h.wait(0.5);
      const ground = me.pos.y;
      const grounded = () => me.grounded; // read fresh: the sim changes it between checks
      h.press('jump'); // 1 tick + 0.1 s
      expect(me.pos.y > ground + 0.4 && grounded() === false, `Space should jump (y ${me.pos.y.toFixed(2)} vs ground ${ground.toFixed(2)})`);
      h.wait(1.2);
      expect(Math.abs(me.pos.y - ground) < 0.06 && grounded() === true, `should land again (y ${me.pos.y.toFixed(2)})`);
    },
  },
  {
    name: 'pistol: hits the target under the crosshair, walls stop bullets, click draws the gun',
    run: (h) => {
      const s = h.sim;
      h.press('enter_exit');
      h.hold({ throttle: 1 }, 1.5);
      h.wait(0.5);
      const me = s.getLocalAgent();
      const fwd = { x: Math.sin(me.yaw), z: Math.cos(me.yaw) };
      // Setup: pull a bot out of traffic and stand it 10 m in front of the player.
      const bot = s.agents.find((a) => a.isBot && !a.isPolice && a.alive);
      expect(bot, 'no bot to use as a target');
      const car = s.vehicles.find((v) => v.driverId === bot.id);
      if (car) car.driverId = null;
      bot.vehicleId = null;
      bot.pos = { x: me.pos.x + fwd.x * 10, y: me.pos.y, z: me.pos.z + fwd.z * 10 };
      bot.health = 100;
      const gun = s.items.find((i) => i.kind === 'sidearm' && i.holderId === me.id);
      expect(gun, 'player should hold the starter sidearm');
      const lastShot = () => s.shotEvents[s.shotEvents.length - 1];

      // 1. Crosshair aim: a camera ray from behind/above the player's shoulder onto the bot's chest.
      // Right-hand side of forward (fx, fz) is (-fz, fx), like the aim camera's right shoulder.
      const cam = { x: me.pos.x - fwd.x * 2.5 - fwd.z * 0.85, y: me.pos.y + 1.8, z: me.pos.z - fwd.z * 2.5 + fwd.x * 0.85 };
      const chest = { x: bot.pos.x, y: bot.pos.y + 1.2, z: bot.pos.z };
      const d = { x: chest.x - cam.x, y: chest.y - cam.y, z: chest.z - cam.z };
      const n = Math.hypot(d.x, d.y, d.z);
      const ammo = gun.ammo ?? 0;
      s.step({ ...createEmptyPlayerInput(), fireSidearm: true, aimOrigin: cam, aimDir: { x: d.x / n, y: d.y / n, z: d.z / n } }, 1 / 60);
      h.wait(0.1);
      expect(lastShot()?.kind === 'shot' && lastShot().hit === 'agent' && lastShot().targetId === bot.id, `aimed shot should hit the bot: ${JSON.stringify(lastShot())}`);
      expect(bot.health === 62 && gun.ammo === ammo - 1, `bot health ${bot.health}, ammo ${gun.ammo}`);

      // 2. A miss: aiming 90 degrees away hits nothing near the bot.
      h.wait(0.4);
      h.hold({ turnDeg: 90 }, 0.3);
      h.press('fire');
      expect(lastShot().hit !== 'agent' && bot.health === 62, `shot to the side must not hit the bot (${lastShot().hit})`);

      // 3. Walls stop bullets: player and bot on opposite sides of a building.
      const wall = s.staticColliders
        .filter((b) => !b.isBarricade && b.maxY > 4 && b.maxX - b.minX > 6 && b.maxZ - b.minZ > 6)
        .sort((a, b) => Math.hypot((a.minX + a.maxX) / 2 - me.pos.x, (a.minZ + a.maxZ) / 2 - me.pos.z) - Math.hypot((b.minX + b.maxX) / 2 - me.pos.x, (b.minZ + b.maxZ) / 2 - me.pos.z))[0];
      expect(wall, 'no building to test against');
      const cx = (wall.minX + wall.maxX) / 2;
      me.pos = { x: cx, y: 0, z: wall.minZ - 3 };
      me.vel = { x: 0, y: 0, z: 0 };
      me.yaw = 0; // facing +Z, into the building
      me.pitch = 0;
      bot.pos = { x: cx, y: 0, z: wall.maxZ + 3 };
      h.wait(0.4);
      h.press('fire');
      expect(lastShot().hit === 'world' && bot.health === 62, `the wall should stop the bullet (hit ${lastShot().hit}, bot ${bot.health} HP)`);

      // 3b. Pressed flat against that wall (the muzzle is inside it): still blocked, no shooting around it.
      me.pos = { x: cx, y: 0, z: wall.minZ - 0.5 };
      me.vel = { x: 0, y: 0, z: 0 };
      h.wait(0.4);
      h.press('fire');
      expect(lastShot().hit === 'world' && bot.health === 62, `a wall the player is pressed against should stop the bullet (hit ${lastShot().hit}, bot ${bot.health} HP)`);

      // 3c. Point-blank: a target 0.9 m and 0.3 m in front (inside the muzzle reach) still takes the hit.
      me.pos = { x: cx, y: 0, z: wall.minZ - 12 };
      for (const gap of [0.9, 0.3]) {
        bot.pos = { x: cx, y: 0, z: me.pos.z + gap };
        const hp: number = bot.health;
        h.wait(0.4);
        h.press('fire');
        expect(lastShot().hit === 'agent' && bot.health === Math.max(0, hp - 38), `point-blank shot at ${gap} m should hit (hit ${lastShot().hit}, bot ${bot.health} HP)`);
      }

      // 4. Clicking with empty hands draws the pistol instead of firing.
      h.wait(0.4);
      h.press('slot_2');
      const shots = s.shotEvents.length;
      const ammoBefore = gun.ammo;
      h.press('fire');
      expect(me.activeSlot === 0 && gun.ammo === ammoBefore && s.shotEvents.length === shots, 'fire with an empty hand should draw the pistol, not shoot');

      // 5. Empty magazine: a dry click, no shot.
      gun.ammo = 0;
      h.wait(0.4);
      h.press('fire');
      expect(lastShot().kind === 'dry', 'empty pistol should dry-fire');
    },
  },
  {
    name: 'pistol: raised decks and bridges stop bullets fired down through them',
    run: (h) => {
      const s = h.sim;
      h.press('enter_exit');
      const me = s.getLocalAgent();
      const bot = s.agents.find((a) => a.isBot && a.alive);
      expect(bot, 'no bot to use as a target');
      const car = s.vehicles.find((v) => v.driverId === bot.id);
      if (car) car.driverId = null;
      bot.vehicleId = null;
      // Player on the deck, the target on the street below it. Control: pick a spot where, without floor
      // slabs, the line of fire reaches the bot (no wall, pillar or parked car in the way), so the deck
      // floor is the only thing left to stop the real shot.
      me.vel = { x: 0, y: 0, z: 0 };
      bot.health = 100;
      let eye = { x: 0, y: 0, z: 0 };
      let dir = { x: 0, y: -1, z: 0 };
      let deck: (typeof s.city.decks)[number] | null = null;
      search: for (const dk of s.city.decks.filter((d) => d.topY > 2)) {
        for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2], [2, -2], [-2, 2]]) {
          if (Math.abs(ox) > dk.width / 2 - 0.5 || Math.abs(oz) > dk.depth / 2 - 0.5) continue;
          me.pos = { x: dk.x, y: dk.topY, z: dk.z };
          bot.pos = { x: dk.x + ox, y: 0, z: dk.z + oz };
          eye = { x: me.pos.x, y: me.pos.y + 1.55, z: me.pos.z };
          const d = { x: bot.pos.x - eye.x, y: 1.2 - eye.y, z: bot.pos.z - eye.z };
          const n = Math.hypot(d.x, d.y, d.z);
          dir = { x: d.x / n, y: d.y / n, z: d.z / n };
          const open = castRay({ colliders: s.staticColliders, vehicles: s.vehicles, agents: s.agents, ignoreAgentId: me.id }, eye, dir, 90);
          if (open.kind === 'agent' && open.agent?.id === bot.id) {
            deck = dk;
            break search;
          }
        }
      }
      expect(deck, 'no raised deck with a clear line of fire to the street for the control ray');
      expect(buildShotFloorBoxes(s.city).length >= s.city.decks.length, 'every deck needs a floor slab');
      s.step({ ...createEmptyPlayerInput(), fireSidearm: true, aimOrigin: eye, aimDir: dir }, 1 / 60);
      h.wait(0.1);
      const shot = s.shotEvents[s.shotEvents.length - 1];
      expect(shot.hit === 'world' && bot.health === 100, `the deck floor should stop the bullet (hit ${shot.hit}, bot ${bot.health} HP)`);
      expect(Math.abs(shot.to.y - deck.topY) < 0.05, `impact should be on the deck surface (y ${shot.to.y.toFixed(2)} vs ${deck.topY})`);
    },
  },
  {
    name: 'on foot: a running jump cannot clear a bridge lockdown barricade',
    run: (h) => {
      const s = h.sim;
      h.press('enter_exit');
      const me = s.getLocalAgent();
      const br = s.city.bridges.find((b) => b.id === 'bridge_exit_central');
      expect(br, 'central exit bridge missing');
      s.career.blockedBridgeIds = [br.id];
      const front = (br.gantryZ ?? br.z) - 0.8; // barricade face toward the player
      me.pos = { x: br.x, y: br.topY, z: front - 3.2 };
      me.vel = { x: 0, y: 0, z: 0 };
      me.yaw = 0; // facing +Z, at the barricade
      h.wait(0.3);
      h.hold({ throttle: 1, sprint: true }, 0.25);
      h.press('jump');
      h.hold({ throttle: 1, sprint: true }, 1.5);
      expect(me.pos.z < front, `jumped through the roadblock: z ${me.pos.z.toFixed(2)} past ${front.toFixed(2)}`);
      expect(s.career.blockedBridgeIds.includes(br.id), 'bridge should still be blocked');
    },
  },
  {
    name: 'camera: walking stays near center and aiming rides the right shoulder',
    run: (h) => {
      const rig = new CameraRig(16 / 9);
      const me = { ...h.sim.getLocalAgent(), pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, vehicleId: null, insideBuildingId: null, pitch: 0 };
      for (const yaw of [0, Math.PI, 1.1]) {
        for (const aiming of [false, true]) {
          const agent = { ...me, yaw, aiming };
          for (let i = 0; i < 120; i++) rig.update(agent, null, h.sim.vehicles[0], 1 / 60);
          const c = rig.camera.position;
          const right = -c.x * Math.cos(yaw) + c.z * Math.sin(yaw); // lens offset along the player's right-hand side
          expect(aiming ? right > 0.5 : right > 0 && right < 0.5, `yaw ${yaw.toFixed(1)} aiming=${aiming}: unexpected lens offset ${right.toFixed(2)} m`);
        }
      }
    },
  },
  {
    name: 'pistol: steep shots from above hit through the top of the head; straight-down shots too',
    run: (h) => {
      const bot = { ...h.sim.agents.find((a) => a.isBot)!, id: 'cap_test_bot', alive: true, vehicleId: null, pos: { x: 2.5, y: 0, z: 0 } }; // synthetic fixture
      const world = { colliders: [], vehicles: [], agents: [bot], ignoreAgentId: null };
      // From a deck 10 m up, 2.5 m out: the ray meets the body's side only above head height, so it must
      // enter through the top cap.
      const from = { x: 0, y: 10, z: 0 };
      const d = { x: 2.5, y: 1.6 - 10, z: 0 }; // synthetic fixture
      const n = Math.hypot(d.x, d.y, d.z);
      const hit = castRay(world, from, { x: d.x / n, y: d.y / n, z: d.z / n }, 50);
      expect(hit.kind === 'agent' && Math.abs(hit.point.y - 1.8) < 0.01, `steep shot should enter the top of the head (hit ${hit.kind} at y ${hit.point.y.toFixed(2)})`);
      const down = castRay(world, { x: 2.5, y: 10, z: 0 }, { x: 0, y: -1, z: 0 }, 50); // synthetic fixture
      expect(down.kind === 'agent', `straight-down shot onto the head should hit (hit ${down.kind})`);
    },
  },
  {
    name: 'pistol: a bystander touching the shooter never takes the shot meant for the target',
    run: (h) => {
      const s = h.sim;
      h.press('enter_exit');
      h.hold({ throttle: 1 }, 1.5);
      h.wait(0.5);
      const me = s.getLocalAgent();
      const fwd = { x: Math.sin(me.yaw), z: Math.cos(me.yaw) };
      const right = { x: -Math.cos(me.yaw), z: Math.sin(me.yaw) };
      const bots = s.agents.filter((a) => a.isBot && a.alive).slice(0, 3);
      expect(bots.length === 3, 'need three bots');
      for (const b of bots) {
        const car = s.vehicles.find((v) => v.driverId === b.id);
        if (car) car.driverId = null;
        b.vehicleId = null;
        b.health = 100;
      }
      const [target, behind, beside] = bots;
      target.pos = { x: me.pos.x + fwd.x * 15, y: me.pos.y, z: me.pos.z + fwd.z * 15 };
      behind.pos = { x: me.pos.x - fwd.x * 0.3, y: me.pos.y, z: me.pos.z - fwd.z * 0.3 };
      beside.pos = { x: me.pos.x + right.x * 0.3, y: me.pos.y, z: me.pos.z + right.z * 0.3 };
      h.press('fire');
      const shot = s.shotEvents[s.shotEvents.length - 1];
      expect(shot.hit === 'agent' && shot.targetId === target.id, `the target ahead should take the shot (hit ${shot.hit} ${shot.targetId})`);
      expect(behind.health === 100 && beside.health === 100, `bystanders touching the shooter must be unhurt (behind ${behind.health}, beside ${beside.health})`);
    },
  },
  {
    name: 'pistol: a level shot into the tall back of a ramp stops at the ramp',
    run: (h) => {
      const ramp = h.sim.city.ramps.find((r) => r.id === 'ramp_plaza');
      expect(ramp, 'ramp_plaza missing');
      const half = ramp.length / 2;
      // The tall end is at +dir; shoot level at chest height from 6 m behind it toward a bot past the low end.
      const from = { x: ramp.x + ramp.dirX * (half + 6), y: 1.4, z: ramp.z + ramp.dirZ * (half + 6) };
      const bot = { ...h.sim.agents.find((a) => a.isBot)!, id: 'ramp_test_bot', alive: true, vehicleId: null, pos: { x: ramp.x - ramp.dirX * (half + 2), y: 0, z: ramp.z - ramp.dirZ * (half + 2) } };
      const dir = { x: -ramp.dirX, y: 0, z: -ramp.dirZ };
      // Control: with no ramp in the world, the line reaches the bot.
      const open = castRay({ colliders: [], vehicles: [], agents: [bot], ignoreAgentId: null }, from, dir, 60);
      expect(open.kind === 'agent', `control ray should reach the bot (hit ${open.kind})`);
      const hit = castRay({ colliders: [], ramps: [ramp], vehicles: [], agents: [bot], ignoreAgentId: null }, from, dir, 60);
      expect(hit.kind === 'world' && Math.abs(hit.t - 6) < 0.2, `the ramp's back face should stop the bullet about 6 m out (hit ${hit.kind} at ${hit.t.toFixed(2)} m)`);
    },
  },
  {
    name: 'camera: approaching a parked car stays behind the player and aiming returns to the right shoulder',
    run: (h) => {
      const base = h.sim.vehicles[0];
      const vehicles: typeof h.sim.vehicles = [];
      const world = { getColliders: () => [], getVehicles: () => vehicles, groundAt: () => 0 };
      const me = { ...h.sim.getLocalAgent(), pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, vehicleId: null, insideBuildingId: null, pitch: 0, yaw: Math.PI };
      // Facing -Z, the right-hand side is +X. A sedan parks 1.9 m to the right, alongside.
      const car = { ...base, id: 'cam_test_car', driverId: null, pos: { x: 1.9, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0 }; // synthetic fixture
      const settle = (rig: CameraRig, agent: typeof me, frames: number) => {
        for (let i = 0; i < frames; i++) rig.update(agent, null, base, 1 / 60);
      };
      const lensRight = (rig: CameraRig) => rig.camera.position.x; // +X is the player's right here

      const free = new CameraRig(16 / 9);
      free.setCollisionWorld(world);
      settle(free, { ...me, aiming: false }, 60);
      const normalPosition = free.camera.position.clone();
      const normalRotation = free.camera.quaternion.clone();
      const truck = { ...car, archetype: 'truck' as const, ownerId: me.id, yaw: Math.PI };
      vehicles.push({ ...truck, trunkOpen: true, pos: { x: 0, y: 0, z: -7 } }); // synthetic fixture
      settle(free, { ...me, aiming: false }, 120);
      expect(free.camera.position.distanceTo(normalPosition) < 0.2 && free.camera.quaternion.angleTo(normalRotation) < 0.03, 'an open truck ahead should preserve the walking view until the player reaches it');
      vehicles[0] = { ...truck, trunkOpen: false, pos: { x: 0, y: 0, z: -4.45 } }; // synthetic fixture
      settle(free, { ...me, aiming: false }, 120);
      expect(free.camera.position.distanceTo(normalPosition) < 0.2, 'a closed truck should preserve the walking view up close');
      expect(!free.occludingVehicleIds.has(car.id), 'the truck ahead should stay visible');

      vehicles[0] = car;
      settle(free, { ...me, aiming: false }, 120);
      expect(lensRight(free) >= 0 && lensRight(free) < 0.5, `walking beside a car should stay near center (x ${lensRight(free).toFixed(2)})`);
      settle(free, { ...me, aiming: true }, 120);
      expect(lensRight(free) > 0.5, `aiming should move the lens back over the right shoulder (x ${lensRight(free).toFixed(2)})`);

      // Aiming: start aiming in the open over the right shoulder, then the car is there; the lens stays right.
      vehicles.length = 0;
      const aim = new CameraRig(16 / 9);
      aim.setCollisionWorld(world);
      settle(aim, { ...me, aiming: true }, 60);
      expect(lensRight(aim) > 0.5, `aim lens should start on the right shoulder (x ${lensRight(aim).toFixed(2)})`);
      vehicles.push(car);
      settle(aim, { ...me, aiming: true }, 120);
      expect(lensRight(aim) > 0.5, `aim lens jumped shoulders beside a car (x ${lensRight(aim).toFixed(2)})`);
    },
  },
];

const filter = process.argv.slice(2).join(' ').toLowerCase();
let failed = 0;
for (const sc of scenarios.filter((s) => !filter || s.name.toLowerCase().includes(filter))) {
  const h = new AgentHarness({ seed: sc.seed ?? 1337, roomId: `scenario-${sc.name.length}` });
  const t0 = Date.now();
  try {
    sc.run(h);
    console.log(`PASS  ${sc.name}  (${Math.round(h.sim.elapsedSec)}s sim, ${Date.now() - t0}ms)`);
  } catch (err) {
    failed++;
    const o = h.observe();
    console.log(`FAIL  ${sc.name}\n      ${err instanceof Error ? err.message : String(err)}`);
    console.log(`      at ${JSON.stringify(o.player.pos)} ${o.player.mode} inside=${o.player.inside} heat=${o.heat}`);
    console.log(`      recent events: ${h.sim.sandbox.eventLog.slice(0, 4).map((e) => e.text).join(' | ')}`);
  } finally {
    h.dispose();
  }
}
console.log(failed ? `\n${failed} scenario(s) failed.` : '\nAll scenarios passed.');
process.exit(failed ? 1 : 0);
