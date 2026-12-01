import * as xb from 'xrblocks';
import {
  INSPECTOR_CARD_POS,
  INSPECTOR_CARD_ROT_Y,
  UI_COLORS,
} from '../constants.ts';
import { ASSEMBLY_PIECES } from '../data/assemblyData.ts';
import {
  ATOMS_BY_ID,
  BONDS_BY_ID,
  FUNCTIONAL_GROUPS,
  MALIC_ACID_OVERVIEW,
} from '../data/malicAcidData.ts';
import type {
  AppMode,
  AssemblyStatusSnapshot,
  Enantiomer,
  FeedbackTone,
  InspectionTarget,
  StatCell,
} from '../types.ts';

export interface InspectorCardCallbacks {
  onShowOverview: () => void;
  onFocusGroup: (groupId: keyof typeof FUNCTIONAL_GROUPS) => void;
  onRequestHint: () => void;
  onResetAssembly: () => void;
  onSwitchToExplore: () => void;
}

export class InspectorCard extends xb.UICard {
  private readonly callbacks: InspectorCardCallbacks;

  private readonly kickerText: xb.UIText;
  private readonly titleText: xb.UIText;
  private readonly subtitleText: xb.UIText;

  private readonly statCells: Array<{
    label: xb.UIText;
    value: xb.UIText;
  }> = [];

  private readonly descriptionText: xb.UIText;
  private readonly feedbackBox: xb.UIPanel;
  private readonly feedbackTitleText: xb.UIText;
  private readonly feedbackBodyText: xb.UIText;

  private readonly checklistPanel: xb.UIPanel;
  private readonly checklistItems: Array<{
    id: string;
    label: string;
    text: xb.UIText;
  }> = [];

  private readonly exploreFooter: xb.UIPanel;
  private readonly groupFocusButton: xb.UIButton;

  private readonly assembleFooter: xb.UIPanel;
  private readonly hintButton: xb.UIButton;
  private readonly exploreCompleteButton: xb.UIButton;

  private currentGroupId: keyof typeof FUNCTIONAL_GROUPS | null = null;

  constructor(callbacks: InspectorCardCallbacks) {
    const kickerText = new xb.UIText({
      text: 'Panoramica Molecola',
      style: {
        fontSize: 13,
        fontWeight: 'bold',
        color: UI_COLORS.accent,
      },
    });

    const titleText = new xb.UIText({
      text: MALIC_ACID_OVERVIEW.title,
      style: {
        fontSize: 23,
        fontWeight: 'bold',
        color: UI_COLORS.textPrimary,
      },
    });

    const subtitleText = new xb.UIText({
      text: `${MALIC_ACID_OVERVIEW.iupac} · ${MALIC_ACID_OVERVIEW.classification}`,
      style: {
        fontSize: 13,
        lineHeight: 1.3,
        color: UI_COLORS.textSecondary,
      },
    });

    const statCells: Array<{ label: xb.UIText; value: xb.UIText }> = [];
    const statPanels: xb.UIPanel[] = [];

    for (let i = 0; i < 4; i++) {
      const label = new xb.UIText({
        text: '',
        style: {
          fontSize: 12,
          color: UI_COLORS.textMuted,
        },
      });
      const value = new xb.UIText({
        text: '',
        style: {
          fontSize: 14,
          fontWeight: 'bold',
          color: UI_COLORS.textPrimary,
        },
      });
      statCells.push({ label, value });
      statPanels.push(
        new xb.UIPanel({
          style: {
            width: '48%',
            flexGrow: 1,
            flexDirection: 'column',
            gap: 3,
            padding: 9,
            borderRadius: 12,
            backgroundColor: UI_COLORS.surfaceSubtle,
          },
          children: [label, value],
        }),
      );
    }

    const statsGrid = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 8,
      },
      children: [
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [statPanels[0], statPanels[1]],
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [statPanels[2], statPanels[3]],
        }),
      ],
    });

    const descriptionText = new xb.UIText({
      text: MALIC_ACID_OVERVIEW.description,
      style: {
        fontSize: 14,
        lineHeight: 1.38,
        color: UI_COLORS.textPrimary,
      },
    });

    const feedbackTitleText = new xb.UIText({
      text: 'Ruolo Biochimico e Alimentare',
      style: {
        fontSize: 13,
        fontWeight: 'bold',
        color: UI_COLORS.amberText,
      },
    });

    const feedbackBodyText = new xb.UIText({
      text: MALIC_ACID_OVERVIEW.groupNote,
      style: {
        fontSize: 13,
        lineHeight: 1.35,
        color: UI_COLORS.textSecondary,
      },
    });

    const feedbackBox = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 4,
        padding: 12,
        borderRadius: 14,
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.12)',
      },
      children: [feedbackTitleText, feedbackBodyText],
    });

    const checklistItems = ASSEMBLY_PIECES.map((piece) => ({
      id: piece.id,
      label: `${piece.shortLabel} (${piece.formula})`,
      text: new xb.UIText({
        text: `○ ${piece.shortLabel} (${piece.formula})`,
        style: {
          fontSize: 12,
          color: UI_COLORS.textSecondary,
        },
      }),
    }));

    const checklistPanel = new xb.UIPanel({
      style: {
        width: '100%',
        display: 'none',
        flexDirection: 'column',
        gap: 4,
        padding: 10,
        borderRadius: 12,
        backgroundColor: 'rgba(255, 255, 255, 0.04)',
      },
      children: [
        new xb.UIText({
          text: 'Stato dei Componenti (5)',
          style: {
            fontSize: 12,
            fontWeight: 'bold',
            color: UI_COLORS.textMuted,
          },
        }),
        ...checklistItems.map((item) => item.text),
      ],
    });

    let onFocusClick: (() => void) | undefined;
    const groupFocusButton = new xb.UIButton({
      label: 'Evidenzia Gruppo',
      icon: 'hub',
      style: { flexGrow: 1, fontSize: 13 },
      onClick: () => onFocusClick?.(),
    });

    const overviewButton = new xb.UIButton({
      label: 'Panoramica',
      icon: 'science',
      style: { flexGrow: 1, fontSize: 13 },
      onClick: () => callbacks.onShowOverview(),
    });

    const exploreFooter = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'row',
        gap: 10,
      },
      children: [groupFocusButton, overviewButton],
    });

    const hintButton = new xb.UIButton({
      label: 'Suggerimento',
      icon: 'lightbulb',
      style: { flexGrow: 1, fontSize: 13 },
      onClick: () => callbacks.onRequestHint(),
    });

    const resetAssemblyButton = new xb.UIButton({
      label: 'Ricomincia',
      icon: 'restart_alt',
      style: { flexGrow: 1, fontSize: 13 },
      onClick: () => callbacks.onResetAssembly(),
    });

    const exploreCompleteButton = new xb.UIButton({
      label: 'Esplora',
      icon: 'view_in_ar',
      style: { display: 'none', flexGrow: 1, fontSize: 13 },
      onClick: () => callbacks.onSwitchToExplore(),
    });

    const assembleFooter = new xb.UIPanel({
      style: {
        width: '100%',
        display: 'none',
        flexDirection: 'row',
        gap: 8,
      },
      children: [hintButton, resetAssemblyButton, exploreCompleteButton],
    });

    super({
      size: { width: 0.47, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 11,
        padding: 18,
      },
      children: [
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'column', gap: 4 },
          children: [kickerText, titleText, subtitleText],
        }),
        statsGrid,
        descriptionText,
        feedbackBox,
        checklistPanel,
        exploreFooter,
        assembleFooter,
      ],
    });

    this.callbacks = callbacks;
    this.kickerText = kickerText;
    this.titleText = titleText;
    this.subtitleText = subtitleText;
    this.statCells = statCells;
    this.descriptionText = descriptionText;
    this.feedbackBox = feedbackBox;
    this.feedbackTitleText = feedbackTitleText;
    this.feedbackBodyText = feedbackBodyText;
    this.checklistPanel = checklistPanel;
    this.checklistItems = checklistItems;
    this.exploreFooter = exploreFooter;
    this.groupFocusButton = groupFocusButton;
    this.assembleFooter = assembleFooter;
    this.hintButton = hintButton;
    this.exploreCompleteButton = exploreCompleteButton;

    onFocusClick = () => {
      if (this.currentGroupId) {
        this.callbacks.onFocusGroup(this.currentGroupId);
      }
    };

    this.name = 'Scheda Ispezione e Guida';
    this.position.copy(INSPECTOR_CARD_POS);
    this.rotation.y = INSPECTOR_CARD_ROT_Y;

    this.showTarget({ kind: 'overview' }, 'L');
  }

  setMode(mode: AppMode): void {
    const isExplore = mode === 'explore';
    this.exploreFooter.style.display = isExplore ? 'flex' : 'none';
    this.assembleFooter.style.display = isExplore ? 'none' : 'flex';
    this.checklistPanel.style.display = isExplore ? 'none' : 'flex';
  }

  showTarget(target: InspectionTarget, enantiomer: Enantiomer): void {
    this.setMode('explore');
    this.applyFeedbackBoxTone('neutral');

    if (target.kind === 'overview') {
      this.currentGroupId = null;
      this.kickerText.text = 'Panoramica Molecola';
      this.titleText.text = MALIC_ACID_OVERVIEW.title;
      this.subtitleText.text = `${MALIC_ACID_OVERVIEW.iupac} · ${MALIC_ACID_OVERVIEW.classification}`;
      this.setStats(MALIC_ACID_OVERVIEW.stats(enantiomer));
      this.descriptionText.text = MALIC_ACID_OVERVIEW.description;
      this.feedbackTitleText.text = 'Ruolo Biochimico e Alimentare';
      this.feedbackBodyText.text = MALIC_ACID_OVERVIEW.groupNote;
      this.groupFocusButton.disabled = true;
      this.groupFocusButton.label = 'Seleziona un Elemento';
      return;
    }

    if (target.kind === 'atom') {
      const atom = ATOMS_BY_ID.get(target.atomId);
      if (!atom) return;
      const group = FUNCTIONAL_GROUPS[atom.groupId];
      this.currentGroupId = atom.groupId;

      const stereoTag = atom.isChiralCenter
        ? ` · Stereocentro ${enantiomer === 'L' ? '(2S)' : '(2R)'}`
        : '';
      this.kickerText.text = `Atomo · ${atom.elementName} (${atom.element}, Z = ${atom.atomicNumber})${stereoTag}`;
      this.titleText.text = atom.label;
      this.subtitleText.text = `${atom.role} · Gruppo: ${group.name} (${group.formula})`;

      this.setStats([
        { label: 'Massa Atomica', value: `${atom.atomicMass.toFixed(3)} u` },
        { label: 'Ibridazione', value: atom.hybridization },
        { label: 'Geometria', value: atom.geometry },
        { label: 'Polarità', value: atom.partialChargeHint },
      ]);

      this.descriptionText.text = atom.description;
      this.feedbackTitleText.text = `Gruppo Funzionale: ${group.name} (${group.formula})`;
      this.feedbackBodyText.text = `${group.pkaOrProperty} · ${group.characteristics}`;
      this.groupFocusButton.disabled = false;
      this.groupFocusButton.label = 'Evidenzia Gruppo';
      return;
    }

    if (target.kind === 'bond') {
      const bond = BONDS_BY_ID.get(target.bondId);
      if (!bond) return;
      const group = FUNCTIONAL_GROUPS[bond.groupId];
      this.currentGroupId = bond.groupId;

      this.kickerText.text = `Legame Covalente · Ordine ${bond.order === 2 ? '2 (Doppio)' : '1 (Singolo)'}`;
      this.titleText.text = bond.label;
      this.subtitleText.text = `${bond.bondType} · Gruppo: ${group.name} (${group.formula})`;

      this.setStats([
        {
          label: 'Lunghezza',
          value: `${bond.lengthAngstrom.toFixed(2).replace('.', ',')} Å`,
        },
        { label: 'Energia di Legame', value: `${bond.bondEnergyKjMol} kJ/mol` },
        {
          label: 'Ordine Legame',
          value: bond.order === 2 ? 'Doppio (σ + π)' : 'Singolo (σ)',
        },
        { label: 'Polarità', value: bond.polarity },
      ]);

      this.descriptionText.text = bond.description;
      this.feedbackTitleText.text = `Gruppo Funzionale: ${group.name} (${group.formula})`;
      this.feedbackBodyText.text = `${group.pkaOrProperty} · ${group.characteristics}`;
      this.groupFocusButton.disabled = false;
      this.groupFocusButton.label = 'Evidenzia Gruppo';
      return;
    }

    const group = FUNCTIONAL_GROUPS[target.groupId];
    this.currentGroupId = group.id;
    this.kickerText.text = `Gruppo Funzionale · ${group.formula}`;
    this.titleText.text = group.name;
    this.subtitleText.text = group.role;

    this.setStats([
      { label: 'Proprietà Chiave', value: group.pkaOrProperty },
      { label: 'Polarità', value: group.polarity },
      { label: 'Atomi nel Gruppo', value: group.atomIds.join(', ') },
      {
        label: 'Configurazione',
        value: enantiomer === 'L' ? 'L-(-) · (2S)' : 'D-(+) · (2R)',
      },
    ]);

    this.descriptionText.text = group.characteristics;
    this.feedbackTitleText.text = 'Evidenziazione 3D Attiva';
    this.feedbackBodyText.text =
      'Tutti gli atomi e i legami covalenti di questo gruppo funzionale sono illuminati sul modello. Tocca un singolo atomo o legame per i dettagli atomici.';
    this.groupFocusButton.disabled = true;
    this.groupFocusButton.label = 'Gruppo Selezionato';
  }

  showAssemblyStatus(
    status: AssemblyStatusSnapshot,
    enantiomer: Enantiomer,
  ): void {
    this.setMode('assemble');

    const placedCount = status.placedIds.size;
    const totalCount = ASSEMBLY_PIECES.length;
    const accuracy =
      status.attempts > 0
        ? Math.round(
            ((status.attempts - status.mistakes) / status.attempts) * 100,
          )
        : 100;

    this.kickerText.text = status.completed
      ? 'Assemblaggio Completato'
      : 'Laboratorio di Assemblaggio Guidato';
    this.titleText.text = status.completed
      ? 'Acido Malico (C₄H₆O₅)'
      : 'Costruisci l’Acido Malico';
    this.subtitleText.text = `Configurazione ${enantiomer === 'L' ? 'L-(-) · (2S)' : 'D-(+) · (2R)'} · Formula C₄H₆O₅ · 134,09 g/mol`;

    this.setStats([
      { label: 'Componenti', value: `${placedCount} / ${totalCount}` },
      { label: 'Tentativi', value: `${status.attempts}` },
      { label: 'Precisione', value: `${accuracy}%` },
      {
        label: 'Stato',
        value: status.completed ? 'Completo' : 'In corso',
      },
    ]);

    this.descriptionText.text = status.guidanceText;
    this.feedbackTitleText.text = status.feedbackTitle;
    this.feedbackBodyText.text = status.feedbackMessage;
    this.applyFeedbackBoxTone(status.feedbackTone);

    for (const item of this.checklistItems) {
      const id = item.id as AssemblyStatusSnapshot['nextRecommendedId'];
      const isPlaced = id !== null && status.placedIds.has(id);
      const isNext = id !== null && status.nextRecommendedId === id;
      const isSelected = id !== null && status.selectedPieceId === id;

      if (isPlaced) {
        item.text.text = `✓ ${item.label}`;
        item.text.style.color = UI_COLORS.successText;
      } else if (isSelected) {
        item.text.text = `▸ ${item.label} (selezionato)`;
        item.text.style.color = UI_COLORS.accent;
      } else if (isNext) {
        item.text.text = `◎ ${item.label} (consigliato)`;
        item.text.style.color = UI_COLORS.amberText;
      } else {
        item.text.text = `○ ${item.label}`;
        item.text.style.color = UI_COLORS.textMuted;
      }
    }

    this.hintButton.disabled = status.completed;
    this.exploreCompleteButton.style.display = status.completed
      ? 'flex'
      : 'none';
  }

  private applyFeedbackBoxTone(tone: FeedbackTone | 'neutral'): void {
    switch (tone) {
      case 'success':
        this.feedbackBox.style.backgroundColor = UI_COLORS.successBg;
        this.feedbackBox.style.borderColor = UI_COLORS.successBorder;
        this.feedbackTitleText.style.color = UI_COLORS.successText;
        break;
      case 'warning':
        this.feedbackBox.style.backgroundColor = UI_COLORS.warningBg;
        this.feedbackBox.style.borderColor = UI_COLORS.warningBorder;
        this.feedbackTitleText.style.color = UI_COLORS.amberText;
        break;
      case 'error':
        this.feedbackBox.style.backgroundColor = UI_COLORS.errorBg;
        this.feedbackBox.style.borderColor = UI_COLORS.errorBorder;
        this.feedbackTitleText.style.color = UI_COLORS.errorText;
        break;
      case 'info':
        this.feedbackBox.style.backgroundColor = UI_COLORS.accentSoft;
        this.feedbackBox.style.borderColor = UI_COLORS.accentBorder;
        this.feedbackTitleText.style.color = UI_COLORS.accent;
        break;
      default:
        this.feedbackBox.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
        this.feedbackBox.style.borderColor = 'rgba(255, 255, 255, 0.12)';
        this.feedbackTitleText.style.color = UI_COLORS.amberText;
        break;
    }
  }

  private setStats(cells: StatCell[]): void {
    for (let i = 0; i < this.statCells.length; i++) {
      const cell = cells[i];
      this.statCells[i].label.text = cell ? cell.label : '';
      this.statCells[i].value.text = cell ? cell.value : '';
    }
  }
}
