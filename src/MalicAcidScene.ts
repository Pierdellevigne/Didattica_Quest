import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import { ColocationManager, type PoseData } from './ColocationManager.ts';
import { DEFAULT_BACKGROUND_CONFIG, UI_COLORS } from './constants.ts';
import { BackgroundBackdrop } from './environment/BackgroundBackdrop.ts';
import { AssemblyWorkbench } from './molecule/AssemblyWorkbench.ts';
import { MoleculeAssembly } from './molecule/MoleculeAssembly.ts';
import type {
  AppMode,
  AssemblyPieceId,
  AssemblyStatusSnapshot,
  BackgroundConfig,
  BackgroundMode,
  DragMode,
  Enantiomer,
  FunctionalGroupId,
  InspectionTarget,
  ViewMode,
} from './types.ts';
import { BackgroundCard } from './ui/BackgroundCard.ts';
import { InspectorCard } from './ui/InspectorCard.ts';
import { MoleculeControlCard } from './ui/MoleculeControlCard.ts';

const EXPLORE_HINT =
  'Trascina la molecola o l’anello orbitale per spostare e ruotare · Pizzica/scorri per ingrandire · Tocca un atomo o legame per ispezionarlo';
const ASSEMBLE_HINT =
  'Inizia da qualsiasi frammento: trascinalo su un nodo luminoso o selezionalo e clicca il nodo · Usa l’anello orbitale per ruotare il modello';

export class MalicAcidScene extends xb.Script {
  private appMode: AppMode = 'explore';
  private viewMode: ViewMode = 'ball-and-stick';
  private enantiomer: Enantiomer = 'L';
  private dragMode: DragMode = 'move';
  private inspectionTarget: InspectionTarget = { kind: 'overview' };
  private latestAssemblyStatus: AssemblyStatusSnapshot | null = null;
  private tipsVisible = true;
  private backgroundConfig: BackgroundConfig = { ...DEFAULT_BACKGROUND_CONFIG };
  private backgroundPanelVisible = false;

  private readonly worldAnchorGroup = new THREE.Group();
  private readonly colocation: ColocationManager;
  private isApplyingRemoteState = false;
  private lastNetSyncTime = 0;

  private readonly backdrop: BackgroundBackdrop;
  private readonly assembly: MoleculeAssembly;
  private readonly workbench: AssemblyWorkbench;
  private readonly controlCard: MoleculeControlCard;
  private readonly inspectorCard: InspectorCard;
  private readonly backgroundCard: BackgroundCard;
  private readonly hintText: xb.UIText;
  private readonly tipsCard: xb.UICard;

  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private previousEnvironment: THREE.Texture | null = null;

  constructor() {
    super();

    this.backdrop = new BackgroundBackdrop(this.backgroundConfig);

    this.assembly = new MoleculeAssembly({
      onSelectTarget: (target) => this.handleSelectTarget(target),
      onHoverTargetChange: (label) => this.handleHoverChange(label),
    });

    this.workbench = new AssemblyWorkbench({
      onStatusChange: (snapshot) => this.handleAssemblyStatus(snapshot),
      onHoverLabelChange: (label) => this.handleHoverChange(label),
      onPieceDrag: (pieceId, phase, pos, quat) => {
        if (!this.isApplyingRemoteState) {
          this.colocation.sendAction('PIECE_DRAG', {
            pieceId,
            phase,
            pos,
            quat,
          });
        }
      },
      onPiecePlaced: (pieceId, placedIds) => {
        if (!this.isApplyingRemoteState) {
          this.colocation.sendStatePatch({ placedPieces: placedIds });
          this.colocation.sendAction('PIECE_PLACED', { pieceId });
        }
      },
      onScaffoldRotate: (quat) => {
        if (!this.isApplyingRemoteState) {
          this.colocation.sendAction('SCAFFOLD_ROT', { quat });
        }
      },
    });
    this.workbench.visible = false;

    this.controlCard = new MoleculeControlCard({
      onChangeAppMode: (mode) => this.handleAppModeChange(mode),
      onChangeViewMode: (mode) => this.handleViewModeChange(mode),
      onChangeEnantiomer: (enantiomer) =>
        this.handleEnantiomerChange(enantiomer),
      onChangeDragMode: (mode) => this.handleDragModeChange(mode),
      onSelectGroup: (groupId) => this.handleFocusGroup(groupId),
      onShowOverview: () => this.handleSelectTarget({ kind: 'overview' }),
      onResetPose: () => {
        this.assembly.resetPose();
        if (!this.isApplyingRemoteState) {
          this.colocation.sendAction('RESET_POSE');
        }
      },
      onRequestHint: () => {
        this.workbench.triggerHint();
        if (!this.isApplyingRemoteState) {
          this.colocation.sendAction('HINT');
        }
      },
      onResetAssembly: () => {
        this.workbench.resetAssembly();
        if (!this.isApplyingRemoteState) {
          this.colocation.sendStatePatch({ placedPieces: [] });
          this.colocation.sendAction('RESET_ASSEMBLY');
        }
      },
      onToggleTips: () => this.setTipsVisible(!this.tipsVisible),
      onChangeBackgroundMode: (mode) => this.handleBackgroundModeChange(mode),
      onToggleBackgroundPanel: () =>
        this.setBackgroundPanelVisible(!this.backgroundPanelVisible),
    });

    this.backgroundCard = new BackgroundCard({
      onChangeMode: (mode) => this.handleBackgroundModeChange(mode),
      onChangeColor: (colorHex, forceSolid = true) =>
        this.handleBackgroundColorChange(colorHex, forceSolid),
      onClose: () => this.setBackgroundPanelVisible(false),
    });
    this.backgroundCard.visible = this.backgroundPanelVisible;

    this.inspectorCard = new InspectorCard({
      onShowOverview: () => this.handleSelectTarget({ kind: 'overview' }),
      onFocusGroup: (groupId) => this.handleFocusGroup(groupId),
      onRequestHint: () => {
        this.workbench.triggerHint();
        if (!this.isApplyingRemoteState) {
          this.colocation.sendAction('HINT');
        }
      },
      onResetAssembly: () => {
        this.workbench.resetAssembly();
        if (!this.isApplyingRemoteState) {
          this.colocation.sendStatePatch({ placedPieces: [] });
          this.colocation.sendAction('RESET_ASSEMBLY');
        }
      },
      onSwitchToExplore: () => this.handleAppModeChange('explore'),
    });

    this.hintText = new xb.UIText({
      text: EXPLORE_HINT,
      pointerEvents: 'none',
      style: {
        flexGrow: 1,
        fontSize: 13,
        lineHeight: 1.35,
        textAlign: 'left',
        color: UI_COLORS.textSecondary,
      },
    });

    const hostButton = new xb.UIButton({
      label: 'Host',
      style: {
        paddingLeft: 10,
        paddingRight: 10,
        height: 34,
        borderRadius: 17,
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
        backgroundColor: '#059669',
      },
      onClick: () => this.colocation.startAsHost(),
    });

    const joinButton = new xb.UIButton({
      label: 'Entra',
      style: {
        paddingLeft: 10,
        paddingRight: 10,
        height: 34,
        borderRadius: 17,
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
        backgroundColor: '#2563eb',
      },
      onClick: () => this.colocation.joinRoom(),
    });

    const alignButton = new xb.UIButton({
      label: 'Allinea',
      style: {
        paddingLeft: 10,
        paddingRight: 10,
        height: 34,
        borderRadius: 17,
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
        backgroundColor: '#d97706',
      },
      onClick: () => this.calibrateRoomAnchor(),
    });

    const closeTipsButton = new xb.UIButton({
      icon: 'close',
      ariaLabel: 'Chiudi suggerimenti di movimento',
      style: {
        width: 34,
        height: 34,
        padding: 0,
        borderRadius: 17,
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
        backgroundColor: UI_COLORS.surfaceSubtle,
        borderColor: 'rgba(255, 255, 255, 0.2)',
        borderWidth: 1,
      },
      onClick: () => this.setTipsVisible(false),
    });

    this.tipsCard = new xb.UICard({
      size: { width: 0.98, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        padding: 12,
      },
      children: [
        this.hintText,
        hostButton,
        joinButton,
        alignButton,
        closeTipsButton,
      ],
    });
    this.tipsCard.name = 'Suggerimenti di Movimento';
    this.tipsCard.position.set(0, 1.77, -0.96);
    this.tipsCard.rotation.x = 0.14;

    this.worldAnchorGroup.name = 'ColocationWorldAnchor';
    this.worldAnchorGroup.add(
      this.assembly,
      this.workbench,
      this.controlCard,
      this.backgroundCard,
      this.inspectorCard,
      this.tipsCard,
    );

    this.add(this.backdrop, this.worldAnchorGroup);

    this.colocation = new ColocationManager(this.worldAnchorGroup, {
      onRemoteStatePatch: (patch) => this.applyRemotePatch(patch),
      onRemoteAction: (action, payload) =>
        this.applyRemoteAction(action, payload),
      onStatusChange: (status) => {
        this.hintText.text = status;
      },
    });
  }

  override init(): void {
    this.setupLighting();
    this.setupEnvironment();
    this.syncAll();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.45);
    this.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(2.4, 3.6, 2.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    this.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rimLight.position.set(-2.2, 1.8, -2.4);
    this.add(rimLight);
  }

  private setupEnvironment(): void {
    const renderer = xb.core.renderer;
    const scene = xb.core.scene;
    if (!scene || !(renderer instanceof THREE.WebGLRenderer)) return;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(room, 0.04);
    this.previousEnvironment = scene.environment;
    scene.environment = this.envRenderTarget.texture;
    room.dispose();
    pmrem.dispose();
  }

  private calibrateRoomAnchor(): void {
    const camera = xb.core.camera;
    if (!camera) return;

    const forward = new THREE.Vector3(0, 0, -0.65).applyQuaternion(
      camera.quaternion,
    );
    forward.y = -0.35;
    const anchorPos = camera.position.clone().add(forward);

    const euler = new THREE.Euler().setFromQuaternion(
      camera.quaternion,
      'YXZ',
    );
    this.colocation.calibrateOrigin(anchorPos, euler.y);
    this.hintText.text = 'Spazio allineato al punto fisico nella stanza!';
  }

  override update(): void {
    const now = performance.now();
    if (now - this.lastNetSyncTime > 50) {
      this.lastNetSyncTime = now;

      const camera = xb.core.camera;
      if (camera) {
        this.colocation.sendHeadPose(camera.position, camera.quaternion);
      }

      if (this.appMode === 'explore' && !this.isApplyingRemoteState) {
        this.colocation.sendStatePatch({
          moleculePose: {
            pos: this.assembly.position.toArray(),
            quat: this.assembly.quaternion.toArray(),
            scale: this.assembly.scale.toArray(),
          },
        });
      }
    }
  }

  private applyRemotePatch(patch: Record<string, unknown>): void {
    this.isApplyingRemoteState = true;
    try {
      if (patch.appMode && patch.appMode !== this.appMode) {
        this.handleAppModeChange(patch.appMode as AppMode);
      }
      if (patch.viewMode && patch.viewMode !== this.viewMode) {
        this.handleViewModeChange(patch.viewMode as ViewMode);
      }
      if (patch.enantiomer && patch.enantiomer !== this.enantiomer) {
        this.handleEnantiomerChange(patch.enantiomer as Enantiomer);
      }
      if (patch.dragMode && patch.dragMode !== this.dragMode) {
        this.handleDragModeChange(patch.dragMode as DragMode);
      }
      if (patch.inspectionTarget) {
        this.handleSelectTarget(patch.inspectionTarget as InspectionTarget);
      }
      if (patch.moleculePose) {
        const p = patch.moleculePose as PoseData;
        this.assembly.position.fromArray(p.pos);
        this.assembly.quaternion.fromArray(p.quat);
        if (p.scale) this.assembly.scale.fromArray(p.scale);
      }
      if (Array.isArray(patch.placedPieces)) {
        this.workbench.applyRemotePlacedList(
          patch.placedPieces as AssemblyPieceId[],
        );
      }
    } finally {
      this.isApplyingRemoteState = false;
    }
  }

  private applyRemoteAction(action: string, payload?: unknown): void {
    this.isApplyingRemoteState = true;
    try {
      const data = payload as Record<string, unknown> | undefined;
      if (action === 'RESET_POSE') {
        this.assembly.resetPose();
      } else if (action === 'RESET_ASSEMBLY') {
        this.workbench.resetAssembly();
      } else if (action === 'HINT') {
        this.workbench.triggerHint();
      } else if (action === 'PIECE_DRAG' && data) {
        this.workbench.applyRemotePieceDrag(
          data.pieceId as AssemblyPieceId,
          data.phase as 'start' | 'update' | 'end',
          data.pos as [number, number, number],
          data.quat as [number, number, number, number],
        );
      } else if (action === 'PIECE_PLACED' && data) {
        this.workbench.applyRemotePiecePlaced(data.pieceId as AssemblyPieceId);
      } else if (action === 'SCAFFOLD_ROT' && data) {
        this.workbench.applyRemoteScaffoldRotation(
          data.quat as [number, number, number, number],
        );
      }
    } finally {
      this.isApplyingRemoteState = false;
    }
  }

  private setTipsVisible(visible: boolean): void {
    this.tipsVisible = visible;
    this.tipsCard.visible = visible;
    this.syncAll();
  }

  private setBackgroundPanelVisible(visible: boolean): void {
    this.backgroundPanelVisible = visible;
    this.backgroundCard.visible = visible;
    this.syncAll();
  }

  private handleBackgroundModeChange(mode: BackgroundMode): void {
    const switchingToSolid =
      this.backgroundConfig.mode !== 'solid' && mode === 'solid';
    this.backgroundConfig = {
      ...this.backgroundConfig,
      mode,
    };
    this.backdrop.applyConfig(this.backgroundConfig);
    if (switchingToSolid && !this.backgroundPanelVisible) {
      this.backgroundPanelVisible = true;
      this.backgroundCard.visible = true;
    }
    this.syncAll();
  }

  private handleBackgroundColorChange(
    colorHex: string,
    forceSolid: boolean,
  ): void {
    this.backgroundConfig = {
      mode: forceSolid ? 'solid' : this.backgroundConfig.mode,
      colorHex,
    };
    this.backdrop.applyConfig(this.backgroundConfig);
    this.syncAll();
  }

  private handleAppModeChange(mode: AppMode): void {
    if (this.appMode === mode) return;
    this.appMode = mode;
    this.assembly.visible = mode === 'explore';
    this.workbench.visible = mode === 'assemble';
    this.hintText.text = mode === 'explore' ? EXPLORE_HINT : ASSEMBLE_HINT;
    if (!this.isApplyingRemoteState) {
      this.colocation.sendStatePatch({ appMode: mode });
    }
    this.syncAll();
  }

  private handleSelectTarget(target: InspectionTarget): void {
    this.inspectionTarget = target;
    if (!this.isApplyingRemoteState) {
      this.colocation.sendStatePatch({ inspectionTarget: target });
    }
    this.syncAll();
  }

  private handleHoverChange(label: string | null): void {
    if (label) {
      this.hintText.text =
        this.appMode === 'explore' ? `Ispeziona: ${label}` : label;
    } else {
      this.hintText.text =
        this.appMode === 'explore' ? EXPLORE_HINT : ASSEMBLE_HINT;
    }
  }

  private handleViewModeChange(mode: ViewMode): void {
    this.viewMode = mode;
    this.assembly.setViewMode(mode);
    if (!this.isApplyingRemoteState) {
      this.colocation.sendStatePatch({ viewMode: mode });
    }
    this.syncAll();
  }

  private handleEnantiomerChange(enantiomer: Enantiomer): void {
    this.enantiomer = enantiomer;
    this.assembly.setEnantiomer(enantiomer);
    this.workbench.setEnantiomer(enantiomer);
    if (!this.isApplyingRemoteState) {
      this.colocation.sendStatePatch({ enantiomer });
    }
    this.syncAll();
  }

  private handleDragModeChange(mode: DragMode): void {
    this.dragMode = mode;
    this.assembly.setDragMode(mode);
    if (!this.isApplyingRemoteState) {
      this.colocation.sendStatePatch({ dragMode: mode });
    }
    this.syncAll();
  }

  private handleFocusGroup(groupId: FunctionalGroupId): void {
    this.inspectionTarget = { kind: 'group', groupId };
    if (!this.isApplyingRemoteState) {
      this.colocation.sendStatePatch({
        inspectionTarget: this.inspectionTarget,
      });
    }
    this.syncAll();
  }

  private handleAssemblyStatus(snapshot: AssemblyStatusSnapshot): void {
    this.latestAssemblyStatus = snapshot;
    if (this.appMode === 'assemble') {
      this.inspectorCard.showAssemblyStatus(snapshot, this.enantiomer);
    }
  }

  private syncAll(): void {
    this.controlCard.syncState({
      appMode: this.appMode,
      viewMode: this.viewMode,
      enantiomer: this.enantiomer,
      dragMode: this.dragMode,
      target: this.inspectionTarget,
      tipsVisible: this.tipsVisible,
      backgroundConfig: this.backgroundConfig,
      backgroundPanelVisible: this.backgroundPanelVisible,
    });
    this.backgroundCard.syncConfig(this.backgroundConfig);

    if (this.appMode === 'explore') {
      this.assembly.setHighlight(this.inspectionTarget);
      this.inspectorCard.showTarget(this.inspectionTarget, this.enantiomer);
    } else if (this.latestAssemblyStatus) {
      this.inspectorCard.showAssemblyStatus(
        this.latestAssemblyStatus,
        this.enantiomer,
      );
    }
  }

  override dispose(): void {
    this.colocation.cleanup();
    const scene = xb.core.scene;
    if (
      scene &&
      this.envRenderTarget &&
      scene.environment === this.envRenderTarget.texture
    ) {
      scene.environment = this.previousEnvironment;
    }
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
  }
}
