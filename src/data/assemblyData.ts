import * as THREE from 'three';
import type { AssemblyPieceId, AssemblyPieceSpec } from '../types.ts';

export const ASSEMBLY_PIECES: readonly AssemblyPieceSpec[] = [
  {
    id: 'core_c2',
    name: 'Centro Chirale α (−C²H−)',
    shortLabel: 'C2 · Centro α',
    formula: '−C²H−',
    role: 'Nucleo Tetraedrico Centrale',
    atomIds: ['C2', 'H2'],
    internalBondIds: ['B_C2_H2'],
    prerequisites: [],
    stepGuidance:
      'Collega il Centro Chirale α (−C²H−) nella posizione centrale per unire il gruppo α-carbossilico, l’ossidrile e il ponte β-metilenico.',
    successFeedback:
      'Centro Chirale α (C2) posizionato! Questo carbonio sp³ tetraedrico è il nodo che collega C1, −OH e C3.',
    missingPrereqFeedback: '',
    trayOffset: new THREE.Vector3(-0.22, -0.34, 0.06),
  },
  {
    id: 'carboxyl_c1',
    name: 'Gruppo α-Carbossilico (−C¹OOH)',
    shortLabel: 'C1 · α-COOH',
    formula: '−C¹OOH',
    role: 'Donatore Primario Acido (pKa₁ 3,40)',
    atomIds: ['C1', 'O1', 'O2', 'H1'],
    internalBondIds: ['B_C1_O1', 'B_C1_O2', 'B_O2_H1'],
    prerequisites: [],
    connectingBondId: 'B_C1_C2',
    stepGuidance:
      'Posiziona il Gruppo α-Carbossilico (−C¹OOH) sul sito sinistro adiacente a C2 (pKa₁ = 3,40).',
    successFeedback:
      'Gruppo α-Carbossilico (C1) posizionato! In vicinanza dell’ossidrile su C2 diventa il sito più acido della molecola (pKa₁ 3,40).',
    missingPrereqFeedback: '',
    trayOffset: new THREE.Vector3(-0.11, -0.38, 0.12),
  },
  {
    id: 'hydroxyl_oh',
    name: 'Gruppo α-Ossidrilico (−OH)',
    shortLabel: 'O3 · α-OH',
    formula: '−OH',
    role: 'Gruppo Alcolico Chirale',
    atomIds: ['O3', 'H3'],
    internalBondIds: ['B_O3_H3'],
    prerequisites: [],
    connectingBondId: 'B_C2_O3',
    stepGuidance:
      'Posiziona il Gruppo α-Ossidrilico (−OH) sullo stereocentro C2 per definire la configurazione L-(2S) o D-(2R).',
    successFeedback:
      'Gruppo α-Ossidrilico (−OH) posizionato! Conferisce all’acido malico la caratteristica funzione α-idrossilica.',
    missingPrereqFeedback: '',
    trayOffset: new THREE.Vector3(0.0, -0.34, 0.06),
  },
  {
    id: 'methylene_c3',
    name: 'Ponte β-Metilenico (−C³H₂−)',
    shortLabel: 'C3 · β-CH₂',
    formula: '−C³H₂−',
    role: 'Spaziatore Alifatico',
    atomIds: ['C3', 'H4', 'H5'],
    internalBondIds: ['B_C3_H4', 'B_C3_H5'],
    prerequisites: [],
    connectingBondId: 'B_C2_C3',
    stepGuidance:
      'Posiziona il Ponte β-Metilenico (−C³H₂−) sul lato destro dello scheletro per collegare C2 e C4.',
    successFeedback:
      'Ponte β-Metilenico (C3) posizionato! Questo gruppo CH₂ tetraedrico separa C2 dal carbossile terminale C4.',
    missingPrereqFeedback: '',
    trayOffset: new THREE.Vector3(0.11, -0.38, 0.12),
  },
  {
    id: 'carboxyl_c4',
    name: 'Gruppo β-Carbossilico (−C⁴OOH)',
    shortLabel: 'C4 · β-COOH',
    formula: '−C⁴OOH',
    role: 'Donatore Secondario Acido (pKa₂ 5,11)',
    atomIds: ['C4', 'O4', 'O5', 'H6'],
    internalBondIds: ['B_C4_O4', 'B_C4_O5', 'B_O5_H6'],
    prerequisites: [],
    connectingBondId: 'B_C3_C4',
    stepGuidance:
      'Posiziona il Gruppo β-Carbossilico (−C⁴OOH) all’estremità destra, legato al ponte metilenico C3 (pKa₂ = 5,11).',
    successFeedback:
      'Gruppo β-Carbossilico (C4) posizionato! Completa la struttura bicarbossilica ("dioica") all’estremità C3.',
    missingPrereqFeedback: '',
    trayOffset: new THREE.Vector3(0.22, -0.34, 0.06),
  },
];

export const ASSEMBLY_PIECES_BY_ID: ReadonlyMap<
  AssemblyPieceId,
  AssemblyPieceSpec
> = new Map(ASSEMBLY_PIECES.map((piece) => [piece.id, piece]));

export const ASSEMBLY_ORDER: readonly AssemblyPieceId[] = [
  'core_c2',
  'carboxyl_c1',
  'hydroxyl_oh',
  'methylene_c3',
  'carboxyl_c4',
];

/**
 * Inter-fragment covalent bonds formed as soon as both endpoint pieces are placed.
 */
export interface BridgeBondDef {
  readonly bondId: string;
  readonly pieceA: AssemblyPieceId;
  readonly pieceB: AssemblyPieceId;
}

export const BRIDGE_BONDS: readonly BridgeBondDef[] = [
  { bondId: 'B_C1_C2', pieceA: 'carboxyl_c1', pieceB: 'core_c2' },
  { bondId: 'B_C2_O3', pieceA: 'core_c2', pieceB: 'hydroxyl_oh' },
  { bondId: 'B_C2_C3', pieceA: 'core_c2', pieceB: 'methylene_c3' },
  { bondId: 'B_C3_C4', pieceA: 'methylene_c3', pieceB: 'carboxyl_c4' },
];

const ADJACENCY: Record<AssemblyPieceId, readonly AssemblyPieceId[]> = {
  core_c2: ['carboxyl_c1', 'hydroxyl_oh', 'methylene_c3'],
  carboxyl_c1: ['core_c2'],
  hydroxyl_oh: ['core_c2'],
  methylene_c3: ['core_c2', 'carboxyl_c4'],
  carboxyl_c4: ['methylene_c3'],
};

/**
 * Picks a chemically natural next suggestion adjacent to already-placed pieces.
 */
export function pickNextRecommendedPiece(
  placedIds: ReadonlySet<AssemblyPieceId>,
): AssemblyPieceId | null {
  if (placedIds.size === 0) {
    return 'core_c2';
  }
  for (const placed of placedIds) {
    for (const neighbor of ADJACENCY[placed]) {
      if (!placedIds.has(neighbor)) {
        return neighbor;
      }
    }
  }
  for (const id of ASSEMBLY_ORDER) {
    if (!placedIds.has(id)) return id;
  }
  return null;
}

export function describeSocketMismatch(
  draggedPiece: AssemblyPieceSpec,
  targetPiece: AssemblyPieceSpec,
): string {
  if (
    (draggedPiece.id === 'carboxyl_c1' && targetPiece.id === 'carboxyl_c4') ||
    (draggedPiece.id === 'carboxyl_c4' && targetPiece.id === 'carboxyl_c1')
  ) {
    return draggedPiece.id === 'carboxyl_c1'
      ? 'Questo sito appartiene al carbossile β (C4, legato a C3). Il gruppo α-carbossilico (−C¹OOH) si lega direttamente al centro chirale C2.'
      : 'Questo sito appartiene al carbossile α (C1, pKa₁ 3,40). Il gruppo β-carbossilico (−C⁴OOH) deve legarsi all’estremità C3.';
  }

  return `Sito incompatibile: ${draggedPiece.name} non corrisponde alla geometria né alla valenza del sito per ${targetPiece.name}.`;
}
