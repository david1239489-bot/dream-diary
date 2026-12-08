import * as THREE from 'three';
import { buildChest, buildHuman, buildPickupModel, HumanLook, HumanRig } from './models';
import { applyPose, neutralPose } from './anim';
import { dampAngle } from './util';
import type { Game } from './game';

/** Algo que se recoge del suelo (manzanas, bayas). Vuelve a aparecer con el tiempo. */
export class Pickup {
  readonly model: THREE.Group;
  available = true;
  private respawnT = 0;
  constructor(private game: Game, readonly item: string, public x: number, public z: number, private respawn: number, readonly label: string) {
    this.model = buildPickupModel(item);
    this.model.position.set(x, game.world.heightAt(x, z), z);
    this.model.rotation.y = Math.random() * 6;
    game.scene.add(this.model);
  }

  /** Lo que muestra el arbusto: solo las bayas se esconden, el arbusto se queda. */
  private setVisible(v: boolean) {
    if (this.model.userData.berries) {
      this.model.children.forEach((c, i) => { if (i > 0) c.visible = v; });
    } else this.model.visible = v;
  }

  take(): string | null {
    if (!this.available) return null;
    this.available = false;
    this.respawnT = this.respawn;
    this.setVisible(false);
    return this.item;
  }
  takeByDog() { return this.take(); }

  update(dt: number, t: number) {
    if (!this.available) {
      this.respawnT -= dt;
      if (this.respawnT <= 0) { this.available = true; this.setVisible(true); }
    } else if (!this.model.userData.berries) {
      this.model.position.y = this.game.world.heightAt(this.x, this.z) + Math.sin(t * 2 + this.x) * 0.03;
    }
  }
}

export class Chest {
  readonly group: THREE.Group;
  private lid: THREE.Group;
  opened = false;
  constructor(game: Game, readonly id: string, readonly x: number, readonly z: number, rot: number,
    readonly coins: number, readonly items: Record<string, number>) {
    const c = buildChest();
    this.group = c.group; this.lid = c.lid;
    this.group.position.set(x, game.world.heightAt(x, z), z);
    this.group.rotation.y = rot;
    game.scene.add(this.group);
    game.world.collision.addCircle(x, z, 0.55);
  }
  setOpened(v: boolean) { this.opened = v; }
  update(dt: number) {
    const target = this.opened ? -1.9 : 0;
    this.lid.rotation.x += (target - this.lid.rotation.x) * Math.min(1, dt * 5);
  }
}

/** Personaje no jugable: se queda en su sitio, respira, te mira y gesticula al hablar. */
export class NPC {
  readonly rig: HumanRig;
  readonly pos: THREE.Vector3;
  rotY: number;
  talking = false;
  private t = Math.random() * 10;
  constructor(private game: Game, readonly name: string, look: HumanLook, x: number, z: number, rot: number) {
    this.rig = buildHuman(look);
    this.pos = new THREE.Vector3(x, game.world.heightAt(x, z), z);
    this.rotY = rot;
    this.baseRot = rot;
    this.rig.root.position.copy(this.pos);
    game.scene.add(this.rig.root);
    game.world.collision.addCircle(x, z, 0.45);
    // Marca sobre la cabeza
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), new THREE.MeshBasicMaterial({ color: 0xffd040 }));
    marker.position.y = 2.35;
    marker.scale.y = 1.6;
    this.rig.root.add(marker);
    this.marker = marker;
  }
  private baseRot: number;
  readonly marker: THREE.Mesh;

  update(dt: number) {
    this.t += dt;
    const p = this.game.player;
    const d = p.pos.distanceTo(this.pos);
    const want = d < 6 ? Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z) : this.baseRot;
    this.rotY = dampAngle(this.rotY, want, 3, dt);
    this.rig.root.rotation.y = this.rotY;
    const pose = neutralPose();
    pose.torsoRX = Math.sin(this.t * 1.8) * 0.025;
    pose.headRY = Math.sin(this.t * 0.5) * 0.2;
    if (this.talking) {
      pose.armRX = -0.6 + Math.sin(this.t * 3) * 0.35; pose.foreRX = -0.8;
      pose.armLX = -0.3 + Math.sin(this.t * 2.3 + 1) * 0.25; pose.foreLX = -0.6;
      pose.headRX = Math.sin(this.t * 4) * 0.05;
    }
    applyPose(this.rig, pose, 6, dt);
    this.marker.rotation.y = this.t * 2;
    this.marker.position.y = 2.35 + Math.sin(this.t * 3) * 0.06;
  }
}
