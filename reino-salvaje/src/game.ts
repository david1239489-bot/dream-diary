import * as THREE from 'three';
import { pixelRatio } from './quality';
import { World } from './world';
import { PostFX } from './post';
import { Input } from './input';
import { Player } from './player';
import { Dog } from './dog';
import { Spider } from './spider';
import { Particles } from './particles';
import { UI } from './ui';
import { sound } from './audio';
import { Chest, NPC, Pickup } from './props';
import { GameState, saveState, xpForLevel } from './state';
import { ITEMS, FRUITS } from './items';
import { talkElder, talkMerchant } from './quests';
import { clamp, damp } from './util';
import {
  APPLE_TREES, CAMPFIRE, CHESTS, ELDER_POS, MERCHANT_POS, POND, SHADOWBERRY_BUSHES, SPIDER_HOMES, PLAYER_SPAWN,
} from './layout';

interface Interactable { label: string; pos: THREE.Vector3; range: number; action: () => void }

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly world: World;
  readonly post: PostFX;
  readonly input: Input;
  readonly particles: Particles;
  readonly ui: UI;
  readonly player: Player;
  readonly dog: Dog;
  readonly spiders: Spider[] = [];
  readonly pickups: Pickup[] = [];
  readonly chests: Chest[] = [];
  readonly npcs: NPC[] = [];
  state!: GameState;
  camYaw = Math.PI;
  camPitch = 0.35;
  camDist = 6.5;
  private camPos = new THREE.Vector3();
  private camAllowed = 6.5;
  private shakeAmt = 0;
  private timer = new THREE.Timer();
  elapsed = 0;
  running = false;
  private autosaveT = 0;
  private interactables: Interactable[] = [];
  currentInteract: Interactable | null = null;
  private combatLevel = 0;
  readonly mobile: boolean;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.mobile = 'ontouchstart' in window || matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.mobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(pixelRatio());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
    this.world = new World(this.scene, this.mobile);
    this.post = new PostFX(this.renderer, this.scene, this.camera, this.mobile);
    this.input = new Input(canvas, uiRoot);
    this.particles = new Particles(this.scene);
    this.ui = new UI(this, uiRoot);
    this.player = new Player(this);
    this.dog = new Dog(this);

    SPIDER_HOMES.forEach((h, i) => this.spiders.push(new Spider(this, h.x, h.z, i === 1 ? 1.45 : 0.9 + Math.random() * 0.25)));
    for (const t of APPLE_TREES) {
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2, d = 1.2 + Math.random() * 1.5;
        this.pickups.push(new Pickup(this, 'manzana', t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, 180, 'Recoger manzana'));
      }
    }
    for (const b of SHADOWBERRY_BUSHES) {
      this.pickups.push(new Pickup(this, 'baya_sombria', b.x, b.z, 300, 'Recoger bayas extrañas'));
      this.world.collision.addCircle(b.x, b.z, 0.5);
    }
    for (const c of CHESTS) this.chests.push(new Chest(this, c.id, c.x, c.z, c.rot, c.coins, c.items));
    this.npcs.push(new NPC(this, 'Anciano Tobías', {
      skin: 0xe0b090, hair: 0xd8d8d0, tunic: 0x4a4a5a, pants: 0x3a3040, boots: 0x2a2018, beard: true, robe: true, hat: 0x3a3448, staff: true, eyes: 0x5a7a5a,
    }, ELDER_POS.x, ELDER_POS.z, 0.6));
    this.npcs.push(new NPC(this, 'Greta la Comerciante', {
      skin: 0xc89070, hair: 0x8a3a1a, tunic: 0x8a5a3a, pants: 0x4a3020, boots: 0x2a1a10, apron: 0xe8dcc0, bandana: 0xa83a2a, hairStyle: 'long', eyes: 0x6a4a2a,
    }, MERCHANT_POS.x, MERCHANT_POS.z, -0.6 + Math.PI));

    addEventListener('resize', () => this.resize());
    this.resize();
    this.input.onLockChange = (locked) => {
      if (!locked && this.running && !this.ui.anyPanelOpen() && !this.input.touch) this.ui.openPause();
    };
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(pixelRatio());
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 72 : 60;
    this.camera.updateProjectionMatrix();
  }

  /** Empezar (nueva partida o cargada). */
  start(state: GameState) {
    this.state = state;
    this.world.timeOfDay = state.timeOfDay;
    this.player.pos.set(state.pos[0], 0, state.pos[2]);
    this.player.pos.y = this.world.heightAt(state.pos[0], state.pos[2]);
    this.player.rotY = state.rotY;
    this.player.state = 'move';
    this.camYaw = state.rotY;
    this.dog.place(state.pos[0] - 1.5, state.pos[2] + 1);
    for (const c of this.chests) c.setOpened(state.openedChests.includes(c.id));
    this.running = true;
    this.ui.showHUD(true);
    sound.start();
  }

  // ------------------------------------------------------------ economía e inventario
  discount() { return clamp(this.state.reputation / 100, 0, 0.2); }

  giveItem(id: string, n = 1, prefix = 'Obtienes', silent = false) {
    const s = this.state;
    s.inventory[id] = (s.inventory[id] ?? 0) + n;
    const it = ITEMS[id];
    if (!silent) { this.ui.toast(`${prefix}: ${it.icon} ${it.name}${n > 1 ? ' x' + n : ''}`, 'good'); sound.pickup(); }
    if (it.type === 'fruta' && !s.discovered.includes(id)) {
      s.discovered.push(id);
      const f = FRUITS.find((x) => x.id === id);
      this.ui.banner('¡Nueva fruta exótica descubierta!', `${it.icon} ${it.name} — ${f?.rarity ?? ''}`);
      this.ui.toast('Mírala en el Libro de descubrimientos (inventario, I)', 'info');
    }
  }

  removeItem(id: string, n = 1) {
    const s = this.state;
    s.inventory[id] = (s.inventory[id] ?? 0) - n;
    if (s.inventory[id] <= 0) delete s.inventory[id];
  }

  /** Comer o beber un objeto del inventario. */
  useItem(id: string) {
    const it = ITEMS[id];
    const s = this.state, p = this.player;
    if (!it?.effect || !(s.inventory[id] > 0)) return;
    if (!p.alive) return;
    if (p.busy && p.state !== 'eat') { this.ui.toast('Ahora no puedes comer', 'warn'); return; }
    const e = it.effect;
    this.removeItem(id, 1);
    p.startEating();
    if (it.type === 'pocion') sound.drink(); else sound.eat();
    if (e.heal) s.hp = Math.min(s.maxHp, s.hp + e.heal);
    if (e.hunger) s.hunger = Math.min(100, s.hunger + e.hunger);
    if (e.stamina) s.stamina = Math.min(s.maxStamina, s.stamina + e.stamina);
    if (e.wellFed) p.wellFed = Math.max(p.wellFed, e.wellFed);
    if (e.cure) { if (p.poison > 0 || p.dizzy > 0) this.ui.toast('El veneno desaparece', 'good'); p.poison = 0; p.dizzy = 0; }
    if (e.poison) { p.poison = Math.max(p.poison, e.poison); this.ui.toast('☠️ ¡Puaj! Era venenosa… te sientes fatal', 'bad'); sound.poison(); }
    if (e.dizzy) { p.dizzy = Math.max(p.dizzy, e.dizzy); this.ui.toast('💫 Todo da vueltas…', 'bad'); }
    if (!e.poison) this.ui.toast(`Consumes ${it.icon} ${it.name}`, 'info');
    if (it.type === 'fruta' && !s.discovered.includes(id)) s.discovered.push(id);
  }

  /** Comer rápido (tecla H): la comida normal que más sacie. */
  quickEat() {
    const s = this.state;
    const foods = Object.keys(s.inventory).filter((id) => ITEMS[id]?.type === 'comida' && s.inventory[id] > 0);
    if (!foods.length) { this.ui.toast('No tienes comida. Cómprala a Greta o recoge manzanas', 'warn'); return; }
    foods.sort((a, b) => (ITEMS[b].effect!.hunger ?? 0) - (ITEMS[a].effect!.hunger ?? 0));
    const need = 100 - s.hunger;
    const pick = foods.find((f) => (ITEMS[f].effect!.hunger ?? 0) <= need + 10) ?? foods[foods.length - 1];
    this.useItem(pick);
  }

  addXP(n: number) {
    const s = this.state;
    s.xp += n;
    while (s.xp >= xpForLevel(s.level)) {
      s.xp -= xpForLevel(s.level);
      s.level++;
      s.maxHp += 10; s.maxStamina += 5;
      s.hp = s.maxHp; s.stamina = s.maxStamina;
      sound.levelUp();
      this.ui.banner(`¡Nivel ${s.level}!`, '+10 salud máxima · +5 resistencia · +2 daño');
      if (s.level === 2 && !s.abilityUnlocked.includes('resist_veneno')) {
        s.abilityUnlocked.push('resist_veneno');
        this.ui.toast('Nueva habilidad: Resistencia al veneno (pasiva)', 'good');
      }
    }
  }

  onEnemyKilled(sp: Spider, byDog: boolean) {
    const s = this.state;
    const coins = Math.round((6 + Math.random() * 7) * sp.scale);
    s.money += coins;
    s.kills++;
    sound.coin();
    this.ui.floatText(sp.pos.clone().setY(sp.pos.y + 1), `+${coins} 🪙`, 'coin');
    this.addXP(Math.round(25 * sp.scale));
    if (Math.random() < 0.65) this.giveItem('seda_arana', 1, 'Botín');
    if (Math.random() < (sp.scale > 1.2 ? 1 : 0.25)) this.giveItem('colmillo_arana', 1, 'Botín');
    const q = s.quests.aranas;
    if (q && q.stage === 1) {
      q.kills++;
      if (q.kills === 3) this.ui.toast('¡Objetivo cumplido! Vuelve con el Anciano Tobías', 'good');
      else if (q.kills < 3) this.ui.toast(`Arañas eliminadas: ${q.kills}/3`, 'info');
    }
    if (byDog) this.ui.toast(`¡${s.dogName} ha derrotado a la araña!`, 'good');
  }

  onPlayerDeath() {
    this.ui.toast('Has caído…', 'bad');
    setTimeout(() => this.ui.showDeath(), 1800);
  }

  respawnAtCamp() {
    const s = this.state;
    const lost = Math.floor(s.money * 0.2);
    s.money -= lost;
    this.player.revive(CAMPFIRE.x + 2, CAMPFIRE.z + 3);
    this.dog.place(CAMPFIRE.x + 3, CAMPFIRE.z + 4);
    for (const sp of this.spiders) if (sp.alive) sp.respawn();
    this.ui.toast(`Despiertas junto a la hoguera. Perdiste ${lost} monedas.`, 'warn');
    this.save(true);
  }

  save(silent = false) {
    const s = this.state, p = this.player;
    if (!p.alive) return false;
    s.pos = [p.pos.x, p.pos.y, p.pos.z];
    s.rotY = p.rotY;
    s.timeOfDay = this.world.timeOfDay;
    const ok = saveState(s);
    if (!silent) this.ui.toast(ok ? '💾 Partida guardada' : 'No se pudo guardar (¿navegador en modo privado?)', ok ? 'good' : 'bad');
    else if (ok) this.ui.saveIcon();
    return ok;
  }

  shake(n: number) { this.shakeAmt = Math.max(this.shakeAmt, n); }
  pingMap(pos: THREE.Vector3) { this.ui.ping(pos.x, pos.z); }

  findPickupForDog(from: THREE.Vector3, range: number) {
    let best: Pickup | null = null, bd = range;
    for (const p of this.pickups) {
      if (!p.available) continue;
      const d = Math.hypot(p.x - from.x, p.z - from.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  // ------------------------------------------------------------ interacción
  private gatherInteractables() {
    const list: Interactable[] = [];
    const s = this.state;
    for (const n of this.npcs) {
      list.push({ label: `Hablar con ${n.name}`, pos: n.pos, range: 2.6, action: () => {
        n.talking = true;
        if (n.name.startsWith('Anciano')) talkElder(this); else talkMerchant(this);
      } });
    }
    for (const p of this.pickups) {
      if (!p.available) continue;
      list.push({ label: p.label, pos: new THREE.Vector3(p.x, 0, p.z), range: p.item === 'baya_sombria' ? 2 : 1.6, action: () => {
        const it = p.take();
        if (it) this.giveItem(it, 1, 'Recoges');
      } });
    }
    for (const c of this.chests) {
      if (c.opened) continue;
      list.push({ label: 'Abrir cofre', pos: c.group.position, range: 1.9, action: () => {
        c.setOpened(true);
        s.openedChests.push(c.id);
        s.money += c.coins;
        sound.chest();
        this.ui.toast(`Cofre: +${c.coins} 🪙`, 'good');
        for (const [it, n] of Object.entries(c.items)) this.giveItem(it, n, 'Cofre');
        this.addXP(15);
        this.particles.burst(c.group.position.clone().setY(c.group.position.y + 0.8), 0xffd040, 20, 3, 0.7, 6, 0.8);
      } });
    }
    if (this.dog.mode !== 'carried') {
      list.push({ label: `Acariciar a ${s.dogName}`, pos: this.dog.pos, range: 1.8, action: () => this.dog.command('pet') });
    }
    this.interactables = list;
  }

  private updateInteraction() {
    const p = this.player;
    this.gatherInteractables();
    let best: Interactable | null = null, bd = Infinity;
    const f = p.forward;
    for (const it of this.interactables) {
      const dx = it.pos.x - p.pos.x, dz = it.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > it.range) continue;
      // preferir lo que está delante
      const score = d - (d > 0.01 ? (dx * f.x + dz * f.z) / d : 0) * 0.6;
      if (score < bd) { bd = score; best = it; }
    }
    this.currentInteract = p.alive && !p.busy ? best : null;
    if (this.currentInteract && this.input.take('interact')) {
      if (p.state === 'rest') p.state = 'move';
      this.currentInteract.action();
    }
  }

  // ------------------------------------------------------------ bucle principal
  private frame() {
    this.timer.update();
    const dt = Math.min(0.05, this.timer.getDelta());
    if (!this.running) {
      // Pantalla de título: la cámara gira lentamente sobre el campamento
      this.elapsed += dt;
      const a = this.elapsed * 0.05;
      this.camera.position.set(Math.sin(a) * 26, 10, 10 + Math.cos(a) * 26);
      this.camera.lookAt(0, 1, 8);
      this.world.update(dt * 0.3, this.elapsed, new THREE.Vector3(0, 0, 8));
      for (const n of this.npcs) n.update(dt);
      this.post.setNight(this.world.nightFactor, this.scene);
    this.post.render();
      return;
    }
    const paused = this.ui.isPaused();
    if (!paused) this.step(dt);
    this.updateCamera(paused ? 0 : dt);
    this.post.setNight(this.world.nightFactor, this.scene);
    this.post.render();
    this.input.endFrame();
  }

  private step(dt: number) {
    const inp = this.input, s = this.state;
    this.elapsed += dt;
    s.playTime += dt;

    // Menús (funcionan aunque no se mueva el jugador)
    if (inp.take('inventory')) this.ui.toggleInventory();
    if (inp.take('quests')) this.ui.toggleQuests();
    if (inp.take('dog')) this.ui.toggleDogMenu();
    if (inp.take('map')) this.ui.toggleBigMap();
    if (inp.take('pause')) { if (this.ui.anyPanelOpen()) this.ui.closeAll(); else this.ui.openPause(); }
    if (inp.take('eat') && inp.enabled) this.quickEat();

    if (inp.enabled) this.updateInteraction(); else this.currentInteract = null;

    this.player.update(dt);
    this.dog.update(dt);
    for (const sp of this.spiders) sp.update(dt);
    for (const n of this.npcs) n.update(dt);
    for (const p of this.pickups) p.update(dt, this.elapsed);
    for (const c of this.chests) c.update(dt);
    this.world.update(dt, this.elapsed, this.player.pos);
    this.particles.update(dt);

    // Música de combate si hay arañas persiguiéndote
    const inCombat = this.spiders.some((sp) => sp.alive && sp.aggro && sp.pos.distanceTo(this.player.pos) < 20);
    this.combatLevel = damp(this.combatLevel, inCombat ? 1 : 0, 1.5, dt);
    sound.combat = this.combatLevel;
    const waterDist = Math.hypot(this.player.pos.x - POND.x, this.player.pos.z - POND.z) - POND.r;
    sound.update(this.world.nightFactor, Math.max(0, waterDist), dt);

    this.autosaveT += dt;
    if (this.autosaveT > 45) { this.autosaveT = 0; this.save(true); }
    this.ui.update(dt);
  }

  private updateCamera(dt: number) {
    const inp = this.input, p = this.player;
    const sens = 0.0024;
    if (inp.enabled) {
      this.camYaw -= inp.lookDX * sens;
      this.camPitch = clamp(this.camPitch + inp.lookDY * sens, -0.35, 1.2);
      this.camDist = clamp(this.camDist + inp.zoom * 0.6, 3, 11);
    }
    const target = new THREE.Vector3(p.pos.x, p.pos.y + 1.6, p.pos.z);
    const cp = Math.cos(this.camPitch);
    const want = new THREE.Vector3(
      target.x - Math.sin(this.camYaw) * cp * this.camDist,
      target.y + Math.sin(this.camPitch) * this.camDist,
      target.z - Math.cos(this.camYaw) * cp * this.camDist,
    );
    // no meter la cámara bajo el suelo ni dentro de los árboles: se acerca al jugador
    const dir = want.clone().sub(target);
    const full = dir.length();
    dir.divideScalar(full);
    let allowed = full;
    for (let t = 0.8; t <= full; t += 0.25) {
      if (this.world.occludes(target.x + dir.x * t, target.y + dir.y * t, target.z + dir.z * t)) { allowed = Math.max(1.2, t - 0.35); break; }
    }
    this.camAllowed = allowed < this.camAllowed || dt === 0 ? allowed : damp(this.camAllowed, allowed, 3, dt);
    want.copy(target).addScaledVector(dir, this.camAllowed);
    const gy = this.world.heightAt(want.x, want.z) + 0.3;
    if (want.y < gy) want.y = gy;
    if (this.camPos.lengthSq() === 0 || dt === 0) this.camPos.copy(want);
    else this.camPos.lerp(want, 1 - Math.exp(-25 * dt));
    this.camera.position.copy(this.camPos);
    if (this.shakeAmt > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmt;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeAmt;
      this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.5);
    }
    this.camera.lookAt(target);
    // mareo: la cámara se balancea
    if (p.dizzy > 0) {
      const k = Math.min(1, p.dizzy / 3);
      this.camera.rotateZ(Math.sin(this.elapsed * 1.3) * 0.18 * k);
      this.camera.fov = (innerWidth < innerHeight ? 72 : 60) + Math.sin(this.elapsed * 2.1) * 6 * k;
      this.camera.updateProjectionMatrix();
    } else if (this.camera.fov !== (innerWidth < innerHeight ? 72 : 60)) {
      this.camera.fov = innerWidth < innerHeight ? 72 : 60;
      this.camera.updateProjectionMatrix();
    }
  }

  newGameSpawn() { return PLAYER_SPAWN; }
}
