import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { World } from './world';
import { fbm } from './util';
import { CAMP, PATHS, POND, NEST } from './layout';
import { glowTexture } from './textures';
import { pbrMaterial, worldUV } from './pbr';
import { distToSegment } from './util';

// Decoración extra del mundo: montañas nevadas, arbustos, helechos, piedras del camino,
// hongos mágicos, faroles y humo de chimeneas. Todo hecho con geometría 3D.

function distToPaths(x: number, z: number) {
  let d = Infinity;
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) d = Math.min(d, distToSegment(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]));
  return d;
}

/** Deforma una geometría con ruido para que parezca orgánica (rocas, follaje). */
export function jiggle(g: THREE.BufferGeometry, amount: number, freq = 2.3, seed = 0) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  // mismo desplazamiento para vértices en la misma posición (sin grietas)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * freq + seed, v.z * freq + v.y * 1.7 - seed, 2) - 0.5;
    v.multiplyScalar(1 + n * amount);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Pinta los vértices con un degradado vertical (abajo oscuro, arriba claro). */
export function gradientColors(g: THREE.BufferGeometry, bottom: THREE.Color, top: THREE.Color, y0: number, y1: number) {
  const p = g.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0)));
    c.copy(bottom).lerp(top, t);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

// ------------------------------------------------------------------ casas

export interface HouseMats { wall: THREE.Material; roof: THREE.Material; stone: THREE.Material; win: THREE.Material; beam?: THREE.Material; wood?: THREE.Material; thatch?: boolean }

let sharedPlank: THREE.Material | null = null;

/** Caja con textura proyectada en metros (para materiales PBR). */
function box(w: number, h: number, d: number, m: THREE.Material, meters = 2) {
  return new THREE.Mesh(worldUV(new THREE.BoxGeometry(w, h, d), meters), m);
}

/** Casa medieval de dos pisos: base de piedra, piso alto de entramado que sobresale, tejado de paja o de tejas. */
export function buildHouse(w: number, d: number, m: HouseMats) {
  sharedPlank ??= m.wood ?? pbrMaterial('wood');
  const g = new THREE.Group();
  const beam = m.beam ?? new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.9 });
  const base = box(w + 0.2, 2.1, d + 0.2, m.stone, 2.5);
  base.position.y = 0.85;
  const upper = box(w + 0.6, 1.9, d + 0.6, m.wall, 2);
  upper.position.y = 2.85;
  // vigas del voladizo
  for (let i = -2; i <= 2; i++) {
    const b = box(0.16, 0.16, d + 0.9, beam, 1.5);
    b.position.set((i / 2) * (w / 2), 1.85, 0);
    g.add(b);
  }
  // entramado de madera (vigas a la vista sobre el yeso)
  const W2 = (w + 0.6) / 2, D2 = (d + 0.6) / 2, t = 0.13;
  const addBeam = (x0: number, y0: number, x1: number, y1: number, face: 'front' | 'back' | 'left' | 'right') => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const b = box(len + t * 0.6, t, 0.08, beam, 1.5);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    b.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    const holder = new THREE.Group();
    holder.add(b); b.position.set(cx, cy, 0);
    if (face === 'front') holder.position.z = D2 + 0.03;
    if (face === 'back') { holder.position.z = -D2 - 0.03; holder.rotation.y = Math.PI; }
    if (face === 'left') { holder.position.x = -W2 - 0.03; holder.rotation.y = -Math.PI / 2; }
    if (face === 'right') { holder.position.x = W2 + 0.03; holder.rotation.y = Math.PI / 2; }
    g.add(holder);
  };
  const y0 = 1.95, y1 = 3.75;
  for (const face of ['front', 'back', 'left', 'right'] as const) {
    const half = face === 'front' || face === 'back' ? W2 : D2;
    addBeam(-half, y0, half, y0, face); addBeam(-half, y1, half, y1, face);
    addBeam(-half + 0.07, y0, -half + 0.07, y1, face); addBeam(half - 0.07, y0, half - 0.07, y1, face);
    if (face === 'front' || face === 'back') {
      const wx = w * 0.3;
      for (const sx of [-1, 1]) {
        addBeam(sx * (wx - 0.5), y0, sx * (wx - 0.5), y1, face);
        addBeam(sx * (wx + 0.5), y0, sx * (wx + 0.5), y1, face);
        addBeam(sx * (half - 0.07), y0, sx * (wx + 0.5), y1, face);
      }
      addBeam(-(wx - 0.5), (y0 + y1) / 2, wx - 0.5, (y0 + y1) / 2, face);
    } else {
      addBeam(0, y0, 0, y1, face);
      addBeam(-half + 0.07, y0, 0, y1, face); addBeam(half - 0.07, y0, 0, y1, face);
    }
  }
  // tejado: dos faldones inclinados con alero
  const hw = D2, rise = hw * 1.15;
  const apex = 3.8 + rise, slope = rise / hw;
  const over = 0.6, thick = m.thatch ? 0.45 : 0.18;
  const run = hw + over, len = run * Math.hypot(1, slope);
  const ang = Math.atan(slope);
  for (const sz of [-1, 1]) {
    const panel = box(w + (m.thatch ? 1.5 : 1.3), thick, len + 0.1, m.roof, m.thatch ? 1.5 : 2);
    panel.rotation.x = sz * ang;
    // centro del faldón, desplazado hacia afuera la mitad del grosor
    const cz = sz * (run / 2 - 0.02), cy = apex - (run / 2) * slope + 0.02;
    panel.position.set(0, cy + Math.cos(ang) * thick / 2, cz + sz * Math.sin(ang) * thick / 2);
    g.add(panel);
  }
  const ridge = m.thatch
    ? new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, w + 1.5, 10).rotateZ(Math.PI / 2), m.roof)
    : box(w + 1.4, 0.18, 0.3, beam, 1.5);
  ridge.position.y = apex + (m.thatch ? 0.32 : 0.12);
  g.add(ridge);
  // hastiales (triángulos de pared bajo el tejado)
  const gable = new THREE.Shape();
  gable.moveTo(-(d + 0.6) / 2, 0); gable.lineTo((d + 0.6) / 2, 0); gable.lineTo(0, rise); gable.closePath();
  const gGeo = worldUV(new THREE.ShapeGeometry(gable), 2);
  for (const sx of [-1, 1]) {
    const gm = new THREE.Mesh(gGeo, m.wall);
    gm.rotation.y = sx * Math.PI / 2;
    gm.position.set(sx * (w / 2 + 0.31), 3.8, 0);
    g.add(gm);
    // vigas del hastial
    const gb = new THREE.Group();
    gb.rotation.y = sx * Math.PI / 2; gb.position.set(sx * (w / 2 + 0.34), 3.8, 0);
    const bb = box(0.12, rise * 0.95, 0.06, beam, 1.5); bb.position.y = rise * 0.47;
    gb.add(bb); g.add(gb);
  }
  g.add(base, upper);
  // puerta con marco
  const door = box(1.1, 1.75, 0.08, sharedPlank, 2);
  door.position.set(0, 0.95, d / 2 + 0.12);
  const frame = box(1.35, 1.95, 0.06, beam, 1.5);
  frame.position.set(0, 1.0, d / 2 + 0.1);
  const step = box(1.6, 0.18, 0.6, m.stone, 2.5);
  step.position.set(0, 0.05, d / 2 + 0.35);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a640, metalness: 0.8, roughness: 0.3 }));
  knob.position.set(0.35, 0.95, d / 2 + 0.18);
  g.add(frame, door, step, knob);
  // ventanas con contraventanas y maceteros con flores
  const shutterGeo = new THREE.BoxGeometry(0.4, 0.75, 0.05);
  const flowerCols = [0xe04060, 0xf0d040, 0xb060e0, 0xffffff];
  for (const [wx, wy, wz] of [[-w * 0.3, 2.85, d / 2 + 0.31], [w * 0.3, 2.85, d / 2 + 0.31], [-w * 0.3, 1.1, d / 2 + 0.11]] as [number, number, number][]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.7, 0.06), m.win);
    win.position.set(wx, wy, wz);
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.08), beam); cross1.position.set(wx, wy, wz + 0.01);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.08), beam); cross2.position.set(wx, wy, wz + 0.01);
    g.add(win, cross1, cross2);
    for (const s of [-1, 1]) {
      const sh = new THREE.Mesh(shutterGeo, sharedPlank);
      sh.position.set(wx + s * 0.6, wy, wz + 0.02);
      sh.rotation.y = s * 0.25;
      g.add(sh);
    }
    if (wy > 2) {
      const fbox = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.18, 0.22), sharedPlank);
      fbox.position.set(wx, wy - 0.45, wz + 0.12);
      g.add(fbox);
      for (let i = 0; i < 6; i++) {
        const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), new THREE.MeshStandardMaterial({ color: flowerCols[i % 4], roughness: 0.6 }));
        f.position.set(wx - 0.33 + i * 0.13, wy - 0.3 + Math.random() * 0.05, wz + 0.12);
        const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.08, 0), new THREE.MeshStandardMaterial({ color: 0x3f7a2a }));
        leaf.position.set(f.position.x + 0.05, wy - 0.36, wz + 0.15);
        g.add(f, leaf);
      }
    }
  }
  // chimenea
  const chimTop = apex - (d * 0.18) * slope + 1.1;
  const chim = box(0.75, chimTop - 3.2, 0.75, m.stone, 2.5);
  chim.position.set(w * 0.28, (chimTop + 3.2) / 2, -d * 0.18);
  const cap = box(0.95, 0.15, 0.95, m.stone, 2.5);
  cap.position.set(w * 0.28, chimTop + 0.07, -d * 0.18);
  g.add(chim, cap);
  // farol junto a la puerta
  const lanternGroup = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.45), beam); arm.position.z = 0.22;
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.6, roughness: 0.5 }));
  cage.position.set(0, -0.18, 0.45);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), lanternFlameMat);
  flame.position.set(0, -0.18, 0.45);
  lanternGroup.add(arm, cage, flame);
  lanternGroup.position.set(0.9, 2.1, d / 2 + 0.12);
  g.add(lanternGroup);
  g.traverse((c) => { if ((c as THREE.Mesh).isMesh && c !== flame) { c.castShadow = true; c.receiveShadow = true; } });
  return {
    group: g,
    chimneyTop: new THREE.Vector3(w * 0.28, chimTop + 0.2, -d * 0.18),
    lantern: new THREE.Vector3(0.9, 1.92, d / 2 + 0.57),
  };
}

export const lanternFlameMat = new THREE.MeshStandardMaterial({ color: 0xffd080, emissive: 0xffa030, emissiveIntensity: 0.4 });

// ------------------------------------------------------------------ decoración general

interface Puff { s: THREE.Sprite; t: number; life: number; base: THREE.Vector3; drift: number }

export class Decorations {
  private puffs: Puff[] = [];
  private smokeMat: THREE.SpriteMaterial;
  private smokeT = 0;
  private lights: THREE.PointLight[] = [];
  private glowMushMat: THREE.MeshStandardMaterial;
  private bushUniforms = { time: { value: 0 } };

  constructor(private world: World, private group: THREE.Group, private rng: () => number) {
    this.smokeMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xb8b0a8, transparent: true, opacity: 0.35, depthWrite: false });
    this.buildMountains();
    this.buildBushes();
    this.buildFerns();
    this.buildPathStones();
    this.glowMushMat = this.buildGlowMushrooms();
    for (const l of world.lanterns) {
      if (world.mobile) break;
      const pl = new THREE.PointLight(0xffa040, 0, 9, 1.8);
      pl.position.copy(l);
      group.add(pl);
      this.lights.push(pl);
    }
  }

  private buildMountains() {
    // Anillo de montañas lejanas con nieve en la cima
    const parts: THREE.BufferGeometry[] = [];
    const rock = new THREE.Color(0x6a655e), dark = new THREE.Color(0x2c3a24), snow = new THREE.Color(0xe8ecf2);
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + this.rng() * 0.12;
      const r = 120 + this.rng() * 40;
      const h = 35 + this.rng() * 45;
      const rad = 22 + this.rng() * 20;
      let g: THREE.BufferGeometry = new THREE.ConeGeometry(rad, h, 9, 5);
      g = jiggle(g, 0.35, 0.06, i * 3.1);
      const p = g.attributes.position;
      const cols = new Float32Array(p.count * 3);
      const c = new THREE.Color();
      for (let k = 0; k < p.count; k++) {
        const y = (p.getY(k) + h / 2) / h;
        c.copy(dark).lerp(rock, Math.min(1, Math.max(0, y - 0.15) * 2.2));
        if (y > 0.62 + fbm(p.getX(k) * 0.1, p.getZ(k) * 0.1) * 0.2) c.copy(snow);
        cols[k * 3] = c.r; cols[k * 3 + 1] = c.g; cols[k * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      g.translate(Math.cos(a) * r, h / 2 - 6, Math.sin(a) * r);
      parts.push(g);
    }
    // sin niebla para que no se vean como una pared gris; el tono azulado da la distancia
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private windMaterial(base: THREE.MeshStandardMaterial, amount: number) {
    base.onBeforeCompile = (shader) => {
      shader.uniforms.time = this.bushUniforms.time;
      shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wpB = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
        float sw = sin(time * 1.6 + wpB.x * 0.4 + wpB.z * 0.3) * ${amount.toFixed(3)} * max(position.y, 0.0);
        transformed.x += sw; transformed.z += sw * 0.5;`);
    };
    return base;
  }

  private scatter(count: number, test: (x: number, z: number) => boolean, put: (x: number, z: number, k: number) => void) {
    let k = 0;
    for (let t = 0; t < count * 12 && k < count; t++) {
      const x = (this.rng() * 2 - 1) * 84, z = (this.rng() * 2 - 1) * 84;
      if (!test(x, z)) continue;
      put(x, z, k++);
    }
    return k;
  }

  private okForPlants(x: number, z: number, minPath = 2.6) {
    if (distToPaths(x, z) < minPath) return false;
    if (Math.hypot(x - CAMP.x, z - CAMP.z) < CAMP.r - 2) return false;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 1) return false;
    return !this.world.collision.blocked(x, z, 0.6);
  }

  private buildBushes() {
    let g: THREE.BufferGeometry = mergeGeometries([
      new THREE.IcosahedronGeometry(0.7, 2).translate(0, 0.45, 0),
      new THREE.IcosahedronGeometry(0.5, 2).translate(0.55, 0.35, 0.1),
      new THREE.IcosahedronGeometry(0.55, 2).translate(-0.45, 0.35, -0.15),
    ])!;
    g = jiggle(g, 0.4, 3.2);
    gradientColors(g, new THREE.Color(0x16260e), new THREE.Color(0x56702c), 0, 1.1);
    const mat = this.windMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 0.06);
    const n = this.world.mobile ? 220 : 420;
    const mesh = new THREE.InstancedMesh(g, mat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const k = this.scatter(n, (x, z) => this.okForPlants(x, z), (x, z, i) => {
      const sc = 0.6 + this.rng() * 0.9;
      q.setFromAxisAngle(up, this.rng() * 6.3);
      s.set(sc, sc * (0.7 + this.rng() * 0.4), sc);
      p.set(x, this.world.heightAt(x, z) - 0.1, z);
      mesh.setMatrixAt(i, m.compose(p, q, s));
      mesh.setColorAt(i, col.setHSL(0.22 + this.rng() * 0.1, 0.4, 0.75 + this.rng() * 0.3));
    });
    mesh.count = k;
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildFerns() {
    // Helecho: hojas largas que salen en abanico
    const fronds: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const f = new THREE.PlaneGeometry(0.22, 0.9, 1, 4);
      const p = f.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k) + 0.45;
        p.setXYZ(k, p.getX(k) * (1 - y / 1.1), y * 0.75, y * y * 0.45);
      }
      f.rotateY((i / 7) * Math.PI * 2);
      fronds.push(f);
    }
    const g = gradientColors(mergeGeometries(fronds)!, new THREE.Color(0x1e3212), new THREE.Color(0x5e7e30), 0, 0.7);
    const mat = this.windMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), 0.12);
    const n = this.world.mobile ? 300 : 700;
    const mesh = new THREE.InstancedMesh(g, mat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const k = this.scatter(n, (x, z) => this.okForPlants(x, z, 2) && Math.hypot(x - CAMP.x, z - CAMP.z) > 22 && fbm(x * 0.05 + 9, z * 0.05) > 0.45, (x, z, i) => {
      const sc = 0.7 + this.rng() * 0.8;
      q.setFromAxisAngle(up, this.rng() * 6.3);
      s.set(sc, sc, sc);
      p.set(x, this.world.heightAt(x, z) - 0.05, z);
      mesh.setMatrixAt(i, m.compose(p, q, s));
    });
    mesh.count = k;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildPathStones() {
    const g = jiggle(new THREE.DodecahedronGeometry(0.25, 1), 0.3, 4);
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x8f877a, roughness: 0.95, flatShading: true }), 900);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let k = 0;
    for (const path of PATHS) for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let d = 0; d < len && k < 900; d += 0.9 + this.rng() * 1.2) {
        const t = d / len;
        const side = this.rng() < 0.5 ? -1 : 1;
        const off = side * (1.9 + this.rng() * 0.8);
        const x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off;
        const sc = 0.5 + this.rng() * 1.1;
        q.setFromEuler(new THREE.Euler(this.rng(), this.rng() * 6, this.rng()));
        s.set(sc * 1.3, sc * 0.5, sc);
        p.set(x, this.world.heightAt(x, z) - 0.03, z);
        mesh.setMatrixAt(k++, m.compose(p, q, s));
      }
    }
    mesh.count = k;
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildGlowMushrooms() {
    // Hongos mágicos morados grandes, en el bosque encantado (brillan de noche)
    const stem = new THREE.CylinderGeometry(0.07, 0.12, 0.7, 8); stem.translate(0, 0.35, 0);
    const cap = new THREE.SphereGeometry(0.38, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2); cap.scale(1, 0.55, 1); cap.translate(0, 0.68, 0);
    const spots = new THREE.SphereGeometry(0.4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.4); spots.scale(1, 0.56, 1); spots.translate(0, 0.685, 0);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xe9ddff, roughness: 0.6 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x8a30d0, emissive: 0xb040ff, emissiveIntensity: 0.4, roughness: 0.35 });
    const n = 90;
    const st = new THREE.InstancedMesh(stem, stemMat, n), cp = new THREE.InstancedMesh(cap, capMat, n);
    const m = new THREE.Matrix4();
    let k = 0;
    for (let t = 0; t < 4000 && k < n; t++) {
      const x = (this.rng() * 2 - 1) * 84, z = -15 - this.rng() * 70;
      if (fbm(x * 0.03 + 50, z * 0.03, 2) < 0.6 || !this.okForPlants(x, z, 2.2)) continue;
      if (Math.hypot(x - NEST.x, z - NEST.z) < 6) continue;
      for (let c = 0; c < 3 && k < n; c++) {
        const xx = x + (this.rng() - 0.5) * 2, zz = z + (this.rng() - 0.5) * 2;
        const sc = 0.6 + this.rng() * (c === 0 ? 1.4 : 0.6);
        m.makeRotationZ((this.rng() - 0.5) * 0.3).scale(new THREE.Vector3(sc, sc, sc)).setPosition(xx, this.world.heightAt(xx, zz) - 0.03, zz);
        st.setMatrixAt(k, m); cp.setMatrixAt(k, m); k++;
      }
    }
    st.count = cp.count = k;
    st.castShadow = cp.castShadow = true;
    this.group.add(st, cp);
    return capMat;
  }

  update(dt: number, t: number, night: number, focus: THREE.Vector3) {
    this.bushUniforms.time.value = t;
    this.glowMushMat.emissiveIntensity = 0.35 + night * 2.2 + Math.sin(t * 1.5) * 0.1 * night;
    lanternFlameMat.emissiveIntensity = 0.4 + night * 4 * (0.9 + Math.sin(t * 11) * 0.06);
    for (const l of this.lights) {
      l.intensity = night * 9 * (0.9 + Math.sin(t * 9 + l.position.x) * 0.08);
      l.visible = night > 0.05 && l.position.distanceTo(focus) < 60;
    }
    // Humo de chimeneas
    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      this.smokeT = 0.35;
      for (const c of this.world.chimneys) {
        if (this.puffs.length > 80) break;
        const s = new THREE.Sprite(this.smokeMat.clone());
        s.position.copy(c);
        this.group.add(s);
        this.puffs.push({ s, t: 0, life: 4 + this.rng() * 2, base: c.clone(), drift: this.rng() * 6 });
      }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.t += dt;
      const u = p.t / p.life;
      if (u >= 1) { this.group.remove(p.s); p.s.material.dispose(); this.puffs.splice(i, 1); continue; }
      p.s.position.set(p.base.x + u * 2.2 + Math.sin(p.drift + t) * 0.3, p.base.y + u * 5, p.base.z + u * 0.8);
      const sc = 0.6 + u * 2.6;
      p.s.scale.set(sc, sc, sc);
      p.s.material.opacity = (1 - u) * 0.3 * Math.min(1, u * 6);
    }
  }
}
