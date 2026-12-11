# Harbor City Map Spec

Proposed for [issue #40](https://github.com/Dudeltron14/harbor-heat-86/issues/40).

## Current-map migration

- Give buildings, lots and authored public spaces such as roadside spawn locations stable Site IDs, districts and tier hints. Add named front, side, back and roof entries, back rooms, counters, loading docks and parking nodes wherever the geometry supports them.
- Bind the fence, heists, front shops, stashes, City Hall recycling and spawns to explicit Site and node IDs in a separate placements file. Inventory other coordinate consumers in simulation, modes and the harness. Preserve existing feature IDs, positions, elevations, headings and behavior during migration.
- Make spatial verification fail on unresolved references, blocked entries or unreachable approaches. Describe each approach by travel mode, connected surfaces and elevations. Give validation and GPS an explicit unreachable result and preserve the current AI fallback. Make the location check fail on hard-coded world locations in simulation, modes and the harness while permitting physics vectors, local offsets and synthetic fixtures.
- Before the new-map cutover, verify that saves still resolve owned fronts by stable ID and that active raids resolve to their Site on the new map. Supply an explicit migration wherever a saved ID or coordinate needs to change.

## Harbor City (the game's map)

Run `npm run dev` and open the base URL. Harbor City, which started as the North Exchange preview, is the game's one map (#176). `createNorthExchange()` builds it on top of the original town in `cityConfig.ts`, which is now only its foundation layer: nothing loads that layer on its own. The game, the headless harness, the scenarios and `verify:spatial` all use `HARBOR_CITY` (`src/game/data/harborCity.ts`).

A new career starts at home, in the sedan at starter bay 1 in the Outskirts. `?bay=<1-8>` picks another bay, and `?room=` and `?ws=` work as before. Careers use the `north-exchange` save, so preview progress carries over. Old-town careers aren't loaded.

Start at the Exchange Garage apron. Take the ramp to the garage deck, cross the connector to Harbor Lookout and descend to Exchange Cross Street. The stunt ramp drops into a lower recovery lane. Sunrise Diner, Flip Side Records and Rewind Video each have street and stockroom doors. Press `M` to expand the corner GPS.

Take Exchange Link west to Alder Point. Turn north onto Alder Court to reach the turnaround. On foot, look for Wren Passage and the west footway. The loading lane behind Exchange Link has two aprons.

For Tideline Boardwalk, follow Waterfront Boulevard west past Neon Pier. The parking ramp leads across the service bridge to the motor hotel roof. The back-lane ramp descends to the service lane, and the shorter stunt drop leads into the recovery yard.

For Old Town, follow North Ring Street west and turn south onto Casting Street. The Foundry Garage ramp runs west across the walkover to the foundry roof. The southern ramp returns to Foundry Street. The separate north drop lands in the lower yard. Follow Yard Lane east to get back to Casting Street.

The expanded preview spans 1.6 ? 1.2 km including sea. For Lighthouse Island, take East Coast Road from the east side of North Exchange and follow the causeway. From Waterfront Boulevard, continue east into the container yard for the crane catwalk and buyer berth. The public airstrip is off the Outskirts Highway. Its hangars and the three island hideout areas are shells. Aircraft access and ownership are future work.

The South Marsh dirt track starts at two signed turnoffs on County Airstrip Road, east of the Outskirts. The western entrance runs south around the pools and rises toward the eastern turnoff near the public airstrip. Both ends return to the highway. The GPS shows the dirt legs in tan.

The preview has eight drive-in starter bays along the Outskirts Highway. Add `&bay=1` through `&bay=8` to the preview URL to start at a selected garage. Its interior, racks, stash, recovery point and **Your Hideout** pin follow the selected bay. This is a local playtest selector and reuses the preview career. Persistent crew assignments and shared save handling remain separate.

Foundry Pawn, Shift Change Cafe, and Iron Gate Market have a street entrance, counter, stockroom, and rear door on Foundry Street. The pawn counter is a Site for the later cash-out system.

The expanded GPS zooms under the mouse pointer when you scroll. The toolbar buttons zoom around the center of the current view.

The cash-out layout reserves van parking at Foundry Street, the Telegraph block in North Exchange, and Tideline. The port berth has Site nodes for a guard post, a searchlight mount, and an open-water patrol lane. The van schedule and dockside buyer gameplay are separate.

Harbor Credit Bank has a public lobby and teller counter, a security corridor and vault, and west-side and rear service doors. The exterior service stair on the east side reaches the roof. Use the marked maintenance hatch and alternate between its landings to enter the security corridor. Use the west or rear door to leave the bank from there. The existing drill interaction and vault reward are in use.

Press `M` to open or close the expanded GPS at any driving speed.

## World layout

Target roughly 1 × 0.75 km of land within a roughly 1.6 × 1.2 km world including sea. Share one terrain heightfield across rendering, physics and spatial validation. Keep downtown, boardwalk and docks flat and shape the residential hills, marsh channels and coastal cliffs.

Define how physics distinguishes terrain support, raised structures and water. Replace the fixed canal-shore recovery with a rule that returns players and vehicles to a verified safe point on the landmass they departed. Test recovery at the canal, coast and island shores, including a bridge over water.

| Area | Authored features |
| --- | --- |
| Downtown financial core | Harbor bank, jewelry exchange and a garage-to-rooftop route. |
| Boardwalk and resort waterfront | Casino-hotel, art gallery and a garage-to-rooftop route. |
| Docks and container port | Armored-car depot, freighter buyer berth with space for guards, and a crane/container route. |
| Old town and residential hills | Police evidence lockup, pawn shop and a garage-to-rooftop route. |
| Marsh and coastal highway | Dirt escape track, public airstrip and buyable private hangar lots. |
| Offshore | Causeway to lighthouse island and its landing strip, smugglers' cay with dirt strip and dock, and a rocky island with a tight landing strip. Each island gets a hideout area. |

Connect the city with three lockdown bridges and the secret canal stunt jump. Distribute about 16 quick stops across the districts, including convenience stores, gas stations, ATMs, diners, liquor stores, pawn, video rental and record shops. Quick stops get front and back doors, a counter and back room. Big scores get full interiors with side, rear and roof access and a locked or hidden room. Filler buildings get exterior shells.

Put eight individual starter garages on one row. Provide three to four neighbouring upgrade units at each of the motel annex, marsh boathouse, salvage shed, rooftop loft and three islands. Include gates, chokepoints, cover and rooftop overwatch. Reserve parking for the roaming fence van, room around the freighter berth for patrol boats and searchlights, and airstrip access for future off-map flights. Radar coverage, pop-up hotspots, off-map flight, raid behavior and fence behavior are outside this issue's implementation scope.

Author districts, road graphs, blocks and landmarks by hand. Generate meshes, colliders, Sites and validator input deterministically from parameterized building archetypes and authored lots. Give each elevated network a distinct destination and every jump a drop-down recovery.

## Vehicle vertical movement

Cars follow real gravity (9.8 m/s², ADR-021). A grounded car rides its surface. Where the surface turns away under it at a ramp's lip, a crest or a deck edge, the car's springs soak up the first 5 m/s of upward speed. Only half of any excess becomes air. Design every slope, crest and jump against this rule:

- **Driveable ramps** (garage, deck, terrace and return ramps): keep them at about 15° or less, so a car stays planted over the top at normal speed and only hops at high speed. Make each ramp's top meet its deck or roof flush, with no step.
- **Hills and road crests** follow the same rule. A gentle crest keeps cars down, and a sharp break-over at speed throws them a little. Shape terrain crests on purpose where a hop is wanted.
- **Stunt jumps** are free-standing kickers that curve up into a steep lip (#168). The lip angle decides the jump: 35° catches some air, and 45–55° makes the big jumps. Each jump has a real gap, a named landing target and a minimum clearing speed. A car below that speed falls into a drop-down recovery.
- **Landings:** cars land on their wheels, bounce once on the springs and keep most of their speed. Size each landing zone for the arc at full throttle with no nitro.

Coupe time in the air and rise above the lip, by lip angle and speed:

| Lip angle | 54 km/h | 90 km/h | 122 km/h |
| --- | --- | --- | --- |
| 14° (garage ramp) | stays planted | 0.2 s, +0.1 m | 0.4 s, +0.2 m |
| 35° | 1.6 s, +0.8 m | 2.1 s, +2.3 m | 2.4 s, +4.4 m |
| 45° | 2.2 s, +2.3 m | 2.8 s, +6.0 m | 3.5 s, +10.7 m |
| 55° | 3.1 s, +5.9 m | 4.0 s, +14.3 m | 5.0 s, +24.4 m |

Check a jump with the scenario in `test:scenarios` and the `npm run record -- jumps` recording. The table above is measured from a 1 m run-up at the stated speed with a light throttle.

## Navigation and acceptance

The corner GPS shipped on the current map (#66), replacing the folded-paper Scouting Map and the waypoint beam under ADR-011. Extend it with the new map's authored data and road graph for waypoint pinning and route drawing. Carry over Clutch Up's legible road hierarchy and zoom-dependent detail. Keep the compass, skyline gantries and neon landmarks.

Before each PR, pass typecheck, build, all gameplay scenarios and spatial validation with zero errors. Cover terrain contact, entry reachability, neighbouring hideouts, crossings, runway and landing-strip clearance, and jump recovery. For final review, have a builder and a separate blind critic inspect each district, landmark, island and vertical route from approach/chase, side profile, low ground-contact and elevated overview. Iterate to the issue's 95% handcrafted-quality target.
