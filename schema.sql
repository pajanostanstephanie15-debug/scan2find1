CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id TEXT NOT NULL UNIQUE,                 -- student ID (e.g. 242680) or teacher ID (e.g. T-1001)
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','teacher','admin')),
  department TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT                                  -- login expires server-side (UTC), old rows are purged
);
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  department TEXT DEFAULT '', building TEXT DEFAULT '', floor INTEGER DEFAULT 1, capacity INTEGER DEFAULT 40,
  resources TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','maintenance')),
  photo TEXT DEFAULT '',                          -- small JPEG data URL uploaded by the admin (optional)
  qr_token TEXT NOT NULL UNIQUE                   -- secret printed inside the room's QR code
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL, start_time TEXT NOT NULL, end_time TEXT NOT NULL, purpose TEXT NOT NULL,
  -- reserved -> (scan room QR) -> occupied -> completed ; reserved -> no_show (no scan) ; reserved -> cancelled
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','occupied','completed','cancelled','no_show')),
  checked_in_at TEXT,
  confirm_by TEXT,                                 -- check-in timer: the room is released if nobody scans before this time (YYYY-MM-DD HH:MM)
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_bookings_room_date ON bookings(room_id, date);
CREATE TABLE IF NOT EXISTS checkin_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  result TEXT NOT NULL, scanned_at TEXT NOT NULL
);

-- Every scanned teacher load is kept, so a whole scan can be undone and re-read later.
CREATE TABLE IF NOT EXISTS teacher_loads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  raw_text TEXT NOT NULL, classes_added INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Weekly recurring timetable: a room with a scheduled class is not bookable at that time.
CREATE TABLE IF NOT EXISTS class_schedule (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  subject TEXT NOT NULL, section TEXT DEFAULT '', instructor TEXT DEFAULT '',
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 7),   -- 1=Mon ... 6=Sat, 7=Sun
  start_time TEXT NOT NULL, end_time TEXT NOT NULL,
  term_start TEXT DEFAULT NULL, term_end TEXT DEFAULT NULL,   -- optional semester range (YYYY-MM-DD)
  load_id INTEGER REFERENCES teacher_loads(id) ON DELETE SET NULL   -- set when the class came from a scanned teacher load
);
CREATE INDEX IF NOT EXISTS idx_class_room_day ON class_schedule(room_id, day);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_id INTEGER REFERENCES bookings(id) ON DELETE CASCADE,
  type TEXT NOT NULL, message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, read_at TEXT
);

-- Live campus map: one pin per building, placed on a real satellite map (latitude / longitude).
CREATE TABLE IF NOT EXISTS map_pins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building TEXT NOT NULL UNIQUE,                  -- matches rooms.building
  lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90), lng REAL NOT NULL CHECK (lng BETWEEN -180 AND 180)
);
