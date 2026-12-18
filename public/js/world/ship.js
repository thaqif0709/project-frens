// The ship itself: lofted plank hull, deck, bulwark and rope railing, stern cabin (the galley),
// mast with sail and flag, bunting, lanterns, barrels and other deck clutter.
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, rng } from './util.js';
import { woodTexture, sailTexture, stripeTexture, labelTexture } from './textures.js';

export const DECK_Y = 0; // deck surface, in ship-local space
export const SHIP_FLOAT = 1.15; // how high the deck rides above the water

// Top-down outline of the hull (x = towards the bow, z = starboard), one side only.
const HALF = [
  [-13.2, 0], [-13.1, 2.4], [-12.5, 4.3], [-11.0, 5.15], [-8.0, 5.45], [0, 5.5], [6.0, 5.3],
  [8.5, 4.85], [10.5, 3.8], [12.3, 2.1], [13.5, 0.6], [13.8, 0],
];

function outline(samples) {
  const pts = [];
  for (const [x, z] of HALF) pts.push(new THREE.Vector3(x, 0, -z)); // port side, stern to bow
  for (let i = HALF.length - 2; i > 0; i--) pts.push(new THREE.Vector3(HALF[i][0], 0, HALF[i][1])); // starboard, bow to stern
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.35);
  return curve.getSpacedPoints(samples).slice(0, samples).map((p) => [p.x, p.z]);
}

// Move every outline point inwards (positive d) along its normal.
function inset(ring, d) {
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n];
    let tx = b[0] - a[0], tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    // outline runs stern -> bow along port (z<0) then back along starboard, so inward is (-tz, tx)
    return [p[0] - tz * d, p[1] + tx * d];
  });
}

// Skin a closed tube through a list of rings: [{pts:[[x,z]...], y}]
function loft(rings, uScale, vScale) {
  const n = rings[0].pts.length;
  const pos = [], uv = [], idx = [];
  const per = [0];
  for (let i = 0; i < n; i++) {
    const a = rings[0].pts[i], b = rings[0].pts[(i + 1) % n];
    per.push(per[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  let v = 0;
  rings.forEach((ring, r) => {
    if (r > 0) {
      const p0 = rings[r - 1].pts[Math.floor(n / 4)], p1 = ring.pts[Math.floor(n / 4)];
      v += Math.hypot(ring.y - rings[r - 1].y, p1[1] - p0[1], p1[0] - p0[0]);
    }
    for (let i = 0; i <= n; i++) {
      const p = ring.pts[i % n];
      pos.push(p[0], ring.y, p[1]);
      uv.push(per[i] * uScale, v * vScale);
    }
  });
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const scaled = (ring, sx, sz, dx) => ring.map((p) => [p[0] * sx + (dx || 0), p[1] * sz]);

// A thin cylinder between two points (ropes, stays, spars).
export function rod(a, b, radius, material) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = mesh(cyl(radius, radius, d.length(), 6), material);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

export function barrel(scale) {
  const g = new THREE.Group();
  const profile = [[0.0, 0], [0.34, 0], [0.4, 0.25], [0.42, 0.5], [0.4, 0.75], [0.34, 1.0], [0.0, 1.0]].map((p) => new THREE.Vector2(p[0], p[1]));
  g.add(mesh(new THREE.LatheGeometry(profile, 18), mat('#a8703c', { map: barrelTex() })));
  for (const [y, r] of [[0.14, 0.375], [0.5, 0.425], [0.86, 0.375]]) {
    g.add(mesh(new THREE.TorusGeometry(r, 0.022, 6, 20), mat('#4b4f56', { metalness: 0.6, roughness: 0.45 }), { y, rx: Math.PI / 2 }));
  }
  g.add(mesh(cyl(0.33, 0.33, 0.02, 18), mat('#8f5c2e'), { y: 0.985 }));
  g.scale.setScalar(scale || 1);
  return g;
}
let _barrelTex = null;
function barrelTex() {
  if (!_barrelTex) { _barrelTex = stripeTexture('#a8703c', '#96622f', 14, true); _barrelTex.repeat.set(1, 1); }
  return _barrelTex;
}

export function lantern() {
  const g = new THREE.Group();
  const metal = mat('#3b3f46', { metalness: 0.6, roughness: 0.4 });
  g.add(mesh(cyl(0.11, 0.13, 0.04, 8), metal, { y: 0 }));
  g.add(mesh(cyl(0.13, 0.11, 0.04, 8), metal, { y: 0.3 }));
  g.add(mesh(new THREE.ConeGeometry(0.12, 0.1, 8), metal, { y: 0.37 }));
  g.add(mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 10), metal, { y: 0.45 }));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    g.add(mesh(cyl(0.01, 0.01, 0.28, 4), metal, { x: Math.cos(a) * 0.11, z: Math.sin(a) * 0.11, y: 0.15 }));
  }
  const glow = new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb13b', emissiveIntensity: 2.2, roughness: 0.3 });
  const flame = mesh(sph(0.075, 10, 8), glow, { y: 0.15, s: [1, 1.3, 1], cast: false });
  g.add(flame);
  g.userData.glow = glow;
  return g;
}

export function createShip() {
  const ship = new THREE.Group();
  const blockers = []; // things the third-person camera must not sit behind
  const animated = { flags: [], lanterns: [] };
  const r = rng(2024);

  const N = 132;
  const top = outline(N);
  const inner = inset(top, 0.26);

  // ------------------------------------------------------------ hull
  const hullWood = woodTexture('#9a6233', 5, 3);
  const upper = loft([
    { pts: inset(top, -0.04), y: 0.62 },
    { pts: top, y: 0.3 },
    { pts: scaled(top, 0.992, 0.975), y: -0.45 },
  ], 0.22, 0.8);
  ship.add(mesh(upper, mat('#ffffff', { map: hullWood, roughness: 0.75 })));
  const stripe = loft([
    { pts: scaled(top, 0.994, 0.98), y: -0.42 },
    { pts: scaled(top, 0.992, 0.972), y: -0.62 },
  ], 0.2, 1);
  ship.add(mesh(stripe, mat('#f6ecd4', { roughness: 0.6 })));
  const lower = loft([
    { pts: scaled(top, 0.991, 0.97), y: -0.6 },
    { pts: scaled(top, 0.96, 0.86), y: -1.4 },
    { pts: scaled(top, 0.9, 0.55), y: -2.2 },
    { pts: scaled(top, 0.84, 0.08), y: -2.7 },
  ], 0.2, 1);
  ship.add(mesh(lower, mat('#1f6f78', { roughness: 0.7 })));
  // rubbing strake just under the rail
  const strake = loft([
    { pts: inset(top, -0.09), y: 0.34 },
    { pts: inset(top, -0.09), y: 0.22 },
    { pts: top, y: 0.2 },
  ], 0.2, 1);
  ship.add(mesh(strake, mat('#5e3a1c')));
  const strakeTop = loft([{ pts: top, y: 0.34 }, { pts: inset(top, -0.09), y: 0.34 }], 0.2, 1);
  ship.add(mesh(strakeTop, mat('#5e3a1c')));

  // inside of the bulwark + cap rail
  const bulwark = loft([{ pts: inner, y: 0 }, { pts: inner, y: 0.62 }], 0.22, 0.8);
  ship.add(mesh(bulwark, mat('#b57a45', { map: woodTexture('#b57a45', 3, 8), roughness: 0.8 })));
  const cap = loft([
    { pts: inset(top, 0.32), y: 0.6 }, { pts: inset(top, 0.32), y: 0.68 },
    { pts: inset(top, -0.08), y: 0.68 }, { pts: inset(top, -0.08), y: 0.6 },
  ], 0.2, 1);
  ship.add(mesh(cap, mat('#6b4423', { roughness: 0.6 })));

  // ------------------------------------------------------------ deck
  const shape = new THREE.Shape();
  inset(top, 0.2).forEach((p, i) => (i ? shape.lineTo(p[0], -p[1]) : shape.moveTo(p[0], -p[1])));
  const deckGeo = new THREE.ShapeGeometry(shape);
  deckGeo.rotateX(-Math.PI / 2);
  const deckTex = woodTexture('#d9a86a', 8, 5);
  deckTex.repeat.set(1 / 4.2, 1 / 3.2);
  const deck = mesh(deckGeo, mat('#ffffff', { map: deckTex, roughness: 0.85 }), { y: DECK_Y, cast: false });
  ship.add(deck);
  // cargo hatch grating (purely decorative, flush with the deck)
  const hatch = new THREE.Group();
  hatch.add(mesh(box(1.9, 0.05, 1.5), mat('#7a4d28'), { y: 0.02, cast: false }));
  for (let i = 0; i < 7; i++) hatch.add(mesh(box(1.7, 0.03, 0.07), mat('#4a2d14'), { y: 0.05, z: -0.6 + i * 0.2, cast: false }));
  for (let i = 0; i < 6; i++) hatch.add(mesh(box(0.07, 0.035, 1.3), mat('#5d3a1c'), { y: 0.052, x: -0.75 + i * 0.3, cast: false }));
  hatch.position.set(5.6, 0, -0.6);
  ship.add(hatch);

  // ------------------------------------------------------------ rope railing on posts
  const railPts = inset(top, 0.12);
  const postMat = mat('#6b4423');
  const ropeMat = mat('#d8c08a', { roughness: 1 });
  const inGap = (p) => (p[1] > 3 && p[0] > 3.6 && p[0] < 7.1) || p[0] < -8.6; // gangway + cabin
  let run = [];
  const flush = () => {
    if (run.length > 2) {
      const curve = new THREE.CatmullRomCurve3(run);
      ship.add(mesh(new THREE.TubeGeometry(curve, run.length * 3, 0.03, 5), ropeMat));
      const low = run.map((v) => new THREE.Vector3(v.x, v.y - 0.24, v.z));
      ship.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(low), run.length * 3, 0.024, 5), ropeMat));
    }
    run = [];
  };
  for (let i = 0; i <= N; i++) {
    const p = railPts[i % N];
    if (inGap(p)) { flush(); continue; }
    const isPost = i % 6 === 0;
    if (isPost) {
      ship.add(mesh(cyl(0.05, 0.06, 0.62, 8), postMat, { x: p[0], y: 0.98, z: p[1] }));
      ship.add(mesh(sph(0.075, 8, 6), postMat, { x: p[0], y: 1.31, z: p[1] }));
    }
    if (i % 3 === 0) run.push(new THREE.Vector3(p[0], isPost ? 1.2 : 1.11, p[1]));
  }
  flush();

  // ------------------------------------------------------------ stern cabin (the galley)
  const cabin = new THREE.Group();
  cabin.position.set(-10.6, 0, 0);
  const wallTex = woodTexture('#efe0bd', 6, 12);
  wallTex.rotation = Math.PI / 2;
  const walls = mesh(box(3.4, 1.5, 7.4), mat('#ffffff', { map: wallTex }), { y: 0.75 });
  cabin.add(walls);
  blockers.push(walls);
  for (const [x, z] of [[1.72, 3.72], [1.72, -3.72], [-1.72, 3.72], [-1.72, -3.72]]) cabin.add(mesh(box(0.16, 1.55, 0.16), mat('#6b4423'), { x, y: 0.77, z }));
  cabin.add(mesh(box(3.5, 0.14, 7.5), mat('#6b4423'), { y: 0.07 }));
  // pitched roof with a ridge along the ship
  const roofTex = stripeTexture('#2a9d8f', '#238377', 10, true);
  roofTex.repeat.set(2, 1);
  const roofMat = mat('#ffffff', { map: roofTex, roughness: 0.7 });
  for (const s of [-1, 1]) {
    const slab = mesh(box(4.1, 0.12, 4.15), roofMat, { y: 1.74, z: s * 1.98, rx: s * 0.13 });
    cabin.add(slab);
    blockers.push(slab);
  }
  cabin.add(mesh(box(4.2, 0.12, 0.2), mat('#1c6b61'), { y: 2.02 }));
  // door, portholes, sign
  cabin.add(mesh(box(0.08, 1.2, 0.9), mat('#7a4d28', { map: woodTexture('#7a4d28', 4, 9) }), { x: 1.72, y: 0.62 }));
  cabin.add(mesh(sph(0.05, 8, 6), mat('#e0b040', { metalness: 0.7, roughness: 0.3 }), { x: 1.8, y: 0.62, z: 0.3 }));
  const glass = new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffcf70', emissiveIntensity: 0.9, roughness: 0.2 });
  for (const z of [-2.2, 2.2]) {
    cabin.add(mesh(new THREE.TorusGeometry(0.3, 0.06, 8, 20), mat('#e0b040', { metalness: 0.7, roughness: 0.3 }), { x: 1.72, y: 0.9, z, ry: Math.PI / 2 }));
    cabin.add(mesh(cyl(0.28, 0.28, 0.04, 20), glass, { x: 1.71, y: 0.9, z, rz: Math.PI / 2, cast: false }));
    cabin.add(mesh(box(0.05, 0.58, 0.04), mat('#e0b040', { metalness: 0.7, roughness: 0.3 }), { x: 1.74, y: 0.9, z }));
    cabin.add(mesh(box(0.05, 0.04, 0.58), mat('#e0b040', { metalness: 0.7, roughness: 0.3 }), { x: 1.74, y: 0.9, z }));
  }
  const sign = mesh(new THREE.PlaneGeometry(1.5, 0.36), new THREE.MeshStandardMaterial({ map: labelTexture('THE GALLEY', '#12344d', '#ffd43b', 384, 96), roughness: 0.6 }), { x: 1.78, y: 1.34, ry: Math.PI / 2, cast: false });
  cabin.add(sign);
  // life ring
  const ring = new THREE.Group();
  ring.add(mesh(new THREE.TorusGeometry(0.3, 0.09, 8, 20), mat('#f4f4f0')));
  for (let i = 0; i < 4; i++) ring.add(mesh(new THREE.TorusGeometry(0.3, 0.094, 8, 5, 0.5), mat('#e4572e'), { rz: (i / 4) * Math.PI * 2 }));
  ring.position.set(1.8, 0.8, -3.1); ring.rotation.y = Math.PI / 2;
  cabin.add(ring);
  // chimney
  cabin.add(mesh(cyl(0.16, 0.18, 1.0, 10), mat('#4b4f56', { metalness: 0.5, roughness: 0.5 }), { x: -0.6, y: 2.25, z: 2.2 }));
  cabin.add(mesh(new THREE.ConeGeometry(0.28, 0.2, 10), mat('#3b3f46', { metalness: 0.5, roughness: 0.5 }), { x: -0.6, y: 2.95, z: 2.2 }));
  // lanterns on brackets at the front corners
  for (const z of [-3.3, 3.3]) {
    cabin.add(mesh(box(0.5, 0.05, 0.05), mat('#3b3f46'), { x: 1.95, y: 1.42, z }));
    const l = lantern();
    l.position.set(2.15, 0.93, z);
    cabin.add(l);
    animated.lanterns.push(l);
  }
  // stern flagpole with a pennant
  cabin.add(mesh(cyl(0.05, 0.07, 3.2, 8), mat('#6b4423'), { x: -1.9, y: 3.1 }));
  cabin.add(mesh(sph(0.09, 8, 6), mat('#e0b040', { metalness: 0.7, roughness: 0.3 }), { x: -1.9, y: 4.75 }));
  ship.add(cabin);

  // ------------------------------------------------------------ mast, sail, crow's nest
  const MAST_X = 10.1;
  const mastMat = mat('#8a5a2b', { map: woodTexture('#8a5a2b', 3, 21) });
  const mast = mesh(cyl(0.16, 0.24, 11.5, 12), mastMat, { x: MAST_X, y: 5.75 });
  ship.add(mast);
  blockers.push(mast);
  ship.add(mesh(cyl(0.34, 0.38, 0.35, 12), mat('#5e3a1c'), { x: MAST_X, y: 0.17 }));
  for (const y of [1.2, 2.4]) ship.add(mesh(new THREE.TorusGeometry(0.235, 0.03, 6, 14), mat('#4b4f56', { metalness: 0.6, roughness: 0.4 }), { x: MAST_X, y, rx: Math.PI / 2 }));
  // yards
  ship.add(mesh(cyl(0.09, 0.09, 7.8, 8), mastMat, { x: MAST_X + 0.2, y: 8.3, rx: Math.PI / 2 }));
  ship.add(mesh(cyl(0.07, 0.07, 7.2, 8), mastMat, { x: MAST_X + 0.2, y: 3.75, rx: Math.PI / 2 }));
  // sail: a billowing sheet between the yards
  const sailGeo = new THREE.PlaneGeometry(7.2, 4.4, 14, 10);
  const sp = sailGeo.attributes.position;
  const sailBase = new Float32Array(sp.array);
  const sailMesh = mesh(sailGeo, new THREE.MeshStandardMaterial({ map: sailTexture(), side: THREE.DoubleSide, roughness: 0.95 }), { x: MAST_X + 0.3, y: 6.02, ry: Math.PI / 2 });
  ship.add(sailMesh);
  sailGeo.computeBoundingSphere();
  sailGeo.boundingSphere.radius += 1;
  blockers.push(sailMesh);
  // crow's nest
  const nest = new THREE.Group();
  nest.add(mesh(cyl(0.6, 0.5, 0.08, 14), mat('#6b4423')));
  nest.add(mesh(new THREE.CylinderGeometry(0.62, 0.55, 0.55, 14, 1, true), mat('#9a6233', { side: THREE.DoubleSide, map: barrelTex() }), { y: 0.3 }));
  nest.add(mesh(new THREE.TorusGeometry(0.62, 0.035, 6, 16), mat('#4b4f56', { metalness: 0.6 }), { y: 0.57, rx: Math.PI / 2 }));
  nest.position.set(MAST_X, 9.2, 0);
  ship.add(nest);
  ship.add(mesh(sph(0.12, 8, 6), mat('#e0b040', { metalness: 0.7, roughness: 0.3 }), { x: MAST_X, y: 11.55 }));

  // flag at the mast head and pennant at the stern (both ripple in update())
  const makeFlag = (w, h, tex, x, y, z) => {
    const g = new THREE.PlaneGeometry(w, h, 10, 4);
    g.translate(-w / 2, 0, 0); // hoist at the origin, fly towards -X (wind from ahead as we sail)
    const m = mesh(g, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 }), { x, y, z, cast: false });
    m.userData.base = new Float32Array(g.attributes.position.array);
    m.userData.w = w;
    animated.flags.push(m);
    ship.add(m);
  };
  makeFlag(1.9, 1.0, stripeTexture('#e4572e', '#ffd43b', 4, false), MAST_X - 0.05, 10.9, 0);
  makeFlag(1.3, 0.6, stripeTexture('#2a9d8f', '#f6ecd4', 3, false), -12.55, 4.35, 0);

  // standing rigging
  const stay = mat('#3a3027', { roughness: 1 });
  const mastTop = new THREE.Vector3(MAST_X, 10.6, 0);
  ship.add(rod(mastTop, new THREE.Vector3(16.6, 2.0, 0), 0.025, stay));
  for (const z of [-1, 1]) {
    ship.add(rod(new THREE.Vector3(MAST_X, 9.0, 0), new THREE.Vector3(8.6, 0.68, z * 4.7), 0.025, stay));
    ship.add(rod(new THREE.Vector3(MAST_X, 9.0, 0), new THREE.Vector3(11.6, 0.68, z * 2.7), 0.025, stay));
    ship.add(rod(new THREE.Vector3(MAST_X + 0.2, 3.75, z * 3.5), new THREE.Vector3(9.0, 0.68, z * 4.55), 0.02, ropeMat));
  }
  // bowsprit
  ship.add(rod(new THREE.Vector3(12.4, 0.75, 0), new THREE.Vector3(17.0, 2.1, 0), 0.11, mastMat));

  // bunting from the mast down to the stern flagpole
  const bunt = new THREE.QuadraticBezierCurve3(new THREE.Vector3(MAST_X, 8.9, 0), new THREE.Vector3(-1, 4.3, 0), new THREE.Vector3(-12.5, 4.7, 0));
  ship.add(mesh(new THREE.TubeGeometry(bunt, 40, 0.015, 4), stay, { cast: false }));
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.16, 0, 0, 0.16, 0, 0, 0, -0.36, 0], 3));
  tri.computeVertexNormals();
  const buntColors = ['#e4572e', '#ffd43b', '#2a9d8f', '#f6ecd4', '#4dabf7'];
  for (let i = 1; i < 30; i++) {
    const p = bunt.getPoint(i / 30);
    const f = mesh(tri, mat(buntColors[i % 5], { side: THREE.DoubleSide }), { x: p.x, y: p.y - 0.02, z: p.z, cast: false });
    f.userData.phase = i;
    animated.flags.push(f);
    ship.add(f);
  }

  // ------------------------------------------------------------ foredeck clutter
  const b1 = barrel(1); b1.position.set(9.0, 0, 3.35); ship.add(b1);
  const b2 = barrel(0.85); b2.position.set(9.85, 0, 2.9); ship.add(b2);
  const b3 = barrel(0.85); b3.position.set(9.3, 0, 2.5); b3.rotation.y = 1; ship.add(b3);
  const crateTex = woodTexture('#b98550', 4, 31);
  const cargo = (x, y, z, s, ry) => {
    const g = new THREE.Group();
    g.add(mesh(box(1, 1, 1), mat('#ffffff', { map: crateTex })));
    for (const [ex, ez] of [[0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5]]) g.add(mesh(box(0.1, 1.04, 0.1), mat('#7a4d28'), { x: ex, z: ez }));
    for (const ey of [0.48, -0.48]) { g.add(mesh(box(1.06, 0.09, 0.09), mat('#7a4d28'), { y: ey, z: 0.5 })); g.add(mesh(box(1.06, 0.09, 0.09), mat('#7a4d28'), { y: ey, z: -0.5 })); g.add(mesh(box(0.09, 0.09, 1.06), mat('#7a4d28'), { y: ey, x: 0.5 })); g.add(mesh(box(0.09, 0.09, 1.06), mat('#7a4d28'), { y: ey, x: -0.5 })); }
    g.position.set(x, y, z); g.scale.setScalar(s); g.rotation.y = ry;
    ship.add(g);
  };
  cargo(9.2, 0.45, -3.2, 0.9, 0.2);
  cargo(10.15, 0.36, -2.7, 0.72, -0.4);
  cargo(9.25, 1.2, -3.15, 0.6, 0.7);
  // coiled rope
  for (let i = 0; i < 4; i++) ship.add(mesh(new THREE.TorusGeometry(0.42 - i * 0.07, 0.05, 6, 18), ropeMat, { x: 11.6, y: 0.05 + i * 0.07, z: 0.9, rx: Math.PI / 2 }));
  // anchor leaning in the bow
  const anchor = new THREE.Group();
  const iron = mat('#3b3f46', { metalness: 0.7, roughness: 0.45 });
  anchor.add(mesh(cyl(0.05, 0.05, 1.1, 8), iron, { y: 0.55 }));
  anchor.add(mesh(new THREE.TorusGeometry(0.12, 0.035, 6, 12), iron, { y: 1.2 }));
  anchor.add(mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 16, Math.PI), iron, { y: 0.42, rz: Math.PI }));
  anchor.add(mesh(cyl(0.04, 0.04, 0.6, 6), iron, { y: 0.95, rz: Math.PI / 2 }));
  for (const s of [-1, 1]) anchor.add(mesh(new THREE.ConeGeometry(0.09, 0.2, 4), iron, { x: s * 0.42, y: 0.5 }));
  anchor.position.set(12.25, 0.05, -0.7); anchor.rotation.set(0.1, 0.6, -0.35);
  ship.add(anchor);
  // lantern post at the bow
  ship.add(mesh(cyl(0.05, 0.06, 1.7, 8), postMat, { x: 12.9, y: 0.85, z: 0 }));
  const bowLamp = lantern(); bowLamp.position.set(12.9, 1.72, 0); ship.add(bowLamp); animated.lanterns.push(bowLamp);

  // ------------------------------------------------------------ per-frame animation
  const update = (t) => {
    // sail breathes in the wind
    for (let i = 0; i < sp.count; i++) {
      const x = sailBase[i * 3], y = sailBase[i * 3 + 1];
      const u = x / 3.6, v = y / 2.2;
      const belly = (1 - u * u) * (1 - v * v * 0.8);
      sp.array[i * 3 + 2] = belly * (0.75 + Math.sin(t * 1.3 + y) * 0.07) + Math.sin(t * 3 + x * 2 + y * 3) * 0.02;
    }
    sp.needsUpdate = true;
    sailGeo.computeVertexNormals();
    for (const f of animated.flags) {
      if (f.userData.base) {
        const a = f.geometry.attributes.position, b = f.userData.base;
        for (let i = 0; i < a.count; i++) {
          const d = -b[i * 3] / f.userData.w; // 0 at hoist, 1 at the fly
          a.array[i * 3 + 2] = Math.sin(t * 7 - d * 6) * 0.16 * d;
          a.array[i * 3 + 1] = b[i * 3 + 1] + Math.sin(t * 5 - d * 5) * 0.05 * d;
        }
        a.needsUpdate = true;
      } else {
        f.rotation.x = Math.sin(t * 4 + f.userData.phase) * 0.35;
      }
    }
    for (const l of animated.lanterns) l.userData.glow.emissiveIntensity = 2 + Math.sin(t * 11 + l.position.z) * 0.35 + Math.sin(t * 23) * 0.2;
  };

  return { group: ship, blockers, update, chimney: new THREE.Vector3(-11.2, 3.1, 2.2) };
}
