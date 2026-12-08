import { GEAR, GearState } from './items';

// Todo lo que se guarda de la partida. Se guarda en el navegador (localStorage).

export interface QuestState { stage: number; kills: number }

export interface GameState {
  version: 1;
  heroName: string;
  dogName: string;
  pos: [number, number, number];
  rotY: number;
  hp: number; maxHp: number;
  stamina: number; maxStamina: number;
  hunger: number;
  money: number;
  xp: number; level: number;
  inventory: Record<string, number>;
  gear: { espada: GearState; escudo: GearState };
  quests: Record<string, QuestState>;
  reputation: number;
  dogBond: number;
  timeOfDay: number;
  openedChests: string[];
  discovered: string[];
  kills: number;
  abilityUnlocked: string[];
  playTime: number;
}

const KEY = 'reino-salvaje-save-v1';

export function newState(heroName: string, dogName: string): GameState {
  return {
    version: 1,
    heroName, dogName,
    pos: [2, 0, 14], rotY: Math.PI,
    hp: 100, maxHp: 100, stamina: 100, maxStamina: 100, hunger: 80,
    money: 30, xp: 0, level: 1,
    inventory: { manzana: 2, pan: 1, pocion_salud: 1 },
    gear: { espada: { dur: GEAR.espada.maxDur, level: 1 }, escudo: { dur: GEAR.escudo.maxDur, level: 1 } },
    quests: {},
    reputation: 0,
    dogBond: 10,
    timeOfDay: 0.3,
    openedChests: [],
    discovered: [],
    kills: 0,
    abilityUnlocked: ['giro'],
    playTime: 0,
  };
}

export function hasSave() {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}

export function loadState(): GameState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as GameState;
    if (s.version !== 1) return null;
    // Completar campos que pudieran faltar en partidas viejas
    const base = newState(s.heroName || 'Héroe', s.dogName || 'Copo');
    return { ...base, ...s, gear: { ...base.gear, ...s.gear } };
  } catch {
    return null;
  }
}

export function saveState(s: GameState) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}

export function deleteSave() {
  try { localStorage.removeItem(KEY); } catch { /* nada */ }
}

export function xpForLevel(level: number) { return 100 * level; }
