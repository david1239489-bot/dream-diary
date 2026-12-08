import * as THREE from 'three';

/**
 * Pasto de hojitas individuales que se mueven con el viento.
 * Usa un solo InstancedMesh para que sea rápido también en celulares.
 */
export function grassField(count: number, radius: number, avoid: (x: number, z: number) => boolean) {
  // Una hojita: triángulo alargado, curvado, con color oscuro abajo y claro en la punta
  const geo = new THREE.BufferGeometry();
  const segs = 4, w = 0.035, h = 0.32;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const base = new THREE.Color(0x3f7d2c), tip = new THREE.Color(0xb6e07a);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ww = w * (1 - t * 0.9);
    const bend = t * t * 0.08;
    pos.push(-ww, t * h, bend, ww, t * h, bend);
    const c = base.clone().lerp(tip, t);
    col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  const uniforms = { time: { value: 0 } };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = uniforms.time;
    shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
       float sway = sin(time * 1.8 + wp.x * 0.6 + wp.z * 0.4) * 0.5 + sin(time * 3.1 + wp.x * 1.7) * 0.2;
       transformed.x += sway * position.y * position.y * 0.9;
       transformed.z += sway * position.y * position.y * 0.4;`,
    );
  };

  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const tint = new THREE.Color();
  let i = 0, guard = 0;
  while (i < count && guard++ < count * 10) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (avoid(x, z)) continue;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI);
    const sc = 0.6 + Math.random() * 0.8;
    s.set(sc, sc * (0.7 + Math.random() * 0.6), sc);
    p.set(x, 0, z);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, tint.setHSL(0.27 + Math.random() * 0.05, 0.5, 0.45 + Math.random() * 0.15));
    i++;
  }
  mesh.count = i;
  return { mesh, uniforms };
}
