# Pedestrian Pathfinding: Walkable Grid and Free Wandering

- **Issue:** #162 (part 1 of #64)
- **Status:** Design, approved by Noah before the plan
- **Date:** 2026-12-10

## Intent

Noah wants Harbor City filled with people, the way Schedule I fills its town: named characters with routines and personalities who walk the whole city on routes they work out themselves. That is a long road. This first part gives them **legs and a sense of direction**. A pedestrian picks a reachable spot, plans its own way there around buildings, water and props, and steers around other people, the player and cars on the way. Nobody follows a fixed route.

Later parts decide *where* they want to go: schedules, then personality, then reactions. This part only has to make "go there" work everywhere, so those parts can be built on top without touching pathfinding.

## Goals

1. **Navigation that adapts to the map by itself.** It is built from the map data at load, with no hand-authored routes or waypoints. A district Alex adds or rebuilds under #40 is walkable as soon as it exists.
2. **Free wandering.** Each pedestrian repeatedly picks a reachable destination, walks there, lingers briefly, and picks another. The routes are never the same.
3. **Plausible paths.** People keep to sidewalks and footpaths where there are some, cross roads rather than walk down them, go through door gaps, never walk through walls or into water, and take smoothed lines rather than grid zigzags.
4. **Obstacle avoidance.** People don't overlap each other, sidestep the player, and get out of the way of moving cars. Parked cars and fixed props are planned around.
5. **A swappable navigation layer.** All movement goes through a small `NavProvider` interface. The grid is one implementation; a Recast navmesh could replace it later without touching pedestrian behaviour.
6. **Testable headlessly.** There are `test:scenarios` cases for pathing and avoidance, and the grid checks run in CI.

## Non-goals (later parts)

- Schedules (home, work, hangouts by time of day), names, unique looks, personalities, memory and relationships.
- Reactions to the player: fleeing gunfire, panicking at crashes, calling the police, being customers.
- Getting hit and ragdolls. For now cars don't harm pedestrians; pedestrians dodge.
- Multiplayer sync. Police bots aren't synced today either: each game runs its own. Pedestrian sync belongs with #25.
- Stairs, ramps between levels, and rooftop or mezzanine walking. Part 1 covers the ground level and building interiors at ground level.

## Anti-goals (failing even if it technically works)

- **Visible rails.** Pedestrians who all walk the same lines, or turn at the same grid corners, read as "rigid routes", which is what Noah asked to avoid.
- **Stuck or jittering people.** A pedestrian pinned against a wall, vibrating in a doorway, or frozen in a crowd for more than a few seconds is a failure.
- **A frame-rate cost players notice.** Pathfinding must not cause hitches when a dozen pedestrians re-plan at once.
- **A second source of map truth.** Navigation is derived from `CityConfig`. Nobody maintains a separate navigation file that drifts from the map.

## Constraints

- **Map is in flux (#40).** Alex is rebuilding Harbor City and adding Sites and Placements. Navigation must be generated from whatever `CityConfig` the game loads, including North Exchange, and must not assume today's layout.
- **Rule 5, placement by Site ID.** Where pedestrians spawn is decided from map data (sidewalk and footpath cells), not hard-coded coordinates. Specific spawn Sites can come with #40.
- **Sim conventions.** The fixed-timestep (60 Hz) `GameSimulation` owns the state, and rendering only reads it. Headless scenarios drive the sim without a browser.
- **Existing helpers to reuse:**
  - `querySupportSurface(city, x, z, y)` gives height, water and surface id for any point.
  - `buildSolidColliders(city)` gives building boxes, interior hollow walls with door gaps, and pillars.
  - The prop library gives fixed and knockable street props.
- **City size.** The city spans roughly 400 m × 300 m, plus the outskirts. A 0.5 m grid is about half a million cells per layer, and a 1 m grid about 120 k.
- **Browser budget.** Each frame also runs vehicle physics, rendering and prop physics. Navigation must be cheap per frame and spread across frames.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A** | **Walkable grid sampled from the map at load. A* on the grid, smoothed, plus local steering.** | Adapts to any map with no authoring, simple to test headlessly, easy to weight (prefer sidewalks). Paths need smoothing to look natural. Memory grows with city size. |
| B | Sidewalk network graph, like the police road graph | Cheap and tidy, but close to the "rigid routes" Noah wants to avoid, and depends on sidewalk data that only exists in North Exchange so far. |
| C | Recast navmesh (`recast-navigation-js`), the technology under Unity's NavMesh, which Schedule I uses | The best path quality. But it's a WebAssembly dependency, building its input from procedural geometry is fiddly, and it's harder to run in headless tests. |

**Chosen: A, behind the `NavProvider` interface, keeping C open for later.** That's Noah's choice. A survives the map rebuild and fits "explore without rigid routes". The interface is the escape hatch to C if paths don't look natural enough.

## Design

### 1. `NavProvider` (the swappable seam)

```ts
interface NavProvider {
  /** Smoothed list of points from start to goal, or null if unreachable. Budgeted: may resolve over several ticks. */
  requestPath(from: Vec3, to: Vec3, opts?: { maxNodes?: number }): PathRequest;
  /** Nearest walkable point to p within r metres, or null. */
  nearestWalkable(p: Vec3, r: number): Vec3 | null;
  /** Random reachable walkable point within [minR, maxR] of p, biased by surface preference. */
  randomReachablePoint(p: Vec3, minR: number, maxR: number, rand: () => number): Vec3 | null;
  /** Fast check used by steering. */
  isWalkable(x: number, z: number): boolean;
}
```

Pedestrian code only ever talks to `NavProvider`. A `RecastNavProvider` could be dropped in later.

### 2. The walkable grid (`GridNavProvider`)

- **Built once at load** from `CityConfig`, then cached. A rebuilt map means a rebuilt grid. Building must be fast enough to run at startup, or be done in chunks on demand.
- **Each cell** gets:
  - **walkable:** solid ground or a deck at street level, not water, and no solid box between the surface and head height;
  - **surface class:** sidewalk/footpath, road, open ground, or interior, from the surface id and the road and deck definitions;
  - **cost:** cheapest for sidewalk and footpath, then interior and open ground, then road at several times the sidewalk cost. Roads are allowed, so people cross, but avoided along their length.
- **Static props and parked vehicles:** fixed props block cells at build time. Parked and moving vehicles are dynamic and handled by steering (section 4), not baked into the grid.
- **Connectivity regions** are labelled with a flood fill. `randomReachablePoint` only picks cells in the same region as the pedestrian, so nobody tries to reach an island.

### 3. Paths

- **A*** with 8-way moves, on the cost grid, from the start cell to the goal cell.
- **Smoothing:** a line-of-sight string-pull over walkable cells, so paths are straight where possible. Then light randomness when following: each pedestrian has its own small lateral offset, and corners are cut slightly differently. Two people with the same destination don't walk the same line.
- **Budget:** path searches run in a queue with a per-tick node budget, so a burst of requests spreads over ticks. A pedestrian waits idle, or keeps strolling, until its path arrives.
- **Re-plan** when blocked for too long, or when the goal becomes unwalkable.

### 4. Steering and avoidance

- A pedestrian follows its path by aiming at a point a little way ahead along it.
- **Local avoidance:** separation from nearby pedestrians, avoiding the player's body, and predicting moving vehicles' positions over the next second or so. If a car is coming into its space, the pedestrian steps aside, back towards the walkable cell nearest its path, preferring the sidewalk.
- **Never leave walkable space:** a steering result that would enter an unwalkable cell is projected back along the wall.
- **Stuck recovery:** with almost no progress for a few seconds, it nudges sideways and re-plans, then gives up on that destination and picks a new one.
- **Neighbours** are found with a spatial hash, so avoidance doesn't check everyone against everyone.

### 5. Wandering behaviour

- **States:** `idle` (lingering), `planning`, `walking`, `stuck`.
- **Picking a destination:** a random reachable point 20–120 m away, weighted towards sidewalks and footpaths. **Outdoors only in part 1** (*my call*): interiors include hideout bays and Big Score heist sites, and strangers walking into those would be wrong. Wandering neither targets nor routes through interior cells. The grid still supports interiors and door gaps, so schedules can send people into shops later.
- **Linger** a few seconds on arrival, then pick again.
- Walking speed varies per pedestrian, roughly 1.1–1.6 m/s, so a crowd doesn't move in lockstep.
- **A seeded random number generator** per pedestrian, so scenarios are repeatable.

### 6. Population and performance

- A **fixed pool** of pedestrians is simulated near the player(s); far-away ones are despawned and recycled. That's the same idea as the Schedule I performance mod that pauses far, idle NPCs.
- **Spawn** on sidewalk or footpath cells out of the player's view, and despawn when out of view and far away.
- The pool size and radius are settings. A starting guess is 30 within about 150 m, to be tuned with measurements.

### 7. Sim state and rendering

- Pedestrians are entries in sim state (position, velocity, heading, state, and the current path index), stepped in `GameSimulation` at 60 Hz, and exposed in `SimSnapshot`.
- **Rendering** reuses the instanced low-poly walker idea from the old prototype (`buildPedestrians`, commit b2675bd), now driven by sim positions, with a simple walk cycle tied to speed.
- **Collision with the player:** pedestrians are soft (they get pushed and push back gently). They don't block the player hard.

### 8. Tools and tests

- **Debug view:** the harness can dump the grid as an image, with walkable cells, surface classes and regions coloured, plus pedestrians' current paths. It's used to check new districts by eye.
- **Scenarios** in `test:scenarios`:
  - a path between two points goes through a door gap and never through a wall;
  - a path between two sidewalk points prefers the sidewalk over the road;
  - an unreachable point (an island) returns no path, and wandering never picks it;
  - two pedestrians walking head-on pass without overlapping;
  - a pedestrian steps out of an approaching car's way;
  - a pedestrian placed in a corner gets unstuck within N seconds;
  - 30 pedestrians wander for 2 minutes of sim time: none ever stand in an unwalkable cell, and none is stuck for more than a few seconds.
- **`verify:spatial`** gains a check: every spawn sidewalk region is connected to the main city region, or flagged.

## PR plan (one issue, small PRs; ~400 lines each)

1. **#162, this issue:** the design doc, `NavProvider`, the grid build, A* and smoothing, the debug grid dump, and path scenarios. There are no visible pedestrians yet.
2. **Follow-up issue:** pedestrian sim state, wandering, steering and avoidance, plus the population pool, with movement scenarios.
3. **#64:** rendering the pedestrians in the game, with a blind review (rule 7).

## Left to the builder

- The exact cell size: 0.5 m or 1 m. Pick what makes door gaps (about 1.2–2 m) reliably walkable at acceptable memory. *Builder's call*, measured.
- Whether the grid is built whole at load or per chunk on demand. Choose by measured build time.
- The exact cost weights, linger times, speeds and pool size, tuned with the debug view and scenarios.
- The data layout: typed arrays are recommended.

## Calls made while writing (check these)

- Pedestrians stay outdoors in part 1 (see Wandering).
- Pedestrians are soft against the player and don't block them.
- Cars don't hurt pedestrians yet; pedestrians dodge.
- Each game simulates its own pedestrians, like police bots today; syncing waits for #25.
- Rooftops, mezzanines and stairs are out of part 1.

## Agreed with Noah

- No fixed routes: pedestrians pick destinations and plan their own paths.
- Approach A (the walkable grid) now, behind an interface so it can be swapped for Recast (option C) later.
- Schedule I is the inspiration for the eventual characters and routines. This part is pathfinding only.
