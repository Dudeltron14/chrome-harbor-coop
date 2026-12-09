import type { CityConfig, RoadGraphNode, Vec3 } from '../data/types';

/**
 * Lightweight A* pathfinder on the city's road intersection graph.
 * Powers street-following Police Cruisers and Autonomous Motor Town AI Freight Vans.
 */
export function findNearestRoadNode(city: CityConfig, pos: Vec3): RoadGraphNode {
  let best = city.roadGraph[0];
  let bestD = Infinity;
  for (const n of city.roadGraph) {
    const d = Math.hypot(n.x - pos.x, n.z - pos.z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

export function findRoadPath(
  city: CityConfig,
  startPos: Vec3,
  goalPos: Vec3,
  avoidBridgeIds: string[] = []
): RoadGraphNode[] {
  return findConnectedRoadPath(city, startPos, goalPos, avoidBridgeIds) ?? [findNearestRoadNode(city, goalPos)];
}

export function findConnectedRoadPath(
  city: CityConfig,
  startPos: Vec3,
  goalPos: Vec3,
  avoidBridgeIds: string[] = []
): RoadGraphNode[] | undefined {
  if (city.roadGraph.length === 0) return undefined;
  const nodeMap = new Map<string, RoadGraphNode>(city.roadGraph.map((n) => [n.id, n]));
  const start = findNearestRoadNode(city, startPos);
  const goal = findNearestRoadNode(city, goalPos);
  if (start.id === goal.id) return [goal];

  const open = new Set<string>([start.id]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[start.id, 0]]);
  const fScore = new Map<string, number>([[start.id, Math.hypot(goal.x - start.x, goal.z - start.z)]]);

  while (open.size > 0) {
    let currentId = '';
    let bestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        currentId = id;
      }
    }

    if (currentId === goal.id) {
      const path: RoadGraphNode[] = [];
      let cur: string | undefined = currentId;
      while (cur) {
        const node = nodeMap.get(cur);
        if (node) path.unshift(node);
        cur = cameFrom.get(cur);
      }
      return path;
    }

    open.delete(currentId);
    const current = nodeMap.get(currentId);
    if (!current) continue;

    for (const nId of current.neighbors) {
      const nb = nodeMap.get(nId);
      if (!nb) continue;
      if (nb.bridgeId && avoidBridgeIds.includes(nb.bridgeId)) continue;

      const stepCost = Math.hypot(nb.x - current.x, nb.z - current.z);
      const tentativeG = (gScore.get(currentId) ?? Infinity) + stepCost;
      if (tentativeG < (gScore.get(nId) ?? Infinity)) {
        cameFrom.set(nId, currentId);
        gScore.set(nId, tentativeG);
        fScore.set(nId, tentativeG + Math.hypot(goal.x - nb.x, goal.z - nb.z));
        open.add(nId);
      }
    }
  }

  return undefined;
}
