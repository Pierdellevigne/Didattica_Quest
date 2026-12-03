import * as THREE from 'three';
import * as xb from 'xrblocks';
import {
  ANGSTROM_TO_METER,
  ASSEMBLY_SCAFFOLD_POS,
  ASSEMBLY_SCAFFOLD_ROT,
  BOND_COLOR,
  BOND_RADII_ANGSTROM,
  HIGHLIGHT_COLORS,
} from '../constants.ts';
import {
  ASSEMBLY_PIECES,
  ASSEMBLY_PIECES_BY_ID,
  BRIDGE_BONDS,
  describeSocketMismatch,
  pickNextRecommendedPiece,
} from '../data/assemblyData.ts';
import { ATOMS_BY_ID, BONDS_BY_ID } from '../data/malicAcidData.ts';
import type {
  AssemblyPieceId,
  AssemblyStatusSnapshot,
  Enantiomer,
  FeedbackTone,
} from '../types.ts';
import { AssemblyPiece } from './AssemblyPiece.ts';
import { AssemblySocket, type SocketVisualState } from './AssemblySocket.ts';

export interface AssemblyWorkbenchCallbacks {
  onStatusChange: (snapshot: AssemblyStatusSnapshot) => void;
  onHoverLabelChange: (label: string | null) => void;
  onPieceDrag?: (
    pieceId: AssemblyPieceId,
    phase: 'start' | 'update' | 'end',
    pos: [number, number, number],
    quat: [number, number, number, number],
  ) => void;
  onPiecePlaced?: (pieceId: AssemblyPieceId, placedIds: AssemblyPieceId[]) => void;
  onScaffoldRotate?: (quat: [number, number, number, number]) => void;
}

const SNAP_PREVIEW_DISTANCE = 0.135;
const SNAP_COMMIT_DISTANCE = 0.125;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

export class AssemblyWorkbench extends xb.Script {
  private readonly callbacks: AssemblyWorkbenchCallbacks;
  private readonly sharedSphereGeo = new THREE.SphereGeometry(1, 28, 20);
  private readonly sharedCylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 18);
  private readonly sharedRingGeo = new THREE.TorusGeometry(1, 0.085, 12, 44);
  private readonly pedestalGeo = new THREE.CylinderGeometry(
    0.036,
    0.042,
    0.004,
    24,
  );
  private readonly orbitalRingGeo = new THREE.TorusGeometry(0.22, 0.004, 12, 72);
  private readonly orbitalHitGeo = new THREE.TorusGeometry(0.22, 0.026, 8, 36);
  private readonly tickGeo = new THREE.BoxGeometry(0.011, 0.003, 0.004);
  private readonly orbitalRingMat = new THREE.MeshBasicMaterial({
    color: HIGHLIGHT_COLORS.ringIdle,
    transparent: true,
    opacity: 0.45,
  });
  private readonly orbitalHitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });

  private readonly scaffoldGroup = new THREE.Group();
  private readonly orbitalRingGroup = new THREE.Group();
  private readonly pieces = new Map<AssemblyPieceId, AssemblyPiece>();
  private readonly sockets = new Map<AssemblyPieceId, AssemblySocket>();
  private readonly connectorBonds = new Map<
    string,
    THREE.Mesh<THREE.CylinderGeometry, THREE.MeshPhysicalMaterial>
  >();
  private readonly previewLinks = new Map<
    string,
    THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>
  >();
  private readonly pedestalMaterials: THREE.MeshBasicMaterial[] = [];

  private enantiomer: Enantiomer = 'L';
  private readonly placedIds = new Set<AssemblyPieceId>();
  private selectedPieceId: AssemblyPieceId | null = null;
  private hintedPieceId: AssemblyPieceId | null = null;
  private draggingPieceId: AssemblyPieceId | null = null;
  private hoveredSocketId: AssemblyPieceId | null = null;
  private nearSocketId: AssemblyPieceId | null = null;
  private isRotatingScaffold = false;
  private isApplyingRemote = false;

  private attempts = 0;
  private mistakes = 0;
  private feedbackTitle = 'Assemblaggio Libero';
  private feedbackMessage =
    'Inizia da qualsiasi componente! Trascinalo su un nodo dello scheletro oppure selezionalo e tocca il sito. Trascina l’anello orbitale per ruotare il modello.';
  private feedbackTone: FeedbackTone = 'info';

  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpDelta = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();

  constructor(callbacks: AssemblyWorkbenchCallbacks) {
    super();
    this.callbacks = callbacks;
    this.name = 'Banco di Assemblaggio Acido Malico';

    this.scaffoldGroup.name = 'Scheletro Molecolare Ruotabile';
    this.scaffoldGroup.position.copy(ASSEMBLY_SCAFFOLD_POS);
    this.scaffoldGroup.rotation.copy(ASSEMBLY_SCAFFOLD_ROT);
    this.scaffoldGroup.xb = {
      manipulation: {
        actions: {
          rotate: { space: 'local' },
        },
        handle: { action: xb.ManipulationAction.Rotate },
      },
    };
    this.add(this.scaffoldGroup);

    this.buildOrbitalRotationRing();
    this.buildWorkbench();
    this.refreshSockets();
    this.emitStatus();
  }

  private buildOrbitalRotationRing(): void {
    this.orbitalRingGroup.name = 'Anello di Rotazione Assemblaggio';
    this.orbitalRingGroup.position.set(0, -0.17, 0);
    this.orbitalRingGroup.rotation.x = Math.PI / 2;
    this.orbitalRingGroup.xb = {
      manipulationHandle: { action: xb.ManipulationAction.Rotate },
    };

    const visibleRing = new THREE.Mesh(this.orbitalRingGeo, this.orbitalRingMat);
    visibleRing.xb = { pointerEvents: 'none' };
    this.orbitalRingGroup.add(visibleRing);

    const hitRing = new THREE.Mesh(this.orbitalHitGeo, this.orbitalHitMat);
    this.orbitalRingGroup.add(hitRing);

    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      const tick = new THREE.Mesh(this.tickGeo, this.orbitalRingMat);
      tick.position.set(Math.cos(angle) * 0.22, Math.sin(angle) * 0.22, 0);
      tick.rotation.z = angle;
      tick.xb = { pointerEvents: 'none' };
      this.orbitalRingGroup.add(tick);
    }

    this.scaffoldGroup.add(this.orbitalRingGroup);
  }

  private buildWorkbench(): void {
    for (const spec of ASSEMBLY_PIECES) {
      const piece = new AssemblyPiece(
        spec,
        this.sharedSphereGeo,
        this.sharedCylinderGeo,
        this.sharedRingGeo,
        {
          onSelect: (id) => this.handlePieceSelected(id),
          onHoverChange: (id, hovered) => {
            const pieceSpec = ASSEMBLY_PIECES_BY_ID.get(id);
            this.callbacks.onHoverLabelChange(
              hovered && pieceSpec
                ? `Componente: ${pieceSpec.name}`
                : null,
            );
          },
          onManipulate: (id, event) => this.handlePieceManipulate(id, event),
        },
      );
      this.pieces.set(spec.id, piece);
      this.add(piece);

      const pedMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
      });
      this.pedestalMaterials.push(pedMat);
      const pedestal = new THREE.Mesh(this.pedestalGeo, pedMat);
      pedestal.xb = { pointerEvents: 'none' };
      pedestal.position
        .copy(ASSEMBLY_SCAFFOLD_POS)
        .add(spec.trayOffset)
        .add(new THREE.Vector3(0, -0.055, 0));
      this.add(pedestal);

      const socket = new AssemblySocket(
        spec,
        this.sharedSphereGeo,
        this.sharedRingGeo,
        {
          onClick: (socketId) => this.handleSocketClicked(socketId),
          onHoverChange: (socketId, hovered) => {
            this.hoveredSocketId = hovered ? socketId : null;
            const sSpec = ASSEMBLY_PIECES_BY_ID.get(socketId);
            this.callbacks.onHoverLabelChange(
              hovered && sSpec ? `Sito di legame: ${sSpec.shortLabel}` : null,
            );
            this.refreshSockets();
          },
        },
      );
      piece.getCentroidMeters(socket.position);
      this.sockets.set(spec.id, socket);
      this.scaffoldGroup.add(socket);
    }

    for (const bridge of BRIDGE_BONDS) {
      const bondMat = new THREE.MeshPhysicalMaterial({
        color: BOND_COLOR,
        roughness: 0.35,
        metalness: 0.16,
        clearcoat: 0.25,
        emissive: HIGHLIGHT_COLORS.selectedEmissive,
        emissiveIntensity: 0,
      });
      const bondMesh = new THREE.Mesh(this.sharedCylinderGeo, bondMat);
      bondMesh.xb = { pointerEvents: 'none' };
      bondMesh.visible = false;
      this.connectorBonds.set(bridge.bondId, bondMesh);
      this.scaffoldGroup.add(bondMesh);

      const previewMat = new THREE.MeshBasicMaterial({
        color: HIGHLIGHT_COLORS.socketOpen,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      const previewMesh = new THREE.Mesh(this.sharedCylinderGeo, previewMat);
      previewMesh.xb = { pointerEvents: 'none' };
      this.previewLinks.set(bridge.bondId, previewMesh);
      this.scaffoldGroup.add(previewMesh);
    }

    this.syncScaffoldBondTransforms();
  }

  private getAtomLocalPos(atomId: string, out: THREE.Vector3): THREE.Vector3 {
    const atom = ATOMS_BY_ID.get(atomId);
    if (!atom) return out.set(0, 0, 0);
    const src = this.enantiomer === 'D' ? atom.positionD : atom.positionL;
    return out.copy(src).multiplyScalar(ANGSTROM_TO_METER);
  }

  private syncScaffoldBondTransforms(): void {
    for (const spec of ASSEMBLY_PIECES) {
      const piece = this.pieces.get(spec.id);
      const socket = this.sockets.get(spec.id);
      if (piece && socket) {
        piece.getCentroidMeters(socket.position);
      }
    }

    for (const bridge of BRIDGE_BONDS) {
      const bondSpec = BONDS_BY_ID.get(bridge.bondId);
      if (!bondSpec) continue;

      this.getAtomLocalPos(bondSpec.atomA, this.tmpA);
      this.getAtomLocalPos(bondSpec.atomB, this.tmpB);
      this.tmpDelta.subVectors(this.tmpB, this.tmpA);
      const length = this.tmpDelta.length();
      if (length < 1e-5) continue;

      this.tmpDelta.divideScalar(length);
      this.tmpMid.addVectors(this.tmpA, this.tmpB).multiplyScalar(0.5);
      this.tmpQuat.setFromUnitVectors(UP_AXIS, this.tmpDelta);

      const radius =
        BOND_RADII_ANGSTROM['ball-and-stick'].single * ANGSTROM_TO_METER;

      const bondMesh = this.connectorBonds.get(bridge.bondId);
      if (bondMesh) {
        bondMesh.position.copy(this.tmpMid);
        bondMesh.quaternion.copy(this.tmpQuat);
        bondMesh.scale.set(radius, length, radius);
      }

      const previewMesh = this.previewLinks.get(bridge.bondId);
      if (previewMesh) {
        previewMesh.position.copy(this.tmpMid);
        previewMesh.quaternion.copy(this.tmpQuat);
        previewMesh.scale.set(radius * 0.45, length, radius * 0.45);
      }
    }
  }

  private syncBridgeBonds(): void {
    for (const bridge of BRIDGE_BONDS) {
      const connected =
        this.placedIds.has(bridge.pieceA) &&
        this.placedIds.has(bridge.pieceB);

      const bondMesh = this.connectorBonds.get(bridge.bondId);
      const previewMesh = this.previewLinks.get(bridge.bondId);

      if (bondMesh) {
        const newlyFormed = connected && !bondMesh.visible;
        bondMesh.visible = connected;
        if (newlyFormed) {
          bondMesh.material.emissiveIntensity = 0.8;
        }
      }
      if (previewMesh) {
        previewMesh.visible = !connected;
      }
    }
  }

  setEnantiomer(enantiomer: Enantiomer): void {
    this.enantiomer = enantiomer;
    for (const piece of this.pieces.values()) {
      piece.setEnantiomer(enantiomer);
    }
    this.syncScaffoldBondTransforms();
  }

  applyRemotePieceDrag(
    pieceId: AssemblyPieceId,
    phase: 'start' | 'update' | 'end',
    pos: [number, number, number],
    quat: [number, number, number, number],
  ): void {
    if (this.placedIds.has(pieceId)) return;
    const piece = this.pieces.get(pieceId);
    if (!piece) return;

    if (phase === 'end') {
      if (!this.placedIds.has(pieceId)) {
        piece.resetToTray(false);
      }
      return;
    }

    piece.position.fromArray(pos);
    piece.quaternion.fromArray(quat);
  }

  applyRemotePiecePlaced(pieceId: AssemblyPieceId): void {
    if (this.placedIds.has(pieceId)) return;
    this.isApplyingRemote = true;
    try {
      this.tryPlacePieceAtSocket(pieceId, pieceId);
    } finally {
      this.isApplyingRemote = false;
    }
  }

  applyRemotePlacedList(ids: AssemblyPieceId[]): void {
    this.isApplyingRemote = true;
    try {
      for (const id of ids) {
        if (!this.placedIds.has(id)) {
          this.tryPlacePieceAtSocket(id, id);
        }
      }
    } finally {
      this.isApplyingRemote = false;
    }
  }

  applyRemoteScaffoldRotation(quat: [number, number, number, number]): void {
    this.scaffoldGroup.quaternion.fromArray(quat);
  }

  private handlePieceSelected(pieceId: AssemblyPieceId): void {
    if (this.placedIds.has(pieceId)) return;
    this.selectedPieceId = pieceId;
    const spec = ASSEMBLY_PIECES_BY_ID.get(pieceId);
    if (spec) {
      this.feedbackTitle = `Selezionato: ${spec.shortLabel}`;
      this.feedbackMessage = `Trascina ${spec.name} sullo scheletro oppure clicca sul suo sito di legame. Puoi ruotare il modello dall’anello orbitale.`;
      this.feedbackTone = 'info';
    }
    this.syncPieceHighlights();
    this.refreshSockets();
    this.emitStatus();
  }

  private handleSocketClicked(socketId: AssemblyPieceId): void {
    if (this.placedIds.has(socketId)) return;
    if (!this.selectedPieceId) {
      const targetSpec = ASSEMBLY_PIECES_BY_ID.get(socketId);
      this.feedbackTitle = 'Seleziona un componente';
      this.feedbackMessage = targetSpec
        ? `Questo è il sito per ${targetSpec.name}. Tocca un componente in basso per selezionarlo o trascinalo qui.`
        : 'Tocca prima un componente dalla base.';
      this.feedbackTone = 'info';
      this.emitStatus();
      return;
    }
    this.tryPlacePieceAtSocket(this.selectedPieceId, socketId);
  }

  private handlePieceManipulate(
    pieceId: AssemblyPieceId,
    event: xb.ManipulationEvent,
  ): void {
    if (this.placedIds.has(pieceId)) return;
    const piece = this.pieces.get(pieceId);

    if (event.phase === 'start') {
      this.draggingPieceId = pieceId;
      this.selectedPieceId = pieceId;
      const spec = ASSEMBLY_PIECES_BY_ID.get(pieceId);
      if (spec) {
        this.feedbackTitle = `Spostamento: ${spec.shortLabel}`;
        this.feedbackMessage =
          'Avvicina il componente al sito di aggancio corrispondente sullo scheletro centrale.';
        this.feedbackTone = 'info';
      }
      if (piece && !this.isApplyingRemote) {
        this.callbacks.onPieceDrag?.(
          pieceId,
          'start',
          piece.position.toArray(),
          piece.quaternion.toArray(),
        );
      }
      this.syncPieceHighlights();
      this.refreshSockets();
      this.emitStatus();
      return;
    }

    if (event.phase === 'update') {
      const closest = this.findClosestOpenSocket(
        pieceId,
        SNAP_PREVIEW_DISTANCE,
      );
      if (closest !== this.nearSocketId) {
        this.nearSocketId = closest;
        this.refreshSockets();
      }
      if (piece && !this.isApplyingRemote) {
        this.callbacks.onPieceDrag?.(
          pieceId,
          'update',
          piece.position.toArray(),
          piece.quaternion.toArray(),
        );
      }
      return;
    }

    const snapTarget = this.findClosestOpenSocket(pieceId, SNAP_COMMIT_DISTANCE);
    this.draggingPieceId = null;
    this.nearSocketId = null;

    if (snapTarget) {
      this.tryPlacePieceAtSocket(pieceId, snapTarget);
    } else {
      if (piece && !this.isApplyingRemote) {
        this.callbacks.onPieceDrag?.(
          pieceId,
          'end',
          piece.position.toArray(),
          piece.quaternion.toArray(),
        );
      }
      const spec = ASSEMBLY_PIECES_BY_ID.get(pieceId);
      this.feedbackTitle = 'Rilasciato fuori sito';
      this.feedbackMessage = spec
        ? `${spec.shortLabel} è tornato sul banco nella sua forma originale. Avvicinalo a un nodo luminoso oppure clicca prima il pezzo e poi il nodo.`
        : 'Avvicina il componente a un nodo dello scheletro.';
      this.feedbackTone = 'info';
      this.refreshSockets();
      this.emitStatus();
    }
  }

  override onObjectManipulate(event: xb.ManipulationEvent): void {
    if (event.owner === this.scaffoldGroup) {
      this.isRotatingScaffold =
        event.phase === 'start' || event.phase === 'update';
      if (this.isRotatingScaffold && !this.isApplyingRemote) {
        this.callbacks.onScaffoldRotate?.(
          this.scaffoldGroup.quaternion.toArray(),
        );
      }
    }
  }

  private findClosestOpenSocket(
    pieceId: AssemblyPieceId,
    maxDistance: number,
  ): AssemblyPieceId | null {
    const piece = this.pieces.get(pieceId);
    if (!piece) return null;

    piece.getWorldPosition(this.tmpA);
    let bestId: AssemblyPieceId | null = null;
    let bestDist = maxDistance;

    for (const [socketId, socket] of this.sockets) {
      if (this.placedIds.has(socketId)) continue;
      socket.getWorldPosition(this.tmpB);
      const dist = this.tmpA.distanceTo(this.tmpB);
      if (dist <= bestDist) {
        bestDist = dist;
        bestId = socketId;
      }
    }
    return bestId;
  }

  private tryPlacePieceAtSocket(
    pieceId: AssemblyPieceId,
    socketId: AssemblyPieceId,
  ): void {
    const draggedSpec = ASSEMBLY_PIECES_BY_ID.get(pieceId);
    const targetSpec = ASSEMBLY_PIECES_BY_ID.get(socketId);
    if (!draggedSpec || !targetSpec) return;

    this.attempts += 1;
    if (pieceId !== socketId) {
      this.mistakes += 1;
      this.feedbackTitle = 'Sito di legame errato';
      this.feedbackMessage = describeSocketMismatch(draggedSpec, targetSpec);
      this.feedbackTone = 'error';
      this.playTone('DEACTIVATE');
      this.refreshSockets();
      this.emitStatus();
      return;
    }

    this.placedIds.add(pieceId);
    const piece = this.pieces.get(pieceId);
    if (piece) {
      this.scaffoldGroup.updateWorldMatrix(true, false);
      piece.updateWorldMatrix(true, false);
      this.scaffoldGroup.attach(piece);
      piece.setPlaced(true);
    }

    if (!this.isApplyingRemote) {
      this.callbacks.onPiecePlaced?.(pieceId, Array.from(this.placedIds));
    }

    this.syncBridgeBonds();
    this.selectedPieceId = null;
    if (this.hintedPieceId === pieceId) {
      this.hintedPieceId = null;
    }

    const completed = this.placedIds.size === ASSEMBLY_PIECES.length;
    if (completed) {
      const accuracy =
        this.attempts > 0
          ? Math.round(
              ((this.attempts - this.mistakes) / this.attempts) * 100,
            )
          : 100;
      const isoLabel =
        this.enantiomer === 'L' ? 'L-(-)-Malico (2S)' : 'D-(+)-Malico (2R)';
      this.feedbackTitle = 'Molecola completata!';
      this.feedbackMessage = `Hai assemblato correttamente l’Acido ${isoLabel} (C₄H₆O₅, 134,09 g/mol) in ${this.attempts} tentativi (precisione ${accuracy}%).`;
      this.feedbackTone = 'success';
    } else {
      this.feedbackTitle = `Collegato: ${draggedSpec.shortLabel}`;
      this.feedbackMessage = draggedSpec.successFeedback;
      this.feedbackTone = 'success';
    }

    this.playTone('ACTIVATE');
    this.syncPieceHighlights();
    this.refreshSockets();
    this.emitStatus();
  }

  private playTone(preset: 'ACTIVATE' | 'DEACTIVATE'): void {
    try {
      xb.core.sound?.soundSynthesizer?.playPresetTone?.(preset);
    } catch {
      // Ignore audio failures before user audio unlock.
    }
  }

  triggerHint(): void {
    const nextId = pickNextRecommendedPiece(this.placedIds);
    if (!nextId) return;
    const spec = ASSEMBLY_PIECES_BY_ID.get(nextId);
    if (!spec) return;

    this.hintedPieceId = nextId;
    this.selectedPieceId = nextId;
    this.feedbackTitle = `Suggerimento: ${spec.shortLabel}`;
    this.feedbackMessage = spec.stepGuidance;
    this.feedbackTone = 'warning';
    this.syncPieceHighlights();
    this.refreshSockets();
    this.emitStatus();
  }

  resetAssembly(): void {
    this.placedIds.clear();
    this.selectedPieceId = null;
    this.hintedPieceId = null;
    this.draggingPieceId = null;
    this.hoveredSocketId = null;
    this.nearSocketId = null;
    this.attempts = 0;
    this.mistakes = 0;

    this.updateWorldMatrix(true, false);
    for (const piece of this.pieces.values()) {
      if (piece.parent !== this) {
        piece.updateWorldMatrix(true, false);
        this.attach(piece);
      }
      piece.resetToTray(false);
    }

    this.scaffoldGroup.rotation.copy(ASSEMBLY_SCAFFOLD_ROT);
    this.syncBridgeBonds();
    this.feedbackTitle = 'Assemblaggio azzerato';
    this.feedbackMessage =
      'Puoi iniziare da qualsiasi componente sullo scheletro e ruotare il modello dall’anello orbitale.';
    this.feedbackTone = 'info';
    this.syncPieceHighlights();
    this.refreshSockets();
    this.emitStatus();
  }

  private syncPieceHighlights(): void {
    for (const [id, piece] of this.pieces) {
      piece.setSelectionAndHint(
        id === this.selectedPieceId,
        id === this.hintedPieceId,
      );
    }
  }

  private refreshSockets(): void {
    const activePiece = this.draggingPieceId ?? this.selectedPieceId;
    for (const [socketId, socket] of this.sockets) {
      if (this.placedIds.has(socketId)) {
        socket.setVisualState('placed');
        continue;
      }

      let state: SocketVisualState = 'open-ready';
      if (this.hintedPieceId === socketId) {
        state = 'hinted';
      }
      if (
        activePiece &&
        (this.nearSocketId === socketId || this.hoveredSocketId === socketId)
      ) {
        state = activePiece === socketId ? 'hover-valid' : 'hover-invalid';
      }
      socket.setVisualState(state);
    }
  }

  private emitStatus(): void {
    const nextId = pickNextRecommendedPiece(this.placedIds);
    const nextSpec = nextId ? ASSEMBLY_PIECES_BY_ID.get(nextId) : null;
    const completed = this.placedIds.size === ASSEMBLY_PIECES.length;
    const guidanceText = completed
      ? 'Assemblaggio completato! Puoi continuare a ruotare la molecola o passare a Esplora per ispezionare atomi e legami.'
      : this.placedIds.size === 0
        ? 'Assemblaggio libero: scegli qualsiasi componente per iniziare (consigliato C2 al centro, oppure uno dei gruppi carbossilici/ossidrilico).'
        : (nextSpec?.stepGuidance ??
          'Continua collegando i componenti rimanenti sullo scheletro.');

    this.callbacks.onStatusChange({
      placedIds: new Set(this.placedIds),
      selectedPieceId: this.selectedPieceId,
      hintedPieceId: this.hintedPieceId,
      nextRecommendedId: nextId,
      attempts: this.attempts,
      mistakes: this.mistakes,
      completed,
      feedbackTitle: this.feedbackTitle,
      feedbackMessage: this.feedbackMessage,
      feedbackTone: this.feedbackTone,
      guidanceText,
    });
  }

  override update(): void {
    const dt = Math.min(xb.getDeltaTime(), 0.05);
    const targetRingOpacity = this.isRotatingScaffold ? 0.92 : 0.45;
    this.orbitalRingMat.opacity = THREE.MathUtils.damp(
      this.orbitalRingMat.opacity,
      targetRingOpacity,
      10,
      dt,
    );
    this.orbitalRingMat.color.setHex(
      this.isRotatingScaffold
        ? HIGHLIGHT_COLORS.ringActive
        : HIGHLIGHT_COLORS.ringIdle,
    );

    for (const bondMesh of this.connectorBonds.values()) {
      if (bondMesh.visible && bondMesh.material.emissiveIntensity > 0.005) {
        bondMesh.material.emissiveIntensity = THREE.MathUtils.damp(
          bondMesh.material.emissiveIntensity,
          0,
          6,
          dt,
        );
      }
    }
  }

  override dispose(): void {
    this.sharedSphereGeo.dispose();
    this.sharedCylinderGeo.dispose();
    this.sharedRingGeo.dispose();
    this.pedestalGeo.dispose();
    this.orbitalRingGeo.dispose();
    this.orbitalHitGeo.dispose();
    this.tickGeo.dispose();
    this.orbitalRingMat.dispose();
    this.orbitalHitMat.dispose();
    for (const mat of this.pedestalMaterials) mat.dispose();
    for (const bondMesh of this.connectorBonds.values()) {
      bondMesh.material.dispose();
    }
    for (const previewMesh of this.previewLinks.values()) {
      previewMesh.material.dispose();
    }
  }
}
