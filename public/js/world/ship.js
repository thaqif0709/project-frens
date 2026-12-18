// The ship itself: lofted plank hull, deck, bulwark and rope railing, stern cabin (the galley),
// mast with sail and flag, bunting, lanterns, barrels and other deck clutter.
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, rng } from './util.js';
import { woodTexture, sailTexture, stripeTexture, labelTexture, shingleTexture, deckShadeTexture, chalkTexture, ensignTexture } from './textures.js';

const S = window.SHARED;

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

export const lanternGlow = () => new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb13b', emissiveIntensity: 2.2, roughness: 0.3 });
export function lantern(sharedGlow) {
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
  const glow = sharedGlow || lanternGlow();
  const flame = mesh(sph(0.075, 10, 8), glow, { y: 0.15, s: [1, 1.3, 1], cast: false });
  g.add(flame);
  g.userData.glow = glow;
  return g;
}

export function createShip() {
  const ship = new THREE.Group();
  const blockers = []; // things the third-person camera must not sit behind
  const animated = { flags: [] };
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
  const shipGlow = lanternGlow();
  const proxy = (geo, o) => { const m = mesh(geo, new THREE.MeshBasicMaterial(), o); m.visible = false; m.userData.keep = true; blockers.push(m); return m; };
  const cabin = new THREE.Group();
  cabin.position.set(-10.6, 0, 0);
  const WALL = 1.7, PITCH = 0.36, HALF_Z = 3.7, RIDGE = WALL + HALF_Z * Math.tan(PITCH);
  const wallTex = woodTexture('#efe0bd', 6, 12);
  wallTex.rotation = Math.PI / 2;
  const wallMat = mat('#ffffff', { map: wallTex });
  const trim = mat('#6b4423'), teal = mat('#1f7f74'), cream = mat('#fff8e7');
  const brass = mat('#e0b040', { metalness: 0.7, roughness: 0.3 });
  cabin.add(mesh(box(3.4, WALL, 7.4), wallMat, { y: WALL / 2 }));
  cabin.add(proxy(box(3.4, WALL, 7.4), { y: WALL / 2 }));
  for (const [x, z] of [[1.72, 3.72], [1.72, -3.72], [-1.72, 3.72], [-1.72, -3.72]]) cabin.add(mesh(box(0.18, WALL + 0.05, 0.18), trim, { x, y: WALL / 2, z }));
  cabin.add(mesh(box(3.52, 0.16, 7.52), trim, { y: 0.08 }));
  cabin.add(mesh(box(3.52, 0.12, 7.52), trim, { y: WALL }));
  // gable ends
  for (const sx of [-1, 1]) {
    const g = new THREE.BufferGeometry();
    const x = sx * 1.7;
    g.setAttribute('position', new THREE.Float32BufferAttribute(sx > 0 ? [x, WALL, HALF_Z, x, WALL, -HALF_Z, x, RIDGE, 0] : [x, WALL, -HALF_Z, x, WALL, HALF_Z, x, RIDGE, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1.2, 0, 0.6, 0.25], 2));
    g.computeVertexNormals();
    cabin.add(mesh(g, wallMat));
  }
  // shingled roof with an overhang, fascia boards, rafter tails and a ridge cap
  const OVER = 0.5, SLOPE = (HALF_Z + OVER) / Math.cos(PITCH);
  [-1, 1].forEach((sd, n) => {
    const st = shingleTexture('#2a9d8f', 4 + n);
    st.repeat.set(1.25, sd > 0 ? -1.25 : 1.25);
    const mid = (HALF_Z + OVER) / 2;
    const slab = mesh(box(4.5, 0.11, SLOPE), mat('#ffffff', { map: st, roughness: 0.75 }), { y: RIDGE - mid * Math.tan(PITCH) + 0.07, z: sd * mid, rx: sd * PITCH });
    cabin.add(slab);
    const rp = proxy(box(4.5, 0.11, SLOPE), { y: slab.position.y, z: slab.position.z, rx: sd * PITCH });
    rp.userData.roof = true; // the pulled-back helm camera looks over the roof instead of being stopped by it
    cabin.add(rp);
    const eaveY = WALL - OVER * Math.tan(PITCH) + 0.05;
    cabin.add(mesh(box(4.56, 0.16, 0.07), teal, { y: eaveY, z: sd * (HALF_Z + OVER) }));
    for (const x of [-2.26, 2.26]) cabin.add(mesh(box(0.07, 0.16, SLOPE), teal, { x, y: slab.position.y - 0.05, z: sd * mid, rx: sd * PITCH })); // barge boards
    for (let i = 0; i < 6; i++) cabin.add(mesh(box(0.09, 0.12, 0.62), trim, { x: -1.9 + i * 0.76, y: eaveY + 0.08, z: sd * (HALF_Z + 0.2), rx: sd * PITCH })); // rafter tails
  });
  cabin.add(mesh(box(4.6, 0.14, 0.24), teal, { y: RIDGE + 0.13 }));
  for (const x of [-2.3, 2.3]) cabin.add(mesh(sph(0.09, 8, 6), brass, { x, y: RIDGE + 0.24 }));
  // door with a frame and a little round window
  const glass = new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffcf70', emissiveIntensity: 0.9, roughness: 0.2 });
  const FX = 1.72; // front face of the cabin
  cabin.add(mesh(box(0.1, 1.42, 1.1), trim, { x: FX, y: 0.75 }));
  cabin.add(mesh(box(0.1, 1.3, 0.92), mat('#b5452a', { map: woodTexture('#b5452a', 5, 9) }), { x: FX + 0.03, y: 0.72 }));
  cabin.add(mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 14), brass, { x: FX + 0.09, y: 1.0, ry: Math.PI / 2 }));
  cabin.add(mesh(cyl(0.16, 0.16, 0.03, 14), glass, { x: FX + 0.08, y: 1.0, rz: Math.PI / 2, cast: false }));
  cabin.add(mesh(sph(0.05, 8, 6), brass, { x: FX + 0.11, y: 0.66, z: 0.32 }));
  cabin.add(mesh(box(0.3, 0.06, 1.3), trim, { x: FX + 0.12, y: 0.03 })); // step
  // windows with shutters and flower boxes
  for (const z of [-2.25, 2.25]) {
    cabin.add(mesh(box(0.08, 0.86, 1.06), cream, { x: FX, y: 1.02, z }));
    cabin.add(mesh(box(0.06, 0.7, 0.9), glass, { x: FX + 0.03, y: 1.02, z, cast: false }));
    cabin.add(mesh(box(0.06, 0.7, 0.05), cream, { x: FX + 0.05, y: 1.02, z }));
    cabin.add(mesh(box(0.06, 0.05, 0.9), cream, { x: FX + 0.05, y: 1.02, z }));
    for (const sd of [-1, 1]) {
      cabin.add(mesh(box(0.05, 0.84, 0.3), teal, { x: FX + 0.04, y: 1.02, z: z + sd * 0.7 }));
      for (let i = 0; i < 4; i++) cabin.add(mesh(box(0.03, 0.04, 0.24), mat('#17635a'), { x: FX + 0.07, y: 0.74 + i * 0.19, z: z + sd * 0.7 }));
    }
    cabin.add(mesh(box(0.22, 0.16, 1.0), trim, { x: FX + 0.13, y: 0.5, z }));
    for (let i = 0; i < 5; i++) {
      cabin.add(mesh(sph(0.1, 6, 5), mat(i % 2 ? '#3fa34d' : '#57b85f', { flatShading: true }), { x: FX + 0.13, y: 0.62, z: z - 0.38 + i * 0.19 }));
      cabin.add(mesh(sph(0.055, 6, 4), mat(['#ff6b9d', '#ffd43b', '#ffffff'][i % 3]), { x: FX + 0.17, y: 0.72 + (i % 2) * 0.04, z: z - 0.38 + i * 0.19 }));
    }
  }
  // portholes along the sides
  for (const sd of [-1, 1]) for (const x of [-0.8, 0.8]) {
    cabin.add(mesh(new THREE.TorusGeometry(0.27, 0.055, 6, 16), brass, { x, y: 0.95, z: sd * 3.72 }));
    cabin.add(mesh(cyl(0.26, 0.26, 0.04, 16), glass, { x, y: 0.95, z: sd * 3.71, rx: Math.PI / 2, cast: false }));
  }
  // sign in the gable
  cabin.add(mesh(box(0.06, 0.5, 1.9), trim, { x: FX + 0.02, y: 2.12 }));
  cabin.add(mesh(new THREE.PlaneGeometry(1.76, 0.4), new THREE.MeshStandardMaterial({ map: labelTexture('THE GALLEY', '#12344d', '#ffd43b', 384, 96), roughness: 0.6 }), { x: FX + 0.06, y: 2.12, ry: Math.PI / 2, cast: false }));
  // pots and pans hanging under the eave, life ring on the other side
  const steel = mat('#cfd6da', { metalness: 0.8, roughness: 0.3 }), copper = mat('#c9743a', { metalness: 0.6, roughness: 0.35 }), iron0 = mat('#2d3035', { metalness: 0.5, roughness: 0.5 });
  cabin.add(mesh(cyl(0.02, 0.02, 0.86, 5), iron0, { x: FX + 0.14, y: 1.56, z: 1.0, rx: Math.PI / 2 }));
  for (const z of [0.6, 1.4]) cabin.add(mesh(box(0.14, 0.03, 0.03), iron0, { x: FX + 0.07, y: 1.56, z }));
  const hang = (z, len, build) => { cabin.add(mesh(cyl(0.008, 0.008, len, 4), iron0, { x: FX + 0.14, y: 1.56 - len / 2, z })); const g = new THREE.Group(); g.position.set(FX + 0.14, 1.56 - len, z); build(g); cabin.add(g); };
  hang(0.72, 0.12, (g) => { g.add(mesh(cyl(0.16, 0.14, 0.035, 14), copper, { y: -0.3, rz: Math.PI / 2 })); g.add(mesh(box(0.02, 0.2, 0.035), iron0, { y: -0.08 })); }); // frying pan
  hang(1.0, 0.1, (g) => { g.add(mesh(cyl(0.11, 0.1, 0.16, 12), steel, { y: -0.1 })); g.add(mesh(new THREE.TorusGeometry(0.09, 0.01, 4, 10, Math.PI), iron0, { y: -0.02 })); }); // saucepan
  hang(1.28, 0.08, (g) => { g.add(mesh(box(0.016, 0.3, 0.02), steel, { y: -0.15 })); g.add(mesh(sph(0.055, 8, 6), steel, { y: -0.33, s: [0.6, 1, 1] })); }); // ladle
  const ring = new THREE.Group();
  ring.add(mesh(new THREE.TorusGeometry(0.28, 0.085, 8, 20), mat('#f4f4f0')));
  for (let i = 0; i < 4; i++) ring.add(mesh(new THREE.TorusGeometry(0.28, 0.089, 8, 5, 0.5), mat('#e4572e'), { rz: (i / 4) * Math.PI * 2 }));
  ring.position.set(FX + 0.1, 1.2, -1.02); ring.rotation.y = Math.PI / 2; ring.scale.setScalar(0.82);
  cabin.add(ring);
  // chalkboard menu leaning by the door
  const menu = new THREE.Group();
  menu.add(mesh(box(0.7, 0.95, 0.05), trim));
  menu.add(mesh(new THREE.PlaneGeometry(0.6, 0.82), new THREE.MeshStandardMaterial({ map: chalkTexture([['MENU', 44, '#ffd43b'], ['Fish Taco', 30], ['Deck Burger', 30], ['Surf & Turf', 30], ['fresh today!', 24, '#8fe0d0'], ['no gulls', 22, '#ff9d8a']]), roughness: 0.9 }), { z: 0.028, cast: false }));
  menu.position.set(FX + 0.24, 0.5, 1.15); menu.rotation.set(0, Math.PI / 2, 0); menu.rotateX(-0.2);
  cabin.add(menu);
  // chimney
  const CH_Y = RIDGE - 2.2 * Math.tan(PITCH);
  cabin.add(mesh(cyl(0.17, 0.19, 1.3, 10), mat('#4b4f56', { metalness: 0.5, roughness: 0.5 }), { x: -0.6, y: CH_Y + 0.45, z: 2.2 }));
  cabin.add(mesh(cyl(0.25, 0.27, 0.1, 10), mat('#3b3f46', { metalness: 0.5, roughness: 0.5 }), { x: -0.6, y: CH_Y - 0.05, z: 2.2 }));
  cabin.add(mesh(cyl(0.21, 0.21, 0.07, 10), mat('#3b3f46', { metalness: 0.5, roughness: 0.5 }), { x: -0.6, y: CH_Y + 0.95, z: 2.2 }));
  cabin.add(mesh(new THREE.ConeGeometry(0.3, 0.2, 10), mat('#3b3f46', { metalness: 0.5, roughness: 0.5 }), { x: -0.6, y: CH_Y + 1.32, z: 2.2 }));
  for (let i = 0; i < 3; i++) cabin.add(mesh(cyl(0.012, 0.012, 0.2, 4), mat('#3b3f46'), { x: -0.6 + Math.cos(i * 2.1) * 0.15, y: CH_Y + 1.17, z: 2.2 + Math.sin(i * 2.1) * 0.15 }));
  const chimneyTop = new THREE.Vector3(-10.6 - 0.6, CH_Y + 1.35, 2.2);
  // lanterns on brackets at the front corners
  for (const z of [-3.3, 3.3]) {
    cabin.add(mesh(box(0.5, 0.05, 0.05), mat('#3b3f46'), { x: 1.95, y: 1.52, z }));
    const l = lantern(shipGlow);
    l.position.set(2.15, 1.03, z);
    cabin.add(l);
  }
  // stern flagpole for the ensign
  cabin.add(mesh(cyl(0.05, 0.07, 4.2, 8), mat('#6b4423'), { x: -1.9, y: 3.3 }));
  cabin.add(mesh(sph(0.09, 8, 6), brass, { x: -1.9, y: 5.45 }));
  ship.add(cabin);

  // ------------------------------------------------------------ mast, sail, crow's nest
  const MAST_X = 10.1;
  const mastMat = mat('#8a5a2b', { map: woodTexture('#8a5a2b', 3, 21) });
  ship.add(mesh(cyl(0.16, 0.24, 11.5, 12), mastMat, { x: MAST_X, y: 5.75 }));
  ship.add(proxy(cyl(0.16, 0.24, 11.5, 8), { x: MAST_X, y: 5.75 }));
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
  sailMesh.userData.dynamic = true;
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

  // flag at the mast head and the ensign at the stern (both ripple in update())
  const makeFlag = (w, h, tex, x, y, z) => {
    const g = new THREE.PlaneGeometry(w, h, 12, 5);
    g.translate(-w / 2, 0, 0); // hoist at the origin, fly towards -X (wind from ahead as we sail)
    const m = mesh(g, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.22 }), { x, y, z, cast: false });
    m.userData.base = new Float32Array(g.attributes.position.array);
    m.userData.w = w;
    m.userData.dynamic = true;
    animated.flags.push(m);
    ship.add(m);
  };
  makeFlag(1.9, 1.0, stripeTexture('#e4572e', '#ffd43b', 4, false), MAST_X - 0.05, 10.9, 0);
  makeFlag(2.1, 1.3, ensignTexture(), -12.55, 4.7, 0);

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
  const buntColors = ['#e4572e', '#ffd43b', '#2a9d8f', '#f6ecd4', '#4dabf7'].map((c) => new THREE.Color(c));
  const bp = [], bc = [];
  for (let i = 1; i < 30; i++) {
    const p = bunt.getPoint(i / 30), c = buntColors[i % 5];
    bp.push(p.x - 0.16, p.y - 0.02, p.z, p.x + 0.16, p.y - 0.02, p.z, p.x, p.y - 0.4, p.z);
    for (let k = 0; k < 3; k++) bc.push(c.r, c.g, c.b);
  }
  const buntGeo = new THREE.BufferGeometry();
  buntGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  buntGeo.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  buntGeo.computeVertexNormals();
  const bunting = mesh(buntGeo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, emissive: '#ffffff', emissiveIntensity: 0.06 }), { cast: false });
  bunting.userData.dynamic = true;
  ship.add(bunting);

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
  const bowLamp = lantern(shipGlow); bowLamp.position.set(12.9, 1.72, 0); ship.add(bowLamp);
  // mop and bucket, flour sacks, a herb planter, a net with floats over the rail
  ship.add(mesh(cyl(0.2, 0.16, 0.3, 10), mat('#7f8c94', { metalness: 0.5, roughness: 0.5 }), { x: 8.85, y: 0.15, z: -1.35 }));
  ship.add(mesh(new THREE.TorusGeometry(0.17, 0.012, 4, 10, Math.PI), mat('#3b3f46'), { x: 8.85, y: 0.3, z: -1.35 }));
  ship.add(mesh(cyl(0.02, 0.02, 1.5, 5), mat('#c79a55'), { x: 8.98, y: 0.8, z: -1.3, rz: -0.16 }));
  ship.add(mesh(sph(0.11, 6, 5), mat('#e8e2d0', { flatShading: true }), { x: 8.86, y: 0.12, z: -1.31, s: [1, 1.3, 1] }));
  for (const [x, y, z, ry] of [[11.0, 0.16, -1.95, 0.3], [11.45, 0.16, -1.6, 1.2], [11.2, 0.42, -1.8, 0.8]]) ship.add(mesh(sph(0.3, 8, 6), mat(y > 0.3 ? '#e8dcc0' : '#d9c9a3'), { x, y, z, ry, s: [1, 0.55, 1.3] }));
  const planter = new THREE.Group();
  planter.add(mesh(box(1.1, 0.3, 0.36), mat('#8a5a2b'), { y: 0.15 }));
  planter.add(mesh(box(1.0, 0.04, 0.26), mat('#3d2a1a'), { y: 0.3, cast: false }));
  for (let i = 0; i < 6; i++) planter.add(mesh(sph(0.11 + (i % 2) * 0.03, 6, 5), mat(['#3fa34d', '#57b85f', '#6cc04a'][i % 3], { flatShading: true }), { x: -0.42 + i * 0.17, y: 0.4 + (i % 2) * 0.05, z: (i % 2) * 0.06 - 0.03, s: [1, 1.3, 1] }));
  planter.position.set(8.75, 0, 1.25); planter.rotation.y = Math.PI / 2;
  ship.add(planter);
  for (let i = 0; i < 5; i++) { // fishing net floats along the bow rail
    const p = railPts[Math.round(N * 0.385) + i * 2];
    ship.add(mesh(sph(0.1, 8, 6), mat(i % 2 ? '#e4572e' : '#f4f1e8'), { x: p[0], y: 0.86 - Math.sin((i / 4) * Math.PI) * 0.14, z: p[1] - 0.12 }));
  }
  // ------------------------------------------------------------ hull details
  const nail = mat('#c9a13b');
  const outer = inset(top, -0.1);
  for (let i = 0; i < N; i += 2) ship.add(mesh(sph(0.035, 5, 4), nail, { x: outer[i][0], y: 0.28, z: outer[i][1], cast: false }));
  const edgeAt = (x, side) => { let best = null; for (const p of top) if (Math.sign(p[1]) === side && (!best || Math.abs(p[0] - x) < Math.abs(best[0] - x))) best = p; return best; };
  for (const side of [-1, 1]) {
    for (const x of [-6.5, -2.5, 1.5, 5.5]) { // portholes
      const p = edgeAt(x, side);
      ship.add(mesh(new THREE.TorusGeometry(0.2, 0.045, 6, 14), brass, { x: p[0], y: -0.12, z: p[1] + side * 0.02, cast: false }));
      ship.add(mesh(cyl(0.19, 0.19, 0.03, 14), mat('#16323f', { roughness: 0.3 }), { x: p[0], y: -0.12, z: p[1] + side * 0.005, rx: Math.PI / 2, cast: false }));
    }
    for (const x of [-4.5, -0.5, 3.5]) { // rope fenders
      const p = edgeAt(x, side);
      ship.add(mesh(new THREE.CapsuleGeometry(0.15, 0.36, 4, 8), ropeMat, { x: p[0], y: -0.2, z: p[1] + side * 0.2 }));
      ship.add(mesh(cyl(0.015, 0.015, 0.75, 4), ropeMat, { x: p[0], y: 0.34, z: p[1] + side * 0.16, cast: false }));
    }
  }
  ship.add(mesh(box(0.06, 0.46, 2.6), trim, { x: -13.33, y: -0.02 }));
  ship.add(mesh(new THREE.PlaneGeometry(2.45, 0.34), new THREE.MeshStandardMaterial({ map: labelTexture('SHIP HAPPENS', '#12344d', '#ffd43b', 512, 72), roughness: 0.6 }), { x: -13.37, y: -0.02, ry: -Math.PI / 2, cast: false }));

  // ------------------------------------------------------------ soft contact shadows painted onto the deck
  const shadeTex = deckShadeTexture((g, W, H) => {
    const X = (x) => ((x + 14) / 28) * W, Y = (z) => ((z + 5.7) / 11.4) * H, K = W / 28;
    g.strokeStyle = 'rgba(40,18,4,0.5)'; g.lineWidth = 30;
    g.beginPath(); inset(top, 0.2).forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); g.stroke();
    g.fillStyle = 'rgba(40,18,4,0.55)';
    const pad = 0.14;
    for (const d of S.STATIONS) g.fillRect(X((d.x - 480) / 40 - pad), Y((d.y - 340) / 40 - pad), (d.w / 40 + pad * 2) * K, (d.h / 40 + pad * 2) * K);
    g.fillRect(X(-12.5), Y(-3.95), 3.85 * K, 7.9 * K); // cabin
    for (const [x, z, rad] of [[MAST_X, 0, 0.55], [9.0, 3.35, 0.5], [9.85, 2.9, 0.45], [9.3, 2.5, 0.45], [9.2, -3.2, 0.7], [10.15, -2.7, 0.55], [11.6, 0.9, 0.5], [11.2, -1.8, 0.6], [8.75, 1.25, 0.5], [8.85, -1.35, 0.3]]) { g.beginPath(); g.arc(X(x), Y(z), rad * K, 0, 7); g.fill(); }
  });
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(28, 11.4), new THREE.MeshBasicMaterial({ map: shadeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  shade.rotation.x = -Math.PI / 2; shade.position.y = 0.012; shade.renderOrder = 1; shade.userData.keep = true;
  ship.add(shade);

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
          a.array[i * 3 + 2] = (Math.sin(t * 6 - d * 7) * 0.2 + Math.sin(t * 9.3 - d * 11) * 0.07) * d;
          a.array[i * 3 + 1] = b[i * 3 + 1] + Math.sin(t * 5 - d * 5) * 0.06 * d - d * d * 0.12;
          a.array[i * 3] = b[i * 3] * (1 - 0.06 * d * (1 + Math.sin(t * 6 - d * 7)));
        }
        a.needsUpdate = true;
        f.geometry.computeVertexNormals();
      }
    }
    const ba = buntGeo.attributes.position;
    for (let i = 0; i < 29; i++) { // the tip of each pennant flutters
      ba.array[i * 9 + 8] = bp[i * 9 + 8] + Math.sin(t * 4.5 + i) * 0.13;
      ba.array[i * 9 + 6] = bp[i * 9 + 6] - 0.05 - Math.sin(t * 3.1 + i * 2) * 0.04;
    }
    ba.needsUpdate = true;
    shipGlow.emissiveIntensity = 2 + Math.sin(t * 11) * 0.35 + Math.sin(t * 23) * 0.2;
  };

  return { group: ship, blockers, update, chimney: chimneyTop };
}
