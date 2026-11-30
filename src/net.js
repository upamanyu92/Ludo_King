// Two-player link. The game talks to a Link, which talks to a transport:
//   BluetoothTransport - the Android app's native Bluetooth plugin
//   TabTransport       - two browser tabs on one device (for trying it out)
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
  emit(type, data) {
    const set = this.handlers.get(type);
    if (set) for (const fn of [...set]) fn(data);
  }
}

/** Bluetooth Classic serial link through the native Android plugin. */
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
    await sub('connected', (e) => this.emit('open', e.name || 'Friend'));
    await sub('message', (e) => {
      try {
        this.emit('message', JSON.parse(e.data));
      } catch {
        /* ignore a damaged line */
      }
    });
    await sub('disconnected', (e) => this.emit('close', e.reason || 'The connection was lost.'));
    await sub('deviceFound', (e) => this.emit('device', e));
    await sub('scanFinished', () => this.emit('scanDone'));
  }

  async host() {
    await this.plugin.host();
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

  send(obj) {
    this.plugin.send({ data: JSON.stringify(obj) }).catch(() => {});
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

/** Links two tabs of the same browser. Handy for trying the duel mode. */
export class TabTransport extends Emitter {
  constructor() {
    super();
    this.kind = 'tab';
    this.id = Math.random().toString(36).slice(2);
    this.peer = null;
    this.role = null;
    this.ch = null;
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
    if (m.sys === 'join' && this.role === 'host' && !this.peer) {
      this.peer = m.from;
      this.post({ sys: 'welcome', to: m.from });
      this.emit('open', 'Other tab');
    } else if (m.sys === 'welcome' && m.to === this.id && this.role === 'guest' && !this.peer) {
      this.peer = m.from;
      clearInterval(this.knock);
      this.emit('open', 'Other tab');
    } else if (m.to === this.id && m.from === this.peer) {
      if (m.sys === 'data') this.emit('message', m.d);
      else if (m.sys === 'bye') {
        this.peer = null;
        this.emit('close', 'The other tab left the game.');
      }
    }
  }

  post(m) {
    if (this.ch) this.ch.postMessage({ ...m, from: this.id });
  }

  async host() {
    this.role = 'host';
  }

  async devices() {
    return [];
  }

  async scan() {}

  async join() {
    this.role = 'guest';
    this.post({ sys: 'join' });
    this.knock = setInterval(() => this.post({ sys: 'join' }), 800);
  }

  send(obj) {
    if (this.peer) this.post({ sys: 'data', to: this.peer, d: obj });
  }

  async close() {
    clearInterval(this.knock);
    if (this.peer) this.post({ sys: 'bye', to: this.peer });
    this.peer = null;
    window.removeEventListener('pagehide', this.bye);
    if (this.ch) this.ch.close();
    this.ch = null;
  }
}

// Message types handled the moment they arrive; the rest are queued for the
// game loop to consume in order.
const IMMEDIATE = new Set(['hello', 'start', 'resync', 'state', 'bye']);
export const PROTOCOL = 1;

export class Link extends Emitter {
  constructor(transport, role, name) {
    super();
    this.transport = transport;
    this.role = role; // 'host' | 'guest'
    this.name = name;
    this.peerName = 'Friend';
    this.open = false;
    this.closed = false;
    this.queue = [];
    this.waiter = null;
    transport.on('open', (peer) => {
      this.open = true;
      this.peerName = peer;
      this.send('hello', { name: this.name, v: PROTOCOL });
      this.emit('open', peer);
    });
    transport.on('message', (m) => this.receive(m));
    transport.on('close', (reason) => this.shut(reason));
  }

  get isHost() {
    return this.role === 'host';
  }

  receive(m) {
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') {
      if (m.name) this.peerName = String(m.name).slice(0, 18);
      this.emit('hello', m);
      return;
    }
    if (m.t === 'bye') {
      this.shut('Your friend left the game.');
      return;
    }
    if (IMMEDIATE.has(m.t)) {
      this.emit(m.t, m);
      return;
    }
    if (this.waiter && this.waiter.types.includes(m.t)) {
      const w = this.waiter;
      this.waiter = null;
      w.resolve(m);
    } else {
      this.queue.push(m);
    }
  }

  send(t, data = {}) {
    if (!this.closed) this.transport.send({ t, ...data });
  }

  /** Wait for the next queued message of one of the given types. */
  expect(...types) {
    const i = this.queue.findIndex((m) => types.includes(m.t));
    if (i >= 0) return Promise.resolve(this.queue.splice(i, 1)[0]);
    if (this.closed) return Promise.reject(new Error('closed'));
    return new Promise((resolve, reject) => {
      this.waiter = { types, resolve, reject };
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
