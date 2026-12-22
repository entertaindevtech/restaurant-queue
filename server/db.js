// Real Postgres when DATABASE_URL is set, else an embedded one (PGlite) so the app runs with no setup.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS staff (
  id serial PRIMARY KEY, username text UNIQUE NOT NULL, password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('host','manager')));
CREATE TABLE IF NOT EXISTS tables (
  id serial PRIMARY KEY, label text UNIQUE NOT NULL, capacity int NOT NULL CHECK (capacity BETWEEN 1 AND 50),
  status text NOT NULL DEFAULT 'free' CHECK (status IN ('free','called','occupied')));
ALTER TABLE tables ADD COLUMN IF NOT EXISTS party int; -- guests at the table, when known
CREATE TABLE IF NOT EXISTS tokens (
  id serial PRIMARY KEY, public_token text UNIQUE NOT NULL, name text NOT NULL, phone text, size int NOT NULL,
  consent boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','called','seated','cancelled','no_show')),
  table_id int REFERENCES tables(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(), called_at timestamptz);
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS on_way boolean NOT NULL DEFAULT false; -- guest tapped "On my way"
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS skipped int[] NOT NULL DEFAULT '{}'; -- tables staff passed this group over for
CREATE TABLE IF NOT EXISTS settings (id int PRIMARY KEY, auto_call boolean NOT NULL DEFAULT true);
INSERT INTO settings (id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE UNIQUE INDEX IF NOT EXISTS one_call_per_table ON tokens(table_id) WHERE status = 'called';
CREATE TABLE IF NOT EXISTS messages (
  id serial PRIMARY KEY, token_id int NOT NULL REFERENCES tokens(id), template text NOT NULL,
  status text NOT NULL DEFAULT 'pending', attempts int NOT NULL DEFAULT 0,
  next_try timestamptz NOT NULL DEFAULT now(), wa_id text);
CREATE TABLE IF NOT EXISTS audit (
  id serial PRIMARY KEY, staff_id int REFERENCES staff(id), action text NOT NULL, entity text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
`;

export async function openDb({ url, dir } = {}) {
  let db;
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url });
    pool.on('error', (e) => console.error('Database connection lost:', e.message));
    db = {
      query: (sql, params) => pool.query(sql, params),
      async tx(fn) {
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          const out = await fn(c);
          await c.query('COMMIT');
          return out;
        } catch (e) {
          await c.query('ROLLBACK').catch(() => {});
          throw e;
        } finally {
          c.release();
        }
      },
      close: () => pool.end(),
    };
    await pool.query(SCHEMA);
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const lite = new PGlite(dir);
    await lite.exec(SCHEMA);
    db = {
      query: (sql, params) => lite.query(sql, params),
      tx: (fn) => lite.transaction(fn),
      close: () => lite.close(),
    };
  }

  const { rows } = await db.query('SELECT count(*)::int AS n FROM tables');
  if (!rows[0].n) {
    for (const [i, cap] of [4, 2, 6, 2, 4, 4, 8, 4].entries()) {
      await db.query('INSERT INTO tables (label, capacity) VALUES ($1, $2)', [`T${i + 1}`, cap]);
    }
  }
  return db;
}
