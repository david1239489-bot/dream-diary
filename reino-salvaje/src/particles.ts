import * as THREE from 'three';

// Partículas: chispas de golpes, "sangre" estilizada, corazones del perro, polvo, veneno.
// Una sola malla instanciada para que sea rápido.

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; grav: number; r: number; g: number; b: number }

const MAX = 400;

export class Particles {
  private mesh: THREE.InstancedMesh;
  private list: P[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.OctahedronGeometry(0.1, 0);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }), MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, this.c.set(0xffffff));
    scene.add(this.mesh);
  }

  burst(pos: THREE.Vector3, color: number, n: number, speed = 3, size = 1, grav = 9, life = 0.7, up = 2) {
    this.c.set(color);
    for (let i = 0; i < n && this.list.length < MAX; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 2 - 1;
      const sp = speed * (0.4 + Math.random() * 0.6);
      this.list.push({
        x: pos.x, y: pos.y, z: pos.z,
        vx: Math.cos(a) * Math.sqrt(1 - e * e) * sp, vy: e * sp + up, vz: Math.sin(a) * Math.sqrt(1 - e * e) * sp,
        life: life * (0.6 + Math.random() * 0.6), max: life, size: size * (0.5 + Math.random() * 0.7), grav,
        r: this.c.r, g: this.c.g, b: this.c.b,
      });
    }
  }

  /** Corazones del perro / brillos que suben despacio. */
  float(pos: THREE.Vector3, color: number, n: number) { this.burst(pos, color, n, 0.6, 1.4, -1.5, 1.4, 0.8); }

  update(dt: number) {
    let k = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const sc = p.size * Math.min(1, p.life / (p.max * 0.4));
      this.s.set(sc, sc, sc);
      this.q.setFromAxisAngle(this.p.set(0, 1, 0), p.life * 6);
      this.p.set(p.x, p.y, p.z);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(k, this.m);
      this.mesh.setColorAt(k, this.c.setRGB(p.r, p.g, p.b));
      k++;
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
