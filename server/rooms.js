'use strict';
// Lobby + room management. Each room owns one Game while a voyage is running.

const S = require('../shared/constants');
const Game = require('./game');

const COLORS = ['#ff6b6b', '#4dabf7', '#ffd43b', '#b197fc'];
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O: easier to read out on a call
const DT = 1 / S.TICK_RATE;
// GAME_SPEED=4 npm start fast-forwards the simulation (handy for testing the end screen).
const SPEED = Math.max(0.1, Number(process.env.GAME_SPEED) || 1);

const rooms = new Map();
let nextPlayerId = 1;

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function cleanName(name) {
  const n = String(name || '').replace(/[^\w \-'.!?]/g, '').trim().slice(0, 12);
  return n || 'Sailor';
}

function newCode() {
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) code += LETTERS[Math.floor(Math.random() * LETTERS.length)];
    if (!rooms.has(code)) return code;
  }
}

class Room {
  constructor(code) {
    this.code = code;
    this.players = new Map(); // id -> {id, name, color, ws}
    this.hostId = null;
    this.state = 'lobby'; // lobby | playing | results
    this.game = null;
    this.timer = null;
    this.summary = null;
  }

  broadcast(msg) {
    const data = JSON.stringify(msg);
    for (const p of this.players.values()) if (p.ws.readyState === 1) p.ws.send(data);
  }

  lobbyMsg() {
    return {
      t: 'lobby', code: this.code, hostId: this.hostId, state: this.state,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color })),
    };
  }

  add(ws, name) {
    const used = new Set([...this.players.values()].map((p) => p.color));
    const player = { id: nextPlayerId++, name: cleanName(name), color: COLORS.find((c) => !used.has(c)) || COLORS[0], ws };
    this.players.set(player.id, player);
    if (this.hostId === null) this.hostId = player.id;
    send(ws, { t: 'joined', id: player.id, code: this.code });
    this.broadcast(this.lobbyMsg());
    return player;
  }

  remove(id) {
    if (!this.players.delete(id)) return;
    if (this.game) this.game.removePlayer(id);
    if (this.players.size === 0) {
      this.stop();
      rooms.delete(this.code);
      return;
    }
    if (this.hostId === id) this.hostId = this.players.keys().next().value;
    this.broadcast(this.lobbyMsg());
  }

  start(byId) {
    if (byId !== this.hostId || this.state === 'playing') return;
    this.game = new Game([...this.players.values()]);
    this.state = 'playing';
    this.summary = null;
    this.broadcast(this.lobbyMsg());
    this.timer = setInterval(() => this.tick(), 1000 / S.TICK_RATE);
  }

  tick() {
    this.game.tick(DT * SPEED);
    if (this.game.phase === 'ended') {
      this.summary = this.game.summary();
      this.stop();
      this.state = 'results';
      this.broadcast(this.lobbyMsg());
      this.broadcast({ t: 'end', summary: this.summary });
      return;
    }
    this.broadcast(this.game.snapshot());
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.game = null;
  }

  backToLobby(byId) {
    if (byId !== this.hostId || this.state !== 'results') return;
    this.state = 'lobby';
    this.broadcast(this.lobbyMsg());
  }
}

// One of these per websocket connection.
function handleConnection(ws) {
  let room = null;
  let me = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;

    if (!room) {
      if (msg.t === 'create') {
        room = new Room(newCode());
        rooms.set(room.code, room);
        me = room.add(ws, msg.name);
      } else if (msg.t === 'join') {
        const code = String(msg.code || '').toUpperCase().trim();
        const target = rooms.get(code);
        if (!target) return send(ws, { t: 'error', msg: `No ship found with code "${code}".` });
        if (target.state === 'playing') return send(ws, { t: 'error', msg: 'That ship has already set sail. Wait for the next voyage!' });
        if (target.players.size >= S.MAX_PLAYERS) return send(ws, { t: 'error', msg: 'That ship is full (4 crew max).' });
        room = target;
        me = room.add(ws, msg.name);
        if (room.state === 'results' && room.summary) send(ws, { t: 'end', summary: room.summary });
      }
      return;
    }

    switch (msg.t) {
      case 'start': room.start(me.id); break;
      case 'again': room.backToLobby(me.id); break;
      case 'input': if (room.game) room.game.setInput(me.id, msg); break;
      case 'act': if (room.game) room.game.action(me.id, msg.a); break;
    }
  });

  ws.on('close', () => {
    if (room && me) room.remove(me.id);
    room = null;
    me = null;
  });
  ws.on('error', () => {});
}

module.exports = { handleConnection, rooms };
