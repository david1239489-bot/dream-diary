import { QUALITY, setQuality, type Quality } from './quality';
import * as THREE from 'three';
import type { Game } from './game';
import { ITEMS, FRUITS, GEAR, TOTAL_EXOTIC_FRUITS, repairCost } from './items';
import { QUESTS } from './quests';
import { SPIN_COOLDOWN } from './player';
import { sound } from './audio';
import { xpForLevel, hasSave, loadState, newState, deleteSave } from './state';
import { CAMP, POND, RUINS, NEST, PATHS, WORLD_BOUND, PLAYER_SPAWN } from './layout';

type Panel = 'none' | 'inventory' | 'quests' | 'shop' | 'dog' | 'pause' | 'map' | 'dialog' | 'title' | 'death';

interface Floater { el: HTMLElement; pos: THREE.Vector3; t: number }

const h = (html: string) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild as HTMLElement; };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export class UI {
  private panel: Panel = 'title';
  private hud: HTMLElement;
  private modal: HTMLElement;
  private dialogEl: HTMLElement;
  private toasts: HTMLElement;
  private floatLayer: HTMLElement;
  private floaters: Floater[] = [];
  private toastKeys = new Map<string, number>();
  private mini: HTMLCanvasElement;
  private mapBg: HTMLCanvasElement;
  private pings: { x: number; z: number; t: number }[] = [];
  private bars: Record<string, HTMLElement> = {};
  private invTab = 'objetos';
  private shopTab = 'comprar';
  private t = 0;
  private titleEl: HTMLElement | null = null;

  constructor(private g: Game, private root: HTMLElement) {
    this.hud = h(`<div id="hud" class="hidden">
      <div id="stats">
        <div class="who"><span id="h-name"></span> <span id="h-level"></span></div>
        <div class="bar hp"><i></i><span>Salud</span></div>
        <div class="bar st"><i></i><span>Resistencia</span></div>
        <div class="bar hu"><i></i><span>Hambre</span></div>
        <div class="bar xp"><i></i></div>
        <div id="effects"></div>
      </div>
      <div id="topright">
        <canvas id="minimap" width="170" height="170"></canvas>
        <div id="clock"></div>
        <div id="money">🪙 <b>0</b></div>
      </div>
      <div id="tracker"></div>
      <div id="menubar">
        <button data-p="inventory" title="Inventario (I)">🎒</button>
        <button data-p="quests" title="Misiones (J)">📜</button>
        <button data-p="dog" title="Perro (G)">🐕</button>
        <button data-p="map" title="Mapa (M)">🗺️</button>
        <button data-p="eat" title="Comer rápido (H)">🍎</button>
        <button data-p="pause" title="Pausa (Esc)">⏸️</button>
      </div>
      <div id="ability"><div class="ico">🌀</div><div class="cd"></div><small>Q</small></div>
      <div id="prompt"></div>
      <div id="hint">Haz clic en el juego para controlar la cámara con el ratón</div>
      <div id="saveicon">💾</div>
      <div id="banner"><h2></h2><p></p></div>
    </div>`);
    root.appendChild(this.hud);
    this.root.prepend(h('<div id="vignette"></div>'));
    this.floatLayer = h('<div id="floaters"></div>'); root.appendChild(this.floatLayer);
    this.toasts = h('<div id="toasts"></div>'); root.appendChild(this.toasts);
    this.modal = h('<div id="modal" class="hidden"><div class="parch"></div></div>'); root.appendChild(this.modal);
    this.dialogEl = h('<div id="dialog" class="hidden"><div class="name"></div><div class="text"></div><div class="opts"></div></div>'); root.appendChild(this.dialogEl);
    this.mini = this.hud.querySelector('#minimap') as HTMLCanvasElement;
    for (const k of ['hp', 'st', 'hu', 'xp']) this.bars[k] = this.hud.querySelector(`.bar.${k} i`) as HTMLElement;
    this.mapBg = this.buildMapBackground();

    this.hud.querySelectorAll('#menubar button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const p = (b as HTMLElement).dataset.p!;
      sound.ui();
      if (p === 'inventory') this.toggleInventory();
      else if (p === 'quests') this.toggleQuests();
      else if (p === 'dog') this.toggleDogMenu();
      else if (p === 'map') this.toggleBigMap();
      else if (p === 'eat') g.quickEat();
      else if (p === 'pause') this.openPause();
    }));
    const prompt = this.hud.querySelector('#prompt') as HTMLElement;
    prompt.addEventListener('click', () => g.input.press('interact'));
    this.modal.addEventListener('mousedown', (e) => { if (e.target === this.modal) this.closeAll(); });

    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (this.panel === 'dialog') {
        const n = parseInt(e.key, 10);
        const btns = this.dialogEl.querySelectorAll('.opts button');
        if (n >= 1 && n <= btns.length) (btns[n - 1] as HTMLButtonElement).click();
        else if (e.code === 'Escape') this.closeDialog();
        return;
      }
      if (this.panel === 'none' || this.panel === 'title' || this.panel === 'death') return;
      const map: Record<string, Panel> = { KeyI: 'inventory', Tab: 'inventory', KeyJ: 'quests', KeyG: 'dog', KeyM: 'map' };
      if (e.code === 'Escape' || map[e.code] === this.panel) { e.preventDefault(); this.closeAll(); }
    });
    this.showTitle();
  }

  // ------------------------------------------------------------ estado de paneles
  anyPanelOpen() { return this.panel !== 'none'; }
  isPaused() { return this.panel !== 'none'; }

  private setPanel(p: Panel) {
    this.panel = p;
    const open = p !== 'none';
    this.g.input.enabled = !open;
    this.g.input.setTouchVisible(!open);
    if (open) this.g.input.exitLock();
  }

  closeAll() {
    if (this.panel === 'title' || this.panel === 'death') return;
    this.modal.classList.add('hidden');
    this.dialogEl.classList.add('hidden');
    for (const n of this.g.npcs) n.talking = false;
    this.setPanel('none');
    this.g.input.requestLock();
  }

  private openModal(p: Panel, html: string, cls = '') {
    this.dialogEl.classList.add('hidden');
    const parch = this.modal.querySelector('.parch') as HTMLElement;
    parch.className = 'parch ' + cls;
    parch.innerHTML = html;
    this.modal.classList.remove('hidden');
    this.setPanel(p);
    parch.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { sound.ui(); this.closeAll(); }));
    return parch;
  }

  showHUD(v: boolean) { this.hud.classList.toggle('hidden', !v); if (v) { this.modal.classList.add('hidden'); this.setPanel('none'); } }

  // ------------------------------------------------------------ título
  showTitle() {
    this.setPanel('title');
    const save = hasSave() ? loadState() : null;
    const el = h(`<div id="title">
      <div class="logo"><h1>Reino Salvaje</h1><p>Una aventura medieval de fantasía</p></div>
      <div class="box">
        ${save ? `<button id="t-cont" class="primary">Continuar partida<br><small>${esc(save.heroName)} · Nivel ${save.level} · 🪙 ${save.money} · ${Math.floor(save.playTime / 60)} min jugados</small></button>` : ''}
        <div class="form">
          <label>Nombre del héroe <input id="t-hero" maxlength="16" value="Aren"></label>
          <label>Nombre de tu Samoyedo <input id="t-dog" maxlength="16" value="Copo"></label>
        </div>
        <button id="t-new" class="${save ? '' : 'primary'}">Nueva partida</button>
        <p class="warn" id="t-warn">${save ? 'Empezar una nueva partida borrará la partida guardada.' : ''}</p>
        <details><summary>Controles</summary>${this.controlsHTML()}</details>
      </div>
    </div>`);
    this.root.appendChild(el);
    this.titleEl = el;
    const begin = (state: ReturnType<typeof newState>) => {
      el.remove(); this.titleEl = null;
      this.g.start(state);
      this.banner('Reino Salvaje', 'Habla con el Anciano Tobías en la aldea');
      if (!this.g.input.touch) this.g.input.requestLock();
    };
    el.querySelector('#t-cont')?.addEventListener('click', () => { const s = loadState(); if (s) begin(s); });
    el.querySelector('#t-new')!.addEventListener('click', () => {
      const hero = (el.querySelector('#t-hero') as HTMLInputElement).value.trim() || 'Aren';
      const dog = (el.querySelector('#t-dog') as HTMLInputElement).value.trim() || 'Copo';
      if (save && !confirm('¿Seguro? Se borrará la partida guardada.')) return;
      deleteSave();
      const s = newState(hero, dog);
      s.pos = [PLAYER_SPAWN.x, 0, PLAYER_SPAWN.z];
      begin(s);
      setTimeout(() => this.toast(`Consejo: acércate al anciano de túnica morada y pulsa ${this.g.input.touch ? '✋' : 'E'} para hablar`, 'info'), 2500);
    });
  }

  private controlsHTML() {
    return `<table class="controls">
      <tr><td>WASD / flechas</td><td>Caminar</td></tr>
      <tr><td>Shift</td><td>Correr (gasta resistencia)</td></tr>
      <tr><td>Espacio</td><td>Saltar</td></tr>
      <tr><td>C</td><td>Esquivar rodando</td></tr>
      <tr><td>Clic izquierdo</td><td>Ataque rápido (repite para combo de 3)</td></tr>
      <tr><td>F</td><td>Ataque fuerte (interrumpe enemigos)</td></tr>
      <tr><td>Clic derecho / V (mantener)</td><td>Escudo</td></tr>
      <tr><td>Q</td><td>Ataque giratorio (habilidad)</td></tr>
      <tr><td>E</td><td>Hablar / recoger / abrir</td></tr>
      <tr><td>R</td><td>Descansar</td></tr>
      <tr><td>H</td><td>Comer rápido</td></tr>
      <tr><td>G</td><td>Menú del perro</td></tr>
      <tr><td>I / Tab</td><td>Inventario</td></tr>
      <tr><td>J</td><td>Misiones</td></tr>
      <tr><td>M</td><td>Mapa</td></tr>
      <tr><td>Esc</td><td>Pausa y guardar</td></tr>
      <tr><td>Ratón / rueda</td><td>Girar cámara / acercar</td></tr>
    </table>
    <p class="small">En celular: joystick a la izquierda, botones a la derecha, desliza el dedo para girar la cámara.</p>`;
  }

  // ------------------------------------------------------------ muerte
  showDeath() {
    this.dialogEl.classList.add('hidden');
    const parch = this.openModal('death', `<h2 class="dead">Has caído</h2>
      <p>Tu Samoyedo ${esc(this.g.state.dogName)} te arrastra de vuelta a la aldea…</p>
      <p class="small">Perderás el 20% de tus monedas.</p>
      <button class="primary" id="revive">Despertar en el campamento</button>`, 'center');
    parch.querySelector('#revive')!.addEventListener('click', () => {
      this.panel = 'none';
      this.closeAll();
      this.g.respawnAtCamp();
    });
  }

  // ------------------------------------------------------------ pausa
  openPause() {
    if (this.panel === 'title' || this.panel === 'death') return;
    const v = sound.volume;
    const parch = this.openModal('pause', `<h2>Pausa</h2>
      <div class="col">
        <button class="primary" data-close>Continuar</button>
        <button id="p-save">💾 Guardar partida</button>
        <label class="slider">Música <input type="range" id="v-mus" min="0" max="1" step="0.05" value="${v.music}"></label>
        <label class="slider">Efectos <input type="range" id="v-sfx" min="0" max="1" step="0.05" value="${v.sfx}"></label>
        <label class="slider">Volumen general <input type="range" id="v-mas" min="0" max="1" step="0.05" value="${v.master}"></label>
        <label class="slider">Calidad gráfica <select id="p-q">
          <option value="baja"${QUALITY === 'baja' ? ' selected' : ''}>Baja (teléfono)</option>
          <option value="normal"${QUALITY === 'normal' ? ' selected' : ''}>Normal</option>
          <option value="ultra"${QUALITY === 'ultra' ? ' selected' : ''}>Ultra 4K</option>
        </select></label>
        <details><summary>Controles</summary>${this.controlsHTML()}</details>
        <button id="p-exit">Guardar y salir al menú</button>
      </div>`, 'narrow');
    parch.querySelector('#p-save')!.addEventListener('click', () => { this.g.save(); });
    const bind = (id: string, key: 'music' | 'sfx' | 'master') => parch.querySelector(id)!.addEventListener('input', (e) => {
      sound.volume[key] = parseFloat((e.target as HTMLInputElement).value); sound.applyVolume();
    });
    bind('#v-mus', 'music'); bind('#v-sfx', 'sfx'); bind('#v-mas', 'master');
    parch.querySelector('#p-exit')!.addEventListener('click', () => { this.g.save(true); location.reload(); });
    parch.querySelector('#p-q')!.addEventListener('change', (e) => {
      // las texturas se crean al cargar: guardamos la partida y recargamos con la nueva calidad
      setQuality((e.target as HTMLSelectElement).value as Quality);
      this.g.save(true); location.reload();
    });
  }

  // ------------------------------------------------------------ inventario
  toggleInventory() { if (this.panel === 'inventory') this.closeAll(); else this.openInventory(); }

  openInventory(tab = this.invTab) {
    this.invTab = tab;
    const s = this.g.state;
    const tabs = [['objetos', 'Objetos'], ['equipo', 'Equipo'], ['libro', 'Descubrimientos'], ['habilidades', 'Habilidades'], ['estado', 'Estado']];
    let body = '';
    if (tab === 'objetos') {
      const ids = Object.keys(s.inventory).filter((id) => s.inventory[id] > 0 && ITEMS[id]);
      body = ids.length ? `<div class="items">${ids.map((id) => {
        const it = ITEMS[id];
        const canUse = !!it.effect;
        const verb = it.type === 'pocion' ? 'Beber' : 'Comer';
        return `<div class="item"><div class="ic">${it.icon}</div><div class="info"><b>${it.name}</b> <span class="n">x${s.inventory[id]}</span>
          <small>${it.desc} · Venta: ${it.sell} 🪙</small></div>
          ${canUse ? `<button data-use="${id}" class="${it.effect?.poison ? 'danger' : ''}">${verb}</button>` : ''}</div>`;
      }).join('')}</div>` : '<p>Tu mochila está vacía.</p>';
    } else if (tab === 'equipo') {
      body = `<div class="gear">${(['espada', 'escudo'] as const).map((k) => {
        const def = GEAR[k], st = s.gear[k];
        const pct = st.dur / def.maxDur;
        return `<div class="gcard"><h3>${k === 'espada' ? '🗡️' : '🛡️'} ${def.name}</h3>
          <p>Nivel ${st.level} · Rareza: ${def.rarity} · Precio: ${def.price} 🪙</p>
          <p>${def.statName}: <b>${def.stat(st.level)}${st.dur <= 0 ? ' (¡ROTA! efecto muy reducido)' : ''}</b></p>
          <div class="dur"><i style="width:${pct * 100}%;background:${pct > 0.4 ? '#6a9a3a' : pct > 0.15 ? '#d09a30' : '#b83020'}"></i><span>Durabilidad ${st.dur}/${def.maxDur}</span></div>
          <small>Se desgasta al ${k === 'espada' ? 'golpear' : 'bloquear'}. Repárala con Greta en la aldea.</small></div>`;
      }).join('')}
      <div class="gcard"><h3>👕 Túnica de viajero</h3><p>Ropa sencilla, sin defensa.</p></div></div>`;
    } else if (tab === 'libro') {
      const found = FRUITS.filter((f) => s.discovered.includes(f.id));
      body = `<p>Frutas exóticas descubiertas: <b>${found.length} de ${TOTAL_EXOTIC_FRUITS}</b></p>
        ${found.map((f) => {
          const it = ITEMS[f.id];
          return `<div class="fruit"><div class="ic big">${it.icon}</div><div><h3>${it.name}</h3>
            <p><b>Rareza:</b> ${f.rarity} · <b>Zona:</b> ${f.zone}</p>
            <p><b>Aspecto:</b> ${f.looks}</p>
            <p><b>Efecto:</b> ${f.effectText} ${f.poisonous ? '<span class="tag bad">VENENOSA</span>' : '<span class="tag good">BENEFICIOSA</span>'}</p>
            <p><b>Precio de venta:</b> ${it.sell} 🪙</p></div></div>`;
        }).join('') || '<p class="small">Aún no has encontrado ninguna. Explora los rincones más profundos del bosque.</p>'}
        <p class="small">Las demás frutas exóticas aparecerán en las nuevas zonas del reino.</p>`;
    } else if (tab === 'habilidades') {
      const res = s.abilityUnlocked.includes('resist_veneno');
      body = `<div class="gcard"><h3>🌀 Ataque giratorio <span class="tag good">Desbloqueada</span></h3>
        <p>Tecla Q. Golpea a todos los enemigos a tu alrededor dos veces y los aturde.</p>
        <p>Coste: 25 de resistencia · Recarga: ${SPIN_COOLDOWN} s</p></div>
        <div class="gcard"><h3>💚 Resistencia al veneno ${res ? '<span class="tag good">Desbloqueada</span>' : '<span class="tag">Nivel 2</span>'}</h3>
        <p>Pasiva. 50% de probabilidad de evitar el veneno de las mordeduras.</p></div>`;
    } else {
      const m = Math.floor(s.playTime / 60);
      body = `<table class="statt">
        <tr><td>Héroe</td><td>${esc(s.heroName)}</td></tr>
        <tr><td>Nivel</td><td>${s.level} (${Math.floor(s.xp)}/${xpForLevel(s.level)} XP)</td></tr>
        <tr><td>Salud</td><td>${Math.ceil(s.hp)}/${s.maxHp}</td></tr>
        <tr><td>Resistencia</td><td>${Math.ceil(s.stamina)}/${s.maxStamina}</td></tr>
        <tr><td>Hambre</td><td>${Math.ceil(s.hunger)}/100</td></tr>
        <tr><td>Monedas</td><td>${s.money} 🪙</td></tr>
        <tr><td>Enemigos derrotados</td><td>${s.kills}</td></tr>
        <tr><td>Reputación (Aldea del Roble)</td><td>${s.reputation}</td></tr>
        <tr><td>Vínculo con ${esc(s.dogName)}</td><td>${Math.round(s.dogBond)}/100</td></tr>
        <tr><td>Tiempo jugado</td><td>${Math.floor(m / 60)} h ${m % 60} min</td></tr></table>`;
    }
    const parch = this.openModal('inventory', `<button class="x" data-close>✕</button><h2>Inventario <span class="money">🪙 ${s.money}</span></h2>
      <div class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="tabbody">${body}</div>`);
    parch.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { sound.ui(); this.openInventory((b as HTMLElement).dataset.tab!); }));
    parch.querySelectorAll('[data-use]').forEach((b) => b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.use!;
      const it = ITEMS[id];
      if (it.effect?.poison && !confirm(`${it.name} parece venenosa. ¿Comerla de todos modos?`)) return;
      this.g.player.state = this.g.player.state === 'rest' ? 'rest' : 'move';
      this.g.useItem(id);
      this.openInventory('objetos');
    }));
  }

  // ------------------------------------------------------------ misiones
  toggleQuests() { if (this.panel === 'quests') this.closeAll(); else this.openQuests(); }

  openQuests() {
    const s = this.g.state;
    const active = Object.entries(s.quests).filter(([, q]) => q.stage === 1);
    const done = Object.entries(s.quests).filter(([, q]) => q.stage === 2);
    const item = (id: string, isDone: boolean) => {
      const q = QUESTS[id];
      const ready = !isDone && q.ready(this.g);
      return `<div class="quest ${isDone ? 'done' : ''}"><h3>${isDone ? '✔ ' : ready ? '❗ ' : ''}${q.title}</h3>
        <p class="small">De: ${q.giver}</p><p>${q.desc}</p>
        ${isDone ? '' : `<p class="obj">${ready ? '¡Listo! Vuelve con ' + q.giver : q.objective(this.g)}</p>`}
        <p class="small">Recompensa: ${q.reward.money} 🪙 · ${q.reward.xp} XP · ${Object.entries(q.reward.items).map(([i, n]) => `${ITEMS[i].icon} ${ITEMS[i].name} x${n}`).join(', ')}</p></div>`;
    };
    this.openModal('quests', `<button class="x" data-close>✕</button><h2>Diario de misiones</h2>
      <p>Reputación con la Aldea del Roble: <b>${s.reputation}</b> ${s.reputation > 0 ? `(descuento en la tienda: ${Math.round(this.g.discount() * 100)}%)` : ''}</p>
      <h3 class="sec">Activas</h3>${active.map(([id]) => item(id, false)).join('') || '<p class="small">No tienes misiones activas. Habla con los aldeanos (marca amarilla ◆).</p>'}
      ${done.length ? `<h3 class="sec">Completadas</h3>${done.map(([id]) => item(id, true)).join('')}` : ''}`);
  }

  // ------------------------------------------------------------ tienda
  openShop(tab = this.shopTab) {
    this.shopTab = tab;
    const g = this.g, s = g.state;
    const disc = g.discount();
    const price = (b: number) => Math.max(1, Math.ceil(b * (1 - disc)));
    let body = '';
    if (tab === 'comprar') {
      const stock = ['manzana', 'pan', 'carne_cocinada', 'pescado', 'sopa', 'pocion_salud', 'pocion_vigor', 'antidoto'];
      body = `<div class="items">${stock.map((id) => {
        const it = ITEMS[id], p = price(it.buy!);
        return `<div class="item"><div class="ic">${it.icon}</div><div class="info"><b>${it.name}</b> <span class="n">tienes ${s.inventory[id] ?? 0}</span><small>${it.desc}</small></div>
          <button data-buy="${id}" ${s.money < p ? 'disabled' : ''}>Comprar ${p} 🪙</button></div>`;
      }).join('')}</div>`;
    } else if (tab === 'vender') {
      const ids = Object.keys(s.inventory).filter((id) => s.inventory[id] > 0 && ITEMS[id]);
      body = ids.length ? `<div class="items">${ids.map((id) => {
        const it = ITEMS[id];
        return `<div class="item"><div class="ic">${it.icon}</div><div class="info"><b>${it.name}</b> <span class="n">x${s.inventory[id]}</span><small>${it.desc}</small></div>
          <button data-sell="${id}">Vender ${it.sell} 🪙</button>${s.inventory[id] > 1 ? `<button data-sellall="${id}">Todo (${it.sell * s.inventory[id]})</button>` : ''}</div>`;
      }).join('')}</div>` : '<p>No tienes nada que vender.</p>';
    } else {
      body = `<div class="items">${(['espada', 'escudo'] as const).map((k) => {
        const def = GEAR[k], st = s.gear[k], cost = repairCost(k, st);
        return `<div class="item"><div class="ic">${k === 'espada' ? '🗡️' : '🛡️'}</div><div class="info"><b>${def.name}</b>
          <small>Durabilidad ${st.dur}/${def.maxDur}. El coste depende del daño y del tipo de equipo.</small></div>
          <button data-repair="${k}" ${cost === 0 || s.money < cost ? 'disabled' : ''}>${cost === 0 ? 'En perfecto estado' : `Reparar ${cost} 🪙`}</button></div>`;
      }).join('')}</div>`;
    }
    const parch = this.openModal('shop', `<button class="x" data-close>✕</button><h2>Puesto de Greta <span class="money">🪙 ${s.money}</span></h2>
      <div class="tabs">${[['comprar', 'Comprar'], ['vender', 'Vender'], ['reparar', 'Reparar']].map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div>
      ${disc > 0 ? `<p class="small">Descuento por reputación: ${Math.round(disc * 100)}%</p>` : ''}
      <div class="tabbody">${body}</div>`);
    parch.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { sound.ui(); this.openShop((b as HTMLElement).dataset.tab!); }));
    parch.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.buy!, p = price(ITEMS[id].buy!);
      if (s.money < p) return;
      s.money -= p; g.giveItem(id, 1, 'Compras', true); sound.coin();
      this.openShop('comprar');
    }));
    const sell = (id: string, n: number) => {
      const it = ITEMS[id];
      if (id === 'baya_sombria' && s.quests.baya?.stage === 1 && (s.inventory[id] ?? 0) - n < 1 && !confirm('Tobías necesita esta baya para su misión. ¿Venderla igualmente?')) return;
      g.removeItem(id, n); s.money += it.sell * n; sound.coin();
      this.openShop('vender');
    };
    parch.querySelectorAll('[data-sell]').forEach((b) => b.addEventListener('click', () => sell((b as HTMLElement).dataset.sell!, 1)));
    parch.querySelectorAll('[data-sellall]').forEach((b) => b.addEventListener('click', () => { const id = (b as HTMLElement).dataset.sellall!; sell(id, s.inventory[id]); }));
    parch.querySelectorAll('[data-repair]').forEach((b) => b.addEventListener('click', () => {
      const k = (b as HTMLElement).dataset.repair as 'espada' | 'escudo';
      const cost = repairCost(k, s.gear[k]);
      if (cost <= 0 || s.money < cost) return;
      s.money -= cost; s.gear[k].dur = GEAR[k].maxDur; sound.block();
      this.toast(`${GEAR[k].name} reparada`, 'good');
      this.openShop('reparar');
    }));
  }

  // ------------------------------------------------------------ perro
  toggleDogMenu() { if (this.panel === 'dog') this.closeAll(); else this.openDogMenu(); }

  openDogMenu() {
    const s = this.g.state, d = this.g.dog;
    const cmds: [string, string, string][] = [
      ['follow', '🐾 Seguir', 'Que vaya contigo'],
      ['sit', '🪑 Sentarse', 'Espera en este sitio'],
      ['sleep', '💤 Dormir', 'Se echa a dormir'],
      ['bark', '🗣️ Ladrar', '¡Guau!'],
      ['pet', '🤚 Acariciar', '+vínculo'],
      ['belly', '🐶 Rascar la barriga', '+vínculo'],
      ['attack', '⚔️ Atacar', 'Ataca al enemigo más cercano'],
      ['fetch', '👃 Buscar', 'Busca objetos cercanos y te los trae'],
      ['carry', d.mode === 'carried' ? '⬇️ Bajar' : '🤗 Cargar', d.mode === 'carried' ? 'Déjalo en el suelo' : 'Llévalo en brazos'],
    ];
    const parch = this.openModal('dog', `<button class="x" data-close>✕</button><h2>🐕 ${esc(s.dogName)} el Samoyedo</h2>
      <p>Estado: <b>${d.statusText()}</b></p>
      <div class="dur bond"><i style="width:${s.dogBond}%"></i><span>Vínculo ${Math.round(s.dogBond)}/100</span></div>
      <p class="small">${s.dogBond >= 25 ? `Con este vínculo, ${esc(s.dogName)} te ayuda solo en los combates.` : `Con vínculo 25, ${esc(s.dogName)} te ayudará solo en los combates. Acarícialo, juega y descansa con él.`} Su mordida hace más daño cuanto mayor es el vínculo.</p>
      <div class="dogcmds">${cmds.map(([k, n, ds]) => `<button data-cmd="${k}"><b>${n}</b><small>${ds}</small></button>`).join('')}</div>`);
    parch.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => {
      sound.ui();
      this.closeAll();
      this.g.dog.command((b as HTMLElement).dataset.cmd!);
    }));
  }

  // ------------------------------------------------------------ mapa grande
  toggleBigMap() { if (this.panel === 'map') this.closeAll(); else this.openBigMap(); }

  openBigMap() {
    const parch = this.openModal('map', `<button class="x" data-close>✕</button><h2>Mapa del Bosque Encantado</h2>
      <canvas id="bigmap" width="520" height="520"></canvas>
      <p class="small legend"><span style="color:#ffe14a">▲ Tú</span> · <span style="color:#fff">● Perro</span> · <span style="color:#ffd040">◆ Aldeanos</span> · <span style="color:#e33">● Arañas vistas</span> · <span style="color:#d8a040">■ Cofres</span></p>`, 'wide');
    const c = parch.querySelector('#bigmap') as HTMLCanvasElement;
    this.drawMap(c, 0, 0, 200, true);
  }

  private buildMapBackground() {
    const c = document.createElement('canvas');
    c.width = c.height = 200;
    const x = c.getContext('2d')!;
    const img = x.createImageData(200, 200);
    const w = this.g.world;
    for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++) {
      const wx = i - 100, wz = j - 100;
      const hh = w.heightAt(wx, wz);
      let r = 70, gg = 110, b = 50;
      const shade = Math.max(-1, Math.min(1, hh / 8));
      r += shade * 25; gg += shade * 25; b += shade * 15;
      if (Math.max(Math.abs(wx), Math.abs(wz)) > 80) { r = 120 + shade * 40; gg = 115 + shade * 40; b = 105 + shade * 40; }
      if (w.isInWater(wx, wz) || Math.hypot(wx - POND.x, wz - POND.z) < POND.r - 1) { r = 50; gg = 110; b = 160; }
      const k = (j * 200 + i) * 4;
      img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    x.strokeStyle = '#b08a55'; x.lineWidth = 2.5; x.lineCap = 'round';
    for (const p of PATHS) { x.beginPath(); p.forEach(([px, pz], i) => i ? x.lineTo(px + 100, pz + 100) : x.moveTo(px + 100, pz + 100)); x.stroke(); }
    x.fillStyle = 'rgba(200,160,100,0.5)'; x.beginPath(); x.arc(CAMP.x + 100, CAMP.z + 100, CAMP.r, 0, 7); x.fill();
    x.fillStyle = 'rgba(160,160,150,0.5)'; x.beginPath(); x.arc(RUINS.x + 100, RUINS.z + 100, RUINS.r * 0.8, 0, 7); x.fill();
    x.fillStyle = 'rgba(40,30,40,0.45)'; x.beginPath(); x.arc(NEST.x + 100, NEST.z + 100, NEST.r, 0, 7); x.fill();
    return c;
  }

  /** Dibuja el mapa centrado en (cx,cz) mostrando 'span' metros. */
  private drawMap(c: HTMLCanvasElement, cx: number, cz: number, span: number, big: boolean) {
    const x = c.getContext('2d')!;
    const W = c.width, sc = W / span;
    x.save();
    x.clearRect(0, 0, W, W);
    x.imageSmoothingEnabled = true;
    x.drawImage(this.mapBg, cx - span / 2 + 100, cz - span / 2 + 100, span, span, 0, 0, W, W);
    const P = (wx: number, wz: number) => [(wx - cx) * sc + W / 2, (wz - cz) * sc + W / 2] as const;
    const g = this.g;
    const dot = (wx: number, wz: number, r: number, col: string, shape: 'c' | 'd' | 's' = 'c') => {
      const [px, py] = P(wx, wz);
      if (px < -5 || py < -5 || px > W + 5 || py > W + 5) return;
      x.fillStyle = col; x.strokeStyle = 'rgba(0,0,0,0.7)'; x.lineWidth = 1;
      x.beginPath();
      if (shape === 'd') { x.moveTo(px, py - r); x.lineTo(px + r, py); x.lineTo(px, py + r); x.lineTo(px - r, py); x.closePath(); }
      else if (shape === 's') x.rect(px - r, py - r, r * 2, r * 2);
      else x.arc(px, py, r, 0, 7);
      x.fill(); x.stroke();
    };
    if (big) {
      x.font = 'bold 13px Georgia, serif'; x.fillStyle = '#fff8e0'; x.strokeStyle = 'rgba(0,0,0,0.8)'; x.lineWidth = 3; x.textAlign = 'center';
      const label = (t: string, wx: number, wz: number) => { const [px, py] = P(wx, wz); x.strokeText(t, px, py); x.fillText(t, px, py); };
      label('Aldea del Roble', CAMP.x, CAMP.z - 18); label('Lago', POND.x, POND.z - 12); label('Ruinas antiguas', RUINS.x, RUINS.z - 14);
      label('Nido de arañas', NEST.x, NEST.z - 15); label('Montañas', 0, -88);
    }
    const ps = g.player.pos;
    for (const ch of g.chests) if (!ch.opened && (big ? g.state.openedChests.length >= 0 && ch.group.position.distanceTo(ps) < 45 : ch.group.position.distanceTo(ps) < 30)) dot(ch.x, ch.z, big ? 4 : 3, '#d8a040', 's');
    for (const n of g.npcs) dot(n.pos.x, n.pos.z, big ? 5 : 4, '#ffd040', 'd');
    for (const sp of g.spiders) if (sp.alive && (sp.aggro || sp.pos.distanceTo(ps) < 35)) dot(sp.pos.x, sp.pos.z, big ? 4 : 3, '#e33');
    dot(g.dog.pos.x, g.dog.pos.z, big ? 4 : 3, '#ffffff');
    for (const p of this.pings) {
      const [px, py] = P(p.x, p.z);
      x.strokeStyle = `rgba(255,60,60,${1 - p.t / 3})`; x.lineWidth = 2;
      x.beginPath(); x.arc(px, py, 4 + p.t * 10, 0, 7); x.stroke();
    }
    // jugador: flecha
    const [px, py] = P(ps.x, ps.z);
    x.translate(px, py); x.rotate(-g.player.rotY + Math.PI);
    x.fillStyle = '#ffe14a'; x.strokeStyle = '#000'; x.lineWidth = 1.2;
    const s = big ? 8 : 6;
    x.beginPath(); x.moveTo(0, -s); x.lineTo(s * 0.7, s * 0.8); x.lineTo(0, s * 0.4); x.lineTo(-s * 0.7, s * 0.8); x.closePath(); x.fill(); x.stroke();
    x.restore();
    if (!big) { x.strokeStyle = 'rgba(60,40,20,0.9)'; x.lineWidth = 3; x.strokeRect(0, 0, W, W); x.fillStyle = '#fff'; x.font = 'bold 11px Georgia'; x.fillText('N', W / 2 - 4, 12); }
    void WORLD_BOUND;
  }

  ping(x: number, z: number) { this.pings.push({ x, z, t: 0 }); }

  // ------------------------------------------------------------ diálogo
  dialog(name: string, text: string, opts: { label: string; action: () => void }[]) {
    this.modal.classList.add('hidden');
    this.dialogEl.classList.remove('hidden');
    (this.dialogEl.querySelector('.name') as HTMLElement).textContent = name;
    (this.dialogEl.querySelector('.text') as HTMLElement).textContent = text;
    const o = this.dialogEl.querySelector('.opts') as HTMLElement;
    o.innerHTML = '';
    opts.forEach((op, i) => {
      const b = document.createElement('button');
      b.textContent = `${i + 1}. ${op.label}`;
      b.addEventListener('click', () => { sound.ui(); op.action(); });
      o.appendChild(b);
    });
    this.setPanel('dialog');
  }

  closeDialog() { this.dialogEl.classList.add('hidden'); this.closeAll(); }

  // ------------------------------------------------------------ mensajes
  toast(text: string, kind: 'info' | 'good' | 'bad' | 'warn' = 'info', key?: string) {
    if (key) {
      const last = this.toastKeys.get(key) ?? -99;
      if (this.t - last < 2.5) return;
      this.toastKeys.set(key, this.t);
    }
    const el = h(`<div class="toast ${kind}"></div>`);
    el.textContent = text;
    this.toasts.appendChild(el);
    while (this.toasts.children.length > 5) this.toasts.firstElementChild!.remove();
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => el.remove(), 5000);
  }

  banner(title: string, sub: string) {
    const b = this.hud.querySelector('#banner') as HTMLElement;
    b.querySelector('h2')!.textContent = title;
    b.querySelector('p')!.textContent = sub;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }

  floatText(pos: THREE.Vector3, text: string, cls: string) {
    const el = h(`<div class="ft ${cls}"></div>`);
    el.textContent = text;
    this.floatLayer.appendChild(el);
    this.floaters.push({ el, pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 1.8, 0)), t: 0 });
  }

  flash(kind: string) {
    const v = this.root.querySelector('#vignette') as HTMLElement;
    v.classList.remove('hurt'); void v.offsetWidth; v.classList.add(kind);
  }

  saveIcon() {
    const s = this.hud.querySelector('#saveicon') as HTMLElement;
    s.classList.remove('show'); void s.offsetWidth; s.classList.add('show');
  }

  // ------------------------------------------------------------ cada fotograma
  update(dt: number) {
    this.t += dt;
    const g = this.g, s = g.state, p = g.player;
    const set = (k: string, v: number) => { this.bars[k].style.width = `${Math.max(0, Math.min(1, v)) * 100}%`; };
    set('hp', s.hp / s.maxHp); set('st', s.stamina / s.maxStamina); set('hu', s.hunger / 100); set('xp', s.xp / xpForLevel(s.level));
    (this.hud.querySelector('.bar.hp span') as HTMLElement).textContent = `Salud ${Math.ceil(s.hp)}/${s.maxHp}`;
    (this.hud.querySelector('#h-name') as HTMLElement).textContent = s.heroName;
    (this.hud.querySelector('#h-level') as HTMLElement).textContent = `Nv. ${s.level}`;
    (this.hud.querySelector('#money b') as HTMLElement).textContent = String(s.money);
    const night = g.world.nightFactor > 0.5;
    (this.hud.querySelector('#clock') as HTMLElement).textContent = `${night ? '🌙' : '☀️'} ${g.world.clockText()}`;

    const fx: string[] = [];
    if (p.poison > 0) fx.push(`<span class="fx bad">☠️ Veneno ${Math.ceil(p.poison)}s</span>`);
    if (p.dizzy > 0) fx.push(`<span class="fx bad">💫 Mareo ${Math.ceil(p.dizzy)}s</span>`);
    if (p.wellFed > 0) fx.push(`<span class="fx good">🍖 Bien alimentado</span>`);
    if (s.hunger < 20) fx.push(`<span class="fx warn">${s.hunger <= 0 ? '💀 Muriendo de hambre' : '😫 Hambriento'}</span>`);
    if (p.state === 'rest') fx.push(`<span class="fx good">💤 Descansando</span>`);
    if (g.state.gear.espada.dur <= 0) fx.push(`<span class="fx bad">🗡️ Espada rota</span>`);
    if (p.carrying) fx.push(`<span class="fx good">🤗 Cargando a ${esc(s.dogName)}</span>`);
    const fxEl = this.hud.querySelector('#effects') as HTMLElement;
    const fxHtml = fx.join('');
    if (fxEl.innerHTML !== fxHtml) fxEl.innerHTML = fxHtml;

    const v = this.root.querySelector('#vignette') as HTMLElement;
    v.classList.toggle('poison', p.poison > 0);
    v.classList.toggle('low', s.hp / s.maxHp < 0.25 && p.alive);
    const canvas = g.renderer.domElement;
    canvas.style.filter = p.dizzy > 0 ? `hue-rotate(${Math.sin(this.t * 2) * 40}deg) saturate(1.4) blur(${Math.min(1.5, p.dizzy / 6)}px)` : '';

    // tracker de misiones
    const lines = Object.entries(s.quests).filter(([, q]) => q.stage === 1).map(([id]) => {
      const q = QUESTS[id];
      return `<div><b>${q.title}</b><br>${q.ready(g) ? `❗ Vuelve con ${q.giver}` : q.objective(g)}</div>`;
    });
    if (!s.quests.aranas) lines.push('<div><b>Comienzo</b><br>Habla con el Anciano Tobías (◆ amarillo en el mapa)</div>');
    const tr = this.hud.querySelector('#tracker') as HTMLElement;
    const trHtml = lines.join('');
    if (tr.innerHTML !== trHtml) tr.innerHTML = trHtml;

    // habilidad
    const ab = this.hud.querySelector('#ability .cd') as HTMLElement;
    ab.style.height = `${(p.spinCd / SPIN_COOLDOWN) * 100}%`;
    (this.hud.querySelector('#ability') as HTMLElement).classList.toggle('ready', p.spinCd <= 0 && s.stamina >= 12);

    // indicador de interacción
    const pr = this.hud.querySelector('#prompt') as HTMLElement;
    const it = g.currentInteract;
    const prTxt = it ? `${g.input.touch ? '✋' : '[E]'} ${it.label}` : '';
    if (pr.textContent !== prTxt) pr.textContent = prTxt;
    pr.classList.toggle('show', !!it);
    const tbtn = document.getElementById('t-interact');
    if (tbtn) tbtn.classList.toggle('active', !!it);

    (this.hud.querySelector('#hint') as HTMLElement).classList.toggle('show', !g.input.touch && !g.input.locked && this.panel === 'none');

    // minimapa
    this.pings = this.pings.filter((q) => (q.t += dt) < 3);
    this.drawMap(this.mini, p.pos.x, p.pos.z, 70, false);

    // textos flotantes
    const cam = g.camera;
    const w = innerWidth, hh = innerHeight;
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      if (f.t > 1.1) { f.el.remove(); this.floaters.splice(i, 1); continue; }
      const v3 = f.pos.clone(); v3.y += f.t * 0.9;
      v3.project(cam);
      if (v3.z > 1) { f.el.style.display = 'none'; continue; }
      f.el.style.display = '';
      f.el.style.transform = `translate(${(v3.x * 0.5 + 0.5) * w}px, ${(-v3.y * 0.5 + 0.5) * hh}px) translate(-50%,-50%) scale(${f.t < 0.15 ? 0.6 + f.t * 3 : 1})`;
      f.el.style.opacity = String(f.t > 0.7 ? 1 - (f.t - 0.7) / 0.4 : 1);
    }
  }
}
