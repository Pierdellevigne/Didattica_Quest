import * as THREE from 'three';
import type {
  BackgroundConfig,
  BackgroundPreset,
  ElementSymbol,
  ViewMode,
} from './types.ts';

/** 1 Ångström scaled to 0.054 meters so the molecule spans ~0.40 m in XR. */
export const ANGSTROM_TO_METER = 0.054;

/** Spatial staging coordinates (meters) relative to XR origin. */
export const MOLECULE_STAGE_POS = new THREE.Vector3(0, 1.38, -0.78);
export const MOLECULE_STAGE_ROT = new THREE.Euler(0.14, 0.16, 0);

export const ASSEMBLY_SCAFFOLD_POS = new THREE.Vector3(0, 1.5, -0.78);
export const ASSEMBLY_SCAFFOLD_ROT = new THREE.Euler(0.12, 0.12, 0);

export const CONTROLS_CARD_POS = new THREE.Vector3(-0.5, 1.38, -0.95);
export const CONTROLS_CARD_ROT_Y = 0.28;

export const INSPECTOR_CARD_POS = new THREE.Vector3(0.52, 1.38, -0.95);
export const INSPECTOR_CARD_ROT_Y = -0.28;

export const BACKGROUND_CARD_POS = new THREE.Vector3(-0.95, 1.4, -0.78);
export const BACKGROUND_CARD_ROT_Y = 0.54;

export const DEFAULT_BACKGROUND_CONFIG: BackgroundConfig = {
  mode: 'passthrough',
  colorHex: '#0f172a',
};

export const BACKGROUND_PRESETS: readonly BackgroundPreset[] = [
  { id: 'night', label: 'Notte', hex: '#0b1120' },
  { id: 'slate', label: 'Ardesia', hex: '#1e293b' },
  { id: 'abyss', label: 'Abisso', hex: '#082032' },
  { id: 'obsidian', label: 'Nero', hex: '#050507' },
  { id: 'forest', label: 'Pino', hex: '#0c241d' },
  { id: 'plum', label: 'Prugna', hex: '#26122e' },
  { id: 'paper', label: 'Carta', hex: '#e2e8f0' },
  { id: 'white', label: 'Bianco', hex: '#ffffff' },
];

/** CPK visual material definitions (PBR MeshPhysicalMaterial properties). */
export const ELEMENT_STYLE: Record<
  ElementSymbol,
  {
    color: number;
    roughness: number;
    metalness: number;
    clearcoat: number;
    clearcoatRoughness: number;
  }
> = {
  C: {
    color: 0x2f3540,
    roughness: 0.36,
    metalness: 0.08,
    clearcoat: 0.28,
    clearcoatRoughness: 0.25,
  },
  O: {
    color: 0xd9383a,
    roughness: 0.24,
    metalness: 0.04,
    clearcoat: 0.55,
    clearcoatRoughness: 0.16,
  },
  H: {
    color: 0xf1f5f9,
    roughness: 0.28,
    metalness: 0.02,
    clearcoat: 0.4,
    clearcoatRoughness: 0.2,
  },
};

export const BOND_COLOR = 0x94a3b8;
export const DOUBLE_BOND_OFFSET_ANGSTROM = 0.15;

/** Atom radii in Ångströms across the three representation modes. */
export const ATOM_RADII_ANGSTROM: Record<ViewMode, Record<ElementSymbol, number>> = {
  'ball-and-stick': {
    C: 0.38,
    O: 0.35,
    H: 0.24,
  },
  'space-filling': {
    C: 1.46,
    O: 1.32,
    H: 1.04,
  },
  stick: {
    C: 0.14,
    O: 0.14,
    H: 0.11,
  },
};

/** Bond cylinder radii in Ångströms across the three representation modes. */
export const BOND_RADII_ANGSTROM: Record<
  ViewMode,
  { single: number; double: number }
> = {
  'ball-and-stick': { single: 0.095, double: 0.06 },
  'space-filling': { single: 0.02, double: 0.015 },
  stick: { single: 0.11, double: 0.068 },
};

/** Selection, group highlight, socket, and stereocenter accent colors. */
export const HIGHLIGHT_COLORS = {
  selectedEmissive: 0x06b6d4,
  groupEmissive: 0x0e7490,
  hoverEmissive: 0x38bdf8,
  chiralAccent: 0xf59e0b,
  ringIdle: 0x38bdf8,
  ringActive: 0x22d3ee,
  socketOpen: 0x38bdf8,
  socketHint: 0xf59e0b,
  socketValid: 0x10b981,
  socketInvalid: 0xf43f5e,
} as const;

export const UI_COLORS = {
  accent: '#06b6d4',
  accentSoft: 'rgba(6, 182, 212, 0.22)',
  accentBorder: 'rgba(34, 211, 238, 0.65)',
  amberSoft: 'rgba(245, 158, 11, 0.2)',
  amberText: '#fbbf24',
  successBg: 'rgba(16, 185, 129, 0.16)',
  successBorder: 'rgba(52, 211, 153, 0.55)',
  successText: '#6ee7b7',
  warningBg: 'rgba(245, 158, 11, 0.16)',
  warningBorder: 'rgba(251, 191, 36, 0.55)',
  errorBg: 'rgba(244, 63, 94, 0.18)',
  errorBorder: 'rgba(251, 113, 133, 0.55)',
  errorText: '#fda4af',
  surfaceSubtle: 'rgba(255, 255, 255, 0.07)',
  surfaceActive: '#0891b2',
  textPrimary: '#f8fafc',
  textSecondary: '#cbd5e1',
  textMuted: '#94a3b8',
} as const;
