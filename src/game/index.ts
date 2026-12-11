import { createNorthExchange } from './data/northExchange';
import * as THREE from 'three';
import type { DebugAngleId, DebugTargetId, PlayerInput } from './data/types';
import { CameraRig } from './render/cameraRig';
import { easeObjectFade, OCCLUDER_ALPHA } from './render/occlusionFade';
import {
  addOccludedSilhouette,
  createAgentRig,
  createItemRig,
  createRemotePeerRig,
  createVehicleRig,
  syncAgentRig,
  syncItemRig,
  syncVehicleRig,
  type AgentRig,
  type ItemRig,
  type VehicleRig,
} from './render/entityMeshes';
import { GameHUD } from './render/hud';
import { FeedbackFx } from './render/feedbackFx';
import { GunFx } from './render/gunFx';
import { LOOK_SENS_X, LOOK_SENS_Y, PITCH_LIMIT } from './sim/agentPhysics';
import { bindAudioUnlock } from './audio/sfxPlayer';
import { buildCityScene } from './render/sceneBuilder';
import { createInteriorLightPool } from './render/interiorLightPool';
import { createPostFx, createSkyDome, createTimeOfDayLighting } from './render/atmosphere';
import { gameHours } from './modes/economy';
import { createEmptyPlayerInput } from './sim/botAI';
import { GameSimulation } from './sim/simulation';
import { createCameraCollisionWorld } from './render/cameraCollision';
import { AgentHarness } from './harness/agentHarness';
import { runCommand, type CommandResponse, type HarnessCommand } from './harness/commands';
import { PoseInterpolator } from './render/poseInterpolation';
import { batchStaticMeshes } from './render/staticBatcher';
import { GpsMinimap } from './render/gpsMinimap';

export type HudPanelId = 'phone' | 'hideout' | 'map' | 'help' | 'debug';

declare global {
  interface Window {
    __HARBOR_HEAT_DEBUG__?: {
      setVerificationView: (target: DebugTargetId | null, angle?: DebugAngleId) => void;
      /** Capture hook: free camera pose [x,y,z,lookX,lookY,lookZ] or null to release */
      setFreePose: (pose: number[] | null) => void;
      /** Set the in-game clock (and so the lighting) to an hour (0-24); null leaves the clock running as is */
      setHour: (hour: number | null) => void;
      setHudVisible: (visible: boolean) => void;
      resetWorld: () => void;
      setHeat: (heat: number) => void;
      toggleMap: (open: boolean) => void;
      teleportLocalCar: (x: number, y: number, z: number, yaw?: number) => void;
      getSpatialReport: () => unknown;
      /** Test hook: the render camera's world position and look direction [x,y,z,dx,dy,dz] */
      getCameraPose: () => number[];
      getStateSummary: () => unknown;
      renderNow: () => void;
      /** Freeze real-time sim stepping (rendering continues) — for deterministic captures */
      setPaused: (paused: boolean) => void;
      /** Run an agent-harness command (see src/game/harness/commands.ts) against the live sim */
      runCommand: (cmd: HarnessCommand) => CommandResponse;
      /** Open exactly one HUD panel (or close all with null) */
      openPanel: (panel: HudPanelId | null) => void;
      /** Smoothness probe: per-frame timing and rendered motion since the last call (oldest first), then cleared */
      takeFrameStats: () => FrameStat[];
    };
  }
}

/** One rendered frame, as recorded by the smoothness probe. */
export interface FrameStat {
  /** Wall-clock time since the previous frame (ms) */
  dtMs: number;
  /** Fixed 60 Hz sim steps run before this frame */
  steps: number;
  /** Main-thread time spent on this frame: sim steps, scene sync and render submission (ms) */
  cpuMs: number;
  /** Draw calls and triangles submitted this frame (all passes, shadows included) */
  calls: number;
  triangles: number;
  /** Rendered position of the local vehicle (or agent) and of the camera */
  subject: [number, number, number];
  cam: [number, number, number];
}

export function mountHarborHeatGame(container: HTMLElement): () => void {
  const params = new URLSearchParams(window.location.search);
  // Harbor City (the North Exchange map) is the default (#176). The old town stays under ?district=legacy, solo
  // and on its old save, for comparison until it's removed.
  const legacy = params.get('district') === 'legacy';
  const careerProfile = legacy ? undefined : 'north-exchange';
  const roomId = legacy ? 'harbor-heat-legacy' : params.get('room') || 'harbor-heat-01';
  const wsUrl = legacy ? undefined : params.get('ws') || undefined;
  const showDebug = params.get('debug') === '1';

  // 1. Initialize Simulation
  const preferredBay = !legacy && params.has('bay') ? Number(params.get('bay')) : undefined;
  const sim = new GameSimulation(roomId, wsUrl, legacy ? undefined : createNorthExchange(), careerProfile, preferredBay);

  // 2. Three.js WebGL Renderer with warm golden-hour harbor atmosphere
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  container.appendChild(renderer.domElement);
  // counted per frame (all passes together) by the smoothness probe; reset at the start of each frame
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const skyDome = createSkyDome();
  scene.add(skyDome);
  const lighting = createTimeOfDayLighting(scene, renderer, skyDome);
  // Lighting always follows the in-game day clock, so the HUD clock and the sky never disagree.
  // ?hour=19.5 (captures/debug) sets that clock to the hour instead of pinning the sky separately.
  const setClockHour = (hour: number) => {
    if (!Number.isFinite(hour)) return;
    const frac = ((((hour - 6) % 24) + 24) % 24) / 24;
    sim.career.dayTimeSec = frac * sim.career.dayLengthSec;
  };
  if (params.get('hour') !== null) setClockHour(Number(params.get('hour')));
  const updateLighting = () => {
    const focus = sim.getLocalAgent().pos;
    lighting.update(gameHours(sim.career), new THREE.Vector3(focus.x, 0, focus.z));
  };

  // 3. Build Two-Zone Bay Map from declarative CityConfig
  const cityScene = buildCityScene(sim.city);
  // Merge the static city into a few hundred batches (?batch=0 skips it, for A/B checks). Every handle the
  // game animates at runtime (beacons, waypoint, racks, bridge gantries) stays a separate object.
  if (params.get('batch') !== '0') {
    const stats = batchStaticMeshes(cityScene.root, [cityScene.secretBeacons, cityScene.rackGroup, cityScene.bridgeHandles]);
    if (params.get('debug') === '1') console.info('[staticBatcher]', stats);
  }
  // Interior point lights are drawn through a fixed pool of the nearest ones (#130; ?lightpool=0 for A/B checks)
  const interiorLights = params.get('lightpool') === '0' ? null : createInteriorLightPool(cityScene.root);
  scene.add(cityScene.root);

  // 4. Camera Rig & Diegetic HUD
  const cameraRig = new CameraRig((container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight));
  const postFx = createPostFx(renderer, scene, cameraRig.camera);
  cameraRig.setCollisionWorld(createCameraCollisionWorld(sim.city, [...sim.staticColliders, ...sim.props.cameraBoxes], () => sim.vehicles, () => sim.career.blockedBridgeIds));
  const hud = new GameHUD(
    container,
    sim.city,
    {
      onToggleCamera: () => {
        const m = cameraRig.togglePlayMode();
        sim.sandbox.pushEvent(`Camera: ${m.toUpperCase()} VIEW`, 'info');
      },
      onProvokeChase: () => sim.provokeBotChase(),
      onSetDebugCamera: (target, angle) => cameraRig.setVerificationView(target, angle),
      onAcceptFreight: () => sim.hideoutAcceptFreightJob(),
      onBuyTool: (tool) => sim.hideoutBuyTool(tool),
      onBuySidearm: () => sim.hideoutBuySidearm(),
      onBuyRack: (kind) => sim.hideoutBuyRack(kind),
      onBuyFront: (frontId) => sim.hideoutBuyFront(frontId),
      onUpgradeEstate: () => sim.hideoutUpgradeRealEstate(),
      onHireAiFleet: () => sim.hideoutHireAiFleet(),
      onToggleSmuggling: () => sim.hideoutToggleSmuggling(),
      onRepairRespray: () => sim.hideoutRepairAndRespray(),
      onEquipRamBumper: () => sim.hideoutEquipRamBumper(),
      onPayDebt: () => sim.payDebt(),
      onTakeStash: () => sim.hideoutTakeStash(),
      onTakeHidden: () => sim.hideoutTakeHidden(),
      onEndDay: () => sim.hideoutEndDayAndPayRent(),
    },
    showDebug
  );
  // Corner GPS minimap with the road route to the pinned waypoint; [M] expands it to the full city (ADR-011)
  const gps = new GpsMinimap(container, sim.city, (point) => sim.setPinnedWaypoint(point));

  const feedbackFx = new FeedbackFx(scene, container);
  postFx.addEffect(feedbackFx.speedPass);
  const gunFx = new GunFx(scene, container, (radians) => cameraRig.kick(radians));
  let overlaysVisible = true;
  bindAudioUnlock();

  const vehicleRigs = new Map<string, VehicleRig>();
  const agentRigs = new Map<string, AgentRig>();
  const itemRigs = new Map<string, ItemRig>();
  const peerMeshes = new Map<string, THREE.Group>();

  // 5. Keyboard + Mouse-Look Input Tracking
  const keys = new Set<string>();
  const edgePress = new Set<string>();
  const drivingKeys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
  let mouseLookX = 0;
  let mouseLookY = 0;
  let fireRequested = false;
  /** Right mouse held: aim on foot (only while the mouse is captured; otherwise right-drag looks around) */
  let aimHeld = false;
  const pointerLocked = () => document.pointerLockElement === renderer.domElement;
  /** Keys typed into a form field belong to the field, not the game. */
  const typingInto = (t: EventTarget | null) =>
    t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
  /**
   * Every key belongs to the game except Esc (releases the mouse, leaves full screen) and F5 (reload); F11 is handled below as the
   * game's own full screen. Browser-reserved combos (Ctrl+W/T/N) only reach the game in that full screen, through
   * Keyboard Lock; OS shortcuts (Alt+Tab, Win) never do (#138).
   */
  const keepFromBrowser = (e: KeyboardEvent) => {
    if (e.code === 'Escape' || e.code === 'F5') return;
    e.preventDefault();
  };
  /** F11: our own full screen, so Keyboard Lock can hand Ctrl+W, Alt, Tab and friends to the game (Chrome/Edge, #138). */
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
      return;
    }
    void document.documentElement.requestFullscreen?.().then(() => {
      const kb = (navigator as Navigator & { keyboard?: { lock?: () => Promise<void> } }).keyboard;
      void kb?.lock?.().catch(() => {});
      renderer.domElement.requestPointerLock?.();
    }).catch(() => {});
  };
  const onFullscreenChange = () => {
    if (!document.fullscreenElement) (navigator as Navigator & { keyboard?: { unlock?: () => void } }).keyboard?.unlock?.();
  };
  // Without a captured mouse there is no mouse-look: say how to get it (hidden in automated captures).
  const captureHint = document.createElement('div');
  captureHint.textContent = 'CLICK TO PLAY  \u00b7  F11 FULL SCREEN';
  captureHint.style.cssText = 'position:absolute;left:50%;top:58%;transform:translateX(-50%);padding:7px 14px;background:rgba(17,10,31,0.88);color:#fdf3e7;font:700 13px/1 sans-serif;letter-spacing:0.14em;border-left:5px solid #ffd23f;pointer-events:none;z-index:5;display:none';
  container.appendChild(captureHint);
  const showCaptureHint = !navigator.webdriver;
  const updateCaptureHint = () => {
    const show = showCaptureHint && !pointerLocked() && !gps.open && !hud.isAnyModalBlockingPointer();
    captureHint.style.display = show ? 'block' : 'none';
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (typingInto(e.target)) return;
    const code = e.code;
    keepFromBrowser(e);
    if (code === 'F11') {
      if (!e.repeat) toggleFullscreen();
      return;
    }
    if (code === 'KeyM') {
      e.preventDefault();
      if (e.repeat) return;
      if (!gps.open) {
        document.exitPointerLock?.();
        hud.togglePhone(false);
        hud.toggleHideout(false);
      }
      gps.toggleOverlay();
      return;
    }
    if (gps.open) {
      if (code === 'Escape') {
        e.preventDefault();
        gps.toggleOverlay(false);
      } else if (sim.getLocalVehicle() && drivingKeys.has(code)) {
        e.preventDefault();
        keys.add(code);
      }
      return;
    }
    if (!keys.has(code)) {
      edgePress.add(code);
      if (code === 'KeyC') cameraRig.togglePlayMode();
      if (code === 'KeyH') hud.toggleHelp();
      if (code === 'KeyV') hud.toggleDebugBar();
      if (code === 'KeyP') hud.togglePhone();
      if (code === 'KeyU') hud.toggleHideout();
      if (code === 'Escape') {
        hud.togglePhone(false);
        hud.toggleHideout(false);
      }
      // A menu needs the cursor: release the mouse while one is open; the next click into the game recaptures it.
      if (hud.isAnyModalBlockingPointer()) document.exitPointerLock?.();
    }
    keys.add(code);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
    if (!typingInto(e.target)) keepFromBrowser(e); // e.g. a lone Alt release would focus the browser menu
  };
  // Alt-tab or a browser popup: drop held keys so nothing stays pressed (a stuck W drives off on its own).
  const onBlur = () => {
    keys.clear();
    aimHeld = false;
  };
  const onMouseMove = (e: MouseEvent) => {
    if (pointerLocked() || (e.buttons & 2) !== 0) {
      mouseLookX += e.movementX;
      mouseLookY += e.movementY;
    }
  };
  const onMouseDown = (e: MouseEvent) => {
    if (e.target !== renderer.domElement || hud.isAnyModalBlockingPointer()) return;
    if (e.button === 0) {
      // One click captures the mouse, on foot or driving, and it stays captured in and out of cars until Esc (#138).
      // Once captured, left-click fires on foot.
      if (!pointerLocked()) renderer.domElement.requestPointerLock?.();
      else if (!sim.getLocalVehicle()) fireRequested = true;
    } else if (e.button === 2 && pointerLocked()) {
      aimHeld = true;
    }
  };
  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) aimHeld = false;
  };
  // Right mouse is aim: never pop the browser's context menu over the game.
  const onContextMenu = (e: MouseEvent) => e.preventDefault();
  const onPointerLockChange = () => {
    if (!pointerLocked()) aimHeld = false;
    updateCaptureHint();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  renderer.domElement.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  renderer.domElement.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  window.addEventListener('blur', onBlur);

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    postFx.setSize(w, h);
    cameraRig.setAspect(w / h);
  };
  window.addEventListener('resize', onResize);

  const readInput = (): PlayerInput => {
    const inp = createEmptyPlayerInput();
    const modalBlocks = hud.phoneOpen || hud.hideoutOpen || gps.open;
    const drivingWithMap = gps.open && sim.getLocalVehicle() !== null;
    if (!modalBlocks || drivingWithMap) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) inp.throttle += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) inp.throttle -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inp.steer -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inp.steer += 1;
      inp.handbrake = keys.has('Space');
    }
    if (!modalBlocks) {
      inp.strafe = inp.steer;
      inp.lookDeltaX = mouseLookX;
      inp.lookDeltaY = mouseLookY;
      // Driving, the chase camera follows the car; hold Alt to swing it around with the mouse (#138)
      cameraRig.setVehicleFreeLook(Boolean(sim.getLocalVehicle()) && (keys.has('AltLeft') || keys.has('AltRight')), mouseLookX, mouseLookY);
      // Shift sprints on foot; in a car it does nothing (no nitro, #135)
      inp.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
      inp.shiftUp = edgePress.has('KeyQ');
      inp.shiftDown = edgePress.has('KeyZ');
      inp.enterExitVehicle = edgePress.has('KeyF');
      inp.interact = edgePress.has('KeyE');
      inp.drop = edgePress.has('KeyG');
      inp.trade = edgePress.has('KeyT');
      inp.toggleMask = edgePress.has('KeyX');
      const onFoot = !sim.getLocalVehicle();
      // On foot: Space jumps, left-click fires, right-click (held) aims. In a car Space is the handbrake.
      inp.jump = onFoot && edgePress.has('Space');
      inp.aim = onFoot && aimHeld;
      inp.fireSidearm = onFoot && fireRequested;
      if (inp.fireSidearm) {
        // Shots go where the crosshair (screen centre) points: send the camera ray.
        const cam = cameraRig.camera;
        const dir = cam.getWorldDirection(new THREE.Vector3());
        inp.aimOrigin = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
        inp.aimDir = { x: dir.x, y: dir.y, z: dir.z };
      }
      inp.recover = edgePress.has('KeyR');
      inp.lockCar = edgePress.has('KeyK');
      if (edgePress.has('Digit1')) inp.selectSlot = 0;
      if (edgePress.has('Digit2')) inp.selectSlot = 1;
      if (edgePress.has('Digit3')) inp.selectSlot = 2;
    }
    mouseLookX = 0;
    mouseLookY = 0;
    fireRequested = false;
    updateCaptureHint();
    edgePress.clear();
    return inp;
  };

  // Cars and people are drawn between their last two sim poses, so motion is even at any refresh rate.
  const poses = new PoseInterpolator();
  const noInterp = params.get('interp') === '0';

  const syncSceneMeshes = () => {
    const snap = sim.getSnapshot();

    // Sync vehicles
    const activeVehIds = new Set(snap.vehicles.map((v) => v.id));
    for (const [id, rig] of vehicleRigs) {
      if (!activeVehIds.has(id)) {
        scene.remove(rig.root);
        vehicleRigs.delete(id);
      }
    }
    for (const v of snap.vehicles) {
      let rig = vehicleRigs.get(v.id);
      if (!rig) {
        rig = createVehicleRig(v);
        scene.add(rig.root);
        vehicleRigs.set(v.id, rig);
      }
      syncVehicleRig(rig, poses.vehicle(v), sim.elapsedSec);
      const ghost = cameraRig.occludingVehicleIds.has(v.id) && v.id !== cameraRig.trunkShotVehicleId;
      easeObjectFade(rig.root, ghost ? OCCLUDER_ALPHA : 1);
    }

    // Sync agents
    const activeAgentIds = new Set(snap.agents.map((a) => a.id));
    for (const [id, rig] of agentRigs) {
      if (!activeAgentIds.has(id)) {
        scene.remove(rig.root);
        agentRigs.delete(id);
      }
    }
    const bulkIds = new Set(snap.items.filter((i) => i.category === 'bulk' && i.holderId).map((i) => i.id));
    for (const a of snap.agents) {
      let rig = agentRigs.get(a.id);
      if (!rig) {
        rig = createAgentRig(a.suitColor, a.tieColor);
        if (a.isLocal) addOccludedSilhouette(rig);
        scene.add(rig.root);
        agentRigs.set(a.id, rig);
      }
      const held = a.slots[a.activeSlot];
      if (a.isLocal) cameraRig.carryingBulk = held !== null && bulkIds.has(held);
      syncAgentRig(rig, poses.agent(a, a.isLocal), cameraRig.hidesLocalBody, held !== null && bulkIds.has(held), gunFx.gunPose(a, snap, sim.elapsedSec));
      // In the loading shot, once the load is in, the player steps out of the picture so the hold reads clearly.
      if (a.isLocal && cameraRig.isTrunkShot && !held) rig.root.visible = false;
    }

    // Sync physical items
    const activeItemIds = new Set(snap.items.map((i) => i.id));
    for (const [id, rig] of itemRigs) {
      if (!activeItemIds.has(id)) {
        scene.remove(rig.root);
        itemRigs.delete(id);
      }
    }
    for (const item of snap.items) {
      let rig = itemRigs.get(item.id);
      if (!rig) {
        rig = createItemRig(item);
        scene.add(rig.root);
        itemRigs.set(item.id, rig);
      }
      syncItemRig(rig, item, snap.items);
    }
    gunFx.placeHeldPistols(snap, itemRigs, agentRigs);
    // Carry / trunk placement, pickup + load cues, payout popup, exhaust and tyre puffs
    // Cargo, carried loads and effects are placed from the same interpolated poses the rigs are drawn with,
    // so a carried pallet stays in the player's hands instead of trailing the body by a sim step.
    const drawnSnap = poses.alpha >= 1 ? snap : {
      ...snap,
      agents: snap.agents.map((a) => poses.agent(a, a.isLocal)),
      vehicles: snap.vehicles.map((v) => poses.vehicle(v)),
      localAgent: poses.agent(snap.localAgent, true),
      localVehicle: snap.localVehicle && poses.vehicle(snap.localVehicle),
    };
    feedbackFx.update(drawnSnap, sim.elapsedSec, itemRigs, vehicleRigs, cameraRig.camera.position);
    // Crosshair, shot tracers/flash/sparks/sound
    gunFx.update(snap, sim.elapsedSec, itemRigs, overlaysVisible && !snap.localVehicle && !gps.open && !hud.isAnyModalBlockingPointer() && !cameraRig.debugPreset && !cameraRig.freePose);

    // Sync remote multiplayer peers
    const activePeerIds = new Set(snap.peers.map((p) => p.peerId));
    for (const [id, mesh] of peerMeshes) {
      if (!activePeerIds.has(id)) {
        scene.remove(mesh);
        peerMeshes.delete(id);
      }
    }
    for (const peer of snap.peers) {
      let mesh = peerMeshes.get(peer.peerId);
      if (!mesh) {
        mesh = createRemotePeerRig(peer);
        scene.add(mesh);
        peerMeshes.set(peer.peerId, mesh);
      }
      mesh.position.set(peer.pos.x, peer.pos.y, peer.pos.z);
      mesh.rotation.y = peer.yaw;
    }

    // Sync City Exit Bridge Status Light Gantries (Green = Open, Flashing Red = Blocked!)
    for (const [bridgeId, handle] of cityScene.bridgeHandles) {
      const blocked = snap.career.blockedBridgeIds.includes(bridgeId);
      handle.barricadeGroup.visible = blocked;
      if (blocked) {
        const pulse = Math.sin(sim.elapsedSec * 9) > 0 ? 1.6 : 0.45;
        handle.statusBarMat.color.setHex(0xef4444);
        handle.statusBarMat.emissive.setHex(0xef4444);
        handle.statusBarMat.emissiveIntensity = pulse;
      } else {
        handle.statusBarMat.color.setHex(0x22c55e);
        handle.statusBarMat.emissive.setHex(0x22c55e);
        handle.statusBarMat.emissiveIntensity = 1.05;
      }
    }

    // Sync 3D Modular Hideout Racks inside Bay 1
    cityScene.updateRacks(snap.career.racks);
    cityScene.updateProps(sim.props.bodies);

    for (const b of cityScene.secretBeacons) b.scale.setScalar(1 + Math.sin(sim.elapsedSec * 3.5) * 0.08);

    gps.canvas.hidden = !overlaysVisible;
    if (overlaysVisible || gps.open) {
      gps.draw(snap.localVehicle?.pos ?? snap.localAgent.pos, snap.localVehicle?.yaw ?? snap.localAgent.yaw, snap.career.pinnedWaypoint, snap.career.blockedBridgeIds);
    }
    cityScene.updateNodeRings(snap.career.pinnedWaypoint, snap.localAgent.pos, snap.vehicles);

    hud.cashDisplayHold = feedbackFx.pendingCash(sim.elapsedSec);
    hud.deliveryBeat = feedbackFx.deliveryBeat(sim.elapsedSec);
    hud.update(snap);
  };

  // Paused/harness renders: catch the camera up on the sim time that passed since the last render (in
  // 60 Hz steps), so captures and recordings show the settled framing a player would see, not a lagging lens.
  let lastRenderSimSec = sim.elapsedSec;
  // The on-foot camera keeps the pinned job objective (e.g. a pallet pickup) in view beside the player.
  const camFocus = new THREE.Vector3();
  const updateCameraFocus = () => {
    const wp = sim.career.pinnedWaypoint;
    cameraRig.focusPoint = wp ? camFocus.set(wp.x, 0, wp.z) : null;
  };
  const renderOnce = () => {
    poses.alpha = 1;
    renderer.info.reset();
    syncSceneMeshes();
    const camSteps = Math.max(1, Math.min(180, Math.round((sim.elapsedSec - lastRenderSimSec) * 60)));
    lastRenderSimSec = sim.elapsedSec;
    updateCameraFocus();
    for (let i = 1; i < camSteps; i++) cameraRig.update(sim.getLocalAgent(), sim.getLocalVehicle(), sim.vehicles[0], 1 / 60);
    cameraRig.update(sim.getLocalAgent(), sim.getLocalVehicle(), sim.vehicles[0], 1 / 60);
    skyDome.position.copy(cameraRig.camera.position);
    hud.updateObjectiveMarker(cameraRig.camera);
    feedbackFx.updateOverlay(cameraRig.camera, sim.elapsedSec);
    updateLighting();
    interiorLights?.update(cameraRig.camera.position);
    postFx.render();
  };

  // Smoothness probe ring buffer (a few numbers per frame), read through takeFrameStats().
  const frameStats: FrameStat[] = [];
  const recordFrameStat = (dtMs: number, steps: number, cpuMs: number) => {
    const localVeh = sim.getLocalVehicle();
    const rig = localVeh ? vehicleRigs.get(localVeh.id) : agentRigs.get(sim.getLocalAgent().id);
    const p = rig?.root.position;
    const c = cameraRig.camera.position;
    frameStats.push({ dtMs, steps, cpuMs, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, subject: p ? [p.x, p.y, p.z] : [0, 0, 0], cam: [c.x, c.y, c.z] });
    if (frameStats.length > 1200) frameStats.shift();
  };

  window.__HARBOR_HEAT_DEBUG__ = {
    takeFrameStats: () => frameStats.splice(0, frameStats.length),
    setVerificationView: (target, angle = 'approach') => {
      cameraRig.setVerificationView(target, angle);
      renderOnce();
    },
    setHour: (hour) => {
      if (hour !== null) setClockHour(hour);
      renderOnce();
    },
    setFreePose: (pose) => {
      cameraRig.freePose = pose ? { pos: new THREE.Vector3(pose[0], pose[1], pose[2]), lookAt: new THREE.Vector3(pose[3], pose[4], pose[5]) } : null;
      renderOnce();
    },
    setHudVisible: (visible) => {
      hud.setVisible(visible);
      feedbackFx.setVisible(visible);
      overlaysVisible = visible;
      gunFx.setVisible(visible);
      if (!visible) gps.toggleOverlay(false);
      renderOnce();
    },
    resetWorld: () => {
      sim.resetWorld();
      renderOnce();
    },
    setHeat: (heat) => {
      sim.career.heat = 0;
      sim.addHeat(heat);
      renderOnce();
    },
    toggleMap: (open) => {
      gps.toggleOverlay(open);
      renderOnce();
    },
    teleportLocalCar: (x, y, z, yaw = Math.PI) => {
      const v = sim.getLocalVehicle() ?? sim.vehicles[0];
      if (v) {
        v.pos = { x, y, z };
        v.vel = { x: 0, y: 0, z: 0 };
        v.yaw = yaw;
        v.pitch = 0;
        v.roll = 0;
        renderOnce();
      }
    },
    getSpatialReport: () => sim.spatialReport,
    getCameraPose: () => {
      const cam = cameraRig.camera;
      const d = cam.getWorldDirection(new THREE.Vector3());
      return [cam.position.x, cam.position.y, cam.position.z, d.x, d.y, d.z];
    },
    getStateSummary: () => {
      const s = sim.getSnapshot();
      return {
        title: s.hud.title,
        spatialPassed: sim.spatialReport.passed,
        vehicles: s.vehicles.length,
        agents: s.agents.length,
        items: s.items.length,
        district: s.currentDistrict,
        heat: s.career.heat,
        blockedBridges: s.career.blockedBridgeIds,
      };
    },
    renderNow: renderOnce,
    setPaused: (p) => {
      paused = p;
      renderOnce();
    },
    runCommand: (cmd) => {
      agentHarness ??= new AgentHarness({ sim });
      const res = runCommand(agentHarness, cmd);
      renderOnce();
      return res;
    },
    openPanel: (panel) => {
      hud.togglePhone(panel === 'phone');
      hud.toggleHideout(panel === 'hideout');
      gps.toggleOverlay(panel === 'map');
      if (hud.isHelpOpen() !== (panel === 'help')) hud.toggleHelp();
      if (hud.isDebugBarOpen() !== (panel === 'debug')) hud.toggleDebugBar();
      renderOnce();
    },
  };

  const urlTarget = params.get('verifyTarget') as DebugTargetId | null;
  const urlAngle = (params.get('verifyAngle') as DebugAngleId | null) || 'approach';
  if (params.get('hideHud') === '1') {
    hud.setVisible(false);
    feedbackFx.setVisible(false);
    overlaysVisible = false;
    gunFx.setVisible(false);
  }
  if (urlTarget) cameraRig.setVerificationView(urlTarget, urlAngle);

  let rafId = 0;
  let paused = params.get('paused') === '1';
  let agentHarness: AgentHarness | null = null;
  let lastTime = performance.now();
  let accumulator = 0;
  const FIXED_DT = 1 / 60;

  const frame = (now: number) => {
    rafId = requestAnimationFrame(frame);
    const rawDtMs = now - lastTime;
    const frameDt = Math.min(0.05, rawDtMs / 1000);
    lastTime = now;
    const cpuStart = performance.now();
    renderer.info.reset();
    accumulator += frameDt;
    if (paused) accumulator = 0;
    let steps = 0;
    while (accumulator >= FIXED_DT) {
      poses.capture(sim.vehicles, sim.agents);
      sim.step(readInput(), FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }
    // ?interp=0 draws raw sim poses (A/B checks of frame smoothness)
    poses.alpha = paused || noInterp ? 1 : accumulator / FIXED_DT;
    syncSceneMeshes();
    updateCameraFocus();
    // Mouse movement since the last 60 Hz sim step is previewed on the camera right away, so looking around
    // stays smooth on high-refresh screens (the sim applies the same delta on its next step).
    const me = poses.agent(sim.getLocalAgent(), true);
    const simVeh = sim.getLocalVehicle();
    const localVeh = simVeh ? poses.vehicle(simVeh) : null;
    const viewAgent =
      !localVeh && (mouseLookX !== 0 || mouseLookY !== 0) && !(hud.phoneOpen || hud.hideoutOpen)
        ? { ...me, yaw: me.yaw - mouseLookX * LOOK_SENS_X, pitch: Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, me.pitch - mouseLookY * LOOK_SENS_Y)) }
        : me;
    cameraRig.update(viewAgent, localVeh, sim.vehicles[0] && poses.vehicle(sim.vehicles[0]), frameDt);
    skyDome.position.copy(cameraRig.camera.position);
    hud.updateObjectiveMarker(cameraRig.camera);
    feedbackFx.updateOverlay(cameraRig.camera, sim.elapsedSec);
    updateLighting();
    interiorLights?.update(cameraRig.camera.position);
    postFx.render();
    recordFrameStat(rawDtMs, steps, performance.now() - cpuStart);
  };

  renderOnce();
  rafId = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('mousemove', onMouseMove);
    renderer.domElement.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    renderer.domElement.removeEventListener('contextmenu', onContextMenu);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    window.removeEventListener('blur', onBlur);
    captureHint.remove();
    window.removeEventListener('resize', onResize);
    sim.dispose();
    renderer.dispose();
    container.innerHTML = '';
  };
}
