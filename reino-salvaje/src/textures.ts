import * as THREE from 'three';

// Texturas dibujadas en el momento (sin descargar imágenes).

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}

/** Pared de casa medieval: yeso claro con vigas de madera oscura. */
export function timberTexture() {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#e6d6b4'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${120 + Math.random() * 60},${100 + Math.random() * 50},70,${Math.random() * 0.08})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 8, 2 + Math.random() * 6);
    }
    g.fillStyle = '#4a2f1c';
    g.fillRect(0, 0, 256, 16); g.fillRect(0, 240, 256, 16); g.fillRect(0, 120, 256, 12);
    g.fillRect(0, 0, 14, 256); g.fillRect(242, 0, 14, 256); g.fillRect(121, 0, 14, 256);
    g.save(); g.lineWidth = 11; g.strokeStyle = '#4a2f1c';
    g.beginPath(); g.moveTo(14, 16); g.lineTo(121, 120); g.moveTo(242, 16); g.lineTo(135, 120); g.stroke();
    g.restore();
  });
}

export function roofTexture() {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#7a3b26'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16) {
      for (let x = (y / 16) % 2 ? -12 : 0; x < 256; x += 24) {
        const s = 90 + Math.random() * 50;
        g.fillStyle = `rgb(${s + 40},${s * 0.45},${s * 0.3})`;
        g.beginPath(); g.ellipse(x + 12, y + 10, 12, 9, 0, 0, Math.PI); g.fill();
        g.strokeStyle = 'rgba(40,15,8,0.5)'; g.stroke();
      }
    }
  }, true);
}

export function awningTexture() {
  return canvasTex(128, 64, (g) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f3e6c8' : '#b3322a'; g.fillRect(i * 16, 0, 16, 64); }
  });
}

export function stoneTexture() {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#8b877c'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      for (let x = (y / 32) % 2 ? -24 : 0; x < 256; x += 48) {
        const s = 110 + Math.random() * 40;
        g.fillStyle = `rgb(${s},${s - 4},${s - 14})`;
        g.fillRect(x + 2, y + 2, 44, 28);
        g.fillStyle = `rgba(70,110,50,${Math.random() * 0.35})`;
        g.fillRect(x + 2, y + 20, 44, 10);
      }
    }
  }, true);
}

export function webTexture() {
  return canvasTex(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(240,240,240,0.85)'; g.lineWidth = 1.4;
    const cx = 128, cy = 128, n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 128, cy + Math.sin(a) * 128); g.stroke();
    }
    for (let r = 12; r < 126; r += 11) {
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const rr = r + Math.sin(i * 3.1) * 2;
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
  });
}

/** Punto brillante suave (luciérnagas, chispas). */
export function glowTexture() {
  return canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.6)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
}

export function barkTexture() {
  return canvasTex(64, 256, (g) => {
    g.fillStyle = '#5a3b22'; g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(30,18,8,${0.3 + Math.random() * 0.4})`;
      g.lineWidth = 1 + Math.random() * 3;
      const x = Math.random() * 64;
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, 80, x - 6, 170, x + 3, 256); g.stroke();
    }
  }, true);
}

/** Detalle del suelo (gris claro con briznas y piedritas). Se multiplica por el color del terreno. */
export function groundDetailTexture() {
  return canvasTex(512, 512, (g) => {
    g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const v = 175 + Math.random() * 80;
      g.strokeStyle = `rgba(${v},${v},${v},${0.2 + Math.random() * 0.25})`;
      g.lineWidth = 1 + Math.random() * 1.5;
      const x = Math.random() * 512, y = Math.random() * 512, a = -Math.PI / 2 + (Math.random() - 0.5) * 1.2, l = 3 + Math.random() * 9;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    for (let i = 0; i < 500; i++) {
      const v = 120 + Math.random() * 120;
      g.fillStyle = `rgba(${v},${v - 5},${v - 12},0.5)`;
      g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 3, 1 + Math.random() * 2, Math.random() * 3, 0, 7); g.fill();
    }
  }, true);
}

/** Mapa de relieve a partir de ruido (da volumen a suelos, piedra y madera). */
export function noiseNormalTexture(size = 256, scale = 1.5) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const hgt = new Float32Array(size * size);
  for (let i = 0; i < hgt.length; i++) hgt[i] = Math.random();
  // suavizar un poco
  for (let pass = 0; pass < 2; pass++) {
    const cp = hgt.slice();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += cp[((y + dy + size) % size) * size + ((x + dx + size) % size)];
      hgt[y * size + x] = s / 9;
    }
  }
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const hl = hgt[y * size + ((x - 1 + size) % size)], hr = hgt[y * size + ((x + 1) % size)];
    const hu = hgt[((y - 1 + size) % size) * size + x], hd = hgt[((y + 1) % size) * size + x];
    let nx = (hl - hr) * scale * 4, ny = (hu - hd) * scale * 4;
    const nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l;
    const k = (y * size + x) * 4;
    img.data[k] = (nx * 0.5 + 0.5) * 255; img.data[k + 1] = (ny * 0.5 + 0.5) * 255; img.data[k + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Ruido para el pelaje (cada píxel = un pelo con altura distinta). */
export function furNoiseTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = Math.pow(Math.random(), 0.7) * 255;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

/** Tela con trama (ropa). Clara, para multiplicar por el color. */
export function clothTexture() {
  return canvasTex(128, 128, (g) => {
    g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 2) { g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.04})`; g.fillRect(0, y, 128, 1); }
    for (let x = 0; x < 128; x += 2) { g.fillStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.05})`; g.fillRect(x, 0, 1, 128); }
  }, true);
}

/** Cuero con arrugas. */
export function leatherTexture() {
  return canvasTex(128, 128, (g) => {
    g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 300; i++) {
      g.strokeStyle = `rgba(60,60,60,${Math.random() * 0.25})`; g.lineWidth = 0.6 + Math.random();
      const x = Math.random() * 128, y = Math.random() * 128;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.random() * 8 - 4, y + Math.random() * 8 - 4, x + Math.random() * 14 - 7, y + Math.random() * 14 - 7); g.stroke();
    }
  }, true);
}

/** Tablones de madera (puertas, contraventanas). */
export function plankTexture() {
  return canvasTex(128, 256, (g) => {
    g.fillStyle = '#7a5232'; g.fillRect(0, 0, 128, 256);
    for (let x = 0; x < 128; x += 32) {
      const s = 0.85 + Math.random() * 0.3;
      g.fillStyle = `rgb(${110 * s},${74 * s},${44 * s})`; g.fillRect(x + 1, 0, 30, 256);
      for (let i = 0; i < 25; i++) { g.strokeStyle = `rgba(40,22,10,${0.2 + Math.random() * 0.3})`; g.beginPath(); const xx = x + 3 + Math.random() * 26; g.moveTo(xx, 0); g.bezierCurveTo(xx + 3, 80, xx - 3, 170, xx, 256); g.stroke(); }
      g.fillStyle = '#2a180a'; g.fillRect(x, 0, 2, 256);
    }
    g.fillStyle = '#3a2a1a'; g.fillRect(0, 40, 128, 10); g.fillRect(0, 200, 128, 10);
  });
}
