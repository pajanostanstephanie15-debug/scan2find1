// Notifications: stored "room freed" notices + live "about to be released" warnings.
const router = require('express').Router();
const { run, get, all, nowLocal, toMin, hm, utcStr, confirmMin, RULES } = require('../database/db');
const { requireAuth } = require('./auth');

router.get('/', requireAuth, async (req, res) => {
  const { date, time } = nowLocal(), nowM = toMin(time), out = [];
  const mine = await all("SELECT b.id,b.start_time,b.confirm_by,r.code FROM bookings b JOIN rooms r ON r.id=b.room_id WHERE b.user_id=? AND b.date=? AND b.status='reserved'", [req.user.id, date]);
  for (const b of mine) {
    const deadline = confirmMin(b);   // the stored confirm-by time (the check-in timer)
    if (deadline - nowM <= RULES.RELEASE_WARN_MIN && deadline > nowM)
      out.push({ key: 'rel' + b.id, type: 'release_soon', booking_id: b.id, room_code: b.code, deadline: hm(deadline),
        message: `Your reservation for ${b.code} will be released soon. Scan the room QR now to keep it.` });
  }
  const stored = await all("SELECT id,type,message,booking_id FROM notifications WHERE user_id=? AND read_at IS NULL AND created_at>? ORDER BY id DESC", [req.user.id, utcStr(Date.now() - 1800000)]);
  for (const n of stored) out.push({ key: 'n' + n.id, id: n.id, type: n.type, message: n.message, booking_id: n.booking_id });
  res.json(out);
});
router.post('/:id/read', requireAuth, async (req, res) => {
  await run("UPDATE notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?", [req.params.id, req.user.id]);
  res.json({ ok: true });
});
module.exports = router;
