// Things out on the water: chunky rock formations (they close in when the ship drifts off course),
// buoys and driftwood sliding past, fish that jump now and then, and birds wheeling far away.
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, rng, fbm3, bake } from './util.js';
import { surfMaterial, surfRibbon, swellAt } from './ocean.js';

// One stylised boulder: a rounded lump with a few flat cuts, slightly noisy, coloured by height
// (dark and mossy at the waterline with pale barnacle speckles, sun-bleached on top).
// `sx, sy, sz` are its size in metres; `water` is the height of the sea in its own space.
export function boulder(seed, sx, sy, sz, opts) {
  opts = opts || {};
  const r = rng(seed * 977 + 13);
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position;
  const cuts = [];
  for (let i = 0; i < 6; i++) {
    const d = new THREE.Vector3(r() - 0.5, (r() - 0.35) * 0.9, r() - 0.5).normalize();
    cuts.push([d, 0.62 + r() * 0.26]);
  }
  const v = new THREE.Vector3();
  const base = new THREE.Color(opts.color || '#8b8f8a'), top = new THREE.Color(opts.top || '#b9b7a8');
  const moss = new THREE.Color(opts.moss || '#5d7a4e'), wet = new THREE.Color(opts.wet || '#4d5558'), barnacle = new THREE.Color('#d9d6c4');
  const c = new THREE.Color();
  const colors = [];
  const water = opts.water === undefined ? -1e9 : opts.water;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [d, h] of cuts) { const over = v.dot(d) - h; if (over > 0) v.addScaledVector(d, -over); }
    const n = fbm3(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7);
    v.multiplyScalar(0.86 + n * 0.3);
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.3; // sits flat
    v.set(v.x * sx, v.y * sy, v.z * sz);
    p.setXYZ(i, v.x, v.y, v.z);
    const up = Math.min(1, Math.max(0, v.y / (sy * 0.9)));
    c.copy(base).lerp(top, up * up);
    const above = v.y - water; // metres above the sea
    if (above < 1.1) {
      c.lerp(moss, Math.max(0, 1 - above / 1.1) * 0.7);
      if (above < 0.4) c.lerp(wet, 0.75);
      else if (fbm3(v.x * 6, v.y * 6, v.z * 6 + seed) > 0.56) c.lerp(barnacle, 0.6);
    }
    c.offsetHSL(0, 0, (fbm3(v.x * 2.5 + 9, v.y * 2.5, v.z * 2.5) - 0.5) * 0.08);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return mesh(geo, mat('#ffffff', { vertexColors: true, flatShading: true, roughness: 0.95 }), { cast: opts.cast !== false });
}

// A formation of boulders standing in the sea, with a foam ribbon lapping around it.
function seaRocks(seed, ocean) {
  const r = rng(seed * 31 + 5);
  const g = new THREE.Group();
  const kind = seed % 4;
  let radius = 3;
  const add = (x, z, sx, sy, sz, ry) => {
    const b = boulder(seed * 10 + g.children.length, sx, sy, sz, { water: 0.4, cast: false });
    b.position.set(x, -0.4, z); b.rotation.y = ry;
    g.add(b);
  };
  if (kind === 0) { // one big dome with two pups
    add(0, 0, 3.6, 3.6, 3.2, r() * 6); add(3.6, 1.2, 1.7, 1.6, 1.6, r() * 6); add(-2.6, -2.4, 1.3, 1.0, 1.4, r() * 6); radius = 4.6;
  } else if (kind === 1) { // a leaning stack
    add(0, 0, 2.3, 6.0, 2.2, r() * 6); add(2.1, 0.6, 1.9, 3.2, 1.8, r() * 6); add(-1.6, 1.8, 1.4, 1.3, 1.6, r() * 6); radius = 3.6;
    g.children[0].rotation.z = 0.14;
  } else if (kind === 2) { // low slabs
    add(0, 0, 4.4, 1.7, 3.0, r() * 6); add(2.4, -1.8, 2.4, 1.2, 2.0, r() * 6); add(-3.0, 1.6, 1.8, 0.9, 1.5, r() * 6); radius = 4.9;
  } else { // twin teeth
    add(-1.6, 0, 2.2, 4.2, 2.0, r() * 6); add(1.9, 0.5, 2.0, 2.9, 2.2, r() * 6); add(0.2, -2.3, 1.4, 1.1, 1.3, r() * 6); radius = 4.0;
  }
  bake(g);
  const shore = [];
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; shore.push([Math.cos(a) * radius * (0.9 + r() * 0.16), Math.sin(a) * radius * (0.82 + r() * 0.16)]); }
  const foam = new THREE.Mesh(surfRibbon(shore, 0, 0, 1.6, 2.1), surfMaterial(ocean));
  foam.frustumCulled = false;
  foam.renderOrder = 2;
  g.add(foam);
  return g;
}

function buoy(color) {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.55, 0.42, 0.5, 14), mat(color), { y: 0.1 }));
  g.add(mesh(cyl(0.57, 0.57, 0.12, 14), mat('#f4f1e8'), { y: 0.3 }));
  g.add(mesh(new THREE.ConeGeometry(0.42, 1.1, 10), mat(color), { y: 0.95 }));
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; g.add(mesh(cyl(0.025, 0.025, 1.0, 5), mat('#3b3f46'), { x: Math.cos(a) * 0.28, y: 1.2, z: Math.sin(a) * 0.28, rz: Math.cos(a) * 0.2, rx: -Math.sin(a) * 0.2 })); }
  g.add(mesh(cyl(0.16, 0.16, 0.06, 8), mat('#3b3f46'), { y: 1.7 }));
  g.add(mesh(sph(0.13, 10, 8), new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd24a', emissiveIntensity: 2 }), { y: 1.86, cast: false }));
  return bake(g);
}

function driftwood(kind) {
  const g = new THREE.Group();
  if (kind === 0) {
    g.add(mesh(cyl(0.16, 0.2, 2.6, 8), mat('#8a6a45'), { rz: Math.PI / 2, y: 0.02 }));
    g.add(mesh(cyl(0.07, 0.09, 0.7, 6), mat('#7a5c3a'), { x: 0.5, y: 0.2, rz: 0.9 }));
    g.add(mesh(cyl(0.2, 0.2, 0.02, 8), mat('#c9a878'), { x: 1.3, y: 0.02, rz: Math.PI / 2 }));
  } else if (kind === 1) {
    for (let i = 0; i < 3; i++) g.add(mesh(box(1.9, 0.07, 0.3), mat(i % 2 ? '#b98a58' : '#a67a4b'), { z: i * 0.34 - 0.34, y: 0.02, ry: (i - 1) * 0.05 }));
    g.add(mesh(box(0.14, 0.06, 1.0), mat('#7a5630'), { x: -0.5, y: 0.08 }));
    g.add(mesh(box(0.14, 0.06, 1.0), mat('#7a5630'), { x: 0.5, y: 0.08 }));
  } else {
    g.add(mesh(cyl(0.34, 0.34, 0.8, 12), mat('#a8703c'), { rz: Math.PI / 2, y: 0.05 }));
    for (const x of [-0.25, 0.25]) g.add(mesh(new THREE.TorusGeometry(0.345, 0.025, 5, 14), mat('#4b4f56'), { x, y: 0.05, ry: Math.PI / 2 }));
  }
  return bake(g);
}

function fish(color) {
  const g = new THREE.Group();
  g.add(mesh(sph(0.3, 10, 8), mat(color, { roughness: 0.35 }), { s: [0.5, 0.75, 1.6] }));
  g.add(mesh(sph(0.3, 10, 6), mat('#f4f7f8', { roughness: 0.35 }), { y: -0.05, s: [0.46, 0.6, 1.5] }));
  g.add(mesh(new THREE.ConeGeometry(0.22, 0.32, 4), mat(color), { z: -0.58, rx: Math.PI / 2, s: [0.25, 1, 1.5] }));
  g.add(mesh(new THREE.ConeGeometry(0.12, 0.24, 4), mat(color), { y: 0.24, z: -0.05, rx: -0.5, s: [0.25, 1, 1] }));
  for (const s of [-1, 1]) g.add(mesh(sph(0.035, 6, 4), mat('#151515'), { x: s * 0.12, y: 0.05, z: 0.34 }));
  return bake(g);
}

export function createScenery(ocean, effects) {
  const group = new THREE.Group();
  const r = rng(9);
  const ou = ocean.material.uniforms;

  // ---- rocks: two rows that slide in towards the hull as the ship drifts that way
  const rocks = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const g = seaRocks(i + (s > 0 ? 7 : 0) + 1, ocean);
      g.rotation.y = r() * 6;
      const rock = { g, s, x: -105 + i * 30 + r() * 10, off: r() * 10 };
      rocks.push(rock);
      group.add(g);
    }
  }
  let rockZ = { '-1': -64, 1: 64 };

  // ---- flotsam: buoys and driftwood that slide astern as we sail
  const floats = [];
  const addFloat = (obj, z, bob, spin) => { const f = { obj, x: -90 + r() * 180, z, bob, spin, ph: r() * 6 }; floats.push(f); group.add(obj); };
  addFloat(buoy('#e4572e'), -15, 1, 0);
  addFloat(buoy('#2a9d8f'), 19, 1, 0);
  addFloat(driftwood(0), -24, 0.6, 0.3);
  addFloat(driftwood(1), 13.5, 0.6, -0.2);
  addFloat(driftwood(2), -11.5, 0.8, 0.5);
  addFloat(driftwood(0), 30, 0.6, 0.1);

  // ---- fish that leap out of the water
  const jumpers = ['#4dabf7', '#ffa94d', '#74c0fc'].map((c, i) => {
    const obj = fish(c); obj.visible = false; group.add(obj);
    return { obj, wait: 2 + i * 3 + r() * 4, t: 0, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 3, high: 1.3 };
  });

  // ---- distant birds: one tiny mesh, wings flapped by moving a few vertices
  const BIRDS = 7;
  const birdPos = new Float32Array(BIRDS * 12 * 3);
  const birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute('position', new THREE.BufferAttribute(birdPos, 3));
  const birds = new THREE.Mesh(birdGeo, new THREE.MeshBasicMaterial({ color: '#4a5560', side: THREE.DoubleSide, fog: true }));
  birds.frustumCulled = false;
  group.add(birds);
  const flock = Array.from({ length: BIRDS }, (_, i) => ({ a: r() * 6.28, rad: 55 + r() * 60, h: 22 + r() * 22, sp: (0.05 + r() * 0.04) * (i % 2 ? 1 : -1), ph: r() * 6, size: 1.1 + r() * 0.7, cx: (r() - 0.5) * 80, cz: (r() - 0.5) * 80 }));
  const setTri = (o, ax, ay, az, bx, by, bz, cx, cy, cz) => { birdPos.set([ax, ay, az, bx, by, bz, cx, cy, cz], o); };

  const tmp = new THREE.Vector3();
  const update = (state, seaSpeed, dt, t) => {
    const sailing = state.phase === 'sailing';
    const drift = seaSpeed * 6.5 * dt;
    const swell = ou.uSwell.value, ox = ou.uOffset.value.x, oz = ou.uOffset.value.y;
    const sea = (x, z) => swellAt(x + ox, z + oz, t, swell);

    // rocks
    for (const s of [-1, 1]) {
      // offCourse < 0 = drifting to port (-Z)
      const nearK = sailing ? Math.max(0, (state.offCourse * s - 0.45) / 0.55) : 0;
      const target = s * (64 - nearK * 47);
      rockZ[s] += (target - rockZ[s]) * Math.min(1, dt * 1.5);
    }
    for (const k of rocks) {
      k.x -= drift;
      if (k.x < -105) k.x += 210;
      const z = rockZ[k.s] + k.s * k.off;
      // rise out of the haze at the ends of the row instead of popping in
      const edge = Math.min(1, (105 - Math.abs(k.x)) / 14);
      k.g.scale.setScalar(0.25 + 0.75 * edge * edge * (3 - 2 * edge));
      k.g.position.set(k.x, 0, z);
    }
    // flotsam
    for (const f of floats) {
      f.x -= drift;
      if (f.x < -100) { f.x += 200; }
      const y = sea(f.x, f.z);
      f.obj.position.set(f.x, y - 0.02, f.z);
      f.obj.rotation.set(Math.sin(t * 1.1 + f.ph) * 0.12 * f.bob, f.ph + t * 0.05 * f.spin, Math.cos(t * 0.9 + f.ph) * 0.12 * f.bob);
      // do not float through a docked island
      f.obj.visible = !(state.phase === 'docked' && f.z > 6 && Math.abs(f.x) < 40);
    }
    // jumping fish
    for (const j of jumpers) {
      if (j.t > 0) {
        j.t += dt / 1.05;
        const k = Math.min(1, j.t - 1e-3);
        tmp.copy(j.from).addScaledVector(j.dir, j.len * k);
        tmp.x -= drift * 0; // the arc is short; ignore drift while airborne
        tmp.y = Math.sin(k * Math.PI) * j.high - 0.25;
        j.obj.position.copy(tmp);
        j.obj.rotation.set(0, Math.atan2(j.dir.x, j.dir.z), 0);
        j.obj.rotateX(-Math.cos(k * Math.PI) * 1.1);
        if (j.t >= 1) { j.t = 0; j.obj.visible = false; j.wait = 5 + Math.random() * 9; effects.splash(tmp.setY(0.12), 0.45); }
      } else if ((j.wait -= dt) <= 0) {
        const a = Math.random() * Math.PI * 2, d = 11 + Math.random() * 15;
        j.from.set(Math.cos(a) * d * 1.3 + 2, 0, Math.sin(a) * d);
        if (state.phase === 'docked' && j.from.z > 4) j.from.z = -j.from.z;
        const h = Math.random() * Math.PI * 2;
        j.dir.set(Math.cos(h), 0, Math.sin(h));
        j.len = 2.2 + Math.random() * 1.6; j.high = 1.0 + Math.random() * 0.8;
        j.t = 1e-3; j.obj.visible = true;
        effects.splash(tmp.copy(j.from).setY(0.12), 0.45);
      }
    }
    // birds
    flock.forEach((b, i) => {
      b.a += b.sp * dt;
      const x = b.cx + Math.cos(b.a) * b.rad, z = b.cz + Math.sin(b.a) * b.rad, y = b.h + Math.sin(t * 0.3 + b.ph) * 2;
      const fx = -Math.sin(b.a) * Math.sign(b.sp), fz = Math.cos(b.a) * Math.sign(b.sp); // heading
      const rx = fz, rz = -fx; // to the bird's right
      const flap = Math.sin(t * 5.5 + b.ph) * 0.55 * b.size, S = b.size;
      const o = i * 36;
      // each wing: two triangles (inner + tip) so the wing bends
      for (const side of [-1, 1]) {
        const k = o + (side > 0 ? 18 : 0);
        const mx = x + rx * side * S * 0.9, mz = z + rz * side * S * 0.9, my = y + flap * 0.55;
        const tx = x + rx * side * S * 1.9 - fx * S * 0.25, tz = z + rz * side * S * 1.9 - fz * S * 0.25, ty = y + flap * 0.35 - Math.abs(flap) * 0.3;
        setTri(k, x + fx * S * 0.35, y, z + fz * S * 0.35, x - fx * S * 0.3, y, z - fz * S * 0.3, mx, my, mz);
        setTri(k + 9, mx + fx * S * 0.22, my, mz + fz * S * 0.22, mx - fx * S * 0.2, my, mz - fz * S * 0.2, tx, ty, tz);
      }
    });
    birdGeo.attributes.position.needsUpdate = true;
  };

  return { group, update };
}
