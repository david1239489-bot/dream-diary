// Catálogo de objetos del juego. Todo lo que el jugador puede tener, comer, comprar o vender.

export type ItemType = 'comida' | 'pocion' | 'material' | 'fruta';

export interface FoodEffect {
  heal?: number;      // salud que recupera
  hunger?: number;    // hambre que sacia
  stamina?: number;   // resistencia que recupera
  poison?: number;    // segundos de veneno
  dizzy?: number;     // segundos de mareo
  cure?: boolean;     // quita el veneno
  wellFed?: number;   // segundos de "bien alimentado" (recupera salud poco a poco)
}

export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  type: ItemType;
  desc: string;
  buy?: number;        // precio en la tienda (si se vende allí)
  sell: number;        // lo que paga el mercader
  effect?: FoodEffect; // si se puede consumir
}

export const ITEMS: Record<string, ItemDef> = {
  manzana: { id: 'manzana', name: 'Manzana', icon: '🍎', type: 'comida', desc: 'Crujiente y dulce.', buy: 5, sell: 2, effect: { heal: 5, hunger: 12 } },
  pan: { id: 'pan', name: 'Pan de centeno', icon: '🍞', type: 'comida', desc: 'Llena bastante.', buy: 8, sell: 3, effect: { heal: 4, hunger: 28 } },
  carne_cocinada: { id: 'carne_cocinada', name: 'Carne asada', icon: '🍖', type: 'comida', desc: 'Recupera mucha hambre y da energía.', buy: 15, sell: 6, effect: { heal: 15, hunger: 40, stamina: 30, wellFed: 60 } },
  pescado: { id: 'pescado', name: 'Pescado asado', icon: '🐟', type: 'comida', desc: 'Ligero y nutritivo.', buy: 12, sell: 5, effect: { heal: 12, hunger: 25, wellFed: 30 } },
  sopa: { id: 'sopa', name: 'Sopa de hierbas', icon: '🥣', type: 'comida', desc: 'Calentita. Cura un poco el veneno.', buy: 18, sell: 7, effect: { heal: 20, hunger: 30, cure: true } },
  pocion_salud: { id: 'pocion_salud', name: 'Poción de salud', icon: '🧪', type: 'pocion', desc: 'Recupera 50 de salud al instante.', buy: 30, sell: 12, effect: { heal: 50 } },
  pocion_vigor: { id: 'pocion_vigor', name: 'Poción de vigor', icon: '⚗️', type: 'pocion', desc: 'Llena la resistencia.', buy: 22, sell: 9, effect: { stamina: 200 } },
  antidoto: { id: 'antidoto', name: 'Antídoto', icon: '💚', type: 'pocion', desc: 'Quita el veneno y el mareo.', buy: 25, sell: 10, effect: { cure: true } },
  seda_arana: { id: 'seda_arana', name: 'Seda de araña', icon: '🕸️', type: 'material', desc: 'Material resistente. Se vende bien.', sell: 8 },
  colmillo_arana: { id: 'colmillo_arana', name: 'Colmillo de araña', icon: '🦷', type: 'material', desc: 'Afilado y venenoso. Muy buscado.', sell: 15 },
  baya_sombria: {
    id: 'baya_sombria', name: 'Baya del Velo Sombrío', icon: '🫐', type: 'fruta',
    desc: 'Fruta exótica violeta que brilla en la oscuridad. ¡Venenosa si se come!', sell: 35,
    effect: { hunger: 8, poison: 12, dizzy: 14 },
  },
};

/** Ficha del libro de descubrimientos (frutas exóticas). */
export interface FruitEntry {
  id: string; rarity: string; zone: string; poisonous: boolean; looks: string; effectText: string;
}

export const FRUITS: FruitEntry[] = [
  {
    id: 'baya_sombria', rarity: 'Rara', zone: 'Bosque encantado (rincones profundos)', poisonous: true,
    looks: 'Bayas violetas que brillan débilmente en arbustos oscuros.',
    effectText: 'Veneno durante 12 s y mareo. Sacia un poco el hambre.',
  },
];
export const TOTAL_EXOTIC_FRUITS = 30;

// ---------------------------------------------------------------- Equipo

export interface GearState { dur: number; level: number }

export interface GearDef {
  id: 'espada' | 'escudo';
  name: string; rarity: string; price: number; maxDur: number;
  stat: (level: number) => number; statName: string;
  repairPerPoint: number; // coste de reparación por punto de durabilidad
}

export const GEAR: Record<'espada' | 'escudo', GearDef> = {
  espada: {
    id: 'espada', name: 'Espada de hierro', rarity: 'Común', price: 80, maxDur: 120,
    stat: (lv) => 12 + (lv - 1) * 4, statName: 'Daño', repairPerPoint: 0.35,
  },
  escudo: {
    id: 'escudo', name: 'Escudo de roble', rarity: 'Común', price: 60, maxDur: 90,
    stat: (lv) => 70 + (lv - 1) * 5, statName: 'Bloqueo %', repairPerPoint: 0.3,
  },
};

export function repairCost(id: 'espada' | 'escudo', g: GearState) {
  const def = GEAR[id];
  return Math.ceil((def.maxDur - g.dur) * def.repairPerPoint);
}
