import { useState } from 'react';
import { api, Brand, clock, useLive, useRestaurant } from './common.jsx';

export function Join() {
  const restaurant = useRestaurant();
  const [size, setSize] = useState(2);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const f = new FormData(e.target);
    try {
      const { publicToken } = await api('/queue', {
        body: { name: f.get('name'), phone: f.get('phone'), size, consent: f.has('consent') },
      });
      location.assign(`/status/${publicToken}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="guest">
      <header className="hero">
        <Brand name={restaurant} />
        <h1>Join the waitlist</h1>
        <p>We will hold your place while you wait.</p>
      </header>
      <form className="card" onSubmit={submit}>
        <label>
          Your name
          <input name="name" required maxLength={60} autoComplete="name" />
        </label>
        <label>
          Mobile number
          <input name="phone" type="tel" required maxLength={20} autoComplete="tel" inputMode="tel" />
        </label>
        <fieldset>
          <legend>Guests in your group</legend>
          <div className="stepper">
            <button type="button" aria-label="Fewer guests" onClick={() => setSize(Math.max(1, size - 1))}>−</button>
            <output aria-live="polite">{size}</output>
            <button type="button" aria-label="More guests" onClick={() => setSize(Math.min(20, size + 1))}>+</button>
          </div>
        </fieldset>
        <label className="check">
          <input type="checkbox" name="consent" defaultChecked />
          Send me updates on WhatsApp
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Get my token'}</button>
      </form>
    </main>
  );
}

const STATUS = {
  waiting: ['Waiting', 'We will let you know as soon as your table is ready.'],
  called: ['Your table is ready', 'Please come to the host desk.'],
  seated: ['Seated', 'Enjoy your meal!'],
  cancelled: ['Cancelled', 'You have left the queue.'],
  no_show: ['Missed', 'We could not find you. Please see the host.'],
};

export function Status({ publicToken }) {
  const restaurant = useRestaurant();
  const { data, error, online, reload } = useLive(`/queue/${encodeURIComponent(publicToken)}`);
  const [failed, setFailed] = useState('');

  async function onWay() {
    setFailed('');
    try {
      await api(`/queue/${encodeURIComponent(publicToken)}/on-way`, { method: 'POST' });
      reload();
    } catch (e) {
      setFailed(e.message);
    }
  }

  async function cancel() {
    if (!confirm('Leave the queue? You will lose your place.')) return;
    try {
      await api(`/queue/${encodeURIComponent(publicToken)}/cancel`, { method: 'POST' });
      reload();
    } catch (e) {
      setFailed(e.message);
    }
  }

  const [title, note] = STATUS[data?.status] ?? [];
  const active = data && ['waiting', 'called'].includes(data.status);
  return (
    <main className="guest">
      <header className="hero">
        <Brand name={restaurant} sub="Your place in line" />
      </header>
      <section className="card ticket" aria-live="polite">
        {error && <p className="error" role="alert">{error.message}</p>}
        {data && (
          <>
            <small>TOKEN</small>
            <div className="token">{data.token}</div>
            <span className={`pill ${data.status}`}>{title}</span>
            {data.status === 'called' && <p className="table-no">Table {data.table_label}</p>}
            <p>{note}</p>
            {data.status === 'called' && (data.on_way
              ? <p className="muted">The host knows you are on your way.</p>
              : <button className="primary onway" onClick={onWay}>On my way</button>)}
            <dl>
              {data.status === 'waiting' && (<><dt>Groups ahead</dt><dd>{data.ahead}</dd></>)}
              <dt>Group size</dt><dd>{data.size}</dd>
              <dt>Joined</dt><dd>{clock(data.created_at)}</dd>
            </dl>
            {active && <p className="muted">{online ? 'Updates live, no need to refresh.' : 'Reconnecting…'}</p>}
            {failed && <p className="error" role="alert">{failed}</p>}
            {active && <button className="ghost" onClick={cancel}>Cancel my spot</button>}
            {!active && <a className="ghost" href="/">Join again</a>}
          </>
        )}
      </section>
    </main>
  );
}
