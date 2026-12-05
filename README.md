# Scan2Find — Room Availability & QR Check-in System
SIA 101 Mini-Capstone. Node.js + Express (API gateway), SQLite, vanilla HTML/CSS/JS.

## Run
```
npm install
npm start          # http://localhost:3000 (tables + sample data are created automatically)
```
Delete `database/scan2find.db` once if you ran the older version (the schema changed; the app also auto-upgrades).
Demo IDs (login is ID-only, no sign-up): `242680` student · `T-1001` teacher · `ADMIN` admin.
Set `DEMO=0` to disable typing a room code in the Scan page (QR scan only).

## Flow
1. **Login** with a pre-registered student ID or teacher ID. The admin registers IDs under *Users*.
2. **Students/Teachers** open *Rooms*, filter by department/status, and reserve a time slot (room = *reserved*).
3. Every room has a **QR code** (admin: *Manage rooms → QR / Print all*). On arrival the user scans it (phone camera or *Scan QR* page).
4. Scan accepted → room becomes **occupied**. Check-in opens 15 min before start. No scan within 15 min after start → reservation is released (**no-show**). *End session* frees the room early.
5. **Admin** gets a live dashboard, manages rooms (add/edit/close/delete/QR), reservations, users and check-in logs.

Room states: `available` → `reserved` (held, waiting for scan) → `occupied` (QR confirmed) · `closed` (maintenance).
Booking states: `reserved → occupied → completed`, or `reserved → no_show / cancelled`.

## Architecture (hub-and-spoke)
```
Browser (public/) ──► server.js  API Gateway: CORS, JSON, request log, no-show sweep, session -> req.user
                        ├── /api/auth, /api/users  routes/auth.js     Subsystem 1: ID login, roles, user registry
                        ├── /api/rooms             routes/catalog.js  Subsystem 2: rooms per department, live status
                        ├── /api/bookings          routes/booking.js  Subsystem 3: availability, conflicts, lifecycle
                        └── /api/qr                routes/qr.js       Subsystem 4: room QR generation, check-in validation, logs
                                   └──► SQLite: users, sessions, rooms, bookings, checkin_logs
```

## Integration patterns
| Pattern | Where used | Why |
|---|---|---|
| Hub-and-Spoke | API Gateway ↔ 4 subsystems | One entry point for auth, logging, routing |
| Request-Response | Browser ↔ Gateway; Check-in → Booking Engine | Immediate confirmation of reserve / scan |
| Real-Time (polling) | Rooms, dashboard refresh every 15–20 s | Users see occupied/available changes quickly |
| Scheduled job | `sweep()` every 60 s | Releases no-shows, closes finished sessions |

## Data flows
| # | Source | Destination | Data | Method | Frequency |
|---|---|---|---|---|---|
| 1 | Browser | Gateway → Auth | School ID | REST POST /api/auth/login | On demand |
| 2 | Auth | Browser | Session cookie + role | Set-Cookie | On login |
| 3 | Browser | Catalog | Room list request | REST GET /api/rooms | Every 20 s |
| 4 | Catalog | Booking data | Today's active bookings | SQL query | Per request |
| 5 | Browser | Booking Engine | Reservation (room, date, time, purpose) | REST POST /api/bookings | On demand |
| 6 | Booking Engine | Database | Reservation record | SQL insert | On demand |
| 7 | Admin | QR subsystem | QR request for a room | REST GET /api/qr/room/:id | On demand |
| 8 | Browser (scan) | QR subsystem | Room token | REST POST /api/qr/checkin | On scan |
| 9 | QR subsystem | Booking Engine data | Status reserved → occupied | SQL update | On scan |
| 10 | QR subsystem | Check-in log | Scan result | SQL insert | On scan |
| 11 | Sweep job | Bookings | no_show / completed | SQL update | Every 60 s |

## Endpoints
| Method | Path | Access |
|---|---|---|
| POST | /api/auth/login, /logout · GET /me | public / any |
| GET / POST / DELETE | /api/users, /api/users/:id | admin |
| GET | /api/rooms, /api/rooms/:id/schedule?date=, /api/rooms/:id/photo | any |
| GET | /api/rooms/stats, /api/rooms/analytics?days=7|30|90 | admin |
| GET | /api/schedule?room= | any |
| POST / DELETE | /api/schedule, /api/schedule/:id, POST /api/schedule/import | admin |
| GET / POST | /api/notifications, /api/notifications/:id/read | student, teacher |
| POST / PUT / PATCH / DELETE | /api/rooms, /:id, /:id/status | admin |
| POST | /api/bookings | student, teacher |
| GET | /api/bookings/mine | student, teacher |
| GET | /api/bookings | admin |
| DELETE / PATCH | /api/bookings/:id, /:id/end | owner or admin |
| GET | /api/qr/room/:id | admin |
| POST | /api/qr/checkin | logged-in user |
| GET | /api/qr/logs | admin |

## Sample messages
`POST /api/bookings` → 201
```json
{ "roomId": 3, "date": "2026-11-09", "start": "14:10", "end": "15:10", "purpose": "Midterm review" }
```
`POST /api/qr/checkin` → 200
```json
{ "result": "ok", "room": { "code": "CS-201", "name": "Lecture Room 201" },
  "booking": { "id": 12, "status": "occupied", "checked_in_at": "14:12" } }
```
Other `result` values: `already`, `too_early`, `no_booking`, `expired`, `busy`, `closed`, `unknown_room`.

## QR on phones
The QR encodes `http://<host>/#/checkin/<secret-token>`. Open the admin page using your computer's network IP
(e.g. `http://192.168.1.10:3000`), not `localhost`, before printing QR codes so phones can open the link.

## v4 additions
Daily timeline strip per room · "Free for 1h+" filter · capacity/equipment icons · campus map → generated floor plan per building/floor (tap a room to reserve) · light/dark theme.

## v5 additions
- **Room photos**: admin picks a photo in *Add/Edit room*; the browser crops it to 16:9 and compresses it, the server stores it in `rooms.photo` and serves it at `/api/rooms/:id/photo`. Rooms without a photo get a colored header per department.
- **Drag-to-reserve timeline**: the reserve dialog shows the day in 30-minute cells (classes, reservations and past times are blocked); drag across free cells. The time inputs are still there under "Type the times instead".
- **Confirmation screen** (`#/reserved/:id`): live check-in countdown (opens 15 min before the start, "Check in within mm:ss" until the release time) and a preview of the door tag. The real QR secret is never shown to users, so nobody can check in from home.
- **Admin insights** on the dashboard: busiest rooms, busiest hours, no-show rate per department (7/30/90 days). With `SEED_DEMO` unset, ~30 days of sample history are generated on first run so charts are not empty; set `SEED_DEMO=0` to skip it.
- **Notifications**: banner when a reservation is about to be released (last 5 min, `RULES.RELEASE_WARN_MIN`), and a notice to the next person when a room frees up (session ended early, cancelled, or no-show). That person can then scan the room QR and start early; their slot start moves to the scan time.
- **Class schedule** (`class_schedule` table, admin page *Class schedule*): weekly timetable per room with optional semester dates. Rooms show **In class**, and the booking engine rejects overlaps. Bulk import format, one class per line: `room_code, days, start, end, subject, section, instructor[, term_start, term_end]`, days like `MWF`, `TTh`, `Mon/Wed`.
- **UI polish**: loading skeletons, empty-state illustrations, animated check-in success, respects reduced-motion.
- **Mobile**: below 860 px the left nav is replaced by a bottom bar with the raised bubble animation, plus a small top bar (theme, log out). Desktop keeps the collapsible left nav.
- Upgrading from v4: delete nothing; the app adds the new columns/tables automatically.


## v12 additions
Live campus map, early check-in timer, teacher load scan, realtime updates and MySQL/cloud support. See **DEPLOY.md**.
