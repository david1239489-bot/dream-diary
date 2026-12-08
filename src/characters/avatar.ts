import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { blush, capsule, eye, fabric, mat, onSurface, smile, sphere, starShape } from './parts';

// Avatar del niño o la niña (relleno de la Fase 1, estilo muñeco animado).

export type HairStyle = 'short' | 'messy' | 'long' | 'curly' | 'braids' | 'bun';

export interface AvatarOptions {
  gender: 'boy' | 'girl';
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyeColor: string;
  freckles: boolean;
  glasses: boolean;
  dimples: boolean;
  suitColor: string;
  capeColor: string;
  outfit: 'adventurer' | 'pajamas';
}

// Paletas del documento de diseño ("The main cast")
export const SKIN_TONES = ['#f2c3a0', '#e3a984', '#c98a62', '#9c6440', '#6a4029'];
export const HAIR_COLORS = ['#22201f', '#5a3a22', '#a86a32', '#e3bd6a', '#b8432c'];
export const EYE_COLORS = ['#5b3a1f', '#2f6e4a', '#3a6fb5', '#7b8088'];
export const SUIT_COLORS = ['#4f9d6f', '#c0453f', '#3f6fb5', '#d9a93f', '#7d5bbf'];
export const HAIR_STYLES: HairStyle[] = ['short', 'messy', 'long', 'curly', 'braids', 'bun'];

export const DEFAULT_AVATAR: AvatarOptions = {
  gender: 'boy', skin: SKIN_TONES[0], hairStyle: 'messy', hairColor: HAIR_COLORS[1],
  eyeColor: EYE_COLORS[2], freckles: true, glasses: false, dimples: false,
  suitColor: SUIT_COLORS[0], capeColor: '#c23b36', outfit: 'adventurer',
};

export interface AvatarRig {
  root: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
}

// Medidas de la cabeza (elipsoide)
const RX = 0.43, RY = 0.41, RZ = 0.4;
const HEAD_Y = 1.42;

export function buildAvatar(o: AvatarOptions): AvatarRig {
  const root = new THREE.Group();
  const skinM = mat(o.skin, { roughness: 0.55 });
  const hairM = mat(o.hairColor, { roughness: 0.45, clearcoat: 0.3 });
  const pj = o.outfit === 'pajamas';
  const shirtM = pj ? fabric('#9fc3ea') : fabric(o.suitColor);
  const pantsM = pj ? fabric('#9fc3ea') : fabric('#5a4b44');
  const bootM = mat('#7a4a2b', { roughness: 0.5, clearcoat: 0.4 });

  // ---------- Cabeza ----------
  const head = new THREE.Group();
  head.position.y = HEAD_Y;
  const skull = sphere(1, skinM, 48);
  skull.scale.set(RX, RY, RZ);
  head.add(skull);

  const eyeSize = 0.105;
  for (const s of [-1, 1]) {
    const e = onSurface(eye(eyeSize, o.eyeColor), RX, RY, RZ, s * 0.155, 0.02, -0.03);
    head.add(e);
    // ceja
    const brow = capsule(0.014, 0.09, mat(o.hairColor));
    onSurface(brow, RX, RY, RZ, s * 0.16, 0.17, 0.005);
    brow.rotateZ(Math.PI / 2 + s * 0.15);
    head.add(brow);
    // pestañas para la niña
    if (o.gender === 'girl') {
      const lash = capsule(0.01, 0.04, mat('#2a1d18'));
      onSurface(lash, RX, RY, RZ, s * 0.25, 0.09, 0.005);
      lash.rotateZ(s * 0.9);
      head.add(lash);
    }
    head.add(onSurface(blush(0.065), RX, RY, RZ, s * 0.25, -0.1, 0.002));
    // oreja
    const ear = sphere(0.085, skinM);
    ear.scale.set(0.5, 1, 0.75);
    ear.position.set(s * RX * 0.97, -0.02, -0.02);
    head.add(ear);
  }
  const nose = onSurface(sphere(0.032, skinM), RX, RY, RZ, 0, -0.07, -0.005);
  nose.scale.set(1.2, 1, 1);
  head.add(nose);
  const mouth = onSurface(smile(0.07, 0.016, '#8e3a3a'), RX, RY, RZ, 0, -0.18, -0.005);
  mouth.rotateZ(Math.PI);
  head.add(mouth);

  if (o.freckles) {
    const fm = new THREE.MeshBasicMaterial({ color: 0xc27a55 });
    const spots: [number, number][] = [[0.2, -0.06], [0.24, -0.04], [0.22, -0.1], [0.27, -0.08]];
    for (const s of [-1, 1]) for (const [x, y] of spots) head.add(onSurface(sphere(0.011, fm, 8), RX, RY, RZ, s * x, y, 0));
  }
  if (o.dimples) {
    const dm = mat('#c9876a');
    for (const s of [-1, 1]) head.add(onSurface(sphere(0.012, dm, 8), RX, RY, RZ, s * 0.12, -0.2, -0.004));
  }
  if (o.glasses) {
    const gm = mat('#3b3b46', { metalness: 0.4, roughness: 0.3 });
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.012, 8, 32), gm);
      onSurface(ring, RX, RY, RZ, s * 0.155, 0.02, 0.06);
      head.add(ring);
    }
    const bridge = capsule(0.01, 0.06, gm);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.04, RZ + 0.04);
    head.add(bridge);
  }
  addHair(head, o.hairStyle, hairM);
  root.add(head);

  // ---------- Cuello y cuerpo ----------
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.14, 16), skinM);
  neck.position.y = 1.04;
  root.add(neck);

  // Túnica: perfil girado (más ancha abajo)
  const pts = [
    [0, 0.42], [0.31, 0.42], [0.33, 0.47], [0.29, 0.7], [0.26, 0.9], [0.2, 1.0], [0.08, 1.03], [0, 1.03],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const tunic = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), shirtM);
  tunic.castShadow = true;
  tunic.scale.z = 0.85;
  root.add(tunic);

  if (!pj) {
    // Cuello en V color crema
    const vm = mat('#f3e6c4');
    for (const s of [-1, 1]) {
      const v = capsule(0.013, 0.13, vm);
      v.position.set(s * 0.045, 0.94, 0.2);
      v.rotation.set(-0.35, 0, s * 0.55);
      root.add(v);
    }
    // Cinturón con hebilla dorada
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.31, 0.06, 40), mat('#6b4226'));
    belt.scale.z = 0.86;
    belt.position.y = 0.64;
    root.add(belt);
    const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.07, 0.03, 2, 0.01), mat('#e9b949', { metalness: 0.7, roughness: 0.3 }));
    buckle.position.set(0, 0.64, 0.27);
    root.add(buckle);
    // Diario colgado del cinturón
    const diary = new THREE.Group();
    const book = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.19, 0.05, 2, 0.012), mat('#8a4b2a'));
    const star = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.045, 0.02)),
      new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0xf2a91e, emissiveIntensity: 0.8 }));
    star.position.z = 0.027;
    diary.add(book, star);
    diary.position.set(0.21, 0.55, 0.2);
    diary.rotation.set(-0.1, 0.5, -0.12);
    root.add(diary);

    // Capa
    const cape = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.46, 0.78, 32, 1, true, Math.PI / 2 + 0.25, Math.PI - 0.5),
      fabric(o.capeColor),
    );
    cape.material.side = THREE.DoubleSide;
    cape.position.set(0, 0.6, -0.03);
    cape.castShadow = true;
    root.add(cape);
    const clasp = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 10, 30), fabric(o.capeColor));
    clasp.rotation.x = Math.PI / 2;
    clasp.position.y = 1.0;
    root.add(clasp);
  } else {
    // Botones del pijama
    for (let i = 0; i < 3; i++) {
      const b = sphere(0.02, mat('#ffffff'), 10);
      b.position.set(0, 0.85 - i * 0.12, 0.25 + i * 0.012);
      root.add(b);
    }
  }

  // ---------- Brazos (pivote en el hombro) ----------
  const makeArm = (s: number) => {
    const arm = new THREE.Group();
    arm.position.set(s * 0.29, 0.95, 0);
    const sleeve = capsule(0.075, 0.26, shirtM);
    sleeve.position.y = -0.17;
    const hand = sphere(0.075, skinM);
    hand.position.y = -0.38;
    arm.add(sleeve, hand);
    arm.rotation.z = s * 0.12;
    root.add(arm);
    return arm;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // ---------- Piernas (pivote en la cadera) ----------
  const makeLeg = (s: number) => {
    const leg = new THREE.Group();
    leg.position.set(s * 0.12, 0.45, 0);
    const thigh = capsule(0.085, 0.2, pantsM);
    thigh.position.y = -0.17;
    const boot = new THREE.Mesh(new RoundedBoxGeometry(0.19, pj ? 0.1 : 0.2, 0.27, 3, 0.06), pj ? mat('#f4f0ea') : bootM);
    boot.position.set(0, pj ? -0.39 : -0.35, 0.035);
    boot.castShadow = true;
    leg.add(thigh, boot);
    root.add(leg);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return { root, head, armL, armR, legL, legR };
}

// ---------- Peinados ----------
function addHair(head: THREE.Group, style: HairStyle, m: THREE.Material) {
  // Casquete que cubre la parte de arriba y de atrás
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.45), m);
  cap.scale.set(RX * 1.07, RY * 1.08, RZ * 1.07);
  cap.rotation.x = -0.32;
  cap.castShadow = true;
  head.add(cap);
  const back = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20, Math.PI, Math.PI, 0, Math.PI * 0.68), m);
  back.scale.set(RX * 1.06, RY * 1.05, RZ * 1.06);
  head.add(back);

  // Flequillo: mechones redondos sobre la frente
  const fringe = (n: number, spread: number, y: number, size: number) => {
    for (let i = 0; i < n; i++) {
      const x = -spread + (2 * spread * i) / (n - 1);
      const tuft = sphere(size, m, 20);
      tuft.scale.set(1.1, 0.75, 0.6);
      onSurface(tuft, RX * 1.05, RY * 1.05, RZ * 1.05, x, y - Math.abs(x) * 0.25, -0.02);
      head.add(tuft);
    }
  };

  switch (style) {
    case 'short':
      fringe(4, 0.22, 0.29, 0.09);
      break;
    case 'messy': {
      fringe(5, 0.26, 0.28, 0.1);
      // Remolino hacia arriba, como en el dibujo
      const curl = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.25, 16), m);
      curl.position.set(0.05, RY + 0.12, -0.02);
      curl.rotation.set(-0.5, 0, -0.5);
      head.add(curl);
      for (const [x, z, r] of [[-0.3, 0.05, 0.6], [0.32, 0.0, -0.6]] as const) {
        const t = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 12), m);
        t.position.set(x, 0.3, z);
        t.rotation.z = r;
        head.add(t);
      }
      break;
    }
    case 'long': {
      fringe(5, 0.26, 0.3, 0.09);
      for (const s of [-1, 1]) {
        const side = capsule(0.13, 0.45, m);
        side.position.set(s * 0.36, -0.2, -0.12);
        side.rotation.z = s * 0.08;
        head.add(side);
      }
      const backLong = capsule(0.3, 0.35, m);
      backLong.scale.z = 0.6;
      backLong.position.set(0, -0.22, -0.22);
      head.add(backLong);
      break;
    }
    case 'curly': {
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const ring = i % 2 === 0 ? 0.5 : 0.85;
        const x = Math.cos(a) * RX * ring;
        const z = Math.sin(a) * RZ * ring - 0.06;
        const c = sphere(0.11, m, 20);
        c.position.set(x, RY * 0.75 + (1 - ring) * 0.25, z);
        head.add(c);
      }
      fringe(5, 0.27, 0.28, 0.09);
      break;
    }
    case 'braids': {
      fringe(5, 0.25, 0.3, 0.09);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const b = sphere(0.075 - i * 0.006, m, 18);
          b.position.set(s * (0.36 + i * 0.01), -0.1 - i * 0.11, -0.05 + i * 0.02);
          head.add(b);
        }
        const tie = sphere(0.035, mat('#e85d8a'), 12);
        tie.position.set(s * 0.41, -0.62, 0.04);
        head.add(tie);
      }
      break;
    }
    case 'bun': {
      fringe(4, 0.2, 0.3, 0.085);
      const bun = sphere(0.17, m, 28);
      bun.position.set(0, RY + 0.08, -0.18);
      head.add(bun);
      break;
    }
  }
}
