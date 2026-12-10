# Ambient Traffic: GTA-Style Cars on Generated Lanes

- **Issue:** #165
- **Status:** Design, waiting for Noah's approval before the plan
- **Date:** 2026-12-10
- **Companion:** pedestrians (#162, `2026-12-10-pedestrian-pathfinding-design.md`). The two share one navigation bake, one multiplayer model and the crosswalks.

## Intent

Harbor City's streets should feel alive the way GTA's do. Ordinary cars:
- keep to their lane, turn at junctions and queue behind each other;
- stop for people on crosswalks;
- react sensibly when the player barges through: brake, honk, swerve, then drive on.

Together with the pedestrians, this makes the city feel inhabited instead of a set the player drives through.

## Goals

1. **Lane discipline.** Cars drive on the right, in lanes, take proper turn paths through junctions, and never drive down the middle of the road.
2. **Junctions and crosswalks.** Cars take turns at junctions, yield to pedestrians on crosswalks, and wait for people already crossing.
3. **Following and queuing.** They keep a safe gap, slow behind slower cars, and queue at junctions and closed bridges.
4. **Basic reactions:**
   - brake for the player and other obstacles;
   - honk when blocked for a few seconds;
   - swerve around a crash or a stopped car when the next lane is free;
   - after being hit, stop briefly, then drive on.
5. **Real physics near players.** Near any player, a traffic car is a real vehicle on the same physics as the player's, steered along its lane. Crashes, pushes and ramming feel real.
6. **No pop-in.** The fleet is persistent. Far from every player, cars glide cheaply along lanes, and the handover to physics is invisible.
7. **Built for multiplayer.** The host runs all traffic, and other players receive positions.
8. **Generated from the map,** baked with the pedestrian navigation and checked in CI.

## Non-goals (later)

- **Taking traffic cars (carjacking).** It's later, as its own feature, with rules for heat, keeping a car, and protecting the vehicle economy.
- Chases, road rage, drivers getting out, and fleeing gunfire. These go with the later "reactions" work, alongside pedestrians.
- Traffic lights. Junctions use take-your-turn rules for now.
- Parked cars along kerbs. They're a later dressing pass.
- Traffic in the outskirts' dirt tracks, the airstrip or the islands, unless their roads are ordinary roads.
- Damage persistence and wrecks being towed. A wrecked traffic car is retired once out of every player's view.

## Anti-goals (failing even if it technically works)

- **Pop-in.** A car appearing or vanishing where a player can see.
- **Gridlock.** A jammed junction that never clears, or a queue that spreads across the map.
- **Rails.** Cars that visibly glide, snap or teleport, above all when the player touches one.
- **Crossing the centre line,** except to swerve around a blockage when it's clear.
- **Running people over on crosswalks.**
- **A host frame-rate cost players notice.**
- **Starving the player's vehicles of physics time.** Traffic physics runs in the same 60 Hz step and must stay inside a budget.

## Map requirement (adds to the pedestrian one on #40)

The map isn't complete until the bake can produce traffic lanes:
- Every road has a width and an orientation, and connects at junctions. Roads already have both.
- Odd cases are marked in map data:
  - one-way roads;
  - junctions where some turns are forbidden;
  - roads traffic must not use, such as service lanes, ramps, stunt routes and private yards.
- The bake passes with no lane errors: every lane leads somewhere, and every junction has turn paths.

## Constraints

- **Roads are rectangles** (`RoadDef`: x, z, width, depth, orientation `ns` or `ew`). The new map adds circles (cul-de-sacs) and dirt surfaces. Junctions are where rectangles overlap. Bridges have their own road-graph nodes.
- **Bridge lockdowns.** Closed bridges (`blockedBridgeIds`) must not be entered. Traffic re-routes, or queues at the gantry if it's already committed.
- **Vehicle physics.** Traffic drives through the same `PlayerInput`-style commands (throttle, steer, brake) that the police bots use, so physics stays the one source of truth near players.
- **Archetypes.** Traffic uses ordinary civilian looks of the existing archetypes: sedan, coupe, van and box truck. It never uses police or the player's crew colours.
- **Sim conventions, Site rule and multiplayer constraints** are the same as for pedestrians.

## Approaches considered

**Lane data:**

| | Option | Trade-off |
|---|---|---|
| **A** | **Generated from roads in the bake, with map overrides (chosen by Noah)** | No authoring, follows the map as it changes. Needs care at odd junctions; the overrides cover those. |
| B | Hand-drawn lanes | Precise, but heavy to author over 1 km of map, and it goes stale when roads move. |
| C | Keep the junction-point road graph, offset right | Cheapest, but turns and lane discipline look rough. Not GTA-like. |

**Driving:**

| | Option | Trade-off |
|---|---|---|
| **A** | **Real physics near players, gliding far away (chosen by Noah)** | Real crashes where it matters, cheap elsewhere. Needs a careful handover. |
| B | Always on rails, physics only once hit | Cheapest, but bumping looks fake until the switch. |
| C | Always real physics | Consistent, but the host pays for cars nobody sees. |

## Design

### 1. Lane bake (added to `npm run bake:nav`)

- **Segments:** each road rectangle between junctions becomes a segment. It gets 1 lane per direction if its width is under about 12 m, otherwise 2. Lanes are about 3.5 m wide, keep right, and the centre line splits the directions. One-way roads (map override) put every lane in one direction.
- **Junctions:** where segments meet, the bake creates **turn paths**: smooth curves from each incoming lane to each allowed outgoing lane.
  - right turns from the right lane;
  - left turns from the left lane;
  - straight from either;
  - no U-turns, except at cul-de-sac circles.

  Forbidden turns come from map overrides.
- **Lane graph:** nodes are lane ends, and edges are lane stretches and turn paths, each with its length and speed limit (a default per road class). The best next turn towards any destination junction is precomputed, the same as for pedestrians.
- **Crosswalk links:** each crosswalk from the pedestrian bake is recorded on the lanes it crosses, with a stop line before it.
- **Bridges:** lanes on bridge roads are tagged with their bridge id, so a lockdown can close them.
- **Errors:** a dead-end lane (except at a cul-de-sac turnaround), a junction with an incoming lane and no way out, or a turn path that leaves the road.
- **Staleness:** the bake is stamped with the map-inputs hash, and CI fails if it's stale (shared with pedestrians).

### 2. The fleet (persistent, two tiers)

- **25 cars live in the city all the time.** That's Noah's starting number, and it's a setting. Each has a stable id, a seeded random generator, an archetype and a civilian colour.
- **Trips:** each car picks a random destination junction, weighted towards busier districts. It follows the precomputed lane graph there, then picks another. Routes vary, and cars don't loop.
- **Far tier:** position is distance along the current lane edge, advanced a few times a second with simple car-following (keep a gap to the car ahead in the same lane) and take-your-turn junctions. There's no physics. It's nearly free.
- **Near tier:** within about 200 m of any player (farther than pedestrians, because cars move fast), the car becomes a real `VehicleState` on vehicle physics, steered by the lane driver (section 3).
  - **Handover to physics:** place the car exactly at its lane position, heading and speed, with no visible jump.
  - **Handover back:** only when out of every player's view and moving normally. A car that's spun out or crashed stays in physics until it has recovered, or is retired out of sight.
- **Introducing and retiring cars:** only out of every player's view, beyond the fog, or around a corner, entering along a lane at speed rather than appearing parked.

### 3. The lane driver (near tier)

- **Following the lane:** a pure-pursuit steer towards a look-ahead point on the lane centre, with speed control towards the lane's limit. Slow before turn paths depending on their curvature.
- **Car-following:** an intelligent-driver-style rule keeps a time gap to the vehicle ahead, whether traffic or the player, and brakes harder as the gap closes.
- **Junctions (take-your-turn):**
  - slow to the stop line;
  - wait if a crossing turn path is occupied or claimed;
  - claim it, then go.

  Claims time out, so nothing can deadlock. Straight-through and right turns go before left turns that cross oncoming lanes.
- **Crosswalks:** stop at the stop line while anyone is on the crosswalk or about to step on. Drive on once it's clear.
- **Bridge lockdown:** a car routes around closed bridges. If it's already committed, it queues at the gantry and re-routes when blocked for a while.

### 4. Basic reactions

| Situation | Reaction |
|---|---|
| Player or obstacle ahead in the lane | Brake (car-following handles it) |
| Blocked for about 3 s | Honk. Repeat with a cooldown, not continuously |
| Blocked for about 6 s and the next lane or oncoming lane is clear | Swerve around it, then return to the lane |
| Hit by the player | Brake, stop briefly, honk, then drive on |
| Wrecked (vehicle disabled) | Stop where it is. Retired once out of every player's view |
| Spun out or off the lane | Drive back to the nearest point on its lane, then continue |

No chases, no fleeing, no drivers getting out (non-goals).

### 5. Gridlock protection

- **Don't block the box:** a car only enters a junction if there's room for it on the other side.
- Claims at junctions time out.
- **Stuck rescue:** a car that has made no progress for a long time, and is out of every player's view, is lifted to a free spot further along its route, or retired and replaced out of view.
- A scenario soaks the fleet for 10 minutes of sim time and asserts no junction stays jammed.

### 6. Multiplayer

- **The host runs the fleet.** Other players receive near-tier cars (id, x, y, z, yaw, speed, steer, a brake/indicator byte) about 10 times a second and smooth between snapshots. Far-tier cars aren't sent.
- **Bandwidth:** about 25 cars × about 16 bytes × 10 Hz, roughly 4 KB/s at worst. With pedestrians, under 10 KB/s.
- **Collisions with a non-host player's car:** the host simulates traffic physics against the latest known positions of every player's car. The exact feel of remote collisions is settled with #25. The state and packet are defined here, and the wiring comes with #25.

### 7. Rendering and sound

- Civilian versions of the existing procedural vehicle meshes, in muted 80s paint colours, and nothing that reads as police or the crew.
- Brake lights, and indicators before turns (cheap, and it reads as GTA traffic).
- Horn and engine sounds from the existing procedural SFX bank, with honks rate-limited.
- Low detail beyond mid-range. Nothing is drawn beyond the fog.

### 8. Tools and tests

- **Debug view:** the bake dump also draws lanes, turn paths, stop lines and claimed junctions.
- **Scenarios:**
  - a car follows its lane on the right and takes a left turn on the turn path, never entering the oncoming lanes;
  - two cars arriving at a junction from crossing roads take turns, and neither waits forever;
  - a car stops at a crosswalk while a pedestrian is crossing, then continues;
  - a car queues behind a stopped car, honks, then swerves around when the oncoming lane is clear;
  - the player rams a traffic car: it stops, then drives on, and the handover stays physics until it's settled;
  - the far tier and near tier hand over without a position jump;
  - a car avoids a locked-down bridge;
  - 25 cars for 10 minutes: no permanent jam, nobody introduced or retired in view, and no car ever on a non-road cell.

## PR plan

1. **The lane bake:** segments, junction turn paths, the lane graph, crosswalk links, errors, the debug dump and bake scenarios. Nothing visible in game.
2. **The lane driver and fleet:** both tiers, car-following, junctions, crosswalk yielding, bridge lockdown and gridlock protection, with scenarios.
3. **Reactions:** brake, honk, swerve and recovery, with scenarios.
4. **Rendering and sound:** civilian looks, brake lights, indicators and horns, with a blind review.
5. **With #25:** syncing.

**Order with pedestrians:** pedestrian PR 1 (crosswalk data plus the bake) comes before traffic PR 1, because traffic builds on that bake and reads its crosswalks.

## Left to the builder

- Lane widths, lane-count thresholds and speed limits per road class.
- The turn-path curve shape (circular arc or Bézier) and its radius rules.
- The driver's constants: look-ahead distance, time gap, braking.
- The tier radius, how often far-tier cars update, and the snapshot rate.

## Calls made while writing (check these)

- Right-hand traffic, as in a US-style 1980s harbour city.
- No parked cars along kerbs yet.
- Wrecked traffic cars stay where they are until out of view, then are retired.
- The near-tier radius is about 200 m, larger than for pedestrians because cars are fast.

## Agreed with Noah

- **Ambient traffic now.** Carjacking later, as its own feature.
- **Basic reactions only:** brake, honk, swerve, recover.
- **Junctions: take turns, with no traffic lights** in the first version.
- **About 25 cars,** persistent, so nothing pops in.
- **Lanes generated from the roads** in the shared nav bake, with map overrides.
- **Real physics near players,** gliding far away.
- Built for multiplayer (host authority), like the pedestrians.
