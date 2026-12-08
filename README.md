# Chrome Harbor Co-op

A low-poly **Cyberpunk Port Town** co-op sandbox built for a small community of **<8 friends** (2–3 online at once), powered by Three.js + TypeScript + Vite.

> **Internal Motto: *"Play Your Way"***
> Raise exotic aquaculture fish, breed indoor hydroponic genetics, purify cyber-stims, fly an arcade smuggler plane to offshore barges, run a shady cyberpunk trading card & appraisal shop, haul legit neon freight, or pull off armed bank heists and bridge escapes — with zero FOMO and zero forced dependencies.

---

## Quick Start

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

We are currently at **v0.1.0 (Pre-Pivot Playable Baseline)** and transitioning into **Milestone 1** of our 3-Milestone Roadmap:

- **Currently playable in `main`:** Two-Zone Bay Map (Outskirts Garage Bays, Harbor Canal, 3 Exit Bridges w/ Green/Red Status Gantries, Secret Canal Stunt Crossing, Multi-Level Parking Garage → Scaffolding Bridge → Rooftop Sky-Ramp), 5 vehicle classes, walkable interiors, sightline-first navigation (`[M]` Scouting Map + Top Compass Bar), Burner Phone (`[P]`), Hideout Terminal (`[U]`), Motor Town freight/trash/taxi jobs, and local room sync.
- **Next up (Milestone 1):** Strip legacy Sub Rosa corporate lore/modes, re-theme into **Chrome Harbor**, expand to **8 personal Garage Bays**, add **Schedule I** loops (Burner-Deck orders, alley dead-drops, nighttime curfew bonus, front business laundering, NPC runners/techs), and add **Cartel Pilots Wanted** arcade smuggler aircraft + cargo weight physics.

---

## Documentation for Friends & AI Agents

If you (or your AI coding agent) are jumping in to contribute, start here:

1. **[AGENTS.md](./AGENTS.md)** — Mandatory agent handbook, hard rules, and codebase map.
2. **[docs/DESIGN_DECISIONS.md](./docs/DESIGN_DECISIONS.md)** — Every locked design decision (ADR-001 to ADR-010) and the exact Legacy Cut List.
3. **[docs/ROADMAP.md](./docs/ROADMAP.md)** — The 3 Playable Milestones with task checklists.
4. **[CONTRIBUTING.md](./CONTRIBUTING.md)** — Branching & Pull Request workflow (`main` requires PRs + passing CI).
5. **[GAME_DOC.md](./GAME_DOC.md)** — Reference guide for the v0.1 playable prototype.

---

## Core Controls (v0.1 Prototype)

| Key / Input | Action |
|---|---|
| `W A S D` | Move on foot / Drive |
| `Mouse` | Look / Aim (click canvas for pointer lock on foot) |
| `E` | Enter/Exit vehicle, interact, pick up/drop crates |
| `F` | Load/Unload vehicle trunk |
| `M` | Hold or toggle folded-paper Scouting Map (no corner minimap!) |
| `P` | Open Burner-Deck Phone (jobs, orders, cab, deliveries) |
| `U` | Open Hideout Terminal (inside Outskirts bays) |
| `C` | Cycle camera (Chase / Driver / FPS Interior) |
| `Shift` | Sprint / Boost |
| `Space` | Jump / Handbrake |
