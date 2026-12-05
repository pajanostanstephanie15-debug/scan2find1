// Subsystem 2c: Live campus map. Buildings are pins on a map picture; each pin shows how many rooms are free right now.
// The map itself is a real satellite map in the browser. The admin drags each pin onto its building and saves.
const router = require('express').Router();
const { run, get, all } = require('../database/db');
const { requireAdmin } = require('./auth');
const catalog = require('./catalog');
const { broadcast } = require('../lib/events');


router.get('/', async (req, res) => {
  const { now, rooms } = await catalog.liveRooms(req.user);
  const pins = await all('SELECT id,building,lat,lng FROM map_pins ORDER BY building');
  const count = (rs, s) => rs.filter(r => r.state === s).length, buildings = {};
  for (const name of [...new Set(rooms.map(r => r.building).filter(Boolean))].sort()) {   // live numbers for every building, pinned or not
    const rs = rooms.filter(r => r.building === name);
    buildings[name] = { counts: { total: rs.length, available: count(rs, 'available'), reserved: count(rs, 'reserved'), occupied: count(rs, 'occupied'), class: count(rs, 'class'), closed: count(rs, 'closed') },
      rooms: rs.map(r => ({ id: r.id, code: r.code, name: r.name, building: r.building, floor: r.floor, capacity: r.capacity, state: r.state, freeMin: r.freeMin, department: r.department })) };
  }
  res.json({ now, buildings, pins: pins.map(p => ({ ...p, lat: +p.lat, lng: +p.lng })) });
});

router.put('/pins', requireAdmin, async (req, res) => {   // replaces every pin with the list the admin arranged
  const list = Array.isArray(req.body.pins) ? req.body.pins.slice(0, 100) : null;
  if (!list) return res.status(400).json({ error: 'No pins sent.' });
  const clean = [], seen = new Set();
  for (const p of list) {
    const building = String(p.building || '').trim().slice(0, 100), lat = +p.lat, lng = +p.lng;
    if (!building || seen.has(building) || !(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return res.status(400).json({ error: `Pin "${building || '?'}" is invalid or repeated.` });
    seen.add(building); clean.push([building, Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6]);
  }
  await run('DELETE FROM map_pins');
  for (const c of clean) await run('INSERT INTO map_pins(building,lat,lng) VALUES (?,?,?)', c);
  broadcast(); res.json({ ok: true, saved: clean.length });
});
module.exports = router;
