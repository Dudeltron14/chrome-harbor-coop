# GOLDMEN METRO BAY — v0.1 Pre-Pivot Prototype Guide

> **Notice for Co-Developers & AI Agents:** This document describes the **v0.1 playable prototype** currently running in `main`. The project has officially pivoted to **Chrome Harbor Co-op** (a <8-player Cyberpunk Port Town sandbox with all Sub Rosa & MMO features scheduled for removal in Milestone 1).
> See [`AGENTS.md`](./AGENTS.md), [`docs/DESIGN_DECISIONS.md`](./docs/DESIGN_DECISIONS.md), and [`docs/ROADMAP.md`](./docs/ROADMAP.md) for the active direction before making changes.

**Goldmen Metro Bay** is the v0.1 3D low-poly browser driving & crime sandbox prototype:
- **Rob Run:** Two-Zone Bay Map (*Outskirts Safe Territory* ↔ *Harbor Canal* ↔ *5-District Urban Hub*), 3 City Exit Bridges with Heat ≥ 3 roadblocks, Vehicle Classes & Trunk Cargo tradeoffs, Mask/Heat stakes, and Tool-Gated Heists.
- **Sub Rosa:** 1980s Brick Phone brokering, physical openable Briefcases & forged Decoys, Faction Trust & License-Plate Tracking, tactile Sidearms, Deal Alley witness delays, and rooftop vertical routes.
- **HOOD:** Phase-gated 5-Day Corporate Work-Week with Daily Clean-Cash Rent & Syndicate Debt, Tier-1 Street Hustles, 3D Modular Hideout Racks (Money Printers / Disk Cloners / Power Coolers), Buyable Commercial Strip Fronts for cash laundering, and Outskirts Real Estate tiers.
- **Motor Town:** Zero-dollar Community Service Trash Pickup, active Freight Pallet & Executive Taxi contracts (damage-sensitive payouts), and Autonomous AI Company Freight Fleet dispatch (with optional hidden contraband smuggling).

---

## 1. Launching the Game

- **Desktop Shortcut:** Double-click **Goldmen Metro Bay** on your Windows Desktop (runs `launch-goldmen-metro.cmd` → serves the production build in `dist/` on `http://127.0.0.1:4175/` and opens your browser automatically).
- **Development Server:**
  ```bash
  npm run dev
  ```
- **Local Multiplayer Sync:** Open a second browser tab to the same URL (optional query params: `?room=corp-02`, `?ws=ws://host:port`, `?debug=1`). Each tab is automatically assigned its own Outskirts Garage Bay (`Bay 1–4`) with deterministic Host-Authority election.

---

## 2. Controls Reference

| Key | Driving (In Vehicle) | On Foot / Inside Hero Interiors |
| --- | --- | --- |
| `W / S` or `↑ / ↓` | Throttle / Brake & Reverse | Walk Forward / Backward |
| `A / D` or `← / →` | Steer Left / Right | Strafe Left / Right (or turn if mouse unlocked) |
| **Mouse** | — | Click viewport for Mouse-Look (over-the-shoulder outdoors, automatic **First-Person** inside the 5 Hero Interiors) |
| `Space` | Handbrake Drift (recharges Boost faster) | Fire 9mm Executive Pistol (or Left-Click) |
| `Shift` | Turbo Boost | Sprint |
| `Q / Z` | Sequential Gear Up / Down (auto-assisted) | — |
| `F` | Exit Vehicle | Enter Nearest Unlocked Vehicle |
| `E` | Deliver Stolen Car at Chop Shop / Respray at Auto Bay / Bank at Corp Vault | Pick Up Item / Scoop Litter / Open & Load Rear Trunk / Start Heist / Collect Hideout Racks / Dump Trash at Recycling |
| `I` | — | Physically Open / Close & Inspect Briefcase contents |
| `B` | Pack / Unpack Briefcase | Pack / Unpack Compact Items into Briefcase (capacity 3) |
| `G` | Drop Active Item | Toss Active Item Forward (works for floor-drop broker trades) |
| `T` | — | Hand Off / Trade with Broker (on foot) / Tackle in Eliminator |
| `X` | Toggle Ski Mask | Toggle Ski Mask (hides Faction Trust on unscheduled heists; flags Police inside City) |
| `1 / 2 / 3` | Switch Active Hand Slot | Switch Active Hand Slot |
| `P` | Open / Close **1980s Brick Phone** | Open / Close **1980s Brick Phone** |
| `M` | Hold for translucent glance-map (no steering loss) / Tap when stopped | Toggle **Folded-Paper Scouting Map** (click to pin callout) |
| `U` | Open **Hideout Terminal** *(Outskirts Settlement only)* | Open **Hideout Terminal** *(Outskirts Settlement only)* |
| `K / R` | Lock Keys / Recover Car *(only when Heat = 0)* | — |
| `C / H / V` | Toggle Chase/Driver Cam · Controls Help · 4-Angle Debug Rig | Toggle First-Person · Controls Help · 4-Angle Debug Rig |

---

## 3. World Geography: The Two-Zone Bay Map (`480 m × 360 m`)

There is **no corner GPS minimap**—navigate by skyline landmarks, bold 3D overhead street/bridge gantries, the subtle **Top Compass Bar**, and the **Folded-Paper Scouting Map (`[M]`)**.

### Zone A — Outskirts Settlement & Hideout Territory (`z ∈ [104, 178]`) — *Safe Heat-Clearing Zone*
- **4 Instanced Outskirts Garage Bays (`Bay 1–4`):** Bay 1 is **Walkable Hero Interior #1** with an 8.5 m drive-in door, 3D Modular Rack pads, and Stash Terminal. Your Day Clock automatically **pauses** in Outskirts and criminal Heat cools down every 4.5 s.
- **Rustvale Chop & Salvage (West):** Drive stolen city burner cars across any Exit Bridge here and press `[E]` for `+$2,400 Clean` Salvage Papers + `+$1,600 Dirty Cash`.
- **Community Service Recycling (North-West):** Press `[E]` for a free Garbage Bag, scoop city litter bags (`1–5` per bag), and return here for `$600/bag` Clean Cash and `-1 Heat`.
- **Bayline Freight Dispatch HQ (East):** Starting hub for Freight Box Truck runs and Autonomous AI Fleet Vans.

### Harbor Canal (`z ∈ [72, 104]`) & Water Crossings
- **3 City Exit Bridges** (*West Harbor Bridge*, *Central Causeway Bridge*, *East Industrial Bridge*): Each features a **14 m skyline Status Light Gantry** visible from 250 m+ away (**GREEN** = Open, **FLASHING RED** = Roadblocked at Heat ≥ 3 with physical barricades).
- **Secret Canal Stunt Crossing (East Waterfront, `x = 62`):** A 32 m harbor jump with green launch stripes. Fast **Getaway Coupes** (and boosted Sedans) clear the canal directly into Outskirts; heavy **Armored Cargo Vans** splash short and recover back to the City shore.

### Zone B — 5 Named Urban Districts (`z ∈ [-178, 72]`)
1. **Corporate Towers (NW):** *Goldmen Financial Tower* + *Goldmen Vault Drop*, *Goldmen Mezzanine Annex* (reachable via Plaza Stunt Ramp, holds Emerald Disk), and **Clearing House Bank** *(Hero Interior #2 — Tier-3 Timed Vault Drill)*.
2. **Monsota & Garage Row (NE):** *Multi-Level Parking Garage* (2 climbing drive ramps) → **Yellow Scaffolding Service Bridge** (`y = 8.0 m`) → *Monsota Rooftop Annex* (Black-Market Gold Disk Stash) → **Rooftop Sky-Ramp** launching across Midtown Cross St onto *OXS Sky-Landing Terrace*, plus *Monsota Corporate Tower*.
3. **Commercial Strip & Deal Alleys (SW):** 3 Buyable Commercial Fronts (**Spin-Cycle Laundromat** *[Hero Interior #5]*, *Apex Pawn & Tech*, *Quick-Spray Auto Bay*), *Deal Alley* & **Mercantile Deal Room** *(Hero Interior #3)*, Tier-1 Breachable Apartments & Shop Extortion nodes, and *Metro Police Precinct*.
4. **Industrial & Lab Yard (SE):** *OXS Systems Spire* + *OXS Landing Terrace*, **SynChem Research Lab** *(Hero Interior #4 — Tier-2 Keycard + Jammer Vault)*, and *East Freight Logistics Depot*.
5. **Waterfront Docks (South Shore):** *Waterfront Cargo Apron*, *Pier 4 Deal Table*, *Harbor Ferry Taxi Stand*, shipping containers, and the *Secret Canal Stunt Crossing*.

---

## 4. Core Gameplay Loops & How to Play

### A. 5-Day Work-Week, Clean vs. Dirty Cash & Syndicate Debt
- Each work-day (`Day 1–5`) carries escalating **Daily Rent** (`$3,000 → $18,000`), payable **only in Clean Cash**.
- **Clean Cash** comes from Community Service Trash, Motor Town Freight & Taxi runs, Autonomous AI Fleet deliveries, Chop-Shop Salvage Papers, Corporate Contract bonuses, and Laundering Dirty Cash.
- **Dirty Cash** (`3–5×` higher yield from Heists, Extortion, and Hideout Money Printers) buys black-market tools, pistols, decoy cases, and Hideout Racks, or washes into Clean Cash via Brick Phone Syndicate Wash (**50%**) or owned Commercial Strip Fronts (**82–90%**).
- **Syndicate Debt:** Falling short on Clean Rent never hard-locks your save—shortfalls add `1.25×` to **Syndicate Debt**, which garnishes **25%** of future corporate contract bonuses, compounds **+15%/day**, and erodes Syndicate Trust (`-10/day`) until paid off via `[U]` or `[P]`.

### B. Vehicles, Hinged Trunks & Compact vs. Heavy Bulk Cargo
| Archetype | Speed / Boost | Armor | Trunk Slots | Bulk Cargo? | Special Role |
| --- | --- | --- | --- | --- | --- |
| **Getaway Coupe** | 34.5 / 40.5 m/s | 85 HP | 1 | Compact Only | Clears 32 m Secret Canal Stunt Crossing |
| **Corp Executive Sedan** | 29.0 / 34.5 m/s | 110 HP | 3 | Compact Only | Balanced deals, Executive Taxi, weaves to open bridge |
| **Armored Cargo Van** | 22.5 / 25.5 m/s | 175 HP | 6 | **Yes (BULK)** | Hauls Bank Vault Duffels & Freight Pallets; buyable **Armored Ram Bumper ($2,500C)** smashes 1 Bridge Barricade |
| **Freight Box Truck** | 20.5 / 23.0 m/s | 210 HP | 8 | **Yes (BULK)** | Heavy Motor Town Freight Pallet hauling |

- **Physical Trunk Cadence:** Step out (`[F]`), walk behind the rear bumper, and press `[E]` to hinge open the trunk and load/unload items. Driving your Van directly into **Hideout Bay 1** auto-unloads extracted Bank Vault Gold Duffels.

### C. Sub Rosa Espionage: Brick Phone, Briefcases, Masks & Plate Tracking
1. Press `[P]` to call the **Syndicate Broker** (standard or haggled price based on Syndicate Trust, or schedule an indoor meet at *Mercantile Deal Room*).
2. Step out on foot (`[F]`) at the Deal Spot **without a ski mask** (wearing a mask causes the broker to abort immediately without taking your item).
3. Press `[I]` to physically open any held or table briefcase and verify visible meshes inside (real cash/disks vs. **Fake Paper Stack** or **Cloned Decoy Disk**).
4. Hand off (`[T]`) or toss (`[G]`) cash/briefcase to close cleanly (+12 Trust), OR pass a **Decoy Briefcase / Cloned Disk** for a **35-second head start** before the buyer's scanner catches the fake, tanks Trust, and sends Corp Hitmen!
5. **License-Plate Tracking:** Wearing a Mask (`[X]`) protects your Faction Trust on unscheduled heists—but parking your *personal owned car* within 28 m flags its plate hot (`HOT PLATE`) and leaks partial Trust unless you respray it at Outskirts / Quick-Spray Auto Bay or drive a stolen street burner.
6. **Sidearms & Witness Delay:** Firing the **9mm Executive Pistol** (12 rounds, `$350` refill at Hideout) inside Deal Alleys or Industrial Yards gives a **15–20 s witness delay** before Police Heat spikes, letting corporate skirmishes breathe.

### D. Tiered Heists, Hideout Racks, Fronts & Raids
- **Utility Belt (`[U]`):** Owned tools (`Mask`, `Lockpick`, `Keycard`, `Jammer`, `Thermal Drill`) live on your Utility Belt without clogging your `[1][2][3]` physical hand slots.
- **4 Heist Nodes** (45 s cooldown each): *West Exchange Apt Breach* (Tier 1, Lockpick), *Apex Strip Shakedown* (Tier 1), *SynChem Lab Vault* (Tier 2, Keycard + Jammer), and *Clearing House Bank Vault* (Tier 3, 12 s Timed Drill → Heavy Bulk Gold Duffel).
- **3D Modular Hideout Racks:** Install **Money Printers** (Dirty Cash) and **Disk Cloners** (Forged Decoy Disks) in Bay 1. Exceeding your Power Cap stalls production in brownout until you install a **Power Cooler** (up to 3) or upgrade Outskirts Real Estate (*Starter Garage → Waterfront Depot → Hillside Estate*).
- **City Front Raids:** At Heat ≥ 3, owned City Fronts can trigger a **Brick Phone Raid Alert**. Drive to the Front and hold within 14 m for **8 seconds** to secure your cash (`+1 Heat`), then escape across an open Exit Bridge.

### E. Heat, Road-Graph A* Police & Secondary Modes
- **Metro Police Cruisers** navigate using A* street-graph pathfinding, activate sirens at Heat ≥ 1, respawn 25 s after neutralization, and barricade **2 of 3 Exit Bridges** at Heat ≥ 3.
- Getting boxed in at low speed inside City Limits for 3.5 s triggers **BUSTED**—carried loot, your active vehicle's trunk, and any personal owned vehicle parked within **24 m** are searched & confiscated (a getaway car hidden >24 m away keeps its trunk stash safe!), and you respawn safely at Outskirts Hideout keeping owned vehicles & Hideout stash.
- **Secondary Modes** (top-left HUD): **Deal Match** (4-min timed corporate session), **Eliminator** (secret Eliminator / Protector / Civilian roles with radar pulses), and **Free Roam** (open stunt & exploration sandbox).

---

## 5. Architecture & Graphify System-Connection Audit

A full structural AST knowledge graph was generated for `src/game/` via `/graphify`:
- **Interactive Visualization:** [`graphify-out/graph.html`](./graphify-out/graph.html)
- **Full Graph Report:** [`graphify-out/GRAPH_REPORT.md`](./graphify-out/GRAPH_REPORT.md)
- **Graph JSON:** [`graphify-out/graph.json`](./graphify-out/graph.json)

### Structural Health & Connection Audit Results
- **276 nodes · 944 edges · 10 labeled communities · 0 import cycles · 0 dangling/missing/self-loop edges.**
- **Clean Architecture Spine (Top God Nodes):**
  1. `mountCorporateGame()` (50 edges) — thin WebGL/DOM composition root in `src/game/index.ts`.
  2. `GameSimulation` (48 edges) — fixed-timestep simulation authority in `src/game/sim/simulation.ts`.
  3. `distXZ()` (22 edges) & `CityConfig` (17 edges) — shared declarative spatial layer.
  4. `GameHUD` (20 edges) — pure snapshot-driven UI in `src/game/render/hud.ts`.
- **Disconnected / Low-Degree Code Check:** Every active gameplay subsystem is wired cleanly with zero broken links. Only two small utility exports (`getVehicleBuyCost()` in `modes/economy.ts` and `computeItemTotalValue()` in `sim/itemSystem.ts`) are currently unused helpers kept available for future shop/valuation UI.

---

## 6. Active Roadmap & Pivot Plan
The active 3-Milestone roadmap for **Chrome Harbor Co-op** is tracked in [`docs/ROADMAP.md`](./docs/ROADMAP.md) and [`docs/DESIGN_DECISIONS.md`](./docs/DESIGN_DECISIONS.md).
