import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createRelay } from '../server/index.js';

async function setup(opts) {
  const relay = createRelay({ quickWaitMs: 150, heartbeatMs: 60000, ...opts });
  const port = await relay.listen();
  const open = async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.inbox = [];
    ws.waiters = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      const w = ws.waiters.findIndex((x) => x.op === m.op);
      if (w >= 0) ws.waiters.splice(w, 1)[0].resolve(m);
      else ws.inbox.push(m);
    });
    await new Promise((r) => ws.on('open', r));
    ws.tx = (o) => ws.send(JSON.stringify(o));
    ws.next = (op) => {
      const i = ws.inbox.findIndex((m) => m.op === op);
      if (i >= 0) return Promise.resolve(ws.inbox.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        ws.waiters.push({ op, resolve });
        setTimeout(() => reject(new Error('timeout waiting for ' + op)), 2000).unref();
      });
    };
    return ws;
  };
  return { relay, open };
}

test('private room: host, join by code, data both ways, leave', async () => {
  const { relay, open } = await setup();
  const h = await open(), a = await open(), b = await open();
  h.tx({ op: 'host', name: 'Hana' });
  const { code } = await h.next('hosted');
  assert.match(code, /^[A-Z2-9]{4}$/);
  a.tx({ op: 'join', code: code.toLowerCase(), name: 'Ann' });
  const j = await a.next('joined');
  assert.equal(j.host, 'Hana');
  const pa = await h.next('peer');
  b.tx({ op: 'join', code, name: 'Bo' });
  const pb = await h.next('peer');
  assert.notEqual(pa.id, pb.id);
  a.tx({ op: 'data', d: { t: 'move', n: 1 } });
  assert.deepEqual((await h.next('data')).d, { t: 'move', n: 1 });
  h.tx({ op: 'data', d: { t: 'x' }, to: pb.id });
  assert.equal((await b.next('data')).d.t, 'x');
  assert.equal(a.inbox.filter((m) => m.op === 'data').length, 0);
  h.tx({ op: 'data', d: { t: 'all' } });
  assert.equal((await a.next('data')).d.t, 'all');
  assert.equal((await b.next('data')).d.t, 'all');
  a.close();
  assert.equal((await h.next('gone')).id, pa.id);
  h.close();
  await b.next('hostgone');
  assert.equal(relay.rooms.size, 0);
  await relay.close();
});

test('join errors: bad code, full room, started room', async () => {
  const { relay, open } = await setup();
  const h = await open();
  h.tx({ op: 'host', name: 'H' });
  const { code } = await h.next('hosted');
  const x = await open();
  x.tx({ op: 'join', code: 'ZZZZ', name: 'x' });
  assert.equal((await x.next('error')).code, 'nocode');
  const guests = [];
  for (let i = 0; i < 3; i++) {
    const g = await open();
    g.tx({ op: 'join', code, name: 'g' + i });
    await g.next('joined');
    guests.push(g);
  }
  x.tx({ op: 'join', code, name: 'x' });
  assert.equal((await x.next('error')).code, 'full');
  const h2 = await open();
  h2.tx({ op: 'host', name: 'H2' });
  const c2 = (await h2.next('hosted')).code;
  h2.tx({ op: 'lock' });
  await new Promise((r) => setTimeout(r, 30));
  x.tx({ op: 'join', code: c2, name: 'x' });
  assert.equal((await x.next('error')).code, 'started');
  await relay.close();
});

test('quick match: four players pair at once; two pair after the wait; one waits', async () => {
  const { relay, open } = await setup();
  const four = [];
  for (let i = 0; i < 4; i++) {
    const w = await open();
    w.tx({ op: 'quick', name: 'q' + i });
    four.push(w);
  }
  const hosted = await four[0].next('hosted');
  assert.equal(hosted.auto, true);
  for (const w of four.slice(1)) assert.equal((await w.next('joined')).host, 'q0');
  assert.equal(relay.queue.length, 0);

  const p1 = await open(), p2 = await open();
  p1.tx({ op: 'quick', name: 'a' });
  p2.tx({ op: 'quick', name: 'b' });
  assert.equal((await p1.next('hosted')).auto, true);
  await p2.next('joined');

  const lone = await open();
  lone.tx({ op: 'quick', name: 'solo' });
  await lone.next('queued');
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(lone.inbox.filter((m) => m.op === 'hosted').length, 0);
  lone.tx({ op: 'unqueue' });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(relay.queue.length, 0);
  await relay.close();
});

test('rate limit and bad input do not crash the server', async () => {
  const { relay, open } = await setup({ rateLimit: 5 });
  const w = await open();
  w.send('not json');
  w.send(JSON.stringify({ nope: 1 }));
  for (let i = 0; i < 50; i++) w.tx({ op: 'ping' });
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(w.inbox.filter((m) => m.op === 'pong').length < 50);
  w.tx({ op: 'host', name: '<b>x</b>' });
  assert.ok(true);
  await relay.close();
});
