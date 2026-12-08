import { RACK_CATALOG, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { REAL_ESTATE_TIERS } from '../data/economyConfig';
import type {
  CityConfig,
  DebugAngleId,
  DebugTargetId,
  ItemEntity,
  UtilityToolId,
} from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { formatGameClock } from '../modes/economy';
import type { SimSnapshot } from '../sim/simulation';

export interface HudCallbacks {
  onToggleCamera: () => void;
  onProvokeChase: () => void;
  onSetDebugCamera: (target: DebugTargetId | null, angle: DebugAngleId) => void;
  onPhoneWash: () => void;
  onAcceptFreight: () => void;
  onBuyTool: (tool: UtilityToolId) => void;
  onBuySidearm: () => void;
  onBuyRack: (kind: 'money_printer' | 'cyber_bench' | 'power_cooler') => void;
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

/** Event-feed lines are shown for this long after they appear, fading out over the last EVENT_FADE_SEC. */
const EVENT_SHOW_SEC = 6;
const EVENT_FADE_SEC = 1.5;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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
  private keyHints: HTMLDivElement;
  private helpModal: HTMLDivElement;
  private phoneModal: HTMLDivElement;
  private hideoutModal: HTMLDivElement;
  private mapModal: HTMLDivElement;
  private mapCanvas: HTMLCanvasElement;
  private debugBar: HTMLDivElement;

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

    // Top-Left: Current Objective card (freight / raid / waypoint) + fading Event Feed
    this.topLeft = document.createElement('div');
    this.topLeft.className = 'sr-top-left';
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
    `;
    this.root.appendChild(this.topRight);

    // Bottom-Center: keyboard hint strip (keycaps read as hints, not buttons)
    this.keyHints = document.createElement('div');
    this.keyHints.className = 'sr-keyhints';
    this.keyHints.innerHTML = `
      <span class="sr-hint"><kbd>P</kbd>Phone</span>
      <span class="sr-hint"><kbd>M</kbd>Map</span>
      <span class="sr-hint"><kbd>U</kbd>Hideout</span>
      <span class="sr-hint"><kbd>H</kbd>Controls</span>
      ${showDebugButtons ? '<button class="sr-btn sr-btn-sm" id="sr-chase-btn">CHASE</button><button class="sr-btn sr-btn-sm" id="sr-dbg-btn">4-ANGLE [V]</button>' : ''}
    `;
    this.root.appendChild(this.keyHints);
    this.keyHints.querySelector('#sr-chase-btn')?.addEventListener('click', callbacks.onProvokeChase);
    this.keyHints.querySelector('#sr-dbg-btn')?.addEventListener('click', () => this.toggleDebugBar());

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
        <span>HARBOR CITY — FOLDED SCOUTING MAP (Click to pin callout)</span>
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
      <div class="sr-modal-head"><span>HARBOR HEAT '86 // FIELD MANUAL</span><button class="sr-btn sr-btn-sm" id="sr-help-close">CLOSE [H]</button></div>
      <div class="sr-help-grid">
        <div><b>W / S / A / D</b></div><div>Drive / Steer (or Walk + Strafe on foot with Mouse-Look)</div>
        <div><b>SPACE / SHIFT</b></div><div>Handbrake Drift / Turbo Boost (Sprint on foot)</div>
        <div><b>F</b></div><div>Exit / Enter Vehicle (Coupe, Sedan, Armored Van, Box Truck)</div>
        <div><b>E</b></div><div>Interact: Rear Trunk, Pick Up, Heist, Chop Shop, Recycling, Racks, Hideout Cash Drop, Fence</div>
        <div><b>G</b></div><div>Drop / Toss held item</div>
        <div><b>T / Left-Click</b></div><div>Hand Off held item to a nearby driver · Fire 9mm Sidearm on foot</div>
        <div><b>X</b></div><div>Toggle Ski Mask (hides your face; Police flag masked suspects in the City)</div>
        <div><b>P / M / U</b></div><div>Burner Phone [P] · Paper Scouting Map [M] · Hideout Terminal [U]</div>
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

  public isHelpOpen(): boolean {
    return this.helpVisible;
  }

  public isDebugBarOpen(): boolean {
    return this.debugVisible;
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
      <div class="sr-modal-head"><span>HARBOR HEAT '86 BURNER PHONE // ENCRYPTED LINE</span><button class="sr-btn sr-btn-sm" id="sr-p-close">CLOSE [P]</button></div>
      <div class="sr-phone-screen">
        <div>BAY ${c.bayIndex} · CLEAN <b>$${c.cleanCash.toLocaleString()}</b> · DIRTY <b>$${c.dirtyCash.toLocaleString()}</b> · HEAT <b>${c.heat}/5</b></div>
        ${c.activeRaid ? `<div class="sr-tone-alert" style="margin-top:6px">RAID ALERT: ${c.activeRaid.frontName} (${Math.ceil(c.activeRaid.timeRemainingSec)}s)!</div>` : ''}
      </div>
      <div class="sr-phone-actions">
        <button class="sr-btn sr-btn-gold" id="sr-p-freight">HARBOR DISPATCH: ACCEPT FREIGHT / NIGHT-CAB JOB</button>
        <button class="sr-btn" id="sr-p-wash">STREET WASH: $5,000 Dirty -> $2,500 Clean (50%)</button>
        ${c.loanSharkDebt > 0 ? `<button class="sr-btn sr-btn-gold" id="sr-p-debt">PAY LOAN SHARK DEBT ($${c.loanSharkDebt.toLocaleString()} Clean)</button>` : ''}
      </div>
    `;
    this.phoneModal.querySelector('#sr-p-close')?.addEventListener('click', () => this.togglePhone(false));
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
        <span>DEBT: <b style="color:#f87171">$${c.loanSharkDebt.toLocaleString()}</b></span>
        <span>POWER: <b>${c.powerUsed}/${c.powerCapacity}</b></span>
        <span>RACKS: <b>${c.racks.filter((r) => r.kind !== 'power_cooler').length}/${estate.maxRacks}</b></span>
        <span>COOLERS: <b>${c.racks.filter((r) => r.kind === 'power_cooler').length}/3</b></span>
        <span>AI FLEET: <b>${c.aiFleetCount}/${estate.maxAiFleet}</b></span>
      </div>

      <div class="sr-hq-sec">UTILITY BELT &amp; BLACK-MARKET GEAR (DIRTY CASH)</div>
      <div class="sr-action-row">${toolsHtml}
        <button class="sr-btn sr-btn-sm" id="sr-hq-gun">9mm Sidearm ($2,200D) / Refill ($350)</button>
      </div>

      <div class="sr-hq-sec">3D MODULAR HIDEOUT BENCHES &amp; POWER</div>
      <div class="sr-action-row">
        <button class="sr-btn sr-btn-sm" id="sr-rk-print">+ Credit Printer ($${RACK_CATALOG.money_printer.costDirty}D · 2 PWR)</button>
        <button class="sr-btn sr-btn-sm" id="sr-rk-clone">+ Cyber Bench ($${RACK_CATALOG.cyber_bench.costDirty}D · 2 PWR)</button>
        <button class="sr-btn sr-btn-sm" id="sr-rk-cool">+ Power Cooler ($${RACK_CATALOG.power_cooler.costClean}C · +4 PWR)</button>
      </div>

      <div class="sr-hq-sec">CHROME ALLEY FRONTS (LAUNDER DIRTY -> CLEAN CASH)</div>
      <div class="sr-action-row">${frontsHtml}
        <button class="sr-btn sr-btn-sm sr-btn-gold" id="sr-hq-launder">LAUNDER $5,000 VIA OWNED FRONT</button>
      </div>

      <div class="sr-hq-sec">MOTOR TOWN FREIGHT EMPIRE, FLEET &amp; REAL ESTATE</div>
      <div class="sr-action-row">
        <button class="sr-btn sr-btn-sm" id="sr-hq-job">Accept Freight / Taxi Job</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-fleet">Hire AI Fleet Van ($6,500C)</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-respray">Repair &amp; Respray ($800C)</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-bumper">Van Ram Bumper ($2,500C)</button>
        ${nextEstate ? `<button class="sr-btn sr-btn-sm sr-btn-gold" id="sr-hq-estate">Upgrade -> ${nextEstate.name} ($${nextEstate.costClean.toLocaleString()}C)</button>` : ''}
        ${c.loanSharkDebt > 0 ? `<button class="sr-btn sr-btn-sm sr-btn-gold" id="sr-hq-debt">Pay Loan Shark Debt ($${c.loanSharkDebt.toLocaleString()}C)</button>` : ''}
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
    this.hideoutModal.querySelector('#sr-rk-print')?.addEventListener('click', () => this.callbacks.onBuyRack('money_printer'));
    this.hideoutModal.querySelector('#sr-rk-clone')?.addEventListener('click', () => this.callbacks.onBuyRack('cyber_bench'));
    this.hideoutModal.querySelector('#sr-rk-cool')?.addEventListener('click', () => this.callbacks.onBuyRack('power_cooler'));
    this.hideoutModal.querySelector('#sr-hq-launder')?.addEventListener('click', this.callbacks.onLaunderFront);
    this.hideoutModal.querySelector('#sr-hq-job')?.addEventListener('click', () => { this.callbacks.onAcceptFreight(); this.toggleHideout(false); });
    this.hideoutModal.querySelector('#sr-hq-fleet')?.addEventListener('click', this.callbacks.onHireAiFleet);
    this.hideoutModal.querySelector('#sr-hq-respray')?.addEventListener('click', this.callbacks.onRepairRespray);
    this.hideoutModal.querySelector('#sr-hq-bumper')?.addEventListener('click', this.callbacks.onEquipRamBumper);
    this.hideoutModal.querySelector('#sr-hq-estate')?.addEventListener('click', this.callbacks.onUpgradeEstate);
    this.hideoutModal.querySelector('#sr-hq-debt')?.addEventListener('click', this.callbacks.onPayDebt);
    this.hideoutModal.querySelector('#sr-hq-day')?.addEventListener('click', this.callbacks.onEndDay);
  }

  public update(snap: SimSnapshot): void {
    this.latestSnap = snap;

    // Top Compass Bar: heading + district + heat pips + status tags (single line, never wraps)
    const deg = ((Math.atan2(Math.sin(snap.localAgent.yaw), -Math.cos(snap.localAgent.yaw)) * 180) / Math.PI + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cardinal = dirs[Math.round(deg / 45) % 8];
    const heatPips = Array.from({ length: 5 }, (_, i) => `<span class="sr-heat-pip ${i < snap.career.heat ? 'sr-heat-on' : ''}"></span>`).join('');
    const bustHtml = snap.career.bustedTimer > 0.2 ? `<span class="sr-tag-red">BUSTED ${Math.round((snap.career.bustedTimer / 3.5) * 100)}%</span>` : '';

    this.compassBar.innerHTML = `
      <span class="sr-cardinal"><b>${cardinal}</b>${String(Math.round(deg) % 360).padStart(3, '0')}°</span>
      <span class="sr-district" title="${esc(snap.currentDistrict)}">${esc(snap.currentDistrict)}</span>
      <span class="sr-heat-wrap">HEAT ${heatPips}</span>
      ${snap.localAgent.masked ? '<span class="sr-tag-red">MASKED</span>' : ''}
      ${snap.inOutskirts ? '<span class="sr-tag-green">SAFE ZONE</span>' : ''}
      ${bustHtml}
    `;

    // Objective card: what to do now, where it is, how far, which way
    const briefEl = this.topLeft.querySelector('#sr-brief') as HTMLDivElement;
    const fj = snap.career.activeFreightJob;
    const wp = snap.career.pinnedWaypoint;
    const raid = snap.career.activeRaid;
    let objKicker = 'NO ACTIVE JOB';
    let objMain = 'Press <kbd>P</kbd> for work on the phone';
    let objSub = '';
    let objTone = 'idle';
    if (fj) {
      const target = wp ? wp.label.replace(/^[A-Z ]+:\s*/, '') : '';
      const verb = fj.kind === 'taxi' ? (fj.pickedUp ? 'Drop off at' : 'Pick up fare at') : fj.pickedUp ? 'Deliver to' : 'Pick up at';
      objKicker = fj.kind === 'taxi' ? 'NIGHT CAB' : 'FREIGHT JOB';
      objMain = `${verb} <b>${esc(target || 'destination')}</b>`;
      objSub = `${esc(fj.title)} · <span class="sr-obj-pay">$${fj.payoutClean.toLocaleString()}</span>`;
      objTone = 'job';
    } else if (wp) {
      objKicker = 'WAYPOINT';
      objMain = `<b>${esc(wp.label)}</b>`;
      objTone = 'job';
    }
    let navHtml = '';
    if (wp) {
      const dx = wp.x - snap.localAgent.pos.x;
      const dz = wp.z - snap.localAgent.pos.z;
      const dist = Math.hypot(dx, dz);
      const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
      const rel = bearing - deg;
      const distStr = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
      navHtml = `<span class="sr-obj-nav"><span class="sr-obj-arrow" style="transform:rotate(${rel.toFixed(1)}deg)"><svg width="15" height="15" viewBox="0 0 16 16"><path d="M8 1 L14.5 15 L8 11 L1.5 15 Z" fill="currentColor"/></svg></span>${distStr}</span>`;
    }
    briefEl.className = `sr-brief sr-obj-${objTone}`;
    briefEl.innerHTML = `
      <div class="sr-obj-head"><span class="sr-obj-kicker">${objKicker}</span>${navHtml}</div>
      <div class="sr-obj-main">${objMain}</div>
      ${objSub ? `<div class="sr-obj-sub">${objSub}</div>` : ''}
      ${raid ? `<div class="sr-obj-raid">RAID ON ${esc(raid.frontName)} · ${Math.ceil(raid.timeRemainingSec)}s</div>` : ''}
    `;

    // Event feed: newest 3 lines, each fades out a few seconds after it appears
    const logEl = this.topLeft.querySelector('#sr-log') as HTMLDivElement;
    logEl.innerHTML = snap.hud.eventLog
      .filter((e) => e.age < EVENT_SHOW_SEC)
      .slice(0, 3)
      .map((e) => {
        const op = Math.max(0, Math.min(1, (EVENT_SHOW_SEC - e.age) / EVENT_FADE_SEC));
        return `<div class="sr-log-item sr-tone-${e.tone}" style="opacity:${op.toFixed(2)}">${esc(e.text)}</div>`;
      })
      .join('');

    // Top-Right wallet: clock + day, then the two cash figures
    const metaEl = this.topRight.querySelector('#sr-top-meta') as HTMLDivElement;
    const paused = snap.career.clockPausedInOutskirts;
    metaEl.innerHTML = `
      <span class="sr-clock ${paused ? 'sr-clock-held' : ''}" id="sr-clock">${formatGameClock(snap.career)}</span>
      <span class="sr-day">
        <span class="sr-day-num">DAY ${snap.career.day}<small>/5</small></span>
        ${paused ? '<span class="sr-held-tag" title="The work-day clock only runs in the City">❚❚ HELD</span>' : ''}
      </span>
    `;

    const fundsEl = this.topRight.querySelector('#sr-funds') as HTMLDivElement;
    const debt = snap.career.loanSharkDebt;
    fundsEl.innerHTML = `
      <div class="sr-fund-row"><span class="sr-fund-label sr-lbl-clean">CLEAN</span><b class="sr-cash-clean">$${snap.career.cleanCash.toLocaleString()}</b></div>
      <div class="sr-fund-row"><span class="sr-fund-label sr-lbl-dirty">DIRTY</span><b class="sr-cash-dirty">$${snap.career.dirtyCash.toLocaleString()}</b></div>
      <div class="sr-fund-foot"><span>RENT $${snap.career.dailyRent.toLocaleString()}${debt > 0 ? ` · <span class="sr-debt">DEBT $${debt.toLocaleString()}</span>` : ''}</span><span>BAY ${snap.career.bayIndex}${snap.peerCount > 1 ? ` · ${snap.peerCount} ON` : ''}</span></div>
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
        let sub = '—';
        if (it) {
          if (it.kind === 'sidearm') sub = `${it.label.replace(/\bStreet\s+/i, '')} · ${it.ammo ?? 0} rds`;
          else sub = it.label;
        }
        return `<div class="sr-slot ${active ? 'sr-slot-active' : ''} ${it ? '' : 'sr-slot-empty'}"><span class="sr-slot-num">${idx + 1}</span><span class="sr-slot-label">${esc(sub)}</span></div>`;
      })
      .join('');

    const beltBadges = (Object.keys(snap.localAgent.utilityBelt) as UtilityToolId[])
      .filter((k) => snap.localAgent.utilityBelt[k])
      .map((k) => `<span class="sr-belt-pill">${k.toUpperCase()}</span>`)
      .join('');

    this.bottomLeft.innerHTML = `
      <div class="sr-sec-title"><span>HANDS</span>${beltBadges ? `<span class="sr-belt">${beltBadges}</span>` : ''}</div>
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
        <div class="sr-sec-title"><span>${spec.name.toUpperCase()}</span><span>TRUNK ${v.trunkSlots.length}/${spec.trunkCapacity}</span></div>
        <div class="sr-speed-row">
          <span class="sr-speed">${String(kmh).padStart(3, '0')}</span>
          <span class="sr-unit">KM/H</span>
          <span class="sr-gear">${gearLabel}</span>
          ${v.hasRamBumper ? '<span class="sr-tag-gold">RAM</span>' : ''}
          ${v.disabled ? '<span class="sr-tag-red">DISABLED</span>' : ''}
        </div>
        <div class="sr-bar-row"><span>BOOST</span><div class="sr-bar"><div class="sr-bar-fill sr-fill-gold" style="width:${Math.round(v.boost)}%"></div></div></div>
        <div class="sr-bar-row"><span>ARMOR</span><div class="sr-bar"><div class="sr-bar-fill sr-fill-green" style="width:${hpPct}%"></div></div></div>
      `;
    } else {
      const hp = Math.round(snap.localAgent.health);
      this.bottomRight.innerHTML = `
        <div class="sr-sec-title"><span>${snap.localAgent.insideBuildingId ? 'INTERIOR' : 'ON FOOT'}</span><span>HP ${hp}%</span></div>
        <div class="sr-bar-row"><span>HEALTH</span><div class="sr-bar"><div class="sr-bar-fill sr-fill-green" style="width:${Math.max(0, Math.min(100, hp))}%"></div></div></div>
      `;
    }

    if (this.mapOpen) this.drawScoutingMap(snap);

    // Live-refresh Hideout & Brick Phone modals whenever relevant state changes (no stale UI!)
    if (this.hideoutOpen || this.phoneOpen) {
      const c = snap.career;
      const beltSig = Object.values(snap.localAgent.utilityBelt).join('');
      const raidSec = c.activeRaid ? Math.ceil(c.activeRaid.timeRemainingSec) : 0;
      const sig = `${c.cleanCash}|${c.dirtyCash}|${c.loanSharkDebt}|${c.day}|${c.powerUsed}/${c.powerCapacity}|${c.racks.length}|${c.ownedFrontIds.length}|${c.aiFleetCount}|${c.aiFleetSmuggling}|${c.realEstateTier}|${beltSig}|${raidSec}`;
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
      .sr-hud { --hh-panel: rgba(22, 14, 40, 0.74); --hh-edge: rgba(255, 140, 200, 0.22); --hh-ink: #fdf3e7; --hh-dim: #b9a9cc; --hh-gold: #ffd23f; --hh-pink: #ff4f9a; --hh-cyan: #45d6ff; --hh-mint: #4ff0b0;
        --hh-stripe: linear-gradient(90deg, #ffd23f 0 20%, #ff8a3d 20% 40%, #ff4f9a 40% 60%, #a855f7 60% 80%, #45d6ff 80% 100%);
        --hh-display: 'Arial Black', 'Helvetica Neue', Impact, sans-serif; --hh-body: 'Century Gothic', 'Futura', 'Trebuchet MS', sans-serif; --hh-mono: 'Consolas', 'Lucida Console', 'Courier New', monospace; font-family: var(--hh-body); }
      .sr-hud kbd { display: inline-block; min-width: 17px; padding: 1px 4px 2px; margin: 0 2px; border-radius: 3px; background: linear-gradient(#fdf3e7, #d9cbbd); color: #1c1030; font: 800 10px/1.2 var(--hh-mono); text-align: center; box-shadow: 0 2px 0 #7d6c8f; vertical-align: 1px; }
      .sr-clock { font-family: var(--hh-mono); font-size: 24px; font-weight: 700; letter-spacing: 1px; line-height: 1; color: #ff6a3d; background: #120a08; border: 1px solid rgba(255,106,61,0.35); border-radius: 3px; padding: 4px 7px 3px; text-shadow: 0 0 6px rgba(255,90,40,0.85); }
      .sr-clock-held { color: #b65a3e; text-shadow: none; }
      .sr-compass { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 12px; white-space: nowrap; background: var(--hh-panel); backdrop-filter: blur(4px); border: 1px solid var(--hh-edge); border-radius: 3px; padding: 6px 14px 7px; font-size: 11px; font-weight: 700; overflow: hidden; }
      .sr-compass::after, .sr-panel::before, .sr-brief::before, .sr-modal::before { content: ''; position: absolute; left: 0; right: 0; height: 3px; background: var(--hh-stripe); }
      .sr-compass::after { bottom: 0; }
      .sr-panel::before, .sr-brief::before, .sr-modal::before { top: 0; }
      .sr-cardinal { color: var(--hh-dim); font-family: var(--hh-mono); font-size: 11px; }
      .sr-cardinal b { color: var(--hh-gold); font-size: 13px; margin-right: 4px; }
      .sr-district { color: var(--hh-ink); font-family: var(--hh-display); font-style: italic; font-size: 12px; letter-spacing: 0.06em; }
      .sr-heat-wrap { display: flex; align-items: center; gap: 3px; color: var(--hh-dim); font-size: 10px; letter-spacing: 0.08em; }
      .sr-heat-pip { width: 9px; height: 9px; border-radius: 1px; background: rgba(255,255,255,0.14); margin-left: 1px; }
      .sr-heat-on { background: #ff3b3b; box-shadow: 0 0 6px #ff3b3b; }
      .sr-panel { position: absolute; pointer-events: auto; background: var(--hh-panel); backdrop-filter: blur(4px); border: 1px solid var(--hh-edge); border-radius: 3px; padding: 10px 11px 8px; box-shadow: 0 4px 18px rgba(0,0,0,0.3); overflow: hidden; }
      .sr-top-left { position: absolute; top: 14px; left: 14px; width: 300px; pointer-events: none; }
      .sr-top-right { top: 14px; right: 14px; width: 196px; }
      .sr-bottom-left { bottom: 14px; left: 14px; width: 360px; }
      .sr-bottom-right { bottom: 14px; right: 14px; width: 220px; }
      .sr-mode-row, .sr-action-row { display: flex; gap: 5px; flex-wrap: wrap; }
      .sr-btn { background: rgba(45, 34, 70, 0.92); color: #f3e8ff; border: 1px solid rgba(255,255,255,0.16); border-radius: 3px; padding: 5px 8px; font-size: 10.5px; font-weight: 700; letter-spacing: 0.03em; cursor: pointer; font-family: var(--hh-body); }
      .sr-btn:hover { background: rgba(80, 56, 120, 0.98); }
      .sr-btn-active { background: #ffd23f; color: #1c1030; border-color: #ffe48a; }
      .sr-btn-sm { padding: 4px 7px; font-size: 10px; }
      .sr-btn-gold { background: #ffd23f; color: #1c1030; }
      .sr-brief { position: relative; overflow: hidden; background: var(--hh-panel); backdrop-filter: blur(4px); border: 1px solid var(--hh-edge); border-radius: 3px; padding: 10px 12px 9px; box-shadow: 0 4px 18px rgba(0,0,0,0.3); }
      .sr-obj-idle { opacity: 0.78; padding: 8px 11px 7px; }
      .sr-obj-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 3px; white-space: nowrap; }
      .sr-obj-kicker { font-family: var(--hh-display); font-style: italic; font-size: 10px; letter-spacing: 0.12em; color: #1c1030; background: var(--hh-pink); padding: 1px 6px; border-radius: 2px; }
      .sr-obj-idle .sr-obj-kicker { background: rgba(255,255,255,0.16); color: var(--hh-dim); }
      .sr-obj-nav { display: flex; align-items: center; gap: 6px; font-family: var(--hh-mono); font-size: 14px; font-weight: 700; color: var(--hh-cyan); text-shadow: 0 0 6px rgba(69,214,255,0.5); }
      .sr-obj-arrow { display: inline-flex; width: 15px; height: 15px; line-height: 0; color: var(--hh-gold); text-shadow: 0 0 6px rgba(255,210,63,0.6); }
      .sr-obj-main { font-size: 14px; line-height: 1.25; color: var(--hh-ink); }
      .sr-obj-main b { color: var(--hh-gold); font-weight: 700; }
      .sr-obj-idle .sr-obj-main { font-size: 12px; color: var(--hh-dim); }
      .sr-obj-sub { margin-top: 3px; font-size: 10.5px; color: var(--hh-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sr-obj-pay { color: var(--hh-mint); font-family: var(--hh-mono); font-weight: 700; }
      .sr-obj-raid { margin-top: 6px; padding: 3px 6px; font-family: var(--hh-display); font-size: 10.5px; letter-spacing: 0.06em; color: #fff; background: #d6223b; border-radius: 2px; }
      .sr-log { margin-top: 6px; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
      .sr-log-item { max-width: 300px; font-size: 11px; line-height: 1.3; padding: 3px 8px; border-radius: 2px; background: rgba(22, 14, 40, 0.68); text-shadow: 0 1px 1px rgba(0,0,0,0.6); transition: opacity 0.2s; }
      .sr-tone-gold { color: #ffe27a; border-left: 3px solid #ffd23f; }
      .sr-tone-alert { color: #ffb3b3; border-left: 3px solid #ff3b3b; }
      .sr-tone-success { color: #8ff5cb; border-left: 3px solid #4ff0b0; }
      .sr-tone-info { color: #e7dcf5; border-left: 3px solid #a855f7; }
      .sr-top-meta { display: flex; align-items: center; gap: 9px; margin-bottom: 7px; }
      .sr-day { display: flex; flex-direction: column; gap: 2px; line-height: 1; }
      .sr-day-num { font-family: var(--hh-display); font-style: italic; font-size: 13px; color: var(--hh-ink); letter-spacing: 0.04em; }
      .sr-day-num small { font-size: 10px; color: var(--hh-dim); }
      .sr-held-tag { font-size: 8.5px; font-weight: 700; letter-spacing: 0.1em; color: var(--hh-gold); }
      .sr-funds { display: flex; flex-direction: column; gap: 2px; }
      .sr-fund-row { display: flex; align-items: baseline; justify-content: space-between; font-size: 16px; font-family: var(--hh-mono); }
      .sr-fund-label { font-family: var(--hh-body); font-size: 9.5px; font-weight: 700; letter-spacing: 0.12em; color: var(--hh-dim); padding-left: 7px; border-left: 3px solid; }
      .sr-lbl-clean { border-color: var(--hh-mint); } .sr-lbl-dirty { border-color: var(--hh-gold); }
      .sr-cash-clean { color: var(--hh-mint); } .sr-cash-dirty { color: var(--hh-gold); }
      .sr-fund-foot { display: flex; justify-content: space-between; margin-top: 5px; padding-top: 4px; border-top: 1px solid rgba(255,255,255,0.1); font-size: 9.5px; font-weight: 700; letter-spacing: 0.05em; color: var(--hh-dim); white-space: nowrap; }
      .sr-debt { color: #ff8a8a; }
      .sr-keyhints { position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%); display: flex; gap: 12px; align-items: center; white-space: nowrap; font-size: 10.5px; font-weight: 700; letter-spacing: 0.05em; color: rgba(253,243,231,0.78); text-shadow: 0 1px 2px rgba(0,0,0,0.85); }
      .sr-keyhints .sr-btn { pointer-events: auto; }
      .sr-hint { display: inline-flex; align-items: center; gap: 3px; text-transform: uppercase; }
      .sr-prompt { position: absolute; bottom: 52px; left: 50%; transform: translateX(-50%); max-width: 560px; text-align: center; background: var(--hh-panel); border: 1px solid var(--hh-gold); color: #ffe9a8; padding: 7px 16px; border-radius: 3px; font-size: 12.5px; font-weight: 700; transition: opacity 0.15s; box-shadow: 0 0 0 1px rgba(0,0,0,0.3), 0 4px 16px rgba(0,0,0,0.35); }
      .sr-sec-title { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 9.5px; font-weight: 700; color: var(--hh-dim); margin-bottom: 6px; letter-spacing: 0.1em; white-space: nowrap; }
      .sr-belt { display: flex; gap: 3px; }
      .sr-belt-pill { padding: 1px 5px; border-radius: 2px; background: rgba(69,214,255,0.16); color: #9be8ff; letter-spacing: 0.05em; }
      .sr-slots { display: flex; gap: 5px; }
      .sr-slot { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; padding: 5px 7px; border-radius: 2px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); font-size: 10.5px; }
      .sr-slot-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sr-slot-empty { color: rgba(255,255,255,0.35); }
      .sr-slot-active { flex: 1.7; border-color: var(--hh-gold); background: rgba(255,210,63,0.16); color: #ffe9a8; font-weight: 700; }
      .sr-slot-num { font-family: var(--hh-mono); font-size: 10px; font-weight: 800; color: var(--hh-pink); }
      .sr-speed-row { display: flex; align-items: baseline; gap: 7px; margin-bottom: 4px; }
      .sr-speed { font-family: var(--hh-mono); font-size: 30px; font-weight: 700; line-height: 1; color: #ff6a3d; text-shadow: 0 0 8px rgba(255,90,40,0.7); }
      .sr-unit { font-size: 9.5px; color: var(--hh-dim); font-weight: 700; letter-spacing: 0.1em; }
      .sr-gear { font-family: var(--hh-display); font-style: italic; font-size: 13px; padding: 1px 7px; border-radius: 2px; background: var(--hh-gold); color: #1c1030; }
      .sr-tag-gold { font-size: 9.5px; font-weight: 800; padding: 2px 5px; border-radius: 2px; background: var(--hh-gold); color: #1c1030; }
      .sr-tag-red { font-size: 9.5px; font-weight: 800; padding: 2px 5px; border-radius: 2px; background: #e11d48; color: #fff; letter-spacing: 0.06em; }
      .sr-tag-green { font-size: 9.5px; font-weight: 800; padding: 2px 5px; border-radius: 2px; background: var(--hh-mint); color: #062a1c; letter-spacing: 0.06em; }
      .sr-bar-row { display: flex; align-items: center; gap: 8px; font-size: 9.5px; font-weight: 700; letter-spacing: 0.08em; color: var(--hh-dim); margin-top: 4px; }
      .sr-bar-row span { width: 48px; }
      .sr-bar { flex: 1; height: 6px; border-radius: 1px; background: rgba(255,255,255,0.1); overflow: hidden; }
      .sr-bar-fill { height: 100%; transition: width 0.08s; }
      .sr-fill-gold { background: linear-gradient(90deg, #ff8a3d, #ffd23f); }
      .sr-fill-green { background: linear-gradient(90deg, #1fbf85, #4ff0b0); }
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
