// Subsystem 2b: Class timetable. Rooms with a scheduled class are blocked in the booking engine.
const router = require('express').Router();
const { run, get, all, toMin } = require('../database/db');
const { parseLoad, parseDays } = require('../lib/loadparser');
const { cloudOcrEnabled, ocrImage } = require('../lib/ocr');
const { broadcast } = require('../lib/events');
const { requireAuth, requireAdmin, requireStaff } = require('./auth');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/, DATE = /^\d{4}-\d{2}-\d{2}$/;

function check(b) {
  const subject = String(b.subject || '').trim().slice(0, 80), days = Array.isArray(b.days) ? b.days.map(Number) : parseDays(b.days);
  const start = String(b.start || '').trim(), end = String(b.end || '').trim();
  const term_start = DATE.test(b.termStart || '') ? b.termStart : null, term_end = DATE.test(b.termEnd || '') ? b.termEnd : null;
  let error = null;
  if (!subject) error = 'Subject is required.';
  else if (!days.length || days.some(d => !(d >= 1 && d <= 7))) error = 'Pick at least one day.';
  else if (!TIME.test(start) || !TIME.test(end) || start >= end) error = 'Start must be before end (HH:MM).';
  else if (start < '07:00' || end > '21:00') error = 'Classes must fall between 07:00 and 21:00.';
  else if (term_start && term_end && term_start > term_end) error = 'Semester end is before its start.';
  return { error, row: { subject, section: String(b.section || '').trim().slice(0, 20), instructor: String(b.instructor || '').trim().slice(0, 60), days, start, end, term_start, term_end } };
}
const overlap = (roomId, day, s, e, ignore = 0) => get(
  'SELECT subject,section FROM class_schedule WHERE room_id=? AND day=? AND start_time<? AND end_time>? AND id!=?', [roomId, day, e, s, ignore]);

router.get('/', requireAuth, async (req, res) => res.json(await all(
  `SELECT c.*, r.code AS room_code, r.name AS room_name FROM class_schedule c JOIN rooms r ON r.id=c.room_id
   ${req.query.room ? 'WHERE c.room_id=?' : ''} ORDER BY c.day, c.start_time`, req.query.room ? [req.query.room] : [])));

router.post('/', requireStaff, async (req, res) => {
  const room = await get('SELECT id FROM rooms WHERE id=?', [req.body.roomId]);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  const { error, row } = check(req.body);
  if (error) return res.status(400).json({ error });
  for (const d of row.days) { const o = await overlap(room.id, d, row.start, row.end); if (o) return res.status(409).json({ error: `Overlaps ${o.subject} ${o.section} on the same day.` }); }
  for (const d of row.days) await run('INSERT INTO class_schedule(room_id,subject,section,instructor,day,start_time,end_time,term_start,term_end) VALUES (?,?,?,?,?,?,?,?,?)',
    [room.id, row.subject, row.section, row.instructor, d, row.start, row.end, row.term_start, row.term_end]);
  broadcast();
  res.status(201).json({ added: row.days.length });
});

router.delete('/:id', requireAdmin, async (req, res) => { await run('DELETE FROM class_schedule WHERE id=?', [req.params.id]); broadcast(); res.json({ ok: true }); });

// Bulk import. One class per line:  room_code, days, start, end, subject, section, instructor, term_start, term_end
// e.g.  IT-101, MWF, 08:00, 09:30, IT 201 Data Structures, CS2A, Prof. Villanueva
router.post('/import', requireAdmin, async (req, res) => {
  const lines = String(req.body.csv || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#') && !/^room_?code/i.test(l));
  let added = 0; const errors = [];
  for (const [i, line] of lines.entries()) {
    const [code, days, start, end, subject, section, instructor, termStart, termEnd] = line.split(',').map(x => x.trim());
    const room = await get('SELECT id FROM rooms WHERE code=?', [String(code || '').toUpperCase()]);
    if (!room) { errors.push(`Line ${i + 1}: unknown room "${code}".`); continue; }
    const { error, row } = check({ days, start, end, subject, section, instructor, termStart, termEnd });
    if (error) { errors.push(`Line ${i + 1}: ${error}`); continue; }
    let clash = null;
    for (const d of row.days) clash = clash || await overlap(room.id, d, row.start, row.end);
    if (clash) { errors.push(`Line ${i + 1}: overlaps ${clash.subject}.`); continue; }
    for (const d of row.days) await run('INSERT INTO class_schedule(room_id,subject,section,instructor,day,start_time,end_time,term_start,term_end) VALUES (?,?,?,?,?,?,?,?,?)',
      [room.id, row.subject, row.section, row.instructor, d, row.start, row.end, row.term_start, row.term_end]);
    added += row.days.length;
  }
  if (added) broadcast();
  res.json({ added, errors });
});

// ---- Teacher load scan -------------------------------------------------------------------------------------------
// 1) /scan: the teacher sends a photo (cloud OCR, if configured) or the text the browser already read from it.
//    The server parses every row and answers with a preview. Nothing is saved yet.
// 2) /scan/confirm: the teacher checks the preview, fixes anything, and saves. Every class is checked for overlaps again.
// 3) DELETE /load/:id: one tap undoes the whole scan.
router.get('/scan/mode', requireStaff, (req, res) => res.json({ cloud: cloudOcrEnabled() }));   // tells the browser whether cloud OCR is on
router.post('/scan', requireStaff, async (req, res) => {
  let text = String(req.body.text || '');
  if (!text.trim() && req.body.image) {
    if (!cloudOcrEnabled()) return res.json({ needsBrowserOcr: true });   // no cloud key: the browser reads the photo (Tesseract.js)
    try { text = await ocrImage(req.body.image); } catch (e) { return res.status(502).json({ error: e.message }); }
  }
  if (!text.trim()) return res.status(400).json({ error: 'No text found. Try a clearer, straighter photo, or paste the text.' });
  const rooms = await all('SELECT id,code,name FROM rooms ORDER BY code');
  const { items, skipped } = parseLoad(text.slice(0, 20000), rooms, req.user.role === 'teacher' ? req.user.name : '');
  res.json({ text, items, skipped: skipped.slice(0, 30), rooms: rooms.map(r => ({ id: r.id, code: r.code, name: r.name })) });
});

router.post('/scan/confirm', requireStaff, async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 60) : [];
  if (!items.length) return res.status(400).json({ error: 'Nothing to save.' });
  const load = await run('INSERT INTO teacher_loads(user_id,raw_text) VALUES (?,?)', [req.user.id, String(req.body.text || '').slice(0, 20000)]);
  let added = 0; const errors = [];
  for (const [i, it] of items.entries()) {
    const room = await get('SELECT id,code FROM rooms WHERE id=?', [it.roomId]);
    if (!room) { errors.push({ index: i, error: 'Pick a room.' }); continue; }
    const { error, row } = check({ ...it, instructor: it.instructor || (req.user.role === 'teacher' ? req.user.name : '') });
    if (error) { errors.push({ index: i, error }); continue; }
    let clash = null;
    for (const d of row.days) clash = clash || await overlap(room.id, d, row.start, row.end);
    if (clash) { errors.push({ index: i, error: `${room.code} already has ${clash.subject} then.` }); continue; }
    for (const d of row.days) await run('INSERT INTO class_schedule(room_id,subject,section,instructor,day,start_time,end_time,term_start,term_end,load_id) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [room.id, row.subject, row.section, row.instructor, d, row.start, row.end, row.term_start, row.term_end, load.lastID]);
    added += row.days.length;
  }
  await run('UPDATE teacher_loads SET classes_added=? WHERE id=?', [added, load.lastID]);
  if (added) broadcast();
  res.status(201).json({ loadId: load.lastID, added, errors });
});

router.delete('/load/:id', requireStaff, async (req, res) => {   // undo a scan (its owner or the admin)
  const l = await get('SELECT id,user_id FROM teacher_loads WHERE id=?', [req.params.id]);
  if (!l) return res.status(404).json({ error: 'Scan not found.' });
  if (l.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'That scan belongs to someone else.' });
  await run('DELETE FROM class_schedule WHERE load_id=?', [l.id]);
  await run('DELETE FROM teacher_loads WHERE id=?', [l.id]);
  broadcast();
  res.json({ ok: true });
});

module.exports = router;
