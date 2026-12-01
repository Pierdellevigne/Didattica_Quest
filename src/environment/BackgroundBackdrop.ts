import * as THREE from 'three';
import * as xb from 'xrblocks';
import { DEFAULT_BACKGROUND_CONFIG } from '../constants.ts';
import type { BackgroundConfig } from '../types.ts';

/**
 * Renders an unlit, opaque, pointer-transparent sky sphere around the active
 * camera when solid background mode is selected, cleanly replacing both the
 * simulator room and WebXR passthrough with any user-chosen uniform color.
 */
export class BackgroundBackdrop extends xb.Script {
  private readonly geometry: THREE.SphereGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly dome: THREE.Mesh;
  private readonly tmpCameraPos = new THREE.Vector3();

  constructor(initialConfig: BackgroundConfig = DEFAULT_BACKGROUND_CONFIG) {
    super();
    this.name = 'Sfondo Uniforme Scena';

    this.geometry = new THREE.SphereGeometry(24, 48, 32);
    this.material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(initialConfig.colorHex),
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false,
    });

    this.dome = new THREE.Mesh(this.geometry, this.material);
    this.dome.name = 'Cupola Sfondo Uniforme';
    this.dome.renderOrder = -1000;
    this.dome.frustumCulled = false;
    this.dome.xb = {
      pointerEvents: 'none',
      interactionEnabled: false,
    };

    this.add(this.dome);
    this.applyConfig(initialConfig);
  }

  applyConfig(config: BackgroundConfig): void {
    this.material.color.set(config.colorHex);
    this.dome.visible = config.mode === 'solid';
  }

  override update(): void {
    if (!this.dome.visible) return;

    const renderer = xb.core.renderer;
    const activeCamera =
      renderer?.xr?.isPresenting
        ? renderer.xr.getCamera()
        : xb.core.camera;

    if (!activeCamera) return;
    activeCamera.getWorldPosition(this.tmpCameraPos);
    this.dome.position.copy(this.tmpCameraPos);
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
