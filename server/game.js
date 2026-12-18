'use strict';
// Server-authoritative simulation of one voyage. No networking in here:
// the room feeds it inputs/actions, calls tick(dt), and broadcasts snapshot().

const S = require('../shared/constants');
const { DECK, TUNING: K, PLAYER_RADIUS: R } = S;

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round1 = (v) => Math.round(v * 10) / 10;

const SPAWNS = [[610, 270], [690, 340], [610, 410], [740, 410]];

const AWARDS = [
  { key: 'stolen', title: "Seagull's Favorite Victim", desc: (n) => `${n} plate${n === 1 ? '' : 's'} donated to the local wildlife` },
  { key: 'overboard', title: 'Most Food Fed to the Fish', desc: (n) => `${n} item${n === 1 ? '' : 's'} launched into the sea` },
  { key: 'burnt', title: 'Charcoal Connoisseur', desc: (n) => `${n} thing${n === 1 ? '' : 's'} grilled well past done` },
  { key: 'swats', title: 'Bird Bouncer', desc: (n) => `${n} seagull${n === 1 ? '' : 's'} shown the door` },
  { key: 'helmTime', title: 'Married to the Wheel', desc: (n) => `${Math.round(n)}s spent steering` },
  { key: 'trashed', title: 'Bin There, Dumped That', desc: (n) => `${n} item${n === 1 ? '' : 's'} thrown in the bin` },
  { key: 'thrown', title: 'Food Fight Instigator', desc: (n) => `${n} item${n === 1 ? '' : 's'} thrown across the deck` },
  { key: 'delivered', title: 'Employee of the Voyage', desc: (n) => `${n} order${n === 1 ? '' : 's'} handed over personally` },
  { key: 'walked', title: 'Deck Marathon Runner', desc: (n) => `${Math.round(n / 30)} metres of frantic jogging` },
];

class Game {
  constructor(roster) {
    this.time = 0;
    this.nextId = 1;
    this.events = [];
    this.players = new Map();
    roster.forEach((r, i) => {
      const [x, y] = SPAWNS[i % SPAWNS.length];
      this.players.set(r.id, {
        id: r.id, name: r.name, color: r.color,
        x, y, sx: 0, sy: 0, fx: 0, fy: 1,
        held: null, helm: false, chopping: false, swatT: 0, swatCd: 0,
        input: { mx: 0, my: 0, e: false, steer: 0 }, moving: false,
        stats: { delivered: 0, chopped: 0, swats: 0, stolen: 0, burnt: 0, thrown: 0, overboard: 0, helmTime: 0, trashed: 0, walked: 0 },
      });
    });
    this.stations = new Map();
    for (const def of S.STATIONS) this.stations.set(def.id, { def, item: null, t: 0, by: null });
    this.floor = []; // loose items: {id, x, y, vx, vy, item, by}
    this.gulls = [];
    this.orders = [];
    this.coins = 0;
    this.tips = 0;
    this.delivered = 0;
    this.failed = 0;
    this.rocksHit = 0;
    this.offCourse = 0; // -1..1, 0 = dead on course
    this.wind = rand(-0.5, 0.5);
    this.rockT = 0;
    this.speed = 1;
    this.steer = 0;
    this.wave = { state: 'calm', t: rand(7, 11), dx: 0, dy: 0, k: 0 };
    this.gullTimer = rand(K.GULL_MIN, K.GULL_MAX);
    this.phase = 'sailing';
    this.startLeg(0);
  }

  // ---------------------------------------------------------------- inputs

  setInput(id, input) {
    const p = this.players.get(id);
    if (!p || !input) return;
    p.input.mx = clamp(Number(input.mx) || 0, -1, 1);
    p.input.my = clamp(Number(input.my) || 0, -1, 1);
    p.input.e = !!input.e;
    p.input.steer = clamp(Number(input.steer) || 0, -1, 1);
  }

  action(id, kind) {
    const p = this.players.get(id);
    if (!p || this.phase === 'ended') return;
    if (kind === 'interact') this.interact(p);
    else if (kind === 'swat') this.swatOrThrow(p);
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.held) this.dropOnFloor(p.x, p.y, p.held, p.id);
    this.players.delete(id);
  }

  // ---------------------------------------------------------------- helpers

  // fx is an optional tag the client uses to pick a sound / particle effect
  say(text, x, y, kind, fx) {
    this.events.push({ id: this.nextId++, text, x: Math.round(x), y: Math.round(y), kind: kind || 'info', fx: fx || null, at: this.time });
  }

  // z / vz are height above the deck and vertical speed (px, px/s) for thrown or dropped-from-above items
  dropOnFloor(x, y, item, by, vx, vy, z, vz) {
    this.floor.push({
      id: this.nextId++,
      x: clamp(x, DECK.x + 8, DECK.x + DECK.w - 8),
      y: clamp(y, DECK.y + 8, DECK.y + DECK.h - 8),
      vx: vx || 0, vy: vy || 0, z: z || 0, vz: vz || 0, item, by,
    });
  }

  itemName(item) {
    if (item.k === 'plate') {
      const rid = S.recipeFor(item.c);
      return rid ? S.RECIPES[rid].name : 'plate';
    }
    return S.INGREDIENTS[item.k].label.toLowerCase();
  }

  // ---------------------------------------------------------------- voyage

  startLeg(i) {
    this.leg = i;
    this.phase = 'sailing';
    this.progress = 0;
    this.legT = 0;
    this.dockT = 0;
    const island = S.ISLANDS[i];
    const n = this.players.size;
    const count = island.orders + (n >= 3 ? 1 : 0);
    // deal recipes from a shuffled menu so every island asks for a mix
    const menu = island.recipes.slice().sort(() => Math.random() - 0.5);
    let dealt = 0;
    const next = () => menu[dealt++ % menu.length];
    this.pending = [];
    for (let j = 0; j < count; j++) this.pending.push({ at: 1 + j * K.ORDER_STAGGER, recipe: next() });
    this.walkups = [next()];
    if (n >= 4) this.walkups.push(next());
    this.say(`Setting sail for ${island.name}!`, 480, 120, 'big', 'sail');
  }

  postOrder(recipe, patience) {
    this.say(`New order: ${S.RECIPES[recipe].name}`, 480, 120, 'info', 'order');
    this.orders.push({ id: this.nextId++, recipe, island: this.leg, t: patience, max: patience });
  }

  helmsman() {
    for (const p of this.players.values()) if (p.helm) return p;
    return null;
  }

  updateVoyage(dt) {
    if (this.phase === 'sailing') {
      this.legT += dt;
      while (this.pending.length && this.pending[0].at <= this.legT) {
        this.postOrder(this.pending.shift().recipe, K.ORDER_PATIENCE);
      }
      // The wind wanders; the ship drifts with it unless someone steers.
      const calm = this.players.size <= 1 ? 0.35 : 1; // go easy on solo testers
      this.wind = clamp(this.wind + rand(-1, 1) * 0.8 * Math.sqrt(dt), -1, 1);
      let drift = this.wind * K.DRIFT_RATE * calm;
      drift += Math.sign(this.offCourse || this.wind) * K.DRIFT_BIAS * calm;
      const helm = this.helmsman();
      this.steer = 0;
      if (helm) {
        drift += helm.input.steer * K.STEER_RATE;
        this.steer = helm.input.steer;
        helm.stats.helmTime += dt;
      }
      this.offCourse = clamp(this.offCourse + drift * dt, -1, 1);
      this.speed = 1 - K.OFF_COURSE_SLOW * Math.abs(this.offCourse);
      this.progress += (dt * this.speed) / K.LEG_SECONDS;

      if (Math.abs(this.offCourse) >= 0.95) this.rockT += dt;
      else this.rockT = Math.max(0, this.rockT - dt);
      if (this.rockT >= K.ROCK_SECONDS) this.hitRock();

      if (this.progress >= 1) this.dock();
    } else if (this.phase === 'docked') {
      this.dockT += dt;
      this.speed = 0;
      const open = this.orders.some((o) => o.island === this.leg);
      if (!open && this.dockT >= K.MIN_DOCK_SECONDS) {
        if (this.leg < S.ISLANDS.length - 1) this.startLeg(this.leg + 1);
        else this.phase = 'ended';
      }
    }
  }

  dock() {
    this.progress = 1;
    this.phase = 'docked';
    this.dockT = 0;
    this.rockT = 0;
    for (const o of this.pending) this.postOrder(o.recipe, K.WALKUP_PATIENCE);
    this.pending = [];
    for (const r of this.walkups) this.postOrder(r, K.WALKUP_PATIENCE);
    this.walkups = [];
    this.say(`Docked at ${S.ISLANDS[this.leg].name}! Deliver the food!`, 480, 120, 'big', 'dock');
  }

  hitRock() {
    this.rockT = 0;
    this.rocksHit++;
    this.coins = Math.max(0, this.coins - K.ROCK_PENALTY);
    this.offCourse = Math.sign(this.offCourse) * 0.55;
    for (const p of this.players.values()) {
      const a = rand(0, Math.PI * 2);
      p.sx += Math.cos(a) * 280;
      p.sy += Math.sin(a) * 280;
    }
    for (const f of this.floor) {
      const a = rand(0, Math.PI * 2);
      f.vx += Math.cos(a) * 200;
      f.vy += Math.sin(a) * 200;
    }
    this.say(`CRUNCH! Hit a rock (-${K.ROCK_PENALTY} coins)`, 480, 120, 'bad', 'crunch');
  }

  updateOrders(dt) {
    for (let i = this.orders.length - 1; i >= 0; i--) {
      const o = this.orders[i];
      o.t -= dt;
      if (o.t <= 0) {
        this.orders.splice(i, 1);
        this.failed++;
        this.say(`A ${S.RECIPES[o.recipe].name} customer stormed off!`, 480, 120, 'bad', 'fail');
      }
    }
  }

  // ---------------------------------------------------------------- waves

  updateWave(dt) {
    const w = this.wave;
    w.t -= dt;
    if (w.state === 'calm' && w.t <= 0) {
      const a = rand(0, Math.PI * 2);
      w.state = 'warn'; w.t = K.WAVE_WARN; w.dx = Math.cos(a); w.dy = Math.sin(a); w.k = 0;
    } else if (w.state === 'warn' && w.t <= 0) {
      w.state = 'tilt'; w.t = K.WAVE_TILT;
    } else if (w.state === 'tilt') {
      if (w.t <= 0) {
        w.state = 'calm'; w.t = rand(K.WAVE_MIN, K.WAVE_MAX); w.k = 0;
      } else {
        w.k = Math.sin(Math.PI * (1 - w.t / K.WAVE_TILT)); // swell up then settle
      }
    }
  }

  // ---------------------------------------------------------------- players

  updatePlayers(dt) {
    const w = this.wave;
    const tiltX = w.state === 'tilt' ? w.dx * w.k : 0;
    const tiltY = w.state === 'tilt' ? w.dy * w.k : 0;
    for (const p of this.players.values()) {
      p.swatT = Math.max(0, p.swatT - dt);
      p.swatCd = Math.max(0, p.swatCd - dt);
      p.chopping = false;
      p.moving = false;

      // sliding from waves / rock bumps eases toward the current tilt
      const ease = Math.min(1, 4 * dt);
      p.sx += (tiltX * 115 - p.sx) * ease;
      p.sy += (tiltY * 115 - p.sy) * ease;

      if (p.helm) {
        p.x = S.HELM_SPOT.x; p.y = S.HELM_SPOT.y; p.fx = 1; p.fy = 0;
        continue;
      }

      // chopping: hold interact with empty hands at a board with something to chop
      if (p.input.e && !p.held) {
        const def = S.findStation(p.x, p.y);
        const st = def && def.type === 'board' ? this.stations.get(def.id) : null;
        if (st && st.item && st.item.s === 'raw') {
          p.chopping = true;
          st.t += dt / K.CHOP_SECONDS;
          if (st.t >= 1) {
            st.item.s = 'chopped';
            st.t = 0;
            p.stats.chopped++;
            this.say('Chopped!', def.x + def.w / 2, def.y - 6, 'good', 'chopped');
          }
        }
      }

      let mx = p.input.mx, my = p.input.my;
      const len = Math.hypot(mx, my);
      if (len > 0.01) {
        mx /= len; my /= len;
        p.fx = mx; p.fy = my;
        p.moving = true;
      } else { mx = 0; my = 0; }
      const speed = S.PLAYER_SPEED * (p.chopping ? 0.3 : 1);
      if (mx || my) p.stats.walked += speed * dt;
      p.x += (mx * speed + p.sx) * dt;
      p.y += (my * speed + p.sy) * dt;
      this.collide(p);
    }
    // crew gently shove each other apart
    const list = [...this.players.values()];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const overlap = R * 2 - d;
        if (overlap > 0) {
          const ux = dx / d, uy = dy / d;
          if (!a.helm) { a.x -= ux * overlap / 2; a.y -= uy * overlap / 2; this.collide(a); }
          if (!b.helm) { b.x += ux * overlap / 2; b.y += uy * overlap / 2; this.collide(b); }
        }
      }
    }
  }

  // keep a player on the deck and out of the stations
  collide(p) {
    for (const def of S.STATIONS) {
      const cx = clamp(p.x, def.x, def.x + def.w);
      const cy = clamp(p.y, def.y, def.y + def.h);
      let dx = p.x - cx, dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      if (d >= R) continue;
      if (d > 0.001) {
        p.x = cx + (dx / d) * R;
        p.y = cy + (dy / d) * R;
      } else {
        // centre is inside the box: leave through the nearest side
        const l = p.x - def.x, r = def.x + def.w - p.x, t = p.y - def.y, b = def.y + def.h - p.y;
        const m = Math.min(l, r, t, b);
        if (m === l) p.x = def.x - R;
        else if (m === r) p.x = def.x + def.w + R;
        else if (m === t) p.y = def.y - R;
        else p.y = def.y + def.h + R;
      }
    }
    p.x = clamp(p.x, DECK.x + R, DECK.x + DECK.w - R);
    p.y = clamp(p.y, DECK.y + R, DECK.y + DECK.h - R);
  }

  interact(p) {
    if (p.helm) { p.helm = false; return; }
    const def = S.findStation(p.x, p.y);
    if (def) { this.useStation(p, this.stations.get(def.id)); return; }
    if (p.held) {
      this.dropOnFloor(p.x + p.fx * 24, p.y + p.fy * 24, p.held, p.id);
      p.held = null;
      return;
    }
    let best = null, bestD = S.PICKUP_REACH;
    for (const f of this.floor) {
      const d = Math.hypot(f.x - p.x, f.y - p.y);
      if (d < bestD) { bestD = d; best = f; }
    }
    if (best) {
      p.held = best.item;
      if (best.item.k === 'plate') best.item.by = p.id;
      this.floor.splice(this.floor.indexOf(best), 1);
    }
  }

  useStation(p, st) {
    const def = st.def;
    const cx = def.x + def.w / 2, cy = def.y - 6;
    switch (def.type) {
      case 'crate':
        if (!p.held) p.held = { k: def.gives, s: 'raw' };
        else this.say('Hands full!', cx, cy);
        break;

      case 'trash':
        if (p.held) {
          p.held = null;
          p.stats.trashed++;
          this.say('Binned!', cx, cy, 'info', 'bin');
        }
        break;

      case 'board':
        if (p.held && !st.item) {
          if (p.held.k === 'lettuce' && p.held.s === 'raw') { st.item = p.held; st.t = 0; p.held = null; }
          else this.say('Only raw lettuce needs chopping', cx, cy);
        } else if (!p.held && st.item && st.item.s === 'chopped') {
          p.held = st.item; st.item = null; st.t = 0;
        } else if (p.held && st.item) {
          this.say('Board is busy!', cx, cy);
        }
        // empty hands + raw item: chopping happens while the key is held (see updatePlayers)
        break;

      case 'grill':
        if (p.held && !st.item) {
          if ((p.held.k === 'fish' || p.held.k === 'meat') && p.held.s === 'raw') {
            st.item = p.held; st.t = 0; st.by = p.id; p.held = null;
          } else this.say('Only raw fish or meat goes on the grill', cx, cy);
        } else if (!p.held && st.item) {
          p.held = st.item; st.item = null; st.t = 0;
        } else if (p.held && st.item) {
          this.say('Grill is busy!', cx, cy);
        }
        break;

      case 'plate':
        if (!p.held) {
          if (st.item) { p.held = st.item; p.held.by = p.id; st.item = null; }
        } else if (p.held.k === 'plate') {
          if (!st.item) { st.item = p.held; st.item.by = p.id; p.held = null; }
          else this.say('Counter is full!', cx, cy);
        } else if (!S.isPlatable(p.held)) {
          const need = S.INGREDIENTS[p.held.k].prep;
          this.say(p.held.s === 'burnt' ? 'Nobody wants that. Bin it!' : `Needs to be ${need} first!`, cx, cy);
        } else {
          if (!st.item) st.item = { k: 'plate', c: [], by: p.id };
          if (st.item.c.includes(p.held.k)) this.say('Already on this plate', cx, cy);
          else if (st.item.c.length >= 3) this.say('Plate is full!', cx, cy);
          else {
            st.item.c.push(p.held.k);
            st.item.by = p.id;
            p.held = null;
            const rid = S.recipeFor(st.item.c);
            if (rid) this.say(`${S.RECIPES[rid].name} ready!`, cx, cy, 'good', 'ding');
          }
        }
        break;

      case 'delivery':
        this.deliver(p, cx, cy);
        break;

      case 'wheel':
        if (this.helmsman()) this.say('Wheel is taken!', cx, cy);
        else if (p.held) this.say('Need both hands to steer!', cx, cy);
        else { p.helm = true; p.x = S.HELM_SPOT.x; p.y = S.HELM_SPOT.y; }
        break;
    }
  }

  deliver(p, cx, cy) {
    if (!p.held) return;
    if (p.held.k !== 'plate') { this.say('Customers want it on a plate!', cx, cy); return; }
    if (this.phase !== 'docked') { this.say('Not docked yet!', cx, cy); return; }
    const rid = S.recipeFor(p.held.c);
    if (!rid) { this.say("That's not a finished dish!", cx, cy); return; }
    // serve the most impatient customer who ordered this
    let order = null;
    for (const o of this.orders) {
      if (o.recipe === rid && o.island === this.leg && (!order || o.t < order.t)) order = o;
    }
    if (!order) { this.say(`Nobody ordered a ${S.RECIPES[rid].name}!`, cx, cy); return; }
    const price = S.RECIPES[rid].price;
    const tip = Math.round(K.MAX_TIP * clamp(order.t / order.max, 0, 1));
    this.coins += price + tip;
    this.tips += tip;
    this.delivered++;
    p.stats.delivered++;
    p.held = null;
    this.orders.splice(this.orders.indexOf(order), 1);
    this.say(`+${price} coins, +${tip} tip!`, cx, cy, 'good', 'coin');
  }

  swatOrThrow(p) {
    if (p.helm || p.swatCd > 0) return;
    p.swatCd = 0.45;
    if (p.held) {
      const item = p.held;
      p.held = null;
      p.stats.thrown++;
      this.dropOnFloor(p.x + p.fx * 22, p.y + p.fy * 22, item, p.id, p.fx * K.THROW_SPEED, p.fy * K.THROW_SPEED, 40, 170);
      this.say('', p.x, p.y, 'info', 'throw');
      return;
    }
    p.swatT = 0.3;
    for (const g of this.gulls) {
      if (g.state === 'fleeing') continue;
      if (Math.hypot(g.x - p.x, g.y - p.y) <= S.SWAT_REACH) {
        p.stats.swats++;
        this.scareGull(g);
      }
    }
  }

  // ---------------------------------------------------------------- stations & loose items

  updateStations(dt) {
    for (const st of this.stations.values()) {
      if (st.def.type !== 'grill' || !st.item) continue;
      st.t += dt;
      if (st.item.s === 'raw' && st.t >= K.COOK_SECONDS) st.item.s = 'cooked';
      if (st.item.s === 'cooked' && st.t >= K.COOK_SECONDS + K.BURN_SECONDS) {
        st.item.s = 'burnt';
        const who = this.players.get(st.by);
        if (who) who.stats.burnt++;
        this.say('BURNT!', st.def.x + st.def.w / 2, st.def.y - 6, 'bad', 'burnt');
      }
    }
  }

  updateFloor(dt) {
    const w = this.wave;
    const ax = w.state === 'tilt' ? w.dx * w.k * 270 : 0;
    const ay = w.state === 'tilt' ? w.dy * w.k * 270 : 0;
    const friction = Math.exp(-3 * dt);
    for (let i = this.floor.length - 1; i >= 0; i--) {
      const f = this.floor[i];
      const airborne = f.z > 0;
      if (airborne) {
        // flying through the air: gravity only, no deck friction
        f.vz -= 620 * dt;
        f.z += f.vz * dt;
        if (f.z <= 0) { f.z = 0; f.vz = 0; }
      } else {
        f.vx = (f.vx + ax * dt) * friction;
        f.vy = (f.vy + ay * dt) * friction;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      // thrown items can be caught by a crewmate with free hands
      if ((airborne || Math.hypot(f.vx, f.vy) > 90) && f.z < 75) {
        let caught = false;
        for (const p of this.players.values()) {
          if (p.id === f.by || p.held || p.helm) continue;
          if (Math.hypot(p.x - f.x, p.y - f.y) < R + 10) {
            p.held = f.item;
            if (f.item.k === 'plate') f.item.by = p.id;
            this.say('Nice catch!', p.x, p.y - 30, 'good', 'catch');
            caught = true;
            break;
          }
        }
        if (caught) { this.floor.splice(i, 1); continue; }
      }
      // loose items can slide (or fly) right off the deck
      const off = f.x < DECK.x - 6 || f.x > DECK.x + DECK.w + 6 || f.y < DECK.y - 6 || f.y > DECK.y + DECK.h + 6;
      if (off && f.z <= 0) {
        this.floor.splice(i, 1);
        const who = this.players.get(f.by);
        if (who) who.stats.overboard++;
        this.say(`Splash! There goes the ${this.itemName(f.item)}`, clamp(f.x, 40, 920), clamp(f.y, 60, 620), 'bad', 'splash');
      }
    }
  }

  // ---------------------------------------------------------------- seagulls

  gullTargets() {
    const attended = (x, y) => {
      for (const p of this.players.values()) {
        if (!p.helm && Math.hypot(p.x - x, p.y - y) < K.GULL_UNATTENDED) return true;
      }
      return false;
    };
    const taken = new Set(this.gulls.filter((g) => g.target).map((g) => g.target.id));
    const out = [];
    for (const st of this.stations.values()) {
      if (st.def.type !== 'plate' || !st.item || !st.item.c.length || taken.has(st.def.id)) continue;
      const x = st.def.x + st.def.w / 2, y = st.def.y + st.def.h / 2;
      if (!attended(x, y)) out.push({ kind: 'station', id: st.def.id, x, y });
    }
    for (const f of this.floor) {
      if (f.item.k !== 'plate' || taken.has(f.id)) continue;
      if (!attended(f.x, f.y)) out.push({ kind: 'floor', id: f.id, x: f.x, y: f.y });
    }
    return out;
  }

  updateGulls(dt) {
    this.gullTimer -= dt;
    if (this.gullTimer <= 0) {
      const targets = this.gullTargets();
      if (!targets.length) {
        this.gullTimer = 2.5; // keep circling until someone leaves a plate alone
      } else {
        this.gullTimer = rand(K.GULL_MIN, K.GULL_MAX) / (this.players.size >= 3 ? 1.3 : 1);
        const a = rand(0, Math.PI * 2);
        this.gulls.push({
          id: this.nextId++,
          x: 480 + Math.cos(a) * 640, y: 320 + Math.sin(a) * 480,
          state: 'incoming', target: pick(targets), carry: null, dx: 0, dy: 0, z: 230,
        });
        this.say('SQUAWK!', 480, 120, 'bad', 'gull');
      }
    }

    for (let i = this.gulls.length - 1; i >= 0; i--) {
      const g = this.gulls[i];
      if (g.state === 'incoming') {
        // follow a plate that is sliding around on the floor
        if (g.target.kind === 'floor') {
          const f = this.floor.find((it) => it.id === g.target.id);
          if (f) { g.target.x = f.x; g.target.y = f.y; }
        }
        const dx = g.target.x - g.x, dy = g.target.y - g.y;
        const d = Math.hypot(dx, dy);
        g.z = 40 + Math.min(1, d / 420) * 190; // swoop down onto the plate
        if (d < 8) this.gullGrab(g);
        else {
          g.dx = dx / d; g.dy = dy / d;
          g.x += g.dx * K.GULL_SPEED * dt;
          g.y += g.dy * K.GULL_SPEED * dt;
        }
      } else {
        const speed = g.state === 'fleeing' ? 340 : 135;
        g.x += g.dx * speed * dt;
        g.y += g.dy * speed * dt;
        g.z = Math.min(280, g.z + (g.state === 'fleeing' ? 170 : 75) * dt);
        if (g.x < -70 || g.x > S.WORLD.w + 70 || g.y < -70 || g.y > S.WORLD.h + 70) {
          if (g.carry) {
            const victim = this.players.get(g.carry.by);
            if (victim) victim.stats.stolen++;
            this.say(`A seagull made off with ${victim ? victim.name + "'s" : 'a'} plate!`, 480, 120, 'bad', 'stolen');
          }
          this.gulls.splice(i, 1);
        }
      }
    }
  }

  gullGrab(g) {
    let item = null;
    if (g.target.kind === 'station') {
      const st = this.stations.get(g.target.id);
      if (st.item) { item = st.item; st.item = null; }
    } else {
      const idx = this.floor.findIndex((it) => it.id === g.target.id);
      if (idx >= 0) { item = this.floor[idx].item; this.floor.splice(idx, 1); }
    }
    g.target = null;
    // fly off over the nearest stretch of open water
    const a = rand(0, Math.PI * 2);
    g.dx = Math.cos(a); g.dy = Math.sin(a);
    if (item) { g.carry = item; g.state = 'leaving'; this.say('', g.x, g.y, 'info', 'grab'); }
    else g.state = 'fleeing';
  }

  scareGull(g) {
    if (g.carry) {
      const onDeck = g.x > DECK.x && g.x < DECK.x + DECK.w && g.y > DECK.y && g.y < DECK.y + DECK.h;
      if (onDeck) this.dropOnFloor(g.x, g.y, g.carry, g.carry.by, 0, 0, g.z, 0);
      else this.say('The seagull dropped it in the sea!', clamp(g.x, 40, 920), clamp(g.y, 60, 620), 'bad', 'splash');
      g.carry = null;
    }
    g.target = null;
    g.state = 'fleeing';
    const a = rand(0, Math.PI * 2);
    g.dx = Math.cos(a); g.dy = Math.sin(a);
    this.say('Shoo!', g.x, g.y, 'good', 'feather');
  }

  // ---------------------------------------------------------------- loop & output

  tick(dt) {
    if (this.phase === 'ended') return;
    this.time += dt;
    this.updateVoyage(dt);
    if (this.phase === 'ended') return;
    this.updateWave(dt);
    this.updatePlayers(dt);
    this.updateStations(dt);
    this.updateFloor(dt);
    this.updateGulls(dt);
    this.updateOrders(dt);
    while (this.events.length && this.time - this.events[0].at > 2.5) this.events.shift();
  }

  snapshot() {
    const stations = [];
    for (const st of this.stations.values()) {
      if (!st.item) continue;
      const s = { id: st.def.id, item: st.item };
      if (st.def.type === 'board') s.p = round1(st.t * 100) / 100;
      if (st.def.type === 'grill') {
        s.p = clamp(st.t / K.COOK_SECONDS, 0, 1);
        s.burn = clamp((st.t - K.COOK_SECONDS) / K.BURN_SECONDS, 0, 1);
        s.p = Math.round(s.p * 100) / 100;
        s.burn = Math.round(s.burn * 100) / 100;
      }
      stations.push(s);
    }
    const helm = this.helmsman();
    return {
      t: 'state',
      time: round1(this.time),
      phase: this.phase,
      leg: this.leg,
      progress: Math.round(this.progress * 1000) / 1000,
      offCourse: Math.round(this.offCourse * 100) / 100,
      speed: Math.round(this.speed * 100) / 100,
      rock: Math.round((this.rockT / K.ROCK_SECONDS) * 100) / 100,
      helm: helm ? helm.id : null,
      steer: this.steer || 0,
      coins: this.coins, tips: this.tips, delivered: this.delivered, failed: this.failed,
      wave: { s: this.wave.state, dx: round1(this.wave.dx), dy: round1(this.wave.dy), k: Math.round(this.wave.k * 100) / 100 },
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, color: p.color, x: round1(p.x), y: round1(p.y),
        fx: Math.round(p.fx * 100) / 100, fy: Math.round(p.fy * 100) / 100, held: p.held, helm: p.helm, chop: p.chopping, swat: p.swatT > 0, mv: p.moving,
      })),
      stations,
      floor: this.floor.map((f) => ({ id: f.id, x: round1(f.x), y: round1(f.y), z: round1(f.z), item: f.item })),
      gulls: this.gulls.map((g) => ({ id: g.id, x: round1(g.x), y: round1(g.y), z: round1(g.z), dx: round1(g.dx), dy: round1(g.dy), s: g.state, carry: g.carry })),
      orders: this.orders.map((o) => ({ id: o.id, recipe: o.recipe, t: round1(o.t), max: o.max })),
      events: this.events.map((e) => ({ id: e.id, text: e.text, x: e.x, y: e.y, kind: e.kind, fx: e.fx })),
    };
  }

  summary() {
    const players = [...this.players.values()];
    const awards = [];
    for (const a of AWARDS) {
      if (awards.length >= 3) break;
      let best = null;
      for (const p of players) if (p.stats[a.key] > 0 && (!best || p.stats[a.key] > best.stats[a.key])) best = p;
      if (best) awards.push({ title: a.title, name: best.name, color: best.color, desc: a.desc(best.stats[a.key]) });
    }
    if (!awards.length) {
      awards.push({ title: 'Ghost Ship', name: 'Everyone', color: '#ffd166', desc: 'The ship sailed itself. Were any of you actually on board?' });
    }
    return {
      coins: this.coins, tips: this.tips, delivered: this.delivered, failed: this.failed,
      rocksHit: this.rocksHit, seconds: Math.round(this.time), awards,
      players: players.map((p) => ({ name: p.name, color: p.color, stats: { ...p.stats, helmTime: Math.round(p.stats.helmTime), walked: Math.round(p.stats.walked) } })),
    };
  }
}

module.exports = Game;
