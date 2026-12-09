import * as THREE from 'three';

// Juegos de texturas PBR (color + relieve "normal" + rugosidad) generados por código.
// Cada textura se repite sin costuras. En el canal R del mapa de rugosidad guardamos la
// "altura" de la superficie, que el terreno usa para mezclar hierba / tierra / roca de forma natural.

export interface PBRSet { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; meters: number }

type Kind = 'grass' | 'dirt' | 'rock' | 'cobble' | 'wood' | 'beam' | 'plaster' | 'thatch' | 'shingle' | 'metal' | 'bark';

const cache = new Map<string, PBRSet>();
let SIZE = 512;
/** En móviles usamos texturas más pequeñas. */
export function setPBRQuality(mobile: boolean) { SIZE = mobile ? 256 : 512; }

// ------------------------------------------------------------ ruido repetible
function hash(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** Ruido de valor que se repite cada `p` celdas. */
function vnoise(x: number, y: number, p: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const m = (a: number) => ((a % p) + p) % p;
  const a = hash(m(xi), m(yi), s), b = hash(m(xi + 1), m(yi), s), c = hash(m(xi), m(yi + 1), s), d = hash(m(xi + 1), m(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbmT(x: number, y: number, p: number, oct: number, s: number) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < oct; o++) { sum += vnoise(x, y, p, s + o * 17) * amp; norm += amp; x *= 2; y *= 2; p *= 2; amp *= 0.5; }
  return sum / norm;
}
/** Celdas de Voronoi repetibles: distancia al centro más cercano (f1), segunda (f2) e id de celda. */
function voronoi(x: number, y: number, p: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j;
    const mx = ((cx % p) + p) % p, my = ((cy % p) + p) % p;
    const px = cx + 0.15 + hash(mx, my, s) * 0.7, py = cy + 0.15 + hash(mx, my, s + 9) * 0.7;
    const d = Math.hypot(x - px, y - py);
    if (d < f1) { f2 = f1; f1 = d; id = hash(mx, my, s + 33); } else if (d < f2) f2 = d;
  }
  return { f1, f2, id };
}
const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mixc = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ------------------------------------------------------------ generador
interface Sample { h: number; c: number[]; r: number } // altura 0..1, color sRGB 0..255, rugosidad 0..1

function generate(kind: Kind): { gen: (u: number, v: number) => Sample; strength: number; meters: number } {
  switch (kind) {
    case 'grass': return {
      meters: 3, strength: 3, gen: (u, v) => {
        const big = fbmT(u * 4, v * 4, 4, 3, 1);
        const blades = fbmT(u * 64 + fbmT(u * 8, v * 8, 8, 2, 5) * 3, v * 22, 22, 2, 2); // briznas alargadas
        const clump = fbmT(u * 16, v * 16, 16, 3, 3);
        const soil = sstep(0.62, 0.78, 1 - clump * 0.6 - blades * 0.4);
        let c = mixc([62, 92, 34], [104, 128, 50], big);
        c = mixc(c, [128, 128, 62], sstep(0.55, 0.85, fbmT(u * 6, v * 6, 6, 2, 8)) * 0.5); // hierba seca
        c = mixc(c.map((x) => x * (0.65 + blades * 0.55)), [82, 64, 42], soil * 0.8);
        return { h: blades * 0.7 + clump * 0.3 - soil * 0.4, c, r: 0.88 + soil * 0.1 };
      } };
    case 'dirt': return {
      meters: 3, strength: 4, gen: (u, v) => {
        const n = fbmT(u * 8, v * 8, 8, 5, 11);
        const vo = voronoi(u * 26, v * 26, 26, 12);
        const pebble = sstep(0.32, 0.12, vo.f1) * (vo.id > 0.62 ? 1 : 0);
        const ruts = fbmT(u * 3, v * 30, 3, 2, 13);
        let c = mixc([92, 70, 46], [138, 108, 74], n);
        c = mixc(c, [70, 56, 40], sstep(0.55, 0.75, ruts) * 0.4);
        c = mixc(c, [150 - vo.id * 40, 140 - vo.id * 40, 125 - vo.id * 40], pebble);
        return { h: n * 0.5 + pebble * 0.6 - ruts * 0.15, c, r: 0.95 - pebble * 0.25 };
      } };
    case 'rock': return {
      meters: 5, strength: 5, gen: (u, v) => {
        const n = fbmT(u * 5, v * 5, 5, 6, 21);
        const vo = voronoi(u * 6 + n * 1.2, v * 6 + n * 1.2, 6, 22);
        const crack = sstep(0.06, 0.0, vo.f2 - vo.f1);
        const lichen = sstep(0.62, 0.72, fbmT(u * 10, v * 10, 10, 3, 23));
        let c = mixc([92, 90, 84], [140, 136, 126], n * 0.7 + vo.id * 0.3);
        c = mixc(c, [96, 108, 62], lichen * 0.55);
        c = mixc(c, [40, 38, 34], crack * 0.8);
        return { h: n * 0.8 - crack * 0.5, c, r: 0.8 + n * 0.15 };
      } };
    case 'cobble': return { // muro de piedra irregular con mortero
      meters: 2.5, strength: 6, gen: (u, v) => {
        const vo = voronoi(u * 7, v * 9, 7, 31);
        const edge = vo.f2 - vo.f1;
        const stone = sstep(0.02, 0.16, edge);
        const n = fbmT(u * 24, v * 24, 24, 3, 32);
        const shade = 0.75 + vo.id * 0.45;
        let c = mixc([84, 80, 72], [118, 112, 100], n).map((x) => x * shade);
        c = mixc(c, [92, 104, 60], sstep(0.6, 0.75, fbmT(u * 9, v * 9, 9, 2, 34)) * 0.4 * stone); // musgo
        c = mixc([58, 52, 44], c, stone);
        return { h: stone * (0.7 + n * 0.3) * Math.sqrt(sat(edge * 5)), c, r: 0.9 - stone * 0.1 };
      } };
    case 'wood': return { // tablas con veta
      meters: 2, strength: 3, gen: (u, v) => {
        const plank = Math.floor(u * 8);
        const pu = u * 8 - plank;
        const off = hash(plank & 7, 0, 41);
        const grain = fbmT(u * 8 * 2 + off * 9, (v + off) * 3, 3, 4, 42);
        const lines = Math.sin((grain * 22 + pu * 3) * Math.PI) * 0.5 + 0.5;
        const gap = sstep(0.03, 0.0, Math.min(pu, 1 - pu));
        const k = 0.75 + off * 0.35;
        let c = mixc([92, 62, 38], [132, 94, 58], lines * 0.6 + grain * 0.4).map((x) => x * k);
        c = mixc(c, [30, 20, 14], gap);
        return { h: 0.6 + lines * 0.15 - gap * 0.6, c, r: 0.78 + grain * 0.15 };
      } };
    case 'beam': return { // madera oscura vieja para vigas
      meters: 1.5, strength: 3, gen: (u, v) => {
        const grain = fbmT(u * 3, v * 40, 3, 4, 51);
        const lines = Math.sin(grain * 30) * 0.5 + 0.5;
        const c = mixc([42, 28, 18], [78, 54, 34], lines * 0.5 + grain * 0.5);
        return { h: lines * 0.5 + grain * 0.5, c, r: 0.85 };
      } };
    case 'plaster': return {
      meters: 2, strength: 2, gen: (u, v) => {
        const n = fbmT(u * 6, v * 6, 6, 5, 61);
        const fine = fbmT(u * 48, v * 48, 48, 2, 62);
        const stain = sstep(0.55, 0.8, fbmT(u * 3, v * 2, 3, 3, 63));
        let c = mixc([190, 176, 148], [214, 202, 176], n);
        c = mixc(c, [150, 132, 100], stain * 0.35);
        return { h: n * 0.6 + fine * 0.4, c: c.map((x) => x * (0.94 + fine * 0.1)), r: 0.92 };
      } };
    case 'thatch': return { // paja (tejado)
      meters: 1.5, strength: 5, gen: (u, v) => {
        const row = v * 10;
        const ri = Math.floor(row), rf = row - ri;
        const straw = fbmT(u * 90 + hash(ri, 0, 71) * 50, row * 2.5, 90, 2, 72);
        const layer = sstep(0.0, 0.9, rf);
        const n = fbmT(u * 6, v * 6, 6, 3, 73);
        let c = mixc([118, 92, 52], [176, 146, 92], straw * 0.8 + n * 0.2);
        c = c.map((x) => x * (0.55 + layer * 0.5));
        c = mixc(c, [86, 84, 58], sstep(0.6, 0.8, n) * 0.35); // paja vieja con musgo
        return { h: layer * 0.6 + straw * 0.4, c, r: 0.95 };
      } };
    case 'shingle': return { // tejas de madera
      meters: 2, strength: 5, gen: (u, v) => {
        const row = v * 10, ri = Math.floor(row), rf = row - ri;
        const col = u * 7 + (ri % 2) * 0.5, ci = Math.floor(col), cf = col - ci;
        const id = hash(((ci % 7) + 7) % 7, ri % 10, 81);
        const grain = fbmT(u * 70, v * 8, 70, 2, 82);
        const gap = sstep(0.05, 0.0, Math.min(cf, 1 - cf));
        let c = mixc([70, 50, 40], [116, 84, 64], grain * 0.5 + id * 0.5).map((x) => x * (0.6 + rf * 0.5));
        c = mixc(c, [24, 18, 14], gap);
        return { h: rf * 0.7 + grain * 0.2 - gap * 0.5, c, r: 0.82 + id * 0.12 };
      } };
    case 'metal': return { // acero cepillado con arañazos y abolladuras
      meters: 0.6, strength: 1.2, gen: (u, v) => {
        const brush = fbmT(u * 200, v * 4, 200, 2, 91);
        const dent = fbmT(u * 5, v * 5, 5, 3, 92);
        let scratch = 0;
        for (let k = 0; k < 3; k++) {
          const a = hash(k, 1, 93) * Math.PI;
          const d = Math.abs(Math.sin((u * Math.cos(a) + v * Math.sin(a)) * Math.PI * (8 + k * 5) + k));
          scratch = Math.max(scratch, sstep(0.025, 0.0, d) * sstep(0.55, 0.7, fbmT(u * 6, v * 6, 6, 2, 94 + k)));
        }
        const c = [128 + brush * 40 + scratch * 60, 128 + brush * 40 + scratch * 60, 128 + brush * 40 + scratch * 60];
        return { h: dent * 0.8 + brush * 0.1 - scratch * 0.3, c, r: 0.28 + brush * 0.12 + dent * 0.15 - scratch * 0.15 };
      } };
    case 'bark': return {
      meters: 1.5, strength: 6, gen: (u, v) => {
        const n = fbmT(u * 10 + fbmT(u * 4, v * 2, 4, 2, 101) * 2, v * 2, 10, 4, 102);
        const furrow = sstep(0.42, 0.62, n);
        const c = mixc([46, 34, 26], [102, 84, 64], furrow);
        return { h: furrow, c: c.map((x) => x * (0.85 + fbmT(u * 30, v * 30, 30, 2, 103) * 0.3)), r: 0.95 };
      } };
  }
}

function build(kind: Kind): PBRSet {
  const N = kind === 'metal' ? Math.min(SIZE, 256) : SIZE;
  const { gen, strength, meters } = generate(kind);
  const H = new Float32Array(N * N);
  const col = new Uint8ClampedArray(new ArrayBuffer(N * N * 4));
  const rgh = new Uint8ClampedArray(new ArrayBuffer(N * N * 4));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const s = gen(x / N, y / N);
    const k = y * N + x;
    H[k] = s.h;
    col[k * 4] = s.c[0]; col[k * 4 + 1] = s.c[1]; col[k * 4 + 2] = s.c[2]; col[k * 4 + 3] = 255;
    rgh[k * 4] = sat(s.h) * 255; rgh[k * 4 + 1] = sat(s.r) * 255; rgh[k * 4 + 2] = 0; rgh[k * 4 + 3] = 255;
  }
  const nrm = new Uint8ClampedArray(new ArrayBuffer(N * N * 4));
  const at = (x: number, y: number) => H[((y + N) % N) * N + ((x + N) % N)];
  const sc = strength * N / 256;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * sc, dy = (at(x, y + 1) - at(x, y - 1)) * sc;
    const l = Math.hypot(dx, dy, 1);
    const k = (y * N + x) * 4;
    nrm[k] = (-dx / l * 0.5 + 0.5) * 255; nrm[k + 1] = (dy / l * 0.5 + 0.5) * 255; nrm[k + 2] = (1 / l * 0.5 + 0.5) * 255; nrm[k + 3] = 255;
  }
  const tex = (data: Uint8ClampedArray<ArrayBuffer>, srgb: boolean) => {
    const c = document.createElement('canvas'); c.width = c.height = N;
    c.getContext('2d')!.putImageData(new ImageData(data, N, N), 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { map: tex(col, true), normalMap: tex(nrm, false), roughnessMap: tex(rgh, false), meters };
}

export function pbrSet(kind: Kind): PBRSet {
  let s = cache.get(kind);
  if (!s) { s = build(kind); cache.set(kind, s); }
  return s;
}

/** Material PBR listo para usar. Las coordenadas de textura van en metros (ver worldUV). */
export function pbrMaterial(kind: Kind, opts: THREE.MeshStandardMaterialParameters = {}, normalScale = 1) {
  const s = pbrSet(kind);
  return new THREE.MeshStandardMaterial({
    map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, roughness: 1,
    normalScale: new THREE.Vector2(normalScale, normalScale), ...opts,
  });
}

/**
 * Reescribe las coordenadas de textura proyectando cada cara según su orientación
 * (como si se pegara la textura en el mundo real). `meters` = tamaño real de una repetición.
 */
export function worldUV(g: THREE.BufferGeometry, meters: number, ox = 0, oy = 0) {
  if (g.index) g = g.toNonIndexed();
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = (u + ox) / meters; uv[i * 2 + 1] = (v + oy) / meters;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
