import * as THREE from 'three';
import * as xb from 'xrblocks';
import { HIGHLIGHT_COLORS } from '../constants.ts';
import type { AssemblyPieceId, AssemblyPieceSpec } from '../types.ts';

export type SocketVisualState =
  | 'placed'
  | 'open-ready'
  | 'open-locked'
  | 'hinted'
  | 'hover-valid'
  | 'hover-invalid';

export interface AssemblySocketCallbacks {
  onClick: (socketId: AssemblyPieceId) => void;
  onHoverChange: (socketId: AssemblyPieceId, hovered: boolean) => void;
}

export class AssemblySocket extends xb.MeshScript<
  THREE.SphereGeometry,
  THREE.MeshBasicMaterial
> {
  readonly spec: AssemblyPieceSpec;
  private readonly callbacks: AssemblySocketCallbacks;

  private visualState: SocketVisualState = 'open-ready';
  private pulsePhase = 0;

  private readonly ringMesh: THREE.Mesh<
    THREE.TorusGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly targetColor = new THREE.Color(HIGHLIGHT_COLORS.socketOpen);
  private targetOpacity = 0.45;
  private targetScale = 1;

  private readonly cameraWorldPos = new THREE.Vector3();

  constructor(
    spec: AssemblyPieceSpec,
    sharedSphereGeo: THREE.SphereGeometry,
    sharedRingGeo: THREE.TorusGeometry,
    callbacks: AssemblySocketCallbacks,
  ) {
    const mat = new THREE.MeshBasicMaterial({
      color: HIGHLIGHT_COLORS.socketOpen,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    super(sharedSphereGeo, mat);

    this.spec = spec;
    this.callbacks = callbacks;
    this.name = `Sito di aggancio: ${spec.shortLabel}`;
    this.scale.setScalar(0.036);

    this.ringMesh = new THREE.Mesh(
      sharedRingGeo,
      new THREE.MeshBasicMaterial({
        color: HIGHLIGHT_COLORS.socketOpen,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    this.ringMesh.xb = { pointerEvents: 'none' };
    this.ringMesh.scale.setScalar(1.32);
    this.add(this.ringMesh);
  }

  setVisualState(state: SocketVisualState): void {
    this.visualState = state;

    switch (state) {
      case 'placed':
        this.visible = false;
        this.xb = { pointerEvents: 'none' };
        return;
      case 'hover-valid':
        this.visible = true;
        this.xb = { pointerEvents: 'auto' };
        this.targetColor.setHex(HIGHLIGHT_COLORS.socketValid);
        this.targetOpacity = 0.72;
        this.targetScale = 0.044;
        break;
      case 'hover-invalid':
        this.visible = true;
        this.xb = { pointerEvents: 'auto' };
        this.targetColor.setHex(HIGHLIGHT_COLORS.socketInvalid);
        this.targetOpacity = 0.68;
        this.targetScale = 0.042;
        break;
      case 'hinted':
        this.visible = true;
        this.xb = { pointerEvents: 'auto' };
        this.targetColor.setHex(HIGHLIGHT_COLORS.socketHint);
        this.targetOpacity = 0.65;
        this.targetScale = 0.043;
        break;
      case 'open-ready':
        this.visible = true;
        this.xb = { pointerEvents: 'auto' };
        this.targetColor.setHex(HIGHLIGHT_COLORS.socketOpen);
        this.targetOpacity = 0.36;
        this.targetScale = 0.036;
        break;
      case 'open-locked':
        this.visible = true;
        this.xb = { pointerEvents: 'auto' };
        this.targetColor.setHex(0x64748b);
        this.targetOpacity = 0.18;
        this.targetScale = 0.03;
        break;
    }
  }

  override update(): void {
    if (!this.visible) return;
    const dt = Math.min(xb.getDeltaTime(), 0.05);
    this.pulsePhase += dt * 3.4;

    const pulse =
      this.visualState === 'hinted' || this.visualState === 'hover-valid'
        ? 1 + Math.sin(this.pulsePhase * 1.8) * 0.12
        : 1 + Math.sin(this.pulsePhase) * 0.05;

    const s = THREE.MathUtils.damp(
      this.scale.x,
      this.targetScale * pulse,
      12,
      dt,
    );
    this.scale.setScalar(s);

    const cAlpha = 1 - Math.exp(-12 * dt);
    this.material.color.lerp(this.targetColor, cAlpha);
    this.ringMesh.material.color.lerp(this.targetColor, cAlpha);

    this.material.opacity = THREE.MathUtils.damp(
      this.material.opacity,
      this.targetOpacity,
      12,
      dt,
    );
    this.ringMesh.material.opacity = Math.min(
      0.95,
      this.material.opacity * 1.6,
    );

    if (xb.core.camera) {
      xb.core.camera.getWorldPosition(this.cameraWorldPos);
      this.ringMesh.lookAt(this.cameraWorldPos);
    }
  }

  override onHoverEnter(event: xb.HoverEvent): void {
    if (this.visualState === 'placed') return;
    this.callbacks.onHoverChange(this.spec.id, true);
    event.stopPropagation();
  }

  override onHoverExit(event: xb.HoverEvent): void {
    this.callbacks.onHoverChange(this.spec.id, false);
    event.stopPropagation();
  }

  override onObjectSelectStart(event: xb.SelectEvent): void {
    if (this.visualState === 'placed') return;
    this.callbacks.onClick(this.spec.id);
    event.stopPropagation();
  }

  override onObjectTouchStart(event: xb.ObjectTouchStartEvent): void {
    if (this.visualState === 'placed') return;
    this.callbacks.onClick(this.spec.id);
    event.stopPropagation();
  }

  override dispose(): void {
    this.material.dispose();
    this.ringMesh.material.dispose();
  }
}
