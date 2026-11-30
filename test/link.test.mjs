import test from 'node:test';
import assert from 'node:assert/strict';
import { Link, MAX_FRIENDS } from '../src/net.js';

// An in-memory star network: one host transport, several guest transports.
class T {
  constructor() {
    this.h = {};
  }
  on(type, fn) {
    (this.h[type] ||= []).push(fn);
  }
  emit(type, ...args) {
    for (const fn of this.h[type] || []) fn(...args);
  }
}

function network(guestNames) {
  const host = new T();
  const guests = guestNames.map(() => new T());
  const wire = new Map(); // peer id -> guest transport
  host.send = (obj, peer = null) => {
    for (const [id, g] of wire) if (!peer || id === peer) queueMicrotask(() => g.emit('message', JSON.parse(JSON.stringify(obj)), 'host'));
  };
  host.close = async () => {};
  guests.forEach((g, i) => {
    const id = 'p' + (i + 1);
    wire.set(id, g);
    g.send = (obj) => queueMicrotask(() => host.emit('message', JSON.parse(JSON.stringify(obj)), id));
    g.close = async () => {};
  });
  const hostLink = new Link(host, 'host', 'Hosty');
  const guestLinks = guests.map((g, i) => new Link(g, 'guest', guestNames[i]));
  return {
    hostLink, guestLinks, host, guests,
    join(i) {
      host.emit('open', { peer: 'p' + (i + 1), name: 'tab' + i });
      guests[i].emit('open', { peer: 'host', name: 'Host tab' });
    },
    leave(i) {
      host.emit('close', { peer: 'p' + (i + 1), reason: 'gone' });
    },
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('three friends can join one host and see each other in the roster', async () => {
  assert.equal(MAX_FRIENDS, 3);
  const n = network(['Ann', 'Bo', 'Cy']);
  [0, 1, 2].forEach((i) => n.join(i));
  await tick();
  assert.deepEqual(n.hostLink.names(), ['Hosty', 'Ann', 'Bo', 'Cy']);
  assert.deepEqual(n.guestLinks[2].names(), ['Hosty', 'Ann', 'Bo', 'Cy']);
  assert.equal(n.guestLinks[0].peerName, 'Hosty');
});

test('a friend\'s move reaches the host and the other friends, but is not echoed back', async () => {
  const n = network(['Ann', 'Bo', 'Cy']);
  [0, 1, 2].forEach((i) => n.join(i));
  await tick();
  n.guestLinks[0].send('move', { k: 2 });
  const atHost = await n.hostLink.expect('move', 'p1');
  assert.equal(atHost.k, 2);
  assert.equal((await n.guestLinks[1].expect('move')).k, 2);
  assert.equal((await n.guestLinks[2].expect('move')).k, 2);
  await tick();
  assert.equal(n.guestLinks[0].queue.length, 0, 'the sender must not get its own move back');
});

test('the host waits for a roll request from the right friend only', async () => {
  const n = network(['Ann', 'Bo']);
  [0, 1].forEach((i) => n.join(i));
  await tick();
  let got = null;
  const wait = n.hostLink.expect('rollReq', 'p2').then((m) => (got = m));
  n.guestLinks[0].send('rollReq');
  await tick();
  assert.equal(got, null, 'a request from another friend must not satisfy the wait');
  n.guestLinks[1].send('rollReq');
  await wait;
  assert.equal(got.from, 'p2');
  // the other friend's request is still queued for later
  assert.equal((await n.hostLink.expect('rollReq', 'p1')).from, 'p1');
});

test('host messages can go to one friend or to everyone', async () => {
  const n = network(['Ann', 'Bo', 'Cy']);
  [0, 1, 2].forEach((i) => n.join(i));
  await tick();
  n.hostLink.send('state', { s: 1 }, 'p2');
  n.hostLink.send('sum', { c: 7 });
  const sums = await Promise.all(n.guestLinks.map((g) => g.expect('sum')));
  assert.deepEqual(sums.map((m) => m.c), [7, 7, 7]);
  assert.equal(n.guestLinks[0].queue.length, 0);
});

test('when a friend leaves mid-wait the host is told which friend, and the others stay linked', async () => {
  const n = network(['Ann', 'Bo']);
  [0, 1].forEach((i) => n.join(i));
  await tick();
  const events = [];
  n.hostLink.on('peerlost', (e) => events.push(e));
  const wait = n.hostLink.expect('rollReq', 'p1');
  n.leave(0);
  await assert.rejects(wait, (err) => err.message === 'peerlost' && err.peer === 'p1');
  assert.deepEqual(events, [{ peer: 'p1', name: 'Ann' }]);
  assert.equal(n.hostLink.open, true);
  assert.deepEqual(n.hostLink.names(), ['Hosty', 'Bo']);
  await assert.rejects(n.hostLink.expect('move', 'p1'), (err) => err.message === 'peerlost');
  n.guestLinks[1].send('move', { k: 1 });
  assert.equal((await n.hostLink.expect('move', 'p2')).k, 1);
});

test('a guest link closes when the host says goodbye', async () => {
  const n = network(['Ann']);
  n.join(0);
  await tick();
  let reason = null;
  n.guestLinks[0].on('close', (r) => (reason = r));
  n.hostLink.send('bye');
  await tick();
  assert.ok(reason);
  assert.equal(n.guestLinks[0].closed, true);
});
