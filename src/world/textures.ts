import * as THREE from 'three';

// Texturas dibujadas con código (sin descargar imágenes).

function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Muro de piedras redondeadas en tonos gris azulado. */
export function stoneTexture(base = [168, 182, 200], seed = 7): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const r = rand(seed);
  g.fillStyle = `rgb(${base.map((v) => v - 40).join(',')})`;
  g.fillRect(0, 0, 256, 256);
  const rows = 8, h = 256 / rows;
  for (let y = 0; y < rows; y++) {
    const off = y % 2 ? 0.5 : 0;
    const cols = 4;
    for (let x = -1; x < cols + 1; x++) {
      const w = 256 / cols;
      const px = (x + off) * w, py = y * h;
      const v = (r() - 0.5) * 22;
      g.fillStyle = `rgb(${base.map((b) => Math.round(b + v)).join(',')})`;
      g.beginPath();
      g.roundRect(px + 3, py + 3, w - 6, h - 6, 7);
      g.fill();
      // luz arriba, sombra abajo
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(px + 6, py + 4, w - 12, 3);
      g.fillStyle = 'rgba(0,0,0,0.10)';
      g.fillRect(px + 6, py + h - 7, w - 12, 3);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Pasto con manchas suaves. */
export function grassTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const r = rand(3);
  g.fillStyle = '#7fbf55';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const x = r() * 256, y = r() * 256;
    const l = 40 + r() * 22;
    g.fillStyle = `hsla(${92 + r() * 20}, 48%, ${l}%, 0.55)`;
    g.fillRect(x, y, 2, 5 + r() * 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Piso de piedras del patio (adoquines claros). */
export function cobbleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const r = rand(11);
  g.fillStyle = '#b9a98a';
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const v = (r() - 0.5) * 26;
    g.fillStyle = `rgb(${226 + v},${212 + v},${180 + v})`;
    g.beginPath();
    g.ellipse(x * 32 + 16 + (y % 2) * 8, y * 32 + 16, 13 + r() * 2, 12 + r() * 2, r(), 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
