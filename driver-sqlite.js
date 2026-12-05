// Local file database (default). Zero setup: good for development and the classroom demo.
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const db = new sqlite3.Database(process.env.SQLITE_PATH || path.join(__dirname, 'scan2find.db'));
db.run('PRAGMA foreign_keys = ON');

const run = (sql, p = []) => new Promise((ok, no) => db.run(sql, p, function (e) { e ? no(e) : ok({ lastID: this.lastID, changes: this.changes }); }));
const get = (sql, p = []) => new Promise((ok, no) => db.get(sql, p, (e, r) => (e ? no(e) : ok(r))));
const all = (sql, p = []) => new Promise((ok, no) => db.all(sql, p, (e, r) => (e ? no(e) : ok(r))));
const exec = sql => new Promise((ok, no) => db.exec(sql, e => (e ? no(e) : ok())));

module.exports = { kind: 'sqlite', run, get, all, exec };
