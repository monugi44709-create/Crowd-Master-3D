import { BIOMES, GateSpec, LevelConfig, ObstacleSpec, EnemyWaveSpec } from './types';

// Deterministic pseudo-random helper so every level number feels crafted & repeatable
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateLevel(level: number): LevelConfig {
  const rng = mulberry32(level * 1337 + 91);
  const bridgeWidth = 14.4;
  const length = Math.min(130, 88 + (level - 1) * 6);
  const biomeIndex = (level - 1) % BIOMES.length;

  const gates: GateSpec[] = [];
  const obstacles: ObstacleSpec[] = [];
  const waves: EnemyWaveSpec[] = [];

  if (level === 1) {
    // Crafted welcoming Level 1 showcasing ×2, ×3, and ×5 gates clearly
    gates.push(
      { id: 'g1_l', z: -18, x: -3.4, width: 5.8, op: 'mul', value: 2 },
      { id: 'g1_r', z: -18, x: 3.4, width: 5.8, op: 'mul', value: 3 },
      { id: 'g2_l', z: -40, x: -3.4, width: 5.8, op: 'add', value: 6 },
      { id: 'g2_r', z: -40, x: 3.4, width: 5.8, op: 'mul', value: 2 },
      { id: 'g3_c', z: -62, x: 0, width: 5.4, op: 'mul', value: 5, movable: true, moveRange: 3.8, moveSpeed: 1.05, movePhase: 0 },
    );

    waves.push(
      { z: -29, x: -2.2, count: 6, spreadX: 2.8, spreadZ: 1.8 },
      { z: -51, x: 1.6, count: 14, spreadX: 3.6, spreadZ: 2.2 },
      { z: -74, x: 0, count: 22, spreadX: 4.5, spreadZ: 2.4 },
    );

    return {
      level,
      length,
      bridgeWidth,
      biomeIndex,
      gates,
      obstacles,
      waves,
      baseHp: 45,
      baseSpawnRate: 1.0,
      baseSpawnCap: 10,
      rewardCoins: 80,
    };
  }

  // Procedural progressive levels (Level 2+)
  const gateRows = Math.min(5, 3 + Math.floor((level - 1) / 2));
  const usableStart = 18;
  const usableEnd = length - 20;
  const stepZ = (usableEnd - usableStart) / gateRows;

  for (let i = 0; i < gateRows; i++) {
    const z = -(usableStart + i * stepZ);
    const roll = rng();

    if (i === gateRows - 1) {
      // Finale row always features a dramatic ×5 or ×3 high-reward gate!
      const isMoving = level >= 2;
      if (roll < 0.55) {
        gates.push({
          id: `g${i}_c`,
          z,
          x: 0,
          width: 5.0,
          op: 'mul',
          value: 5,
          movable: isMoving,
          moveRange: 4.0,
          moveSpeed: 1.15 + Math.min(0.8, level * 0.08),
          movePhase: rng() * Math.PI * 2,
        });
      } else {
        gates.push(
          { id: `g${i}_l`, z, x: -3.5, width: 5.6, op: 'mul', value: 3 },
          { id: `g${i}_r`, z, x: 3.5, width: 5.6, op: 'mul', value: 5 },
        );
      }
    } else if (roll < 0.34) {
      // Classic ×2 vs ×3 choice
      const flip = rng() < 0.5;
      gates.push(
        { id: `g${i}_l`, z, x: -3.5, width: 5.6, op: 'mul', value: flip ? 2 : 3 },
        { id: `g${i}_r`, z, x: 3.5, width: 5.6, op: 'mul', value: flip ? 3 : 2 },
      );
    } else if (roll < 0.62 && level >= 2) {
      // Risk/Reward: Good multiplier vs Red penalty gate!
      const goodVal = rng() < 0.38 ? 5 : rng() < 0.72 ? 3 : 2;
      const badOp: 'sub' | 'div' = rng() < 0.55 ? 'sub' : 'div';
      const badVal = badOp === 'div' ? 2 : 4 + Math.min(10, level);
      const goodLeft = rng() < 0.5;
      gates.push(
        { id: `g${i}_l`, z, x: -3.5, width: 5.6, op: goodLeft ? 'mul' : badOp, value: goodLeft ? goodVal : badVal },
        { id: `g${i}_r`, z, x: 3.5, width: 5.6, op: goodLeft ? badOp : 'mul', value: goodLeft ? badVal : goodVal },
      );
    } else if (roll < 0.85) {
      // Single oscillating bonus gate (×3 or ×5)
      const val = rng() < 0.45 ? 5 : 3;
      gates.push({
        id: `g${i}_m`,
        z,
        x: 0,
        width: 5.2,
        op: 'mul',
        value: val,
        movable: true,
        moveRange: 3.9,
        moveSpeed: 1.0 + Math.min(1.0, level * 0.09),
        movePhase: rng() * Math.PI * 2,
      });
    } else {
      // Additive + Multiplier pair
      const flip = rng() < 0.5;
      const addVal = 5 + Math.floor(level * 1.5);
      gates.push(
        { id: `g${i}_l`, z, x: -3.5, width: 5.6, op: flip ? 'add' : 'mul', value: flip ? addVal : 2 },
        { id: `g${i}_r`, z, x: 3.5, width: 5.6, op: flip ? 'mul' : 'add', value: flip ? 2 : addVal },
      );
    }

    // Add stone divider pillars on selected rows for lane clarity (level 2+)
    if (level >= 2 && i > 0 && i < gateRows - 1 && rng() < 0.55) {
      obstacles.push({
        x: (rng() - 0.5) * 4.5,
        z: z - stepZ * 0.46,
        width: 1.6,
        depth: 1.4,
        height: 2.3,
      });
    }

    // Red enemy wave between gate rows
    const wz = z - stepZ * 0.52;
    const baseEnemy = Math.round(7 + i * 7 + level * 3.8);
    const laneOffset = (rng() - 0.5) * 4.6;
    waves.push({
      z: wz,
      x: laneOffset,
      count: Math.min(48, baseEnemy),
      spreadX: 3.8,
      spreadZ: 2.4,
      brute: level >= 2 && i === gateRows - 2,
      bruteHp: 8 + level * 3,
    });
  }

  // Strong red guard right in front of the Enemy Base
  waves.push({
    z: -(length - 11.5),
    x: 0,
    count: Math.min(60, 18 + level * 5),
    spreadX: 4.8,
    spreadZ: 2.6,
    brute: level >= 3,
    bruteHp: 12 + level * 4,
  });

  const baseHp = Math.round(45 + (level - 1) * 34 + Math.pow(level - 1, 1.35) * 6);
  const rewardCoins = Math.round(75 + (level - 1) * 25);

  return {
    level,
    length,
    bridgeWidth,
    biomeIndex,
    gates,
    obstacles,
    waves,
    baseHp,
    baseSpawnRate: Math.min(3.5, 1.1 + level * 0.2),
    baseSpawnCap: Math.min(28, 10 + level * 2),
    rewardCoins,
  };
}
