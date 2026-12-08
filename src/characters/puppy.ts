import * as THREE from 'three';
import { eye, fabric, HIGH_QUALITY, mat } from './parts';
import {
  carve, ellipsoid, falloff, furLayers, mesh, roundCone, sphere, surfaceZ, sweep, union, type SDF, type V3,
} from '../sculpt/sdf';

// Perrito ESCULPIDO con código, con pelaje por capas. Las 6 razas cambian colores, orejas, patas y cola.

export type Breed = 'golden' | 'beagle' | 'corgi' | 'mutt' | 'samoyed' | 'husky';

interface BreedDef {
  label: string;
  coats: { main: string; light: string; dark?: string }[]; // 2 o 3 pelajes por raza
  ears: 'floppy' | 'up';
  fluffy: boolean;
  shortLegs: boolean;
  curlTail: boolean;
  mask: boolean; // cara blanca con "antifaz" (husky)
  saddle: boolean; // manto oscuro en la espalda (beagle)
}

export const BREEDS: Record<Breed, BreedDef> = {
  golden: { label: 'Golden', ears: 'floppy', fluffy: false, shortLegs: false, curlTail: false, mask: false, saddle: false,
    coats: [{ main: '#e0a058', light: '#f7dcb2' }, { main: '#c98436', light: '#f0c98e' }, { main: '#f0cf96', light: '#fff1da' }] },
  beagle: { label: 'Beagle', ears: 'floppy', fluffy: false, shortLegs: false, curlTail: false, mask: false, saddle: true,
    coats: [{ main: '#b8743c', light: '#ffffff', dark: '#3a2c25' }, { main: '#c98f55', light: '#fff8ee', dark: '#6b4a33' }] },
  corgi: { label: 'Corgi', ears: 'up', fluffy: false, shortLegs: true, curlTail: false, mask: false, saddle: false,
    coats: [{ main: '#e08a3c', light: '#fff4e4' }, { main: '#3b302c', light: '#ffffff' }, { main: '#c96f45', light: '#fde9d6' }] },
  mutt: { label: 'Fluffy mutt', ears: 'floppy', fluffy: true, shortLegs: false, curlTail: false, mask: false, saddle: false,
    coats: [{ main: '#8a7362', light: '#d8c8b8' }, { main: '#4a4040', light: '#bcb0a8' }, { main: '#c7a37b', light: '#f1e2cd' }] },
  samoyed: { label: 'Samoyed', ears: 'up', fluffy: true, shortLegs: false, curlTail: true, mask: false, saddle: false,
    coats: [{ main: '#f7f5ef', light: '#ffffff' }, { main: '#f1e3c8', light: '#fffaf0' }] },
  husky: { label: 'Siberian husky', ears: 'up', fluffy: false, shortLegs: false, curlTail: true, mask: true, saddle: false,
    coats: [{ main: '#6f7680', light: '#ffffff', dark: '#3c4048' }, { main: '#a0623a', light: '#ffffff', dark: '#6b3f24' },
      { main: '#2f3238', light: '#f4f4f4', dark: '#1d1f23' }] },
};

export interface PuppyOptions {
  breed: Breed;
  coat: number;
  eyes: 'brown' | 'blue' | 'two-color';
  earSize: 'small' | 'medium' | 'large';
  collarColor: string;
  gender: 'boy' | 'girl';
}

export const COLLAR_COLORS = ['#c23b36', '#3f6fb5', '#4f9d6f', '#e0a83a', '#8a5cc4'];

export const DEFAULT_PUPPY: PuppyOptions = {
  breed: 'golden', coat: 0, eyes: 'brown', earSize: 'medium', collarColor: COLLAR_COLORS[0], gender: 'boy',
};

export interface PuppyRig {
  root: THREE.Group;
  body: THREE.Group; // todo lo que se mueve (saltar, girar)
  head: THREE.Group;
  tail: THREE.Group;
  earL: THREE.Object3D;
  earR: THREE.Object3D;
  mouth: THREE.Group;
}

const LAYERS = HIGH_QUALITY ? 10 : 6;

function furMaterial() {
  return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.85, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color('#fff4e0') });
}

/** Malla esculpida + capas de pelaje. */
function furry(f: SDF, min: V3, max: V3, cell: number, color: (x: number, y: number, z: number, c: THREE.Color) => void, furLen: number, density = 240) {
  const geo = mesh(f, min, max, cell, { ao: 0.025, color });
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, furMaterial());
  m.castShadow = true;
  g.add(m, furLayers(geo, furLen, LAYERS, density));
  return g;
}

export function buildPuppy(o: PuppyOptions): PuppyRig {
  const def = BREEDS[o.breed];
  const coat = def.coats[Math.min(o.coat, def.coats.length - 1)];
  const main = new THREE.Color(coat.main), light = new THREE.Color(coat.light), dark = new THREE.Color(coat.dark ?? coat.main);
  const furLen = def.fluffy ? 0.03 : 0.014;
  const legK = def.shortLegs ? 0.55 : 1; // patas cortas del corgi
  const drop = def.shortLegs ? -0.09 : 0;
  const earScale = { small: 0.8, medium: 1, large: 1.2 }[o.earSize];

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // ---------- Cuerpo sentado ----------
  const ly = (y: number) => y * legK; // acortar patas
  const bodyF = union(0.05,
    ellipsoid([0, 0.3 + drop, -0.04], [0.19, 0.235, 0.21], [-0.35, 0, 0]),
    ellipsoid([0, 0.38 + drop, 0.08], [0.15, 0.17, 0.12]),
    ellipsoid([-0.14, 0.15 + drop * 0.6, -0.06], [0.1, 0.12, 0.15]),
    ellipsoid([0.14, 0.15 + drop * 0.6, -0.06], [0.1, 0.12, 0.15]),
    roundCone([-0.075, ly(0.3), 0.12], [-0.075, 0.05, 0.15], 0.05, 0.042),
    roundCone([0.075, ly(0.3), 0.12], [0.075, 0.05, 0.15], 0.05, 0.042),
    ellipsoid([-0.075, 0.035, 0.18], [0.05, 0.035, 0.065]),
    ellipsoid([0.075, 0.035, 0.18], [0.05, 0.035, 0.065]),
    ellipsoid([-0.16, 0.03, 0.07], [0.05, 0.03, 0.075]),
    ellipsoid([0.16, 0.03, 0.07], [0.05, 0.03, 0.075]),
    roundCone([0, 0.42 + drop, 0.03], [0, 0.64 + drop, 0.07], 0.11, 0.1),
  );
  const bodyColor = (x: number, y: number, z: number, c: THREE.Color) => {
    c.copy(main);
    const chest = z > 0.06 && y > 0.12 && y < 0.62 + drop && Math.abs(x) < 0.13;
    if (chest || y < 0.075) c.copy(light); // pecho y patitas claras
    if (def.saddle && z < 0.0 && y > 0.22 + drop) c.copy(dark);
    if (def.mask && (z < 0.04 && y > 0.2 + drop)) c.copy(dark);
    if (def.mask && (y < 0.3 && z > 0.05)) c.copy(light);
  };
  body.add(furry(bodyF, [-0.3, -0.01, -0.33], [0.3, 0.74 + drop, 0.3], 0.009, bodyColor, furLen));

  // Pañuelo rojo con escudo dorado (castillo)
  const neckY = 0.57 + drop;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.026, 12, 36), fabric(o.collarColor));
  collar.rotation.x = Math.PI / 2 - 0.35;
  collar.position.set(0, neckY, 0.055);
  body.add(collar);
  const scarfShape = new THREE.Shape();
  scarfShape.moveTo(-0.13, 0); scarfShape.lineTo(0.13, 0); scarfShape.quadraticCurveTo(0.02, -0.1, 0, -0.17); scarfShape.quadraticCurveTo(-0.02, -0.1, -0.13, 0);
  const scarf = new THREE.Mesh(new THREE.ExtrudeGeometry(scarfShape, { depth: 0.015, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 16 }), fabric(o.collarColor));
  scarf.position.set(0, neckY - 0.01, 0.16);
  scarf.rotation.x = -0.4;
  scarf.castShadow = true;
  body.add(scarf);
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(-0.032, 0.025); shieldShape.lineTo(0.032, 0.025); shieldShape.lineTo(0.032, -0.008);
  shieldShape.quadraticCurveTo(0.025, -0.036, 0, -0.048); shieldShape.quadraticCurveTo(-0.025, -0.036, -0.032, -0.008); shieldShape.closePath();
  const shield = new THREE.Mesh(new THREE.ExtrudeGeometry(shieldShape, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 2 }),
    mat('#f0c24a', { metalness: 0.7, roughness: 0.3 }));
  shield.position.set(0, neckY - 0.045, 0.19);
  shield.rotation.x = -0.4;
  body.add(shield);

  // ---------- Cabeza ----------
  const head = new THREE.Group();
  head.position.set(0, 0.76 + drop, 0.09);
  body.add(head);
  const EYE: V3 = [0.083, 0.025, 0.152];
  let headF = union(0.06,
    ellipsoid([0, 0.02, -0.02], [0.21, 0.19, 0.19]),
    sphere([-0.09, -0.05, 0.09], 0.09), sphere([0.09, -0.05, 0.09], 0.09),
    ellipsoid([0, -0.06, 0.15], [0.1, 0.075, 0.095]),
    ellipsoid([0, -0.11, 0.12], [0.06, 0.035, 0.05]),
  );
  headF = union(0.04, headF, sphere([-0.07, 0.075, 0.12], 0.045), sphere([0.07, 0.075, 0.12], 0.045)); // cejitas
  headF = carve(headF, union(0, sphere([-EYE[0], EYE[1], EYE[2]], 0.056), sphere(EYE, 0.056)), 0.015);
  const mzF = (x: number, y: number) => surfaceZ(headF, x, y, 0.5, 0) - 0.003;
  headF = carve(headF, sweep([[-0.055, -0.085, mzF(-0.055, -0.085)], [0, -0.105, mzF(0, -0.105)], [0.055, -0.085, mzF(0.055, -0.085)]], 0.007, 0.007), 0.006);
  const noseZ = surfaceZ(headF, 0, -0.03, 0.5, 0);
  const headColor = (x: number, y: number, z: number, c: THREE.Color) => {
    c.copy(def.mask ? dark : main);
    const muzzle = falloff(x, y, z, [0, -0.07, 0.2], 0.13);
    c.lerp(light, Math.min(1, muzzle * 2.2));
    if (def.saddle) c.lerp(light, falloff(x, y, z, [0, 0.12, 0.17], 0.07) * 1.5 > 0.5 && Math.abs(x) < 0.03 ? 1 : 0); // franja blanca
    if (def.mask) {
      const face = y < 0.0 || (Math.abs(x) < 0.04 && z > 0.1) || falloff(x, y, z, [Math.sign(x) * 0.07, 0.085, 0.15], 0.04) > 0.2;
      if (face) c.copy(light);
    }
    c.lerp(new THREE.Color('#ff9a8a'), Math.min(1, falloff(x, y, z, [-0.12, -0.04, 0.13], 0.05) + falloff(x, y, z, [0.12, -0.04, 0.13], 0.05)) * 0.35);
  };
  head.add(furry(headF, [-0.27, -0.2, -0.24], [0.27, 0.24, 0.27], 0.0065, headColor, furLen * 0.55, 300));

  // Nariz brillante, boca y lengüita
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 24, 16), mat('#1d1616', { roughness: 0.2, clearcoat: 1 }));
  nose.scale.set(1.15, 0.72, 0.8);
  nose.position.set(0, -0.03, noseZ - 0.005);
  head.add(nose);
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.112, mzF(0, -0.112) - 0.004);
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 12), mat('#f07b8c', { roughness: 0.4, clearcoat: 0.3 }));
  tongue.scale.set(0.95, 1.2, 0.4);
  tongue.position.set(0, -0.03, 0.01);
  mouth.add(tongue);
  head.add(mouth);

  // Ojos
  const leftColor = o.eyes === 'blue' || o.eyes === 'two-color' ? '#4d8fd6' : '#5a3418';
  const rightColor = o.eyes === 'blue' ? '#4d8fd6' : '#5a3418';
  const lidM = mat((def.mask ? dark : main).getStyle(), { roughness: 0.8 });
  for (const s of [-1, 1]) {
    const e = eye(0.05, s < 0 ? leftColor : rightColor, lidM, '#2a1a12', -1.0);
    e.position.set(s * EYE[0], EYE[1], EYE[2]);
    e.rotation.y = s * 0.25;
    head.add(e);
  }

  // Orejas
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    const earColor = def.saddle ? main : def.mask ? dark : main;
    if (def.ears === 'floppy') {
      pivot.position.set(s * 0.17, 0.1, -0.02);
      const f = ellipsoid([0, -0.1 * earScale, 0.01], [0.035, 0.12 * earScale, 0.075 * earScale], [0.15, 0, 0]);
      pivot.add(furry(f, [-0.08, -0.26, -0.12], [0.08, 0.06, 0.12], 0.007, (_x, _y, _z, c) => c.copy(earColor).multiplyScalar(0.92), furLen * 0.8, 260));
      pivot.rotation.z = s * 0.35;
    } else {
      pivot.position.set(s * 0.12, 0.17, -0.03);
      const cone = roundCone([0, 0, 0], [0, 0.15 * earScale, 0], 0.065 * earScale, 0.012);
      const f: SDF = (x, y, z) => cone(x, y, z / 0.45);
      pivot.add(furry(f, [-0.09, -0.08, -0.06], [0.09, 0.2, 0.06], 0.006, (x, y, z, c) => {
        c.copy(earColor);
        if (z > 0.008 && Math.abs(x) < 0.035 * earScale && y > 0.01 && y < 0.11 * earScale) c.set('#f2b2b2');
      }, furLen * 0.6, 260));
      pivot.rotation.z = -s * 0.3;
      pivot.rotation.x = -0.15;
    }
    head.add(pivot);
    ears.push(pivot);
  }

  // ---------- Cola ----------
  const tail = new THREE.Group();
  tail.position.set(0, 0.16 + drop * 0.5, -0.24);
  const pts: V3[] = def.curlTail
    ? [[0, 0, 0], [0, 0.12, -0.1], [0, 0.26, -0.08], [0, 0.3, 0.02]]
    : [[0, 0, 0], [0, 0.06, -0.12], [0, 0.18, -0.2], [0, 0.3, -0.2]];
  const tailF = sweep(pts, def.fluffy || def.curlTail ? 0.05 : 0.04, 0.018, 0.02);
  tail.add(furry(tailF, [-0.08, -0.06, -0.28], [0.08, 0.38, 0.1], 0.007, (_x, y, _z, c) => {
    c.copy(def.mask ? dark : main);
    if ((def.saddle || def.mask) && y > 0.25) c.copy(light);
  }, furLen * 1.6, 220));
  body.add(tail);

  return { root, body, head, tail, earL: ears[0], earR: ears[1], mouth };
}
