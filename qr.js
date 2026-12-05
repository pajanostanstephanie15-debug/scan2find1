// Subsystem 4: QR Generation & Check-in Validation (one QR per room; a scan confirms occupancy).
const router = require('express').Router();
const QRCode = require('qrcode');
const { run, get, all, nowLocal, toMin, hm, classBlocks, confirmMin, RULES } = require('../database/db');
const { broadcast } = require('../lib/events');
const { requireAuth, requireAdmin } = require('./auth');
const { publicBase } = require('../lib/net');

// Admin: QR image for a room. The QR holds a link, so a phone camera opens the app and checks in.
router.get('/room/:id', requireAdmin, async (req, res) => {
  const r = await get('SELECT id,code,name,building,department,qr_token FROM rooms WHERE id=?', [req.params.id]);
  if (!r) return res.status(404).json({ error: 'Room not found.' });
  const base = publicBase(req, req.query.base);
  const url = `${base}/#/checkin/${r.qr_token}`;
  res.json({ room: { id: r.id, code: r.code, name: r.name, building: r.building, department: r.department }, url,
    image: await QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#292823', light: '#ffffff' } }) });
});

// User: scan a room's QR -> confirm the room is now occupied by the person who reserved it.
router.post('/checkin', requireAuth, async (req, res) => {
  const { token, code } = req.body, now = nowLocal(), nowM = toMin(now.time);
  const room = token ? await get('SELECT * FROM rooms WHERE qr_token=?', [String(token).trim()])
    : RULES.ALLOW_CODE_CHECKIN && code ? await get('SELECT * FROM rooms WHERE code=?', [String(code).trim().toUpperCase()]) : null;
  if (!room) return res.json({ result: 'unknown_room' });

  const mine = await all("SELECT * FROM bookings WHERE room_id=? AND user_id=? AND date=? ORDER BY start_time", [room.id, req.user.id, now.date]);
  let result, booking = null;
  if (room.status === 'maintenance') result = 'closed';
  else if ((booking = mine.find(b => b.status === 'occupied'))) result = 'already';
  else if ((booking = mine.find(b => b.status === 'reserved' && nowM >= toMin(b.start_time) - RULES.EARLY_MIN && nowM < toMin(b.end_time) && nowM < confirmMin(b)))) {
    if (await get("SELECT 1 FROM bookings WHERE room_id=? AND date=? AND status='occupied' AND id!=?", [room.id, now.date, booking.id])) { result = 'busy'; booking = null; }
    else {
      await run("UPDATE bookings SET status='occupied', checked_in_at=? WHERE id=?", [now.time, booking.id]);
      booking.status = 'occupied'; booking.checked_in_at = now.time; result = 'ok';
    }
  }
  else if ((booking = mine.find(b => b.status === 'reserved' && toMin(b.start_time) - RULES.EARLY_MIN > nowM))) {
    // Early start: allowed when the room is genuinely free right now (nobody inside, no class before this slot begins).
    const busy = await get("SELECT 1 FROM bookings WHERE room_id=? AND date=? AND status='occupied'", [room.id, now.date]);
    const clash = (await classBlocks(now.date, room.id)).some(c => toMin(c.start_time) < toMin(booking.start_time) && toMin(c.end_time) > nowM);
    const gap = await get("SELECT 1 FROM bookings WHERE room_id=? AND date=? AND status='reserved' AND id!=? AND start_time<? AND end_time>?", [room.id, now.date, booking.id, booking.start_time, now.time]);
    if (!busy && !clash && !gap && nowM >= toMin(RULES.OPEN)) {
      await run("UPDATE bookings SET status='occupied', checked_in_at=?, start_time=? WHERE id=?", [now.time, now.time, booking.id]);
      booking.status = 'occupied'; booking.checked_in_at = now.time; booking.start_time = now.time; result = 'ok';
    } else result = 'too_early';
  }
  else if ((booking = mine.filter(b => b.status === 'no_show').pop())) result = 'expired';
  else result = 'no_booking';

  if (result === 'ok' && booking) await run("UPDATE notifications SET read_at=CURRENT_TIMESTAMP WHERE booking_id=? AND read_at IS NULL", [booking.id]);
  await run('INSERT INTO checkin_logs(room_id,booking_id,user_id,result,scanned_at) VALUES (?,?,?,?,?)',
    [room.id, booking ? booking.id : null, req.user.id, result, `${now.date} ${now.time}`]);
  if (result === 'ok') broadcast();
  res.json({ result, room: { id: room.id, code: room.code, name: room.name, building: room.building }, booking,
    rules: { earlyMin: RULES.EARLY_MIN, graceMin: RULES.GRACE_MIN, holdMin: RULES.HOLD_MIN } });
});

router.get('/logs', requireAdmin, async (req, res) =>
  res.json(await all(`SELECT l.id,l.result,l.scanned_at,r.code AS room_code,u.name AS user_name,u.school_id FROM checkin_logs l
    LEFT JOIN rooms r ON r.id=l.room_id LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT ${Math.min(+req.query.limit || 50, 200)}`)));

module.exports = router;
