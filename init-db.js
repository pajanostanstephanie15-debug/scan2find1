// Creates tables and seeds sample users/rooms. Safe to run repeatedly.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { kind, exec, run, get, all, nowLocal } = require('./db');
const token = () => crypto.randomBytes(8).toString('hex');

const CCS = 'College of Computer Studies', COE = 'College of Engineering', CBA = 'College of Business', CED = 'College of Education';

async function upgradeSqlite() {   // older SQLite files: add the columns that newer versions need (CREATE TABLE IF NOT EXISTS will not)
  const cols = await all('PRAGMA table_info(users)');
  if (cols.length && !cols.some(c => c.name === 'school_id'))   // v1 -> v2: the old email/password schema is replaced (sample data only)
    await exec('DROP TABLE IF EXISTS qr_logs; DROP TABLE IF EXISTS bookings; DROP TABLE IF EXISTS rooms; DROP TABLE IF EXISTS sessions; DROP TABLE IF EXISTS users;');
  const has = async (t, c) => (await all(`PRAGMA table_info(${t})`)).some(x => x.name === c);
  const add = async (t, c, def) => { if ((await all(`PRAGMA table_info(${t})`)).length && !(await has(t, c))) await run(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); };
  await add('rooms', 'photo', "TEXT DEFAULT ''");                 // v5
  await add('sessions', 'expires_at', 'TEXT');                    // v12: server-side login expiry
  await add('bookings', 'confirm_by', 'TEXT');                    // v12: check-in timer
  if ((await all('PRAGMA table_info(map_pins)')).some(c => c.name === 'x')) await exec('DROP TABLE map_pins');   // first v12 draft used x/y percent pins; now real lat/lng
  await exec('DROP TABLE IF EXISTS map_config');
  await exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));   // creates teacher_loads and map_pins on old files
  await add('class_schedule', 'load_id', 'INTEGER');              // v12: class came from a scanned teacher load
  await run("UPDATE class_schedule SET term_start=NULL WHERE term_start=''"); await run("UPDATE class_schedule SET term_end=NULL WHERE term_end=''");
}

async function init() {
  if (kind === 'sqlite') await upgradeSqlite();
  else {
    if ((await all("SHOW TABLES LIKE 'map_pins'")).length && (await all("SHOW COLUMNS FROM map_pins LIKE 'x'")).length) await exec('DROP TABLE map_pins');
    await exec('DROP TABLE IF EXISTS map_config');
    await exec(fs.readFileSync(path.join(__dirname, 'schema.mysql.sql'), 'utf8'));
  }

  if (!(await get('SELECT 1 FROM users'))) {
    const users = [['ADMIN', 'Administrator', 'admin', ''],
      ['242680', 'Juan Dela Cruz', 'student', CCS], ['242681', 'Maria Santos', 'student', COE], ['242682', 'Ana Reyes', 'student', CBA],
      ['T-1001', 'Prof. Ramon Villanueva', 'teacher', CCS], ['T-1002', 'Prof. Liza Aquino', 'teacher', COE]];
    for (const u of users) await run('INSERT INTO users(school_id,name,role,department) VALUES (?,?,?,?)', u);
  }
  if (!(await get('SELECT 1 FROM rooms'))) {
    const rooms = [['IT-101', 'Computer Lab 101', CCS, 'Tech Building', 1, 40, 'PCs, projector'],
      ['IT-102', 'Computer Lab 102', CCS, 'Tech Building', 1, 40, 'PCs, projector'],
      ['CS-201', 'Lecture Room 201', CCS, 'Tech Building', 2, 45, 'Projector, whiteboard'],
      ['ENG-301', 'Drafting Hall', COE, 'Engineering Building', 3, 35, 'Drafting tables'],
      ['ENG-105', 'Materials Lab', COE, 'Engineering Building', 1, 30, 'Lab benches, whiteboard'],
      ['BUS-110', 'Seminar Room 110', CBA, 'Business Building', 1, 50, 'Projector, sound system'],
      ['BUS-204', 'Case Study Room', CBA, 'Business Building', 2, 25, 'Smart TV, whiteboard'],
      ['EDU-102', 'Micro-Teaching Room', CED, 'Education Building', 1, 30, 'Projector, camera']];
    for (const r of rooms) await run('INSERT INTO rooms(code,name,department,building,floor,capacity,resources,qr_token) VALUES (?,?,?,?,?,?,?,?)', [...r, token()]);
  }
  if (!(await get('SELECT 1 FROM class_schedule'))) await seedClasses();
  if (!(await get('SELECT 1 FROM map_pins'))) await seedMap();
  if (process.env.SEED_DEMO !== '0' && !(await get('SELECT 1 FROM bookings'))) await seedHistory();
}

// Starter pins on the University of Eastern Philippines campus (Catarman). They are approximate: the admin drags each one onto its real building.
async function seedMap() {
  const spots = { 'Tech Building': [12.51001, 124.6642], 'Engineering Building': [12.50988, 124.66302], 'Business Building': [12.50952, 124.66569], 'Education Building': [12.50922, 124.66354] };
  for (const [b, [lat, lng]] of Object.entries(spots)) await run('INSERT INTO map_pins(building,lat,lng) VALUES (?,?,?)', [b, lat, lng]);
}

// Sample weekly timetable so the class-schedule feature has something to show.
async function seedClasses() {
  const room = async code => (await get('SELECT id FROM rooms WHERE code=?', [code])).id;
  const rows = [['IT-101', 'IT 201 Data Structures', 'CS2A', 'Prof. Ramon Villanueva', [1, 3], '08:00', '09:30'],
    ['IT-101', 'IT 305 Web Systems', 'CS3B', 'Prof. Ramon Villanueva', [2, 4], '13:00', '14:30'],
    ['IT-102', 'IT 110 Programming 1', 'CS1C', 'Prof. Ramon Villanueva', [1, 3, 5], '10:00', '11:00'],
    ['CS-201', 'GE 101 Understanding the Self', 'CS1A', 'TBA', [2, 4], '09:00', '10:30'],
    ['ENG-301', 'ENG 220 Engineering Drawing', 'CE2A', 'Prof. Liza Aquino', [1, 3], '13:00', '16:00'],
    ['BUS-110', 'BA 101 Principles of Management', 'BA1A', 'TBA', [1, 3, 5], '09:00', '10:00'],
    ['EDU-102', 'EDUC 301 Micro-Teaching', 'ED3A', 'TBA', [2, 4], '14:00', '16:00']];
  for (const [code, subject, section, instructor, days, s, e] of rows) {
    const id = await room(code);
    for (const day of days) await run('INSERT INTO class_schedule(room_id,subject,section,instructor,day,start_time,end_time) VALUES (?,?,?,?,?,?,?)', [id, subject, section, instructor, day, s, e]);
  }
}

// ~30 days of sample reservations (deterministic) so the admin charts are not empty during a demo.
// Disable with SEED_DEMO=0.
async function seedHistory() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rooms = await all('SELECT id,department FROM rooms'), people = await all("SELECT id FROM users WHERE role IN ('student','teacher')");
  const hot = new Set(rooms.slice(0, 3).map(r => r.id));   // a few rooms are busier than others
  const { date: today } = nowLocal();
  for (let back = 1; back <= 30; back++) {
    const d = new Date(Date.parse(today + 'T00:00:00Z') - back * 864e5), date = d.toISOString().slice(0, 10);
    if (d.getUTCDay() === 0) continue;
    const peopleBusy = new Map();
    for (const r of rooms) {
      let h = 8; const n = Math.floor(rnd() * (hot.has(r.id) ? 4 : 3));
      for (let k = 0; k < n && h < 19; k++) {
        h += Math.floor(rnd() * 3) + (rnd() < .5 ? 2 : 0); const len = rnd() < .6 ? 1 : 2; if (h + len > 20) break;
        const u = people[Math.floor(rnd() * people.length)].id, key = u + ':' + h;
        if ([...Array(len)].some((_, i) => peopleBusy.get(u + ':' + (h + i)))) { h += len; continue; }
        [...Array(len)].forEach((_, i) => peopleBusy.set(u + ':' + (h + i), 1));
        const x = rnd(), status = x < .68 ? 'completed' : x < .85 ? 'no_show' : 'cancelled';
        const st = `${String(h).padStart(2, '0')}:00`, en = `${String(h + len).padStart(2, '0')}:00`;
        await run('INSERT INTO bookings(room_id,user_id,date,start_time,end_time,purpose,status,checked_in_at) VALUES (?,?,?,?,?,?,?,?)',
          [r.id, u, date, st, en, 'Group study / review', status, status === 'completed' ? st : null]);
        h += len + 1;
      }
    }
  }
}
module.exports = init;
module.exports.newToken = token;
if (require.main === module) init().then(() => { console.log('Database ready.'); process.exit(0); });
