import * as THREE from 'three';

// Piezas reutilizables para los personajes de relleno (estilo animado lo más realista posible con código).

/** Calidad: en celulares se usan menos capas de pelaje para que el juego vaya fluido. */
export const HIGH_QUALITY = !window.matchMedia('(pointer: coarse)').matches;

export function mat(color: THREE.ColorRepresentation, opts: Partial<THREE.MeshPhysicalMaterialParameters> = {}) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, ...opts });
}

/** Piel: tono cálido con un leve brillo rojizo en los bordes (imita la luz que atraviesa la piel). */
export function skin(color: THREE.ColorRepresentation) {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: 0.5, sheen: 0.35, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xff8a70),
    clearcoat: 0.08, clearcoatRoughness: 0.6,
  });
}

/** Tela: brillo suave en los bordes (sheen) y textura de tejido. */
export function fabric(color: THREE.ColorRepresentation, sheenTint?: THREE.ColorRepresentation) {
  const c = new THREE.Color(color);
  const sheenColor = sheenTint !== undefined ? new THREE.Color(sheenTint) : c.clone().lerp(new THREE.Color(0xffffff), 0.25);
  return new THREE.MeshPhysicalMaterial({
    color: c, roughness: 0.9, sheen: 0.7, sheenRoughness: 0.6, sheenColor,
    normalMap: weaveNormal(), normalScale: new THREE.Vector2(0.35, 0.35),
  });
}

let weave: THREE.CanvasTexture | null = null;
function weaveNormal() {
  if (weave) return weave;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(128,128,255)';
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 4) for (let x = 0; x < 64; x += 4) {
    const h = ((x + y) / 4) % 2 ? 150 : 106;
    g.fillStyle = `rgb(${h},128,240)`;
    g.fillRect(x, y, 2, 4);
    g.fillStyle = `rgb(128,${256 - h},240)`;
    g.fillRect(x + 2, y, 2, 4);
  }
  weave = new THREE.CanvasTexture(c);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(12, 12);
  return weave;
}

export function sphere(r: number, m: THREE.Material, seg = 32) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), m);
  mesh.castShadow = true;
  return mesh;
}

export function capsule(r: number, len: number, m: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 20), m);
  mesh.castShadow = true;
  return mesh;
}

/** Tubo que se adelgaza hacia la punta (mechones de pelo, cejas, colas). */
export function taperedTube(points: THREE.Vector3[], radius: number, m: THREE.Material, tipScale = 0.12, flatten = 1) {
  const curve = new THREE.CatmullRomCurve3(points);
  const tub = 24, rad = 10;
  const geo = new THREE.TubeGeometry(curve, tub, radius, rad);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const frames = curve.computeFrenetFrames(tub);
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / (rad + 1));
    const t = ring / tub;
    const center = curve.getPointAt(t);
    p.fromBufferAttribute(pos, i).sub(center);
    // aplanar en la dirección "binormal" para que parezca un mechón y no un tubo
    const b = frames.binormals[ring];
    const along = p.dot(b);
    p.addScaledVector(b, along * (flatten - 1));
    const taper = 1 - (1 - tipScale) * Math.pow(t, 1.4);
    p.multiplyScalar(taper * (0.75 + 0.25 * Math.sin(Math.PI * Math.min(t * 1.2, 1))));
    pos.setXYZ(i, center.x + p.x, center.y + p.y, center.z + p.z);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, m);
  mesh.castShadow = true;
  return mesh;
}

/** Coloca una pieza sobre la superficie de un elipsoide (la cabeza), mirando hacia afuera. */
export function onSurface(
  mesh: THREE.Object3D, rx: number, ry: number, rz: number, x: number, y: number, push = 0,
) {
  const k = 1 - (x * x) / (rx * rx) - (y * y) / (ry * ry);
  const z = rz * Math.sqrt(Math.max(k, 0.02));
  const n = new THREE.Vector3(x / (rx * rx), y / (ry * ry), z / (rz * rz)).normalize();
  mesh.position.set(x, y, z).addScaledVector(n, push);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  return mesh;
}

/** Punto sobre el elipsoide en la dirección dada (para trazar mechones de pelo). */
export function surfacePoint(dir: THREE.Vector3, rx: number, ry: number, rz: number, lift = 0) {
  const d = dir.clone().normalize();
  const k = 1 / Math.sqrt((d.x / rx) ** 2 + (d.y / ry) ** 2 + (d.z / rz) ** 2);
  return d.multiplyScalar(k * (1 + lift));
}

// ---------- Ojos ----------
const irisCache = new Map<string, THREE.CanvasTexture>();
function irisTexture(color: string) {
  const hit = irisCache.get(color);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const base = new THREE.Color(color);
  const light = base.clone().lerp(new THREE.Color(0xffffff), 0.45).getStyle();
  const dark = base.clone().multiplyScalar(0.45).getStyle();
  const grad = g.createRadialGradient(64, 64, 10, 64, 64, 64);
  grad.addColorStop(0, light);
  grad.addColorStop(0.55, base.getStyle());
  grad.addColorStop(0.86, dark);
  grad.addColorStop(1, '#0d0d14');
  g.fillStyle = grad;
  g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
  // fibras del iris
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    g.strokeStyle = i % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.15)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 22, 64 + Math.sin(a) * 22);
    g.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54);
    g.stroke();
  }
  // pupila
  g.fillStyle = '#08080c';
  g.beginPath(); g.arc(64, 64, 24, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  irisCache.set(color, t);
  return t;
}

/**
 * Ojo grande y expresivo, mira hacia +Z: blanco, iris con textura, córnea brillante,
 * párpado superior e inferior (para parpadear) y brillos.
 */
export function eye(size: number, irisColor: string, lidMat: THREE.Material, lashColor = '#2a1d18', openAngle = -0.95) {
  const g = new THREE.Group();
  g.name = 'eye';
  const sx = 1, sy = 1.12, sz = 0.62;
  const white = sphere(size, mat(0xfbf8f4, { roughness: 0.35 }), 40);
  white.scale.set(sx, sy, sz);
  g.add(white);

  const iris = new THREE.Mesh(new THREE.CircleGeometry(size * 0.66, 40), new THREE.MeshPhysicalMaterial({ map: irisTexture(irisColor), roughness: 0.4 }));
  iris.position.set(0, -size * 0.04, size * sz * 1.02);
  iris.scale.y = 1.06;
  g.add(iris);

  // Córnea: capa transparente y brillante que da el efecto "ojo húmedo"
  const cornea = sphere(size * 1.005, new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.12, clearcoat: 1, clearcoatRoughness: 0, depthWrite: false,
  }), 40);
  cornea.scale.set(sx, sy, sz * 1.14);
  cornea.castShadow = false;
  g.add(cornea);

  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const h1 = sphere(size * 0.14, shine, 12);
  h1.scale.z = 0.3;
  h1.position.set(size * 0.24, size * 0.24, size * sz * 1.1);
  const h2 = sphere(size * 0.06, shine, 10);
  h2.scale.z = 0.3;
  h2.position.set(-size * 0.2, -size * 0.22, size * sz * 1.1);
  g.add(h1, h2);

  // Párpados (piel). Se cierran girando en X.
  const upper = new THREE.Group();
  upper.name = 'lidUpper';
  const lidGeo = new THREE.SphereGeometry(size * 1.07, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const lid = new THREE.Mesh(lidGeo, lidMat);
  lid.scale.set(sx, sy, sz * 1.12);
  upper.add(lid);
  const lash = new THREE.Mesh(new THREE.TorusGeometry(size * 1.08, size * 0.07, 8, 40, Math.PI), mat(lashColor, { roughness: 0.6 }));
  lash.scale.set(sx, sz * 1.12, 1);
  lash.rotation.x = Math.PI / 2;
  upper.add(lash);
  upper.rotation.x = openAngle; // abierto: el párpado roza la parte de arriba del iris
  upper.userData.open = openAngle;
  g.add(upper);

  const lower = new THREE.Mesh(new THREE.SphereGeometry(size * 1.06, 40, 12, 0, Math.PI * 2, Math.PI * 0.78, Math.PI * 0.22), lidMat);
  lower.scale.set(sx, sy, sz * 1.1);
  lower.rotation.x = 0.35;
  g.add(lower);
  return g;
}

/** Parpadeo: cierra el párpado superior (0 = abierto, 1 = cerrado). */
export function setBlink(root: THREE.Object3D, amount: number) {
  root.traverse((o) => {
    if (o.name === 'lidUpper') o.rotation.x = THREE.MathUtils.lerp(o.userData.open, 1.45, amount);
  });
}

/** Sonrisa: medio aro. */
export function smile(width: number, thick: number, color: THREE.ColorRepresentation) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(width, thick, 10, 24, Math.PI), mat(color, { roughness: 0.4 }));
  m.rotation.z = Math.PI;
  return m;
}

/** Disco rosado semitransparente para las mejillas. */
export function blush(r: number) {
  const m = sphere(r, new THREE.MeshStandardMaterial({ color: 0xff8f8f, transparent: true, opacity: 0.32, depthWrite: false }), 16);
  m.scale.z = 0.15;
  m.castShadow = false;
  return m;
}

// ---------- Pelaje (técnica de "capas"): da aspecto de pelo suave y real ----------
let furNoise: THREE.CanvasTexture | null = null;
function furTexture() {
  if (furNoise) return furNoise;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const v = Math.random() ** 0.7 * 255;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  furNoise = new THREE.CanvasTexture(c);
  furNoise.wrapS = furNoise.wrapT = THREE.RepeatWrapping;
  furNoise.magFilter = THREE.NearestFilter;
  furNoise.repeat.set(14, 10);
  return furNoise;
}

/**
 * Agrega capas de pelaje alrededor de una esfera (r = radio original).
 * length: largo del pelo en proporción al radio.
 */
export function furShells(base: THREE.Mesh, r: number, color: THREE.ColorRepresentation, length = 0.08) {
  const n = HIGH_QUALITY ? 12 : 6;
  const tex = furTexture();
  const c = new THREE.Color(color);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const m = new THREE.MeshStandardMaterial({
      color: c.clone().multiplyScalar(0.72 + 0.32 * t), // más oscuro en la raíz
      alphaMap: tex, alphaTest: 0.25 + 0.7 * t, roughness: 0.95,
      transparent: false,
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(r * (1 + length * t), 32, 24), m);
    shell.castShadow = false;
    shell.name = 'fur';
    base.add(shell);
  }
}

export function starShape(outer: number, inner: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
}
