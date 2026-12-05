// Subsystem 3: Availability & Booking Engine (conflict detection, reservation lifecycle).
const router = require('express').Router();
const { run, get, all, nowLocal, toMin, classBlocks, notifyNext, confirmByFor, RULES } = require('../database/db');
const { broadcast } = require('../lib/events');
const { requireAuth, requireAdmin } = require('./auth');

const SELECT = `SELECT b.*, r.code AS room_code, r.name AS room_name, r.department, r.building, u.name AS user_name, u.school_id
  FROM bookings b JOIN rooms r ON r.id=b.room_id JOIN users u ON u.id=b.user_id`;
const ACTIVE = "('reserved','occupied')";

router.post('/', requireAuth, async (req, res) => {
  if (req.user.role === 'admin') return res.status(403).json({ error: 'Admins manage rooms; log in as a student or teacher to reserve.' });
  const { roomId, date, start, end, purpose = '' } = req.body, now = nowLocal();
  const room = await get('SELECT * FROM rooms WHERE id=?', [roomId]);
  let error = null;
  if (!room) error = 'Room not found.';
  else if (room.status === 'maintenance') error = 'This room is closed for maintenance.';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || date < now.date) error = 'Pick today or a later date.';
  else if (!(start >= RULES.OPEN && start < end && end <= RULES.CLOSE)) error = `Start must be before end, between ${RULES.OPEN} and ${RULES.CLOSE}.`;
  else if (date === now.date && start < now.time) error = 'That start time has already passed.';
  else if (!purpose.trim()) error = 'Add a short purpose.';
  else if (await get(`SELECT 1 FROM bookings WHERE room_id=? AND date=? AND status IN ${ACTIVE} AND start_time<? AND end_time>?`, [roomId, date, end, start]))
    error = 'That time overlaps an existing reservation.';
  else if (await get(`SELECT 1 FROM bookings WHERE user_id=? AND date=? AND status IN ${ACTIVE} AND start_time<? AND end_time>?`, [req.user.id, date, end, start]))
    error = 'You already have another room reserved at that time.';
  if (!error) {   // a scheduled class (weekly timetable) blocks the room
    const c = (await classBlocks(date, room.id)).find(x => x.start_time < end && x.end_time > start);
    if (c) error = `${room.code} has a scheduled class then (${c.subject}${c.section ? ' · ' + c.section : ''}, ${c.start_time}–${c.end_time}).`;
  }
  if (error) return res.status(error === 'Room not found.' ? 404 : 409).json({ error });
  const r = await run('INSERT INTO bookings(room_id,user_id,date,start_time,end_time,purpose,confirm_by) VALUES (?,?,?,?,?,?,?)',
    [roomId, req.user.id, date, start, end, purpose.trim(), confirmByFor(date, start, end, now)]);   // the check-in timer starts here
  broadcast();
  res.status(201).json(await get(`${SELECT} WHERE b.id=?`, [r.lastID]));
});

router.get('/mine', requireAuth, async (req, res) => {   // active + the last 14 days of history
  const now = nowLocal(), since = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  res.json({ now, bookings: await all(`${SELECT} WHERE b.user_id=? AND b.date>=? ORDER BY b.date DESC,b.start_time DESC`, [req.user.id, since]) });
});
router.get('/', requireAdmin, async (req, res) =>
  res.json({ now: nowLocal(), bookings: await all(`${SELECT} WHERE b.date>=? ORDER BY b.date,b.start_time`, [nowLocal().date]) }));

async function own(req, res) {
  const b = await get('SELECT * FROM bookings WHERE id=?', [req.params.id]);
  if (!b) { res.status(404).json({ error: 'Reservation not found.' }); return null; }
  if (b.user_id !== req.user.id && req.user.role !== 'admin') { res.status(403).json({ error: 'Not your reservation.' }); return null; }
  return b;
}
router.delete('/:id', requireAuth, async (req, res) => {          // cancel (before check-in)
  const b = await own(req, res); if (!b) return;
  if (b.status !== 'reserved') return res.status(409).json({ error: 'Only reservations that have not started can be cancelled.' });
  await run("UPDATE bookings SET status='cancelled' WHERE id=?", [b.id]);
  if (b.date === nowLocal().date) await notifyNext(b.room_id);
  broadcast();
  res.json({ ok: true });
});
router.patch('/:id/end', requireAuth, async (req, res) => {       // finish early -> room becomes available
  const b = await own(req, res); if (!b) return;
  if (b.status !== 'occupied') return res.status(409).json({ error: 'This session is not active.' });
  await run("UPDATE bookings SET status='completed' WHERE id=?", [b.id]);
  await notifyNext(b.room_id);   // room freed early -> tell whoever is next
  broadcast();
  res.json({ ok: true });
});
module.exports = router;
