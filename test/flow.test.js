import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { ensureManager, hashPassword } from '../server/auth.js';
import { createApp, suggest } from '../server/app.js';

test('suggestion: earliest group that fits, without wasting seats', () => {
  const t = (id, capacity) => ({ id, capacity, status: 'free' });
  const g = (id, size) => ({ id, size });
  assert.deepEqual(suggest([t(1, 2)], [g(1, 6), g(2, 2)]), [{ tableId: 1, tokenId: 2 }]);
  assert.deepEqual(suggest([t(1, 8)], [g(1, 2), g(2, 8)]), [{ tableId: 1, tokenId: 2 }]);
  assert.deepEqual(suggest([t(1, 4), t(2, 4)], [g(1, 3)]), [{ tableId: 1, tokenId: 1 }]);
});

test('join, call, seat, and the rules around them', async () => {
  const db = await openDb();
  await ensureManager(db, { password: 'test-pass-123' });
  await db.query("INSERT INTO staff (username, password_hash, role) VALUES ('host', $1, 'host')", [hashPassword('host-pass-123')]);
  const server = createApp({ db, secret: 's', restaurant: 'X', limit: false }).listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (path, body, session, method = body ? 'POST' : 'GET') => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(session && { authorization: `Bearer ${session}` }) },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  try {
    assert.equal((await call('/staff/state')).status, 401);
    assert.equal((await call('/staff/state', null, 'forged.value')).status, 401);
    assert.equal((await call('/login', { username: 'manager', password: 'no' })).status, 401);
    const boss = (await call('/login', { username: 'manager', password: 'test-pass-123' })).body.session;
    const host = (await call('/login', { username: 'host', password: 'host-pass-123' })).body.session;

    // The manual flow first
    assert.equal((await call('/staff/auto-call', { on: false }, host)).status, 200);
    assert.equal((await call('/queue', { name: 'A', phone: '123', size: 2 })).status, 400);
    const a = (await call('/queue', { name: 'Priya', phone: '9876543210', size: 2, consent: true })).body.publicToken;
    const b = (await call('/queue', { name: 'Ravi', phone: '9876543211', size: 2 })).body.publicToken;
    assert.equal((await call(`/queue/${b}`)).body.ahead, 1);

    const tv = JSON.stringify((await call('/display')).body);
    assert.ok(!tv.includes('Priya') && !tv.includes('98765'), 'TV must not leak personal data');

    const state = (await call('/staff/state', null, host)).body;
    const table = state.tables.find((t) => t.capacity === 2);
    const [first, second] = state.queue;
    const results = await Promise.all([
      call(`/staff/queue/${first.id}/call`, { tableId: table.id }, host),
      call(`/staff/queue/${second.id}/call`, { tableId: table.id }, boss),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409], 'one table, one group');
    const winner = results[0].status === 200 ? first : second;
    assert.equal((await call(`/staff/tables/${table.id}/status`, { status: 'free' }, host)).status, 409);
    assert.equal((await call(`/staff/queue/${winner.id}/seat`, {}, host)).status, 200);
    assert.equal((await call(`/staff/queue/${winner.id}/seat`, {}, host)).status, 409);
    assert.equal((await call(`/staff/tables/${table.id}/status`, { status: 'free' }, host)).status, 200);

    assert.equal((await call(`/queue/${winner === first ? b : a}/cancel`, {})).status, 200);
    assert.equal((await call('/staff/tables', { label: 'T9', capacity: 4 }, host)).status, 403);
    assert.equal((await call('/staff/tables', { label: 'T9', capacity: 4 }, boss)).status, 200);
    assert.equal((await call('/webhooks/whatsapp', { entry: [] })).status, 403);

    // Seat now: one step from waiting, same checks as a call
    const join = async (size) => (await call('/queue', { name: 'N', phone: '9876543212', size })).body.publicToken;
    const c = await join(4);
    const look = async () => (await call('/staff/state', null, host)).body;
    let s = await look();
    const g = s.queue.at(-1);
    const small = s.tables.find((t) => t.capacity === 2 && t.status === 'free');
    const big = s.tables.find((t) => t.capacity === 4 && t.status === 'free');
    assert.equal((await call(`/staff/queue/${g.id}/seat-now`, { tableId: small.id }, host)).status, 400);
    assert.equal((await call(`/staff/queue/${g.id}/seat-now`, { tableId: big.id })).status, 401);
    assert.equal((await call(`/staff/queue/${g.id}/seat-now`, { tableId: big.id }, host)).status, 200);
    assert.equal((await call(`/staff/queue/${g.id}/seat-now`, { tableId: big.id }, host)).status, 409);
    assert.equal((await call(`/queue/${c}`)).body.status, 'seated');
    s = await look();
    assert.equal(s.tables.find((t) => t.id === big.id).status, 'occupied');

    // On my way: only once called
    const e = await join(2);
    assert.equal((await call(`/queue/${e}/on-way`, {})).status, 409);
    const w = (await look()).queue.at(-1);
    await call(`/staff/queue/${w.id}/call`, { tableId: small.id }, host);
    assert.equal((await call(`/queue/${e}/on-way`, {})).status, 200);
    assert.equal((await call(`/queue/${e}`)).body.on_way, true);
    assert.equal((await look()).queue.find((q) => q.id === w.id).on_way, true);

    // Auto-call
    for (const q of (await look()).queue) await call(`/staff/queue/${q.id}/cancel`, {}, host);
    for (const tb of (await look()).tables) await call(`/staff/tables/${tb.id}/status`, { status: 'occupied' }, host);
    assert.equal((await call('/staff/auto-call', { on: 'yes' }, host)).status, 400);
    await call('/staff/auto-call', { on: true }, host);
    await join(2);
    await join(2);
    const [one, two] = (await look()).queue;
    const status = async (q) => (await look()).queue.find((x) => x.id === q.id).status;
    const tableStatus = async () => (await look()).tables.find((x) => x.id === small.id).status;
    assert.equal(await status(one), 'waiting');
    await call(`/staff/tables/${small.id}/status`, { status: 'free' }, host);
    assert.equal(await status(one), 'called', 'freeing a table calls the first group');
    assert.equal((await call(`/staff/queue/${one.id}/skip`, {})).status, 401);
    assert.equal((await call(`/staff/queue/${one.id}/skip`, {}, host)).status, 200);
    assert.equal(await status(one), 'waiting');
    assert.equal(await status(two), 'called', 'skip calls the next group, not the same one');
    assert.equal((await call(`/staff/queue/${two.id}/undo`, {}, host)).status, 200);
    assert.equal(await status(two), 'waiting');
    assert.equal(await tableStatus(), 'occupied', 'undo does not call anyone to that table');
    assert.equal((await call(`/staff/queue/${two.id}/undo`, {}, host)).status, 409);
  } finally {
    server.close();
    await db.close();
  }
});
