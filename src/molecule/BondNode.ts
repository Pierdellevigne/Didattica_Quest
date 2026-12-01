import * as THREE from 'three';
import * as xb from 'xrblocks';
import {
  ANGSTROM_TO_METER,
  BOND_COLOR,
  BOND_RADII_ANGSTROM,
  DOUBLE_BOND_OFFSET_ANGSTROM,
  HIGHLIGHT_COLORS,
} from '../constants.ts';
import type { BondSpec, ViewMode } from '../types.ts';
import type { AtomNode } from './AtomNode.ts';

export interface BondNodeCallbacks {
  onInspect: (bondId: string) => void;
  onHoverChange?: (bondId: string, hovered: boolean) => void;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

export class BondNode extends xb.Script {
  readonly spec: BondSpec;
  private readonly atomA: AtomNode;
  private readonly atomB: AtomNode;
  private readonly callbacks: BondNodeCallbacks;

  private viewMode: ViewMode = 'ball-and-stick';
  private currentRadius: number;

  private selected = false;
  private groupHighlighted = false;
  private hovered = false;

  private readonly material: THREE.MeshPhysicalMaterial;
  private readonly hitMaterial: THREE.MeshBasicMaterial;
  private readonly cylinders: THREE.Mesh<
    THREE.CylinderGeometry,
    THREE.MeshPhysicalMaterial
  >[] = [];
  private readonly hitProxy: THREE.Mesh<
    THREE.CylinderGeometry,
    THREE.MeshBasicMaterial
  >;

  private readonly targetEmissive = new THREE.Color(0x000000);
  private targetEmissiveIntensity = 0;

  // Scratch vectors to avoid per-frame allocations
  private readonly delta = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly midpoint = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly offsetDir = new THREE.Vector3();
  private readonly fallbackAxis = new THREE.Vector3(0, 0, 1);

  constructor(
    spec: BondSpec,
    atomA: AtomNode,
    atomB: AtomNode,
    sharedCylinderGeo: THREE.CylinderGeometry,
    callbacks: BondNodeCallbacks,
  ) {
    super();
    this.spec = spec;
    this.atomA = atomA;
    this.atomB = atomB;
    this.callbacks = callbacks;
    this.name = spec.label;

    this.material = new THREE.MeshPhysicalMaterial({
      color: BOND_COLOR,
      roughness: 0.35,
      metalness: 0.16,
      clearcoat: 0.25,
      clearcoatRoughness: 0.28,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });

    this.hitMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });

    const count = spec.order === 2 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(sharedCylinderGeo, this.material);
      mesh.xb = { pointerEvents: 'none' };
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.cylinders.push(mesh);
      this.add(mesh);
    }

    this.hitProxy = new THREE.Mesh(sharedCylinderGeo, this.hitMaterial);
    this.hitProxy.name = `${spec.label} bersaglio`;
    this.add(this.hitProxy);

    this.currentRadius = this.getTargetRadius();
    this.syncGeometryTransforms();
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
  }

  setHighlightState(selected: boolean, groupHighlighted: boolean): void {
    this.selected = selected;
    this.groupHighlighted = groupHighlighted;
    this.refreshHighlightTarget();
  }

  private getTargetRadius(): number {
    const pair = BOND_RADII_ANGSTROM[this.viewMode];
    return (
      (this.spec.order === 2 ? pair.double : pair.single) * ANGSTROM_TO_METER
    );
  }

  private refreshHighlightTarget(): void {
    if (this.selected) {
      this.targetEmissive.setHex(HIGHLIGHT_COLORS.selectedEmissive);
      this.targetEmissiveIntensity = 0.85;
    } else if (this.hovered) {
      this.targetEmissive.setHex(HIGHLIGHT_COLORS.hoverEmissive);
      this.targetEmissiveIntensity = 0.5;
    } else if (this.groupHighlighted) {
      this.targetEmissive.setHex(HIGHLIGHT_COLORS.groupEmissive);
      this.targetEmissiveIntensity = 0.42;
    } else {
      this.targetEmissive.setHex(0x000000);
      this.targetEmissiveIntensity = 0;
    }
  }

  private syncGeometryTransforms(): void {
    const posA = this.atomA.position;
    const posB = this.atomB.position;

    this.delta.subVectors(posB, posA);
    const length = this.delta.length();
    if (length < 1e-5) return;

    this.dir.copy(this.delta).divideScalar(length);
    this.midpoint.addVectors(posA, posB).multiplyScalar(0.5);
    this.quat.setFromUnitVectors(UP_AXIS, this.dir);

    this.hitProxy.position.copy(this.midpoint);
    this.hitProxy.quaternion.copy(this.quat);
    const hitRadius = Math.max(this.currentRadius * 2.4, 0.013);
    this.hitProxy.scale.set(hitRadius, length, hitRadius);

    if (this.cylinders.length === 1) {
      const cyl = this.cylinders[0];
      cyl.position.copy(this.midpoint);
      cyl.quaternion.copy(this.quat);
      cyl.scale.set(this.currentRadius, length, this.currentRadius);
      return;
    }

    // Double bond: offset two parallel cylinders symmetrically in the carboxyl plane
    const hint = this.spec.planeNormalHint ?? this.fallbackAxis;
    this.offsetDir.crossVectors(this.dir, hint);
    if (this.offsetDir.lengthSq() < 1e-6) {
      this.offsetDir.crossVectors(this.dir, UP_AXIS);
    }
    this.offsetDir.normalize();

    const offsetMeters =
      (this.viewMode === 'space-filling'
        ? DOUBLE_BOND_OFFSET_ANGSTROM * 0.45
        : DOUBLE_BOND_OFFSET_ANGSTROM) * ANGSTROM_TO_METER;

    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? -1 : 1;
      const cyl = this.cylinders[i];
      cyl.position
        .copy(this.midpoint)
        .addScaledVector(this.offsetDir, sign * offsetMeters);
      cyl.quaternion.copy(this.quat);
      cyl.scale.set(this.currentRadius, length, this.currentRadius);
    }
  }

  override update(): void {
    const dt = Math.min(xb.getDeltaTime(), 0.05);

    this.currentRadius = THREE.MathUtils.damp(
      this.currentRadius,
      this.getTargetRadius(),
      11,
      dt,
    );
    this.syncGeometryTransforms();

    this.material.emissive.lerp(
      this.targetEmissive,
      1 - Math.exp(-12 * dt),
    );
    this.material.emissiveIntensity = THREE.MathUtils.damp(
      this.material.emissiveIntensity,
      this.targetEmissiveIntensity,
      12,
      dt,
    );
  }

  override onHoverEnter(event: xb.HoverEvent): void {
    this.hovered = true;
    this.refreshHighlightTarget();
    this.callbacks.onHoverChange?.(this.spec.id, true);
    event.stopPropagation();
  }

  override onHoverExit(event: xb.HoverEvent): void {
    this.hovered = false;
    this.refreshHighlightTarget();
    this.callbacks.onHoverChange?.(this.spec.id, false);
    event.stopPropagation();
  }

  override onObjectSelectStart(event: xb.SelectEvent): void {
    this.callbacks.onInspect(this.spec.id);
    event.stopPropagation();
  }

  override onObjectTouchStart(event: xb.ObjectTouchStartEvent): void {
    this.callbacks.onInspect(this.spec.id);
    event.stopPropagation();
  }

  override dispose(): void {
    this.material.dispose();
    this.hitMaterial.dispose();
  }
}
