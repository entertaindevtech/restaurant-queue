# Restaurant Queue

A digital waitlist for restaurants. Guests join by scanning a QR code, get a token and a live status page, and are notified on WhatsApp when their table is ready. Staff manage the queue from a host desk, and a TV screen shows who is next.

## Features

- **Guest waitlist**: join from a phone with name and party size, then track your position live.
- **Guest self-service**: cancel your spot or tell the host you're on your way.
- **Host desk** (`/staff`): login-protected queue and floor management with table suggestions.
- **TV display** (`/tv`): live "now serving" and upcoming tokens.
- **Realtime updates** over Socket.IO.
- **WhatsApp notifications** via the Cloud API (queue joined, table ready). Optional.
- **Storage**: embedded PGlite by default, or PostgreSQL via `DATABASE_URL`.
- **Rate limiting** on public endpoints.

## Screens

| Route | Who | Purpose |
|---|---|---|
| `/` | Guest | Join the queue |
| `/status/:token` | Guest | Live status, cancel, "on my way" |
| `/staff` | Host / manager | Manage queue and tables (login required) |
| `/tv` | Public screen | Now serving display |

## Tech stack

Node.js (ESM) · Express 5 · Socket.IO · React 19 · Vite · PGlite / PostgreSQL

## Getting started

Requires Node.js 20.6+.

```bash
npm install
cp .env.example .env     # optional, defaults work locally
npm run build            # builds the React client
npm start                # http://localhost:4100
npm test
```

On first start a manager account is created. If `ADMIN_PASSWORD` is empty, a random password is printed in the console, so copy it from there.

## Configuration

Set in `.env` (see `.env.example`):

| Variable | Description |
|---|---|
| `RESTAURANT_NAME` | Name shown to guests |
| `PORT` | Server port (default `4100`) |
| `PUBLIC_URL` | Base URL used in links and QR codes |
| `DATABASE_URL` | PostgreSQL URL. Empty uses the built-in DB in `./data` |
| `SECRET` | Session signing secret. **Required in production** |
| `ADMIN_USER` / `ADMIN_PASSWORD` | First manager account |
| `WA_TOKEN`, `WA_PHONE_ID`, `WA_APP_SECRET`, `WA_VERIFY_TOKEN` | WhatsApp Cloud API credentials (leave empty to disable) |
| `WA_TEMPLATE_JOINED`, `WA_TEMPLATE_READY`, `WA_LANG` | WhatsApp template names and language |

### WhatsApp templates

Body variables, in order:

- `queue_joined`: name, restaurant, token, group size, status link
- `table_ready`: name, token, table

Point the Meta webhook at `/api/webhooks/whatsapp` using your `WA_VERIFY_TOKEN`.

## API (public)

| Method | Path | Description |
|---|---|---|
| GET | `/api/info` | Restaurant info |
| POST | `/api/queue` | Join the queue |
| GET | `/api/queue/:publicToken` | Guest status |
| POST | `/api/queue/:publicToken/cancel` | Cancel |
| POST | `/api/queue/:publicToken/on-way` | Notify host |
| GET | `/api/display` | Data for the TV screen |
| POST | `/api/login` | Staff login |
| GET/POST | `/api/webhooks/whatsapp` | WhatsApp webhook |

## Project structure

```
client/   React app (guest, staff, floor, TV views)
server/   Express app, auth, database, WhatsApp notifications
test/     End-to-end flow tests (node:test)
```

## Production

- Set `NODE_ENV=production` and a strong `SECRET`.
- Use PostgreSQL via `DATABASE_URL`.
- Serve over HTTPS; set `TRUST_PROXY=1` when behind a reverse proxy.
- Never commit `.env`.
