# Pedestrian Pathfinding: Sidewalks, Crosswalks and a Living Population

- **Issue:** #162 (part 1 of #64)
- **Status:** Design, waiting for Noah's approval before the plan
- **Date:** 2026-12-10

## Intent

Noah wants Harbor City filled with people, the way Schedule I fills its town: named characters with routines and personalities who walk the whole city on routes they work out themselves.

That is a long road. This first part gives them **legs, manners and a place in the world**:
- A pedestrian picks a destination and plans its own way there.
- It walks on **sidewalks** and crosses roads **only at crosswalks**.
- It steers around other people, the player and cars.
- It exists whether or not anyone is looking, so nobody ever pops in.

Later parts decide *where* they want to go: schedules, then personality, then reactions. This part only has to make "go there" work everywhere, for every player at once, so those parts can be built on top without touching navigation.

## Goals

1. **Sidewalks and crosswalks only. No jaywalking.** Roads can't be walked on except across marked crosswalks. Pedestrians wait at the kerb when a car is coming, then cross.
2. **No fixed routes.** Destinations are picked freely, and each person walks their own line along the sidewalk. The network decides only which blocks and crossings they use.
3. **Navigation comes from the map, baked when the map changes.** It's generated from `CityConfig` and the street layout, with no hand-authored routes, and shipped as a baked navigation file. CI fails if that file doesn't match the current map.
4. **Built for multiplayer.** Every player sees the same people in the same places. One machine (the host) runs them, and the others receive their positions. Pathfinding has to be cheap, because only the host pays for it.
5. **No pop-in.** The population is persistent: people already exist and walk into view. New people are only introduced out of every player's sight.
6. **Obstacle avoidance.** People don't overlap each other, sidestep the player, and get out of the way of cars.
7. **Swappable navigation.** All movement goes through a small `NavProvider` interface. The baked grid is one implementation; a Recast navmesh could replace it later without touching pedestrian behaviour.
8. **Testable headlessly.** There are `test:scenarios` cases for paths, crossings, avoidance and the population. The bake check runs in CI.

## Non-goals (later parts)

- Schedules (home, work, hangouts by time of day), names, unique looks, personalities, memory and relationships. The persistent population in this part is the slot those go into.
- Reactions to the player: fleeing gunfire, panicking at crashes, calling the police, being customers.
- Getting hit and ragdolls. For now cars don't harm pedestrians; pedestrians dodge.
- Traffic lights. Pedestrians look for a gap in traffic. Signals can come later.
- Stairs, ramps between levels, and rooftop or mezzanine walking.
- The network wiring itself. The pedestrian state and packet are designed for host authority now, but sending them between players is hooked up with #25.

## Anti-goals (failing even if it technically works)

- **Jaywalking.** Any pedestrian on a road anywhere but a crosswalk is a bug.
- **Visible rails.** People who all walk the same line, or turn at the same corner points, read as rigid routes.
- **Pop-in.** Someone appearing or vanishing where a player can see.
- **Stuck or jittering people.** Pinned against a wall, vibrating at a kerb, or frozen in a crowd for more than a few seconds.
- **Different worlds for different players.** Two players seeing different pedestrians at the same corner.
- **A frame-rate cost players notice,** above all on the host.
- **A second source of map truth.** The baked file is always generated from the map. Nobody edits it by hand, and CI refuses a stale one.

## Map requirement: the map isn't complete without this

Pedestrians can't exist without walkable data, so **Harbor City is not complete (#40) until:**

1. **Every road has sidewalks.** The street layout already generates them from the roads.
2. **Every junction has crosswalks.** They're generated the same way: wherever a sidewalk run is cut by a crossing road, a crosswalk spans that road between the two run ends. The map data can add or remove crosswalks where the generated ones are wrong (mid-block crossings, a junction with no safe crossing). Crosswalks are painted on the road so players can see them.
3. **Every walkable non-road space is flagged:** plazas, the boardwalk, parks, yards, footpaths and pedestrian passages (Alder Point's passages, for example).
4. **The bake passes:** `npm run bake:nav` produces the navigation file with no errors, and `verify:spatial` reports every sidewalk region as connected to the main city through crosswalks or footpaths. Islands without a bridge or ferry are flagged, not left silently unreachable.

This goes to Alex on #40 as part of the map's done criteria.

## Constraints

- **The map is in flux (#40).** The new map targets about 1 × 0.75 km of land in a 1.6 × 1.2 km world. Navigation must be generated from whatever map is loaded.
- **Rule 5, placement by Site ID.** Spawn doorways and gathering spots come from map data and Sites, never hard-coded coordinates.
- **Sim conventions.** The fixed-timestep (60 Hz) `GameSimulation` owns the state, and rendering only reads it. Headless scenarios drive the sim.
- **Existing pieces to reuse:**
  - `streetLayout.ts`: sidewalk runs (3 m wide, cut at junctions), building entrances and doorways;
  - `querySupportSurface` for height and water;
  - `buildSolidColliders` for buildings and interior walls;
  - the prop library for fixed street props.
- **Multiplayer:** 2–3 players online at once, with the host elected in `roomSync.ts`. Today police bots aren't synced (each game runs its own). Pedestrians must not follow that pattern.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A** | **Walkable grid from the map, with A* and local steering** | Adapts to any map with no authoring, and handles plazas and the boardwalk. Needs smoothing. |
| B | Sidewalk graph only, like the police road graph | Cheap, but can't handle open spaces, and on its own reads as rails. |
| C | Recast navmesh (what Unity, and so Schedule I, uses) | The best paths, but a WebAssembly dependency, fiddly input from procedural geometry, and harder headless tests. |

**Chosen: A, Noah's choice,** behind `NavProvider`, with C open for later. Noah's later requirements (no jaywalking, multiplayer, baking) refine A:
- roads are unwalkable except at crosswalks;
- the grid is baked at build time;
- a small route network baked on top of the grid makes long paths a lookup.

That takes the useful part of B without its rails.

## Design

### 1. `NavProvider` (the swappable seam)

```ts
interface NavProvider {
  /** Smoothed path from start to goal, or null if unreachable. Budgeted: may resolve over several ticks. */
  requestPath(from: Vec3, to: Vec3): PathRequest;
  /** Nearest walkable point to p within r metres, or null. */
  nearestWalkable(p: Vec3, r: number): Vec3 | null;
  /** Random reachable walkable point within [minR, maxR] of p. */
  randomReachablePoint(p: Vec3, minR: number, maxR: number, rand: () => number): Vec3 | null;
  /** Fast check used by steering. */
  isWalkable(x: number, z: number): boolean;
  /** The crosswalk a path segment uses, if any, so behaviour can wait at the kerb. */
  crossingAt(x: number, z: number): CrosswalkId | null;
}
```

### 2. The bake (`npm run bake:nav`)

A build step turns the current map into one compact navigation file shipped with the game:

- **Walkable grid.** Each cell is marked walkable or not, with its class:
  - **sidewalk;**
  - **crosswalk;**
  - **footpath/plaza:** the boardwalk, parks, yards and passages;
  - **interior:** walkable, but not used in part 1.

  Road, water, buildings and fixed props are not walkable.
- **Region labels** come from a flood fill, so unreachable islands are known.
- **Route network:**
  - Nodes are sidewalk corners, crosswalk ends, plaza entrances and doorways.
  - Edges are the walkable stretches between nodes, with their length.
  - The **best next step between every pair of nodes** is precomputed, so a long route is a table lookup, not a search. With a few thousand nodes this is a few MB; if it's larger, store it per district plus a district-to-district layer.
- **Stamped with a hash of the map inputs.** `verify:spatial` (CI) re-hashes the current map and fails if the shipped file is stale, telling you to run `npm run bake:nav`.
- **Bake errors:**
  - a walkable region with no connection to the city;
  - a crosswalk whose ends don't touch sidewalk on both sides;
  - a doorway that isn't reachable.

Baking means:
- nothing is computed at load;
- the host's per-path cost is tiny;
- every player has identical navigation data, which multiplayer needs.

### 3. Paths

- **Long trips:** look up the route network for the chain of nodes. Then walk each stretch on the grid, which handles the width of the sidewalk, smoothing and avoidance.
- **Short trips and plazas:** A* on the grid directly, with a node budget per tick.
- **Smoothing and variety:**
  - a line-of-sight string-pull keeps lines straight;
  - each pedestrian keeps its own preferred lane across the sidewalk's width and walks at its own pace;
  - a "keep right" bias stops oncoming people walking into each other.

  Two people going the same way don't walk the same line.
- **Re-plan** when blocked for too long, or when the destination becomes invalid.

### 4. Crosswalks

- At the kerb, a pedestrian checks the crossing for approaching vehicles (distance and speed, against a time-to-arrive threshold). If it's clear, it crosses at a slightly brisker pace. If not, it waits.
- If a car arrives while someone is already crossing, the pedestrian keeps going and hurries. It never turns back into the road.
- A pedestrian on a crosswalk can't be pushed into a non-crosswalk road cell. Steering is clamped to the crossing.

### 5. Steering and avoidance

- A pedestrian follows its path by aiming at a point a little way ahead along it.
- **Local avoidance:** separation from nearby pedestrians, avoiding the player's body, and keeping clear of predicted vehicle positions over the next second. Neighbours come from a spatial hash.
- **Never leave walkable space:** a steering result that would enter an unwalkable cell is projected back along the edge. That includes road cells, which is what makes "no jaywalking" hold even while dodging.
- **Stuck recovery:** nudge sideways, re-plan, then pick a new destination.

### 6. A persistent, two-tier population (no pop-in)

- **A fixed population lives in the city all the time.** **50 people for now** (Noah's call). The population size is a setting, so it can grow later. Each has a stable id and a seeded random generator; these are the slots names, looks and schedules fill later.
- **Far tier:** away from every player, a person advances along route-network stretches a few times a second. Position is distance along a stretch, with no grid, steering or avoidance, so it's nearly free.
- **Near tier:** within about 150 m of **any** player, they get full grid walking, steering and avoidance at 60 Hz. Switching tiers keeps their exact position and heading, so it's invisible.
- **Rendering by distance:** full figures nearby, simplified low-detail figures further out, and nothing beyond the fog. No one is culled where a player could see them.
- **Introducing or retiring people.** This should be rare with a persistent population, but happens on load or when the population changes. It only happens out of **every** player's view: from a doorway, around a corner, or beyond the fog.
- **Distribution:** start people spread across sidewalk cells weighted towards busy districts, so the first frame already looks lived-in.

### 7. Multiplayer (host authority)

- **The host runs the whole population.** Other players receive a compact snapshot about 10 times a second (id, x, z, heading, speed and a state byte; about 8–10 bytes each). They smooth between snapshots and only animate.
- **Rough bandwidth:** at most 50 people at 10 Hz is about 4–5 KB/s. Far-tier people are sent rarely or not at all, because clients don't draw them.
- **Near-tier means near any player,** so the host simulates full detail around every player, not just itself. That's the main multiplayer cost. Budget for 3 players' worth of near-tier people.
- **Host change:** a new host takes over from the last snapshot. Because the population is persistent and the data is baked, nobody pops.
- The pedestrian state and packet are defined in this work. Sending them is wired up with #25 (multiplayer).

### 8. Sim state and rendering

- Pedestrians are entries in sim state (id, tier, position, velocity, heading, behaviour state, and route and path progress). They're stepped in `GameSimulation` and exposed in `SimSnapshot`.
- **Rendering** reuses the instanced low-poly walker idea from the old prototype (`buildPedestrians`, commit b2675bd), now driven by sim positions, with a walk cycle tied to speed.
- **Against the player:** pedestrians are soft. They get pushed and push back gently, and don't block the player hard.

### 9. Tools and tests

- **Debug view:** the harness dumps the baked grid as an image, coloured by class and region, with crosswalks, route nodes and pedestrians' current paths. It's used to check each new district by eye.
- **Scenarios** in `test:scenarios`:
  - a path between two sidewalk points on opposite sides of a road uses a crosswalk, and never touches another road cell;
  - a pedestrian waits at the kerb while a car approaches the crossing, then crosses once it's clear;
  - an unreachable point returns no path, and wandering never picks it;
  - two pedestrians walking head-on pass without overlapping;
  - a pedestrian dodging a car never steps onto the road outside a crosswalk;
  - the far tier and near tier hand over without a position jump;
  - 50 people over 5 minutes of sim time: none ever on a non-crosswalk road cell, none stuck for more than a few seconds, and nobody introduced or retired inside a player's view;
  - the bake is stale when the map changes, and `verify:spatial` says so.

## PR plan (each under ~400 lines where possible)

1. **#162, this issue:**
   - the design doc;
   - crosswalk generation in the street layout (data only, agreed with Alex);
   - `npm run bake:nav` (grid, regions, route network) and the staleness check;
   - `NavProvider` and grid paths;
   - the debug dump and path scenarios.

   No visible pedestrians yet.
2. **Follow-up issue:** painted crosswalk markings in the scene, with a blind review.
3. **Follow-up issue:** the persistent population, both tiers, wandering, crosswalk behaviour and avoidance, with the multiplayer-ready state and packet, and population scenarios.
4. **#64:** drawing the pedestrians in game (low-detail figures far out), with a blind review.
5. **With #25:** syncing pedestrians between players.

If PR 1 runs over the size limit, crosswalk generation and the bake split into separate PRs.

## Left to the builder

- The cell size: 0.5 m is likely, since sidewalks are 3 m and doorways are about 1.2–2 m. Measure file size and bake time.
- The file format (typed arrays in a binary file is the likely choice), and whether the route table is one table or per district.
- The exact numbers: costs, crossing threshold, speeds, linger times, tier radius, population size and snapshot rate, tuned with the debug view and scenarios.
- The default crosswalk spacing for long blocks (mid-block crossings), if any.

## Calls made while writing (check these)

- Pedestrians stay outdoors in part 1. Interiors include hideout bays and Big Score heist sites. The grid still marks interiors, so schedules can send people into shops later.
- They don't physically block the player; bumping into them gives a soft push.
- Cars don't hurt them yet; they dodge.
- No traffic lights; they wait for a gap.
- Rooftops, mezzanines and stairs are out of part 1.

## Agreed with Noah

- No fixed routes: pedestrians pick destinations and plan their own paths.
- **No jaywalking:** sidewalks, crosswalks and footpaths only.
- Approach A (the walkable grid) behind an interface, so it can be swapped for Recast (option C) later.
- **Navigation is baked** from the map, and the map isn't complete until it has sidewalks, crosswalks and a passing bake.
- **Built for multiplayer** and for **no pop-in.**
- **50 people** to start.
- Schedule I is the inspiration for the eventual characters and routines. This part is navigation and a living population only.
