import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { eye, fabric, mat, starShape } from './parts';
import {
  capsule, carve, ellipsoid, falloff, intersect, mesh, roundCone, sphere, surfaceZ, sweep, union, type SDF, type V3,
} from '../sculpt/sdf';

// Avatar del niño o la niña, ESCULPIDO con código (estilo película animada).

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

export const SKIN_TONES = ['#f4c9a8', '#e6b08a', '#c98e66', '#9c6644', '#6c432c'];
export const HAIR_COLORS = ['#2a1f1c', '#6b3f2a', '#a86a32', '#e0b866', '#a8402a'];
export const EYE_COLORS = ['#7a4a22', '#3f7a4f', '#3f72b8', '#7b8088'];
export const SUIT_COLORS = ['#4f9d6f', '#c0453f', '#3f6fb5', '#d9a93f', '#7d5bbf'];
export const HAIR_STYLES: HairStyle[] = ['messy', 'short', 'long', 'curly', 'braids', 'bun'];

export const DEFAULT_AVATAR: AvatarOptions = {
  gender: 'boy', skin: SKIN_TONES[0], hairStyle: 'messy', hairColor: HAIR_COLORS[1],
  eyeColor: EYE_COLORS[0], freckles: true, glasses: false, dimples: false,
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

const HEAD_Y = 1.36;
const EYE_R = 0.066;
const EYE_C: V3 = [0.094, 0.0, 0.192];

// ---------- Cabeza ----------
function headSDF(o: AvatarOptions): SDF {
  const girl = o.gender === 'girl';
  const base = union(0.07,
    ellipsoid([0, 0.045, -0.025], [0.27, 0.285, 0.28]), // cráneo grande
    ellipsoid([0, -0.07, 0.05], [girl ? 0.225 : 0.232, 0.2, 0.225]), // cara
    ellipsoid([0, -0.2, 0.12], [0.075, 0.055, 0.065]), // mentón
  );
  const cheeks = union(0.05,
    sphere([-0.125, -0.105, 0.155], 0.095),
    sphere([0.125, -0.105, 0.155], 0.095),
  );
  const noseZ = 0.262;
  const nose = union(0.025,
    ellipsoid([0, -0.062, noseZ], [0.033, 0.03, 0.032]),
    ellipsoid([0, -0.02, 0.245], [0.016, 0.03, 0.016]),
  );
  const ears = union(0.01,
    ellipsoid([-0.262, -0.025, -0.01], [0.04, 0.083, 0.062], [0, -0.45, 0.1]),
    ellipsoid([0.262, -0.025, -0.01], [0.04, 0.083, 0.062], [0, 0.45, -0.1]),
  );
  const neck = capsule([0, -0.2, -0.045], [0, -0.44, -0.045], 0.058);
  let head = union(0.05, base, cheeks, neck);
  head = union(0.022, head, nose);
  head = union(0.035, head, ears);
  // huecos de las orejas
  head = carve(head, union(0.01,
    ellipsoid([-0.285, -0.025, 0.0], [0.022, 0.055, 0.038], [0, -0.45, 0.1]),
    ellipsoid([0.285, -0.025, 0.0], [0.022, 0.055, 0.038], [0, 0.45, -0.1]),
  ), 0.015);
  // cuencas de los ojos
  head = carve(head, union(0, sphere([-EYE_C[0], EYE_C[1], EYE_C[2]], EYE_R + 0.006), sphere(EYE_C, EYE_R + 0.006)), 0.018);
  // pliegue de la sonrisa
  const mouthY = -0.152;
  const mz = (x: number) => surfaceZ(head, x, mouthY + Math.abs(x) * 0.25, 0.5, 0) - 0.004;
  const mouth = sweep([[-0.042, mouthY + 0.01, mz(-0.042)], [-0.016, mouthY - 0.003, mz(-0.016)], [0.016, mouthY - 0.003, mz(0.016)], [0.042, mouthY + 0.01, mz(0.042)]], 0.006, 0.006, 0.004);
  head = carve(head, mouth, 0.008);
  // hoyuelos
  if (o.dimples) {
    const dz = surfaceZ(head, 0.068, -0.15, 0.5, 0);
    head = carve(head, union(0, sphere([-0.068, -0.15, dz + 0.004], 0.009), sphere([0.068, -0.15, dz + 0.004], 0.009)), 0.006);
  }
  return head;
}

function hairSDF(style: HairStyle, head: SDF): SDF {
  // Casquete que sigue la forma del cráneo, recortado por la línea del pelo
  const shell = ellipsoid([0, 0.06, -0.035], [0.288, 0.305, 0.3]);
  const hairline: SDF = (x, y, z) => {
    const front = THREE.MathUtils.clamp((z + 0.22) / 0.42, 0, 1);
    const sideDip = Math.max(0, Math.abs(x) - 0.2) * 0.6;
    const h = THREE.MathUtils.lerp(-0.2, 0.135, front) - sideDip * front;
    return h - y; // negativo arriba de la línea
  };
  let cap = intersect(shell, hairline, 0.03);
  // patillas sobre las orejas
  cap = union(0.03, cap,
    ellipsoid([-0.25, 0.1, -0.06], [0.045, 0.07, 0.08]),
    ellipsoid([0.25, 0.1, -0.06], [0.045, 0.07, 0.08]));

  const locks: SDF[] = [];
  switch (style) {
    case 'messy':
      // grandes mechones de "arcilla" que barren hacia un lado, como en la foto
      locks.push(
        sweep([[-0.05, 0.3, -0.12], [0.02, 0.34, 0.04], [0.12, 0.27, 0.2], [0.2, 0.17, 0.25]], 0.1, 0.03),
        sweep([[-0.15, 0.27, -0.05], [-0.1, 0.31, 0.1], [-0.02, 0.24, 0.24], [0.06, 0.16, 0.28]], 0.085, 0.025),
        sweep([[-0.2, 0.2, 0.0], [-0.24, 0.17, 0.14], [-0.22, 0.1, 0.22]], 0.07, 0.022),
        sweep([[0.15, 0.27, -0.1], [0.25, 0.25, 0.02], [0.31, 0.2, 0.08]], 0.07, 0.02),
        sweep([[0.0, 0.3, -0.18], [0.05, 0.37, -0.22], [0.1, 0.43, -0.2]], 0.06, 0.012), // remolino
        sweep([[-0.1, 0.2, -0.26], [-0.16, 0.12, -0.3], [-0.2, 0.06, -0.28]], 0.055, 0.02),
        sweep([[0.1, 0.2, -0.26], [0.16, 0.12, -0.3], [0.2, 0.06, -0.28]], 0.055, 0.02),
      );
      break;
    case 'short':
      locks.push(
        sweep([[0, 0.31, -0.08], [0.04, 0.31, 0.12], [0.1, 0.23, 0.24]], 0.08, 0.025),
        sweep([[-0.12, 0.29, -0.05], [-0.1, 0.27, 0.13], [-0.06, 0.2, 0.25]], 0.07, 0.022),
      );
      break;
    case 'long':
      locks.push(
        sweep([[0, 0.31, -0.06], [0.08, 0.3, 0.14], [0.17, 0.2, 0.24], [0.24, 0.08, 0.2]], 0.085, 0.03),
        sweep([[-0.05, 0.31, -0.05], [-0.12, 0.28, 0.14], [-0.21, 0.16, 0.22]], 0.08, 0.03),
        sweep([[-0.26, 0.1, -0.05], [-0.3, -0.1, -0.06], [-0.28, -0.32, -0.04], [-0.24, -0.45, 0.0]], 0.08, 0.04),
        sweep([[0.26, 0.1, -0.05], [0.3, -0.1, -0.06], [0.28, -0.32, -0.04], [0.24, -0.45, 0.0]], 0.08, 0.04),
        sweep([[0, 0.15, -0.28], [0, -0.1, -0.3], [0, -0.35, -0.25], [0, -0.46, -0.2]], 0.2, 0.12, 0.05),
      );
      break;
    case 'curly':
      for (let i = 0; i < 46; i++) {
        const a = i * 2.39996;
        const yy = 0.05 + (i / 46) * 0.95;
        const rr = Math.sqrt(1 - yy * yy);
        const d = new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr - 0.1).normalize();
        if (d.z > 0.6 && d.y < 0.5) continue;
        locks.push(sphere([d.x * 0.3, 0.05 + d.y * 0.31, -0.03 + d.z * 0.31], 0.07));
      }
      break;
    case 'braids':
      locks.push(
        sweep([[0, 0.31, -0.08], [0.06, 0.3, 0.13], [0.15, 0.22, 0.23]], 0.075, 0.025),
        sweep([[-0.04, 0.31, -0.08], [-0.1, 0.29, 0.13], [-0.17, 0.2, 0.23]], 0.075, 0.025),
      );
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
        locks.push(ellipsoid([s * (0.27 + i * 0.006), -0.05 - i * 0.085, -0.08 + i * 0.015], [0.055, 0.05, 0.055], [0, 0, s * (i % 2 ? 0.5 : -0.5)]));
      }
      break;
    case 'bun':
      locks.push(
        sweep([[0, 0.31, -0.08], [0.05, 0.3, 0.12], [0.14, 0.24, 0.22]], 0.07, 0.025),
        sphere([0, 0.36, -0.17], 0.13),
      );
      break;
  }
  const hair = union(0.035, cap, ...locks);
  // que el pelo no tape la cara
  const faceCut = ellipsoid([0, -0.12, 0.25], [0.21, 0.24, 0.2]);
  void head;
  // hueco interior con la forma aproximada de la cabeza (más rápido que usar la cabeza completa)
  const inner = union(0.05, ellipsoid([0, 0.045, -0.025], [0.268, 0.283, 0.278]), ellipsoid([0, -0.07, 0.05], [0.23, 0.2, 0.223]));
  const earCut = union(0, ellipsoid([-0.27, -0.03, -0.01], [0.07, 0.1, 0.085]), ellipsoid([0.27, -0.03, -0.01], [0.07, 0.1, 0.085]));
  return carve(carve(carve(hair, faceCut, 0.04), earCut, 0.03), inner, 0.0);
}

function buildHead(o: AvatarOptions): THREE.Group {
  const g = new THREE.Group();
  const f = headSDF(o);
  const skinC = new THREE.Color(o.skin);
  const blushC = skinC.clone().lerp(new THREE.Color('#ff6f6f'), 0.45);
  const lipC = skinC.clone().lerp(new THREE.Color('#c4505a'), 0.35);
  const freckleC = skinC.clone().multiplyScalar(0.72);
  const freckles: V3[] = [];
  if (o.freckles) {
    for (const s of [-1, 1]) for (const [x, y] of [[0.11, -0.05], [0.135, -0.07], [0.16, -0.045], [0.12, -0.09], [0.17, -0.08], [0.04, -0.04]]) {
      freckles.push([s * x, y, surfaceZ(f, s * x, y, 0.5, 0)]);
    }
  }
  const geo = mesh(f, [-0.32, -0.46, -0.33], [0.32, 0.36, 0.33], 0.0075, {
    ao: 0.02,
    color: (x, y, z, c) => {
      c.copy(skinC);
      // mejillas, nariz y orejas rosadas (como la piel de verdad)
      c.lerp(blushC, Math.min(1, falloff(x, y, z, [-0.135, -0.095, 0.2], 0.1) + falloff(x, y, z, [0.135, -0.095, 0.2], 0.1)) * 0.8);
      c.lerp(blushC, falloff(x, y, z, [0, -0.06, 0.29], 0.05) * 0.6);
      c.lerp(blushC, Math.min(1, falloff(x, y, z, [-0.27, -0.02, 0], 0.09) + falloff(x, y, z, [0.27, -0.02, 0], 0.09)) * 0.7);
      c.lerp(lipC, falloff(x, y, z, [0, -0.162, 0.255], 0.035) * 0.5);
      for (const p of freckles) c.lerp(freckleC, falloff(x, y, z, p, 0.008));
    },
  });
  const skinM = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.5, sheen: 0.45, sheenRoughness: 0.45, sheenColor: new THREE.Color('#ff8a70'),
    clearcoat: 0.06, clearcoatRoughness: 0.5,
  });
  const headMesh = new THREE.Mesh(geo, skinM);
  headMesh.castShadow = true;
  g.add(headMesh);

  // Ojos grandes (con párpados del color de la piel)
  const lidM = mat(o.skin, { roughness: 0.5 });
  for (const s of [-1, 1]) {
    const e = eye(EYE_R, o.eyeColor, lidM, '#2a1a14', -0.75);
    e.position.set(s * EYE_C[0], EYE_C[1], EYE_C[2]);
    e.rotation.y = s * 0.22;
    e.rotation.x = -0.05;
    g.add(e);
  }

  // Cejas gruesas y expresivas
  const hairM = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.62, sheen: 0.5, sheenRoughness: 0.5,
    sheenColor: new THREE.Color(o.hairColor).lerp(new THREE.Color('#ffffff'), 0.3),
  });
  const hairC = new THREE.Color(o.hairColor);
  const brows: SDF[] = [];
  for (const s of [-1, 1]) {
    const pts: V3[] = [[0.045, 0.105], [0.1, 0.122], [0.155, 0.11]].map(([x, y]) => [s * x, y, surfaceZ(f, s * x, y, 0.5, 0) + 0.006] as V3);
    brows.push(sweep(pts, 0.017, 0.011, 0.01));
  }
  const browGeo = mesh(union(0, ...brows), [-0.2, 0.07, 0.15], [0.2, 0.16, 0.3], 0.004, { color: (_x, _y, _z, c) => c.copy(hairC) });
  g.add(new THREE.Mesh(browGeo, hairM));

  // Pelo esculpido
  const hairGeo = mesh(hairSDF(o.hairStyle, f), [-0.36, o.hairStyle === 'long' || o.hairStyle === 'braids' ? -0.55 : -0.25, -0.42], [0.36, 0.5, 0.36], 0.0085, {
    ao: 0.03,
    color: (_x, y, _z, c) => c.copy(hairC).multiplyScalar(0.9 + THREE.MathUtils.clamp(y, 0, 0.35) * 0.35),
  });
  const hair = new THREE.Mesh(hairGeo, hairM);
  hair.castShadow = true;
  g.add(hair);

  // Boca: interior oscuro dentro del pliegue
  const mouthIn = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 10), mat('#5a1f24'));
  mouthIn.scale.set(1.1, 0.13, 0.2);
  mouthIn.position.set(0, -0.155, surfaceZ(f, 0, -0.155, 0.5, 0) - 0.002);
  g.add(mouthIn);

  if (o.glasses) {
    const gm = mat('#3b3b46', { metalness: 0.5, roughness: 0.25 });
    const lens = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0, clearcoat: 1, depthWrite: false });
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(EYE_R * 1.35, 0.008, 10, 40), gm);
      ring.position.set(s * EYE_C[0], EYE_C[1], EYE_C[2] + 0.085);
      ring.rotation.y = s * 0.18;
      ring.add(new THREE.Mesh(new THREE.CircleGeometry(EYE_R * 1.33, 32), lens));
      g.add(ring);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.28, 8), gm);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(s * 0.19, 0.01, 0.13);
      g.add(arm);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 8), gm);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.015, EYE_C[2] + 0.09);
    g.add(bridge);
  }
  return g;
}

// ---------- Cuerpo ----------
function buildBody(o: AvatarOptions, root: THREE.Group) {
  const pj = o.outfit === 'pajamas';
  const suit = new THREE.Color(pj ? '#9fc3ea' : o.suitColor);
  const belt = new THREE.Color('#6b4226');
  const waveAmp = 0.006;
  const tunicF: SDF = union(0.06,
    ellipsoid([0, 0.8, 0], [0.19, 0.2, 0.135]), // pecho
    roundCone([0, 0.72, 0], [0, 0.44, 0], 0.17, 0.24), // falda de la túnica
    sphere([-0.17, 0.92, 0], 0.07), sphere([0.17, 0.92, 0], 0.07), // hombros
    capsule([0, 0.93, -0.01], [0, 0.99, -0.02], 0.08),
  );
  const tunic: SDF = (x, y, z) => {
    const zz = z / 0.8; // más plana de adelante hacia atrás
    let d = tunicF(x, y, zz);
    if (y < 0.66) d += Math.sin(Math.atan2(x, z) * 11) * waveAmp * (0.66 - y) * 4; // pliegues
    if (!pj && y > 0.6 && y < 0.665) d -= 0.012; // cinturón un poco abultado
    return d;
  };
  const tunicGeo = mesh(tunic, [-0.32, 0.38, -0.26], [0.32, 1.06, 0.26], 0.01, {
    ao: 0.03,
    color: (x, y, z, c) => {
      c.copy(suit);
      if (!pj && y > 0.598 && y < 0.667) c.copy(belt);
      if (y < 0.47) c.multiplyScalar(0.85); // borde de la túnica
    },
  });
  const tunicMesh = new THREE.Mesh(tunicGeo, new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.9, sheen: 0.6, sheenRoughness: 0.6, sheenColor: suit.clone().lerp(new THREE.Color('#ffffff'), 0.3),
  }));
  tunicMesh.castShadow = true;
  root.add(tunicMesh);

  if (!pj) {
    const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.06, 0.025, 2, 0.008), mat('#e9b949', { metalness: 0.85, roughness: 0.25 }));
    buckle.position.set(0, 0.632, 0.2 * 0.8 + 0.03);
    root.add(buckle);
    const diary = new THREE.Group();
    const book = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.16, 0.045, 3, 0.01), mat('#8a4b2a', { roughness: 0.5, clearcoat: 0.3 }));
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.145, 0.035), mat('#fff3d6'));
    pages.position.x = 0.01;
    const star = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.038, 0.017)),
      new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0xf2a91e, emissiveIntensity: 1.2 }));
    star.position.z = 0.024;
    diary.add(book, pages, star);
    diary.position.set(0.19, 0.55, 0.15);
    diary.rotation.set(-0.1, 0.6, -0.12);
    root.add(diary);

    // Capa con pliegues
    const capeGeo = new THREE.CylinderGeometry(0.2, 0.4, 0.7, 64, 8, true, Math.PI / 2 + 0.3, Math.PI - 0.6);
    const cp = capeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const fold = 1 + Math.sin(Math.atan2(x, z) * 9) * 0.05 * (0.5 - y / 0.7);
      cp.setXYZ(i, x * fold, y, z * fold);
    }
    capeGeo.computeVertexNormals();
    const capeM = fabric(o.capeColor);
    capeM.side = THREE.DoubleSide;
    const cape = new THREE.Mesh(capeGeo, capeM);
    cape.position.set(0, 0.62, -0.05);
    cape.castShadow = true;
    root.add(cape);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.028, 12, 36), fabric(o.capeColor));
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.985, -0.015);
    collar.scale.y = 0.85;
    root.add(collar);
  }
}

function buildArm(o: AvatarOptions, s: number): THREE.Group {
  const arm = new THREE.Group();
  const pj = o.outfit === 'pajamas';
  const suit = new THREE.Color(pj ? '#9fc3ea' : o.suitColor);
  const skinC = new THREE.Color(o.skin);
  // Brazo y mano en una sola pieza lisa; dedos juntitos
  const fingers: SDF[] = [];
  for (let i = 0; i < 4; i++) {
    const z = 0.024 - i * 0.016;
    const len = [0.05, 0.056, 0.052, 0.042][i];
    fingers.push(capsule([s * -0.005, -0.44, z], [s * -0.012, -0.44 - len, z * 1.1], 0.0105));
  }
  const handF = union(0.012,
    ellipsoid([s * -0.004, -0.42, 0.0], [0.024, 0.042, 0.038]),
    ...fingers,
    capsule([s * -0.012, -0.405, 0.03], [s * -0.03, -0.44, 0.05], 0.012), // pulgar
  );
  const armF = union(0.03,
    roundCone([0, -0.1, 0], [0, -0.24, 0.01], 0.042, 0.035),
    roundCone([0, -0.24, 0.01], [0, -0.37, 0.0], 0.035, 0.028),
  );
  const skinF = union(0.02, armF, handF);
  const skinGeo = mesh(skinF, [-0.08, -0.53, -0.08], [0.08, -0.05, 0.1], 0.0055, {
    ao: 0.012,
    color: (_x, y, _z, c) => c.copy(skinC).lerp(new THREE.Color('#ff7a6e'), y < -0.4 ? 0.12 : 0),
  });
  const skinMesh = new THREE.Mesh(skinGeo, new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.5, sheen: 0.45, sheenRoughness: 0.45, sheenColor: new THREE.Color('#ff8a70'),
  }));
  skinMesh.castShadow = true;
  arm.add(skinMesh);
  // Manga abombada
  const sleeveF: SDF = (x, y, z) => roundCone([0, 0.01, 0], [0, -0.17, 0.005], 0.07, 0.058)(x, y, z) +
    Math.sin(Math.atan2(x, z) * 7) * 0.003;
  const sleeveGeo = mesh(sleeveF, [-0.1, -0.25, -0.1], [0.1, 0.1, 0.1], 0.008, {
    ao: 0.02, color: (_x, y, _z, c) => c.copy(suit).multiplyScalar(y < -0.2 ? 0.85 : 1),
  });
  const sleeve = new THREE.Mesh(sleeveGeo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.9, sheen: 0.6, sheenColor: suit.clone().lerp(new THREE.Color('#fff'), 0.3) }));
  sleeve.castShadow = true;
  arm.add(sleeve);
  arm.position.set(s * 0.185, 0.92, 0);
  arm.rotation.z = s * 0.1;
  return arm;
}

function buildLeg(o: AvatarOptions, s: number): THREE.Group {
  const leg = new THREE.Group();
  const pj = o.outfit === 'pajamas';
  const pantsC = new THREE.Color(pj ? '#9fc3ea' : '#4f433d');
  const bootC = new THREE.Color(pj ? '#f4f0ea' : '#7a4a2b');
  const pantsF = roundCone([0, 0.02, 0], [0, -0.26, 0.005], 0.075, 0.056);
  const pants = new THREE.Mesh(mesh(pantsF, [-0.1, -0.34, -0.1], [0.1, 0.11, 0.1], 0.009, { ao: 0.02, color: (_x, _y, _z, c) => c.copy(pantsC) }),
    new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.9, sheen: 0.5, sheenColor: pantsC.clone().lerp(new THREE.Color('#fff'), 0.3) }));
  pants.castShadow = true;
  leg.add(pants);
  // Bota: caña + pie redondeado con suela
  const bootF = union(0.04,
    roundCone([0, -0.2, 0], [0, -0.38, 0.0], pj ? 0.0 : 0.064, pj ? 0.0 : 0.06),
    ellipsoid([0, -0.425, 0.035], [0.066, 0.05, 0.11]),
  );
  const boot: SDF = (x, y, z) => Math.max(bootF(x, y, z), -(y + 0.465)); // suela plana
  const bootGeo = mesh(boot, [-0.1, -0.48, -0.1], [0.1, pj ? -0.32 : -0.14, 0.17], 0.007, {
    ao: 0.02,
    color: (_x, y, _z, c) => {
      c.copy(bootC);
      if (y < -0.45) c.copy(new THREE.Color('#3b2518'));
      if (!pj && y > -0.24) c.multiplyScalar(0.9);
    },
  });
  const bootMesh = new THREE.Mesh(bootGeo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.4 }));
  bootMesh.castShadow = true;
  leg.add(bootMesh);
  leg.position.set(s * 0.085, 0.465, 0);
  return leg;
}

export function buildAvatar(o: AvatarOptions): AvatarRig {
  const root = new THREE.Group();
  const head = buildHead(o);
  head.position.y = HEAD_Y;
  root.add(head);
  buildBody(o, root);
  const armL = buildArm(o, -1), armR = buildArm(o, 1);
  const legL = buildLeg(o, -1), legR = buildLeg(o, 1);
  root.add(armL, armR, legL, legR);
  return { root, head, armL, armR, legL, legR };
}
