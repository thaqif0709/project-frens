// Client entry point: lobby UI, networking, keyboard + mouse input, and the frame loop.
// The server runs the game; we send inputs and draw / play whatever state comes back.
import { World } from './world/index.js';
import { createHud } from './hud.js';
import { AudioSys } from './audio.js';

const S = window.SHARED;
const $ = (id) => document.getElementById(id);
const screens = ['menu', 'lobby', 'game', 'results'];
const show = (name) => {
  screens.forEach((s) => $(s).classList.toggle('hidden', s !== name));
  document.body.classList.toggle('playing', name === 'game');
  if (name !== 'game' && document.pointerLockElement) document.exitPointerLock();
};

let ws = null;
let myId = null;
let lobby = null; // latest lobby message
let state = null; // latest game snapshot
let summary = null;
let lastEventId = 0;

const params = new URLSearchParams(location.search);
const canvas = $('canvas');
const quality = params.get('q') || localStorage.getItem('shipQuality') || 'high';
const world = new World(canvas, quality);
const hud = createHud();
const audio = new AudioSys();

// What the 3D backdrop shows behind the menus: an empty ship sailing along.
const ATTRACT = {
  phase: 'sailing', leg: 0, progress: 0.25, offCourse: 0, speed: 1, rock: 0, helm: null, steer: 0,
  wave: { s: 'calm', dx: 0, dy: 0, k: 0 }, players: [], stations: [], floor: [], gulls: [], orders: [], events: [],
};

// ---------------------------------------------------------------- network

function connect(first) {
  $('menuError').textContent = '';
  if (ws) { ws.onclose = null; ws.close(); }
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => send(first);
  ws.onmessage = (ev) => onMessage(JSON.parse(ev.data));
  ws.onclose = () => {
    const wasIn = myId !== null;
    ws = null; myId = null; lobby = null; state = null; summary = null;
    leaveGame();
    show('menu');
    $('menuError').textContent = wasIn ? 'Lost connection to the ship.' : 'Could not reach the server.';
  };
}

function send(msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function leaveGame() {
  audio.stopLoops();
  world.reset();
  hud.reset();
  lastEventId = 0;
  prevWave = 'calm';
}

function onMessage(msg) {
  switch (msg.t) {
    case 'joined':
      myId = msg.id;
      params.set('room', msg.code);
      history.replaceState(null, '', '?' + params.toString());
      break;
    case 'lobby':
      lobby = msg;
      renderLobby();
      if (msg.state === 'lobby') { state = null; summary = null; leaveGame(); show('lobby'); audio.setMusic('lobby'); }
      else if (msg.state === 'playing' && !state) { leaveGame(); lastSent = ''; }
      break;
    case 'state':
      if (!state) show('game');
      state = msg;
      for (const e of msg.events) {
        if (e.id <= lastEventId) continue;
        lastEventId = e.id;
        onEvent(e);
      }
      break;
    case 'end':
      summary = msg.summary;
      state = null;
      leaveGame();
      renderResults();
      show('results');
      audio.setMusic(null);
      audio.jingle();
      break;
    case 'error':
      $('menuError').textContent = msg.msg;
      if (ws) { ws.onclose = null; ws.close(); ws = null; }
      break;
  }
  expose();
}

// handy for debugging and automated tests
function expose() {
  window.__ship = { myId, lobby, state, summary, cam: world.cam, world, audio, fps: () => world.fps, input: () => ({ keys: [...keys], sent: lastSent }) };
}

// ---------------------------------------------------------------- server events -> toasts, particles, sounds

function onEvent(e) {
  hud.toast(e, world);
  world.fx(e);
  const at = (h) => world.worldPos(e.x, e.y + 30, h === undefined ? 1 : h);
  switch (e.fx) {
    case 'splash': audio.playAt('splash', at(-1), { volume: 1.2 }); break;
    case 'feather': audio.playAt('thwack', at(1.5), { volume: 1.2 }); audio.playAt('gull', at(1.5), { rate: 1.35, volume: 0.8 }); break;
    case 'coin': audio.play('coins', { volume: 0.8, spread: 0.04 }); break;
    case 'ding': audio.playAt('ding', at(), { spread: 0.03 }); break;
    case 'chopped': audio.playAt('pickup', at(), { rate: 1.5, volume: 0.6 }); break;
    case 'burnt': audio.playAt('alarm', at(), { volume: 0.9, spread: 0.02 }); break;
    case 'bin': audio.playAt('clang', at(), { volume: 0.7 }); break;
    case 'catch': audio.playAt('catch', at()); break;
    case 'throw': audio.playAt('whoosh', at(), { rate: 1.25 }); break;
    case 'crunch': audio.play('thud', { volume: 1.2, spread: 0.05 }); audio.play('creak', { rate: 0.7, delay: 0.25 }); break;
    case 'gull': audio.play('gull', { volume: 0.55 }); audio.play('whoosh', { rate: 0.6, volume: 0.5, delay: 0.3 }); break;
    case 'grab': audio.playAt('gull', at(1.2), { rate: 0.9 }); break;
    case 'stolen': audio.play('fail', { rate: 1.25, volume: 0.6 }); break;
    case 'fail': audio.play('fail', { volume: 0.7, spread: 0.04 }); break;
    case 'order': audio.play('radio', { volume: 0.5, spread: 0.06 }); break;
    case 'dock': audio.play('horn', { volume: 0.7, spread: 0.02 }); break;
    case 'sail': audio.play('horn', { volume: 0.55, rate: 1.19, spread: 0.02 }); audio.play('horn', { volume: 0.55, rate: 1.19, spread: 0.02, delay: 0.9 }); break;
  }
}

let prevWave = 'calm';
function frameAudio(st, info, dt) {
  for (const s of info.sounds) audio.playAt(s.n, s.p, { volume: s.v, gap: s.gap });
  // grills sizzle from where they stand; a nearly-burnt one beeps
  for (const def of S.STATIONS) {
    if (def.type !== 'grill') continue;
    const sd = st.stations.find((x) => x.id === def.id);
    const stn = world.stations.map.get(def.id);
    audio.loopAt(def.id, 'sizzle', stn.group, !!sd && sd.item.s !== 'burnt', 0.75);
    if (sd && sd.item.s === 'cooked' && sd.burn > 0.45) audio.playAt('alarm', world.worldPos(def.x + 28, def.y + 28, 1), { volume: 0.5, gap: 1.1, spread: 0.02 });
  }
  if (st.wave.s !== prevWave) {
    if (st.wave.s === 'warn') audio.play('creak', { rate: 0.8, volume: 0.6 });
    if (st.wave.s === 'tilt') { audio.play('wave', { volume: 1 }); audio.play('creak', { rate: 0.6, volume: 0.8, delay: 0.5 }); audio.play('creak', { rate: 0.75, volume: 0.6, delay: 1.4 }); }
    prevWave = st.wave.s;
  }
  const sp = st.phase === 'sailing' ? st.speed : 0;
  audio.ambience(0.3 + sp * 0.12, 0.08 + sp * 0.14);
  audio.setMusic(st.phase === 'docked' ? 'dock' : 'sail');
}

// ---------------------------------------------------------------- menu / lobby / results

const nameInput = $('name');
nameInput.value = localStorage.getItem('shipName') || '';
const roomParam = params.get('room');
if (roomParam) $('code').value = roomParam.toUpperCase().slice(0, 4);

function myName() {
  const n = nameInput.value.trim() || 'Sailor';
  localStorage.setItem('shipName', n);
  return n;
}

// Browsers only allow sound after a click, so the first button press starts the audio.
function wakeAudio() {
  audio.start(world.camera, world.scene);
  if (!state && !summary) audio.setMusic('lobby');
}

$('create').onclick = () => { wakeAudio(); connect({ t: 'create', name: myName() }); };
$('join').onclick = () => {
  wakeAudio();
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) { $('menuError').textContent = 'Ship codes are 4 letters.'; return; }
  connect({ t: 'join', code, name: myName() });
};
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('join').click(); });
$('start').onclick = () => send({ t: 'start' });
$('again').onclick = () => send({ t: 'again' });
document.addEventListener('click', (e) => { if (e.target.closest('button')) { wakeAudio(); audio.play('click', { volume: 0.6 }); } });

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function renderLobby() {
  const host = lobby.hostId === myId;
  $('roomCode').textContent = lobby.code;
  $('crew').innerHTML = lobby.players.map((p) =>
    `<li><span class="dot" style="background:${p.color}"></span>${esc(p.name)}` +
    `<span class="tag">${p.id === lobby.hostId ? 'captain' : ''}${p.id === myId ? ' (you)' : ''}</span></li>`).join('');
  $('start').classList.toggle('hidden', !host);
  $('waiting').classList.toggle('hidden', host);
  $('again').classList.toggle('hidden', !host);
  $('againWait').classList.toggle('hidden', host);
}

function renderResults() {
  const s = summary;
  const cell = (value, label) => `<div><b>${value}</b><span>${label}</span></div>`;
  $('totals').innerHTML = cell(s.coins, 'coins') + cell(s.tips, 'in tips') + cell(s.delivered, 'delivered') + cell(s.failed, 'failed');
  $('awards').innerHTML = s.awards.map((a) =>
    `<div class="award"><div class="medal" style="background:${a.color}">&#9733;</div>` +
    `<div><div class="title">${esc(a.title)}: ${esc(a.name)}</div><div class="desc">${esc(a.desc)}</div></div></div>`).join('');
}

// ---------------------------------------------------------------- settings panel

const sliders = { volMaster: 'master', volMusic: 'music', volSfx: 'sfx' };
function syncSettings() {
  for (const [id, key] of Object.entries(sliders)) $(id).value = Math.round(audio.settings[key] * 100);
  $('mute').checked = audio.settings.muted;
  $('quality').value = world.quality;
  $('gear').textContent = audio.settings.muted ? '\u{1F507}' : '\u2699';
}
for (const [id, key] of Object.entries(sliders)) $(id).addEventListener('input', (e) => { wakeAudio(); audio.set(key, Number(e.target.value) / 100); });
$('mute').addEventListener('change', (e) => { audio.set('muted', e.target.checked); syncSettings(); });
$('quality').addEventListener('change', (e) => { world.setQuality(e.target.value); localStorage.setItem('shipQuality', e.target.value); });
$('gear').onclick = () => { $('settings').classList.toggle('hidden'); syncSettings(); };
$('closeSettings').onclick = () => $('settings').classList.add('hidden');
syncSettings();

// ---------------------------------------------------------------- input

const keys = new Set();
let lastSent = '';

function sendInput() {
  if (!state) return;
  const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const right = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const dir = world.moveDir(fwd, right); // camera-relative -> the server's deck coordinates
  const msg = { t: 'input', mx: dir.mx, my: dir.my, e: keys.has('KeyE') || keys.has('Space'), steer: right };
  const key = JSON.stringify(msg);
  if (key !== lastSent) { lastSent = key; send(msg); }
}

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  if (e.code === 'KeyM' && !e.repeat) { wakeAudio(); audio.toggleMute(); syncSettings(); return; }
  if (!state) return;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyE' || e.code === 'Space') send({ t: 'act', a: 'interact' });
  if (e.code === 'KeyQ') send({ t: 'act', a: 'swat' });
  sendInput();
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); sendInput(); });
window.addEventListener('blur', () => { keys.clear(); sendInput(); });

// mouse look: click to capture the pointer (or just drag), wheel to zoom
let dragging = false;
canvas.addEventListener('mousedown', (e) => {
  if (!state) return;
  wakeAudio();
  dragging = true;
  if (e.button === 0 && canvas.requestPointerLock && !document.pointerLockElement) {
    try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* not allowed: dragging still works */ }
  }
});
window.addEventListener('mouseup', () => { dragging = false; });
window.addEventListener('mousemove', (e) => {
  if (!state) return;
  if (document.pointerLockElement === canvas || dragging) world.orbit(e.movementX, e.movementY);
});
document.addEventListener('pointerlockchange', () => document.body.classList.toggle('locked', document.pointerLockElement === canvas));
canvas.addEventListener('wheel', (e) => { if (state) { e.preventDefault(); world.zoom(e.deltaY); } }, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('resize', () => world.resize());

// ---------------------------------------------------------------- frame loop

let last = performance.now();
let fpsShown = 0;
const maxFps = Number(params.get('maxfps')) || 0; // optional frame cap (?maxfps=30), also used by automated tests
function frame(now) {
  requestAnimationFrame(frame);
  if (maxFps && now - last < 1000 / maxFps) { if (state) sendInput(); return; }
  const raw = (now - last) / 1000, dt = Math.min(0.1, raw);
  world.frameTime = raw; // unclamped, for the fps read-out
  last = now;
  if (state) {
    sendInput(); // the camera may have turned while keys are held
    const info = world.update(state, myId, dt);
    hud.update(state, info, world, now);
    frameAudio(state, info, dt);
  } else {
    world.update(ATTRACT, null, dt);
    audio.ambience(0.22, 0.1);
  }
  world.render();
  if (now - fpsShown > 500) { fpsShown = now; $('fps').textContent = `${Math.round(world.fps)} fps`; }
}
expose();
requestAnimationFrame(frame);
