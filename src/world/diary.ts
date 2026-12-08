import * as THREE from 'three';

// El diario mágico (relleno): libro café con estrella dorada y un brillo suave.
export function buildDiary(): THREE.Group {
  const g = new THREE.Group();
  const cover = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 1.9, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x8a4b2a, roughness: 0.6 }),
  );
  const pages = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.8, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xfff6e0 }),
  );
  pages.position.x = 0.06;

  // Estrella dorada
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.42 : 0.18;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  const star = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0xf2a91e, emissiveIntensity: 0.6, metalness: 0.3 }),
  );
  star.position.z = 0.18;

  const glow = new THREE.PointLight(0xffd27a, 6, 6);
  glow.position.z = 0.8;
  glow.name = 'glow';

  g.add(cover, pages, star, glow);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}
