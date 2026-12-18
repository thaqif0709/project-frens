// Ties the 3D world together: scene, ship, ocean, islands, crew, gulls, effects and the
// third-person camera. main.js feeds it server snapshots; it never talks to the network.
import * as THREE from 'three';
import { wx, wz, U, bake } from './util.js';
import { createOcean, swellAt } from './ocean.js';
import { createSky, createClouds, createLights, createHorizonIslands, FOG_COLOR, SUN_DIR } from './sky.js';
import { createShip, SHIP_FLOAT } from './ship.js';
import { createStations } from './stations.js';
import { createIsland } from './island.js';
import { createScenery } from './scenery.js';
import { Character } from './crew.js';
import { Gull } from './gulls.js';
import { ItemSlot } from './food.js';
import { createEffects } from './effects.js';

const S = window.SHARED;
const LEG_DISTANCE = 260; // metres of sea between islands
const DOCK_AT = new THREE.Vector3(wx(695), 0, 5.75); // where an island's dock meets the gangway

export class World {
  constructor(canvas, quality) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(FOG_COLOR, 120, 460);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.2, 1600);
    this.scene.add(this.camera);

    this.sky = createSky();
    this.scene.add(this.sky);
    this.clouds = createClouds();
    this.scene.add(this.clouds);
    this.scene.add(createHorizonIslands());
    this.lights = createLights(this.scene);
    this.ocean = createOcean(SUN_DIR, FOG_COLOR);
    this.scene.add(this.ocean);

    // everything that rides on the ship lives under shipRoot so it tilts together
    this.shipRoot = new THREE.Group();
    this.scene.add(this.shipRoot);
    this.ship = createShip();
    this.shipRoot.add(this.ship.group);
    this.stations = createStations(this.shipRoot);
    bake(this.shipRoot); // merge the static hull, cabin, props and station bodies into a handful of meshes
    this.crewLayer = new THREE.Group();
    this.looseLayer = new THREE.Group();
    this.shipRoot.add(this.crewLayer, this.looseLayer);

    this.islands = S.ISLANDS.map((_, i) => {
      const isl = createIsland(i, this.ocean);
      isl.group.visible = false;
      this.scene.add(isl.group);
      return isl;
    });
    this.effects = createEffects(this.scene);
    this.scenery = createScenery(this.ocean, this.effects);
    this.scene.add(this.scenery.group);

    this.chars = new Map();
    this.loose = new Map();
    this.gulls = new Map();
    this.views = { players: new Map(), floor: new Map(), gulls: new Map() };

    // camera rig
    this.cam = { yaw: -Math.PI / 2, pitch: 0.42, dist: 7.5, wantDist: 7.5, target: new THREE.Vector3(0, 2, 0), shake: 0, helm: false, saved: null };
    this.ray = new THREE.Raycaster();
    this.time = 0;
    this.tilt = { x: 0, z: 0, yaw: 0 };
    this.seaSpeed = 0;
    this.fps = 60;
    this.emitAcc = {};
    this.tmp = new THREE.Vector3();
    this.setQuality(quality || 'high');
    this.resize();
  }

  setQuality(q) {
    this.quality = q;
    const high = q === 'high';
    this.renderer.shadowMap.enabled = high;
    this.lights.sun.castShadow = high;
    this.renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio || 1, 1.75) : Math.min(window.devicePixelRatio || 1, 1));
    this.effects.setBudget(high ? 1 : 0.4);
    // low quality drops the lacy foam detail from the sea shader
    if (high) delete this.ocean.material.defines.LOW_DETAIL; else this.ocean.material.defines.LOW_DETAIL = 1;
    this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  reset() {
    for (const c of this.chars.values()) this.crewLayer.remove(c.group);
    for (const l of this.loose.values()) this.looseLayer.remove(l.group);
    for (const g of this.gulls.values()) this.looseLayer.remove(g.group);
    this.chars.clear(); this.loose.clear(); this.gulls.clear();
    for (const m of Object.values(this.views)) m.clear();
    this.cam.helm = false;
  }

  // ---------------------------------------------------------------- input helpers

  orbit(dx, dy) {
    this.cam.yaw -= dx * 0.0032;
    this.cam.pitch = Math.max(0.08, Math.min(1.3, this.cam.pitch + dy * 0.0026));
  }
  zoom(delta) {
    this.cam.wantDist = Math.max(3.2, Math.min(14, this.cam.wantDist * (delta > 0 ? 1.1 : 0.9)));
  }
  // Turn WASD (forward / right relative to the camera) into the server's x/y move direction.
  moveDir(forward, right) {
    if (!forward && !right) return { mx: 0, my: 0 };
    const yaw = this.cam.yaw;
    let x = -Math.sin(yaw) * forward + Math.cos(yaw) * right;
    let z = -Math.cos(yaw) * forward - Math.sin(yaw) * right;
    // the deck may be yawed off course: convert the world direction into ship space
    const a = this.tilt.yaw, c = Math.cos(a), s = Math.sin(a);
    const lx = x * c - z * s, lz = x * s + z * c;
    const l = Math.hypot(lx, lz) || 1;
    return { mx: Math.round((lx / l) * 100) / 100, my: Math.round((lz / l) * 100) / 100 };
  }

  // world position of a point given in server pixels (+ height in metres above the deck)
  worldPos(x, y, h, out) {
    out = out || new THREE.Vector3();
    out.set(wx(x), h || 0, wz(y));
    return this.shipRoot.localToWorld(out);
  }
  // project a world position to CSS pixels; returns null when behind the camera
  toScreen(v) {
    const p = this.tmp.copy(v).project(this.camera);
    if (p.z > 1) return null;
    return { x: (p.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (-p.y * 0.5 + 0.5) * this.canvas.clientHeight };
  }

  // ---------------------------------------------------------------- one-shot effects from server events

  fx(e) {
    const fx = this.effects;
    switch (e.fx) {
      case 'splash': { const p = this.worldPos(e.x, e.y, 0); p.y = 0.15; fx.splash(p); break; }
      case 'feather': { const p = this.worldPos(e.x, e.y, 1.5); fx.feathers(p); break; }
      case 'coin': fx.coins(this.worldPos(e.x, e.y + 20, 1.5)); for (const c of this.chars.values()) c.cheerT = 1.8; break;
      case 'ding': fx.burst(this.worldPos(e.x, e.y + 34, 1.3), '#ffe066'); break;
      case 'chopped': fx.burst(this.worldPos(e.x, e.y + 34, 1.1), '#8fe05f'); break;
      case 'burnt': { const p = this.worldPos(e.x, e.y + 34, 1.1); for (let i = 0; i < 8; i++) fx.smoke(p, true); break; }
      case 'bin': fx.dust(this.worldPos(e.x, e.y + 34, 1.1)); break;
      case 'catch': fx.burst(this.worldPos(e.x, e.y + 30, 1.2), '#ffffff'); break;
      case 'crunch':
        this.cam.shake = 1;
        for (const c of this.chars.values()) c.stumbleT = 1.3;
        for (let i = 0; i < 5; i++) { const p = this.worldPos(200 + i * 140, 340, 0); p.y = 0.2; p.z += (i % 2 ? 6 : -6); fx.splash(p); }
        break;
    }
  }

  // ---------------------------------------------------------------- per-frame update

  smooth(map, list, dt) {
    const a = 1 - Math.exp(-dt * 16);
    const seen = new Set();
    for (const e of list) {
      seen.add(e.id);
      let v = map.get(e.id);
      const z = e.z || 0;
      if (!v || Math.hypot(e.x - v.x, e.y - v.y) > 240) { v = { x: e.x, y: e.y, z }; map.set(e.id, v); }
      v.x += (e.x - v.x) * a; v.y += (e.y - v.y) * a; v.z += (z - v.z) * a;
    }
    for (const id of map.keys()) if (!seen.has(id)) map.delete(id);
  }

  every(key, rate, dt) { // returns how many times something emitting at `rate` per second fires this frame
    const acc = (this.emitAcc[key] || 0) + rate * dt;
    const n = Math.floor(acc);
    this.emitAcc[key] = acc - n;
    return n;
  }

  update(state, myId, dt) {
    const t = (this.time += dt);
    const sounds = (this.sounds = []); // {n: name, p: world position, v: volume, gap} for main.js to play
    this.fps += (1 / Math.max(this.frameTime || dt, 0.001) - this.fps) * 0.05;
    const me = state.players.find((p) => p.id === myId) || state.players[0];
    const sailing = state.phase === 'sailing';

    // ---- sea, sky, ship motion
    this.seaSpeed += ((sailing ? state.speed : 0) - this.seaSpeed) * Math.min(1, dt * 1.5);
    const ou = this.ocean.material.uniforms;
    ou.uTime.value = t;
    ou.uOffset.value.x += this.seaSpeed * 6.5 * dt;
    ou.uSpeed.value = this.seaSpeed;
    const k = state.wave.s === 'tilt' ? state.wave.k : 0;
    ou.uSwell.value += (1 + k * 1.4 - ou.uSwell.value) * Math.min(1, dt * 2);
    this.clouds.userData.update(dt);
    if (this.sky.material && this.sky.material.uniforms && this.sky.material.uniforms.uTime) this.sky.material.uniforms.uTime.value = t;

    const ease = Math.min(1, dt * 5);
    // server tilt direction (dx, dy) is where things slide: that side of the deck dips
    const rollX = state.wave.dy * k * 0.2 + Math.sin(t * 0.7) * 0.018 + Math.sin(t * 1.9) * 0.006;
    const rollZ = -state.wave.dx * k * 0.2 + Math.sin(t * 0.55 + 1) * 0.014;
    this.tilt.x += (rollX - this.tilt.x) * ease;
    this.tilt.z += (rollZ - this.tilt.z) * ease;
    this.tilt.yaw += ((sailing ? -state.offCourse * 0.3 : 0) - this.tilt.yaw) * Math.min(1, dt * 2);
    this.shipRoot.rotation.set(this.tilt.x, this.tilt.yaw, this.tilt.z, 'YXZ');
    this.shipRoot.position.y = SHIP_FLOAT + swellAt(0, 0, t, ou.uSwell.value) * 0.3 + (state.rock > 0.6 && sailing ? Math.sin(t * 40) * 0.01 : 0);
    this.shipRoot.updateMatrixWorld(true);
    this.ship.update(t);
    this.scenery.update(state, this.seaSpeed, dt, t);

    // ---- islands slide past: the destination ahead, the one we left astern
    const along = sailing ? (1 - state.progress) * LEG_DISTANCE : 0;
    let lag = 0;
    this.islands.forEach((isl, i) => {
      let x = null;
      if (i === state.leg) x = along;
      else if (i === state.leg - 1) x = -state.progress * LEG_DISTANCE;
      isl.group.visible = x !== null && Math.abs(x) < 420;
      if (isl.group.visible) {
        isl.group.position.set(DOCK_AT.x + x, 0, DOCK_AT.z);
        isl.update(state.orders, i === state.leg && state.phase === 'docked', dt, t);
        if (lag < 2) ou.uIsles.value[lag++].set(isl.group.position.x + isl.center.x, isl.group.position.z + isl.center.z, isl.shoreRadius);
        if (Math.abs(x) < 160) for (let n = 0; n < isl.emitters.length; n++) { // chimneys, cook fires, the volcano
          const em = isl.emitters[n];
          for (let j = this.every('i' + i + '_' + n, em.rate * (this.quality === 'high' ? 1 : 0.5), dt); j > 0; j--) {
            const p = em.pos.clone().add(isl.group.position);
            if (em.big) this.effects.plume(p, em.dark); else this.effects.smoke(p, em.dark);
          }
        }
      }
    });
    while (lag < 2) ou.uIsles.value[lag++].z = -1;

    // ---- stations
    const target = me && !me.helm ? S.findStation(me.x, me.y) : null;
    this.stations.update(state, t, this.camera, target ? target.id : null);
    for (const sd of state.stations) {
      const st = this.stations.map.get(sd.id);
      if (st.def.type === 'grill') {
        const p = this.tmp.set(st.pos.x, 1.15, st.pos.z);
        this.shipRoot.localToWorld(p);
        const bad = sd.item.s === 'burnt' || sd.burn > 0.5;
        for (let i = this.every('g' + sd.id, bad ? 12 : 5, dt); i > 0; i--) this.effects.smoke(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6)), bad);
        for (let i = this.every('s' + sd.id, 3, dt); i > 0; i--) this.effects.spark(p);
      } else if (st.def.type === 'plate' && S.recipeFor(sd.item.c)) {
        const p = this.tmp.set(st.pos.x, 1.25, st.pos.z);
        this.shipRoot.localToWorld(p);
        for (let i = this.every('p' + sd.id, 2, dt); i > 0; i--) this.effects.steam(p.clone());
      }
    }
    for (let i = this.every('chimney', 2.5, dt); i > 0; i--) this.effects.smoke(this.shipRoot.localToWorld(this.ship.chimney.clone()), false);

    // ---- crew
    this.smooth(this.views.players, state.players, dt);
    const seen = new Set();
    const ctx = { steer: state.steer || 0, tiltX: this.tilt.x, tiltZ: this.tilt.z, waveK: k, warn: state.wave.s === 'warn', panic: false };
    const hot = state.stations.filter((sd) => sd.burn > 0.5).map((sd) => this.stations.map.get(sd.id).def);
    for (const p of state.players) {
      seen.add(p.id);
      let c = this.chars.get(p.id);
      if (!c) { c = new Character(p, p.id === myId); this.chars.set(p.id, c); this.crewLayer.add(c.group); c.yaw = Math.atan2(p.fx, p.fy); }
      const v = this.views.players.get(p.id);
      c.group.position.set(wx(v.x), 0, wz(v.y));
      ctx.panic = hot.some((d) => Math.hypot(d.x + d.w / 2 - p.x, d.y + d.h / 2 - p.y) < 230);
      c.update(p, dt, t, ctx);
      // sounds this crew member makes
      const here = () => this.worldPos(p.x, p.y, 1);
      if (c.stepFlag) sounds.push({ n: 'step', p: here(), v: p.id === myId ? 0.45 : 0.8 });
      const has = !!p.held;
      if (c.had !== undefined && has !== c.had) sounds.push({ n: has ? 'pickup' : 'putdown', p: here(), v: 0.7 });
      c.had = has;
      if (p.swat && !c.wasSwat) sounds.push({ n: 'whoosh', p: here(), v: 0.9 });
      c.wasSwat = p.swat;
      if (p.chop) for (let i = this.every('k' + p.id, 4.6, dt); i > 0; i--) sounds.push({ n: 'chop', p: here(), v: 0.9 });
      if (p.chop) for (let i = this.every('c' + p.id, 9, dt); i > 0; i--) {
        const st = S.findStation(p.x, p.y);
        if (st) this.effects.burst(this.worldPos(st.x + st.w / 2, st.y + st.h / 2, 1.05), '#8fe05f');
      }
    }
    for (const [id, c] of this.chars) if (!seen.has(id)) { this.crewLayer.remove(c.group); this.chars.delete(id); }

    // ---- loose items on the deck / in the air
    this.smooth(this.views.floor, state.floor, dt);
    seen.clear();
    for (const f of state.floor) {
      seen.add(f.id);
      let l = this.loose.get(f.id);
      if (!l) { l = { group: new THREE.Group() }; l.group.scale.setScalar(1.2); l.slot = new ItemSlot(l.group); this.loose.set(f.id, l); this.looseLayer.add(l.group); }
      l.slot.set(f.item);
      const v = this.views.floor.get(f.id);
      l.group.position.set(wx(v.x), v.z * U + 0.03, wz(v.y));
      if (f.z > 1) { l.group.rotation.x += dt * 7; l.group.rotation.z += dt * 5; } else l.group.rotation.set(0, l.group.rotation.y, 0);
    }
    for (const [id, l] of this.loose) if (!seen.has(id)) { this.looseLayer.remove(l.group); this.loose.delete(id); }

    // ---- seagulls
    this.smooth(this.views.gulls, state.gulls, dt);
    seen.clear();
    for (const g of state.gulls) {
      seen.add(g.id);
      let gl = this.gulls.get(g.id);
      if (!gl) { gl = new Gull(); this.gulls.set(g.id, gl); this.looseLayer.add(gl.group); gl.yaw = Math.atan2(g.dx, g.dy); }
      const v = this.views.gulls.get(g.id);
      gl.group.position.set(wx(v.x), v.z * U + 0.45 + Math.sin(t * 5 + g.id) * 0.08, wz(v.y));
      gl.update(g, dt, t);
    }
    for (const [id, g] of this.gulls) if (!seen.has(id)) { this.looseLayer.remove(g.group); this.gulls.delete(id); }

    if (state.steer) for (let i = this.every('creak', 0.9, dt); i > 0; i--) sounds.push({ n: 'creak', p: this.worldPos(234, 340, 1.1), v: 0.5 });
    for (const g of state.gulls) {
      if (g.s !== 'fleeing' && Math.random() < dt * 0.55) sounds.push({ n: 'gull', p: this.worldPos(g.x, g.y, g.z * U), v: 0.9, gap: 0.9 });
    }

    this.effects.update(dt);
    this.updateCamera(me, state, dt);
    return { target, me, sounds };
  }

  updateCamera(me, state, dt) {
    const cam = this.cam;
    // pull back at the wheel so the helmsman can see the bow and the sea
    if (me && me.helm && !cam.helm) { cam.helm = true; cam.saved = { dist: cam.wantDist, pitch: cam.pitch }; cam.wantDist = 12.5; cam.pitch = Math.max(cam.pitch, 0.56); cam.easeYaw = 1.2; }
    if (me && !me.helm && cam.helm) { cam.helm = false; if (cam.saved) { cam.wantDist = cam.saved.dist; cam.pitch = cam.saved.pitch; } }
    if (cam.easeYaw > 0) {
      cam.easeYaw -= dt;
      let d = ((-Math.PI / 2 - cam.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (d < -Math.PI) d += Math.PI * 2;
      cam.yaw += d * Math.min(1, dt * 4);
    }

    const focus = this.tmp;
    if (!me) { // nobody to follow (menu / lobby backdrop): drift slowly around the ship
      cam.yaw += dt * 0.06;
      cam.pitch += (0.3 - cam.pitch) * Math.min(1, dt);
      cam.wantDist = 25;
      cam.attract = true;
    } else if (cam.attract) { cam.attract = false; cam.yaw = -Math.PI / 2; cam.pitch = 0.42; cam.wantDist = 7.5; cam.dist = 7.5; }
    if (me) {
      const v = this.views.players.get(me.id) || me;
      focus.set(wx(v.x), 1.45, wz(v.y));
      this.shipRoot.localToWorld(focus);
    } else focus.set(1, 3.2, 0);
    cam.target.lerp(focus, 1 - Math.exp(-dt * 10));

    const dir = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
    // keep walls / the mast from blocking the view: pull the camera in front of whatever is hit
    let want = cam.wantDist;
    this.ray.set(cam.target, dir);
    this.ray.far = cam.wantDist + 0.5;
    if (!this.helmBlockers) this.helmBlockers = this.ship.blockers.filter((b) => !b.userData.roof);
    const hits = me ? this.ray.intersectObjects(cam.helm ? this.helmBlockers : this.ship.blockers, false) : [];
    if (hits.length) want = Math.max(1.4, hits[0].distance - 0.45);
    cam.dist += (want - cam.dist) * (want < cam.dist ? Math.min(1, dt * 18) : Math.min(1, dt * 3));
    this.camera.position.copy(cam.target).addScaledVector(dir, cam.dist);
    if (this.camera.position.y < 0.9) this.camera.position.y = 0.9; // stay above the waves
    if (cam.shake > 0) {
      cam.shake = Math.max(0, cam.shake - dt * 1.6);
      const s = cam.shake * cam.shake * 0.45;
      this.camera.position.x += (Math.random() - 0.5) * s; this.camera.position.y += (Math.random() - 0.5) * s; this.camera.position.z += (Math.random() - 0.5) * s;
    }
    this.camera.lookAt(cam.target);
    // big waves jostle the view a little
    if (state.wave.s === 'tilt') this.camera.rotation.z += Math.sin(this.time * 9) * 0.004 * state.wave.k;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
