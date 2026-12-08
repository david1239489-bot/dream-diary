import * as THREE from 'three';

// Piezas reutilizables para los personajes de relleno (estilo muñeco animado).

export function mat(color: THREE.ColorRepresentation, opts: Partial<THREE.MeshPhysicalMaterialParameters> = {}) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, ...opts });
}

/** Tela o pelaje: brillo suave en los bordes (sheen) para que no parezca plástico. */
export function fabric(color: THREE.ColorRepresentation, sheenTint?: THREE.ColorRepresentation) {
  const c = new THREE.Color(color);
  const sheenColor = sheenTint !== undefined ? new THREE.Color(sheenTint) : c.clone().lerp(new THREE.Color(0xffffff), 0.25);
  return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.85, sheen: 0.6, sheenRoughness: 0.6, sheenColor });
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

/** Ojo grande y expresivo: blanco, iris, pupila y dos brillos. Mira hacia +Z. */
export function eye(size: number, irisColor: THREE.ColorRepresentation) {
  const g = new THREE.Group();
  g.name = 'eye'; // para parpadear
  const white = sphere(size, mat(0xffffff, { roughness: 0.15, clearcoat: 1 }));
  white.scale.set(1, 1.12, 0.6);
  const iris = sphere(size * 0.66, mat(irisColor, { roughness: 0.2, clearcoat: 1 }));
  iris.scale.set(1, 1.05, 0.35);
  iris.position.set(0, -size * 0.05, size * 0.48);
  const pupil = sphere(size * 0.36, mat(0x15151f, { roughness: 0.1, clearcoat: 1 }));
  pupil.scale.set(1, 1.05, 0.3);
  pupil.position.set(0, -size * 0.05, size * 0.6);
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const h1 = sphere(size * 0.17, shine, 12);
  h1.position.set(size * 0.25, size * 0.25, size * 0.66);
  const h2 = sphere(size * 0.08, shine, 10);
  h2.position.set(-size * 0.2, -size * 0.25, size * 0.66);
  g.add(white, iris, pupil, h1, h2);
  return g;
}

/** Sonrisa: medio aro. */
export function smile(width: number, thick: number, color: THREE.ColorRepresentation) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(width, thick, 10, 24, Math.PI), mat(color, { roughness: 0.4 }));
  m.rotation.z = Math.PI;
  return m;
}

/** Disco rosado semitransparente para las mejillas. */
export function blush(r: number) {
  const m = sphere(r, new THREE.MeshStandardMaterial({ color: 0xff8f8f, transparent: true, opacity: 0.45, depthWrite: false }), 16);
  m.scale.z = 0.15;
  m.castShadow = false;
  return m;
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
