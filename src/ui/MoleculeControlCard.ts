import * as xb from 'xrblocks';
import {
  CONTROLS_CARD_POS,
  CONTROLS_CARD_ROT_Y,
  DEFAULT_BACKGROUND_CONFIG,
  UI_COLORS,
} from '../constants.ts';
import type {
  AppMode,
  BackgroundConfig,
  BackgroundMode,
  DragMode,
  Enantiomer,
  FunctionalGroupId,
  InspectionTarget,
  ViewMode,
} from '../types.ts';

export interface MoleculeControlCardCallbacks {
  onChangeAppMode: (mode: AppMode) => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeEnantiomer: (enantiomer: Enantiomer) => void;
  onChangeDragMode: (mode: DragMode) => void;
  onSelectGroup: (groupId: FunctionalGroupId) => void;
  onShowOverview: () => void;
  onResetPose: () => void;
  onRequestHint: () => void;
  onResetAssembly: () => void;
  onToggleTips: () => void;
  onChangeBackgroundMode: (mode: BackgroundMode) => void;
  onToggleBackgroundPanel: () => void;
}

function createSectionLabel(text: string): xb.UIText {
  return new xb.UIText({
    text,
    style: {
      fontSize: 12,
      fontWeight: 'bold',
      color: UI_COLORS.textMuted,
    },
  });
}

export class MoleculeControlCard extends xb.UICard {
  private readonly appModeButtons = new Map<AppMode, xb.UIButton>();
  private readonly viewModeButtons = new Map<ViewMode, xb.UIButton>();
  private readonly enantiomerButtons = new Map<Enantiomer, xb.UIButton>();
  private readonly dragModeButtons = new Map<DragMode, xb.UIButton>();
  private readonly groupButtons = new Map<FunctionalGroupId, xb.UIButton>();
  private readonly stereoNoteText: xb.UIText;
  private readonly exploreSection: xb.UIPanel;
  private readonly assembleSection: xb.UIPanel;
  private readonly backgroundModeButtons = new Map<BackgroundMode, xb.UIButton>();
  private readonly backgroundPanelButton: xb.UIButton;
  private readonly backgroundSwatch: xb.UIPanel;
  private readonly tipsToggleButton: xb.UIButton;

  constructor(callbacks: MoleculeControlCardCallbacks) {
    const appModeButtons = new Map<AppMode, xb.UIButton>();
    const modeDefs: Array<{ id: AppMode; label: string; icon: string }> = [
      { id: 'explore', label: 'Esplora', icon: 'science' },
      { id: 'assemble', label: 'Assembla', icon: 'extension' },
    ];
    const modeRow = new xb.UIPanel({
      style: { width: '100%', flexDirection: 'row', gap: 8 },
      children: modeDefs.map(({ id, label, icon }) => {
        const btn = new xb.UIButton({
          label,
          icon,
          style: { flexGrow: 1, fontSize: 14 },
          onClick: () => callbacks.onChangeAppMode(id),
        });
        appModeButtons.set(id, btn);
        return btn;
      }),
    });

    const viewButtons: Array<{ id: ViewMode; label: string }> = [
      { id: 'ball-and-stick', label: 'Sfere/Aste' },
      { id: 'space-filling', label: 'Spaziale' },
      { id: 'stick', label: 'Bastoncelli' },
    ];
    const viewModeButtons = new Map<ViewMode, xb.UIButton>();
    const viewRow = new xb.UIPanel({
      style: { width: '100%', flexDirection: 'row', gap: 6 },
      children: viewButtons.map(({ id, label }) => {
        const btn = new xb.UIButton({
          label,
          style: { flexGrow: 1, fontSize: 12 },
          onClick: () => callbacks.onChangeViewMode(id),
        });
        viewModeButtons.set(id, btn);
        return btn;
      }),
    });

    const stereoButtons: Array<{ id: Enantiomer; label: string }> = [
      { id: 'L', label: 'L-(-) · (2S)' },
      { id: 'D', label: 'D-(+) · (2R)' },
    ];
    const enantiomerButtons = new Map<Enantiomer, xb.UIButton>();
    const stereoRow = new xb.UIPanel({
      style: { width: '100%', flexDirection: 'row', gap: 8 },
      children: stereoButtons.map(({ id, label }) => {
        const btn = new xb.UIButton({
          label,
          style: { flexGrow: 1, fontSize: 13 },
          onClick: () => callbacks.onChangeEnantiomer(id),
        });
        enantiomerButtons.set(id, btn);
        return btn;
      }),
    });

    const stereoNoteText = new xb.UIText({
      text: 'Isomero biologico naturale (ciclo di Krebs, mele)',
      style: {
        fontSize: 12,
        color: UI_COLORS.amberText,
      },
    });

    const dragButtons: Array<{ id: DragMode; label: string; icon: string }> = [
      { id: 'move', label: 'Sposta', icon: 'open_with' },
      { id: 'rotate', label: 'Ruota', icon: '3d_rotation' },
    ];
    const dragModeButtons = new Map<DragMode, xb.UIButton>();
    const dragRow = new xb.UIPanel({
      style: { width: '100%', flexDirection: 'row', gap: 8 },
      children: dragButtons.map(({ id, label, icon }) => {
        const btn = new xb.UIButton({
          label,
          icon,
          style: { flexGrow: 1, fontSize: 13 },
          onClick: () => callbacks.onChangeDragMode(id),
        });
        dragModeButtons.set(id, btn);
        return btn;
      }),
    });

    const groupDefs: Array<{ id: FunctionalGroupId; label: string }> = [
      { id: 'carboxyl_c1', label: 'C1 α-COOH' },
      { id: 'hydroxyl_c2', label: 'C2 -CH(OH)-' },
      { id: 'methylene_c3', label: 'C3 -CH₂-' },
      { id: 'carboxyl_c4', label: 'C4 β-COOH' },
    ];
    const groupButtons = new Map<FunctionalGroupId, xb.UIButton>();
    for (const { id, label } of groupDefs) {
      groupButtons.set(
        id,
        new xb.UIButton({
          label,
          style: { flexGrow: 1, width: '48%', fontSize: 12 },
          onClick: () => callbacks.onSelectGroup(id),
        }),
      );
    }

    const groupGrid = new xb.UIPanel({
      style: { width: '100%', flexDirection: 'column', gap: 6 },
      children: [
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 6 },
          children: [
            groupButtons.get('carboxyl_c1')!,
            groupButtons.get('hydroxyl_c2')!,
          ],
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 6 },
          children: [
            groupButtons.get('methylene_c3')!,
            groupButtons.get('carboxyl_c4')!,
          ],
        }),
      ],
    });

    const utilityRow = new xb.UIPanel({
      style: { width: '100%', flexDirection: 'row', gap: 8 },
      children: [
        new xb.UIButton({
          label: 'Panoramica',
          icon: 'info',
          style: { flexGrow: 1, fontSize: 12 },
          onClick: () => callbacks.onShowOverview(),
        }),
        new xb.UIButton({
          label: 'Ripristina',
          icon: 'restart_alt',
          style: { flexGrow: 1, fontSize: 12 },
          onClick: () => callbacks.onResetPose(),
        }),
      ],
    });

    const exploreSection = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 9,
      },
      children: [
        createSectionLabel('Rappresentazione 3D'),
        viewRow,
        createSectionLabel('Azione Trascinamento (Anello = Alternativa)'),
        dragRow,
        createSectionLabel('Evidenzia Gruppo Funzionale'),
        groupGrid,
        utilityRow,
      ],
    });

    const assembleSection = new xb.UIPanel({
      style: {
        width: '100%',
        display: 'none',
        flexDirection: 'column',
        gap: 9,
      },
      children: [
        createSectionLabel('Come Assemblare'),
        new xb.UIText({
          text: '1. Inizia da qualsiasi frammento: trascinalo su un nodo luminoso oppure clicca prima il pezzo e poi il nodo.\n2. Ruota il modello in costruzione trascinando l’anello orbitale o un frammento già collegato.',
          style: {
            fontSize: 12,
            lineHeight: 1.38,
            color: UI_COLORS.textSecondary,
          },
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [
            new xb.UIButton({
              label: 'Suggerimento',
              icon: 'lightbulb',
              style: { flexGrow: 1, fontSize: 13 },
              onClick: () => callbacks.onRequestHint(),
            }),
            new xb.UIButton({
              label: 'Azzera',
              icon: 'restart_alt',
              style: { flexGrow: 1, fontSize: 13 },
              onClick: () => callbacks.onResetAssembly(),
            }),
          ],
        }),
      ],
    });

    const backgroundModeButtons = new Map<BackgroundMode, xb.UIButton>();
    const bgModeDefs: Array<{ id: BackgroundMode; label: string }> = [
      { id: 'passthrough', label: 'Stanza' },
      { id: 'solid', label: 'Uniforme' },
    ];

    const backgroundSwatch = new xb.UIPanel({
      pointerEvents: 'none',
      style: {
        width: 12,
        height: 12,
        borderRadius: 4,
        backgroundColor: DEFAULT_BACKGROUND_CONFIG.colorHex,
        borderColor: 'rgba(255, 255, 255, 0.55)',
        borderWidth: 1,
        flexShrink: 0,
      },
    });
    const backgroundPanelButton = new xb.UIButton({
      ariaLabel: 'Personalizza colore sfondo',
      style: {
        flexGrow: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
      },
      children: [
        backgroundSwatch,
        new xb.UIText({
          text: 'Colore',
          pointerEvents: 'none',
          style: { fontSize: 12, color: UI_COLORS.textSecondary },
        }),
      ],
      onClick: () => callbacks.onToggleBackgroundPanel(),
    });

    const backgroundRow = new xb.UIPanel({
      style: { width: '100%', flexDirection: 'row', gap: 6 },
      children: [
        ...bgModeDefs.map(({ id, label }) => {
          const btn = new xb.UIButton({
            label,
            style: { flexGrow: 1, fontSize: 12 },
            onClick: () => callbacks.onChangeBackgroundMode(id),
          });
          backgroundModeButtons.set(id, btn);
          return btn;
        }),
        backgroundPanelButton,
      ],
    });

    const tipsToggleButton = new xb.UIButton({
      label: 'Nascondi Guida Movimento',
      icon: 'help_outline',
      style: { width: '100%', fontSize: 12 },
      onClick: () => callbacks.onToggleTips(),
    });

    super({
      size: { width: 0.42, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 18,
      },
      children: [
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'column', gap: 2 },
          children: [
            new xb.UIText({
              text: 'Acido Malico · C₄H₆O₅',
              style: {
                fontSize: 20,
                fontWeight: 'bold',
                color: UI_COLORS.textPrimary,
              },
            }),
            new xb.UIText({
              text: '134,09 g/mol · 15 Atomi · 14 Legami',
              style: { fontSize: 12, color: UI_COLORS.textSecondary },
            }),
          ],
        }),
        createSectionLabel('Modalità Interattiva'),
        modeRow,
        createSectionLabel('Stereochimica Chirale C2'),
        stereoRow,
        stereoNoteText,
        exploreSection,
        assembleSection,
        createSectionLabel('Sfondo Scena'),
        backgroundRow,
        tipsToggleButton,
      ],
    });

    this.appModeButtons = appModeButtons;
    this.viewModeButtons = viewModeButtons;
    this.enantiomerButtons = enantiomerButtons;
    this.dragModeButtons = dragModeButtons;
    this.groupButtons = groupButtons;
    this.stereoNoteText = stereoNoteText;
    this.exploreSection = exploreSection;
    this.assembleSection = assembleSection;
    this.backgroundModeButtons = backgroundModeButtons;
    this.backgroundPanelButton = backgroundPanelButton;
    this.backgroundSwatch = backgroundSwatch;
    this.tipsToggleButton = tipsToggleButton;

    this.name = 'Pannello Controlli Molecola';
    this.position.copy(CONTROLS_CARD_POS);
    this.rotation.y = CONTROLS_CARD_ROT_Y;

    this.syncState({
      appMode: 'explore',
      viewMode: 'ball-and-stick',
      enantiomer: 'L',
      dragMode: 'move',
      target: { kind: 'overview' },
      tipsVisible: true,
      backgroundConfig: DEFAULT_BACKGROUND_CONFIG,
      backgroundPanelVisible: false,
    });
  }

  syncState(state: {
    appMode: AppMode;
    viewMode: ViewMode;
    enantiomer: Enantiomer;
    dragMode: DragMode;
    target: InspectionTarget;
    tipsVisible: boolean;
    backgroundConfig: BackgroundConfig;
    backgroundPanelVisible: boolean;
  }): void {
    for (const [mode, btn] of this.appModeButtons) {
      this.applyActiveStyle(btn, mode === state.appMode);
    }

    const isExplore = state.appMode === 'explore';
    this.exploreSection.style.display = isExplore ? 'flex' : 'none';
    this.assembleSection.style.display = isExplore ? 'none' : 'flex';
    this.tipsToggleButton.label = state.tipsVisible
      ? 'Nascondi Guida Movimento'
      : 'Mostra Guida Movimento';
    this.applyActiveStyle(this.tipsToggleButton, state.tipsVisible);

    for (const [mode, btn] of this.backgroundModeButtons) {
      this.applyActiveStyle(btn, mode === state.backgroundConfig.mode);
    }
    this.backgroundSwatch.style.backgroundColor =
      state.backgroundConfig.colorHex;
    this.applyActiveStyle(
      this.backgroundPanelButton,
      state.backgroundPanelVisible,
    );

    for (const [mode, btn] of this.viewModeButtons) {
      this.applyActiveStyle(btn, mode === state.viewMode);
    }

    for (const [enantiomer, btn] of this.enantiomerButtons) {
      this.applyActiveStyle(btn, enantiomer === state.enantiomer, true);
    }

    this.stereoNoteText.text =
      state.enantiomer === 'L'
        ? 'L-(-)-malato naturale (ciclo di Krebs, mele verdi)'
        : 'Enantiomero sintetico D-(+) (immagine speculare su C2)';

    for (const [dragMode, btn] of this.dragModeButtons) {
      this.applyActiveStyle(btn, dragMode === state.dragMode);
    }

    const activeGroup =
      state.target.kind === 'group' ? state.target.groupId : null;
    for (const [groupId, btn] of this.groupButtons) {
      this.applyActiveStyle(btn, groupId === activeGroup);
    }
  }

  private applyActiveStyle(
    button: xb.UIButton,
    active: boolean,
    isAmber = false,
  ): void {
    if (active) {
      button.style.backgroundColor = isAmber
        ? UI_COLORS.amberSoft
        : UI_COLORS.accentSoft;
      button.style.borderColor = isAmber
        ? UI_COLORS.amberText
        : UI_COLORS.accentBorder;
      button.style.borderWidth = 1.5;
      button.style.color = '#ffffff';
    } else {
      button.style.backgroundColor = UI_COLORS.surfaceSubtle;
      button.style.borderColor = 'rgba(255, 255, 255, 0.14)';
      button.style.borderWidth = 1;
      button.style.color = UI_COLORS.textSecondary;
    }
  }
}
