// Subsystem 2: Room & Resource Catalog (rooms per department, live status, admin management).
const router = require('express').Router();
const { run, get, all, nowLocal, toMin, hm, classBlocks, RULES } = require('../database/db');
const { requireAdmin } = require('./auth');
const { newToken } = require('../database/init-db');
const { broadcast } = require('../lib/events');

// Live status: closed | occupied (QR confirmed) | reserved (held, waiting for QR scan) | available
async function liveRooms(viewer) {   // viewer = req.user; names of other people are only visible to admins
  const { date, time } = nowLocal(), nowM = toMin(time);
  const rooms = await all("SELECT id,code,name,department,building,floor,capacity,resources,status,qr_token,(photo!='' ) AS has_photo,length(photo) AS photo_v FROM rooms ORDER BY department, building, code");
  const cls = await classBlocks(date);
  const bs = await all(`SELECT b.id,b.room_id,b.user_id,b.start_time,b.end_time,b.status,u.name AS booked_by FROM bookings b
    JOIN users u ON u.id=b.user_id WHERE b.date=? AND b.status IN ('reserved','occupied') ORDER BY b.start_time`, [date]);
  return {
    now: { date, time },
    rooms: rooms.map(r => {
      const classes = cls.filter(x => x.room_id === r.id).map(x => ({ start_time: x.start_time, end_time: x.end_time, status: 'class', subject: x.subject, section: x.section, instructor: x.instructor }));
      const inClass = classes.find(x => toMin(x.start_time) <= nowM && nowM < toMin(x.end_time));
      const nextClass = classes.find(x => toMin(x.start_time) > nowM);
      const list = bs.filter(b => b.room_id === r.id);
      const occ = list.find(b => b.status === 'occupied');
      const held = list.find(b => b.status === 'reserved' && nowM >= toMin(b.start_time) - RULES.EARLY_MIN);
      const next = list.find(b => b.status === 'reserved' && b !== held);
      const hide = b => b && { ...b, mine: !!viewer && b.user_id === viewer.id, booked_by: viewer && viewer.role === 'admin' ? b.booked_by : undefined, user_id: undefined };
      const current = hide(occ || held || null);
      const state = r.status === 'maintenance' ? 'closed' : inClass ? 'class' : occ ? 'occupied' : held ? 'reserved' : 'available';
      const slots = [...list.map(b => ({ start_time: b.start_time, end_time: b.end_time, status: b.status })), ...classes].sort((a, b) => a.start_time.localeCompare(b.start_time));
      let freeMin = 0;   // minutes this room stays free from now (until the next reservation or closing time)
      if (state === 'available') {
        const stops = [toMin(RULES.CLOSE), next && toMin(next.start_time), nextClass && toMin(nextClass.start_time)].filter(x => x);
        freeMin = Math.max(0, Math.min(...stops) - Math.max(nowM, toMin(RULES.OPEN)));
      }
      const { qr_token, ...pub } = r; pub.has_photo = !!pub.has_photo;   // the QR secret never leaves the server except through the admin QR endpoint
      return { ...pub, state, current, next: hide(next) || null, slots, freeMin, class_now: inClass || null, class_next: nextClass || null };
    })
  };
}

router.get('/', async (req, res) => res.json(await liveRooms(req.user)));
router.get('/stats', requireAdmin, async (req, res) => {
  const { now, rooms } = await liveRooms(req.user);
  const count = s => rooms.filter(r => r.state === s).length;
  const one = async (sql, p) => (await get(sql, p)).n;
  res.json({
    total: rooms.length, available: count('available'), reserved: count('reserved'), occupied: count('occupied'), closed: count('closed'),
    bookingsToday: await one("SELECT COUNT(*) n FROM bookings WHERE date=? AND status!='cancelled'", [now.date]),
    checkinsToday: await one("SELECT COUNT(*) n FROM checkin_logs WHERE result='ok' AND scanned_at LIKE ?", [now.date + '%']),
    noShowsToday: await one("SELECT COUNT(*) n FROM bookings WHERE date=? AND status='no_show'", [now.date])
  });
});
router.get('/:id/schedule', async (req, res) => {   // a room's busy slots for one date: reservations + timetable classes
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : nowLocal().date;
  const rows = await all(`SELECT b.user_id,b.start_time,b.end_time,b.status,u.name AS booked_by FROM bookings b
    JOIN users u ON u.id=b.user_id WHERE b.room_id=? AND b.date=? AND b.status IN ('reserved','occupied') ORDER BY b.start_time`, [req.params.id, date]);
  const admin = req.user && req.user.role === 'admin';   // privacy: students/teachers only see times, not who booked
  const classes = (await classBlocks(date, +req.params.id)).map(c => ({ start_time: c.start_time, end_time: c.end_time, status: 'class', subject: c.subject, section: c.section, instructor: c.instructor }));
  res.json([...rows.map(b => ({ start_time: b.start_time, end_time: b.end_time, status: b.status, mine: !!req.user && b.user_id === req.user.id, booked_by: admin ? b.booked_by : undefined })), ...classes]
    .sort((a, b) => a.start_time.localeCompare(b.start_time)));
});

router.get('/:id/photo', async (req, res) => {   // served as a real image so the 20-second room polling stays light
  const r = await get("SELECT photo FROM rooms WHERE id=?", [req.params.id]);
  const m = r && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(r.photo || '');
  if (!m) return res.status(404).end();
  res.set({ 'Content-Type': m[1], 'Cache-Control': 'public, max-age=31536000, immutable' }).send(Buffer.from(m[2], 'base64'));
});

// Admin insights: busiest rooms, busiest hours, no-show rate per department (reservations only).
router.get('/analytics', requireAdmin, async (req, res) => {
  const days = [7, 30, 90].includes(+req.query.days) ? +req.query.days : 30;
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const rows = await all(`SELECT b.status,b.start_time,b.end_time,r.code,r.name,r.department FROM bookings b JOIN rooms r ON r.id=b.room_id
    WHERE b.date>=? AND b.status!='cancelled'`, [since]);
  const byRoom = {}, hours = Array(14).fill(0), dept = {};
  for (const b of rows) {
    const k = b.code; byRoom[k] = byRoom[k] || { code: b.code, name: b.name, count: 0, minutes: 0 };
    byRoom[k].count++; byRoom[k].minutes += toMin(b.end_time) - toMin(b.start_time);
    for (let h = 7; h < 21; h++) if (toMin(b.start_time) < (h + 1) * 60 && toMin(b.end_time) > h * 60) hours[h - 7]++;
    if (['completed', 'occupied', 'no_show'].includes(b.status)) {   // finished outcomes only; upcoming ones are not counted yet
      const d = dept[b.department || 'Other'] = dept[b.department || 'Other'] || { department: b.department || 'Other', total: 0, noShows: 0 };
      d.total++; if (b.status === 'no_show') d.noShows++;
    }
  }
  res.json({ days, total: rows.length,
    rooms: Object.values(byRoom).sort((a, b) => b.count - a.count).slice(0, 8),
    hours: hours.map((n, i) => ({ hour: i + 7, count: n })),
    departments: Object.values(dept).map(d => ({ ...d, rate: d.total ? Math.round(d.noShows / d.total * 1000) / 10 : 0 })).sort((a, b) => b.rate - a.rate) });
});

const clean = b => ({ code: String(b.code || '').trim().toUpperCase(), name: String(b.name || '').trim(), department: b.department || '',
  building: b.building || '', floor: +b.floor || 1, capacity: +b.capacity || 40, resources: b.resources || '' });

const PHOTO = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const photoOf = b => (typeof b.photo === 'string' && PHOTO.test(b.photo) && b.photo.length < 600000 ? b.photo : null);   // null = leave as is

router.post('/', requireAdmin, async (req, res) => {
  const r = clean(req.body);
  if (!r.code || !r.name) return res.status(400).json({ error: 'Room code and name are required.' });
  if (await get('SELECT 1 FROM rooms WHERE code=?', [r.code])) return res.status(409).json({ error: 'Room code already exists.' });
  const x = await run('INSERT INTO rooms(code,name,department,building,floor,capacity,resources,qr_token) VALUES (?,?,?,?,?,?,?,?)',
    [r.code, r.name, r.department, r.building, r.floor, r.capacity, r.resources, newToken()]);
  if (photoOf(req.body)) await run('UPDATE rooms SET photo=? WHERE id=?', [photoOf(req.body), x.lastID]);
  broadcast();
  res.status(201).json({ id: x.lastID });
});
router.put('/:id', requireAdmin, async (req, res) => {
  const r = clean(req.body);
  if (!r.code || !r.name) return res.status(400).json({ error: 'Room code and name are required.' });
  if (await get('SELECT 1 FROM rooms WHERE code=? AND id!=?', [r.code, req.params.id])) return res.status(409).json({ error: 'Room code already exists.' });
  await run('UPDATE rooms SET code=?,name=?,department=?,building=?,floor=?,capacity=?,resources=? WHERE id=?',
    [r.code, r.name, r.department, r.building, r.floor, r.capacity, r.resources, req.params.id]);
  if (req.body.removePhoto) await run("UPDATE rooms SET photo='' WHERE id=?", [req.params.id]);
  else if (photoOf(req.body)) await run('UPDATE rooms SET photo=? WHERE id=?', [photoOf(req.body), req.params.id]);
  broadcast();
  res.json({ ok: true });
});
router.patch('/:id/status', requireAdmin, async (req, res) => {
  await run("UPDATE rooms SET status = CASE status WHEN 'active' THEN 'maintenance' ELSE 'active' END WHERE id=?", [req.params.id]);
  broadcast();
  res.json({ ok: true });
});
router.delete('/:id', requireAdmin, async (req, res) => { await run('DELETE FROM rooms WHERE id=?', [req.params.id]); broadcast(); res.json({ ok: true }); });

router.liveRooms = liveRooms;   // reused by the campus map
module.exports = router;
