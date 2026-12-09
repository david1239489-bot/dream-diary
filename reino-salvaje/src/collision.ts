// Colisiones sencillas en el plano: círculos (árboles, rocas) y cajas (casas, muros).
// Personajes, perro y enemigos usan lo mismo, así nadie atraviesa paredes.

export interface CircleCollider { kind: 'circle'; x: number; z: number; r: number }
export interface BoxCollider { kind: 'box'; minX: number; maxX: number; minZ: number; maxZ: number }
type Collider = CircleCollider | BoxCollider;

const CELL = 8;

export class CollisionWorld {
  private grid = new Map<string, Collider[]>();
  readonly bound: number;

  constructor(bound: number) { this.bound = bound; }

  private key(cx: number, cz: number) { return cx + ',' + cz; }

  private insert(c: Collider, minX: number, maxX: number, minZ: number, maxZ: number) {
    for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++) {
      for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) {
        const k = this.key(cx, cz);
        let arr = this.grid.get(k);
        if (!arr) { arr = []; this.grid.set(k, arr); }
        arr.push(c);
      }
    }
  }

  addCircle(x: number, z: number, r: number) {
    this.insert({ kind: 'circle', x, z, r }, x - r, x + r, z - r, z + r);
  }

  addBox(cx: number, cz: number, w: number, d: number) {
    const b: BoxCollider = { kind: 'box', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 };
    this.insert(b, b.minX, b.maxX, b.minZ, b.maxZ);
  }

  private nearby(x: number, z: number, r: number) {
    const out = new Set<Collider>();
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
        const arr = this.grid.get(this.key(cx, cz));
        if (arr) for (const c of arr) out.add(c);
      }
    }
    return out;
  }

  /** Empuja la posición fuera de los obstáculos. Devuelve true si chocó con algo. */
  resolve(pos: { x: number; z: number }, radius: number): boolean {
    let hit = false;
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.nearby(pos.x, pos.z, radius + 1)) {
        if (c.kind === 'circle') {
          const dx = pos.x - c.x, dz = pos.z - c.z;
          const d = Math.hypot(dx, dz), min = c.r + radius;
          if (d < min) {
            hit = true;
            if (d < 1e-4) { pos.x += min; continue; }
            pos.x = c.x + (dx / d) * min;
            pos.z = c.z + (dz / d) * min;
          }
        } else {
          const px = Math.max(c.minX, Math.min(pos.x, c.maxX));
          const pz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
          const dx = pos.x - px, dz = pos.z - pz;
          const d = Math.hypot(dx, dz);
          if (d < radius) {
            hit = true;
            if (d < 1e-4) {
              // Está dentro de la caja: sacarlo por el lado más cercano
              const l = pos.x - c.minX, r = c.maxX - pos.x, t = pos.z - c.minZ, b = c.maxZ - pos.z;
              const m = Math.min(l, r, t, b);
              if (m === l) pos.x = c.minX - radius; else if (m === r) pos.x = c.maxX + radius;
              else if (m === t) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius;
            } else {
              pos.x = px + (dx / d) * radius;
              pos.z = pz + (dz / d) * radius;
            }
          }
        }
      }
    }
    const b = this.bound;
    if (pos.x < -b) { pos.x = -b; hit = true; }
    if (pos.x > b) { pos.x = b; hit = true; }
    if (pos.z < -b) { pos.z = -b; hit = true; }
    if (pos.z > b) { pos.z = b; hit = true; }
    return hit;
  }

  /** ¿Hay un obstáculo en este punto? (para colocar objetos) */
  blocked(x: number, z: number, radius: number) {
    const p = { x, z };
    return this.resolve(p, radius);
  }
}
