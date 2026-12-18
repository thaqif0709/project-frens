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
  const key = color + JSON.stringify(opts || {});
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
