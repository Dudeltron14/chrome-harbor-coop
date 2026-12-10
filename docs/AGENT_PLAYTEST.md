# Agent Playtest Harness

A headless way for an AI agent (or a test) to **play Harbor Heat**: no browser, no rendering. It drives the real `GameSimulation` through the same `PlayerInput` the keyboard produces, so anything the harness can do, a player can do.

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
| `menu` | `menu <action>` | HUD buttons: `accept_freight`, `buy_sidearm`, `pay_debt`, `take_stash`, `end_day`, `repair_respray`, `ram_bumper`, `upgrade_estate`, `hire_ai_fleet`, `toggle_smuggling`, `buy_tool:<tool>`, `buy_rack:<rack>`, `buy_front:<id>` |
| `reset` | `reset [seed]` | Fresh career and world |
| `cheat` | `cheat teleport=x,z clean= dirty= heat= give=<item> tool=<tool> vehicle=<coupe|sedan|van|truck>` | **Test setup only** (new careers start with only the crew sedan; use `vehicle=` to add others) — don't use when judging normal play |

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
- What's **not** covered: rendering, HUD layout, camera, and multiplayer sync. Check those in the browser (`npm run dev`, `?debug=1`, `window.__HARBOR_HEAT_DEBUG__`).

---

# Look & Listen: see and hear the game

`npm run look` lets an agent check what something **looks** or **sounds** like. It starts the Vite dev server, drives the real renderer in headless Chromium through Playwright, and writes PNGs (plus WAVs for sounds) to `agent-captures/<mode>/`, which is gitignored. It also prints a JSON report: file paths, measurements, warnings, and any page errors. Open the PNG with your image tool to look at it.

Code: `src/game/harness/look/` (`look.ts` CLI, `viewer.html`/`viewer.ts` studio page, `modelCatalog.ts`, `audioAnalysis.ts`). Sounds: `src/game/audio/sfxBank.ts`.

| Mode | Example | You get |
|---|---|---|
| `list` | `npm run look -- list` | Every model id, sound id, UI target, and scene view |
| `model` | `npm run look -- model vehicle:sedan item:cyber_stash art/new_bike.glb` | 6-view contact sheet (3/4, front, both sides, back, top) on a 1 m grid with the game's tone mapping, plus size in metres, triangle count, palette, emissive, and warnings (floating/sinking, off-centre pivot, wrong units, too many tris) |
| `ui` | `npm run look -- ui phone hideout top-right --do "cheat dirty=25000 heat=2"` | Element screenshot, bounding box, and visible text of each HUD panel/modal |
| `scene` | `npm run look -- scene --view exit_bridges:approach --view play --do "goto fence --fast"` | Full in-game frames (HUD included unless `--hide-hud`) from camera presets or the player camera after harness moves |
| `sound` | `npm run look -- sound sfx:cash_in sfx/new_hit.wav` | Waveform + log-frequency spectrogram PNG, a WAV a human can play, and numbers: duration, peak/RMS dBFS, clipping, attack, decay, silence, pitch and note, spectral centroid, band energy, timeline, a plain-language `summary`, and `warnings` |

Options: `--do "<harness command>"` (repeatable; any command from the table above, run against the live in-browser sim before `ui`/`scene` captures), `--view <target>:<angle>` (repeatable), `--hide-hud`, `--size 1600x900`, `--out <dir>`, `--headed`, `--browser chromium|msedge|chrome`, `--gpu`.

## Adding new content so agents can check it

- **3D model:** models face **+Z**, stand on **y = 0**, use **metres**. Register a factory in `CUSTOM_MODELS` in `src/game/harness/look/modelCatalog.ts`, or point `look model` at the `.glb/.gltf` file directly.
- **Sound effect:** register it in `SFX_BANK` (`src/game/audio/sfxBank.ts`) as a Web Audio render function, so it plays live in-game and renders offline for analysis. Or analyse a `.wav/.mp3/.ogg` file directly.
- **UI panel:** add its selector to `UI_TARGETS` in `look.ts`, and a case to `openPanel` in `src/game/index.ts` if it's a modal.

## Agents can't actually hear

The sound report is a proxy. It reliably catches silence, clipping, late starts, cut-off tails, wrong pitch or direction, and muddy versus hissy balance, but whether a sound *feels* right is a human call. Hand the `.wav` to the user for the final listen.

## Browser

Playwright's bundled Chromium is used when installed (`npx playwright install chromium`). Otherwise it falls back to installed Edge or Chrome. WebGL runs on SwiftShader, so no GPU is needed; `--headed` uses a real window. SwiftShader can hide GPU-only rendering bugs (a black 3D view on real GPUs once slipped through this way), so check render-pipeline changes with `--headed` or the launcher on a real GPU too. SwiftShader also draws far geometry through near walls: rows of tiny dark or red dots along the horizon line on interior walls (#118). The game itself doesn't do this. Pass `--gpu` to render through the machine's GPU (ANGLE Metal on macOS) when judging interiors or making blind-review captures.

## Video of the AI playing

`npm run record -- freight` plays the freight loop in the real rendered game and saves `agent-captures/video/freight.webm` (gitignored). The page runs paused; the script advances the sim in 0.15 s slices through `runCommand` so every slice renders. Playback speed follows render speed, not wall-clock. Add a loop by writing an async function in `look/record.ts` and registering it in `LOOPS`.
