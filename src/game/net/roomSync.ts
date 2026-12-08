import type { CorpId, GameModeId, Vec3, VehicleArchetypeId } from '../data/types';

export interface PeerStatePacket {
  peerId: string;
  name: string;
  corp: CorpId;
  archetype: VehicleArchetypeId;
  bayIndex: number;
  inVehicle: boolean;
  pos: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  heldItemLabel: string | null;
  heat: number;
  ts: number;
}

export type RoomSyncMessage =
  | { type: 'state'; payload: PeerStatePacket }
  | { type: 'host_world'; hostId: string; blockedBridgeIds: string[] }
  | { type: 'mode_switch'; peerId: string; mode: GameModeId }
  | { type: 'chat_event'; peerId: string; text: string }
  | { type: 'leave'; peerId: string };

export interface RoomSyncCallbacks {
  onModeSwitch: (mode: GameModeId, fromPeer: string) => void;
  onRemoteEvent: (text: string) => void;
  onHostWorldSync?: (blockedBridgeIds: string[]) => void;
}

/**
 * Host-Authority Election + 4 Instanced Outskirts Garage Bays (Bay 1..4)
 * over BroadcastChannel + optional WebSocket relay (?ws=ws://...).
 */
export class RoomSyncAdapter {
  public readonly peerId: string;
  public readonly roomId: string;
  public readonly peers: Map<string, PeerStatePacket> = new Map();
  public wsConnected = false;

  private channel: BroadcastChannel | null = null;
  private socket: WebSocket | null = null;
  private sendAccumulator = 0;
  private callbacks: RoomSyncCallbacks;

  constructor(roomId: string, callbacks: RoomSyncCallbacks, wsUrl?: string) {
    this.roomId = roomId;
    this.callbacks = callbacks;
    this.peerId = `exec_${Math.random().toString(36).slice(2, 7)}`;

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`goldmen-metro-${roomId}`);
      this.channel.onmessage = (ev: MessageEvent<RoomSyncMessage>) => this.handleIncoming(ev.data);
    }

    if (wsUrl && typeof WebSocket !== 'undefined') {
      try {
        this.socket = new WebSocket(wsUrl);
        this.socket.onopen = () => {
          this.wsConnected = true;
        };
        this.socket.onclose = () => {
          this.wsConnected = false;
        };
        this.socket.onmessage = (ev) => {
          try {
            this.handleIncoming(JSON.parse(String(ev.data)) as RoomSyncMessage);
          } catch {
            // ignore
          }
        };
      } catch {
        this.wsConnected = false;
      }
    }
  }

  /** Deterministic host election: lowest lexicographical peerId among active peers */
  public get isHost(): boolean {
    const ids = [this.peerId, ...this.peers.keys()].sort();
    return ids[0] === this.peerId;
  }

  /** Assigns a unique Outskirts Garage Bay (1..4) based on sorted active peer rank */
  public get assignedBayIndex(): number {
    const ids = [this.peerId, ...this.peers.keys()].sort();
    return (ids.indexOf(this.peerId) % 4) + 1;
  }

  private handleIncoming(msg: RoomSyncMessage): void {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'state') {
      if (msg.payload.peerId === this.peerId) return;
      this.peers.set(msg.payload.peerId, { ...msg.payload, ts: Date.now() });
    } else if (msg.type === 'host_world') {
      if (msg.hostId === this.peerId || this.isHost) return;
      this.callbacks.onHostWorldSync?.(msg.blockedBridgeIds);
    } else if (msg.type === 'mode_switch') {
      if (msg.peerId === this.peerId) return;
      this.callbacks.onModeSwitch(msg.mode, msg.peerId);
    } else if (msg.type === 'chat_event') {
      if (msg.peerId === this.peerId) return;
      this.callbacks.onRemoteEvent(msg.text);
    } else if (msg.type === 'leave') {
      this.peers.delete(msg.peerId);
    }
  }

  private transmit(msg: RoomSyncMessage): void {
    this.channel?.postMessage(msg);
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(msg));
    }
  }

  public broadcastState(packet: Omit<PeerStatePacket, 'peerId' | 'bayIndex' | 'ts'>, blockedBridgeIds: string[], dt: number): void {
    this.sendAccumulator += dt;
    const now = Date.now();
    for (const [id, p] of this.peers) {
      if (now - p.ts > 4000) this.peers.delete(id);
    }
    if (this.sendAccumulator < 0.065) return;
    this.sendAccumulator = 0;

    this.transmit({
      type: 'state',
      payload: { ...packet, peerId: this.peerId, bayIndex: this.assignedBayIndex, ts: now },
    });
    if (this.isHost) {
      this.transmit({ type: 'host_world', hostId: this.peerId, blockedBridgeIds });
    }
  }

  public broadcastModeSwitch(mode: GameModeId): void {
    this.transmit({ type: 'mode_switch', peerId: this.peerId, mode });
  }

  public broadcastEvent(text: string): void {
    this.transmit({ type: 'chat_event', peerId: this.peerId, text });
  }

  public dispose(): void {
    this.transmit({ type: 'leave', peerId: this.peerId });
    this.channel?.close();
    this.socket?.close();
  }
}
