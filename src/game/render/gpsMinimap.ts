import { isInsideRoad } from '../data/streetLamps';
import { sampleHeightfield } from '../data/terrain';
import type { CityConfig, RoadGraphNode, Vec3 } from '../data/types';
import { querySupportSurface } from '../sim/math';
import { resolveCityPlacementVec3 } from '../data/sites';
import { querySupportSurface } from '../sim/math';
import { findConnectedRoadPath, findNearestRoadNode } from '../sim/pathfinding';

/**
 * Corner GPS minimap (ADR-011). North-up, centred on the player, with the road route to the pinned waypoint.
 * [M] expands it into a full-city map (pan, zoom, click to pin, right-click to clear).
 *
 * The routing and place-picking helpers below touch no DOM, so headless scenarios can test them.
 */

export type Waypoint = { label: string; x: number; z: number };
export type GpsPlaceKind = 'heist' | 'front' | 'freight' | 'stunt' | 'hideout';
export interface GpsPlace extends Waypoint {
  kind: GpsPlaceKind;
}

/** The road route from `from` to the waypoint, avoiding closed bridges; empty when no connected route exists. */
export function gpsRoute(city: CityConfig, from: Vec3, waypoint: { x: number; z: number }, closedBridgeIds: string[]): RoadGraphNode[] {
  const exit = gpsExit(city, from);
  const start = exit ? city.roadGraph.find((node) => node.id === exit.roadNodeId) : findNearestRoadNode(city, from);
  if (!start) return [];
  const route = findConnectedRoadPath(city, { x: start.x, y: 0, z: start.z }, { x: waypoint.x, y: 0, z: waypoint.z }, closedBridgeIds);
  if (!route) return [];
  const approach = exit?.via.map((point, index): RoadGraphNode => ({
    ...point, id: `${start.id}-approach-${index}`, zone: start.zone, neighbors: [],
  }));
  return approach ? [...approach, ...route] : route;
}

function gpsExit(city: CityConfig, from: Vec3) {
  return city.gpsExits?.[querySupportSurface(city, from.x, from.z, from.y).surfaceId];
}

/**
 * Where the route leaves the road for the destination: the waypoint projected onto the centre line of its
 * nearest road, so the last leg runs along that road instead of cutting across a block.
 */
export function gpsCurbPoint(city: CityConfig, waypoint: { x: number; z: number }): { x: number; z: number } {
  let best = { x: waypoint.x, z: waypoint.z };
  let bestDist = Infinity;
  for (const road of city.roads) {
    const dist = Math.hypot(Math.max(0, Math.abs(waypoint.x - road.x) - road.width / 2), Math.max(0, Math.abs(waypoint.z - road.z) - road.depth / 2));
    if (dist >= bestDist) continue;
    bestDist = dist;
    const clamp = (v: number, c: number, half: number) => Math.max(c - half, Math.min(c + half, v));
    best = road.orientation === 'ew'
      ? { x: clamp(waypoint.x, road.x, road.width / 2), z: road.z }
      : { x: road.x, z: clamp(waypoint.z, road.z, road.depth / 2) };
  }
  return best;
}

/** Named places the full map marks and lets you pin by name (what the old paper map showed). */
export function gpsPlaces(city: CityConfig): GpsPlace[] {
  const places: GpsPlace[] = [
    ...city.heistNodes.map((n) => ({ kind: 'heist' as const, label: n.name, x: n.x, z: n.z })),
    ...city.frontBusinesses.map((f) => ({ kind: 'front' as const, label: f.name, x: f.x, z: f.z })),
    ...city.freightNodes.filter((n) => n.kind !== 'taxi_stand').map((n) => ({ kind: 'freight' as const, label: n.name, x: n.x, z: n.z })),
    ...city.ramps.filter((r) => r.id === 'ramp_canal_stunt').map((r) => ({ kind: 'stunt' as const, label: r.name, x: r.x, z: r.z })),
  ];
  if (city.placements.hideout) {
    const hideout = resolveCityPlacementVec3(city, 'hideout');
    places.push({ kind: 'hideout', label: 'Your Hideout', x: hideout.x, z: hideout.z });
  }
  return places;
}

/** Prefer named places and nearby intersections, then accept a point on the visible roadway. */
export function pickGpsPin(city: CityConfig, places: GpsPlace[], x: number, z: number, placeRadius: number, roadRadius: number): Waypoint | null {
  let best: GpsPlace | null = null;
  let bestDist = placeRadius;
  for (const p of places) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d <= bestDist) {
      best = p;
      bestDist = d;
    }
  }
  if (best) return { label: best.label, x: best.x, z: best.z };
  const node = findNearestRoadNode(city, { x, y: 0, z });
  const nearbyNode = node && Math.hypot(node.x - x, node.z - z) <= roadRadius ? node : undefined;
  const onRoad = city.roads.some((road) => isInsideRoad(road, x, z));
  const onBridge = city.bridges.some((bridge) =>
    Math.abs(x - bridge.x) <= bridge.lengthX / 2 && Math.abs(z - bridge.z) <= bridge.widthZ / 2
  );
  if (!nearbyNode && !onRoad && !onBridge) return null;
  const point = nearbyNode ?? { x, z };
  const district = city.districts.find((d) => point.x >= d.minX && point.x <= d.maxX && point.z >= d.minZ && point.z <= d.maxZ);
  return { label: district ? `GPS PIN · ${district.name}` : 'GPS PIN', x: point.x, z: point.z };
}

/** Moves the map center so a point's screen offset survives a zoom change. */
export function gpsZoomCenter(center: { x: number; z: number }, offset: { x: number; z: number }, oldScale: number, newScale: number) {
  const worldShift = 1 / oldScale - 1 / newScale;
  return { x: center.x + offset.x * worldShift, z: center.z + offset.z * worldShift };
}

type Rect = { left: number; right: number; top: number; bottom: number };
const overlaps = (taken: Rect[], r: Rect) => taken.some((t) => r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top);

const PLACE_STYLE: Record<GpsPlaceKind, { color: string; shape: 'circle' | 'square' | 'diamond' | 'triangle' | 'star' }> = {
  heist: { color: '#f08a3c', shape: 'triangle' },
  front: { color: '#5ec8e5', shape: 'square' },
  freight: { color: '#8fd0a8', shape: 'diamond' },
  stunt: { color: '#ff4f9a', shape: 'star' },
  hideout: { color: '#ffd15b', shape: 'circle' },
};

const CORNER_SIZE = { w: 256, h: 216 };
const FULL_SIZE = { w: 960, h: 620 };

function drawTerrainMask(city: CityConfig): HTMLCanvasElement | undefined {
  const field = city.terrain;
  if (!field) return;
  const mask = document.createElement('canvas');
  mask.width = field.columns - 1;
  mask.height = field.rows - 1;
  const ctx = mask.getContext('2d')!;
  ctx.fillStyle = '#343631';
  for (let row = 0; row < mask.height; row++) {
    const z = field.minZ + (row + 0.5) * field.cellSize;
    for (let column = 0; column < mask.width; column++) {
      const x = field.minX + (column + 0.5) * field.cellSize;
      const ground = sampleHeightfield(field, x, z);
      if (ground && ground.y >= city.waterY) ctx.fillRect(column, row, 1, 1);
    }
  }
  return mask;
}

export class GpsMinimap {
  private readonly terrainMask?: HTMLCanvasElement;
  readonly canvas = document.createElement('canvas');
  private readonly overlay = document.createElement('dialog');
  private readonly context: CanvasRenderingContext2D;
  private readonly places: GpsPlace[];
  private zoom = 1;
  private route: RoadGraphNode[] = [];
  private routeKey = '';
  private centerX = 0;
  private centerZ = 0;
  private scale = 1;
  private panX = 0;
  private panZ = 0;
  private drag?: { id: number; x: number; y: number; panX: number; panZ: number };
  private dragged = false;

  constructor(container: HTMLElement, private readonly city: CityConfig, setWaypoint: (point: Waypoint | null) => void) {
    this.terrainMask = drawTerrainMask(city);
    this.places = gpsPlaces(city);
    const canvas = this.canvas;
    canvas.width = CORNER_SIZE.w;
    canvas.height = CORNER_SIZE.h;
    canvas.className = 'sr-gps';
    Object.assign(canvas.style, {
      position: 'absolute',
      right: '16px',
      bottom: '128px',
      width: 'clamp(112px, 17vw, 230px)',
      height: 'auto',
      border: '1px solid #05020a',
      borderTop: '3px solid #45d6ff',
      boxShadow: '4px 4px 0 rgba(5,2,10,0.6)',
      zIndex: '2',
      cursor: 'crosshair',
    });
    canvas.setAttribute('aria-label', 'GPS map. Click a road or place to route there. Scroll to zoom. Right click to clear.');
    canvas.title = canvas.getAttribute('aria-label')!;
    this.context = canvas.getContext('2d')!;
    container.appendChild(canvas);

    // styled like the HUD's own modals (the .sr-hud palette and .sr-btn buttons)
    this.overlay.className = 'sr-hud sr-gps-overlay';
    this.overlay.setAttribute('aria-labelledby', 'sr-gps-title');
    Object.assign(this.overlay.style, {
      width: 'min(920px, 94vw, 120vh)',
      maxWidth: 'none',
      maxHeight: 'none',
      padding: '12px',
      boxSizing: 'border-box',
      color: 'var(--hh-ink)',
      background: 'rgba(17, 10, 31, 0.97)',
      border: '1px solid #05020a',
      borderTop: '4px solid var(--hh-gold)',
      borderRadius: '0',
      boxShadow: '6px 6px 0 rgba(5,2,10,0.6), 0 0 0 100vmax #0008',
      font: '600 13px var(--hh-label)',
    });
    const toolbar = document.createElement('header');
    Object.assign(toolbar.style, { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' });
    const title = document.createElement('strong');
    title.id = 'sr-gps-title';
    title.textContent = 'HARBOR CITY — GPS';
    Object.assign(title.style, { marginRight: 'auto', color: 'var(--hh-gold)', letterSpacing: '0.1em', font: '700 14px var(--hh-label)' });
    toolbar.append(title);
    for (const [label, action] of [
      ['Zoom out', () => this.zoomBy(-1)],
      ['Zoom in', () => this.zoomBy(1)],
      ['Close [M]', () => this.toggleOverlay(false)],
    ] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label.toUpperCase();
      button.className = 'sr-btn sr-btn-sm';
      button.addEventListener('click', action);
      toolbar.append(button);
    }
    const help = document.createElement('p');
    help.textContent = 'Drag to pan · Scroll to zoom · Click a place or road to pin · Right-click to clear';
    Object.assign(help.style, { margin: '0 0 8px', color: 'var(--hh-dim)' });
    const legend = document.createElement('p');
    Object.assign(legend.style, { margin: '8px 0 0', color: 'var(--hh-dim)', display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '12.5px' });
    legend.innerHTML = [
      ['#f08a3c', '▲', 'Heist target'],
      ['#5ec8e5', '■', 'Front business'],
      ['#8fd0a8', '◆', 'Freight · chop shop · recycling'],
      ['#ff4f9a', '★', 'Stunt jump'],
      ['#ffd15b', '●', 'Your hideout'],
      ['#8fbfaa', '▬', 'Open bridge'],
      ['#ef705d', '▬', 'Barricaded bridge'],
    ].map(([c, s, t]) => `<span><b style="color:${c}">${s}</b> ${t}</span>`).join('');
    this.overlay.append(toolbar, help, legend);
    container.appendChild(this.overlay);
    this.overlay.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.toggleOverlay(false);
    });

    canvas.addEventListener('click', (event) => {
      if (this.dragged) return;
      const bounds = canvas.getBoundingClientRect();
      const x = this.centerX + ((event.clientX - bounds.left) * canvas.width / bounds.width - canvas.width / 2) / this.scale;
      const z = this.centerZ + ((event.clientY - bounds.top) * canvas.height / bounds.height - canvas.height / 2) / this.scale;
      const pin = pickGpsPin(city, this.places, x, z, 14 / this.scale, 24 / this.scale);
      if (pin) setWaypoint(pin);
    });
    canvas.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      setWaypoint(null);
    });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (event.deltaY === 0) return;
      const bounds = canvas.getBoundingClientRect();
      const cursor = {
        x: (event.clientX - bounds.left) * canvas.width / bounds.width - canvas.width / 2,
        z: (event.clientY - bounds.top) * canvas.height / bounds.height - canvas.height / 2,
      };
      this.zoomBy(event.deltaY < 0 ? 1 : -1, cursor);
    }, { passive: false });
    canvas.addEventListener('pointerdown', (event) => {
      this.dragged = false;
      if (!this.open || event.button !== 0) return;
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, panX: this.panX, panZ: this.panZ };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      const drag = this.drag;
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!this.dragged && Math.hypot(dx, dy) < 4) return;
      this.dragged = true;
      const bounds = canvas.getBoundingClientRect();
      this.panX = drag.panX - dx * canvas.width / bounds.width / this.scale;
      this.panZ = drag.panZ - dy * canvas.height / bounds.height / this.scale;
    });
    canvas.addEventListener('lostpointercapture', () => {
      this.drag = undefined;
    });
  }

  get open(): boolean {
    return this.overlay.open;
  }

  toggleOverlay(open = !this.open): void {
    if (open === this.open) return;
    this.zoom = 1;
    this.panX = 0;
    this.panZ = 0;
    this.drag = undefined;
    this.dragged = false;
    const { canvas } = this;
    if (open) {
      canvas.width = FULL_SIZE.w;
      canvas.height = FULL_SIZE.h;
      Object.assign(canvas.style, { position: 'static', width: '100%', display: 'block', touchAction: 'none' });
      this.overlay.insertBefore(canvas, this.overlay.lastChild);
      this.overlay.showModal();
    } else {
      this.overlay.close();
      canvas.width = CORNER_SIZE.w;
      canvas.height = CORNER_SIZE.h;
      Object.assign(canvas.style, { position: 'absolute', width: 'clamp(112px, 17vw, 230px)', display: '', touchAction: '' });
      this.overlay.parentElement?.insertBefore(canvas, this.overlay);
    }
  }

  private zoomBy(direction: number, cursor?: { x: number; z: number }): void {
    const previous = this.zoom;
    this.zoom = Math.max(1, Math.min(this.open ? 5 : 3, previous + direction));
    if (!this.open || !cursor || this.zoom === previous) return;

    const { width, height } = this.canvas;
    const fit = Math.min(width / (2 * this.city.worldHalfX), height / (2 * this.city.worldHalfZ));
    const center = gpsZoomCenter({ x: this.panX, z: this.panZ }, cursor, fit * previous, fit * this.zoom);
    this.panX = center.x;
    this.panZ = center.z;
  }

  draw(player: Vec3, yaw: number, waypoint: Waypoint | null, closedBridges: string[]): void {
    const { canvas, context: ctx, city } = this;
    const width = canvas.width;
    const height = canvas.height;
    const overviewScale = Math.min(width / (2 * city.worldHalfX), height / (2 * city.worldHalfZ));
    const scale = (this.open ? overviewScale : 0.85) * this.zoom;
    this.scale = scale;
    this.centerX = this.open ? this.panX : player.x;
    this.centerZ = this.open ? this.panZ : player.z;
    const mapX = (x: number) => width / 2 + (x - this.centerX) * scale;
    const mapZ = (z: number) => height / 2 + (z - this.centerZ) * scale;
    const box = (x: number, z: number, w: number, d: number) => ctx.fillRect(mapX(x - w / 2), mapZ(z - d / 2), w * scale, d * scale);

    ctx.fillStyle = '#1d4f78';
    ctx.fillRect(0, 0, width, height);
    if (city.terrain && this.terrainMask) {
      const field = city.terrain;
      ctx.drawImage(this.terrainMask, mapX(field.minX), mapZ(field.minZ),
        this.terrainMask.width * field.cellSize * scale, this.terrainMask.height * field.cellSize * scale);
    } else {
      ctx.fillStyle = '#343631';
      box(0, (city.canalMinZ - city.worldHalfZ) / 2, city.worldHalfX * 2, city.canalMinZ + city.worldHalfZ);
      box(0, (city.canalMaxZ + city.worldHalfZ) / 2, city.worldHalfX * 2, city.worldHalfZ - city.canalMaxZ);
    }
    for (const road of city.roads) {
      ctx.fillStyle = road.surface === 'dirt' ? '#b59262' : '#a09e8c';
      if (road.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(mapX(road.x), mapZ(road.z), road.width * scale / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        box(road.x, road.z, road.width, road.depth);
      }
    }
    ctx.fillStyle = '#626057';
    for (const building of city.buildings) box(building.x, building.z, building.width, building.depth);
    for (const bridge of city.bridges) {
      ctx.fillStyle = closedBridges.includes(bridge.id) ? '#ef705d' : '#8fbfaa';
      box(bridge.x, bridge.z, bridge.lengthX, bridge.widthZ);
    }

    if (waypoint) {
      const start = findNearestRoadNode(city, player);
      const key = JSON.stringify([start?.id, gpsExit(city, player), waypoint.x, waypoint.z, closedBridges]);
      if (key !== this.routeKey) {
        this.route = gpsRoute(city, player, waypoint, closedBridges);
        this.routeKey = key;
      }
      if (this.route.length) {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(mapX(player.x), mapZ(player.z));
        for (const node of this.route) ctx.lineTo(mapX(node.x), mapZ(node.z));
        const curb = gpsCurbPoint(city, waypoint);
        ctx.lineTo(mapX(curb.x), mapZ(curb.z));
        ctx.lineTo(mapX(waypoint.x), mapZ(waypoint.z));
        // dark casing under the gold line so the route reads on pale roads
        ctx.strokeStyle = '#202524';
        ctx.lineWidth = this.open ? 6 : 6.5;
        ctx.stroke();
        ctx.strokeStyle = '#ffd15b';
        ctx.lineWidth = this.open ? 3.5 : 4;
        ctx.stroke();
      }
      const wx = mapX(waypoint.x);
      const wz = mapZ(waypoint.z);
      const inset = 10;
      if (!this.open && (wx < inset || wz < inset || wx > width - inset || wz > height - inset)) {
        // destination beyond the corner map: a gold arrow on the edge, pointing at it
        const cx = width / 2;
        const cz = height / 2;
        const dx = wx - cx;
        const dz = wz - cz;
        const t = Math.min((width / 2 - inset) / Math.max(1e-6, Math.abs(dx)), (height / 2 - inset) / Math.max(1e-6, Math.abs(dz)));
        ctx.save();
        ctx.translate(cx + dx * t, cz + dz * t);
        ctx.rotate(Math.atan2(dz, dx));
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-6, -7);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-6, 7);
        ctx.closePath();
        ctx.fillStyle = '#ffd15b';
        ctx.strokeStyle = '#202524';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(wx, wz, this.open ? 9 : 4.5, 0, Math.PI * 2);
      if (this.open) {
        // a ring, so the marker of the place you pinned still shows inside it
        ctx.strokeStyle = '#202524';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = '#ffd15b';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffd15b';
        ctx.strokeStyle = '#202524';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      }
    }

    if (this.open) {
      // district names first: they claim their space, and place names that would collide wait for a zoom-in
      const taken: Rect[] = [];
      ctx.textAlign = 'center';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#202524';
      ctx.fillStyle = '#f9f3e6';
      for (const district of city.districts) {
        const x = mapX((district.minX + district.maxX) / 2);
        const z = mapZ(district.minZ) + 16;
        const halfWidth = ctx.measureText(district.name).width / 2 + 3;
        const label = { left: x - halfWidth, right: x + halfWidth, top: z - 12, bottom: z + 4 };
        if (label.left < 0 || label.right > width || z < 14 || z > height || overlaps(taken, label)) continue;
        taken.push(label);
        ctx.strokeText(district.name, x, z);
        ctx.fillText(district.name, x, z);
      }
      // exit bridge status, as the paper map had it
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const bridge of city.bridges) {
        if (bridge.kind !== 'city_exit') continue;
        const closed = closedBridges.includes(bridge.id);
        const x = mapX(bridge.x);
        const y = mapZ(bridge.z) + 4;
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#202524';
        ctx.strokeText(closed ? 'BLOCKED' : 'OPEN', x, y);
        ctx.fillStyle = closed ? '#ef705d' : '#bfe8d4';
        ctx.fillText(closed ? 'BLOCKED' : 'OPEN', x, y);
      }
      this.drawPlaces(mapX, mapZ, width, height, taken);
    }

    if (!this.open) {
      // north marker for the corner map
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#202524';
      ctx.strokeText('N', 12, 16);
      ctx.fillStyle = '#f9f3e6';
      ctx.fillText('N', 12, 16);
    }

    // player arrow: points where you face. Forward is (sin yaw, cos yaw) in x/z, so yaw 0 faces +z (south, down
    // the map); the arrow is drawn pointing down and turned by -yaw.
    ctx.save();
    ctx.translate(mapX(player.x), mapZ(player.z));
    ctx.rotate(-yaw);
    ctx.fillStyle = '#f9f3e6';
    ctx.strokeStyle = '#202524';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-5.5, -6);
    ctx.lineTo(0, -3);
    ctx.lineTo(5.5, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawPlaces(mapX: (x: number) => number, mapZ: (z: number) => number, width: number, height: number, taken: Rect[]): void {
    const ctx = this.context;
    const shown = this.places
      .map((place) => ({ place, x: mapX(place.x), y: mapZ(place.z) }))
      .filter(({ x, y }) => x >= -8 && y >= -8 && x <= width + 8 && y <= height + 8);
    // markers first, each claiming its spot, so no name is written over another place's marker
    for (const { place, x, y } of shown) {
      const { color, shape } = PLACE_STYLE[place.kind];
      ctx.fillStyle = color;
      ctx.strokeStyle = '#202524';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (shape === 'circle') ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      else if (shape === 'square') ctx.rect(x - 4.5, y - 4.5, 9, 9);
      else if (shape === 'star') {
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 3 : 7.5;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          if (i === 0) ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
          else ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
        }
        ctx.closePath();
      } else if (shape === 'triangle') {
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x - 5.5, y + 4.5);
        ctx.lineTo(x + 5.5, y + 4.5);
        ctx.closePath();
      } else {
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x + 6, y);
        ctx.lineTo(x, y + 6);
        ctx.lineTo(x - 6, y);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
      taken.push({ left: x - 7, right: x + 7, top: y - 7, bottom: y + 7 });
    }
    // then names, right of the marker or else left of it, only where they fit (zooming in reveals the rest)
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    for (const { place, x, y } of shown) {
      const w = ctx.measureText(place.label).width;
      const right = { left: x + 9, right: x + 9 + w, top: y - 6, bottom: y + 6 };
      const left = { left: x - 9 - w, right: x - 9, top: y - 6, bottom: y + 6 };
      const label = [right, left].find((r) => r.left >= 0 && r.right <= width && !overlaps(taken, r));
      if (!label) continue;
      taken.push(label);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#202524';
      ctx.strokeText(place.label, label.left, y + 4);
      ctx.fillStyle = '#f9f3e6';
      ctx.fillText(place.label, label.left, y + 4);
    }
  }
}
