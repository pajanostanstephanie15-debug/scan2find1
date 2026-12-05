// Subsystem 1: Authentication & User Management (ID-only login, roles, cookie sessions).
const router = require('express').Router(), users = require('express').Router();
const crypto = require('crypto');
const { run, get, all, utcStr } = require('../database/db');
const SESSION_DAYS = 7;

const cookie = req => Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean)
  .map(c => { const i = c.indexOf('='); return [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1))]; }));

async function loadUser(req, res, next) {  // gateway middleware: attaches req.user from the session cookie
  const t = cookie(req).sid;
  req.user = t ? await get('SELECT u.id,u.school_id,u.name,u.role,u.department FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND (s.expires_at IS NULL OR s.expires_at>?)', [t, utcStr()]) : null;
  next();
}
const requireAuth = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Please log in first.' }));
const requireAdmin = (req, res, next) =>
  !req.user ? res.status(401).json({ error: 'Please log in first.' })
    : req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admins only.' });

const requireStaff = (req, res, next) =>   // teachers and admins
  !req.user ? res.status(401).json({ error: 'Please log in first.' })
    : ['admin', 'teacher'].includes(req.user.role) ? next() : res.status(403).json({ error: 'Only teachers can add classes.' });

// No sign-up. Student IDs: 6 digits starting with 2 (e.g. 242680). Teacher IDs: T-1001 style.
// The first login with a valid ID creates the account from the name entered; the admin ID is seeded only.
const STUDENT = /^2\d{5}$/, TEACHER = /^T-?\d{3,6}$/;
router.post('/login', async (req, res) => {
  let sid = String(req.body.schoolId || '').trim().toUpperCase().replace(/\s+/g, '');
  const name = String(req.body.name || '').trim().slice(0, 60);
  if (!sid) return res.status(400).json({ error: 'Enter your student or teacher ID.' });
  if (TEACHER.test(sid)) sid = 'T-' + sid.replace(/\D/g, '');
  let u = await get('SELECT * FROM users WHERE school_id=?', [sid]);
  if (u && u.role === 'admin') { /* admin: ID only */ }
  else {
    if (!u && !STUDENT.test(sid) && !TEACHER.test(sid))
      return res.status(401).json({ error: 'Invalid ID. Student IDs are 6 digits starting with 2 (e.g. 242680). Teacher IDs look like T-1001.' });
    if (!name) return res.status(400).json({ error: 'Enter your name.' });
    if (!u) {
      const r = await run('INSERT INTO users(school_id,name,role,department) VALUES (?,?,?,?)', [sid, name, STUDENT.test(sid) ? 'student' : 'teacher', '']);
      u = await get('SELECT * FROM users WHERE id=?', [r.lastID]);
    } else if (name !== u.name) { await run('UPDATE users SET name=? WHERE id=?', [name, u.id]); u.name = name; }
  }
  const token = crypto.randomBytes(24).toString('hex');
  await run('INSERT INTO sessions(token,user_id,expires_at) VALUES (?,?,?)', [token, u.id, utcStr(Date.now() + SESSION_DAYS * 864e5)]);   // sessions expire server-side too
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${req.secure ? '; Secure' : ''}`);   // Secure on HTTPS (cloud)
  res.json({ id: u.id, school_id: u.school_id, name: u.name, role: u.role, department: u.department });
});
router.post('/logout', async (req, res) => {
  const t = cookie(req).sid;
  if (t) await run('DELETE FROM sessions WHERE token=?', [t]);
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0');
  res.json({ ok: true });
});
router.get('/me', (req, res) => res.json(req.user || null));

// Admin: manage who may log in
users.get('/', requireAdmin, async (req, res) => res.json(await all('SELECT id,school_id,name,role,department FROM users ORDER BY role, name')));
users.post('/', requireAdmin, async (req, res) => {
  const { schoolId = '', name = '', role = 'student', department = '' } = req.body, sid = schoolId.trim().toUpperCase();
  if (!sid || !name.trim()) return res.status(400).json({ error: 'ID and name are required.' });
  if (!['student', 'teacher', 'admin'].includes(role)) return res.status(400).json({ error: 'Invalid role.' });
  if (await get('SELECT 1 FROM users WHERE school_id=?', [sid])) return res.status(409).json({ error: 'That ID already exists.' });
  const r = await run('INSERT INTO users(school_id,name,role,department) VALUES (?,?,?,?)', [sid, name.trim(), role, department]);
  res.status(201).json({ id: r.lastID });
});
users.delete('/:id', requireAdmin, async (req, res) => {
  if (+req.params.id === req.user.id) return res.status(400).json({ error: 'You cannot remove your own account.' });
  await run('DELETE FROM users WHERE id=?', [req.params.id]);
  res.json({ ok: true });
});
module.exports = { router, users, loadUser, requireAuth, requireAdmin, requireStaff };
