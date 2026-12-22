import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, Brand, clock, minutesSince, useLive, useRestaurant } from './common.jsx';
import { Floor } from './floor.jsx';
import { Icon, Sprig } from './icons.jsx';
import empty from './assets/empty.png';
import lamp from './assets/lamp.png';
import leaves from './assets/leaves.png';
import './desk.css';
import './desk2.css';
import empty2 from './assets/v2-empty.png';

// Second design for side-by-side comparison: /staff?v=2
const v2 = new URLSearchParams(location.search).get('v') === '2';

// The desk is drawn on a 1665×944 canvas and scaled to the window; phones and tablets (desk.css, ≤1199px) get one section at a time.
function useScale() {
  const measure = () => {
    if (matchMedia('(max-width: 1199px)').matches) return undefined;
    const s = Math.min(1.6, Math.max(0.62, Math.min(innerWidth / 1665, innerHeight / 944)));
    return { zoom: s, width: innerWidth / s, height: innerHeight / s };
  };
  const [style, setStyle] = useState(measure);
  useEffect(() => {
    const on = () => setStyle(measure());
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  return style;
}

// Shrinks the floor to the space it has, so the page never scrolls.
function Fit({ children }) {
  const box = useRef(), inner = useRef();
  useLayoutEffect(() => {
    const fit = () => {
      const b = box.current, i = inner.current;
      if (!b || !i) return;
      // Largest zoom whose height fits: height only shrinks as zoom drops, so bisect.
      const fits = (z) => ((i.style.zoom = z), i.offsetHeight * z <= b.clientHeight + 1);
      if (fits(1)) return;
      let lo = 0.3, hi = 1;
      for (let n = 0; n < 8; n++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid; else hi = mid;
      }
      i.style.zoom = lo;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box.current);
    return () => ro.disconnect();
  });
  return <div className="fit" ref={box}><div ref={inner}>{children}</div></div>;
}

const saved = () => JSON.parse(sessionStorage.getItem('staff') || 'null');

export function Staff() {
  const restaurant = useRestaurant();
  const [user, setUser] = useState(saved);
  const signIn = (u) => (u ? sessionStorage.setItem('staff', JSON.stringify(u)) : sessionStorage.removeItem('staff'), setUser(u));
  return user ? <Dashboard restaurant={restaurant} user={user} signOut={() => signIn(null)} /> : <Login restaurant={restaurant} signIn={signIn} />;
}

function Login({ restaurant, signIn }) {
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    try {
      signIn(await api('/login', { body: Object.fromEntries(new FormData(e.target)) }));
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <main className="guest">
      <header className="hero">
        <Brand name={restaurant} />
        <h1>Host desk</h1>
      </header>
      <form className="card" onSubmit={submit}>
        <label>Username<input name="username" required autoComplete="username" /></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary">Sign in</button>
      </form>
    </main>
  );
}

const MESSAGE = { pending: 'Sending…', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Message failed', not_sent: 'Not sent' };

function Dashboard({ restaurant, user, signOut }) {
  const { data, error, online, reload } = useLive('/staff/state', user.session);
  const [failed, setFailed] = useState('');
  const [picking, setPicking] = useState(null); // group waiting for a manual table choice
  const manager = user.role === 'manager';
  const [now, setNow] = useState(Date.now());
  const [adding, setAdding] = useState(false); // add-table popup
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const scale = useScale();
  const [view, setView] = useState('queue'); // section shown on phones and tablets
  const [menu, setMenu] = useState(false);
  const [list, setList] = useState(false); // v2 floor: list of tables instead of the plan

  useEffect(() => {
    if (error?.status === 401) signOut();
  }, [error]);

  async function send(path, body, method = 'POST') {
    setFailed('');
    try {
      await api(`/staff${path}`, { body, method, session: user.session });
      setPicking(null);
      return true;
    } catch (e) {
      if (e.status === 401) signOut();
      setFailed(e.message);
      return false;
    } finally {
      reload();
    }
  }

  const seatNow = (g, t) => confirm(`Seat ${g.token} at ${t.label} now?`) && send(`/queue/${g.id}/seat-now`, { tableId: t.id });

  async function addGroup(e) {
    e.preventDefault();
    const form = e.target;
    if (await send('/queue', Object.fromEntries(new FormData(form)))) form.reset();
  }

  async function addTable(e) {
    e.preventDefault();
    const form = e.target;
    if (await send('/tables', Object.fromEntries(new FormData(form)))) (form.reset(), setAdding(false));
  }

  const { tables = [], queue = [], suggestions = [], noShowMinutes, autoCall } = data ?? {};
  const table = (id) => tables.find((t) => t.id === id);
  const group = (id) => queue.find((q) => q.id === id);
  const waiting = queue.filter((q) => q.status === 'waiting');
  const free = tables.filter((t) => t.status === 'free');
  const called = queue.filter((q) => q.status === 'called');

  const longest = waiting.length ? minutesSince(waiting[0].created_at) : 0;
  const d = new Date(now);

  return (
    <div className={v2 ? 'desk v2' : 'desk'} style={scale} data-view={view}>
      <img className="deco lamp" src={lamp} alt="" />
      <img className="deco leaves" src={leaves} alt="" />

      <div className="main" id="top">
        <header className="topbar">
          <svg className="logo" viewBox="0 0 72 72" aria-hidden="true">
            <circle cx="36" cy="36" r="34" fill="#fffaf0" stroke="#c9a56a" strokeWidth="1.6" />
            <path d="M19 53C17 31 32 17 55 17c1 23-14 38-36 36Z" fill="#1f5a2c" />
            <path d="M17 56 45 28M28 45l1-12M36 37l12 1" fill="none" stroke="#fffaf0" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M55 9c4-3 9-3 11-2-1 5-5 8-10 7Z" fill="#d9a54a" />
          </svg>
          <div className="title"><strong>{restaurant}</strong><span>Restaurant</span></div>
          <p className="motto">Good Food <i>•</i> Great Vibes <i>•</i> See You Soon <Icon name="leafFill" size={16} /></p>
          <span className={online ? 'live' : 'live off'}>{online ? 'Live' : 'Reconnecting'}</span>
          <a className="plain" href="/tv" target="_blank"><Icon name="tv" size={24} />TV Screen</a>
          <button className="plain" onClick={signOut}><Icon name="logout" size={24} />Sign out</button>
          <time><b>{clock(now)}</b>{new Date(now).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</time>
          <button className="burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? '✕' : '☰'}</button>
          {menu && (
            <nav className="menu">
              {[['queue', 'Waiting queue'], ['walkin', 'Add a walk-in'], ['floor', 'Tables']].map(([key, label]) => (
                <button key={key} aria-current={view === key ? 'page' : undefined} onClick={() => (setView(key), setMenu(false))}>{label}</button>
              ))}
              <a href="/tv" target="_blank">TV Screen</a>
              <button onClick={signOut}>Sign out</button>
            </nav>
          )}
        </header>

        {(failed || error) && <p className="error banner" role="alert">{failed || error.message}</p>}
        {!data && !error && <p className="banner">Loading…</p>}

        {data && (
          <>
            <div className={v2 ? 'sheet' : undefined} style={v2 ? undefined : { display: 'contents' }}>
            <section className="stats">
              {[
                ['usersFill', waiting.length, 'groups waiting', waiting.length ? 'Waiting for a table' : 'All guests seated!'],
                ['userFill', waiting.reduce((n, q) => n + q.size, 0), 'guests waiting', waiting.length ? 'In the queue now' : 'No wait at the moment'],
                ['tableFill', `${free.length}/${tables.length}`, 'tables free', `${tables.length - free.length} tables in use`],
                ['clock', `${longest} min`, 'longest wait', longest ? 'Since they joined' : 'Quick service, great experience!'],
              ].map(([icon, value, label, hint]) => (
                <div key={label}><i><Icon name={icon} size={38} /></i><b>{value}</b><span>{label}</span>{v2 && <small>{hint}</small>}<Sprig /></div>
              ))}
            </section>

            <div className="row">
              <section className="panel" id="queue">
                <div className="qtop">
                  <h2><Icon name="usersFill" size={38} />Waiting Queue</h2>
                  <p>{v2 ? 'Good Food Brings People Together' : 'Your table is just a moment away.'}
                    <svg viewBox="0 0 160 18" aria-hidden="true"><path d="M2 14Q60 4 128 8M142 15c-11-7-5-13 0-7 5-6 11 0 0 7Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                  </p>
                  <Sprig />
                </div>
                <div className="qbody">
                <Sprig />

                <label className="auto"><input type="checkbox" checked={autoCall} onChange={(e) => send('/auto-call', { on: e.target.checked })} />Call the next group automatically</label>

                {called.length > 0 && (
                  <div className="calls">
                    {called.map((q) => {
                      const left = noShowMinutes - minutesSince(q.called_at);
                      return (
                        <div className={left > 0 ? 'suggest' : 'suggest late'} key={q.id}>
                          <p>
                            <b>Table {table(q.table_id)?.label}</b> ← <b>{q.token}</b> {q.name}, {q.size} guests
                            <small>{q.phone && <><a href={`tel:${q.phone}`}>{q.phone}</a> · </>}{q.on_way ? 'On the way · ' : ''}{left > 0 ? `${left} min left` : 'Not arrived'}</small>
                          </p>
                          <button className="primary" onClick={() => send(`/queue/${q.id}/seat`)}>Seat now</button>
                          <button className="ghost" title="Call a different group to this table" onClick={() => send(`/queue/${q.id}/skip`)}>Skip</button>
                          <button className="ghost" title="Table is not free: put the group back in the queue" onClick={() => send(`/queue/${q.id}/undo`)}>Undo</button>
                          {left <= 0 && <button className="ghost" onClick={() => confirm(`Mark ${q.token} as no-show?`) && send(`/queue/${q.id}/no-show`)}>No-show</button>}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* one at a time, so the queue stays visible; the next appears once this is confirmed */}
                {suggestions.slice(0, 1).map((s) => {
                  const g = group(s.tokenId);
                  return (
                    <div className="suggest" key={s.tableId}>
                      <p>
                        <b>Table {table(s.tableId).label}</b> ({table(s.tableId).capacity} seats) → <b>{g.token}</b> {g.name}, {g.size} guests
                      </p>
                      <button className="primary" onClick={() => send(`/queue/${g.id}/call`, { tableId: s.tableId })}>Call</button>
                      <button className="ghost" onClick={() => seatNow(g, table(s.tableId))}>Seat now</button>
                      <button className="ghost" onClick={() => setPicking(g.id)}>Choose another</button>
                    </div>
                  );
                })}

                {suggestions.length > 1 && <small className="muted">{suggestions.length - 1} more {suggestions.length === 2 ? 'suggestion' : 'suggestions'} after this</small>}

                {!queue.length && (
                  <div className="empty">
                    <img src={v2 ? empty2 : empty} alt="" />
                    {v2 ? <><p>No one is waiting</p><small>New guests will appear here</small></> : <p>No one is waiting. New guests appear here.</p>}
                  </div>
                )}
                {waiting.length > 0 && (
                  <div className="qhead"><span>Token No.</span><span>Guests</span><span>Mobile (optional)</span><span>Wait time</span><span>Status</span></div>
                )}
                <ul className="queue">
                  {waiting.map((q) => {
                    const late = q.status === 'called' && minutesSince(q.called_at) >= noShowMinutes;
                    const open = picking === q.id;
                    return (
                      <li key={q.id} className={late ? 'late' : q.status}>
                        <b className="no">{q.token}</b>
                        <span title={q.name}><Icon name="users" size={18} />{q.size}</span>
                        <span>{q.phone ? <><Icon name="phone" size={16} />{q.phone}</> : <em>{q.name}</em>}</span>
                        <span><Icon name="clock" size={18} />{minutesSince(q.status === 'waiting' ? q.created_at : q.called_at)} min</span>
                        {/* The status pill opens the row's actions, keeping the table clean. */}
                        <button className="tag" aria-expanded={open} aria-label={`Actions for ${q.token}`} onClick={() => setPicking(open ? null : q.id)}>
                          {q.on_way && q.status === 'called' ? `On the way · ${table(q.table_id)?.label}` : late ? 'Not arrived' : q.status === 'waiting' ? 'Waiting' : `Called · ${table(q.table_id)?.label}`}
                        </button>
                        {open && (
                          <div className="picker" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
                            <b>{q.name}</b>
                            {q.phone && <a href={`tel:${q.phone}`}>{q.phone}</a>}
                            {q.message && <small>WhatsApp: {MESSAGE[q.message] ?? q.message}</small>}
                            {q.status === 'waiting' ? (
                              <>
                                {free.filter((t) => t.capacity >= q.size).map((t) => (
                                  <span key={t.id} className="choice">
                                    {t.label} · {t.capacity} seats
                                    <button className="primary" onClick={() => send(`/queue/${q.id}/call`, { tableId: t.id })}>Call</button>
                                    <button className="ghost" onClick={() => seatNow(q, t)}>Seat now</button>
                                  </span>
                                ))}
                                {!free.some((t) => t.capacity >= q.size) && <span>No free table is big enough yet.</span>}
                              </>
                            ) : (
                              <>
                                <button className="primary" onClick={() => send(`/queue/${q.id}/seat`)}>Seat now</button>
                                <button className="ghost" onClick={() => confirm(`Mark ${q.token} as no-show?`) && send(`/queue/${q.id}/no-show`)}>No-show</button>
                              </>
                            )}
                            <button className="ghost" onClick={() => confirm(`Remove ${q.token} from the queue?`) && send(`/queue/${q.id}/cancel`)}>Remove</button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                </div>
              </section>

              <section className="panel" id="walkin">
                <Sprig />
                <h2><Icon name="userPlusFill" size={40} />Add a {v2 ? 'Walk-in' : 'walk-in'}</h2>
                <form className="walkin" onSubmit={addGroup}>
                  <label className="wide">Name<span className="field"><Icon name="userFill" /><input name="name" required maxLength={60} placeholder="Enter customer name" /></span></label>
                  <label>Guests
                    <span className="field"><Icon name="usersFill" size={26} />
                      <select name="size" defaultValue={v2 ? '1' : '2'} required>
                        {Array.from({ length: 20 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
                      </select>
                    </span>
                  </label>
                  <label><em>Mobile</em> <small>(optional)</small><span className="field"><Icon name="phoneFill" /><input name="phone" type="tel" maxLength={20} placeholder={v2 ? 'Enter mobile number' : 'Enter mobile'} /></span></label>
                  <button className="primary wide"><Icon name="plusFill" size={28} />Add to queue</button>
                </form>
                <p className="tagline">
                  {v2 && <span><Icon name="userFill" />Walk-in</span>}
                  <span><Icon name="fork" />Great Food</span>
                  <span><Icon name="leafFill" />Great Vibes</span>
                  <span><Icon name="heart" />See You Soon</span>
                </p>
              </section>
            </div>

            <section className={v2 && list ? 'panel list' : 'panel'} id="floor">
              <div className="floorhead">
                <h2><Icon name="tableFill" size={36} />Floor</h2>
                <p className="legend"><i className="free" />Free <i className="called" />Called <i className="occupied" />Occupied</p>
                {v2 && <button className="view" onClick={() => setList(!list)}><Icon name="grid" size={18} />{list ? 'Floor view' : 'Table view'}</button>}
                {manager ? <button className="ghost" onClick={() => setAdding(true)}><Icon name="plus" size={18} />Add table</button> : <span>Table layout</span>}
              </div>
              <Fit><Floor tables={tables} manager={manager} send={send} /></Fit>
            </section>
            </div>
          </>
        )}
      </div>
      {adding && (
        <div className="modal" onClick={() => setAdding(false)}>
          <form role="dialog" aria-modal="true" aria-label="Add a table" onSubmit={addTable} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}>
            <h2>Add a table</h2>
            <label>Name<input name="label" required maxLength={10} placeholder="T9" autoFocus /></label>
            <label>Seats<input name="capacity" type="number" min="1" max="50" defaultValue="4" required /></label>
            <div className="actions"><button type="button" className="ghost" onClick={() => setAdding(false)}>Cancel</button><button className="primary">Add table</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
