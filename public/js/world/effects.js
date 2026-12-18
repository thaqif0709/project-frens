// Tiny pooled particle system: smoke, steam, splashes, feathers, coins, sparks.
import * as THREE from 'three';
import { puffTexture } from './textures.js';

export function createEffects(scene) {
  const puff = puffTexture();
  const pool = [];
  const live = [];
  let budget = 1; // 1 = high quality, 0.4 = low

  const geoQuad = new THREE.PlaneGeometry(1, 1);
  const geoCoin = new THREE.CylinderGeometry(0.11, 0.11, 0.03, 12);
  const geoFeather = new THREE.PlaneGeometry(0.09, 0.3);
  const geoDrop = new THREE.SphereGeometry(0.06, 6, 4);

  function spawn(kind) {
    let p = pool.find((q) => q.kind === kind && !q.alive);
    if (!p) {
      let obj;
      if (kind === 'puff') obj = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false }));
      else if (kind === 'coin') obj = new THREE.Mesh(geoCoin, new THREE.MeshStandardMaterial({ color: '#ffd43b', metalness: 0.7, roughness: 0.3, emissive: '#8a6a00', transparent: true }));
      else if (kind === 'feather') obj = new THREE.Mesh(geoFeather, new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, transparent: true }));
      else if (kind === 'ring') { obj = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, side: THREE.DoubleSide, depthWrite: false })); obj.rotation.x = -Math.PI / 2; }
      else obj = new THREE.Mesh(geoDrop, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true }));
      p = { kind, obj, alive: false, vel: new THREE.Vector3(), spin: new THREE.Vector3() };
      pool.push(p);
      scene.add(obj);
    }
    p.alive = true;
    p.obj.visible = true;
    p.age = 0;
    live.push(p);
    return p;
  }

  function emit(kind, pos, o) {
    const p = spawn(kind);
    p.obj.position.copy(pos);
    p.vel.set(o.vx || 0, o.vy || 0, o.vz || 0);
    p.life = o.life || 1;
    p.gravity = o.gravity || 0;
    p.drag = o.drag || 0;
    p.size0 = o.size || 0.3;
    p.size1 = o.grow === undefined ? p.size0 : o.grow;
    p.alpha = o.alpha === undefined ? 1 : o.alpha;
    p.floor = o.floor;
    p.obj.material.color.set(o.color || '#ffffff');
    if (o.spin) p.spin.set((Math.random() - 0.5) * o.spin, (Math.random() - 0.5) * o.spin, (Math.random() - 0.5) * o.spin); else p.spin.set(0, 0, 0);
    p.obj.scale.setScalar(p.size0);
    return p;
  }

  const rnd = (a) => (Math.random() - 0.5) * 2 * a;
  const n = (count) => Math.max(1, Math.round(count * budget));

  const api = {
    setBudget(b) { budget = b; },
    smoke(pos, dark) {
      emit('puff', pos, { vx: rnd(0.15), vy: 0.7 + Math.random() * 0.5, vz: rnd(0.15), life: 1.6 + Math.random(), size: 0.25, grow: 1.1, alpha: dark ? 0.75 : 0.4, color: dark ? '#3b3b3b' : '#e8e8e8', drag: 0.4 });
    },
    plume(pos, dark) { // big slow puffs: a volcano, a bonfire
      emit('puff', pos, { vx: rnd(0.35) - 0.5, vy: 1.3 + Math.random() * 0.7, vz: rnd(0.35), life: 4 + Math.random() * 2, size: 1.3, grow: 3.4, alpha: dark ? 0.6 : 0.35, color: dark ? '#4a4442' : '#e8e8e8', drag: 0.15 });
    },
    steam(pos) {
      emit('puff', pos, { vx: rnd(0.08), vy: 0.45, vz: rnd(0.08), life: 1.1, size: 0.12, grow: 0.5, alpha: 0.35, color: '#ffffff' });
    },
    spark(pos) {
      emit('drop', pos, { vx: rnd(0.9), vy: 1.2 + Math.random() * 1.3, vz: rnd(0.9), life: 0.5, size: 0.5, grow: 0.1, gravity: 5, color: '#ffb13b' });
    },
    splash(pos, k) { // k < 1 for a small plop (a jumping fish)
      k = k || 1;
      for (let i = 0; i < n(22 * k); i++) {
        const a = Math.random() * Math.PI * 2, s = (1 + Math.random() * 2.2) * Math.sqrt(k);
        emit('drop', pos, { vx: Math.cos(a) * s, vy: (3.5 + Math.random() * 3.5) * Math.sqrt(k), vz: Math.sin(a) * s, life: 1.1, size: (1 + Math.random()) * Math.sqrt(k), grow: 0.4, gravity: 12, color: i % 3 ? '#e8f7ff' : '#9bd8f0' });
      }
      for (let i = 0; i < n(6 * k); i++) emit('puff', pos, { vx: rnd(0.8), vy: 1 + Math.random(), vz: rnd(0.8), life: 0.9, size: 0.5 * k, grow: 1.6 * k, alpha: 0.8 });
      emit('ring', pos, { life: 1.2, size: 0.4 * k, grow: 3.2 * k, alpha: 0.9 });
      if (k >= 1) emit('ring', pos, { life: 1.7, size: 0.2, grow: 4.4, alpha: 0.6 });
    },
    feathers(pos) {
      for (let i = 0; i < n(14); i++) {
        emit('feather', pos, { vx: rnd(2.2), vy: 0.6 + Math.random() * 2.4, vz: rnd(2.2), life: 1.5 + Math.random(), size: 0.8 + Math.random() * 0.6, gravity: 2.2, drag: 1.6, spin: 9 });
      }
      for (let i = 0; i < n(5); i++) emit('puff', pos, { vx: rnd(0.9), vy: rnd(0.6), vz: rnd(0.9), life: 0.5, size: 0.4, grow: 1.2, alpha: 0.85 });
    },
    coins(pos) {
      for (let i = 0; i < n(10); i++) {
        const a = Math.random() * Math.PI * 2, s = 0.6 + Math.random() * 1.2;
        emit('coin', pos, { vx: Math.cos(a) * s, vy: 3.6 + Math.random() * 2, vz: Math.sin(a) * s, life: 1.3, size: 1, gravity: 9, spin: 16, floor: pos.y - 0.9 });
      }
      for (let i = 0; i < n(8); i++) emit('drop', pos, { vx: rnd(1.6), vy: 1.5 + Math.random() * 2, vz: rnd(1.6), life: 0.7, size: 0.7, grow: 0.1, gravity: 3, color: '#fff3a8' });
    },
    dust(pos, color) {
      for (let i = 0; i < n(7); i++) emit('puff', pos, { vx: rnd(1.3), vy: 0.4 + Math.random() * 0.8, vz: rnd(1.3), life: 0.7, size: 0.3, grow: 1.1, alpha: 0.7, color: color || '#e8d9b8', drag: 2 });
    },
    burst(pos, color) {
      for (let i = 0; i < n(10); i++) emit('drop', pos, { vx: rnd(1.8), vy: 1 + Math.random() * 2.2, vz: rnd(1.8), life: 0.6, size: 0.9, grow: 0.1, gravity: 6, color });
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i];
        p.age += dt;
        const k = p.age / p.life;
        if (k >= 1) { p.alive = false; p.obj.visible = false; live.splice(i, 1); continue; }
        p.vel.y -= p.gravity * dt;
        if (p.drag) p.vel.multiplyScalar(Math.exp(-p.drag * dt));
        p.obj.position.addScaledVector(p.vel, dt);
        if (p.floor !== undefined && p.obj.position.y < p.floor) { p.obj.position.y = p.floor; p.vel.y *= -0.45; p.vel.x *= 0.7; p.vel.z *= 0.7; }
        if (p.kind !== 'puff') { p.obj.rotation.x += p.spin.x * dt; p.obj.rotation.y += p.spin.y * dt; p.obj.rotation.z += p.spin.z * dt; }
        p.obj.scale.setScalar(p.size0 + (p.size1 - p.size0) * k);
        p.obj.material.opacity = p.alpha * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
      }
    },
    count: () => live.length,
  };
  return api;
}
