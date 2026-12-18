// Destination islands: sandy mound, palms, a dock that reaches the ship's gangway,
// a little shack and queueing customers with mood bubbles. Also the rocks that
// show up when the ship drifts off course.
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, rng } from './util.js';
import { woodTexture, speckleTexture, stripeTexture, labelTexture, moodTexture } from './textures.js';
import { buildBody } from './crew.js';
import { barrel, lantern } from './ship.js';

const S = window.SHARED;

function palm(r, height) {
  const g = new THREE.Group();
  const lean = 0.5 + r() * 0.9, dir = r() * Math.PI * 2;
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const k = i / 6;
    pts.push(new THREE.Vector3(Math.cos(dir) * lean * k * k * 1.6, height * k, Math.sin(dir) * lean * k * k * 1.6));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const trunkMat = mat('#9c7446', { map: stripeTexture('#9c7446', '#7f5b34', 18, false), roughness: 0.95 });
  g.add(mesh(new THREE.TubeGeometry(curve, 14, 0.17, 8), trunkMat));
  g.add(mesh(cyl(0.2, 0.3, 0.5, 8), trunkMat, { y: 0.2 }));
  const topPt = pts[6];
  const crown = new THREE.Group();
  crown.position.copy(topPt);
  const leafMats = [mat('#2f9e44', { side: THREE.DoubleSide }), mat('#40b356', { side: THREE.DoubleSide }), mat('#268a3a', { side: THREE.DoubleSide })];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const len = 2.1 + r() * 0.9;
    const geo = new THREE.PlaneGeometry(len, 0.75, 8, 2);
    const pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v) + len / 2; // 0..len along the frond
      const k = x / len;
      const z = pos.getY(v);
      pos.setXYZ(v, x, -k * k * len * 0.42 + 0.25 * Math.sin(k * 3.1) - Math.abs(z) * 0.5, z * (1 - k * 0.85) * (0.4 + Math.sin(k * 3.14) * 0.9));
    }
    geo.computeVertexNormals();
    const leaf = mesh(geo, leafMats[i % 3]);
    leaf.rotation.y = (i / n) * Math.PI * 2 + r() * 0.4;
    leaf.rotation.z = 0.25 + r() * 0.2;
    crown.add(leaf);
  }
  for (let i = 0; i < 3; i++) crown.add(mesh(sph(0.16, 8, 6), mat('#5b3d22'), { x: Math.cos(i * 2.1) * 0.2, y: -0.15, z: Math.sin(i * 2.1) * 0.2 }));
  crown.userData.sway = r() * 6;
  g.add(crown);
  g.userData.crown = crown;
  return g;
}

function rock(r, s) {
  const geo = new THREE.DodecahedronGeometry(1, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.75 + r() * 0.5;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return mesh(geo, mat('#7d858c', { flatShading: true, roughness: 0.95 }), { s });
}

function customer(seed) {
  const r = rng(seed * 7919 + 3);
  const colors = ['#f783ac', '#63e6be', '#ffa94d', '#91a7ff', '#ffe066', '#c0eb75', '#ff8787', '#74c0fc'];
  const hairs = ['#4a2f1b', '#1d1a18', '#c98b2b', '#8a3b1c', '#d9d2c5'];
  const skins = ['#f6c9a0', '#e3a878', '#c98a5a', '#8d5a3b'];
  const kind = Math.floor(r() * 3);
  const body = buildBody(colors[Math.floor(r() * colors.length)], {
    skin: skins[Math.floor(r() * skins.length)], hair: hairs[Math.floor(r() * hairs.length)],
    bun: kind === 1, cap: kind === 2 ? colors[Math.floor(r() * colors.length)] : null, pants: r() < 0.5 ? '#3d5a80' : '#7a5c3a',
  });
  const g = new THREE.Group();
  g.add(body.root);
  const moods = [0, 1, 2].map((m) => new THREE.SpriteMaterial({ map: moodTexture(m), depthTest: false, transparent: true }));
  const bubble = new THREE.Sprite(moods[0]);
  bubble.scale.set(0.8, 0.8, 1);
  bubble.position.y = 2.25;
  bubble.renderOrder = 25;
  g.add(bubble);
  return { group: g, body, bubble, moods, seed: r() * 10 };
}

export function createIsland(index) {
  const r = rng(100 + index * 17);
  const group = new THREE.Group();
  const info = S.ISLANDS[index];
  const R = 15 + index * 1.5;
  const center = new THREE.Vector3(1.5, 0, 21 + index);

  // ---- sand mound: polar grid with a smooth height profile and a little noise
  const rings = 16, segs = 40;
  const pos = [], col = [], idx = [];
  const sand = new THREE.Color('#f4dc97'), wet = new THREE.Color('#d9bd78'), grass = new THREE.Color('#7fc35b');
  const bumps = Array.from({ length: 6 }, () => [r() * 6.28, 0.5 + r() * 1.5, r() * 6]);
  for (let i = 0; i <= rings; i++) {
    const k = i / rings;
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      let wob = 1;
      for (const [ph, f] of bumps) wob += Math.sin(a * Math.round(f + 1) + ph) * 0.035;
      const rad = k * R * wob;
      const h = Math.pow(Math.cos(Math.min(1, k) * Math.PI / 2), 1.35) * (2.6 + index * 0.3) - 0.9 + (i > 2 ? (r() - 0.5) * 0.12 : 0);
      pos.push(Math.cos(a) * rad, h, Math.sin(a) * rad);
      const c = h < 0.25 ? wet.clone().lerp(sand, Math.max(0, h + 0.3) / 0.55) : sand.clone().lerp(grass, Math.min(1, Math.max(0, (h - 1.25) / 0.5)));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const a = i * (segs + 1) + j, b = a + 1, c = a + segs + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const sandGeo = new THREE.BufferGeometry();
  sandGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sandGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  sandGeo.setIndex(idx);
  sandGeo.computeVertexNormals();
  const uvs = [];
  for (let i = 0; i < pos.length; i += 3) uvs.push(pos[i] / 6, pos[i + 2] / 6);
  sandGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const mound = mesh(sandGeo, new THREE.MeshStandardMaterial({ vertexColors: true, map: speckleTexture('#ffffff', 700, 9 + index, 0.16, 1), roughness: 1 }), { cast: false });
  mound.position.copy(center);
  group.add(mound);
  const heightAt = (x, z) => {
    const k = Math.min(1, Math.hypot(x - center.x, z - center.z) / R);
    return Math.pow(Math.cos(k * Math.PI / 2), 1.35) * (2.6 + index * 0.3) - 0.9;
  };
  const place = (obj, x, z, sink) => { obj.position.set(x, heightAt(x, z) - (sink || 0), z); group.add(obj); return obj; };

  // ---- palms, bushes, rocks, flowers
  const palms = [];
  const palmSpots = [[-5, 20], [7.5, 23], [-1.5, 27], [5, 29], [-8, 25], [9.5, 18.5], [-3.5, 31]].slice(0, 5 + index);
  for (const [x, z] of palmSpots) palms.push(place(palm(r, 4.6 + r() * 2.2), x + index, z + index, 0.2));
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.28, d = 3 + r() * (R * 0.55);
    const bush = new THREE.Group();
    for (let j = 0; j < 4; j++) bush.add(mesh(sph(0.45 + r() * 0.3, 8, 6), mat(j % 2 ? '#3fa34d' : '#57b85f', { flatShading: true }), { x: (r() - 0.5) * 0.9, y: 0.3, z: (r() - 0.5) * 0.9 }));
    if (r() < 0.6) for (let j = 0; j < 4; j++) bush.add(mesh(sph(0.09, 6, 4), mat(['#ff6b9d', '#ffd43b', '#ffffff'][i % 3]), { x: (r() - 0.5) * 1.1, y: 0.7 + r() * 0.2, z: (r() - 0.5) * 1.1, cast: false }));
    place(bush, center.x + Math.cos(a) * d, center.z + Math.sin(a) * d, 0.1);
  }
  for (let i = 0; i < 7; i++) {
    const a = r() * 6.28, d = R * (0.72 + r() * 0.3);
    place(rock(r, 0.5 + r() * 1.1), center.x + Math.cos(a) * d, center.z + Math.sin(a) * d, 0.2).rotation.y = r() * 6;
  }

  // ---- dock: planks on posts from the beach out to the gangway at z = 0
  const dock = new THREE.Group();
  const plankTex = woodTexture('#b98a58', 3, 60 + index);
  const DOCK_Y = 0.98, LEN = 11.5;
  for (let i = 0; i < 23; i++) {
    const z = 0.3 + i * 0.5;
    dock.add(mesh(box(2.9 + (r() - 0.5) * 0.16, 0.09, 0.44), mat(i % 2 ? '#c59663' : '#b98a58', { map: plankTex }), { y: DOCK_Y + (r() - 0.5) * 0.02, z, ry: (r() - 0.5) * 0.02 }));
  }
  for (const x of [-1.25, 1.25]) {
    dock.add(mesh(box(0.16, 0.16, LEN), mat('#7a5630'), { x, y: DOCK_Y - 0.12, z: LEN / 2 + 0.2 }));
    for (let z = 0.4; z < LEN; z += 2.7) {
      dock.add(mesh(cyl(0.14, 0.16, 3.4, 8), mat('#6b4a2a'), { x: x * 1.12, y: DOCK_Y - 0.9, z }));
      dock.add(mesh(cyl(0.17, 0.17, 0.08, 8), mat('#4b4f56'), { x: x * 1.12, y: DOCK_Y + 0.78, z }));
    }
  }
  // rope along one side, lantern at the end, a couple of barrels and a ring buoy
  const rp = [];
  for (let z = 0.4; z < LEN; z += 0.9) rp.push(new THREE.Vector3(-1.4, DOCK_Y + 0.62 - Math.abs(Math.sin(((z - 0.4) / 2.7) * Math.PI)) * 0.18, z));
  dock.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp), 40, 0.03, 5), mat('#d8c08a')));
  const lamp = lantern(); lamp.position.set(1.4, DOCK_Y + 0.84, 0.4); dock.add(lamp);
  const bb = barrel(0.8); bb.position.set(1.05, DOCK_Y + 0.04, 6.2); dock.add(bb);
  const bc = barrel(0.65); bc.position.set(0.95, DOCK_Y + 0.04, 7.0); dock.add(bc);
  group.add(dock);

  // ---- shack with thatched roof, awning and a name sign
  const shack = new THREE.Group();
  const wallColors = ['#ffd6a5', '#b5e3f5', '#ffc9de'];
  const wt = woodTexture(wallColors[index % 3], 7, 70 + index);
  shack.add(mesh(box(4.2, 2.5, 3.4), mat('#ffffff', { map: wt }), { y: 1.25 }));
  for (const [x, z] of [[2.1, 1.7], [2.1, -1.7], [-2.1, 1.7], [-2.1, -1.7]]) shack.add(mesh(cyl(0.12, 0.12, 2.6, 8), mat('#7a5630'), { x, y: 1.3, z }));
  const thatch = mat('#d9b25c', { flatShading: true, roughness: 1 });
  shack.add(mesh(new THREE.ConeGeometry(3.7, 1.9, 4), thatch, { y: 3.4, ry: Math.PI / 4, s: [1.05, 1, 0.9] }));
  shack.add(mesh(new THREE.ConeGeometry(3.9, 0.5, 4), mat('#c49a47', { flatShading: true }), { y: 2.62, ry: Math.PI / 4, s: [1.05, 1, 0.9] }));
  shack.add(mesh(box(0.95, 1.7, 0.08), mat('#7a4d28', { map: woodTexture('#7a4d28', 4, 9) }), { x: -1.0, y: 0.85, z: -1.72 }));
  shack.add(mesh(box(1.4, 0.9, 0.08), mat('#2b3a4a'), { x: 0.9, y: 1.45, z: -1.72 }));
  shack.add(mesh(box(1.6, 0.1, 0.3), mat('#7a5630'), { x: 0.9, y: 0.95, z: -1.82 }));
  const awning = mesh(box(1.9, 0.06, 1.0), mat('#ffffff', { map: stripeTexture('#ffffff', ['#e4572e', '#2a9d8f', '#f59f00'][index % 3], 8, true) }), { x: 0.9, y: 2.15, z: -2.15, rx: -0.35 });
  shack.add(awning);
  const signTex = labelTexture(info.name.toUpperCase(), '#fff8e7', '#12344d', 512, 128);
  shack.add(mesh(box(3.3, 0.85, 0.1), mat('#7a5630'), { y: 2.95, z: -1.95 }));
  shack.add(mesh(new THREE.PlaneGeometry(3.1, 0.7), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7 }), { y: 2.95, z: -2.01, ry: Math.PI, cast: false }));
  place(shack, center.x - 3.5 + index, 15.2, 0.25);
  // beach umbrella + crates near the dock
  const umb = new THREE.Group();
  umb.add(mesh(cyl(0.05, 0.05, 2.6, 6), mat('#f1ede2'), { y: 1.3 }));
  umb.add(mesh(new THREE.ConeGeometry(1.7, 0.7, 10), mat('#ffffff', { map: stripeTexture('#ffffff', '#f59f00', 10, true), flatShading: true }), { y: 2.75 }));
  umb.rotation.z = 0.12;
  place(umb, 5.5, 14.2, 0.2);
  const towel = mesh(box(1.0, 0.03, 2.0), mat('#ffffff', { map: stripeTexture('#74c0fc', '#ffffff', 8, false) }), { ry: 0.3, cast: false });
  place(towel, 6.3, 13.4, -0.03);

  // ---- customers queue on the dock, one per open order
  const customers = new Map();
  const queue = new THREE.Group();
  group.add(queue);
  const spotFor = (i) => new THREE.Vector3(i % 2 ? 0.65 : -0.55, DOCK_Y + 0.05, 1.3 + i * 0.95);

  const update = (orders, docked, dt, t) => {
    for (const p of palms) p.userData.crown.rotation.z = Math.sin(t * 0.9 + p.userData.crown.userData.sway) * 0.05;
    lamp.userData.glow.emissiveIntensity = 2 + Math.sin(t * 9) * 0.4;
    const seen = new Set();
    if (docked) {
      orders.forEach((o, i) => {
        seen.add(o.id);
        let c = customers.get(o.id);
        if (!c) {
          c = customer(o.id);
          c.group.position.copy(spotFor(i + 6));
          c.group.rotation.y = Math.PI; // face the ship
          queue.add(c.group);
          customers.set(o.id, c);
        }
        const spot = spotFor(i);
        const d = spot.clone().sub(c.group.position);
        const walking = d.length() > 0.06;
        if (walking) c.group.position.addScaledVector(d.normalize(), Math.min(d.length(), dt * 2.4));
        const frac = o.t / o.max;
        const mood = frac > 0.5 ? 0 : frac > 0.25 ? 1 : 2;
        c.bubble.material = c.moods[mood];
        c.bubble.position.y = 2.25 + Math.sin(t * 3 + c.seed) * 0.05;
        const ph = t * (walking ? 11 : 0) + c.seed;
        c.body.legs[0].rotation.x = walking ? Math.sin(ph) * 0.7 : 0;
        c.body.legs[1].rotation.x = walking ? -Math.sin(ph) * 0.7 : 0;
        // waiting animations get more agitated as patience runs out
        const hop = mood === 2 ? Math.abs(Math.sin(t * 9 + c.seed)) * 0.16 : mood === 1 ? Math.abs(Math.sin(t * 3 + c.seed)) * 0.03 : 0;
        c.body.root.position.y = hop;
        c.body.arms[0].rotation.x = mood === 2 ? -2.6 + Math.sin(t * 14) * 0.4 : Math.sin(t * 2 + c.seed) * 0.1;
        c.body.arms[1].rotation.x = mood === 0 ? -2.4 + Math.sin(t * 6 + c.seed) * 0.5 : mood === 2 ? -2.6 - Math.sin(t * 14) * 0.4 : 0;
        c.body.arms[1].rotation.z = mood === 0 ? 0.4 : 0;
      });
    }
    for (const [id, c] of customers) if (!seen.has(id)) { queue.remove(c.group); customers.delete(id); }
  };

  return { group, update, customerSpot: spotFor };
}

// Jagged rocks that close in on whichever side the ship is drifting towards.
export function createRocks() {
  const group = new THREE.Group();
  const r = rng(9);
  const sides = [-1, 1].map((s) => {
    const side = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const big = rock(r, [2.5 + r() * 2.5, 3 + r() * 4.5, 2.5 + r() * 2.5]);
      g.add(big);
      g.add(rock(r, [1.2 + r(), 1.4 + r() * 1.6, 1.2 + r()]).translateX(2.6 + r()).translateZ(r() * 2 - 1));
      g.position.set(-45 + i * 13 + r() * 5, -0.8, r() * 7);
      g.rotation.y = r() * 6;
      side.add(g);
    }
    group.add(side);
    return { side, s };
  });
  group.userData.update = (offCourse, sailing, dt) => {
    for (const { side, s } of sides) {
      // offCourse < 0 = drifting to port (-Z)
      const near = sailing ? Math.max(0, (offCourse * s - 0.45) / 0.55) : 0;
      const target = s * (60 - near * 46);
      side.position.z += (target - side.position.z) * Math.min(1, dt * 1.5);
      side.visible = Math.abs(side.position.z) < 58;
    }
  };
  for (const { side, s } of sides) side.position.z = s * 60;
  return group;
}
