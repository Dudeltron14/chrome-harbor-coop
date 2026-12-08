# Graph Report - game  (2026-12-07)

## Corpus Check
- Corpus is ~40,111 words - fits in a single context window. You may not need a graph.

## Summary
- 276 nodes · 944 edges · 10 communities (9 shown, 1 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 68 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Declarative Data & Contracts
- Game Entry & Economy Mutations
- Spatial Physics & Validation
- 3D Entity Rigs & Camera
- Deals, Items & Career State
- Procedural 3D City Builder
- Mode Contexts & Eliminator
- Auxiliary Utility Nodes
- Career Persistence & Room Sync
- Road-Graph A* & Bot Driving AI

## God Nodes (most connected - your core abstractions)
1. `mountCorporateGame()` - 50 edges
2. `GameSimulation` - 48 edges
3. `distXZ()` - 22 edges
4. `AgentState` - 21 edges
5. `GameHUD` - 20 edges
6. `GameModeId` - 18 edges
7. `saveCareerToStorage()` - 18 edges
8. `CityConfig` - 17 edges
9. `VehicleState` - 14 edges
10. `SimSnapshot` - 14 edges

## Surprising Connections (you probably didn't know these)
- `SurfaceHit` --references--> `Vec3`  [EXTRACTED]
  sim/math.ts → data/types.ts
- `ModeManager` --references--> `CorpId`  [EXTRACTED]
  modes/modeManager.ts → data/types.ts
- `ModeManager` --references--> `GameModeId`  [EXTRACTED]
  modes/modeManager.ts → data/types.ts
- `RoomSyncCallbacks` --references--> `GameModeId`  [EXTRACTED]
  net/roomSync.ts → data/types.ts
- `GameHUD` --references--> `GameModeId`  [EXTRACTED]
  render/hud.ts → data/types.ts

## Import Cycles
- None detected.

## Communities (10 total, 1 thin omitted)

### Community 0 - "Declarative Data & Contracts"
Cohesion: 0.07
Nodes (50): BRIEFCASE_CAPACITY, ITEM_TEMPLATES, ItemTemplate, RACK_CATALOG, UTILITY_TOOL_SHOP, ContractTemplate, DEAL_CONTRACTS, FREIGHT_JOBS (+42 more)

### Community 1 - "Game Entry & Economy Mutations"
Cohesion: 0.12
Nodes (18): AgentState, mountCorporateGame(), buyFrontBusiness(), buyHideoutRack(), buyUtilityTool(), hireAiFleetTruck(), launderDirtyCash(), saveCareerToStorage() (+10 more)

### Community 2 - "Spatial Physics & Validation"
Cohesion: 0.12
Nodes (28): CITY_CONFIG, CityConfig, PlayerInput, RampDef, SpatialIssue, SpatialValidationReport, stepAgentOnFoot(), buildBridgeBarricadeColliders() (+20 more)

### Community 3 - "3D Entity Rigs & Camera"
Cohesion: 0.14
Nodes (18): CORP_COLORS, DISK_COLOR_HEX, VehicleState, CameraPose, CameraRig, PlayCameraMode, AgentRig, createAgentRig() (+10 more)

### Community 4 - "Deals, Items & Career State"
Cohesion: 0.19
Nodes (23): CareerEconomyState, ItemEntity, checkDealDepositsAndProximity(), handleBrokerPeacefulTrade(), startNextContract(), stepDealScamTimer(), adjustFactionTrust(), advanceWorkDay() (+15 more)

### Community 5 - "Procedural 3D City Builder"
Cohesion: 0.26
Nodes (15): BridgeDef, BuildingDef, HideoutRackState, StreetGantryDef, BridgeVisualHandle, buildCityScene(), BuiltCityScene, createBuildingMesh() (+7 more)

### Community 6 - "Mode Contexts & Eliminator"
Cohesion: 0.22
Nodes (11): EliminatorRole, ModeHUDState, createDealModeContext(), DealModeContext, assignEliminatorRoles(), createEliminatorContext(), EliminatorContext, createFreeRoamContext() (+3 more)

### Community 8 - "Career Persistence & Room Sync"
Cohesion: 0.23
Nodes (3): createInitialCareerState(), loadCareerFromStorage(), RoomSyncAdapter

### Community 9 - "Road-Graph A* & Bot Driving AI"
Cohesion: 0.24
Nodes (10): DealContract, RoadGraphNode, BotDriveCommand, createEmptyPlayerInput(), followRoadGraphToward(), IDLE_CMD, steerToward(), normalizeAngle() (+2 more)

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `GameSimulation` connect `Game Entry & Economy Mutations` to `Declarative Data & Contracts`, `Spatial Physics & Validation`, `3D Entity Rigs & Camera`, `Deals, Items & Career State`, `Career Persistence & Room Sync`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **Are the 37 inferred relationships involving `mountCorporateGame()` (e.g. with `.setAspect()` and `.setVerificationView()`) actually correct?**
  _`mountCorporateGame()` has 37 INFERRED edges - model-reasoned connections that need verification._
- **Should `Declarative Data & Contracts` be split into smaller, more focused modules?**
  _Cohesion score 0.06604324956165984 - nodes in this community are weakly interconnected._
- **Why does `mountCorporateGame()` connect `Game Entry & Economy Mutations` to `Declarative Data & Contracts`, `3D Entity Rigs & Camera`, `Procedural 3D City Builder`, `Auxiliary Utility Nodes`, `Career Persistence & Room Sync`, `Road-Graph A* & Bot Driving AI`?**
  _High betweenness centrality (0.099) - this node is a cross-community bridge._
- **Should `Game Entry & Economy Mutations` be split into smaller, more focused modules?**
  _Cohesion score 0.1243885394828791 - nodes in this community are weakly interconnected._
- **Why does `RoomSyncAdapter` connect `Career Persistence & Room Sync` to `Declarative Data & Contracts`, `Game Entry & Economy Mutations`, `Deals, Items & Career State`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **Should `Spatial Physics & Validation` be split into smaller, more focused modules?**
  _Cohesion score 0.12436974789915967 - nodes in this community are weakly interconnected._