# Harbor City Map Spec

Proposed for [issue #40](https://github.com/Dudeltron14/harbor-heat-86/issues/40).

## Current-map migration

- Give buildings, lots and authored public spaces such as roadside spawn locations stable Site IDs, districts and tier hints. Add named front, side, back and roof entries, back rooms, counters, loading docks and parking nodes wherever the geometry supports them.
- Bind the fence, heists, front shops, stashes, City Hall recycling and spawns to explicit Site and node IDs in a separate placements file. Inventory other coordinate consumers in simulation, modes and the harness. Preserve existing feature IDs, positions, elevations, headings and behavior during migration.
- Make spatial verification fail on unresolved references, blocked entries or unreachable approaches. Describe each approach by travel mode, connected surfaces and elevations. Give validation and GPS an explicit unreachable result and preserve the current AI fallback. Make the location check fail on hard-coded world locations in simulation, modes and the harness while permitting physics vectors, local offsets and synthetic fixtures.
- Before the new-map cutover, verify that saves still resolve owned fronts by stable ID and that active raids resolve to their Site on the new map. Supply an explicit migration wherever a saved ID or coordinate needs to change.

## First playable district

On the issue #40 branch, the game opens in the North Exchange prototype and starts you at the garage ramp. Use `/?district=legacy` to compare with the original map. The garage ramp leads to the garage deck, the connector on the east side crosses onto the terrace, and the south ramp descends to Exchange Cross Street. The northern stunt ramp drops into the open ground between the garage and the north street. A short landing can exit around the garage to either street.

The prototype also previews the corner GPS. Press `M` to expand it into a full-city overlay. Drag to pan, scroll or use the zoom buttons, click near an intersection to pin a route, and right-click to clear it. Press `M` or `Esc` to return to the corner GPS. Routes account for bridge closures.

The preview world is 1.6 × 1.2 km including sea. It includes residential and outland hill terrain, three offshore landing strips, a road and causeway to lighthouse island, a dock at Smugglers’ Cay, and an outland airstrip with adjacent hangar shells. The island hideouts and hangars are physical sites awaiting their interior layouts and ownership hooks.

The container port preview extends Waterfront Boulevard east. The crane catwalk connects two yard ramps above the container stacks. The east apron includes the proposed freighter buyer Site.

North Exchange now has three quick-stop shells you can walk through. Sunrise Diner, Flip Side Records, and Rewind Video have street-facing doors, counters, stockrooms, and rear exits. The rooftop is marked as Harbor Lookout, with seating and a guarded outer edge next to the through-route.

Alder Point is the northwest residential neighborhood. Take Exchange Link west from North Exchange, then turn north onto Alder Court for the cul-de-sac. Linden Street, Myrtle Lane, and Wren Avenue create a through-route around the housing blocks. Wren Passage and the west footway cut between yards through open gates. Driveways, parked cars, porch lights, and trees line the residential streets. Street lights sit outside the finished road shapes, including the turnaround.

Exchange Link has a row of storefront shells backed by a loading lane with two aprons. The lane connects the Alder Point approach and North Exchange without using the storefront street.

Keep lamp poles clear of the loading aprons and residential driveways as well as the road pavement. The loading lane has separate space for staged pallets and waste bins outside the truck maneuvering areas.

Tideline Boardwalk is west of Neon Pier. The parking ramp climbs to a deck and service bridge onto the motor hotel roof. The rooftop terrace has shaded seating overlooking the harbor, and the north ramp descends to the hotel service lane on foot or by car. A separate drop ramp leads into the marked garage recovery yard, where a short jump can recover to the same lane.

Prototype a few connected downtown blocks. Use Clutch Up's 64-unit blocks, 20-unit streets, and 4-unit sidewalks as the starting dimensions. Drive a coupe and box truck through turns and loading approaches, then walk the storefronts and alleys. Use those trips to tune dimensions before authoring the rest of town.

Include a complete route from a drive-up garage across a connector to a rooftop. Make the approach readable from the street and give players a reason to go up, such as a view over the harbor or a rooftop shortcut. Give the route a pedestrian descent and a lower recovery path. Playtest the route on foot, in the coupe, and after a deliberately short jump. Check whether a player can find the way up, understand where it leads, and get back to the street.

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

## Navigation and acceptance

Ship the corner GPS with the new map. Use the authored map data and road graph for waypoint pinning and route drawing. Carry over Clutch Up's legible road hierarchy and zoom-dependent detail. Keep the compass, skyline gantries and neon landmarks. Retire the folded-paper Scouting Map and waypoint beam in the same PR under ADR-011.

Before each PR, pass typecheck, build, all gameplay scenarios and spatial validation with zero errors. Cover terrain contact, entry reachability, neighbouring hideouts, crossings, runway and landing-strip clearance, and jump recovery. For final review, have a builder and a separate blind critic inspect each district, landmark, island and vertical route from approach/chase, side profile, low ground-contact and elevated overview. Iterate to the issue's 95% handcrafted-quality target.
