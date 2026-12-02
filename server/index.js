// Ludo Realms relay. It does not know the rules; it only pairs players and
// forwards messages, keeping the game's star shape: guests talk to the host,
// the host talks to guests.
//
// Client -> server (JSON, field `op`):
//   host   {name}            open a private room            -> hosted {code}
//   join   {code, name}      enter a room                   -> joined {host} | error
//   quick  {name}            join the quick match queue     -> queued, then hosted/joined (auto:true)
//   lock   {}                host: the game began, no more joiners
//   data   {d, to?}          host: to one guest (or all if `to` left out); guest: to the host
//   ping   {}                                                -> pong
// Server -> client:
//   peer {id, name}  (host)   a guest arrived
//   gone {id}        (host)   a guest left
//   hostgone         (guest)  the host left, the room is closed
//   data {d, from}            a message from the other side
//   error {message, code}

import http from 'node:http';
import { WebSocketServer } from 'ws';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0, 1
const MAX_PLAYERS = 4;

export function createRelay({
  port = 0,
  quickWaitMs = 12000,
  idleMs = 30 * 60 * 1000,
  heartbeatMs = 25000,
  maxRooms = 2000,
  perIpLimit = 12,
  rateLimit = 60, // messages per second per socket
} = {}) {
  const rooms = new Map(); // code -> room
  const queue = []; // sockets waiting for a quick match
  let queueTimer = null;
  let nextId = 1;

  const server = http.createServer((req, res) => {
    if (req.url === '/healthz' || req.url === '/') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size, waiting: queue.length }));
    } else {
      res.writeHead(404).end();
    }
  });
  const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });
  const perIp = new Map();

  const send = (ws, obj) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(obj));
  };
  const fail = (ws, code, message) => send(ws, { op: 'error', code, message });
  const clean = (s, fallback) => String(s || fallback).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 18) || fallback;

  function newCode() {
    for (let tries = 0; tries < 50; tries++) {
      let c = '';
      for (let i = 0; i < 4; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
      if (!rooms.has(c)) return c;
    }
    return null;
  }

  function makeRoom(hostWs, name) {
    if (rooms.size >= maxRooms) return null;
    const code = newCode();
    if (!code) return null;
    const room = { code, host: hostWs, guests: new Map(), locked: false, touched: Date.now() };
    rooms.set(code, room);
    hostWs.room = room;
    hostWs.pid = 'host';
    hostWs.name = name;
    return room;
  }

  function addGuest(room, ws, name) {
    const id = 'p' + nextId++;
    ws.room = room;
    ws.pid = id;
    ws.name = name;
    room.guests.set(id, ws);
    room.touched = Date.now();
    send(ws, { op: 'joined', host: room.host.name, code: room.code });
    send(room.host, { op: 'peer', id, name });
    return id;
  }

  function leaveQueue(ws) {
    const i = queue.indexOf(ws);
    if (i >= 0) queue.splice(i, 1);
    if (!queue.length && queueTimer) {
      clearTimeout(queueTimer);
      queueTimer = null;
    }
  }

  function formMatch() {
    clearTimeout(queueTimer);
    queueTimer = null;
    const group = queue.splice(0, MAX_PLAYERS).filter((w) => w.readyState === 1);
    if (group.length >= 2) {
      const room = makeRoom(group[0], group[0].name);
      if (!room) {
        group.forEach((w) => fail(w, 'busy', 'The server is full. Try again in a minute.'));
      } else {
        room.locked = true;
        send(group[0], { op: 'hosted', code: room.code, auto: true });
        for (const w of group.slice(1)) addGuest(room, w, w.name);
      }
    } else {
      queue.unshift(...group); // alone: keep waiting
    }
    if (queue.length) armQueue();
  }

  function armQueue() {
    if (queueTimer) return;
    queueTimer = setTimeout(() => {
      queueTimer = null;
      if (queue.length >= 2) formMatch();
      else if (queue.length) armQueue();
    }, quickWaitMs);
  }

  function closeRoom(room, why) {
    rooms.delete(room.code);
    for (const g of room.guests.values()) {
      g.room = null;
      send(g, { op: 'hostgone', reason: why });
    }
    room.guests.clear();
    if (room.host) room.host.room = null;
  }

  function depart(ws) {
    leaveQueue(ws);
    const room = ws.room;
    if (!room) return;
    ws.room = null;
    if (room.host === ws) {
      closeRoom(room, 'The host left the game.');
    } else if (room.guests.delete(ws.pid)) {
      room.touched = Date.now();
      send(room.host, { op: 'gone', id: ws.pid });
      if (!room.locked && room.guests.size === 0 && room.host.readyState !== 1) rooms.delete(room.code);
    }
  }

  function handle(ws, m) {
    switch (m.op) {
      case 'ping':
        return send(ws, { op: 'pong' });
      case 'host': {
        if (ws.room) return fail(ws, 'busy', 'You are already in a room.');
        const room = makeRoom(ws, clean(m.name, 'Host'));
        if (!room) return fail(ws, 'busy', 'The server is full. Try again in a minute.');
        return send(ws, { op: 'hosted', code: room.code });
      }
      case 'join': {
        if (ws.room) return fail(ws, 'busy', 'You are already in a room.');
        const room = rooms.get(String(m.code || '').toUpperCase().trim());
        if (!room) return fail(ws, 'nocode', 'No game with that code. Check the letters and try again.');
        if (room.locked) return fail(ws, 'started', 'That game has already started.');
        if (room.guests.size >= MAX_PLAYERS - 1) return fail(ws, 'full', 'That game is full.');
        addGuest(room, ws, clean(m.name, 'Friend'));
        return;
      }
      case 'quick': {
        if (ws.room || queue.includes(ws)) return;
        ws.name = clean(m.name, 'Player');
        queue.push(ws);
        send(ws, { op: 'queued', waiting: queue.length });
        queue.forEach((w) => send(w, { op: 'queued', waiting: queue.length }));
        if (queue.length >= MAX_PLAYERS) formMatch();
        else armQueue();
        return;
      }
      case 'unqueue':
        return leaveQueue(ws);
      case 'lock':
        if (ws.room && ws.room.host === ws) ws.room.locked = true;
        return;
      case 'data': {
        const room = ws.room;
        if (!room || typeof m.d !== 'object' || m.d === null) return;
        room.touched = Date.now();
        if (room.host === ws) {
          if (m.to) {
            const g = room.guests.get(m.to);
            if (g) send(g, { op: 'data', d: m.d, from: 'host' });
          } else for (const g of room.guests.values()) send(g, { op: 'data', d: m.d, from: 'host' });
        } else {
          send(room.host, { op: 'data', d: m.d, from: ws.pid });
        }
        return;
      }
      default:
        return;
    }
  }

  wss.on('connection', (ws, req) => {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const n = (perIp.get(ip) || 0) + 1;
    if (n > perIpLimit) {
      ws.close(1013, 'Too many connections');
      return;
    }
    perIp.set(ip, n);
    ws.alive = true;
    ws.room = null;
    ws.name = 'Player';
    ws.tokens = rateLimit;
    ws.lastRefill = Date.now();
    ws.on('pong', () => (ws.alive = true));
    ws.on('message', (raw) => {
      ws.alive = true;
      const now = Date.now();
      ws.tokens = Math.min(rateLimit, ws.tokens + ((now - ws.lastRefill) / 1000) * rateLimit);
      ws.lastRefill = now;
      if (ws.tokens < 1) return;
      ws.tokens -= 1;
      let m;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (m && typeof m.op === 'string') handle(ws, m);
    });
    ws.on('close', () => {
      const left = (perIp.get(ip) || 1) - 1;
      if (left <= 0) perIp.delete(ip);
      else perIp.set(ip, left);
      depart(ws);
    });
    ws.on('error', () => {});
  });

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      ws.ping();
    }
    const now = Date.now();
    for (const room of [...rooms.values()]) if (now - room.touched > idleMs) closeRoom(room, 'The game timed out.');
  }, heartbeatMs);
  beat.unref?.();

  return {
    server,
    rooms,
    queue,
    listen: () => new Promise((resolve) => server.listen(port, () => resolve(server.address().port))),
    close: () => {
      clearInterval(beat);
      clearTimeout(queueTimer);
      for (const ws of wss.clients) ws.terminate();
      return new Promise((resolve) => wss.close(() => server.close(() => resolve())));
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const relay = createRelay({ port: Number(process.env.PORT) || 8080 });
  relay.listen().then((p) => console.log(`Ludo Realms relay listening on ${p}`));
}
