// HTML overlay on top of the 3D view: orders, coins, route, course meter, prompts, toasts.
import { icon } from './icons.js';

const S = window.SHARED;
const $ = (id) => document.getElementById(id);

export function createHud() {
  const el = {
    orders: $('orders'), coins: $('coins'), served: $('served'), shipMark: $('shipMark'), dest: $('dest'),
    needle: $('needle'), course: $('course'), banners: $('banners'), toasts: $('toasts'), prompt: $('prompt'),
    wave: $('waveWarn'), waveArrow: $('waveArrow'), alert: $('alert'), dots: [...document.querySelectorAll('#route .isle')],
  };
  let orderKey = '';
  let lastCoins = 0;

  function renderOrders(st) {
    const key = st.orders.map((o) => o.id).join(',');
    if (key !== orderKey) {
      orderKey = key;
      el.orders.innerHTML = st.orders.slice(0, 6).map((o) => {
        const r = S.RECIPES[o.recipe];
        const icons = r.needs.map((k) => `<img src="${icon(k, S.INGREDIENTS[k].prep)}" alt="${k}">`).join('');
        return `<div class="order" data-id="${o.id}"><div class="oname">${r.name}</div><div class="oicons">${icons}</div><div class="obar"><i></i></div></div>`;
      }).join('') || '<div class="noorders">No orders yet... enjoy the breeze</div>';
    }
    for (const o of st.orders) {
      const card = el.orders.querySelector(`[data-id="${o.id}"]`);
      if (!card) continue;
      const frac = Math.max(0, o.t / o.max);
      const bar = card.querySelector('i');
      bar.style.width = (frac * 100).toFixed(1) + '%';
      bar.style.background = frac > 0.5 ? '#51cf66' : frac > 0.25 ? '#fcc419' : '#fa5252';
      card.classList.toggle('urgent', frac < 0.25);
    }
  }

  // What would pressing E do right now?
  function promptFor(me, st, target) {
    if (!me) return '';
    if (me.helm) return '<kbd>A</kbd> <kbd>D</kbd> steer &nbsp; <kbd>E</kbd> let go';
    const held = me.held;
    if (!target) {
      if (held) return '<kbd>E</kbd> drop &nbsp; <kbd>Q</kbd> throw';
      const near = st.floor.some((f) => Math.hypot(f.x - me.x, f.y - me.y) < S.PICKUP_REACH);
      return near ? '<kbd>E</kbd> pick up' : '';
    }
    const sd = st.stations.find((s) => s.id === target.id);
    const E = '<kbd>E</kbd> ';
    switch (target.type) {
      case 'crate': return held ? 'Hands full' : E + 'take ' + S.INGREDIENTS[target.gives].label.toLowerCase();
      case 'trash': return held ? E + 'bin it' : '';
      case 'board':
        if (held && !sd) return held.k === 'lettuce' && held.s === 'raw' ? E + 'put on the board' : 'Only raw lettuce needs chopping';
        if (!held && sd) return sd.item.s === 'chopped' ? E + 'pick up' : 'Hold <kbd>E</kbd> to chop';
        return held && sd ? 'Board is busy' : '';
      case 'grill':
        if (held && !sd) return (held.k === 'fish' || held.k === 'meat') && held.s === 'raw' ? E + 'put on the grill' : 'Only raw fish or meat goes on the grill';
        if (!held && sd) return E + (sd.item.s === 'raw' ? 'take (still raw!)' : sd.item.s === 'cooked' ? 'take it, it\'s done!' : 'take the charcoal');
        return held && sd ? 'Grill is busy' : '';
      case 'plate':
        if (!held) return sd ? E + 'pick up the plate' : '';
        if (held.k === 'plate') return sd ? 'Counter is full' : E + 'put the plate down';
        if (!S.isPlatable(held)) return held.s === 'burnt' ? 'Nobody wants that. Bin it!' : `Needs to be ${S.INGREDIENTS[held.k].prep} first`;
        return E + 'add to the plate';
      case 'delivery':
        if (!held || held.k !== 'plate') return st.phase === 'docked' ? 'Bring a finished plate here' : '';
        return st.phase === 'docked' ? E + 'deliver' : 'Not docked yet';
      case 'wheel': return st.helm !== null ? 'Wheel is taken' : held ? 'Need both hands to steer' : E + 'take the wheel';
    }
    return '';
  }

  function update(st, info, world, now) {
    renderOrders(st);
    if (st.coins !== lastCoins) {
      el.coins.textContent = st.coins;
      el.coins.classList.remove('bump'); void el.coins.offsetWidth; el.coins.classList.add('bump');
      lastCoins = st.coins;
    }
    el.served.textContent = `served ${st.delivered}  ·  lost ${st.failed}`;
    el.shipMark.style.left = (((st.leg + st.progress) / 3) * 100).toFixed(2) + '%';
    el.dots.forEach((d, i) => d.classList.toggle('done', st.leg > i || (st.leg === i && st.phase === 'docked')));
    el.dest.textContent = (st.phase === 'docked' ? 'Docked at ' : 'Next stop: ') + S.ISLANDS[st.leg].name;
    const sailing = st.phase === 'sailing';
    el.course.classList.toggle('anchored', !sailing);
    el.needle.style.left = (50 + st.offCourse * 46).toFixed(1) + '%';

    const html = promptFor(info.me, st, info.target);
    if (el.prompt.dataset.h !== html) { el.prompt.dataset.h = html; el.prompt.innerHTML = html; el.prompt.classList.toggle('show', !!html); }

    let alert = '';
    if (sailing && st.rock > 0.15) alert = 'ROCKS AHEAD! STEER!';
    else if (sailing && st.helm === null && Math.abs(st.offCourse) > 0.3) alert = 'Nobody is steering!';
    if (el.alert.textContent !== alert) el.alert.textContent = alert;
    el.alert.classList.toggle('danger', sailing && st.rock > 0.15);

    const warn = st.wave.s === 'warn';
    el.wave.classList.toggle('show', warn);
    if (warn && info.me) {
      // point the arrow the way the deck is about to tip, as seen on screen
      const a = world.toScreen(world.worldPos(info.me.x, info.me.y, 1));
      const b = world.toScreen(world.worldPos(info.me.x + st.wave.dx * 60, info.me.y + st.wave.dy * 60, 1));
      if (a && b) el.waveArrow.style.transform = `rotate(${Math.atan2(b.y - a.y, b.x - a.x)}rad)`;
    }
  }

  function toast(e, world) {
    if (!e.text) return;
    const banner = e.x === 480 && e.y === 120;
    const div = document.createElement('div');
    div.className = 'toast ' + e.kind + (banner ? ' banner' : '');
    div.textContent = e.text;
    if (banner) {
      el.banners.appendChild(div);
      while (el.banners.children.length > 4) el.banners.firstChild.remove();
    } else {
      const p = world.toScreen(world.worldPos(e.x, e.y + 30, 2.1));
      if (!p) return;
      div.style.left = p.x + 'px';
      div.style.top = p.y + 'px';
      el.toasts.appendChild(div);
    }
    setTimeout(() => div.remove(), banner ? 2800 : 1600);
  }

  function reset() {
    orderKey = ''; lastCoins = 0;
    el.orders.innerHTML = ''; el.banners.innerHTML = ''; el.toasts.innerHTML = '';
    el.coins.textContent = '0';
  }

  return { update, toast, reset };
}
