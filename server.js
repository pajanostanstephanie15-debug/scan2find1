// API Gateway (hub-and-spoke): one entry point that logs, authenticates and routes to the 4 subsystems.
const express = require('express'), cors = require('cors'), path = require('path');
const init = require('./database/init-db');
const { router: auth, users, loadUser } = require('./routes/auth');
const { sweep } = require('./database/db');
const QRCode = require('qrcode');
const { lanIPs, publicBase } = require('./lib/net');
const events = require('./lib/events');

const app = express();
app.set('trust proxy', 1);   // behind a cloud load balancer: req.secure / req.protocol follow X-Forwarded-Proto
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '3mb' }));   // room photos and the campus map arrive as resized JPEG data URLs
app.use((req, res, next) => {                       // gateway request log
  const t = Date.now();
  res.on('finish', () => req.path.startsWith('/api') && console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - t}ms)`));
  next();
});
app.get('/api/events', events.stream);       // realtime channel (Server-Sent Events): screens refresh the moment a room changes
app.use('/api', (req, res, next) => sweep().then(() => loadUser(req, res, next)).catch(next));  // release no-shows, then identify the user

// Link phones can open (same Wi-Fi, or PUBLIC_URL for a deployed/tunnel address) + a QR of it for the login screen.
app.get('/api/network', async (req, res) => {
  const url = publicBase(req, `${req.protocol}://${req.get('host')}`);
  res.json({ url, local: /localhost|127\.0\.0\.1/.test(url), image: await QRCode.toDataURL(url, { margin: 1, width: 200, color: { dark: '#292823', light: '#ffffff' } }) });
});
app.get('/api/health', async (req, res) => {   // cloud platforms ping this to know the app and its database are alive
  try { await require('./database/db').get('SELECT 1 AS ok'); res.json({ ok: true, system: 'scan2find', db: require('./database/db').kind, live: events.count() }); }
  catch { res.status(503).json({ ok: false, error: 'database unreachable' }); }
});
app.use('/api/auth', auth);                         // Subsystem 1
app.use('/api/users', users);                       // Subsystem 1 (admin: manage IDs)
app.use('/api/rooms', require('./routes/catalog')); // Subsystem 2
app.use('/api/schedule', require('./routes/schedule')); // Subsystem 2 (class timetable)
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/bookings', require('./routes/booking')); // Subsystem 3
app.use('/api/qr', require('./routes/qr'));
app.use('/api/map', require('./routes/map'));       // Subsystem 2c (live campus map)

app.use(express.static(path.join(__dirname, 'public')));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Something went wrong.' }); });

const PORT = process.env.PORT || 3000;
init().then(() => { setInterval(() => sweep().catch(() => {}), 15000); return app.listen(PORT, '0.0.0.0', () => {   // 0.0.0.0 = reachable from phones on the same network
  console.log(`scan2find running at http://localhost:${PORT}`);
  if (process.env.PUBLIC_URL) console.log(`  public link:   ${process.env.PUBLIC_URL}`);
  lanIPs().forEach(ip => console.log(`  on your phone: http://${ip}:${PORT}   (same Wi-Fi)`));
}); });
