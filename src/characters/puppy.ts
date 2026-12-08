import * as THREE from 'three';
import { blush, capsule, eye, fabric, furShells, mat, onSurface, smile, sphere, taperedTube } from './parts';

// Perrito (relleno de la Fase 1). Las 6 razas son variaciones de color y forma del mismo modelo.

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
    coats: [{ main: '#e3a25a', light: '#f6dcb4' }, { main: '#c98436', light: '#f0c98e' }, { main: '#f0cf96', light: '#fff1da' }] },
  beagle: { label: 'Beagle', ears: 'floppy', fluffy: false, shortLegs: false, curlTail: false, mask: false, saddle: true,
    coats: [{ main: '#b8743c', light: '#ffffff', dark: '#3a2c25' }, { main: '#c98f55', light: '#fff8ee', dark: '#6b4a33' }] },
  corgi: { label: 'Corgi', ears: 'up', fluffy: false, shortLegs: true, curlTail: false, mask: false, saddle: false,
    coats: [{ main: '#e08a3c', light: '#fff4e4' }, { main: '#3b302c', light: '#ffffff' }, { main: '#c96f45', light: '#fde9d6' }] },
  mutt: { label: 'Fluffy mutt', ears: 'floppy', fluffy: true, shortLegs: false, curlTail: false, mask: false, saddle: false,
    coats: [{ main: '#8a7362', light: '#d8c8b8' }, { main: '#4a4040', light: '#bcb0a8' }, { main: '#c7a37b', light: '#f1e2cd' }] },
  samoyed: { label: 'Samoyed', ears: 'up', fluffy: true, shortLegs: false, curlTail: true, mask: false, saddle: false,
    coats: [{ main: '#fbfaf6', light: '#ffffff' }, { main: '#f3e6cc', light: '#fffaf0' }] },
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

const HX = 0.3, HY = 0.27, HZ = 0.27;

export function buildPuppy(o: PuppyOptions): PuppyRig {
  const def = BREEDS[o.breed];
  const coat = def.coats[Math.min(o.coat, def.coats.length - 1)];
  const fur = (c: string) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.9, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.4) });
  const mainM = fur(coat.main);
  const lightM = fur(coat.light);
  const darkM = fur(coat.dark ?? coat.main);
  const furLen = def.fluffy ? 0.16 : 0.08;
  const earScale = { small: 0.8, medium: 1, large: 1.25 }[o.earSize];
  const legLen = def.shortLegs ? 0.13 : 0.24;
  const lift = def.shortLegs ? -0.08 : 0;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // ---------- Cuerpo sentado ----------
  const torso = sphere(0.27, mainM);
  torso.scale.set(0.9, 1.1, 1.05);
  torso.position.set(0, 0.36 + lift, -0.04);
  torso.rotation.x = -0.25;
  furShells(torso, 0.27, coat.main, furLen);
  body.add(torso);
  if (def.saddle) {
    const saddle = sphere(0.25, darkM);
    saddle.scale.set(0.85, 0.9, 0.9);
    saddle.position.set(0, 0.42 + lift, -0.1);
    furShells(saddle, 0.25, coat.dark ?? coat.main, furLen);
    body.add(saddle);
  }
  const chest = sphere(0.2, lightM);
  chest.scale.set(1, 1.15, 0.75);
  chest.position.set(0, 0.38 + lift, 0.1);
  furShells(chest, 0.2, coat.light, furLen * 1.3);
  body.add(chest);

  // Patas traseras (ancas) y delanteras
  for (const s of [-1, 1]) {
    const haunch = sphere(0.15, mainM);
    haunch.scale.set(0.75, 0.85, 1.2);
    haunch.position.set(s * 0.18, 0.17 + lift * 0.5, -0.06);
    furShells(haunch, 0.15, coat.main, furLen);
    body.add(haunch);
    const backPaw = sphere(0.07, lightM, 20);
    backPaw.scale.set(1, 0.7, 1.5);
    backPaw.position.set(s * 0.2, 0.045, 0.08);
    body.add(backPaw);

    const leg = capsule(0.06, legLen, def.saddle || def.mask ? lightM : mainM);
    leg.position.set(s * 0.1, 0.07 + legLen / 2 + 0.02, 0.15);
    body.add(leg);
    const paw = sphere(0.072, lightM, 20);
    paw.scale.set(1, 0.7, 1.35);
    paw.position.set(s * 0.1, 0.045, 0.2);
    body.add(paw);
  }

  // Melena esponjosa (samoyedo, mestizo)
  if (def.fluffy) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const puff = sphere(0.1, i % 2 ? lightM : mainM, 16);
      puff.position.set(Math.cos(a) * 0.2, 0.58 + lift + Math.sin(a * 2) * 0.02, Math.sin(a) * 0.16 + 0.02);
      furShells(puff, 0.1, i % 2 ? coat.light : coat.main, 0.2);
      body.add(puff);
    }
  }

  // Pañuelo / capita roja con escudo dorado (castillo)
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 12, 32), fabric(o.collarColor));
  collar.rotation.x = Math.PI / 2 - 0.3;
  collar.position.set(0, 0.6 + lift, 0.03);
  body.add(collar);
  const scarfShape = new THREE.Shape();
  scarfShape.moveTo(-0.17, 0); scarfShape.lineTo(0.17, 0); scarfShape.lineTo(0, -0.2); scarfShape.closePath();
  const scarf = new THREE.Mesh(new THREE.ExtrudeGeometry(scarfShape, { depth: 0.02, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.01, bevelSegments: 3 }), fabric(o.collarColor));
  scarf.position.set(0, 0.6 + lift, 0.24);
  scarf.rotation.x = -0.35;
  scarf.castShadow = true;
  body.add(scarf);
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(-0.04, 0.03); shieldShape.lineTo(0.04, 0.03); shieldShape.lineTo(0.04, -0.01);
  shieldShape.quadraticCurveTo(0.03, -0.045, 0, -0.06); shieldShape.quadraticCurveTo(-0.03, -0.045, -0.04, -0.01); shieldShape.closePath();
  const shield = new THREE.Mesh(new THREE.ExtrudeGeometry(shieldShape, { depth: 0.01, bevelEnabled: false }),
    mat('#f0c24a', { metalness: 0.6, roughness: 0.3, emissive: new THREE.Color('#8a5a00'), emissiveIntensity: 0.3 }));
  shield.position.set(0, 0.55 + lift, 0.28);
  shield.rotation.x = -0.35;
  body.add(shield);

  // ---------- Cabeza ----------
  const head = new THREE.Group();
  head.position.set(0, 0.86 + lift, 0.05);
  body.add(head);
  const skull = sphere(1, def.mask ? darkM : mainM, 48);
  skull.scale.set(HX, HY, HZ);
  furShells(skull, 1, def.mask ? coat.dark ?? coat.main : coat.main, furLen * 0.45);
  head.add(skull);
  if (def.mask) {
    // Cara blanca del husky
    const face = sphere(1, lightM, 40);
    face.scale.set(HX * 0.92, HY * 0.75, HZ * 0.9);
    face.position.set(0, -0.06, 0.04);
    furShells(face, 1, coat.light, furLen * 0.4);
    head.add(face);
    for (const s of [-1, 1]) {
      const brow = sphere(0.04, lightM, 12);
      onSurface(brow, HX, HY, HZ, s * 0.1, 0.13, -0.01);
      head.add(brow);
    }
  }
  // Hocico
  const muzzle = sphere(0.14, lightM, 32);
  muzzle.scale.set(1.15, 0.82, 0.95);
  muzzle.position.set(0, -0.08, 0.2);
  furShells(muzzle, 0.14, coat.light, 0.05);
  head.add(muzzle);
  const nose = sphere(0.05, mat('#1d1616', { roughness: 0.15, clearcoat: 1 }), 20);
  nose.scale.set(1.35, 0.95, 1);
  nose.position.set(0, -0.02, 0.33);
  head.add(nose);
  const noseShine = sphere(0.014, new THREE.MeshBasicMaterial({ color: 0xffffff }), 8);
  noseShine.position.set(0.02, 0.0, 0.375);
  head.add(noseShine);

  // Boca con lengüita (se puede abrir al ladrar)
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.13, 0.3);
  const lip = smile(0.05, 0.011, '#3a2520');
  mouth.add(lip);
  const tongue = capsule(0.032, 0.03, mat('#f07b8c', { roughness: 0.4 }));
  tongue.scale.z = 0.5;
  tongue.position.set(0, -0.05, 0.005);
  mouth.add(tongue);
  head.add(mouth);

  // Ojos
  const leftColor = o.eyes === 'blue' || o.eyes === 'two-color' ? '#4d8fd6' : '#5a3418';
  const rightColor = o.eyes === 'blue' ? '#4d8fd6' : '#5a3418';
  for (const s of [-1, 1]) {
    const e = onSurface(eye(0.075, s < 0 ? leftColor : rightColor, def.mask ? lightM : mainM, '#2a1a12'), HX, HY, HZ, s * 0.12, 0.05, -0.012);
    head.add(e);
    head.add(onSurface(blush(0.05), HX, HY, HZ, s * 0.2, -0.06, 0.002));
  }

  // Cejitas (manchas expresivas, como en los dibujos animados)
  for (const s of [-1, 1]) {
    const brow = onSurface(sphere(0.028, def.mask ? lightM : mat(new THREE.Color(coat.main).multiplyScalar(0.75).getStyle()), 12), HX, HY, HZ, s * 0.11, 0.16, -0.004);
    brow.scale.set(1.4, 0.7, 0.5);
    head.add(brow);
  }

  // Orejas
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const earM = def.saddle ? mainM : def.mask ? darkM : mainM;
    const pivot = new THREE.Group();
    if (def.ears === 'floppy') {
      pivot.position.set(s * 0.24, 0.12, -0.02);
      const ear = sphere(0.13, earM, 28);
      ear.scale.set(0.42 * earScale, 1.15 * earScale, 0.8 * earScale);
      ear.position.y = -0.13 * earScale;
      furShells(ear, 0.13, def.mask ? coat.dark ?? coat.main : coat.main, 0.12);
      pivot.add(ear);
      pivot.rotation.z = s * 0.28;
    } else {
      pivot.position.set(s * 0.15, 0.2, -0.02);
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09 * earScale, 0.2 * earScale, 24), earM);
      ear.scale.z = 0.5;
      ear.position.y = 0.09 * earScale;
      ear.castShadow = true;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.05 * earScale, 0.13 * earScale, 16), mat('#f2b2b2'));
      inner.scale.z = 0.3;
      inner.position.set(0, 0.075 * earScale, 0.025);
      pivot.add(ear, inner);
      pivot.rotation.z = -s * 0.32;
    }
    head.add(pivot);
    ears.push(pivot);
  }

  // ---------- Cola ----------
  const tail = new THREE.Group();
  tail.position.set(0, 0.22 + lift, -0.3);
  const curve = def.curlTail
    ? new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.2, -0.12), new THREE.Vector3(0, 0.34, -0.02), new THREE.Vector3(0, 0.3, 0.1)])
    : new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.12, -0.15), new THREE.Vector3(0, 0.3, -0.2)]);
  const tailMesh = taperedTube(curve.points, def.fluffy || def.curlTail ? 0.075 : 0.055, def.mask ? darkM : mainM, 0.5);
  const tip = sphere(def.fluffy || def.curlTail ? 0.065 : 0.05, def.saddle ? lightM : def.mask ? lightM : mainM, 16);
  tip.position.copy(curve.getPoint(1));
  tail.add(tailMesh, tip);
  body.add(tail);

  return { root, body, head, tail, earL: ears[0], earR: ears[1], mouth };
}
