-- Scan2Find, MySQL 8.0 build (same tables the app uses, plus the v12 additions).
-- Run once, or let the app do it: DB_CLIENT=mysql npm run init-db
-- Times are TIME/DATE columns; the driver trims TIME to HH:MM for the app.
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  school_id VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  role ENUM('student','teacher','admin') NOT NULL DEFAULT 'student',
  department VARCHAR(100) NOT NULL DEFAULT ''
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sessions (
  token CHAR(64) NOT NULL PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NULL,
  INDEX idx_sessions_user (user_id),
  INDEX idx_sessions_exp (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rooms (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  department VARCHAR(100) NOT NULL DEFAULT '',
  building VARCHAR(100) NOT NULL DEFAULT '',
  floor TINYINT NOT NULL DEFAULT 1,
  capacity SMALLINT UNSIGNED NOT NULL DEFAULT 40,
  resources VARCHAR(255) NOT NULL DEFAULT '',
  status ENUM('active','maintenance') NOT NULL DEFAULT 'active',
  photo MEDIUMTEXT NULL,
  qr_token CHAR(16) NOT NULL UNIQUE,
  INDEX idx_rooms_building (building),
  CONSTRAINT chk_rooms_capacity CHECK (capacity > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bookings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  room_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  purpose VARCHAR(200) NOT NULL,
  status ENUM('reserved','occupied','completed','cancelled','no_show') NOT NULL DEFAULT 'reserved',
  checked_in_at TIME NULL,
  confirm_by DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_bookings_room_date (room_id, date),
  INDEX idx_bookings_user_date (user_id, date),
  INDEX idx_bookings_status_date (status, date),
  CONSTRAINT chk_bookings_time CHECK (end_time > start_time),
  CONSTRAINT fk_bookings_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS checkin_logs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  room_id INT UNSIGNED NULL,
  booking_id INT UNSIGNED NULL,
  user_id INT UNSIGNED NULL,
  result VARCHAR(20) NOT NULL,
  scanned_at DATETIME NOT NULL,
  INDEX idx_logs_scanned (scanned_at),
  CONSTRAINT fk_logs_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL,
  CONSTRAINT fk_logs_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL,
  CONSTRAINT fk_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  booking_id INT UNSIGNED NULL,
  type VARCHAR(30) NOT NULL,
  message VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at DATETIME NULL,
  INDEX idx_notif_user_unread (user_id, read_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notif_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- v12: every scanned teacher load is kept so a whole scan can be undone
CREATE TABLE IF NOT EXISTS teacher_loads (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  raw_text MEDIUMTEXT NOT NULL,
  classes_added INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_loads_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS class_schedule (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  room_id INT UNSIGNED NOT NULL,
  subject VARCHAR(100) NOT NULL,
  section VARCHAR(20) NOT NULL DEFAULT '',
  instructor VARCHAR(100) NOT NULL DEFAULT '',
  day TINYINT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  term_start DATE NULL,
  term_end DATE NULL,
  load_id INT UNSIGNED NULL,
  INDEX idx_class_room_day (room_id, day),
  CONSTRAINT chk_class_day CHECK (day BETWEEN 1 AND 7),
  CONSTRAINT chk_class_time CHECK (end_time > start_time),
  CONSTRAINT fk_class_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_class_load FOREIGN KEY (load_id) REFERENCES teacher_loads(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- v12: live campus map (pins on a real satellite map)
CREATE TABLE IF NOT EXISTS map_pins (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  building VARCHAR(100) NOT NULL UNIQUE,
  lat DECIMAL(9,6) NOT NULL,
  lng DECIMAL(9,6) NOT NULL,
  CONSTRAINT chk_pin_lat CHECK (lat BETWEEN -90 AND 90),
  CONSTRAINT chk_pin_lng CHECK (lng BETWEEN -180 AND 180)
) ENGINE=InnoDB;
