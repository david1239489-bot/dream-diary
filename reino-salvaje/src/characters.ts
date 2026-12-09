import * as THREE from 'three';
import { pbrSet } from './pbr';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clothTexture, leatherTexture, furNoiseTexture } from './textures';

// Personajes 3D estilizados (estilo RPG animado): héroe, aldeanos, Samoyedo y araña.
// Todo hecho con geometría + materiales; cada uno trae sus articulaciones para animarlo.

// ---------------------------------------------------------------- materiales compartidos

let _cloth: THREE.Texture | null = null, _leather: THREE.Texture | null = null;
const clothMap = () => (_cloth ??= clothTexture());
const leatherMap = () => (_leather ??= leatherTexture());

export const mat = {
  cloth: (color: number) => new THREE.MeshStandardMaterial({ color, map: clothMap(), roughness: 0.92 }),
  leather: (color: number) => new THREE.MeshStandardMaterial({ color, map: leatherMap(), roughness: 0.7 }),
  metal: (color: number, rough = 0.32) => new THREE.MeshStandardMaterial({ color, metalness: 0.9, roughness: Math.min(1, rough / 0.4), roughnessMap: pbrSet('metal').roughnessMap, normalMap: pbrSet('metal').normalMap, normalScale: new THREE.Vector2(0.6, 0.6) }),
  skin: (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: new THREE.Color(color).multiplyScalar(0.06) }),
  plain: (color: number, rough = 0.7) => new THREE.MeshStandardMaterial({ color, roughness: rough }),
};

function shadow(o: THREE.Object3D) {
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.castShadow = true; });
}

/** Esfera deformada con ruido (pelo, follaje, rocas pequeñas). */
export function fluffy(r: number, m: THREE.Material, amount = 0.12, detail = 3) {
  return new THREE.Mesh(fluffyGeo(r, amount, detail), m);
}
function fluffyGeo(r: number, amount = 0.12, detail = 3) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 37.1 / r * 0.3 + v.y * 11.3) * Math.cos(v.z * 29.7 / r * 0.3 - v.y * 17.9);
    v.multiplyScalar(1 + n * amount);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Forma de revolución (para petos, cascos, botas, faldones). pts = [radio, altura]. */
function lathe(pts: [number, number][], segs = 16) {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);
}

const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o;
};

/** Emblema blanco (cabeza de lobo) dibujado sobre tela negra, para capa y escudo. */
function emblemTexture(bg: string, fg: string) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; g.fillRect(0, y, 256, 1); }
  g.fillStyle = fg; g.strokeStyle = fg; g.lineJoin = 'round';
  // cabeza de lobo estilizada
  g.beginPath();
  g.moveTo(128, 214); g.lineTo(98, 170); g.lineTo(72, 150); g.lineTo(80, 120); g.lineTo(70, 60); g.lineTo(104, 92);
  g.lineTo(128, 84); g.lineTo(152, 92); g.lineTo(186, 60); g.lineTo(176, 120); g.lineTo(184, 150); g.lineTo(158, 170); g.closePath();
  g.fill();
  g.fillStyle = bg;
  g.beginPath(); g.moveTo(104, 126); g.lineTo(120, 132); g.lineTo(106, 138); g.fill();
  g.beginPath(); g.moveTo(152, 126); g.lineTo(136, 132); g.lineTo(150, 138); g.fill();
  g.beginPath(); g.moveTo(118, 186); g.lineTo(138, 186); g.lineTo(128, 198); g.fill();
  g.lineWidth = 6; g.strokeStyle = fg; g.beginPath(); g.arc(128, 136, 104, 0, 7); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- Humanos

export interface HumanLook {
  skin: number; hair: number; tunic: number; pants: number; boots: number;
  beard?: boolean; hat?: number; apron?: number; cape?: number; armed?: boolean; robe?: boolean;
  /** 'dark' = armadura oscura de caballero (héroe) */
  armor?: 'dark';
  eyes?: number; staff?: boolean; bandana?: number; hairStyle?: 'short' | 'long' | 'bald';
}

export interface HumanRig {
  root: THREE.Group; pivot: THREE.Group; torso: THREE.Group; head: THREE.Group;
  armL: THREE.Group; armR: THREE.Group; foreL: THREE.Group; foreR: THREE.Group;
  legL: THREE.Group; legR: THREE.Group; shinL: THREE.Group; shinR: THREE.Group;
  sword?: THREE.Group; shield?: THREE.Group; swordTrail?: THREE.Mesh;
  swordTip?: THREE.Object3D; swordBase?: THREE.Object3D;
  cape?: THREE.Group[];
  hurtMats: THREE.MeshStandardMaterial[];
  blink?: THREE.Object3D[];
}

export function buildHuman(look: HumanLook): HumanRig {
  const armored = look.armor === 'dark';
  const root = new THREE.Group();
  const pivot = new THREE.Group(); pivot.position.y = 0.95; root.add(pivot);
  const skin = mat.skin(look.skin);
  const tunic = mat.cloth(look.tunic);
  const pants = mat.cloth(look.pants);
  const boots = mat.leather(look.boots);
  const steel = mat.metal(0x3a3e46, 0.38), steelEdge = mat.metal(0x8a8f98, 0.25), gold = mat.metal(0xb8903a, 0.3);
  const strap = mat.leather(0x3a2416);
  const hairM = new THREE.MeshStandardMaterial({ color: look.hair, roughness: 0.75 });
  const hurtMats = [skin, tunic, pants];

  // ---- caderas y torso
  const torso = new THREE.Group(); pivot.add(torso);
  const hips = mesh(lathe([[0.01, -0.12], [0.2, -0.1], [0.24, 0.0], [0.23, 0.12], [0.01, 0.13]], 14), armored ? strap : pants, 0, 0, 0);
  hips.scale.z = 0.75; pivot.add(hips);
  const chestG = lathe([[0.01, 0.02], [0.22, 0.04], [0.25, 0.2], [0.29, 0.42], [0.27, 0.56], [0.16, 0.64], [0.01, 0.65]], 18);
  const chest = mesh(chestG, armored ? steel : tunic); chest.scale.z = 0.72; torso.add(chest);
  if (armored) {
    // peto con borde y placas del abdomen
    const plate = mesh(lathe([[0.27, 0.22], [0.3, 0.4], [0.285, 0.55], [0.2, 0.62]], 18), steelEdge); plate.scale.set(1.02, 1, 0.76); torso.add(plate);
    for (let i = 0; i < 3; i++) {
      const band = mesh(new THREE.TorusGeometry(0.235 - i * 0.004, 0.018, 6, 20), steelEdge, 0, 0.17 - i * 0.055, 0);
      band.rotation.x = Math.PI / 2; band.scale.set(1, 0.75, 1); torso.add(band);
    }
    const collar = mesh(new THREE.TorusGeometry(0.13, 0.04, 8, 16), strap, 0, 0.64, 0); collar.rotation.x = Math.PI / 2; torso.add(collar);
    // faldón de cuero en tiras
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const t = mesh(new THREE.BoxGeometry(0.13, 0.36, 0.025), strap);
      t.position.set(Math.sin(a) * 0.23, -0.17, Math.cos(a) * 0.18); t.rotation.y = a; t.rotation.x = 0.12;
      pivot.add(t);
    }
  } else if (look.robe) {
    const robe = mesh(lathe([[0.25, 0.12], [0.3, -0.2], [0.42, -0.85], [0.44, -0.9]], 18), tunic.clone());
    (robe.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; robe.scale.z = 0.85; torso.add(robe);
  } else {
    const skirt = mesh(lathe([[0.24, 0.1], [0.28, -0.1], [0.32, -0.3]], 16), tunic.clone(), 0, 0, 0);
    (skirt.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; skirt.scale.z = 0.78; torso.add(skirt);
  }
  // cinturón, hebilla y bolsa
  const belt = mesh(new THREE.TorusGeometry(0.245, 0.03, 6, 22), strap, 0, 0.06, 0); belt.rotation.x = Math.PI / 2; belt.scale.y = 0.74; torso.add(belt);
  torso.add(mesh(new THREE.BoxGeometry(0.08, 0.07, 0.03), gold, 0, 0.06, 0.185));
  const pouch = mesh(new THREE.BoxGeometry(0.1, 0.12, 0.07), strap, 0.2, -0.02, 0.1); pouch.rotation.y = 0.9; torso.add(pouch);
  if (look.apron) { const ap = mesh(new THREE.PlaneGeometry(0.38, 0.62), mat.cloth(look.apron), 0, -0.05, 0.2); ap.rotation.x = -0.08; torso.add(ap); }

  // ---- capa (3 segmentos que se doblan al moverse)
  let cape: THREE.Group[] | undefined;
  if (look.cape !== undefined) {
    cape = [];
    const capeTex = emblemTexture('#121216', '#bdb9b0');
    const capeMat = new THREE.MeshStandardMaterial({ color: armored ? 0xffffff : look.cape, map: armored ? capeTex : clothMap(), roughness: 0.9, side: THREE.DoubleSide });
    let parent: THREE.Object3D = torso;
    const segH = 0.32;
    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0.6 : -segH, i === 0 ? -0.2 : 0);
      const w0 = 0.5 + i * 0.07, w1 = 0.5 + (i + 1) * 0.07;
      const g = new THREE.BufferGeometry();
      // trapecio con UV para el emblema
      const v0 = 1 - i / 3, v1 = 1 - (i + 1) / 3;
      g.setAttribute('position', new THREE.Float32BufferAttribute([-w0 / 2, 0, 0, w0 / 2, 0, 0, -w1 / 2, -segH, 0, w1 / 2, -segH, 0], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0.5 - w0 * 0.85, v0, 0.5 + w0 * 0.85, v0, 0.5 - w1 * 0.85, v1, 0.5 + w1 * 0.85, v1].map((v, k) => (k % 2 === 0 ? v : v)), 2));
      g.setIndex([0, 2, 1, 1, 2, 3]);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, capeMat);
      m.castShadow = true;
      seg.add(m);
      parent.add(seg);
      parent = seg;
      cape.push(seg);
    }
  }

  // ---- cuello y cabeza (algo grande: estilo animado)
  torso.add(mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.14, 10), skin, 0, 0.7, 0));
  const head = new THREE.Group(); head.position.y = 0.74; torso.add(head);
  const skull = mesh(new THREE.SphereGeometry(0.2, 24, 18), skin, 0, 0.15, 0); skull.scale.set(0.95, 1.08, 1); head.add(skull);
  const jaw = mesh(new THREE.SphereGeometry(0.15, 18, 12), skin, 0, 0.05, 0.04); jaw.scale.set(1, 0.85, 1); head.add(jaw);
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.045, 10, 8), skin, 0.19 * s, 0.13, -0.01); ear.scale.set(0.5, 1, 0.8); head.add(ear);
  }
  head.add(mesh(new THREE.SphereGeometry(0.032, 10, 8), skin, 0, 0.1, 0.2));
  // ojos: blanco + iris + pupila + brillo + párpado
  const white = mat.plain(0xf8f6f0, 0.3), irisM = mat.plain(look.eyes ?? 0x3a6a8a, 0.25), pupilM = mat.plain(0x0a0a0a, 0.2);
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const blink: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(0.072 * s, 0.155, 0.165); head.add(e);
    const ball = mesh(new THREE.SphereGeometry(0.038, 14, 10), white); ball.scale.set(1, 1.1, 0.7); e.add(ball);
    const iris = mesh(new THREE.CircleGeometry(0.024, 16), irisM, 0, 0, 0.027); e.add(iris);
    e.add(mesh(new THREE.CircleGeometry(0.012, 12), pupilM, 0, 0, 0.028));
    e.add(mesh(new THREE.CircleGeometry(0.006, 8), shine, 0.009 * s, 0.01, 0.029));
    const lid = mesh(new THREE.SphereGeometry(0.041, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, 0, 0); lid.scale.set(1, 1.1, 0.75);
    lid.rotation.x = -0.35; e.add(lid); blink.push(lid);
    const brow = mesh(new THREE.CapsuleGeometry(0.011, 0.05, 2, 6), hairM, 0.072 * s, 0.218, 0.185);
    brow.rotation.z = Math.PI / 2 + 0.18 * s; head.add(brow);
  }
  const mouth = mesh(new THREE.TorusGeometry(0.03, 0.007, 6, 12, Math.PI), mat.plain(0x7a3a30), 0, 0.045, 0.178);
  mouth.rotation.z = Math.PI; head.add(mouth);
  // pelo
  if (look.hairStyle !== 'bald') {
    const hairCap = mesh(new THREE.SphereGeometry(0.212, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), hairM, 0, 0.16, -0.008);
    hairCap.rotation.x = -0.32; head.add(hairCap);
    // mechones del flequillo y laterales
    const lock = new THREE.ConeGeometry(0.05, 0.16, 6);
    for (let i = 0; i < 7; i++) {
      const a = -0.9 + i * 0.3;
      const l = mesh(lock, hairM, Math.sin(a) * 0.17, 0.27, Math.cos(a) * 0.15);
      l.rotation.set(2.4, 0, -a * 0.6); head.add(l);
    }
    for (const s of [-1, 1]) {
      const side = mesh(new THREE.SphereGeometry(0.08, 10, 8), hairM, 0.17 * s, 0.17, -0.06); side.scale.set(0.5, 1.2, 1.1); head.add(side);
    }
    const back = mesh(new THREE.SphereGeometry(0.19, 14, 10), hairM, 0, 0.12, -0.06); back.scale.set(1.05, 1.05, 0.95); head.add(back);
    if (look.hairStyle === 'long') {
      const tail = mesh(new THREE.CapsuleGeometry(0.07, 0.3, 4, 8), hairM, 0, -0.08, -0.17); tail.rotation.x = 0.2; head.add(tail);
    }
  }
  if (look.beard) {
    const beard = mesh(fluffyGeo(0.14, 0.15, 2), hairM, 0, -0.04, 0.09); beard.scale.set(1.05, 1.5, 0.8); head.add(beard);
    const must = mesh(new THREE.CapsuleGeometry(0.018, 0.09, 2, 6), hairM, 0, 0.07, 0.19); must.rotation.z = Math.PI / 2; head.add(must);
  }
  if (look.hat !== undefined) {
    const hm = mat.cloth(look.hat);
    head.add(mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.025, 20), hm, 0, 0.3, 0));
    const crown = mesh(new THREE.ConeGeometry(0.19, 0.42, 16, 3), hm, 0, 0.5, -0.02); crown.rotation.x = -0.2; head.add(crown);
  }
  if (look.bandana !== undefined) {
    const bd = mesh(new THREE.SphereGeometry(0.218, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), mat.cloth(look.bandana), 0, 0.17, -0.01);
    bd.rotation.x = -0.2; head.add(bd);
  }

  // ---- brazos
  const mkArm = (s: number) => {
    const arm = new THREE.Group(); arm.position.set(0.3 * s, 0.55, 0); torso.add(arm);
    arm.add(mesh(new THREE.SphereGeometry(0.09, 12, 10), armored ? steel : tunic));
    if (armored) {
      const paul = mesh(new THREE.SphereGeometry(0.13, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), steelEdge, 0.02 * s, 0.03, 0);
      paul.rotation.z = -0.35 * s; arm.add(paul);
      const paul2 = mesh(new THREE.TorusGeometry(0.12, 0.014, 6, 18), gold, 0.03 * s, 0.0, 0); paul2.rotation.set(Math.PI / 2, -0.35 * s, 0); arm.add(paul2);
    }
    arm.add(mesh(new THREE.CapsuleGeometry(0.068, 0.2, 4, 10), armored ? mat.leather(0x2a2a30) : tunic, 0, -0.15, 0));
    const fore = new THREE.Group(); fore.position.y = -0.31; arm.add(fore);
    fore.add(mesh(new THREE.SphereGeometry(0.062, 10, 8), armored ? steel : skin));
    fore.add(mesh(new THREE.CapsuleGeometry(0.058, 0.19, 4, 10), armored ? steel : skin, 0, -0.13, 0));
    // brazal de cuero
    fore.add(mesh(new THREE.CylinderGeometry(0.07, 0.064, 0.12, 12), armored ? steelEdge : strap, 0, -0.18, 0));
    // mano: palma + dedos + pulgar
    const hand = new THREE.Group(); hand.position.y = -0.29; fore.add(hand);
    const gl = armored ? mat.leather(0x24242a) : skin;
    const palm = mesh(new THREE.BoxGeometry(0.075, 0.08, 0.045), gl); hand.add(palm);
    const fingers = mesh(new THREE.CapsuleGeometry(0.024, 0.05, 2, 6), gl, 0, -0.06, 0.012); fingers.scale.x = 1.6; fingers.rotation.x = 0.5; hand.add(fingers);
    const thumb = mesh(new THREE.CapsuleGeometry(0.014, 0.04, 2, 6), gl, -0.035 * s, -0.01, 0.025); thumb.rotation.z = 0.6 * s; hand.add(thumb);
    return { arm, fore };
  };
  const L = mkArm(1), R = mkArm(-1);

  // ---- piernas
  const mkLeg = (s: number) => {
    const leg = new THREE.Group(); leg.position.set(0.12 * s, -0.02, 0); pivot.add(leg);
    leg.add(mesh(new THREE.CapsuleGeometry(0.088, 0.26, 4, 10), pants, 0, -0.2, 0));
    const shin = new THREE.Group(); shin.position.y = -0.42; leg.add(shin);
    if (armored) { const knee = mesh(new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), steelEdge, 0, 0, 0.04); knee.rotation.x = 1.3; shin.add(knee); }
    // bota alta con vuelta y suela
    shin.add(mesh(lathe([[0.07, -0.42], [0.075, -0.3], [0.085, -0.1], [0.095, 0.02], [0.1, 0.05]], 12), boots));
    const cuff = mesh(new THREE.TorusGeometry(0.095, 0.022, 6, 14), boots, 0, 0.03, 0); cuff.rotation.x = Math.PI / 2; shin.add(cuff);
    const foot = mesh(new THREE.CapsuleGeometry(0.06, 0.13, 4, 8), boots, 0, -0.41, 0.06); foot.rotation.x = Math.PI / 2; foot.scale.set(1.1, 1, 0.75); shin.add(foot);
    shin.add(mesh(new THREE.BoxGeometry(0.12, 0.025, 0.27), mat.plain(0x1a120a), 0, -0.455, 0.06));
    if (armored) shin.add(mesh(new THREE.CylinderGeometry(0.088, 0.078, 0.22, 12, 1, true, -1.2, 2.4), steel, 0, -0.17, 0));
    return { leg, shin };
  };
  const LL = mkLeg(1), LR = mkLeg(-1);

  const rig: HumanRig = {
    root, pivot, torso, head, armL: L.arm, armR: R.arm, foreL: L.fore, foreR: R.fore,
    legL: LL.leg, legR: LR.leg, shinL: LL.shin, shinR: LR.shin, hurtMats, cape, blink,
  };

  if (look.staff) {
    const staff = new THREE.Group();
    const wood = mat.leather(0x5a3a1e);
    const pole = mesh(new THREE.CylinderGeometry(0.025, 0.035, 1.7, 8), wood, 0, 0.2, 0); staff.add(pole);
    const knot = mesh(fluffyGeo(0.08, 0.3, 1), wood, 0, 1.05, 0); staff.add(knot);
    const gem = mesh(new THREE.OctahedronGeometry(0.06), new THREE.MeshStandardMaterial({ color: 0x60c0ff, emissive: 0x2080ff, emissiveIntensity: 1.5 }), 0, 1.15, 0);
    staff.add(gem);
    staff.position.set(0, -0.3, 0.02);
    L.fore.add(staff);
  }

  if (look.armed) {
    // Espada larga: hoja con canal, guarda curva, empuñadura envuelta y pomo con gema
    const sword = new THREE.Group();
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.035, 0); bladeShape.lineTo(0.035, 0); bladeShape.lineTo(0.03, 0.88); bladeShape.lineTo(0, 1.0); bladeShape.lineTo(-0.03, 0.88); bladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1 });
    bladeGeo.translate(0, 0.1, -0.006);
    const blade = mesh(bladeGeo, mat.metal(0xd8dde6, 0.18));
    const fuller = mesh(new THREE.BoxGeometry(0.014, 0.62, 0.03), mat.metal(0x8a909a, 0.3), 0, 0.46, 0);
    const guardG = new THREE.TorusGeometry(0.15, 0.02, 6, 12, Math.PI * 0.55); guardG.rotateZ(Math.PI * 0.225 + Math.PI);
    const guard = mesh(guardG, gold, 0, 0.24, 0);
    const grip = mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.2, 8), strap, 0, -0.01, 0);
    for (let i = 0; i < 4; i++) { const w = mesh(new THREE.TorusGeometry(0.025, 0.006, 4, 10), gold, 0, -0.08 + i * 0.05, 0); w.rotation.x = Math.PI / 2; sword.add(w); }
    const pommel = mesh(new THREE.SphereGeometry(0.035, 10, 8), gold, 0, -0.13, 0);
    const gem = mesh(new THREE.OctahedronGeometry(0.02), new THREE.MeshStandardMaterial({ color: 0xc02030, emissive: 0x801010, emissiveIntensity: 0.6, roughness: 0.1 }), 0, -0.13, 0.025);
    sword.add(blade, fuller, guard, grip, pommel, gem);
    const tip = new THREE.Object3D(); tip.position.y = 1.08; sword.add(tip);
    const baseP = new THREE.Object3D(); baseP.position.y = 0.3; sword.add(baseP);
    sword.position.y = -0.3;
    sword.rotation.x = Math.PI / 2;
    R.fore.add(sword);
    rig.sword = sword; rig.swordTip = tip; rig.swordBase = baseP;

    // Escudo de cometa con borde de metal y emblema
    const shield = new THREE.Group();
    const sh = new THREE.Shape();
    sh.moveTo(-0.27, 0.3); sh.quadraticCurveTo(0, 0.36, 0.27, 0.3); sh.lineTo(0.25, -0.05); sh.quadraticCurveTo(0.18, -0.32, 0, -0.45); sh.quadraticCurveTo(-0.18, -0.32, -0.25, -0.05); sh.closePath();
    const faceG = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.02, bevelSegments: 2 });
    // UV planos para el emblema
    const pa = faceG.attributes.position, uv = faceG.attributes.uv;
    for (let i = 0; i < pa.count; i++) uv.setXY(i, pa.getX(i) / 0.6 + 0.5, pa.getY(i) / 0.85 + 0.55);
    const face = mesh(faceG, new THREE.MeshStandardMaterial({ map: emblemTexture('#26282e', '#d8d4c8'), roughness: 0.5, metalness: 0.4 }));
    face.position.z = -0.02;
    const rimPts = sh.getPoints(24).map((p) => new THREE.Vector3(p.x, p.y, 0));
    const rim = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 48, 0.022, 6, true), steelEdge, 0, 0, 0.03);
    const boss = mesh(new THREE.SphereGeometry(0.05, 10, 8), gold, 0, 0.18, 0.04);
    shield.add(face, rim, boss);
    shield.position.set(0.1, -0.16, 0.02);
    shield.rotation.y = Math.PI / 2;
    L.fore.add(shield);
    rig.shield = shield;
    // (compatibilidad) estela antigua invisible
    rig.swordTrail = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ visible: false }));
  }
  shadow(root);
  return rig;
}

// ---------------------------------------------------------------- Pelaje (técnica de capas)

const furUniforms: { tex: THREE.Texture | null } = { tex: null };

/** Añade capas de "pelo" encima de una malla: cada capa es un poco más grande y con menos pelos. */
export function addFur(target: THREE.Mesh, color: number, length: number, layers: number, repeat = 10, tipColor?: number) {
  furUniforms.tex ??= furNoiseTexture();
  const group = new THREE.Group();
  for (let i = 1; i <= layers; i++) {
    const layer = i / layers;
    const m = new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.FrontSide, envMapIntensity: 0.55 });
    m.defines = { USE_UV: '' };
    const tip = new THREE.Color(tipColor ?? color);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.furTex = { value: furUniforms.tex };
      sh.uniforms.furLayer = { value: layer };
      sh.uniforms.furLen = { value: length };
      sh.uniforms.furRepeat = { value: repeat };
      sh.uniforms.tipCol = { value: tip };
      sh.vertexShader = 'uniform float furLayer; uniform float furLen;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>
         transformed += normal * furLen * furLayer;
         transformed.y -= furLen * furLayer * furLayer * 0.35;`);
      sh.fragmentShader = 'uniform sampler2D furTex; uniform float furLayer; uniform float furRepeat; uniform vec3 tipCol;\n' + sh.fragmentShader.replace('#include <map_fragment>',
        `#include <map_fragment>
         float furN = texture2D(furTex, vUv * furRepeat).r / 255.0 * 255.0;
         if (furN < furLayer * 0.95) discard;
         // sombra entre los pelos: la base de cada pelo queda más oscura (oclusión)
         float occ = mix(0.42, 1.0, pow(furLayer, 0.8));
         diffuseColor.rgb = mix(diffuseColor.rgb, tipCol, furLayer) * occ * (0.9 + furN * 0.15);`);
    };
    m.customProgramCacheKey = () => 'fur' + layer.toFixed(3);
    const shell = new THREE.Mesh(target.geometry, m);
    shell.position.copy(target.position); shell.rotation.copy(target.rotation); shell.scale.copy(target.scale);
    shell.castShadow = false;
    shell.userData.fur = true;
    group.add(shell);
  }
  target.parent?.add(group);
  return group;
}

// ---------------------------------------------------------------- Samoyedo

export interface DogRig {
  root: THREE.Group; pivot: THREE.Group; body: THREE.Group; head: THREE.Group; jaw: THREE.Mesh;
  tail: THREE.Group; legs: THREE.Group[]; earL: THREE.Mesh; earR: THREE.Mesh; mouthItem: THREE.Group;
}

export function buildSamoyed(furLayers = 9): DogRig {
  const WHITE = 0xcbc4b6, TIP = 0xddd8cd; // blanco crema natural (no blanco puro)
  const base = new THREE.MeshStandardMaterial({ color: 0xb4ac9e, roughness: 1, envMapIntensity: 0.5 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 });
  const root = new THREE.Group();
  const pivot = new THREE.Group(); pivot.position.y = 0.42; root.add(pivot);
  const body = new THREE.Group(); pivot.add(body);

  // cuerpo + collar de pelo (melena) + cadera en una sola forma
  const bodyGeo = mergeGeometries([
    new THREE.SphereGeometry(0.27, 20, 16).scale(0.9, 0.85, 1.45),
    new THREE.SphereGeometry(0.27, 20, 16).scale(1.15, 1.1, 0.9).translate(0, 0.1, 0.3),
    new THREE.SphereGeometry(0.24, 20, 16).translate(0, 0.02, -0.32),
  ])!;
  const torso = mesh(bodyGeo, base); torso.castShadow = true; body.add(torso);
  addFur(torso, WHITE, 0.09, furLayers, 14, TIP);

  const head = new THREE.Group(); head.position.set(0, 0.32, 0.5); body.add(head);
  const headGeo = mergeGeometries([
    new THREE.SphereGeometry(0.18, 20, 16).scale(1.05, 0.95, 1),
    new THREE.SphereGeometry(0.15, 18, 12).scale(1.4, 0.95, 1).translate(0, -0.05, 0.02),
  ])!;
  const skull = mesh(headGeo, base); skull.castShadow = true; head.add(skull);
  addFur(skull, WHITE, 0.055, furLayers, 16, TIP);
  const snout = mesh(new THREE.SphereGeometry(0.085, 14, 12).scale(1, 0.78, 1.35), new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.9 }), 0, -0.045, 0.17);
  head.add(snout);
  addFur(snout, WHITE, 0.02, Math.max(3, furLayers >> 1), 22, TIP);
  head.add(mesh(new THREE.SphereGeometry(0.036, 12, 10), black, 0, -0.01, 0.285));
  const shineM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(0.032, 12, 10), black, 0.075 * s, 0.05, 0.155); e.scale.z = 0.7; head.add(e);
    head.add(mesh(new THREE.SphereGeometry(0.009, 6, 4), shineM, 0.075 * s + 0.01, 0.063, 0.177));
    // borde oscuro del ojo (típico del samoyedo)
    const rim = mesh(new THREE.TorusGeometry(0.034, 0.006, 6, 14), black, 0.075 * s, 0.05, 0.15); head.add(rim);
  }
  // sonrisa samoyeda y lengua
  const smile = mesh(new THREE.TorusGeometry(0.05, 0.008, 4, 12, Math.PI), black, 0, -0.07, 0.235); smile.rotation.z = Math.PI; head.add(smile);
  const jaw = mesh(new THREE.SphereGeometry(0.06, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat.plain(0xe87a90, 0.5), 0, -0.085, 0.19);
  jaw.scale.set(0.9, 0.8, 1.25); head.add(jaw);
  const tongue = mesh(new THREE.CapsuleGeometry(0.025, 0.05, 4, 8), mat.plain(0xf0809a, 0.45), 0, -0.04, 0.04); tongue.scale.set(1.3, 0.5, 1); tongue.rotation.x = 1.2; jaw.add(tongue);
  // orejas triangulares peludas
  const earShape = new THREE.Shape(); earShape.moveTo(-0.055, 0); earShape.lineTo(0.055, 0); earShape.quadraticCurveTo(0.03, 0.08, 0, 0.15); earShape.quadraticCurveTo(-0.03, 0.08, -0.055, 0);
  const earGeo = new THREE.ExtrudeGeometry(earShape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2 });
  const earMat = new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 1 });
  const earL = mesh(earGeo, earMat, 0.1, 0.15, -0.03); earL.rotation.set(-0.25, 0, -0.32); head.add(earL);
  const earR = mesh(earGeo, earMat, -0.1, 0.15, -0.03); earR.rotation.set(-0.25, 0, 0.32); head.add(earR);
  addFur(earL, WHITE, 0.018, 3, 20, TIP); addFur(earR, WHITE, 0.018, 3, 20, TIP);
  const mouthItem = new THREE.Group(); mouthItem.position.set(0, -0.1, 0.28); head.add(mouthItem);

  // cola en penacho, enroscada sobre la espalda
  const tail = new THREE.Group(); tail.position.set(0, 0.16, -0.46); body.add(tail);
  const tailParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 5) * 2.6;
    tailParts.push(new THREE.SphereGeometry(0.1 - i * 0.006, 12, 10).translate(0, Math.sin(a) * 0.24, -Math.cos(a) * 0.14 + 0.06));
  }
  const tailMesh = mesh(mergeGeometries(tailParts)!, base); tailMesh.castShadow = true; tail.add(tailMesh);
  addFur(tailMesh, WHITE, 0.1, furLayers, 12, TIP);

  const legs: THREE.Group[] = [];
  for (const [x, z] of [[0.15, 0.3], [-0.15, 0.3], [0.15, -0.3], [-0.15, -0.3]]) {
    const leg = new THREE.Group(); leg.position.set(x, -0.08, z); pivot.add(leg);
    const legGeo = mergeGeometries([
      new THREE.CapsuleGeometry(0.06, 0.22, 4, 10).translate(0, -0.16, 0),
      new THREE.SphereGeometry(0.065, 12, 8).scale(1, 0.6, 1.25).translate(0, -0.31, 0.02),
    ])!;
    const l = mesh(legGeo, base); l.castShadow = true; leg.add(l);
    addFur(l, WHITE, 0.035, Math.max(4, furLayers - 3), 14, TIP);
    legs.push(leg);
  }
  return { root, pivot, body, head, jaw, tail, legs, earL, earR, mouthItem };
}

// ---------------------------------------------------------------- Araña venenosa

export interface SpiderRig {
  root: THREE.Group; body: THREE.Group; abdomen: THREE.Mesh;
  legs: { hip: THREE.Group; up: THREE.Group; knee: THREE.Group; side: number; idx: number; baseY: number }[];
  fangs: THREE.Mesh[]; mats: THREE.MeshStandardMaterial[]; eyesMat: THREE.MeshStandardMaterial;
}

export function buildSpider(scale = 1, furLayers = 5): SpiderRig {
  const shell = new THREE.MeshPhysicalMaterial({ color: 0x1c1a20, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.25 });
  const hairy = new THREE.MeshStandardMaterial({ color: 0x24202a, roughness: 1 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x60ff40, emissive: 0x40e020, emissiveIntensity: 1.6, roughness: 0.4 });
  const eyesMat = new THREE.MeshStandardMaterial({ color: 0x9aff60, emissive: 0x60ff30, emissiveIntensity: 1.4, roughness: 0.1 });
  const root = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 0.36; root.add(body);
  const thorax = mesh(new THREE.SphereGeometry(0.32, 20, 14), shell); thorax.scale.set(1, 0.62, 1.1); body.add(thorax);
  // placas del caparazón
  const plate = mesh(new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.35), mat.metal(0x2a2630, 0.4), 0, 0.03, 0.02); plate.scale.set(1, 0.7, 1.1); body.add(plate);
  const abdomen = fluffy(0.5, hairy, 0.04, 3);
  abdomen.position.set(0, 0.15, -0.68); abdomen.scale.set(1, 0.85, 1.15); body.add(abdomen);
  addFur(abdomen, 0x2e2834, 0.05, furLayers, 18, 0x4a4250);
  // marcas verdes venenosas en el abdomen
  for (let i = 0; i < 4; i++) {
    const m = mesh(new THREE.SphereGeometry(0.09 - i * 0.012, 10, 8), glow, 0, 0.55 - i * 0.03, -0.42 - i * 0.2);
    m.scale.set(1.8 - i * 0.2, 0.25, 0.7); body.add(m);
  }
  for (const s of [-1, 1]) {
    const stripe = mesh(new THREE.CapsuleGeometry(0.025, 0.42, 4, 8), glow, 0.32 * s, 0.38, -0.72); stripe.rotation.x = Math.PI / 2 - 0.15; stripe.rotation.z = 0.5 * s; body.add(stripe);
  }
  const head = mesh(new THREE.SphereGeometry(0.21, 14, 12), shell, 0, 0.02, 0.36); body.add(head);
  for (let i = 0; i < 8; i++) {
    const s = i % 2 ? 1 : -1, row = Math.floor(i / 2);
    const e = mesh(new THREE.SphereGeometry(row === 0 ? 0.05 : row === 1 ? 0.035 : 0.025, 10, 8), eyesMat,
      s * (0.055 + row * 0.035), 0.11 + (row === 3 ? -0.08 : row * 0.025), 0.53 - row * 0.035);
    body.add(e);
  }
  const fangs: THREE.Mesh[] = [];
  const fangM = mat.plain(0x0e0c0c, 0.3);
  for (const s of [-1, 1]) {
    const base = mesh(new THREE.SphereGeometry(0.06, 10, 8), hairy, 0.065 * s, -0.06, 0.52); body.add(base);
    const f = mesh(new THREE.ConeGeometry(0.03, 0.2, 6), fangM, 0.065 * s, -0.14, 0.55); f.rotation.x = Math.PI * 0.85; body.add(f); fangs.push(f);
    // pedipalpos
    const palp = mesh(new THREE.CapsuleGeometry(0.025, 0.16, 3, 6), hairy, 0.14 * s, -0.05, 0.52); palp.rotation.x = 1.0; body.add(palp);
  }
  const legs: SpiderRig['legs'] = [];
  const legUpG = new THREE.CapsuleGeometry(0.045, 0.5, 3, 8); legUpG.rotateX(Math.PI / 2); legUpG.translate(0, 0, 0.28);
  const legLoG = new THREE.CapsuleGeometry(0.035, 0.42, 3, 8); legLoG.rotateX(Math.PI / 2); legLoG.translate(0, 0, 0.23);
  const legTipG = new THREE.ConeGeometry(0.028, 0.32, 6); legTipG.rotateX(Math.PI / 2); legTipG.translate(0, 0, 0.16);
  const jointG = new THREE.SphereGeometry(0.05, 8, 6);
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? 1 : -1, idx = i % 4;
    const hip = new THREE.Group();
    hip.position.set(0.22 * side, 0, 0.18 - idx * 0.14);
    hip.rotation.y = side * (Math.PI / 2) - side * (idx - 1.5) * 0.45;
    body.add(hip);
    const up = new THREE.Group(); up.rotation.x = -0.7; hip.add(up);
    up.add(new THREE.Mesh(legUpG, hairy));
    const knee = new THREE.Group(); knee.position.z = 0.56; up.add(knee);
    knee.add(new THREE.Mesh(jointG, glow));
    knee.add(new THREE.Mesh(legLoG, shell));
    const ankle = new THREE.Group(); ankle.position.z = 0.46; ankle.rotation.x = 0.35; knee.add(ankle);
    ankle.add(new THREE.Mesh(legTipG, shell));
    knee.rotation.x = 1.75;
    legs.push({ hip, up, knee, side, idx, baseY: hip.rotation.y });
  }
  root.scale.setScalar(scale);
  root.traverse((c) => { if ((c as THREE.Mesh).isMesh && !c.userData.fur) c.castShadow = true; });
  return { root, body, abdomen, legs, fangs, mats: [shell, hairy], eyesMat };
}
