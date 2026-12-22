import express from 'express';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { openDb } from './db.js';
import { ensureManager } from './auth.js';
import { createApp } from './app.js';
import { startWorker } from './notify.js';

const env = process.env;
const production = env.NODE_ENV === 'production';
if (production && (!env.SECRET || !env.DATABASE_URL)) throw new Error('Set SECRET and DATABASE_URL in production.');

const dir = fileURLToPath(new URL('../data', import.meta.url));
if (!env.DATABASE_URL) mkdirSync(dir, { recursive: true });
const db = await openDb({ url: env.DATABASE_URL, dir });
await ensureManager(db, { username: env.ADMIN_USER, password: env.ADMIN_PASSWORD });

const restaurant = env.RESTAURANT_NAME || 'Spice Garden';
let io;
const onChange = () => io.emit('changed'); // no data in the event: each screen refetches what it may see

const app = createApp({
  db,
  restaurant,
  onChange,
  secret: env.SECRET || randomBytes(32).toString('hex'),
  waVerifyToken: env.WA_VERIFY_TOKEN,
  waAppSecret: env.WA_APP_SECRET,
});
if (env.TRUST_PROXY) app.set('trust proxy', Number(env.TRUST_PROXY));

const dist = fileURLToPath(new URL('../client/dist', import.meta.url));
app.use(express.static(dist));
app.get(['/', '/status/:token', '/staff', '/tv'], (_req, res) => res.sendFile('index.html', { root: dist }));

const server = createServer(app);
io = new Server(server);
startWorker({ db, env, restaurant, onChange });

const port = env.PORT || 4100;
server.listen(port, () => console.log(`${restaurant} queue: http://localhost:${port}  (staff: /staff, TV: /tv)`));
