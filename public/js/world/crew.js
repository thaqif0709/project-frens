// Crew members and island customers: chunky cartoon people built from primitives, with swappable
// faces (happy, joy, panic, dizzy, ...) and procedural animation. Each rigid body part is merged
// into a single mesh so a whole character costs a handful of draw calls.
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, lerpAngle, bake } from './util.js';
import { nameTexture } from './textures.js';
import { ItemSlot } from './food.js';

const SKIN = ['#f6c9a0', '#8d5a3b', '#e3a878', '#c98a5a', '#f1d3b8', '#6f4630'];
const CREW_COLORS = ['#ff6b6b', '#4dabf7', '#ffd43b', '#b197fc'];
// One look per crew colour so friends can tell each other apart at a glance.
const CREW_LOOKS = [
  { hat: 'toque', hair: '#5a3620', hairStyle: 'short', accent: '#ffffff', skin: 0 },
  { hat: 'beanie', hair: '#2a2320', hairStyle: 'ponytail', glasses: true, accent: '#ffd43b', skin: 3 },
  { hat: 'tall', hair: '#c9772b', hairStyle: 'curly', accent: '#e4572e', skin: 4, freckles: true },
  { hat: 'bandana', hair: '#3a2a22', hairStyle: 'bald', beard: 'full', accent: '#63e6be', skin: 1 },
];

const lerpColor = (a, b, k) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();

// ---------------------------------------------------------------- faces
// Every expression is a little group of eyes, brows and a mouth sitting on the front of the head.
const FACES = {
  happy: { eyes: 'open', brow: -0.08, browY: 0.135, mouth: 'smile' },
  blink: { eyes: 'shut', brow: -0.08, browY: 0.13, mouth: 'smile' },
  joy: { eyes: 'arc', brow: -0.2, browY: 0.15, mouth: 'grin' },
  panic: { eyes: 'wide', brow: -0.45, browY: 0.165, mouth: 'o' },
  dizzy: { eyes: 'cross', brow: -0.3, browY: 0.15, mouth: 'wavy' },
  effort: { eyes: 'open', brow: 0.3, browY: 0.118, mouth: 'flat' },
  bored: { eyes: 'half', brow: 0, browY: 0.12, mouth: 'flat' },
  angry: { eyes: 'open', brow: 0.55, browY: 0.112, mouth: 'frown' },
  shout: { eyes: 'wide', brow: 0.6, browY: 0.125, mouth: 'yell' },
};

function buildFace(name, browColor, lidColor) {
  const f = FACES[name];
  const g = new THREE.Group();
  const dark = mat('#20202a'), white = mat('#ffffff'), brow = mat(browColor);
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * 0.115, 0.035, 0.262);
    eye.rotation.set(-0.1, s * 0.38, 0);
    if (f.eyes === 'open' || f.eyes === 'wide' || f.eyes === 'half') {
      const big = f.eyes === 'wide' ? 1.25 : 1;
      eye.add(mesh(sph(0.062 * big, 12, 10), white, { s: [1, 1.15, 0.45] }));
      const pr = f.eyes === 'wide' ? 0.026 : 0.041;
      eye.add(mesh(sph(pr, 10, 8), dark, { z: 0.02, y: f.eyes === 'half' ? -0.012 : 0, s: [1, 1.15, 0.5] }));
      eye.add(mesh(sph(0.014, 6, 5), white, { x: 0.016, y: 0.022, z: 0.036 }));
      if (f.eyes === 'half') eye.add(mesh(new THREE.SphereGeometry(0.066, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.42), mat(lidColor), { z: 0.004, s: [1, 1.15, 0.5] })); // heavy lid
    } else if (f.eyes === 'arc') {
      eye.add(mesh(new THREE.TorusGeometry(0.045, 0.013, 5, 10, Math.PI), dark, { y: -0.015, z: 0.015 }));
    } else if (f.eyes === 'shut') {
      eye.add(mesh(box(0.085, 0.016, 0.02), dark, { z: 0.015 }));
    } else if (f.eyes === 'cross') {
      eye.add(mesh(box(0.1, 0.02, 0.02), dark, { z: 0.02, rz: 0.78 }));
      eye.add(mesh(box(0.1, 0.02, 0.02), dark, { z: 0.02, rz: -0.78 }));
    }
    g.add(eye);
    g.add(mesh(box(0.1, 0.024, 0.03), brow, { x: s * 0.115, y: f.browY, z: 0.247, rz: s * f.brow, ry: s * 0.38 }));
  }
  const m = new THREE.Group();
  m.position.set(0, -0.105, 0.272);
  m.rotation.x = 0.3;
  const lip = mat('#7a2f2a');
  if (f.mouth === 'smile') m.add(mesh(new THREE.TorusGeometry(0.06, 0.013, 5, 12, Math.PI), lip, { rz: Math.PI, y: 0.035 }));
  else if (f.mouth === 'frown') m.add(mesh(new THREE.TorusGeometry(0.055, 0.013, 5, 12, Math.PI), lip, { y: -0.04 }));
  else if (f.mouth === 'flat') m.add(mesh(box(0.085, 0.016, 0.02), lip));
  else if (f.mouth === 'grin') {
    m.add(mesh(new THREE.CircleGeometry(0.078, 16, Math.PI, Math.PI), mat('#5a1f1f'), { y: 0.035, z: 0.012 }));
    m.add(mesh(box(0.13, 0.022, 0.01), white, { y: 0.024, z: 0.016 }));
    m.add(mesh(sph(0.03, 8, 6), mat('#ff8fa3'), { y: -0.022, z: 0.012, s: [1.2, 0.7, 0.3] }));
  } else if (f.mouth === 'o') m.add(mesh(sph(0.042, 10, 8), mat('#5a1f1f'), { s: [1, 1.35, 0.3], y: -0.01 }));
  else if (f.mouth === 'yell') {
    m.add(mesh(sph(0.06, 10, 8), mat('#5a1f1f'), { s: [1.15, 1.1, 0.3], y: -0.012 }));
    m.add(mesh(box(0.09, 0.02, 0.01), white, { y: 0.03, z: 0.014 }));
  } else if (f.mouth === 'wavy') {
    for (let i = -1; i <= 1; i++) m.add(mesh(new THREE.TorusGeometry(0.022, 0.011, 4, 8, Math.PI), lip, { x: i * 0.044, rz: i === 0 ? 0 : Math.PI }));
  }
  g.add(m);
  g.userData.dynamic = true;
  return bake(g);
}

// ---------------------------------------------------------------- body
// Shared by crew and customers. Faces +Z, feet on y = 0, about 1.5 m to the top of the head.
export function buildBody(color, opts) {
  opts = opts || {};
  const skinHex = opts.skin || SKIN[0];
  const skin = mat(skinHex), cloth = mat(color);
  const hairHex = opts.hair || '#4a2f1b';
  const hair = mat(hairHex);
  const pantsHex = opts.pants || '#2f3b52';
  const outfit = opts.outfit || 'shirt';
  const root = new THREE.Group();
  const torso = new THREE.Group();
  root.add(torso);

  // ---- torso: a pear-shaped lathe so there is a waist, a belly and shoulders
  const prof = (pts) => pts.map((p) => new THREE.Vector2(p[0], p[1]));
  const dress = outfit === 'dress';
  const shape = dress
    ? [[0, 0.17], [0.43, 0.17], [0.4, 0.3], [0.33, 0.48], [0.29, 0.62], [0.3, 0.78], [0.27, 0.9], [0.17, 0.99], [0, 1.0]]
    : [[0, 0.33], [0.26, 0.33], [0.33, 0.42], [0.35, 0.56], [0.335, 0.7], [0.3, 0.84], [0.25, 0.93], [0.16, 0.995], [0, 1.0]];
  torso.add(mesh(new THREE.LatheGeometry(prof(shape), 18), cloth));
  torso.add(mesh(cyl(0.1, 0.12, 0.1, 10), skin, { y: 1.0 })); // neck
  if (outfit === 'chef') {
    const white = mat('#fdfdf8');
    torso.add(mesh(new THREE.LatheGeometry(prof([[0.285, 0.36], [0.345, 0.43], [0.365, 0.56], [0.35, 0.68], [0.33, 0.74]]), 12, -1.05, 2.1), white)); // apron skirt
    torso.add(mesh(box(0.27, 0.2, 0.03), white, { y: 0.8, z: 0.275, rx: -0.3 })); // bib
    torso.add(mesh(box(0.17, 0.11, 0.02), mat('#e6e2d6'), { y: 0.55, z: 0.372, rx: 0.03 })); // pocket
    torso.add(mesh(new THREE.TorusGeometry(0.342, 0.022, 5, 18), white, { y: 0.715, rx: Math.PI / 2 })); // waist tie
    torso.add(mesh(sph(0.05, 8, 6), white, { y: 0.72, z: -0.35, s: [1.6, 1, 0.6] })); // bow at the back
    for (const s of [-1, 1]) torso.add(mesh(box(0.035, 0.26, 0.02), white, { x: s * 0.12, y: 0.93, z: 0.2, rx: -0.75, rz: -s * 0.25 })); // straps
    // neckerchief
    const acc = mat(opts.accent || '#ffffff');
    torso.add(mesh(new THREE.TorusGeometry(0.15, 0.04, 6, 14), acc, { y: 0.99, rx: Math.PI / 2 }));
    torso.add(mesh(new THREE.ConeGeometry(0.1, 0.17, 4), acc, { y: 0.9, z: 0.17, rx: Math.PI + 0.35, s: [1, 1, 0.35] }));
    torso.add(mesh(sph(0.04, 8, 6), acc, { y: 0.975, z: 0.17 }));
  } else {
    if (opts.belt) torso.add(mesh(new THREE.TorusGeometry(0.335, 0.025, 5, 18), mat(opts.belt), { y: dress ? 0.62 : 0.44, rx: Math.PI / 2, s: dress ? [0.88, 0.88, 1] : 1 }));
    if (outfit === 'stripes') for (const y of [0.52, 0.64, 0.76]) torso.add(mesh(new THREE.TorusGeometry(y === 0.76 ? 0.318 : 0.343, 0.018, 4, 18), mat('#ffffff'), { y, rx: Math.PI / 2 }));
    if (outfit === 'hawaiian') {
      const dots = mat(opts.accent || '#ffffff');
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4, y = 0.45 + ((i * 0.37) % 1) * 0.42;
        const rr = y < 0.56 ? 0.345 : y < 0.7 ? 0.34 : 0.31;
        torso.add(mesh(sph(0.04, 6, 5), dots, { x: Math.sin(a) * rr, y, z: Math.cos(a) * rr, s: [1, 1, 1] }));
      }
      torso.add(mesh(new THREE.TorusGeometry(0.17, 0.035, 5, 12), mat(lerpColor(color, '#ffffff', 0.55)), { y: 0.985, rx: Math.PI / 2 })); // collar
    }
    if (outfit === 'overalls') {
      const denim = mat(pantsHex);
      torso.add(mesh(new THREE.LatheGeometry(prof([[0.27, 0.33], [0.34, 0.42], [0.36, 0.56], [0.345, 0.66]]), 18), denim));
      torso.add(mesh(box(0.26, 0.22, 0.03), denim, { y: 0.76, z: 0.3, rx: -0.22 }));
      for (const s of [-1, 1]) { torso.add(mesh(box(0.045, 0.3, 0.025), denim, { x: s * 0.13, y: 0.93, z: 0.2, rx: -0.75, rz: -s * 0.2 })); torso.add(mesh(sph(0.022, 6, 5), mat('#ffd43b'), { x: s * 0.1, y: 0.85, z: 0.3 })); }
    }
    if (opts.lei) for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; torso.add(mesh(sph(0.045, 6, 5), mat(['#ff6b9d', '#ffd43b', '#ffffff', '#ff922b'][i % 4]), { x: Math.sin(a) * 0.2, y: 0.95 - Math.cos(a) * 0.05 - 0.02, z: Math.cos(a) * 0.2 })); }
  }

  // ---- head
  const head = new THREE.Group();
  head.position.y = 1.22;
  head.userData.dynamic = true;
  head.add(mesh(sph(0.3, 20, 16), skin, { s: [1, 0.94, 0.96] }));
  const shade = mat(lerpColor(skinHex, '#b5533c', 0.22));
  head.add(mesh(sph(0.036, 8, 6), shade, { y: -0.025, z: 0.288 })); // nose
  for (const s of [-1, 1]) {
    head.add(mesh(sph(0.07, 8, 6), skin, { x: s * 0.285, y: 0.0, s: [0.5, 1, 0.8] })); // ears
    head.add(mesh(sph(0.052, 8, 6), mat(lerpColor(skinHex, '#ff7d8c', 0.5)), { x: s * 0.185, y: -0.072, z: 0.218, s: [1, 0.62, 0.35], ry: s * 0.6 })); // blush
    if (opts.freckles) for (let i = 0; i < 3; i++) head.add(mesh(sph(0.009, 4, 3), shade, { x: s * (0.14 + i * 0.03), y: -0.035 + (i % 2) * 0.02, z: 0.262 - i * 0.012 }));
  }
  // hair
  const style = opts.hairStyle || 'short';
  if (style !== 'bald') head.add(mesh(new THREE.SphereGeometry(0.316, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, { y: 0.015, rx: -0.3 }));
  if (style === 'short') for (let i = -1; i <= 1; i++) head.add(mesh(sph(0.075, 8, 6), hair, { x: i * 0.11, y: 0.2 - Math.abs(i) * 0.03, z: 0.215, s: [1.2, 0.8, 0.8] }));
  if (style === 'bun') head.add(mesh(sph(0.13, 10, 8), hair, { y: 0.3, z: -0.12 }));
  if (style === 'ponytail') { head.add(mesh(sph(0.07, 8, 6), hair, { y: 0.1, z: -0.3 })); head.add(mesh(new THREE.CapsuleGeometry(0.06, 0.22, 4, 8), hair, { y: -0.08, z: -0.38, rx: 0.5 })); }
  if (style === 'long') { head.add(mesh(sph(0.3, 14, 10), hair, { y: -0.12, z: -0.08, s: [1.06, 1.15, 0.85] })); for (const s of [-1, 1]) head.add(mesh(sph(0.1, 8, 6), hair, { x: s * 0.26, y: -0.16, z: 0.04, s: [0.7, 1.6, 0.9] })); }
  if (style === 'curly') for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2; head.add(mesh(sph(0.115, 8, 6), hair, { x: Math.cos(a) * 0.25, y: 0.1 + (i % 2) * 0.07, z: Math.sin(a) * 0.23 - 0.03 })); }
  if (style === 'curly' && !opts.hat) for (let i = 0; i < 5; i++) head.add(mesh(sph(0.13, 8, 6), hair, { x: (i - 2) * 0.1, y: 0.27 - Math.abs(i - 2) * 0.03, z: (i % 2) * 0.1 - 0.05 }));
  if (style === 'mohawk') for (let i = 0; i < 5; i++) head.add(mesh(new THREE.ConeGeometry(0.07, 0.2, 5), mat(opts.hair || '#e4572e'), { y: 0.33 - Math.abs(i - 2) * 0.035, z: 0.16 - i * 0.09, rx: (i - 2) * -0.3 }));
  if (style === 'bald') for (const s of [-1, 1]) head.add(mesh(sph(0.1, 8, 6), hair, { x: s * 0.24, y: 0.08, z: -0.1, s: [0.6, 0.9, 1.3] }));
  if (opts.beard === 'full') {
    head.add(mesh(new THREE.SphereGeometry(0.305, 16, 8, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), hair, { rx: 0.42, z: 0.02, y: -0.01 }));
    for (const s of [-1, 1]) head.add(mesh(sph(0.05, 8, 6), hair, { x: s * 0.06, y: -0.06, z: 0.285, s: [1.5, 0.7, 0.7], rz: -s * 0.3 }));
  } else if (opts.beard === 'moustache') {
    for (const s of [-1, 1]) head.add(mesh(sph(0.05, 8, 6), hair, { x: s * 0.06, y: -0.062, z: 0.285, s: [1.6, 0.7, 0.7], rz: -s * 0.35 }));
  }
  if (opts.glasses) {
    const frame = mat('#22252e');
    for (const s of [-1, 1]) { head.add(mesh(new THREE.TorusGeometry(0.078, 0.012, 5, 14), frame, { x: s * 0.115, y: 0.035, z: 0.292, ry: s * 0.3 })); head.add(mesh(box(0.16, 0.014, 0.014), frame, { x: s * 0.24, y: 0.045, z: 0.2, ry: s * 1.15 })); }
    head.add(mesh(box(0.07, 0.014, 0.014), frame, { y: 0.04, z: 0.31 }));
  }
  // hats
  const hatHex = opts.hatColor || color;
  const white = mat('#ffffff');
  const hat = opts.hat;
  if (hat === 'toque' || hat === 'tall') {
    const tall = hat === 'tall';
    const h = new THREE.Group();
    h.add(mesh(cyl(0.235, 0.225, tall ? 0.34 : 0.2, 16), white, { y: tall ? 0.39 : 0.32 }));
    h.add(mesh(cyl(0.24, 0.24, 0.065, 16), mat(hatHex), { y: 0.245 }));
    const top = tall ? 0.6 : 0.47;
    for (const [x, z, s] of [[0, 0, 0.21], [0.15, 0.05, 0.165], [-0.15, 0.05, 0.165], [0.04, -0.14, 0.165], [-0.02, 0.14, 0.16], [0.11, -0.1, 0.13], [-0.11, -0.1, 0.13]]) h.add(mesh(sph(s, 10, 8), white, { x, y: top + (x === 0 && z === 0 ? 0.03 : 0), z }));
    if (tall) { h.rotation.z = -0.12; h.position.x = 0.03; }
    head.add(h);
  } else if (hat === 'beanie') {
    head.add(mesh(cyl(0.245, 0.24, 0.13, 16), white, { y: 0.285 }));
    head.add(mesh(cyl(0.25, 0.25, 0.05, 16), mat(hatHex), { y: 0.235 }));
    head.add(mesh(sph(0.27, 14, 10), white, { x: 0.05, y: 0.37, s: [1.08, 0.42, 1.08], rz: -0.18 }));
  } else if (hat === 'bandana') {
    head.add(mesh(new THREE.SphereGeometry(0.322, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), white, { y: 0.02, rx: -0.28 }));
    head.add(mesh(new THREE.TorusGeometry(0.29, 0.03, 5, 18), mat(hatHex), { y: 0.09, rx: Math.PI / 2 - 0.28, z: -0.02 }));
    head.add(mesh(sph(0.055, 8, 6), mat(hatHex), { y: 0.0, z: -0.31 }));
    for (const s of [-1, 1]) head.add(mesh(new THREE.ConeGeometry(0.05, 0.2, 4), mat(hatHex), { x: s * 0.07, y: -0.09, z: -0.34, rz: s * 0.5, s: [1, 1, 0.35] }));
  } else if (hat === 'straw') {
    const straw = mat('#e9c877');
    head.add(mesh(cyl(0.5, 0.52, 0.025, 20), straw, { y: 0.19, rx: -0.08 }));
    head.add(mesh(cyl(0.22, 0.26, 0.17, 16), straw, { y: 0.28, rx: -0.08 }));
    head.add(mesh(cyl(0.265, 0.265, 0.05, 16), mat(hatHex), { y: 0.225, rx: -0.08 }));
  } else if (hat === 'cap') {
    head.add(mesh(new THREE.SphereGeometry(0.318, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), mat(hatHex), { y: 0.03, rx: -0.12 }));
    head.add(mesh(cyl(0.2, 0.2, 0.025, 14), mat(hatHex), { y: 0.15, z: 0.3, s: [1, 1, 0.85], rx: 0.15 }));
    head.add(mesh(sph(0.03, 6, 5), white, { y: 0.345, z: -0.03 }));
  } else if (hat === 'visor') {
    head.add(mesh(new THREE.TorusGeometry(0.295, 0.03, 5, 18), mat(hatHex), { y: 0.14, rx: Math.PI / 2 }));
    head.add(mesh(cyl(0.22, 0.22, 0.02, 14), mat(hatHex), { y: 0.13, z: 0.3, s: [1, 1, 0.8], rx: 0.2 }));
  } else if (hat === 'bucket') {
    head.add(mesh(cyl(0.24, 0.3, 0.2, 16), mat(hatHex), { y: 0.24 }));
    head.add(mesh(cyl(0.3, 0.42, 0.07, 16), mat(hatHex), { y: 0.14 }));
  } else if (hat === 'flower') {
    const f = new THREE.Group();
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; f.add(mesh(sph(0.045, 6, 5), mat(hatHex), { x: Math.cos(a) * 0.05, y: Math.sin(a) * 0.05, s: [1, 1, 0.5] })); }
    f.add(mesh(sph(0.03, 6, 5), mat('#ffd43b'), { z: 0.015 }));
    f.position.set(0.25, 0.14, 0.16); f.rotation.y = 0.9;
    head.add(f);
  }
  torso.add(head);
  bake(head);
  // faces
  const faces = {};
  const browHex = lerpColor(hairHex, '#1a1410', 0.35);
  for (const name of opts.faces || ['happy', 'blink']) { const f = buildFace(name, browHex, lerpColor(skinHex, '#7a4a3a', 0.3)); f.visible = false; head.add(f); faces[name] = f; }
  let shown = null;
  const setFace = (name) => { if (name === shown || !faces[name]) return; if (shown) faces[shown].visible = false; faces[name].visible = true; shown = name; };
  setFace('happy');

  // ---- arms: pivots at the shoulders so they can swing. Mitten hands with a thumb.
  const arms = [];
  const longSleeve = outfit === 'chef' || opts.longSleeves;
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.325, 0.9, 0);
    pivot.userData.dynamic = true;
    pivot.add(mesh(sph(0.105, 10, 8), cloth, { y: -0.01 })); // shoulder
    pivot.add(mesh(new THREE.CapsuleGeometry(0.088, 0.1, 4, 10), cloth, { y: -0.12 }));
    pivot.add(mesh(new THREE.CapsuleGeometry(0.076, 0.1, 4, 10), longSleeve ? cloth : skin, { y: -0.26 }));
    if (longSleeve) pivot.add(mesh(cyl(0.088, 0.088, 0.05, 10), mat('#fdfdf8'), { y: -0.325 }));
    pivot.add(mesh(sph(0.097, 10, 8), skin, { y: -0.4, s: [0.95, 1.1, 0.9] }));
    pivot.add(mesh(sph(0.042, 6, 5), skin, { x: -s * 0.02, y: -0.385, z: 0.085 }));
    torso.add(pivot);
    bake(pivot);
    arms.push(pivot);
  }
  bake(torso);

  // ---- legs
  const legs = [];
  const bare = dress || opts.shorts;
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.15, 0.36, 0);
    pivot.userData.dynamic = true;
    if (bare) {
      if (!dress) pivot.add(mesh(cyl(0.115, 0.11, 0.14, 10), mat(pantsHex), { y: -0.07 }));
      pivot.add(mesh(cyl(0.085, 0.075, 0.26, 10), skin, { y: -0.17 }));
    } else pivot.add(mesh(cyl(0.11, 0.095, 0.27, 10), mat(pantsHex), { y: -0.155 }));
    pivot.add(mesh(sph(0.118, 10, 8), mat(opts.shoes || '#3a2c22'), { y: -0.3, z: 0.055, s: [1, 0.62, 1.55] }));
    pivot.add(mesh(cyl(0.118, 0.122, 0.035, 10), mat(opts.soles || '#f1ede2'), { y: -0.343, z: 0.055, s: [1, 1, 1.55] }));
    root.add(pivot);
    bake(pivot);
    legs.push(pivot);
  }
  torso.userData.dynamic = true;
  if (opts.build) root.scale.set(opts.build[0], opts.build[1], opts.build[0]);
  return { root, torso, head, arms, legs, setFace, faces };
}

export class Character {
  constructor(player, isMe) {
    this.id = player.id;
    this.group = new THREE.Group();
    let li = CREW_COLORS.indexOf(player.color);
    if (li < 0) li = player.id % CREW_LOOKS.length;
    const look = CREW_LOOKS[li];
    this.body = buildBody(player.color, Object.assign({ outfit: 'chef', faces: ['happy', 'blink', 'joy', 'panic', 'dizzy', 'effort'] }, look, { skin: SKIN[look.skin], hatColor: player.color }));
    this.group.add(this.body.root);
    // blob shadow keeps feet grounded even with shadows switched off
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.025;
    this.group.add(blob);
    if (isMe) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 28), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
      this.group.add(ring);
    }
    // carried item
    this.hold = new THREE.Group();
    this.hold.position.set(0, 0.74, 0.55);
    this.hold.scale.setScalar(1.2);
    this.body.torso.add(this.hold);
    this.slot = new ItemSlot(this.hold);
    // tools in the right hand
    const hand = this.body.arms[1];
    this.knife = new THREE.Group();
    this.knife.add(mesh(box(0.035, 0.26, 0.09), mat('#dfe6ea', { metalness: 0.8, roughness: 0.25 }), { y: -0.2, z: 0.03 }));
    this.knife.add(mesh(box(0.04, 0.12, 0.05), mat('#2b2118'), { y: 0 }));
    this.knife.position.set(0, -0.44, 0.06); this.knife.rotation.x = -1.4;
    hand.add(this.knife);
    this.swatter = new THREE.Group();
    this.swatter.add(mesh(cyl(0.02, 0.02, 0.5, 6), mat('#c79a55'), { y: -0.25 }));
    this.swatter.add(mesh(box(0.2, 0.26, 0.025), mat('#e4572e'), { y: -0.6 }));
    this.swatter.position.set(0, -0.4, 0); this.swatter.rotation.x = -1.3;
    hand.add(this.swatter);
    // swoosh arc
    this.swoosh = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.15, 20, 1, -1.2, 2.4), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    this.swoosh.rotation.x = -Math.PI / 2; this.swoosh.rotation.z = -Math.PI / 2; this.swoosh.position.y = 1.05;
    this.group.add(this.swoosh);
    // name plate
    const sm = new THREE.SpriteMaterial({ map: nameTexture(player.name, player.color), depthTest: false, transparent: true });
    this.plate = new THREE.Sprite(sm);
    this.plate.scale.set(1.5, 0.375, 1);
    this.plate.position.y = look.hat === 'tall' ? 2.42 : look.hat === 'toque' ? 2.26 : 2.06;
    this.plate.renderOrder = 30;
    this.group.add(this.plate);

    this.phase = Math.random() * 6;
    this.yaw = 0;
    this.swatT = 1;
    this.walk = 0;
    this.cheerT = 0; // set by the world when a plate is delivered
    this.stumbleT = 0; // set when the hull hits a rock
    this.blinkT = 1 + Math.random() * 3;
    this.flail = 0;
    this.stepFlag = false; // set when a foot lands (for footstep sounds)
  }

  // ctx: { steer, tiltX, tiltZ (deck tilt in ship space, radians), waveK (0..1 how hard a wave is tipping us), warn, panic }
  update(p, dt, t, ctx) {
    const b = this.body;
    // face where the server says we face (server +x -> world +X, server +y -> world +Z)
    this.yaw = lerpAngle(this.yaw, Math.atan2(p.fx, p.fy), 1 - Math.exp(-dt * 14));

    this.walk += ((p.mv ? 1 : 0) - this.walk) * (1 - Math.exp(-dt * 12));
    const prev = Math.sin(this.phase);
    if (p.mv) this.phase += dt * 12;
    const s = Math.sin(this.phase);
    this.stepFlag = p.mv && Math.sign(prev) !== Math.sign(s);
    const w = this.walk;
    const bounce = Math.abs(Math.cos(this.phase)) * w;
    const carrying = !!p.held;
    this.cheerT = Math.max(0, this.cheerT - dt);
    this.stumbleT = Math.max(0, this.stumbleT - dt);
    const cheer = this.cheerT > 0 && !p.helm && !p.chop;
    const stumble = Math.min(1, this.stumbleT / 0.6);
    this.flail += ((ctx.waveK > 0.3 ? 1 : 0) - this.flail) * Math.min(1, dt * 6);
    const fl = Math.max(this.flail * ctx.waveK, stumble);

    // ---- face
    this.blinkT -= dt;
    if (this.blinkT < -0.12) this.blinkT = 2 + Math.random() * 3.5;
    let face = this.blinkT < 0 ? 'blink' : 'happy';
    if (p.chop) face = 'effort';
    if (ctx.panic || ctx.warn) face = 'panic';
    if (cheer) face = 'joy';
    if (fl > 0.45) face = 'dizzy';
    b.setFace(face);

    // ---- body
    const hop = cheer ? Math.abs(Math.sin(this.cheerT * Math.PI / 0.6)) : 0;
    b.legs[0].rotation.x = s * 0.9 * w - hop * 0.5;
    b.legs[1].rotation.x = -s * 0.9 * w - hop * 0.5;
    b.root.position.y = bounce * 0.075 + hop * 0.34;
    // squash and stretch: tall at the top of a step or jump, squat on landing
    const breathe = Math.sin(t * 2.2 + this.id) * 0.012;
    const st = (bounce - 0.55) * 0.07 * w + (hop - 0.35) * 0.14 * (cheer ? 1 : 0) + breathe;
    b.torso.scale.set(1 - st * 0.6, 1 + st, 1 - st * 0.6);
    // lean against a tilting deck (convert the ship-space tilt into our own frame)
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const leanX = -(ctx.tiltX * cy - ctx.tiltZ * sy) * 1.6, leanZ = -(ctx.tiltX * sy + ctx.tiltZ * cy) * 1.6;
    let tx = 0.1 * w + (carrying ? -0.07 : 0) + leanX + Math.sin(t * 9 + this.id) * 0.1 * fl;
    let tz = s * 0.06 * w + leanZ + Math.sin(t * 7.3 + this.id * 2) * 0.16 * fl;
    if (p.chop) tx = 0.2 + Math.abs(Math.sin(t * 13)) * 0.05;
    if (p.helm) tz += ctx.steer * -0.12;
    b.torso.rotation.x += (tx - b.torso.rotation.x) * Math.min(1, dt * 12);
    b.torso.rotation.z += (tz - b.torso.rotation.z) * Math.min(1, dt * 12);
    this.group.rotation.y = this.yaw + Math.sin(t * 12) * 0.5 * stumble;
    // head: looks around when idle, nods along when walking
    b.head.rotation.y = Math.sin(t * 0.7 + this.id * 2.1) * 0.28 * (1 - w) * (p.chop || p.helm ? 0.2 : 1) + Math.sin(t * 15) * 0.3 * fl;
    b.head.rotation.x = Math.sin(t * 1.3 + this.id) * 0.04 + bounce * 0.05 - hop * 0.25 + (p.chop ? 0.22 : 0);
    b.head.rotation.z = Math.sin(t * 0.9 + this.id) * 0.03 + Math.sin(t * 11) * 0.2 * fl;

    // ---- arms
    let lx = -s * 0.75 * w, rx = s * 0.75 * w, lz = 0.1 + w * 0.05, rz = -0.1 - w * 0.05, ry = 0;
    if (fl > 0.05 && !carrying) { // windmill for balance
      lx += (-0.4 + Math.sin(t * 17 + this.id) * 0.7) * fl; rx += (-0.4 + Math.cos(t * 15 + this.id) * 0.7) * fl;
      lz += -1.5 * fl; rz += 1.5 * fl;
    }
    if (ctx.panic && !carrying) { lx = -2.75 + Math.sin(t * 18) * 0.18; rx = -2.75 - Math.sin(t * 18) * 0.18; lz = 0.35; rz = -0.35; }
    if (cheer) { lx = -2.9 + Math.sin(t * 20) * 0.22; rx = -2.9 - Math.sin(t * 20) * 0.22; lz = -0.45; rz = 0.45; }
    if (carrying) { lx = -1.2 - hop * 0.5; rx = -1.2 - hop * 0.5; lz = -0.26; rz = 0.26; }
    if (p.helm) { lx = -1.35 + ctx.steer * 0.4; rx = -1.35 - ctx.steer * 0.4; lz = -0.1; rz = 0.1; }
    if (p.chop) { lx = -1.0; lz = -0.3; rx = -1.05 + Math.sin(t * 26) * 0.45; rz = 0.15; }
    if (p.swat && this.swatT > 0.5) this.swatT = 0;
    this.swatT = Math.min(1, this.swatT + dt / 0.32);
    const swatting = this.swatT < 1;
    if (swatting) {
      rx = -1.5; rz = 0;
      ry = -1.4 + this.swatT * 2.8;
      this.swoosh.material.opacity = Math.sin(this.swatT * Math.PI) * 0.75;
      this.swoosh.rotation.z = -Math.PI / 2 + (this.swatT - 0.5) * 1.2;
    } else this.swoosh.material.opacity = 0;
    const k = 1 - Math.exp(-dt * 18);
    const L = b.arms[0].rotation, Rr = b.arms[1].rotation;
    L.x += (lx - L.x) * k; L.z += (lz - L.z) * k;
    Rr.x += (rx - Rr.x) * (p.chop ? 1 : k); Rr.z += (rz - Rr.z) * k; Rr.y = ry;
    this.knife.visible = !!p.chop;
    this.swatter.visible = swatting;

    if (this.slot.set(p.held) && this.slot.obj) this.pop = 1;
    if (this.pop > 0) { this.pop = Math.max(0, this.pop - dt * 5); this.hold.scale.setScalar(1.2 * (1 + this.pop * 0.25)); }
    this.hold.position.y = 0.74 + bounce * 0.03 + hop * 0.2;
  }
}
