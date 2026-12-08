import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { grassField } from './world/grass';
import { HIGH_QUALITY, setBlink } from './characters/parts';
import { buildCastle } from './world/castle';
import { bush, flowers, tree } from './world/nature';
import { cobbleTexture, grassTexture } from './world/textures';
import { buildAvatar, DEFAULT_AVATAR, HAIR_STYLES, SKIN_TONES, HAIR_COLORS, type AvatarOptions, type AvatarRig } from './characters/avatar';
import { buildPuppy, BREEDS, DEFAULT_PUPPY, type Breed, type PuppyOptions, type PuppyRig } from './characters/puppy';

// ---------- Motor ----------
const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; // conserva mejor los colores cálidos
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcde8f6, 30, 80);
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 300);

// Cielo con degradado (celeste arriba, claro en el horizonte)
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(150, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x5fb4ea) }, bottom: { value: new THREE.Color(0xe6f4fb) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = smoothstep(-0.05, 0.6, vP.y); gl_FragColor = vec4(mix(bottom, top, h), 1.0); }',
  }),
);
scene.add(sky);

// Iluminación ambiental realista: el cielo y el pasto se reflejan en los materiales
{
  const envScene = new THREE.Scene();
  envScene.add(sky.clone());
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(100, 32), new THREE.MeshBasicMaterial({ color: 0xb8b08e }));
  envGround.rotation.x = -Math.PI / 2;
  envGround.position.y = -2;
  envScene.add(envGround);
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(8, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0d0).multiplyScalar(8) }));
  sunDisc.position.set(60, 90, 70);
  envScene.add(sunDisc);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.55;
}

// Luces cálidas de "película"
scene.add(new THREE.HemisphereLight(0xeef6ff, 0xc9b48f, 0.9));
const sun = new THREE.DirectionalLight(0xffe6c4, 2.6);
sun.position.set(6, 10, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(HIGH_QUALITY ? 4096 : 2048, HIGH_QUALITY ? 4096 : 2048);
sun.shadow.radius = 4;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
scene.add(sun);
const rim = new THREE.DirectionalLight(0xbfe0ff, 1.2); // luz de contorno por detrás
rim.position.set(-5, 4, -6);
scene.add(rim);

// ---------- Escenario: patio del castillo ----------
const grass = grassTexture();
grass.repeat.set(30, 30);
const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 64), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const cobble = cobbleTexture();
cobble.repeat.set(3, 6);
const path = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 16), new THREE.MeshStandardMaterial({ map: cobble, roughness: 0.95 }));
path.rotation.x = -Math.PI / 2;
path.position.set(0, 0.01, -7);
path.receiveShadow = true;
scene.add(path);
const plaza = new THREE.Mesh(new THREE.CircleGeometry(3.2, 48), new THREE.MeshStandardMaterial({ map: cobble, roughness: 0.95 }));
plaza.rotation.x = -Math.PI / 2;
plaza.position.y = 0.012;
plaza.receiveShadow = true;
scene.add(plaza);

const castle = buildCastle();
castle.position.set(0, 0, -17);
castle.scale.setScalar(1.5);
scene.add(castle);
const flag = castle.getObjectByName('flag')!;

for (const [x, z, s] of [[-6, -5, 1.1], [6.5, -6, 1.2], [-9, -1, 1.3], [9, 0, 1], [-4.5, 4, 0.9], [5, 5, 1.1]]) {
  const t = tree(s);
  t.position.set(x, 0, z);
  t.rotation.y = Math.random() * 6;
  scene.add(t);
}
for (const [x, z] of [[-3.6, -2], [3.8, -1.5], [-2.8, 2.6], [3.2, 2.8]]) {
  const b = bush(0.9);
  b.position.set(x, 0, z);
  scene.add(b);
}
const avoidPath = (x: number, z: number) => Math.hypot(x, z) < 3.3 || (Math.abs(x) < 1.7 && z < 0 && z > -15);
scene.add(flowers(160, 14, avoidPath));
const grassBlades = grassField(HIGH_QUALITY ? 60000 : 20000, 16, avoidPath);
scene.add(grassBlades.mesh);

// Nubes
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 1 });
const clouds: THREE.Group[] = [];
for (let i = 0; i < 6; i++) {
  const c = new THREE.Group();
  for (let j = 0; j < 5; j++) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(1.3 + Math.random() * 0.9, 16, 12), cloudMat);
    p.position.set(j * 1.5, Math.sin(j) * 0.4, Math.random() * 0.6);
    c.add(p);
  }
  c.position.set(-45 + i * 17, 16 + Math.random() * 6, -40 - Math.random() * 15);
  clouds.push(c);
  scene.add(c);
}

// ---------- Personajes ----------
let avatarOpts: AvatarOptions = { ...DEFAULT_AVATAR };
let puppyOpts: PuppyOptions = { ...DEFAULT_PUPPY };
let avatar: AvatarRig;
let puppy: PuppyRig;

function rebuildAvatar() {
  if (avatar) scene.remove(avatar.root);
  avatar = buildAvatar(avatarOpts);
  avatar.root.position.set(-0.55, 0, 0);
  avatar.root.rotation.y = 0.25;
  shadows(avatar.root);
  scene.add(avatar.root);
}
function rebuildPuppy() {
  if (puppy) scene.remove(puppy.root);
  puppy = buildPuppy(puppyOpts);
  puppy.root.position.set(0.6, 0, 0.25);
  puppy.root.rotation.y = -0.35;
  shadows(puppy.root);
  scene.add(puppy.root);
}
function shadows(o: THREE.Object3D) {
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.castShadow = true; });
}
const t0 = performance.now();
rebuildAvatar();
console.log('avatar ms', Math.round(performance.now() - t0));
const t1 = performance.now();
rebuildPuppy();
console.log('puppy ms', Math.round(performance.now() - t1));

// Botones de muestra para ver la personalización
const breeds = Object.keys(BREEDS) as Breed[];
const buttons: [string, () => void][] = [
  ['Boy / Girl', () => {
    const girl = avatarOpts.gender === 'boy';
    avatarOpts = { ...avatarOpts, gender: girl ? 'girl' : 'boy', hairStyle: girl ? 'long' : 'messy', freckles: !girl, dimples: girl };
    rebuildAvatar();
  }],
  ['Hair', () => {
    avatarOpts.hairStyle = HAIR_STYLES[(HAIR_STYLES.indexOf(avatarOpts.hairStyle) + 1) % HAIR_STYLES.length];
    rebuildAvatar();
  }],
  ['Look', () => {
    avatarOpts.skin = SKIN_TONES[(SKIN_TONES.indexOf(avatarOpts.skin) + 1) % SKIN_TONES.length];
    avatarOpts.hairColor = HAIR_COLORS[(HAIR_COLORS.indexOf(avatarOpts.hairColor) + 2) % HAIR_COLORS.length];
    avatarOpts.glasses = !avatarOpts.glasses;
    rebuildAvatar();
  }],
  ['Dog breed', () => {
    puppyOpts = { ...puppyOpts, breed: breeds[(breeds.indexOf(puppyOpts.breed) + 1) % breeds.length], coat: 0 };
    rebuildPuppy();
  }],
  ['Dog color', () => {
    puppyOpts.coat = (puppyOpts.coat + 1) % BREEDS[puppyOpts.breed].coats.length;
    puppyOpts.eyes = puppyOpts.eyes === 'brown' ? 'blue' : puppyOpts.eyes === 'blue' ? 'two-color' : 'brown';
    rebuildPuppy();
  }],
];
const bar = document.querySelector('#demo')!;
for (const [label, fn] of buttons) {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', fn);
  bar.append(b);
}

// ---------- Efecto de brillo suave (bloom) ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// Sombras de contacto suaves (ambient occlusion): los objetos "se asientan" en el mundo
const ao = new GTAOPass(scene, camera, 512, 512);
ao.blendIntensity = 0.8;
ao.updateGtaoMaterial({ radius: 0.35, distanceFallOff: 1, thickness: 1 });
composer.addPass(ao);
// Fondo un poco desenfocado, como en una película
const dof = new BokehPass(scene, camera, { focus: 4.5, aperture: 0.0025, maxblur: 0.006 });
composer.addPass(dof);
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 0.95);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- Ajuste a la pantalla ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  (dof.uniforms as Record<string, { value: number }>).focus.value = camera.position.length();
  camera.aspect = w / h;
  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  // Que quepan los dos personajes (unos 2.6 de ancho y 2.2 de alto)
  const dist = Math.max(1.3 / Math.tan(vfov / 2), 1.45 / Math.tan(hfov / 2));
  camera.position.set(0.2, 1.35, dist + 0.3);
  camera.lookAt(0, h > w ? 1.0 : 0.95, 0);
  if (location.hash === '#face') { camera.position.set(-0.4, 1.4, 1.6); camera.lookAt(-0.5, 1.35, 0); }
  if (location.hash === '#dog') { camera.position.set(0.7, 0.75, 1.5); camera.lookAt(0.6, 0.55, 0.2); }
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- Animación ----------
const clock = new THREE.Clock();
let frames = 0, slowChecked = false;
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  // Si el aparato va lento, se apagan los efectos más pesados
  frames++;
  if (!slowChecked && t > 3) {
    slowChecked = true;
    if (frames / t < 28) {
      ao.enabled = false;
      dof.enabled = false;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
      resize();
    }
  }
  // Niño: respira, saluda y parpadea
  avatar.root.position.y = Math.sin(t * 2) * 0.008;
  avatar.head.rotation.z = Math.sin(t * 1.3) * 0.05;
  avatar.head.rotation.y = Math.sin(t * 0.7) * 0.12;
  avatar.armR.rotation.z = 2.6 + Math.sin(t * 6) * 0.25;
  avatar.armL.rotation.z = -0.12 - Math.sin(t * 2) * 0.03;
  const bt = t % 3.5;
  setBlink(avatar.head, bt < 0.16 ? Math.sin((bt / 0.16) * Math.PI) : 0);
  // Perrito: mueve la cola, ladea la cabeza y las orejas
  puppy.tail.rotation.y = Math.sin(t * 12) * 0.6;
  puppy.head.rotation.z = Math.sin(t * 0.9) * 0.18;
  puppy.head.rotation.x = Math.sin(t * 1.8) * 0.04;
  puppy.earL.rotation.x = Math.sin(t * 3) * 0.08;
  puppy.earR.rotation.x = Math.sin(t * 3 + 1) * 0.08;
  puppy.body.position.y = Math.abs(Math.sin(t * 2)) * 0.01;
  const pt = (t + 1.7) % 4;
  setBlink(puppy.head, pt < 0.16 ? Math.sin((pt / 0.16) * Math.PI) : 0);
  grassBlades.uniforms.time.value = t;
  // Ambiente
  flag.rotation.y = Math.sin(t * 4) * 0.25;
  for (const c of clouds) { c.position.x += 0.008; if (c.position.x > 60) c.position.x = -60; }
  composer.render();
});
