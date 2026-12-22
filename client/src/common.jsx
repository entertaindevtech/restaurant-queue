import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';

export async function api(path, { body, method = body ? 'POST' : 'GET', session } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(session && { authorization: `Bearer ${session}` }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('No connection. Check the network and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed.'), { status: res.status });
  return data;
}

// Loads `path`, then reloads whenever the server says something changed or the connection returns.
export function useLive(path, session) {
  const [state, setState] = useState({ data: null, error: null, online: true });
  const load = useCallback(
    () =>
      api(path, { session }).then(
        (data) => setState((s) => ({ ...s, data, error: null })),
        (error) => setState((s) => ({ ...s, error })),
      ),
    [path, session],
  );
  useEffect(() => {
    load();
    const socket = io();
    socket.on('changed', load);
    socket.on('connect', () => (setState((s) => ({ ...s, online: true })), load()));
    socket.on('disconnect', () => setState((s) => ({ ...s, online: false })));
    const timer = setInterval(load, 30_000); // fallback, and keeps "waiting x min" fresh
    return () => (socket.disconnect(), clearInterval(timer));
  }, [load]);
  return { ...state, reload: load };
}

export function useRestaurant() {
  const [name, setName] = useState('');
  useEffect(() => {
    api('/info').then((i) => (setName(i.restaurant), (document.title = `${i.restaurant} · Queue`)), () => {});
  }, []);
  return name;
}

export const Brand = ({ name, sub }) => (
  <div className="brand">
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" />
      <path d="M11 7v7a2 2 0 0 0 2 2v9M15 7v7a2 2 0 0 1-2 2M13 7v7M21 25V7c-3 2-3 8-3 11h3" />
    </svg>
    <div>
      <strong>{name}</strong>
      {sub && <span>{sub}</span>}
    </div>
  </div>
);

export const minutesSince = (date) => Math.max(0, Math.floor((Date.now() - new Date(date)) / 60000));
export const clock = (date) => new Date(date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
