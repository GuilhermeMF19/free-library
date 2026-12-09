import * as THREE from 'three';

type FinishTone = {
  base: string;
  grain: string;
  roughness: number;
  metalness: number;
  clearcoat?: number;
};

export const WOOD_FINISHES: Record<string, FinishTone> = {
  walnut: {
    base: '#5a3a26',
    grain: '#382113',
    roughness: 0.52,
    metalness: 0.04,
    clearcoat: 0.18,
  },
  oak: {
    base: '#b38b5d',
    grain: '#8a643c',
    roughness: 0.58,
    metalness: 0.03,
    clearcoat: 0.12,
  },
  amber_wood: {
    base: '#8c5327',
    grain: '#593012',
    roughness: 0.46,
    metalness: 0.05,
    clearcoat: 0.25,
  },
  ebony: {
    base: '#241e1b',
    grain: '#14100e',
    roughness: 0.48,
    metalness: 0.06,
    clearcoat: 0.22,
  },
  matte_black: {
    base: '#1e2024',
    grain: '#141518',
    roughness: 0.72,
    metalness: 0.22,
  },
};

export const METAL_FINISHES: Record<string, { color: string; roughness: number; metalness: number }> = {
  brass: { color: '#c49d4e', roughness: 0.28, metalness: 0.88 },
  matte_black: { color: '#222428', roughness: 0.62, metalness: 0.45 },
  bronze: { color: '#7a593a', roughness: 0.36, metalness: 0.82 },
  steel: { color: '#6b7078', roughness: 0.4, metalness: 0.78 },
};

export const UPHOLSTERY_FINISHES: Record<
  string,
  { color: string; roughness: number; sheen: number; sheenRoughness: number; bumpScale: number }
> = {
  cognac_leather: {
    color: '#8a4622',
    roughness: 0.46,
    sheen: 0.25,
    sheenRoughness: 0.5,
    bumpScale: 0.008,
  },
  olive_velvet: {
    color: '#4c593e',
    roughness: 0.86,
    sheen: 0.75,
    sheenRoughness: 0.55,
    bumpScale: 0.012,
  },
  charcoal_linen: {
    color: '#3c3f45',
    roughness: 0.9,
    sheen: 0.35,
    sheenRoughness: 0.75,
    bumpScale: 0.014,
  },
};

export const POT_FINISHES: Record<string, { color: string; roughness: number }> = {
  terracotta: { color: '#a85a3a', roughness: 0.84 },
  ceramic_cream: { color: '#e5ddd0', roughness: 0.32 },
  dark_stone: { color: '#333638', roughness: 0.88 },
};

export const RUG_FINISHES: Record<string, { primary: string; secondary: string; accent: string }> = {
  burgundy: { primary: '#662426', secondary: '#8c3b36', accent: '#c9a66b' },
  oatmeal: { primary: '#cfc5b4', secondary: '#b3a692', accent: '#786b59' },
  charcoal: { primary: '#33363b', secondary: '#4a4e54', accent: '#8e8a80' },
};

const textureCache = new Map<string, THREE.CanvasTexture>();

function createCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function seededNoise(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function getWoodTextures(
  key: string,
  baseColor: string,
  grainColor: string,
  planks = false,
): { map: THREE.CanvasTexture | null; bumpMap: THREE.CanvasTexture | null } {
  const cacheKey = `wood:${key}:${baseColor}:${grainColor}:${planks ? 'planks' : 'solid'}`;
  const cachedMap = textureCache.get(`${cacheKey}:map`) ?? null;
  const cachedBump = textureCache.get(`${cacheKey}:bump`) ?? null;
  if (cachedMap && cachedBump) {
    return { map: cachedMap, bumpMap: cachedBump };
  }

  const canvas = createCanvas(256, 256);
  const bumpCanvas = createCanvas(256, 256);
  if (!canvas || !bumpCanvas) return { map: null, bumpMap: null };

  const ctx = canvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  if (!ctx || !bCtx) return { map: null, bumpMap: null };

  const rand = seededNoise(42);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);

  // Subtle wood grain fibers
  for (let i = 0; i < 160; i++) {
    const y = rand() * 256;
    const thickness = 0.6 + rand() * 1.8;
    const alpha = 0.08 + rand() * 0.16;
    ctx.strokeStyle = grainColor;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const wave = (rand() - 0.5) * 8;
    ctx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    ctx.stroke();

    bCtx.strokeStyle = rand() > 0.5 ? '#666666' : '#9a9a9a';
    bCtx.globalAlpha = alpha * 1.4;
    bCtx.lineWidth = thickness;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    bCtx.stroke();
  }
  ctx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  if (planks) {
    const plankCount = 6;
    const plankH = 256 / plankCount;
    ctx.strokeStyle = '#1b110b';
    ctx.lineWidth = 2;
    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 2.5;
    for (let p = 0; p < plankCount; p++) {
      const y = p * plankH;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();

      bCtx.globalAlpha = 0.8;
      bCtx.beginPath();
      bCtx.moveTo(0, y);
      bCtx.lineTo(256, y);
      bCtx.stroke();

      // Staggered vertical plank seams
      const seamX = ((p * 97 + 43) % 220) + 18;
      ctx.beginPath();
      ctx.moveTo(seamX, y);
      ctx.lineTo(seamX, y + plankH);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(seamX, y);
      bCtx.lineTo(seamX, y + plankH);
      bCtx.stroke();
    }
    ctx.globalAlpha = 1;
    bCtx.globalAlpha = 1;
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  if (planks) map.repeat.set(3, 3);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  if (planks) bumpMap.repeat.set(3, 3);

  textureCache.set(`${cacheKey}:map`, map);
  textureCache.set(`${cacheKey}:bump`, bumpMap);
  return { map, bumpMap };
}

export function getPlasterTextures(
  key: string,
  wallColor: string,
): { map: THREE.CanvasTexture | null; bumpMap: THREE.CanvasTexture | null } {
  const cacheKey = `plaster:${key}:${wallColor}`;
  const cachedMap = textureCache.get(`${cacheKey}:map`) ?? null;
  const cachedBump = textureCache.get(`${cacheKey}:bump`) ?? null;
  if (cachedMap && cachedBump) {
    return { map: cachedMap, bumpMap: cachedBump };
  }

  const canvas = createCanvas(256, 256);
  const bumpCanvas = createCanvas(256, 256);
  if (!canvas || !bumpCanvas) return { map: null, bumpMap: null };

  const ctx = canvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  if (!ctx || !bCtx) return { map: null, bumpMap: null };

  const rand = seededNoise(108);
  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);

  // Fine mineral plaster speckles
  for (let i = 0; i < 1400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 0.8 + rand() * 2.5;
    ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000';
    ctx.globalAlpha = 0.025;
    ctx.fillRect(x, y, r, r);

    bCtx.fillStyle = rand() > 0.5 ? '#969696' : '#6a6a6a';
    bCtx.globalAlpha = 0.16;
    bCtx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  textureCache.set(`${cacheKey}:map`, map);
  textureCache.set(`${cacheKey}:bump`, bumpMap);
  return { map, bumpMap };
}

export function getRugTexture(
  style: string,
  finish: string,
): THREE.CanvasTexture | null {
  const cacheKey = `rug:${style}:${finish}`;
  const cached = textureCache.get(cacheKey);
  if (cached) return cached;

  const palette = RUG_FINISHES[finish] ?? RUG_FINISHES.burgundy;
  const canvas = createCanvas(256, 256);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = palette.primary;
  ctx.fillRect(0, 0, 256, 256);

  if (style === 'herringbone_wool') {
    ctx.strokeStyle = palette.secondary;
    ctx.lineWidth = 3;
    for (let y = -16; y < 272; y += 14) {
      for (let x = 0; x < 256; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 12, y + 10);
        ctx.lineTo(x + 24, y);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 236, 236);
  } else {
    // Persian woven medallion & border
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, 228, 228);

    ctx.strokeStyle = palette.secondary;
    ctx.lineWidth = 14;
    ctx.strokeRect(28, 28, 200, 200);

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 42, 172, 172);

    ctx.fillStyle = palette.secondary;
    ctx.beginPath();
    ctx.ellipse(128, 128, 48, 36, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(128, 128, 34, 24, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Woven thread noise
  const rand = seededNoise(77);
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000';
    ctx.globalAlpha = 0.04;
    ctx.fillRect(rand() * 256, rand() * 256, 2, 1);
  }
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(cacheKey, texture);
  return texture;
}

export function getFabricBumpTexture(): THREE.CanvasTexture | null {
  const cacheKey = 'fabric:bump';
  const cached = textureCache.get(cacheKey);
  if (cached) return cached;

  const canvas = createCanvas(128, 128);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      ctx.fillStyle = (x + y) % 4 === 0 ? '#9c9c9c' : '#686868';
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  textureCache.set(cacheKey, texture);
  return texture;
}
