import { SaveData, SkinId, SKINS, UpgradeKey } from './types';

const STORAGE_KEY = 'bheed_yudh_3d_save_v1';

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    coins: 0,
    level: 1,
    bestCrowd: 0,
    totalEnemiesDefeated: 0,
    selectedSkin: 'royal',
    unlockedSkins: ['royal'],
    upgrades: {
      startCrowd: 0,
      moveSpeed: 0,
      attackPower: 0,
      coinBonus: 0,
    },
    muted: false,
  };
}

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const defaults = createDefaultSave();

    const validSkinIds = new Set<SkinId>(SKINS.map((s) => s.id));
    const unlocked: SkinId[] = Array.isArray(parsed.unlockedSkins)
      ? parsed.unlockedSkins.filter((id): id is SkinId => validSkinIds.has(id as SkinId))
      : ['royal'];
    if (!unlocked.includes('royal')) unlocked.unshift('royal');

    const selected: SkinId =
      parsed.selectedSkin && unlocked.includes(parsed.selectedSkin)
        ? parsed.selectedSkin
        : 'royal';

    const clampUp = (val: unknown) =>
      typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(8, Math.floor(val))) : 0;

    return {
      version: 1,
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : defaults.coins,
      level: typeof parsed.level === 'number' && Number.isFinite(parsed.level) ? Math.max(1, Math.floor(parsed.level)) : 1,
      bestCrowd: typeof parsed.bestCrowd === 'number' && Number.isFinite(parsed.bestCrowd) ? Math.max(0, Math.floor(parsed.bestCrowd)) : 0,
      totalEnemiesDefeated: typeof parsed.totalEnemiesDefeated === 'number' && Number.isFinite(parsed.totalEnemiesDefeated) ? Math.max(0, Math.floor(parsed.totalEnemiesDefeated)) : 0,
      selectedSkin: selected,
      unlockedSkins: Array.from(new Set(unlocked)),
      upgrades: {
        startCrowd: clampUp(parsed.upgrades?.startCrowd),
        moveSpeed: clampUp(parsed.upgrades?.moveSpeed),
        attackPower: clampUp(parsed.upgrades?.attackPower),
        coinBonus: clampUp(parsed.upgrades?.coinBonus),
      },
      muted: Boolean(parsed.muted),
    };
  } catch {
    return createDefaultSave();
  }
}

export function saveSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function computeUpgradeEffects(upgrades: Record<UpgradeKey, number>) {
  return {
    startCount: 6 + upgrades.startCrowd * 2,
    speedMultiplier: 1 + upgrades.moveSpeed * 0.08,
    damageMultiplier: 1 + upgrades.attackPower * 0.18,
    coinMultiplier: 1 + upgrades.coinBonus * 0.18,
  };
}
