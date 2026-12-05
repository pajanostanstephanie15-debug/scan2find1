// Reads the text of a teacher load (OCR output or pasted text) and turns each row into a weekly class.
// Works line by line: finds the time range, the day letters (MWF, TTh, Mon/Wed...), the room, the section and the subject.
// Anything it is not sure about is flagged for the teacher to review before saving.

const DAYS = { M: 1, T: 2, W: 3, TH: 4, F: 5, S: 6, SA: 6, SU: 7, MON: 1, TUE: 2, TUES: 2, WED: 3, WEDS: 3, THU: 4, THUR: 4, THURS: 4, FRI: 5, SAT: 6, SUN: 7 };

// "MWF" -> [1,3,5], "TTh" -> [2,4], "Mon/Wed" -> [1,3]
function parseDays(s) {
  const out = new Set(), up = String(s || '').toUpperCase().replace(/[^A-Z]/g, ' ').trim();
  for (const w of up.split(/\s+/)) {
    if (DAYS[w]) { out.add(DAYS[w]); continue; }
    for (const m of w.matchAll(/TH|SA|SU|M|T|W|F|S/g)) out.add(DAYS[m[0]]);
  }
  return [...out].sort();
}

const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// "8:00-9:30 AM", "1-4PM", "1:00PM-2:30PM", "8-9:30", "0800-0930". A bare "2026-2027" or "2-A" is NOT a time:
// a range needs a colon or AM/PM somewhere (or the 4-digit military form).
const TIME_RE = /(?<![\d:.])(\d{1,2})(?:[:.](\d{2}))?\s*([AP])?\.?(?:M\.?)?\s*(?:-|TO)\s*(\d{1,2})(?:[:.](\d{2}))?\s*([AP])?\.?(?:M\b\.?)?|(?<![\d:.])([01]\d|2[0-3])([0-5]\d)\s*-\s*([01]\d|2[0-3])([0-5]\d)(?!\d)/g;

// Turn the pieces of one matched time range into two 24-hour minute values.
function toRange(h1, m1, ap1, h2, m2, ap2) {
  h1 = +h1; h2 = +h2; m1 = +(m1 || 0); m2 = +(m2 || 0);
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return null;
  const to24 = (h, ap) => (ap === 'P' ? (h % 12) + 12 : ap === 'A' ? h % 12 : h);
  let a, b;
  if (h1 >= 13 || h2 >= 13) { a = h1; b = h2; }   // already 24-hour
  else if (ap1 && ap2) { a = to24(h1, ap1); b = to24(h2, ap2); }
  else if (ap2) {   // only the end has AM/PM: the start shares it unless that puts the start after the end (11-1PM)
    b = to24(h2, ap2); a = to24(h1, ap2); if (a * 60 + m1 >= b * 60 + m2) a = to24(h1, ap2 === 'P' ? 'A' : 'P');
  } else if (ap1) { a = to24(h1, ap1); b = to24(h2, ap1); if (b * 60 + m2 <= a * 60 + m1) b = to24(h2, ap1 === 'A' ? 'P' : 'A'); }
  else { a = h1 < 7 ? h1 + 12 : h1; b = h2 < 7 ? h2 + 12 : h2; }   // classrooms run 7:00-21:00, so 1-6 means afternoon
  const s = a * 60 + m1, e = b * 60 + m2;
  return e - s >= 30 && s >= 360 && e <= 1320 ? { start: hhmm(s), end: hhmm(e) } : null;   // 30 min or longer, between 6 AM and 10 PM
}

function findTimes(line) {
  const out = [];
  for (const m of line.matchAll(TIME_RE)) {
    let r = null;
    if (m[1] !== undefined) {
      if (!(m[2] !== undefined || m[5] !== undefined || m[3] || m[6])) continue;   // no colon and no AM/PM anywhere: not a time
      r = toRange(m[1], m[2], m[3], m[4], m[5], m[6]);
    } else r = toRange(m[7], m[8], undefined, m[9], m[10]);
    if (r) out.push({ ...r, index: m.index, stop: m.index + m[0].length });
  }
  return out.slice(0, 3);
}

const DAY_TOKEN = /(?<![A-Z])(?:MON|TUES?|WEDS?|THURS?|THU|FRI|SAT|SUN|(?:TH|SU|SA|M|T|W|F|S){1,6})(?![A-Z])/g;
function findDays(line, from, to, anchor) {   // the day letters nearest to the time range
  const toks = [...line.slice(from, to).toUpperCase().matchAll(DAY_TOKEN)].map(m => ({ w: m[0], i: m.index + from, e: m.index + from + m[0].length }));
  if (!toks.length) return null;
  const dist = t => Math.min(Math.abs(t.i - anchor.stop), Math.abs(anchor.index - t.e));
  const best = toks.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  let group = [best], grew = true;   // "MON / WED" style: join neighbours separated only by space, slash, comma, &, + or -
  while (grew) {
    grew = false;
    for (const t of toks) if (!group.includes(t)) {
      const lo = Math.min(...group.map(x => x.i)), hi = Math.max(...group.map(x => x.e));
      const gap = t.e <= lo ? line.slice(t.e, lo) : t.i >= hi ? line.slice(hi, t.i) : null;
      if (gap !== null && /^[\s/,&+-]{0,3}$/.test(gap)) { group.push(t); grew = true; }
    }
  }
  const days = parseDays(group.map(g => g.w).join(' '));
  return days.length ? { days, spans: group.map(g => [g.i, g.e]) } : null;
}

// rooms: [{id, code, name}]. Returns the room whose code appears closest to `anchor` (codes are matched loosely: "IT 101", "it-101", "IT101").
function findRoom(line, rooms, anchor) {
  const hits = [];
  for (const r of rooms) {
    const parts = String(r.code).toUpperCase().match(/[A-Z]+|\d+/g); if (!parts) continue;
    const re = new RegExp(`(?<![A-Z0-9])${parts.join('[\\s\\-_.]{0,2}')}(?![A-Z0-9])`, 'g');
    for (const m of line.toUpperCase().matchAll(re)) hits.push({ room: r, i: m.index, e: m.index + m[0].length, len: r.code.length });
  }
  if (!hits.length) return null;
  const dist = h => (h.i >= anchor.stop ? h.i - anchor.stop : anchor.index - h.e) + (h.i >= anchor.stop ? 0 : 3);   // a room after the time wins ties
  hits.sort((a, b) => dist(a) - dist(b) || b.len - a.len);
  return hits[0];
}

const SECTION_RE = /\b([A-Z]{2,6})[\s-]*([1-6])[\s-]*([A-Z])\b/g;

function cut(line, spans) {   // remove [start,end] ranges from a string
  let out = '', pos = 0;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) { if (a > pos) out += line.slice(pos, a) + ' '; pos = Math.max(pos, b); }
  return out + line.slice(pos);
}

function parseLoad(text, rooms, instructor = '') {
  const items = [], skipped = [];
  const lines = String(text || '').replace(/[–—−]/g, '-').split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  for (const line of lines) {
    const times = findTimes(line.toUpperCase().replace(/\bTO\b/g, '-'));
    if (!times.length) { skipped.push(line); continue; }
    const up = line.toUpperCase().replace(/\bTO\b/g, '-');
    const found = [];
    times.forEach((t, k) => {
      const from = k === 0 ? 0 : times[k - 1].stop, to = k === times.length - 1 ? line.length : times[k + 1].index;
      const d = findDays(up, from, to, t) || findDays(up, 0, up.length, t);
      const rm = findRoom(up, rooms, t);
      found.push({ t, d, rm });
    });
    if (!found.some(f => f.d)) { skipped.push(line); continue; }
    // subject + section come from what is left of the line once times, days and rooms are removed
    const spans = [];
    for (const f of found) { spans.push([f.t.index, f.t.stop]); if (f.d) spans.push(...f.d.spans); if (f.rm) spans.push([f.rm.i, f.rm.e]); }
    let rest = cut(line, spans);
    let section = '';
    const secs = [...rest.toUpperCase().matchAll(SECTION_RE)];
    if (secs.length) {   // the units column ("3" or "3.0") sits right after the section: drop it with the section
      const m = secs[secs.length - 1], after = rest.slice(m.index + m[0].length).replace(/^\s*\d(?:\.0)?(?=\s|$)/, '');
      section = `${m[1]} ${m[2]}${m[3]}`; rest = rest.slice(0, m.index) + ' ' + after;
    }
    rest = rest.replace(/^\s*\d{1,2}[.)]\s+/, '').replace(/\(\s*(?:LEC|LAB|LECTURE|LABORATORY)\s*\)/gi, ' ').replace(/[|_\\/]+/g, ' ').replace(/\s+/g, ' ').trim();
    const subject = rest.replace(/^[-,:;\s]+|[-,:;\s]+$/g, '').slice(0, 80);
    for (const f of found) {
      if (!f.d) continue;
      const notes = [];
      if (!f.rm) notes.push('Room not recognised. Pick it from the list.');
      if (!subject) notes.push('Subject missing.');
      if (f.t.start < '07:00' || f.t.end > '21:00') notes.push('Outside 7:00 AM - 9:00 PM.');
      items.push({ subject, section, days: f.d.days, start: f.t.start, end: f.t.end, roomId: f.rm ? f.rm.room.id : null, roomCode: f.rm ? f.rm.room.code : '',
        instructor, source: line, notes, ok: notes.length === 0 });
    }
  }
  return { items, skipped };
}

module.exports = { parseLoad, parseDays };
