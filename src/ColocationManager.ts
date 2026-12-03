import Peer, { type DataConnection } from 'peerjs';
import * as THREE from 'three';

export interface PoseData {
  pos: [number, number, number];
  quat: [number, number, number, number];
  scale?: [number, number, number];
}

export interface ColocationCallbacks {
  onRemoteStatePatch: (patch: Record<string, unknown>) => void;
  onRemoteAction: (action: string, payload?: unknown) => void;
  onStatusChange?: (status: string) => void;
}

const ROOM_HOST_ID = 'acido-malico-quest-room-01';
const USER_COLORS = [0x38bdf8, 0xf43f5e, 0x10b981, 0xf59e0b, 0xa855f7];

export class ColocationManager {
  private peer: Peer | null = null;
  private isHost = false;
  private hostConnection: DataConnection | null = null;
  private readonly clientConnections = new Map<string, DataConnection>();
  private readonly remoteUsers = new Map<string, THREE.Group>();

  private readonly anchorGroup: THREE.Group;
  private readonly callbacks: ColocationCallbacks;

  private sharedState: Record<string, unknown> = {};
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly invMatrix = new THREE.Matrix4();

  constructor(anchorGroup: THREE.Group, callbacks: ColocationCallbacks) {
    this.anchorGroup = anchorGroup;
    this.callbacks = callbacks;
  }

  startAsHost(): void {
    this.cleanup();
    this.isHost = true;
    this.callbacks.onStatusChange?.('Creazione stanza host...');

    this.peer = new Peer(ROOM_HOST_ID, { debug: 1 });

    this.peer.on('open', () => {
      this.callbacks.onStatusChange?.(
        'Stanza attiva (Host). In attesa dei visori...',
      );
    });

    this.peer.on('connection', (conn) => {
      this.clientConnections.set(conn.peer, conn);
      this.callbacks.onStatusChange?.(
        `Connessi ${this.clientConnections.size} visori alla stanza`,
      );

      conn.on('open', () => {
        conn.send({ type: 'INIT', state: this.sharedState });
      });

      conn.on('data', (raw) => {
        this.handleIncomingMessage(raw, conn.peer);
      });

      conn.on('close', () => {
        this.clientConnections.delete(conn.peer);
        this.removeRemoteAvatar(conn.peer);
        this.broadcastFromHost(
          { type: 'USER_LEFT', userId: conn.peer },
          conn.peer,
        );
      });
    });

    this.peer.on('error', (err) => {
      this.callbacks.onStatusChange?.(`Errore Host: ${err.type}`);
    });
  }

  joinRoom(): void {
    this.cleanup();
    this.isHost = false;
    this.callbacks.onStatusChange?.('Connessione alla stanza...');

    this.peer = new Peer({ debug: 1 });

    this.peer.on('open', () => {
      if (!this.peer) return;
      const conn = this.peer.connect(ROOM_HOST_ID, { reliable: false });
      this.hostConnection = conn;

      conn.on('open', () => {
        this.callbacks.onStatusChange?.('Connesso alla stanza condivisa!');
      });

      conn.on('data', (raw) => {
        this.handleIncomingMessage(raw, ROOM_HOST_ID);
      });

      conn.on('close', () => {
        this.callbacks.onStatusChange?.('Disconnesso dall’Host');
      });
    });

    this.peer.on('error', (err) => {
      this.callbacks.onStatusChange?.(`Errore connessione: ${err.type}`);
    });
  }

  private handleIncomingMessage(raw: unknown, senderId: string): void {
    const msg = raw as Record<string, unknown>;
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'INIT' && msg.state) {
      this.sharedState = msg.state as Record<string, unknown>;
      this.callbacks.onRemoteStatePatch(this.sharedState);
    } else if (msg.type === 'STATE_PATCH' && msg.patch) {
      const patch = msg.patch as Record<string, unknown>;
      this.sharedState = { ...this.sharedState, ...patch };
      this.callbacks.onRemoteStatePatch(patch);
      if (this.isHost) {
        this.broadcastFromHost(msg, senderId);
      }
    } else if (msg.type === 'ACTION' && typeof msg.action === 'string') {
      this.callbacks.onRemoteAction(msg.action, msg.payload);
      if (this.isHost) {
        this.broadcastFromHost(msg, senderId);
      }
    } else if (msg.type === 'HEAD_POSE' && msg.pose) {
      const userId = (msg.userId as string) || senderId;
      this.updateRemoteAvatar(userId, msg.pose as PoseData);
      if (this.isHost) {
        this.broadcastFromHost({ ...msg, userId }, senderId);
      }
    } else if (msg.type === 'USER_LEFT' && typeof msg.userId === 'string') {
      this.removeRemoteAvatar(msg.userId);
    }
  }

  private broadcastFromHost(payload: unknown, excludePeerId?: string): void {
    for (const [peerId, conn] of this.clientConnections) {
      if (peerId !== excludePeerId && conn.open) {
        conn.send(payload);
      }
    }
  }

  private sendMessage(payload: unknown): void {
    if (this.isHost) {
      this.broadcastFromHost(payload);
    } else if (this.hostConnection && this.hostConnection.open) {
      this.hostConnection.send(payload);
    }
  }

  calibrateOrigin(worldPoint: THREE.Vector3, userYaw: number): void {
    this.anchorGroup.position.copy(worldPoint);
    this.anchorGroup.rotation.set(0, userYaw, 0);
    this.anchorGroup.updateMatrixWorld(true);
  }

  sendHeadPose(
    cameraWorldPos: THREE.Vector3,
    cameraWorldQuat: THREE.Quaternion,
  ): void {
    if (!this.peer || !this.peer.id) return;

    this.anchorGroup.updateMatrixWorld(true);
    this.invMatrix.copy(this.anchorGroup.matrixWorld).invert();

    this.tmpPos.copy(cameraWorldPos).applyMatrix4(this.invMatrix);
    const anchorQuat = new THREE.Quaternion().setFromRotationMatrix(
      this.anchorGroup.matrixWorld,
    );
    this.tmpQuat.copy(anchorQuat).invert().multiply(cameraWorldQuat);

    this.sendMessage({
      type: 'HEAD_POSE',
      userId: this.peer.id,
      pose: {
        pos: this.tmpPos.toArray(),
        quat: this.tmpQuat.toArray(),
      },
    });
  }

  sendStatePatch(patch: Record<string, unknown>): void {
    this.sharedState = { ...this.sharedState, ...patch };
    this.sendMessage({ type: 'STATE_PATCH', patch });
  }

  sendAction(action: string, payload?: unknown): void {
    this.sendMessage({ type: 'ACTION', action, payload });
  }

  private updateRemoteAvatar(id: string, pose: PoseData): void {
    if (!pose) return;
    let avatar = this.remoteUsers.get(id);
    if (!avatar) {
      avatar = new THREE.Group();
      const colorIndex = this.remoteUsers.size % USER_COLORS.length;
      const visorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.08, 0.09),
        new THREE.MeshStandardMaterial({
          color: USER_COLORS[colorIndex],
          emissive: USER_COLORS[colorIndex],
          emissiveIntensity: 0.45,
        }),
      );
      avatar.add(visorMesh);
      this.anchorGroup.add(avatar);
      this.remoteUsers.set(id, avatar);
    }
    avatar.position.fromArray(pose.pos);
    avatar.quaternion.fromArray(pose.quat);
  }

  private removeRemoteAvatar(id: string): void {
    const avatar = this.remoteUsers.get(id);
    if (avatar) {
      this.disposeAvatar(avatar);
      this.anchorGroup.remove(avatar);
      this.remoteUsers.delete(id);
    }
  }

  private disposeAvatar(avatar: THREE.Group): void {
    avatar.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          for (const mat of child.material) mat.dispose();
        } else {
          child.material.dispose();
        }
      }
    });
  }

  cleanup(): void {
    this.hostConnection?.close();
    this.hostConnection = null;
    for (const conn of this.clientConnections.values()) conn.close();
    this.clientConnections.clear();
    for (const avatar of this.remoteUsers.values()) {
      this.disposeAvatar(avatar);
      this.anchorGroup.remove(avatar);
    }
    this.remoteUsers.clear();
    this.peer?.destroy();
    this.peer = null;
  }
}
