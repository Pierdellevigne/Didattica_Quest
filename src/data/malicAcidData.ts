import * as THREE from 'three';
import type {
  AtomSpec,
  BondSpec,
  Enantiomer,
  FunctionalGroupId,
  FunctionalGroupSpec,
  StatCell,
} from '../types.ts';

const COS_TET = Math.sqrt(2 / 3); // 0.81649658 (cos 35.264 deg -> 109.471 deg)
const SIN_TET = Math.sqrt(1 / 3); // 0.57735027
const COS_60 = 0.5;
const SIN_60 = Math.sqrt(3) / 2;

function computeCarboxylGroup(
  cPos: THREE.Vector3,
  axis: THREE.Vector3,
  planePerp: THREE.Vector3,
): {
  oCarbonyl: THREE.Vector3;
  oHydroxyl: THREE.Vector3;
  hAcid: THREE.Vector3;
  planeNormal: THREE.Vector3;
} {
  const dirCarbonyl = axis
    .clone()
    .multiplyScalar(COS_60)
    .addScaledVector(planePerp, SIN_60)
    .normalize();
  const dirHydroxyl = axis
    .clone()
    .multiplyScalar(COS_60)
    .addScaledVector(planePerp, -SIN_60)
    .normalize();

  const oCarbonyl = cPos.clone().addScaledVector(dirCarbonyl, 1.21);
  const oHydroxyl = cPos.clone().addScaledVector(dirHydroxyl, 1.34);

  const inPlaneTowardCarbonyl = planePerp
    .clone()
    .multiplyScalar(COS_60)
    .addScaledVector(axis, -SIN_60)
    .normalize();
  const angleRad = THREE.MathUtils.degToRad(180 - 107);
  const dirOH = dirHydroxyl
    .clone()
    .multiplyScalar(Math.cos(angleRad))
    .addScaledVector(inPlaneTowardCarbonyl, Math.sin(angleRad))
    .normalize();
  const hAcid = oHydroxyl.clone().addScaledVector(dirOH, 0.97);

  const planeNormal = new THREE.Vector3()
    .crossVectors(axis, planePerp)
    .normalize();
  return { oCarbonyl, oHydroxyl, hAcid, planeNormal };
}

// 1. Coordinate 3D in Ångström attorno a C2 = (0, 0, 0)
const rawC2 = new THREE.Vector3(0, 0, 0);
const uC2toC1 = new THREE.Vector3(-COS_TET, -SIN_TET, 0);
const uC2toC3 = new THREE.Vector3(COS_TET, -SIN_TET, 0);
const uC2Front = new THREE.Vector3(0, SIN_TET, COS_TET);
const uC2Back = new THREE.Vector3(0, SIN_TET, -COS_TET);

const rawC1 = rawC2.clone().addScaledVector(uC2toC1, 1.52);
const rawC3 = rawC2.clone().addScaledVector(uC2toC3, 1.53);

// C3 -> C4 anti-periplanare rispetto a C1-C2-C3 (diedro 180°)
const uC3toC4 = new THREE.Vector3(COS_TET, SIN_TET, 0);
const rawC4 = rawC3.clone().addScaledVector(uC3toC4, 1.52);

const tilt1 = THREE.MathUtils.degToRad(24);
const perpC1 = new THREE.Vector3(
  -SIN_TET * Math.cos(tilt1),
  COS_TET * Math.cos(tilt1),
  Math.sin(tilt1),
).normalize();
const c1Group = computeCarboxylGroup(rawC1, uC2toC1, perpC1);

const tilt4 = THREE.MathUtils.degToRad(-24);
const perpC4 = new THREE.Vector3(
  -SIN_TET * Math.cos(tilt4),
  COS_TET * Math.cos(tilt4),
  Math.sin(tilt4),
).normalize();
const c4Group = computeCarboxylGroup(rawC4, uC3toC4, perpC4);

// Sostituenti su C2: L-(2S) ha -OH frontale (+Z) e -H posteriore (-Z)
const rawO3L = rawC2.clone().addScaledVector(uC2Front, 1.43);
const rawH2L = rawC2.clone().addScaledVector(uC2Back, 1.09);

const uO3Out = uC2Front.clone();
const uO3Side = new THREE.Vector3(-0.76, -0.45, 0.46)
  .sub(
    uO3Out
      .clone()
      .multiplyScalar(new THREE.Vector3(-0.76, -0.45, 0.46).dot(uO3Out)),
  )
  .normalize();
const ohAngle = THREE.MathUtils.degToRad(180 - 108.5);
const dirO3H3 = uO3Out
  .clone()
  .multiplyScalar(Math.cos(ohAngle))
  .addScaledVector(uO3Side, Math.sin(ohAngle))
  .normalize();
const rawH3L = rawO3L.clone().addScaledVector(dirO3H3, 0.96);

const yFlip = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(0, 1, 0),
  Math.PI,
);
const rawO3D = rawO3L.clone().applyQuaternion(yFlip);
const rawH2D = rawH2L.clone().applyQuaternion(yFlip);
const rawH3D = rawH3L.clone().applyQuaternion(yFlip);

const rawH4 = rawC3
  .clone()
  .addScaledVector(new THREE.Vector3(0, -SIN_TET, COS_TET), 1.09);
const rawH5 = rawC3
  .clone()
  .addScaledVector(new THREE.Vector3(0, -SIN_TET, -COS_TET), 1.09);

const heavyAtoms = [
  rawC1,
  rawC2,
  rawC3,
  rawC4,
  c1Group.oCarbonyl,
  c1Group.oHydroxyl,
  rawO3L,
  c4Group.oCarbonyl,
  c4Group.oHydroxyl,
];
const MOLECULE_CENTER = heavyAtoms
  .reduce((acc, p) => acc.add(p), new THREE.Vector3())
  .divideScalar(heavyAtoms.length);

function centered(v: THREE.Vector3): THREE.Vector3 {
  return v.clone().sub(MOLECULE_CENTER);
}

/** Centro locale del carbonio chirale C2 in Ångström centrati. */
export const C2_LOCAL_CENTER_ANGSTROM = centered(rawC2);

export const MALIC_ACID_OVERVIEW = {
  title: 'Acido Malico',
  iupac: 'acido 2-idrossibutandioico',
  classification: 'Acido α-idrossibicarbossilico',
  formula: 'C₄H₆O₅',
  molarMass: '134,09 g/mol',
  stats: (enantiomer: Enantiomer): StatCell[] => [
    { label: 'Formula', value: 'C₄H₆O₅' },
    { label: 'Massa Molare', value: '134,09 g/mol' },
    { label: 'Acidità (pKa₁ / pKa₂)', value: '3,40 / 5,11' },
    {
      label: 'Configurazione',
      value: enantiomer === 'L' ? 'L-(-) · (2S)' : 'D-(+) · (2R)',
    },
  ],
  description:
    'Acido bicarbossilico a quattro atomi di carbonio con un gruppo α-ossidrilico su C2. I due gruppi carbossilici cedono protoni in sequenza (pKa₁ 3,40; pKa₂ 5,11), mentre il carbonio C2 forma uno stereocentro tetraedrico.',
  groupNote:
    "L'acido L-(-)-malico naturale è un intermedio chiave del ciclo di Krebs (acido citrico) e conferisce il tipico gusto acidulo alle mele verdi e al vino. Tocca o clicca qualsiasi atomo o legame per ispezionarlo.",
};

export const FUNCTIONAL_GROUPS: Record<FunctionalGroupId, FunctionalGroupSpec> = {
  carboxyl_c1: {
    id: 'carboxyl_c1',
    name: 'Gruppo α-Carbossilico',
    formula: '−C¹OOH',
    role: 'Donatore Primario di Protoni (C1)',
    pkaOrProperty: 'pKa₁ = 3,40',
    polarity: 'Molto Polare · Donatore e Accettore H',
    characteristics:
      "Adiacente al gruppo α-ossidrilico su C2. L'effetto induttivo elettron-attrattore dell'ossigeno −OH stabilizza l'anione carbossilato, rendendo C1−COOH più acido (pKa₁ 3,40) rispetto a C4−COOH.",
    atomIds: ['C1', 'O1', 'O2', 'H1'],
    bondIds: ['B_C1_O1', 'B_C1_O2', 'B_O2_H1'],
  },
  hydroxyl_c2: {
    id: 'hydroxyl_c2',
    name: 'Centro Chirale & α-Ossidrile',
    formula: '−C²H(OH)−',
    role: 'Stereocentro & Alcol α',
    pkaOrProperty: 'Stereocentro CIP (2S / 2R)',
    polarity: 'Polare · Legami a Idrogeno',
    characteristics:
      'C2 è legato a quattro sostituenti diversi (−OH, −COOH, −CH₂COOH, −H), generando chiralità ottica. Il gruppo α-ossidrilico aumenta la solubilità in acqua (558 g/L a 20 °C) e guida il riconoscimento enzimatico.',
    atomIds: ['C2', 'O3', 'H2', 'H3'],
    bondIds: ['B_C2_O3', 'B_O3_H3', 'B_C2_H2'],
  },
  methylene_c3: {
    id: 'methylene_c3',
    name: 'Ponte β-Metilenico',
    formula: '−C³H₂−',
    role: 'Spaziatore Alifatico della Catena',
    pkaOrProperty: 'Tetraedrico sp³ (109,5°)',
    polarity: 'Apolare · Gruppo CH₂ Prochirale',
    characteristics:
      'Collega lo stereocentro C2 al gruppo carbossilico terminale C4. La libera rotazione attorno ai legami σ C2−C3 e C3−C4 permette alla molecola di adottare conformazioni sfalsate e chelare ioni metallici.',
    atomIds: ['C3', 'H4', 'H5'],
    bondIds: ['B_C2_C3', 'B_C3_C4', 'B_C3_H4', 'B_C3_H5'],
  },
  carboxyl_c4: {
    id: 'carboxyl_c4',
    name: 'Gruppo β-Carbossilico',
    formula: '−C⁴OOH',
    role: 'Donatore Secondario di Protoni (C4)',
    pkaOrProperty: 'pKa₂ = 5,11',
    polarity: 'Molto Polare · Planare sp²',
    characteristics:
      'Separato dal richiamo induttivo di C2−OH tramite il ponte metilenico C3: cede il proprio protone a pH più alto (pKa₂ 5,11), formando il dianione malato (C₄H₄O₅²⁻) a pH fisiologico.',
    atomIds: ['C4', 'O4', 'O5', 'H6'],
    bondIds: ['B_C4_O4', 'B_C4_O5', 'B_O5_H6'],
  },
};

export const ATOMS: readonly AtomSpec[] = [
  {
    id: 'C1',
    element: 'C',
    elementName: 'Carbonio',
    atomicNumber: 6,
    atomicMass: 12.011,
    label: 'C1 · Carbonio α-Carbossilico',
    role: 'Carbonio Carbonilico (C1)',
    groupId: 'carboxyl_c1',
    hybridization: 'sp²',
    geometry: 'Trigonale planare (~120°)',
    partialChargeHint: 'δ+ Elettrofilo',
    description:
      'Carbonio carbossilico ibridato sp² con doppio legame verso O1 e legami singoli verso O2 e C2. La risonanza su O1=C1−O2 delocalizza la carica negativa dopo la deprotonazione.',
    positionL: centered(rawC1),
    positionD: centered(rawC1),
  },
  {
    id: 'O1',
    element: 'O',
    elementName: 'Ossigeno',
    atomicNumber: 8,
    atomicMass: 15.999,
    label: 'O1 · Ossigeno Carbonilico C1',
    role: 'Ossigeno Carbonilico (=O)',
    groupId: 'carboxyl_c1',
    hybridization: 'sp²',
    geometry: 'Terminale (=O)',
    partialChargeHint: 'δ− Forte Accettore H',
    description:
      'Legato a C1 tramite un legame σ e uno π (1,21 Å). Le due coppie solitarie rendono O1 un eccellente accettore di legami a idrogeno e legante per ioni metallici.',
    positionL: centered(c1Group.oCarbonyl),
    positionD: centered(c1Group.oCarbonyl),
  },
  {
    id: 'O2',
    element: 'O',
    elementName: 'Ossigeno',
    atomicNumber: 8,
    atomicMass: 15.999,
    label: 'O2 · Ossigeno Ossidrilico C1',
    role: 'Ossigeno Ossidrilico Acido',
    groupId: 'carboxyl_c1',
    hybridization: 'sp² / sp³ risonante',
    geometry: 'Angolare (~107°)',
    partialChargeHint: 'δ− Polarizzato',
    description:
      'Porta il protone acido primario H1. La coniugazione delle coppie solitarie nel sistema π C1=O1 indebolisce il legame O2−H1 abbassando la pKa₁ a 3,40.',
    positionL: centered(c1Group.oHydroxyl),
    positionD: centered(c1Group.oHydroxyl),
  },
  {
    id: 'H1',
    element: 'H',
    elementName: 'Idrogeno',
    atomicNumber: 1,
    atomicMass: 1.008,
    label: 'H1 · Protone Acido α-Carbossilico',
    role: 'Protone Acido (pKa₁ 3,40)',
    groupId: 'carboxyl_c1',
    hybridization: '1s',
    geometry: 'Terminale',
    partialChargeHint: 'δ+ Fortemente Acido',
    description:
      "Primo protone rilasciato in soluzione acquosa (pKa₁ = 3,40), generando l'anione idrogeno malato.",
    positionL: centered(c1Group.hAcid),
    positionD: centered(c1Group.hAcid),
  },
  {
    id: 'C2',
    element: 'C',
    elementName: 'Carbonio',
    atomicNumber: 6,
    atomicMass: 12.011,
    label: 'C2 · Stereocentro Chirale',
    role: 'Carbonio α Chirale',
    groupId: 'hydroxyl_c2',
    hybridization: 'sp³',
    geometry: 'Tetraedrico (109,5°)',
    partialChargeHint: 'δ+ (legato a O3)',
    description:
      'Carbonio tetraedrico asimmetrico legato a quattro gruppi distinti: −OH (1), −C¹OOH (2), −C³H₂COOH (3) e −H (4). Determina la stereochimica L-(2S) o D-(2R).',
    isChiralCenter: true,
    positionL: centered(rawC2),
    positionD: centered(rawC2),
  },
  {
    id: 'O3',
    element: 'O',
    elementName: 'Ossigeno',
    atomicNumber: 8,
    atomicMass: 15.999,
    label: 'O3 · Ossigeno α-Ossidrilico',
    role: 'Ossigeno Alcolico (−OH)',
    groupId: 'hydroxyl_c2',
    hybridization: 'sp³',
    geometry: 'Angolare (~108,5°)',
    partialChargeHint: 'δ− Alta Elettronegatività',
    description:
      "Sostituente a priorità CIP 1 su C2. Il suo effetto induttivo elettron-attrattore stabilizza il carbossilato C1 e fornisce un sito per legami a idrogeno.",
    positionL: centered(rawO3L),
    positionD: centered(rawO3D),
  },
  {
    id: 'H3',
    element: 'H',
    elementName: 'Idrogeno',
    atomicNumber: 1,
    atomicMass: 1.008,
    label: 'H3 · Protone α-Ossidrilico',
    role: 'Protone Alcolico (−OH)',
    groupId: 'hydroxyl_c2',
    hybridization: '1s',
    geometry: 'Terminale',
    partialChargeHint: 'δ+ Donatore Legame H',
    description:
      "Protone alcolico non acido (pKa ~15) che forma intensi legami a idrogeno con l'acqua e con gli ossigeni carbonilici vicini.",
    positionL: centered(rawH3L),
    positionD: centered(rawH3D),
  },
  {
    id: 'H2',
    element: 'H',
    elementName: 'Idrogeno',
    atomicNumber: 1,
    atomicMass: 1.008,
    label: 'H2 · Idrogeno Metinico (su C2)',
    role: 'Idrogeno dello Stereocentro',
    groupId: 'hydroxyl_c2',
    hybridization: '1s',
    geometry: 'Terminale',
    partialChargeHint: 'Neutro (lieve δ+)',
    description:
      'Sostituente a priorità CIP 4 su C2. Orientato in posizione opposta al gruppo −OH per definire la chiralità tridimensionale L-(2S) e D-(2R).',
    positionL: centered(rawH2L),
    positionD: centered(rawH2D),
  },
  {
    id: 'C3',
    element: 'C',
    elementName: 'Carbonio',
    atomicNumber: 6,
    atomicMass: 12.011,
    label: 'C3 · Carbonio β-Metilenico',
    role: 'Carbonio CH₂ Alifatico',
    groupId: 'methylene_c3',
    hybridization: 'sp³',
    geometry: 'Tetraedrico (109,5°)',
    partialChargeHint: 'Lievemente δ−',
    description:
      "Carbonio metilenico tetraedrico sp³ che collega C2 e C4. Nel ciclo di Krebs, l'enzima fumarasi addiziona stereospecificamente −OH e −H al fumarato su C2 e C3.",
    positionL: centered(rawC3),
    positionD: centered(rawC3),
  },
  {
    id: 'H4',
    element: 'H',
    elementName: 'Idrogeno',
    atomicNumber: 1,
    atomicMass: 1.008,
    label: 'H4 · Idrogeno Metilenico (pro-R)',
    role: 'Protone Metilenico',
    groupId: 'methylene_c3',
    hybridization: '1s',
    geometry: 'Terminale',
    partialChargeHint: 'Apolare',
    description:
      'Uno dei due idrogeni diastereotopici su C3. La disidratazione enzimatica da L-malato a fumarato rimuove selettivamente questo protone pro-R insieme a C2−OH.',
    positionL: centered(rawH4),
    positionD: centered(rawH4),
  },
  {
    id: 'H5',
    element: 'H',
    elementName: 'Idrogeno',
    atomicNumber: 1,
    atomicMass: 1.008,
    label: 'H5 · Idrogeno Metilenico (pro-S)',
    role: 'Protone Metilenico',
    groupId: 'methylene_c3',
    hybridization: '1s',
    geometry: 'Terminale',
    partialChargeHint: 'Apolare',
    description:
      'Secondo idrogeno diastereotopico su C3, mantenuto durante la conversione catalizzata dalla fumarasi.',
    positionL: centered(rawH5),
    positionD: centered(rawH5),
  },
  {
    id: 'C4',
    element: 'C',
    elementName: 'Carbonio',
    atomicNumber: 6,
    atomicMass: 12.011,
    label: 'C4 · Carbonio β-Carbossilico',
    role: 'Carbonio Carbonilico (C4)',
    groupId: 'carboxyl_c4',
    hybridization: 'sp²',
    geometry: 'Trigonale planare (~120°)',
    partialChargeHint: 'δ+ Elettrofilo',
    description:
      'Carbonio carbossilico terminale sp² legato a C3, O4 (=O) e O5 (−OH). Conferisce alla molecola la funzione bicarbossilica ("dioica").',
    positionL: centered(rawC4),
    positionD: centered(rawC4),
  },
  {
    id: 'O4',
    element: 'O',
    elementName: 'Ossigeno',
    atomicNumber: 8,
    atomicMass: 15.999,
    label: 'O4 · Ossigeno Carbonilico C4',
    role: 'Ossigeno Carbonilico (=O)',
    groupId: 'carboxyl_c4',
    hybridization: 'sp²',
    geometry: 'Terminale (=O)',
    partialChargeHint: 'δ− Forte Accettore H',
    description:
      'Ossigeno carbonilico terminale (C4=O4, 1,21 Å) che condivide densità elettronica π con C4 e stabilizza il dianione malato²⁻.',
    positionL: centered(c4Group.oCarbonyl),
    positionD: centered(c4Group.oCarbonyl),
  },
  {
    id: 'O5',
    element: 'O',
    elementName: 'Ossigeno',
    atomicNumber: 8,
    atomicMass: 15.999,
    label: 'O5 · Ossigeno Ossidrilico C4',
    role: 'Ossigeno Ossidrilico Acido',
    groupId: 'carboxyl_c4',
    hybridization: 'sp² / sp³ risonante',
    geometry: 'Angolare (~107°)',
    partialChargeHint: 'δ− Polarizzato',
    description:
      'Porta il secondo protone dissociabile H6 (pKa₂ = 5,11). Dopo la deprotonazione, O4 e O5 diventano equivalenti per risonanza.',
    positionL: centered(c4Group.oHydroxyl),
    positionD: centered(c4Group.oHydroxyl),
  },
  {
    id: 'H6',
    element: 'H',
    elementName: 'Idrogeno',
    atomicNumber: 1,
    atomicMass: 1.008,
    label: 'H6 · Protone Acido β-Carbossilico',
    role: 'Protone Acido (pKa₂ 5,11)',
    groupId: 'carboxyl_c4',
    hybridization: '1s',
    geometry: 'Terminale',
    partialChargeHint: 'δ+ Acido',
    description:
      'Secondo protone rilasciato alla neutralizzazione (pKa₂ = 5,11), formando il dianione malato bivalente.',
    positionL: centered(c4Group.hAcid),
    positionD: centered(c4Group.hAcid),
  },
];

export const BONDS: readonly BondSpec[] = [
  {
    id: 'B_C1_C2',
    atomA: 'C1',
    atomB: 'C2',
    order: 1,
    label: 'Legame C1–C2 (Scheletro)',
    bondType: 'Covalente Singolo (σ, sp²–sp³)',
    lengthAngstrom: 1.52,
    bondEnergyKjMol: 356,
    polarity: 'Lievemente Polare (verso C1)',
    groupId: 'carboxyl_c1',
    description:
      'Collega il carbonio α-carbossilico (C1) allo stereocentro α (C2). La rotazione attorno a questo legame orienta il carbonile per i legami a idrogeno.',
  },
  {
    id: 'B_C2_C3',
    atomA: 'C2',
    atomB: 'C3',
    order: 1,
    label: 'Legame C2–C3 (Scheletro)',
    bondType: 'Covalente Singolo (σ, sp³–sp³)',
    lengthAngstrom: 1.53,
    bondEnergyKjMol: 348,
    polarity: 'Apolare',
    groupId: 'methylene_c3',
    description:
      'Legame singolo alifatico centrale tra lo stereocentro C2 e il ponte metilenico C3, consentendo flessibilità conformazionale.',
  },
  {
    id: 'B_C3_C4',
    atomA: 'C3',
    atomB: 'C4',
    order: 1,
    label: 'Legame C3–C4 (Scheletro)',
    bondType: 'Covalente Singolo (σ, sp³–sp²)',
    lengthAngstrom: 1.52,
    bondEnergyKjMol: 356,
    polarity: 'Lievemente Polare (verso C4)',
    groupId: 'methylene_c3',
    description:
      'Unisce il ponte metilenico C3 al gruppo β-carbossilico terminale (C4).',
  },
  {
    id: 'B_C1_O1',
    atomA: 'C1',
    atomB: 'O1',
    order: 2,
    label: 'Doppio Legame C1=O1',
    bondType: 'Covalente Doppio (1σ + 1π)',
    lengthAngstrom: 1.21,
    bondEnergyKjMol: 745,
    polarity: 'Molto Polare (μ verso O1)',
    groupId: 'carboxyl_c1',
    planeNormalHint: c1Group.planeNormal,
    description:
      'Doppio legame carbonilico corto e rigido che blocca C1, O1, O2 e C2 su un piano trigonale. Il forte dipolo rende O1 un attivo accettore di legami H.',
  },
  {
    id: 'B_C1_O2',
    atomA: 'C1',
    atomB: 'O2',
    order: 1,
    label: 'Legame Singolo C1–O2',
    bondType: 'Covalente Singolo (carattere π parziale)',
    lengthAngstrom: 1.34,
    bondEnergyKjMol: 380,
    polarity: 'Polare (C→O)',
    groupId: 'carboxyl_c1',
    description:
      'Più corto di un tipico legame alcolico C–O (1,43 Å) grazie alla delocalizzazione di risonanza della coppia solitaria di O2 su C1=O1.',
  },
  {
    id: 'B_O2_H1',
    atomA: 'O2',
    atomB: 'H1',
    order: 1,
    label: 'Legame Acido O2–H1',
    bondType: 'Covalente Singolo Polare (σ)',
    lengthAngstrom: 0.97,
    bondEnergyKjMol: 463,
    polarity: 'Molto Polare (O δ− / H δ+)',
    groupId: 'carboxyl_c1',
    description:
      'Si scinde eteroliticamente in acqua (pKa₁ = 3,40) rilasciando H⁺ e formando un carbossilato stabilizzato per risonanza.',
  },
  {
    id: 'B_C2_O3',
    atomA: 'C2',
    atomB: 'O3',
    order: 1,
    label: 'Legame α-Ossidrilico C2–O3',
    bondType: 'Covalente Singolo (σ, sp³–sp³)',
    lengthAngstrom: 1.43,
    bondEnergyKjMol: 358,
    polarity: 'Polare (C2 δ+ / O3 δ−)',
    groupId: 'hydroxyl_c2',
    description:
      "Definisce la classe α-idrossi dell'acido malico e assegna la priorità CIP 1 (−OH) allo stereocentro C2.",
  },
  {
    id: 'B_O3_H3',
    atomA: 'O3',
    atomB: 'H3',
    order: 1,
    label: 'Legame Alcolico O3–H3',
    bondType: 'Covalente Singolo Polare (σ)',
    lengthAngstrom: 0.96,
    bondEnergyKjMol: 463,
    polarity: 'Molto Polare (Donatore Legame H)',
    groupId: 'hydroxyl_c2',
    description:
      "Legame alcolico polare O–H responsabile dell'elevata idratazione acquosa e dei legami a idrogeno intramolecolari.",
  },
  {
    id: 'B_C2_H2',
    atomA: 'C2',
    atomB: 'H2',
    order: 1,
    label: 'Legame Metinico C2–H2',
    bondType: 'Covalente Singolo (σ, sp³–1s)',
    lengthAngstrom: 1.09,
    bondEnergyKjMol: 413,
    polarity: 'Debolmente Polare',
    groupId: 'hydroxyl_c2',
    description:
      'Orientato sul lato opposto a −OH rispetto a C2 per fissare la geometria stereochimica (2S) o (2R).',
  },
  {
    id: 'B_C3_H4',
    atomA: 'C3',
    atomB: 'H4',
    order: 1,
    label: 'Legame Metilenico C3–H4',
    bondType: 'Covalente Singolo (σ, sp³–1s)',
    lengthAngstrom: 1.09,
    bondEnergyKjMol: 413,
    polarity: 'Apolare',
    groupId: 'methylene_c3',
    description:
      'Scisso stereospecificamente dalla fumarasi durante la disidratazione reversibile da L-malato a fumarato nella respirazione cellulare.',
  },
  {
    id: 'B_C3_H5',
    atomA: 'C3',
    atomB: 'H5',
    order: 1,
    label: 'Legame Metilenico C3–H5',
    bondType: 'Covalente Singolo (σ, sp³–1s)',
    lengthAngstrom: 1.09,
    bondEnergyKjMol: 413,
    polarity: 'Apolare',
    groupId: 'methylene_c3',
    description:
      'Legame covalente tetraedrico standard C(sp³)–H sul carbonio β-metilenico.',
  },
  {
    id: 'B_C4_O4',
    atomA: 'C4',
    atomB: 'O4',
    order: 2,
    label: 'Doppio Legame C4=O4',
    bondType: 'Covalente Doppio (1σ + 1π)',
    lengthAngstrom: 1.21,
    bondEnergyKjMol: 745,
    polarity: 'Molto Polare (μ verso O4)',
    groupId: 'carboxyl_c4',
    planeNormalHint: c4Group.planeNormal,
    description:
      'Doppio legame carbonilico terminale (1,21 Å). Insieme a O5 coordina ioni Ca²⁺/Mg²⁺ e residui enzimatici.',
  },
  {
    id: 'B_C4_O5',
    atomA: 'C4',
    atomB: 'O5',
    order: 1,
    label: 'Legame Singolo C4–O5',
    bondType: 'Covalente Singolo (carattere π parziale)',
    lengthAngstrom: 1.34,
    bondEnergyKjMol: 380,
    polarity: 'Polare (C→O)',
    groupId: 'carboxyl_c4',
    description:
      'Legame singolo carbossilico C–O stabilizzato dalla delocalizzazione di coppia solitaria su C4=O4.',
  },
  {
    id: 'B_O5_H6',
    atomA: 'O5',
    atomB: 'H6',
    order: 1,
    label: 'Legame Acido O5–H6',
    bondType: 'Covalente Singolo Polare (σ)',
    lengthAngstrom: 0.97,
    bondEnergyKjMol: 463,
    polarity: 'Molto Polare (O δ− / H δ+)',
    groupId: 'carboxyl_c4',
    description:
      'Legame del secondo protone acido (pKa₂ = 5,11). La sua dissociazione produce il dianione malato²⁻.',
  },
];

export const ATOMS_BY_ID: ReadonlyMap<string, AtomSpec> = new Map(
  ATOMS.map((atom) => [atom.id, atom]),
);

export const BONDS_BY_ID: ReadonlyMap<string, BondSpec> = new Map(
  BONDS.map((bond) => [bond.id, bond]),
);
