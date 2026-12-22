import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { checkPassword, makeSession, readSession } from './auth.js';

const MAX_SPARE_SEATS = 2;
export const NO_SHOW_MINUTES = 10;

export const tokenNo = (id) => `R${100 + id}`;

class Fail extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Smallest tables first; each gets the earliest waiting group that fits without wasting too many seats.
export function suggest(tables, waiting) {
  const taken = new Set();
  return [...tables]
    .filter((t) => t.status === 'free')
    .sort((a, b) => a.capacity - b.capacity || a.id - b.id)
    .flatMap((t) => {
      const g = waiting.find((w) => !taken.has(w.id) && !w.skipped?.includes(t.id) && w.size <= t.capacity && t.capacity - w.size <= MAX_SPARE_SEATS);
      if (!g) return [];
      taken.add(g.id);
      return [{ tableId: t.id, tokenId: g.id }];
    });
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, min, max, what) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Fail(400, `${what} must be between ${min} and ${max}.`);
  return n;
};

function phoneNumber(v, required) {
  const digits = text(v, 20).replace(/\D/g, '');
  if (!digits && !required) return null;
  if (digits.length < 10 || digits.length > 15) throw new Fail(400, 'Enter a valid mobile number.');
  return digits.length === 10 ? `91${digits}` : digits; // 10 digits = Indian number
}

export function createApp({ db, secret, restaurant, waVerifyToken, waAppSecret, onChange = () => {}, limit = true }) {
  const app = express();
  app.use(express.json({ limit: '20kb', verify: (req, _res, buf) => (req.raw = buf) }));

  const limiter = (max) =>
    limit ? rateLimit({ windowMs: 60_000, limit: max, message: { error: 'Too many tries. Wait a minute.' } }) : (_q, _s, next) => next();

  const audit = (c, req, action, entity) =>
    c.query('INSERT INTO audit (staff_id, action, entity) VALUES ($1, $2, $3)', [req.staff.id, action, entity]);

  async function addGroup(c, body, required) {
    const name = text(body.name, 60);
    if (!name) throw new Fail(400, 'Enter a name.');
    const size = int(body.size, 1, 20, 'Group size');
    const phone = phoneNumber(body.phone, required);
    const consent = Boolean(body.consent && phone);
    const { rows } = await c.query(
      'INSERT INTO tokens (public_token, name, phone, size, consent) VALUES ($1, $2, $3, $4, $5) RETURNING id, public_token',
      [randomBytes(16).toString('base64url'), name, phone, size, consent],
    );
    if (consent) await c.query("INSERT INTO messages (token_id, template) VALUES ($1, 'joined')", [rows[0].id]);
    return rows[0];
  }

  // Locks the token row, checks its status, and frees its table when a call ends.
  async function endToken(c, id, from, to) {
    const { rows } = await c.query('SELECT status, table_id FROM tokens WHERE id = $1 FOR UPDATE', [id]);
    const t = rows[0];
    if (!t || !from.includes(t.status)) throw new Fail(409, 'This group has already changed. The screen is refreshing.');
    await c.query('UPDATE tokens SET status = $2 WHERE id = $1', [id, to]);
    if (t.status === 'called') {
      await c.query("UPDATE tables SET status = $2, party = CASE WHEN $2 = 'free' THEN NULL ELSE party END WHERE id = $1", [t.table_id, to === 'seated' ? 'occupied' : 'free']);
    }
    await c.query("UPDATE messages SET status = 'skipped' WHERE token_id = $1 AND status = 'pending' AND $2 <> 'seated'", [id, to]);
  }

  async function call(c, tokenId, tableId, group) {
    await c.query("UPDATE tokens SET status = 'called', table_id = $2, called_at = now() WHERE id = $1", [tokenId, tableId]);
    await c.query("UPDATE tables SET status = 'called', party = $2 WHERE id = $1", [tableId, group.size]);
    if (group.consent) await c.query("INSERT INTO messages (token_id, template) VALUES ($1, 'ready')", [tokenId]);
  }

  // Calls the best waiting group to every free table. The settings row lock keeps two runs from racing.
  async function autoCall(c) {
    if (!(await c.query('SELECT auto_call FROM settings WHERE id = 1 FOR UPDATE')).rows[0].auto_call) return;
    const tables = (await c.query("SELECT * FROM tables WHERE status = 'free' ORDER BY id FOR UPDATE")).rows;
    const waiting = (await c.query("SELECT * FROM tokens WHERE status = 'waiting' ORDER BY id FOR UPDATE")).rows;
    for (const s of suggest(tables, waiting)) await call(c, s.tokenId, s.tableId, waiting.find((w) => w.id === s.tokenId));
  }

  // The change is already saved, so a failed auto-call must not fail the request.
  async function changed() {
    await db.tx(autoCall).catch((e) => console.error('Auto-call:', e.message));
    onChange();
  }

  const findToken = async (publicToken) => {
    const { rows } = await db.query(
      `SELECT k.id, k.name, k.size, k.status, k.on_way, k.created_at, t.label AS table_label,
         (SELECT count(*)::int FROM tokens a WHERE a.status = 'waiting' AND a.id < k.id) AS ahead
       FROM tokens k LEFT JOIN tables t ON t.id = k.table_id WHERE k.public_token = $1`,
      [publicToken],
    );
    if (!rows[0]) throw new Fail(404, 'We could not find this token.');
    return rows[0];
  };

  // ---- public ----
  app.get('/api/info', (_req, res) => res.json({ restaurant }));

  app.post('/api/queue', limiter(10), async (req, res) => {
    const row = await db.tx((c) => addGroup(c, req.body ?? {}, true));
    await changed();
    res.status(201).json({ publicToken: row.public_token });
  });

  app.get('/api/queue/:publicToken', async (req, res) => {
    const { id, ...t } = await findToken(req.params.publicToken);
    res.json({ ...t, token: tokenNo(id) });
  });

  app.post('/api/queue/:publicToken/cancel', limiter(10), async (req, res) => {
    const { id } = await findToken(req.params.publicToken);
    await db.tx((c) => endToken(c, id, ['waiting', 'called'], 'cancelled'));
    await changed();
    res.json({ ok: true });
  });

  app.post('/api/queue/:publicToken/on-way', limiter(10), async (req, res) => {
    const { id } = await findToken(req.params.publicToken);
    const { rows } = await db.query("UPDATE tokens SET on_way = true WHERE id = $1 AND status = 'called' RETURNING id", [id]);
    if (!rows.length) throw new Fail(409, 'Your table has not been called.');
    onChange();
    res.json({ ok: true });
  });

  // TV screen: token, size and table only.
  app.get('/api/display', async (_req, res) => {
    const { rows } = await db.query(
      `SELECT k.id, k.size, k.status, t.label AS table_label FROM tokens k LEFT JOIN tables t ON t.id = k.table_id
       WHERE k.status IN ('waiting','called') ORDER BY k.id`,
    );
    res.json(rows.map(({ id, ...r }) => ({ ...r, token: tokenNo(id) })));
  });

  app.post('/api/login', limiter(10), async (req, res) => {
    const { rows } = await db.query('SELECT * FROM staff WHERE username = $1', [text(req.body?.username, 60)]);
    const user = rows[0];
    if (!user || !checkPassword(String(req.body?.password ?? ''), user.password_hash)) {
      throw new Fail(401, 'Wrong username or password.');
    }
    res.json({ session: makeSession(user, secret), role: user.role });
  });

  // ---- WhatsApp delivery status ----
  app.get('/api/webhooks/whatsapp', (req, res) => {
    if (!waVerifyToken || req.query['hub.verify_token'] !== waVerifyToken) return res.sendStatus(403);
    res.type('text').send(String(req.query['hub.challenge'] ?? ''));
  });

  app.post('/api/webhooks/whatsapp', async (req, res) => {
    const given = Buffer.from(req.get('x-hub-signature-256') ?? '');
    const want = Buffer.from(`sha256=${createHmac('sha256', waAppSecret ?? '').update(req.raw ?? '').digest('hex')}`);
    if (!waAppSecret || given.length !== want.length || !timingSafeEqual(given, want)) return res.sendStatus(403);
    for (const entry of req.body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const s of change.value?.statuses ?? []) {
          await db.query('UPDATE messages SET status = $2 WHERE wa_id = $1', [s.id, text(s.status, 20)]);
        }
      }
    }
    res.sendStatus(200);
  });

  // ---- staff ----
  const staff = express.Router();
  app.use('/api/staff', staff);
  staff.use((req, res, next) => {
    req.staff = readSession(req.get('authorization')?.replace('Bearer ', ''), secret);
    if (!req.staff) return res.status(401).json({ error: 'Please sign in.' });
    next();
  });
  const managerOnly = (req, _res, next) => {
    if (req.staff.role !== 'manager') throw new Fail(403, 'Only a manager can do this.');
    next();
  };
  // Runs one staff action in a transaction, records it and tells every screen.
  const action = (name, fn) => async (req, res) => {
    await db.tx(async (c) => {
      const entity = await fn(c, req);
      await audit(c, req, name, entity);
    });
    await changed();
    res.json({ ok: true });
  };
  const id = (req) => int(req.params.id, 1, 2e9, 'Id');

  staff.get('/state', async (_req, res) => {
    const tables = (await db.query('SELECT * FROM tables ORDER BY length(label), label')).rows;
    const queue = (
      await db.query(
        `SELECT k.id, k.name, k.phone, k.size, k.status, k.table_id, k.created_at, k.called_at, k.on_way, k.skipped,
           (SELECT m.status FROM messages m WHERE m.token_id = k.id ORDER BY m.id DESC LIMIT 1) AS message
         FROM tokens k WHERE k.status IN ('waiting','called') ORDER BY k.id`,
      )
    ).rows.map((r) => ({ ...r, token: tokenNo(r.id) }));
    const suggestions = suggest(tables, queue.filter((q) => q.status === 'waiting'));
    const autoOn = (await db.query('SELECT auto_call FROM settings WHERE id = 1')).rows[0].auto_call;
    res.json({ tables, queue, suggestions, noShowMinutes: NO_SHOW_MINUTES, autoCall: autoOn });
  });

  staff.post('/queue', action('add', async (c, req) => `token:${(await addGroup(c, req.body ?? {}, false)).id}`));

  // Locks a free table and a waiting group that fits it.
  async function claim(c, req) {
    const tokenId = id(req);
    const tableId = int(req.body?.tableId, 1, 2e9, 'Table');
    const table = (await c.query('SELECT * FROM tables WHERE id = $1 FOR UPDATE', [tableId])).rows[0];
    if (table?.status !== 'free') throw new Fail(409, 'That table is no longer free.');
    const group = (await c.query('SELECT * FROM tokens WHERE id = $1 FOR UPDATE', [tokenId])).rows[0];
    if (group?.status !== 'waiting') throw new Fail(409, 'That group is no longer waiting.');
    if (group.size > table.capacity) throw new Fail(400, `${table.label} seats only ${table.capacity}.`);
    return { tokenId, tableId, group };
  }

  staff.post(
    '/queue/:id/call',
    action('call', async (c, req) => {
      const { tokenId, tableId, group } = await claim(c, req);
      await call(c, tokenId, tableId, group);
      return `token:${tokenId} table:${tableId}`;
    }),
  );

  // For a group already at the desk: straight to the table, nothing to announce.
  staff.post(
    '/queue/:id/seat-now',
    action('seat-now', async (c, req) => {
      const { tokenId, tableId, group } = await claim(c, req);
      await c.query("UPDATE tokens SET status = 'seated', table_id = $2 WHERE id = $1", [tokenId, tableId]);
      await c.query("UPDATE tables SET status = 'occupied', party = $2 WHERE id = $1", [tableId, group.size]);
      return `token:${tokenId} table:${tableId}`;
    }),
  );

  for (const [path, from, to] of [
    ['seat', ['called'], 'seated'],
    ['no-show', ['called'], 'no_show'],
    ['cancel', ['waiting', 'called'], 'cancelled'],
  ]) {
    staff.post(`/queue/:id/${path}`, action(path, async (c, req) => {
      await endToken(c, id(req), from, to);
      return `token:${id(req)}`;
    }));
  }

  // Takes back a call. Skip: the table is free, pass this group over for it. Undo: the table was not free after all.
  for (const [path, tableStatus] of [['skip', 'free'], ['undo', 'occupied']]) {
    staff.post(`/queue/:id/${path}`, action(path, async (c, req) => {
      const tokenId = id(req);
      const t = (await c.query('SELECT status, table_id FROM tokens WHERE id = $1 FOR UPDATE', [tokenId])).rows[0];
      if (t?.status !== 'called') throw new Fail(409, 'This group has already changed. The screen is refreshing.');
      await c.query(
        `UPDATE tokens SET status = 'waiting', table_id = NULL, called_at = NULL, on_way = false,
           skipped = CASE WHEN $2 THEN array_append(skipped, table_id) ELSE skipped END WHERE id = $1`,
        [tokenId, path === 'skip'],
      );
      await c.query('UPDATE tables SET status = $2, party = NULL WHERE id = $1', [t.table_id, tableStatus]);
      await c.query("UPDATE messages SET status = 'skipped' WHERE token_id = $1 AND status = 'pending'", [tokenId]);
      return `token:${tokenId} table:${t.table_id}`;
    }));
  }

  staff.post(
    '/auto-call',
    action('auto-call', async (c, req) => {
      const on = req.body?.on;
      if (typeof on !== 'boolean') throw new Fail(400, 'Choose on or off.');
      await c.query('UPDATE settings SET auto_call = $1 WHERE id = 1', [on]);
      return `auto-call:${on}`;
    }),
  );

  // free <-> occupied by hand (guests seated without the queue, or leaving)
  staff.post(
    '/tables/:id/status',
    action('table-status', async (c, req) => {
      const to = req.body?.status;
      if (!['free', 'occupied'].includes(to)) throw new Fail(400, 'Unknown status.');
      const { rows } = await c.query("UPDATE tables SET status = $2, party = NULL WHERE id = $1 AND status <> 'called' RETURNING id", [id(req), to]);
      if (!rows.length) throw new Fail(409, 'A group has been called to this table. Seat them or mark no-show.');
      return `table:${id(req)} ${to}`;
    }),
  );

  staff.post(
    '/tables',
    managerOnly,
    action('table-add', async (c, req) => {
      const label = text(req.body?.label, 10);
      if (!label) throw new Fail(400, 'Enter a table name.');
      const capacity = int(req.body?.capacity, 1, 50, 'Seats');
      const { rows } = await c.query(
        'INSERT INTO tables (label, capacity) VALUES ($1, $2) ON CONFLICT (label) DO NOTHING RETURNING id',
        [label, capacity],
      );
      if (!rows.length) throw new Fail(409, 'A table with that name already exists.');
      return `table:${rows[0].id}`;
    }),
  );

  staff.delete(
    '/tables/:id',
    managerOnly,
    action('table-remove', async (c, req) => {
      const { rows } = await c.query("DELETE FROM tables WHERE id = $1 AND status = 'free' RETURNING id", [id(req)]);
      if (!rows.length) throw new Fail(409, 'Only a free table can be removed.');
      return `table:${id(req)}`;
    }),
  );

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use('/api', (err, _req, res, _next) => {
    const status = err.status ?? 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong. Try again.' : err.message });
  });
  return app;
}
