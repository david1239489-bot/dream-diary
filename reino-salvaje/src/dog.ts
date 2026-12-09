import * as THREE from 'three';
import { buildSamoyed, buildPickupModel, DogRig } from './models';
import { damp, dampAngle } from './util';
import { sound } from './audio';
import type { Game } from './game';
import type { Spider } from './spider';
import type { Pickup } from './props';

export type DogMode = 'follow' | 'sit' | 'sleep' | 'carried';
type DogAction = 'none' | 'bark' | 'pet' | 'belly' | 'attack' | 'fetch' | 'rest' | 'happy';

/** El Samoyedo compañero: nunca se pierde, siempre vuelve contigo. */
export class Dog {
  readonly rig: DogRig;
  readonly pos = new THREE.Vector3();
  rotY = 0;
  mode: DogMode = 'follow';
  action: DogAction = 'none';
  private actT = 0;
  private t = 0;
  private phase = 0;
  private target: Spider | null = null;
  private fetchTarget: Pickup | null = null;
  private fetchItem: string | null = null;
  private biteCd = 0;
  private detectCd = 0;
  private stuckT = 0;
  private bondCd: Record<string, number> = {};
  private speed = 0;
  private wag = 1;
  private lastPos = new THREE.Vector3();
  private zzzCd = 0;

  constructor(private game: Game) {
    this.rig = buildSamoyed(game.mobile ? 5 : 9);
    game.scene.add(this.rig.root);
  }

  get name() { return this.game.state.dogName; }

  place(x: number, z: number) {
    this.pos.set(x, this.game.world.heightAt(x, z), z);
    this.lastPos.copy(this.pos);
  }

  private bond(n: number, key: string, cd = 25) {
    const s = this.game.state;
    if ((this.bondCd[key] ?? 0) > this.t) return;
    this.bondCd[key] = this.t + cd;
    const before = s.dogBond;
    s.dogBond = Math.min(100, s.dogBond + n);
    if (Math.floor(before / 25) !== Math.floor(s.dogBond / 25)) {
      this.game.ui.toast(`💞 Tu vínculo con ${this.name} ha crecido (${Math.round(s.dogBond)}/100)`, 'good');
      if (s.dogBond >= 25 && before < 25) this.game.ui.toast(`${this.name} ahora te ayudará solo en los combates`, 'good');
    }
  }

  /** Órdenes del menú del perro. */
  command(cmd: string) {
    const g = this.game;
    const p = g.player;
    if (cmd !== 'carry' && this.mode === 'carried') this.drop();
    switch (cmd) {
      case 'follow': this.mode = 'follow'; this.action = 'none'; g.ui.toast(`${this.name} te sigue`, 'info'); break;
      case 'sit': this.mode = 'sit'; this.action = 'none'; g.ui.toast(`${this.name} se sienta y espera`, 'info'); break;
      case 'sleep': this.mode = 'sleep'; this.action = 'none'; g.ui.toast(`${this.name} se echa a dormir`, 'info'); break;
      case 'bark': this.startAction('bark'); break;
      case 'pet': this.startAction('pet'); break;
      case 'belly': this.startAction('belly'); break;
      case 'attack': {
        const t = this.findEnemy(25, p.pos);
        if (!t) { g.ui.toast('No hay enemigos cerca', 'warn'); return; }
        this.target = t; this.startAction('attack');
        this.mode = 'follow';
        g.ui.toast(`¡${this.name}, ataca!`, 'info');
        sound.bark();
        break;
      }
      case 'fetch': {
        const it = g.findPickupForDog(this.pos, 35);
        if (!it) { g.ui.toast(`${this.name} olfatea… pero no encuentra nada cerca`, 'info'); sound.whine(); return; }
        this.fetchTarget = it; this.fetchItem = null; this.startAction('fetch');
        this.mode = 'follow';
        g.ui.toast(`${this.name} ha olido algo y va a buscarlo`, 'info');
        break;
      }
      case 'carry': {
        if (this.mode === 'carried') { this.drop(); return; }
        if (this.pos.distanceTo(p.pos) > 3) { g.ui.toast(`Acércate a ${this.name} para cargarlo`, 'warn'); this.mode = 'follow'; return; }
        this.mode = 'carried'; this.action = 'none'; p.carrying = true;
        g.ui.toast(`Cargas a ${this.name} en brazos (no puedes pelear ni correr)`, 'info');
        this.bond(2, 'carry', 40);
        break;
      }
    }
  }

  private drop() {
    const p = this.game.player;
    this.mode = 'follow'; p.carrying = false;
    const f = p.forward;
    this.place(p.pos.x + f.x * 1.2, p.pos.z + f.z * 1.2);
  }

  private startAction(a: DogAction) { this.action = a; this.actT = 0; }

  onPlayerRest() { if (this.mode !== 'carried') { this.mode = 'follow'; this.startAction('rest'); } }

  private findEnemy(range: number, from: THREE.Vector3): Spider | null {
    let best: Spider | null = null, bd = range;
    for (const s of this.game.spiders) {
      if (!s.alive) continue;
      const d = s.pos.distanceTo(from);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  private teleportNearPlayer() {
    const p = this.game.player;
    const g = this.game;
    for (let i = 0; i < 8; i++) {
      const a = p.rotY + Math.PI + (i - 4) * 0.4;
      const x = p.pos.x + Math.sin(a) * 2.2, z = p.pos.z + Math.cos(a) * 2.2;
      if (!g.world.collision.blocked(x, z, 0.4) && !g.world.isInWater(x, z)) {
        this.place(x, z);
        g.particles.burst(this.pos.clone().setY(this.pos.y + 0.4), 0xffffff, 14, 2, 1, 1, 0.6);
        return;
      }
    }
    this.place(p.pos.x, p.pos.z);
  }

  update(dt: number) {
    const g = this.game, p = g.player, s = g.state;
    this.t += dt; this.actT += dt;
    this.biteCd -= dt; this.detectCd -= dt; this.zzzCd -= dt;
    this.speed = 0;
    let wantRot = this.rotY;
    const distP = this.pos.distanceTo(p.pos);

    if (this.mode === 'carried') {
      const f = p.forward;
      this.pos.set(p.pos.x + f.x * 0.45, p.pos.y + 0.55, p.pos.z + f.z * 0.45);
      this.rotY = p.rotY + Math.PI / 2;
      this.animate(dt, 0);
      this.rig.root.position.copy(this.pos);
      this.rig.root.rotation.y = this.rotY;
      if (Math.random() < dt * 0.3) this.game.particles.float(this.pos.clone().setY(this.pos.y + 0.9), 0xff7aa8, 1);
      return;
    }

    // Si te alejas mucho mientras espera o duerme, se despierta y te sigue
    if ((this.mode === 'sit' || this.mode === 'sleep') && distP > 40) {
      this.mode = 'follow';
      g.ui.toast(`${this.name} corre a buscarte`, 'info');
    }

    // Detectar enemigos y avisar
    if (this.mode === 'follow' && this.detectCd <= 0) {
      this.detectCd = 1;
      const e = this.findEnemy(15, this.pos);
      if (e && !e.aggro && this.action === 'none') {
        this.detectCd = 14;
        this.startAction('bark');
        g.ui.toast(`🐕 ${this.name} ha detectado una araña cerca`, 'warn');
        g.pingMap(e.pos);
        this.rotY = Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
      }
      // Ayuda sola en el combate si el vínculo es suficiente
      if (s.dogBond >= 25 && this.action === 'none') {
        const threat = g.spiders.find((sp) => sp.alive && sp.aggro && sp.pos.distanceTo(p.pos) < 10);
        if (threat) { this.target = threat; this.startAction('attack'); }
      }
    }

    // ---- Acciones
    switch (this.action) {
      case 'attack': {
        const t = this.target;
        if (!t || !t.alive || this.actT > 25) {
          if (t && !t.alive) { this.startAction('happy'); this.bond(2, 'win', 20); } else this.action = 'none';
          this.target = null; break;
        }
        const d = this.pos.distanceTo(t.pos);
        wantRot = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
        if (d > 1.4 + t.radius * 0.5) this.speed = 7.5;
        else if (this.biteCd <= 0) {
          this.biteCd = 1.1;
          const dmg = Math.round(5 + s.dogBond * 0.08);
          t.takeHit(dmg, this.pos, false, false, true);
          sound.bark();
        }
        break;
      }
      case 'fetch': {
        const it = this.fetchTarget;
        if (!this.fetchItem) {
          if (!it || !it.available || this.actT > 30) { this.action = 'none'; this.fetchTarget = null; break; }
          const d = Math.hypot(it.x - this.pos.x, it.z - this.pos.z);
          wantRot = Math.atan2(it.x - this.pos.x, it.z - this.pos.z);
          if (d > 0.9) this.speed = 6.5;
          else {
            this.fetchItem = it.takeByDog();
            if (this.fetchItem) {
              const m = buildPickupModel(this.fetchItem === 'baya_sombria' ? 'manzana' : this.fetchItem);
              m.scale.setScalar(0.8); this.rig.mouthItem.add(m);
            }
          }
        } else {
          wantRot = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
          if (distP > 1.6) this.speed = 6.5;
          else {
            g.giveItem(this.fetchItem, 1, `${this.name} te trae`);
            this.rig.mouthItem.clear();
            this.fetchItem = null; this.fetchTarget = null;
            this.bond(1, 'fetch', 10);
            this.startAction('happy');
          }
        }
        break;
      }
      case 'pet':
      case 'belly': {
        if (distP > 1.8 && this.actT < 6) { this.speed = 5; wantRot = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z); this.actT = Math.min(this.actT, 0.01); break; }
        if (this.actT < 0.05) {
          g.ui.toast(this.action === 'pet' ? `Acaricias a ${this.name}. ¡Le encanta!` : `Le rascas la barriga a ${this.name}. ¡Patalea de felicidad!`, 'good');
          sound.whine();
          this.bond(this.action === 'pet' ? 3 : 5, this.action, 30);
        }
        if (Math.random() < dt * 5) g.particles.float(this.pos.clone().setY(this.pos.y + 0.9), 0xff6a9a, 1);
        if (this.actT > 3) this.action = 'none';
        break;
      }
      case 'bark':
        if (this.actT < 0.02) sound.bark();
        if (this.actT > 1) this.action = 'none';
        break;
      case 'happy':
        if (this.actT > 1.5) this.action = 'none';
        break;
      case 'rest': {
        if (p.state !== 'rest') { this.action = 'none'; break; }
        const tx = p.pos.x + Math.sin(p.rotY + 1.6) * 1.1, tz = p.pos.z + Math.cos(p.rotY + 1.6) * 1.1;
        const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
        if (d > 0.4) { this.speed = 3; wantRot = Math.atan2(tx - this.pos.x, tz - this.pos.z); }
        else { wantRot = p.rotY; this.bond(1, 'rest', 60); }
        break;
      }
    }

    // ---- Seguir al jugador
    if (this.action === 'none' && this.mode === 'follow') {
      const side = 1.3;
      const tx = p.pos.x - Math.sin(p.rotY) * 1.6 + Math.cos(p.rotY) * side;
      const tz = p.pos.z - Math.cos(p.rotY) * 1.6 - Math.sin(p.rotY) * side;
      const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
      if (d > 0.7) {
        wantRot = Math.atan2(tx - this.pos.x, tz - this.pos.z);
        this.speed = d > 7 ? 8.5 : d > 2.5 ? Math.max(4.2, p.speedNow) : 2.6;
      } else if (distP < 4) {
        wantRot = dampAngle(this.rotY, Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z), 2, dt);
      }
    }

    // ---- Movimiento con colisiones
    this.rotY = dampAngle(this.rotY, wantRot, 9, dt);
    if (this.speed > 0) {
      const before = this.pos.clone();
      this.pos.x += Math.sin(this.rotY) * this.speed * dt;
      this.pos.z += Math.cos(this.rotY) * this.speed * dt;
      g.world.collision.resolve(this.pos, 0.38);
      const moved = before.distanceTo(this.pos);
      if (moved < this.speed * dt * 0.35) {
        this.stuckT += dt;
        this.rotY += dt * 3; // intenta rodear el obstáculo
      } else this.stuckT = Math.max(0, this.stuckT - dt);
    }
    // Nunca se pierde: si está muy lejos o atascado, aparece a tu lado
    if ((this.mode === 'follow' || this.action !== 'none') && (distP > 32 || (this.stuckT > 2 && distP > 5))) {
      this.stuckT = 0;
      this.teleportNearPlayer();
      if (this.action === 'fetch' || this.action === 'attack') this.action = 'none';
    }
    if (g.world.isInWater(this.pos.x, this.pos.z)) this.teleportNearPlayer();
    this.pos.y = damp(this.pos.y, g.world.heightAt(this.pos.x, this.pos.z), 20, dt);

    if (this.mode === 'sleep' && this.zzzCd <= 0) { this.zzzCd = 1.6; g.ui.floatText(this.pos.clone().setY(this.pos.y + 0.3), 'z', 'zzz'); }

    this.animate(dt, this.speed);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.rotY;
  }

  private animate(dt: number, speed: number) {
    const r = this.rig;
    const t = this.t;
    let pivotY = 0.42, pitch = 0, roll = 0, headX = 0, headY = 0, jaw = 0;
    const legX = [0, 0, 0, 0];
    this.wag = damp(this.wag, this.action === 'pet' || this.action === 'belly' || this.action === 'happy' ? 3 : speed > 0 ? 1.5 : 1, 4, dt);

    if (speed > 0) {
      this.phase += dt * (speed > 5 ? 14 : 9);
      const amp = speed > 5 ? 0.9 : 0.55;
      legX[0] = Math.sin(this.phase) * amp; legX[1] = Math.sin(this.phase + Math.PI) * amp;
      legX[2] = Math.sin(this.phase + Math.PI) * amp; legX[3] = Math.sin(this.phase) * amp;
      if (speed > 5) { pivotY += Math.abs(Math.sin(this.phase)) * 0.06; pitch = Math.sin(this.phase * 2) * 0.05; }
    }
    const lying = this.mode === 'sleep' || (this.action === 'rest' && speed === 0);
    if (this.mode === 'sit' && this.action === 'none') {
      pitch = -0.45; pivotY = 0.38; legX[2] = legX[3] = -1.2; legX[0] = legX[1] = 0.45; headX = 0.3;
    } else if (lying) {
      pivotY = 0.2; legX[0] = legX[1] = -1.4; legX[2] = legX[3] = 1.3;
      headX = this.mode === 'sleep' ? 0.35 : 0.1; headY = this.mode === 'sleep' ? 0.4 : 0;
      if (this.mode === 'sleep') pivotY += Math.sin(t * 1.5) * 0.01;
    } else if (this.action === 'belly' && speed === 0) {
      roll = Math.PI * 0.92; pivotY = 0.34;
      for (let i = 0; i < 4; i++) legX[i] = Math.sin(t * 12 + i) * 0.5;
      headY = Math.sin(t * 3) * 0.3;
    } else if (this.action === 'bark' && speed === 0) {
      jaw = Math.abs(Math.sin(this.actT * 18)) * 0.5; headX = -0.2 - jaw * 0.3; pivotY = 0.42 + jaw * 0.05;
    } else if ((this.action === 'pet' || this.action === 'happy') && speed === 0) {
      pivotY = 0.42 + Math.abs(Math.sin(t * 8)) * 0.12; headX = -0.2; jaw = 0.25;
    } else if (this.action === 'attack' && speed === 0) {
      const u = Math.max(0, 1.1 - this.biteCd);
      pitch = -0.15 + Math.sin(u * 6) * 0.15; jaw = Math.abs(Math.sin(u * 9)) * 0.6; headX = 0.2;
    } else if (this.mode === 'carried') {
      pivotY = 0; legX[0] = legX[1] = 0.4; legX[2] = legX[3] = -0.3; roll = 0.2; headX = -0.2;
    } else if (speed === 0) {
      headY = Math.sin(t * 0.7) * 0.3; jaw = 0.2; // jadeo con lengua
    }
    r.pivot.position.y = damp(r.pivot.position.y, pivotY, 10, dt);
    r.pivot.rotation.x = damp(r.pivot.rotation.x, pitch, 10, dt);
    r.pivot.rotation.z = damp(r.pivot.rotation.z, roll, 8, dt);
    r.head.rotation.x = damp(r.head.rotation.x, headX, 10, dt);
    r.head.rotation.y = damp(r.head.rotation.y, headY, 6, dt);
    r.jaw.rotation.x = damp(r.jaw.rotation.x, jaw, 20, dt);
    r.legs.forEach((l, i) => { l.rotation.x = damp(l.rotation.x, legX[i], 18, dt); });
    r.tail.rotation.z = Math.sin(t * 8 * this.wag) * 0.25 * this.wag;
    const earPerk = this.action === 'bark' || this.action === 'attack' ? 0.05 : -0.05;
    r.earL.rotation.x = earPerk; r.earR.rotation.x = earPerk;
  }

  /** Para el minimapa y la ayuda. */
  statusText() {
    if (this.mode === 'carried') return 'En tus brazos';
    if (this.mode === 'sleep') return 'Durmiendo';
    if (this.mode === 'sit') return 'Sentado esperando';
    if (this.action === 'attack') return 'Atacando';
    if (this.action === 'fetch') return 'Buscando algo';
    return 'Siguiéndote';
  }
}
