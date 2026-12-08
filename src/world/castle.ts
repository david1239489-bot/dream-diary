import * as THREE from 'three';

// Castillo de relleno (Fase 1): figuras simples con los colores de las referencias.
const STONE = 0xa9b8cc;
const STONE_DARK = 0x8496ad;
const ROOF = 0x7f8fa6;
const DOOR = 0x6c7fa0;

function tower(radius: number, height: number, roofHeight: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.05, height, 20),
    new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.9 }),
  );
  body.position.y = height / 2;
  body.castShadow = body.receiveShadow = true;
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 1.25, roofHeight, 20),
    new THREE.MeshStandardMaterial({ color: ROOF, roughness: 0.8 }),
  );
  roof.position.y = height + roofHeight / 2;
  roof.castShadow = true;
  const win = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius * 0.16, radius * 0.3, 4, 8),
    new THREE.MeshStandardMaterial({ color: DOOR }),
  );
  win.position.set(0, height * 0.7, radius * 0.98);
  g.add(body, roof, win);
  return g;
}

export function buildCastle(): THREE.Group {
  const castle = new THREE.Group();

  // Muro central
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(10, 5, 2),
    new THREE.MeshStandardMaterial({ color: STONE_DARK, roughness: 0.95 }),
  );
  wall.position.y = 2.5;
  wall.castShadow = wall.receiveShadow = true;
  castle.add(wall);

  // Almenas
  const crenelMat = new THREE.MeshStandardMaterial({ color: STONE_DARK });
  for (let i = -4.5; i <= 4.5; i += 1.5) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 2), crenelMat);
    c.position.set(i, 5.35, 0);
    c.castShadow = true;
    castle.add(c);
  }

  // Puerta (arco)
  const door = new THREE.Mesh(
    new THREE.CapsuleGeometry(1.1, 1.4, 4, 16),
    new THREE.MeshStandardMaterial({ color: DOOR }),
  );
  door.position.set(0, 1.2, 1.01);
  door.scale.z = 0.05;
  castle.add(door);

  // Torres
  const left = tower(1.6, 7, 3);
  left.position.set(-5.5, 0, 0.3);
  const right = tower(1.6, 7, 3);
  right.position.set(5.5, 0, 0.3);
  const keep = tower(2, 11, 4); // la torre más alta (donde duerme el dragón, en el futuro)
  keep.position.set(0, 0, -2.5);
  castle.add(left, right, keep);

  // Bandera roja
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 2, 6),
    new THREE.MeshStandardMaterial({ color: 0x5b4a3a }),
  );
  pole.position.set(0, 15.8, -2.5);
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.8),
    new THREE.MeshStandardMaterial({ color: 0xd9534f, side: THREE.DoubleSide }),
  );
  flag.position.set(0.7, 16.4, -2.5);
  flag.name = 'flag';
  castle.add(pole, flag);

  return castle;
}
