# Restaurant queue

QR waitlist with tokens, table suggestions, a host desk and a TV screen.

    npm install
    npm run build
    npm start      # http://localhost:4100  ·  /staff  ·  /tv
    npm test

The first start prints the manager password. Settings are in `.env.example` (copy to `.env`).

WhatsApp templates (body variables, in order):
- `queue_joined`: name, restaurant, token, group size, status link
- `table_ready`: name, token, table

Production: set `NODE_ENV=production`, `SECRET`, `DATABASE_URL`, serve over HTTPS, and set `TRUST_PROXY=1` behind a proxy.
