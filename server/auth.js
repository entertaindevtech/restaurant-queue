import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const hashPassword = (password, salt = randomBytes(16).toString('hex')) =>
  `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;

const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const checkPassword = (password, stored) => same(hashPassword(password, stored.split(':')[0]), stored);

const sign = (data, secret) => createHmac('sha256', secret).update(data).digest('base64url');

export function makeSession(user, secret) {
  const data = Buffer.from(JSON.stringify({ id: user.id, role: user.role, exp: Date.now() + 12 * 3600e3 })).toString('base64url');
  return `${data}.${sign(data, secret)}`;
}

export function readSession(value = '', secret) {
  const [data, mac] = value.split('.');
  if (!data || !mac || !same(mac, sign(data, secret))) return null;
  const s = JSON.parse(Buffer.from(data, 'base64url'));
  return s.exp > Date.now() ? s : null;
}

export async function ensureManager(db, { username = 'manager', password } = {}) {
  const { rows } = await db.query('SELECT 1 FROM staff LIMIT 1');
  if (rows.length) return;
  const pass = password || randomBytes(9).toString('base64url');
  await db.query("INSERT INTO staff (username, password_hash, role) VALUES ($1, $2, 'manager')", [username, hashPassword(pass)]);
  if (!password) console.log(`\nFirst run. Staff login -> user: ${username}  password: ${pass}\n(shown only once)\n`);
}
