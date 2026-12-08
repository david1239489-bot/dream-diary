import * as THREE from 'three';
import { buildCastle } from './world/castle';
import { buildDiary } from './world/diary';

// ---- Motor 3D básico (Paso 0) ----
const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // límite para celulares
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd0f2);
scene.fog = new THREE.Fog(0xcfeaf7, 40, 90);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);

// Luces cálidas
scene.add(new THREE.HemisphereLight(0xdff3ff, 0x7fbf5a, 1.2));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.position.set(12, 20, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20 });
scene.add(sun);

// Pasto y camino
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(80, 48),
  new THREE.MeshStandardMaterial({ color: 0x86c65a, roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const path = new THREE.Mesh(
  new THREE.PlaneGeometry(3, 18),
  new THREE.MeshStandardMaterial({ color: 0xd8c9a3, roughness: 1 }),
);
path.rotation.x = -Math.PI / 2;
path.position.set(0, 0.01, 9);
path.receiveShadow = true;
scene.add(path);

// Castillo
const castle = buildCastle();
castle.position.z = -4;
scene.add(castle);
const flag = castle.getObjectByName('flag')!;

// Diario flotante
const diary = buildDiary();
diary.position.set(0, 2.2, 6);
scene.add(diary);

// Nubes simples
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 1 });
const clouds: THREE.Group[] = [];
for (let i = 0; i < 5; i++) {
  const c = new THREE.Group();
  for (let j = 0; j < 4; j++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1.2 + Math.random(), 12, 10), cloudMat);
    puff.position.set(j * 1.4, Math.random() * 0.5, Math.random());
    c.add(puff);
  }
  c.position.set(-30 + i * 14, 18 + Math.random() * 5, -25 - Math.random() * 10);
  clouds.push(c);
  scene.add(c);
}

// ---- Ajuste al tamaño de pantalla (celular, tablet o computador) ----
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Alejar la cámara lo justo para que el castillo completo (ancho 16, alto 18) quepa en cualquier pantalla
  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const dist = Math.max(9.5 / Math.tan(vfov / 2), 9 / Math.tan(hfov / 2)) + 4;
  camera.position.set(0, 6, dist);
  camera.lookAt(0, 7.5, 0);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---- Bucle de animación ----
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  diary.rotation.y = Math.sin(t * 0.8) * 0.5;
  diary.position.y = 2.2 + Math.sin(t * 1.6) * 0.15;
  (diary.getObjectByName('glow') as THREE.PointLight).intensity = 5 + Math.sin(t * 3) * 2;
  flag.rotation.y = Math.sin(t * 4) * 0.25;
  for (const c of clouds) {
    c.position.x += 0.01;
    if (c.position.x > 40) c.position.x = -40;
  }
  renderer.render(scene, camera);
});
