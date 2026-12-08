import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { blush, capsule, eye, fabric, mat, onSurface, skin, sphere, starShape, surfacePoint, taperedTube } from './parts';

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
const RX = 0.43, RY = 0.42, RZ = 0.41;
const HEAD_Y = 1.42;

/** Cabeza esculpida: mejillas llenas, mentón más fino y frente amplia. */
function sculptedHead(m: THREE.Material) {
  const geo = new THREE.SphereGeometry(1, 72, 54);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const bump = (c: THREE.Vector3, s: number, k: number) => k * Math.exp(-v.distanceToSquared(c) / (s * s));
  const cheekL = new THREE.Vector3(-0.55, -0.3, 0.72), cheekR = new THREE.Vector3(0.55, -0.3, 0.72);
  const chin = new THREE.Vector3(0, -0.85, 0.45);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    let scale = 1;
    if (v.y < 0) scale *= 1 - 0.13 * Math.pow(-v.y, 1.5) * (0.6 + 0.4 * Math.max(v.z, 0)); // mandíbula
    if (v.y > 0.15) scale *= 1 + 0.035 * v.y; // frente
    scale += bump(cheekL, 0.35, 0.07) + bump(cheekR, 0.35, 0.07) + bump(chin, 0.3, 0.04);
    v.multiplyScalar(scale);
    pos.setXYZ(i, v.x * RX, v.y * RY, v.z * RZ);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, m);
  mesh.castShadow = true;
  return mesh;
}

/** Boca sonriente abierta: interior oscuro, dientes de arriba y lengüita. */
function openSmile(skinM: THREE.Material) {
  const g = new THREE.Group();
  const w = 0.085, h = 0.06;
  const shape = new THREE.Shape();
  shape.moveTo(-w, 0.008);
  shape.quadraticCurveTo(0, 0.022, w, 0.008);
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    shape.lineTo(w * Math.cos(a), -h * Math.sin(a));
  }
  const inside = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), mat('#5a1f24', { roughness: 0.6 }));
  g.add(inside);
  const teeth = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, 0.022), mat('#fffaf2', { roughness: 0.3 }));
  teeth.position.set(0, -0.004, 0.002);
  g.add(teeth);
  const tongue = sphere(0.045, mat('#e8737f', { roughness: 0.45 }), 20);
  tongue.scale.set(1.2, 0.55, 0.2);
  tongue.position.set(0, -0.042, 0.001);
  g.add(tongue);
  // labios: borde suave del color de la piel
  const lipPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    lipPts.push(new THREE.Vector3(w * Math.cos(a), -h * Math.sin(a), 0));
  }
  const lip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lipPts), 32, 0.008, 8), skinM);
  g.add(lip);
  return g;
}

export function buildAvatar(o: AvatarOptions): AvatarRig {
  const root = new THREE.Group();
  const skinM = skin(o.skin);
  const lipShade = skin(new THREE.Color(o.skin).multiplyScalar(0.88));
  const hairM = mat(o.hairColor, { roughness: 0.42, sheen: 0.8, sheenRoughness: 0.35, sheenColor: new THREE.Color(o.hairColor).lerp(new THREE.Color(0xffffff), 0.45), clearcoat: 0.25 });
  const pj = o.outfit === 'pajamas';
  const shirtM = pj ? fabric('#9fc3ea') : fabric(o.suitColor);
  const pantsM = pj ? fabric('#9fc3ea') : fabric('#5a4b44');
  const bootM = mat('#7a4a2b', { roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.4 });

  // ---------- Cabeza ----------
  const head = new THREE.Group();
  head.position.y = HEAD_Y;
  head.add(sculptedHead(skinM));

  for (const s of [-1, 1]) {
    head.add(onSurface(eye(0.108, o.eyeColor, skinM, o.gender === 'girl' ? '#1c1412' : '#3a2a22'), RX, RY, RZ, s * 0.16, 0.03, -0.035));
    // ceja: mechón fino que se adelgaza hacia afuera
    const browPts = [-0.06, -0.02, 0.02, 0.06].map((dx, i) =>
      surfacePoint(new THREE.Vector3(s * (0.16 + dx * 1.1), 0.19 + (i === 1 || i === 2 ? 0.02 : 0) - (dx * s > 0 ? 0.01 : 0), RZ * 0.9), RX, RY, RZ, 0.035));
    head.add(taperedTube(s > 0 ? browPts : browPts.reverse(), 0.016, mat(o.hairColor, { roughness: 0.6 }), 0.4, 0.5));
    if (o.gender === 'girl') {
      // pestañas extra en la esquina exterior
      for (let k = 0; k < 2; k++) {
        const base = surfacePoint(new THREE.Vector3(s * (0.25 + k * 0.025), 0.1 - k * 0.025, RZ * 0.75), RX, RY, RZ, 0.02);
        const tip = base.clone().add(new THREE.Vector3(s * 0.04, 0.025, 0.01));
        head.add(taperedTube([base, base.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, 0.006, 0)), tip], 0.007, mat('#1c1412'), 0.2));
      }
    }
    head.add(onSurface(blush(0.07), RX, RY, RZ, s * 0.26, -0.1, 0.01));
    // oreja con hueco interior
    const ear = sphere(0.09, skinM);
    ear.scale.set(0.45, 1, 0.75);
    ear.position.set(s * RX * 0.93, -0.03, -0.03);
    ear.rotation.y = s * -0.3;
    const earIn = sphere(0.05, lipShade, 16);
    earIn.scale.set(0.3, 0.9, 0.6);
    earIn.position.set(s * 0.025, 0, 0.02);
    ear.add(earIn);
    head.add(ear);
  }
  // Nariz de botón con puente suave
  const nose = onSurface(sphere(0.036, skinM, 24), RX, RY, RZ, 0, -0.075, 0.012);
  nose.scale.set(1.25, 1, 1.1);
  head.add(nose);
  const bridge = onSurface(sphere(0.025, skinM, 16), RX, RY, RZ, 0, -0.02, 0.006);
  bridge.scale.set(0.9, 1.6, 0.8);
  head.add(bridge);
  for (const s of [-1, 1]) {
    const nostril = onSurface(sphere(0.008, lipShade, 8), RX, RY, RZ, s * 0.018, -0.1, 0.01);
    head.add(nostril);
  }
  const mouth = onSurface(openSmile(lipShade), RX, RY, RZ, 0, -0.19, -0.012);
  head.add(mouth);

  if (o.freckles) {
    const fm = new THREE.MeshBasicMaterial({ color: 0xc27a55, transparent: true, opacity: 0.7 });
    const spots: [number, number][] = [[0.2, -0.06], [0.24, -0.04], [0.22, -0.1], [0.27, -0.08], [0.06, -0.04]];
    for (const s of [-1, 1]) for (const [x, y] of spots) {
      const f = onSurface(sphere(0.009, fm, 8), RX, RY, RZ, s * x, y, 0.012);
      f.scale.z = 0.3;
      head.add(f);
    }
  }
  if (o.dimples) {
    const dm = skin(new THREE.Color(o.skin).multiplyScalar(0.8));
    for (const s of [-1, 1]) {
      const d = onSurface(sphere(0.012, dm, 8), RX, RY, RZ, s * 0.135, -0.2, 0.006);
      d.scale.z = 0.4;
      head.add(d);
    }
  }
  if (o.glasses) {
    const gm = mat('#3b3b46', { metalness: 0.5, roughness: 0.25 });
    const lens = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0, clearcoat: 1, depthWrite: false });
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.011, 10, 40), gm);
      onSurface(ring, RX, RY, RZ, s * 0.16, 0.03, 0.065);
      const glass = new THREE.Mesh(new THREE.CircleGeometry(0.105, 32), lens);
      ring.add(glass);
      head.add(ring);
      const arm = capsule(0.008, 0.3, gm);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(s * 0.29, 0.05, 0.12);
      head.add(arm);
    }
    const bridgeG = capsule(0.009, 0.05, gm);
    bridgeG.rotation.z = Math.PI / 2;
    bridgeG.position.set(0, 0.05, RZ + 0.06);
    head.add(bridgeG);
  }
  addHair(head, o.hairStyle, hairM);
  root.add(head);

  // ---------- Cuello y cuerpo ----------
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.08, 0.16, 20), skinM);
  neck.position.y = 1.05;
  neck.castShadow = true;
  root.add(neck);

  // Túnica: perfil girado (más ancha abajo)
  const pts = [
    [0, 0.4], [0.3, 0.4], [0.335, 0.44], [0.315, 0.55], [0.28, 0.72], [0.265, 0.88], [0.22, 0.98], [0.1, 1.03], [0, 1.03],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const tunic = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(40), 48), shirtM);
  tunic.castShadow = true;
  tunic.scale.z = 0.82;
  root.add(tunic);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.018, 10, 48), fabric(new THREE.Color(pj ? '#9fc3ea' : o.suitColor).multiplyScalar(0.8)));
  hem.rotation.x = Math.PI / 2;
  hem.scale.y = 0.82;
  hem.position.y = 0.42;
  root.add(hem);

  if (!pj) {
    // Cuello en V con cordón
    const vm = mat('#f3e6c4', { roughness: 0.7 });
    for (const s of [-1, 1]) {
      const v = capsule(0.012, 0.13, vm);
      v.position.set(s * 0.045, 0.93, 0.205);
      v.rotation.set(-0.35, 0, s * 0.55);
      root.add(v);
    }
    const lace = taperedTube([new THREE.Vector3(-0.02, 0.9, 0.235), new THREE.Vector3(0.0, 0.86, 0.245), new THREE.Vector3(0.03, 0.82, 0.24)], 0.006, vm, 0.5);
    root.add(lace);
    // Cinturón con hebilla dorada
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.302, 0.31, 0.065, 48), mat('#6b4226', { roughness: 0.5, clearcoat: 0.3 }));
    belt.scale.z = 0.84;
    belt.position.y = 0.62;
    belt.castShadow = true;
    root.add(belt);
    const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.075, 0.03, 2, 0.01), mat('#e9b949', { metalness: 0.85, roughness: 0.25 }));
    buckle.position.set(0, 0.62, 0.262);
    root.add(buckle);
    // Diario colgado del cinturón
    const diary = new THREE.Group();
    const book = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.19, 0.05, 3, 0.012), mat('#8a4b2a', { roughness: 0.5, clearcoat: 0.3 }));
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.175, 0.04), mat('#fff3d6'));
    pages.position.x = 0.01;
    const star = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.045, 0.02)),
      new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0xf2a91e, emissiveIntensity: 1.2 }));
    star.position.z = 0.027;
    diary.add(book, pages, star);
    diary.position.set(0.21, 0.53, 0.2);
    diary.rotation.set(-0.1, 0.5, -0.12);
    root.add(diary);

    // Capa con pliegues
    const capeGeo = new THREE.CylinderGeometry(0.24, 0.47, 0.8, 64, 8, true, Math.PI / 2 + 0.25, Math.PI - 0.5);
    const cp = capeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const a = Math.atan2(x, z);
      const fold = 1 + Math.sin(a * 9) * 0.04 * (0.5 - y / 0.8);
      cp.setXYZ(i, x * fold, y, z * fold);
    }
    capeGeo.computeVertexNormals();
    const capeM = fabric(o.capeColor);
    capeM.side = THREE.DoubleSide;
    const cape = new THREE.Mesh(capeGeo, capeM);
    cape.position.set(0, 0.6, -0.04);
    cape.castShadow = true;
    root.add(cape);
    const clasp = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.03, 12, 36), fabric(o.capeColor));
    clasp.rotation.x = Math.PI / 2;
    clasp.position.y = 0.995;
    root.add(clasp);
  } else {
    for (let i = 0; i < 3; i++) {
      const b = sphere(0.02, mat('#ffffff'), 10);
      b.position.set(0, 0.85 - i * 0.12, 0.25 + i * 0.012);
      root.add(b);
    }
  }

  // ---------- Brazos (pivote en el hombro) con manos y pulgar ----------
  const makeArm = (s: number) => {
    const arm = new THREE.Group();
    arm.position.set(s * 0.285, 0.95, 0);
    const shoulder = sphere(0.085, shirtM, 24);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.3, 20), shirtM);
    sleeve.position.y = -0.16;
    sleeve.castShadow = true;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.016, 8, 24), fabric(new THREE.Color(pj ? '#9fc3ea' : o.suitColor).multiplyScalar(0.8)));
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.31;
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 16), skinM);
    wrist.position.y = -0.34;
    const hand = sphere(0.068, skinM, 24);
    hand.scale.set(0.85, 1.1, 0.65);
    hand.position.y = -0.41;
    const thumb = capsule(0.022, 0.04, skinM);
    thumb.position.set(-s * 0.05, -0.39, 0.03);
    thumb.rotation.z = -s * 0.6;
    const fingers = capsule(0.05, 0.03, skinM);
    fingers.scale.z = 0.7;
    fingers.position.y = -0.47;
    arm.add(shoulder, sleeve, cuff, wrist, hand, thumb, fingers);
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
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.3, 20), pantsM);
    thigh.position.y = -0.15;
    thigh.castShadow = true;
    leg.add(thigh);
    if (pj) {
      const sock = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.1, 0.25, 3, 0.05), mat('#f4f0ea'));
      sock.position.set(0, -0.36, 0.03);
      leg.add(sock);
    } else {
      // Bota: caña + pie redondeado + suela
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.09, 0.16, 24), bootM);
      shaft.position.y = -0.27;
      const foot = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.11, 0.27, 4, 0.05), bootM);
      foot.position.set(0, -0.37, 0.04);
      const sole = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.03, 0.28, 2, 0.012), mat('#3b2518', { roughness: 0.8 }));
      sole.position.set(0, -0.425, 0.04);
      const fold = new THREE.Mesh(new THREE.TorusGeometry(0.096, 0.02, 10, 28), bootM);
      fold.rotation.x = Math.PI / 2;
      fold.position.y = -0.19;
      for (const p of [shaft, foot, sole, fold]) { p.castShadow = true; leg.add(p); }
    }
    root.add(leg);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return { root, head, armL, armR, legL, legR };
}

// ---------- Peinados (mechones esculpidos) ----------
const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Mechón que nace en "from" y recorre la cabeza hasta "to" (direcciones), con la punta levantada. */
function lock(from: THREE.Vector3, to: THREE.Vector3, m: THREE.Material, r = 0.07, lift = 0.06, flick = 0.03, extend?: THREE.Vector3) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const d = from.clone().normalize().lerp(to.clone().normalize(), t);
    pts.push(surfacePoint(d, RX, RY, RZ, lift * (1 - t * 0.4)));
  }
  const end = pts[pts.length - 1];
  const out = end.clone().normalize().multiplyScalar(flick);
  pts.push(end.clone().add(out).add(extend ?? new THREE.Vector3(0, -0.02, 0.02)));
  return taperedTube(pts, r, m, 0.08, 0.55);
}

function addHair(head: THREE.Group, style: HairStyle, m: THREE.Material) {
  // Base que cubre el cuero cabelludo
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 56, 28, 0, Math.PI * 2, 0, Math.PI * 0.46), m);
  cap.scale.set(RX * 1.06, RY * 1.07, RZ * 1.06);
  cap.rotation.x = -0.3;
  cap.castShadow = true;
  head.add(cap);
  const back = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, Math.PI, Math.PI, 0, Math.PI * 0.7), m);
  back.scale.set(RX * 1.05, RY * 1.05, RZ * 1.05);
  head.add(back);

  const crown = dir(0, 1, -0.35);
  // Flequillo: mechones desde la coronilla hacia la frente
  const fringe = (n: number, spread: number, y: number, r: number, flick: number) => {
    for (let i = 0; i < n; i++) {
      const x = -spread + (2 * spread * i) / (n - 1);
      head.add(lock(crown.clone().add(dir(x * 0.3, 0, 0)), dir(x, y - Math.abs(x) * 0.35, 0.85), m, r, 0.05, flick));
    }
  };
  // Laterales y nuca
  const sides = (len: number, r: number) => {
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      head.add(lock(dir(s * 0.3, 1, -0.2 - i * 0.2), dir(s, 0.15 - len, 0.1 - i * 0.45), m, r, 0.045, 0.02));
    }
    for (let i = -2; i <= 2; i++) head.add(lock(dir(i * 0.15, 1, -0.5), dir(i * 0.35, -len, -1), m, r, 0.045, 0.015));
  };

  switch (style) {
    case 'short':
      fringe(6, 0.6, 0.62, 0.065, 0.015);
      sides(0.1, 0.06);
      break;
    case 'messy': {
      fringe(7, 0.7, 0.55, 0.075, 0.05);
      sides(0.15, 0.065);
      // remolino que apunta hacia arriba, como en el dibujo
      const base = surfacePoint(dir(0.05, 1, -0.1), RX, RY, RZ, 0.04);
      head.add(taperedTube([base, base.clone().add(dir(0.02, 0.1, 0.02)), base.clone().add(dir(0.08, 0.17, 0.06)), base.clone().add(dir(0.15, 0.17, 0.1))], 0.05, m, 0.05, 0.6));
      break;
    }
    case 'long': {
      fringe(7, 0.7, 0.62, 0.07, 0.02);
      sides(0.1, 0.065);
      // mechones largos hasta los hombros
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        const start = surfacePoint(dir(s * 0.8, 0.5, 0.1 - i * 0.35), RX, RY, RZ, 0.05);
        const pts = [start, start.clone().add(dir(s * 0.06, -0.2, -0.02)), start.clone().add(dir(s * 0.08, -0.45, -0.05)), start.clone().add(dir(s * 0.05, -0.62, 0.0))];
        head.add(taperedTube(pts, 0.08, m, 0.3, 0.6));
      }
      for (let i = -2; i <= 2; i++) {
        const start = surfacePoint(dir(i * 0.3, 0.3, -1), RX, RY, RZ, 0.05);
        head.add(taperedTube([start, start.clone().add(dir(0, -0.25, -0.05)), start.clone().add(dir(i * 0.02, -0.55, -0.03)), start.clone().add(dir(i * 0.03, -0.7, 0.02))], 0.1, m, 0.3, 0.6));
      }
      break;
    }
    case 'curly': {
      for (let i = 0; i < 60; i++) {
        const a = i * 2.4;
        const yy = 0.15 + (i / 60) * 0.85;
        const rr = Math.sqrt(1 - yy * yy);
        const d = dir(Math.cos(a) * rr, yy, Math.sin(a) * rr - 0.15);
        if (d.z > 0.55 && d.y < 0.55) continue; // dejar libre la cara
        const c = sphere(0.075, m, 18);
        c.position.copy(surfacePoint(d, RX, RY, RZ, 0.1));
        head.add(c);
      }
      break;
    }
    case 'braids': {
      fringe(6, 0.6, 0.62, 0.065, 0.015);
      sides(0.1, 0.06);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const b = sphere(0.068 - i * 0.005, m, 20);
          b.scale.set(1, 0.85, 1);
          b.position.set(s * (0.37 + i * 0.008), -0.06 - i * 0.095, -0.06 + i * 0.02);
          b.rotation.z = s * (i % 2 ? 0.4 : -0.4);
          head.add(b);
        }
        const tie = sphere(0.032, mat('#e85d8a', { roughness: 0.4 }), 12);
        tie.position.set(s * 0.42, -0.63, 0.06);
        head.add(tie);
      }
      break;
    }
    case 'bun': {
      fringe(5, 0.5, 0.64, 0.065, 0.015);
      sides(0.05, 0.06);
      const bun = sphere(0.16, m, 32);
      bun.position.set(0, RY + 0.06, -0.2);
      head.add(bun);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const swirl = taperedTube([
          new THREE.Vector3(Math.cos(a) * 0.05, RY + 0.21, -0.2 + Math.sin(a) * 0.05),
          new THREE.Vector3(Math.cos(a + 0.8) * 0.14, RY + 0.14, -0.2 + Math.sin(a + 0.8) * 0.14),
          new THREE.Vector3(Math.cos(a + 1.5) * 0.15, RY + 0.02, -0.2 + Math.sin(a + 1.5) * 0.15),
        ], 0.04, m, 0.2, 0.6);
        head.add(swirl);
      }
      break;
    }
  }
}
