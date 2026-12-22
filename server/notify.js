import { tokenNo } from './app.js';

const MAX_ATTEMPTS = 5;

// Sends pending WhatsApp messages. Without credentials it only marks them "not_sent".
// shortcut: single server process polls the table; add row claiming (SKIP LOCKED) before running two.
export function startWorker({ db, env, restaurant, onChange }) {
  let busy = false;
  async function run() {
    if (busy) return;
    busy = true;
    try {
      const { rows } = await db.query(
        `SELECT m.id, m.template, m.attempts, k.id AS token_id, k.name, k.phone, k.size, k.public_token, t.label
         FROM messages m JOIN tokens k ON k.id = m.token_id LEFT JOIN tables t ON t.id = k.table_id
         WHERE m.status = 'pending' AND m.next_try <= now() ORDER BY m.id LIMIT 10`,
      );
      for (const m of rows) await send(m);
      if (rows.length) onChange();
    } catch (e) {
      console.error('Message worker:', e.message);
    } finally {
      busy = false;
    }
  }

  async function send(m) {
    if (!env.WA_TOKEN || !env.WA_PHONE_ID) {
      await db.query("UPDATE messages SET status = 'not_sent' WHERE id = $1", [m.id]);
      return;
    }
    const params =
      m.template === 'joined'
        ? [m.name, restaurant, tokenNo(m.token_id), String(m.size), `${env.PUBLIC_URL}/status/${m.public_token}`]
        : [m.name, tokenNo(m.token_id), m.label];
    try {
      const res = await fetch(`https://graph.facebook.com/v23.0/${env.WA_PHONE_ID}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${env.WA_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: m.phone,
          type: 'template',
          template: {
            name: m.template === 'joined' ? env.WA_TEMPLATE_JOINED || 'queue_joined' : env.WA_TEMPLATE_READY || 'table_ready',
            language: { code: env.WA_LANG || 'en' },
            components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }],
          },
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? res.status);
      await db.query("UPDATE messages SET status = 'sent', wa_id = $2 WHERE id = $1", [m.id, body.messages?.[0]?.id]);
    } catch (e) {
      console.error(`WhatsApp message ${m.id} failed:`, e.message);
      const attempts = m.attempts + 1;
      await db.query(
        `UPDATE messages SET attempts = $2, status = $3, next_try = now() + ($2 * interval '30 seconds') WHERE id = $1`,
        [m.id, attempts, attempts >= MAX_ATTEMPTS ? 'failed' : 'pending'],
      );
    }
  }

  return setInterval(run, 3000);
}
