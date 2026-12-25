export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type SkinId = 'royal' | 'gold' | 'frost' | 'emerald' | 'titanium' | 'solar';

export type UpgradeKey = 'startCrowd' | 'moveSpeed' | 'attackPower' | 'coinBonus';

export interface SkinDefinition {
  id: SkinId;
  nameHi: string;
  cost: number;
  bodyHex: number;
  headHex: number;
  visorHex: number;
  crestHex: number;
  metalness: number;
  roughness: number;
  swatchPrimary: string;
  swatchAccent: string;
}

export interface UpgradeDefinition {
  key: UpgradeKey;
  nameHi: string;
  descHi: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
}

export interface SaveData {
  version: number;
  coins: number;
  level: number;
  bestCrowd: number;
  totalEnemiesDefeated: number;
  selectedSkin: SkinId;
  unlockedSkins: SkinId[];
  upgrades: Record<UpgradeKey, number>;
  muted: boolean;
}

export interface BiomePalette {
  nameHi: string;
  skyTop: string;
  skyHorizon: string;
  fogHex: number;
  groundHex: number;
  hillHex: number;
  treeHex: number;
  waterHex: number;
  roadBase: string;
  roadLine: string;
  parapetHex: number;
  sunHex: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
}

export interface GateSpec {
  id: string;
  z: number;
  x: number; // initial center x
  width: number;
  op: 'mul' | 'add' | 'sub' | 'div';
  value: number;
  movable?: boolean; // auto-oscillating or player-shiftable lane gate
  moveRange?: number;
  moveSpeed?: number;
  movePhase?: number;
}

export interface ObstacleSpec {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}

export interface EnemyWaveSpec {
  z: number;
  x: number;
  count: number;
  spreadX: number;
  spreadZ: number;
  brute?: boolean; // Giant Red Brute boss unit
  bruteHp?: number;
}

export interface LevelConfig {
  level: number;
  length: number; // distance from start (z = 0) to enemy base (z = -length)
  bridgeWidth: number;
  biomeIndex: number;
  gates: GateSpec[];
  obstacles: ObstacleSpec[];
  waves: EnemyWaveSpec[];
  baseHp: number;
  baseSpawnRate: number; // red reinforcements per second when battle is active
  baseSpawnCap: number;
  rewardCoins: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  level: number;
  biomeNameHi: string;
  blueCount: number;
  peakBlueCount: number;
  redRemaining: number;
  baseHp: number;
  baseMaxHp: number;
  progress: number; // 0..1 from start to base
  coins: number;
  levelCoinsEarned: number;
  enemiesDefeated: number;
  gateMultiplierHits: number;
  muted: boolean;
  hasDragged: boolean;
  damageFlash: number; // 0..1 for subtle base-hit feedback
  lastGateText: string;
  lastGateSeq: number;
}

export const SKINS: SkinDefinition[] = [
  {
    id: 'royal',
    nameHi: 'रॉयल नीला',
    cost: 0,
    bodyHex: 0x1d6ef5,
    headHex: 0x3b8eff,
    visorHex: 0xe0f2fe,
    crestHex: 0x0ea5e9,
    metalness: 0.25,
    roughness: 0.42,
    swatchPrimary: '#1d6ef5',
    swatchAccent: '#38bdf8',
  },
  {
    id: 'frost',
    nameHi: 'आइस योद्धा',
    cost: 120,
    bodyHex: 0x0891b2,
    headHex: 0x67e8f9,
    visorHex: 0xffffff,
    crestHex: 0xcffafe,
    metalness: 0.45,
    roughness: 0.22,
    swatchPrimary: '#0891b2',
    swatchAccent: '#a5f3fc',
  },
  {
    id: 'emerald',
    nameHi: 'जंगल रेंजर',
    cost: 220,
    bodyHex: 0x059669,
    headHex: 0x34d399,
    visorHex: 0xfef08a,
    crestHex: 0xd97706,
    metalness: 0.3,
    roughness: 0.38,
    swatchPrimary: '#059669',
    swatchAccent: '#fbbf24',
  },
  {
    id: 'titanium',
    nameHi: 'स्टील टाइटन',
    cost: 360,
    bodyHex: 0x475569,
    headHex: 0x94a3b8,
    visorHex: 0x38bdf8,
    crestHex: 0x2563eb,
    metalness: 0.85,
    roughness: 0.2,
    swatchPrimary: '#64748b',
    swatchAccent: '#38bdf8',
  },
  {
    id: 'gold',
    nameHi: 'गोल्डन नाइट',
    cost: 520,
    bodyHex: 0xd97706,
    headHex: 0xfbbf24,
    visorHex: 0x0f172a,
    crestHex: 0x2563eb,
    metalness: 0.88,
    roughness: 0.18,
    swatchPrimary: '#f59e0b',
    swatchAccent: '#1d4ed8',
  },
  {
    id: 'solar',
    nameHi: 'सोलर हीरो',
    cost: 750,
    bodyHex: 0x2563eb,
    headHex: 0xf59e0b,
    visorHex: 0xfef9c3,
    crestHex: 0xfb923c,
    metalness: 0.65,
    roughness: 0.25,
    swatchPrimary: '#2563eb',
    swatchAccent: '#fb923c',
  },
];

export const UPGRADES: UpgradeDefinition[] = [
  {
    key: 'startCrowd',
    nameHi: 'शुरुआती भीड़',
    descHi: 'हर लेवल की शुरुआत ज़्यादा नीले योद्धाओं से',
    maxLevel: 8,
    baseCost: 50,
    costStep: 55,
  },
  {
    key: 'moveSpeed',
    nameHi: 'दौड़ की गति',
    descHi: 'भीड़ तेज़ी से दौड़े और हमला करे',
    maxLevel: 8,
    baseCost: 60,
    costStep: 65,
  },
  {
    key: 'attackPower',
    nameHi: 'हमले की ताकत',
    descHi: 'दुश्मनों और बेस को ज़्यादा नुकसान',
    maxLevel: 8,
    baseCost: 70,
    costStep: 75,
  },
  {
    key: 'coinBonus',
    nameHi: 'कॉइन बोनस',
    descHi: 'हर जीत पर ज़्यादा सोने के सिक्के',
    maxLevel: 8,
    baseCost: 65,
    costStep: 70,
  },
];

export const BIOMES: BiomePalette[] = [
  {
    nameHi: 'नीली घाटी',
    skyTop: '#2b7de9',
    skyHorizon: '#b9e2ff',
    fogHex: 0xb9e2ff,
    groundHex: 0x6ba65c,
    hillHex: 0x548b47,
    treeHex: 0x2f6b36,
    waterHex: 0x2482c9,
    roadBase: '#e4ddd0',
    roadLine: '#cbc0ad',
    parapetHex: 0xc8bfb0,
    sunHex: 0xfff3d6,
    sunIntensity: 2.35,
    hemiSky: 0x99d1ff,
    hemiGround: 0x6d5a3b,
  },
  {
    nameHi: 'सुनहरा रेगिस्तान',
    skyTop: '#3e84c9',
    skyHorizon: '#f8dcb3',
    fogHex: 0xf4d7ae,
    groundHex: 0xd9b37c,
    hillHex: 0xc2935c,
    treeHex: 0x5a7f3a,
    waterHex: 0x2898a8,
    roadBase: '#efe5d2',
    roadLine: '#d5c1a0',
    parapetHex: 0xd4b386,
    sunHex: 0xffe4b3,
    sunIntensity: 2.5,
    hemiSky: 0xcce2ff,
    hemiGround: 0x9c7244,
  },
  {
    nameHi: 'सूर्यास्त किला',
    skyTop: '#4e569c',
    skyHorizon: '#ffbb94',
    fogHex: 0xf7b996,
    groundHex: 0x6e8554,
    hillHex: 0x586b45,
    treeHex: 0x2f4d36,
    waterHex: 0x3b6f9c,
    roadBase: '#dcd3cc',
    roadLine: '#bfb2a8',
    parapetHex: 0xb3a39a,
    sunHex: 0xffc690,
    sunIntensity: 2.4,
    hemiSky: 0xf7b698,
    hemiGround: 0x4b435c,
  },
  {
    nameHi: 'बर्फीला दर्रा',
    skyTop: '#3874b8',
    skyHorizon: '#dceeff',
    fogHex: 0xdceeff,
    groundHex: 0xdce7f2,
    hillHex: 0xb9cce0,
    treeHex: 0x346166,
    waterHex: 0x2b6fa8,
    roadBase: '#eef2f6',
    roadLine: '#cad5e2',
    parapetHex: 0xb9c6d4,
    sunHex: 0xfff8eb,
    sunIntensity: 2.25,
    hemiSky: 0xd4ecff,
    hemiGround: 0x6e8094,
  },
];

export function getUpgradeCost(def: UpgradeDefinition, currentLevel: number): number {
  return def.baseCost + currentLevel * def.costStep;
}

export function getSkinById(id: SkinId): SkinDefinition {
  return SKINS.find((s) => s.id === id) ?? SKINS[0];
}
