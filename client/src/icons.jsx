const F = { fill: 'currentColor', stroke: 'none' };
const P = {
  grid: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
  usersFill: <g {...F}><circle cx="9" cy="7.5" r="4" /><path d="M1.5 20c0-4.5 3.3-7 7.5-7s7.5 2.5 7.5 7Z" /><circle cx="17" cy="8" r="3.2" /><path d="M17.8 20c0-3-1-5.2-2.6-6.6 4-1 7.8 1.6 7.8 6.6Z" /></g>,
  userFill: <g {...F}><circle cx="12" cy="7" r="4.5" /><path d="M3.5 21c0-5 3.8-8 8.5-8s8.5 3 8.5 8Z" /></g>,
  userPlusFill: <><g {...F}><circle cx="9" cy="7" r="4.5" /><path d="M1 21c0-5 3.5-8 8-8s8 3 8 8Z" /></g><path d="M19.5 7v7M16 10.5h7" strokeWidth="2.6" /></>,
  tableFill: <><rect x="2" y="5" width="20" height="5" rx="2" {...F} /><path d="M6 11v9M18 11v9M9 14h6" strokeWidth="2.6" /></>,
  plusFill: <><circle cx="12" cy="12" r="11" {...F} /><path d="M12 7v10M7 12h10" stroke="#204728" strokeWidth="2.8" /></>,
  phoneFill: <path {...F} d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />,
  fork: <path d="M6 3v5a2.5 2.5 0 0 0 5 0V3M8.5 3v18M17 21V3c-2.5 2-3 6-2.5 10H17" />,
  leafFill: <><path {...F} d="M4 20C3 10 10 4 21 4c0 11-6 18-17 16Z" /><path d="M2 22 13 11" /></>,
  heart: <path {...F} d="M12 21C-3 11 5-1 12 6c7-7 15 5 0 15Z" />,
  users: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  user: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>,
  userPlus: <><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><path d="M20 8v6M23 11h-6" /></>,
  table: <><rect x="2" y="6" width="20" height="4" rx="1" /><path d="M5 10v9M19 10v9M12 10v6" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  phone: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />,
  tv: <><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></>,
  logout: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  plusCircle: <><circle cx="12" cy="12" r="10" /><path d="M12 8v8M8 12h8" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  bell: <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" />,
  bellOff: <><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" /><path d="M2 2l20 20" /></>,
  megaphone: <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1ZM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12" />,
  smile: <><circle cx="12" cy="12" r="10" /><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  phoneQr: <><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M12 18h.01" /></>,
};

export const Icon = ({ name, size = 22 }) => (
  <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>
);

// Decorative foliage; the parent positions and rotates it.
export const Leaf = ({ className }) => (
  <svg className={`leafdeco ${className ?? ''}`} viewBox="0 0 100 100" aria-hidden="true">
    <path d="M8 94C6 50 34 12 92 6 92 56 62 92 8 94Z" />
    <path d="M8 94 62 38" className="vein" />
  </svg>
);

// Small leafy twig used as a corner ornament.
export const Sprig = () => (
  <svg className="sprig" viewBox="0 0 60 70" aria-hidden="true">
    <path d="M14 68Q24 40 44 12" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M44 12C42 2 50 0 57 1c0 9-4 14-13 11ZM34 27c-13-2-15-11-14-18 10 2 16 7 14 18ZM34 29c3-11 13-13 22-11-3 10-11 14-22 11ZM24 46C11 46 7 38 6 31c11 0 18 5 18 15ZM24 49c4-10 13-11 21-9-3 9-11 12-21 9Z" fill="currentColor" />
  </svg>
);
