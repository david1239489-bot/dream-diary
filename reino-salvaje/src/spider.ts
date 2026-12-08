import * as THREE from 'three';
import { buildSpider, SpiderRig } from './models';
import { angleDiff, dampAngle, damp } from './util';
import { sound } from './audio';
import type { Game } from './game';

type SState = 'patrol' | 'chase' | 'bite' | 'lungeWindup' | 'lunge' | 'hurt' | 'dead' | 'return' | 'recover';

/** Barra de vida que flota sobre el enemigo. */
export class HealthBar {
  readonly group = new THREE.Group();
  private fill: THREE.Sprite;
  constructor(width = 1.1) {
    const bg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x1a0a0a, depthTest: false, transparent: true, opacity: 0.8 }));
    bg.scale.set(width + 0.06, 0.16, 1);
    this.fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xd83030, depthTest: false }));
    this.fill.center.set(0, 0.5);
    this.fill.position.x = -width / 2;
    this.fill.scale.set(width, 0.1, 1);
    this.width = width;
    bg.renderOrder = 998; this.fill.renderOrder = 999;
    this.group.add(bg, this.fill);
  }
  private width: number;
  set(frac: number) { this.fill.scale.x = Math.max(0.0001, this.width * frac); }
}

export class Spider {
  readonly rig: SpiderRig;
  readonly pos = new THREE.Vector3();
  rotY = 0;
  hp: number; maxHp: number;
  state: SState = 'patrol';
  t = 0;
  private stateT = 0;
  readonly home: THREE.Vector3;
  private patrolTarget = new THREE.Vector3();
  private biteCd = 1;
  private lungeCd = 3;
  aggro = false;
  private respawnT = 0;
  private bar = new HealthBar();
  private barShow = 0;
  private phase = Math.random() * 10;
  private lungeDir = new THREE.Vector3();
  private lungeHit = false;
  private biteHit = false;
  private hissCd = 0;
  readonly radius: number;
  private knock = new THREE.Vector3();
  private flash = 0;
  private stuck = 0;
  readonly scale: number;
  private sinkT = 0;

  constructor(private game: Game, hx: number, hz: number, scale = 1) {
    this.scale = scale;
    this.rig = buildSpider(scale, game.mobile ? 3 : 5);
    this.radius = 0.75 * scale;
    this.maxHp = this.hp = Math.round(55 * scale);
    this.home = new THREE.Vector3(hx, 0, hz);
    this.pos.set(hx, game.world.heightAt(hx, hz), hz);
    this.rotY = Math.random() * 6;
    this.pickPatrol();
    this.bar.group.position.y = 1.5;
    this.bar.group.visible = false;
    this.rig.root.add(this.bar.group);
    game.scene.add(this.rig.root);
  }

  get alive() { return this.state !== 'dead'; }

  private pickPatrol() {
    const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * 9;
    this.patrolTarget.set(this.home.x + Math.cos(a) * d, 0, this.home.z + Math.sin(a) * d);
  }

  private setState(s: SState) { this.state = s; this.stateT = 0; }

  takeHit(dmg: number, from: THREE.Vector3, stagger: boolean, crit: boolean, byDog = false) {
    if (!this.alive) return;
    const g = this.game;
    this.hp -= dmg;
    this.barShow = 6;
    this.flash = 0.15;
    this.aggro = true;
    g.ui.floatText(this.pos.clone().setY(this.pos.y + 0.6), crit ? `¡${dmg} CRÍTICO!` : `${dmg}`, crit ? 'crit' : byDog ? 'dog' : 'dmg');
    // salpicadura estilizada (verde-amarilla, sin gore)
    g.particles.burst(this.pos.clone().setY(this.pos.y + 0.6), 0x9ad030, crit ? 14 : 8, 3, 0.8, 9, 0.6);
    g.particles.burst(this.pos.clone().setY(this.pos.y + 0.6), 0xfff0b0, 4, 5, 0.5, 4, 0.2);
    if (crit) sound.crit(); else sound.hit();
    this.knock.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize().multiplyScalar(byDog ? 1.5 : stagger ? 6 : 3);
    if (this.hp <= 0) { this.die(byDog); return; }
    // los golpes fuertes interrumpen el salto en preparación
    if (stagger || this.state !== 'lunge') {
      if (this.state === 'lungeWindup' && !stagger) return;
      if (this.state === 'lungeWindup') g.ui.floatText(this.pos, '¡Interrumpido!', 'block');
      this.setState('hurt');
    }
  }

  private die(byDog: boolean) {
    const g = this.game;
    this.setState('dead');
    this.hp = 0;
    this.sinkT = 0;
    this.respawnT = 90;
    sound.spiderDie();
    g.particles.burst(this.pos.clone().setY(this.pos.y + 0.5), 0x9ad030, 22, 4, 1, 9, 0.9);
    g.onEnemyKilled(this, byDog);
  }

  update(dt: number) {
    const g = this.game, pl = g.player;
    this.t += dt; this.stateT += dt;
    this.biteCd -= dt; this.lungeCd -= dt; this.hissCd -= dt;
    this.flash = Math.max(0, this.flash - dt);
    this.barShow = Math.max(0, this.barShow - dt);

    if (this.state === 'dead') {
      this.sinkT += dt;
      this.respawnT -= dt;
      this.rig.body.rotation.z = damp(this.rig.body.rotation.z, Math.PI, 8, dt);
      this.rig.body.position.y = damp(this.rig.body.position.y, 0.55, 8, dt);
      if (this.sinkT > 4) this.rig.root.position.y -= dt * 0.5;
      if (this.sinkT > 7) this.rig.root.visible = false;
      this.bar.group.visible = false;
      if (this.respawnT <= 0 && pl.pos.distanceTo(this.home) > 28) this.respawn();
      return;
    }

    const toP = new THREE.Vector3(pl.pos.x - this.pos.x, 0, pl.pos.z - this.pos.z);
    const dist = toP.length();
    const angToP = Math.atan2(toP.x, toP.z);
    const homeDist = Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z);
    let speed = 0;
    let wantRot = this.rotY;

    // detección del jugador
    if (pl.alive && (this.state === 'patrol' || this.state === 'return')) {
      const sight = g.world.nightFactor > 0.5 ? 16 : 13;
      if (dist < sight || (dist < 25 && this.aggro)) {
        this.aggro = true; this.setState('chase');
        if (this.hissCd <= 0) { sound.spiderHiss(); this.hissCd = 8; }
        g.ui.floatText(this.pos.clone().setY(this.pos.y + 0.8), '!', 'alert');
      }
    }

    switch (this.state) {
      case 'patrol': {
        const d = Math.hypot(this.patrolTarget.x - this.pos.x, this.patrolTarget.z - this.pos.z);
        if (d < 0.8 || this.stateT > 9) { this.pickPatrol(); this.stateT = 0; }
        if (this.stateT > 1.5) { speed = 1.5; wantRot = Math.atan2(this.patrolTarget.x - this.pos.x, this.patrolTarget.z - this.pos.z); }
        break;
      }
      case 'return': {
        speed = 3;
        wantRot = Math.atan2(this.home.x - this.pos.x, this.home.z - this.pos.z);
        if (homeDist < 2) { this.setState('patrol'); this.aggro = false; this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.5); }
        break;
      }
      case 'chase': {
        if (!pl.alive || homeDist > 34 || dist > 30) { this.setState('return'); this.aggro = false; break; }
        wantRot = angToP;
        if (dist > 1.9) speed = 4.6 * (this.scale > 1.2 ? 0.85 : 1);
        if (dist < 2.3 && this.biteCd <= 0 && Math.abs(angleDiff(this.rotY, angToP)) < 0.6) {
          this.setState('bite'); this.biteHit = false;
        } else if (dist > 4 && dist < 8.5 && this.lungeCd <= 0) {
          this.setState('lungeWindup');
          g.ui.floatText(this.pos.clone().setY(this.pos.y + 1), '¡SALTO! ¡Esquiva!', 'alert');
          sound.spiderHiss();
        }
        break;
      }
      case 'bite': {
        wantRot = angToP;
        // 0.45 s de aviso, luego muerde
        if (this.stateT > 0.45 && !this.biteHit) {
          this.biteHit = true;
          if (dist < 2.4 && Math.abs(angleDiff(this.rotY, angToP)) < 0.9) {
            pl.receiveHit(Math.round(9 * this.scale), this.pos, { blockable: true, poison: 0.35, knock: 3 });
          }
        }
        if (this.stateT > 0.85) { this.biteCd = 1.1 + Math.random() * 0.6; this.setState('chase'); }
        break;
      }
      case 'lungeWindup': {
        wantRot = angToP;
        if (this.stateT > 0.75) {
          this.lungeDir.set(Math.sin(this.rotY), 0, Math.cos(this.rotY));
          this.lungeHit = false;
          this.setState('lunge');
        }
        break;
      }
      case 'lunge': {
        // salto que NO se puede bloquear: hay que esquivar o apartarse
        this.pos.addScaledVector(this.lungeDir, 13 * dt);
        if (!this.lungeHit && dist < 1.6) {
          this.lungeHit = true;
          pl.receiveHit(Math.round(17 * this.scale), this.pos, { blockable: false, poison: 0.5, knock: 7 });
        }
        if (this.stateT > 0.55) { this.lungeCd = 5 + Math.random() * 3; this.setState('recover'); }
        break;
      }
      case 'recover': {
        // momento vulnerable después del salto
        if (this.stateT > 0.9) this.setState('chase');
        break;
      }
      case 'hurt': {
        if (this.stateT > 0.35) this.setState('chase');
        break;
      }
    }

    this.rotY = dampAngle(this.rotY, wantRot, this.state === 'lunge' ? 0 : 8, dt);
    if (speed > 0) {
      const before = this.pos.clone();
      this.pos.x += Math.sin(this.rotY) * speed * dt;
      this.pos.z += Math.cos(this.rotY) * speed * dt;
      // separarse de otras arañas
      for (const o of g.spiders) {
        if (o === this || !o.alive) continue;
        const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d = Math.hypot(dx, dz);
        if (d < 1.5 && d > 0.01) { this.pos.x += (dx / d) * (1.5 - d) * 0.5; this.pos.z += (dz / d) * (1.5 - d) * 0.5; }
      }
      g.world.collision.resolve(this.pos, this.radius * 0.7);
      const moved = before.distanceTo(this.pos);
      // si se atasca contra algo, rodea
      if (moved < speed * dt * 0.3) { this.stuck += dt; if (this.stuck > 0.6) { this.rotY += 1.2; this.stuck = 0; if (this.state === 'patrol') this.pickPatrol(); } }
      else this.stuck = 0;
    }
    this.pos.addScaledVector(this.knock, dt);
    this.knock.multiplyScalar(Math.exp(-7 * dt));
    // no meterse dentro del jugador
    if (pl.alive && dist < 1.2 && this.state !== 'lunge') {
      this.pos.x -= (toP.x / Math.max(dist, 0.01)) * (1.2 - dist);
      this.pos.z -= (toP.z / Math.max(dist, 0.01)) * (1.2 - dist);
    }
    g.world.collision.resolve(this.pos, this.radius * 0.7);
    this.pos.y = g.world.heightAt(this.pos.x, this.pos.z);
    if (g.world.isInWater(this.pos.x, this.pos.z)) this.setState('return');

    this.animate(dt, speed);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.rotY;
    this.bar.set(this.hp / this.maxHp);
    this.bar.group.visible = this.barShow > 0 || this.aggro;
  }

  private animate(dt: number, speed: number) {
    const r = this.rig;
    const st = this.state;
    if (speed > 0 || st === 'lunge') this.phase += dt * (st === 'lunge' ? 30 : 4 + speed * 3);
    for (const l of r.legs) {
      const off = (l.idx % 2 === 0 ? 0 : Math.PI) + (l.side > 0 ? 0 : Math.PI);
      const moving = speed > 0 ? 1 : 0.1;
      const s = Math.sin(this.phase + off);
      l.hip.rotation.y = l.baseY + s * 0.28 * moving * l.side;
      l.up.rotation.x = -0.7 - Math.max(0, Math.cos(this.phase + off)) * 0.35 * moving;
    }
    let bodyY = 0.36 + Math.sin(this.t * 6) * 0.01;
    let pitch = 0;
    if (st === 'bite') { const u = this.stateT; pitch = u < 0.45 ? -0.35 * (u / 0.45) : 0.3; }
    if (st === 'lungeWindup') { pitch = -0.55; bodyY = 0.28 + Math.sin(this.t * 40) * 0.02; }
    if (st === 'lunge') { pitch = -0.2; bodyY = 0.36 + Math.sin(Math.min(1, this.stateT / 0.55) * Math.PI) * 1.1; }
    if (st === 'hurt') pitch = 0.25;
    if (st === 'recover') bodyY = 0.3;
    r.body.position.y = damp(r.body.position.y, bodyY, 18, dt);
    r.body.rotation.x = damp(r.body.rotation.x, pitch, 14, dt);
    r.abdomen.rotation.x = Math.sin(this.t * 3) * 0.05;
    const fangA = st === 'bite' && this.stateT > 0.35 ? 0.5 : Math.sin(this.t * 8) * 0.1;
    r.fangs[0].rotation.z = fangA; r.fangs[1].rotation.z = -fangA;
    // aviso visual: ojos más brillantes al preparar ataques
    const warn = st === 'lungeWindup' ? 4 + Math.sin(this.t * 30) * 2 : st === 'bite' && this.stateT < 0.45 ? 3 : 1.2;
    r.eyesMat.emissiveIntensity = warn;
    for (const m of r.mats) m.emissive.setRGB(this.flash * 4, this.flash * 4, this.flash * 4);
  }

  respawn() {
    this.hp = this.maxHp;
    this.pos.set(this.home.x, this.game.world.heightAt(this.home.x, this.home.z), this.home.z);
    this.rig.body.rotation.set(0, 0, 0);
    this.rig.root.position.copy(this.pos);
    this.rig.root.visible = true;
    this.aggro = false;
    this.setState('patrol');
  }
}
