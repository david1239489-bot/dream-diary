import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CollisionWorld } from './collision';
import { fbm, mulberry32, clamp, distToSegment, lerp } from './util';
import {
  WORLD_BOUND, CAMP, POND, RUINS, NEST, PATHS, HOUSES, STALL, CAMPFIRE, APPLE_TREES,
} from './layout';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbrMaterial, pbrSet, worldUV } from './pbr';
import { QUALITY } from './quality';
import { leafAtlasTexture, awningTexture, webTexture, glowTexture } from './textures';
import * as Deco from './decor';

const SIZE = 200;           // lado del terreno en metros
const SEG = 160;            // divisiones del terreno
const STEP = SIZE / SEG;

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function distToPaths(x: number, z: number) {
  let d = Infinity;
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) {
    d = Math.min(d, distToSegment(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]));
  }
  return d;
}

/** Altura "ideal" del terreno en cualquier punto (antes de convertirlo en malla). */
function rawHeight(x: number, z: number) {
  let low = (fbm(x * 0.015 + 5, z * 0.015 - 3, 3) - 0.5) * 14;
  let high = (fbm(x * 0.07 + 31, z * 0.07 - 17, 3) - 0.5) * 3.2;
  const dCamp = Math.hypot(x - CAMP.x, z - CAMP.z);
  const campF = smoothstep(CAMP.r + 12, CAMP.r - 2, dCamp);
  low = lerp(low, 0.2, campF);
  high *= 1 - campF * 0.9;
  for (const c of [RUINS, NEST]) {
    const f = smoothstep(c.r + 8, c.r - 3, Math.hypot(x - c.x, z - c.z));
    high *= 1 - f * 0.8;
  }
  const dPond = Math.hypot(x - POND.x, z - POND.z);
  const pondF = smoothstep(POND.r + 10, POND.r, dPond);
  low = lerp(low, 0.4, pondF);
  high *= 1 - pondF * 0.7;
  const pathF = smoothstep(4, 1.2, distToPaths(x, z));
  high *= 1 - pathF * 0.8;
  let h = low + high;
  h -= 2.8 * smoothstep(POND.r, POND.r * 0.3, dPond);
  // Montañas en los bordes: muros naturales
  const e = Math.max(Math.abs(x), Math.abs(z));
  if (e > 76) h += Math.pow(e - 76, 1.5) * 0.75 * (0.7 + fbm(x * 0.05, z * 0.05) * 0.6);
  return h;
}

export const WATER_Y = -0.85;

export class World {
  readonly group = new THREE.Group();
  readonly collision = new CollisionWorld(WORLD_BOUND);
  private heights: Float32Array;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fireLight: THREE.PointLight;
  private skyMat: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private sunMesh: THREE.Mesh;
  private moonMesh: THREE.Mesh;
  private fireFlames: THREE.Mesh[] = [];
  private grassUniforms = { time: { value: 0 } };
  private fireflies: THREE.Points;
  private fireflyBase: Float32Array;
  private mushroomMat: THREE.MeshStandardMaterial;
  private water: THREE.Mesh;
  /** 0 = medianoche, 0.25 amanecer, 0.5 mediodía, 0.75 atardecer */
  timeOfDay = 0.32;
  readonly dayLength = 600; // segundos reales por día completo
  nightFactor = 0;
  private rng = mulberry32(1337);
  readonly mobile: boolean;
  /** Lugares donde caen manzanas (al pie de los manzanos) */
  readonly appleSpots: { x: number; z: number }[] = [];

  constructor(private scene: THREE.Scene, mobile: boolean) {
    this.mobile = mobile;
    scene.add(this.group);
    this.heights = new Float32Array((SEG + 1) * (SEG + 1));
    for (let j = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++) {
      this.heights[j * (SEG + 1) + i] = rawHeight(-SIZE / 2 + i * STEP, -SIZE / 2 + j * STEP);
    }

    // --- Luces ---
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4a3b22, 0.8);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    this.sun.castShadow = true;
    const sm = QUALITY === 'baja' ? 1024 : 4096;
    this.sun.shadow.radius = QUALITY === 'baja' ? 1 : 2.5;
    this.sun.shadow.mapSize.set(sm, sm);
    const sc = this.sun.shadow.camera;
    sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 200;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);

    // --- Cielo ---
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 0.9, 0.7) },
        time: { value: 0 }, night: { value: 0 },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform float time; uniform float night; varying vec3 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += n(p) * a; p *= 2.03; a *= 0.5; } return s; }
        void main(){
          float y = vP.y;
          float t = clamp(y * 1.6 + 0.15, 0.0, 1.0);
          vec3 col = mix(bottom, top, pow(t, 0.8));
          float sd = max(dot(normalize(vP), normalize(sunDir)), 0.0);
          col += sunCol * (pow(sd, 8.0) * 0.35 + pow(sd, 64.0) * 0.6) * (1.0 - night * 0.8);
          // nubes que se mueven despacio
          if (y > 0.02) {
            vec2 uv = vP.xz / (y + 0.25) * 1.3 + vec2(time * 0.012, time * 0.004);
            float c = smoothstep(0.56, 0.82, fbm(uv));
            vec3 cloudCol = mix(vec3(1.0, 0.98, 0.96), sunCol, 0.2) * (1.0 - night * 0.82) + vec3(0.02, 0.03, 0.06) * night;
            float lit = 0.75 + 0.25 * fbm(uv * 1.7 + 3.0);
            col = mix(col, cloudCol * lit, c * smoothstep(0.02, 0.25, y) * 0.7 * (1.0 - night * 0.6));
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 24, 12), this.skyMat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.group.add(sky);
    this.sky = sky;
    const starPos: number[] = [];
    for (let i = 0; i < 900; i++) {
      const v = new THREE.Vector3(this.rng() * 2 - 1, this.rng() * 0.9 + 0.1, this.rng() * 2 - 1).normalize().multiplyScalar(420);
      starPos.push(v.x, v.y, v.z);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    sky.add(this.stars);
    this.sunMesh = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 8), new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false }));
    this.moonMesh = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 8), new THREE.MeshBasicMaterial({ color: 0xdfe6ff, fog: false }));
    sky.add(this.sunMesh, this.moonMesh);

    scene.fog = new THREE.Fog(0xa8c8e0, 70, 330);

    this.buildTerrain();
    this.water = this.buildPond();
    this.buildCamp();
    this.fireLight = this.buildCampfire();
    this.buildVillageProps();
    this.buildRuins();
    this.buildNest();
    this.buildTrees();
    this.buildRocks();
    this.buildGrass();
    this.mushroomMat = this.buildMushrooms();
    this.deco = new Deco.Decorations(this, this.group, this.rng);
    const ff = this.buildFireflies();
    this.fireflies = ff.points; this.fireflyBase = ff.base;
  }
  private sky: THREE.Mesh;
  deco!: Deco.Decorations;

  /** Altura exacta del suelo (coincide con la malla del terreno). */
  heightAt(x: number, z: number) {
    const gx = clamp((x + SIZE / 2) / STEP, 0, SEG - 0.0001);
    const gz = clamp((z + SIZE / 2) / STEP, 0, SEG - 0.0001);
    const i = Math.floor(gx), j = Math.floor(gz);
    const fx = gx - i, fz = gz - j;
    const W = SEG + 1;
    const h00 = this.heights[j * W + i], h10 = this.heights[j * W + i + 1];
    const h01 = this.heights[(j + 1) * W + i], h11 = this.heights[(j + 1) * W + i + 1];
    if (fx + fz <= 1) return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  /** Altura del suelo o del agua (lo que esté más alto). */
  groundAt(x: number, z: number) { return this.heightAt(x, z); }

  isInWater(x: number, z: number) {
    return Math.hypot(x - POND.x, z - POND.z) < POND.r + 3 && this.heightAt(x, z) < WATER_Y - 0.15;
  }

  // Copas de árboles: para que la cámara no se meta dentro
  private canopyGrid = new Map<string, { x: number; z: number; y0: number; y1: number; r: number }[]>();
  private addCanopy(x: number, z: number, y0: number, y1: number, r: number) {
    for (let cx = Math.floor((x - r) / 8); cx <= Math.floor((x + r) / 8); cx++)
      for (let cz = Math.floor((z - r) / 8); cz <= Math.floor((z + r) / 8); cz++) {
        const k = cx + ',' + cz;
        let a = this.canopyGrid.get(k);
        if (!a) { a = []; this.canopyGrid.set(k, a); }
        a.push({ x, z, y0, y1, r });
      }
  }
  /** ¿Este punto está dentro de una copa, un tronco o bajo el suelo? */
  occludes(x: number, y: number, z: number) {
    if (y < this.heightAt(x, z) + 0.25) return true;
    const a = this.canopyGrid.get(Math.floor(x / 8) + ',' + Math.floor(z / 8));
    if (a) for (const c of a) {
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < 0.6 && y < c.y1) return true;
      if (y > c.y0 && y < c.y1 && d < c.r * 0.75) return true;
    }
    return false;
  }

  private buildTerrain() {
    const W = SEG + 1;
    const pos = new Float32Array(W * W * 3);
    const col = new Float32Array(W * W * 3);   // tinte suave (variación de color)
    const spl = new Float32Array(W * W * 3);   // mezcla: hierba, tierra, roca
    const c = new THREE.Color();
    const white = new THREE.Color(1, 1, 1), forest = new THREE.Color(0.62, 0.7, 0.55), dry = new THREE.Color(1.12, 1.04, 0.82);
    const nestC = new THREE.Color(0.45, 0.42, 0.36), sand = new THREE.Color(1.35, 1.25, 1.05), moss = new THREE.Color(0.8, 0.95, 0.75);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const x = -SIZE / 2 + i * STEP, z = -SIZE / 2 + j * STEP, h = this.heights[k];
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      const n = fbm(x * 0.08, z * 0.08, 2);
      c.copy(white).lerp(dry, smoothstep(0.55, 0.8, fbm(x * 0.03 + 7, z * 0.03, 2)) * 0.6);
      c.multiplyScalar(0.88 + n * 0.24);
      const dCamp = Math.hypot(x - CAMP.x, z - CAMP.z);
      c.lerp(forest, smoothstep(25, 60, dCamp) * 0.6);
      const nest = smoothstep(NEST.r + 6, NEST.r - 4, Math.hypot(x - NEST.x, z - NEST.z));
      c.lerp(nestC, nest * 0.7);
      const ruins = smoothstep(RUINS.r + 3, RUINS.r - 4, Math.hypot(x - RUINS.x, z - RUINS.z));
      c.lerp(moss, ruins * 0.5);
      const dPond = Math.hypot(x - POND.x, z - POND.z);
      const sandF = smoothstep(POND.r + 2.5, POND.r - 1, dPond);
      c.lerp(sand, sandF);
      const path = smoothstep(2.4, 1.0, distToPaths(x, z) + (n - 0.5) * 1.4);
      let dirtW = Math.max(path * 0.95, sandF, nest * 0.8, smoothstep(CAMP.r - 3, CAMP.r - 10, dCamp) * 0.45 * (0.6 + n * 0.8));
      dirtW = Math.min(1, dirtW + smoothstep(0.6, 0.85, fbm(x * 0.05 - 3, z * 0.05 + 9, 2)) * 0.3);
      const e = Math.max(Math.abs(x), Math.abs(z));
      const rockW = smoothstep(76, 84, e);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      spl[k * 3] = 1; spl[k * 3 + 1] = dirtW; spl[k * 3 + 2] = rockW;
    }
    const idx: number[] = [];
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
      const a = j * W + i, b = a + 1, d = a + W, e = d + 1;
      // triángulos (i,j),(i,j+1),(i+1,j)  y (i+1,j),(i,j+1),(i+1,j+1)
      idx.push(a, d, b, b, d, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // pendientes fuertes = roca; normalizamos la mezcla
    const nrm = geo.attributes.normal;
    const uv = new Float32Array(W * W * 2);
    for (let k = 0; k < W * W; k++) {
      const ny = nrm.getY(k);
      const rockW = Math.max(spl[k * 3 + 2], smoothstep(0.86, 0.7, ny) * 0.9);
      const dirtW = spl[k * 3 + 1] * (1 - rockW);
      const grassW = Math.max(0, 1 - dirtW - rockW);
      const s = grassW + dirtW + rockW;
      spl[k * 3] = grassW / s; spl[k * 3 + 1] = dirtW / s; spl[k * 3 + 2] = rockW / s;
      if (rockW > 0.3) { col[k * 3] = col[k * 3 + 1] = col[k * 3 + 2] = 0.9 + (col[k * 3] - 0.9) * 0.3; }
      uv[k * 2] = pos[k * 3]; uv[k * 2 + 1] = pos[k * 3 + 2]; // en metros
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('splat', new THREE.BufferAttribute(spl, 3));
    const g = pbrSet('grass'), d = pbrSet('dirt'), r = pbrSet('rock');
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 1, map: g.map, normalMap: g.normalMap, roughnessMap: g.roughnessMap,
      normalScale: new THREE.Vector2(1, 1),
    });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.dirtMap = { value: d.map }; sh.uniforms.dirtN = { value: d.normalMap }; sh.uniforms.dirtR = { value: d.roughnessMap };
      sh.uniforms.rockMap = { value: r.map }; sh.uniforms.rockN = { value: r.normalMap }; sh.uniforms.rockR = { value: r.roughnessMap };
      sh.uniforms.scales = { value: new THREE.Vector3(1 / g.meters, 1 / d.meters, 1 / r.meters) };
      sh.vertexShader = 'attribute vec3 splat; varying vec3 vSplat; varying vec2 vMeters;\n' + sh.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\n vSplat = splat; vMeters = uv;');
      sh.fragmentShader = `uniform sampler2D dirtMap, dirtN, dirtR, rockMap, rockN, rockR; uniform vec3 scales;
        varying vec3 vSplat; varying vec2 vMeters; vec3 tW;
        ` + sh.fragmentShader
        .replace('#include <map_fragment>', `
          vec2 uvG = vMeters * scales.x, uvD = vMeters * scales.y, uvR = vMeters * scales.z;
          // alturas de cada material para mezclar de forma natural (la tierra asoma entre la hierba)
          float hG = texture2D(roughnessMap, uvG).r, hD = texture2D(dirtR, uvD).r, hR = texture2D(rockR, uvR).r;
          vec3 hw = vSplat + vec3(hG, hD, hR) * 0.6;
          float hm = max(hw.x, max(hw.y, hw.z)) - 0.22;
          tW = max(hw - hm, 0.0) * step(0.001, vSplat); tW /= (tW.x + tW.y + tW.z + 1e-4);
          // dos escalas para que no se note la repetición
          vec3 cG = mix(texture2D(map, uvG).rgb, texture2D(map, uvG * 0.23 + 0.31).rgb, 0.35);
          vec3 cD = mix(texture2D(dirtMap, uvD).rgb, texture2D(dirtMap, uvD * 0.27 + 0.17).rgb, 0.3);
          vec3 cR = texture2D(rockMap, uvR).rgb;
          diffuseColor.rgb *= cG * tW.x + cD * tW.y + cR * tW.z;`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = roughness * (texture2D(roughnessMap, uvG).g * tW.x + texture2D(dirtR, uvD).g * tW.y + texture2D(rockR, uvR).g * tW.z);`)
        .replace('texture2D( normalMap, vNormalMapUv ).xyz', '(texture2D(normalMap, uvG).xyz * tW.x + texture2D(dirtN, uvD).xyz * tW.y + texture2D(rockN, uvR).xyz * tW.z)');
    };
    mat.customProgramCacheKey = () => 'terrain-splat';
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildPond() {
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(POND.r + 3, 40),
      new THREE.MeshStandardMaterial({ color: 0x2c6c8c, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.82 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(POND.x, WATER_Y, POND.z);
    water.receiveShadow = true;
    this.group.add(water);
    // La parte honda no se puede cruzar
    this.collision.addCircle(POND.x, POND.z, POND.r * 0.62);
    // Nenúfares
    const padGeo = new THREE.CircleGeometry(0.45, 10, 0.3, Math.PI * 1.85);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x3f8a3a, roughness: 0.6 });
    for (let i = 0; i < 9; i++) {
      const a = this.rng() * Math.PI * 2, d = 2 + this.rng() * (POND.r - 3);
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.rotation.x = -Math.PI / 2; pad.rotation.z = this.rng() * 6;
      pad.position.set(POND.x + Math.cos(a) * d, WATER_Y + 0.02, POND.z + Math.sin(a) * d);
      this.group.add(pad);
    }
    // Juncos
    const reedGeo = new THREE.CylinderGeometry(0.02, 0.03, 1.4, 4);
    reedGeo.translate(0, 0.7, 0);
    const reeds = new THREE.InstancedMesh(reedGeo, new THREE.MeshStandardMaterial({ color: 0x5d7a35 }), 120);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 120; i++) {
      const a = this.rng() * Math.PI * 2, d = POND.r - 0.5 + this.rng() * 2.5;
      const x = POND.x + Math.cos(a) * d, z = POND.z + Math.sin(a) * d;
      m.makeRotationZ((this.rng() - 0.5) * 0.3).setPosition(x, this.heightAt(x, z) - 0.1, z);
      reeds.setMatrixAt(i, m);
    }
    this.group.add(reeds);
    return water;
  }

  private place(obj: THREE.Object3D, x: number, z: number, rot = 0, sink = 0) {
    obj.position.set(x, this.heightAt(x, z) - sink, z);
    obj.rotation.y = rot;
    this.group.add(obj);
    return obj;
  }

  private shadowAll(o: THREE.Object3D) {
    o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  }

  private buildCamp() {
    const wallMat = pbrMaterial('plaster');
    const thatchMat = pbrMaterial('thatch', { side: THREE.DoubleSide }, 1.2);
    const shingleMat = pbrMaterial('shingle', { side: THREE.DoubleSide });
    const woodMat = pbrMaterial('wood');
    const beamMat = pbrMaterial('beam');
    const stoneMat = pbrMaterial('cobble', {}, 1.2);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x1d1a14, emissive: 0xffa040, emissiveIntensity: 0, roughness: 0.2, metalness: 0.1 });
    this.windowMat = winMat;
    this.campMats = { wood: woodMat, beam: beamMat, stone: stoneMat };

    for (const h of HOUSES) {
      const thatch = HOUSES.indexOf(h) !== 1;
      const built = Deco.buildHouse(h.w, h.d, { wall: wallMat, roof: thatch ? thatchMat : shingleMat, stone: stoneMat, win: winMat, beam: beamMat, wood: woodMat, thatch });
      const house = built.group;
      this.place(house, h.x, h.z, h.rot, 0.2);
      house.updateMatrixWorld(true);
      this.chimneys.push(house.localToWorld(built.chimneyTop.clone()));
      this.lanterns.push(house.localToWorld(built.lantern.clone()));
      // colisión: caja aproximada (casas poco giradas)
      const cw = Math.abs(Math.cos(h.rot)) * h.w + Math.abs(Math.sin(h.rot)) * h.d;
      const cd = Math.abs(Math.sin(h.rot)) * h.w + Math.abs(Math.cos(h.rot)) * h.d;
      this.collision.addBox(h.x, h.z, cw * 0.92, cd * 0.92);
    }

    // Puesto del mercader
    const stall = new THREE.Group();
    const table = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.15, 1.2), woodMat);
    table.position.y = 1;
    const front = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 0.08), woodMat);
    front.position.set(0, 0.5, 0.56);
    stall.add(table, front);
    for (const [px, pz] of [[-1.5, -0.55], [1.5, -0.55], [-1.5, 0.55], [1.5, 0.55]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6), woodMat);
      post.position.set(px, 1.3, pz);
      stall.add(post);
    }
    const awn = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.06, 1.8), new THREE.MeshStandardMaterial({ map: awningTexture() }));
    awn.position.set(0, 2.6, 0.15); awn.rotation.x = 0.18;
    stall.add(awn);
    const goods: [number, number][] = [[0xc8302a, -1.1], [0xd8a040, -0.4], [0x7a3b20, 0.3], [0x9b4fd0, 1.0]];
    for (const [color, gx] of goods) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.4), woodMat);
      crate.position.set(gx, 1.15, 0);
      stall.add(crate);
      for (let i = 0; i < 4; i++) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshStandardMaterial({ color }));
        f.position.set(gx - 0.12 + (i % 2) * 0.24, 1.28, -0.08 + Math.floor(i / 2) * 0.16);
        stall.add(f);
      }
    }
    this.shadowAll(stall);
    this.place(stall, STALL.x, STALL.z, STALL.rot);
    this.collision.addBox(STALL.x, STALL.z, 2.6, 2.6);

    // Valla alrededor del campamento (con huecos en los caminos)
    const fenceGeo = new THREE.BoxGeometry(2.2, 0.12, 0.12);
    const postGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.2, 5);
    const fr = CAMP.r + 1;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const x = CAMP.x + Math.cos(a) * fr, z = CAMP.z + Math.sin(a) * fr;
      if (distToPaths(x, z) < 3) continue;
      const seg = new THREE.Group();
      const p = new THREE.Mesh(postGeo, woodMat); p.position.y = 0.55;
      const r1 = new THREE.Mesh(fenceGeo, woodMat); r1.position.set(1.1, 0.85, 0);
      const r2 = r1.clone(); r2.position.y = 0.45;
      seg.add(p, r1, r2);
      this.shadowAll(seg);
      this.place(seg, x, z, -a - Math.PI / 2 - Math.PI / 40);
      this.collision.addCircle(x, z, 0.35);
      const mx = CAMP.x + Math.cos(a + Math.PI / 40) * fr, mz = CAMP.z + Math.sin(a + Math.PI / 40) * fr;
      this.collision.addCircle(mx, mz, 0.4);
    }

    // Barriles y cajas
    const barrelGeo = new THREE.LatheGeometry([0, 1, 2, 3, 4, 5, 6].map((i) => new THREE.Vector2(0.36 + Math.sin(i / 6 * Math.PI) * 0.07, -0.475 + i * 0.158)), 16);
    const hoopGeo = new THREE.TorusGeometry(0.415, 0.022, 6, 20);
    const hoopMat = pbrMaterial('metal', { color: 0x4a4440, metalness: 0.85 });
    for (const [bx, bz] of [[-7.5, 6.8], [-6.7, 7.4], [13.8, 2.3], [6.5, 18.6]]) {
      const b = new THREE.Group();
      const staves = new THREE.Mesh(barrelGeo, woodMat); b.add(staves);
      for (const hy of [-0.33, 0.33]) {
        const hoop = new THREE.Mesh(hoopGeo, hoopMat); hoop.position.y = hy; hoop.rotation.x = Math.PI / 2; b.add(hoop);
      }
      this.shadowAll(b);
      this.place(b, bx, bz).position.y += 0.47;
      this.collision.addCircle(bx, bz, 0.45);
    }
    // Estandarte del campamento
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 5), woodMat);
    pole.position.y = 2.5;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.8), new THREE.MeshStandardMaterial({ color: 0x2a5a8a, side: THREE.DoubleSide }));
    flag.position.set(0.62, 3.9, 0);
    const banner = new THREE.Group(); banner.add(pole, flag);
    this.shadowAll(banner);
    this.place(banner, -3, -1);
    this.flag = flag;
    this.collision.addCircle(-3, -1, 0.2);
  }
  private windowMat!: THREE.MeshStandardMaterial;
  campMats!: { wood: THREE.Material; beam: THREE.Material; stone: THREE.Material };
  readonly chimneys: THREE.Vector3[] = [];
  readonly lanterns: THREE.Vector3[] = [];
  private flag!: THREE.Mesh;

  private buildCampfire() {
    const g = new THREE.Group();
    const stoneMat = pbrMaterial('rock', { color: 0xb0aaa0 }, 1.5);
    const fireStone = smoothRock(0.22, 2, 0.5, 5, 1, 0.8);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const s = new THREE.Mesh(fireStone, stoneMat);
      s.rotation.set(i, i * 2, 0); s.scale.set(1 + (i % 3) * 0.15, 0.8, 1);
      s.position.set(Math.cos(a) * 0.8, 0.1, Math.sin(a) * 0.8);
      g.add(s);
    }
    const logMat = pbrMaterial('bark', {}, 1.4);
    const charMat = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 1, emissive: 0xff3a00, emissiveIntensity: 0.25 });
    for (let i = 0; i < 4; i++) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.1, 10), i % 2 ? charMat : logMat);
      l.rotation.z = Math.PI / 2 - 0.45; l.rotation.y = (i / 4) * Math.PI * 2;
      l.position.y = 0.25;
      g.add(l);
    }
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    const flameMat2 = new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.32 - i * 0.08, 1 - i * 0.2, 7), i === 2 ? flameMat2 : flameMat);
      f.position.y = 0.55;
      g.add(f); this.fireFlames.push(f);
    }
    this.shadowAll(g);
    this.place(g, CAMPFIRE.x, CAMPFIRE.z);
    this.collision.addCircle(CAMPFIRE.x, CAMPFIRE.z, 1.0);
    const light = new THREE.PointLight(0xff9040, 20, 18, 1.6);
    light.position.set(CAMPFIRE.x, this.heightAt(CAMPFIRE.x, CAMPFIRE.z) + 1.4, CAMPFIRE.z);
    this.group.add(light);
    // Troncos para sentarse
    const seat = new THREE.CylinderGeometry(0.25, 0.27, 1.8, 14);
    seat.rotateZ(Math.PI / 2);
    for (const a of [0.6, 2.4, 4.3]) {
      const s = new THREE.Mesh(seat, logMat);
      s.castShadow = true;
      const x = CAMPFIRE.x + Math.cos(a) * 2.3, z = CAMPFIRE.z + Math.sin(a) * 2.3;
      this.place(s, x, z, -a + Math.PI / 2).position.y += 0.2;
    }
    return light;
  }

  /** Muros de piedra seca, leña apilada y faroles en poste, como en una aldea real. */
  private buildVillageProps() {
    const rockMat = pbrMaterial('rock', { color: 0xc8c2b6 }, 1.5);
    const stoneGeos = [0, 1, 2].map((i) => smoothRock(0.32, 1, 0.5, 3.2, i * 5 + 2, 1));
    const toWorld = (h: { x: number; z: number; rot: number }, lx: number, lz: number) => {
      const c = Math.cos(h.rot), s = Math.sin(h.rot);
      return { x: h.x + lx * c + lz * s, z: h.z - lx * s + lz * c };
    };
    const stones: THREE.Matrix4[][] = [[], [], []];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    let si = 0;
    const wall = (ax: number, az: number, bx: number, bz: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.floor(len / 0.5);
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        if (distToPaths(x, z) < 2.2 || Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 4) continue;
        const y0 = this.heightAt(x, z);
        for (let row = 0; row < 3; row++) {
          const j = (si++ * 0.618) % 1;
          e.set(j * 6, j * 9, j * 4); q.setFromEuler(e);
          const k = 0.8 + j * 0.5;
          sc.set(k * 1.2, k * (row === 2 ? 0.7 : 0.85), k);
          p.set(x + (j - 0.5) * 0.2, y0 + 0.18 + row * 0.36, z + ((j * 7) % 1 - 0.5) * 0.2);
          stones[si % 3].push(m.compose(p, q, sc).clone());
        }
        if (i % 2 === 0) this.collision.addCircle(x, z, 0.45);
      }
    };
    const logMat = pbrMaterial('bark', {}, 1.4);
    const endMat = new THREE.MeshStandardMaterial({ color: 0xa8865a, roughness: 0.9 });
    const logGeo = new THREE.CylinderGeometry(0.12, 0.12, 1.1, 9).rotateX(Math.PI / 2);
    for (const h of HOUSES) {
      const a = toWorld(h, -h.w / 2 - 1.5, -h.d / 2 - 3), b = toWorld(h, h.w / 2 + 1.5, -h.d / 2 - 3);
      const c = toWorld(h, h.w / 2 + 1.5, h.d / 2 + 0.5);
      wall(a.x, a.z, b.x, b.z); wall(b.x, b.z, c.x, c.z);
      // leña apilada junto a la casa
      const wp = toWorld(h, -h.w / 2 - 0.9, h.d / 2 - 0.9);
      const pile = new THREE.Group();
      for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
        const lg = new THREE.Mesh(logGeo, [logMat, endMat, endMat]);
        lg.position.set(0, 0.12 + row * 0.21, (i - (3 - row) / 2) * 0.25);
        lg.rotation.z = (i * 0.37) % 0.3;
        pile.add(lg);
      }
      pile.rotation.y = h.rot;
      this.shadowAll(pile);
      this.place(pile, wp.x, wp.z, h.rot);
      this.collision.addCircle(wp.x, wp.z, 0.6);
    }
    stones.forEach((list, i) => {
      const im = new THREE.InstancedMesh(stoneGeos[i], rockMat, list.length);
      list.forEach((mm, k) => im.setMatrixAt(k, mm));
      im.castShadow = im.receiveShadow = true;
      this.group.add(im);
    });
    // faroles en poste a la entrada de la aldea
    const { beam } = this.campMats;
    for (const [lx, lz] of [[3.5, -3], [-12.5, 19.5], [14, 13]] as [number, number][]) {
      const g = new THREE.Group();
      const post = new THREE.Mesh(worldUV(new THREE.BoxGeometry(0.16, 3.2, 0.16), 1.5), beam); post.position.y = 1.6;
      const arm = new THREE.Mesh(worldUV(new THREE.BoxGeometry(0.7, 0.1, 0.1), 1.5), beam); arm.position.set(0.3, 3.05, 0);
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.34, 6), new THREE.MeshStandardMaterial({ color: 0x1c1c1c, metalness: 0.7, roughness: 0.5 }));
      cage.position.set(0.58, 2.8, 0);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), Deco.lanternFlameMat); flame.position.copy(cage.position);
      g.add(post, arm, cage, flame);
      this.shadowAll(g); flame.castShadow = false;
      this.place(g, lx, lz);
      this.collision.addCircle(lx, lz, 0.25);
      this.lanterns.push(new THREE.Vector3(lx + 0.58, this.heightAt(lx, lz) + 2.6, lz));
    }
  }

  private buildRuins() {
    const mat = pbrMaterial('cobble', {}, 1.2);
    const pillarGeo = new THREE.CylinderGeometry(0.55, 0.65, 1, 10);
    const pillars: [number, number, number][] = [
      [-6, -4, 4.5], [-2, -6, 2.1], [2, -6, 5], [6, -4, 1.4], [-6, 4, 3.2], [6, 4, 4.6], [-2, 6, 0.9], [2, 6, 2.8],
    ];
    for (const [px, pz, h] of pillars) {
      const p = new THREE.Mesh(pillarGeo, mat);
      p.scale.y = h; p.castShadow = true; p.receiveShadow = true;
      const x = RUINS.x + px, z = RUINS.z + pz;
      this.place(p, x, z, this.rng() * 3).position.y += h / 2 - 0.2;
      this.collision.addCircle(x, z, 0.7);
    }
    // Arco
    const arch = new THREE.Group();
    const a1 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4, 0.9), mat); a1.position.set(-1.6, 2, 0);
    const a2 = a1.clone(); a2.position.x = 1.6;
    const top = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.8, 1), mat); top.position.y = 4.3;
    arch.add(a1, a2, top);
    this.shadowAll(arch);
    this.place(arch, RUINS.x + 1, RUINS.z + 10, 0.1);
    this.collision.addCircle(RUINS.x + 1 - 1.6, RUINS.z + 10, 0.65);
    this.collision.addCircle(RUINS.x + 1 + 1.6, RUINS.z + 10, 0.65);
    // Bloques caídos
    for (let i = 0; i < 10; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1 + this.rng(), 0.6 + this.rng() * 0.5, 0.8 + this.rng()), mat);
      b.castShadow = true; b.receiveShadow = true;
      const a = this.rng() * Math.PI * 2, d = 3 + this.rng() * 7;
      const x = RUINS.x + Math.cos(a) * d, z = RUINS.z + Math.sin(a) * d;
      this.place(b, x, z, this.rng() * 3).rotation.z = (this.rng() - 0.5) * 0.4;
      b.position.y += 0.2;
      this.collision.addCircle(x, z, 0.7);
    }
    // Muro bajo
    const wall = new THREE.Mesh(new THREE.BoxGeometry(9, 1.6, 0.8), mat);
    wall.castShadow = true; wall.receiveShadow = true;
    this.place(wall, RUINS.x - 4, RUINS.z - 9, 0).position.y += 0.6;
    this.collision.addBox(RUINS.x - 4, RUINS.z - 9, 9, 0.8);
  }

  private buildNest() {
    const webMat = new THREE.MeshBasicMaterial({ map: webTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.75 });
    for (let i = 0; i < 12; i++) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(3 + this.rng() * 3, 3 + this.rng() * 3), webMat);
      const a = this.rng() * Math.PI * 2, d = 3 + this.rng() * (NEST.r + 2);
      const x = NEST.x + Math.cos(a) * d, z = NEST.z + Math.sin(a) * d;
      this.place(w, x, z, this.rng() * Math.PI).position.y += 1.2 + this.rng() * 2;
      w.rotation.x = (this.rng() - 0.5) * 0.6;
    }
    // Sacos de huevos
    const eggMat = new THREE.MeshStandardMaterial({ color: 0xe8e3cf, roughness: 0.7 });
    for (let i = 0; i < 14; i++) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.3 + this.rng() * 0.3, 10, 8), eggMat);
      e.scale.y = 1.3; e.castShadow = true;
      const a = this.rng() * Math.PI * 2, d = this.rng() * NEST.r;
      this.place(e, NEST.x + Math.cos(a) * d, NEST.z + Math.sin(a) * d).position.y += 0.25;
    }
    // Huesos (decoración, sin gore)
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xd9d2bd });
    for (let i = 0; i < 8; i++) {
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.5, 2, 6), boneMat);
      const a = this.rng() * Math.PI * 2, d = this.rng() * NEST.r;
      this.place(b, NEST.x + Math.cos(a) * d, NEST.z + Math.sin(a) * d, this.rng() * 6).rotation.z = Math.PI / 2;
      b.position.y += 0.06;
    }
  }

  private treeAllowed(x: number, z: number) {
    if (Math.max(Math.abs(x), Math.abs(z)) > 86) return false;
    if (Math.hypot(x - CAMP.x, z - CAMP.z) < CAMP.r + 4) return false;
    if (distToPaths(x, z) < 4) return false;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 3) return false;
    if (Math.hypot(x - RUINS.x, z - RUINS.z) < RUINS.r) return false;
    if (Math.hypot(x - NEST.x, z - NEST.z) < NEST.r - 3) return false;
    return true;
  }

  private buildTrees() {
    const rng = this.rng;
    const barkMat = pbrMaterial('bark', {}, 1.4);
    const birchMat = new THREE.MeshStandardMaterial({ color: 0xbdb8ac, roughness: 0.85, normalMap: pbrSet('bark').normalMap, normalScale: new THREE.Vector2(0.6, 0.6) });
    // Follaje que se mece con el viento (más arriba = más movimiento)
    const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const wind = (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.time = this.grassUniforms.time;
      shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wpT = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
        float hT = max(position.y - 2.0, 0.0);
        float swT = (sin(time * 0.9 + wpT.x * 0.13 + wpT.z * 0.11) * 0.6 + sin(time * 2.3 + wpT.z * 0.4) * 0.2) * 0.022 * hT;
        transformed.x += swT; transformed.z += swT * 0.6;`);
    };
    leafMat.onBeforeCompile = wind;
    const cardMat = (kind: 'broad' | 'needle' | 'birch') => {
      const m = new THREE.MeshStandardMaterial({ map: leafAtlasTexture(kind), alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.75 });
      m.onBeforeCompile = wind;
      m.customProgramCacheKey = () => 'leafcard';
      return m;
    };
    const broadMat = cardMat('broad'), needleMat = cardMat('needle'), birchCardMat = cardMat('birch');
    const dk = new THREE.Color(0x0e180a), lt = new THREE.Color(0x4a6a2c);

    // Pino: 5 pisos de ramas irregulares
    const pineParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const r = 2.3 - i * 0.42, hh = 2.0 - i * 0.18;
      let g: THREE.BufferGeometry = new THREE.ConeGeometry(r, hh, 10, 2);
      g = Deco.jiggle(g, 0.22, 1.6, i * 7);
      g.translate(0, 2.4 + i * 1.05, 0);
      pineParts.push(g);
    }
    const pineLeaves = Deco.gradientColors(mergeGeometries(pineParts)!, dk, new THREE.Color(0x2e4a26), 1.5, 7.5);
    const pineTrunk = new THREE.CylinderGeometry(0.16, 0.34, 3.4, 7); pineTrunk.translate(0, 1.7, 0);

    // Roble: tronco con ramas + muchas nubes de hojas
    const oakParts: THREE.BufferGeometry[] = [];
    const blobs: [number, number, number, number][] = [
      [0, 4.7, 0, 1.9], [1.4, 4.2, 0.5, 1.4], [-1.3, 4.3, -0.4, 1.5], [0.3, 5.8, -0.4, 1.45], [-0.4, 4.4, 1.3, 1.3],
      [0.8, 3.7, -1.2, 1.2], [-0.9, 5.4, 0.6, 1.2], [1.1, 5.3, 1.0, 1.0],
    ];
    blobs.forEach(([x, y, z, r], i) => {
      const g = Deco.jiggle(new THREE.IcosahedronGeometry(r, 2), 0.35, 1.8, i * 5);
      g.translate(x, y, z); oakParts.push(g);
    });
    const oakLeaves = Deco.gradientColors(mergeGeometries(oakParts)!, dk, lt, 2.6, 7.2);
    const oakT = [new THREE.CylinderGeometry(0.26, 0.5, 4.2, 8).translate(0, 2.1, 0)];
    const branch = (rx: number, rz: number, len: number) => {
      const b = new THREE.CylinderGeometry(0.08, 0.16, len, 6);
      b.translate(0, len / 2, 0); b.rotateZ(rz); b.rotateX(rx); b.translate(0, 2.8, 0);
      return b;
    };
    oakT.push(branch(0, 0.9, 1.8), branch(0.8, -0.6, 1.6), branch(-0.9, 0.3, 1.5));
    // raíces
    for (let i = 0; i < 4; i++) { const rt = new THREE.ConeGeometry(0.2, 0.9, 5); rt.rotateZ(Math.PI / 2.6); rt.rotateY(i * Math.PI / 2 + 0.4); rt.translate(Math.cos(i * Math.PI / 2 + 0.4) * 0.35, 0.15, -Math.sin(i * Math.PI / 2 + 0.4) * 0.35); oakT.push(rt); }
    const oakTrunk = mergeGeometries(oakT.map((g) => g.index ? g.toNonIndexed() : g))!;

    // Abedul: tronco blanco y copa alta y clara
    const birchParts: THREE.BufferGeometry[] = [];
    [[0, 5.2, 0, 1.3], [0.5, 4.3, 0.3, 1.0], [-0.4, 4.5, -0.3, 1.05], [0.1, 6.2, 0.1, 0.95]].forEach(([x, y, z, r], i) => {
      const g = Deco.jiggle(new THREE.IcosahedronGeometry(r, 2), 0.3, 2.2, i * 11 + 3);
      g.scale(1, 1.35, 1); g.translate(x, y, z); birchParts.push(g);
    });
    const birchLeaves = Deco.gradientColors(mergeGeometries(birchParts)!, new THREE.Color(0x1e2e10), new THREE.Color(0x5a6a2a), 3, 7.5);
    const birchTrunk = new THREE.CylinderGeometry(0.13, 0.2, 5.4, 7); birchTrunk.translate(0, 2.7, 0);

    const N = this.mobile ? 400 : 620;
    const cardK = this.mobile ? 0.5 : 1;
    const pineCards = leafCards(pineLeaves, Math.round(90 * cardK), 1.25, true, 1, new THREE.Color(0x3a5030), new THREE.Color(0xb0c890));
    const oakCards = leafCards(oakLeaves, Math.round(150 * cardK), 1.3, false, 2, new THREE.Color(0x3a4a26), new THREE.Color(0xdce8b0));
    const birchCards = leafCards(birchLeaves, Math.round(110 * cardK), 1.0, false, 3, new THREE.Color(0x4a5a28), new THREE.Color(0xf0f0b8));
    // el volumen interior queda un poco más pequeño y oscuro: hace de sombra entre las hojas
    for (const g of [pineLeaves, oakLeaves, birchLeaves]) shrinkToAxis(g, 0.86);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material) => new THREE.InstancedMesh(g, m, N);
    const pineC = mk(pineCards, needleMat), oakC = mk(oakCards, broadMat), birC = mk(birchCards, birchCardMat);
    const pineT = mk(pineTrunk, barkMat), pineL = mk(pineLeaves, leafMat);
    const oakTr = mk(oakTrunk, barkMat), oakL = mk(oakLeaves, leafMat);
    const birT = mk(birchTrunk, birchMat), birL = mk(birchLeaves, leafMat);
    const cnt = { pine: 0, oak: 0, birch: 0 };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    const addTree = (x: number, z: number, kind: 'pine' | 'oak' | 'apple' | 'birch', scale: number) => {
      p.set(x, this.heightAt(x, z) - 0.15, z);
      q.setFromAxisAngle(up, rng() * Math.PI * 2);
      s.set(scale, scale * (0.85 + rng() * 0.3), scale);
      m.compose(p, q, s);
      const enchanted = fbm(x * 0.03 + 50, z * 0.03, 2) > 0.62 && z < -20;
      if (kind === 'pine') {
        if (cnt.pine >= N) return;
        pineT.setMatrixAt(cnt.pine, m); pineL.setMatrixAt(cnt.pine, m); pineC.setMatrixAt(cnt.pine, m); pineC.setColorAt(cnt.pine, col);
        col.setHSL(0.27 + rng() * 0.08, 0.35 + rng() * 0.2, 0.75 + rng() * 0.35);
        if (enchanted) col.setHSL(0.5 + rng() * 0.08, 0.45, 0.85);
        pineL.setColorAt(cnt.pine++, col);
      } else if (kind === 'birch') {
        if (cnt.birch >= N) return;
        birT.setMatrixAt(cnt.birch, m); birL.setMatrixAt(cnt.birch, m); birC.setMatrixAt(cnt.birch, m);
        col.setHSL(0.15 + rng() * 0.08, 0.4, 0.85 + rng() * 0.2);
        birC.setColorAt(cnt.birch, col); birL.setColorAt(cnt.birch++, col);
      } else {
        if (cnt.oak >= N) return;
        oakTr.setMatrixAt(cnt.oak, m); oakL.setMatrixAt(cnt.oak, m); oakC.setMatrixAt(cnt.oak, m);
        col.setHSL(0.24 + rng() * 0.08, 0.35 + rng() * 0.25, 0.8 + rng() * 0.3);
        if (enchanted) col.setHSL(0.78 + rng() * 0.1, 0.5, 0.95);
        if (kind === 'apple') col.setHSL(0.27, 0.55, 0.95);
        oakC.setColorAt(cnt.oak, col); oakL.setColorAt(cnt.oak++, col);
      }
      this.collision.addCircle(x, z, (kind === 'birch' ? 0.3 : 0.45) * scale);
      const gy = p.y;
      if (kind === 'pine') this.addCanopy(x, z, gy + 1.6 * scale, gy + 7 * scale, 1.9 * scale);
      else this.addCanopy(x, z, gy + 2.6 * scale, gy + 7.5 * scale, 2.3 * scale);
    };
    for (const t of APPLE_TREES) {
      addTree(t.x, t.z, 'apple', 1);
      this.appleSpots.push(t);
      // manzanas en la copa
      const appleMat = new THREE.MeshStandardMaterial({ color: 0xd8282a, roughness: 0.35 });
      for (let i = 0; i < 14; i++) {
        const a = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), appleMat);
        const ang = rng() * Math.PI * 2, r = 1.6 + rng() * 0.9;
        a.position.set(t.x + Math.cos(ang) * r, this.heightAt(t.x, t.z) + 3.4 + rng() * 2, t.z + Math.sin(ang) * r);
        this.group.add(a);
      }
    }
    let tries = 0;
    while (tries++ < 7000 && cnt.pine + cnt.oak + cnt.birch < N * 1.6) {
      const x = (rng() * 2 - 1) * 90, z = (rng() * 2 - 1) * 90;
      if (!this.treeAllowed(x, z)) continue;
      const dCamp = Math.hypot(x - CAMP.x, z - CAMP.z);
      if (dCamp < 40 && rng() < 0.55) continue;
      if (this.collision.blocked(x, z, 1.6)) continue;
      const r = rng();
      const kind = r < 0.5 ? 'pine' : r < 0.82 ? 'oak' : 'birch';
      addTree(x, z, kind, 0.8 + rng() * 0.6);
    }
    const all = [pineT, pineL, oakTr, oakL, birT, birL, pineC, oakC, birC];
    for (const im of all) { im.castShadow = true; im.receiveShadow = true; }
    pineT.count = pineL.count = pineC.count = cnt.pine; oakTr.count = oakL.count = oakC.count = cnt.oak; birT.count = birL.count = birC.count = cnt.birch;
    for (const im of [pineL, oakL, birL, pineC, oakC, birC]) if (im.instanceColor) im.instanceColor.needsUpdate = true;
    this.group.add(...all);
  }

  private buildRocks() {
    const rng = this.rng;
    const geo = smoothRock(1, 2, 0.45, 1.6, 3, 1.6);
    const mat = pbrMaterial('rock', {}, 1.5);
    const n = 140;
    const rocks = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let k = 0;
    for (let t = 0; t < 1500 && k < n; t++) {
      const x = (rng() * 2 - 1) * 88, z = (rng() * 2 - 1) * 88;
      if (Math.hypot(x - CAMP.x, z - CAMP.z) < CAMP.r + 2 || distToPaths(x, z) < 2.5) continue;
      if (Math.hypot(x - POND.x, z - POND.z) < POND.r) continue;
      const sc = 0.3 + rng() * rng() * 1.6;
      if (this.collision.blocked(x, z, sc)) continue;
      q.setFromEuler(new THREE.Euler(rng() * 3, rng() * 3, rng() * 3));
      s.set(sc * (1 + rng() * 0.5), sc * (0.6 + rng() * 0.4), sc);
      p.set(x, this.heightAt(x, z) - sc * 0.2, z);
      m.compose(p, q, s);
      rocks.setMatrixAt(k++, m);
      if (sc > 0.6) this.collision.addCircle(x, z, sc * 0.95);
    }
    rocks.count = k;
    rocks.castShadow = true; rocks.receiveShadow = true;
    this.group.add(rocks);
  }

  private buildGrass() {
    const rng = this.rng;
    // Un mechón: 3 hojas cruzadas
    const blade = (rot: number) => {
      const g = new THREE.PlaneGeometry(0.07, 0.5, 1, 3);
      g.translate(0, 0.275, 0);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        pos.setX(i, pos.getX(i) * (1 - y / 0.6));
        pos.setZ(i, y * y * 0.25);
      }
      g.rotateY(rot);
      return g;
    };
    const tuft = mergeGeometries([blade(0), blade(2.1), blade(4.2)])!;
    const cols: number[] = [];
    const pos = tuft.attributes.position;
    const base = new THREE.Color(0x34441e), tip = new THREE.Color(0x98a65a), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { c.copy(base).lerp(tip, pos.getY(i) / 0.55); cols.push(c.r, c.g, c.b); }
    tuft.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.time = this.grassUniforms.time;
      // normales hacia arriba: la hierba recibe la luz como el suelo (sin briznas negras a contraluz)
      shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
         float sway = sin(time * 1.7 + wp.x * 0.5 + wp.z * 0.35) * 0.6 + sin(time * 2.9 + wp.x * 1.3) * 0.25;
         transformed.x += sway * position.y * position.y * 0.6;
         transformed.z += sway * position.y * position.y * 0.3;`,
      );
    };
    const N = QUALITY === 'ultra' ? 45000 : this.mobile ? 9000 : 30000;
    const grass = new THREE.InstancedMesh(tuft, mat, N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
    let k = 0;
    for (let t = 0; t < N * 3 && k < N; t++) {
      // más denso cerca del centro
      const r = Math.pow(rng(), 0.75) * 88, a = rng() * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (distToPaths(x, z) < 1.6) continue;
      const h = this.heightAt(x, z);
      if (this.isInWater(x, z) || h > 9) continue;
      if (Math.hypot(x - NEST.x, z - NEST.z) < NEST.r - 2 && rng() < 0.8) continue;
      q.setFromAxisAngle(up, rng() * Math.PI);
      const sc = 0.7 + rng() * 0.8;
      s.set(sc, sc * (0.7 + rng() * 0.7), sc);
      p.set(x, h - 0.03, z);
      m.compose(p, q, s);
      grass.setMatrixAt(k, m);
      grass.setColorAt(k, tint.setHSL(0.17 + rng() * 0.08, 0.3 + rng() * 0.2, 0.62 + rng() * 0.3));
      k++;
    }
    grass.count = k;
    grass.receiveShadow = true;
    this.group.add(grass);

    // Flores
    const fGeo = new THREE.IcosahedronGeometry(0.08, 0); fGeo.translate(0, 0.32, 0);
    const flowers = new THREE.InstancedMesh(fGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), 1400);
    const palette = [0xf2e15a, 0xf28aa8, 0xffffff, 0xa98af0, 0xf5a040];
    k = 0;
    for (let t = 0; t < 5000 && k < 1400; t++) {
      const x = (rng() * 2 - 1) * 80, z = (rng() * 2 - 1) * 80;
      if (distToPaths(x, z) < 1.8 || fbm(x * 0.05, z * 0.05) < 0.5) continue;
      const h = this.heightAt(x, z);
      if (this.isInWater(x, z)) continue;
      m.makeTranslation(x, h, z);
      flowers.setMatrixAt(k, m);
      flowers.setColorAt(k, tint.set(palette[Math.floor(rng() * palette.length)]));
      k++;
    }
    flowers.count = k;
    this.group.add(flowers);
  }

  private buildMushrooms() {
    const rng = this.rng;
    const stem = new THREE.CylinderGeometry(0.05, 0.07, 0.3, 6); stem.translate(0, 0.15, 0);
    const cap = new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); cap.translate(0, 0.3, 0);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xe8e0d0 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x40d8e8, emissive: 0x20c0ff, emissiveIntensity: 0.3 });
    const n = 260;
    const st = new THREE.InstancedMesh(stem, stemMat, n), cp = new THREE.InstancedMesh(cap, capMat, n);
    const m = new THREE.Matrix4();
    let k = 0;
    for (let t = 0; t < 6000 && k < n; t++) {
      const x = (rng() * 2 - 1) * 85, z = -10 - rng() * 78;
      if (fbm(x * 0.03 + 50, z * 0.03, 2) < 0.58 || distToPaths(x, z) < 2) continue;
      // en grupitos
      for (let c = 0; c < 4 && k < n; c++) {
        const xx = x + (rng() - 0.5) * 1.5, zz = z + (rng() - 0.5) * 1.5;
        const sc = 0.6 + rng() * 1.2;
        m.makeScale(sc, sc, sc).setPosition(xx, this.heightAt(xx, zz) - 0.02, zz);
        st.setMatrixAt(k, m); cp.setMatrixAt(k, m); k++;
      }
    }
    st.count = cp.count = k;
    this.group.add(st, cp);
    return capMat;
  }

  private buildFireflies() {
    const rng = this.rng;
    const n = 260;
    const base = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = (rng() * 2 - 1) * 75, z = (rng() * 2 - 1) * 75;
      base[i * 3] = x; base[i * 3 + 1] = this.heightAt(x, z) + 0.6 + rng() * 2.5; base[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      map: glowTexture(), color: 0xd8ff70, size: 0.5, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    points.frustumCulled = false;
    this.group.add(points);
    return { points, base };
  }

  /** Avanza el reloj del día, mueve luces, fuego, agua y luciérnagas. */
  update(dt: number, elapsed: number, focus: THREE.Vector3) {
    this.timeOfDay = (this.timeOfDay + dt / this.dayLength) % 1;
    const a = (this.timeOfDay - 0.25) * Math.PI * 2;
    const elev = Math.sin(a);
    const sunDir = new THREE.Vector3(Math.cos(a), elev, 0.35).normalize();
    const dayF = smoothstep(-0.12, 0.25, elev);
    this.nightFactor = 1 - dayF;
    const duskF = 1 - Math.min(1, Math.abs(elev) / 0.3);

    // Luz principal: sol de día, luna de noche
    const lightDir = elev > -0.05 ? sunDir : sunDir.clone().negate();
    this.sun.position.copy(focus).addScaledVector(lightDir, 80);
    this.sun.target.position.copy(focus);
    const sunCol = new THREE.Color(0xfff1d6).lerp(new THREE.Color(0xff9a50), duskF * 0.7);
    if (elev > -0.05) { this.sun.color.copy(sunCol); this.sun.intensity = 0.25 + dayF * 1.95; }
    else { this.sun.color.set(0x9fb4ff); this.sun.intensity = 0.7; }

    const skyTopDay = new THREE.Color(0x1f5fc0), skyBotDay = new THREE.Color(0x8fbfe6);
    const skyTopNight = new THREE.Color(0x060a1c), skyBotNight = new THREE.Color(0x1a2240);
    const dusk = new THREE.Color(0xf08a50);
    const top = skyTopNight.clone().lerp(skyTopDay, dayF);
    const bot = skyBotNight.clone().lerp(skyBotDay, dayF).lerp(dusk, duskF * 0.6);
    (this.skyMat.uniforms.top.value as THREE.Color).copy(top);
    (this.skyMat.uniforms.bottom.value as THREE.Color).copy(bot);
    (this.scene.fog as THREE.Fog).color.copy(bot);
    this.hemi.intensity = 0.35 + dayF * 0.35;
    this.hemi.color.copy(new THREE.Color(0x4050a0).lerp(new THREE.Color(0xbfd8ff), dayF));
    this.sky.position.copy(focus);
    this.sunMesh.position.copy(sunDir).multiplyScalar(400);
    this.moonMesh.position.copy(sunDir).multiplyScalar(-400);
    (this.stars.material as THREE.PointsMaterial).opacity = this.nightFactor;
    const su = this.skyMat.uniforms;
    (su.sunDir.value as THREE.Vector3).copy(elev > -0.05 ? sunDir : sunDir.clone().negate());
    (su.sunCol.value as THREE.Color).copy(elev > -0.05 ? sunCol : new THREE.Color(0x8090c0));
    su.time.value = elapsed; su.night.value = this.nightFactor;
    this.deco?.update(dt, elapsed, this.nightFactor, focus);

    // Fuego
    const flick = 0.85 + Math.sin(elapsed * 13) * 0.08 + Math.sin(elapsed * 23.7) * 0.07;
    this.fireLight.intensity = (8 + this.nightFactor * 30) * flick;
    this.fireFlames.forEach((f, i) => {
      f.scale.set(1 + Math.sin(elapsed * 9 + i) * 0.1, flick + Math.sin(elapsed * 11 + i * 2) * 0.15, 1);
      f.rotation.y = elapsed * (1 + i);
    });
    this.windowMat.emissiveIntensity = this.nightFactor * 1.6;
    this.mushroomMat.emissiveIntensity = 0.2 + this.nightFactor * 1.8;
    this.flag.rotation.y = Math.sin(elapsed * 2.1) * 0.25;
    this.grassUniforms.time.value = elapsed;
    this.water.position.y = WATER_Y + Math.sin(elapsed * 0.8) * 0.02;

    // Luciérnagas (solo de noche)
    const fm = this.fireflies.material as THREE.PointsMaterial;
    fm.opacity = this.nightFactor * 0.95;
    this.fireflies.visible = fm.opacity > 0.02;
    if (this.fireflies.visible) {
      const pa = this.fireflies.geometry.attributes.position as THREE.BufferAttribute;
      const b = this.fireflyBase;
      for (let i = 0; i < pa.count; i++) {
        pa.setXYZ(i,
          b[i * 3] + Math.sin(elapsed * 0.6 + i) * 1.2,
          b[i * 3 + 1] + Math.sin(elapsed * 1.3 + i * 1.7) * 0.4,
          b[i * 3 + 2] + Math.cos(elapsed * 0.5 + i * 0.7) * 1.2);
      }
      pa.needsUpdate = true;
    }
  }

  /** Hora del juego como texto "HH:MM". */
  clockText() {
    const mins = Math.floor(this.timeOfDay * 24 * 60);
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }
}

/** Piedra orgánica de superficie suave con textura en metros. */
export function smoothRock(r: number, detail: number, amount: number, freq: number, seed: number, meters: number) {
  let g = Deco.jiggle(new THREE.IcosahedronGeometry(r, detail), amount, freq, seed);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  g.computeVertexNormals();
  return worldUV(g, meters);
}

/** Acerca los vértices al eje del árbol (para el volumen interior del follaje). */
function shrinkToAxis(g: THREE.BufferGeometry, k: number) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  g.computeVertexNormals();
}

/**
 * Tarjetas de hojas (planos con textura recortada) repartidas sobre la superficie de la copa.
 * Las normales apuntan hacia afuera del árbol para que la luz se vea suave y con volumen.
 */
function leafCards(src: THREE.BufferGeometry, count: number, size: number, flat: boolean, seed: number, cDark: THREE.Color, cLight: THREE.Color) {
  const rng = mulberry32(seed * 977);
  const sp = src.attributes.position;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < sp.count; i++) { minY = Math.min(minY, sp.getY(i)); maxY = Math.max(maxY, sp.getY(i)); }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), cpt = new THREE.Vector3();
  const c = new THREE.Color();
  for (let k = 0; k < count; k++) {
    v.fromBufferAttribute(sp, Math.floor(rng() * sp.count));
    // un poco hacia adentro o afuera de la superficie
    n.set(v.x, (v.y - (minY + maxY) / 2) * 0.35 + 0.01, v.z).normalize();
    v.addScaledVector(n, (rng() - 0.6) * 0.35 * size);
    const s = size * (0.75 + rng() * 0.5);
    if (flat) { // ramas de pino: casi horizontales, caídas hacia afuera
      const ang = Math.atan2(v.z, v.x);
      a.set(Math.cos(ang), -0.35 - rng() * 0.2, Math.sin(ang)).normalize();
      b.set(-Math.sin(ang), (rng() - 0.5) * 0.3, Math.cos(ang)).normalize();
    } else {
      a.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();
      b.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(a);
      if (b.lengthSq() < 1e-6) b.set(0, 1, 0).cross(a);
      b.normalize();
    }
    const q = Math.floor(rng() * 4), u0 = (q % 2) * 0.5, v0 = Math.floor(q / 2) * 0.5;
    const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const t = Math.min(1, Math.max(0, (v.y - minY) / (maxY - minY)));
    c.copy(cDark).lerp(cLight, Math.pow(t, 0.8) * (0.75 + rng() * 0.25));
    const quad: number[] = [];
    for (const [cx, cy] of corners) {
      cpt.copy(v).addScaledVector(a, cx * s * 0.5).addScaledVector(b, cy * s * 0.5);
      quad.push(cpt.x, cpt.y, cpt.z);
    }
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [cx, cy] = corners[i];
      pos.push(quad[i * 3], quad[i * 3 + 1], quad[i * 3 + 2]);
      n.set(quad[i * 3], (quad[i * 3 + 1] - (minY + maxY) / 2) * 0.6 + 0.4, quad[i * 3 + 2]);
      if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
      n.normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(u0 + (cx + 1) * 0.25, v0 + (cy + 1) * 0.25);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
