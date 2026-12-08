import * as THREE from 'three';

/**
 * Escultura digital con "campos de distancia" (SDF).
 * Cada forma es una función que dice qué tan lejos está un punto de su superficie
 * (negativo = adentro). Las formas se funden suavemente entre sí, como arcilla,
 * y al final se convierten en una malla 3D lisa (algoritmo "Surface Nets").
 */

export type SDF = (x: number, y: number, z: number) => number;
export type V3 = [number, number, number];

// ---------- Formas básicas ----------
export const sphere = (c: V3, r: number): SDF => (x, y, z) =>
  Math.hypot(x - c[0], y - c[1], z - c[2]) - r;

/** Elipsoide (aprox. rápida), con giro opcional en grados de Euler (radianes). */
export function ellipsoid(c: V3, r: V3, rot?: V3): SDF {
  const m = rot ? new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).invert().elements : null;
  return (x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2];
    if (m) {
      const qx = m[0] * px + m[4] * py + m[8] * pz;
      const qy = m[1] * px + m[5] * py + m[9] * pz;
      const qz = m[2] * px + m[6] * py + m[10] * pz;
      px = qx; py = qy; pz = qz;
    }
    const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
    const k1 = Math.hypot(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
    return k1 === 0 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
}

/** Cono redondeado: cápsula que va de radio r1 (en a) a radio r2 (en b). */
export function roundCone(a: V3, b: V3, r1: number, r2: number): SDF {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const l2 = bx * bx + by * by + bz * bz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const yy = px * bx + py * by + pz * bz;
    const zz = yy - l2;
    const qx = px * l2 - bx * yy, qy = py * l2 - by * yy, qz = pz * l2 - bz * yy;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yy * yy * l2;
    const z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  };
}

export const capsule = (a: V3, b: V3, r: number) => roundCone(a, b, r, r);

/** Mechón / tubo que sigue varios puntos y se adelgaza. */
export function sweep(points: V3[], r0: number, r1: number, k = 0.01): SDF {
  const parts: SDF[] = [];
  const n = points.length - 1;
  for (let i = 0; i < n; i++) {
    parts.push(roundCone(points[i], points[i + 1], r0 + (r1 - r0) * (i / n), r0 + (r1 - r0) * ((i + 1) / n)));
  }
  return union(k, ...parts);
}

// ---------- Operaciones ----------
/** Unión suave: las formas se funden con un "relleno" de tamaño k. */
export function smin(a: number, b: number, k: number) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export function smax(a: number, b: number, k: number) {
  return -smin(-a, -b, k);
}
export function union(k: number, ...fs: SDF[]): SDF {
  return (x, y, z) => {
    let d = fs[0](x, y, z);
    for (let i = 1; i < fs.length; i++) d = smin(d, fs[i](x, y, z), k);
    return d;
  };
}
/** Resta suave (tallar): quita b de a. */
export const carve = (a: SDF, b: SDF, k: number): SDF => (x, y, z) => smax(a(x, y, z), -b(x, y, z), k);
export const intersect = (a: SDF, b: SDF, k: number): SDF => (x, y, z) => smax(a(x, y, z), b(x, y, z), k);

/** Gradiente (dirección hacia afuera de la superficie). */
export function gradient(f: SDF, x: number, y: number, z: number, out: THREE.Vector3, e = 0.0015) {
  // Método del tetraedro: 4 evaluaciones en vez de 6
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  out.set(a - b - c + d, -a - b + c + d, -a + b - c + d);
  const l = out.length();
  if (l > 0) out.multiplyScalar(1 / l);
  return out;
}

/** Busca la superficie viajando desde (x,y,zFar) hacia atrás en Z. Sirve para pegar cosas a la cara. */
export function surfaceZ(f: SDF, x: number, y: number, zFar = 1, zNear = -1) {
  let a = zFar, b = zNear;
  if (f(x, y, a) < 0) return a;
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    if (f(x, y, m) > 0) a = m; else b = m;
  }
  return (a + b) / 2;
}

export interface BakeOptions {
  /** Color por punto (r,g,b 0..1). */
  color?: (x: number, y: number, z: number, out: THREE.Color) => void;
  /** Oscurecer los huecos (sombra de contacto horneada). */
  ao?: number;
}

/**
 * Convierte una escultura en malla 3D lisa.
 * min/max: caja que contiene la forma. cell: tamaño de cada celda (más chico = más detalle).
 */
export function mesh(f: SDF, min: V3, max: V3, cell: number, opts: BakeOptions = {}): THREE.BufferGeometry {
  const T0 = performance.now();
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const vals = new Float32Array(nx * ny * nz);
  const I = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // Primero una grilla gruesa: solo se calcula en detalle cerca de la superficie (mucho más rápido)
  const BLK = 4;
  const band = BLK * cell * 1.8;
  for (let bk = 0; bk < nz; bk += BLK) for (let bj = 0; bj < ny; bj += BLK) for (let bi = 0; bi < nx; bi += BLK) {
    const cx = min[0] + (bi + BLK / 2) * cell, cy = min[1] + (bj + BLK / 2) * cell, cz = min[2] + (bk + BLK / 2) * cell;
    const dc = f(cx, cy, cz);
    const far = Math.abs(dc) > band;
    for (let k = bk; k < Math.min(bk + BLK + 1, nz); k++) for (let j = bj; j < Math.min(bj + BLK + 1, ny); j++) for (let i = bi; i < Math.min(bi + BLK + 1, nx); i++) {
      vals[I(i, j, k)] = far ? dc : f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
    }
  }

  const T1 = performance.now();
  // 1) Un vértice por cada celda que cruza la superficie
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const C = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos: number[] = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) {
      cv[c] = vals[I(i + corners[c][0], j + corners[c][1], k + corners[c][2])];
      if (cv[c] < 0) neg++;
    }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      const va = cv[a], vb = cv[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += corners[a][0] + (corners[b][0] - corners[a][0]) * t;
      sy += corners[a][1] + (corners[b][1] - corners[a][1]) * t;
      sz += corners[a][2] + (corners[b][2] - corners[a][2]) * t;
      n++;
    }
    cellVert[C(i, j, k)] = pos.length / 3;
    pos.push(min[0] + (i + sx / n) * cell, min[1] + (j + sy / n) * cell, min[2] + (k + sz / n) * cell);
  }

  // 2) Caras: un cuadrado por cada arista de la grilla que cruza la superficie
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v0 = vals[I(i, j, k)] < 0;
    if (j > 0 && k > 0 && v0 !== (vals[I(i + 1, j, k)] < 0)) {
      quad(cellVert[C(i, j - 1, k - 1)], cellVert[C(i, j, k - 1)], cellVert[C(i, j, k)], cellVert[C(i, j - 1, k)], !v0);
    }
    if (i > 0 && k > 0 && v0 !== (vals[I(i, j + 1, k)] < 0)) {
      quad(cellVert[C(i - 1, j, k - 1)], cellVert[C(i - 1, j, k)], cellVert[C(i, j, k)], cellVert[C(i, j, k - 1)], !v0);
    }
    if (i > 0 && j > 0 && v0 !== (vals[I(i, j, k + 1)] < 0)) {
      quad(cellVert[C(i - 1, j - 1, k)], cellVert[C(i, j - 1, k)], cellVert[C(i, j, k)], cellVert[C(i - 1, j, k)], !v0);
    }
  }

  const T2 = performance.now();
  // 3) Ajustar cada vértice exactamente a la superficie y calcular normales suaves
  const count = pos.length / 3;
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const g = new THREE.Vector3();
  const col = new THREE.Color(1, 1, 1);
  for (let v = 0; v < count; v++) {
    let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    gradient(f, x, y, z, g);
    const d0 = f(x, y, z);
    x -= g.x * d0; y -= g.y * d0; z -= g.z * d0;
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    normals.set([g.x, g.y, g.z], v * 3);
    col.setRGB(1, 1, 1);
    opts.color?.(x, y, z, col);
    if (opts.ao) {
      // Sombra horneada: en los pliegues la forma está "cerca" de sí misma
      let occ = 0;
      for (let s = 1; s <= 2; s++) {
        const h = opts.ao * s;
        occ += (h - f(x + g.x * h, y + g.y * h, z + g.z * h)) / (s * s);
      }
      const shade = THREE.MathUtils.clamp(1 - occ * 1.6 / opts.ao, 0.45, 1);
      col.multiplyScalar(shade);
    }
    colors.set([col.r, col.g, col.b], v * 3);
  }

  const T3 = performance.now();
  // 4) Corregir la orientación de cada triángulo según la dirección de la superficie
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3(), N = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    A.fromArray(pos, idx[t] * 3); B.fromArray(pos, idx[t + 1] * 3); Cc.fromArray(pos, idx[t + 2] * 3);
    N.subVectors(B, A).cross(Cc.clone().sub(A));
    const nx2 = normals[idx[t] * 3] + normals[idx[t + 1] * 3] + normals[idx[t + 2] * 3];
    const ny2 = normals[idx[t] * 3 + 1] + normals[idx[t + 1] * 3 + 1] + normals[idx[t + 2] * 3 + 1];
    const nz2 = normals[idx[t] * 3 + 2] + normals[idx[t + 1] * 3 + 2] + normals[idx[t + 2] * 3 + 2];
    if (N.x * nx2 + N.y * ny2 + N.z * nz2 < 0) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  }

  if ((globalThis as { SDF_PROFILE?: boolean }).SDF_PROFILE) console.log('sdf', nx * ny * nz, pos.length / 3, Math.round(T1 - T0), Math.round(T2 - T1), Math.round(T3 - T2), Math.round(performance.now() - T3));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/** Mezcla suave entre 0 y 1 según la distancia a un punto (para pintar mejillas, manchas, etc.). */
export function falloff(x: number, y: number, z: number, c: V3, r: number) {
  const d = Math.hypot(x - c[0], y - c[1], z - c[2]) / r;
  return d >= 1 ? 0 : (1 - d * d) * (1 - d * d);
}

// ---------- Pelaje por capas para mallas esculpidas ----------
/**
 * Crea capas de pelo sobre una malla esculpida. Cada capa se infla un poco más
 * y deja ver menos "hebras", así parece pelo suave.
 */
export function furLayers(geo: THREE.BufferGeometry, length: number, layers: number, density = 140): THREE.Group {
  const group = new THREE.Group();
  const posA = geo.getAttribute('position') as THREE.BufferAttribute;
  const nrmA = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 1; i <= layers; i++) {
    const t = i / layers;
    const g = geo.clone();
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let v = 0; v < p.count; v++) {
      // el pelo cae un poquito hacia abajo en las puntas
      p.setXYZ(v,
        posA.getX(v) + nrmA.getX(v) * length * t,
        posA.getY(v) + nrmA.getY(v) * length * t - length * 0.25 * t * t,
        posA.getZ(v) + nrmA.getZ(v) * length * t);
    }
    g.setAttribute('furBase', posA.clone());
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    m.onBeforeCompile = (s) => {
      s.uniforms.furT = { value: t };
      s.uniforms.furDensity = { value: density };
      s.vertexShader = 'attribute vec3 furBase; varying vec3 vFurPos;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFurPos = furBase;');
      s.fragmentShader = 'uniform float furT; uniform float furDensity; varying vec3 vFurPos;\n' +
        'float furHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' +
        s.fragmentShader.replace('#include <alphatest_fragment>',
          'if (furHash(floor(vFurPos * furDensity)) < furT * 0.95 + 0.05) discard;')
          .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.7 + 0.35 * furT;');
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'fur';
    group.add(mesh);
  }
  return group;
}
