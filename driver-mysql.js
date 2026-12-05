// Cloud / server database (MySQL 8). Turn on with DB_CLIENT=mysql and either DATABASE_URL or DB_HOST/DB_USER/DB_PASSWORD/DB_NAME.
// Managed MySQL services (Aiven, Railway, PlanetScale-compatible, AWS RDS, Azure) need DB_SSL=1.
const mysql = require('mysql2/promise');

function config() {
  const base = { waitForConnections: true, connectionLimit: +process.env.DB_POOL || 10, dateStrings: true, charset: 'utf8mb4',
    ssl: process.env.DB_SSL === '1' ? { minVersion: 'TLSv1.2', rejectUnauthorized: process.env.DB_SSL_STRICT !== '0' } : undefined };
  if (process.env.DATABASE_URL) {
    const u = new URL(process.env.DATABASE_URL);
    return { ...base, host: u.hostname, port: +u.port || 3306, user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: u.pathname.slice(1) };
  }
  return { ...base, host: process.env.DB_HOST || '127.0.0.1', port: +process.env.DB_PORT || 3306, user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME || 'scan2find' };
}
const pool = mysql.createPool(config());
pool.pool.on('connection', c => c.query("SET time_zone = '+00:00'"));   // CURRENT_TIMESTAMP is stored in UTC, same as the SQLite build

// The app keeps times as "HH:MM". MySQL TIME comes back as "HH:MM:SS", so trim it.
const fix = r => { if (r) for (const k of Object.keys(r)) if (typeof r[k] === 'string' && /^\d\d:\d\d:\d\d$/.test(r[k])) r[k] = r[k].slice(0, 5); return r; };

const run = async (sql, p = []) => { const [r] = await pool.query(sql, p); return { lastID: r.insertId, changes: r.affectedRows }; };
const all = async (sql, p = []) => { const [rows] = await pool.query(sql, p); return rows.map(fix); };
const get = async (sql, p = []) => (await all(sql, p))[0];
const exec = async sql => { for (const s of sql.split(/;\s*$/m).map(x => x.trim()).filter(Boolean)) await pool.query(s); };

module.exports = { kind: 'mysql', run, get, all, exec, pool };
