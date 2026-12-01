import * as THREE from 'three';
import * as xb from 'xrblocks';
import {
  ANGSTROM_TO_METER,
  ATOM_RADII_ANGSTROM,
  ELEMENT_STYLE,
  HIGHLIGHT_COLORS,
} from '../constants.ts';
import { C2_LOCAL_CENTER_ANGSTROM } from '../data/malicAcidData.ts';
import type { AtomSpec, Enantiomer, ViewMode } from '../types.ts';

export interface AtomNodeCallbacks {
  onInspect: (atomId: string) => void;
  onHoverChange?: (atomId: string, hovered: boolean) => void;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

export class AtomNode extends xb.MeshScript<
  THREE.SphereGeometry,
  THREE.MeshPhysicalMaterial
> {
  readonly spec: AtomSpec;
  private readonly callbacks: AtomNodeCallbacks;

  private viewMode: ViewMode = 'ball-and-stick';
  private enantiomer: Enantiomer = 'L';
  private enantiomerBlend = 0;
  private currentRadius = 0.02;

  private selected = false;
  private groupHighlighted = false;
  private hovered = false;

  private readonly hasStereoSwap: boolean;
  private readonly offsetFromC2L = new THREE.Vector3();
  private readonly rotatedOffset = new THREE.Vector3();
  private readonly targetPosMeters = new THREE.Vector3();
  private readonly cameraWorldPos = new THREE.Vector3();

  private readonly targetEmissive = new THREE.Color(0x000000);
  private targetEmissiveIntensity = 0;

  private readonly selectionHalo: THREE.Mesh<
    THREE.TorusGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly chiralRing?: THREE.Mesh<
    THREE.TorusGeometry,
    THREE.MeshBasicMaterial
  >;

  constructor(
    spec: AtomSpec,
    sharedSphereGeo: THREE.SphereGeometry,
    sharedRingGeo: THREE.TorusGeometry,
    callbacks: AtomNodeCallbacks,
  ) {
    const style = ELEMENT_STYLE[spec.element];
    const material = new THREE.MeshPhysicalMaterial({
      color: style.color,
      roughness: style.roughness,
      metalness: style.metalness,
      clearcoat: style.clearcoat,
      clearcoatRoughness: style.clearcoatRoughness,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });

    super(sharedSphereGeo, material);

    this.spec = spec;
    this.callbacks = callbacks;
    this.name = spec.label;
    this.castShadow = true;
    this.receiveShadow = true;

    this.hasStereoSwap = !spec.positionL.equals(spec.positionD);
    this.offsetFromC2L.copy(spec.positionL).sub(C2_LOCAL_CENTER_ANGSTROM);

    this.currentRadius =
      ATOM_RADII_ANGSTROM[this.viewMode][spec.element] * ANGSTROM_TO_METER;
    this.scale.setScalar(this.currentRadius);
    this.position.copy(spec.positionL).multiplyScalar(ANGSTROM_TO_METER);

    this.selectionHalo = new THREE.Mesh(
      sharedRingGeo,
      new THREE.MeshBasicMaterial({
        color: HIGHLIGHT_COLORS.selectedEmissive,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.selectionHalo.xb = { pointerEvents: 'none' };
    this.selectionHalo.scale.setScalar(1.22);
    this.selectionHalo.visible = false;
    this.add(this.selectionHalo);

    if (spec.isChiralCenter) {
      this.chiralRing = new THREE.Mesh(
        sharedRingGeo,
        new THREE.MeshBasicMaterial({
          color: HIGHLIGHT_COLORS.chiralAccent,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        }),
      );
      this.chiralRing.xb = { pointerEvents: 'none' };
      this.chiralRing.scale.setScalar(1.36);
      this.chiralRing.rotation.x = Math.PI * 0.35;
      this.add(this.chiralRing);
    }
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
  }

  setEnantiomer(enantiomer: Enantiomer): void {
    this.enantiomer = enantiomer;
  }

  setHighlightState(selected: boolean, groupHighlighted: boolean): void {
    this.selected = selected;
    this.groupHighlighted = groupHighlighted;
    this.refreshHighlightTarget();
  }

  private refreshHighlightTarget(): void {
    if (this.selected) {
      this.targetEmissive.setHex(HIGHLIGHT_COLORS.selectedEmissive);
      this.targetEmissiveIntensity = 0.72;
      this.selectionHalo.material.color.setHex(
        HIGHLIGHT_COLORS.selectedEmissive,
      );
    } else if (this.hovered) {
      this.targetEmissive.setHex(HIGHLIGHT_COLORS.hoverEmissive);
      this.targetEmissiveIntensity = 0.45;
      this.selectionHalo.material.color.setHex(HIGHLIGHT_COLORS.hoverEmissive);
    } else if (this.groupHighlighted) {
      this.targetEmissive.setHex(HIGHLIGHT_COLORS.groupEmissive);
      this.targetEmissiveIntensity = 0.36;
    } else {
      this.targetEmissive.setHex(0x000000);
      this.targetEmissiveIntensity = 0;
    }
  }

  override update(): void {
    const dt = Math.min(xb.getDeltaTime(), 0.05);

    // 1. Smooth radius transition across representation modes
    const targetRadius =
      ATOM_RADII_ANGSTROM[this.viewMode][this.spec.element] *
      ANGSTROM_TO_METER;
    this.currentRadius = THREE.MathUtils.damp(
      this.currentRadius,
      targetRadius,
      11,
      dt,
    );
    this.scale.setScalar(this.currentRadius);

    // 2. Smooth L <-> D circular-arc rotation around C2 chiral Y axis
    if (this.hasStereoSwap) {
      const targetBlend = this.enantiomer === 'D' ? 1 : 0;
      this.enantiomerBlend = THREE.MathUtils.damp(
        this.enantiomerBlend,
        targetBlend,
        10,
        dt,
      );
      this.rotatedOffset
        .copy(this.offsetFromC2L)
        .applyAxisAngle(Y_AXIS, this.enantiomerBlend * Math.PI);
      this.targetPosMeters
        .copy(C2_LOCAL_CENTER_ANGSTROM)
        .add(this.rotatedOffset)
        .multiplyScalar(ANGSTROM_TO_METER);
      this.position.copy(this.targetPosMeters);
    }

    // 3. Smooth emissive highlight transitions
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

    // 4. Selection halo visibility & billboard orientation
    const targetHaloOpacity = this.selected ? 0.92 : this.hovered ? 0.55 : 0;
    this.selectionHalo.material.opacity = THREE.MathUtils.damp(
      this.selectionHalo.material.opacity,
      targetHaloOpacity,
      14,
      dt,
    );
    this.selectionHalo.visible = this.selectionHalo.material.opacity > 0.02;
    if (this.selectionHalo.visible && xb.core.camera) {
      xb.core.camera.getWorldPosition(this.cameraWorldPos);
      this.selectionHalo.lookAt(this.cameraWorldPos);
    }

    // 5. Gentle orbital accent on the C2 chiral center ring
    if (this.chiralRing) {
      this.chiralRing.rotation.z += dt * 0.45;
      const targetRingScale =
        this.viewMode === 'space-filling' ? 1.14 : 1.38;
      const nextScale = THREE.MathUtils.damp(
        this.chiralRing.scale.x,
        targetRingScale,
        10,
        dt,
      );
      this.chiralRing.scale.setScalar(nextScale);
    }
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
    this.selectionHalo.material.dispose();
    this.chiralRing?.material.dispose();
  }
}
