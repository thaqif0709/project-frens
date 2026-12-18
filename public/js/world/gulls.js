// Seagulls: flapping, swooping plate thieves.
import * as THREE from 'three';
import { mat, mesh, sph, lerpAngle } from './util.js';
import { ItemSlot } from './food.js';

export class Gull {
  constructor() {
    const g = new THREE.Group();
    const white = mat('#fbfbf6', { roughness: 0.8 });
    const grey = mat('#9aa7b4', { roughness: 0.8 });
    const orange = mat('#ff9d2e', { roughness: 0.6 });
    g.add(mesh(sph(0.2, 14, 10), white, { s: [0.85, 0.8, 1.7] }));
    g.add(mesh(sph(0.2, 12, 8), grey, { y: 0.045, z: -0.04, s: [0.8, 0.62, 1.5] }));
    g.add(mesh(sph(0.13, 12, 10), white, { y: 0.14, z: 0.34 }));
    g.add(mesh(new THREE.ConeGeometry(0.045, 0.2, 6), orange, { y: 0.12, z: 0.52, rx: Math.PI / 2 }));
    for (const s of [-1, 1]) {
      g.add(mesh(sph(0.022, 6, 4), mat('#111'), { x: s * 0.085, y: 0.18, z: 0.42, cast: false }));
      g.add(mesh(new THREE.ConeGeometry(0.02, 0.14, 4), orange, { x: s * 0.07, y: -0.17, z: -0.05, rx: -0.5 }));
    }
    // tail
    g.add(mesh(new THREE.ConeGeometry(0.12, 0.3, 4), white, { z: -0.42, rx: -Math.PI / 2, s: [1.3, 1, 0.3] }));
    g.add(mesh(new THREE.ConeGeometry(0.08, 0.1, 4), mat('#2d3035'), { z: -0.55, rx: -Math.PI / 2, s: [1.3, 1, 0.3] }));
    // wings: two segments each, hinged at the shoulder
    this.wings = [];
    for (const s of [-1, 1]) {
      const inner = new THREE.Group();
      inner.position.set(s * 0.12, 0.07, 0.02);
      inner.add(mesh(new THREE.BoxGeometry(0.5, 0.03, 0.34), grey, { x: s * 0.25 }));
      const outer = new THREE.Group();
      outer.position.set(s * 0.5, 0, 0);
      const tip = mesh(new THREE.ConeGeometry(0.17, 0.55, 4), grey, { x: s * 0.26, rz: -s * Math.PI / 2, s: [1, 1, 0.1] });
      outer.add(tip);
      outer.add(mesh(new THREE.ConeGeometry(0.1, 0.2, 4), mat('#2d3035'), { x: s * 0.46, rz: -s * Math.PI / 2, s: [1, 1, 0.1] }));
      inner.add(outer);
      g.add(inner);
      this.wings.push({ inner, outer, s });
    }
    this.hold = new THREE.Group();
    this.hold.position.set(0, -0.32, 0.05);
    this.hold.scale.setScalar(1.1);
    g.add(this.hold);
    this.slot = new ItemSlot(this.hold);
    g.scale.setScalar(1.45);
    this.group = g;
    this.yaw = 0;
    this.seed = Math.random() * 10;
  }

  update(gull, dt, t) {
    const fast = gull.s === 'fleeing' ? 26 : 15;
    const f = Math.sin(t * fast + this.seed);
    for (const w of this.wings) {
      w.inner.rotation.z = w.s * (0.15 + f * 0.6);
      w.outer.rotation.z = w.s * (f * 0.55 - 0.2);
    }
    if (gull.dx || gull.dy) this.yaw = lerpAngle(this.yaw, Math.atan2(gull.dx, gull.dy), 1 - Math.exp(-dt * 8));
    this.group.rotation.y = this.yaw;
    this.group.rotation.x = gull.s === 'incoming' ? 0.3 : gull.s === 'fleeing' ? -0.35 : -0.15;
    this.group.rotation.z = Math.sin(t * 2 + this.seed) * 0.12;
    this.slot.set(gull.carry);
  }
}
