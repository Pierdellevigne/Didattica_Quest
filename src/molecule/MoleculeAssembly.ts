import * as THREE from 'three';
import * as xb from 'xrblocks';
import {
  HIGHLIGHT_COLORS,
  MOLECULE_STAGE_POS,
  MOLECULE_STAGE_ROT,
} from '../constants.ts';
import {
  ATOMS,
  ATOMS_BY_ID,
  BONDS,
  BONDS_BY_ID,
  FUNCTIONAL_GROUPS,
} from '../data/malicAcidData.ts';
import type {
  DragMode,
  Enantiomer,
  FunctionalGroupId,
  InspectionTarget,
  ViewMode,
} from '../types.ts';
import { AtomNode } from './AtomNode.ts';
import { BondNode } from './BondNode.ts';

export interface MoleculeAssemblyCallbacks {
  onSelectTarget: (target: InspectionTarget) => void;
  onHoverTargetChange?: (label: string | null) => void;
}

export class MoleculeAssembly extends xb.Script {
  private readonly callbacks: MoleculeAssemblyCallbacks;
  private readonly atomNodes = new Map<string, AtomNode>();
  private readonly bondNodes = new Map<string, BondNode>();

  private readonly sharedSphereGeo = new THREE.SphereGeometry(1, 36, 24);
  private readonly sharedCylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 20);
  private readonly sharedHaloRingGeo = new THREE.TorusGeometry(1, 0.085, 12, 48);

  private readonly orbitalRingGeo = new THREE.TorusGeometry(0.23, 0.0042, 14, 72);
  private readonly orbitalHitGeo = new THREE.TorusGeometry(0.23, 0.026, 8, 36);
  private readonly tickGeo = new THREE.BoxGeometry(0.012, 0.003, 0.004);

  private readonly orbitalRingMat = new THREE.MeshBasicMaterial({
    color: HIGHLIGHT_COLORS.ringIdle,
    transparent: true,
    opacity: 0.48,
  });
  private readonly orbitalHitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  private readonly orbitalRingGroup = new THREE.Group();

  private dragMode: DragMode = 'move';
  private isResettingPose = false;
  private isManipulating = false;

  private readonly targetPosePos = MOLECULE_STAGE_POS.clone();
  private readonly targetPoseQuat = new THREE.Quaternion().setFromEuler(
    MOLECULE_STAGE_ROT,
  );
  private readonly targetPoseScale = new THREE.Vector3(1, 1, 1);

  constructor(callbacks: MoleculeAssemblyCallbacks) {
    super();
    this.callbacks = callbacks;
    this.name = 'Molecola di Acido Malico';

    this.position.copy(MOLECULE_STAGE_POS);
    this.rotation.copy(MOLECULE_STAGE_ROT);

    this.buildAtomsAndBonds();
    this.buildOrbitalRing();
    this.applyDragMode();
  }

  private buildAtomsAndBonds(): void {
    for (const atomSpec of ATOMS) {
      const node = new AtomNode(
        atomSpec,
        this.sharedSphereGeo,
        this.sharedHaloRingGeo,
        {
          onInspect: (atomId) =>
            this.callbacks.onSelectTarget({ kind: 'atom', atomId }),
          onHoverChange: (atomId, hovered) => {
            const spec = ATOMS_BY_ID.get(atomId);
            this.callbacks.onHoverTargetChange?.(
              hovered && spec ? spec.label : null,
            );
          },
        },
      );
      this.atomNodes.set(atomSpec.id, node);
      this.add(node);
    }

    for (const bondSpec of BONDS) {
      const atomA = this.atomNodes.get(bondSpec.atomA);
      const atomB = this.atomNodes.get(bondSpec.atomB);
      if (!atomA || !atomB) continue;

      const bondNode = new BondNode(
        bondSpec,
        atomA,
        atomB,
        this.sharedCylinderGeo,
        {
          onInspect: (bondId) =>
            this.callbacks.onSelectTarget({ kind: 'bond', bondId }),
          onHoverChange: (bondId, hovered) => {
            const spec = BONDS_BY_ID.get(bondId);
            this.callbacks.onHoverTargetChange?.(
              hovered && spec ? spec.label : null,
            );
          },
        },
      );
      this.bondNodes.set(bondSpec.id, bondNode);
      this.add(bondNode);
    }
  }

  private buildOrbitalRing(): void {
    this.orbitalRingGroup.name = 'Anello Orbitale di Manipolazione';
    this.orbitalRingGroup.position.set(0, -0.22, 0);
    this.orbitalRingGroup.rotation.x = Math.PI / 2;

    const visibleRing = new THREE.Mesh(this.orbitalRingGeo, this.orbitalRingMat);
    visibleRing.xb = { pointerEvents: 'none' };
    this.orbitalRingGroup.add(visibleRing);

    const hitRing = new THREE.Mesh(this.orbitalHitGeo, this.orbitalHitMat);
    this.orbitalRingGroup.add(hitRing);

    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      const tick = new THREE.Mesh(this.tickGeo, this.orbitalRingMat);
      tick.position.set(Math.cos(angle) * 0.23, Math.sin(angle) * 0.23, 0);
      tick.rotation.z = angle;
      tick.xb = { pointerEvents: 'none' };
      this.orbitalRingGroup.add(tick);
    }

    this.add(this.orbitalRingGroup);
  }

  private applyDragMode(): void {
    const primaryAction =
      this.dragMode === 'move'
        ? xb.ManipulationAction.Translate
        : xb.ManipulationAction.Rotate;
    const ringAction =
      this.dragMode === 'move'
        ? xb.ManipulationAction.Rotate
        : xb.ManipulationAction.Translate;

    this.xb = {
      manipulation: {
        actions: {
          translate: { pushPull: true },
          rotate: { space: 'local' },
          scale: { minScale: 0.45, maxScale: 2.4 },
        },
        handle: { action: primaryAction },
      },
    };

    this.orbitalRingGroup.xb = {
      manipulationHandle: { action: ringAction },
    };
  }

  setViewMode(mode: ViewMode): void {
    for (const atom of this.atomNodes.values()) {
      atom.setViewMode(mode);
    }
    for (const bond of this.bondNodes.values()) {
      bond.setViewMode(mode);
    }
  }

  setEnantiomer(enantiomer: Enantiomer): void {
    for (const atom of this.atomNodes.values()) {
      atom.setEnantiomer(enantiomer);
    }
  }

  setDragMode(mode: DragMode): void {
    this.dragMode = mode;
    this.applyDragMode();
  }

  setHighlight(target: InspectionTarget): void {
    let selectedAtomId: string | null = null;
    let selectedBondId: string | null = null;
    let activeGroupId: FunctionalGroupId | null = null;

    if (target.kind === 'atom') {
      selectedAtomId = target.atomId;
      activeGroupId = ATOMS_BY_ID.get(target.atomId)?.groupId ?? null;
    } else if (target.kind === 'bond') {
      selectedBondId = target.bondId;
      activeGroupId = BONDS_BY_ID.get(target.bondId)?.groupId ?? null;
    } else if (target.kind === 'group') {
      activeGroupId = target.groupId;
    }

    const groupSpec = activeGroupId ? FUNCTIONAL_GROUPS[activeGroupId] : null;
    const groupAtoms = new Set(groupSpec?.atomIds ?? []);
    const groupBonds = new Set(groupSpec?.bondIds ?? []);

    for (const [id, atom] of this.atomNodes) {
      const isSelected = id === selectedAtomId;
      const isGroup =
        !isSelected &&
        (groupAtoms.has(id) ||
          (target.kind === 'group' && groupAtoms.has(id)));
      atom.setHighlightState(isSelected, isGroup);
    }

    for (const [id, bond] of this.bondNodes) {
      const isSelected = id === selectedBondId;
      const isGroup =
        !isSelected &&
        (groupBonds.has(id) ||
          (target.kind === 'group' && groupBonds.has(id)));
      bond.setHighlightState(isSelected, isGroup);
    }
  }

  resetPose(): void {
    this.isResettingPose = true;
  }

  override onObjectManipulate(event: xb.ManipulationEvent): void {
    if (event.phase === 'start' || event.phase === 'update') {
      this.isResettingPose = false;
      this.isManipulating = true;
    } else {
      this.isManipulating = false;
    }
  }

  override update(): void {
    const dt = Math.min(xb.getDeltaTime(), 0.05);

    const targetOpacity = this.isManipulating ? 0.92 : 0.45;
    this.orbitalRingMat.opacity = THREE.MathUtils.damp(
      this.orbitalRingMat.opacity,
      targetOpacity,
      10,
      dt,
    );
    this.orbitalRingMat.color.setHex(
      this.isManipulating
        ? HIGHLIGHT_COLORS.ringActive
        : HIGHLIGHT_COLORS.ringIdle,
    );

    if (this.isResettingPose) {
      const alpha = 1 - Math.exp(-8 * dt);
      this.position.lerp(this.targetPosePos, alpha);
      this.quaternion.slerp(this.targetPoseQuat, alpha);
      this.scale.lerp(this.targetPoseScale, alpha);

      if (
        this.position.distanceToSquared(this.targetPosePos) < 1e-6 &&
        this.quaternion.angleTo(this.targetPoseQuat) < 0.005 &&
        this.scale.distanceToSquared(this.targetPoseScale) < 1e-6
      ) {
        this.position.copy(this.targetPosePos);
        this.quaternion.copy(this.targetPoseQuat);
        this.scale.copy(this.targetPoseScale);
        this.isResettingPose = false;
      }
    }
  }

  override dispose(): void {
    this.sharedSphereGeo.dispose();
    this.sharedCylinderGeo.dispose();
    this.sharedHaloRingGeo.dispose();
    this.orbitalRingGeo.dispose();
    this.orbitalHitGeo.dispose();
    this.tickGeo.dispose();
    this.orbitalRingMat.dispose();
    this.orbitalHitMat.dispose();
  }
}
