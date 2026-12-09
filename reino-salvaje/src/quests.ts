import type { Game } from './game';
import { sound } from './audio';

// Misiones y diálogos de los personajes.

export interface QuestDef {
  id: string; title: string; giver: string; desc: string;
  objective: (g: Game) => string;
  ready: (g: Game) => boolean;
  reward: { money: number; xp: number; items: Record<string, number>; rep: number };
}

export const QUESTS: Record<string, QuestDef> = {
  aranas: {
    id: 'aranas', title: 'Plaga de arañas', giver: 'Anciano Tobías',
    desc: 'Las arañas gigantes del norte atacan a los viajeros. Tobías pide que elimines tres.',
    objective: (g) => `Elimina arañas gigantes: ${Math.min(3, g.state.quests.aranas?.kills ?? 0)}/3 (están al norte, siguiendo el camino)`,
    ready: (g) => (g.state.quests.aranas?.kills ?? 0) >= 3,
    reward: { money: 60, xp: 80, items: { pocion_salud: 1 }, rep: 15 },
  },
  baya: {
    id: 'baya', title: 'La fruta prohibida', giver: 'Anciano Tobías',
    desc: 'Tobías estudia frutas exóticas. Quiere una Baya del Velo Sombrío… ¡sin que te la comas!',
    objective: (g) => `Consigue 1 Baya del Velo Sombrío: ${Math.min(1, g.state.inventory.baya_sombria ?? 0)}/1 (crece en los rincones más profundos del bosque; brilla de noche)`,
    ready: (g) => (g.state.inventory.baya_sombria ?? 0) >= 1,
    reward: { money: 50, xp: 60, items: { antidoto: 2, sopa: 1 }, rep: 10 },
  },
};

function complete(g: Game, id: string) {
  const q = QUESTS[id];
  const st = g.state.quests[id];
  st.stage = 2;
  g.state.money += q.reward.money;
  g.state.reputation += q.reward.rep;
  for (const [it, n] of Object.entries(q.reward.items)) g.giveItem(it, n, 'Recompensa', true);
  g.addXP(q.reward.xp);
  sound.questDone();
  g.ui.banner('Misión completada', q.title);
  g.ui.toast(`+${q.reward.money} monedas · +${q.reward.xp} XP · +${q.reward.rep} reputación con la Aldea del Roble`, 'good');
  g.save(true);
}

export function talkElder(g: Game) {
  const s = g.state;
  const a = s.quests.aranas, b = s.quests.baya;
  const name = 'Anciano Tobías';
  if (!a) {
    g.ui.dialog(name,
      `¡Ah, ${s.heroName}! Bienvenido a la Aldea del Roble. Te pido ayuda: unas arañas gigantes han hecho un nido al norte del bosque, siguiendo el camino. Muerden y su veneno es peligroso. ¿Podrías eliminar a tres de ellas?`,
      [
        { label: 'Acepto la misión', action: () => {
          s.quests.aranas = { stage: 1, kills: 0 };
          g.ui.banner('Nueva misión', QUESTS.aranas.title);
          sound.ui();
          g.ui.dialog(name, 'Gracias. Un consejo: cuando una araña se agache y sus ojos brillen, va a SALTAR. Ese salto no se puede bloquear con el escudo: ¡esquívalo! Sus mordiscos normales sí se pueden bloquear.', [{ label: 'Entendido', action: () => g.ui.closeDialog() }]);
        } },
        { label: 'Ahora no', action: () => g.ui.closeDialog() },
      ]);
    return;
  }
  if (a.stage === 1) {
    if (QUESTS.aranas.ready(g)) {
      g.ui.dialog(name, '¡Lo lograste! El camino del norte vuelve a ser seguro. Toma esto como agradecimiento.', [
        { label: 'Recibir recompensa', action: () => { complete(g, 'aranas'); talkElder(g); } },
      ]);
    } else {
      g.ui.dialog(name, `Todavía quedan arañas. Llevas ${a.kills} de 3. El nido está al norte, siguiendo el camino de tierra. Si te envenenan, come una sopa o usa un antídoto.`, [
        { label: 'Volveré pronto', action: () => g.ui.closeDialog() },
      ]);
    }
    return;
  }
  if (!b) {
    g.ui.dialog(name,
      'Tengo otro encargo. Estudio las 30 frutas exóticas del reino. Dicen que en los rincones más profundos del bosque crece la Baya del Velo Sombrío: violeta y brillante. ¿Me traerías una? Y por lo que más quieras… ¡no te la comas! Es venenosa.',
      [
        { label: 'Buscaré la baya', action: () => {
          s.quests.baya = { stage: 1, kills: 0 };
          g.ui.banner('Nueva misión', QUESTS.baya.title);
          sound.ui();
          g.ui.closeDialog();
        } },
        { label: 'Quizá más tarde', action: () => g.ui.closeDialog() },
      ]);
    return;
  }
  if (b.stage === 1) {
    if (QUESTS.baya.ready(g)) {
      g.ui.dialog(name, '¡Increíble! Una Baya del Velo Sombrío auténtica. Mira cómo brilla… Aquí tienes tu recompensa.', [
        { label: 'Entregar la baya', action: () => { g.removeItem('baya_sombria', 1); complete(g, 'baya'); talkElder(g); } },
      ]);
    } else {
      g.ui.dialog(name, 'La baya crece en arbustos oscuros, lejos de los caminos. De noche sus frutos brillan en violeta. Tu perro tiene buen olfato: pídele que busque.', [
        { label: 'Seguiré buscando', action: () => g.ui.closeDialog() },
      ]);
    }
    return;
  }
  g.ui.dialog(name,
    `Has hecho mucho por la aldea, ${s.heroName}. Cuentan que más allá de las montañas, en tierras de fuego, duerme un dragón enorme. Pero eso… es una historia para otro día. Prepárate bien.`,
    [{ label: 'Adiós', action: () => g.ui.closeDialog() }]);
}

export function talkMerchant(g: Game) {
  const disc = Math.round(g.discount() * 100);
  g.ui.dialog('Greta la Comerciante',
    `¡Bienvenido a mi puesto! Comida fresca, pociones y reparaciones. También compro lo que encuentres en el bosque: seda de araña, colmillos, frutas raras…${disc > 0 ? ` Por ayudar a la aldea te hago un ${disc}% de descuento.` : ''}`,
    [
      { label: 'Comerciar', action: () => { g.ui.closeDialog(); g.ui.openShop(); } },
      { label: 'Adiós', action: () => g.ui.closeDialog() },
    ]);
}
