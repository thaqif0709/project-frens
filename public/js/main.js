// Client: lobby UI, networking and keyboard input. The server runs the game;
// we only send inputs and draw whatever state comes back.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const screens = ['menu', 'lobby', 'game', 'results'];
  const show = (name) => screens.forEach((s) => $(s).classList.toggle('hidden', s !== name));

  let ws = null;
  let myId = null;
  let lobby = null; // latest lobby message
  let state = null; // latest game snapshot
  let summary = null;

  // ------------------------------------------------------------ network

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
      show('menu');
      $('menuError').textContent = wasIn ? 'Lost connection to the ship.' : 'Could not reach the server.';
    };
  }

  function send(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  function onMessage(msg) {
    switch (msg.t) {
      case 'joined':
        myId = msg.id;
        history.replaceState(null, '', `?room=${msg.code}`);
        break;
      case 'lobby':
        lobby = msg;
        renderLobby();
        if (msg.state === 'lobby') { state = null; summary = null; show('lobby'); }
        else if (msg.state === 'playing' && !state) { window.Render.reset(); sendInput(true); }
        break;
      case 'state':
        if (!state) show('game');
        state = msg;
        break;
      case 'end':
        summary = msg.summary;
        state = null;
        renderResults();
        show('results');
        break;
      case 'error':
        $('menuError').textContent = msg.msg;
        if (ws) { ws.onclose = null; ws.close(); ws = null; }
        break;
    }
    window.__ship = { myId, lobby, state, summary }; // handy for debugging and automated tests
  }

  // ------------------------------------------------------------ menu / lobby / results

  const nameInput = $('name');
  nameInput.value = localStorage.getItem('shipName') || '';
  const roomParam = new URLSearchParams(location.search).get('room');
  if (roomParam) $('code').value = roomParam.toUpperCase().slice(0, 4);

  function myName() {
    const n = nameInput.value.trim() || 'Sailor';
    localStorage.setItem('shipName', n);
    return n;
  }

  $('create').onclick = () => connect({ t: 'create', name: myName() });
  $('join').onclick = () => {
    const code = $('code').value.trim().toUpperCase();
    if (code.length !== 4) { $('menuError').textContent = 'Ship codes are 4 letters.'; return; }
    connect({ t: 'join', code, name: myName() });
  };
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('join').click(); });
  $('start').onclick = () => send({ t: 'start' });
  $('again').onclick = () => send({ t: 'again' });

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

  // ------------------------------------------------------------ input

  const keys = new Set();
  const MOVE = {
    KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
    KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
  };
  let lastSent = '';

  function sendInput(force) {
    let mx = 0, my = 0;
    for (const code of keys) if (MOVE[code]) { mx += MOVE[code][0]; my += MOVE[code][1]; }
    const msg = { t: 'input', mx: Math.sign(mx), my: Math.sign(my), e: keys.has('KeyE') || keys.has('Space') };
    const key = JSON.stringify(msg);
    if (key !== lastSent || force) { lastSent = key; send(msg); }
  }

  window.addEventListener('keydown', (e) => {
    if (!state || e.target.tagName === 'INPUT') return;
    if (MOVE[e.code] || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyE' || e.code === 'Space') send({ t: 'act', a: 'interact' });
    if (e.code === 'KeyQ') send({ t: 'act', a: 'swat' });
    sendInput();
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); sendInput(); });
  window.addEventListener('blur', () => { keys.clear(); sendInput(); });

  // ------------------------------------------------------------ render loop

  const ctx = $('canvas').getContext('2d');
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (state) window.Render.draw(ctx, state, myId, dt, now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
