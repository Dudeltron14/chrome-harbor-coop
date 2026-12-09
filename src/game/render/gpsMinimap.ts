import type { CityConfig, RoadGraphNode, Vec3 } from '../data/types';
import { findConnectedRoadPath, findNearestRoadNode } from '../sim/pathfinding';
import { querySupportSurface } from '../sim/math';

type Waypoint = { label: string; x: number; z: number };

export class GpsMinimap {
  readonly canvas = document.createElement('canvas');
  private readonly overlay = document.createElement('dialog');
  private readonly context: CanvasRenderingContext2D;
  private readonly terrainCanvas?: HTMLCanvasElement;
  private zoom = 1;
  private route: RoadGraphNode[] = [];
  private routeKey = '';
  private centerX = 0;
  private centerZ = 0;
  private scale = 1;
  private panX = 0;
  private panZ = 0;
  private player?: Vec3;
  private waypoint: Waypoint | null = null;
  private drag?: { id: number; x: number; y: number; panX: number; panZ: number };
  private dragged = false;

  constructor(container: HTMLElement, private readonly city: CityConfig, setWaypoint: (point: Waypoint | null) => void) {
    const canvas = this.canvas;
    canvas.width = 256;
    canvas.height = 216;
    canvas.className = 'sr-gps';
    Object.assign(canvas.style, {
      position: 'absolute',
      right: '16px',
      bottom: '118px',
      width: 'clamp(112px, 17vw, 230px)',
      height: 'auto',
      border: '1px solid #918470',
      boxShadow: '0 4px 18px #0008',
      zIndex: '2',
      cursor: 'crosshair',
    });
    canvas.setAttribute('aria-label', 'GPS map. Click a road to route there. Scroll to zoom. Right click to clear.');
    canvas.title = canvas.getAttribute('aria-label')!;
    this.context = canvas.getContext('2d')!;
    container.appendChild(canvas);
    this.overlay.setAttribute('aria-labelledby', 'sr-gps-title');
    Object.assign(this.overlay.style, {
      width: 'min(920px, 94vw, 120vh)',
      maxWidth: 'none',
      maxHeight: 'none',
      padding: '12px',
      boxSizing: 'border-box',
      color: '#f9f3e6',
      background: '#202524',
      border: '1px solid #918470',
      boxShadow: '0 0 0 100vmax #0008',
      font: '14px system-ui, sans-serif',
    });
    const toolbar = document.createElement('header');
    Object.assign(toolbar.style, { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' });
    const title = document.createElement('strong');
    title.id = 'sr-gps-title';
    title.textContent = 'Harbor City';
    title.style.marginRight = 'auto';
    toolbar.append(title);
    for (const [label, action] of [
      ['Zoom out', () => this.zoomBy(-1)],
      ['Zoom in', () => this.zoomBy(1)],
      ['Close', () => this.toggleOverlay(false)],
    ] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      Object.assign(button.style, {
        background: '#333b37',
        color: 'inherit',
        border: '1px solid #767f71',
        padding: '4px 8px',
        cursor: 'pointer',
      });
      button.addEventListener('click', action);
      toolbar.append(button);
    }
    const help = document.createElement('p');
    help.textContent = 'Drag to pan · Scroll to zoom · Click near a road to pin · Right-click to clear';
    Object.assign(help.style, { margin: '0 0 8px', color: '#c7c4b8' });
    this.overlay.append(toolbar, help);
    container.appendChild(this.overlay);
    this.overlay.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.toggleOverlay(false);
    });
    const field = city.terrain;
    if (field) {
      const terrain = document.createElement('canvas');
      terrain.width = field.columns;
      terrain.height = field.rows;
      const ctx = terrain.getContext('2d')!;
      const colors = ctx.createImageData(terrain.width, terrain.height);
      for (let i = 0; i < field.heights.length; i++) {
        const height = field.heights[i];
        const color = height < city.waterY ? [20, 40, 58] : [52 + height, 54 + height, 49 + height];
        colors.data.set([...color, 255], i * 4);
      }
      ctx.putImageData(colors, 0, 0);
      this.terrainCanvas = terrain;
    }
    canvas.addEventListener('click', (event) => {
      if (this.dragged) return;
      const bounds = canvas.getBoundingClientRect();
      const x = this.centerX + ((event.clientX - bounds.left) * canvas.width / bounds.width - canvas.width / 2) / this.scale;
      const z = this.centerZ + ((event.clientY - bounds.top) * canvas.height / bounds.height - canvas.height / 2) / this.scale;
      const node = findNearestRoadNode(city, { x, y: 0, z });
      if (node && Math.hypot(node.x - x, node.z - z) * this.scale <= 24) {
        const district = city.districts.find((d) => node.x >= d.minX && node.x <= d.maxX && node.z >= d.minZ && node.z <= d.maxZ);
        setWaypoint({ label: district?.name ?? 'GPS waypoint', x: node.x, z: node.z });
      }
    });
    canvas.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      setWaypoint(null);
    });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoomBy(event.deltaY < 0 ? 1 : -1);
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
    canvas.addEventListener('lostpointercapture', () => { this.drag = undefined; });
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
      canvas.width = 960;
      canvas.height = 620;
      Object.assign(canvas.style, { position: 'static', width: '100%', display: 'block', touchAction: 'none' });
      this.overlay.appendChild(canvas);
      this.overlay.showModal();
    } else {
      this.overlay.close();
      canvas.width = 256;
      canvas.height = 216;
      Object.assign(canvas.style, { position: 'absolute', width: 'clamp(112px, 17vw, 230px)', display: '', touchAction: '' });
      this.overlay.parentElement?.insertBefore(canvas, this.overlay);
    }
  }

  private zoomBy(direction: number): void {
    if (this.open && this.zoom === 1 && direction > 0 && this.player) {
      const focus = this.waypoint ?? this.player;
      this.panX = (this.player.x + focus.x) / 2;
      this.panZ = (this.player.z + focus.z) / 2;
      const { width, height } = this.canvas;
      const fit = Math.min(width / (2 * this.city.worldHalfX), height / (2 * this.city.worldHalfZ));
      const maxScale = Math.min(
        (width - 48) / Math.max(1, Math.abs(this.player.x - focus.x)),
        (height - 48) / Math.max(1, Math.abs(this.player.z - focus.z)),
      );
      this.zoom = Math.max(1, Math.min(2, maxScale / fit));
      return;
    }
    this.zoom = Math.max(1, Math.min(this.open ? 5 : 3, this.zoom + direction));
    if (this.zoom === 1) {
      this.panX = 0;
      this.panZ = 0;
    }
  }

  draw(player: Vec3, yaw: number, waypoint: Waypoint | null, closedBridges: string[]): void {
    this.player = player;
    this.waypoint = waypoint;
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

    ctx.fillStyle = '#14283a';
    ctx.fillRect(0, 0, width, height);
    if (this.terrainCanvas && city.terrain) {
      const field = city.terrain;
      ctx.drawImage(this.terrainCanvas, mapX(field.minX), mapZ(field.minZ), (field.columns - 1) * field.cellSize * scale, (field.rows - 1) * field.cellSize * scale);
    } else {
      ctx.fillStyle = '#343631';
      box(0, (city.canalMinZ - city.worldHalfZ) / 2, city.worldHalfX * 2, city.canalMinZ + city.worldHalfZ);
      box(0, (city.canalMaxZ + city.worldHalfZ) / 2, city.worldHalfX * 2, city.worldHalfZ - city.canalMaxZ);
    }
    ctx.fillStyle = '#a09e8c';
    for (const road of city.roads) {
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
    if (this.open) {
      ctx.textAlign = 'center';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#202524';
      ctx.fillStyle = '#f9f3e6';
      const labels: { left: number; right: number; y: number }[] = [];
      for (const district of city.districts) {
        const x = mapX((district.minX + district.maxX) / 2);
        const z = mapZ(district.minZ);
        const halfWidth = ctx.measureText(district.name).width / 2 + 3;
        const label = { left: x - halfWidth, right: x + halfWidth, y: z };
        if (label.left < 0 || label.right > width || z < 14 || z > height ||
          labels.some((other) => Math.abs(z - other.y) < 16 && label.left < other.right && label.right > other.left)) {
          continue;
        }
        labels.push(label);
        ctx.strokeText(district.name, x, z);
        ctx.fillText(district.name, x, z);
      }
    }

    if (waypoint) {
      const surface = querySupportSurface(city, player.x, player.z, player.y);
      const exit = Math.abs(surface.y - player.y) < 0.5 ? city.gpsExits?.[surface.surfaceId] : undefined;
      const exitNode = exit && city.roadGraph.find(({ id }) => id === exit.roadNodeId);
      const start = exitNode ?? findNearestRoadNode(city, player);
      const key = JSON.stringify([start?.id, waypoint.x, waypoint.z, closedBridges]);
      if (key !== this.routeKey) {
        const roadStart = start ? { x: start.x, y: 0, z: start.z } : player;
        this.route = findConnectedRoadPath(city, roadStart, { ...waypoint, y: 0 }, closedBridges) ?? [];
        this.routeKey = key;
      }
      if (this.route.length) {
        ctx.strokeStyle = '#ffd15b';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(mapX(player.x), mapZ(player.z));
        if (exitNode) {
          for (const point of exit.via) ctx.lineTo(mapX(point.x), mapZ(point.z));
        }
        for (const node of this.route) ctx.lineTo(mapX(node.x), mapZ(node.z));
        ctx.stroke();
      }
      ctx.fillStyle = '#ffd15b';
      ctx.beginPath();
      ctx.arc(mapX(waypoint.x), mapZ(waypoint.z), 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(mapX(player.x), mapZ(player.z));
    ctx.rotate(-yaw);
    ctx.fillStyle = '#f9f3e6';
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-5, -5);
    ctx.lineTo(5, -5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
