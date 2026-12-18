// The three destination islands. Each has its own palette, landmark and buildings:
//   Crumb Cay    - sunny beach hamlet with a bakery shack and a lighthouse
//   Port Nibble  - harbour town: cobbled quay, tall pastel houses, a clock tower
//   Hangry Atoll - volcanic jungle: stilt huts, tiki statues, torches and a smoking volcano
// All of them share a dock that reaches the ship's gangway, where customers queue with mood
// bubbles, cheer when they are fed and stomp off when they are not.
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, rng, fbm3, bake } from './util.js';
import { woodTexture, speckleTexture, stripeTexture, labelTexture, moodTexture, clockTexture } from './textures.js';
import { buildBody } from './crew.js';
import { barrel, lantern, lanternGlow } from './ship.js';
import { boulder } from './scenery.js';
import { surfMaterial, surfRibbon } from './ocean.js';

const S = window.SHARED;
const DOCK_Y = 0.98;

const THEMES = [
  { sand: '#f6dfa0', wet: '#d9bd78', grass: '#86c95e', plaza: '#ecd28e', planks: ['#c59663', '#b98a58'], post: '#6b4a2a', accent: '#e4572e', rock: '#9a938a', lagoon: 1 },
  { sand: '#ece0c6', wet: '#cdbf9f', grass: '#79b86a', plaza: '#b9bcc0', planks: ['#a9a59c', '#98938a'], post: '#4d5560', accent: '#2f6fb0', rock: '#8b8f8a', lagoon: 0.8 },
  { sand: '#9a8168', wet: '#6f5d4d', grass: '#3f9a4a', plaza: '#8a6a45', planks: ['#8a6038', '#7a5230'], post: '#3d2a1a', accent: '#ff7a2a', rock: '#5c5754', lagoon: 0.9 },
];

const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

// ---------------------------------------------------------------- plants
function frond(len, width, droop, material) {
  const geo = new THREE.PlaneGeometry(len, width, 9, 2);
  const pos = geo.attributes.position;
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v) + len / 2; // 0..len along the frond
    const k = x / len;
    const side = pos.getY(v) / (width / 2); // -1, 0, 1
    const seg = Math.round(k * 9);
    const w = Math.sin(Math.min(1, k * 1.15) * Math.PI) * (seg % 2 ? 1 : 0.62) + 0.06; // leaflets: zig-zag edge
    pos.setXYZ(v, x - Math.abs(side) * 0.12 * len * 0.15, -k * k * len * droop + 0.22 * Math.sin(k * 3.1) - Math.abs(side) * 0.16, side * (width / 2) * w);
  }
  geo.computeVertexNormals();
  return mesh(geo, material);
}

function palm(r, height, sway) {
  const g = new THREE.Group();
  const lean = 0.4 + r() * 0.9, dir = r() * Math.PI * 2;
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const k = i / 6;
    pts.push(new THREE.Vector3(Math.cos(dir) * lean * k * k * 1.6, height * k, Math.sin(dir) * lean * k * k * 1.6));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const trunkMat = mat('#9c7446', { map: stripeTexture('#9c7446', '#7f5b34', 18, false), roughness: 0.95 });
  g.add(mesh(new THREE.TubeGeometry(curve, 12, 0.17, 7), trunkMat));
  g.add(mesh(cyl(0.2, 0.32, 0.5, 8), trunkMat, { y: 0.2 }));
  const crown = new THREE.Group();
  crown.position.copy(pts[6]);
  const leafMats = ['#2f9e44', '#43b85a', '#268a3a', '#6cc04a'].map((c) => mat(c, { side: THREE.DoubleSide }));
  const n = 11;
  for (let i = 0; i < n; i++) {
    const upper = i % 2;
    const len = (upper ? 2.0 : 2.7) + r() * 0.7;
    const leaf = frond(len, 0.95, upper ? 0.22 : 0.5, leafMats[i % 4]);
    leaf.rotation.order = 'YZX';
    leaf.rotation.y = (i / n) * Math.PI * 2 + r() * 0.3;
    leaf.rotation.z = upper ? 0.6 + r() * 0.25 : 0.12 + r() * 0.2;
    crown.add(leaf);
  }
  crown.add(mesh(sph(0.26, 8, 6), mat('#6b4a2a'), { y: -0.05 }));
  for (let i = 0; i < 3; i++) crown.add(mesh(sph(0.17, 8, 6), mat('#5b3d22'), { x: Math.cos(i * 2.1) * 0.24, y: -0.24, z: Math.sin(i * 2.1) * 0.24 }));
  if (sway) { crown.userData.dynamic = true; bake(crown); crown.userData.sway = r() * 6; g.userData.crown = crown; }
  g.add(crown);
  return g;
}

function blob(r, seed, s, color) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.8 + fbm3(x * 1.5 + seed, y * 1.5, z * 1.5) * 0.45;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals();
  return mesh(geo, mat(color, { flatShading: true }), { s });
}

function leafyTree(r, h) {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.14, 0.22, h * 0.6, 7), mat('#7a5c3a'), { y: h * 0.3 }));
  const greens = ['#4f9f5a', '#63b56a', '#3f8a4c'];
  for (let i = 0; i < 4; i++) g.add(blob(r, r() * 40, [1.0 + r() * 0.5, 0.9 + r() * 0.4, 1.0 + r() * 0.5].map((v) => v * h * 0.24), greens[i % 3]).translateX((r() - 0.5) * h * 0.3).translateY(h * (0.62 + r() * 0.25)).translateZ((r() - 0.5) * h * 0.3));
  return g;
}

function junglePlant(r) {
  const g = new THREE.Group();
  const n = 6 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.4, tilt = 0.5 + r() * 0.5, len = 0.9 + r() * 0.7;
    const leaf = mesh(sph(1, 8, 5), mat(i % 2 ? '#2f8f3f' : '#46a852', { flatShading: true }), { s: [0.32, 0.03, len] });
    leaf.rotation.order = 'YXZ';
    leaf.rotation.y = a; leaf.rotation.x = -tilt;
    leaf.position.set(Math.sin(a) * len * 0.75 * Math.cos(tilt), len * 0.75 * Math.sin(tilt) + 0.1, Math.cos(a) * len * 0.75 * Math.cos(tilt));
    g.add(leaf);
  }
  if (r() < 0.6) g.add(mesh(sph(0.16, 6, 5), mat(r() < 0.5 ? '#ff4d6d' : '#ffb703'), { y: 0.75, s: [1, 1.4, 1] }));
  return g;
}

function grassTuft(r, color) {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) g.add(mesh(new THREE.ConeGeometry(0.05, 0.35 + r() * 0.3, 3), mat(color, { flatShading: true }), { x: (r() - 0.5) * 0.3, y: 0.18, z: (r() - 0.5) * 0.3, rz: (r() - 0.5) * 0.7, rx: (r() - 0.5) * 0.7, cast: false }));
  return g;
}

function bush(r, flowers) {
  const g = new THREE.Group();
  for (let j = 0; j < 4; j++) g.add(blob(r, r() * 30, 0.45 + r() * 0.3, j % 2 ? '#3fa34d' : '#57b85f').translateX((r() - 0.5) * 0.9).translateY(0.3).translateZ((r() - 0.5) * 0.9));
  if (flowers) for (let j = 0; j < 5; j++) g.add(mesh(sph(0.09, 6, 4), mat(flowers[j % flowers.length]), { x: (r() - 0.5) * 1.1, y: 0.72 + r() * 0.2, z: (r() - 0.5) * 1.1, cast: false }));
  return g;
}

function beachBits(r, kind) {
  const g = new THREE.Group();
  if (kind === 0) { // spiral shell
    g.add(mesh(sph(0.1, 8, 6), mat('#ffd9c9'), { s: [1, 0.7, 1.3], y: 0.04 }));
    g.add(mesh(new THREE.ConeGeometry(0.06, 0.16, 6), mat('#ffbfa8'), { z: -0.13, y: 0.04, rx: -Math.PI / 2 }));
  } else if (kind === 1) { // starfish
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.add(mesh(new THREE.ConeGeometry(0.05, 0.2, 5), mat('#ff8c42'), { x: Math.cos(a) * 0.1, z: Math.sin(a) * 0.1, y: 0.03, rz: -Math.cos(a) * 1.57, rx: Math.sin(a) * 1.57, s: [1, 1, 0.5] })); }
    g.add(mesh(sph(0.06, 6, 4), mat('#ff8c42'), { y: 0.03, s: [1, 0.5, 1] }));
  } else { // pebbles
    for (let i = 0; i < 3; i++) g.add(mesh(sph(0.07 + r() * 0.05, 6, 4), mat(i % 2 ? '#c9c4b8' : '#a9a79f', { flatShading: true }), { x: (r() - 0.5) * 0.4, z: (r() - 0.5) * 0.4, y: 0.03, s: [1, 0.6, 1] }));
  }
  g.rotation.y = r() * 6;
  return g;
}

// ---------------------------------------------------------------- building blocks
function prismGeo(w, h, d) { // gable roof / wall top: ridge along Z
  const a = [-w / 2, 0, d / 2], b = [w / 2, 0, d / 2], c = [0, h, d / 2], e = [-w / 2, 0, -d / 2], f = [w / 2, 0, -d / 2], g = [0, h, -d / 2];
  const v = [a, b, c, f, e, g, a, c, g, a, g, e, b, f, g, b, g, c, a, e, f, a, f, b].flat();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  return geo;
}

function windowBox(w, h, glassMat, frameColor) {
  const g = new THREE.Group();
  g.add(mesh(box(w + 0.14, h + 0.14, 0.06), mat(frameColor)));
  g.add(mesh(box(w, h, 0.03), glassMat, { z: 0.03, cast: false }));
  g.add(mesh(box(0.05, h, 0.03), mat(frameColor), { z: 0.045, cast: false }));
  g.add(mesh(box(w, 0.05, 0.03), mat(frameColor), { z: 0.045, cast: false }));
  g.add(mesh(box(w + 0.24, 0.07, 0.16), mat(frameColor), { y: -h / 2 - 0.08, z: 0.05 }));
  return g;
}

function stall(r, canopyTex, goods) {
  const g = new THREE.Group();
  const post = mat('#7a5630');
  for (const [x, z] of [[-1.1, -0.7], [1.1, -0.7], [-1.1, 0.7], [1.1, 0.7]]) g.add(mesh(cyl(0.06, 0.06, 2.3, 6), post, { x, y: 1.15, z }));
  g.add(mesh(box(2.6, 0.06, 1.9), mat('#ffffff', { map: canopyTex }), { y: 2.42, rx: 0.14 }));
  g.add(mesh(box(2.6, 0.26, 0.04), mat('#ffffff', { map: canopyTex }), { y: 2.14, z: 0.96, cast: false }));
  g.add(mesh(box(2.3, 0.85, 0.9), mat('#b98a58', { map: woodTexture('#b98a58', 4, 44) }), { y: 0.43, z: 0.25 }));
  g.add(mesh(box(2.45, 0.07, 1.05), mat('#8a6238'), { y: 0.89, z: 0.25 }));
  for (let i = 0; i < 3; i++) {
    const bx = -0.75 + i * 0.75;
    g.add(mesh(cyl(0.3, 0.24, 0.2, 10), mat('#d8b46a'), { x: bx, y: 1.02, z: 0.3 })); // basket
    for (let j = 0; j < 5; j++) g.add(mesh(sph(0.1, 6, 5), mat(goods[(i + j) % goods.length]), { x: bx + (r() - 0.5) * 0.3, y: 1.15 + (j % 2) * 0.07, z: 0.3 + (r() - 0.5) * 0.3, s: [1.1, 0.8, 1] }));
  }
  return g;
}

function crateStack(r, color) {
  const g = new THREE.Group();
  const add = (x, y, z, s, ry) => {
    const c = new THREE.Group();
    c.add(mesh(box(1, 1, 1), mat(color)));
    for (const [ex, ez] of [[0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5]]) c.add(mesh(box(0.1, 1.04, 0.1), mat('#7a4d28'), { x: ex, z: ez }));
    for (const ey of [0.47, -0.47]) for (const ez of [0.5, -0.5]) { c.add(mesh(box(1.06, 0.09, 0.09), mat('#7a4d28'), { y: ey, z: ez })); c.add(mesh(box(0.09, 0.09, 1.06), mat('#7a4d28'), { y: ey, x: ez })); }
    c.position.set(x, y, z); c.scale.setScalar(s); c.rotation.y = ry;
    g.add(c);
  };
  add(0, 0.4, 0, 0.8, r() * 0.4); add(0.85, 0.32, 0.15, 0.64, r() * 0.6); add(0.1, 1.05, 0.05, 0.55, r() * 0.8);
  return g;
}

function rowboat(color) {
  const g = new THREE.Group();
  const hull = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  g.add(mesh(hull, mat(color, { side: THREE.DoubleSide }), { s: [0.75, 0.55, 1.7], y: 0.42 }));
  g.add(mesh(new THREE.TorusGeometry(1, 0.06, 5, 20), mat('#f6ecd4'), { rx: Math.PI / 2, s: [0.75, 1.7, 1], y: 0.42 }));
  for (const z of [-0.5, 0.5]) g.add(mesh(box(1.3, 0.05, 0.26), mat('#c59663'), { y: 0.3, z }));
  for (const s of [-1, 1]) g.add(mesh(cyl(0.025, 0.025, 1.9, 5), mat('#a67a4b'), { x: s * 0.72, y: 0.46, z: 0.1, rz: s * 1.2, rx: 0.3 }));
  return g;
}

function poleFlags(a, b, sag, colors, bulbs) {
  // a line of bunting (or light bulbs) hanging between two points
  const g = new THREE.Group();
  const mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  g.add(mesh(new THREE.TubeGeometry(curve, 16, 0.014, 4), mat('#3a3027'), { cast: false }));
  const n = Math.round(a.distanceTo(b) / (bulbs ? 0.55 : 0.42));
  const dir = b.clone().sub(a); const yaw = Math.atan2(dir.x, dir.z) + Math.PI / 2;
  for (let i = 1; i < n; i++) {
    const p = curve.getPoint(i / n);
    if (bulbs) g.add(mesh(sph(0.065, 6, 5), bulbs[i % bulbs.length], { x: p.x, y: p.y - 0.08, z: p.z, cast: false }));
    else g.add(mesh(new THREE.ConeGeometry(0.15, 0.34, 3), mat(colors[i % colors.length], { side: THREE.DoubleSide }), { x: p.x, y: p.y - 0.19, z: p.z, rx: Math.PI, ry: yaw, s: [1, 1, 0.08], cast: false }));
  }
  return g;
}

// ---------------------------------------------------------------- customers
const CUSTOMER_COLORS = ['#f783ac', '#63e6be', '#ffa94d', '#91a7ff', '#ffe066', '#c0eb75', '#ff8787', '#74c0fc', '#e599f7', '#ffffff'];
const HAIR = ['#4a2f1b', '#1d1a18', '#c98b2b', '#8a3b1c', '#d9d2c5', '#e8590c'];
const SKINS = ['#f6c9a0', '#e3a878', '#c98a5a', '#8d5a3b', '#6f4630', '#f1d3b8'];
const PANTS = ['#3d5a80', '#7a5c3a', '#495057', '#2b8a3e', '#c2255c', '#f1ede2'];
const moodMats = [0, 1, 2].map(() => null);

function person(seed, faces, islandIndex) {
  const r = rng(seed * 7919 + 3);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const outfit = pick(['shirt', 'stripes', 'hawaiian', 'dress', 'overalls', 'hawaiian', 'shirt']);
  const hat = pick([null, 'straw', 'cap', 'visor', 'bucket', 'flower', null, islandIndex === 0 ? 'straw' : islandIndex === 1 ? 'cap' : 'flower']);
  const color = pick(CUSTOMER_COLORS);
  const hairStyle = hat === 'cap' || hat === 'bucket' ? pick(['short', 'ponytail', 'long', 'bald']) : pick(['short', 'bun', 'ponytail', 'long', 'curly', 'mohawk', 'bald']);
  const tall = 0.86 + r() * 0.26, wide = 0.88 + r() * 0.34;
  return buildBody(color, {
    skin: pick(SKINS), hair: pick(HAIR), hairStyle, hat, hatColor: pick(CUSTOMER_COLORS), outfit,
    beard: hairStyle !== 'bun' && hairStyle !== 'long' && r() < 0.3 ? pick(['full', 'moustache']) : null,
    glasses: r() < 0.22, freckles: r() < 0.2, lei: islandIndex === 2 ? r() < 0.6 : r() < 0.15,
    belt: outfit === 'shirt' || outfit === 'dress' ? pick(['#3a2c22', '#ffffff', '#ffd43b']) : null,
    accent: pick(['#ffffff', '#ffd43b', '#ff6b9d']), pants: pick(PANTS), shorts: r() < 0.45, shoes: pick(['#3a2c22', '#e4572e', '#2f6fb0', '#f1ede2']),
    build: [wide, tall], faces,
  });
}

function customer(seed, islandIndex) {
  const body = person(seed, ['happy', 'blink', 'joy', 'bored', 'angry', 'shout'], islandIndex);
  const g = new THREE.Group();
  g.add(body.root);
  for (let m = 0; m < 3; m++) if (!moodMats[m]) moodMats[m] = new THREE.SpriteMaterial({ map: moodTexture(m), depthTest: false, transparent: true });
  const bubble = new THREE.Sprite(moodMats[0]);
  bubble.scale.set(0.8, 0.8, 1);
  bubble.renderOrder = 25;
  g.add(bubble);
  const blobShadow = new THREE.Mesh(new THREE.CircleGeometry(0.4, 16), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.2, depthWrite: false }));
  blobShadow.rotation.x = -Math.PI / 2; blobShadow.position.y = 0.02;
  g.add(blobShadow);
  const top = 1.62 * body.root.scale.y + 0.75;
  return { group: g, body, bubble, top, seed: (seed * 2.399) % 10, state: 'queue', timer: 0, frac: 1, yaw: Math.PI, phase: 0, idle: Math.floor(((seed * 0.618) % 1) * 3) };
}

// Pose a body for one frame. `a` describes what the person is doing.
function animate(c, t, dt, a) {
  const b = c.body, ph = c.seed;
  if (a.walking) c.phase += dt * (a.fast ? 15 : 11);
  const s = a.walking ? Math.sin(c.phase) : 0;
  let hop = a.walking ? Math.abs(Math.cos(c.phase)) * 0.06 : 0;
  let lx = -s * 0.7, rx = s * 0.7, lz = 0.1, rz = -0.1, tx = a.walking ? 0.1 : 0, tz = 0, headY = 0, headX = 0, legL = s * 0.8, legR = -s * 0.8;
  let face = (t * 0.9 + ph) % 4 < 0.13 ? 'blink' : 'happy';
  if (a.act === 'cheer') {
    hop = Math.abs(Math.sin(t * 9 + ph)) * 0.3;
    lx = -2.85 + Math.sin(t * 19) * 0.25; rx = -2.85 - Math.sin(t * 19) * 0.25; lz = -0.5; rz = 0.5; face = 'joy'; legL = legR = -hop * 1.2;
  } else if (a.act === 'skip') {
    hop = Math.abs(Math.cos(c.phase * 0.5)) * 0.22; lx = -s * 1.3; rx = s * 1.3; face = 'joy';
  } else if (a.act === 'tantrum') {
    const k = Math.sin(t * 17 + ph);
    legL = k > 0 ? -0.9 : 0; legR = k > 0 ? 0 : -0.9; hop = Math.abs(k) * 0.07;
    lx = -0.3; rx = -0.3; lz = -0.25; rz = 0.25; tx = 0.3; headX = 0.15 + Math.sin(t * 30) * 0.05; face = Math.sin(t * 8) > 0 ? 'shout' : 'angry';
    lx += Math.sin(t * 22) * 0.4; rx -= Math.sin(t * 22) * 0.4;
  } else if (a.act === 'storm') {
    lx = -s * 0.25; rx = s * 0.25; lz = -0.05; rz = 0.05; tx = 0.22; face = 'angry'; hop += Math.abs(s) * 0.03;
  } else if (!a.walking) {
    const mood = a.mood || 0;
    if (mood === 0) { // content: sway, look about, now and then wave at the ship
      tz = Math.sin(t * 1.4 + ph) * 0.05; headY = Math.sin(t * 0.8 + ph) * 0.35;
      const cyc = (t * 0.33 + ph * 0.37) % 1;
      if (c.idle === 0 && cyc < 0.35) { rx = -2.7; rz = 0.25 + Math.sin(t * 9) * 0.35; face = 'joy'; }
      else if (c.idle === 1) { lz = -0.55; rz = 0.55; lx = 0.25; rx = 0.25; } // hands on hips
      else if (c.idle === 2 && cyc < 0.5) { hop = Math.abs(Math.sin(t * 4 + ph)) * 0.05; lx = Math.sin(t * 4) * 0.3; rx = -Math.sin(t * 4) * 0.3; } // bouncing on toes
    } else if (mood === 1) { // getting impatient: tapping a foot, checking the time
      face = 'bored'; legL = -Math.max(0, Math.sin(t * 9 + ph)) * 0.35; headY = Math.sin(t * 1.7 + ph) * 0.2; headX = 0.08; tz = 0.04;
      const cyc = (t * 0.25 + ph * 0.21) % 1;
      if (cyc < 0.4) { lx = -1.5; lz = -0.75; headX = 0.35; headY = 0.3; } // looks at a wrist
      else { lz = -0.55; rz = 0.55; lx = 0.25; rx = 0.25; }
    } else { // furious: shaking a fist and stamping
      face = Math.sin(t * 5 + ph) > 0.2 ? 'shout' : 'angry';
      rx = -2.5 + Math.sin(t * 16) * 0.35; rz = 0.15; lz = -0.5; lx = 0.2;
      const k = Math.sin(t * 11 + ph);
      legL = k > 0.3 ? -0.7 : 0; hop = Math.max(0, k) * 0.05; tx = 0.16; headX = 0.1;
    }
  }
  b.setFace(face);
  b.root.position.y = hop;
  const e = Math.min(1, dt * 14);
  b.legs[0].rotation.x += (legL - b.legs[0].rotation.x) * Math.min(1, dt * 22);
  b.legs[1].rotation.x += (legR - b.legs[1].rotation.x) * Math.min(1, dt * 22);
  const L = b.arms[0].rotation, R = b.arms[1].rotation;
  L.x += (lx - L.x) * e; R.x += (rx - R.x) * e; L.z += (lz - L.z) * e; R.z += (rz - R.z) * e;
  b.torso.rotation.x += (tx - b.torso.rotation.x) * e; b.torso.rotation.z += (tz - b.torso.rotation.z) * e;
  b.head.rotation.y += (headY - b.head.rotation.y) * Math.min(1, dt * 6); b.head.rotation.x += (headX - b.head.rotation.x) * e;
  const breathe = Math.sin(t * 2 + ph) * 0.012 + (hop > 0.1 ? 0.03 : 0);
  b.torso.scale.set(1 - breathe * 0.5, 1 + breathe, 1 - breathe * 0.5);
}

// ---------------------------------------------------------------- the island
export function createIsland(index, ocean) {
  const r = rng(100 + index * 17);
  const group = new THREE.Group();
  const still = new THREE.Group(); // everything that never moves: merged at the end
  group.add(still);
  const info = S.ISLANDS[index];
  const th = THEMES[index % THEMES.length];
  const R = 16.5 + index * 1.2;
  const H = index === 2 ? 3.4 : 2.7;
  const center = new THREE.Vector3(1.5, 0, 22 + index);
  const plaza = new THREE.Vector3(0.6, 1.0, 14.6);
  const PLAZA_R = 5.2;

  // ---- ground: polar grid, smooth dome, a flattened plaza where the dock lands
  const bumps = Array.from({ length: 5 }, (_, i) => [r() * 6.28, i + 2, 0.02 + r() * 0.035]);
  const wobble = (a) => { let w = 1; for (const [ph, f, amp] of bumps) w += Math.sin(a * f + ph) * amp; return w; };
  const heightAt = (x, z) => {
    const dx = x - center.x, dz = z - center.z;
    const k = Math.min(1, Math.hypot(dx, dz) / (R * wobble(Math.atan2(dz, dx))));
    const h = Math.pow(Math.cos(k * Math.PI / 2), 1.35) * H - 0.9;
    const pk = 1 - smooth(PLAZA_R, PLAZA_R + 2.6, Math.hypot(x - plaza.x, z - plaza.z));
    return h + (plaza.y - h) * pk;
  };
  const rings = 20, segs = 56;
  const pos = [], col = [], idx = [], uvs = [];
  const sand = new THREE.Color(th.sand), wet = new THREE.Color(th.wet), grass = new THREE.Color(th.grass), plazaCol = new THREE.Color(th.plaza), c = new THREE.Color();
  for (let i = 0; i <= rings; i++) {
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const rad = (i / rings) * R * wobble(a) * 1.02;
      const x = center.x + Math.cos(a) * rad, z = center.z + Math.sin(a) * rad;
      const h = heightAt(x, z);
      pos.push(x, h, z);
      uvs.push(x / 5, z / 5);
      const n = fbm3(x * 0.35, 0, z * 0.35);
      if (h < 0.3) c.copy(wet).lerp(sand, Math.max(0, h + 0.3) / 0.6);
      else c.copy(sand).lerp(grass, smooth(1.25, 1.85, h + (n - 0.5) * 0.7));
      const pk = 1 - smooth(PLAZA_R - 0.8, PLAZA_R + 0.6, Math.hypot(x - plaza.x, z - plaza.z));
      c.lerp(plazaCol, pk * 0.85);
      c.offsetHSL(0, 0, (n - 0.5) * 0.06);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const a = i * (segs + 1) + j, b = a + 1, d0 = a + segs + 1, d = d0 + 1;
    idx.push(a, b, d0, b, d, d0);
  }
  const ground = new THREE.BufferGeometry();
  ground.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  ground.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  ground.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  ground.setIndex(idx);
  ground.computeVertexNormals();
  const mound = mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, map: speckleTexture('#ffffff', 700, 9 + index, 0.14, 1), roughness: 1 }), { cast: false });
  mound.userData.keep = true;
  group.add(mound);

  // surf ribbon along the waterline
  const shore = [];
  for (let j = 0; j < 72; j++) {
    const a = (j / 72) * Math.PI * 2;
    let rad = R * 1.25;
    while (rad > 1 && heightAt(center.x + Math.cos(a) * rad, center.z + Math.sin(a) * rad) < 0.05) rad -= 0.12;
    shore.push([center.x + Math.cos(a) * rad, center.z + Math.sin(a) * rad]);
  }
  const surf = new THREE.Mesh(surfRibbon(shore, center.x, center.z, 0.9, 3.4), surfMaterial(ocean));
  surf.frustumCulled = false; surf.renderOrder = 2; surf.userData.keep = true;
  group.add(surf);

  const place = (obj, x, z, sink, parent) => { obj.position.set(x, heightAt(x, z) - (sink || 0), z); (parent || still).add(obj); return obj; };
  const ring = (min, max) => { const a = r() * 6.28, d = R * (min + r() * (max - min)); return [center.x + Math.cos(a) * d, center.z + Math.sin(a) * d]; };
  const clearOfPlaza = (x, z, m) => Math.hypot(x - plaza.x, z - plaza.z) > PLAZA_R + (m || 0.5) && !(Math.abs(x) < 2.6 && z < plaza.z);

  // ---- dock: planks on posts from the plaza out to the gangway at z = 0
  const dock = new THREE.Group();
  const LEN = 11.2;
  const plankTex = woodTexture(th.planks[0], 3, 60 + index);
  for (let i = 0; i < 23; i++) {
    const z = 0.3 + i * 0.49;
    dock.add(mesh(box(2.9 + (r() - 0.5) * 0.18, 0.09, 0.43), mat(th.planks[i % 2], { map: plankTex }), { y: DOCK_Y + (r() - 0.5) * 0.02, z, ry: (r() - 0.5) * 0.025 }));
  }
  const postMat = mat(th.post), capMat = mat(index === 1 ? '#2c3138' : '#4b4f56');
  const lampGlow = lanternGlow();
  for (const x of [-1.25, 1.25]) {
    dock.add(mesh(box(0.16, 0.16, LEN), postMat, { x, y: DOCK_Y - 0.12, z: LEN / 2 + 0.2 }));
    for (let z = 0.4, n = 0; z < LEN; z += 2.65, n++) {
      dock.add(mesh(cyl(0.15, 0.17, 3.6, 8), postMat, { x: x * 1.13, y: DOCK_Y - 1.0, z }));
      dock.add(mesh(cyl(0.18, 0.18, 0.08, 8), capMat, { x: x * 1.13, y: DOCK_Y + 0.82, z }));
      dock.add(mesh(new THREE.TorusGeometry(0.16, 0.03, 5, 10), mat('#d8c08a'), { x: x * 1.13, y: DOCK_Y + 0.5, z, rx: Math.PI / 2 })); // rope wrap
      if (n > 0) dock.add(mesh(box(0.1, 0.1, 2.65), postMat, { x: x * 1.13, y: DOCK_Y - 0.55, z: z - 1.32, rx: 0.5 })); // cross brace
    }
    const rp = [];
    for (let z = 0.4; z < LEN; z += 0.66) rp.push(new THREE.Vector3(x * 1.13, DOCK_Y + 0.66 - Math.abs(Math.sin(((z - 0.4) / 2.65) * Math.PI)) * 0.2, z));
    if (x < 0 || index !== 0) dock.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp), 36, 0.032, 5), mat('#d8c08a')));
  }
  for (const x of [-1.42, 1.42]) { // lamps flanking the gangway
    dock.add(mesh(cyl(0.05, 0.06, 1.5, 6), capMat, { x, y: DOCK_Y + 1.5, z: 0.4 }));
    dock.add(mesh(box(0.34, 0.04, 0.04), capMat, { x: x * 0.9, y: DOCK_Y + 2.2, z: 0.4 }));
    const l = lantern(lampGlow); l.position.set(x * 0.8, DOCK_Y + 1.72, 0.4); dock.add(l);
  }
  const bb = barrel(0.8); bb.position.set(1.05, DOCK_Y + 0.04, 6.3); dock.add(bb);
  const bc = barrel(0.65); bc.position.set(0.95, DOCK_Y + 0.04, 7.1); dock.add(bc);
  const cs = crateStack(r, th.planks[0]); cs.position.set(-0.95, DOCK_Y + 0.04, 9.2); cs.scale.setScalar(0.8); dock.add(cs);
  for (let i = 0; i < 3; i++) dock.add(mesh(sph(0.3, 8, 6), mat(i % 2 ? '#e8dcc0' : '#d9c9a3'), { x: 1.0 - (i % 2) * 0.35, y: DOCK_Y + 0.22 + (i === 2 ? 0.3 : 0), z: 8.5 + i * 0.3 - (i === 2 ? 0.45 : 0), s: [1, 0.7, 1.25] })); // sacks
  for (let i = 0; i < 4; i++) dock.add(mesh(new THREE.TorusGeometry(0.36 - i * 0.06, 0.045, 5, 14), mat('#d8c08a'), { x: -1.0, y: DOCK_Y + 0.08 + i * 0.065, z: 4.6, rx: Math.PI / 2 })); // rope coil
  dock.add(mesh(cyl(0.035, 0.035, 2.2, 5), postMat, { x: -1.72, y: DOCK_Y - 0.6, z: 5.2 })); dock.add(mesh(cyl(0.035, 0.035, 2.2, 5), postMat, { x: -1.72, y: DOCK_Y - 0.6, z: 5.7 })); // ladder
  for (let i = 0; i < 5; i++) dock.add(mesh(box(0.05, 0.05, 0.5), postMat, { x: -1.72, y: DOCK_Y - 0.1 - i * 0.36, z: 5.45 }));
  still.add(dock);
  const boat = rowboat(['#4dabf7', '#e4572e', '#2a9d8f'][index]);
  boat.position.set(-3.3, -0.12, 6.2); boat.rotation.y = 0.35;
  boat.userData.dynamic = true; bake(boat);
  group.add(boat);
  still.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-1.45, DOCK_Y + 0.4, 5.0), new THREE.Vector3(-2.2, 0.2, 5.4), new THREE.Vector3(-2.9, 0.42, 5.0)), 8, 0.02, 4), mat('#d8c08a'), { cast: false }));

  // ---- island name on an arch where the dock meets the plaza
  const arch = new THREE.Group();
  for (const x of [-1.75, 1.75]) arch.add(mesh(cyl(0.11, 0.13, 3.3, 8), postMat, { x, y: 1.65 }));
  arch.add(mesh(box(4.1, 0.9, 0.14), mat(th.post), { y: 3.2 }));
  const signTex = labelTexture(info.name.toUpperCase(), '#fff8e7', '#12344d', 512, 112);
  for (const s of [-1, 1]) arch.add(mesh(new THREE.PlaneGeometry(3.8, 0.72), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7 }), { y: 3.2, z: s * 0.075, ry: s > 0 ? 0 : Math.PI, cast: false }));
  arch.position.set(0, DOCK_Y - 0.05, 10.6);
  still.add(arch);

  const emitters = [];
  const flames = [];
  const fireMat = new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ff7a1a', emissiveIntensity: 2.4, roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffcf70', emissiveIntensity: 0.7, roughness: 0.2 });
  const torch = (x, z) => {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.04, 0.05, 1.9, 6), mat('#6b4a2a'), { y: 0.95 }));
    g.add(mesh(cyl(0.11, 0.06, 0.22, 8), mat('#3d2a1a'), { y: 1.95 }));
    const f = mesh(new THREE.ConeGeometry(0.11, 0.36, 6), fireMat, { y: 2.2, cast: false });
    f.userData.dynamic = true; g.add(f); flames.push(f);
    return place(g, x, z, 0.1);
  };
  const stripes = (cA, cB) => stripeTexture(cA, cB, 8, true);

  // ---- theme-specific buildings and landmark
  if (index === 0) {
    // bakery shack with thatched roof
    const shack = new THREE.Group();
    const wt = woodTexture('#ffd9a8', 7, 70);
    shack.add(mesh(box(4.4, 2.5, 3.4), mat('#ffffff', { map: wt }), { y: 1.25 }));
    for (const [x, z] of [[2.2, 1.7], [2.2, -1.7], [-2.2, 1.7], [-2.2, -1.7]]) shack.add(mesh(cyl(0.13, 0.13, 2.6, 8), mat('#7a5630'), { x, y: 1.3, z }));
    const thatch = mat('#d9b25c', { flatShading: true, roughness: 1 });
    shack.add(mesh(new THREE.ConeGeometry(3.9, 2.0, 4), thatch, { y: 3.45, ry: Math.PI / 4, s: [1.05, 1, 0.9] }));
    shack.add(mesh(new THREE.ConeGeometry(4.15, 0.55, 4), mat('#c49a47', { flatShading: true }), { y: 2.66, ry: Math.PI / 4, s: [1.05, 1, 0.9] }));
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; shack.add(mesh(new THREE.ConeGeometry(0.16, 0.6, 4), mat(i % 2 ? '#c49a47' : '#b88a3c', { flatShading: true }), { x: Math.cos(a) * 2.75, y: 2.35, z: Math.sin(a) * 2.3, rx: Math.PI })); } // ragged eaves
    shack.add(mesh(box(1.0, 1.75, 0.1), mat('#7a4d28', { map: woodTexture('#7a4d28', 4, 9) }), { x: -1.15, y: 0.88, z: -1.72 }));
    shack.add(mesh(sph(0.05, 6, 5), mat('#ffd43b'), { x: -0.82, y: 0.9, z: -1.8 }));
    const win = windowBox(1.5, 0.9, glass, '#fff8e7'); win.position.set(0.95, 1.5, -1.73); win.rotation.y = Math.PI; shack.add(win);
    shack.add(mesh(box(1.9, 0.08, 0.45), mat('#7a5630'), { x: 0.95, y: 0.95, z: -1.95 }));
    for (let i = 0; i < 4; i++) shack.add(mesh(sph(0.16, 8, 6), mat(i % 2 ? '#e0a24e' : '#d18f3a'), { x: 0.35 + i * 0.4, y: 1.08, z: -1.95, s: [1, 0.75, 1.5] })); // loaves on the sill
    shack.add(mesh(box(2.1, 0.06, 1.1), mat('#ffffff', { map: stripes('#ffffff', '#e4572e') }), { x: 0.95, y: 2.2, z: -2.2, rx: -0.35 }));
    shack.add(mesh(cyl(0.2, 0.24, 1.3, 8), mat('#b5694a'), { x: 1.4, y: 3.5, z: 0.6 }));
    const board = new THREE.Group(); // bakery sign: a pretzel-coloured board
    board.add(mesh(box(1.5, 0.5, 0.08), mat('#7a5630')));
    board.add(mesh(new THREE.PlaneGeometry(1.4, 0.4), new THREE.MeshStandardMaterial({ map: labelTexture('BAKERY', '#fff8e7', '#b5452a', 256, 72), roughness: 0.7 }), { z: -0.045, ry: Math.PI, cast: false }));
    board.position.set(-1.15, 2.15, -1.78); shack.add(board);
    place(shack, -4.6, 16.6, 0.2).rotation.y = 0.5;
    emitters.push({ pos: new THREE.Vector3(-4.6 + 1.6, 5.4, 16.6 + 0.0), rate: 1.6, dark: false });
    // round hut
    const hut = new THREE.Group();
    hut.add(mesh(cyl(1.5, 1.5, 2.0, 12), mat('#f3d9b1', { map: woodTexture('#f3d9b1', 6, 71) }), { y: 1.0 }));
    hut.add(mesh(new THREE.ConeGeometry(2.2, 1.7, 12), thatch, { y: 2.8 }));
    hut.add(mesh(box(0.8, 1.5, 0.1), mat('#2a9d8f'), { y: 0.75, z: -1.48 }));
    const hw = windowBox(0.6, 0.6, glass, '#fff8e7'); hw.position.set(1.05, 1.25, -1.08); hw.rotation.y = Math.PI - 0.77; hut.add(hw);
    place(hut, 6.4, 18.3, 0.15).rotation.y = -0.4;
    // fruit stall
    place(stall(r, stripes('#ffffff', '#f59f00'), ['#ff922b', '#ffd43b', '#fa5252', '#94d82d']), 4.1, 13.9, 0.02).rotation.y = Math.PI - 0.5;
    // lighthouse on the hill
    const lh = new THREE.Group();
    lh.add(mesh(cyl(1.5, 1.9, 0.8, 12), mat('#b9b7a8'), { y: 0.4 }));
    for (let i = 0; i < 5; i++) lh.add(mesh(cyl(1.15 - i * 0.1, 1.25 - i * 0.1, 1.5, 14), mat(i % 2 ? '#e4572e' : '#f7f3ea'), { y: 1.55 + i * 1.5 }));
    lh.add(mesh(cyl(1.15, 1.0, 0.16, 14), mat('#3b3f46'), { y: 8.35 }));
    lh.add(mesh(new THREE.TorusGeometry(1.1, 0.035, 5, 16), mat('#3b3f46'), { y: 8.85, rx: Math.PI / 2 }));
    lh.add(mesh(cyl(0.6, 0.6, 1.0, 10), new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd66b', emissiveIntensity: 1.6 }), { y: 8.9, cast: false }));
    lh.add(mesh(new THREE.ConeGeometry(0.95, 0.9, 10), mat('#e4572e'), { y: 9.85 }));
    lh.add(mesh(sph(0.1, 6, 5), mat('#ffd43b'), { y: 10.35 }));
    lh.add(mesh(box(0.5, 1.0, 0.1), mat('#7a4d28'), { y: 1.2, z: -1.2 }));
    place(lh, 5.2, 26.5, 0.3);
    // beach life
    for (const [x, z, cA] of [[7.4, 12.6, '#f59f00'], [-8.3, 13.2, '#e4572e']]) {
      const umb = new THREE.Group();
      umb.add(mesh(cyl(0.05, 0.05, 2.6, 6), mat('#f1ede2'), { y: 1.3 }));
      umb.add(mesh(new THREE.ConeGeometry(1.7, 0.7, 10), mat('#ffffff', { map: stripeTexture('#ffffff', cA, 10, true), flatShading: true }), { y: 2.75 }));
      umb.rotation.z = 0.12;
      place(umb, x, z, 0.2);
      place(mesh(box(1.0, 0.03, 2.0), mat('#ffffff', { map: stripeTexture('#74c0fc', '#ffffff', 8, false) }), { cast: false }), x + (x > 0 ? -1.3 : 1.3), z + 1.1, -0.04).rotation.y = 0.3;
    }
    for (const [x, cA] of [[-7.6, '#63e6be'], [-7.1, '#ff8787']]) place(mesh(sph(1, 10, 6), mat(cA), { s: [0.28, 1.15, 0.05], rx: -0.25, y: 1.0 }), x, 16.2 + (x + 7.6) * 0.3, -1.0); // surfboards
    const pA = new THREE.Vector3(-3.4, 3.4, 11.4), pB = new THREE.Vector3(4.6, 3.5, 11.8);
    for (const p of [pA, pB]) still.add(mesh(cyl(0.06, 0.07, 3.0, 6), postMat, { x: p.x, y: p.y - 1.3, z: p.z }));
    still.add(poleFlags(pA, pB, 0.7, ['#e4572e', '#ffd43b', '#2a9d8f', '#f6ecd4', '#4dabf7']));
    still.add(poleFlags(pB, new THREE.Vector3(6.4, 3.3, 17.0), 0.6, ['#e4572e', '#ffd43b', '#2a9d8f', '#f6ecd4', '#4dabf7']));
  } else if (index === 1) {
    // cobbled quay with a stone edge
    still.add(mesh(cyl(PLAZA_R - 0.2, PLAZA_R - 0.2, 0.1, 28), mat('#ffffff', { map: speckleTexture('#b9bcc0', 900, 21, 0.3, 4) }), { x: plaza.x, y: plaza.y + 0.02, z: plaza.z, cast: false }));
    for (let i = 0; i < 20; i++) { const a = Math.PI + 0.25 + (i / 19) * (Math.PI - 0.5); still.add(mesh(box(0.85, 0.5, 0.5), mat(i % 2 ? '#a3a7ab' : '#8f9498'), { x: plaza.x + Math.cos(a) * PLAZA_R, y: plaza.y - 0.05, z: plaza.z + Math.sin(a) * PLAZA_R, ry: -a + Math.PI / 2 })); }
    // row of tall houses
    const houses = [['#ff8f8f', '#34506b', 2.5, 4.4], ['#ffe08a', '#a8452f', 2.3, 5.2], ['#8fd3f4', '#34506b', 2.6, 4.0], ['#c9b6f5', '#a8452f', 2.2, 4.8]];
    houses.forEach(([wall, roof, w, h], i) => {
      const g = new THREE.Group();
      g.add(mesh(box(w, h, 3.0), mat(wall), { y: h / 2 }));
      g.add(mesh(prismGeo(w + 0.3, 1.5, 3.3), mat(roof, { flatShading: true }), { y: h }));
      g.add(mesh(box(w + 0.1, 0.14, 3.1), mat('#fff8e7'), { y: h - 0.07 }));
      g.add(mesh(box(0.34, 0.9, 0.34), mat('#8a6f5f'), { x: w * 0.25, y: h + 1.2, z: 0.6 }));
      const floors = Math.floor((h - 1.6) / 1.25);
      for (let f = 0; f < floors; f++) for (const x of [-w * 0.24, w * 0.24]) {
        const wn = windowBox(0.55, 0.7, glass, '#fff8e7'); wn.position.set(x, 2.3 + f * 1.25, -1.51); wn.rotation.y = Math.PI; g.add(wn);
        if (f === 0) { g.add(mesh(box(0.7, 0.16, 0.2), mat('#7a5630'), { x, y: 1.82, z: -1.62 })); for (let k = 0; k < 3; k++) g.add(mesh(sph(0.09, 6, 4), mat(['#ff6b9d', '#ffd43b', '#fa5252'][(i + k) % 3]), { x: x - 0.2 + k * 0.2, y: 1.96, z: -1.62 })); }
      }
      g.add(mesh(box(0.75, 1.4, 0.1), mat(['#2f6fb0', '#2b8a3e', '#a8452f', '#34506b'][i]), { y: 0.7, z: -1.52 }));
      g.add(mesh(box(0.9, 0.08, 0.5), mat('#8f9498'), { y: 0.04, z: -1.7 }));
      if (i % 2 === 0) g.add(mesh(box(w * 0.9, 0.05, 0.9), mat('#ffffff', { map: stripes('#ffffff', ['#2f6fb0', '#e4572e'][i / 2 % 2]) }), { y: 1.78, z: -1.95, rx: -0.3 }));
      const a = -0.55 + i * 0.36;
      place(g, plaza.x - 6.6 + i * 4.3, plaza.z + 5.4 - Math.abs(i - 1.5) * 0.9, 0.3).rotation.y = (i - 1.5) * -0.22 + a * 0;
    });
    // clock tower
    const tower = new THREE.Group();
    const stone = mat('#ffffff', { map: speckleTexture('#cfc8b8', 600, 31, 0.22, 3) });
    tower.add(mesh(box(2.6, 8.5, 2.6), stone, { y: 4.25 }));
    tower.add(mesh(box(3.0, 0.3, 3.0), mat('#a39a88'), { y: 6.6 }));
    tower.add(mesh(box(3.0, 0.3, 3.0), mat('#a39a88'), { y: 8.6 }));
    const clock = new THREE.MeshStandardMaterial({ map: clockTexture(), roughness: 0.6 });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; tower.add(mesh(new THREE.CircleGeometry(0.95, 24), clock, { x: Math.sin(a) * 1.32, y: 7.6, z: Math.cos(a) * 1.32, ry: a, cast: false })); }
    tower.add(mesh(new THREE.ConeGeometry(2.2, 3.0, 4), mat('#34506b', { flatShading: true }), { y: 10.25, ry: Math.PI / 4 }));
    tower.add(mesh(cyl(0.04, 0.04, 1.2, 5), mat('#3b3f46'), { y: 12.2 }));
    tower.add(mesh(new THREE.ConeGeometry(0.2, 0.5, 3), mat('#e4572e'), { x: 0.25, y: 12.5, rz: -Math.PI / 2, s: [1, 1, 0.1] }));
    tower.add(mesh(box(0.8, 1.6, 0.1), mat('#5e3a1c'), { y: 0.8, z: -1.32 }));
    place(tower, 4.6, 26.2, 0.4).rotation.y = 0.3;
    // fish market stall, street lamps with string lights, a bench, cargo
    place(stall(r, stripes('#ffffff', '#2f6fb0'), ['#74c0fc', '#a5d8ff', '#ced4da', '#ffa94d']), 4.4, 13.4, 0.0).rotation.y = Math.PI - 0.55;
    const bulbA = new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd24a', emissiveIntensity: 2.2 });
    const lampAt = [[-3.6, 11.9], [4.6, 11.6], [5.4, 17.6], [-4.2, 17.9]];
    const tops = lampAt.map(([x, z]) => {
      const g = new THREE.Group();
      g.add(mesh(cyl(0.06, 0.09, 3.2, 6), mat('#2c3138'), { y: 1.6 }));
      g.add(mesh(cyl(0.16, 0.1, 0.12, 8), mat('#2c3138'), { y: 3.2 }));
      g.add(mesh(sph(0.2, 10, 8), bulbA, { y: 3.42, cast: false }));
      place(g, x, z, 0.05);
      return new THREE.Vector3(x, g.position.y + 3.15, z);
    });
    for (let i = 0; i < 4; i++) still.add(poleFlags(tops[i], tops[(i + 1) % 4], 0.55, null, [bulbA]));
    const bench = new THREE.Group();
    bench.add(mesh(box(1.6, 0.08, 0.5), mat('#8a6238'), { y: 0.45 })); bench.add(mesh(box(1.6, 0.5, 0.07), mat('#8a6238'), { y: 0.8, z: 0.25, rx: 0.15 }));
    for (const x of [-0.7, 0.7]) bench.add(mesh(box(0.08, 0.45, 0.45), mat('#2c3138'), { x, y: 0.22 }));
    place(bench, -3.4, 14.6, 0).rotation.y = 1.9;
    place(crateStack(r, '#b98550'), -2.9, 12.2, 0.0).rotation.y = 0.4;
    const an = new THREE.Group(); // big old anchor as a monument
    const iron = mat('#3b3f46', { metalness: 0.5, roughness: 0.5 });
    an.add(mesh(cyl(0.09, 0.09, 2.0, 8), iron, { y: 1.0 })); an.add(mesh(new THREE.TorusGeometry(0.2, 0.06, 6, 12), iron, { y: 2.15 }));
    an.add(mesh(new THREE.TorusGeometry(0.75, 0.09, 6, 16, Math.PI), iron, { y: 0.75, rz: Math.PI })); an.add(mesh(cyl(0.07, 0.07, 1.1, 6), iron, { y: 1.7, rz: Math.PI / 2 }));
    an.rotation.z = 0.25;
    place(an, 8.4, 14.4, 0.1);
  } else {
    // volcano: noisy cone, glowing crater, lava streak
    const vol = new THREE.Group();
    const vg = new THREE.CylinderGeometry(1.6, 7.6, 10, 18, 8, true);
    const vp = vg.attributes.position, vc = [];
    const rockA = new THREE.Color('#4a4340'), rockB = new THREE.Color('#6b5d55'), hot = new THREE.Color('#c2410c'), green = new THREE.Color('#3f8f48');
    for (let i = 0; i < vp.count; i++) {
      const x = vp.getX(i), y = vp.getY(i), z = vp.getZ(i);
      const k = (y + 5) / 10;
      const n = fbm3(x * 0.5 + 3, y * 0.4, z * 0.5);
      const f = 1 + (n - 0.5) * 0.5 * (1 - k * 0.5);
      vp.setXYZ(i, x * f, y + (k > 0.95 ? (n - 0.5) * 1.2 : 0), z * f);
      c.copy(green).lerp(rockA, smooth(0.08, 0.35, k + (n - 0.5) * 0.3)).lerp(rockB, smooth(0.5, 0.9, k) * 0.7).lerp(hot, smooth(0.88, 1.0, k) * 0.8);
      vc.push(c.r, c.g, c.b);
    }
    vg.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3));
    vg.computeVertexNormals();
    vol.add(mesh(vg, mat('#ffffff', { vertexColors: true, flatShading: true }), { y: 5 }));
    const lava = new THREE.MeshStandardMaterial({ color: '#ffb13b', emissive: '#ff5a1a', emissiveIntensity: 2.6, roughness: 0.6 });
    vol.add(mesh(cyl(1.75, 1.2, 0.3, 14), lava, { y: 9.6, cast: false }));
    const flow = new THREE.CatmullRomCurve3([new THREE.Vector3(0.9, 9.9, -1.3), new THREE.Vector3(1.6, 8.0, -2.2), new THREE.Vector3(1.9, 6.0, -3.5), new THREE.Vector3(3.0, 4.0, -4.3), new THREE.Vector3(3.2, 2.4, -5.6)]);
    vol.add(mesh(new THREE.TubeGeometry(flow, 14, 0.3, 5), lava, { cast: false }));
    place(vol, 4.2, 27.2, 1.2);
    emitters.push({ pos: new THREE.Vector3(4.2, heightAt(4.2, 27.2) + 9.2, 27.2), rate: 3.2, dark: true, big: true });
    // stilt huts with leaf roofs
    for (const [x, z, ry, s] of [[-4.8, 16.9, 0.5, 1], [6.3, 17.8, -0.5, 0.85]]) {
      const hut = new THREE.Group();
      for (const [px, pz] of [[1.3, 1.1], [1.3, -1.1], [-1.3, 1.1], [-1.3, -1.1]]) hut.add(mesh(cyl(0.09, 0.1, 3.4, 6), mat('#8a6a3a'), { x: px, y: 1.7, z: pz }));
      hut.add(mesh(box(3.2, 0.14, 2.8), mat('#a67a4b', { map: woodTexture('#a67a4b', 6, 77) }), { y: 1.2 }));
      hut.add(mesh(box(2.8, 1.6, 2.4), mat('#c9a35f', { map: stripeTexture('#c9a35f', '#b58d4a', 16, true) }), { y: 2.05 }));
      hut.add(mesh(new THREE.ConeGeometry(2.9, 2.3, 4), mat('#5d8a3a', { flatShading: true }), { y: 4.0, ry: Math.PI / 4, s: [1.05, 1, 0.92] }));
      hut.add(mesh(new THREE.ConeGeometry(3.15, 0.7, 4), mat('#7a9a44', { flatShading: true }), { y: 3.0, ry: Math.PI / 4, s: [1.05, 1, 0.92] }));
      hut.add(mesh(box(0.8, 1.2, 0.08), mat('#3d2a1a'), { y: 1.88, z: -1.21 }));
      const wn = windowBox(0.6, 0.5, glass, '#6b4a2a'); wn.position.set(0.85, 2.2, -1.21); wn.rotation.y = Math.PI; hut.add(wn);
      for (let i = 0; i < 4; i++) hut.add(mesh(box(0.7, 0.06, 0.22), mat('#8a6a3a'), { x: -0.2, y: 1.05 - i * 0.3, z: -1.55 - i * 0.26 })); // steps
      hut.scale.setScalar(s);
      place(hut, x, z, 0.2).rotation.y = ry;
    }
    // tiki statues flanking the path, torches, a cauldron on a fire
    for (const [x, z, hgt] of [[-2.7, 12.3, 1], [3.9, 12.1, 1.25]]) {
      const tk = new THREE.Group();
      const wood = mat('#8a5a2b'), darkw = mat('#5e3a1c');
      tk.add(mesh(cyl(0.42, 0.5, 2.2, 8), wood, { y: 1.1 }));
      tk.add(mesh(box(0.8, 0.14, 0.3), darkw, { y: 1.75, z: -0.36 })); // brow
      for (const s of [-1, 1]) { tk.add(mesh(sph(0.11, 8, 6), mat('#fff8e7'), { x: s * 0.2, y: 1.55, z: -0.42 })); tk.add(mesh(sph(0.05, 6, 5), mat('#151515'), { x: s * 0.2, y: 1.55, z: -0.51 })); }
      tk.add(mesh(box(0.22, 0.5, 0.22), darkw, { y: 1.3, z: -0.45 })); // nose
      tk.add(mesh(box(0.66, 0.26, 0.12), mat('#3d2a1a'), { y: 0.75, z: -0.46 })); // mouth
      for (let i = 0; i < 4; i++) tk.add(mesh(box(0.1, 0.12, 0.06), mat('#fff8e7'), { x: -0.24 + i * 0.16, y: 0.8, z: -0.52 }));
      tk.add(mesh(cyl(0.5, 0.44, 0.24, 8), mat('#e4572e'), { y: 2.3 }));
      for (let i = 0; i < 6; i++) tk.add(mesh(new THREE.ConeGeometry(0.1, 0.5, 4), mat(i % 2 ? '#2f8f3f' : '#ffb703', { flatShading: true }), { x: Math.cos(i * 1.05) * 0.3, y: 2.65, z: Math.sin(i * 1.05) * 0.3, rz: -Math.cos(i * 1.05) * 0.5, rx: Math.sin(i * 1.05) * 0.5 }));
      tk.scale.setScalar(hgt);
      place(tk, x, z, 0.1);
    }
    for (const [x, z] of [[-3.7, 10.9], [4.9, 10.8], [-5.6, 14.2], [7.1, 14.6], [0.4, 19.3]]) torch(x, z);
    const pot = new THREE.Group();
    for (let i = 0; i < 5; i++) pot.add(mesh(cyl(0.06, 0.07, 0.9, 5), mat('#5e3a1c'), { x: Math.cos(i * 1.26) * 0.3, y: 0.12, z: Math.sin(i * 1.26) * 0.3, rz: Math.PI / 2, ry: i * 1.26 }));
    const pf = mesh(new THREE.ConeGeometry(0.3, 0.6, 6), fireMat, { y: 0.4, cast: false }); pf.userData.dynamic = true; pot.add(pf); flames.push(pf);
    pot.add(mesh(new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65), mat('#2d3035', { metalness: 0.4, roughness: 0.5 }), { y: 1.05 }));
    pot.add(mesh(cyl(0.44, 0.44, 0.04, 12), mat('#c2d96a'), { y: 1.2, cast: false }));
    for (const s of [-1, 1]) pot.add(mesh(cyl(0.04, 0.05, 1.7, 5), mat('#5e3a1c'), { x: s * 0.85, y: 0.85, rz: s * 0.25 }));
    pot.add(mesh(cyl(0.03, 0.03, 1.5, 5), mat('#5e3a1c'), { y: 1.62, rz: Math.PI / 2 }));
    place(pot, 1.9, 15.6, 0.0);
    emitters.push({ pos: new THREE.Vector3(1.9, plaza.y + 1.5, 15.6), rate: 1.2, dark: false });
    for (let i = 0; i < 2; i++) { // drums
      place(mesh(cyl(0.34, 0.28, 0.6, 10), mat('#a8452f'), { y: 0.3 }), -1.6 + i * 0.8, 16.6, 0);
      place(mesh(cyl(0.35, 0.35, 0.04, 10), mat('#f1e3c4'), { y: 0.62 }), -1.6 + i * 0.8, 16.6, 0);
    }
  }

  // ---- shared greenery and beach clutter
  const palms = [];
  const palmSpots = [[[-6.2, 20.5], [8.6, 21.5], [-2.2, 27.5], [8.5, 29], [-9.5, 25.5], [11.2, 17.6], [-4.5, 31.5], [-8.6, 15.8]],
    [[-9.8, 22], [11.5, 20.5], [-3.5, 30.5], [9, 30]],
    [[-7.8, 21], [10.2, 22.5], [-3.2, 29.5], [-10.4, 26.5], [11.6, 18], [8.2, 31.5], [-9.2, 16.2]]][index];
  palmSpots.forEach(([x, z], i) => {
    const sway = i < 3;
    const p = palm(r, 4.8 + r() * 2.4, sway);
    place(p, x + index * 0.6, z + index, 0.2, sway ? group : still);
    if (sway) { p.userData.dynamic = true; bake(p); palms.push(p); }
  });
  if (index === 1) for (const [x, z] of [[-7.4, 25.5], [-1.5, 26.8], [9.8, 25.2], [-11.2, 18.6], [1.2, 31.2], [12.5, 24.2]]) place(leafyTree(r, 3.6 + r() * 1.8), x, z + 1, 0.2);
  if (index === 2) for (let i = 0; i < 16; i++) { const [x, z] = ring(0.2, 0.78); if (clearOfPlaza(x, z, 1.2) && heightAt(x, z) > 0.5) place(junglePlant(r), x, z, 0.1).scale.setScalar(0.9 + r() * 0.8); }
  const flowerSets = [['#ff6b9d', '#ffd43b', '#ffffff'], ['#ffffff', '#b197fc', '#ffd43b'], ['#ff4d6d', '#ffb703', '#ff7a2a']][index];
  for (let i = 0; i < 12; i++) { const [x, z] = ring(0.18, 0.72); if (clearOfPlaza(x, z, 1) && heightAt(x, z) > 0.6) place(bush(r, r() < 0.65 ? flowerSets : null), x, z, 0.1).scale.setScalar(0.8 + r() * 0.6); }
  for (let i = 0; i < 34; i++) { const [x, z] = ring(0.15, 0.86); if (clearOfPlaza(x, z, 0.3) && heightAt(x, z) > 0.35) place(grassTuft(r, i % 2 ? th.grass : '#5fa84a'), x, z, 0.02); }
  for (let i = 0; i < 16; i++) { const [x, z] = ring(0.7, 0.93); if (clearOfPlaza(x, z, 0) && heightAt(x, z) > 0.12 && heightAt(x, z) < 0.9) place(beachBits(r, i % 3), x, z, 0.0); }
  for (let i = 0; i < 8; i++) {
    const [x, z] = ring(0.78, 1.0);
    if (Math.abs(x) < 4 && z < center.z) continue; // keep the dock approach clear
    const s = 0.5 + r() * 1.0;
    const b = boulder(200 + index * 20 + i, s * (1 + r() * 0.5), s * (0.8 + r() * 0.6), s * (1 + r() * 0.4), { color: th.rock, water: -heightAt(x, z) + 0.1 });
    place(b, x, z, 0.15).rotation.y = r() * 6;
  }

  bake(still);

  // ---- a couple of locals pottering about on the plaza
  const locals = [[-1.9, 13.1, 0.4], [2.6, 16.9, -2.4], [-3.6, 15.9, 1.4]].slice(0, 3).map(([x, z, ry], i) => {
    const c = { body: person(900 + index * 10 + i, ['happy', 'blink', 'joy', 'bored'], index), seed: i * 2.7 + index, idle: (i + index) % 3, phase: 0 };
    const g = new THREE.Group();
    g.add(c.body.root);
    g.position.set(x, heightAt(x, z), z); g.rotation.y = ry;
    group.add(g);
    return c;
  });

  // ---- customers queue on the dock, one per open order
  const customers = new Map();
  const leaving = [];
  const queue = new THREE.Group();
  group.add(queue);
  const spotFor = (i) => new THREE.Vector3(i % 2 ? 0.65 : -0.55, DOCK_Y + 0.05, 1.3 + i * 0.95);
  const turn = (c, yaw, dt) => { let d = ((yaw - c.yaw + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; c.yaw += d * Math.min(1, dt * 9); c.group.rotation.y = c.yaw; };
  const tmp = new THREE.Vector3();

  const update = (orders, docked, dt, t) => {
    for (const p of palms) p.userData.crown.rotation.z = Math.sin(t * 0.9 + p.userData.crown.userData.sway) * 0.05;
    lampGlow.emissiveIntensity = 2 + Math.sin(t * 9) * 0.4;
    fireMat.emissiveIntensity = 2.2 + Math.sin(t * 13) * 0.5 + Math.sin(t * 29) * 0.3;
    flames.forEach((f, i) => { f.scale.set(1 + Math.sin(t * 11 + i) * 0.15, 1 + Math.sin(t * 17 + i * 2) * 0.25, 1 + Math.cos(t * 13 + i) * 0.15); f.rotation.z = Math.sin(t * 7 + i) * 0.12; });
    boat.position.y = -0.1 + Math.sin(t * 1.1) * 0.06; boat.rotation.z = Math.sin(t * 0.9) * 0.05;
    for (const c of locals) animate(c, t, dt, { mood: 0 });

    const seen = new Set();
    if (docked) {
      orders.forEach((o, i) => {
        seen.add(o.id);
        let c = customers.get(o.id);
        if (!c) {
          c = customer(o.id, index);
          c.group.position.copy(spotFor(i + 6));
          c.group.rotation.y = c.yaw;
          queue.add(c.group);
          customers.set(o.id, c);
        }
        const d = tmp.copy(spotFor(i)).sub(c.group.position);
        const walking = d.length() > 0.06;
        if (walking) { const step = Math.min(d.length(), dt * 2.4); c.group.position.addScaledVector(d.normalize(), step); }
        turn(c, Math.PI, dt); // face the ship
        c.frac = o.t / o.max;
        const mood = c.frac > 0.5 ? 0 : c.frac > 0.25 ? 1 : 2;
        c.bubble.material = moodMats[mood];
        c.bubble.visible = true;
        c.bubble.position.y = c.top + Math.sin(t * 3 + c.seed) * 0.05;
        animate(c, t, dt, { walking, mood });
      });
    }
    for (const [id, c] of customers) {
      if (seen.has(id)) continue;
      customers.delete(id);
      if (!docked) { queue.remove(c.group); continue; }
      // order gone while docked: fed (time left on the clock) or fed up
      c.state = c.frac > 0.03 ? 'cheer' : 'tantrum';
      c.timer = c.state === 'cheer' ? 1.5 : 1.3;
      c.bubble.material = moodMats[c.state === 'cheer' ? 0 : 2];
      leaving.push(c);
    }
    for (let i = leaving.length - 1; i >= 0; i--) {
      const c = leaving[i];
      c.timer -= dt;
      if (!docked) { queue.remove(c.group); leaving.splice(i, 1); continue; }
      if (c.state === 'cheer' || c.state === 'tantrum') {
        animate(c, t, dt, { act: c.state });
        c.bubble.position.y = c.top + (c.state === 'cheer' ? Math.abs(Math.sin(t * 9 + c.seed)) * 0.3 : 0);
        c.bubble.scale.setScalar(0.8 * (1 + Math.max(0, c.timer - 1) * 0.8));
        if (c.timer <= 0) { c.state = c.state === 'cheer' ? 'skip' : 'storm'; c.bubble.visible = false; }
      } else { // walk back up the dock along the starboard edge and vanish into the village
        const goal = tmp.set(1.05, DOCK_Y + 0.05, 12.5);
        const d = goal.sub(c.group.position);
        const dist = d.length();
        if (Math.abs(c.group.position.x - 1.05) > 0.1 && c.group.position.z < 11) d.set(Math.sign(1.05 - c.group.position.x), 0, 0.5);
        d.normalize();
        c.group.position.addScaledVector(d, dt * (c.state === 'skip' ? 3.2 : 3.8));
        turn(c, Math.atan2(d.x, d.z), dt);
        animate(c, t, dt, { walking: true, fast: c.state === 'storm', act: c.state });
        if (dist < 1.6) c.group.scale.setScalar(Math.max(0.01, dist / 1.6));
        if (dist < 0.25) { queue.remove(c.group); leaving.splice(i, 1); }
      }
    }
  };

  return { group, update, customerSpot: spotFor, emitters, center, shoreRadius: R * 0.93, lagoon: th.lagoon };
}
