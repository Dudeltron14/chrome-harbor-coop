# AGENTS.md — AI Agent & Co-Developer Handbook (`harbor-heat-86`)

> **Read this file first before modifying any code.**
> This repository is co-developed by a small group of friends (<8 players) and their AI coding agents. All architectural rules, locked design decisions, and milestone boundaries are documented here so every agent stays aligned.

---

## 1. Core Identity & North Star

- **Internal Development Motto:** **"Play Your Way"**
  - Every side hustle and income path MUST be self-contained, deeply interactive, and profitable on its own.
  - **Zero FOMO / zero forced dependency chains:** A player who only wants to run aquaculture fish farming, fly smuggler planes, or run a shady trading card shop must never feel forced into another loop to progress. Optional player-to-player trading and co-op bonuses are encouraged, never mandatory.
- **Target Player Count:** Small community of **<8 friends total**, with **2–3 players online at the same time**.
- **Crew Model:** **Separate Rival/Allied Crews** — each friend owns their own personal Garage Bay/Hideout (up to 8 bays), wallet (Clean & Dirty Cash), vehicles/aircraft, and Front Shops in the same town. Online friends can team up for heists/convoys, trade goods, or playfully compete.
- **Setting & Vibe:** Low-poly **1980s harbor crime town** (*Harbor Heat '86*, set in Harbor City; see ADR-012) blending:
  - **Motor Town** (legit freight hauling, e-waste recycling, night-cab taxi, AI fleet)
  - **HOOD** (bills, real estate, hideout gear, clean vs. dirty cash)
  - **Schedule I** (burner-deck phone orders, alley dead-drops, nighttime curfew bonus, front business laundering, hireable NPC bench techs & street runners)
  - **Cartel Pilots Wanted** (arcade smuggler aircraft, offshore islands/barges, physical cargo weight/balance physics, multi-crew co-op roles, hangar upgrades)
  - **Probably Stolen: Cyberpunk Shopkeeper Sim** (playable shady storefront & appraisal counter, hustle specialties, chemistry purifying, hydroponic genetics, water purity, aquaculture, keycard cloning, CSGO-style locked crates, shady trading card shop w/ fake/weighted pack detection & bluffing)
  - **Rob Run Escape** (full action heist combat, armed shootouts, 3 harbor exit bridges w/ lockdown gantries, secret canal stunt crossing, rooftop sky-ramp).

---

## 2. Hard Rules (Do Not Violate)

1. **NO Sub Rosa or MMO Code:**
   - Do **not** re-introduce legacy Sub Rosa mechanics (Deal Match / Eliminator modes, Goldmen/Monsota/OXS corps or any corp-ownership system, Intel Disks, Corporate Vaults, Faction Trust, Decoy Briefcases, GPS-tracked corp cash) or MMO systems (shards, factions, leaderboards, lobbies). They were **removed in Milestone 1** (see `docs/DESIGN_DECISIONS.md` ADR-001 and ADR-010).
2. **Navigation = Corner GPS Minimap (ADR-011):**
   - Navigation uses a corner GPS minimap with waypoint pinning and a pathfinding route drawn on the minimap, plus bold 3D neon landmarks, skyline Bridge Status Gantries (Green/Red), and the Top Compass Bar.
   - The `[M]` folded-paper Scouting Map and the 3D waypoint beam are removed **in the same PR that ships the minimap** — not before. Do not add a second map surface alongside the minimap.
3. **Automated Verification Required Before Every PR:**
   - `npm run typecheck` — must pass with 0 TypeScript errors.
   - `npm run verify:spatial` — must pass with **0 spatial errors** (building overlaps, ramp crests, bridge clearances, spawns).
   - `npm run build` — must produce a clean Vite production bundle.
   - `npm run test:scenarios` — headless gameplay scenarios must all pass.
4. **No Direct Pushes to `main`:**
   - `main` is branch-protected. Always work on a feature branch (e.g., `feat/m1-cyberpunk-retheme`, `fix/plane-cargo-balance`) and open a Pull Request.
5. **No Secrets or Local Machine Paths:**
   - Never commit `.env` files, tokens, or `file:///C:/Users/...` paths.
6. **Place Gameplay Features by Site ID:**
   - Resolve gameplay locations through explicit Placements that reference a Site ID and a named Site node. Keep authored world positions in map data. Apply this to new placements and migrate existing positions as part of issue #40. See `docs/MAP_SPEC.md`.

---

## 3. Codebase Map (`src/game/`)

```text
src/
  main.ts                     # Root bootstrap entry
  game/
    index.ts                  # Main loop, Three.js mount, keyboard/mouse input wiring
    data/
      types.ts                # Core state interfaces (SimState, Vehicles, Items, Economy)
      cityConfig.ts           # Two-Zone Bay Map geometry, districts, bridges, ramps, interiors
      vehicleConfig.ts        # Vehicle archetypes (Coupe, Sedan, Van, Box Truck, Police -> + Aircraft in M1)
      itemConfig.ts           # Physical carryable/loadable items & crates, rival gang placeholders, tool shop, racks
      economyConfig.ts        # Sandbox title, rent table, real-estate tiers, freight/night-cab job templates
    sim/
      simulation.ts           # Fixed-timestep (60 Hz) authoritative game simulation
      vehiclePhysics.ts       # Arcade car/truck physics + ramp/bridge grounding (+ weight & flight in M1)
      agentPhysics.ts         # On-foot WASD + mouse-look + walkable hero interior detection
      itemSystem.ts           # Hands/trunk carry, drop, handoff, crate loading
      botAI.ts                # Police patrols, roadblocks, raids, street NPCs
      pathfinding.ts          # A* road graph for AI vehicles
      spatialValidator.ts     # Automated geometry/clearance/ramp invariant checker
      runSpatialCheck.ts      # CLI runner for `npm run verify:spatial`
      math.ts                 # Vector/angle helpers
    harness/
      agentHarness.ts         # Headless AgentHarness: observe / press / hold / goto autopilot / cheats
      commands.ts             # JSON command protocol + CLI parser
      server.ts, client.ts    # `npm run agent:serve` persistent session + `npm run agent -- <cmd>` CLI
      scenarios.ts            # `npm run test:scenarios` playable regression tests
      look/                   # `npm run look` Look & Listen: model contact sheets, UI/scene screenshots, sound spectrograms (Playwright)
    audio/
      sfxBank.ts              # Procedural Web Audio SFX registry (plays live + renders offline for analysis)
    modes/
      economy.ts              # Clean/Dirty cash, bills, Loan Shark Debt, fronts, hideout upgrades, localStorage save
      sandbox.ts              # Unified Sandbox session: HUD event log + stunt-jump records (only mode)
    net/
      roomSync.ts             # BroadcastChannel + optional ?ws= WebSocket host-authority sync
    render/
      sceneBuilder.ts         # Procedural low-poly Three.js world & skyline gantries
      entityMeshes.ts         # Procedural vehicle, character, crate, and beacon meshes
      cameraRig.ts            # Chase / Driver / FPS Interior camera + 4-angle verification hooks
      hud.ts                  # Top Compass Bar, [M] Scouting Map, [P] Burner Phone, [U] Hideout Terminal
```

---

## 4. Where to Read More

- **`docs/DESIGN_DECISIONS.md`** — Full Architecture Decision Records (ADR-001 through ADR-011) capturing every decision from the pivot interview, including the file-by-file Legacy Cut List.
- **`docs/ROADMAP.md`** — The 3 Playable Milestones with checklists and acceptance criteria.
- **`CONTRIBUTING.md`** — Branching, Pull Request rules, and CI workflow.
- **`docs/AGENT_SKILLS.md`** — Project skills in `.claude/skills/` (grill-me, grill-with-docs, gauntlet-loop, earshot, real-sound, …) and how to use each.
- **`docs/AGENT_PLAYTEST.md`** — Headless agent harness: play the game from the CLI (`npm run agent:serve` + `npm run agent -- <cmd>`) and run playable scenario tests (`npm run test:scenarios`). `npm run look` lets agents see models/UI/scenes and analyse sounds. Project skill: `.claude/skills/playtest-harbor-heat/`.

---

## 5. Recording Decisions & Domain Terms (ADRs + Glossary)

These rules override generic agent skills (e.g. `domain-modeling`, `grill-with-docs`) that default to a `docs/adr/NNNN-slug.md` layout.

- **ADRs live in ONE file:** `docs/DESIGN_DECISIONS.md`. Do **not** create a `docs/adr/` directory or per-decision ADR files.
- **Numbering:** Append new decisions at the end as `## ADR-0NN: <Title>`, incrementing from the highest existing number (next is **ADR-017**). Never renumber existing ADRs.
- **Format:** Match existing entries — `- **Status:**` (`Proposed` until the crew agrees, then `Locked`), `- **Decision:**`, and `- **Rationale:**`; add `- **Considered Options:**` only when rejected alternatives are worth remembering. Separate entries with `---`.
- **Changing a Locked ADR:** Do not delete or silently rewrite it. Add a new ADR that supersedes it, and mark the old one `- **Status:** Superseded by ADR-0NN`.
- **Glossary:** Domain terms (e.g. Clean vs. Dirty Cash, Front Shop, Hideout Bay, Gantry, Dead-Drop) go in a single root `GLOSSARY.md`, created lazily when the first term is resolved. Definitions only — no implementation details.
