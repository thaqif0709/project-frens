// Seagulls: flapping, swooping plate thieves with a very smug look about them.
import * as THREE from 'three';
import { mat, mesh, sph, lerpAngle, bake } from './util.js';
import { ItemSlot } from './food.js';

export class Gull {
  constructor() {
    const g = new THREE.Group();
    const white = mat('#fbfbf6', { roughness: 0.8 });
    const grey = mat('#9aa7b4', { roughness: 0.8 });
    const dark = mat('#2d3035', { roughness: 0.8 });
    const orange = mat('#ff9d2e', { roughness: 0.6 });
    const body = new THREE.Group();
    body.add(mesh(sph(0.2, 14, 10), white, { s: [0.85, 0.8, 1.7] }));
    body.add(mesh(sph(0.2, 12, 8), grey, { y: 0.045, z: -0.04, s: [0.8, 0.62, 1.5] }));
    body.add(mesh(sph(0.11, 10, 8), white, { y: 0.07, z: 0.25, s: [1, 1.1, 1.2] })); // neck
    // tail
    body.add(mesh(new THREE.ConeGeometry(0.12, 0.3, 4), white, { z: -0.42, rx: -Math.PI / 2, s: [1.3, 1, 0.3] }));
    body.add(mesh(new THREE.ConeGeometry(0.08, 0.1, 4), dark, { z: -0.55, rx: -Math.PI / 2, s: [1.3, 1, 0.3] }));
    g.add(bake(body));
    // head: big eyes with heavy half-closed lids, one raised brow and a hooked, upturned beak
    const head = new THREE.Group();
    head.add(mesh(sph(0.14, 12, 10), white));
    head.add(mesh(new THREE.ConeGeometry(0.05, 0.2, 6), orange, { y: -0.025, z: 0.2, rx: Math.PI / 2 - 0.12 }));
    head.add(mesh(sph(0.03, 6, 5), mat('#e03131'), { y: -0.05, z: 0.22, s: [0.8, 0.6, 1.4], cast: false })); // red beak spot
    head.add(mesh(new THREE.ConeGeometry(0.025, 0.06, 5), orange, { y: -0.045, z: 0.3, rx: Math.PI * 0.85, cast: false })); // hook
    for (const s of [-1, 1]) {
      head.add(mesh(sph(0.05, 10, 8), mat('#fffbe0', { roughness: 0.3 }), { x: s * 0.075, y: 0.045, z: 0.095, cast: false }));
      head.add(mesh(sph(0.024, 8, 6), mat('#111111', { roughness: 0.2 }), { x: s * 0.085, y: 0.035, z: 0.135, cast: false }));
      head.add(mesh(sph(0.008, 5, 4), mat('#ffffff', { emissive: '#ffffff' }), { x: s * 0.079, y: 0.046, z: 0.155, cast: false }));
      // drooping upper lid
      head.add(mesh(new THREE.SphereGeometry(0.054, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.48), grey, { x: s * 0.075, y: 0.047, z: 0.096, rx: -0.25, rz: -s * 0.3, cast: false }));
      // brows: one cocked
      head.add(mesh(new THREE.BoxGeometry(0.085, 0.018, 0.02), dark, { x: s * 0.075, y: s > 0 ? 0.125 : 0.1, z: 0.11, rz: s > 0 ? 0.35 : 0.3, cast: false }));
    }
    head.position.set(0, 0.16, 0.36);
    bake(head);
    g.add(head);
    this.head = head;
    // legs: tucked back in flight, swung forward to clutch a stolen plate
    this.legs = [];
    for (const s of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(s * 0.07, -0.1, 0);
      leg.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5), orange, { y: -0.08 }));
      leg.add(mesh(new THREE.ConeGeometry(0.05, 0.09, 3), orange, { y: -0.17, z: 0.03, rx: Math.PI / 2, s: [1, 1, 0.35] }));
      bake(leg);
      g.add(leg);
      this.legs.push(leg);
    }
    // wings: two segments each, hinged at the shoulder
    this.wings = [];
    for (const s of [-1, 1]) {
      const inner = new THREE.Group();
      inner.position.set(s * 0.12, 0.07, 0.02);
      inner.add(mesh(new THREE.BoxGeometry(0.5, 0.03, 0.34), grey, { x: s * 0.25 }));
      inner.add(mesh(new THREE.BoxGeometry(0.5, 0.02, 0.1), white, { x: s * 0.25, y: -0.008, z: -0.15 }));
      const outer = new THREE.Group();
      outer.position.set(s * 0.5, 0, 0);
      outer.add(mesh(new THREE.ConeGeometry(0.17, 0.55, 4), grey, { x: s * 0.26, rz: -s * Math.PI / 2, s: [1, 1, 0.1] }));
      outer.add(mesh(new THREE.ConeGeometry(0.1, 0.2, 4), dark, { x: s * 0.46, rz: -s * Math.PI / 2, s: [1, 1, 0.1] }));
      inner.add(outer);
      g.add(inner);
      this.wings.push({ inner, outer, s });
    }
    this.hold = new THREE.Group();
    this.hold.position.set(0, -0.31, 0.06);
    this.hold.scale.setScalar(1.1);
    g.add(this.hold);
    this.slot = new ItemSlot(this.hold);
    g.scale.setScalar(1.45);
    this.group = g;
    this.yaw = 0;
    this.carryK = 0;
    this.seed = Math.random() * 10;
  }

  update(gull, dt, t) {
    const carrying = !!gull.carry;
    this.carryK += ((carrying ? 1 : 0) - this.carryK) * Math.min(1, dt * 8);
    const ck = this.carryK;
    const fast = gull.s === 'fleeing' ? 26 : 15;
    const f = Math.sin(t * fast + this.seed);
    for (const w of this.wings) {
      w.inner.rotation.z = w.s * (0.15 + f * (0.6 + ck * 0.15));
      w.outer.rotation.z = w.s * (f * 0.55 - 0.2);
    }
    if (gull.dx || gull.dy) this.yaw = lerpAngle(this.yaw, Math.atan2(gull.dx, gull.dy), 1 - Math.exp(-dt * 8));
    this.group.rotation.y = this.yaw;
    // a laden gull labours along nose-up; an empty one dives in or streaks away
    const pitch = gull.s === 'incoming' ? 0.3 : gull.s === 'fleeing' ? -0.35 : -0.15;
    this.group.rotation.x = pitch * (1 - ck) + (-0.28 + f * 0.05) * ck;
    this.group.rotation.z = Math.sin(t * 2 + this.seed) * (0.12 + ck * 0.08);
    // legs dangle down to grip the plate; otherwise they trail behind
    for (const leg of this.legs) { leg.rotation.x = 1.15 * (1 - ck) + 0.1 * ck; leg.scale.y = 1 + ck * 1.1; }
    this.hold.position.y = -0.31 - ck * 0.2;
    this.hold.rotation.x = ck * 0.22 + Math.sin(t * 6 + this.seed) * 0.08 * ck;
    this.hold.rotation.z = Math.sin(t * 4.3 + this.seed) * 0.1 * ck;
    // head: looks back over its shoulder at the crew when it has the goods
    this.head.rotation.y = ck * Math.sin(t * 1.7 + this.seed) * 0.9;
    this.head.rotation.x = -this.group.rotation.x * 0.8;
    this.slot.set(gull.carry);
  }
}
