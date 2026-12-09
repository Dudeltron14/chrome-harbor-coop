# Development Roadmap (`harbor-heat-86`)

> **Guiding Principle:** *"Play Your Way"* — every milestone must compile cleanly, pass `npm run verify:spatial` (0 errors), and be immediately playable with 1–3 friends.

---

## Now: Fix & Polish What's Already In the Game

New features wait until the existing loops feel good. Live list with issue links: [README → In progress](../README.md#in-progress--pick-one-up). In short:
- Visual pass follow-ups (`visual-pass` label): HUD #29, camera #30, feel #31, vehicles #32, set dressing #33.
- Existing loops: freight #27, heists #20, money washing & fronts #21, AI fleet #22, stashes #23, cyber bench #24, multiplayer #25, taxi #26.

---

## Milestone 1 — Cyberpunk Pivot, Schedule I Core & Smuggler Aviation
**Goal:** Strip all Sub Rosa & MMO legacy code, re-theme into **Harbor Heat**, and land the core Schedule I + Cartel Pilots Wanted sandbox loop.

- [x] **Clean Cut (Sub Rosa & MMO Removal)**
  - [x] Delete `dealMode.ts` and `eliminatorMode.ts`; collapse `modeManager.ts` / `modeConfig.ts` into a single Sandbox session (`modes/sandbox.ts` + `data/economyConfig.ts`).
  - [x] Remove Goldmen/Monsota/OXS lore, Intel Disks, Corporate Vaults, Faction Trust, Decoy Briefcases, and GPS-tracked corporate cash from `types.ts`, `itemConfig.ts`, `botAI.ts`, `simulation.ts`, and `hud.ts`.
- [ ] **Cyberpunk Port Town Re-Theme & 8 Garage Bays**
  - [ ] Re-theme city districts (`Neon Pier`, `Chrome Alley / Laundromat Row`, `Harbor Credit Bank`, `Auto District`, `Outskirts Garage Bays`). *(Placeholder names applied in the M1 cleanup; final names + neon visual pass still to do.)*
  - [ ] Expand Outskirts from 4 to **8 personal Garage/Hideout Bays** (supporting <8 community members with separate hideouts/wallets).
  - [ ] Add **Harbor Smuggler Airstrip** + **2–3 Offshore Islands/Barges** & rooftop drop zones.
  - [ ] Update `spatialValidator.ts` with runway clearance & landing pad checks (`0 errors`).
- [ ] **Corner GPS Minimap (ADR-011)**
  - [ ] Corner minimap with waypoint pinning and pathfinding route; remove the `[M]` Scouting Map and 3D waypoint beam in the same PR.
- [ ] **Schedule I Core Loop**
  - [ ] Burner-Deck `[P]` incoming NPC text orders with timers & custom drop locations.
  - [ ] Alley dead-drop stash boxes (leave cash/supplies, pick up stock, restock runners).
  - [ ] Nighttime **Curfew** window with boosted delivery payouts + aggressive Cyber-Precinct street patrols.
  - [ ] Physical Front Business daily Dirty Cash laundering drop-offs (Neon Laundromat, Noodle Diner, Ripper/Auto Shop).
  - [ ] Hireable **NPC Bench Techs** (auto-pack) and **Street Runners** (autonomous local deliveries).
- [ ] **Cartel Pilots Wanted Core**
  - [ ] Flyable arcade **Smuggler Bush Plane / Cyber-Hopper** with takeoff, pitch/roll/yaw, and landing.
  - [ ] **Cargo Weight & Handling Physics** across vans, box trucks, and aircraft (load affects acceleration, braking, turn radius, and lift).
- [ ] **Verification Gate:** `npm run typecheck`, `npm run verify:spatial` (0 errors), `npm run build`, and headless gameplay/flight tests pass.

---

## Milestone 2 — Core "Play Your Way" Hustle Stations & Shady Storefront
**Goal:** Give every friend in the group a deep, self-contained hustle they can immerse themselves in without FOMO.

- [ ] **Player Hustle Specialties**
  - [ ] Starting specialty selector (Fence, Cyber-Chemist, Hydro/Aqua Grower, Gunsmith, Smuggler Pilot, Freight Hauler) with distinct flavor perks & zero hard lockouts.
- [ ] **Hideout Hustle Stations (Self-Contained & Profitable)**
  - [ ] **Chemistry Lab & Purifying:** Cook & purify cyber-stims/compounds through purity tiers for max profit.
  - [ ] **Indoor Hydroponic Farms & Plant Genetics:** Grow indoor strains, cross-breed/select genetics traits (yield, potency, growth speed).
  - [ ] **Water Purity / Hydro-Farming:** Filter & purify water to premium grade for direct sale or optional farm quality boosts.
  - [ ] **Aquaculture / Fish Farming:** Maintain hideout tanks raising multiple exotic fish species for harbor/diner buyers.
- [ ] **Playable Shady Storefront & Appraisal/Fencing**
  - [ ] Walkable storefront counter inside owned Front Shops where NPCs bring in "probably stolen" cyber-tech & scavenged items.
  - [ ] Interactive appraisal & haggling loop + risk of surprise police inspections/raids.
- [ ] **Verification Gate:** All stations playable end-to-end, economy balanced so every hustle is independently viable, CI green.

---

## Milestone 3 — Underground Hustles, Card Shop & Multi-Crew Upgrades
**Goal:** Add the signature cyberpunk underground side-hustles and multi-crew co-op depth.

- [ ] **Keycard Cloning**
  - [ ] Clone found/stolen security keycards at your hideout bench for bank vault shortcuts, locked crates, or black-market sale.
- [ ] **CSGO-Style Locked Crates**
  - [ ] Crack smuggled locked crates with an animated reel/reveal for rare cyberware, vehicle parts, cards, or scrap.
- [ ] **Shady Trading Card Shop (Counterfeit & Weighted Packs)**
  - [ ] Buy, open, and sell cyberpunk collectible card packs & booster boxes.
  - [ ] Spawn genuine vs. counterfeit/re-sealed/weighted boxes; provide tactile inspection tools (**precision weight scale**, **UV/seal check**).
  - [ ] Let players choose whether to sell legit or **bluff/lie to customers** when flipping fakes (with heat/reputation consequences).
- [ ] **Multi-Crew Co-op Roles & Aircraft Upgrades**
  - [ ] Multi-seat van & aircraft roles: pilot/driver + mid-flight cargo dropper, lookout, and bay-door gunner.
  - [ ] Hangar aircraft upgrades: engine thrust, cargo racks, armor plating, and radar stealth.
- [ ] **Verification Gate:** Full co-op multiplayer smoke test (2–3 clients), CI green, updated `README.md`.
