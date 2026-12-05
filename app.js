// Scan2Find client: hash router + fetch calls to the API gateway. No framework.
const $ = (s, r = document) => r.querySelector(s), root = $('#root'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let me = null, timer = null, scanner = null;
const theme = { get: () => localStorage.getItem('s2f-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  set(t) { localStorage.setItem('s2f-theme', t); document.documentElement.dataset.theme = t; } };
document.documentElement.dataset.theme = theme.get();

/* ---------- helpers ---------- */
async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}
function toast(msg, ok = true) { const t = $('#toast'); t.textContent = msg; t.className = ok ? '' : 'bad'; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3200); }
const safe = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, false); } };
const t12 = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const dLabel = d => new Date(d + 'T00:00').toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' });
const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3);
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const STATE = { class: 'In class', available: 'Available', reserved: 'Reserved', occupied: 'Occupied', closed: 'Closed', completed: 'Completed', cancelled: 'Cancelled', no_show: 'No-show' };
const pill = s => `<span class="pill ${s}">${STATE[s] || s}</span>`;
const DEPTS = ['College of Computer Studies', 'College of Engineering', 'College of Business', 'College of Education'];

const ICON = {
  building: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
  dash: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  door: '<path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18M15 12v.01"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2.2.6 3.5 2.6 3.5 5.5"/>',
  log: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  chev: '<path d="m15 18-6-6 6-6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  projector: '<rect x="3" y="8" width="18" height="9" rx="2"/><circle cx="15" cy="12.5" r="2.5"/><path d="M7 20v-3M17 20v-3"/>',
  board: '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20l2-4M16 20l-2-4M7 9h6"/>',
  speaker: '<rect x="6" y="3" width="12" height="18" rx="2"/><circle cx="12" cy="15" r="3"/><path d="M12 7h.01"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="m8 21 4-4 4 4"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  table: '<path d="M3 9h18M5 9v10M19 9v10M3 9l2-4h14l2 4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  bell: '<path d="M6 17v-6a6 6 0 1 1 12 0v6l1.5 2h-15zM10 21h4"/>', image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 16-5-5-8 8"/>',
  timetable: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M9 4v17M15 4v17M3 15h18"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M14 21h3M21 17v4"/>'
};
const ic = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24">${ICON[n]}</svg>`;
const resIcon = n => /pc|computer/i.test(n) ? 'monitor' : /projector/i.test(n) ? 'projector' : /white|board/i.test(n) ? 'board' : /sound|speaker|audio/i.test(n) ? 'speaker'
  : /tv|smart/i.test(n) ? 'tv' : /camera/i.test(n) ? 'camera' : /table|bench|drafting/i.test(n) ? 'table' : 'check';
const dur = m => m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''}` : `${m}m`;

/* ---------- v5 helpers: Manila clock, countdowns, skeletons, empty states, dialogs ---------- */
const MANILA = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
function manilaNow() { const p = Object.fromEntries(MANILA.formatToParts(new Date()).map(x => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, secs: +p.hour * 3600 + +p.minute * 60 + +p.second }; }
const CHECK = { early: 15 };   // keep in sync with RULES.EARLY_MIN in database/db.js. The release deadline comes from each reservation (confirm_by).
const byTime = b => (b.confirm_by ? String(b.confirm_by).slice(11, 16) : b.start_time);
const mmss = s => { s = Math.max(0, Math.floor(s)); return s >= 3600 ? `${Math.floor(s / 3600)}h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}m` : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
// phase of a reservation right now: wait (check-in not open yet) | go (scan within the window) | late (released) | later (another day)
function phase(date, start, by) {
  const n = manilaNow(), st = toMin(start) * 60, dl = toMin(by || start) * 60;
  if (date > n.date) return { k: 'later' }; if (date < n.date) return { k: 'late', left: 0 };
  if (n.secs < st - CHECK.early * 60) return { k: 'wait', left: st - CHECK.early * 60 - n.secs };
  if (n.secs < dl) return { k: 'go', left: dl - n.secs };
  return { k: 'late', left: 0 };
}
const cdSpan = (date, start, big, by = '') => `<span class="cd${big ? ' cdn' : ''}" data-date="${date}" data-start="${start}" data-by="${by}"></span>`;
function updateCountdowns() {
  document.querySelectorAll('.cd[data-start]').forEach(el => {
    const p = phase(el.dataset.date, el.dataset.start, el.dataset.by);
    const txt = p.k === 'later' ? `Starts ${dLabel(el.dataset.date)}` : p.k === 'wait' ? `Check-in opens in ${mmss(p.left)}` : p.k === 'go' ? `Check in within ${mmss(p.left)} left` : 'Released: not checked in in time';
    el.textContent = el.classList.contains('cdn') ? (p.k === 'go' || p.k === 'wait' ? mmss(p.left) : p.k === 'later' ? dLabel(el.dataset.date) : '00:00') : txt;
    el.classList.toggle('warn', p.k === 'go' && p.left <= 300); el.classList.toggle('late', p.k === 'late');
    const box = el.closest('.cdbox'); if (box) { box.classList.toggle('warn', p.k === 'go' && p.left <= 300); box.classList.toggle('late', p.k === 'late');
      $('.lab', box).textContent = p.k === 'wait' ? 'Check-in opens in' : p.k === 'go' ? 'Check in within' : p.k === 'late' ? 'This reservation was released' : 'Your reservation starts'; }
  });
  document.querySelectorAll('.alert [data-dl]').forEach(el => { const left = toMin(el.dataset.dl) * 60 - manilaNow().secs; el.textContent = mmss(left); });
}
setInterval(updateCountdowns, 1000);

const skRooms = n => Array.from({ length: n }, () => '<article class="card room sk"><div class="rhead"></div><div class="rbody"><div class="b w60"></div><div class="b w40"></div><div class="b lg"></div><div class="b"></div></div></article>').join('');
const skRows = n => Array.from({ length: n }, () => '<div class="card sk" style="margin-bottom:12px"><div class="b w40"></div><div class="b"></div></div>').join('');
const ILL = {   // small friendly illustrations for empty states
  door: '<g class="float"><rect class="f" x="42" y="14" width="66" height="84" rx="8"/><rect class="g" x="52" y="24" width="46" height="64" rx="4"/><circle class="a" cx="90" cy="58" r="4"/></g><path class="s" d="M20 108h110"/><circle class="s" cx="30" cy="40" r="10"/><path class="s" d="m37 47 8 8"/>',
  calendar: '<g class="float"><rect class="f" x="30" y="22" width="90" height="76" rx="10"/><path class="a" d="M30 32a10 10 0 0 1 10-10h70a10 10 0 0 1 10 10v10H30z"/><rect class="g" x="42" y="54" width="18" height="14" rx="3"/><rect class="g" x="66" y="54" width="18" height="14" rx="3"/><rect class="a" x="90" y="54" width="18" height="14" rx="3" opacity=".5"/><rect class="g" x="42" y="74" width="18" height="14" rx="3"/></g><path class="s" d="M54 14v14M96 14v14"/>',
  scan: '<g class="float"><rect class="f" x="40" y="20" width="70" height="70" rx="10"/><rect class="a" x="52" y="32" width="18" height="18" rx="3"/><rect class="a" x="80" y="32" width="18" height="18" rx="3"/><rect class="a" x="52" y="60" width="18" height="18" rx="3"/><rect class="g" x="80" y="60" width="8" height="8"/><rect class="g" x="90" y="70" width="8" height="8"/></g><path class="s" d="M28 40v-14h14M122 40v-14h-14M28 74v14h14M122 74v14h-14"/>',
  chart: '<g class="float"><rect class="g" x="36" y="62" width="16" height="34" rx="3"/><rect class="a" x="62" y="40" width="16" height="56" rx="3"/><rect class="g" x="88" y="52" width="16" height="44" rx="3"/></g><path class="s" d="M26 102h98"/>'
};
const emptyState = (kind, title, text, action = '') => `<div class="emptyx"><svg class="ill" viewBox="0 0 150 120">${ILL[kind] || ILL.door}</svg><h3>${title}</h3><p>${text}</p>${action}</div>`;
dlg.addEventListener('close', () => { dlg.className = ''; });
function openDlg(html, cls = '') { dlg.className = cls; dlg.innerHTML = html; dlg.showModal(); }
const DEPT_BG = { 'College of Computer Studies': 'linear-gradient(135deg,#00698C,#0e8fb8)', 'College of Engineering': 'linear-gradient(135deg,#292823,#5a5850)',
  'College of Business': 'linear-gradient(135deg,#00526e,#2f86a3)', 'College of Education': 'linear-gradient(135deg,#3b3a35,#00698C)' };
function resizePhoto(file, w = 640, h = 360) {   // crop to 16:9 and compress in the browser so uploads stay small
  return new Promise((ok, no) => { const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), k = Math.max(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k;
      x.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', .78)); };
    img.onerror = () => no(new Error('That file is not a readable image.')); img.src = url; });
}

const NAV_USER = [['rooms', 'Rooms', 'building'], ['map', 'Campus map', 'map'], ['schedule', 'Schedule', 'timetable'], ['reservations', 'My reservations', 'calendar'], ['scan', 'Scan QR', 'scan'], ['help', 'How it works', 'help']];
const NAV_ADMIN = [['admin', 'Dashboard', 'dash'], ['admin/map', 'Campus map', 'map'], ['admin/rooms', 'Manage rooms', 'door'], ['admin/reservations', 'Reservations', 'calendar'], ['admin/classes', 'Class schedule', 'timetable'], ['admin/users', 'Users', 'users'], ['admin/logs', 'Check-in logs', 'log']];

/* ---------- login (ID only, no sign-up) ---------- */
const tileXY = (lat, lng, z) => { const n = 2 ** z, r = lat * Math.PI / 180; return { x: Math.floor((lng + 180) / 360 * n), y: Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n) }; };
function loginBackdrop() {   // a mosaic of real satellite tiles of the campus; it falls back to the gradient when offline
  const z = 17, c = tileXY(UEP[0], UEP[1], z); let h = '';
  for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) h += `<img alt="" loading="lazy" src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${c.y + dy}/${c.x + dx}" onerror="this.style.visibility='hidden'">`;
  return `<div class="lgbg" aria-hidden="true"><div class="tiles">${h}</div></div>`;
}
function renderLogin() {
  stopScanner(); clearInterval(timer); window._refresh = null; if (window._cleanup) { window._cleanup(); window._cleanup = null; }
  root.innerHTML = `<div class="lgx">${loginBackdrop()}<div class="lgshade"></div>
    <section class="lghero"><div class="lgbrand rise" style="--d:.05s"><span class="logo">${ic('qr')}</span><span>Scan2Find</span></div>
      <div class="lgcopy"><p class="lgkick rise" style="--d:.12s">University of Eastern Philippines</p>
        <h1 class="lgttl rise" style="--d:.2s">Find a free room.<br><em>Scan to claim it.</em></h1>
        <p class="lgsub rise" style="--d:.34s">See every room on the campus map in real time, reserve a slot, and confirm you are there with one QR scan.</p>
        <div class="lgfeat rise" style="--d:.48s"><span>${ic('map')}Live campus map</span><span>${ic('qr')}QR check-in</span><span>${ic('timetable')}Class schedules</span></div></div>
      <div class="lgfloat" aria-hidden="true"><div class="fc a"><i class="dot available"></i><b>IT-101</b><span>Available</span></div><div class="fc b"><i class="dot reserved"></i><b>CS-201</b><span>Reserved</span></div><div class="fc c"><i class="dot occupied"></i><b>ENG-301</b><span>Occupied</span></div></div>
      <p class="lgcredit rise" style="--d:.6s">SIA 101 Mini-Capstone · Group F4 · Pinuela, Pajanostan, Ampuan, Comia</p></section>
    <section class="lgcard-wrap"><form id="lf" class="lgcard rise" style="--d:.25s"><span class="logo lgcl">${ic('qr')}</span><h2>Welcome back</h2><span class="muted">Enter your ID and name. No password or sign-up needed.</span>
      <label class="field idbox"><span>Student / Teacher ID</span><input name="schoolId" placeholder="242680" autocomplete="off" autofocus required></label>
      <label class="field"><span>Your name</span><input name="name" id="nm" placeholder="Juan Dela Cruz" autocomplete="name" maxlength="60"></label>
      <div class="err" id="lerr"></div><button class="btn block">Continue</button>
      <div class="phonebox" id="phone" hidden></div></form></section></div>`;
  showPhoneLink();
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    try { me = await api('/auth/login', 'POST', { schoolId: $('[name=schoolId]').value, name: $('#nm').value });
      shell();   // build the shell first, then navigate (avoids rendering a page before its container exists)
      const target = me.role === 'admin' ? '#/admin' : '#/rooms';
      if (location.hash.startsWith('#/checkin/') || location.hash === target) route(); else location.hash = target; }
    catch (x) { $('#lerr').textContent = x.message; }
  };
}

async function showPhoneLink() {   // on a computer: show a QR + link so phones on the same Wi-Fi (or the public link) can open the app
  if (innerWidth <= 860) return;
  try {
    const n = await api('/network'), box = $('#phone'); if (!box) return;
    box.hidden = false;
    box.innerHTML = `<img src="${n.image}" alt="QR code to open Scan2Find on a phone"><div><b>Open on your phone</b><span>${n.local ? 'Connect the phone to the same Wi-Fi, then scan or type:' : 'Scan with your phone camera or open:'}</span><code>${esc(n.url)}</code></div>`;
  } catch {}
}

/* ---------- shell with the collapsible left nav ---------- */
function shell() {
  const open = localStorage.getItem('s2f-nav') !== 'closed' && innerWidth > 860;
  const items = me.role === 'admin' ? NAV_ADMIN : NAV_USER;
  root.innerHTML = `<div class="shell ${open ? 'open' : ''}" id="shell">
    <aside class="sidebar"><div class="sb-head"><span class="logo">${ic('qr')}</span><span class="fade">Scan2Find</span></div>
      <nav class="menu" id="menu"><span class="bubble" id="bubble"></span>
        ${items.map(([id, label, icon]) => `<a class="nav-item" href="#/${id}" data-id="${id}" data-tip="${label}"><span class="ic">${ic(icon)}</span><span class="lbl fade">${label}</span></a>`).join('')}</nav>
      <div class="sb-foot">
        <button class="nav-item" id="thm" data-tip="Dark mode"><span class="ic">${ic(theme.get() === 'dark' ? 'sun' : 'moon')}</span><span class="lbl fade">${theme.get() === 'dark' ? 'Light mode' : 'Dark mode'}</span></button>
        <button class="nav-item collapse" id="tog" data-tip="Expand menu"><span class="ic">${ic('chev')}</span><span class="lbl fade">Collapse menu</span></button>
        <button class="nav-item" id="out" data-tip="Log out"><span class="ic">${ic('out')}</span><span class="lbl fade">Log out</span></button>
        <div class="who"><span class="avatar">${esc(me.name.replace(/^Prof\.\s*/, '')[0])}</span><span class="fade"><b>${esc(me.name)}</b><small>${esc(me.school_id)} · ${me.role}</small></span></div>
      </div></aside>
    <div class="scrim" id="scrim"></div>
    <nav class="bottombar" id="bbar"><span class="bb-bubble" id="bbub"></span>${items.map(([id, label, icon]) => `<a class="bb-item" href="#/${id}" data-id="${id}"><span class="bb-ic">${ic(icon)}</span><span class="bb-lbl">${label.replace('My reservations', 'Reservations').replace('Check-in logs', 'Logs').replace('Class schedule', 'Classes').replace('How it works', 'Help').replace('Manage rooms', 'Rooms').replace('Campus map', 'Map')}</span></a>`).join('')}</nav>
    <main class="main" id="view"><div class="mbar"><span class="logo">${ic('qr')}</span><b>Scan2Find</b><button id="thm2" aria-label="Toggle theme">${ic(theme.get() === 'dark' ? 'sun' : 'moon')}</button><button id="out2" aria-label="Log out">${ic('out')}</button><span class="avatar">${esc(me.name.replace(/^Prof\.\s*/, '')[0])}</span></div><div id="pg"></div></main></div>`;
  const sh = $('#shell'), setOpen = o => { sh.classList.toggle('open', o); localStorage.setItem('s2f-nav', o ? 'open' : 'closed'); $('#tog').dataset.tip = o ? 'Collapse menu' : 'Expand menu'; setTimeout(moveBubble, 420); };
  const flip = () => { const d = theme.get() === 'dark'; theme.set(d ? 'light' : 'dark');
    $('#thm').innerHTML = `<span class="ic">${ic(d ? 'moon' : 'sun')}</span><span class="lbl fade">${d ? 'Dark mode' : 'Light mode'}</span>`; $('#thm').dataset.tip = d ? 'Dark mode' : 'Light mode'; $('#thm2').innerHTML = ic(d ? 'moon' : 'sun'); };
  $('#thm').onclick = flip; $('#thm2').onclick = flip;
  $('#tog').onclick = () => setOpen(!sh.classList.contains('open'));
  $('#scrim').onclick = () => setOpen(false);
  const logout = safe(async () => { await api('/auth/logout', 'POST'); if (es) { es.close(); es = null; } me = null; notes = []; renderAlerts(); location.hash = '#/'; renderLogin(); });
  $('#out').onclick = logout; $('#out2').onclick = logout;
  pollNotes(); live();
  root.querySelectorAll('.nav-item[href]').forEach(a => a.addEventListener('click', () => { if (innerWidth <= 860) sh.classList.remove('open'); }));
}
function moveBubble() {
  const a = $('.nav-item.active'), b = $('#bubble');
  if (b) { if (!a) b.style.opacity = 0; else { b.style.opacity = 1; b.style.transform = `translateY(${a.offsetTop}px)`; } }
  const m = $('.bb-item.active'), mb = $('#bbub');   // mobile bottom bar: the raised circle slides under the active icon
  if (mb) { if (!m) mb.style.opacity = 0; else { mb.style.opacity = 1; mb.style.transform = `translateX(${m.offsetLeft + m.offsetWidth / 2 - 28}px)`; } }
}
function setActive(id) {
  root.querySelectorAll('.nav-item[data-id],.bb-item[data-id]').forEach(a => a.classList.toggle('active', a.dataset.id === id));
  moveBubble();
}
function page(title, sub, html, right = '') {
  $('#pg').innerHTML = `<div class="topbar"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</div>${html}`;
}
const clockHtml = () => `<div class="clock" id="clock">--:--</div>`;
function tick(now) { const c = $('#clock'); if (c && now) c.textContent = `${dLabel(now.date)} · ${t12(now.time)}`; }

/* ---------- router ---------- */
let routeSeq = 0;
async function route() {
  if (!me) return renderLogin();
  const rid = ++routeSeq;
  stopScanner(); clearInterval(timer); window._refresh = null; if (window._cleanup) { window._cleanup(); window._cleanup = null; }
  const h = location.hash.replace(/^#\/?/, '');
  if (h.startsWith('checkin/')) { setActive(''); return pageCheckin(h.split('/')[1]); }
  if (h.startsWith('reserved/') && me.role !== 'admin') { setActive('reservations'); return pageReserved(+h.split('/')[1]); }
  const admin = me.role === 'admin';
  let id = h || (admin ? 'admin' : 'rooms');
  if (admin && !id.startsWith('admin') && id !== 'help') id = 'admin';
  if (!admin && id.startsWith('admin')) id = 'rooms';
  setActive(id);
  const fn = { rooms: pageRooms, map: pageMap, 'admin/map': pageMap, schedule: pageSchedule, reservations: pageReservations, scan: pageScan, help: pageHelp, admin: pageDash,
    'admin/rooms': pageAdminRooms, 'admin/reservations': pageAdminBookings, 'admin/classes': pageAdminClasses, 'admin/users': pageAdminUsers, 'admin/logs': pageLogs }[id] || pageRooms;
  try { await fn(); } catch (e) { if (rid === routeSeq) toast(e.message, false); }
  if (rid !== routeSeq) clearInterval(timer);   // a newer navigation took over; drop this page's refresh timer
}

/* ---------- rooms (students + teachers) ---------- */
let rf = { q: '', dept: '', state: 'all', building: '', free: false };
async function pageRooms() {
  const draw = async () => {
    const { now, rooms } = await api('/rooms');
    tick(now); window._rooms = rooms; window._now = now;
    const list = rooms.filter(r => (rf.state === 'all' || r.state === rf.state) && (!rf.dept || r.department === rf.dept)
      && (!rf.free || r.freeMin >= 60) && (!rf.building || r.building === rf.building) && (!rf.q || `${r.code} ${r.name} ${r.building}`.toLowerCase().includes(rf.q.toLowerCase())));
    const n = st => rooms.filter(r => r.state === st).length;
    $('#sum').innerHTML = `<div class="sumcard"><b style="color:var(--ok)">${n('available')}</b><span>available now</span></div><div class="sumcard"><b style="color:var(--warn)">${n('reserved')}</b><span>reserved</span></div><div class="sumcard"><b style="color:var(--bad)">${n('occupied')}</b><span>occupied</span></div><div class="sumcard"><b style="color:var(--dept)">${n('class')}</b><span>in class</span></div><div class="sumcard"><b>${rooms.length}</b><span>rooms in total</span></div>`
      + (rf.building ? `<button class="btn ghost s" id="clrb">${esc(rf.building)} ✕</button>` : '');
    if ($('#clrb')) $('#clrb').onclick = () => { rf.building = ''; draw(); };
    $('#grid').innerHTML = list.length ? list.map(roomCard).join('') : `<div class="card" style="grid-column:1/-1">${emptyState('door', 'No rooms match your filters', 'Try another department, or switch off “Free for 1h+”.', '<button class="btn ghost" id="clrf">Clear filters</button>')}</div>`;
    if ($('#clrf')) $('#clrf').onclick = () => { rf = { q: '', dept: '', state: 'all', building: '', free: false }; pageRooms(); };
    $('#grid').querySelectorAll('[data-book]').forEach(b => b.onclick = () => bookDialog(+b.dataset.book, now));
  };
  page('Rooms', 'Live availability across all departments.', `
    <div class="sumrow" id="sum"></div>
    <div class="filters"><input id="q" placeholder="Search room or building" value="${esc(rf.q)}">
      <select id="dept"><option value="">All departments</option>${DEPTS.map(d => `<option ${rf.dept === d ? 'selected' : ''}>${d}</option>`).join('')}</select>
      <div class="seg"><button id="free" class="${rf.free ? 'on' : ''}">Free for 1h+</button></div>
      <div class="seg" id="seg">${['all', 'available', 'reserved', 'occupied', 'class'].map(s => `<button data-s="${s}" class="${rf.state === s ? 'on' : ''}">${s === 'all' ? 'All' : STATE[s]}</button>`).join('')}</div></div>
    <div class="grid" id="grid">${skRooms(6)}</div>`, clockHtml());
  $('#q').oninput = e => { rf.q = e.target.value; draw(); };
  $('#dept').onchange = e => { rf.dept = e.target.value; draw(); };
  $('#free').onclick = e => { rf.free = !rf.free; e.target.classList.toggle('on', rf.free); draw(); };
  $('#seg').onclick = e => { const s = e.target.dataset.s; if (!s) return; rf.state = s; root.querySelectorAll('#seg button').forEach(b => b.classList.toggle('on', b.dataset.s === s)); draw(); };
  await draw(); window._refresh = draw; timer = setInterval(() => draw().catch(() => {}), 20000);
}
function timeline(r) {   // busy hours 7 AM - 9 PM, with a marker for the current time
  const O = 420, C = 1260, pc = m => Math.max(0, Math.min(100, (m - O) / (C - O) * 100)), n = window._now ? toMin(window._now.time) : null;
  return `<div class="tl" title="Today's schedule">${(r.slots || []).map(b => `<i class="${b.status}" style="left:${pc(toMin(b.start_time))}%;width:${pc(toMin(b.end_time)) - pc(toMin(b.start_time))}%"></i>`).join('')}${n !== null && n >= O && n <= C ? `<b style="left:${pc(n)}%"></b>` : ''}</div>
    <div class="tlab"><span>7 AM</span><span>12 PM</span><span>5 PM</span><span>9 PM</span></div>`;
}
function roomCard(r) {
  let live = `<span class="muted">Free for <b>${dur(r.freeMin)}</b> from now.</span>`;
  if (r.state === 'class') live = `In class: <b>${esc(r.class_now.subject)}</b>${r.class_now.section ? ' · ' + esc(r.class_now.section) : ''} until <b>${t12(r.class_now.end_time)}</b>`;
  else if (r.current) live = r.state === 'occupied' ? `In use until <b>${t12(r.current.end_time)}</b>${r.current.mine ? ' · your session' : r.current.booked_by ? ' · ' + esc(r.current.booked_by) : ''}` : `${r.current.mine ? '<b>Your reservation</b>' : 'Reserved'} (${t12(r.current.start_time)}–${t12(r.current.end_time)}), waiting for QR scan.`;
  else if (r.state === 'closed') live = '<span class="muted">Closed for maintenance.</span>';
  if (r.next && r.state !== 'closed') live += `<br><span class="muted">Next: ${t12(r.next.start_time)}–${t12(r.next.end_time)}</span>`;
  if (r.class_next && r.state !== 'closed' && r.state !== 'class') live += `<br><span class="muted">Class at ${t12(r.class_next.start_time)}: ${esc(r.class_next.subject)}</span>`;
  const bg = DEPT_BG[r.department] || 'linear-gradient(135deg,#00698C,#0e8fb8)';
  return `<article class="card room"><div class="rhead" style="--hg:${bg}">${r.has_photo ? `<img loading="lazy" alt="" src="/api/rooms/${r.id}/photo?v=${r.photo_v}">` : `<span class="bi">${ic('building')}</span><span class="wm">${esc(r.code.split('-').pop())}</span>`}
    <div class="row">${pill(r.state)}<span class="code">${esc(r.code)}</span></div></div><div class="rbody">
    <h3>${esc(r.name)}</h3><span class="muted sm">${esc(r.building)} · Floor ${r.floor}</span>
    <div><span class="dept">${esc(r.department)}</span></div>
    <div class="chips"><span class="chip" title="Capacity">${ic('users', 's')}${r.capacity} seats</span>${(r.resources || '').split(',').filter(x => x.trim()).map(x => `<span class="chip">${ic(resIcon(x), 's')}${esc(x.trim())}</span>`).join('')}</div>
    <div class="live" style="margin-top:12px">${live}</div>${timeline(r)}
    <button class="btn" data-book="${r.id}" ${r.state === 'closed' ? 'disabled' : ''}>${r.state === 'closed' ? 'Unavailable' : 'Reserve a time'}</button></div></article>`;
}
function bookDialog(id, now) {
  const r = window._rooms.find(x => x.id === id), m = Math.ceil((toMin(now.time) + 1) / 5) * 5;
  const s0 = hm(Math.min(m, 20 * 60)), e0 = hm(Math.min(m + 60, 21 * 60));
  const O = 420, STEP = 30, N = 28;   // 7:00 to 21:00 in 30-minute cells
  let busy = [], drag = null;
  openDlg(`<form id="bf"><h2>Reserve ${esc(r.code)}</h2><span class="muted sm">${esc(r.name)} · ${esc(r.building)}</span>
    <label class="field" style="margin-top:14px"><span>Date</span><input type="date" name="date" min="${now.date}" value="${now.date}" required></label>
    <div class="tp"><div class="tp-head"><b>Drag across the free hours you need</b><span class="muted sm" id="tpnote"></span></div>
      <div class="tp-grid" id="tp"></div>
      <div class="tp-key"><span><i style="background:var(--okbg);border:1px solid var(--ok)"></i>Free</span><span><i style="background:var(--blue)"></i>Your pick</span><span><i style="background:var(--blue);opacity:.55"></i>Class</span><span><i style="background:var(--warnbg);border:1px solid var(--warn)"></i>Reserved</span><span><i style="background:var(--offbg)"></i>Past</span></div>
      <div class="tp-sum" id="tpsum"></div>
      <div class="tp-chips" id="tpchips">${[30, 60, 90, 120, 180].map(d => `<button type="button" data-d="${d}">${dur(d)}</button>`).join('')}<span class="muted sm" style="align-self:center">quick length</span></div></div>
    <details class="manual"><summary>Type the times instead</summary><div class="row2"><label class="field"><span>Start</span><input type="time" name="start" min="07:00" max="21:00" step="300" value="${s0}" required></label>
    <label class="field"><span>End</span><input type="time" name="end" min="07:00" max="21:00" step="300" value="${e0}" required></label></div></details>
    <label class="field"><span>Purpose</span><input name="purpose" maxlength="80" placeholder="e.g. Midterm review session" required></label>
    <div class="foot"><button type="button" class="btn ghost" id="cx">Cancel</button><button class="btn">Reserve</button></div></form>`, 'wide');
  const F = dlg.querySelector('#bf'), grid = $('#tp', dlg), isToday = () => F.date.value === now.date, nowM = toMin(now.time);
  const cellOf = i => ({ s: O + i * STEP, e: O + (i + 1) * STEP });
  const hit = i => busy.find(b => toMin(b.start_time) < cellOf(i).e && toMin(b.end_time) > cellOf(i).s);
  const isPast = i => isToday() && cellOf(i).e <= nowM;
  const free = i => i >= 0 && i < N && !hit(i) && !isPast(i);
  const paint = () => {
    const S = F.start.value ? toMin(F.start.value) : 0, E = F.end.value ? toMin(F.end.value) : 0;
    const row = h => { const i = (h - 7) * 2, c = k => { const b = hit(i + k), past = isPast(i + k), sel = !b && !past && cellOf(i + k).s < E && cellOf(i + k).e > S;
        const cls = ['tc', sel ? 'sel' : '', b ? (b.status === 'class' ? 'class' : b.mine ? 'mine' : b.status) : '', past ? 'past' : '', b || past ? 'x' : ''].join(' ');
        const tip = b ? (b.status === 'class' ? `Class: ${b.subject}${b.section ? ' · ' + b.section : ''} (${t12(b.start_time)}–${t12(b.end_time)})` : `${b.mine ? 'Your reservation' : 'Reserved'} ${t12(b.start_time)}–${t12(b.end_time)}`) : past ? 'Already passed' : t12(hm(cellOf(i + k).s));
        return `<div class="${cls}" data-i="${i + k}" title="${esc(tip)}"></div>`; };
      return `<div class="tp-row"><span>${t12(hm(h * 60)).replace(':00', '')}</span>${c(0)}${c(1)}</div>`; };
    const col = (a, z) => `<div class="tp-col">${Array.from({ length: z - a }, (_, k) => row(a + k)).join('')}</div>`;
    grid.innerHTML = col(7, 14) + col(14, 21);
    const ok = S && E && E > S, len = E - S;
    $('#tpsum', dlg).textContent = ok ? `${t12(hm(S))} – ${t12(hm(E))} · ${dur(len)}` : 'Pick a start and an end';
  };
  const setRange = (a, z) => { const lo = Math.min(a, z), hi = Math.max(a, z); let s = O + lo * STEP; if (isToday()) s = Math.max(s, Math.ceil((nowM + 1) / 5) * 5);
    F.start.value = hm(s); F.end.value = hm(O + (hi + 1) * STEP); paint(); };
  const cellAt = e => { const el = document.elementFromPoint(e.clientX, e.clientY); const c = el && el.closest && el.closest('.tc'); return c ? +c.dataset.i : null; };
  grid.onpointerdown = e => { const i = cellAt(e); if (i === null || !free(i)) return; drag = { a: i, z: i }; grid.setPointerCapture(e.pointerId); setRange(i, i); };
  grid.onpointermove = e => { if (!drag) return; const j = cellAt(e); if (j === null) return; let z = drag.a;   // extend one cell at a time and stop at the first busy cell
    const dir = j >= drag.a ? 1 : -1; for (let k = drag.a; dir > 0 ? k <= j : k >= j; k += dir) { if (!free(k)) break; z = k; } drag.z = z; setRange(drag.a, z); };
  grid.onpointerup = grid.onpointercancel = () => { drag = null; };
  $('#tpchips', dlg).onclick = e => { const d = +e.target.dataset.d; if (!d || !F.start.value) return toast('Pick a start time first.', false); const S = toMin(F.start.value);
    const first = Math.floor((S - O) / STEP); let last = first; for (let k = first; cellOf(k).s < S + d && k < N; k++) { if (!free(k) && k !== first) break; last = k; } setRange(first, last); };
  F.start.oninput = F.end.oninput = paint;
  const load = safe(async () => { busy = await api(`/rooms/${id}/schedule?date=${F.date.value}`); paint();
    $('#tpnote', dlg).textContent = busy.length ? `${busy.length} busy block${busy.length > 1 ? 's' : ''} that day` : 'Nothing booked that day'; });
  paint(); load(); F.date.onchange = () => { load(); }; $('#cx').onclick = () => dlg.close();
  F.onsubmit = safe(async ev => {
    ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    const b = await api('/bookings', 'POST', { roomId: id, date: f.date, start: f.start, end: f.end, purpose: f.purpose });
    dlg.close(); location.hash = '#/reserved/' + b.id;
  });
}

/* ---------- weekly class schedule (read-only view for teachers, students and the admin dashboard) ---------- */
function weekGrid(rows, now) {
  const O = 420, PX = 40 / 60, today = now ? (new Date(now.date + 'T00:00:00').getDay() || 7) : 0;
  return `<div class="tablewrap"><div class="week"><div></div>${WD.map((d, i) => `<div class="hd ${i + 1 === today ? 'today' : ''}">${d}</div>`).join('')}
    <div class="axis">${Array.from({ length: 15 }, (_, k) => `<span style="top:${k * 40}px">${t12(hm((7 + k) * 60)).replace(':00', '')}</span>`).join('')}</div>
    ${WD.map((_, di) => `<div class="day ${di + 1 === today ? 'today' : ''}">${rows.filter(c => c.day === di + 1).map(c => `<button class="cblk" data-id="${c.id}" style="top:${(toMin(c.start_time) - O) * PX}px;height:${(toMin(c.end_time) - toMin(c.start_time)) * PX - 2}px"><b>${esc(c.subject)}</b>${esc(c.section)}<br><small>${t12(c.start_time)}–${t12(c.end_time)}</small></button>`).join('')}</div>`).join('')}</div></div>`;
}
function addClassDialog(rooms, cur, done) {   // teachers (and the admin) add a weekly class from the Schedule page
  openDlg(`<form id="cf"><h2>Add class</h2><span class="muted sm">Repeats every week on the days you tick. Nobody can reserve the room during it.</span>
    <label class="field"><span>Room</span><select name="roomId">${rooms.map(r => `<option value="${r.id}" ${r.id === cur ? 'selected' : ''}>${esc(r.code)} · ${esc(r.name)}</option>`).join('')}</select></label>
    <div class="row2"><label class="field"><span>Subject</span><input name="subject" placeholder="IT 201 Data Structures" required></label><label class="field"><span>Section</span><input name="section" placeholder="CS2A"></label></div>
    <label class="field"><span>Instructor</span><input name="instructor" value="${esc(me.role === 'teacher' ? me.name : '')}" placeholder="Prof. Name"></label>
    <div class="field"><span>Days</span><div class="daychk">${WD.map((d, i) => `<label><input type="checkbox" name="d" value="${i + 1}"><span>${d}</span></label>`).join('')}</div></div>
    <div class="row2"><label class="field"><span>Start</span><input type="time" name="start" value="08:00" required></label><label class="field"><span>End</span><input type="time" name="end" value="09:30" required></label></div>
    <div class="row2"><label class="field"><span>Semester starts (optional)</span><input type="date" name="termStart"></label><label class="field"><span>Semester ends (optional)</span><input type="date" name="termEnd"></label></div>
    <div class="foot"><button type="button" class="btn ghost" id="cx">Cancel</button><button class="btn">Save class</button></div></form>`);
  $('#cx').onclick = () => dlg.close();
  $('#cf').onsubmit = safe(async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), days = [...e.target.querySelectorAll('[name=d]:checked')].map(x => +x.value);
    await api('/schedule', 'POST', { roomId: +f.roomId, subject: f.subject, section: f.section, instructor: f.instructor, days, start: f.start, end: f.end, termStart: f.termStart, termEnd: f.termEnd });
    sessionStorage.setItem('s2f-sroom', f.roomId); dlg.close(); toast('Class added. The room is blocked at those times.'); done(); });
}
async function scheduleCard(sel, rooms, now, canAdd = false) {
  const box = $(sel); if (!box || !rooms.length) { if (box) box.innerHTML = emptyState('calendar', 'No rooms yet', 'Rooms and their class schedules show up here.'); return; }
  let cur = +sessionStorage.getItem('s2f-sroom'); if (!rooms.some(r => r.id === cur)) cur = rooms[0].id;
  const opts = DEPTS.map(d => ({ d, rs: rooms.filter(r => r.department === d) })).filter(g => g.rs.length)
    .map(g => `<optgroup label="${esc(g.d)}">${g.rs.map(r => `<option value="${r.id}" ${r.id === cur ? 'selected' : ''}>${esc(r.code)} · ${esc(r.name)}</option>`).join('')}</optgroup>`).join('');
  box.innerHTML = `<div class="ihead"><div><h3>Weekly class schedule</h3><p class="muted sm" style="margin:2px 0 0">Classes repeat every week. The room cannot be reserved during them.</p></div>
    <div class="schead"><select class="ssel">${opts}</select>${canAdd ? '<button class="btn ghost" id="scanload">Scan teacher load</button><button class="btn" id="addcls">Add class</button>' : ''}</div></div><div class="sgrid">${skRows(1)}</div>`;
  const draw = async () => {
    const rows = await api('/schedule?room=' + cur), g = box.querySelector('.sgrid'); if (!g) return;
    sessionStorage.setItem('s2f-sroom', cur);
    g.innerHTML = rows.length ? weekGrid(rows, now) : emptyState('calendar', 'No classes scheduled', canAdd ? 'This room has no weekly classes yet. Use “Add class” to schedule one.' : 'This room has no weekly classes, so it is open for reservations whenever it is free.');
    g.querySelectorAll('.cblk').forEach(b => b.onclick = () => { const c = rows.find(x => x.id === +b.dataset.id);
      openDlg(`<h2>${esc(c.subject)}</h2><p class="muted">${esc(c.section)} · ${WD[c.day - 1]} ${t12(c.start_time)}–${t12(c.end_time)}${c.instructor ? '<br>' + esc(c.instructor) : ''}<br>${esc(c.room_code)} · ${esc(c.room_name)}</p><div class="foot"><button class="btn ghost" id="cx">Close</button></div>`);
      $('#cx').onclick = () => dlg.close(); });
  };
  box.querySelector('.ssel').onchange = e => { cur = +e.target.value; draw(); };
  if (canAdd) { box.querySelector('#addcls').onclick = () => addClassDialog(rooms, cur, () => scheduleCard(sel, rooms, now, canAdd));
    box.querySelector('#scanload').onclick = () => loadScanDialog(() => scheduleCard(sel, rooms, now, canAdd)); }
  await draw();
}
async function pageSchedule() {
  const { now, rooms } = await api('/rooms'); tick(now);
  const teacher = me.role === 'teacher';
  page('Schedule', teacher ? 'Scan your teacher load or add classes by hand, so rooms are blocked at those times. Students can only view them.' : 'Weekly class timetable for every room, so you know when a room is taken by a class.', '<div class="card insights" id="sch"></div>', clockHtml());
  await scheduleCard('#sch', rooms, now, teacher);
}

/* ---------- my reservations ---------- */
async function pageReservations() {
  const draw = async () => {
    const { now, bookings } = await api('/bookings/mine'); tick(now);
    const act = bookings.filter(b => b.status === 'reserved' || b.status === 'occupied').sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
    const past = bookings.filter(b => !['reserved', 'occupied'].includes(b.status));
    const card = b => {
      const canScan = b.status === 'reserved' && b.date === now.date && toMin(now.time) >= toMin(b.start_time) - 15;
      let note = '';
      if (b.status === 'occupied') note = `<div class="callout">Checked in at ${t12(b.checked_in_at)}. The room is yours until ${t12(b.end_time)}.</div>`;
      else if (canScan) note = `<div class="callout">Go to the room and scan its QR now. It is released at ${t12(byTime(b))} if nobody scans.</div><div class="cdrow">${cdSpan(b.date, b.start_time, false, byTime(b))}</div>`;
      else if (b.status === 'reserved') note = `<div class="muted sm">Check-in opens at ${t12(hm(toMin(b.start_time) - 15))} and closes at ${t12(byTime(b))}.</div><div class="cdrow">${cdSpan(b.date, b.start_time, false, byTime(b))}</div>`;
      return `<div class="card rsv ${canScan ? 'go' : ''}"><div class="when"><b>${t12(b.start_time)}</b><span class="muted sm">${dLabel(b.date)}</span></div>
        <div class="info"><b>${esc(b.room_code)} · ${esc(b.room_name)}</b><div class="muted sm">${esc(b.building)} · ${esc(b.purpose)} · until ${t12(b.end_time)}</div>${note}</div>
        <div>${pill(b.status)}</div><div class="actions">
        ${canScan ? '<a class="btn s" href="#/scan">Scan QR</a>' : ''}
        ${b.status === 'reserved' ? `<a class="btn ghost s" href="#/reserved/${b.id}">Details</a><button class="btn danger s" data-cancel="${b.id}">Cancel</button>` : ''}
        ${b.status === 'occupied' ? `<button class="btn dark s" data-end="${b.id}">End session</button>` : ''}</div></div>`;
    };
    $('#list').innerHTML = (act.length ? act.map(card).join('') : `<div class="card">${emptyState('calendar', 'No active reservations', 'Find a free room and reserve it in a few taps.', '<a class="btn" href="#/rooms">Find a room</a>')}</div>`)
      + (past.length ? `<h2 class="sec">History</h2><div class="card tablewrap"><table><thead><tr><th>Date</th><th>Room</th><th>Time</th><th>Result</th></tr></thead><tbody>${past.map(b => `<tr><td>${dLabel(b.date)}</td><td>${esc(b.room_code)}</td><td>${t12(b.start_time)}–${t12(b.end_time)}</td><td>${pill(b.status)}</td></tr>`).join('')}</tbody></table></div>` : '');
    updateCountdowns();
    $('#list').querySelectorAll('[data-cancel]').forEach(b => b.onclick = safe(async () => { if (confirm('Cancel this reservation?')) { await api('/bookings/' + b.dataset.cancel, 'DELETE'); toast('Reservation cancelled.'); draw(); } }));
    $('#list').querySelectorAll('[data-end]').forEach(b => b.onclick = safe(async () => { await api(`/bookings/${b.dataset.end}/end`, 'PATCH'); toast('Session ended. The room is free again.'); draw(); }));
  };
  page('My reservations', 'Reserve first, then scan the room QR when you arrive.', `<div id="list">${skRows(2)}</div>`, clockHtml());
  await draw(); window._refresh = draw; timer = setInterval(() => draw().catch(() => {}), 20000);
}

/* ---------- confirmation screen shown right after reserving ---------- */
const doorTag = code => `<div class="doortag"><svg viewBox="0 0 76 76"><g fill="#292823"><rect x="4" y="4" width="22" height="22" rx="3"/><rect x="50" y="4" width="22" height="22" rx="3"/><rect x="4" y="50" width="22" height="22" rx="3"/><rect x="32" y="8" width="8" height="8"/><rect x="32" y="32" width="12" height="8"/><rect x="50" y="34" width="8" height="8"/><rect x="62" y="44" width="10" height="10"/><rect x="34" y="54" width="10" height="8"/><rect x="52" y="60" width="8" height="12"/><rect x="64" y="64" width="8" height="8"/><rect x="8" y="32" width="8" height="8"/></g><g fill="#fff"><rect x="9" y="9" width="12" height="12" rx="1.5"/><rect x="55" y="9" width="12" height="12" rx="1.5"/><rect x="9" y="55" width="12" height="12" rx="1.5"/></g><g fill="#00698C"><rect x="12" y="12" width="6" height="6"/><rect x="58" y="12" width="6" height="6"/><rect x="12" y="58" width="6" height="6"/></g></svg><b>${esc(code)}</b><small>QR tag on the door</small></div>`;
async function pageReserved(id) {
  page('Reservation confirmed', '', '<div class="card confirm">' + skRows(1) + '</div>');
  const { bookings } = await api('/bookings/mine'), b = bookings.find(x => x.id === id);
  if (!b || b.status !== 'reserved') { location.hash = '#/reservations'; return; }
  const room = (window._rooms || []).find(x => x.id === b.room_id);
  page('Reservation confirmed', 'You are all set. One last step when you arrive.', `<div class="card confirm"><div class="head"><div class="okmark" style="width:84px;height:84px"><span class="ring"></span><svg viewBox="0 0 96 96"><path d="M28 50l14 14 27-30"/></svg></div>
    <h2>${esc(b.room_code)} · ${esc(b.room_name)}</h2><span class="muted">${esc(b.building)}${room ? ' · Floor ' + room.floor : ''}</span></div>
    <div class="cdbox"><div class="lab">Check-in opens in</div><div class="num">${cdSpan(b.date, b.start_time, true, byTime(b))}</div><div class="muted sm" style="margin-top:4px">Scan the room QR before ${t12(byTime(b))} or it is released for others</div></div>
    <div class="facts"><div><small>Date</small><b>${dLabel(b.date)}</b></div><div><small>Time</small><b>${t12(b.start_time)}–${t12(b.end_time)}</b></div><div><small>Purpose</small><b>${esc(b.purpose)}</b></div></div>
    <div class="doorrow">${doorTag(b.room_code)}<div style="flex:1;min-width:200px"><b>At the room</b><p class="muted sm" style="margin:4px 0 0">Look for the QR tag on the door and scan it with Scan QR or your phone camera. Check-in opens ${CHECK.early} minutes before your start time.</p></div></div>
    <div class="btns" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:20px"><a class="btn" href="#/scan">Scan QR</a><a class="btn ghost" href="#/reservations">My reservations</a><a class="btn ghost" href="#/rooms">Back to rooms</a></div></div>`);
  updateCountdowns();
  timer = setInterval(() => updateCountdowns(), 1000);
}

/* ---------- scan + check-in ---------- */
function stopScanner() { if (scanner) { scanner.stop().catch(() => {}).finally(() => { try { scanner.clear(); } catch {} scanner = null; }); } }
const tokenOf = txt => (txt.match(/checkin\/([a-f0-9]{8,})/i) || [])[1] || (/^[a-f0-9]{16}$/i.test(txt.trim()) ? txt.trim() : null);
async function pageScan() {
  page('Scan room QR', 'Point your camera at the QR code posted at the room entrance.', `<div class="scanwrap"><div class="card"><div id="reader"></div>
    <p class="muted sm" id="cam">Starting camera…</p>
    <form id="mf" style="margin-top:14px"><label class="field" style="margin-top:0"><span>No camera? Type the room code (demo mode)</span>
    <div style="display:flex;gap:8px"><input name="code" placeholder="e.g. IT-101" autocomplete="off"><button class="btn">Check in</button></div></label></form></div></div>`);
  $('#mf').onsubmit = safe(async e => { e.preventDefault(); const code = e.target.code.value.trim(); if (code) showResult(await api('/qr/checkin', 'POST', { code })); });
  if (!window.Html5Qrcode) { $('#cam').textContent = 'Camera scanner could not load (check your internet). You can still open the room QR with your phone camera.'; return; }
  scanner = new Html5Qrcode('reader');
  scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 230 }, safe(async txt => {
    const tk = tokenOf(txt); if (!tk) return;
    stopScanner(); showResult(await api('/qr/checkin', 'POST', { token: tk }));
  })).then(() => $('#cam').textContent = 'Hold steady. It checks in automatically.').catch(() => $('#cam').textContent = 'Camera is unavailable or blocked. Use your phone’s camera app or the room code below.');
}
async function pageCheckin(token) {   // opened by scanning the room QR with the phone camera
  page('Checking you in…', '', '<div class="card result muted">One moment.</div>');
  showResult(await api('/qr/checkin', 'POST', { token }));
}
function showResult(r) {
  const b = r.booking, rm = r.room;
  const M = {
    ok: ['ok', 'check', 'You are checked in', `${rm?.code} is now marked <b>occupied</b>. Your session runs until ${t12(b?.end_time)}.`],
    already: ['ok', 'check', 'Already checked in', `You are already in ${rm?.code}. The room is yours until ${t12(b?.end_time)}.`],
    too_early: ['warn', 'clock', 'A bit early', `Your reservation for ${rm?.code} starts at ${t12(b?.start_time)}. Check-in opens ${r.rules?.earlyMin} minutes before.`],
    no_booking: ['bad', 'x', 'No reservation for you here', `You have no active reservation for ${rm?.code} right now. Reserve it first, then scan again.`],
    expired: ['bad', 'x', 'Reservation released', `The ${t12(b?.start_time)} reservation was released because nobody checked in before its timer ran out.`],
    busy: ['warn', 'clock', 'Room still in use', `Someone else has checked in to ${rm?.code}. Ask them to end their session or contact the admin.`],
    closed: ['bad', 'x', 'Room closed', `${rm?.code} is closed for maintenance.`],
    unknown_room: ['bad', 'x', 'Unknown QR code', 'This QR code is not a Scan2Find room code.']
  }[r.result];
  const [tone, icon, title, text] = M;
  const colors = ['#00698C', '#2c8c63', '#e0a63a', '#D7D7D7', '#1a92bb'];
  const mark = r.result === 'ok' ? `<div class="okmark"><span class="ring"></span><svg viewBox="0 0 96 96"><path d="M28 50l14 14 27-30"/></svg>${Array.from({ length: 16 }, (_, k) => { const a = k / 16 * Math.PI * 2, d = 62 + (k % 3) * 14;
      return `<i style="--dx:${Math.round(Math.cos(a) * d)}px;--dy:${Math.round(Math.sin(a) * d)}px;--r:${k * 47}deg;--c:${colors[k % 5]}"></i>`; }).join('')}</div>` : `<div class="big ${tone}">${ic(icon)}</div>`;
  page('Room check-in', '', `<div class="card result pop">${mark}<h2>${title}</h2><p class="muted">${text}</p>
    <div class="btns">${r.result === 'ok' || r.result === 'already' ? `<button class="btn dark" id="endb">End session</button>` : ''}
    ${r.result === 'no_booking' || r.result === 'expired' ? '<a class="btn" href="#/rooms">Find a room</a>' : ''}
    <a class="btn ghost" href="#/reservations">My reservations</a></div></div>`);
  if ($('#endb')) $('#endb').onclick = safe(async () => { await api(`/bookings/${b.id}/end`, 'PATCH'); toast('Session ended.'); location.hash = '#/reservations'; });
  if (location.hash.startsWith('#/checkin/')) history.replaceState(null, '', '#/reservations');
}

function pageHelp() {
  page('How it works', 'Four steps from finding a room to using it.', `<div class="card"><ol class="steps">
    <li><b>Find a room.</b><br><span class="muted">Open Rooms and filter by department or status. Green means available now.</span></li>
    <li><b>Reserve it.</b><br><span class="muted">Pick a date and time. The room is held for you.</span></li>
    <li><b>Scan the QR at the door.</b><br><span class="muted">Check-in opens 15 minutes before your start time. Use Scan QR or your phone camera.</span></li>
    <li><b>Room becomes occupied.</b><br><span class="muted">The timer runs before your start time: if nobody scans by the start time (or within 15 minutes when you reserve right before it starts), the reservation is released for others.</span></li></ol>
    <p class="muted sm" style="margin:18px 0 0">Rooms with a scheduled class show <b>In class</b> and cannot be reserved during that time. If the room before yours frees up early, you get a notice and can scan in early.</p></div>`);
}

/* ---------- admin ---------- */
async function pageDash() {
  const draw = async () => {
    const [s, { now, rooms }, logs] = await Promise.all([api('/rooms/stats'), api('/rooms'), api('/qr/logs?limit=8')]); tick(now);
    $('#dash').innerHTML = `<div class="stats">
      <div class="card stat hl"><b>${s.total}</b><span>Total rooms</span></div><div class="card stat"><b style="color:var(--ok)">${s.available}</b><span>Available</span></div>
      <div class="card stat"><b style="color:var(--warn)">${s.reserved}</b><span>Reserved</span></div><div class="card stat"><b style="color:var(--bad)">${s.occupied}</b><span>Occupied</span></div>
      <div class="card stat"><b>${s.closed}</b><span>Closed</span></div></div>
      <div class="stats"><div class="card stat"><b>${s.bookingsToday}</b><span>Reservations today</span></div><div class="card stat"><b>${s.checkinsToday}</b><span>QR check-ins today</span></div><div class="card stat"><b>${s.noShowsToday}</b><span>No-shows today</span></div></div>
      <div class="two"><div class="card"><h3 style="margin-bottom:8px">Live room board</h3>${rooms.map(r => `<div class="boardrow"><span><span class="dot ${r.state}"></span><b>${esc(r.code)}</b> <span class="muted">${esc(r.name)}</span></span>${pill(r.state)}</div>`).join('')}</div>
      <div class="card"><h3 style="margin-bottom:8px">Recent scans</h3>${logs.length ? logs.map(l => `<div class="boardrow"><span><b>${esc(l.room_code || '?')}</b> <span class="muted">${esc(l.user_name || '')}</span></span><span class="muted sm">${l.result === 'ok' ? 'Checked in' : l.result.replace('_', ' ')}</span></div>`).join('') : emptyState('scan', 'No scans yet', 'Check-ins appear here as people scan room QR codes.')}</div></div>`;
  };
  page('Dashboard', 'Live view of every room and QR check-in.', `<div id="dash"><div class="stats">${Array.from({ length: 5 }, () => '<div class="card sk"><div class="b lg"></div></div>').join('')}</div></div>
    <div class="card insights" id="ins"></div><div class="card insights" id="dsch" style="margin-top:18px"></div>`, clockHtml());
  insights(30); api('/rooms').then(r => scheduleCard('#dsch', r.rooms, r.now)).catch(() => {});
  await draw(); timer = setInterval(() => draw().catch(() => {}), 15000);
}
const rateTone = r => (r < 15 ? 'ok' : r < 30 ? 'warn' : 'bad');
async function insights(days) {
  const box = $('#ins'); if (!box) return;
  box.innerHTML = `<div class="ihead"><h3>Usage insights</h3><div class="seg" id="iseg">${[7, 30, 90].map(d => `<button data-d="${d}" class="${d === days ? 'on' : ''}">${d} days</button>`).join('')}</div></div><div id="ibody">${skRows(1)}</div>`;
  $('#iseg').onclick = e => { const d = +e.target.dataset.d; if (d) insights(d); };
  try {
    const a = await api('/rooms/analytics?days=' + days);
    if (!$('#ibody')) return;
    if (!a.total) { $('#ibody').innerHTML = emptyState('chart', 'No reservations in this period', 'Charts fill in once people start reserving rooms.'); return; }
    const top = Math.max(...a.rooms.map(r => r.count), 1), peak = Math.max(...a.hours.map(h => h.count), 1);
    $('#ibody').innerHTML = `<p class="muted sm" style="margin:0">${a.total} reservations in the last ${days} days (cancelled ones excluded).</p><div class="charts">
      <div><h4>Busiest rooms</h4>${a.rooms.map(r => `<div class="hbar"><span title="${esc(r.name)}"><b>${esc(r.code)}</b></span><div class="t"><i style="--w:${r.count / top * 100}%"></i></div><span class="n">${r.count}</span></div>`).join('')}</div>
      <div><h4>Busiest hours</h4><div class="cols">${a.hours.map(h => `<div class="c ${h.count === peak ? 'peak' : ''}" title="${t12(hm(h.hour * 60))}: ${h.count} reservations"><i style="--h:${Math.max(h.count / peak * 100, h.count ? 4 : 0)}%"></i><span>${h.hour % 12 || 12}</span></div>`).join('')}</div><div class="muted sm" style="text-align:center;margin-top:4px">Hour of day (7 AM to 8 PM)</div></div>
      <div><h4>No-show rate by department</h4>${a.departments.length ? a.departments.map(d => `<div class="hbar" style="grid-template-columns:96px 1fr auto"><span title="${esc(d.department)}">${esc(d.department.replace('College of ', ''))}</span><div class="t"><i class="${rateTone(d.rate)}" style="--w:${Math.max(d.rate, 2)}%"></i></div><span class="n" title="${d.noShows} of ${d.total}">${d.rate}%</span></div>`).join('') : '<p class="muted sm">No finished reservations yet.</p>'}
      <p class="muted sm" style="margin:8px 0 0">Share of finished reservations nobody checked in for.</p></div></div>`;
  } catch (e) { $('#ibody') && ($('#ibody').innerHTML = `<p class="muted">${esc(e.message)}</p>`); }
}

async function pageAdminRooms() {
  const draw = async () => {
    const { rooms } = await api('/rooms'); window._rooms = rooms;
    $('#t').innerHTML = `<table class="adm"><thead><tr><th>Room</th><th>Department</th><th>Location</th><th>Seats</th><th>Status</th><th></th></tr></thead><tbody>${rooms.map(r => `<tr>
      <td><div class="roomcell">${r.has_photo ? `<img alt="" width="52" height="30" style="border-radius:6px;object-fit:cover" src="/api/rooms/${r.id}/photo?v=${r.photo_v}">` : `<span style="width:52px;height:30px;border-radius:6px;flex:none;background:${DEPT_BG[r.department] || 'var(--blue)'}"></span>`}<span><b>${esc(r.code)}</b><div class="muted sm">${esc(r.name)}</div></span></div></td><td>${esc(r.department)}</td><td>${esc(r.building)} · F${r.floor}</td><td>${r.capacity}</td><td>${pill(r.state)}</td>
      <td><div class="actions"><button class="btn ghost s" data-qr="${r.id}">QR</button><button class="btn ghost s" data-edit="${r.id}">Edit</button>
      <button class="btn ghost s" data-tog="${r.id}">${r.status === 'maintenance' ? 'Reopen' : 'Close'}</button><button class="btn danger s" data-del="${r.id}">Delete</button></div></td></tr>`).join('')}</tbody></table>`;
    const q = $('#t');
    q.querySelectorAll('[data-qr]').forEach(b => b.onclick = safe(() => qrDialog(+b.dataset.qr)));
    q.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => roomForm(rooms.find(r => r.id === +b.dataset.edit), draw));
    q.querySelectorAll('[data-tog]').forEach(b => b.onclick = safe(async () => { await api(`/rooms/${b.dataset.tog}/status`, 'PATCH'); draw(); }));
    q.querySelectorAll('[data-del]').forEach(b => b.onclick = safe(async () => { if (confirm('Delete this room and its reservations?')) { await api('/rooms/' + b.dataset.del, 'DELETE'); toast('Room deleted.'); draw(); } }));
  };
  page('Manage rooms', 'Add, edit, close, or print the QR code for each room.', '<div class="card tablewrap" id="t"></div>',
    '<div style="display:flex;gap:8px"><button class="btn ghost" id="pr">Print all QR codes</button><button class="btn" id="add">Add room</button></div>');
  $('#add').onclick = () => roomForm(null, draw); $('#pr').onclick = safe(printAll); await draw();
}
function roomForm(r, done) {
  r = r || { code: '', name: '', department: DEPTS[0], building: '', floor: 1, capacity: 40, resources: '' };
  dlg.innerHTML = `<form id="rf"><h2>${r.id ? 'Edit room' : 'Add room'}</h2>
    <div class="row2"><label class="field"><span>Code</span><input name="code" value="${esc(r.code)}" required></label><label class="field"><span>Name</span><input name="name" value="${esc(r.name)}" required></label></div>
    <label class="field"><span>Department</span><select name="department">${DEPTS.map(d => `<option ${r.department === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
    <div class="row2"><label class="field"><span>Building</span><input name="building" value="${esc(r.building)}"></label><label class="field"><span>Floor</span><input type="number" min="0" name="floor" value="${r.floor}"></label></div>
    <div class="row2"><label class="field"><span>Capacity</span><input type="number" min="1" name="capacity" value="${r.capacity}"></label><label class="field"><span>Resources</span><input name="resources" value="${esc(r.resources)}" placeholder="Projector, PCs"></label></div>
    <div class="photoup"><div class="pv" id="pv" style="${r.has_photo ? `background-image:url(/api/rooms/${r.id}/photo?v=${r.photo_v})` : ''}">${r.has_photo ? '' : ic('image')}</div>
      <div><label class="btn ghost s" style="cursor:pointer">Choose photo<input type="file" id="pf" accept="image/*" hidden></label> <button type="button" class="btn danger s" id="pr" ${r.has_photo ? '' : 'hidden'}>Remove</button>
      <div class="muted sm" style="margin-top:4px">Shown on the room card. Resized automatically.</div></div></div>
    <div class="foot"><button type="button" class="btn ghost" id="cx">Cancel</button><button class="btn">Save</button></div></form>`;
  dlg.showModal(); $('#cx').onclick = () => dlg.close();
  let photo = null, removePhoto = false;
  $('#pf').onchange = safe(async e => { const file = e.target.files[0]; if (!file) return; photo = await resizePhoto(file); removePhoto = false;
    $('#pv').style.backgroundImage = `url(${photo})`; $('#pv').innerHTML = ''; $('#pr').hidden = false; });
  $('#pr').onclick = () => { photo = null; removePhoto = true; $('#pv').style.backgroundImage = ''; $('#pv').innerHTML = ic('image'); $('#pr').hidden = true; };
  $('#rf').onsubmit = safe(async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); if (photo) f.photo = photo; if (removePhoto) f.removePhoto = true;
    r.id ? await api('/rooms/' + r.id, 'PUT', f) : await api('/rooms', 'POST', f); dlg.close(); toast('Room saved.'); done(); });
}
async function qrDialog(id) {
  const q = await api(`/qr/room/${id}?base=${encodeURIComponent(location.origin)}`);
  dlg.innerHTML = `<div class="qrbox"><h2>${esc(q.room.code)} · ${esc(q.room.name)}</h2><p class="muted sm">Print and post this at the room entrance.</p>
    <img src="${q.image}" alt="QR for ${esc(q.room.code)}"><code>${esc(q.url)}</code>
    <p class="muted sm">Phones scan this to open the app. It uses this computer's network address (or PUBLIC_URL), so the phone must be on the same Wi-Fi unless you use a public link.</p>
    <div class="foot" style="justify-content:center"><button class="btn ghost" id="cx">Close</button><a class="btn" download="QR-${esc(q.room.code)}.png" href="${q.image}">Download</a></div></div>`;
  dlg.showModal(); $('#cx').onclick = () => dlg.close();
}
async function printAll() {
  const { rooms } = await api('/rooms');
  const qs = await Promise.all(rooms.map(r => api(`/qr/room/${r.id}?base=${encodeURIComponent(location.origin)}`)));
  $('#print-sheet').innerHTML = qs.map(q => `<div class="tag"><img src="${q.image}"><h3>${esc(q.room.code)}</h3><p>${esc(q.room.name)}</p><p>${esc(q.room.building)} · ${esc(q.room.department)}</p><p><b>Scan to confirm you are here</b></p></div>`).join('');
  setTimeout(() => print(), 250);
}

async function pageAdminBookings() {
  const draw = async () => {
    const { now, bookings } = await api('/bookings'); tick(now);
    $('#t').innerHTML = bookings.length ? `<table><thead><tr><th>Date</th><th>Time</th><th>Room</th><th>Reserved by</th><th>Purpose</th><th>Status</th><th></th></tr></thead><tbody>${bookings.map(b => `<tr>
      <td>${dLabel(b.date)}</td><td>${t12(b.start_time)}–${t12(b.end_time)}</td><td><b>${esc(b.room_code)}</b></td><td>${esc(b.user_name)}<div class="muted sm">${esc(b.school_id)}</div></td><td>${esc(b.purpose)}</td><td>${pill(b.status)}</td>
      <td><div class="actions">${b.status === 'reserved' ? `<button class="btn danger s" data-c="${b.id}">Cancel</button>` : ''}${b.status === 'occupied' ? `<button class="btn ghost s" data-e="${b.id}">End</button>` : ''}</div></td></tr>`).join('')}</tbody></table>` : emptyState('calendar', 'No upcoming reservations', 'New reservations from students and teachers show up here.');
    $('#t').querySelectorAll('[data-c]').forEach(b => b.onclick = safe(async () => { if (confirm('Cancel this reservation?')) { await api('/bookings/' + b.dataset.c, 'DELETE'); draw(); } }));
    $('#t').querySelectorAll('[data-e]').forEach(b => b.onclick = safe(async () => { await api(`/bookings/${b.dataset.e}/end`, 'PATCH'); draw(); }));
  };
  page('Reservations', 'Today and upcoming.', '<div class="card tablewrap" id="t"></div>', clockHtml());
  await draw(); timer = setInterval(() => draw().catch(() => {}), 20000);
}

/* ---------- admin: class timetable (rooms with scheduled classes are not bookable then) ---------- */
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
async function pageAdminClasses() {
  const { rooms } = await api('/rooms'); window._rooms = rooms;
  let cur = +sessionStorage.getItem('s2f-croom') || rooms[0]?.id;
  const draw = async () => {
    const rows = await api('/schedule?room=' + cur), O = 420, PX = 40 / 60;
    sessionStorage.setItem('s2f-croom', cur);
    $('#wk').innerHTML = rows.length ? `<div class="tablewrap"><div class="week"><div></div>${WD.map(d => `<div class="hd">${d}</div>`).join('')}
      <div class="axis">${Array.from({ length: 15 }, (_, k) => `<span style="top:${k * 40}px">${t12(hm((7 + k) * 60)).replace(':00', '')}</span>`).join('')}</div>
      ${WD.map((_, di) => `<div class="day">${rows.filter(c => c.day === di + 1).map(c => `<button class="cblk" data-id="${c.id}" style="top:${(toMin(c.start_time) - O) * PX}px;height:${(toMin(c.end_time) - toMin(c.start_time)) * PX - 2}px"><b>${esc(c.subject)}</b>${esc(c.section)}<br><small>${t12(c.start_time)}–${t12(c.end_time)}</small></button>`).join('')}</div>`).join('')}</div></div>`
      : emptyState('calendar', 'No classes scheduled for this room', 'Add its weekly classes so nobody can reserve it during them.', '<button class="btn" id="add2">Add a class</button>');
    if ($('#add2')) $('#add2').onclick = addForm;
    $('#wk').querySelectorAll('.cblk').forEach(b => b.onclick = () => { const c = rows.find(x => x.id === +b.dataset.id);
      openDlg(`<h2>${esc(c.subject)}</h2><p class="muted">${esc(c.section)} · ${WD[c.day - 1]} ${t12(c.start_time)}–${t12(c.end_time)}${c.instructor ? '<br>' + esc(c.instructor) : ''}${c.term_start || c.term_end ? `<br>Semester: ${esc(c.term_start || '…')} to ${esc(c.term_end || '…')}` : ''}</p>
        <div class="foot"><button class="btn ghost" id="cx">Close</button><button class="btn danger" id="dc">Remove this meeting</button></div>`);
      $('#cx').onclick = () => dlg.close(); $('#dc').onclick = safe(async () => { await api('/schedule/' + c.id, 'DELETE'); dlg.close(); toast('Class removed.'); draw(); }); });
  };
  const addForm = () => {
    openDlg(`<form id="cf"><h2>Add class</h2><span class="muted sm">Repeats every week on the days you tick.</span>
      <label class="field"><span>Room</span><select name="roomId">${rooms.map(r => `<option value="${r.id}" ${r.id === cur ? 'selected' : ''}>${esc(r.code)} · ${esc(r.name)}</option>`).join('')}</select></label>
      <div class="row2"><label class="field"><span>Subject</span><input name="subject" placeholder="IT 201 Data Structures" required></label><label class="field"><span>Section</span><input name="section" placeholder="CS2A"></label></div>
      <label class="field"><span>Instructor</span><input name="instructor" placeholder="Prof. Name"></label>
      <div class="field"><span>Days</span><div class="daychk">${WD.map((d, i) => `<label><input type="checkbox" name="d" value="${i + 1}"><span>${d}</span></label>`).join('')}</div></div>
      <div class="row2"><label class="field"><span>Start</span><input type="time" name="start" value="08:00" required></label><label class="field"><span>End</span><input type="time" name="end" value="09:30" required></label></div>
      <div class="row2"><label class="field"><span>Semester starts (optional)</span><input type="date" name="termStart"></label><label class="field"><span>Semester ends (optional)</span><input type="date" name="termEnd"></label></div>
      <div class="foot"><button type="button" class="btn ghost" id="cx">Cancel</button><button class="btn">Save</button></div></form>`);
    $('#cx').onclick = () => dlg.close();
    $('#cf').onsubmit = safe(async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), days = [...e.target.querySelectorAll('[name=d]:checked')].map(x => +x.value);
      await api('/schedule', 'POST', { roomId: +f.roomId, subject: f.subject, section: f.section, instructor: f.instructor, days, start: f.start, end: f.end, termStart: f.termStart, termEnd: f.termEnd });
      cur = +f.roomId; $('#rsel').value = cur; dlg.close(); toast('Class added. The room is blocked at those times.'); draw(); });
  };
  const importForm = () => {
    openDlg(`<form id="imf"><h2>Import timetable</h2><span class="muted sm">One class per line. Days can be written MWF, TTh or Mon/Wed.</span>
      <label class="field"><span>room, days, start, end, subject, section, instructor</span><textarea class="mono" name="csv" placeholder="IT-101, MWF, 08:00, 09:30, IT 201 Data Structures, CS2A, Prof. Villanueva&#10;ENG-301, TTh, 13:00, 16:00, Engineering Drawing, CE2A, Prof. Aquino"></textarea></label>
      <div class="errlist" id="ierr"></div><div class="foot"><button type="button" class="btn ghost" id="cx">Close</button><button class="btn">Import</button></div></form>`);
    $('#cx').onclick = () => dlg.close();
    $('#imf').onsubmit = safe(async e => { e.preventDefault(); const r = await api('/schedule/import', 'POST', { csv: e.target.csv.value });
      $('#ierr').innerHTML = r.errors.map(x => esc(x)).join('<br>'); toast(`${r.added} class meeting${r.added === 1 ? '' : 's'} imported${r.errors.length ? ', ' + r.errors.length + ' line(s) skipped' : ''}.`, !r.errors.length || r.added > 0); if (r.added) draw(); });
  };
  page('Class schedule', 'Weekly timetable. A room with a scheduled class cannot be reserved at that time.', `<div class="filters"><select id="rsel">${rooms.map(r => `<option value="${r.id}" ${r.id === cur ? 'selected' : ''}>${esc(r.code)} · ${esc(r.name)}</option>`).join('')}</select></div><div class="card" id="wk">${skRows(1)}</div>`,
    '<div style="display:flex;gap:8px"><button class="btn ghost" id="imp">Import</button><button class="btn" id="add">Add class</button></div>');
  $('#rsel').onchange = e => { cur = +e.target.value; draw(); }; $('#add').onclick = addForm; $('#imp').onclick = importForm;
  await draw();
}

async function pageAdminUsers() {
  const draw = async () => {
    const us = await api('/users');
    $('#t').innerHTML = `<table><thead><tr><th>ID</th><th>Name</th><th>Role</th><th>Department</th><th></th></tr></thead><tbody>${us.map(u => `<tr><td><b>${esc(u.school_id)}</b></td><td>${esc(u.name)}</td><td>${u.role}</td><td>${esc(u.department)}</td>
      <td><div class="actions">${u.id === me.id ? '' : `<button class="btn danger s" data-d="${u.id}">Remove</button>`}</div></td></tr>`).join('')}</tbody></table>`;
    $('#t').querySelectorAll('[data-d]').forEach(b => b.onclick = safe(async () => { if (confirm('Remove this ID? They will no longer be able to log in.')) { await api('/users/' + b.dataset.d, 'DELETE'); draw(); } }));
  };
  page('Users', 'Only registered IDs can log in.', '<div class="card tablewrap" id="t"></div>', '<button class="btn" id="add">Register ID</button>');
  $('#add').onclick = () => {
    dlg.innerHTML = `<form id="uf"><h2>Register ID</h2><div class="row2"><label class="field"><span>ID</span><input name="schoolId" placeholder="242683 or T-1003" required></label>
      <label class="field"><span>Role</span><select name="role"><option>student</option><option>teacher</option><option>admin</option></select></label></div>
      <label class="field"><span>Full name</span><input name="name" required></label>
      <label class="field"><span>Department</span><select name="department"><option value=""></option>${DEPTS.map(d => `<option>${d}</option>`).join('')}</select></label>
      <div class="foot"><button type="button" class="btn ghost" id="cx">Cancel</button><button class="btn">Save</button></div></form>`;
    dlg.showModal(); $('#cx').onclick = () => dlg.close();
    $('#uf').onsubmit = safe(async e => { e.preventDefault(); await api('/users', 'POST', Object.fromEntries(new FormData(e.target))); dlg.close(); toast('ID registered.'); draw(); });
  };
  await draw();
}

async function pageLogs() {
  const logs = await api('/qr/logs?limit=100');
  const L = { ok: 'Checked in', already: 'Already in', too_early: 'Too early', no_booking: 'No reservation', expired: 'Released', busy: 'Room busy', closed: 'Closed' };
  page('Check-in logs', 'Every QR scan, successful or not.', `<div class="card tablewrap">${logs.length ? `<table><thead><tr><th>When</th><th>Room</th><th>Person</th><th>Result</th></tr></thead><tbody>${logs.map(l => `<tr><td>${esc(l.scanned_at)}</td><td><b>${esc(l.room_code || '?')}</b></td><td>${esc(l.user_name || '')} <span class="muted sm">${esc(l.school_id || '')}</span></td><td>${L[l.result] || l.result}</td></tr>`).join('')}</tbody></table>` : emptyState('scan', 'No scans yet', 'Every QR scan, successful or not, is logged here.')}</div>`);
}

/* ---------- realtime: the server pings every open screen when a room changes ---------- */
let es = null;
function live() {
  if (es || !me || !window.EventSource) return;
  es = new EventSource('/api/events');
  es.addEventListener('rooms', () => { clearTimeout(live.t); live.t = setTimeout(() => { if (window._refresh) Promise.resolve(window._refresh()).catch(() => {}); pollNotes(); }, 300); });
}

/* ---------- notifications: banners for released-soon reservations and rooms freed early ---------- */
let notes = [], dismissed = new Set();
function renderAlerts() {
  const box = $('#alerts'); if (!box) return;
  const list = notes.filter(n => !dismissed.has(n.key));
  box.innerHTML = list.map(n => `<div class="alert ${n.type === 'release_soon' ? 'warn' : ''}" data-k="${n.key}"><span class="ai">${ic(n.type === 'release_soon' ? 'clock' : 'bell')}</span>
    <div style="flex:1"><p>${esc(n.message)}${n.type === 'release_soon' ? ` <b class="cd warn" data-dl="${n.deadline}"></b> left` : ''}</p><div class="acts"><a class="btn s" href="#/scan">Scan QR</a></div></div>
    <button class="x" aria-label="Dismiss">${ic('x')}</button></div>`).join('');
  box.querySelectorAll('.alert').forEach(el => el.querySelector('.x').onclick = () => { const n = notes.find(x => x.key === el.dataset.k); dismissed.add(n.key);
    if (n.id) api(`/notifications/${n.id}/read`, 'POST').catch(() => {}); renderAlerts(); });
  updateCountdowns();
}
async function pollNotes() {
  if (!me || me.role === 'admin') return;
  try { const next = await api('/notifications'); if (JSON.stringify(next.map(n => n.key)) !== JSON.stringify(notes.map(n => n.key))) { notes = next; renderAlerts(); } else notes = next; } catch {}
}
setInterval(() => { if (me) pollNotes(); }, 15000);

/* ---------- live campus map: real satellite map (Leaflet + Esri imagery) with live building pins ---------- */
const UEP = [12.5104, 124.6637];   // University of Eastern Philippines, Catarman
async function pageMap() {
  const admin = me.role === 'admin', none = { counts: { total: 0, available: 0, reserved: 0, occupied: 0, class: 0, closed: 0 }, rooms: [] };
  let data = null, sel = sessionStorage.getItem('s2f-mapsel') || '', edit = false, map = null, fitted = false; const markers = new Map();
  page('Campus map', 'Live room availability across the University of Eastern Philippines. Tap a building to see its rooms.',
    `<div class="mapwrap"><div class="card mapcard"><div class="mapbox" id="mapbox"></div>
      <div class="maplegend"><span><i class="ok"></i>Rooms free</span><span><i class="warn"></i>Only reserved</span><span><i class="bad"></i>None free</span><span class="lv"><i class="dotlive"></i>Live</span></div></div>
      <aside class="card mappanel" id="mpanel"></aside></div>`, admin ? '<button class="btn ghost" id="medit">Edit pins</button>' : clockHtml());
  const info = b => data.buildings[b] || none, tone = c => (!c.total ? 'off' : c.available ? 'ok' : c.reserved ? 'warn' : 'bad');
  const box = $('#mapbox'), panel = $('#mpanel');
  window._cleanup = () => { if (map) { map.remove(); map = null; } markers.clear(); };
  if (window.L) {
    map = L.map(box, { zoomControl: true }).setView(UEP, 17);
    const esri = k => `https://server.arcgisonline.com/ArcGIS/rest/services/${k}/MapServer/tile/{z}/{y}/{x}`;
    const sat = L.layerGroup([L.tileLayer(esri('World_Imagery'), { maxZoom: 20, maxNativeZoom: 18, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' }),
      L.tileLayer(esri('Reference/World_Boundaries_and_Places'), { maxZoom: 20, maxNativeZoom: 18 }), L.tileLayer(esri('Reference/World_Transportation'), { maxZoom: 20, maxNativeZoom: 18, opacity: .85 })]).addTo(map);
    const street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19, attribution: '© OpenStreetMap contributors' });
    L.control.layers({ Satellite: sat, Street: street }, null, { position: 'topright', collapsed: true }).addTo(map);
    setTimeout(() => map && map.invalidateSize(), 200);
  } else { box.classList.add('blank'); box.innerHTML = '<div class="mapfail"><b>The map could not load.</b><span>Check your internet connection and refresh. Room availability is still listed on the right.</span></div>'; }

  const icon = p => { const c = info(p.building).counts;
    return L.divIcon({ className: 'mkwrap', iconSize: [0, 0], html: `<div class="mk ${tone(c)} ${p.building === sel && !edit ? 'sel' : ''}"><span class="pn">${c.available}</span><span class="pl">${esc(p.building)}</span></div>` }); };
  const sync = () => {
    if (!map) return;
    const names = new Set(data.pins.map(p => p.building));
    for (const [b, m] of markers) if (!names.has(b)) { m.remove(); markers.delete(b); }
    for (const p of data.pins) {
      let m = markers.get(p.building);
      if (!m) {
        m = L.marker([p.lat, p.lng], { icon: icon(p), draggable: edit, title: p.building }).addTo(map);
        m.on('click', () => { if (edit) return; sel = p.building; sessionStorage.setItem('s2f-mapsel', sel); paintPanel(); sync(); });
        m.on('dragend', () => { const q = data.pins.find(x => x.building === p.building), ll = m.getLatLng(); if (q) { q.lat = +ll.lat.toFixed(6); q.lng = +ll.lng.toFixed(6); } });
        markers.set(p.building, m);
      } else { m.setIcon(icon(p)); if (!edit) m.setLatLng([p.lat, p.lng]); edit ? m.dragging.enable() : m.dragging.disable(); }
    }
    if (!fitted && data.pins.length) { map.fitBounds(L.latLngBounds(data.pins.map(p => [p.lat, p.lng])).pad(.35), { maxZoom: 18 }); fitted = true; }
  };
  const unplaced = () => Object.keys(data.buildings).filter(b => !data.pins.some(p => p.building === b));
  const paintPanel = () => {
    if (edit) {
      panel.innerHTML = `<h3>Edit pins</h3><p class="muted sm">Drag each pin onto its building. Zoom in for a precise spot, then save.</p>
        ${unplaced().length ? `<h4>Not on the map yet</h4><div class="chips">${unplaced().map(b => `<button class="chip btnchip" data-add="${esc(b)}">+ ${esc(b)}</button>`).join('')}</div>` : ''}
        ${data.pins.length ? `<h4>On the map</h4><div class="chips">${data.pins.map(p => `<button class="chip btnchip" data-del="${esc(p.building)}" title="Remove pin">${esc(p.building)} ✕</button>`).join('')}</div>` : ''}
        <div class="foot"><button class="btn ghost" id="mcancel">Cancel</button><button class="btn" id="msave">Save pins</button></div>`;
      return;
    }
    const b = data.pins.some(p => p.building === sel) ? sel : '';
    if (!b) {
      const list = data.pins.map(p => ({ b: p.building, c: info(p.building).counts })).sort((x, y) => y.c.available - x.c.available);
      const tot = k => list.reduce((n, x) => n + x.c[k], 0);
      panel.innerHTML = `<h3>Campus now</h3><div class="mtot"><div><b style="color:var(--ok)">${tot('available')}</b><span>free</span></div><div><b style="color:var(--warn)">${tot('reserved')}</b><span>reserved</span></div><div><b style="color:var(--bad)">${tot('occupied')}</b><span>occupied</span></div><div><b style="color:var(--dept)">${tot('class')}</b><span>in class</span></div></div>
        ${list.length ? `<div class="mlist">${list.map(x => `<button class="mb" data-pick="${esc(x.b)}"><span class="dot ${tone(x.c)}"></span><b>${esc(x.b)}</b><span class="muted sm">${x.c.available} of ${x.c.total} free</span></button>`).join('')}</div>`
          : emptyState('map', 'No buildings on the map yet', admin ? 'Press Edit pins to place the buildings on the campus.' : 'The admin has not placed the buildings yet.')}`;
      return;
    }
    const i = info(b), c = i.counts;
    panel.innerHTML = `<div class="mhead"><button class="btn ghost s" id="mback">All buildings</button></div><h3>${esc(b)}</h3>
      <p class="muted sm" style="margin:2px 0 10px">${c.available} free · ${c.reserved} reserved · ${c.occupied} occupied · ${c.class} in class</p>
      <div class="mrooms">${i.rooms.map(r => `<div class="mroom"><div><b>${esc(r.code)}</b> <span class="muted sm">${esc(r.name)}</span><div class="muted sm">Floor ${r.floor} · ${r.capacity} seats</div>
        <div>${pill(r.state)} ${r.state === 'available' ? `<span class="muted sm">free for ${dur(r.freeMin)}</span>` : ''}</div></div>
        ${admin ? '' : `<button class="btn s" data-book="${r.id}" ${r.state === 'closed' ? 'disabled' : ''}>Reserve</button>`}</div>`).join('') || '<p class="muted">No rooms in this building yet.</p>'}</div>
      <a class="btn ghost s" id="mall" href="#/rooms" style="margin-top:12px">Open in Rooms</a>`;
  };
  const load = async () => { const d = await api('/map'); if (!box.isConnected) return; data = d; tick(data.now); window._now = data.now; window._rooms = Object.values(data.buildings).flatMap(x => x.rooms); sync(); paintPanel(); };

  panel.onclick = safe(async e => {
    const t = e.target.closest('button, a'); if (!t) return;
    if (t.dataset.pick) { sel = t.dataset.pick; sessionStorage.setItem('s2f-mapsel', sel); const p = data.pins.find(x => x.building === sel); if (map && p) map.panTo([p.lat, p.lng]); sync(); paintPanel(); }
    else if (t.id === 'mback') { sel = ''; sync(); paintPanel(); }
    else if (t.id === 'mall') { rf.building = sel; }
    else if (t.dataset.book) bookDialog(+t.dataset.book, data.now);
    else if (t.dataset.add) { const c = map ? map.getCenter() : { lat: UEP[0], lng: UEP[1] }; data.pins.push({ building: t.dataset.add, lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) }); sync(); paintPanel(); toast('Pin added in the middle of the map. Drag it onto the building.'); }
    else if (t.dataset.del) { data.pins = data.pins.filter(p => p.building !== t.dataset.del); sync(); paintPanel(); }
    else if (t.id === 'mcancel') { edit = false; $('#medit').textContent = 'Edit pins'; await load(); }
    else if (t.id === 'msave') { await api('/map/pins', 'PUT', { pins: data.pins.map(({ building, lat, lng }) => ({ building, lat, lng })) }); edit = false; $('#medit').textContent = 'Edit pins'; toast('Pins saved.'); await load(); }
  });
  if (admin) $('#medit').onclick = safe(async () => { edit = !edit; $('#medit').textContent = edit ? 'Done editing' : 'Edit pins'; if (!edit) await load(); else { sync(); paintPanel(); } });
  await load(); window._refresh = () => (edit ? Promise.resolve() : load()); timer = setInterval(() => { if (!edit) load().catch(() => {}); }, 30000);
}

/* ---------- teacher load scan: photo -> text (cloud OCR or in-browser Tesseract) -> preview -> schedule ---------- */
let tessP = null;
const loadTesseract = () => tessP || (tessP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  s.onload = () => ok(window.Tesseract); s.onerror = () => { tessP = null; no(new Error('Could not load the text reader. Check your internet, or paste the text instead.')); }; document.head.appendChild(s); }));
function prepImage(file) {   // scale to a readable size, grayscale and boost contrast so printed tables read better
  return new Promise((ok, no) => { const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(2400 / img.width, Math.max(1, 1600 / img.width)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
      for (let i = 0; i < px.length; i += 4) { const v = Math.max(0, Math.min(255, ((px[i] * .299 + px[i + 1] * .587 + px[i + 2] * .114) - 128) * 1.35 + 128)); px[i] = px[i + 1] = px[i + 2] = v; }
      g.putImageData(d, 0, 0); ok({ canvas: c, dataUrl: c.toDataURL('image/jpeg', .8) }); };
    img.onerror = () => no(new Error('Could not read that photo.')); img.src = url; });
}
async function readInBrowser(canvas, onProgress) {
  const T = await loadTesseract(), w = await T.createWorker('eng', 1, { logger: m => m.status === 'recognizing text' && onProgress(m.progress) });
  try { await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }); return (await w.recognize(canvas)).data.text; } finally { await w.terminate(); }
}
function loadScanDialog(done) {
  const DAYL = ['M', 'T', 'W', 'Th', 'F', 'S'];
  openDlg(`<div id="lbox"><h2>Scan teacher load</h2><p class="muted sm">Take a photo of your teaching load, or upload a screenshot. Scan2Find reads each subject, day, time and room and fills your schedule. You check everything before it is saved.</p>
    <label class="drop"><input type="file" id="lfile" accept="image/*" hidden><span>${ic('image')}</span><b>Choose or take a photo</b><small>JPG, PNG or a screenshot of the PDF</small></label>
    <details class="manual"><summary>Or paste the text</summary><textarea id="ltext" rows="5" placeholder="IT 201 Data Structures  BSIT 2A  3  MWF 8:00-9:00 AM  IT-101"></textarea><button type="button" class="btn s" id="lparse">Read text</button></details>
    <div class="lprog" id="lprog" hidden><div class="bar"><i id="lbar"></i></div><span class="muted sm" id="lmsg"></span></div>
    <div class="foot"><button type="button" class="btn ghost" id="cx">Cancel</button></div></div>`, 'wide');
  const box = $('#lbox', dlg), prog = (msg, p) => { $('#lprog', dlg).hidden = false; $('#lmsg', dlg).textContent = msg; $('#lbar', dlg).style.width = Math.round((p || 0) * 100) + '%'; };
  $('#cx', dlg).onclick = () => dlg.close();
  const preview = r => {
    const rooms = r.rooms, roomOpts = sel => `<option value="">Room…</option>${rooms.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.code)} · ${esc(x.name)}</option>`).join('')}`;
    box.innerHTML = `<h2>Check your classes</h2><p class="muted sm">${r.items.length ? `Found ${r.items.length} class${r.items.length > 1 ? 'es' : ''}. Fix anything that looks wrong, untick what you do not want, then add them.` : 'No classes found in that text.'}</p>
      <div class="lrows">${r.items.map((it, i) => `<div class="lrow ${it.ok ? '' : 'review'}" data-i="${i}">
        <label class="lchk"><input type="checkbox" class="lon" checked></label>
        <div class="lmain"><div class="lf"><input class="ls" value="${esc(it.subject)}" placeholder="Subject"><input class="lsec" value="${esc(it.section)}" placeholder="Section"></div>
          <div class="lf"><div class="daychk sm">${DAYL.map((d, k) => `<label><input type="checkbox" class="ld" value="${k + 1}" ${it.days.includes(k + 1) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div>
            <input type="time" class="lst" value="${it.start}"><input type="time" class="len" value="${it.end}"><select class="lroom">${roomOpts(it.roomId)}</select></div>
          ${it.notes.length ? `<div class="lnote">${esc(it.notes.join(' '))}</div>` : ''}<div class="lerr"></div></div></div>`).join('')}</div>
      ${r.skipped.length ? `<details class="manual"><summary>${r.skipped.length} line${r.skipped.length > 1 ? 's' : ''} I could not use</summary><div class="muted sm" style="white-space:pre-wrap">${esc(r.skipped.join('\n'))}</div></details>` : ''}
      <div class="foot"><button type="button" class="btn ghost" id="lback">Back</button><button type="button" class="btn" id="lsave" ${r.items.length ? '' : 'disabled'}>Add classes</button></div>`;
    $('#lback', dlg).onclick = () => loadScanDialog(done);
    $('#lsave', dlg).onclick = safe(async () => {
      const rows = [...box.querySelectorAll('.lrow')].filter(x => $('.lon', x).checked), idx = rows.map(x => +x.dataset.i);
      box.querySelectorAll('.lerr').forEach(e => (e.textContent = ''));
      const items = rows.map(x => ({ roomId: +$('.lroom', x).value || 0, subject: $('.ls', x).value, section: $('.lsec', x).value, days: [...x.querySelectorAll('.ld:checked')].map(c => +c.value), start: $('.lst', x).value, end: $('.len', x).value }));
      if (!items.length) return toast('Tick at least one class.', false);
      const res = await api('/schedule/scan/confirm', 'POST', { text: r.text, items });
      res.errors.forEach(e => { const row = rows[e.index]; if (row) { row.classList.add('review'); $('.lerr', row).textContent = e.error; } });
      if (!res.added) return toast(res.errors[0] ? res.errors[0].error : 'Nothing was added.', false);
      box.innerHTML = `<h2>${res.added} class${res.added > 1 ? 'es' : ''} added</h2><p class="muted">Those rooms are now blocked at those times.${res.errors.length ? ` ${res.errors.length} class${res.errors.length > 1 ? 'es were' : ' was'} skipped:` : ''}</p>
        ${res.errors.length ? `<ul class="muted sm">${res.errors.map(e => `<li>${esc(items[e.index].subject || 'Class')}: ${esc(e.error)}</li>`).join('')}</ul>` : ''}
        <div class="foot"><button type="button" class="btn ghost" id="lundo">Undo this scan</button><button type="button" class="btn" id="ldone">Done</button></div>`;
      $('#ldone', dlg).onclick = () => { dlg.close(); done(); };
      $('#lundo', dlg).onclick = safe(async () => { await api('/schedule/load/' + res.loadId, 'DELETE'); dlg.close(); toast('Scan undone.'); done(); });
    });
  };
  const parse = async (text, canvas, dataUrl) => {
    try {
      let r;
      if (text) r = await api('/schedule/scan', 'POST', { text });
      else {
        const mode = await api('/schedule/scan/mode');
        if (mode.cloud) { prog('Reading your load…', .4); r = await api('/schedule/scan', 'POST', { image: dataUrl }); }
        else { prog('Loading the text reader…', .05); const t = await readInBrowser(canvas, p => prog('Reading your load…', .1 + p * .85)); prog('Finding classes…', .98); r = await api('/schedule/scan', 'POST', { text: t }); }
      }
      preview(r);
    } catch (e) { $('#lprog', dlg).hidden = true; toast(e.message, false); }
  };
  $('#lfile', dlg).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { prog('Preparing the photo…', .02); const { canvas, dataUrl } = await prepImage(f); await parse('', canvas, dataUrl); } catch (err) { $('#lprog', dlg).hidden = true; toast(err.message, false); } };
  $('#lparse', dlg).onclick = () => { const t = $('#ltext', dlg).value.trim(); if (!t) return toast('Paste the text first.', false); prog('Finding classes…', .5); parse(t); };
}

/* ---------- boot ---------- */
async function boot() {
  me = await api('/auth/me').catch(() => null);
  if (!me) return renderLogin();
  shell(); route();
}
addEventListener('hashchange', () => { if (me) route(); });
addEventListener('resize', moveBubble);
boot();
