import * as THREE from 'three';
import { BiomePalette } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createRoadTexture(biome: BiomePalette, maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  // Base warm stone
  ctx.fillStyle = biome.roadBase;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle paver variation grid
  const rows = 8;
  const cols = 4;
  const cellW = 512 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cellW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * cellW + offset;
      const y = r * cellH;
      const shade = ((r * 7 + c * 13) & 7) - 3;
      ctx.fillStyle = shade >= 0 ? `rgba(255,255,255,${0.03 * shade})` : `rgba(30,25,20,${-0.025 * shade})`;
      ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);

      ctx.strokeStyle = biome.roadLine;
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, cellW, cellH);
    }
  }

  // Subtle micro grain
  for (let i = 0; i < 650; i++) {
    const gx = (i * 97) % 512;
    const gy = (i * 193) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(gx, gy, 3, 3);
  }

  // Subtle lane guides (3 soft stripes)
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let y = 16; y < 512; y += 64) {
    ctx.fillRect(168, y, 8, 32);
    ctx.fillRect(336, y, 8, 32);
  }

  // Bold stone curb trim on left & right edges
  ctx.fillStyle = 'rgba(37, 99, 235, 0.22)';
  ctx.fillRect(0, 0, 14, 512);
  ctx.fillRect(498, 0, 14, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 9);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createStoneWallTexture(baseHex: string, mortarHex: string, maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, 256, 256);

  const rows = 6;
  const cols = 4;
  const bh = 256 / rows;
  const bw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const ox = r % 2 === 0 ? 0 : bw * 0.5;
    for (let c = -1; c <= cols; c++) {
      ctx.fillStyle = baseHex;
      ctx.fillRect(c * bw + ox + 3, r * bh + 3, bw - 6, bh - 6);
      const t = ((r * 11 + c * 5) % 5) * 0.03;
      ctx.fillStyle = (r + c) % 2 === 0 ? `rgba(255,255,255,${t})` : `rgba(0,0,0,${t})`;
      ctx.fillRect(c * bw + ox + 3, r * bh + 3, bw - 6, bh - 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createGrassBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = (i * 53) % 256;
    const y = (i * 117) % 256;
    const v = 100 + ((i * 29) % 70);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 5, 5);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createGatePanelTexture(
  label: string,
  op: 'mul' | 'add' | 'sub' | 'div',
  value: number,
  maxAniso: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 320);

  const isPositive = op === 'mul' || op === 'add';
  const isSuper = op === 'mul' && value >= 5;
  const isTriple = op === 'mul' && value === 3;

  // Gradient translucent glass backing
  const grad = ctx.createLinearGradient(0, 0, 0, 320);
  if (!isPositive) {
    grad.addColorStop(0, 'rgba(239, 68, 68, 0.88)');
    grad.addColorStop(0.55, 'rgba(185, 28, 28, 0.72)');
    grad.addColorStop(1, 'rgba(127, 29, 29, 0.56)');
  } else if (isSuper) {
    grad.addColorStop(0, 'rgba(250, 204, 21, 0.92)');
    grad.addColorStop(0.5, 'rgba(14, 165, 233, 0.82)');
    grad.addColorStop(1, 'rgba(29, 78, 216, 0.65)');
  } else if (isTriple) {
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.9)');
    grad.addColorStop(0.55, 'rgba(37, 99, 235, 0.78)');
    grad.addColorStop(1, 'rgba(29, 78, 216, 0.58)');
  } else {
    grad.addColorStop(0, 'rgba(52, 211, 153, 0.88)');
    grad.addColorStop(0.55, 'rgba(14, 165, 233, 0.74)');
    grad.addColorStop(1, 'rgba(2, 132, 199, 0.54)');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 320);

  // Diagonal glass highlight sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.moveTo(40, 0);
  ctx.lineTo(175, 0);
  ctx.lineTo(95, 320);
  ctx.lineTo(0, 320);
  ctx.closePath();
  ctx.fill();

  // Horizontal subtle energy scanlines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  for (let y = 24; y < 320; y += 36) {
    ctx.fillRect(0, y, 512, 4);
  }

  // Glowing inner border frame
  ctx.strokeStyle = isSuper ? 'rgba(254, 240, 138, 0.95)' : isPositive ? 'rgba(224, 242, 254, 0.92)' : 'rgba(254, 202, 202, 0.92)';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 492, 300);

  // Crisp bold multiplier numeral with drop shadow
  ctx.font = '800 162px "Baloo 2", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
  ctx.fillText(label, 256, 174);

  ctx.lineWidth = 18;
  ctx.strokeStyle = isSuper ? '#78350f' : isPositive ? '#0f2d5c' : '#450a0a';
  ctx.lineJoin = 'round';
  ctx.strokeText(label, 256, 162);

  ctx.fillStyle = isSuper ? '#fef08a' : '#ffffff';
  ctx.fillText(label, 256, 162);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createFlowArrowTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);

  // 2 bright forward chevrons
  for (const cy of [68, 196]) {
    ctx.beginPath();
    ctx.moveTo(16, cy + 44);
    ctx.lineTo(64, cy - 36);
    ctx.lineTo(112, cy + 44);
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.95)';
    ctx.stroke();

    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.55)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.24)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function createSkyGradientTexture(biome: BiomePalette): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(32, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, biome.skyTop);
  grad.addColorStop(0.56, biome.skyHorizon);
  grad.addColorStop(1, biome.skyHorizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWaterTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#2582c8';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 48; i++) {
    const x = (i * 59) % 256;
    const y = (i * 83) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(12,74,110,0.18)';
    ctx.fillRect(x, y, 42 + (i % 3) * 16, 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}
