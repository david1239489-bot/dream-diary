// Dónde está cada cosa en el mapa (en metros). Centro del mundo = (0, 0).
// El norte es -Z (hacia arriba en el minimapa).

export const WORLD_BOUND = 92;

export const CAMP = { x: 0, z: 10, r: 16 };
export const PLAYER_SPAWN = { x: 2, z: 14 };

export const POND = { x: -34, z: 28, r: 10 };
export const RUINS = { x: -40, z: -46, r: 11 };
export const NEST = { x: 24, z: -62, r: 12 };

/** Caminos de tierra (listas de puntos). */
export const PATHS: [number, number][][] = [
  [[0, 10], [2, -6], [9, -22], [6, -38], [13, -52], [22, -60]],
  [[6, -38], [-12, -42], [-36, -46]],
  [[0, 10], [-14, 18], [-26, 24]],
  [[0, 10], [16, 16], [34, 10], [50, 0]],
];

export const HOUSES = [
  { x: -11, z: 3, rot: 0.3, w: 6, d: 5 },
  { x: 11, z: -1, rot: -0.25, w: 5.5, d: 4.5 },
  { x: -8, z: 21, rot: 2.9, w: 5, d: 4.5 },
];

export const STALL = { x: 9, z: 16, rot: -0.6 };
export const CAMPFIRE = { x: 0, z: 9 };
export const ELDER_POS = { x: -4, z: 12 };
export const MERCHANT_POS = { x: 8.2, z: 17.6 };

export const APPLE_TREES = [
  { x: -16, z: 10 }, { x: 18, z: 26 }, { x: -2, z: 27 },
];

/** Arbustos de la fruta exótica venenosa: escondidos en el bosque profundo. */
export const SHADOWBERRY_BUSHES = [
  { x: 52, z: -30 }, { x: -60, z: -70 }, { x: 36, z: -84 }, { x: -48, z: -40 },
];

export const CHESTS = [
  { id: 'ruinas', x: -43, z: -50, rot: 0.4, coins: 45, items: { pocion_salud: 1, pan: 2 } as Record<string, number> },
  { id: 'nido', x: 30, z: -68, rot: -0.8, coins: 70, items: { antidoto: 1, pocion_salud: 1 } as Record<string, number> },
  { id: 'escondido', x: 62, z: -12, rot: 2.2, coins: 35, items: { carne_cocinada: 2 } as Record<string, number> },
];

/** Dónde viven las arañas (cada una patrulla alrededor de su casa). */
export const SPIDER_HOMES = [
  { x: 20, z: -56 }, { x: 29, z: -64 }, { x: 16, z: -68 }, { x: 34, z: -54 },
  { x: -30, z: -40 }, { x: 44, z: -26 },
];
