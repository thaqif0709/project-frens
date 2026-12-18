// Chunky little crew members (and island customers) with procedural animation.
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, lerpAngle } from './util.js';
import { nameTexture } from './textures.js';
import { ItemSlot } from './food.js';

const SKIN = ['#f6c9a0', '#e3a878', '#c98a5a', '#8d5a3b', '#f1d3b8'];

// Shared body used by both crew and customers. Faces +Z.
export function buildBody(color, opts) {
  opts = opts || {};
  const skin = mat(opts.skin || SKIN[0], { roughness: 0.7 });
  const cloth = mat(color, { roughness: 0.75 });
  const root = new THREE.Group();
  const torso = new THREE.Group();
  root.add(torso);
  torso.add(mesh(new THREE.CapsuleGeometry(0.33, 0.3, 6, 16), cloth, { y: 0.66 }));
  if (opts.apron) {
    torso.add(mesh(new THREE.CylinderGeometry(0.345, 0.36, 0.5, 16, 1, true, -1.0, 2.0), mat('#fdfdf8', { side: THREE.DoubleSide }), { y: 0.6 }));
    torso.add(mesh(box(0.2, 0.14, 0.02), mat('#e9e6dc'), { y: 0.56, z: 0.355, cast: false }));
    torso.add(mesh(new THREE.TorusGeometry(0.34, 0.025, 5, 16), mat('#fdfdf8'), { y: 0.82, rx: Math.PI / 2, cast: false }));
  }
  // head
  const head = new THREE.Group();
  head.position.y = 1.22;
  head.add(mesh(sph(0.3, 20, 16), skin, { s: [1, 0.94, 0.96] }));
  const eye = mat('#1b1b22', { roughness: 0.2 });
  for (const s of [-1, 1]) {
    head.add(mesh(sph(0.045, 10, 8), eye, { x: s * 0.11, y: 0.03, z: 0.265, s: [1, 1.25, 0.6], cast: false }));
    head.add(mesh(sph(0.014, 6, 4), mat('#ffffff'), { x: s * 0.11 + 0.012, y: 0.05, z: 0.29, cast: false }));
    head.add(mesh(sph(0.05, 8, 6), mat('#ff9aa2', { transparent: true, opacity: 0.7 }), { x: s * 0.19, y: -0.07, z: 0.21, s: [1, 0.6, 0.4], cast: false }));
  }
  head.add(mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 10, Math.PI), mat('#7a3b2e'), { y: -0.09, z: 0.275, rz: Math.PI, cast: false }));
  torso.add(head);
  if (opts.hat) {
    const white = mat('#ffffff', { roughness: 0.9 });
    head.add(mesh(cyl(0.23, 0.22, 0.2, 16), white, { y: 0.32 }));
    head.add(mesh(cyl(0.235, 0.235, 0.06, 16), mat(color), { y: 0.25 }));
    for (const [x, z, s] of [[0, 0, 0.2], [0.14, 0.05, 0.16], [-0.14, 0.05, 0.16], [0.03, -0.13, 0.16], [0, 0.13, 0.15]]) head.add(mesh(sph(s, 12, 10), white, { x, y: 0.47, z }));
  } else {
    const hair = mat(opts.hair || '#4a2f1b', { roughness: 0.9 });
    head.add(mesh(new THREE.SphereGeometry(0.315, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, { y: 0.02, rx: -0.25 }));
    if (opts.bun) head.add(mesh(sph(0.13, 10, 8), hair, { y: 0.3, z: -0.12 }));
    if (opts.cap) { head.add(mesh(cyl(0.3, 0.31, 0.1, 16), mat(opts.cap), { y: 0.2 })); head.add(mesh(cyl(0.2, 0.2, 0.02, 12), mat(opts.cap), { y: 0.16, z: 0.26, s: [1, 1, 0.9] })); }
  }
  // arms: pivots at the shoulders so they can swing
  const arms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.36, 0.9, 0);
    pivot.add(mesh(new THREE.CapsuleGeometry(0.085, 0.22, 4, 10), cloth, { y: -0.17 }));
    const hand = mesh(sph(0.095, 10, 8), skin, { y: -0.36 });
    pivot.add(hand);
    pivot.userData.hand = hand;
    torso.add(pivot);
    arms.push(pivot);
  }
  // legs
  const legs = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.16, 0.36, 0);
    pivot.add(mesh(cyl(0.1, 0.09, 0.26, 10), mat(opts.pants || '#2f3b52'), { y: -0.16 }));
    pivot.add(mesh(sph(0.12, 10, 8), mat('#2b2118'), { y: -0.3, z: 0.05, s: [1, 0.6, 1.5] }));
    root.add(pivot);
    legs.push(pivot);
  }
  return { root, torso, head, arms, legs };
}

export class Character {
  constructor(player, isMe) {
    this.id = player.id;
    this.group = new THREE.Group();
    const skin = SKIN[player.id % SKIN.length];
    this.body = buildBody(player.color, { hat: true, apron: true, skin });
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
    this.hold.position.set(0, 0.74, 0.52);
    this.hold.scale.setScalar(1.2);
    this.body.torso.add(this.hold);
    this.slot = new ItemSlot(this.hold);
    // tools in the right hand
    const hand = this.body.arms[1];
    this.knife = new THREE.Group();
    this.knife.add(mesh(box(0.035, 0.26, 0.09), mat('#dfe6ea', { metalness: 0.8, roughness: 0.25 }), { y: -0.2, z: 0.03 }));
    this.knife.add(mesh(box(0.04, 0.12, 0.05), mat('#2b2118'), { y: 0 }));
    this.knife.position.set(0, -0.4, 0.06); this.knife.rotation.x = -1.4;
    hand.add(this.knife);
    this.swatter = new THREE.Group();
    this.swatter.add(mesh(cyl(0.02, 0.02, 0.5, 6), mat('#c79a55'), { y: -0.25 }));
    this.swatter.add(mesh(box(0.2, 0.26, 0.025), mat('#e4572e'), { y: -0.6 }));
    this.swatter.position.set(0, -0.36, 0); this.swatter.rotation.x = -1.3;
    hand.add(this.swatter);
    // swoosh arc
    this.swoosh = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.15, 20, 1, -1.2, 2.4), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    this.swoosh.rotation.x = -Math.PI / 2; this.swoosh.rotation.z = -Math.PI / 2; this.swoosh.position.y = 1.05;
    this.group.add(this.swoosh);
    // name plate
    const sm = new THREE.SpriteMaterial({ map: nameTexture(player.name, player.color), depthTest: false, transparent: true });
    this.plate = new THREE.Sprite(sm);
    this.plate.scale.set(1.5, 0.375, 1);
    this.plate.position.y = 2.12;
    this.plate.renderOrder = 30;
    this.group.add(this.plate);

    this.phase = Math.random() * 6;
    this.yaw = 0;
    this.swatT = 1;
    this.walk = 0;
    this.stepFlag = false; // set when a foot lands (for footstep sounds)
  }

  update(p, dt, t, steer) {
    const b = this.body;
    // face where the server says we face (server +x -> world +X, server +y -> world +Z)
    this.yaw = lerpAngle(this.yaw, Math.atan2(p.fx, p.fy), 1 - Math.exp(-dt * 14));
    this.group.rotation.y = this.yaw;

    this.walk += ((p.mv ? 1 : 0) - this.walk) * (1 - Math.exp(-dt * 12));
    const prev = Math.sin(this.phase);
    if (p.mv) this.phase += dt * 12;
    const s = Math.sin(this.phase);
    this.stepFlag = p.mv && Math.sign(prev) !== Math.sign(s);
    const w = this.walk;

    b.legs[0].rotation.x = s * 0.85 * w;
    b.legs[1].rotation.x = -s * 0.85 * w;
    b.root.position.y = Math.abs(Math.cos(this.phase)) * 0.07 * w + Math.sin(t * 2.2 + this.id) * 0.012;
    b.torso.rotation.x = 0.1 * w;
    b.torso.rotation.z = s * 0.05 * w;
    b.head.rotation.x = Math.sin(t * 1.3 + this.id) * 0.04;

    // arms
    let lx = -s * 0.7 * w, rx = s * 0.7 * w, lz = 0.12, rz = -0.12, ry = 0;
    const carrying = !!p.held;
    if (carrying) { lx = -1.15; rx = -1.15; lz = -0.28; rz = 0.28; }
    if (p.helm) { lx = -1.35 + steer * 0.35; rx = -1.35 - steer * 0.35; lz = -0.1; rz = 0.1; }
    if (p.chop) { lx = -1.0; lz = -0.3; rx = -1.05 + Math.sin(t * 26) * 0.42; rz = 0.15; b.torso.rotation.x = 0.18; }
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
    this.hold.position.y = 0.74 + Math.abs(Math.cos(this.phase)) * 0.03 * w;
  }
}
