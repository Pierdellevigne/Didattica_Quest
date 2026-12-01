import * as THREE from 'three';
import * as xb from 'xrblocks';
import {
  ANGSTROM_TO_METER,
  ASSEMBLY_SCAFFOLD_POS,
  ASSEMBLY_SCAFFOLD_ROT,
  ATOM_RADII_ANGSTROM,
  BOND_COLOR,
  BOND_RADII_ANGSTROM,
  DOUBLE_BOND_OFFSET_ANGSTROM,
  ELEMENT_STYLE,
  HIGHLIGHT_COLORS,
} from '../constants.ts';
import { ATOMS_BY_ID, BONDS_BY_ID } from '../data/malicAcidData.ts';
import type { AssemblyPieceId, AssemblyPieceSpec, Enantiomer } from '../types.ts';

export interface AssemblyPieceCallbacks {
  onSelect: (pieceId: AssemblyPieceId) => void;
  onHoverChange: (pieceId: AssemblyPieceId, hovered: boolean) => void;
  onManipulate: (pieceId: AssemblyPieceId, event: xb.ManipulationEvent) => void;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const FALLBACK_NORMAL = new THREE.Vector3(0, 0, 1);
const IDENTITY_QUAT = new THREE.Quaternion();

export class AssemblyPiece extends xb.Script {
  readonly spec: AssemblyPieceSpec;
  private readonly callbacks: AssemblyPieceCallbacks;

  private enantiomer: Enantiomer = 'L';
  private placed = false;
  private selected = false;
  private hinted = false;
  private hovered = false;
  private dragging = false;

  private readonly trayPos = new THREE.Vector3();
  private readonly placedLocalPos = new THREE.Vector3();
  private readonly scaffoldQuat = new THREE.Quaternion().setFromEuler(
    ASSEMBLY_SCAFFOLD_ROT,
  );
  private readonly centroidMeters = new THREE.Vector3();
  private idleSpinAngle = 0;

  private readonly atomMaterials: THREE.MeshPhysicalMaterial[] = [];
  private readonly bondMaterials: THREE.MeshPhysicalMaterial[] = [];
  private readonly hitMaterial: THREE.MeshBasicMaterial;
  private readonly haloRing: THREE.Mesh<
    THREE.TorusGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly hitSphere: THREE.Mesh<
    THREE.SphereGeometry,
    THREE.MeshBasicMaterial
  >;

  private readonly atomMeshes = new Map<
    string,
    THREE.Mesh<THREE.SphereGeometry, THREE.MeshPhysicalMaterial>
  >();
  private readonly bondMeshes: Array<{
    bondId: string;
    cylinders: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshPhysicalMaterial>[];
  }> = [];

  private readonly targetEmissive = new THREE.Color(0x000000);
  private targetEmissiveIntensity = 0;
  private readonly cameraWorldPos = new THREE.Vector3();

  // Dedicated scratch vectors (never aliased across helper calls)
  private readonly tmpCentroidAtom = new THREE.Vector3();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpDelta = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpOffset = new THREE.Vector3();

  constructor(
    spec: AssemblyPieceSpec,
    sharedSphereGeo: THREE.SphereGeometry,
    sharedCylinderGeo: THREE.CylinderGeometry,
    sharedRingGeo: THREE.TorusGeometry,
    callbacks: AssemblyPieceCallbacks,
  ) {
    super();
    this.spec = spec;
    this.callbacks = callbacks;
    this.name = spec.name;

    this.trayPos.copy(ASSEMBLY_SCAFFOLD_POS).add(spec.trayOffset);
    this.position.copy(this.trayPos);
    this.quaternion.copy(this.scaffoldQuat);

    this.hitMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });

    this.hitSphere = new THREE.Mesh(sharedSphereGeo, this.hitMaterial);
    this.hitSphere.scale.setScalar(0.056);
    this.hitSphere.name = `${spec.shortLabel} presa`;
    this.add(this.hitSphere);

    this.haloRing = new THREE.Mesh(
      sharedRingGeo,
      new THREE.MeshBasicMaterial({
        color: HIGHLIGHT_COLORS.selectedEmissive,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.haloRing.xb = { pointerEvents: 'none' };
    this.haloRing.scale.setScalar(0.052);
    this.haloRing.visible = false;
    this.add(this.haloRing);

    this.buildVisuals(sharedSphereGeo, sharedCylinderGeo);
    this.enableManipulation();
  }

  private buildVisuals(
    sharedSphereGeo: THREE.SphereGeometry,
    sharedCylinderGeo: THREE.CylinderGeometry,
  ): void {
    for (const atomId of this.spec.atomIds) {
      const atomSpec = ATOMS_BY_ID.get(atomId);
      if (!atomSpec) continue;
      const style = ELEMENT_STYLE[atomSpec.element];
      const mat = new THREE.MeshPhysicalMaterial({
        color: style.color,
        roughness: style.roughness,
        metalness: style.metalness,
        clearcoat: style.clearcoat,
        clearcoatRoughness: style.clearcoatRoughness,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });
      this.atomMaterials.push(mat);

      const mesh = new THREE.Mesh(sharedSphereGeo, mat);
      mesh.xb = { pointerEvents: 'none' };
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const radius =
        ATOM_RADII_ANGSTROM['ball-and-stick'][atomSpec.element] *
        ANGSTROM_TO_METER;
      mesh.scale.setScalar(radius);
      this.atomMeshes.set(atomId, mesh);
      this.add(mesh);
    }

    for (const bondId of this.spec.internalBondIds) {
      const bondSpec = BONDS_BY_ID.get(bondId);
      if (!bondSpec) continue;
      const mat = new THREE.MeshPhysicalMaterial({
        color: BOND_COLOR,
        roughness: 0.35,
        metalness: 0.16,
        clearcoat: 0.25,
        clearcoatRoughness: 0.28,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });
      this.bondMaterials.push(mat);

      const cylinders: THREE.Mesh<
        THREE.CylinderGeometry,
        THREE.MeshPhysicalMaterial
      >[] = [];
      const count = bondSpec.order === 2 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const cyl = new THREE.Mesh(sharedCylinderGeo, mat);
        cyl.xb = { pointerEvents: 'none' };
        cyl.castShadow = true;
        cyl.receiveShadow = true;
        cylinders.push(cyl);
        this.add(cyl);
      }
      this.bondMeshes.push({ bondId, cylinders });
    }

    this.syncAtomAndBondOffsets();
  }

  private getAtomPosMeters(atomId: string, out: THREE.Vector3): THREE.Vector3 {
    const atomSpec = ATOMS_BY_ID.get(atomId);
    if (!atomSpec) return out.set(0, 0, 0);
    const src =
      this.enantiomer === 'D' ? atomSpec.positionD : atomSpec.positionL;
    return out.copy(src).multiplyScalar(ANGSTROM_TO_METER);
  }

  getCentroidMeters(out = new THREE.Vector3()): THREE.Vector3 {
    out.set(0, 0, 0);
    let count = 0;
    for (const atomId of this.spec.atomIds) {
      this.getAtomPosMeters(atomId, this.tmpCentroidAtom);
      out.add(this.tmpCentroidAtom);
      count++;
    }
    if (count > 0) out.divideScalar(count);
    return out;
  }

  private syncAtomAndBondOffsets(): void {
    this.getCentroidMeters(this.centroidMeters);
    this.placedLocalPos.copy(this.centroidMeters);

    for (const [atomId, mesh] of this.atomMeshes) {
      this.getAtomPosMeters(atomId, this.tmpA);
      mesh.position.copy(this.tmpA).sub(this.centroidMeters);
    }

    for (const entry of this.bondMeshes) {
      const bondSpec = BONDS_BY_ID.get(entry.bondId);
      if (!bondSpec) continue;
      const meshA = this.atomMeshes.get(bondSpec.atomA);
      const meshB = this.atomMeshes.get(bondSpec.atomB);
      if (!meshA || !meshB) continue;

      this.tmpDelta.subVectors(meshB.position, meshA.position);
      const length = this.tmpDelta.length();
      if (length < 1e-5) continue;

      this.tmpDir.copy(this.tmpDelta).divideScalar(length);
      this.tmpMid.addVectors(meshA.position, meshB.position).multiplyScalar(0.5);
      this.tmpQuat.setFromUnitVectors(UP_AXIS, this.tmpDir);

      const radius =
        (bondSpec.order === 2
          ? BOND_RADII_ANGSTROM['ball-and-stick'].double
          : BOND_RADII_ANGSTROM['ball-and-stick'].single) * ANGSTROM_TO_METER;

      if (entry.cylinders.length === 1) {
        const cyl = entry.cylinders[0];
        cyl.position.copy(this.tmpMid);
        cyl.quaternion.copy(this.tmpQuat);
        cyl.scale.set(radius, length, radius);
      } else {
        const hint = bondSpec.planeNormalHint ?? FALLBACK_NORMAL;
        this.tmpOffset.crossVectors(this.tmpDir, hint);
        if (this.tmpOffset.lengthSq() < 1e-6) {
          this.tmpOffset.crossVectors(this.tmpDir, UP_AXIS);
        }
        this.tmpOffset.normalize();
        const offsetMeters = DOUBLE_BOND_OFFSET_ANGSTROM * ANGSTROM_TO_METER;
        for (let i = 0; i < 2; i++) {
          const sign = i === 0 ? -1 : 1;
          const cyl = entry.cylinders[i];
          cyl.position
            .copy(this.tmpMid)
            .addScaledVector(this.tmpOffset, sign * offsetMeters);
          cyl.quaternion.copy(this.tmpQuat);
          cyl.scale.set(radius, length, radius);
        }
      }
    }
  }

  private enableManipulation(): void {
    this.xb = {
      manipulation: {
        actions: {
          translate: { pushPull: true },
        },
        handle: { action: xb.ManipulationAction.Translate },
      },
    };
  }

  setEnantiomer(enantiomer: Enantiomer): void {
    if (this.enantiomer === enantiomer) return;
    this.enantiomer = enantiomer;
    this.syncAtomAndBondOffsets();
  }

  setPlaced(placed: boolean): void {
    this.placed = placed;
    this.dragging = false;
    this.scale.setScalar(1);
    if (placed) {
      this.selected = false;
      this.hinted = false;
      this.hovered = false;
      this.getCentroidMeters(this.placedLocalPos);
      // Clear local manipulation so pointer drags on placed fragments bubble up
      // to the parent scaffoldGroup to rotate the partially assembled molecule.
      this.xb = undefined;
    } else {
      this.enableManipulation();
    }
    this.refreshHighlight();
  }

  isPlaced(): boolean {
    return this.placed;
  }

  setSelectionAndHint(selected: boolean, hinted: boolean): void {
    this.selected = selected;
    this.hinted = hinted;
    this.refreshHighlight();
  }

  resetToTray(immediate = false): void {
    this.setPlaced(false);
    this.selected = false;
    this.hinted = false;
    this.hovered = false;
    this.scale.setScalar(1);
    if (immediate) {
      this.position.copy(this.trayPos);
      this.quaternion.copy(this.scaffoldQuat);
    }
    this.refreshHighlight();
  }

  private refreshHighlight(): void {
    if (this.placed) {
      this.targetEmissive.setHex(0x000000);
      this.targetEmissiveIntensity = 0;
      return;
    }

    if (this.selected) {
      this.targetEmissive.setHex(HIGHLIGHT_COLORS.selectedEmissive);
      this.targetEmissiveIntensity = 0.65;
      this.haloRing.material.color.setHex(HIGHLIGHT_COLORS.selectedEmissive);
    } else if (this.hinted) {
      this.targetEmissive.setHex(HIGHLIGHT_COLORS.socketHint);
      this.targetEmissiveIntensity = 0.6;
      this.haloRing.material.color.setHex(HIGHLIGHT_COLORS.socketHint);
    } else if (this.hovered || this.dragging) {
      this.targetEmissive.setHex(HIGHLIGHT_COLORS.hoverEmissive);
      this.targetEmissiveIntensity = 0.42;
      this.haloRing.material.color.setHex(HIGHLIGHT_COLORS.hoverEmissive);
    } else {
      this.targetEmissive.setHex(0x000000);
      this.targetEmissiveIntensity = 0;
    }
  }

  override update(): void {
    const dt = Math.min(xb.getDeltaTime(), 0.05);

    // Guarantee rigid molecular proportions (never distorted on drag/release)
    this.scale.setScalar(1);

    if (this.placed) {
      // Positioned in scaffoldGroup local space so the whole molecule rotates rigidly
      const alpha = 1 - Math.exp(-15 * dt);
      this.position.lerp(this.placedLocalPos, alpha);
      this.quaternion.slerp(IDENTITY_QUAT, alpha);
    } else if (!this.dragging) {
      const alpha = 1 - Math.exp(-9 * dt);
      this.idleSpinAngle += dt * 0.45;
      this.tmpB.copy(this.trayPos);
      this.tmpB.y += Math.sin(this.idleSpinAngle * 1.8) * 0.004;
      this.position.lerp(this.tmpB, alpha);

      if (this.selected || this.hinted) {
        this.quaternion.slerp(this.scaffoldQuat, alpha);
      } else {
        this.tmpQuat
          .setFromAxisAngle(UP_AXIS, Math.sin(this.idleSpinAngle * 0.7) * 0.22)
          .premultiply(this.scaffoldQuat);
        this.quaternion.slerp(this.tmpQuat, alpha);
      }
    } else {
      const alpha = 1 - Math.exp(-12 * dt);
      this.quaternion.slerp(this.scaffoldQuat, alpha);
    }

    const colorAlpha = 1 - Math.exp(-12 * dt);
    for (const mat of this.atomMaterials) {
      mat.emissive.lerp(this.targetEmissive, colorAlpha);
      mat.emissiveIntensity = THREE.MathUtils.damp(
        mat.emissiveIntensity,
        this.targetEmissiveIntensity,
        12,
        dt,
      );
    }
    for (const mat of this.bondMaterials) {
      mat.emissive.lerp(this.targetEmissive, colorAlpha);
      mat.emissiveIntensity = THREE.MathUtils.damp(
        mat.emissiveIntensity,
        this.targetEmissiveIntensity,
        12,
        dt,
      );
    }

    const targetHaloOpacity =
      !this.placed && (this.selected || this.hinted || this.hovered)
        ? this.selected || this.hinted
          ? 0.85
          : 0.48
        : 0;
    this.haloRing.material.opacity = THREE.MathUtils.damp(
      this.haloRing.material.opacity,
      targetHaloOpacity,
      14,
      dt,
    );
    this.haloRing.visible = this.haloRing.material.opacity > 0.02;
    if (this.haloRing.visible && xb.core.camera) {
      xb.core.camera.getWorldPosition(this.cameraWorldPos);
      this.haloRing.lookAt(this.cameraWorldPos);
    }
  }

  override onHoverEnter(event: xb.HoverEvent): void {
    if (this.placed) return;
    this.hovered = true;
    this.refreshHighlight();
    this.callbacks.onHoverChange(this.spec.id, true);
    event.stopPropagation();
  }

  override onHoverExit(event: xb.HoverEvent): void {
    if (this.placed) return;
    this.hovered = false;
    this.refreshHighlight();
    this.callbacks.onHoverChange(this.spec.id, false);
    event.stopPropagation();
  }

  override onObjectSelectStart(event: xb.SelectEvent): void {
    if (this.placed) return;
    this.callbacks.onSelect(this.spec.id);
    event.stopPropagation();
  }

  override onObjectTouchStart(event: xb.ObjectTouchStartEvent): void {
    if (this.placed) return;
    this.callbacks.onSelect(this.spec.id);
    event.stopPropagation();
  }

  override onObjectManipulate(event: xb.ManipulationEvent): void {
    if (this.placed) return;
    if (event.phase === 'start') {
      this.dragging = true;
      this.refreshHighlight();
    } else if (event.phase === 'end' || event.phase === 'cancel') {
      this.dragging = false;
      this.refreshHighlight();
    }
    this.callbacks.onManipulate(this.spec.id, event);
  }

  override dispose(): void {
    for (const mat of this.atomMaterials) mat.dispose();
    for (const mat of this.bondMaterials) mat.dispose();
    this.hitMaterial.dispose();
    this.haloRing.material.dispose();
  }
}
