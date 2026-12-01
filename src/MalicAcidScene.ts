import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import { DEFAULT_BACKGROUND_CONFIG, UI_COLORS } from './constants.ts';
import { BackgroundBackdrop } from './environment/BackgroundBackdrop.ts';
import { AssemblyWorkbench } from './molecule/AssemblyWorkbench.ts';
import { MoleculeAssembly } from './molecule/MoleculeAssembly.ts';
import type {
  AppMode,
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
      onResetPose: () => this.assembly.resetPose(),
      onRequestHint: () => this.workbench.triggerHint(),
      onResetAssembly: () => this.workbench.resetAssembly(),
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
      onRequestHint: () => this.workbench.triggerHint(),
      onResetAssembly: () => this.workbench.resetAssembly(),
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
      size: { width: 0.72, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
      },
      children: [this.hintText, closeTipsButton],
    });
    this.tipsCard.name = 'Suggerimenti di Movimento';
    this.tipsCard.position.set(0, 1.77, -0.96);
    this.tipsCard.rotation.x = 0.14;

    this.add(
      this.backdrop,
      this.assembly,
      this.workbench,
      this.controlCard,
      this.backgroundCard,
      this.inspectorCard,
      this.tipsCard,
    );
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
    this.syncAll();
  }

  private handleSelectTarget(target: InspectionTarget): void {
    this.inspectionTarget = target;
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
    this.syncAll();
  }

  private handleEnantiomerChange(enantiomer: Enantiomer): void {
    this.enantiomer = enantiomer;
    this.assembly.setEnantiomer(enantiomer);
    this.workbench.setEnantiomer(enantiomer);
    this.syncAll();
  }

  private handleDragModeChange(mode: DragMode): void {
    this.dragMode = mode;
    this.assembly.setDragMode(mode);
    this.syncAll();
  }

  private handleFocusGroup(groupId: FunctionalGroupId): void {
    this.inspectionTarget = { kind: 'group', groupId };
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
