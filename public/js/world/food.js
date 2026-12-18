// Procedural 3D food: raw / prepared / burnt ingredients, plates and finished dishes.
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, rng } from './util.js';

const S = window.SHARED;

const COLORS = {
  fish: { raw: '#7fb4da', cooked: '#e39a4c', burnt: '#221c1a' },
  meat: { raw: '#e9647f', cooked: '#7d4220', burnt: '#1d1716' },
};
const CHAR = '#15100e';

function grillMarks(g, n, len, y, color) {
  for (let i = 0; i < n; i++) {
    g.add(mesh(box(0.022, 0.012, len), mat(color), { x: (i - (n - 1) / 2) * 0.085, y, ry: 0.5, cast: false }));
  }
}

function fish(state) {
  const g = new THREE.Group();
  const c = COLORS.fish[state] || COLORS.fish.raw;
  g.add(mesh(sph(0.15, 18, 12), mat(c, { roughness: 0.55 }), { y: 0.065, s: [1.5, 0.42, 0.72] }));
  if (state === 'raw') g.add(mesh(sph(0.15, 18, 12), mat('#dcecf5', { roughness: 0.5 }), { y: 0.05, z: 0.02, s: [1.35, 0.36, 0.6] }));
  // tail, fins
  g.add(mesh(new THREE.ConeGeometry(0.11, 0.17, 4), mat(c), { x: -0.27, y: 0.06, rz: -Math.PI / 2, s: [0.22, 1, 1] }));
  g.add(mesh(new THREE.ConeGeometry(0.05, 0.1, 4), mat(c), { x: 0.0, y: 0.07, z: -0.1, rx: -Math.PI / 2, s: [1, 1, 0.3] }));
  // eye + gill
  g.add(mesh(sph(0.018, 8, 6), mat('#111'), { x: 0.15, y: 0.105, z: -0.02, cast: false }));
  g.add(mesh(sph(0.026, 8, 6), mat('#fff'), { x: 0.15, y: 0.098, z: -0.02, cast: false }));
  if (state === 'cooked') grillMarks(g, 3, 0.18, 0.128, '#5b3312');
  if (state === 'burnt') g.add(mesh(sph(0.15, 10, 6), mat(CHAR, { roughness: 1, flatShading: true }), { y: 0.07, s: [1.45, 0.46, 0.7] }));
  return g;
}

function meat(state) {
  const g = new THREE.Group();
  const c = COLORS.meat[state] || COLORS.meat.raw;
  g.add(mesh(cyl(0.165, 0.175, 0.075, 22), mat(c, { roughness: state === 'raw' ? 0.45 : 0.8 }), { y: 0.04, s: [1.22, 1, 1] }));
  if (state === 'raw') {
    g.add(mesh(new THREE.TorusGeometry(0.165, 0.02, 8, 24), mat('#fdf1ea', { roughness: 0.5 }), { y: 0.045, rx: Math.PI / 2, s: [1.22, 1, 1] }));
    g.add(mesh(sph(0.035, 8, 6), mat('#fbe3e3'), { x: 0.05, y: 0.075, z: 0.02, s: [1.6, 0.25, 0.9], cast: false }));
    g.add(mesh(sph(0.03, 8, 6), mat('#fbe3e3'), { x: -0.08, y: 0.075, z: -0.05, s: [1.2, 0.25, 1.5], cast: false }));
  } else if (state === 'cooked') {
    grillMarks(g, 4, 0.26, 0.082, '#3a1c0a');
  } else {
    g.add(mesh(new THREE.IcosahedronGeometry(0.17, 1), mat(CHAR, { roughness: 1, flatShading: true }), { y: 0.05, s: [1.2, 0.34, 1] }));
  }
  return g;
}

function lettuce(state) {
  const g = new THREE.Group();
  const r = rng(7);
  if (state === 'chopped') {
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.28, d = r() * 0.12;
      g.add(mesh(box(0.09, 0.012, 0.05), mat(i % 3 ? '#9be36a' : '#6cc644'), {
        x: Math.cos(a) * d, z: Math.sin(a) * d, y: 0.015 + i * 0.006, ry: r() * 3, rx: (r() - 0.5) * 0.5, rz: (r() - 0.5) * 0.5,
      }));
    }
    return g;
  }
  g.add(mesh(new THREE.IcosahedronGeometry(0.15, 1), mat('#4fae33', { flatShading: true }), { y: 0.14, s: [1, 0.85, 1] }));
  // loose outer leaves
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.28;
    g.add(mesh(sph(0.11, 8, 6), mat(i % 2 ? '#7ed957' : '#63c443', { flatShading: true }), {
      x: Math.cos(a) * 0.09, z: Math.sin(a) * 0.09, y: 0.1 + (i % 3) * 0.03, s: [1, 0.75, 0.35], ry: -a + Math.PI / 2, rx: 0.3,
    }));
  }
  g.add(mesh(sph(0.07, 8, 6), mat('#b9ef8f', { flatShading: true }), { y: 0.25, s: [1, 0.5, 1] }));
  return g;
}

function bunTop(y) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.17, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat('#d8964a', { roughness: 0.6 }), { y, s: [1, 0.72, 1] }));
  g.add(mesh(cyl(0.17, 0.165, 0.02, 22), mat('#f0cf96'), { y: y - 0.008 }));
  const r = rng(21);
  for (let i = 0; i < 12; i++) {
    const a = r() * 6.28, d = r() * 0.12;
    const h = Math.sqrt(Math.max(0, 0.17 * 0.17 - d * d)) * 0.72;
    g.add(mesh(sph(0.012, 6, 4), mat('#fff3d1'), { x: Math.cos(a) * d, z: Math.sin(a) * d, y: y + h, s: [1.6, 0.6, 1], ry: a, cast: false }));
  }
  return g;
}

function bun() {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.165, 0.155, 0.05, 22), mat('#e3ae69', { roughness: 0.6 }), { y: 0.025 }));
  g.add(bunTop(0.06));
  return g;
}

function tortilla() {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.2, 0.2, 0.014, 26), mat('#f1dca0', { roughness: 0.9 }), { y: 0.01 }));
  const r = rng(4);
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.28, d = r() * 0.16;
    g.add(mesh(cyl(0.012 + r() * 0.012, 0.012, 0.004, 8), mat('#c79a55'), { x: Math.cos(a) * d, z: Math.sin(a) * d, y: 0.018, cast: false }));
  }
  return g;
}

export function makeIngredient(kind, state) {
  switch (kind) {
    case 'fish': return fish(state);
    case 'meat': return meat(state);
    case 'lettuce': return lettuce(state);
    case 'bun': return bun();
    case 'tortilla': return tortilla();
  }
  return new THREE.Group();
}

// ---------------------------------------------------------------- finished dishes

function taco() {
  const g = new THREE.Group();
  const shellMat = mat('#f0d48e', { roughness: 0.9, side: THREE.DoubleSide });
  // U-shaped shell: half an open cylinder lying along X with the opening facing up
  const shell = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.34, 20, 1, true, Math.PI / 2, Math.PI), shellMat, { rx: -Math.PI / 2 });
  const pivot = new THREE.Group();
  pivot.add(shell);
  pivot.rotation.y = Math.PI / 2;
  const squash = new THREE.Group();
  squash.add(pivot);
  squash.scale.z = 0.55;
  squash.position.y = 0.17;
  g.add(squash);
  const r = rng(9);
  for (let i = 0; i < 9; i++) g.add(mesh(box(0.07, 0.02, 0.05), mat(i % 2 ? '#9be36a' : '#6cc644'), { x: -0.14 + i * 0.035, y: 0.15 + r() * 0.03, z: (r() - 0.5) * 0.06, ry: r() * 3, rz: (r() - 0.5) }));
  for (let i = 0; i < 3; i++) {
    const f = mesh(box(0.09, 0.05, 0.07), mat('#e39a4c'), { x: -0.1 + i * 0.1, y: 0.11, ry: r() * 0.4 });
    g.add(f);
    g.add(mesh(box(0.012, 0.052, 0.072), mat('#5b3312'), { x: -0.1 + i * 0.1, y: 0.111, ry: f.rotation.y, cast: false }));
  }
  // lime wedge on the side
  g.add(mesh(new THREE.SphereGeometry(0.06, 10, 8, 0, Math.PI), mat('#8fd14f'), { x: 0.12, y: 0.03, z: 0.19, rx: -Math.PI / 2, s: [1, 1, 0.5] }));
  return g;
}

function burger() {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.165, 0.155, 0.05, 22), mat('#e3ae69', { roughness: 0.6 }), { y: 0.03 }));
  // frilly lettuce
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28;
    g.add(mesh(sph(0.06, 8, 6), mat(i % 2 ? '#8fe05f' : '#6cc644', { flatShading: true }), { x: Math.cos(a) * 0.14, z: Math.sin(a) * 0.14, y: 0.07, s: [1, 0.3, 1] }));
  }
  g.add(mesh(cyl(0.175, 0.175, 0.06, 22), mat('#6f3a1c'), { y: 0.11 }));
  g.add(mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 22), mat('#3a1c0a'), { y: 0.11, rx: Math.PI / 2, cast: false }));
  g.add(bunTop(0.15));
  // cocktail stick with a tiny flag
  g.add(mesh(cyl(0.006, 0.006, 0.2, 5), mat('#d9b98a'), { y: 0.33 }));
  g.add(mesh(box(0.07, 0.045, 0.004), mat('#e4572e'), { x: 0.036, y: 0.4 }));
  return g;
}

function wrapHalf() {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.075, 0.075, 0.26, 16), mat('#f1dca0', { roughness: 0.9 }), { rz: Math.PI / 2 }));
  // filling visible at the cut end
  g.add(mesh(cyl(0.064, 0.064, 0.012, 16), mat('#f7edc9'), { x: 0.131, rz: Math.PI / 2, cast: false }));
  g.add(mesh(box(0.014, 0.06, 0.05), mat('#e39a4c'), { x: 0.138, y: 0.012, z: -0.022, cast: false }));
  g.add(mesh(box(0.014, 0.05, 0.05), mat('#7d4220'), { x: 0.138, y: -0.012, z: 0.026, cast: false }));
  g.add(mesh(sph(0.016, 6, 4), mat('#e4572e'), { x: 0.14, y: 0.035, z: 0.03, cast: false }));
  return g;
}

function wrap() {
  const g = new THREE.Group();
  const a = wrapHalf(); a.position.set(-0.03, 0.085, -0.07); a.rotation.y = 0.25; g.add(a);
  const b = wrapHalf(); b.position.set(0.02, 0.14, 0.05); b.rotation.set(0, -0.5, 0.35); g.add(b);
  // little pot of dip
  g.add(mesh(cyl(0.05, 0.04, 0.05, 12), mat('#ffffff', { roughness: 0.3 }), { x: -0.13, y: 0.04, z: 0.14 }));
  g.add(mesh(cyl(0.042, 0.042, 0.01, 12), mat('#e4572e'), { x: -0.13, y: 0.062, z: 0.14, cast: false }));
  return g;
}

const DISHES = { fish_taco: taco, burger, surf_turf: wrap };

let plateGeo = null;
function plateBase(done) {
  if (!plateGeo) {
    const pts = [[0, 0], [0.16, 0], [0.19, 0.012], [0.27, 0.04], [0.275, 0.05], [0.19, 0.028], [0.16, 0.02], [0, 0.02]].map((p) => new THREE.Vector2(p[0], p[1]));
    plateGeo = new THREE.LatheGeometry(pts, 32);
    plateGeo.userData.shared = true;
  }
  const g = new THREE.Group();
  g.add(mesh(plateGeo, mat('#fbfbf7', { roughness: 0.25 })));
  const rim = new THREE.TorusGeometry(0.272, 0.007, 6, 36);
  g.add(mesh(rim, mat(done ? '#f5b82e' : '#3f8fc4', { roughness: 0.3, metalness: done ? 0.5 : 0 }), { y: 0.047, rx: Math.PI / 2, cast: false }));
  return g;
}

function plate(contents) {
  const rid = S.recipeFor(contents);
  const g = plateBase(!!rid);
  if (rid) {
    const dish = DISHES[rid]();
    dish.position.y = 0.02;
    g.add(dish);
  } else {
    const spots = [[-0.09, -0.06], [0.09, -0.06], [0, 0.09]];
    contents.forEach((k, i) => {
      const m = makeIngredient(k, S.INGREDIENTS[k].prep);
      m.scale.setScalar(0.62);
      m.position.set(spots[i][0], 0.022, spots[i][1]);
      m.rotation.y = i * 1.3;
      g.add(m);
    });
  }
  return g;
}

export function makeItem(item) {
  return item.k === 'plate' ? plate(item.c) : makeIngredient(item.k, item.s);
}

export function itemSig(item) {
  if (!item) return '';
  return item.k === 'plate' ? 'plate:' + item.c.join(',') : item.k + ':' + item.s;
}

// Keeps a parent group showing whatever item it was last told about.
export class ItemSlot {
  constructor(parent) {
    this.parent = parent;
    this.sig = '';
    this.obj = null;
  }
  set(item) {
    const sig = itemSig(item);
    if (sig === this.sig) return false;
    this.sig = sig;
    if (this.obj) this.parent.remove(this.obj);
    this.obj = item ? makeItem(item) : null;
    if (this.obj) this.parent.add(this.obj);
    return true;
  }
}
