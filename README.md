# Harbor Heat '86

A low-poly **1980s harbor crime town** co-op sandbox set in Harbor City, built for a small community of **<8 friends** (2–3 online at once), powered by Three.js + TypeScript + Vite.

> **Internal Motto: *"Play Your Way"***
> Raise exotic aquaculture fish, breed indoor hydroponic genetics, purify cyber-stims, fly an arcade smuggler plane to offshore barges, run a shady trading card & appraisal shop, haul legit freight, or pull off armed bank heists and bridge escapes — with zero FOMO and zero forced dependencies.

---

## Play It Now (Windows, One Click)

1. Install [Node.js](https://nodejs.org) (LTS) once.
2. Download this repo (green **Code** button > **Download ZIP**, then unzip) or `git clone` it.
3. Double-click **`launch-harbor-heat.cmd`**.

The first launch installs dependencies (about a minute). Every launch builds the latest code and opens the game in your browser at `http://127.0.0.1:4175/`. Close the launcher window to stop the game. Press **[H]** in game for controls.

On macOS/Linux: `npm install && npx vite build && node launch-server.mjs`.

---

## Quick Start (Developers)

```bash
npm install
npm run dev
```

Open two browser tabs to the local Vite URL to test local multiplayer room sync (`BroadcastChannel`), or pass `?ws=ws://your-relay:port` for online sync.

### Verification Commands (Run Before Opening a PR)

```bash
npm run typecheck       # TypeScript strict check
npm run verify:spatial  # Automated 3D map, ramp, bridge & clearance invariants (must be 0 errors)
npm run build           # Production Vite bundle
```

---

## Project Status

We are in **Milestone 1** of our 3-Milestone Roadmap. The legacy Sub Rosa / MMO code is gone; the game is one unified **Harbor Heat Sandbox**.

- **Playable now:** Two-Zone Bay Map (Outskirts Garage Bays, Harbor Canal, 3 Exit Bridges w/ Green/Red Status Gantries, Secret Canal Stunt Crossing, Multi-Level Parking Garage → Scaffolding Bridge → Rooftop Sky-Ramp), 5 vehicle classes, walkable interiors, `[M]` Scouting Map + Top Compass Bar, Burner Phone (`[P]`), Hideout Terminal (`[U]`), freight/recycling/night-cab jobs, chop shop, 4 tiered heists, hideout racks, Clean/Dirty cash with rent & Loan Shark Debt, the Chrome Alley **Fence** (sell stash crates) and hideout cash drop, police heat & bridge roadblocks, rival street gangs, and local room sync. District, gang, and debt names are placeholders.
- **Next up (Milestone 1):** Corner GPS minimap (ADR-011), expand to **8 personal Garage Bays**, add **Schedule I** loops (Burner-Deck orders, alley dead-drops, nighttime curfew bonus, front business laundering, NPC runners/techs), and add **Cartel Pilots Wanted** arcade smuggler aircraft + cargo weight physics.

---

## Documentation for Friends & AI Agents

If you (or your AI coding agent) are jumping in to contribute, start here:

1. **[AGENTS.md](./AGENTS.md)** — Mandatory agent handbook, hard rules, and codebase map.
2. **[docs/DESIGN_DECISIONS.md](./docs/DESIGN_DECISIONS.md)** — Every locked design decision (ADR-001 to ADR-011) and the Legacy Cut List.
3. **[docs/ROADMAP.md](./docs/ROADMAP.md)** — The 3 Playable Milestones with task checklists.
4. **[CONTRIBUTING.md](./CONTRIBUTING.md)** — Branching & Pull Request workflow (`main` requires PRs + passing CI).

---

## Core Controls

| Key / Input | Action |
|---|---|
| `W A S D` | Move on foot / Drive |
| `Mouse` | Look / Aim (click canvas for pointer lock on foot) |
| `F` | Enter / Exit vehicle |
| `E` | Interact: rear trunk load/unload, pick up, heists, chop shop, recycling, racks, hideout cash drop, fence |
| `G` | Drop / toss held item |
| `M` | Hold or toggle folded-paper Scouting Map (replaced by a corner GPS minimap per ADR-011) |
| `P` | Open Burner-Deck Phone (jobs, orders, cab, deliveries) |
| `U` | Open Hideout Terminal (inside Outskirts bays) |
| `C` | Cycle camera (Chase / Driver / FPS Interior) |
| `Shift` | Sprint / Boost |
| `Space` | Jump / Handbrake |
