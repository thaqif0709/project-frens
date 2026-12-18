// Small shared helpers for the 3D world.
import * as THREE from 'three';

// The server simulates in "pixels" on a 960x640 plane; 40px = 1 metre in the 3D world.
// Server x -> world X (towards the bow), server y -> world Z (towards starboard).
export const U = 1 / 40;
export const wx = (x) => (x - 480) * U;
export const wz = (y) => (y - 340) * U;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const matCache = new Map();
// Cached standard material by colour + options (most props share a handful of materials).
export function mat(color, opts) {
  const key = color + JSON.stringify(opts || {}, (k, v) => (v && v.isTexture ? v.uuid : v));
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.82, metalness: 0 }, opts || {}));
    matCache.set(key, m);
  }
  return m;
}

// Build a mesh with position / rotation / scale in one call.
export function mesh(geo, material, o) {
  const m = new THREE.Mesh(geo, material);
  o = o || {};
  m.position.set(o.x || 0, o.y || 0, o.z || 0);
  m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
  if (o.s !== undefined) { if (typeof o.s === 'number') m.scale.setScalar(o.s); else m.scale.set(o.s[0], o.s[1], o.s[2]); }
  m.castShadow = o.cast !== false;
  m.receiveShadow = o.receive !== false;
  return m;
}

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, seg) => new THREE.CylinderGeometry(rt, rb, h, seg || 16);
export const sph = (r, w, h) => new THREE.SphereGeometry(r, w || 16, h || 12);

export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export function disposeTree(obj) {
  obj.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
}

// ---------------------------------------------------------------- value noise (for rocks, hills, clouds)
function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (v) => v * v * (3 - 2 * v);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const L = (a, b, k) => a + (b - a) * k;
  return L(
    L(L(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), L(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    L(L(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), L(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}
export const fbm3 = (x, y, z) => noise3(x, y, z) * 0.6 + noise3(x * 2.1, y * 2.1, z * 2.1) * 0.28 + noise3(x * 4.3, y * 4.3, z * 4.3) * 0.12;

// ---------------------------------------------------------------- static geometry merging
// Props are built from lots of little meshes, which is easy to write but slow to draw.
// bake(root) merges every static mesh under root into a handful of big ones:
//  - plain coloured materials become one vertex-coloured mesh (per shading / shadow flavour)
//  - textured, metallic, glowing or transparent materials are merged per material
// Anything flagged userData.dynamic (animated parts, item holders) or userData.keep is left alone,
// together with its children.
const bakedMats = new Map();
function bakedMaterial(flat, side, rough) {
  const key = `${flat}|${side}|${rough}`;
  let m = bakedMats.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: flat, side, roughness: rough, metalness: 0 }); bakedMats.set(key, m); }
  return m;
}
const isPlain = (m) => m.isMeshStandardMaterial && !m.map && !m.emissiveMap && !m.alphaMap && !m.transparent && m.metalness === 0 && m.emissive.getHex() === 0 && !m.userData.own;

export function bake(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const gone = [];
  const visit = (o) => {
    if (o !== root && (o.userData.dynamic || o.userData.keep)) return;
    if (o.isMesh && o !== root && o.children.length === 0 && o.visible && !Array.isArray(o.material) && !o.userData.baked) {
      const m = o.material;
      const plain = isPlain(m);
      const rough = m.roughness < 0.55 ? 0.4 : 0.82;
      const key = (plain ? `v|${m.flatShading}|${m.side}|${rough}` : m.uuid) + `|${o.castShadow}|${o.receiveShadow}`;
      let b = buckets.get(key);
      if (!b) { b = { plain, src: m, rough, cast: o.castShadow, receive: o.receiveShadow, parts: [], count: 0 }; buckets.set(key, b); }
      b.parts.push(o);
      b.count += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
      gone.push(o);
      return;
    }
    for (const c of o.children) visit(c);
  };
  visit(root);

  const mtx = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), col = new THREE.Color();
  for (const b of buckets.values()) {
    const pos = new Float32Array(b.count * 3), nor = new Float32Array(b.count * 3), uv = new Float32Array(b.count * 2);
    const colors = b.plain ? new Float32Array(b.count * 3) : null;
    let at = 0;
    for (const o of b.parts) {
      const g = o.geometry;
      if (!g.attributes.normal) g.computeVertexNormals();
      const gp = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv, gc = g.attributes.color, idx = g.index;
      mtx.multiplyMatrices(inv, o.matrixWorld);
      nm.getNormalMatrix(mtx);
      const flip = mtx.determinant() < 0;
      const n = idx ? idx.count : gp.count;
      col.copy(o.material.color);
      for (let i = 0; i < n; i++) {
        // mirrored parts need their triangles wound the other way round
        const tri = i - (i % 3), k = flip ? tri + (2 - (i % 3)) : i;
        const s = idx ? idx.getX(k) : k;
        v.fromBufferAttribute(gp, s).applyMatrix4(mtx);
        pos[at * 3] = v.x; pos[at * 3 + 1] = v.y; pos[at * 3 + 2] = v.z;
        v.fromBufferAttribute(gn, s).applyMatrix3(nm).normalize();
        nor[at * 3] = v.x; nor[at * 3 + 1] = v.y; nor[at * 3 + 2] = v.z;
        if (gu) { uv[at * 2] = gu.getX(s); uv[at * 2 + 1] = gu.getY(s); }
        if (colors) {
          const useVc = gc && o.material.vertexColors;
          colors[at * 3] = col.r * (useVc ? gc.getX(s) : 1); colors[at * 3 + 1] = col.g * (useVc ? gc.getY(s) : 1); colors[at * 3 + 2] = col.b * (useVc ? gc.getZ(s) : 1);
        }
        at++;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const out = new THREE.Mesh(geo, b.plain ? bakedMaterial(b.src.flatShading, b.src.side, b.rough) : b.src);
    out.castShadow = b.cast; out.receiveShadow = b.receive;
    out.userData.baked = true;
    root.add(out);
  }
  for (const o of gone) { o.parent.remove(o); if (!o.geometry.userData.shared) o.geometry.dispose(); }
  return root;
}
