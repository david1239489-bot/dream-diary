import * as THREE from 'three';

// Árboles redondos, arbustos y flores (relleno con estilo de caricatura).

export function tree(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.26, 1.6, 12),
    new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.9 }),
  );
  trunk.position.y = 0.8;
  trunk.castShadow = true;
  g.add(trunk);
  const leaf = new THREE.MeshStandardMaterial({ color: 0x5fae4a, roughness: 0.8 });
  const leaf2 = new THREE.MeshStandardMaterial({ color: 0x77c25a, roughness: 0.8 });
  for (const [x, y, z, r, m] of [
    [0, 2.2, 0, 1.0, leaf], [0.6, 1.9, 0.2, 0.7, leaf2], [-0.6, 1.95, -0.1, 0.75, leaf2], [0.1, 2.75, 0.1, 0.7, leaf2],
  ] as const) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m);
    s.position.set(x, y, z);
    s.castShadow = true;
    g.add(s);
  }
  g.scale.setScalar(scale);
  return g;
}

export function bush(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x5aa648, roughness: 0.85 });
  for (const [x, z, r] of [[0, 0, 0.45], [0.4, 0.1, 0.32], [-0.38, 0.05, 0.34]]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m);
    s.position.set(x, r * 0.7, z);
    s.castShadow = true;
    g.add(s);
  }
  g.scale.setScalar(scale);
  return g;
}

/** Flores dispersas con un solo "InstancedMesh" (rápido en celulares). */
export function flowers(count: number, radius: number, avoid: (x: number, z: number) => boolean): THREE.InstancedMesh {
  const geo = new THREE.SphereGeometry(0.07, 8, 6);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), count);
  const colors = [0xff8fb1, 0xffd34d, 0xffffff, 0xb48cff, 0xff6b6b];
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  let i = 0;
  while (i < count) {
    const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * radius;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (avoid(x, z)) continue;
    m.makeTranslation(x, 0.06, z);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.setHex(colors[i % colors.length]));
    i++;
  }
  return mesh;
}
