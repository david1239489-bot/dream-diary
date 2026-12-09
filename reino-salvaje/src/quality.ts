// Calidad gráfica elegida por el jugador (se guarda en el navegador).
// baja = teléfonos y equipos modestos · normal = computadora · ultra = imagen en 4K.

export type Quality = 'baja' | 'normal' | 'ultra';
const KEY = 'reino-salvaje-calidad';
const isMobile = 'ontouchstart' in window || matchMedia('(pointer: coarse)').matches;

function read(): Quality {
  const v = localStorage.getItem(KEY);
  if (v === 'baja' || v === 'normal' || v === 'ultra') return v;
  return isMobile ? 'baja' : 'normal';
}

export const QUALITY: Quality = read();
export function setQuality(q: Quality) { localStorage.setItem(KEY, q); }

/** Tamaño (en píxeles) de las texturas PBR generadas. */
export const TEX_SIZE = QUALITY === 'ultra' ? 1024 : QUALITY === 'normal' ? 512 : 256;

/** Resolución interna: en ultra se dibuja a 3840 píxeles de ancho (4K) o más si la pantalla lo tiene. */
export function pixelRatio() {
  const dpr = devicePixelRatio || 1;
  if (QUALITY === 'ultra') return Math.min(Math.max(dpr, 3840 / Math.max(innerWidth, innerHeight)), 4);
  return Math.min(dpr, QUALITY === 'normal' ? 1.75 : 1.25);
}
