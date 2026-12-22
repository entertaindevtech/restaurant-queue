import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Icon, Leaf } from './icons.jsx';
import { seats } from './floor.jsx';
import { Brand, clock, useLive, useRestaurant } from './common.jsx';

const SHOWN = 8;

// The floor's table, chairs and seated guests (same look as the host desk), one guest per booked seat.
const Setting = ({ size, label }) => {
  const { width, round, chairs } = seats(size);
  const fit = Math.min(1, 240 / (width + 84)); // wide groups shrink to stay inside the card
  return (
    <div className="mini" style={{ '--zf': fit }} aria-hidden="true">
      <div className="setting" style={{ width: width + 84 }}>
        {chairs.map((c, i) => (
          <span className="spot" key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px` }}><span className="chair" style={{ rotate: `${c.turn}deg` }} /></span>
        ))}
        <div className={round ? 'top round' : 'top'} style={{ width }}><b>{label}</b><small>{size} {size === 1 ? 'guest' : 'guests'}</small></div>
        {chairs.map((c, i) => (
          <span className="spot guest-spot" key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px` }}>
            <span className={`person p${i % 4}`}><span style={{ rotate: `${c.turn + 180}deg` }}><i /><i /><b /><em /></span></span>
          </span>
        ))}
      </div>
    </div>
  );
};

// Two-note chime; browsers only allow audio after a click, hence the sound toggle.
function chime(ctx) {
  [660, 880].forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.25;
    o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.start(t); o.stop(t + 0.5);
  });
}

export function Tv() {
  const restaurant = useRestaurant();
  const { data, online } = useLive('/display');
  const [qr, setQr] = useState('');
  const [now, setNow] = useState(Date.now());
  const [sound, setSound] = useState(false);
  const [light, setLight] = useState(() => localStorage.getItem('tv-theme') !== 'dark');
  const flip = () => (localStorage.setItem('tv-theme', light ? 'dark' : 'light'), setLight(!light));
  const [fresh, setFresh] = useState(new Set()); // tokens just called
  const ctx = useRef(null);
  const seen = useRef(null);

  useEffect(() => {
    QRCode.toDataURL(`${location.origin}/`, { width: 320, margin: 1 }).then(setQr);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const called = data?.filter((d) => d.status === 'called') ?? [];
  const waiting = data?.filter((d) => d.status === 'waiting') ?? [];

  // Announce newly called tokens (not the ones already there on first load).
  useEffect(() => {
    if (!data) return;
    const tokens = new Set(called.map((d) => d.token));
    if (seen.current) {
      const added = [...tokens].filter((t) => !seen.current.has(t));
      if (added.length) {
        setFresh(new Set(added));
        if (sound && ctx.current) chime(ctx.current);
        setTimeout(() => setFresh(new Set()), 8000);
      }
    }
    seen.current = tokens;
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleSound = () => {
    ctx.current ??= new AudioContext();
    if (!sound) chime(ctx.current);
    setSound(!sound);
  };
  const people = waiting.reduce((n, d) => n + d.size, 0);

  return (
    <main className={`tv${light ? ' light' : ''}`}>
      <Leaf className="tl" /><Leaf className="br" /><Leaf className="bl" />
      <header>
        <Brand name={restaurant} sub="Restaurant" />
        <div className="pill-box"><Icon name="users" size={24} /><b>{waiting.length}</b> groups waiting</div>
        <div className="pill-box"><Icon name="user" size={24} /><b>{people}</b> guests</div>
        <button className="pill-box tv-sound" onClick={toggleSound} aria-pressed={sound}><Icon name={sound ? 'bell' : 'bellOff'} size={24} />{sound ? 'Sound on' : 'Sound off'}</button>
        <button className="pill-box tv-sound" onClick={flip} aria-label="Switch theme"><Icon name={light ? 'moon' : 'sun'} size={24} />{light ? 'Dark' : 'Light'}</button>
        <time>{online ? clock(now) : 'Reconnecting…'}</time>
      </header>
      <section className="callsec" aria-live="polite">
        <h2><Icon name="megaphone" size={34} />Now calling</h2>
        {!called.length && <p className="tv-empty">Your token will appear here.</p>}
        <div className="calls" data-n={Math.min(called.length, 3)} data-rows={Math.min(6, Math.max(2, Math.ceil(called.length / 2)))}>
          {called.slice(0, 12).map((d) => (
            <div className={`calling${fresh.has(d.token) ? ' fresh' : ''}`} key={d.token}>
              <div className="ctop">
                <div><small>Token · {d.size} {d.size === 1 ? 'guest' : 'guests'}</small><b>{d.token}</b></div>
                <Setting size={d.size} label={d.table_label} />
              </div>
              <span><em>→ Please proceed to </em>Table {d.table_label}</span>
            </div>
          ))}
        </div>
        {called.length > 12 && <p className="tv-empty">+ {called.length - 12} more calling</p>}
      </section>
      <section className="waitsec">
        <h2><Icon name="clock" size={34} />Waiting</h2>
        {!waiting.length ? (
          <div className="calm">
            <p>No queue right now.<br />Walk right in!</p>
            <Icon name="smile" size={72} />
            <em>Good Food<br />Brings People Together</em>
          </div>
        ) : (
          <>
            <div className="head"><span>Token No.</span><span>No. of Guests</span></div>
            <ul>
              {waiting.slice(0, SHOWN).map((d, i) => (
                <li key={d.token} className={i === 0 ? 'next' : ''}>
                  <b>{d.token}</b><span><Icon name="user" size={22} />{d.size}</span><span className="tag">{i === 0 ? 'Next up' : 'Waiting'}</span>
                </li>
              ))}
            </ul>
            {waiting.length > SHOWN && <p className="tv-empty">+ {waiting.length - SHOWN} more groups</p>}
          </>
        )}
      </section>
      <aside>
        <h3><Icon name="phoneQr" size={40} />Scan to join the queue</h3>
        {qr && <img src={qr} alt="QR code to join the queue" />}
        <p>Scan the QR code</p>
      </aside>
      <footer><Leaf className="fl" />Good Food <i>•</i> Great Vibes <i>•</i> See You Soon<Leaf className="fl" /></footer>
    </main>
  );
}
