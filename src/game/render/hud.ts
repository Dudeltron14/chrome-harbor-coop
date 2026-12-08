import { RACK_CATALOG, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { MODE_DEFINITIONS, REAL_ESTATE_TIERS } from '../data/modeConfig';
import type {
  CityConfig,
  DebugAngleId,
  DebugTargetId,
  GameModeId,
  ItemEntity,
  UtilityToolId,
} from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { SimSnapshot } from '../sim/simulation';

export interface HudCallbacks {
  onSelectMode: (mode: GameModeId) => void;
  onToggleCamera: () => void;
  onProvokeChase: () => void;
  onSetDebugCamera: (target: DebugTargetId | null, angle: DebugAngleId) => void;
  onPhoneNegotiate: (haggle: boolean, spotId?: string) => void;
  onPhoneWash: () => void;
  onAcceptFreight: () => void;
  onBuyTool: (tool: UtilityToolId) => void;
  onBuySidearm: () => void;
  onBuyDecoyCase: () => void;
  onBuyRack: (kind: 'money_printer' | 'disk_cloner' | 'power_cooler') => void;
  onBuyFront: (frontId: string) => void;
  onLaunderFront: () => void;
  onUpgradeEstate: () => void;
  onHireAiFleet: () => void;
  onToggleSmuggling: () => void;
  onRepairRespray: () => void;
  onEquipRamBumper: () => void;
  onPayDebt: () => void;
  onEndDay: () => void;
  onPinWaypoint: (wp: { label: string; x: number; z: number } | null) => void;
}

export class GameHUD {
  public readonly root: HTMLDivElement;
  private city: CityConfig;
  private callbacks: HudCallbacks;
  private compassBar: HTMLDivElement;
  private topLeft: HTMLDivElement;
  private topRight: HTMLDivElement;
  private bottomLeft: HTMLDivElement;
  private bottomRight: HTMLDivElement;
  private promptEl: HTMLDivElement;
  private helpModal: HTMLDivElement;
  private phoneModal: HTMLDivElement;
  private hideoutModal: HTMLDivElement;
  private mapModal: HTMLDivElement;
  private mapCanvas: HTMLCanvasElement;
  private debugBar: HTMLDivElement;
  private modeButtons: Map<GameModeId, HTMLButtonElement> = new Map();

  public mapOpen = false;
  public mapGlance = false;
  public phoneOpen = false;
  public hideoutOpen = false;
  private helpVisible = false;
  private debugVisible = false;
  private latestSnap: SimSnapshot | null = null;
  private lastModalSig = '';

  constructor(container: HTMLElement, city: CityConfig, callbacks: HudCallbacks, showDebugButtons = false) {
    this.city = city;
    this.callbacks = callbacks;
    this.injectStyles();

    this.root = document.createElement('div');
    this.root.className = 'sr-hud';
    container.appendChild(this.root);

    // Top-Center: Subtle Sightline Compass Bar (NO corner GPS minimap!)
    this.compassBar = document.createElement('div');
    this.compassBar.className = 'sr-compass';
    this.root.appendChild(this.compassBar);

    // Top-Left: Mode Switcher + Active Contract / Raid / Freight + Event Feed
    this.topLeft = document.createElement('div');
    this.topLeft.className = 'sr-panel sr-top-left';
    const modeRow = document.createElement('div');
    modeRow.className = 'sr-mode-row';
    for (const id of ['career', 'deal', 'eliminator', 'freeroam'] as GameModeId[]) {
      const btn = document.createElement('button');
      btn.className = 'sr-btn';
      btn.textContent = MODE_DEFINITIONS[id].shortLabel;
      btn.onclick = () => callbacks.onSelectMode(id);
      this.modeButtons.set(id, btn);
      modeRow.appendChild(btn);
    }
    this.topLeft.appendChild(modeRow);
    const briefBox = document.createElement('div');
    briefBox.className = 'sr-brief';
    briefBox.id = 'sr-brief';
    this.topLeft.appendChild(briefBox);
    const logBox = document.createElement('div');
    logBox.className = 'sr-log';
    logBox.id = 'sr-log';
    this.topLeft.appendChild(logBox);
    this.root.appendChild(this.topLeft);

    // Top-Right: Clean/Dirty Cash Ledger, Day/Rent, Room Sync Pill, Clean Diegetic Shortcuts
    this.topRight = document.createElement('div');
    this.topRight.className = 'sr-panel sr-top-right';
    this.topRight.innerHTML = `
      <div class="sr-top-meta" id="sr-top-meta"></div>
      <div class="sr-funds" id="sr-funds"></div>
      <div class="sr-action-row">
        <button class="sr-btn sr-btn-sm sr-btn-gold" id="sr-phone-btn">PHONE [P]</button>
        <button class="sr-btn sr-btn-sm" id="sr-map-btn">MAP [M]</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-btn">HIDEOUT [U]</button>
        <button class="sr-btn sr-btn-sm" id="sr-help-btn">KEYS [H]</button>
        ${showDebugButtons ? '<button class="sr-btn sr-btn-sm" id="sr-chase-btn">CHASE</button><button class="sr-btn sr-btn-sm" id="sr-dbg-btn">4-ANGLE [V]</button>' : ''}
      </div>
    `;
    this.root.appendChild(this.topRight);

    this.topRight.querySelector('#sr-phone-btn')?.addEventListener('click', () => this.togglePhone());
    this.topRight.querySelector('#sr-map-btn')?.addEventListener('click', () => this.toggleMap());
    this.topRight.querySelector('#sr-hq-btn')?.addEventListener('click', () => this.toggleHideout());
    this.topRight.querySelector('#sr-help-btn')?.addEventListener('click', () => this.toggleHelp());
    this.topRight.querySelector('#sr-chase-btn')?.addEventListener('click', callbacks.onProvokeChase);
    this.topRight.querySelector('#sr-dbg-btn')?.addEventListener('click', () => this.toggleDebugBar());

    // Center-bottom contextual prompt
    this.promptEl = document.createElement('div');
    this.promptEl.className = 'sr-prompt';
    this.root.appendChild(this.promptEl);

    // Bottom-Left: 3 Physical Hand Slots + Utility Belt
    this.bottomLeft = document.createElement('div');
    this.bottomLeft.className = 'sr-panel sr-bottom-left';
    this.root.appendChild(this.bottomLeft);

    // Bottom-Right: Speedometer / Vehicle Class / Trunk / Chassis
    this.bottomRight = document.createElement('div');
    this.bottomRight.className = 'sr-panel sr-bottom-right';
    this.root.appendChild(this.bottomRight);

    // === DIEGETIC FOLDED-PAPER SCOUTING MAP [M] ===
    this.mapModal = document.createElement('div');
    this.mapModal.className = 'sr-modal sr-map-modal';
    this.mapModal.style.display = 'none';
    this.mapModal.innerHTML = `
      <div class="sr-modal-head">
        <span>GOLDMEN METRO BAY — FOLDED SCOUTING MAP (Click to pin callout)</span>
        <button class="sr-btn sr-btn-sm" id="sr-map-close">CLOSE [M]</button>
      </div>
    `;
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = 680;
    this.mapCanvas.height = 510;
    this.mapCanvas.className = 'sr-map-canvas';
    this.mapModal.appendChild(this.mapCanvas);
    const mapLegend = document.createElement('div');
    mapLegend.className = 'sr-map-legend';
    mapLegend.innerHTML = `
      <span><b style="color:#22c55e">■</b> Open Bridge / Canal Stunt</span>
      <span><b style="color:#ef4444">■</b> Roadblocked Bridge</span>
      <span><b style="color:#f5b700">●</b> Deal / Corp Vault</span>
      <span><b style="color:#f97316">▲</b> Heist Target / Chop Shop</span>
      <span><b style="color:#38bdf8">◆</b> Freight / Front Business</span>
    `;
    this.mapModal.appendChild(mapLegend);
    this.root.appendChild(this.mapModal);
    this.mapModal.querySelector('#sr-map-close')?.addEventListener('click', () => this.toggleMap(false));
    this.mapCanvas.addEventListener('click', (ev) => this.handleMapClick(ev));

    // === 1980s BRICK PHONE [P] ===
    this.phoneModal = document.createElement('div');
    this.phoneModal.className = 'sr-modal sr-phone-modal';
    this.phoneModal.style.display = 'none';
    this.root.appendChild(this.phoneModal);

    // === HIDEOUT / RACKS / FRONTS / FREIGHT TERMINAL [U] ===
    this.hideoutModal = document.createElement('div');
    this.hideoutModal.className = 'sr-modal sr-hq-modal';
    this.hideoutModal.style.display = 'none';
    this.root.appendChild(this.hideoutModal);

    // === 4-ANGLE VERIFICATION BAR (Hidden until [V] or ?debug=1) ===
    this.debugBar = document.createElement('div');
    this.debugBar.className = 'sr-debug-bar';
    this.debugBar.style.display = 'none';
    const targets: DebugTargetId[] = ['car', 'exit_bridges', 'canal_stunt', 'outskirts_bays', 'garage_bridge', 'plaza_ramp', 'rooftop_ramp', 'city'];
    const angles: DebugAngleId[] = ['approach', 'side', 'ground', 'overview'];
    let selectedTarget: DebugTargetId = 'exit_bridges';

    const label = document.createElement('span');
    label.textContent = 'VERIFY CAM:';
    label.className = 'sr-dbg-label';
    this.debugBar.appendChild(label);
    const targetSelect = document.createElement('select');
    targetSelect.className = 'sr-select';
    for (const t of targets) {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = t.toUpperCase();
      if (t === selectedTarget) opt.selected = true;
      targetSelect.appendChild(opt);
    }
    targetSelect.onchange = () => {
      selectedTarget = targetSelect.value as DebugTargetId;
      callbacks.onSetDebugCamera(selectedTarget, 'approach');
    };
    this.debugBar.appendChild(targetSelect);
    for (const a of angles) {
      const b = document.createElement('button');
      b.className = 'sr-btn sr-btn-sm';
      b.textContent = a.toUpperCase();
      b.onclick = () => callbacks.onSetDebugCamera(selectedTarget, a);
      this.debugBar.appendChild(b);
    }
    const exitBtn = document.createElement('button');
    exitBtn.className = 'sr-btn sr-btn-sm sr-btn-gold';
    exitBtn.textContent = 'LIVE CAM';
    exitBtn.onclick = () => callbacks.onSetDebugCamera(null, 'approach');
    this.debugBar.appendChild(exitBtn);
    this.root.appendChild(this.debugBar);

    // === CONTROLS HELP [H] ===
    this.helpModal = document.createElement('div');
    this.helpModal.className = 'sr-modal sr-help';
    this.helpModal.style.display = 'none';
    this.helpModal.innerHTML = `
      <div class="sr-modal-head"><span>GOLDMEN METRO BAY // FIELD MANUAL</span><button class="sr-btn sr-btn-sm" id="sr-help-close">CLOSE [H]</button></div>
      <div class="sr-help-grid">
        <div><b>W / S / A / D</b></div><div>Drive / Steer (or Walk + Strafe on foot with Mouse-Look)</div>
        <div><b>SPACE / SHIFT</b></div><div>Handbrake Drift / Turbo Boost (Sprint on foot)</div>
        <div><b>F</b></div><div>Exit / Enter Vehicle (Coupe, Sedan, Armored Van, Box Truck)</div>
        <div><b>E</b></div><div>Interact: Rear Trunk, Pick Up, Heist, Chop Shop, Recycling, Racks</div>
        <div><b>I / B / G</b></div><div>Inspect Briefcase [I] · Pack/Unpack [B] · Drop [G]</div>
        <div><b>T / Left-Click</b></div><div>Hand Off / Trade with Broker · Fire 9mm Sidearm on foot</div>
        <div><b>X</b></div><div>Toggle Ski Mask (protects Trust on unscheduled heists; flags Police)</div>
        <div><b>P / M / U</b></div><div>1980s Brick Phone [P] · Paper Scouting Map [M] · Hideout Terminal [U]</div>
        <div><b>1 / 2 / 3 · C / R</b></div><div>Switch Hand Slots · Camera Mode · Recover (when Heat = 0)</div>
      </div>
      <div class="sr-help-tip">TIP: Cross any GREEN-gantry City Exit Bridge back into Outskirts to clear Heat, or launch a fast Coupe off the Secret Canal Stunt Crossing (East Waterfront)!</div>
    `;
    this.root.appendChild(this.helpModal);
    this.helpModal.querySelector('#sr-help-close')?.addEventListener('click', () => this.toggleHelp());
  }

  public isAnyModalBlockingPointer(): boolean {
    return this.phoneOpen || this.hideoutOpen || (this.mapOpen && !this.mapGlance) || this.helpVisible;
  }

  public setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'block' : 'none';
  }

  public toggleHelp(): void {
    this.helpVisible = !this.helpVisible;
    this.helpModal.style.display = this.helpVisible ? 'block' : 'none';
  }

  public toggleDebugBar(): void {
    this.debugVisible = !this.debugVisible;
    this.debugBar.style.display = this.debugVisible ? 'flex' : 'none';
  }

  public toggleMap(force?: boolean, glance = false): void {
    this.mapOpen = force !== undefined ? force : !this.mapOpen;
    this.mapGlance = glance && this.mapOpen;
    this.mapModal.style.display = this.mapOpen ? 'block' : 'none';
    this.mapModal.classList.toggle('sr-map-glance', this.mapGlance);
    if (this.mapOpen && this.latestSnap) this.drawScoutingMap(this.latestSnap);
  }

  public togglePhone(force?: boolean): void {
    this.phoneOpen = force !== undefined ? force : !this.phoneOpen;
    if (this.phoneOpen) {
      this.hideoutOpen = false;
      this.hideoutModal.style.display = 'none';
    }
    this.phoneModal.style.display = this.phoneOpen ? 'block' : 'none';
    if (this.phoneOpen && this.latestSnap) this.renderPhoneModal(this.latestSnap);
  }

  public toggleHideout(force?: boolean): void {
    const next = force !== undefined ? force : !this.hideoutOpen;
    // Restrict Hideout Terminal [U] to Outskirts Settlement (keeps bridge extraction meaningful!)
    if (next && this.latestSnap && !this.latestSnap.inOutskirts) {
      this.promptEl.textContent = 'Return to Outskirts Settlement across an Exit Bridge to access Hideout Terminal [U]!';
      this.promptEl.style.opacity = '1';
      return;
    }
    this.hideoutOpen = next;
    if (this.hideoutOpen) {
      this.phoneOpen = false;
      this.phoneModal.style.display = 'none';
    }
    this.hideoutModal.style.display = this.hideoutOpen ? 'block' : 'none';
    if (this.hideoutOpen && this.latestSnap) this.renderHideoutModal(this.latestSnap);
  }

  private handleMapClick(ev: MouseEvent): void {
    const rect = this.mapCanvas.getBoundingClientRect();
    const u = (ev.clientX - rect.left) / rect.width;
    const v = (ev.clientY - rect.top) / rect.height;
    const wx = (u * 2 - 1) * this.city.worldHalfX;
    const wz = (v * 2 - 1) * this.city.worldHalfZ;
    this.callbacks.onPinWaypoint({ label: `PIN (${Math.round(wx)}, ${Math.round(wz)})`, x: wx, z: wz });
    if (this.latestSnap) this.drawScoutingMap(this.latestSnap);
  }

  private drawScoutingMap(snap: SimSnapshot): void {
    const ctx = this.mapCanvas.getContext('2d');
    if (!ctx) return;
    const W = this.mapCanvas.width;
    const H = this.mapCanvas.height;
    const toX = (x: number) => ((x + this.city.worldHalfX) / (this.city.worldHalfX * 2)) * W;
    const toY = (z: number) => ((z + this.city.worldHalfZ) / (this.city.worldHalfZ * 2)) * H;

    // Folded-paper warm parchment background
    ctx.fillStyle = '#e8dfc8';
    ctx.fillRect(0, 0, W, H);

    // Harbor Canal water strip
    ctx.fillStyle = '#3b7ea1';
    ctx.fillRect(0, toY(this.city.canalMinZ), W, toY(this.city.canalMaxZ) - toY(this.city.canalMinZ));

    // District tint blocks
    for (const d of this.city.districts) {
      ctx.fillStyle = `${d.color}22`;
      ctx.strokeStyle = `${d.color}88`;
      ctx.lineWidth = 1.5;
      const rx = toX(d.minX);
      const ry = toY(d.minZ);
      const rw = toX(d.maxX) - rx;
      const rh = toY(d.maxZ) - ry;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = '#1f2937';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(d.name, rx + 5, ry + 13);
    }

    // Roads
    ctx.fillStyle = '#475569';
    for (const r of this.city.roads) {
      const rx = toX(r.x - r.width * 0.5);
      const ry = toY(r.z - r.depth * 0.5);
      ctx.fillRect(rx, ry, toX(r.x + r.width * 0.5) - rx, toY(r.z + r.depth * 0.5) - ry);
    }

    // 3 City Exit Bridges (Green = Open, Red = Blocked!)
    for (const br of this.city.bridges) {
      if (br.kind !== 'city_exit') continue;
      const blocked = snap.career.blockedBridgeIds.includes(br.id);
      ctx.fillStyle = blocked ? '#ef4444' : '#22c55e';
      const rx = toX(br.x - br.lengthX * 0.5);
      const ry = toY(br.z - br.widthZ * 0.5);
      ctx.fillRect(rx, ry, toX(br.x + br.lengthX * 0.5) - rx, toY(br.z + br.widthZ * 0.5) - ry);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(blocked ? 'BLOCKED' : 'OPEN', rx - 6, ry + 24);
    }

    // Secret Canal Stunt Crossing marker
    const stunt = this.city.ramps.find((r) => r.id === 'ramp_canal_stunt');
    if (stunt) {
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(toX(stunt.x) - 5, toY(stunt.z) - 5, 10, 10);
      ctx.font = 'bold 9px monospace';
      ctx.fillText('STUNT JUMP', toX(stunt.x) + 8, toY(stunt.z) + 3);
    }

    // Heist Nodes
    for (const hn of this.city.heistNodes) {
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.arc(toX(hn.x), toY(hn.z), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7c2d12';
      ctx.font = '9px monospace';
      ctx.fillText(`T${hn.tier} ${hn.name.split(' ')[0]}`, toX(hn.x) + 6, toY(hn.z) + 3);
    }

    // Front Businesses & Freight Nodes
    for (const fb of this.city.frontBusinesses) {
      const owned = snap.career.ownedFrontIds.includes(fb.id);
      ctx.fillStyle = owned ? '#0284c7' : '#38bdf8';
      ctx.fillRect(toX(fb.x) - 4, toY(fb.z) - 4, 8, 8);
    }

    // Active Deal Spot
    if (snap.hud.activeContract) {
      const ds = this.city.dealSpots.find((s) => s.id === snap.hud.activeContract!.dealSpotId);
      if (ds) {
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(toX(ds.x), toY(ds.z), 9, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Pinned Waypoint
    if (snap.career.pinnedWaypoint) {
      const wp = snap.career.pinnedWaypoint;
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(toX(wp.x), toY(wp.z), 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Local Player Arrow (only inside Scouting Map—never a corner HUD minimap!)
    const px = toX(snap.localAgent.pos.x);
    const py = toY(snap.localAgent.pos.z);
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  private renderPhoneModal(snap: SimSnapshot): void {
    const c = snap.career;
    this.phoneModal.innerHTML = `
      <div class="sr-modal-head"><span>1987 MOTOROLA BRICK PHONE // ENCRYPTED LINE</span><button class="sr-btn sr-btn-sm" id="sr-p-close">HANG UP [P]</button></div>
      <div class="sr-phone-screen">
        <div>TRUST: GOLDMEN <b>${c.factionTrust.goldmen}</b> · MONSOTA <b>${c.factionTrust.monsota}</b> · OXS <b>${c.factionTrust.oxs}</b> · SYNDICATE <b>${c.factionTrust.syndicate}</b></div>
        ${c.activeRaid ? `<div class="sr-tone-alert" style="margin-top:6px">RAID ALERT: ${c.activeRaid.frontName} (${Math.ceil(c.activeRaid.timeRemainingSec)}s)!</div>` : ''}
      </div>
      <div class="sr-phone-actions">
        <button class="sr-btn sr-btn-gold" id="sr-p-deal">CALL BROKER: NEW DISK DEAL (Standard)</button>
        <button class="sr-btn" id="sr-p-haggle">HAGGLE DEAL PRICE (Uses Syndicate Trust)</button>
        <button class="sr-btn" id="sr-p-room">SCHEDULE INDOOR MEETUP (Mercantile Deal Room)</button>
        <button class="sr-btn" id="sr-p-freight">CALL BAYLINE DISPATCH: ACCEPT FREIGHT / TAXI JOB</button>
        <button class="sr-btn" id="sr-p-wash">SYNDICATE STREET WASH: $5,000 Dirty -> $2,500 Clean (50%)</button>
        ${c.syndicateDebt > 0 ? `<button class="sr-btn sr-btn-gold" id="sr-p-debt">PAY SYNDICATE DEBT ($${c.syndicateDebt.toLocaleString()} Clean)</button>` : ''}
      </div>
    `;
    this.phoneModal.querySelector('#sr-p-close')?.addEventListener('click', () => this.togglePhone(false));
    this.phoneModal.querySelector('#sr-p-deal')?.addEventListener('click', () => { this.callbacks.onPhoneNegotiate(false); this.togglePhone(false); });
    this.phoneModal.querySelector('#sr-p-haggle')?.addEventListener('click', () => { this.callbacks.onPhoneNegotiate(true); this.togglePhone(false); });
    this.phoneModal.querySelector('#sr-p-room')?.addEventListener('click', () => { this.callbacks.onPhoneNegotiate(true, 'deal_room_interior'); this.togglePhone(false); });
    this.phoneModal.querySelector('#sr-p-freight')?.addEventListener('click', () => { this.callbacks.onAcceptFreight(); this.togglePhone(false); });
    this.phoneModal.querySelector('#sr-p-wash')?.addEventListener('click', () => { this.callbacks.onPhoneWash(); });
    this.phoneModal.querySelector('#sr-p-debt')?.addEventListener('click', () => { this.callbacks.onPayDebt(); });
  }

  private renderHideoutModal(snap: SimSnapshot): void {
    const c = snap.career;
    const belt = snap.localAgent.utilityBelt;
    const estate = REAL_ESTATE_TIERS[c.realEstateTier];
    const nextEstate = c.realEstateTier < 3 ? REAL_ESTATE_TIERS[(c.realEstateTier + 1) as 2 | 3] : null;

    const toolsHtml = (Object.keys(UTILITY_TOOL_SHOP) as UtilityToolId[])
      .map((tid) => {
        const t = UTILITY_TOOL_SHOP[tid];
        return `<button class="sr-btn sr-btn-sm ${belt[tid] ? 'sr-btn-active' : ''}" data-tool="${tid}">${t.label} ${belt[tid] ? '✓' : `($${t.costDirty}D)`}</button>`;
      })
      .join('');

    const frontsHtml = this.city.frontBusinesses
      .map((fb) => {
        const owned = c.ownedFrontIds.includes(fb.id);
        return `<button class="sr-btn sr-btn-sm ${owned ? 'sr-btn-active' : ''}" data-front="${fb.id}">${fb.name} ${owned ? `OWNED (${Math.round(fb.launderRate * 100)}%)` : `($${fb.costClean.toLocaleString()}C)`}</button>`;
      })
      .join('');

    this.hideoutModal.innerHTML = `
      <div class="sr-modal-head"><span>OUTSKIRTS HIDEOUT TERMINAL — BAY ${c.bayIndex} (${estate.name})</span><button class="sr-btn sr-btn-sm" id="sr-hq-close">CLOSE [U]</button></div>
      <div class="sr-hq-stats">
        <span>CLEAN: <b style="color:#34d399">$${c.cleanCash.toLocaleString()}</b></span>
        <span>DIRTY: <b style="color:#f5b700">$${c.dirtyCash.toLocaleString()}</b></span>
        <span>DEBT: <b style="color:#f87171">$${c.syndicateDebt.toLocaleString()}</b></span>
        <span>POWER: <b>${c.powerUsed}/${c.powerCapacity}</b></span>
        <span>RACKS: <b>${c.racks.filter((r) => r.kind !== 'power_cooler').length}/${estate.maxRacks}</b></span>
        <span>COOLERS: <b>${c.racks.filter((r) => r.kind === 'power_cooler').length}/3</b></span>
        <span>AI FLEET: <b>${c.aiFleetCount}/${estate.maxAiFleet}</b></span>
      </div>

      <div class="sr-hq-sec">UTILITY BELT &amp; BLACK-MARKET GEAR (DIRTY CASH)</div>
      <div class="sr-action-row">${toolsHtml}
        <button class="sr-btn sr-btn-sm" id="sr-hq-gun">9mm Pistol ($2,200D) / Refill ($350)</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-decoy">Decoy Briefcase ($900D)</button>
      </div>

      <div class="sr-hq-sec">3D MODULAR HIDEOUT RACKS (PASSIVE DIRTY CASH &amp; CLONED DISKS)</div>
      <div class="sr-action-row">
        <button class="sr-btn sr-btn-sm" id="sr-rk-print">+ Money Printer ($${RACK_CATALOG.money_printer.costDirty}D · 2 PWR)</button>
        <button class="sr-btn sr-btn-sm" id="sr-rk-clone">+ Disk Cloner ($${RACK_CATALOG.disk_cloner.costDirty}D · 2 PWR)</button>
        <button class="sr-btn sr-btn-sm" id="sr-rk-cool">+ Power Cooler ($${RACK_CATALOG.power_cooler.costClean}C · +4 PWR)</button>
      </div>

      <div class="sr-hq-sec">COMMERCIAL STRIP FRONTS (LAUNDER DIRTY -> CLEAN CASH)</div>
      <div class="sr-action-row">${frontsHtml}
        <button class="sr-btn sr-btn-sm sr-btn-gold" id="sr-hq-launder">LAUNDER $5,000 VIA OWNED FRONT</button>
      </div>

      <div class="sr-hq-sec">MOTOR TOWN FREIGHT EMPIRE, FLEET &amp; REAL ESTATE</div>
      <div class="sr-action-row">
        <button class="sr-btn sr-btn-sm" id="sr-hq-job">Accept Freight / Taxi Job</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-fleet">Hire AI Fleet Van ($6,500C)</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-smug">Smuggling: ${c.aiFleetSmuggling ? 'ON' : 'OFF'}</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-respray">Repair &amp; Respray ($800C)</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-bumper">Van Ram Bumper ($2,500C)</button>
        ${nextEstate ? `<button class="sr-btn sr-btn-sm sr-btn-gold" id="sr-hq-estate">Upgrade -> ${nextEstate.name} ($${nextEstate.costClean.toLocaleString()}C)</button>` : ''}
        ${c.syndicateDebt > 0 ? `<button class="sr-btn sr-btn-sm sr-btn-gold" id="sr-hq-debt">Pay Syndicate Debt ($${c.syndicateDebt.toLocaleString()}C)</button>` : ''}
        <button class="sr-btn sr-btn-sm" id="sr-hq-day">SLEEP / PAY DAY ${c.day} RENT ($${c.dailyRent.toLocaleString()}C)</button>
      </div>
    `;

    this.hideoutModal.querySelector('#sr-hq-close')?.addEventListener('click', () => this.toggleHideout(false));
    this.hideoutModal.querySelectorAll('[data-tool]').forEach((el) => {
      el.addEventListener('click', () => { this.callbacks.onBuyTool(el.getAttribute('data-tool') as UtilityToolId); });
    });
    this.hideoutModal.querySelectorAll('[data-front]').forEach((el) => {
      el.addEventListener('click', () => { this.callbacks.onBuyFront(el.getAttribute('data-front')!); });
    });
    this.hideoutModal.querySelector('#sr-hq-gun')?.addEventListener('click', this.callbacks.onBuySidearm);
    this.hideoutModal.querySelector('#sr-hq-decoy')?.addEventListener('click', this.callbacks.onBuyDecoyCase);
    this.hideoutModal.querySelector('#sr-rk-print')?.addEventListener('click', () => this.callbacks.onBuyRack('money_printer'));
    this.hideoutModal.querySelector('#sr-rk-clone')?.addEventListener('click', () => this.callbacks.onBuyRack('disk_cloner'));
    this.hideoutModal.querySelector('#sr-rk-cool')?.addEventListener('click', () => this.callbacks.onBuyRack('power_cooler'));
    this.hideoutModal.querySelector('#sr-hq-launder')?.addEventListener('click', this.callbacks.onLaunderFront);
    this.hideoutModal.querySelector('#sr-hq-job')?.addEventListener('click', () => { this.callbacks.onAcceptFreight(); this.toggleHideout(false); });
    this.hideoutModal.querySelector('#sr-hq-fleet')?.addEventListener('click', this.callbacks.onHireAiFleet);
    this.hideoutModal.querySelector('#sr-hq-smug')?.addEventListener('click', this.callbacks.onToggleSmuggling);
    this.hideoutModal.querySelector('#sr-hq-respray')?.addEventListener('click', this.callbacks.onRepairRespray);
    this.hideoutModal.querySelector('#sr-hq-bumper')?.addEventListener('click', this.callbacks.onEquipRamBumper);
    this.hideoutModal.querySelector('#sr-hq-estate')?.addEventListener('click', this.callbacks.onUpgradeEstate);
    this.hideoutModal.querySelector('#sr-hq-debt')?.addEventListener('click', this.callbacks.onPayDebt);
    this.hideoutModal.querySelector('#sr-hq-day')?.addEventListener('click', this.callbacks.onEndDay);
  }

  public update(snap: SimSnapshot): void {
    this.latestSnap = snap;

    for (const [id, btn] of this.modeButtons) {
      btn.classList.toggle('sr-btn-active', id === snap.hud.mode);
    }

    // Subtle Top Compass Bar (Heading + Named District + Heat Pips + Mask Flag + Busted Warning)
    const deg = ((Math.atan2(Math.sin(snap.localAgent.yaw), -Math.cos(snap.localAgent.yaw)) * 180) / Math.PI + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cardinal = dirs[Math.round(deg / 45) % 8];
    const heatPips = Array.from({ length: 5 }, (_, i) => `<span class="sr-heat-pip ${i < snap.career.heat ? 'sr-heat-on' : ''}"></span>`).join('');
    const bustHtml = snap.career.bustedTimer > 0.2 ? `<span class="sr-tag-red">BUSTED ${Math.round((snap.career.bustedTimer / 3.5) * 100)}%</span>` : '';
    const wpHtml = snap.career.pinnedWaypoint ? `<span class="sr-wp-pill">${snap.career.pinnedWaypoint.label}</span>` : '';

    this.compassBar.innerHTML = `
      <span class="sr-cardinal">${cardinal} ${Math.round(deg)}°</span>
      <span class="sr-district">${snap.currentDistrict}</span>
      <span class="sr-heat-wrap">HEAT ${heatPips}</span>
      ${snap.localAgent.masked ? '<span class="sr-tag-red">MASKED</span>' : ''}
      ${snap.inOutskirts ? '<span class="sr-tag-green">OUTSKIRTS SAFE</span>' : ''}
      ${bustHtml}
      ${wpHtml}
    `;

    // Briefing box
    const briefEl = this.topLeft.querySelector('#sr-brief') as HTMLDivElement;
    if (snap.hud.roundWinner) {
      briefEl.innerHTML = `<div class="sr-winner">${snap.hud.roundWinner}</div>`;
    } else if (snap.hud.mode === 'eliminator') {
      const ping = snap.hud.radarPing;
      briefEl.innerHTML = `
        <div class="sr-brief-title">${snap.hud.eliminatorStatusText}</div>
        <div class="sr-radar ${ping?.active ? 'sr-radar-hot' : ''}">${ping ? `RADAR: ${ping.label} — ${ping.distance}m @ ${Math.round(ping.bearingDeg)}°` : 'RADAR: Scanning...'}</div>
      `;
    } else {
      const c = snap.hud.activeContract;
      const fj = snap.career.activeFreightJob;
      briefEl.innerHTML = `
        ${c ? `<div class="sr-brief-title">${c.title} ${c.ambushed ? '<span class="sr-tag-red">AMBUSHED</span>' : '<span class="sr-tag-gold">DEAL</span>'}</div><div class="sr-brief-desc">${c.description}</div>` : ''}
        ${fj ? `<div class="sr-brief-desc" style="color:#67e8f9;margin-top:4px">FREIGHT: ${fj.title} (${fj.pickedUp ? 'DELIVERING' : 'GO TO PICKUP'})</div>` : ''}
        ${snap.career.activeRaid ? `<div class="sr-brief-desc" style="color:#fca5a5;margin-top:4px">RAID ALERT: ${snap.career.activeRaid.frontName} (${Math.ceil(snap.career.activeRaid.timeRemainingSec)}s)</div>` : ''}
      `;
    }

    const logEl = this.topLeft.querySelector('#sr-log') as HTMLDivElement;
    logEl.innerHTML = snap.hud.eventLog.slice(0, 4).map((e) => `<div class="sr-log-item sr-tone-${e.tone}">${e.text}</div>`).join('');

    // Top-Right Ledger
    const metaEl = this.topRight.querySelector('#sr-top-meta') as HTMLDivElement;
    const remDay = Math.max(0, snap.career.dayLengthSec - snap.career.dayTimeSec);
    const timerStr =
      snap.hud.mode === 'career'
        ? snap.career.clockPausedInOutskirts
          ? `DAY ${snap.career.day}/5 (PAUSED)`
          : `DAY ${snap.career.day}/5 · ${Math.floor(remDay / 60)}:${String(Math.floor(remDay % 60)).padStart(2, '0')}`
        : snap.hud.timerSeconds !== null
          ? `${Math.floor(snap.hud.timerSeconds / 60)}:${String(Math.floor(snap.hud.timerSeconds % 60)).padStart(2, '0')}`
          : 'OPEN';

    metaEl.innerHTML = `
      <span class="sr-pill">BAY ${snap.career.bayIndex} · ${snap.peerCount} LIVE${snap.isHost ? ' (HOST)' : ''}</span>
      <span class="sr-timer">${timerStr}</span>
    `;

    const fundsEl = this.topRight.querySelector('#sr-funds') as HTMLDivElement;
    fundsEl.innerHTML = `
      <div class="sr-fund-row"><span class="sr-dot sr-green"></span>CLEAN CASH <b style="color:#34d399">$${snap.career.cleanCash.toLocaleString()}</b></div>
      <div class="sr-fund-row"><span class="sr-dot sr-gold"></span>DIRTY CASH <b style="color:#fcd34d">$${snap.career.dirtyCash.toLocaleString()}</b></div>
      <div class="sr-fund-row"><span class="sr-dot sr-red"></span>DAY ${snap.career.day} RENT <b>$${snap.career.dailyRent.toLocaleString()}C${snap.career.syndicateDebt > 0 ? ` (+$${snap.career.syndicateDebt.toLocaleString()} DEBT)` : ''}</b></div>
    `;

    if (snap.contextPrompt) {
      this.promptEl.textContent = snap.contextPrompt;
      this.promptEl.style.opacity = '1';
    } else {
      this.promptEl.style.opacity = '0';
    }

    // Bottom-Left: 3 Physical Hand Slots + Utility Belt Pills
    const itemMap = new Map<string, ItemEntity>(snap.items.map((i) => [i.id, i]));
    const slotHtml = snap.localAgent.slots
      .map((id, idx) => {
        const it = id ? itemMap.get(id) : null;
        const active = idx === snap.localAgent.activeSlot;
        let sub = 'EMPTY';
        if (it) {
          if (it.kind === 'briefcase') sub = `${it.label} (${it.contents.length}/3${it.isOpen ? ' OPEN' : ''})`;
          else if (it.kind === 'sidearm') sub = `${it.label} [${it.ammo ?? 0}]`;
          else sub = it.label;
        }
        return `<div class="sr-slot ${active ? 'sr-slot-active' : ''}"><span class="sr-slot-num">${idx + 1}</span><span>${sub}</span></div>`;
      })
      .join('');

    const beltBadges = (Object.keys(snap.localAgent.utilityBelt) as UtilityToolId[])
      .filter((k) => snap.localAgent.utilityBelt[k])
      .map((k) => `<span class="sr-belt-pill">${k.toUpperCase()}</span>`)
      .join('');

    this.bottomLeft.innerHTML = `
      <div class="sr-sec-title">${snap.localAgent.vehicleId ? 'IN VEHICLE' : snap.localAgent.insideBuildingId ? 'INTERIOR (FPS)' : 'ON FOOT'} · BELT: ${beltBadges || 'NONE'}</div>
      <div class="sr-slots">${slotHtml}</div>
    `;

    // Bottom-Right: Vehicle Telemetry & Trunk Status
    const v = snap.localVehicle;
    if (v) {
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      const kmh = Math.round(Math.abs(v.speed) * 3.6);
      const gearLabel = v.gear === -1 ? 'R' : String(v.gear);
      const hpPct = Math.round((v.health / v.maxHealth) * 100);
      this.bottomRight.innerHTML = `
        <div class="sr-sec-title">${spec.name.toUpperCase()} · TRUNK ${v.trunkSlots.length}/${spec.trunkCapacity}${v.plateHot ? ' · HOT PLATE' : ''}</div>
        <div class="sr-speed-row">
          <span class="sr-speed">${kmh}</span>
          <span class="sr-unit">KM/H</span>
          <span class="sr-gear">G${gearLabel}</span>
          ${v.hasRamBumper ? '<span class="sr-tag-gold">RAM</span>' : ''}
          ${v.disabled ? '<span class="sr-tag-red">DISABLED</span>' : ''}
        </div>
        <div class="sr-bar-row"><span>BOOST</span><div class="sr-bar"><div class="sr-bar-fill sr-fill-gold" style="width:${Math.round(v.boost)}%"></div></div></div>
        <div class="sr-bar-row"><span>ARMOR</span><div class="sr-bar"><div class="sr-bar-fill sr-fill-green" style="width:${hpPct}%"></div></div></div>
      `;
    } else {
      this.bottomRight.innerHTML = `
        <div class="sr-speed-row"><span class="sr-gear">${snap.localAgent.insideBuildingId ? 'INTERIOR' : 'ON FOOT'}</span><span class="sr-unit">HP ${Math.round(snap.localAgent.health)}%</span></div>
        <div class="sr-brief-desc">Stand behind a car bumper &amp; press <b>[E]</b> to load/unload trunk. Press <b>[F]</b> to drive.</div>
      `;
    }

    if (this.mapOpen) this.drawScoutingMap(snap);

    // Live-refresh Hideout & Brick Phone modals whenever relevant state changes (no stale UI!)
    if (this.hideoutOpen || this.phoneOpen) {
      const c = snap.career;
      const beltSig = Object.values(snap.localAgent.utilityBelt).join('');
      const raidSec = c.activeRaid ? Math.ceil(c.activeRaid.timeRemainingSec) : 0;
      const sig = `${c.cleanCash}|${c.dirtyCash}|${c.syndicateDebt}|${c.day}|${c.powerUsed}/${c.powerCapacity}|${c.racks.length}|${c.ownedFrontIds.length}|${c.aiFleetCount}|${c.aiFleetSmuggling}|${c.realEstateTier}|${beltSig}|${raidSec}|${c.factionTrust.syndicate}`;
      if (sig !== this.lastModalSig) {
        this.lastModalSig = sig;
        if (this.hideoutOpen) this.renderHideoutModal(snap);
        if (this.phoneOpen) this.renderPhoneModal(snap);
      }
    }
  }

  private injectStyles(): void {
    if (document.getElementById('sr-hud-styles')) return;
    const style = document.createElement('style');
    style.id = 'sr-hud-styles';
    style.textContent = `
      * { box-sizing: border-box; }
      html, body, #app { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #14171c; font-family: 'Segoe UI', 'Inter', system-ui, monospace; }
      .sr-hud { position: fixed; inset: 0; pointer-events: none; color: #f3f4f6; z-index: 10; }
      .sr-compass { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; background: rgba(14, 18, 24, 0.78); backdrop-filter: blur(6px); border: 1px solid rgba(230,180,60,0.35); border-radius: 99px; padding: 5px 14px; font-size: 11px; font-weight: 700; }
      .sr-cardinal { color: #fcd34d; font-family: monospace; }
      .sr-district { color: #f8fafc; letter-spacing: 0.05em; }
      .sr-heat-wrap { display: flex; align-items: center; gap: 3px; color: #94a3b8; }
      .sr-heat-pip { width: 8px; height: 8px; border-radius: 2px; background: rgba(255,255,255,0.16); }
      .sr-heat-on { background: #ef4444; box-shadow: 0 0 6px #ef4444; }
      .sr-wp-pill { color: #67e8f9; font-size: 10px; }
      .sr-panel { position: absolute; pointer-events: auto; background: rgba(16, 20, 26, 0.8); backdrop-filter: blur(6px); border: 1px solid rgba(230, 180, 60, 0.28); border-radius: 6px; padding: 9px 11px; box-shadow: 0 6px 24px rgba(0,0,0,0.35); }
      .sr-top-left { top: 48px; left: 14px; width: 348px; }
      .sr-top-right { top: 48px; right: 14px; width: 300px; }
      .sr-bottom-left { bottom: 14px; left: 14px; min-width: 400px; }
      .sr-bottom-right { bottom: 14px; right: 14px; width: 265px; }
      .sr-mode-row, .sr-action-row { display: flex; gap: 5px; flex-wrap: wrap; }
      .sr-btn { background: rgba(45, 52, 64, 0.92); color: #e5e7eb; border: 1px solid rgba(255,255,255,0.14); border-radius: 4px; padding: 5px 8px; font-size: 10.5px; font-weight: 700; letter-spacing: 0.03em; cursor: pointer; }
      .sr-btn:hover { background: rgba(70, 80, 96, 0.98); }
      .sr-btn-active { background: #e6b43c; color: #111827; border-color: #f5d06c; }
      .sr-btn-sm { padding: 4px 7px; font-size: 10px; }
      .sr-btn-gold { background: #e6b43c; color: #111; }
      .sr-brief { margin-top: 7px; padding-top: 7px; border-top: 1px solid rgba(255,255,255,0.1); }
      .sr-brief-title { font-size: 11.5px; font-weight: 700; color: #f8fafc; margin-bottom: 2px; }
      .sr-brief-desc { font-size: 10.5px; color: #cbd5e1; line-height: 1.35; }
      .sr-winner { font-size: 13px; font-weight: 800; color: #f5b700; }
      .sr-radar { margin-top: 5px; font-size: 11px; font-family: monospace; color: #94a3b8; }
      .sr-radar-hot { color: #f87171; font-weight: 700; }
      .sr-log { margin-top: 7px; display: flex; flex-direction: column; gap: 3px; }
      .sr-log-item { font-size: 10.5px; padding: 2px 6px; border-radius: 3px; background: rgba(255,255,255,0.05); }
      .sr-tone-gold { color: #fcd34d; border-left: 2px solid #f5b700; }
      .sr-tone-alert { color: #fca5a5; border-left: 2px solid #ef4444; }
      .sr-tone-success { color: #6ee7b7; border-left: 2px solid #10b981; }
      .sr-tone-info { color: #cbd5e1; border-left: 2px solid #64748b; }
      .sr-top-meta { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
      .sr-pill { font-size: 9.5px; font-weight: 700; padding: 2px 6px; border-radius: 99px; background: rgba(38,181,196,0.2); border: 1px solid rgba(38,181,196,0.5); color: #67e8f9; }
      .sr-timer { font-size: 12px; font-weight: 800; font-family: monospace; color: #f5b700; }
      .sr-funds { display: flex; flex-direction: column; gap: 3px; margin-bottom: 7px; }
      .sr-fund-row { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; }
      .sr-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 6px; }
      .sr-gold { background: #e6b43c; } .sr-red { background: #d94343; } .sr-green { background: #22c55e; }
      .sr-prompt { position: absolute; bottom: 96px; left: 50%; transform: translateX(-50%); background: rgba(15, 20, 26, 0.92); border: 1px solid #e6b43c; color: #fef08a; padding: 7px 14px; border-radius: 99px; font-size: 12px; font-weight: 700; transition: opacity 0.15s; }
      .sr-sec-title { font-size: 9.5px; font-weight: 700; color: #94a3b8; margin-bottom: 5px; letter-spacing: 0.04em; }
      .sr-belt-pill { padding: 1px 5px; border-radius: 3px; background: rgba(56,189,248,0.2); color: #7dd3fc; margin-left: 3px; }
      .sr-slots { display: flex; gap: 6px; }
      .sr-slot { flex: 1; display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 4px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); font-size: 10.5px; }
      .sr-slot-active { border-color: #e6b43c; background: rgba(230,180,60,0.18); color: #fef08a; font-weight: 700; }
      .sr-slot-num { font-size: 10px; font-weight: 800; opacity: 0.7; }
      .sr-speed-row { display: flex; align-items: baseline; gap: 8px; margin-bottom: 5px; }
      .sr-speed { font-size: 28px; font-weight: 900; font-family: monospace; line-height: 1; color: #fff; }
      .sr-unit { font-size: 10.5px; color: #94a3b8; font-weight: 700; }
      .sr-gear { font-size: 13px; font-weight: 800; padding: 2px 7px; border-radius: 4px; background: #e6b43c; color: #111; }
      .sr-tag-gold { font-size: 9.5px; font-weight: 800; padding: 2px 5px; border-radius: 3px; background: #f5b700; color: #111; }
      .sr-tag-red { font-size: 9.5px; font-weight: 800; padding: 2px 5px; border-radius: 3px; background: #ef4444; color: #fff; }
      .sr-tag-green { font-size: 9.5px; font-weight: 800; padding: 2px 5px; border-radius: 3px; background: #10b981; color: #052e16; }
      .sr-bar-row { display: flex; align-items: center; gap: 8px; font-size: 10px; font-weight: 700; color: #94a3b8; margin-top: 4px; }
      .sr-bar-row span { width: 48px; }
      .sr-bar { flex: 1; height: 7px; border-radius: 4px; background: rgba(255,255,255,0.12); overflow: hidden; }
      .sr-bar-fill { height: 100%; transition: width 0.08s; }
      .sr-fill-gold { background: linear-gradient(90deg, #d97706, #f5b700); }
      .sr-fill-green { background: linear-gradient(90deg, #059669, #34d399); }
      .sr-modal { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); pointer-events: auto; background: rgba(14, 18, 24, 0.96); border: 1px solid #e6b43c; border-radius: 8px; padding: 14px 16px; box-shadow: 0 18px 50px rgba(0,0,0,0.6); }
      .sr-modal-head { display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 800; color: #f5b700; margin-bottom: 10px; letter-spacing: 0.05em; }
      .sr-map-modal { width: 716px; }
      .sr-map-glance { opacity: 0.82; pointer-events: none; }
      .sr-map-canvas { width: 100%; height: auto; border-radius: 4px; border: 2px solid #8c7a5b; cursor: crosshair; display: block; }
      .sr-map-legend { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 8px; font-size: 10.5px; color: #cbd5e1; }
      .sr-phone-modal { width: 430px; border-color: #34d399; }
      .sr-phone-screen { background: #0f2419; border: 1px solid #10b981; border-radius: 4px; padding: 8px 10px; font-family: monospace; font-size: 11px; color: #6ee7b7; margin-bottom: 10px; }
      .sr-phone-actions { display: flex; flex-direction: column; gap: 6px; }
      .sr-hq-modal { width: 640px; }
      .sr-hq-stats { display: flex; gap: 12px; flex-wrap: wrap; font-size: 11px; padding: 6px 8px; background: rgba(255,255,255,0.06); border-radius: 4px; margin-bottom: 10px; }
      .sr-hq-sec { font-size: 10px; font-weight: 800; color: #94a3b8; margin: 10px 0 5px; letter-spacing: 0.05em; }
      .sr-help { width: 490px; }
      .sr-help-grid { display: grid; grid-template-columns: 140px 1fr; gap: 6px 12px; font-size: 11.5px; }
      .sr-help-tip { margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.12); font-size: 11px; color: #fcd34d; line-height: 1.4; }
      .sr-debug-bar { position: absolute; top: 48px; left: 50%; transform: translateX(-50%); pointer-events: auto; display: flex; align-items: center; gap: 6px; background: rgba(15, 20, 26, 0.92); border: 1px solid #26b5c4; border-radius: 6px; padding: 6px 10px; }
      .sr-dbg-label { font-size: 10px; font-weight: 800; color: #67e8f9; }
      .sr-select { background: #1e293b; color: #f8fafc; border: 1px solid rgba(255,255,255,0.2); border-radius: 4px; font-size: 11px; padding: 3px 6px; }
    `;
    document.head.appendChild(style);
  }
}
