import { createRoot } from 'react-dom/client';
import { Join, Status } from './guest.jsx';
import { Staff } from './staff.jsx';
import { Tv } from './tv.jsx';
import './style.css';

const [, page, arg] = location.pathname.split('/');
const view =
  page === 'staff' ? <Staff /> : page === 'tv' ? <Tv /> : page === 'status' && arg ? <Status publicToken={arg} /> : <Join />;

createRoot(document.getElementById('root')).render(view);
