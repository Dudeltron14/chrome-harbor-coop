---
name: playtest-chrome-harbor
description: Play or playtest Chrome Harbor headlessly through the agent harness — observe the world, drive/walk with the goto autopilot, press buttons, run scenario tests. Use when asked to play the game, try out a feature or gameplay loop, reproduce a gameplay bug, or verify a change actually works in play.
---

# Playtest Chrome Harbor

Full reference: `docs/AGENT_PLAYTEST.md`. Harness code: `src/game/harness/`.

## Start a session

1. Start the server **in the background** (it keeps running between tool calls):
   `npm run agent:serve -- --seed 7`
2. Send commands, one per tool call:
   `npm run agent -- help` · `npm run agent -- observe` · `npm run agent -- pois`
3. When done, stop the background server task you started (only that task).

## Play loop

1. `observe` — read `prompt` (what E/F/T would do now), `events`, `heat`, `wallet`, `nearby`.
2. Decide a goal (a job, a heist, cash in goods, escape heat).
3. Act:
   - Travel: `goto <target> --fast` (POI id, alias like `hideout`/`fence`/`bank`/`lab`/`chop_shop`/`recycling`, `job`, item/vehicle id, or `x,z`).
   - Buttons: `press interact` (E), `press enter_exit` (F), `press slot_2`, `press fire`, …
   - Fine control: `hold throttle=1 steer=-0.4 for=1.5`
   - Menus: `menu accept_freight`, `menu buy_tool:drill`, …
4. Check the `goto` result status: `arrived` / `stuck` / `timeout` / `busted`. On `stuck`, `observe`, then `hold` to back out or try another route.

## Rules

- Don't use `cheat` while judging whether something is fun or reachable in normal play; it's for test setup only.
- Report what you actually saw (events, wallet deltas), not what you expected.
- Changed a gameplay loop? Add or update a scenario in `src/game/harness/scenarios.ts` and run `npm run test:scenarios`.
- The harness doesn't render. Check visuals/HUD in the browser (`npm run dev`).
