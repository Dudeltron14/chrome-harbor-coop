# Architecture & Design Decisions (`harbor-heat-86`)

This document records every locked design decision made for **Harbor Heat '86** (originally *Chrome Harbor Co-op*; see ADR-012) so human collaborators and AI coding agents never contradict the game's core vision or waste effort on cut features.

---

## ADR-001: Small-Community Scope (<8 Friends) & Full Cut of Sub Rosa / MMO Bloat
- **Status:** Locked
- **Decision:** Remove **all** Sub Rosa corporate espionage lore/modes and **all** Rob Run MMO mechanics. Unify the game into **one open Sandbox mode** tailored for a tight-knit community of **under 8 people total**, with **2–3 players online at the same time**.
- **Rationale:** Corporate 3-way deal rounds, MMO faction grind, and separate lobby modes feel empty and awkward with 2–3 friends. A persistent, cozy-yet-gritty town sandbox with rich individual side hustles + spontaneous co-op heists and smuggling runs shines at 2–3 concurrent players.

---

## ADR-002: Internal Development Motto — *"Play Your Way"*
- **Status:** Locked
- **Decision:** Every side hustle, logistics job, and criminal loop must be **self-contained, deeply immersive, and financially viable on its own**.
- **Design Rule:** Never lock a player's progression in Hustle A behind grinding Hustle B. Optional cross-hustle synergy or player-to-player trading (e.g., buying high-purity water from a friend, or paying a friend to fly your crates past a lockdown) is encouraged as a social bonus, never a hard blocker.

---

## ADR-003: Setting & Theme — Low-Poly Cyberpunk Port Town (*Chrome Harbor*)
- **Status:** Locked
- **Decision:** Re-theme the existing Two-Zone Bay Map from corporate office towers into a gritty, low-poly **Cyberpunk Port Town**:
  - **South (Outskirts Settlement):** Up to **8 personal Garage/Hideout Bays**, Chop Shop, E-Waste/Scrap Recycling Yard, Neon Freight Depot, and **Harbor Smuggler Airstrip/Pier**.
  - **Center (Harbor Canal & Crossings):** 3 City Exit Bridges with skyline Green/Red Lockdown Gantries + 1 Secret Canal Stunt Crossing.
  - **North (City Core):** **Neon Pier**, **Chrome Alley / Laundromat Row**, **Harbor Credit Bank**, **Scrapyard & Auto District**, and the **Multi-Level Parking Garage → Yellow Scaffolding Bridge → Rooftop Sky-Ramp**.
  - **Offshore (Added in Milestone 1):** 2–3 offshore smuggler islands/barges and rooftop drop zones reachable by smuggler aircraft.

---

## ADR-004: Separate Rival/Allied Crews (Up to 8 Personal Hideouts)
- **Status:** Locked
- **Decision:** Each friend in the <8-person community owns their own **personal Garage Bay/Hideout, Clean & Dirty Cash wallet, vehicle/aircraft fleet, and Front Businesses** in the same shared town.
- **Co-op Dynamics:** Whoever is online (2–3 friends) can freely ally for bank heists, multi-crew flights, or freight convoys, trade specialty goods, or playfully compete for town customers and storefront traffic.

---

## ADR-005: Sightline-First Navigation & Automated Spatial Validation
- **Status:** Locked — *the "NO corner GPS minimap" rule is Superseded by ADR-011*; the spatial-validation gate below still stands.
- **Decision:** **NO permanent corner GPS minimap.** Players read the 3D world directly using named districts, bold neon signage, skyline Bridge Status Gantries, a subtle Top Compass Bar, and the diegetic folded-paper `[M]` Scouting Map (hold-to-glance while driving/flying).
- **Engineering Gate:** Every map/ramp/bridge/airstrip change must pass `npm run verify:spatial` with **0 errors**. Secret vertical routes follow `start -> connector -> payoff`, and stunt ramps remain parameterized (`launchImpulse`, `landingZone`, `recoveryDrop`).
- **Note (M1 cleanup):** The unused `secretRoutes`, `recoveryDrop`, and `expectedLanding` config data was removed because no code read it. Re-add it together with the feature (or validator check) that consumes it.

---

## ADR-006: Full Action Heist Combat & Police Escapes
- **Status:** Locked
- **Decision:** Retain full action heist combat — armed shootouts with Cyber-Precinct Police & rival street crews alongside high-speed vehicle escapes, bridge lockdowns, canal stunt jumps, and hideout raids.

---

## ADR-007: *Schedule I* Mechanics Integration
- **Status:** Locked (Target: Milestone 1)
- **Features Adopted:**
  1. **Burner-Deck `[P]` Orders & Alley Dead-Drops:** Local NPC customers text custom orders to your phone; leave cash/supplies at alley dead-drops and run hand-to-hand deliveries.
  2. **Hands-On Safehouse Crafting & Packaging:** Upgrade benches inside your hideout to process & pack physical loadable crates/bags (replacing pure passive timer racks).
  3. **Nighttime Curfew & Patrol Bonus:** Late-night deliveries pay a high **Curfew Bonus** while police patrols sweep streets & checkpoints and chase you toward the bridges.
  4. **Front Business Laundering:** Buy local shops (Neon Laundromat, Noodle Diner, Ripper/Auto Shop) and physically drop off Dirty Cash daily to convert into bankable Clean Cash.
  5. **Hireable Local NPCs:** Hire **Bench Techs** (auto-pack at hideout) and **Street Runners** (run local drops restocked via dead-drops) for late-game scaling.

---

## ADR-008: *Cartel Pilots Wanted* Mechanics Integration
- **Status:** Locked (Target: Milestones 1 & 3)
- **Features Adopted:**
  1. **Arcade Smuggler Aircraft & Offshore Drop Zones (M1):** Flyable low-poly smuggler bush plane / cyber-hopper launching from the Harbor Airstrip/Pier to offshore islands/barges & rooftop drop zones (letting crews fly contraband over bridge lockdowns).
  2. **Physical Cargo Weight & Handling Physics (M1):** Loading crates into vans, box trucks, or aircraft affects acceleration, braking, turn radius, and plane takeoff/balance.
  3. **Multi-Crew Co-op Roles (M3):** Pilot/driver + passenger roles (mid-flight cargo dropper, patrol spotter, bay-door gunner).
  4. **Aircraft Upgrades & Hangar Fleet (M3):** Upgrade engine thrust, cargo racks, armor, and radar stealth.

---

## ADR-009: *Probably Stolen: Cyberpunk Shopkeeper Sim* & "Play Your Way" Side Hustles
- **Status:** Locked (Target: Milestones 2 & 3)
- **Features Adopted:**
  1. **Playable Shady Storefront & Appraisal/Fencing (M2):** Live shop counter where NPCs bring in "probably stolen" cyber-tech & scavenged gear — appraise true value, haggle, and flip (or fence heist loot) while dodging surprise police inspections.
  2. **Player Hustle Specialties (M2):** Starting career perks/flavors (Fence, Cyber-Chemist, Hydro/Aqua Grower, Gunsmith, Smuggler Pilot, Freight Hauler) that give each friend a unique identity without locking anyone out.
  3. **Chemistry Lab & Purifying (M2):** Cook and purify cyber-stims/compounds for higher purity tiers and max profit.
  4. **Indoor Hydroponic Farms & Plant Genetics (M2):** Grow indoor strains and splice/select plant genetics.
  5. **Water Purity / Hydro-Farming (M2):** Purify water to high-grade purity for premium sale or farm quality.
  6. **Aquaculture / Fish Farming (M2):** Raise multiple exotic fish species in hideout tanks for lucrative harbor/diner markets.
  7. **Keycard Cloning (M3):** Copy stolen/found security keycards for vault access, locked crate cracking, or black-market fencing.
  8. **CSGO-Style Locked Crates (M3):** Crack smuggled locked crates with an animated roll/reveal for rare cyber-loot, parts, or scrap.
  9. **Shady Trading Card Shop (M3):** Buy/sell cyberpunk collectible card packs & booster boxes, including **counterfeit / re-sealed / weighted boxes**. Players get tactile inspection tools (precision weight scale, UV/seal check) to spot fakes — and can choose to run an honest shop or **bluff/lie to customers** when flipping counterfeit/weighted packs (risking reputation/heat!).

---

## ADR-010: File-by-File Legacy Cut List & Migration Guide (For Agents)

> **CRITICAL FOR AGENTS:** Do NOT add new features to files marked `REMOVE`.

| File | Status | Action Required in Milestone 1 |
|---|---|---|
| `src/game/modes/dealMode.ts` | **REMOVE** | Delete Sub Rosa 3-way corporate Deal Match mode. |
| `src/game/modes/eliminatorMode.ts` | **REMOVE** | Delete Sub Rosa Eliminator mode. |
| `src/game/data/modeConfig.ts` | **SIMPLIFY** | Collapse to single unified `sandbox` mode config. |
| `src/game/modes/modeManager.ts` | **SIMPLIFY** | Remove Deal/Eliminator dispatch; drive unified Sandbox. |
| `src/game/data/cityConfig.ts` | **RETHEME & EXPAND** | Rename Goldmen/Monsota/OXS districts to Chrome Harbor districts; expand Outskirts to 8 Garage Bays; add Harbor Airstrip + 2–3 offshore islands/barges. |
| `src/game/data/itemConfig.ts` | **RETHEME & EXPAND** | Remove `disk_*`, `decoy_disk`, `gps_cash`, corporate briefcases; add cyberpunk black-market crates, dead-drop cash bags, and hustle goods. |
| `src/game/data/vehicleConfig.ts` | **KEEP & EXPAND** | Keep Coupe, Sedan, Van, Box Truck, Police; add `cargoWeightKg` stats and Smuggler Bush Plane / Cyber-Hopper archetype. |
| `src/game/sim/vehiclePhysics.ts` | **KEEP & EXPAND** | Add cargo weight/handling modifiers + arcade flight physics for smuggler aircraft. |
| `src/game/sim/botAI.ts` | **CLEAN & EXPAND** | Remove rival-corp 3-way deal ambushes; keep police patrols, roadblocks, raids, and add nighttime curfew sweep behavior + street runners. |
| `src/game/sim/simulation.ts` | **CLEAN & EXPAND** | Remove corporate faction trust, briefcase inspection, GPS corp cash; wire Burner-Deck orders, dead-drops, curfew bonus, laundering, and flight. |
| `src/game/modes/economy.ts` | **KEEP & EXPAND** | Keep Clean/Dirty cash, bills, fronts, `localStorage`; add per-player bay ownership (1–8), daily physical laundering drops, NPC runner/tech payroll. |
| `src/game/render/sceneBuilder.ts` | **RETHEME & EXPAND** | Apply cyberpunk neon-grit palette, harbor airstrip, offshore islands, alley dead-drop props. |
| `src/game/render/hud.ts` | **CLEAN & EXPAND** | Remove Deal/Eliminator switcher & corp faction UI; add Curfew indicator, Burner-Deck text order inbox, and flight telemetry (airspeed/altitude/load). |
| `src/game/net/roomSync.ts` | **KEEP & EXPAND** | Support up to 8 personal bay assignments & multi-crew vehicle/aircraft seat sync. |
| `src/game/sim/spatialValidator.ts` | **KEEP & EXPAND** | Add airstrip runway clearance & offshore landing pad checks. |

---

## ADR-011: Corner GPS Minimap (Supersedes ADR-005's No-Minimap Rule)
- **Status:** Locked
- **Decision:** Add a **corner GPS minimap** as a quality-of-life feature. Players set a **waypoint on the minimap**, and the minimap draws a **pathfinding route** to it. The minimap **replaces** the diegetic folded-paper `[M]` Scouting Map **and** the 3D waypoint light-beam; both are removed in the same PR that ships the minimap (not before, so navigation never has a gap). The Top Compass Bar, neon landmarks, and Bridge Status Gantries stay.
- **Rationale:** GPS-style navigation is expected quality of life in a cyberpunk driving/heist game, and the crew preferred it over sightline-only navigation.
- **Considered Options:** In-world neon route line + compass arrow (no corner map); corner minimap that is opt-in/off by default; keeping `[M]` alongside the minimap. Chose a single always-available corner minimap to keep one navigation surface.

---

## ADR-012: 1980s Crime Style & *Harbor Heat '86* Name (Supersedes ADR-003's Art Direction and Name)
- **Status:** Proposed
- **Decision:** The game is renamed **Harbor Heat '86** (the town is **Harbor City**; the GitHub repo is renamed `harbor-heat-86`). Its look becomes a **low-poly 1980s harbor town** instead of cyberpunk: pastel facades, period storefront neon, sodium-vapour street lamps, 1980s wardrobe (sport jackets over tees, jeans, aviators) and a full **day/night cycle** driven by the in-game clock (pastel morning, hard noon, golden hour, magenta sunset, navy night). No flying traffic, rain-slick chrome or cyberware visuals. ADR-003's **map layout** (Outskirts / Canal & Crossings / City Core / Offshore) is unchanged; only the art direction changes.
- **Rationale:** A convincing cyberpunk look needs a large asset and VFX budget the crew can't emulate with procedural low-poly geometry. A 1980s style reads well with simple shapes, flat colours and good lighting, and is far cheaper to build and keep consistent.
- **Considered Options:** Keep cyberpunk and invest in a neon/VFX pass (rejected: too expensive to reach AA quality); realistic modern day (rejected: less identity than the 1980s).

---

## ADR-013: Hosted Persistent Town & Join-Code Multiplayer (Supersedes ADR-010's `roomSync.ts` Row)
- **Status:** Proposed
- **Decision:** Friends play together by opening the game's URL in a browser and entering the **crew code**. There is no download, install or account. One **game server** (Node + Colyseus, the pattern used in *Clutch Up*) serves the built game and the multiplayer from a single address, and it hosts **one persistent Harbor City per server**. There are no rooms to browse, no matchmaking and no game modes: the crew code only keeps strangers out.
  - **Ownership split:**
    - **Each client owns** its own on-foot and vehicle/aircraft physics, plus the camera, HUD and audio, and sends snapshots about 20 times a second.
    - **The server owns** everything players share, ticking the world half of `GameSimulation` at 60 Hz: police and gang bots, items and crates (pickups and drops arrive as requests the server can refuse), heists, jobs, raids, bridge lockdowns, and every player's Hideout Bay, Clean and Dirty Cash, and owned vehicles. It saves them to disk so the town persists between sessions.
  - **Code layout:** the repo becomes `client` / `server` / `shared` packages. The simulation and the message protocol live in `shared`, so the same code runs in the browser, on the server and in the headless harness. The server rejects any message that fails the shared validators.
  - **Join and leave:** a late joiner gets a full world snapshot. A dropped player keeps their slot for a short reconnect window, after which anything they were carrying drops in the world.
  - **Hosting:** a crew member hosts the server (a Docker image is provided). Where it runs is the host's choice and is not part of this decision.
  - **Removed:** `net/roomSync.ts` (BroadcastChannel and the `?ws=` URL relay), the browser-elected host, and `localStorage` as the save of record (each player's existing save is imported once). Once this ADR is Locked, ADR-010's `roomSync.ts` row ("KEEP & EXPAND") is marked superseded.
  - **Local testing stays one step:**
    1. `npm run dev` starts the game server and Vite together. Every browser tab on that URL is another player in a local town. There is no crew code, account or secret, and saves go to a git-ignored `data/` folder.
    2. `launch-harbor-heat.cmd` stays double-click. It runs the **same game server** on `127.0.0.1`, so a local game takes the same code path as the hosted one.
    3. `?solo` runs the whole simulation in the browser with no server, for quick single-player feature work.
    4. The agent harness, `npm run test:scenarios` and `npm run verify:spatial` stay in-process with no network. A new multi-client scenario (2–3 harness clients against an in-process server) becomes part of `npm run test:scenarios` and the Milestone 1 co-op smoke-test gate.
- **Rationale:** The crew wants friends to drop in from a link, the way *Clutch Up* works. BroadcastChannel only links tabs in one browser. A relay alone would leave each player in a different world: every client runs its own cops, crates and heists. A host chosen among the players' browsers ends the town when that tab closes, contradicting ADR-001's persistent town. It also lets any player spoof being host. A server that owns the shared world fixes all of this. Keeping each player's own driving on their own client keeps controls responsive without prediction or rollback netcode, which is overkill for 2–3 friends. `GameSimulation` already runs headless in Node for the harness, so moving the world onto the server is a refactor, not a rewrite. This does not bring back ADR-001's cut "lobby modes": there is one town and no mode select or matchmaking.
- **Considered Options:**
  - Finish `roomSync.ts` as a pure relay (rejected: players would not share cops, loot or heists).
  - Make one player's browser the host over a relay (rejected: the world ends when the host leaves, and the host is easy to spoof).
  - Run everything on the server, players' own vehicles included (rejected for now: driving would need client-side prediction to feel good).
  - Rooms with a fresh join code per session, like *Clutch Up* (rejected: the town would reset each session).

---

## ADR-014: Placeable Hideout Items Replace the Universal Hideout Terminal
- **Status:** Proposed
- **Decision:** There is no universal Hideout Terminal. Everything a hideout offers comes from **placeable items** the player owns and places there. The starter garage comes with a table, a chair, a **crusty laptop** and a **dirty mattress**. The laptop opens the **Darkweb Storefront**, which sells legit and illicit items for the hideout. Orders are delivered to an alley **Dead-Drop**, and large items need a big enough vehicle (van, box truck, or semi with trailer) to bring home. The day ends by sleeping in your bed; better beds give a **Well Rested** bonus. **Loan Shark Debt** is paid in person at the loan shark.
- **Rationale:** The [U] terminal worked anywhere in the city (blind QA pass, Dec 2026), so the hideout had no reason to exist as a place and every purchase was risk-free. Placeable items give the hideout a physical identity and an upgrade path, and dead-drop delivery turns shopping into a short, risky trip that fits the Schedule I loop (ADR-007).
- **Considered Options:** Keep the terminal but lock it to the hideout (rejected: still one abstract menu with nothing to build); instant delivery to the hideout (rejected: no gameplay or risk).

---

## ADR-015: Physical Cash, Exposure, and Confiscation of Unhidden Illicit Goods
- **Status:** Proposed
- **Decision:**
  - **Cash is physical.** Clean Cash splits into the **Wallet** (on you, can be robbed) and the **Bank** (safe). Dirty Cash exists on you or at your hideout.
  - **Busts** confiscate only **Illicit Goods** on you and in your vehicle, including dirty cash on you. Legit cargo is kept. A fine scaled to the offense is paid from Clean Cash, with any shortfall added to Loan Shark Debt, and the vehicle is **impounded** until a fee is paid.
  - **Exposure** measures how much the police can tie crimes to you personally. Unmasked, witnessed crimes raise it; masked crimes give half heat and no Exposure. It decays slowly over time and faster through bribes, changing your look, moving hideouts, community service and legit work.
  - **Hideout Raids** become more likely as Exposure rises. They confiscate illicit goods and dirty cash that are not in **Hidden Storage**. The starter garage has little hidden storage; upgraded hideouts add hidden storage and secret rooms.
  - **Going down** (0 health) sends you to the hospital with a bill; you lose illicit goods and dirty cash on you, and a gang that downs you also takes the clean cash in your Wallet.
  - **Laundering** happens only at fronts (details in #21).
- **Rationale:** In the blind QA pass, busts cost nothing (cash untouched, vehicle repaired, heat reset), the mask only added heat, and the hideout was perfectly safe, so the crime loop had no stakes. Making cash and goods physical gives every carry, stash and hideout upgrade a meaning. Exposure separates *how hot you are right now* (heat) from *how much the police know about you* (Exposure), which gives the mask and legit work (Play Your Way, ADR-001) a real purpose. Builds on ADR-006's hideout raids.
- **Considered Options:** Take a fixed share of an abstract dirty-cash balance on bust (rejected: no reason to stash); drive hideout raids from heat (rejected: heat already resets on bust, and the mask would have no long-term effect); keep busts free (rejected: no risk in the crime loop).

---

## ADR-016: Map Rebuild & Site/Placement
- **Status:** Proposed
- **Decision:** Rebuild Harbor City from hand-authored terrain, roads, blocks and landmarks. Expand parameterized building archetypes deterministically into meshes, colliders, Sites and validation data. Bind gameplay features explicitly to named nodes on Sites. Migrate the current map first, preserving feature locations and behavior. Prototype block scale and one complete vertical route together. See [Map Spec](MAP_SPEC.md).
- **Rationale:** Explicit placement keeps game systems portable between layouts. Testing streets and elevated routes together lets the player experience determine their scale.

---

## ADR-017: Cash-Out Ladder
- **Status:** Proposed
- **Decision:** Provide Sites for local cash-outs at the pawn shop and fence van stops, a mid-range cash-out at the container port berth, and long-range cash-outs via the airstrip and hangars. Later issues define buyers, schedules and off-map flights.
- **Rationale:** Each distance gives players a different trip through the city. Individual income paths remain self-contained.

---

## ADR-018: Hideout Areas & Raids
- **Status:** Proposed
- **Decision:** Give each player an individual starter garage and offer neighbouring units in upgrade areas. Author gates, chokepoints, cover and rooftop overwatch for defensive play. Implement raid behavior in a later issue.
- **Rationale:** Friends can settle next door while owning their own space. The layouts give each area a distinct set of approaches and defensive positions.

---

## ADR-019: Money Printers Are Physical Hideout Items
- **Status:** Locked
- **Decision:**
  - A **Money Printer** is a physical item placed in the player's own **Hideout**. There are no racks. It prints **Dirty Cash** up to its **Daily Max** each in-game day and holds at most one day's output until collected. It prints in real play time wherever the player is, including while the day clock is stopped at the Hideout.
  - Three sizes (starting numbers, all Dirty Cash, open to tuning). Bigger printers earn more but take longer to pay back:

    | Size | Price | Power | Daily Max | Pays back in |
    |---|---|---|---|---|
    | Small | $1,500 | 1 | $1,000 | 1.5 days |
    | Medium | $10,000 | 2 | $2,500 | 4 days |
    | Huge | $36,000 | 4 | $6,000 | 6 days |

  - **Tune when built:** Small printers have the best return per dollar (four on tier 1 cost $6,000 and earn $4,000 a day). Check them against freight and other hustles so they don't crowd out Play Your Way. Options: a higher Small price or lower Daily Max, a cap on Smalls per Hideout, or tuning against freight pay per in-game day.
  - **Buying:** cash only, on the **Darkweb Storefront**, with no crafting for now. The printer is left at a **Dead-Drop** and needs a van or bigger to bring home.
  - **Power:** each Hideout tier has a **Power Limit** (4 / 8 / 14). A printer over the limit can be placed but stays off.
  - **Using it:** looking at a printer shows a card with its name, state (Printing / Daily max reached / No power), today's count ("$600 / $1,000 today"), **[E] Collect** and **[Hold E] Pick up**. Collected cash goes on the player until stashed. A picked-up printer keeps its stored cash.
  - **Alerts:** a burner-phone text when a printer reaches its Daily Max or loses power.
  - **Power Cooler:** a placeable device that gives printers within 3 m +25% Daily Max. It draws 1 power and costs $3,200 Clean on the Darkweb Storefront. Boosts don't stack.
  - **Risk:** printers are **Illicit Goods** (ADR-015): seized in a **Bust** if carried and taken in **Hideout Raids** and gang raids. Whether a printer in **Hidden Storage** can print is decided with raid behavior (ADR-018).
  - **Removed:** the abstract Credit Printer, Cyber Bench and Power Cooler racks and the hideout-wide power overload. Old saves get every rack refunded as Dirty Cash to the Hideout stash.
  - **Later direction, not built now:**
    - Fuel generators replace the tier Power Limit.
    - Crafting: Circuit Boards plus Metal Scrap (from dumpsters, E-Waste and a Hardware & Tools shop), built by a shady crafter in a defensible alley behind the tech store. While he works, rival gangs attack in waves the player defends against, scaled to the item's tier.
    - Stealing printers from gangs through phone jobs.
    - The Cyber Bench returns as keycard cloning (#24). Stash crates become rare loot from high-end raids and hard heists.
  - Part of #41 (ADR-014).
- **Rationale:** The terminal racks gave no sense of a machine at work. Players couldn't see progress, printers stopped while the player stood beside them, and the Power Cooler was never needed. Physical printers follow the HOOD and DarkRP model the crew wants: you see each printer working, collect from it in person, and risk losing it. Buying with cash first keeps the first version small ("cash is king"), and crafting comes later.
- **Considered Options:**
  - Racks holding 2 / 4 / 6 printers (rejected: an extra item with no gameplay of its own).
  - Crafting from the start (deferred: too much at once).
  - Printing only while the day clock runs (rejected: printers looked broken at the hideout).
  - Collecting straight into the stash (rejected: cash should be at risk until the player stashes it).

---

## ADR-020: Big-Score Interior Layout Template
- **Status:** Proposed
- **Decision:**
  - Every **Big Score** interior (bank, casino-hotel, art gallery, jewelry exchange, armored-car depot, police evidence lockup) follows one layout template, in the spirit of heist games like Payday. The template takes their structure, not their maps; no level copies a real game's layout.
  - **Three zones**, each a Site area with named nodes:
    - **Public:** the lobby, shop floor or casino floor. Anyone can walk in unmasked. It has the counter or display cases.
    - **Staff:** offices, a break room and a **security room** with camera monitors, behind locked or keycard doors.
    - **Secure:** the vault, safe room, strongroom or evidence cage, behind a blast door, keycard or drill point.
  - **At least four entries, matching `docs/MAP_SPEC.md` (side, rear and roof access):** the front door, a **side** door, a separate **rear** or alley service door, and the **roof** (a hatch, skylight or roof door with a stair or ladder down). Add a loading dock, basement or sewer access where the building calls for it. At least one entry favours sneaking in (quiet, out of sight) and one favours going loud (fast, exposed).
  - **Sightlines and cover:** guard posts and cameras watch the doors into the staff and secure zones. The public and staff zones have solid cover (desks, pillars, counters, display cases, vehicles) for a loud shootout. No room is an open box.
  - **Vertical play:** every Big Score has a usable **interior** second level: a mezzanine, balcony, upper floor or basement. The roof entry doesn't count towards this; a single-floor building with a roof hatch fails. It's reachable without a ramp jump.
  - **Carry-out route:** there is a walkable route from the secure zone to a getaway point (an alley parking spot or loading dock where a van can stand), wide enough to carry a heavy bag. It's close enough to be worth running, and long enough that heavy loot matters.
  - **Named nodes** (Site nodes, so gameplay binds to them through Placements, rule 5):
    - **Already on `main`:** `front_entry` and `counter` (as on Quick Stops), `breach` for the secure-zone door and `vault` for the loot (as the heist Placements use).
    - **From the reference bank (preview branch):** `side_entry` (side door), `back_entry` (rear or alley service door), `roof_access` (where the roof route arrives on the roof), `roof_entry` (the hatch or roof door into the building) and `security_office`.
    - **New with this template:** `getaway`, plus `guard_*` and `camera_*` posts.
    - Quick Stops on `main` have only `front_entry`, `back_room`, `counter` and `shakedown`. `back_entry` is a new name for them too: Quick Stops gain it for their back door when they're next touched.
  - **Reference build:** Harbor Credit Bank on the North Exchange preview (#40; [`src/game/data/harborBank.ts` at c36c5c3](https://github.com/Dudeltron14/harbor-heat-86/blob/c36c5c3a161b0a0fc3e37eee47dac86768ccd587/src/game/data/harborBank.ts), not on `main` yet): public lobby with teller stations, a separate security corridor to the vault, a west side door and rear service door, an east service stair to the roof, and a roof hatch down into security. It has `front_entry`, `counter`, `side_entry`, `back_entry`, `roof_access`, `roof_entry`, `security_office` and `vault`. It still **lacks** `breach`, `getaway`, `guard_*` and `camera_*`; they're added when the bank gets its heist wiring.
  - **Quick Stops** use a reduced version: a public front with a counter, a back room, and front and back doors.
  - **Review:** this checklist is an **addition** to the Rule 7 blind A/B review, not a replacement. The reviewer compares captures under randomized labels as usual: for a change to an existing building, before against after; for a new building with no "before", the new building against the reference bank from matching views. It is asked about the points above: the zones, the entries, cover, the interior second level and the carry-out route (front approach, each entry, the main room from the mezzanine, the secure room, the carry-out route).
- **Rationale:** The five remaining Big Scores (#88) are the same kinds of jobs heist games are built around. A shared template keeps them consistent across builders and sessions, gives every job both a quiet and a loud way in, and makes them reviewable against a checklist rather than taste. Building on Sites and Placements keeps heist logic portable to any layout.
- **Considered Options:**
  - Free-form interiors per building (rejected: inconsistent, and hard to review blind).
  - One entry plus a vault (rejected: no choice of approach, which is the core of a heist).

---

## ADR-021: Real-Gravity Driving: Take-Off Comes From the Lip Angle
- **Status:** Proposed
- **Decision:**
  - Vehicles fall at real gravity (9.8 m/s²). Nitro is removed: Shift does nothing in a car.
  - A grounded car rides its surface. At a lip, a crest or a deck edge, the suspension soaks up the first 5 m/s of upward speed the ground would throw the car with, and half of any excess becomes air. Whether a car flies depends on the lip angle and its speed. A ramp has no extra "launch" boost.
  - Driveable ramps (about 15° or less) keep cars planted at normal speed. A 35° lip catches some air, and big jumps need kickers that curve up to 45–55°.
  - In the air, A/D turns a little and W/S tips the nose. Cars land on their wheels with one bounce of the springs, keep most of their speed, and only a very hard nose-down landing costs health.
  - AI drivers use the same physics.
  - Map design follows the rules in `docs/MAP_SPEC.md` ("Vehicle vertical movement").
- **Rationale:** The driving should feel like GTA V (#132). With heavy gravity and a launch boost, cars felt sucked onto ramps and every ramp could fling them. Real gravity gives hang time, and tying take-off to the lip angle keeps garage ramps and hills drivable while jumps come from purpose-built kickers. Noah tuned the rule by driving it (#135).
- **Considered Options:**
  - Real gravity with the old ramps' launch boost, kept so cars still reached the old landing zones (rejected: low, flat arcs that blind review rated worse than the old jumps).
  - Real gravity where every ramp launches at its full angle (rejected after driving it: ordinary garage ramps threw cars into the air).
