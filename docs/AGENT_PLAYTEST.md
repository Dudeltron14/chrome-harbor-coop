# Agent Playtest Harness

A headless way for an AI agent (or a test) to **play Chrome Harbor**: no browser, no rendering. It drives the real `GameSimulation` through the same `PlayerInput` the keyboard produces, so anything the harness can do, a player can do.

Code lives in `src/game/harness/`:

| File | Purpose |
|---|---|
| `agentHarness.ts` | `AgentHarness` class: `observe()`, `press()`, `hold()`, `wait()`, `goto()` autopilot, `menu()`, `cheat*()` |
| `commands.ts` | JSON command protocol + CLI word parser shared by server, client, and scripts |
| `server.ts` | Persistent HTTP session on `127.0.0.1` (default port 4180) |
| `client.ts` | CLI client; also runs offline command scripts |
| `scenarios.ts` | Playable regression tests (`npm run test:scenarios`) |

## Quick start (interactive play)

```bash
npm run agent:serve          # keep running (background it) — prints the port
npm run agent -- help        # command reference
npm run agent -- observe     # what you see right now
npm run agent -- pois        # every place you can travel to
npm run agent -- goto fence --fast
npm run agent -- press interact
```

Simulated time only advances when a command asks it to (`goto`, `hold`, `wait`, `press`), so the world waits while the agent thinks.

Options: `npm run agent:serve -- --port 4199 --seed 7` (seeded `Math.random` for reproducible runs); clients use `AGENT_PORT=4199`.

Raw HTTP works too: `curl -s 127.0.0.1:4180 -d '{"cmd":"goto","target":"hideout"}'`. POST an array to run a batch.

## Commands

| Command | CLI form | Notes |
|---|---|---|
| `observe` | `observe [radius=45]` | Player, vehicle, wallet, heat, blocked bridges, job, heist, raid, `prompt` (what E/F/T does now), **new** events since last observe, nearby vehicles/items/agents/places with distance, compass bearing, and ahead/left/right/behind |
| `pois` | `pois` | All named destinations |
| `goto` | `goto <target> [--fast] [timeout=90] [radius=] [--stay-in-car]` | Road-graph autopilot (walks or drives). Targets: POI id, alias (`hideout`, `fence`, `bank`, `lab`, `laundromat`, `chop_shop`, `recycling`), `job`, `waypoint`, a vehicle/item id, or `x,z`. Driving to a narrow-door interior parks at the door, hops out, and walks in. Returns `arrived`/`timeout`/`stuck`/`busted` |
| `press` | `press <button>` | `interact` (E), `enter_exit` (F), `drop` (G), `hand_off` (T), `toggle_mask` (X), `fire`, `recover` (R, heat 0 only), `lock` (K), `shift_up`, `shift_down`, `slot_1..3` |
| `hold` | `hold throttle=1 steer=0.3 for=2 [--boost] [--handbrake] [--sprint] [turn=90]` | Raw driving/walking. `steer>0` = right; `turn>0` = turn right on foot |
| `wait` | `wait <seconds>` | Heists progress while you stay close; heat cools in the Outskirts |
| `menu` | `menu <action>` | HUD buttons: `accept_freight`, `phone_wash`, `launder_front`, `buy_sidearm`, `pay_debt`, `end_day`, `repair_respray`, `ram_bumper`, `upgrade_estate`, `hire_ai_fleet`, `toggle_smuggling`, `buy_tool:<tool>`, `buy_rack:<rack>`, `buy_front:<id>` |
| `reset` | `reset [seed]` | Fresh career and world |
| `cheat` | `cheat teleport=x,z clean= dirty= heat= give=<item> tool=<tool>` | **Test setup only** — don't use when judging normal play |

Add `--full` to the CLI to keep empty/null fields in the output.

## Offline scripts

Run a list of commands in a fresh seeded world, no server needed:

```bash
npm run agent -- --script my-run.json --seed 7
```

`my-run.json` is an array of CLI strings and/or JSON commands:

```json
["menu accept_freight", "goto job --fast", "press enter_exit", {"cmd": "observe"}]
```

## Scenario tests

`npm run test:scenarios` plays the core loops end-to-end and asserts results: boot/starter kit, recycling, freight pallet delivery, chop shop + cooldown, lab heist → fence, heat roadblocks + Outskirts cooling, hideout cash drop. Filter with `npm run test:scenarios -- fence`. CI runs them on every PR.

When you add a hustle or change a loop, add a scenario for it.

## Conventions

- Compass bearings: `0` = North (toward the city core, −Z), `90` = East (+X), matching the HUD compass bar.
- The Outskirts (south of the canal) are safe: heat cools there and police can't bust you.
- Items given to you land in an empty hand slot; switch to it (`press slot_2`) before using it.
- What's **not** covered: rendering, HUD layout, camera, and multiplayer sync. Check those in the browser (`npm run dev`, `?debug=1`, `window.__CHROME_HARBOR_DEBUG__`).
