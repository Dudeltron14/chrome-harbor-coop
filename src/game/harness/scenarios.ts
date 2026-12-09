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
