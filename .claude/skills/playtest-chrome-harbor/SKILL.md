---
name: playtest-chrome-harbor
description: Play, playtest, or inspect Chrome Harbor headlessly — observe the world, drive/walk with the goto autopilot, press buttons, run scenario tests, and see or hear content (3D model contact sheets, HUD/UI screenshots, in-game scenes, sound spectrograms). Use when asked to play the game, try a feature or gameplay loop, reproduce a bug, verify a change works in play, or check what a model, UI element, scene, or sound effect looks or sounds like.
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

## See & hear (Look & Listen)

One shot per call, no server needed. Read the printed PNG paths with your image tool.

- `npm run look -- list` shows what can be inspected.
- 3D model: `npm run look -- model vehicle:van item:freight_pallet path/to/new.glb`. Check the contact sheet, `sizeM`, and `warnings`.
- UI: `npm run look -- ui hideout phone top-right --do "cheat dirty=20000"`. Check the image and the extracted `text`.
- Scene: `npm run look -- scene --view canal_stunt:side --do "goto bank"`. Repeat `--view` for more angles.
- Sound: `npm run look -- sound sfx:siren_wail path/to/new.wav`. Read the spectrogram PNG, `summary`, and `warnings`.

Report what the image or numbers show, including problems. You can't truly hear: for sounds, give the user the `.wav` path for the final listen.
New models go in `CUSTOM_MODELS` (`src/game/harness/look/modelCatalog.ts`); new sounds go in `SFX_BANK` (`src/game/audio/sfxBank.ts`).
