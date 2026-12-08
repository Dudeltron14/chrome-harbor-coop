# AGENTS.md — AI Agent & Co-Developer Handbook (`chrome-harbor-coop`)

> **Read this file first before modifying any code.**
> This repository is co-developed by a small group of friends (<8 players) and their AI coding agents. All architectural rules, locked design decisions, and milestone boundaries are documented here so every agent stays aligned.

---

## 1. Core Identity & North Star

- **Internal Development Motto:** **"Play Your Way"**
  - Every side hustle and income path MUST be self-contained, deeply interactive, and profitable on its own.
  - **Zero FOMO / zero forced dependency chains:** A player who only wants to run aquaculture fish farming, fly smuggler planes, or run a shady trading card shop must never feel forced into another loop to progress. Optional player-to-player trading and co-op bonuses are encouraged, never mandatory.
- **Target Player Count:** Small community of **<8 friends total**, with **2–3 players online at the same time**.
- **Crew Model:** **Separate Rival/Allied Crews** — each friend owns their own personal Garage Bay/Hideout (up to 8 bays), wallet (Clean & Dirty Cash), vehicles/aircraft, and Front Shops in the same town. Online friends can team up for heists/convoys, trade goods, or playfully compete.
- **Setting & Vibe:** Low-poly **Cyberpunk Port Town** (*Chrome Harbor*) blending:
  - **Motor Town** (legit freight hauling, e-waste recycling, night-cab taxi, AI fleet)
  - **HOOD** (bills, real estate, hideout gear, clean vs. dirty cash)
  - **Schedule I** (burner-deck phone orders, alley dead-drops, nighttime curfew bonus, front business laundering, hireable NPC bench techs & street runners)
  - **Cartel Pilots Wanted** (arcade smuggler aircraft, offshore islands/barges, physical cargo weight/balance physics, multi-crew co-op roles, hangar upgrades)
  - **Probably Stolen: Cyberpunk Shopkeeper Sim** (playable shady storefront & appraisal counter, hustle specialties, chemistry purifying, hydroponic genetics, water purity, aquaculture, keycard cloning, CSGO-style locked crates, shady trading card shop w/ fake/weighted pack detection & bluffing)
  - **Rob Run Escape** (full action heist combat, armed shootouts, 3 harbor exit bridges w/ lockdown gantries, secret canal stunt crossing, rooftop sky-ramp).

---

## 2. Hard Rules (Do Not Violate)

1. **NO Sub Rosa or MMO Code:**
   - Do **not** extend or add new features to legacy Sub Rosa mechanics (`dealMode.ts`, `eliminatorMode.ts`, Goldmen/Monsota/OXS corps, Intel Disks, Corporate Vaults, Faction Trust, Decoy Briefcases, GPS-tracked corp cash). Those are marked for **removal in Milestone 1** (see `docs/DESIGN_DECISIONS.md` ADR-010).
2. **Sightline-First Navigation (NO Corner GPS Minimap):**
   - Never add a permanent corner GPS minimap.
   - Navigation relies on bold 3D neon landmarks, skyline Bridge Status Gantries (Green/Red), the subtle Top Compass Bar, and the diegetic folded-paper `[M]` Scouting Map (hold-to-glance while driving/flying).
3. **Automated Verification Required Before Every PR:**
   - `npm run typecheck` — must pass with 0 TypeScript errors.
   - `npm run verify:spatial` — must pass with **0 spatial errors** (building overlaps, ramp crests, bridge clearances, spawns).
   - `npm run build` — must produce a clean Vite production bundle.
4. **No Direct Pushes to `main`:**
   - `main` is branch-protected. Always work on a feature branch (e.g., `feat/m1-cyberpunk-retheme`, `fix/plane-cargo-balance`) and open a Pull Request.
5. **No Secrets or Local Machine Paths:**
   - Never commit `.env` files, tokens, or `file:///C:/Users/...` paths.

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
      itemConfig.ts           # Physical carryable/loadable items & crates
      modeConfig.ts           # [LEGACY] Mode definitions — unify to Sandbox in M1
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
    modes/
      economy.ts              # Clean/Dirty cash, bills, fronts, hideout upgrades, localStorage save
      freeRoamMode.ts         # Sandbox mode logic (KEEP & EVOLVE into unified Sandbox)
      modeManager.ts          # Mode dispatcher (simplify to unified Sandbox in M1)
      dealMode.ts             # [LEGACY — REMOVE IN M1] Sub Rosa Deal Match
      eliminatorMode.ts       # [LEGACY — REMOVE IN M1] Sub Rosa Eliminator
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

- **`docs/DESIGN_DECISIONS.md`** — Full Architecture Decision Records (ADR-001 through ADR-010) capturing every decision from the pivot interview, including the exact file-by-file Legacy Cut List.
- **`docs/ROADMAP.md`** — The 3 Playable Milestones with checklists and acceptance criteria.
- **`CONTRIBUTING.md`** — Branching, Pull Request rules, and CI workflow.
- **`GAME_DOC.md`** — Snapshot of the v0.1 pre-pivot playable prototype (being evolved in Milestone 1).

---

## 5. Recording Decisions & Domain Terms (ADRs + Glossary)

These rules override generic agent skills (e.g. `domain-modeling`, `grill-with-docs`) that default to a `docs/adr/NNNN-slug.md` layout.

- **ADRs live in ONE file:** `docs/DESIGN_DECISIONS.md`. Do **not** create a `docs/adr/` directory or per-decision ADR files.
- **Numbering:** Append new decisions at the end as `## ADR-0NN: <Title>`, incrementing from the highest existing number (next is **ADR-011**). Never renumber existing ADRs.
- **Format:** Match existing entries — `- **Status:**` (`Proposed` until the crew agrees, then `Locked`), `- **Decision:**`, and `- **Rationale:**`; add `- **Considered Options:**` only when rejected alternatives are worth remembering. Separate entries with `---`.
- **Changing a Locked ADR:** Do not delete or silently rewrite it. Add a new ADR that supersedes it, and mark the old one `- **Status:** Superseded by ADR-0NN`.
- **Glossary:** Domain terms (e.g. Clean vs. Dirty Cash, Front Shop, Hideout Bay, Gantry, Dead-Drop) go in a single root `GLOSSARY.md`, created lazily when the first term is resolved. Definitions only — no implementation details.
