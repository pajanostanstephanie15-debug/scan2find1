// Shared database access (SQLite by default, MySQL when DB_CLIENT=mysql), rules/config, and time helpers used by the subsystems.
const driver = process.env.DB_CLIENT === 'mysql' ? require('./driver-mysql') : require('./driver-sqlite');
const { run, get, all, exec, kind } = driver;
const { broadcast } = require('../lib/events');

// Business rules (edit here to tune the system)
const num = (v, d) => (v === undefined || v === '' || isNaN(+v) ? d : +v);
const RULES = {
  OPEN: '07:00', CLOSE: '21:00',
  EARLY_MIN: num(process.env.EARLY_MIN, 15),   // QR check-in opens this many minutes BEFORE the start time
  GRACE_MIN: num(process.env.GRACE_MIN, 0),    // minutes allowed AFTER the start time (0 = the room is released exactly at the start time)
  HOLD_MIN: num(process.env.HOLD_MIN, 15),     // "reserve now": when the check-in window is already open, the timer starts the moment the user reserves
  RELEASE_WARN_MIN: 5,   // banner when a reservation will be released within this many minutes
  NOTIFY_WITHIN_MIN: 180, // tell the next person when a room frees up and their slot is within this window
  ALLOW_CODE_CHECKIN: process.env.DEMO !== '0'   // demo helper: allow typing the room code when no camera is available
};

function nowLocal() {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3);
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const t12 = t => { const h = +t.slice(0, 2), m = t.slice(3); return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`; };
const dow = date => { const d = new Date(date + 'T00:00:00Z').getUTCDay(); return d === 0 ? 7 : d; };   // 1=Mon..7=Sun

const utcStr = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');   // same format as CURRENT_TIMESTAMP (UTC)

// Confirm-by deadline stored on every reservation (the check-in timer).
//  - Reserved ahead of time: check-in opens EARLY_MIN before the start and the room is released at start + GRACE_MIN.
//  - Reserved when that window is already open ("reserve now"): the timer starts right after reserving, HOLD_MIN minutes, so nobody waits long.
function confirmByFor(date, start, end, now) {
  const startM = toMin(start), endM = toMin(end), nowM = toMin(now.time);
  const open = date === now.date && nowM >= startM - RULES.EARLY_MIN;
  const m = open ? Math.max(startM + RULES.GRACE_MIN, nowM + RULES.HOLD_MIN) : startM + RULES.GRACE_MIN;
  return `${date} ${hm(Math.min(m, endM, 1439))}`;
}
const confirmMin = b => (b.confirm_by ? toMin(String(b.confirm_by).slice(11, 16)) : toMin(b.start_time) + RULES.GRACE_MIN);

// Scheduled classes of one room on one date (weekly timetable, optional term range).
async function classBlocks(date, roomId) {
  const rows = await all(`SELECT c.*, r.code AS room_code FROM class_schedule c JOIN rooms r ON r.id=c.room_id
    WHERE c.day=? AND (c.term_start IS NULL OR c.term_start<=?) AND (c.term_end IS NULL OR c.term_end>=?)${roomId ? ' AND c.room_id=?' : ''} ORDER BY c.start_time`,
    roomId ? [dow(date), date, date, roomId] : [dow(date), date, date]);
  return rows;
}

// Notify the next reservation holder (same room, later today) that the room is free right now.
async function notifyNext(roomId) {
  const { date, time } = nowLocal(), nowM = toMin(time);
  const room = await get('SELECT code FROM rooms WHERE id=?', [roomId]);
  if (!room) return;
  if (await get("SELECT 1 FROM bookings WHERE room_id=? AND date=? AND status='occupied'", [roomId, date])) return;
  if ((await classBlocks(date, roomId)).some(c => toMin(c.start_time) <= nowM && nowM < toMin(c.end_time))) return;
  const next = await get("SELECT * FROM bookings WHERE room_id=? AND date=? AND status='reserved' AND start_time>? ORDER BY start_time LIMIT 1", [roomId, date, time]);
  if (!next || toMin(next.start_time) - nowM > RULES.NOTIFY_WITHIN_MIN) return;
  if (await get("SELECT 1 FROM notifications WHERE booking_id=? AND type='room_free' AND created_at>?", [next.id, utcStr(Date.now() - 600000)])) return;
  await run('INSERT INTO notifications(user_id,booking_id,type,message) VALUES (?,?,?,?)',
    [next.user_id, next.id, 'room_free', `${room.code} is free right now. Your slot starts at ${t12(next.start_time)}, but you can scan the room QR and start early.`]);
}

// Housekeeping: release reservations nobody confirmed in time, close finished sessions, purge expired logins.
let lastPurge = 0;
async function sweep() {
  const { date, time } = nowLocal(), nowM = toMin(time);
  const rows = await all("SELECT id,room_id,date,start_time,end_time,status,confirm_by FROM bookings WHERE status IN ('reserved','occupied') AND date<=?", [date]);
  let changed = false;
  for (const b of rows) {
    const past = b.date < date;
    if (b.status === 'reserved' && (past || nowM >= confirmMin(b))) {
      await run("UPDATE bookings SET status='no_show' WHERE id=?", [b.id]); changed = true;
      if (!past) await notifyNext(b.room_id);
    }
    else if (b.status === 'occupied' && (past || nowM >= toMin(b.end_time))) { await run("UPDATE bookings SET status='completed' WHERE id=?", [b.id]); changed = true; }
  }
  if (Date.now() - lastPurge > 60000) { lastPurge = Date.now(); await run('DELETE FROM sessions WHERE expires_at IS NOT NULL AND expires_at<?', [utcStr()]); }
  if (changed) broadcast();   // push the change to every open screen (rooms, map)
}
module.exports = { kind, exec, run, get, all, nowLocal, toMin, hm, dow, utcStr, confirmByFor, confirmMin, classBlocks, notifyNext, sweep, RULES };
