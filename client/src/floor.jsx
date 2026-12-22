import { useEffect, useLayoutEffect, useRef } from 'react';
import plantTl from './assets/plant-tl.png';
import plantTr from './assets/plant-tr.png';
import plantBl from './assets/plant-bl.png';
import plantBr from './assets/plant-br.png';
import plantTop from './assets/plant-top.png';

// Chair positions around a table, in px from its centre; `turn` points the chair at the table.
export function seats(capacity) {
  // shortcut: draws at most 12 chairs; bigger tables still show their real seat count in the label.
  const n = Math.min(capacity, 12);
  if (n <= 4) {
    const places = [[0, -68, 0], [0, 68, 180], [-68, 0, 270], [68, 0, 90]];
    return { width: 96, round: true, chairs: places.slice(0, n).map(([x, y, turn]) => ({ x, y, turn })) };
  }
  const top = Math.ceil(n / 2);
  const width = top * 52 + 16;
  const chairs = Array.from({ length: n }, (_, i) => {
    const upper = i < top;
    const inRow = upper ? top : n - top;
    const col = upper ? i : i - top;
    return { x: (col - (inRow - 1) / 2) * 52, y: upper ? -68 : 68, turn: upper ? 0 : 180 };
  });
  return { width, round: false, chairs };
}

// A guest seen from above. If they arrive while the floor is open, they walk in from the entrance.
function Guest({ x, y, turn, order, door, ready }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!ready.current || !door.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = door.current.getBoundingClientRect();
    const to = el.getBoundingClientRect();
    const zoom = to.width / el.offsetWidth || 1; // rects are on-screen px, transforms are not
    const dx = (from.x + from.width / 2 - (to.x + to.width / 2)) / zoom;
    const dy = (from.y - to.y) / zoom;
    const duration = Math.min(3200, 1200 + Math.hypot(dx, dy) * 2);
    const delay = order * 280;
    el.classList.add('walking');
    const walk = el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(1.25)`, opacity: 0 },
        { opacity: 1, offset: 0.08 },
        { transform: 'translate(0, 0) scale(1.25)', offset: 0.88 },
        { transform: 'translate(0, 0) scale(1)', opacity: 1 }, // sits down
      ],
      { duration, delay, easing: 'linear', fill: 'backwards' },
    );
    walk.onfinish = () => el.classList.remove('walking');
    return () => walk.cancel();
  }, []);
  return (
    <span className="spot guest-spot" style={{ '--x': `${x}px`, '--y': `${y}px` }}>
      <span ref={ref} className={`person p${order % 4}`} aria-hidden="true">
        <span style={{ rotate: `${turn + 180}deg` }}><i /><i /><b /><em /></span>
      </span>
    </span>
  );
}

export function Floor({ tables, manager, send }) {
  const door = useRef(null);
  const ready = useRef(false); // no walking for guests already there when the page opens
  useEffect(() => {
    ready.current = true;
  }, []);
  return (
    <div className="room">
      {[plantTl, plantTr, plantBl, plantBr, plantTop].map((src, i) => <img key={src} className={`plantimg at${i}`} src={src} alt="" />)}
      {[13.5, 48.4, 68.4, 84.5].map((x) => <span key={x} className="bulb" style={{ left: `${x}%` }} />)}
      <ul>
        {tables.map((t) => {
          const { width, round, chairs } = seats(t.capacity);
          const people = t.status === 'free' ? 0 : Math.min(t.party ?? chairs.length, chairs.length);
          return (
            <li key={t.id} className={t.status}>
              <div className="setting" style={{ width: width + 84 }}>
                {chairs.map((c, i) => (
                  <span className="spot" key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px` }}>
                    <span className="chair" style={{ rotate: `${c.turn}deg` }} />
                  </span>
                ))}
                <div className={round ? 'top round' : 'top'} style={{ width }}>
                  <b>{t.label}</b>
                  <small>{t.capacity} seats</small>
                </div>
                {chairs.slice(0, people).map((c, i) => (
                  <Guest key={i} {...c} order={i} door={door} ready={ready} />
                ))}
              </div>
              <span className="state">{t.status}</span>
              <div className="actions">
                {t.status === 'free' && <button className="ghost" onClick={() => send(`/tables/${t.id}/status`, { status: 'occupied' })}>Mark occupied</button>}
                {t.status === 'occupied' && <button className="ghost" onClick={() => send(`/tables/${t.id}/status`, { status: 'free' })}>Mark free</button>}
                {manager && t.status === 'free' && (
                  <button className="link" onClick={() => confirm(`Remove table ${t.label}?`) && send(`/tables/${t.id}`, undefined, 'DELETE')}>Remove</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="door" ref={door}>Entrance</div>
    </div>
  );
}
