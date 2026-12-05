# Scan2Find v12: cloud setup and what changed

## What is new
| Feature | Where |
|---|---|
| Live satellite campus map of UEP (Leaflet + Esri imagery, pins per building, free-room counts, reserve from the map) | `routes/map.js`, `pageMap()` in `public/app.js`, table `map_pins` (lat/lng) |
| Check-in timer starts early (before the slot, or at once for "reserve now") | `confirmByFor()` in `database/db.js`, column `bookings.confirm_by` |
| Teacher load scan (photo -> OCR -> preview -> schedule, with undo) | `lib/loadparser.js`, `lib/ocr.js`, `routes/schedule.js`, table `teacher_loads` |
| Realtime updates (Server-Sent Events) | `lib/events.js`, `/api/events` |
| Cloud database (MySQL 8) | `database/driver-mysql.js`, `database/schema.mysql.sql` |
| Login expiry on the server | `sessions.expires_at` |

## Check-in timer rules (edit in `.env`)
* **Reserved ahead:** check-in opens `EARLY_MIN` (15) before the start. The room is released at start + `GRACE_MIN` (0).
* **Reserve now** (the window is already open): the timer starts at the moment of reserving and lasts `HOLD_MIN` (15) minutes.
* The deadline is stored per reservation (`confirm_by`), so the sweep job is one comparison. It runs every 15 seconds and on every request.

## Run it
* Local, no setup: `npm install && npm start` (SQLite file).
* Local with MySQL: `docker compose up --build`.
* Cloud: see below.

## Cloud deployment (example: Render + a managed MySQL)
1. Create a MySQL 8 database (Aiven free tier, Railway, or any MySQL host). Copy its connection URL.
2. Push this folder to GitHub. On Render create a **Web Service** from the repo (Node, build `npm install`, start `npm start`, health check `/api/health`).
3. Set environment variables from `.env.example`: `DB_CLIENT=mysql`, `DATABASE_URL`, `DB_SSL=1`, `PUBLIC_URL` (your https link), `DEMO=0`, `SEED_DEMO=0`.
4. Open the app once. Tables are created automatically. Then use **Campus map > Edit pins** to drag each pin onto its real building, and print the room QR codes (they now point to the https link).
5. Optional cloud OCR: set `OCR_PROVIDER=google` and `GOOGLE_VISION_KEY`. Without it the browser reads the photo with Tesseract.js.

## Module 5 mapping (for the write-up)
* **API gateway:** `server.js` is the single entry point (logging, session check, routing to subsystems).
* **Cloud-to-cloud integration:** app server -> managed MySQL (TLS) and -> cloud OCR (REST).
* **Event-driven pattern:** room changes publish an event; every open screen subscribes through SSE and refreshes.
* **Hybrid:** the weekly timetable stays the campus source of truth (teacher loads, CSV import) and syncs into the cloud database.
* **Security and governance:** HTTPS cookies (`Secure`), server-side session expiry, secret QR tokens, role checks, DB constraints, `.env` for secrets.
* **Scalability and fault tolerance:** stateless app + pooled DB connections, health check, SSE keep-alive, restart-safe sweep job.

## Map notes
* The map loads Leaflet from cdnjs and satellite tiles from Esri's public World Imagery service, so it needs internet. A Street layer (OpenStreetMap) is in the layer switch. Keep the on-map attribution.
* The four starter pins are approximate. Drag them onto the real buildings and press Save pins. A building appears under "Not on the map yet" until it has a pin.
* Esri's free tiles suit a school project. For heavy public use, get a tile provider key (Esri, Mapbox, MapTiler).

## Known limits
* The MySQL schema keeps `department` and `building` as text columns, like the running app. The 3NF split in the proposal (`departments`, `buildings` tables) is a separate step.
* Room photos are stored in the database. For many large images, move them to object storage (S3, Cloudinary).
* The scan reads printed or typed loads best. Handwriting will need manual fixes in the preview.
