import * as THREE from 'three';
import { buildHuman, HumanRig } from './models';
import { applyPose, ease, gait, neutralPose, seg } from './anim';
import { angleDiff, clamp, dampAngle } from './util';
import { GEAR } from './items';
import { sound } from './audio';
import type { Game } from './game';
import type { Spider } from './spider';

type PState = 'move' | 'attack' | 'heavy' | 'spin' | 'dodge' | 'hurt' | 'dead' | 'rest' | 'eat';

interface AttackDef { dur: number; hits: number[]; range: number; arc: number; mult: number; stamina: number; stagger: boolean }

const LIGHT: AttackDef[] = [
  { dur: 0.42, hits: [0.17], range: 2.4, arc: 1.25, mult: 1, stamina: 8, stagger: false },
  { dur: 0.42, hits: [0.17], range: 2.4, arc: 1.25, mult: 1.1, stamina: 8, stagger: false },
  { dur: 0.6, hits: [0.3], range: 2.6, arc: 1.0, mult: 1.6, stamina: 10, stagger: true },
];
const HEAVY: AttackDef = { dur: 0.9, hits: [0.52], range: 2.8, arc: 1.1, mult: 2.4, stamina: 22, stagger: true };
const SPIN: AttackDef = { dur: 0.75, hits: [0.25, 0.5], range: 3.2, arc: Math.PI, mult: 1.2, stamina: 25, stagger: true };
export const SPIN_COOLDOWN = 6;

export class Player {
  readonly rig: HumanRig;
  readonly pos = new THREE.Vector3();
  rotY = 0;
  vy = 0;
  onGround = true;
  state: PState = 'move';
  t = 0;
  combo = 0;
  private queued = false;
  private hitsDone = 0;
  private atk: AttackDef = LIGHT[0];
  blocking = false;
  private stamDelay = 0;
  iframes = 0;
  poison = 0; dizzy = 0; wellFed = 0;
  spinCd = 0;
  carrying = false;
  private phase = 0;
  speedNow = 0;
  private lastStepSign = 0;
  private dodgeDir = new THREE.Vector3();
  private knock = new THREE.Vector3();
  private hurtFlash = 0;
  deathT = 0;
  private wasAir = false;

  constructor(private game: Game) {
    this.rig = buildHuman({
      skin: 0xeec4a0, hair: 0x18161a, tunic: 0x2a2a30, pants: 0x2c2a2e, boots: 0x2a1c14,
      cape: 0x121216, armed: true, armor: 'dark', eyes: 0x4a6a8a,
    });
    game.scene.add(this.rig.root);
  }

  get forward() { return new THREE.Vector3(Math.sin(this.rotY), 0, Math.cos(this.rotY)); }
  get alive() { return this.state !== 'dead'; }
  get busy() { return this.state !== 'move' && this.state !== 'rest'; }

  private useStamina(n: number) {
    const s = this.game.state;
    if (s.stamina < n * 0.5) { this.game.ui.toast('Estás agotado: espera a recuperar resistencia', 'warn', 'stam'); return false; }
    s.stamina = Math.max(0, s.stamina - n);
    this.stamDelay = 0.8;
    return true;
  }

  update(dt: number) {
    const g = this.game, s = g.state, inp = g.input;
    this.t += dt;
    this.spinCd = Math.max(0, this.spinCd - dt);
    this.iframes = Math.max(0, this.iframes - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);

    // ---- Estados de salud
    if (this.state !== 'dead') this.updateSurvival(dt);

    const canAct = g.input.enabled && this.state !== 'dead';
    let mv = canAct ? inp.move : { x: 0, y: 0 };
    if (this.dizzy > 0) {
      // Mareo: los controles se tuercen un poco
      const w = Math.sin(this.t * 1.7) * 0.6 * Math.min(1, this.dizzy / 3);
      mv = { x: mv.x * Math.cos(w) - mv.y * Math.sin(w), y: mv.x * Math.sin(w) + mv.y * Math.cos(w) };
    }
    const moving = Math.hypot(mv.x, mv.y) > 0.1;
    const yaw = g.camYaw;
    // dirección en el mundo según la cámara
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const wishX = mv.x * -fz + mv.y * fx, wishZ = mv.x * fx + mv.y * fz;

    this.blocking = canAct && inp.block && !this.carrying && (this.state === 'move') && g.state.gear.escudo.dur >= 0;

    // ---- Entrada de acciones
    if (canAct && this.state === 'rest' && (moving || inp.take('rest') || inp.take('jump'))) {
      this.state = 'move'; g.ui.toast('Te levantas', 'info');
    }
    if (canAct && (this.state === 'move')) {
      if (inp.take('attack')) this.tryAttack('light');
      else if (inp.take('heavy')) this.tryAttack('heavy');
      else if (inp.take('ability')) this.tryAttack('spin');
      else if (inp.take('dodge')) this.tryDodge(wishX, wishZ, moving);
      else if (inp.take('jump') && this.onGround && !this.carrying) {
        if (this.useStamina(6)) { this.vy = 6.6; this.onGround = false; sound.jump(); }
      } else if (inp.take('rest')) this.tryRest();
    } else if (canAct && (this.state === 'attack') && inp.take('attack')) {
      if (this.t > this.atk.dur * 0.35) this.queued = true;
    }

    // ---- Movimiento
    let speed = 0;
    let runCost = 0;
    if (this.state === 'move') {
      if (moving) {
        const wantRun = inp.run && !this.carrying && !this.blocking && s.stamina > 1;
        speed = this.carrying ? 2.8 : this.blocking ? 1.8 : wantRun ? 7.2 : 3.9;
        if (wantRun) runCost = 14;
        const targetRot = Math.atan2(wishX, wishZ);
        if (!this.blocking) this.rotY = dampAngle(this.rotY, targetRot, 12, dt);
        const l = Math.hypot(wishX, wishZ);
        this.pos.x += (wishX / l) * speed * Math.min(1, l) * dt;
        this.pos.z += (wishZ / l) * speed * Math.min(1, l) * dt;
      }
      if (this.blocking) this.rotY = dampAngle(this.rotY, yaw, 14, dt);
    } else if (this.state === 'dodge') {
      const k = 1 - seg(this.t, 0.25, 0.5);
      this.pos.addScaledVector(this.dodgeDir, 10 * k * dt);
      if (this.t > 0.5) this.state = 'move';
    } else if (this.state === 'attack' || this.state === 'heavy' || this.state === 'spin') {
      this.updateAttack(dt);
    } else if (this.state === 'hurt') {
      if (this.t > 0.35) this.state = 'move';
    } else if (this.state === 'eat') {
      if (this.t > 0.9) this.state = 'move';
    } else if (this.state === 'dead') {
      this.deathT += dt;
    }
    if (runCost > 0) { s.stamina = Math.max(0, s.stamina - runCost * dt); this.stamDelay = 0.5; }
    this.speedNow = speed;

    // empujón al recibir golpes
    this.pos.addScaledVector(this.knock, dt);
    this.knock.multiplyScalar(Math.exp(-8 * dt));

    // ---- Gravedad, suelo y colisiones
    g.world.collision.resolve(this.pos, 0.4);
    const ground = g.world.heightAt(this.pos.x, this.pos.z);
    this.vy -= 20 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= ground) {
      if (!this.onGround && this.wasAir && this.vy < -4) sound.land();
      this.pos.y = ground; this.vy = 0; this.onGround = true;
    } else if (this.pos.y > ground + 0.05) this.onGround = false;
    this.wasAir = !this.onGround;

    // ---- Animación
    this.animate(dt, moving ? speed : 0);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.rotY;
  }

  private updateSurvival(dt: number) {
    const s = this.game.state;
    const runningHungry = this.speedNow > 5 ? 0.22 : 0.11;
    s.hunger = Math.max(0, s.hunger - runningHungry * dt);
    // resistencia
    this.stamDelay -= dt;
    if (this.stamDelay <= 0 && !this.blocking) {
      let regen = this.state === 'rest' ? 45 : 24;
      if (s.hunger < 20) regen *= 0.5;
      s.stamina = Math.min(s.maxStamina, s.stamina + regen * dt);
    }
    // salud
    if (s.hunger <= 0) { this.damageRaw(1.2 * dt, 'hambre'); }
    else if (this.poison <= 0) {
      let regen = 0;
      if (s.hunger > 60) regen += 0.5;
      if (this.wellFed > 0) regen += 1.5;
      if (this.state === 'rest') regen += 3;
      s.hp = Math.min(s.maxHp, s.hp + regen * dt);
    }
    if (this.poison > 0) {
      this.poison -= dt;
      this.damageRaw(2.2 * dt, 'veneno');
      if (Math.random() < dt * 4) this.game.particles.burst(this.pos.clone().setY(this.pos.y + 1.2), 0x70e040, 1, 0.6, 0.8, -1, 0.8, 0.5);
    }
    this.dizzy = Math.max(0, this.dizzy - dt);
    this.wellFed = Math.max(0, this.wellFed - dt);
  }

  /** Daño directo (veneno, hambre). */
  damageRaw(n: number, cause: string) {
    const s = this.game.state;
    s.hp -= n;
    if (s.hp <= 0) { s.hp = 0; this.die(cause); }
  }

  private tryRest() {
    const g = this.game;
    const near = g.spiders.some((sp) => sp.alive && sp.pos.distanceTo(this.pos) < 18);
    if (near) { g.ui.toast('No puedes descansar con enemigos cerca', 'warn'); return; }
    this.state = 'rest'; this.t = 0;
    g.ui.toast('Descansas… recuperas salud y resistencia (R o moverte para levantarte)', 'info');
    g.dog.onPlayerRest();
  }

  private tryDodge(wx: number, wz: number, moving: boolean) {
    if (this.carrying) return;
    if (!this.useStamina(20)) return;
    if (moving) this.dodgeDir.set(wx, 0, wz).normalize();
    else this.dodgeDir.copy(this.forward).negate();
    this.rotY = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
    if (!moving) this.rotY += Math.PI; // paso atrás mirando al frente
    this.state = 'dodge'; this.t = 0; this.iframes = 0.38;
    sound.dodge();
  }

  private tryAttack(kind: 'light' | 'heavy' | 'spin') {
    const g = this.game;
    if (this.carrying) { g.ui.toast(`Suelta a ${g.state.dogName} para pelear (menú del perro, G)`, 'warn'); return; }
    if (kind === 'spin') {
      if (this.spinCd > 0) { g.ui.toast(`Ataque giratorio en recarga (${this.spinCd.toFixed(1)} s)`, 'warn', 'spin'); return; }
      if (!this.useStamina(SPIN.stamina)) return;
      this.atk = SPIN; this.state = 'spin'; this.spinCd = SPIN_COOLDOWN;
    } else if (kind === 'heavy') {
      if (!this.useStamina(HEAVY.stamina)) return;
      this.atk = HEAVY; this.state = 'heavy';
    } else {
      const a = LIGHT[this.combo];
      if (!this.useStamina(a.stamina)) return;
      this.atk = a; this.state = 'attack';
    }
    this.t = 0; this.hitsDone = 0; this.queued = false;
    // Ayuda de puntería: girar hacia el enemigo cercano que está delante
    const target = this.nearestEnemy(4.5, 1.2);
    if (target) this.rotY = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
    if (kind !== 'heavy') sound.swing(kind === 'spin');
  }

  private nearestEnemy(range: number, arc: number): Spider | null {
    let best: Spider | null = null, bd = range;
    for (const sp of this.game.spiders) {
      if (!sp.alive) continue;
      const d = sp.pos.distanceTo(this.pos);
      if (d > bd) continue;
      const ang = Math.atan2(sp.pos.x - this.pos.x, sp.pos.z - this.pos.z);
      if (Math.abs(angleDiff(this.rotY, ang)) > arc) continue;
      best = sp; bd = d;
    }
    return best;
  }

  private updateAttack(dt: number) {
    const a = this.atk;
    // un pequeño paso hacia adelante al golpear
    if (this.t < a.dur * 0.5 && this.state !== 'spin') this.pos.addScaledVector(this.forward, 1.2 * dt);
    while (this.hitsDone < a.hits.length && this.t >= a.hits[this.hitsDone] * (a.dur / a.dur)) {
      this.doHit(a);
      this.hitsDone++;
      if (this.state === 'heavy') sound.swing(true);
    }
    if (this.t >= a.dur) {
      if (this.state === 'attack' && this.queued && this.combo < 2) {
        this.combo++;
        this.state = 'move';
        this.tryAttack('light');
        if ((this.state as PState) !== 'attack') this.combo = 0;
      } else {
        this.state = 'move';
        this.combo = 0;
      }
    }
  }

  private doHit(a: AttackDef) {
    const g = this.game, s = g.state;
    const gear = s.gear.espada;
    const broken = gear.dur <= 0;
    let base = GEAR.espada.stat(gear.level) + (s.level - 1) * 2;
    if (broken) base *= 0.35;
    let any = false;
    for (const sp of g.spiders) {
      if (!sp.alive) continue;
      const d = sp.pos.distanceTo(this.pos);
      if (d > a.range + sp.radius * 0.6) continue;
      const ang = Math.atan2(sp.pos.x - this.pos.x, sp.pos.z - this.pos.z);
      if (Math.abs(angleDiff(this.rotY, ang)) > a.arc) continue;
      const crit = Math.random() < 0.15 + (this.combo === 2 ? 0.1 : 0);
      const dmg = Math.round(base * a.mult * (crit ? 2 : 1) * (0.9 + Math.random() * 0.2));
      sp.takeHit(dmg, this.pos, a.stagger || crit, crit);
      any = true;
    }
    if (any) {
      gear.dur = Math.max(0, gear.dur - 1);
      if (gear.dur === 0) g.ui.toast('¡Tu espada está rota! Hace muy poco daño. Repárala en la tienda.', 'bad', 'broken');
      else if (gear.dur === 20) g.ui.toast('Tu espada está muy desgastada', 'warn');
      g.shake(0.15);
    }
  }

  /** Un enemigo intenta golpear al jugador. */
  receiveHit(dmg: number, from: THREE.Vector3, opts: { blockable: boolean; poison?: number; knock?: number }): 'dodged' | 'blocked' | 'hit' | 'none' {
    const g = this.game, s = g.state;
    if (this.state === 'dead') return 'none';
    if (this.iframes > 0) { g.ui.floatText(this.pos, '¡Esquivado!', 'dodge'); return 'dodged'; }
    const toEnemy = Math.atan2(from.x - this.pos.x, from.z - this.pos.z);
    const facing = Math.abs(angleDiff(this.rotY, toEnemy)) < 1.4;
    if (this.blocking && facing && opts.blockable) {
      const sh = s.gear.escudo;
      const pct = sh.dur > 0 ? GEAR.escudo.stat(sh.level) / 100 : 0.3;
      const taken = dmg * (1 - pct);
      s.stamina -= dmg * 1.3;
      this.stamDelay = 0.8;
      sh.dur = Math.max(0, sh.dur - 1);
      if (sh.dur === 0) g.ui.toast('¡Tu escudo está roto! Repáralo en la tienda.', 'bad', 'broken-sh');
      sound.block();
      g.particles.burst(this.pos.clone().add(this.forward.multiplyScalar(0.6)).setY(this.pos.y + 1.2), 0xffe080, 10, 4, 0.6, 6, 0.3);
      if (s.stamina <= 0) {
        s.stamina = 0;
        g.ui.floatText(this.pos, '¡Guardia rota!', 'bad');
        this.applyDamage(taken + dmg * 0.3, from, opts.knock ?? 3);
        return 'hit';
      }
      s.hp = Math.max(1, s.hp - taken);
      g.ui.floatText(this.pos, 'Bloqueado', 'block');
      this.knock.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize().multiplyScalar(2);
      return 'blocked';
    }
    if (this.blocking && !opts.blockable) g.ui.floatText(this.pos, '¡No se puede bloquear!', 'bad');
    this.applyDamage(dmg, from, opts.knock ?? 4);
    if (opts.poison && Math.random() < opts.poison) {
      if (s.abilityUnlocked.includes('resist_veneno') && Math.random() < 0.5) return 'hit';
      if (this.poison <= 0) g.ui.toast('¡Estás envenenado! Come sopa o usa un antídoto', 'bad');
      this.poison = Math.max(this.poison, 7);
      sound.poison();
    }
    return 'hit';
  }

  private applyDamage(dmg: number, from: THREE.Vector3, knock: number) {
    const g = this.game, s = g.state;
    s.hp -= dmg;
    g.ui.floatText(this.pos, `-${Math.round(dmg)}`, 'hurt');
    g.ui.flash('hurt');
    sound.hurt();
    g.shake(0.3);
    this.hurtFlash = 0.2;
    g.particles.burst(this.pos.clone().setY(this.pos.y + 1.2), 0xb01818, 8, 2.5, 0.7);
    this.knock.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize().multiplyScalar(knock);
    if (s.hp <= 0) { s.hp = 0; this.die('combate'); return; }
    // los golpes interrumpen tus ataques (menos el giro)
    if (this.state !== 'spin') { this.state = 'hurt'; this.t = 0; this.combo = 0; }
  }

  private die(_cause: string) {
    if (this.state === 'dead') return;
    this.state = 'dead'; this.t = 0; this.deathT = 0;
    this.poison = 0;
    this.game.onPlayerDeath();
  }

  revive(x: number, z: number) {
    const s = this.game.state;
    this.state = 'move';
    this.pos.set(x, this.game.world.heightAt(x, z), z);
    s.hp = s.maxHp * 0.6; s.stamina = s.maxStamina; s.hunger = Math.max(s.hunger, 40);
    this.poison = 0; this.dizzy = 0;
    this.rig.pivot.rotation.set(0, 0, 0);
  }

  startEating() { if (this.state === 'move' || this.state === 'rest') { this.state = 'eat'; this.t = 0; } }

  // ------------------------------------------------------------ animación
  private animate(dt: number, speed: number) {
    const p = neutralPose();
    const r = this.rig;
    let k = 14;
    const t = this.t;
    // respiración
    p.torsoRX = Math.sin(this.t * 2) * 0.02;
    if (this.state === 'move') {
      if (speed > 0) {
        this.phase += dt * (speed > 5 ? 11 : 8);
        gait(p, this.phase, speed > 5 ? 2 : 1);
        const sign = Math.sign(Math.sin(this.phase));
        if (sign !== this.lastStepSign && this.onGround) { sound.footstep(speed > 5); this.lastStepSign = sign; }
      }
      if (!this.onGround) {
        p.legLX = -0.7; p.legRX = 0.3; p.shinLX = 0.9; p.shinRX = 0.6; p.armLX = -0.6; p.armRX = -0.4;
      }
      if (this.blocking) {
        p.armLX = -1.35; p.armLZ = -0.45; p.foreLX = -0.5; p.torsoRX = 0.12; p.legLX = -0.2; p.legRX = 0.25;
      }
      if (this.carrying) {
        p.armLX = p.armRX = -1.0; p.foreLX = p.foreRX = -0.9; p.armLZ = -0.15; p.armRZ = 0.15;
      }
    } else if (this.state === 'attack') {
      k = 30;
      const a = this.atk;
      const w = ease(seg(t, 0, a.dur * 0.35)), st = ease(seg(t, a.dur * 0.3, a.dur * 0.55)), rec = ease(seg(t, a.dur * 0.6, a.dur));
      if (this.combo === 0) {
        p.armRX = -0.2 - w * 2.3 + st * 1.9 + rec * 0.6; p.armRZ = -0.1 - w * 0.6 + st * 1.2 - rec * 0.5;
        p.torsoRY = -w * 0.6 + st * 1.3 - rec * 0.7; p.foreRX = -0.3 - w * 0.4 + st * 0.4;
      } else if (this.combo === 1) {
        p.armRX = -0.2 - w * 1.3 + rec * 1.3; p.armRZ = -0.1 + w * 1.1 - st * 2.1 + rec * 1.0;
        p.torsoRY = w * 0.8 - st * 1.6 + rec * 0.8; p.foreRX = -0.6;
      } else {
        p.armRX = -0.2 - w * 2.9 + st * 2.6 + rec * 0.5; p.foreRX = -0.3 - w * 0.5 + st * 0.5;
        p.torsoRX = -w * 0.25 + st * 0.45 - rec * 0.2; p.pivotY = 0.95 - st * 0.12 + rec * 0.12;
        p.legLX = -0.5 * st; p.legRX = 0.4 * st; p.shinRX = 0.4 * st;
      }
      p.armLX = -0.3; p.armLZ = 0.3;
      this.trail(st > 0 && st < 1 ? 1 - Math.abs(st - 0.5) * 2 : 0, this.combo === 1 ? -1 : 1);
    } else if (this.state === 'heavy') {
      k = 25;
      const a = this.atk;
      const w = ease(seg(t, 0, a.dur * 0.5)), st = ease(seg(t, a.dur * 0.5, a.dur * 0.65)), rec = ease(seg(t, a.dur * 0.7, a.dur));
      p.armRX = -0.2 - w * 3.0 + st * 2.8 + rec * 0.4; p.foreRX = -0.3 - w * 0.6 + st * 0.6;
      p.armLX = -0.2 - w * 2.4 + st * 2.2; p.armLZ = -0.3 * w;
      p.torsoRX = -w * 0.35 + st * 0.6 - rec * 0.25; p.pivotY = 0.95 - w * 0.12 - st * 0.1 + rec * 0.22;
      p.legLX = -0.6 * (w + st) * 0.5; p.legRX = 0.5 * (w + st) * 0.5; p.shinRX = 0.6 * w;
      this.trail(st > 0 && st < 1 ? 1 : 0, 1);
    } else if (this.state === 'spin') {
      k = 40;
      const u = seg(t, 0.05, this.atk.dur * 0.85);
      p.pivotRY = -ease(u) * Math.PI * 2;
      p.armRX = -0.3; p.armRZ = -1.4; p.foreRX = -0.2; p.armLZ = 0.9; p.pivotY = 0.88;
      this.trail(u > 0 && u < 1 ? 1 : 0, 1);
      r.pivot.rotation.y = p.pivotRY; // sin suavizado para que gire completo
    } else if (this.state === 'dodge') {
      k = 40;
      const u = ease(seg(t, 0, 0.45));
      p.pivotRX = u * Math.PI * 2; p.pivotY = 0.95 - Math.sin(u * Math.PI) * 0.45;
      p.legLX = p.legRX = -1.6 * Math.sin(u * Math.PI); p.shinLX = p.shinRX = 2 * Math.sin(u * Math.PI);
      p.armLX = p.armRX = -1.2 * Math.sin(u * Math.PI);
      r.pivot.rotation.x = p.pivotRX;
    } else if (this.state === 'hurt') {
      k = 25;
      p.torsoRX = -0.45; p.headRX = -0.3; p.armLX = 0.4; p.armRX = 0.4; p.pivotY = 0.9;
    } else if (this.state === 'dead') {
      k = 5;
      p.pivotRX = -Math.PI / 2; p.pivotY = 0.25; p.armLZ = 1.2; p.armRZ = -1.2; p.headRY = 0.4;
    } else if (this.state === 'rest') {
      k = 6;
      p.pivotY = 0.42; p.legLX = p.legRX = -1.45; p.shinLX = p.shinRX = 0.1;
      p.armLX = p.armRX = -0.35; p.foreLX = p.foreRX = -0.5; p.torsoRX = -0.12 + Math.sin(this.t * 1.2) * 0.03;
      p.headRX = 0.1;
    } else if (this.state === 'eat') {
      k = 18;
      const u = Math.sin(seg(t, 0, 0.9) * Math.PI);
      p.armRX = -1.9 * u; p.foreRX = -1.5 * u; p.armRZ = 0.3 * u; p.headRX = 0.15 * u;
    }
    if (this.state !== 'spin') p.pivotRY = 0;
    if (this.state !== 'dodge' && this.state !== 'dead') { r.pivot.rotation.x = p.pivotRX; }
    applyPose(r, p, k, dt);
    if (this.state !== 'attack' && this.state !== 'heavy' && this.state !== 'spin') this.trail(0, 1);
    // parpadeo rojo al recibir daño
    for (const m of r.hurtMats) m.emissive.setRGB(this.hurtFlash * 3, 0, 0);
    r.sword!.visible = !this.carrying;
    r.shield!.visible = !this.carrying;
  }

  private trail(intensity: number, dir: number) {
    const tr = this.rig.swordTrail!;
    (tr.material as THREE.MeshBasicMaterial).opacity = clamp(intensity, 0, 1) * 0.45;
    tr.scale.x = dir;
  }
}
