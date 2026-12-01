import type * as THREE from 'three';

export type ElementSymbol = 'C' | 'O' | 'H';

export type AppMode = 'explore' | 'assemble';

export type ViewMode = 'ball-and-stick' | 'space-filling' | 'stick';

export type Enantiomer = 'L' | 'D';

export type DragMode = 'move' | 'rotate';

export type FunctionalGroupId =
  | 'carboxyl_c1'
  | 'hydroxyl_c2'
  | 'methylene_c3'
  | 'carboxyl_c4';

export type AssemblyPieceId =
  | 'core_c2'
  | 'carboxyl_c1'
  | 'hydroxyl_oh'
  | 'methylene_c3'
  | 'carboxyl_c4';

export interface AtomSpec {
  readonly id: string;
  readonly element: ElementSymbol;
  readonly elementName: string;
  readonly atomicNumber: number;
  readonly atomicMass: number;
  readonly label: string;
  readonly role: string;
  readonly groupId: FunctionalGroupId;
  readonly hybridization: string;
  readonly geometry: string;
  readonly partialChargeHint: string;
  readonly description: string;
  readonly isChiralCenter?: boolean;
  readonly positionL: THREE.Vector3;
  readonly positionD: THREE.Vector3;
}

export interface BondSpec {
  readonly id: string;
  readonly atomA: string;
  readonly atomB: string;
  readonly order: 1 | 2;
  readonly label: string;
  readonly bondType: string;
  readonly lengthAngstrom: number;
  readonly bondEnergyKjMol: number;
  readonly polarity: string;
  readonly groupId: FunctionalGroupId;
  readonly planeNormalHint?: THREE.Vector3;
  readonly description: string;
}

export interface FunctionalGroupSpec {
  readonly id: FunctionalGroupId;
  readonly name: string;
  readonly formula: string;
  readonly role: string;
  readonly pkaOrProperty: string;
  readonly polarity: string;
  readonly characteristics: string;
  readonly atomIds: readonly string[];
  readonly bondIds: readonly string[];
}

export interface StatCell {
  readonly label: string;
  readonly value: string;
}

export type InspectionTarget =
  | { kind: 'overview' }
  | { kind: 'atom'; atomId: string }
  | { kind: 'bond'; bondId: string }
  | { kind: 'group'; groupId: FunctionalGroupId };

export interface AssemblyPieceSpec {
  readonly id: AssemblyPieceId;
  readonly name: string;
  readonly shortLabel: string;
  readonly formula: string;
  readonly role: string;
  readonly atomIds: readonly string[];
  readonly internalBondIds: readonly string[];
  readonly prerequisites: readonly AssemblyPieceId[];
  readonly connectingBondId?: string;
  readonly stepGuidance: string;
  readonly successFeedback: string;
  readonly missingPrereqFeedback: string;
  readonly trayOffset: THREE.Vector3;
}

export type FeedbackTone = 'info' | 'success' | 'warning' | 'error';

export interface AssemblyStatusSnapshot {
  readonly placedIds: ReadonlySet<AssemblyPieceId>;
  readonly selectedPieceId: AssemblyPieceId | null;
  readonly hintedPieceId: AssemblyPieceId | null;
  readonly nextRecommendedId: AssemblyPieceId | null;
  readonly attempts: number;
  readonly mistakes: number;
  readonly completed: boolean;
  readonly feedbackTitle: string;
  readonly feedbackMessage: string;
  readonly feedbackTone: FeedbackTone;
  readonly guidanceText: string;
}

export type BackgroundMode = 'passthrough' | 'solid';

export interface BackgroundPreset {
  readonly id: string;
  readonly label: string;
  readonly hex: string;
}

export interface BackgroundConfig {
  readonly mode: BackgroundMode;
  readonly colorHex: string;
}
