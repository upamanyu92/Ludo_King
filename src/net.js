// Up to four players. One phone hosts and up to three friends join it, so the
// link is a star: guests talk to the host and the host talks to everyone.
// The game talks to a Link, which talks to a transport:
//   BluetoothTransport - the Android app's native Bluetooth plugin
//   TabTransport       - browser tabs on one device (for trying it out)
//   OnlineTransport    - a WebSocket to the relay in server/ (rooms by code, quick match)
// Messages are small JSON objects with a type field `t`.

import { Capacitor, registerPlugin } from '@capacitor/core';

export function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

class Emitter {
  constructor() {
    this.handlers = new Map();
  }
  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type).delete(fn);
  }
  emit(type, ...args) {
    const set = this.handlers.get(type);
    if (set) for (const fn of [...set]) fn(...args);
  }
}

export const MAX_FRIENDS = 3;

/* global __RELAY__ */
/** Address of the relay: the Settings override, ?server= in the page address, or the built-in one. */
export function relayUrl(override) {
  let url = override || '';
  try {
    url = url || new URLSearchParams(window.location.search).get('server') || '';
  } catch {
    /* no window */
  }
  if (!url) url = typeof __RELAY__ !== 'undefined' ? __RELAY__ : '';
  return url;
}

/** Bluetooth Classic serial links through the native Android plugin. */
export class BluetoothTransport extends Emitter {
  constructor() {
    super();
    this.plugin = registerPlugin('BluetoothLink');
    this.subs = [];
    this.kind = 'bluetooth';
  }

  async init() {
    const res = await this.plugin.ensureReady();
    if (!res.ready) throw new Error(res.reason || 'Bluetooth is not available on this device.');
    const sub = async (name, fn) => this.subs.push(await this.plugin.addListener(name, fn));
    await sub('connected', (e) => this.emit('open', { peer: e.peer || 'host', name: e.name || 'Friend' }));
    await sub('message', (e) => {
      try {
        this.emit('message', JSON.parse(e.data), e.peer || 'host');
      } catch {
        /* ignore a damaged line */
      }
    });
    await sub('disconnected', (e) => this.emit('close', { peer: e.peer || 'host', reason: e.reason || 'The connection was lost.' }));
    await sub('deviceFound', (e) => this.emit('device', e));
    await sub('scanFinished', () => this.emit('scanDone'));
  }

  async host() {
    await this.plugin.host({ max: MAX_FRIENDS });
  }

  /** Stop letting new friends in (the game has started). */
  async stopHosting() {
    try {
      await this.plugin.stopHosting();
    } catch {
      /* ignore */
    }
  }

  async devices() {
    const res = await this.plugin.listDevices();
    return res.devices || [];
  }

  async scan() {
    await this.plugin.startScan();
  }

  async join(address) {
    await this.plugin.connect({ address });
  }

  /** Send to one friend, or to every friend when `peer` is left out. */
  send(obj, peer = null) {
    const args = { data: JSON.stringify(obj) };
    if (peer) args.peer = peer;
    this.plugin.send(args).catch(() => {});
  }

  async close() {
    for (const s of this.subs.splice(0)) {
      try {
        await s.remove();
      } catch {
        /* ignore */
      }
    }
    try {
      await this.plugin.disconnect();
    } catch {
      /* ignore */
    }
  }
}

/** Links tabs of the same browser. Handy for trying the group modes. */
export class TabTransport extends Emitter {
  constructor() {
    super();
    this.kind = 'tab';
    this.id = Math.random().toString(36).slice(2);
    this.peers = new Set(); // host: its guests; guest: the host
    this.role = null;
    this.ch = null;
    this.accepting = false;
  }

  async init() {
    if (typeof BroadcastChannel === 'undefined') throw new Error('This browser cannot link two tabs.');
    this.ch = new BroadcastChannel('ludo-realms-link');
    this.ch.onmessage = (ev) => this.receive(ev.data);
    this.bye = () => this.close();
    window.addEventListener('pagehide', this.bye);
  }

  receive(m) {
    if (!m || m.from === this.id) return;
    if (m.sys === 'join') {
      if (this.role === 'host' && this.accepting && !this.peers.has(m.from) && this.peers.size < MAX_FRIENDS) {
        this.peers.add(m.from);
        this.post({ sys: 'welcome', to: m.from });
        this.emit('open', { peer: m.from, name: m.name || 'Other tab' });
      }
    } else if (m.sys === 'welcome' && m.to === this.id && this.role === 'guest' && !this.peers.size) {
      this.peers.add(m.from);
      clearInterval(this.knock);
      this.emit('open', { peer: 'host', name: 'Host tab' });
    } else if (m.to === this.id && this.peers.has(m.from)) {
      const peer = this.role === 'host' ? m.from : 'host';
      if (m.sys === 'data') this.emit('message', m.d, peer);
      else if (m.sys === 'bye') {
        this.peers.delete(m.from);
        this.emit('close', { peer, reason: this.role === 'host' ? 'A friend left the game.' : 'The host tab left the game.' });
      }
    }
  }

  post(m) {
    if (this.ch) this.ch.postMessage({ ...m, from: this.id });
  }

  async host() {
    this.role = 'host';
    this.accepting = true;
  }

  async stopHosting() {
    this.accepting = false;
  }

  async devices() {
    return [];
  }

  async scan() {}

  async join() {
    this.role = 'guest';
    const knock = () => this.post({ sys: 'join', name: 'Tab ' + this.id.slice(0, 2) });
    knock();
    this.knock = setInterval(knock, 800);
  }

  send(obj, peer = null) {
    if (this.role === 'host') {
      for (const id of this.peers) if (!peer || id === peer) this.post({ sys: 'data', to: id, d: obj });
    } else {
      for (const id of this.peers) this.post({ sys: 'data', to: id, d: obj });
    }
  }

  async close() {
    clearInterval(this.knock);
    for (const id of this.peers) this.post({ sys: 'bye', to: id });
    this.peers.clear();
    window.removeEventListener('pagehide', this.bye);
    if (this.ch) this.ch.close();
    this.ch = null;
  }
}

/** Plays over the internet through the relay server in server/. */
export class OnlineTransport extends Emitter {
  constructor(url) {
    super();
    this.kind = 'online';
    this.url = url;
    this.ws = null;
    this.role = null;
    this.peers = new Set();
    this.dead = false;
  }

  init() {
    return new Promise((resolve, reject) => {
      let settled = false;
      let ws;
      try {
        ws = new WebSocket(this.url);
      } catch {
        reject(new Error('The game server address is not valid.'));
        return;
      }
      this.ws = ws;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          ws.close();
        } catch {
          /* ignore */
        }
        reject(new Error('Could not reach the game server. It may be waking up; try again in a few seconds.'));
      }, 20000);
      ws.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.beat = setInterval(() => this.tx({ op: 'ping' }), 20000);
        resolve();
      };
      ws.onmessage = (ev) => {
        let m;
        try {
          m = JSON.parse(ev.data);
        } catch {
          return;
        }
        this.onServer(m);
      };
      ws.onerror = () => {};
      ws.onclose = () => {
        clearInterval(this.beat);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('Could not reach the game server. Check your internet connection.'));
          return;
        }
        if (this.dead) return;
        this.dead = true;
        const reason = 'The connection to the game server was lost.';
        if (this.role === 'host') for (const id of [...this.peers]) this.emit('close', { peer: id, reason });
        else if (this.role === 'guest') this.emit('close', { peer: 'host', reason });
        this.emit('offline', reason);
        this.peers.clear();
      };
    });
  }

  tx(o) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o));
  }

  onServer(m) {
    switch (m.op) {
      case 'hosted':
        this.role = 'host';
        this.emit('hosted', { code: m.code, auto: !!m.auto });
        break;
      case 'joined':
        this.role = 'guest';
        this.peers.add('host');
        this.emit('open', { peer: 'host', name: m.host || 'Host' });
        break;
      case 'queued':
        this.emit('queued', { waiting: m.waiting || 1 });
        break;
      case 'peer':
        this.peers.add(m.id);
        this.emit('open', { peer: m.id, name: m.name || 'Friend' });
        break;
      case 'gone':
        if (this.peers.delete(m.id)) this.emit('close', { peer: m.id, reason: 'A friend left the game.' });
        break;
      case 'hostgone':
        if (this.peers.delete('host')) this.emit('close', { peer: 'host', reason: m.reason || 'The host left the game.' });
        break;
      case 'data':
        if (m.d && typeof m.d === 'object') this.emit('message', m.d, m.from === 'host' ? 'host' : m.from);
        break;
      case 'error':
        this.emit('fault', { code: m.code, message: m.message || 'The game server refused that.' });
        break;
      default:
    }
  }

  async host(name) {
    this.role = 'host';
    this.tx({ op: 'host', name });
  }

  /** Host: the game started, close the room to newcomers. */
  async stopHosting() {
    this.tx({ op: 'lock' });
  }

  async join(code, name) {
    this.role = 'guest';
    this.tx({ op: 'join', code, name });
  }

  async quick(name) {
    this.tx({ op: 'quick', name });
  }

  async devices() {
    return [];
  }

  async scan() {}

  send(obj, peer = null) {
    if (this.role === 'host') this.tx(peer ? { op: 'data', d: obj, to: peer } : { op: 'data', d: obj });
    else this.tx({ op: 'data', d: obj });
  }

  async close() {
    this.dead = true;
    clearInterval(this.beat);
    this.peers.clear();
    try {
      if (this.ws) this.ws.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
  }
}

// Message types handled the moment they arrive; the rest are queued for the
// game loop to consume in order.
const IMMEDIATE = new Set(['hello', 'start', 'resync', 'state', 'bye', 'roster', 'drop']);
// A friend's move is passed on by the host so every phone sees it.
const RELAY = new Set(['move']);
export const PROTOCOL = 2;

const lost = (peer, name) => Object.assign(new Error('peerlost'), { peer, name });

export class Link extends Emitter {
  constructor(transport, role, name) {
    super();
    this.transport = transport;
    this.role = role; // 'host' | 'guest'
    this.name = name;
    this.peerName = role === 'host' ? 'Friend' : 'Host'; // guest: the host's name
    this.peers = new Map(); // host only: id -> { id, name }
    this.roster = []; // guest only: everyone's names, host first
    this.open = false;
    this.closed = false;
    this.queue = [];
    this.waiter = null;
    transport.on('open', ({ peer, name: who }) => {
      if (this.closed) return;
      if (this.isHost) this.peers.set(peer, { id: peer, name: String(who || 'Friend').slice(0, 18) });
      else this.peerName = who || 'Host';
      this.open = true;
      this.transport.send({ t: 'hello', name: this.name, v: PROTOCOL }, this.isHost ? peer : null);
      this.emit('open', who);
      this.shareRoster();
    });
    transport.on('message', (m, peer) => this.receive(m, peer));
    transport.on('close', ({ peer, reason }) => {
      if (this.isHost) this.peerGone(peer);
      else this.shut(reason);
    });
  }

  get isHost() {
    return this.role === 'host';
  }

  /** Host only: the friends who have joined, in the order they came. */
  peerList() {
    return [...this.peers.values()];
  }

  /** Names of everyone in the lobby, host first. */
  names() {
    return this.isHost ? [this.name, ...this.peerList().map((p) => p.name)] : this.roster;
  }

  shareRoster() {
    if (this.isHost && this.peers.size) this.send('roster', { names: this.names() });
    this.emit('roster', { names: this.names() });
  }

  receive(m, peer) {
    if (!m || typeof m.t !== 'string') return;
    if (this.isHost) {
      if (!this.peers.has(peer)) return;
      m.from = peer;
    }
    if (m.t === 'hello') {
      const who = m.name ? String(m.name).slice(0, 18) : null;
      if (who) {
        if (this.isHost) this.peers.get(peer).name = who;
        else this.peerName = who;
      }
      this.emit('hello', m);
      this.shareRoster();
      return;
    }
    if (m.t === 'bye') {
      if (this.isHost) this.peerGone(peer);
      else this.shut('The host left the game.');
      return;
    }
    if (m.t === 'roster') {
      this.roster = Array.isArray(m.names) ? m.names.map((n) => String(n).slice(0, 18)) : [];
      this.emit('roster', m);
      return;
    }
    if (this.isHost && RELAY.has(m.t)) {
      const { from, ...rest } = m;
      for (const id of this.peers.keys()) if (id !== from) this.transport.send(rest, id);
    }
    if (IMMEDIATE.has(m.t)) {
      this.emit(m.t, m);
      return;
    }
    const w = this.waiter;
    if (w && w.type === m.t && (!w.from || w.from === m.from)) {
      this.waiter = null;
      w.resolve(m);
    } else {
      this.queue.push(m);
    }
  }

  /** Host only: a friend left or dropped. The game goes on without them. */
  peerGone(id) {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    this.open = this.peers.size > 0;
    const w = this.waiter;
    if (w && w.from === id) {
      this.waiter = null;
      w.reject(lost(id, p.name));
    }
    this.queue = this.queue.filter((m) => m.from !== id);
    this.emit('peerlost', { peer: id, name: p.name });
    this.shareRoster();
  }

  /** Send to everyone (host) or to the host (guest); a host may name one friend. */
  send(t, data = {}, to = null) {
    if (this.closed) return;
    this.transport.send({ t, ...data }, this.isHost ? to : null);
  }

  /** Wait for the next queued message of this type, from one friend if `from` is given. */
  expect(type, from = null) {
    const i = this.queue.findIndex((m) => m.t === type && (!from || m.from === from));
    if (i >= 0) return Promise.resolve(this.queue.splice(i, 1)[0]);
    if (this.closed) return Promise.reject(new Error('closed'));
    if (from && this.isHost && !this.peers.has(from)) return Promise.reject(lost(from, ''));
    return new Promise((resolve, reject) => {
      this.waiter = { type, from, resolve, reject };
    });
  }

  /** Drop anything left over from a previous game. */
  reset() {
    this.queue.length = 0;
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.reject(new Error('reset'));
    }
  }

  shut(reason) {
    if (this.closed) return;
    this.closed = true;
    this.open = false;
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.reject(new Error('closed'));
    }
    this.emit('close', reason || 'The connection was lost.');
  }

  async close() {
    if (!this.closed) {
      this.send('bye');
      this.closed = true;
      if (this.waiter) {
        const w = this.waiter;
        this.waiter = null;
        w.reject(new Error('closed'));
      }
    }
    await this.transport.close();
  }
}
