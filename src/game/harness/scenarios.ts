import { createEmptyPlayerInput } from '../sim/botAI';
import { AgentHarness } from './agentHarness';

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
  run: (h: AgentHarness) => void;
}

const scenarios: Scenario[] = [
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
      const cam = { x: me.pos.x - fwd.x * 2.5 + fwd.z * 0.85, y: me.pos.y + 1.8, z: me.pos.z - fwd.z * 2.5 - fwd.x * 0.85 };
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
];

const filter = process.argv.slice(2).join(' ').toLowerCase();
let failed = 0;
for (const sc of scenarios.filter((s) => !filter || s.name.toLowerCase().includes(filter))) {
  const h = new AgentHarness({ seed: 1337, roomId: `scenario-${sc.name.length}` });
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
