// The work stations as 3D props, plus the things that change on them (items, progress bars, glow).
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, rng, wx, wz, U } from './util.js';
import { woodTexture, speckleTexture, stripeTexture, labelTexture, coalTexture } from './textures.js';
import { makeIngredient, ItemSlot } from './food.js';

const S = window.SHARED;
const TOP = 0.9; // counter height

class Bar {
  constructor(parent, y) {
    this.group = new THREE.Group();
    this.group.position.y = y;
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.17), new THREE.MeshBasicMaterial({ color: '#12344d', depthTest: false, transparent: true }));
    this.fillMat = new THREE.MeshBasicMaterial({ color: '#51cf66', depthTest: false, transparent: true });
    const geo = new THREE.PlaneGeometry(0.9, 0.11);
    geo.translate(0.45, 0, 0);
    this.fill = new THREE.Mesh(geo, this.fillMat);
    this.fill.position.set(-0.45, 0, 0.001);
    bg.renderOrder = 20; this.fill.renderOrder = 21;
    this.group.add(bg, this.fill);
    this.group.visible = false;
    parent.add(this.group);
  }
  set(frac, color, camera) {
    this.group.visible = frac !== null;
    if (frac === null) return;
    this.fill.scale.x = Math.max(0.02, Math.min(1, frac));
    this.fillMat.color.set(color);
    this.group.quaternion.copy(camera.quaternion);
  }
}

let stone = null, cabinetTex = null, crateTex = null;
function counter(w, d, color) {
  if (!stone) { stone = speckleTexture('#e9e4da', 500, 3, 0.25, 2); cabinetTex = woodTexture('#ffffff', 5, 14); crateTex = woodTexture('#b98550', 5, 31); }
  const g = new THREE.Group();
  g.add(mesh(box(w - 0.08, TOP - 0.1, d - 0.08), mat(color, { map: cabinetTex }), { y: (TOP - 0.1) / 2 }));
  g.add(mesh(box(w - 0.02, 0.1, d - 0.02), mat('#3b3f46'), { y: 0.05 }));
  g.add(mesh(box(w + 0.04, 0.09, d + 0.04), mat('#ffffff', { map: stone, roughness: 0.35 }), { y: TOP - 0.045 }));
  return g;
}

function sign(text, bg, fg, w, h) {
  return mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: labelTexture(text, bg, fg, 256, Math.round((256 * h) / w)), roughness: 0.7, side: THREE.DoubleSide }), { cast: false });
}

function buildCrate(def, face) {
  const g = new THREE.Group();
  counter(1, 1, '#fff'); // make sure the shared textures exist
  const wood = mat('#ffffff', { map: crateTex });
  const dark = mat('#7a4d28');
  g.add(mesh(box(1.26, 0.72, 1.26), wood, { y: 0.36 }));
  for (const [x, z] of [[0.63, 0.63], [0.63, -0.63], [-0.63, 0.63], [-0.63, -0.63]]) g.add(mesh(box(0.12, 0.8, 0.12), dark, { x, y: 0.4, z }));
  for (const y of [0.1, 0.7]) {
    g.add(mesh(box(1.32, 0.1, 0.07), dark, { y, z: 0.64 })); g.add(mesh(box(1.32, 0.1, 0.07), dark, { y, z: -0.64 }));
    g.add(mesh(box(0.07, 0.1, 1.32), dark, { y, x: 0.64 })); g.add(mesh(box(0.07, 0.1, 1.32), dark, { y, x: -0.64 }));
  }
  // cloth lining and a heap of the ingredient
  const lining = { fish: '#bfe3f5', bun: '#ffe3b3', tortilla: '#ffd6a5', meat: '#ffc9c9', lettuce: '#d3f9d8' }[def.gives];
  g.add(mesh(box(1.12, 0.04, 1.12), mat(lining), { y: 0.73, cast: false }));
  if (def.gives === 'fish') { // fish sit on ice
    const r0 = rng(5);
    for (let i = 0; i < 14; i++) g.add(mesh(new THREE.IcosahedronGeometry(0.1 + r0() * 0.06, 0), mat('#e8f7ff', { roughness: 0.2, flatShading: true }), { x: (r0() - 0.5) * 0.95, y: 0.77, z: (r0() - 0.5) * 0.95, ry: r0() * 3 }));
  }
  const r = rng(def.gives.length * 13);
  const spots = [[-0.3, -0.28], [0.3, -0.3], [0, 0.02], [-0.32, 0.3], [0.3, 0.3], [0.02, -0.02]];
  spots.forEach(([x, z], i) => {
    const m = makeIngredient(def.gives, 'raw');
    m.scale.setScalar(1.25);
    m.position.set(x + (r() - 0.5) * 0.1, 0.78 + (i === 5 ? 0.2 : 0) + (def.gives === 'tortilla' ? i * 0.02 : 0), z + (r() - 0.5) * 0.1);
    m.rotation.y = r() * 6;
    if (def.gives === 'tortilla') m.position.set((r() - 0.5) * 0.12, 0.76 + i * 0.022, (r() - 0.5) * 0.12);
    g.add(m);
  });
  // name board on a post at the rail side
  g.add(mesh(box(0.07, 1.0, 0.07), dark, { y: 1.2, z: -0.58 * face }));
  const board = sign(S.INGREDIENTS[def.gives].label.toUpperCase(), '#fff8e7', '#12344d', 0.95, 0.34);
  board.position.set(0, 1.62, -0.53 * face);
  board.rotation.y = face > 0 ? 0 : Math.PI;
  board.rotation.x = -0.12 * face;
  g.add(mesh(box(1.02, 0.4, 0.04), dark, { y: 1.62, z: -0.56 * face, rx: -0.12 * face }));
  g.add(board);
  return { group: g };
}

function buildBoard(def, face) {
  const g = counter(1.36, 1.36, '#3aa6a0');
  g.add(mesh(box(0.86, 0.06, 0.6), mat('#e8c98f', { map: woodTexture('#e8c98f', 3, 40) }), { y: TOP + 0.03 }));
  // knife resting beside the board
  const knife = new THREE.Group();
  knife.add(mesh(box(0.3, 0.012, 0.075), mat('#dfe6ea', { metalness: 0.8, roughness: 0.25 }), { x: 0.1 }));
  knife.add(mesh(box(0.16, 0.035, 0.05), mat('#2b2118'), { x: -0.13 }));
  knife.position.set(0.1, TOP + 0.02, 0.5 * face);
  knife.rotation.y = 0.15;
  g.add(knife);
  // small bowl of scraps for flavour
  g.add(mesh(new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#e4572e', { side: THREE.DoubleSide }), { x: -0.48, y: TOP + 0.13, z: -0.45 * face }));
  const hold = new THREE.Group();
  hold.position.set(0, TOP + 0.06, 0);
  hold.scale.setScalar(1.25);
  g.add(hold);
  return { group: g, hold, knife };
}

function buildGrill(def, face) {
  const g = new THREE.Group();
  const iron = mat('#2d3035', { metalness: 0.55, roughness: 0.5 });
  g.add(mesh(box(1.28, 0.42, 1.28), iron, { y: 0.69 }));
  for (const [x, z] of [[0.52, 0.52], [0.52, -0.52], [-0.52, 0.52], [-0.52, -0.52]]) g.add(mesh(cyl(0.05, 0.04, 0.5, 8), iron, { x, y: 0.25, z }));
  g.add(mesh(box(1.1, 0.03, 1.1), mat('#1c1e22'), { y: 0.2 })); // lower shelf
  // a few logs on the shelf
  for (let i = 0; i < 3; i++) g.add(mesh(cyl(0.07, 0.07, 0.7, 8), mat('#8a5a2b'), { x: -0.2 + i * 0.2, y: 0.29, rx: Math.PI / 2 }));
  // vents on the front
  for (let i = 0; i < 4; i++) g.add(mesh(box(0.14, 0.05, 0.02), mat('#111'), { x: -0.36 + i * 0.24, y: 0.66, z: 0.645 * face, cast: false }));
  // glowing coal bed + grate
  const coalMat = new THREE.MeshStandardMaterial({ color: '#2a1208', emissive: '#ffffff', emissiveMap: coalTexture(), emissiveIntensity: 0.5, roughness: 1 });
  g.add(mesh(box(1.12, 0.04, 1.12), coalMat, { y: 0.9, cast: false }));
  g.add(mesh(box(1.3, 0.06, 0.09), iron, { y: 0.93, z: 0.6 })); g.add(mesh(box(1.3, 0.06, 0.09), iron, { y: 0.93, z: -0.6 }));
  g.add(mesh(box(0.09, 0.06, 1.3), iron, { y: 0.93, x: 0.6 })); g.add(mesh(box(0.09, 0.06, 1.3), iron, { y: 0.93, x: -0.6 }));
  for (let i = 0; i < 10; i++) g.add(mesh(cyl(0.014, 0.014, 1.16, 5), mat('#0f1012', { metalness: 0.7, roughness: 0.4 }), { x: -0.5 + i * 0.111, y: 0.955, rx: Math.PI / 2, cast: false }));
  // wind shield on the rail side with hanging tools
  g.add(mesh(box(1.28, 0.6, 0.05), iron, { y: 1.22, z: -0.62 * face }));
  g.add(mesh(box(0.03, 0.34, 0.02), mat('#cfd6da', { metalness: 0.8, roughness: 0.3 }), { x: -0.3, y: 1.22, z: -0.58 * face }));
  g.add(mesh(box(0.11, 0.13, 0.02), mat('#cfd6da', { metalness: 0.8, roughness: 0.3 }), { x: -0.3, y: 1.02, z: -0.58 * face }));
  g.add(mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 10), mat('#cfd6da', { metalness: 0.8, roughness: 0.3 }), { x: 0.25, y: 1.02, z: -0.58 * face }));
  g.add(mesh(box(0.025, 0.3, 0.02), mat('#cfd6da', { metalness: 0.8, roughness: 0.3 }), { x: 0.25, y: 1.22, z: -0.58 * face }));
  const hold = new THREE.Group();
  hold.position.set(0, 0.975, 0);
  hold.scale.setScalar(1.3);
  g.add(hold);
  const light = new THREE.PointLight('#ff7a2a', 0, 5, 2);
  light.position.set(0, 1.3, 0);
  g.add(light);
  return { group: g, hold, coalMat, light };
}

function buildPlate(def, i) {
  const g = counter(1.4, 1.4, '#f3efe6');
  const matColors = ['#ffd6a5', '#c3e8ff', '#d3f9d8'];
  g.add(mesh(cyl(0.48, 0.48, 0.012, 28), mat(matColors[i % 3], { roughness: 0.9 }), { y: TOP + 0.006, cast: false }));
  g.add(mesh(new THREE.TorusGeometry(0.42, 0.012, 5, 30), mat('#ffffff'), { y: TOP + 0.014, rx: Math.PI / 2, cast: false }));
  // cutlery
  g.add(mesh(box(0.03, 0.01, 0.4), mat('#dfe6ea', { metalness: 0.8, roughness: 0.25 }), { x: 0.58, y: TOP + 0.01, cast: false }));
  g.add(mesh(box(0.03, 0.01, 0.4), mat('#dfe6ea', { metalness: 0.8, roughness: 0.25 }), { x: -0.58, y: TOP + 0.01, cast: false }));
  g.add(mesh(box(0.07, 0.01, 0.1), mat('#dfe6ea', { metalness: 0.8, roughness: 0.25 }), { x: -0.58, y: TOP + 0.01, z: -0.22, cast: false }));
  const hold = new THREE.Group();
  hold.position.set(0, TOP + 0.015, 0);
  hold.scale.setScalar(1.35);
  g.add(hold);
  return { group: g, hold };
}

function buildTrash() {
  const g = new THREE.Group();
  const profile = [[0, 0], [0.42, 0], [0.5, 0.95], [0.54, 0.97], [0.54, 1.02], [0.44, 1.02], [0.38, 0.1], [0, 0.1]].map((p) => new THREE.Vector2(p[0], p[1]));
  g.add(mesh(new THREE.LatheGeometry(profile, 20), mat('#3d7a4f', { roughness: 0.6, side: THREE.DoubleSide })));
  for (const y of [0.3, 0.62]) g.add(mesh(new THREE.TorusGeometry(0.455 + (y - 0.3) * 0.085, 0.02, 5, 20), mat('#2c5a3a'), { y, rx: Math.PI / 2 }));
  g.add(mesh(cyl(0.44, 0.44, 0.02, 20), mat('#151a17'), { y: 0.7, cast: false }));
  // lid propped against the side + a fish bone sticking out, obviously
  const lid = new THREE.Group();
  lid.add(mesh(cyl(0.56, 0.56, 0.05, 20), mat('#4a8f5e')));
  lid.add(mesh(new THREE.TorusGeometry(0.09, 0.02, 5, 10, Math.PI), mat('#2c5a3a'), { y: 0.03 }));
  lid.position.set(0.72, 0.45, 0.1); lid.rotation.z = 1.15;
  g.add(lid);
  g.add(mesh(box(0.03, 0.4, 0.03), mat('#f1ede2'), { x: -0.1, y: 0.98, z: 0.1, rz: 0.4 }));
  for (let i = 0; i < 3; i++) g.add(mesh(box(0.16, 0.02, 0.02), mat('#f1ede2'), { x: -0.14 - i * 0.03, y: 0.95 + i * 0.07, z: 0.1, rz: 0.4 }));
  const label = sign('BIN', '#12344d', '#ffffff', 0.5, 0.24);
  label.position.set(0, 0.55, 0.49); label.rotation.x = -0.08;
  g.add(label);
  return { group: g };
}

function buildWheel() {
  const g = new THREE.Group();
  const wood = mat('#8a5a2b', { map: woodTexture('#8a5a2b', 3, 50) });
  g.add(mesh(box(0.55, 1.0, 0.7), wood, { y: 0.5 }));
  g.add(mesh(box(0.65, 0.08, 0.8), mat('#5e3a1c'), { y: 1.02 }));
  g.add(mesh(box(0.65, 0.1, 0.8), mat('#5e3a1c'), { y: 0.05 }));
  // brass compass on top
  g.add(mesh(cyl(0.16, 0.18, 0.12, 14), mat('#e0b040', { metalness: 0.8, roughness: 0.3 }), { y: 1.12 }));
  g.add(mesh(cyl(0.13, 0.13, 0.02, 14), mat('#f8f4e3'), { y: 1.185, cast: false }));
  const needle = mesh(box(0.2, 0.012, 0.03), mat('#e4572e'), { y: 1.2, cast: false });
  g.add(needle);
  const wheel = new THREE.Group();
  const brass = mat('#e0b040', { metalness: 0.8, roughness: 0.3 });
  wheel.add(mesh(new THREE.TorusGeometry(0.56, 0.055, 8, 28), wood, { ry: Math.PI / 2 }));
  wheel.add(mesh(new THREE.TorusGeometry(0.46, 0.02, 6, 28), brass, { ry: Math.PI / 2, x: -0.03 }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Group();
    spoke.add(mesh(cyl(0.03, 0.04, 0.82, 6), wood, { y: 0.41 }));
    spoke.add(mesh(sph(0.055, 8, 6), wood, { y: 0.84 }));
    spoke.rotation.x = a;
    wheel.add(spoke);
  }
  wheel.add(mesh(cyl(0.12, 0.12, 0.14, 12), brass, { rz: Math.PI / 2 }));
  wheel.position.set(-0.38, 1.1, 0);
  g.add(wheel);
  g.add(mesh(cyl(0.05, 0.05, 0.3, 8), mat('#5e3a1c'), { x: -0.22, y: 1.1, rz: Math.PI / 2 }));
  return { group: g, wheel, needle };
}

function buildDelivery() {
  const g = counter(2.75, 1.1, '#e9a15c');
  const cloth = stripeTexture('#ffffff', '#e4572e', 10, true);
  g.add(mesh(box(2.82, 0.03, 1.18), mat('#ffffff', { map: cloth }), { y: TOP + 0.015, cast: false }));
  g.add(mesh(box(2.82, 0.22, 0.02), mat('#ffffff', { map: cloth }), { y: TOP - 0.1, z: -0.6, cast: false }));
  // arch with the sign
  const post = mat('#6b4423');
  for (const x of [-1.42, 1.42]) g.add(mesh(cyl(0.07, 0.08, 2.7, 8), post, { x, y: 1.35, z: 0.45 }));
  g.add(mesh(box(3.1, 0.12, 0.12), post, { y: 2.68, z: 0.45 }));
  g.add(mesh(box(2.3, 0.56, 0.06), post, { y: 2.3, z: 0.45 }));
  const board = sign('DELIVER', '#fff8e7', '#e4572e', 2.2, 0.48);
  board.position.set(0, 2.3, 0.41); board.rotation.y = Math.PI;
  g.add(board);
  const board2 = sign('DELIVER', '#fff8e7', '#e4572e', 2.2, 0.48);
  board2.position.set(0, 2.3, 0.49);
  g.add(board2);
  // brass bell
  g.add(mesh(new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#e0b040', { metalness: 0.8, roughness: 0.3 }), { x: 1.1, y: 1.72, z: 0.45 }));
  g.add(mesh(cyl(0.012, 0.012, 0.22, 4), mat('#3b3f46'), { x: 1.1, y: 1.93, z: 0.45 }));
  g.add(mesh(sph(0.035, 6, 4), mat('#3b3f46'), { x: 1.1, y: 1.69, z: 0.45 }));
  // status lamp: red while at sea, green when the gangway is open
  const lampMat = new THREE.MeshStandardMaterial({ color: '#ff6b6b', emissive: '#ff3b3b', emissiveIntensity: 1.6 });
  g.add(mesh(sph(0.13, 12, 8), lampMat, { x: -1.42, y: 2.82, z: 0.45, cast: false }));
  g.add(mesh(sph(0.13, 12, 8), lampMat, { x: 1.42, y: 2.82, z: 0.45, cast: false }));
  return { group: g, lampMat };
}

export function createStations(ship) {
  const map = new Map();
  let plateIdx = 0;
  for (const def of S.STATIONS) {
    const cx = wx(def.x + def.w / 2), cz = wz(def.y + def.h / 2);
    const face = cz < 0 ? 1 : -1; // which way is "towards the middle of the deck"
    let st;
    if (def.type === 'crate') st = buildCrate(def, face);
    else if (def.type === 'board') st = buildBoard(def, face);
    else if (def.type === 'grill') st = buildGrill(def, face);
    else if (def.type === 'plate') st = buildPlate(def, plateIdx++);
    else if (def.type === 'trash') st = buildTrash();
    else if (def.type === 'wheel') st = buildWheel();
    else st = buildDelivery();
    st.def = def;
    st.group.position.set(cx, 0, cz);
    st.pos = new THREE.Vector3(cx, 1, cz);
    if (st.hold) st.slot = new ItemSlot(st.hold);
    st.bar = new Bar(st.group, def.type === 'plate' ? 1.75 : 1.85);
    // highlight frame shown when the local player can use this station
    const hw = (def.w * U) / 2 + 0.1, hd = (def.h * U) / 2 + 0.1;
    const hl = new THREE.Group();
    const hm = new THREE.MeshBasicMaterial({ color: '#fff7a8', transparent: true, opacity: 0.9, depthTest: false });
    for (const s of [-1, 1]) {
      hl.add(new THREE.Mesh(box(hw * 2 + 0.07, 0.05, 0.07), hm).translateZ(s * hd));
      hl.add(new THREE.Mesh(box(0.07, 0.05, hd * 2 + 0.07), hm).translateX(s * hw));
    }
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), hm);
    arrow.rotation.x = Math.PI;
    hl.add(arrow);
    hl.children.forEach((c) => (c.renderOrder = 15));
    hl.position.y = 0.06;
    hl.visible = false;
    st.highlight = hl; st.arrow = arrow; st.hlMat = hm;
    st.group.add(hl);
    ship.add(st.group);
    map.set(def.id, st);
  }

  const update = (state, t, camera, targetId) => {
    const byId = {};
    for (const s of state.stations) byId[s.id] = s;
    for (const st of map.values()) {
      const data = byId[st.def.id];
      const type = st.def.type;
      if (st.slot) st.slot.set(data ? data.item : null);
      const on = st.def.id === targetId;
      st.highlight.visible = on;
      if (on) {
        st.hlMat.opacity = 0.65 + Math.sin(t * 7) * 0.3;
        st.arrow.position.y = (type === 'delivery' ? 3.2 : type === 'crate' ? 2.25 : 2.05) + Math.sin(t * 5) * 0.08;
      }
      if (type === 'board') {
        st.bar.set(data && data.item.s === 'raw' && data.p > 0 ? data.p : null, '#51cf66', camera);
      } else if (type === 'grill') {
        const cooking = !!data;
        const target = cooking ? 1.5 + Math.sin(t * 9 + st.pos.x) * 0.35 : 0.45;
        st.coalMat.emissiveIntensity += (target - st.coalMat.emissiveIntensity) * 0.1;
        st.light.intensity = cooking ? 5 + Math.sin(t * 13) * 1.2 : 0;
        if (!data) st.bar.set(null);
        else if (data.item.s === 'raw') st.bar.set(data.p, '#51cf66', camera);
        else if (data.item.s === 'cooked') st.bar.set(Math.max(0.02, data.burn), data.burn > 0.55 && Math.sin(t * 16) > 0 ? '#ffffff' : '#fa5252', camera);
        else st.bar.set(null);
      } else if (type === 'wheel') {
        st.wheel.rotation.x += (state.offCourse * 2.4 - st.wheel.rotation.x) * 0.2;
        st.needle.rotation.y = state.offCourse * 1.2;
      } else if (type === 'delivery') {
        const open = state.phase === 'docked';
        st.lampMat.color.set(open ? '#69db7c' : '#ff6b6b');
        st.lampMat.emissive.set(open ? '#2fd45a' : '#ff3b3b');
        st.lampMat.emissiveIntensity = open ? 1.8 + Math.sin(t * 6) * 0.6 : 1.2;
      }
    }
  };

  return { map, update };
}
