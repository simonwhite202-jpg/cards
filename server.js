// Doable: one task per card, in three piles (To do, Today, Done). Zero-dependency Node server (Node 22.13+).
// Run: node server.js   then open http://localhost:3000
'use strict';
process.removeAllListeners('warning');                       // node:sqlite prints an ExperimentalWarning on load
process.on('warning', w => { if (w.name !== 'ExperimentalWarning') console.warn(w); });
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const APP_NAME = 'Doable';
const PORT = Number(process.env.PORT) || 3000;
// The database must live on persistent storage. On Railway an attached volume is announced in RAILWAY_VOLUME_MOUNT_PATH.
const DB_FILE = process.env.DB_FILE || path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'data'), 'cards.db');
const PUBLIC = path.join(__dirname, 'public');
const EMAIL_ON = !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const CODE_TTL = 15 * MIN, CODE_TRIES = 5, CODE_GAP = 30e3, CODES_PER_HOUR = 5;
const SESSION_TTL = 365 * DAY;
const MAX_TEXT = 500, MAX_NOTES = 5000;
// later = waiting for its date (due_on), out of the daily sort; bin = thrown away, emptied after 30 days
const PILES = ['todo', 'today', 'later', 'done', 'bin'];

// ---------------------------------------------------------------- database
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec(`
PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
-- sorted_on = the user's local date they last went through their pile (Doable opens on the pile until they have, each day)
-- password_hash = scrypt salt:hash; accounts made before passwords have none until one is set (signed in, or with an emailed code)
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, sorted_on TEXT, password_hash TEXT);
-- the latest sign-in code for an email (only its hash), with what's needed to limit how often codes are sent and tried
CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, hash TEXT NOT NULL, expires_at INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL, sent_count INTEGER NOT NULL, window_start INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
`);
for (const col of ['sorted_on', 'password_hash'])
  if (!db.prepare("SELECT 1 FROM pragma_table_info('users') WHERE name=?").get(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT`);
// pos orders a pile (lowest = top of the To do pile, first card of the day). today_on = the user's local date the card was
// put in Today; a Today card from an earlier day goes back on top of the To do pile. done_at = when it was done.
// due_on = the day the card is for, if it has one: until then it waits in 'later', and on the day it goes back on top of To do.
const CARDS_TABLE = `CREATE TABLE IF NOT EXISTS cards (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL, pile TEXT NOT NULL DEFAULT 'todo' CHECK (pile IN ('todo','today','later','done','bin')), pos REAL NOT NULL DEFAULT 0,
  today_on TEXT, due_on TEXT, done_at TEXT, binned_at TEXT, created_at TEXT NOT NULL, notes TEXT)`;
// A database from the first version has no dates and no 'later' pile: rebuild its cards table, keeping every card.
const oldCards = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='cards'").get();
if (oldCards && !oldCards.sql.includes('due_on')) {
  db.exec('BEGIN');
  try {
    db.exec(`ALTER TABLE cards RENAME TO cards_v1; DROP INDEX IF EXISTS cards_by_pile; DROP INDEX IF EXISTS cards_by_done; ${CARDS_TABLE};
      INSERT INTO cards (id, user_id, text, pile, pos, today_on, done_at, binned_at, created_at)
        SELECT id, user_id, text, pile, pos, today_on, done_at, binned_at, created_at FROM cards_v1;
      DROP TABLE cards_v1;`);
    db.exec('COMMIT');
    console.log('Updated the database: cards can now have a date.');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}
db.exec(`${CARDS_TABLE};
CREATE INDEX IF NOT EXISTS cards_by_pile ON cards (user_id, pile, pos);
CREATE INDEX IF NOT EXISTS cards_by_done ON cards (user_id, pile, done_at);
CREATE INDEX IF NOT EXISTS cards_by_due ON cards (user_id, due_on);`);
// notes = anything more about the card (a number to call, what to ask), shown when it's opened
if (!db.prepare("SELECT 1 FROM pragma_table_info('cards') WHERE name='notes'").get()) db.exec('ALTER TABLE cards ADD COLUMN notes TEXT');
const stmts = new Map();
const stmt = sql => stmts.get(sql) || stmts.set(sql, db.prepare(sql)).get(sql);
const get = (sql, ...a) => stmt(sql).get(...a);
const all = (sql, ...a) => stmt(sql).all(...a);
const run = (sql, ...a) => stmt(sql).run(...a);
function tx(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }

const CARD = 'SELECT id, text, notes, pile, pos, today_on, due_on, done_at, created_at FROM cards';
const nowIso = () => new Date().toISOString();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function fail(status, message, extra) { throw Object.assign(new Error(message), { status, extra }); }

function tidy() {
  run("DELETE FROM cards WHERE pile='bin' AND binned_at < ?", new Date(Date.now() - 30 * DAY).toISOString());
  run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  run('DELETE FROM codes WHERE sent_at < ? AND expires_at < ?', Date.now() - DAY, Date.now());
  for (const [k, v] of hits) if (Date.now() - v.start > HOUR) hits.delete(k);
}

// ---------------------------------------------------------------- sign in: email and password
// An emailed code is only for setting a password: a forgotten one, or the first one on an account made before passwords.
const hits = new Map();                                       // per-IP and per-email counters, against guessing and spamming
function limit(key, max) {
  const now = Date.now(); let h = hits.get(key);
  if (!h || now - h.start > HOUR) hits.set(key, h = { start: now, n: 0 });
  if (++h.n > max) fail(429, 'Too many tries. Please wait a while and try again.');
}
const ipOf = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
const cleanEmail = e => String(e || '').trim().toLowerCase();
const codeHash = (email, code) => sha(`${email}:${code}`);
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const scrypt = require('node:util').promisify(crypto.scrypt);
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
async function checkPassword(pw, stored) {
  const [salt, hex] = String(stored).split(':');
  const a = Buffer.from(hex || '', 'hex'), b = await scrypt(pw, salt || 'x', 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const NO_ONE = 'f5d3a1c9e7b2:' + '0'.repeat(128);            // checked against for unknown emails, so they take as long to refuse
function cleanPassword(pw) {
  pw = String(pw ?? '');
  if (pw.length < 8) fail(400, 'Use at least 8 characters for your password.');
  if (pw.length > 200) fail(400, 'That password is too long.');
  return pw;
}
function startSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sessions (hash, user_id, expires_at) VALUES (?,?,?)', sha(token), userId, Date.now() + SESSION_TTL);
  res.setHeader('Set-Cookie', cookie(req, token, SESSION_TTL));
}

async function login(req, res, body) {
  const email = cleanEmail(body.email), pw = String(body.password ?? '');
  limit('login:' + ipOf(req), 30);
  limit('login:' + email, 10);
  const user = get('SELECT id, password_hash FROM users WHERE email=?', email);
  if (user && !user.password_hash)
    fail(400, 'This account doesn’t have a password yet. We’ll email you a code to set one.', { code: 'no-password' });
  if (!(await checkPassword(pw, user ? user.password_hash : NO_ONE)) || !user) fail(400, 'That email and password don’t match. Try again?');
  startSession(req, res, user.id);
  return { email };
}

async function signup(req, res, body) {
  const email = cleanEmail(body.email);
  if (!validEmail(email)) fail(400, 'That doesn’t look like an email address.');
  const pw = cleanPassword(body.password);
  limit('signup:' + ipOf(req), 10);
  const user = get('SELECT password_hash FROM users WHERE email=?', email);
  if (user) fail(400, user.password_hash ? 'There’s already an account for that email. Sign in instead.'
    : 'That email already has an account. Use “Forgot your password?” to set a password.');
  const hash = await hashPassword(pw);
  const id = Number(run('INSERT INTO users (email, created_at, password_hash) VALUES (?,?,?)', email, nowIso(), hash).lastInsertRowid);
  startSession(req, res, id);
  return { email };
}

// signed in: set or change the password
async function setPassword(user, body) {
  const hash = await hashPassword(cleanPassword(body.password));
  run('UPDATE users SET password_hash=? WHERE id=?', hash, user.id);
  return { ok: true };
}

async function sendCode(email, code) {
  const subject = `${code} is your ${APP_NAME} code`;
  const text = `Your ${APP_NAME} code is ${code}\n\nUse it to set your password. It works for 15 minutes. If you didn't ask for it, you can ignore this email.`;
  const html = `<p style="font:700 24px/1 system-ui,sans-serif;color:#0B3829;margin:0 0 20px">doable</p>
<p style="font:16px/1.5 system-ui,sans-serif;color:#17251F;margin:0">Your ${APP_NAME} code is</p>
<p style="font:600 32px/1.2 system-ui,sans-serif;letter-spacing:6px;color:#17251F;margin:8px 0 20px">${code}</p>
<p style="font:14px/1.5 system-ui,sans-serif;color:#53645B;margin:0">Use it to set your password. It works for 15 minutes. If you didn't ask for it, you can ignore this email.</p>`;
  if (!EMAIL_ON) { console.log(`[email not set up] ${APP_NAME} code for ${email}: ${code}`); return true; }
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [email], subject, text, html }) });
    if (!r.ok) { console.error(`code email to ${email} failed: ${r.status} ${await r.text()}`); return false; }
    return true;
  } catch (e) { console.error(`code email to ${email} failed: ${e.message}`); return false; }
}

async function loginStart(req, res, body) {
  const email = cleanEmail(body.email);
  if (!validEmail(email)) fail(400, 'That doesn’t look like an email address.');
  limit('start:' + ipOf(req), 20);
  const now = Date.now(), row = get('SELECT * FROM codes WHERE email=?', email);
  if (row && now - row.sent_at < CODE_GAP) fail(429, 'We’ve just sent you a code. Give it a moment to arrive.');
  const fresh = !row || now - row.window_start > HOUR;
  const count = fresh ? 1 : row.sent_count + 1;
  if (count > CODES_PER_HOUR) fail(429, 'That’s a lot of codes. Please try again in an hour.');
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  run(`INSERT INTO codes (email, hash, expires_at, tries, sent_at, sent_count, window_start) VALUES (?,?,?,0,?,?,?)
       ON CONFLICT (email) DO UPDATE SET hash=excluded.hash, expires_at=excluded.expires_at, tries=0, sent_at=excluded.sent_at,
       sent_count=excluded.sent_count, window_start=excluded.window_start`,
    email, codeHash(email, code), now + CODE_TTL, now, count, fresh ? now : row.window_start);
  if (!await sendCode(email, code)) {
    run("UPDATE codes SET hash='', expires_at=0, sent_at=0 WHERE email=?", email);
    fail(502, 'We couldn’t send the email just now. Please try again in a minute.');
  }
  return { ok: true };
}

// A code from the email, with a new password: sets the password (making the account if there isn't one) and signs in.
async function loginVerify(req, res, body) {
  const email = cleanEmail(body.email), code = String(body.code || '').replace(/\D/g, '');
  const pw = cleanPassword(body.password);
  limit('verify:' + ipOf(req), 30);
  const row = get('SELECT * FROM codes WHERE email=?', email);
  if (!row || !row.hash || row.expires_at < Date.now()) fail(400, 'That code has expired. Ask for a new one.');
  if (row.tries >= CODE_TRIES) fail(400, 'Too many tries with that code. Ask for a new one.');
  const a = Buffer.from(codeHash(email, code)), b = Buffer.from(row.hash);
  if (code.length !== 6 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    run('UPDATE codes SET tries = tries + 1 WHERE email=?', email);
    fail(400, 'That code isn’t right. Check the email and try again.');
  }
  run("UPDATE codes SET hash='', expires_at=0 WHERE email=?", email);
  const hash = await hashPassword(pw);
  let user = get('SELECT id FROM users WHERE email=?', email);
  if (!user) user = { id: Number(run('INSERT INTO users (email, created_at) VALUES (?,?)', email, nowIso()).lastInsertRowid) };
  run('UPDATE users SET password_hash=? WHERE id=?', hash, user.id);
  run('DELETE FROM sessions WHERE user_id=?', user.id);         // a new password signs out every other device
  startSession(req, res, user.id);
  return { email };
}

const secure = req => req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
const cookie = (req, value, ttl) => `sid=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(ttl / 1000)}${secure(req) ? '; Secure' : ''}`;
const sidOf = req => (/(?:^|;\s*)sid=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '') || [])[1];

// The signed-in user, if any. Sessions last a year from the last visit (renewed at most once a day).
function currentUser(req, res) {
  const sid = sidOf(req); if (!sid) return null;
  const s = get('SELECT s.user_id, s.expires_at, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash=?', sha(sid));
  if (!s || s.expires_at < Date.now()) return null;
  if (s.expires_at < Date.now() + SESSION_TTL - DAY) {
    run('UPDATE sessions SET expires_at=? WHERE hash=?', Date.now() + SESSION_TTL, sha(sid));
    res.setHeader('Set-Cookie', cookie(req, sid, SESSION_TTL));
  }
  return { id: s.user_id, email: s.email };
}

// ---------------------------------------------------------------- cards
const isDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
// notes keep their line breaks; nothing but spaces counts as no notes
function cleanNotes(t) {
  const notes = String(t ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
  if (notes.length > MAX_NOTES) fail(400, `That’s a lot of notes. Keep them under ${MAX_NOTES} characters.`);
  return notes || null;
}
function cleanText(t) {
  const text = String(t ?? '').replace(/\s+/g, ' ').trim();
  if (!text) fail(400, 'A card needs a few words.');
  if (text.length > MAX_TEXT) fail(400, `That’s a long card. Keep it under ${MAX_TEXT} characters.`);
  return text;
}
// a position just above the top (end = 'top') or below the bottom (end = 'bottom') of one of the user's piles
function edge(uid, pile, end) {
  const r = get(`SELECT ${end === 'top' ? 'MIN' : 'MAX'}(pos) AS p FROM cards WHERE user_id=? AND pile=?`, uid, pile);
  return r.p == null ? 0 : end === 'top' ? r.p - 1 : r.p + 1;
}

// A new day: cards left in Today from an earlier day go back on top of the To do pile, in the same order; then cards
// waiting for a date that has come go on top of them (earliest date first), to be considered again in the day's sort.
function rollover(uid, date) {
  return tx(() => {
    const left = all("SELECT id FROM cards WHERE user_id=? AND pile='today' AND (today_on IS NULL OR today_on < ?) ORDER BY pos", uid, date);
    const top = edge(uid, 'todo', 'top');
    left.forEach((c, i) => run("UPDATE cards SET pile='todo', today_on=NULL, pos=? WHERE id=?", top - left.length + 1 + i, c.id));
    for (const c of all("SELECT id FROM cards WHERE user_id=? AND pile='later' AND due_on <= ? ORDER BY due_on DESC, pos DESC", uid, date))
      run("UPDATE cards SET pile='todo', today_on=NULL, pos=? WHERE id=?", edge(uid, 'todo', 'top'), c.id);
    return left.length;
  });
}

const isIso = t => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(t);
function state(user, url) {
  const date = url.searchParams.get('date'), since = url.searchParams.get('since');
  const returned = isDate(date) ? rollover(user.id, date) : 0;
  return {
    email: user.email,
    cards: all(CARD + " WHERE user_id=? AND pile IN ('todo','today','later') ORDER BY pos", user.id),
    doneCount: get("SELECT COUNT(*) AS n FROM cards WHERE user_id=? AND pile='done'", user.id).n,
    doneToday: isIso(since) ? get("SELECT COUNT(*) AS n FROM cards WHERE user_id=? AND pile='done' AND done_at >= ?", user.id, since).n : 0,
    returned,
    ...(row => ({ sortedOn: row.sorted_on, hasPassword: !!row.password_hash }))(get('SELECT sorted_on, password_hash FROM users WHERE id=?', user.id)),
  };
}

// The user has been through their pile today (or chosen not to): from now on today, Doable opens on Today.
function sorted(user, body) {
  if (!isDate(body.date)) fail(400, 'Missing today’s date.');
  run('UPDATE users SET sorted_on=? WHERE id=?', body.date, user.id);
  return { ok: true };
}

// The cards for a stretch of the calendar: those done in it (from..to, instants) and those not done yet that are dated
// in it (start..end, the user's local dates).
function calendar(user, url) {
  const q = k => url.searchParams.get(k);
  if (!isIso(q('from')) || !isIso(q('to')) || !isDate(q('start')) || !isDate(q('end'))) fail(400, 'Bad dates.');
  return { cards: all(CARD + ` WHERE user_id=? AND ((pile='done' AND done_at >= ? AND done_at < ?)
    OR (pile IN ('todo','today','later') AND due_on BETWEEN ? AND ?))`, user.id, q('from'), q('to'), q('start'), q('end')),
    older: !!get(`SELECT 1 FROM cards WHERE user_id=? AND pile='done' AND done_at < ? LIMIT 1`, user.id, q('from')) };   // any Ta-Dah's before these
}

// Every card (done or not) containing all the words searched for, in its words or notes, most recent first.
function search(user, url) {
  const words = String(url.searchParams.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return { cards: [] };
  const like = w => `%${w.replace(/[\\%_]/g, m => '\\' + m)}%`;
  return { cards: all(CARD + " WHERE user_id=? AND pile != 'bin' AND " + words.map(() => "lower(text || ' ' || COALESCE(notes, '')) LIKE ? ESCAPE '\\'").join(' AND ')
    + ' ORDER BY COALESCE(done_at, created_at) DESC LIMIT 60', user.id, ...words.map(like)) };
}

function dueDate(d) {
  if (d == null || d === '') return null;
  if (!isDate(d)) fail(400, 'That date doesn’t look right.');
  return d;
}

// A new card. body: { text, notes?, due_on?, pile?, at?, date } (date = the user's local date today). It goes on top of the
// To do pile (or at the bottom, with at 'bottom'), or at the end of today's list with pile 'today'; a date still to come
// sets it aside until then.
function addCard(user, body) {
  const text = cleanText(body.text), due = dueDate(body.due_on), notes = body.notes == null ? null : cleanNotes(body.notes);
  let pile = 'todo', pos = edge(user.id, 'todo', body.at === 'bottom' ? 'bottom' : 'top'), todayOn = null;
  if ((due || body.pile === 'today') && !isDate(body.date)) fail(400, 'Missing today’s date.');
  if (due && due > body.date) { pile = 'later'; pos = 0; }
  else if (body.pile === 'today') { pile = 'today'; pos = edge(user.id, 'today', 'bottom'); todayOn = body.date; }
  const r = run('INSERT INTO cards (user_id, text, notes, pile, pos, today_on, due_on, created_at) VALUES (?,?,?,?,?,?,?,?)',
    user.id, text, notes, pile, pos, todayOn, due, nowIso());
  return { card: get(CARD + ' WHERE id=?', Number(r.lastInsertRowid)) };
}

// Change a card's words or date, or move it to another pile.
// body: { text }, { due_on, date } or { pile, to: 'top'|'bottom', pos, date }. date = the user's local date today.
function updateCard(user, id, body) {
  const card = get('SELECT pile, due_on FROM cards WHERE id=? AND user_id=?', id, user.id);
  if (!card) fail(404, 'That card has gone.');
  const today = isDate(body.date) ? body.date : null;
  return tx(() => {
    if (body.text !== undefined) run('UPDATE cards SET text=? WHERE id=?', cleanText(body.text), id);
    if (body.notes !== undefined) run('UPDATE cards SET notes=? WHERE id=?', cleanNotes(body.notes), id);
    let pile = body.pile;
    if (body.due_on !== undefined) {
      if (card.pile === 'done' || card.pile === 'bin') fail(400, 'Only cards still to do can have a date.');
      if (!today) fail(400, 'Missing today’s date.');
      const due = dueDate(body.due_on);
      run('UPDATE cards SET due_on=? WHERE id=?', due, id);
      card.due_on = due;
      // a date still to come sets the card aside until then; otherwise a card that was waiting goes back on the pile
      if (due && due > today) pile = 'later';
      else pile = card.pile === 'later' ? 'todo' : undefined;
    }
    if (pile !== undefined) {
      if (!PILES.includes(pile)) fail(400, 'Unknown pile.');
      const pos = Number.isFinite(body.pos) ? body.pos : null;
      // a card whose date is still to come waits for it, rather than sitting in the pile
      if (pile === 'todo' && card.due_on && today && card.due_on > today) pile = 'later';
      if (pile === 'later' && !(card.due_on && today && card.due_on > today)) pile = 'todo';
      if (pile === 'todo')
        run("UPDATE cards SET pile='todo', pos=?, today_on=NULL, done_at=NULL, binned_at=NULL WHERE id=?", pos ?? edge(user.id, 'todo', body.to === 'bottom' ? 'bottom' : 'top'), id);
      else if (pile === 'later') run("UPDATE cards SET pile='later', today_on=NULL, done_at=NULL, binned_at=NULL WHERE id=?", id);
      else if (pile === 'today') {
        if (!today) fail(400, 'Missing today’s date.');
        run("UPDATE cards SET pile='today', pos=?, today_on=?, done_at=NULL, binned_at=NULL WHERE id=?", pos ?? edge(user.id, 'today', 'bottom'), today, id);
      }
      // a card thrown away from the Done pile keeps its done_at, so putting it back restores when it was done
      else if (pile === 'done') run("UPDATE cards SET pile='done', done_at=COALESCE(done_at, ?), binned_at=NULL WHERE id=?", nowIso(), id);
      else run("UPDATE cards SET pile='bin', binned_at=? WHERE id=?", nowIso(), id);
    }
    return { card: get(CARD + ' WHERE id=?', id) };
  });
}

// ---------------------------------------------------------------- http
function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 16e3) { reject(Object.assign(new Error('Too much data.'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { const v = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}; resolve(v && typeof v === 'object' ? v : {}); } catch { reject(Object.assign(new Error('Bad request.'), { status: 400 })); } });
    req.on('error', reject);
  });
}
function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  // Changes must be JSON: a plain cross-site form can't send that, which (with SameSite cookies) keeps out forged requests.
  if (m !== 'GET' && !/^application\/json\b/.test(req.headers['content-type'] || '')) fail(415, 'Expected JSON.');
  const body = m === 'GET' ? {} : await readJson(req);
  if (m === 'POST' && p === '/api/login') return login(req, res, body);
  if (m === 'POST' && p === '/api/signup') return signup(req, res, body);
  if (m === 'POST' && p === '/api/login/start') return loginStart(req, res, body);
  if (m === 'POST' && p === '/api/login/verify') return loginVerify(req, res, body);
  if (m === 'POST' && p === '/api/logout') {
    const sid = sidOf(req); if (sid) run('DELETE FROM sessions WHERE hash=?', sha(sid));
    res.setHeader('Set-Cookie', cookie(req, '', 0)); return { ok: true };
  }
  const user = currentUser(req, res);
  if (!user) fail(401, 'Please sign in.');
  if (m === 'GET' && p === '/api/state') return state(user, url);
  if (m === 'POST' && p === '/api/sorted') return sorted(user, body);
  if (m === 'POST' && p === '/api/password') return setPassword(user, body);
  if (m === 'GET' && p === '/api/calendar') return calendar(user, url);
  if (m === 'GET' && p === '/api/search') return search(user, url);
  if (m === 'POST' && p === '/api/cards') return addCard(user, body);
  const card = /^\/api\/cards\/(\d+)$/.exec(p);
  if (m === 'PATCH' && card) return updateCard(user, Number(card[1]), body);
  fail(404, 'Not found.');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
function serveStatic(req, res, pathname) {
  let file;
  try { file = path.join(PUBLIC, path.normalize(decodeURIComponent(pathname === '/' ? '/index.html' : pathname))); } catch { file = ''; }
  const notFound = () => { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); };
  if (!file.startsWith(PUBLIC + path.sep)) return notFound();
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound();
    const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, ETag: etag, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
};

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SECURITY)) res.setHeader(k, v);
  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return serveStatic(req, res, url.pathname);
  }
  try { json(res, 200, await api(req, res, url)); }
  catch (e) {
    if (e.status) return json(res, e.status, { error: e.message, ...e.extra });
    console.error(e); json(res, 500, { error: 'Something went wrong. Please try again.' });
  }
});

tidy(); setInterval(tidy, 6 * HOUR).unref();
server.listen(PORT, () => {
  console.log(`${APP_NAME} is running at http://localhost:${PORT}  (database: ${DB_FILE})`);
  if (!EMAIL_ON) console.log('Email is not set up (RESEND_API_KEY, EMAIL_FROM), so sign-in codes are printed here instead.');
});
