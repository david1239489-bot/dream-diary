import * as THREE from 'three';

// Modelos provisionales hechos con figuras 3D (sin descargar nada).
// Cada modelo trae sus "articulaciones" para poder animarlo por código.

const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });

function shadow(o: THREE.Object3D) {
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; } });
}

// Los personajes (humanos, Samoyedo y araña) viven en characters.ts
export { buildHuman, buildSamoyed, buildSpider } from './characters';
export type { HumanLook, HumanRig, DogRig, SpiderRig } from './characters';
import { fluffy } from './characters';

// ---------------------------------------------------------------- Objetos

export function buildChest() {
  const g = new THREE.Group();
  const wood = std(0x6b4423), metal = std(0xc9a640, { metalness: 0.7, roughness: 0.35 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1, 0.55, 0.65), wood);
  base.position.y = 0.28; g.add(base);
  const lid = new THREE.Group(); lid.position.set(0, 0.55, -0.32); g.add(lid);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 1, 12, 1, false, 0, Math.PI), wood);
  top.rotation.z = Math.PI / 2; top.position.z = 0.32; lid.add(top);
  for (const x of [-0.35, 0.35]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.57, 0.67), metal);
    band.position.set(x, 0.28, 0); g.add(band);
  }
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.05), metal);
  lock.position.set(0, 0.48, 0.34); g.add(lock);
  shadow(g);
  return { group: g, lid };
}

/** Pequeño modelo para cada objeto que se puede recoger del suelo. */
export function buildPickupModel(kind: string) {
  const g = new THREE.Group();
  if (kind === 'manzana') {
    const a = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), std(0xd0302a, { roughness: 0.45 }));
    a.scale.y = 0.9; a.position.y = 0.13;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.08), std(0x4a2f1c));
    stem.position.y = 0.27;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), std(0x4f9a30));
    leaf.scale.set(1, 0.3, 0.5); leaf.position.set(0.04, 0.27, 0);
    g.add(a, stem, leaf);
  } else if (kind === 'baya_sombria') {
    // Arbusto con bayas violetas que brillan débilmente
    const bush = fluffy(0.55, std(0x24402a, { roughness: 1 }), 0.25, 2);
    bush.position.y = 0.4; bush.scale.y = 0.8; g.add(bush);
    const berryMat = std(0x5a1a8a, { emissive: 0x7a20c0, emissiveIntensity: 0.6, roughness: 0.3 });
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), berryMat);
      const a = (i / 9) * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.45, 0.35 + Math.sin(i * 2.3) * 0.2, Math.sin(a) * 0.45);
      g.add(b);
    }
    g.userData.berries = true;
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), std(0xaaaaaa));
    box.position.y = 0.13; g.add(box);
  }
  shadow(g);
  return g;
}
