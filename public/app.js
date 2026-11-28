// Doable: one task per card. Each day Doable opens on the first screen: pick today's tasks from the To do pile, one card at
// a time (Today, or Not today: back to the pile, or held until a date, when it comes back to the pile). Then the Today
// screen: today's cards to tick off, the To do and Done piles, and a writing box. Done history shows what was completed,
// day by day, with a search.
'use strict';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const NAMES = { todo: 'To-Do’s', today: 'To-Day’s', done: 'Ta-Dah’s' };
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;   // talking a card in, where the browser can
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const mouse = matchMedia('(pointer: fine)');   // a mouse or trackpad, not a finger

const cards = new Map();                     // every card we know about, by id: all those not done yet, and the done ones loaded so far
const state = { email: null, doneCount: 0, doneToday: 0, loadedOn: null, sortedOn: null, hasPassword: true };
let view = null;                             // the screen showing: 'pick' (the first screen), 'home' (Today), 'done' (Done history) or 'signin'
let home = null;                             // the parts of the Today screen that change, while it's showing
let doneView = null;                         // Done history's refresh, while it's showing

// ------------------------------------------------------------------ helpers
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;            // only ever our own icons
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}
const ICON = {
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg>',
  clipboard: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="4.5" width="13" height="16" rx="2.5"/><path d="M9 4.5V3.5h6v1"/><path d="m9.2 12.8 2 2 3.8-4.2"/></svg>',
  topile: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v10.5M7.5 9.5 12 14l4.5-4.5"/><path d="M4 13.5v3.5a2.5 2.5 0 0 0 2.5 2.5h11a2.5 2.5 0 0 0 2.5-2.5v-3.5"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/></svg>',
  stack: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="7.5" width="14" height="11" rx="2.5"/><path d="M7.5 4.5h10a2.5 2.5 0 0 1 2.5 2.5v8"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r=".9" fill="currentColor"/><circle cx="4.8" cy="12" r=".9" fill="currentColor"/><circle cx="4.8" cy="17.5" r=".9" fill="currentColor"/></svg>',
  reorder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.5v15M4.5 8 8 4.5 11.5 8M16 19.5v-15M12.5 16l3.5 3.5 3.5-3.5"/></svg>',
  grip: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g></svg>',
  bin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.5h5V7"/><path d="M6.5 7l1 12.5h9l1-12.5M10.5 11v5M13.5 11v5"/></svg>',
  cards: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="17" width="20" height="20" rx="3" transform="rotate(-8 19 27)"/><rect x="17" y="19" width="20" height="20" rx="3" transform="rotate(6 27 29)"/><path d="M24 6v5M15 8.5l2.5 4M33 8.5l-2.5 4"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  notes: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9"/></svg>',
};
// the logo: a forest tick box, and "doable" (always lowercase)
const MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#358541" stroke="none"/>'
  + '<path d="M15 34l12 12.5L49.5 22" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const logo = tag => h(tag, { class: 'logo' }, h('span', { class: 'logo-mark', html: MARK }), h('span', { class: 'wordmark' }, 'doable'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const tadahs = n => `${n} Ta-Dah${n === 1 ? '' : '’s'}`;   // 1 Ta-Dah, 2 Ta-Dah’s
const tidyText = t => t.replace(/\s+/g, ' ').trim();

const pad = n => String(n).padStart(2, '0');
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const addDays = (n, d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fromKey = key => { const [Y, M, D] = key.split('-').map(Number); return new Date(Y, M - 1, D); };
const near = key => ({ [dateKey(addDays(-1))]: 'Yesterday', [dateKey()]: 'Today', [dateKey(addDays(1))]: 'Tomorrow' })[key];
const thisYear = key => key.slice(0, 4) === String(new Date().getFullYear());
// 'Today', 'Tomorrow', or 'Thursday 4 December'
const dayName = key => near(key) || fromKey(key).toLocaleDateString(undefined,
  { weekday: 'long', day: 'numeric', month: 'long', year: thisYear(key) ? undefined : 'numeric' });
// mid-sentence: 'tomorrow', or 'Thursday 4 December'; with on: 'tomorrow', or 'on Thursday 4 December'
const dayWord = key => near(key) ? near(key).toLowerCase() : dayName(key);
// a card put away until a date
const seeYou = key => `See you ${dayWord(key)}! It’ll pop back into your To-Do’s then.`;
// the morning hello (or afternoon, or evening)
const hello = () => { const h = new Date().getHours(); return `${h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'}! Let’s make today doable.`; };
const onThe = key => near(key) ? dayWord(key) : `on ${dayName(key)}`;
// on a card: 'Tomorrow', or 'Thu 4 Dec'
const shortDay = key => near(key) || fromKey(key).toLocaleDateString(undefined,
  { weekday: 'short', day: 'numeric', month: 'short', year: thisYear(key) ? undefined : 'numeric' });
const onDay = (iso, lead) => `${lead} ${onThe(dateKey(new Date(iso)))}`;
const timeOf = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const longDate = () => new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });   // Friday 27 November
const shortDate = () => new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });   // Fri 27 Nov
// today's date for the header: the full date where there's room, short on a phone
function fillDate(el) {
  el.setAttribute('aria-label', longDate());
  el.replaceChildren(h('span', { class: 'd-long', 'aria-hidden': 'true' }, longDate()), h('span', { class: 'd-short', 'aria-hidden': 'true' }, shortDate()));
  return el;
}
const dateChip = () => fillDate(h('p', { class: 'date-line bar-date' }));
// a pile's name kept on one line (a heading shouldn't break at its hyphen)
const nb = t => h('span', { class: 'nb' }, t);

function pile(name) {
  const list = [...cards.values()].filter(c => c.pile === name);
  if (name === 'done') return list.sort((a, b) => b.done_at.localeCompare(a.done_at));
  if (name === 'later') return list.sort((a, b) => a.due_on.localeCompare(b.due_on) || a.pos - b.pos);
  return list.sort((a, b) => a.pos - b.pos);
}
// cards fetched for the calendar or a search join the ones we know, unless a change to one is still on its way to the server
function merge(list) {
  for (const c of list) { const known = cards.get(c.id); if (!known?.pending) cards.set(c.id, Object.assign(known || {}, c)); }
}
function edge(name, dir) {       // a position above the top (dir -1) or below the bottom (dir 1) of a pile
  const ps = pile(name).map(c => c.pos);
  return ps.length ? (dir < 0 ? Math.min(...ps) - 1 : Math.max(...ps) + 1) : 0;
}

// ------------------------------------------------------------------ talking to the server
async function api(method, url, body) {
  const opts = { method, headers: {} };
  if (method !== 'GET') { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body || {}); }
  let r;
  try { r = await fetch(url, opts); } catch { throw new Error('Can’t reach Doable just now. Check your connection.'); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/api/login')) { showSignIn(); throw Object.assign(new Error('Signed out'), { quiet: true }); }
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { code: data.code });
  return data;
}

async function load() {
  const data = await api('GET', `/api/state?date=${dateKey()}&since=${encodeURIComponent(startOfToday())}`);
  state.email = data.email;
  for (const [id, c] of cards) if (c.pile !== 'done') cards.delete(id);
  for (const c of data.cards) cards.set(c.id, c);
  state.doneCount = data.doneCount;
  state.doneToday = data.doneToday;
  state.loadedOn = dateKey();
  state.sortedOn = data.sortedOn;
  state.hasPassword = data.hasPassword;
  route();
}

// Doable always opens on To-Do's (the pile); the first time each day it says hello there. Once open, it stays on whichever
// screen you're on.
function route() {
  if (document.querySelector('dialog[open]')) return paint();          // don't pull the screen from under an open popup
  if (state.sortedOn !== dateKey()) { if (view !== 'pick') showPick(); }   // a new day: To-Do's
  else if (view === 'pick' || view === 'done' || (view === 'home' && home)) paint();   // already on a screen: stay there
  else showPick();                                                       // opening Doable, or signing in: To-Do's first
}
function markSorted() {
  const today = dateKey();
  if (state.sortedOn === today) return;
  state.sortedOn = today;
  api('POST', '/api/sorted', { date: today }).catch(e => { if (!e.quiet) toast(e.message); });
}
const reload = () => load().catch(e => { if (!e.quiet) toast(e.message); });
const failed = e => { if (!e.quiet) toast(e.message); reload(); };

// Send a change to the server. The screen has already been updated; the server's copy settles any difference.
function save(c, body) {
  const seq = c.seq = (c.seq || 0) + 1;
  c.pending = (c.pending || 0) + 1;
  api('PATCH', `/api/cards/${c.id}`, { date: dateKey(), ...body }).then(({ card }) => {
    if (seq !== c.seq) return;                              // changed again since; that request will settle it
    const shift = card.pos !== c.pos || card.pile !== c.pile;
    Object.assign(c, card);
    if (shift) paint();
  }).catch(failed).finally(() => { c.pending--; });
}

// Move a card to another pile. A card whose date is still to come waits for it, rather than going in the pile.
function move(c, to, opts = {}) {
  if (to === 'today' || to === 'todo') backAtIt();
  const from = c.pile, midnight = startOfToday(), ahead = !!c.due_on && c.due_on > dateKey();
  if (to === 'todo' && ahead) to = 'later';
  if (to === 'later' && !ahead) to = 'todo';
  const wasDoneToday = from === 'done' && c.done_at >= midnight;
  if (to === 'todo') Object.assign(c, { pos: opts.pos ?? edge('todo', opts.to === 'bottom' ? 1 : -1), today_on: null, done_at: null });
  if (to === 'today') Object.assign(c, { pos: opts.pos ?? edge('today', 1), today_on: dateKey(), done_at: null });
  if (to === 'later') Object.assign(c, { today_on: null, done_at: null });
  if (to === 'done') c.done_at ||= new Date().toISOString();
  if (from !== 'done' && to === 'done') { state.doneCount++; if (c.done_at >= midnight) state.doneToday++; }
  if (from === 'done' && to !== 'done') { state.doneCount--; if (wasDoneToday) state.doneToday--; }
  c.pile = to; c.leaving = false;
  paint();
  save(c, { pile: to, ...opts });
}

// Hold a card until a date (or take the date off). It waits until then, and on the day it's back on the To do pile.
function setDate(c, due) {
  const today = dateKey(), was = c.pile;
  if ((c.due_on || null) === due) return;
  c.due_on = due;
  if (due && due > today) Object.assign(c, { pile: 'later', today_on: null });
  else if (c.pile === 'later') Object.assign(c, { pile: 'todo', pos: edge('todo', -1) });
  paint();
  save(c, { due_on: due });
  toast(due && due > today ? seeYou(due) : was === 'later' ? 'Back in your To-Do’s' : 'Date taken off');
}

function rename(c, text) {
  text = tidyText(text);
  if (!text || text === c.text) return false;
  c.text = text; paint();
  save(c, { text });
  return true;
}

function throwAway(c) {
  const was = { pile: c.pile, pos: c.pos };
  move(c, 'bin');
  toast('Binned', { label: 'Undo', run: () => move(c, was.pile, { pos: was.pos }) });
}

// ------------------------------------------------------------------ every screen: the logo, and the ••• menu
// the logo on the left; on the right, anything a screen adds (Today's date) and the ••• menu
function header(extra = '') {
  return h('header', { class: 'bar' }, h('button', { class: 'logo-btn', type: 'button', 'aria-label': 'Doable: pick today’s To-Do’s', onclick: () => showPick() }, logo('span')),
    h('div', { class: 'bar-end' }, extra,
      h('button', { class: 'menu-btn', type: 'button', 'aria-label': 'Menu', 'aria-haspopup': 'menu', html: ICON.dots, onclick: openMenu })));
}
// The ••• menu: the other screens, and your account
function openMenu(e) {
  const at = e.currentTarget.getBoundingClientRect();
  const item = (label, fn) => h('button', { class: 'menu-item', type: 'button', role: 'menuitem', onclick: () => { d.close(); fn(); } }, label);
  const d = modal('menu', h('p', { class: 'menu-who' }, state.email),
    view !== 'home' && item('To-Day’s', toToday),
    view !== 'done' && item('Ta-Dah’s', () => showDone()),
    item(state.hasPassword ? 'Change password' : 'Set a password', openPassword),
    item('Sign out', signOut));
  Object.assign(d.style, { top: `${at.bottom + 8}px`, right: `${Math.max(12, innerWidth - at.right)}px` });
}

// Screens opened from Today (picking again, Done history) go into the browser's history, so Back returns to Today.
function opened(name) { if (view === 'home') history.pushState({ doable: name }, ''); }
function toToday() {
  if (history.state?.doable) return history.back();         // the popstate below brings Today back
  goToday();
}
function goToday() { if (view === 'pick') markSorted(); showHome(); }
window.addEventListener('popstate', () => { if (view === 'pick' || view === 'done') goToday(); });

// ------------------------------------------------------------------ the pile
// The top card of the To do pile, fanned out over the rest, with Not today and Today underneath. Today adds it to today's
// cards; Not today puts it back at the bottom of the pile; the date button in its corner holds it until a date (it's back
// on the pile that day). Swipe right for Today, left for Not today; on a computer, the → and ← keys.
// It's on the first screen, and on Today whenever there's nothing left for today.
//   onEnd(picked): called once every card has been decided (the first screen goes on to Today). Without it, the pile
//     goes round again, like flicking through a real one.
//   onEmpty(stage, controls): what an empty pile looks like.
//   onShow(hasCard): whether there's a card showing.
function cardPile({ onEnd, onEmpty, onShow }) {
  const seen = new Set();                                   // cards already decided this time round
  let picked = 0, busy = false, current = null, moved = false, ended = false;
  const stage = h('div', { class: 'stage' }), controls = h('div', { class: 'sort-controls' });
  const keyOf = c => [c.id, c.text, c.notes || '', c.due_on || ''].join('|');   // what the card shows
  // for the card's popup: Today or Not today (or Bin it), then the next card in the popup
  const api = {
    async next(kind) { await decide(kind); api.reopen(); },
    reopen() { if (current && view === 'pick' && pickPile?.stage === stage) openCard(current.c, api); },
  };

  function show() {
    if (busy) return;                                       // a card's on its way out; it shows the next when it's gone
    let waiting = pile('todo').filter(c => !seen.has(c.id));
    if (!waiting.length && seen.size) {
      if (onEnd) { if (!ended) { ended = true; onEnd(picked); } return; }   // the whole pile's been through (say so once)
      seen.clear(); waiting = pile('todo');                 // round again
    }
    const next = waiting[0];
    onShow?.(!!next);
    if (!next) { current = null; return onEmpty(stage, controls); }
    if (current && current.c === next && current.key === keyOf(next)) return;
    // tap the card to open it (a swipe isn't a tap); swipe right for Today, left for Not today
    moved = false;                                          // a new card: the last swipe's over
    const open = () => { if (!busy) openCard(next, api); };
    const el = h('div', { class: 'card sort-card', role: 'button', tabindex: '0', 'data-next': next.text, 'aria-label': `${next.text}. Open it`,
      onclick: () => { if (moved) { moved = false; return; } open(); },
      onkeydown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); open(); } } },
      cardWords(next), dateMark(next), editMark(),
      h('span', { class: 'stamp yes', 'aria-hidden': 'true' }, 'Today'), h('span', { class: 'stamp no', 'aria-hidden': 'true' }, 'Not today'));
    // the cards underneath are the top card's size, fanned out behind it
    stage.replaceChildren(h('div', { class: 'pile-stack' },
      ...(waiting.length > 2 ? [h('div', { class: 'card under u2' })] : []), ...(waiting.length > 1 ? [h('div', { class: 'card under u1' })] : []), el));
    current = { c: next, el, key: keyOf(next) };
    rule(el);
    drag(el);
    if (!calm.matches) el.animate([{ transform: 'translateY(10px) scale(.96)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
    controls.replaceChildren();
  }

  async function decide(kind) {
    if (busy || !current) return;
    busy = true;
    const { c, el } = current, dir = { today: 1, later: -1 }[kind] || 0;
    seen.add(c.id);
    if (!calm.matches) {
      await el.animate([{ transform: el.style.transform || 'none' },
        dir ? { transform: `translate(${dir * 110}vw, -30px) rotate(${dir * 16}deg)` }
          : { transform: 'translateY(-50px) scale(.85)', opacity: 0 }],
      { duration: 320, easing: 'ease-in', fill: 'forwards' }).finished;
    }
    busy = false; current = null;
    if (kind === 'today') { picked++; move(c, 'today'); markSorted(); }  // today's tasks are chosen: from now on, open on Today
    else if (kind === 'later') move(c, 'todo', { to: 'bottom' });        // to the bottom of the pile, like a real card
    show();
  }


  // swipe right for Today; left for Not today
  function drag(el) {
    let x0 = null, dx = 0;
    el.addEventListener('pointerdown', e => { if (e.button || busy) return; x0 = e.clientX; dx = 0; moved = false; el.setPointerCapture(e.pointerId); el.classList.add('dragging'); });
    el.addEventListener('pointermove', e => {
      if (x0 == null) return;
      dx = e.clientX - x0;
      if (Math.abs(dx) > 6) moved = true;
      el.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
      el.style.setProperty('--yes', Math.max(0, Math.min(1, dx / 110)));
      el.style.setProperty('--no', Math.max(0, Math.min(1, -dx / 110)));
    });
    const up = () => {
      if (x0 == null) return;
      x0 = null; el.classList.remove('dragging');
      if (dx > 90) return decide('today');
      if (dx < -90) return decide('later');
      el.animate([{ transform: el.style.transform || 'none' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
      el.style.transform = '';
      el.style.setProperty('--yes', 0); el.style.setProperty('--no', 0);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  return { stage, controls, show, decide };
}
// the → and ← keys: on the pile screen, Today and Not today for the top card; on To-Day's cards, done and back in the To-Do's
// (in a card's popup on the pile screen they're Today and Not today too)
document.addEventListener('keydown', e => {
  if ((e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || document.querySelector('dialog[open]') || e.target.closest('input, textarea, .drag-handle')) return;
  const right = e.key === 'ArrowRight';
  if (view === 'pick' && pickPile) { e.preventDefault(); pickPile.decide(right ? 'today' : 'later'); }
  else if (view === 'home' && home?.top?.el.isConnected) { e.preventDefault(); settleTop(home.top.c, home.top.el, right ? 'done' : 'back'); }
});
// To-Do's with nothing in it: a welcome, and a nudge to add cards (a new account gets the first-time welcome)
function welcome() {
  const fresh = !state.doneCount && !pile('today').length && !pile('later').length;
  return h('div', { class: 'more welcome' },
    h('h2', {}, fresh ? 'Welcome to Doable!' : 'Welcome back!'),
    h('p', { class: 'hint' }, fresh ? 'Start your To-Do’s pile: tap Add a card below and write down one thing that needs doing. Add as many as you like.'
      : 'Your To-Do’s pile is empty. Tap Add a card below for anything that needs doing.'));
}

// A pile card: the task's name on the top writing line, its details on the lines underneath. A long name makes the card
// taller rather than its words smaller; the details get the lines left on the 3:2 card (at least two), then trail off.
const cardWords = c => [h('p', {}, c.text), c.notes ? h('div', { class: 'card-details' }, c.notes) : ''];
// a pencil in the top card's corner: tap it to open (and edit) it
const editMark = () => h('span', { class: 'card-hint edit-mark', 'aria-hidden': 'true', html: ICON.edit });
// above the pile, which way to swipe: what left does on the left, what right does on the right
const swipeGuide = (left, right) => h('div', { class: 'swipe-guide' }, h('span', {}, left), h('span', {}, right));
const dateMark = c => c.due_on ? h('span', { class: 'extras' }, chip(c)) : '';   // the details are on the card, so no details mark
const LINE = 32, RULED_TOP = 56, RULED_BOTTOM = 18;
function rule(card) {
  const p = card?.querySelector(':scope > p'), details = card?.querySelector(':scope > .card-details');
  if (!p || !details || !card.isConnected) return;
  const rows = Math.floor((card.offsetWidth / 1.5 - RULED_TOP - RULED_BOTTOM) / LINE), lines = Math.round(p.offsetHeight / LINE);
  details.style.webkitLineClamp = details.style.lineClamp = String(Math.max(2, rows - lines));
}
const rulePile = () => requestAnimationFrame(() => document.querySelectorAll('.pile-stack .sort-card').forEach(rule));
addEventListener('resize', rulePile);
document.fonts?.ready.then(rulePile);

// ------------------------------------------------------------------ the first screen: pick today's tasks
// Each day opens here: Hello, the date, and the pile to swipe through (cards dated for today and yesterday's unfinished
// ones on top, then the rest of the To do pile): Today or Not today. The end of the pile goes to Today, and so does Today
// in the ••• menu. With nothing in the pile, a card says so, with Add a card. The logo comes back here from anywhere, and
// so does the To do tile on Today, to pick more.
let pickPile = null;
function showPick() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  const firstToday = state.sortedOn !== dateKey();          // the day's first look at the pile: hello
  opened('pick');
  view = 'pick'; home = null; doneView = null;
  const greeting = firstToday ? h('p', { class: 'pick-sub' }, hello()) : null;
  const guide = swipeGuide('Swipe left to do another day', 'Swipe right to do today');
  const p = cardPile({
    onEnd: picked => {
      if (view !== 'pick' || pickPile !== p) return;
      toToday();
      toast(`That’s the lot! ${picked ? `${picked} on your To-Day’s.` : 'Nothing picked. A free day.'}`);
    },
    onShow: has => { if (greeting) greeting.hidden = !has; guide.hidden = !has; },   // an empty pile has its own welcome
    onEmpty: (stage, controls) => { stage.replaceChildren(welcome()); controls.replaceChildren(); },
  });
  pickPile = p;
  const addBar = h('div', { class: 'add-bar' },
    h('button', { class: 'btn primary add-btn', type: 'button', onclick: () => openNewCard('pile') }, h('span', { html: ICON.plus }), 'Add a card'));
  app.className = 'pick-view';
  app.replaceChildren(header(dateChip()), pileTiles('todo'),
    h('div', { class: 'today-head' }, h('h1', { class: 'todo-title' }, 'To-Do’s')),
    ...(greeting ? [greeting] : []), guide,
    h('section', { class: 'pick-screen' }, p.stage, p.controls), addBar);
  p.show();
}
// To-Day’s: Cards (one at a time) or Re-order (the list, to drag into order); remembered on this device
function viewToggle(which, name, changed) {
  const btn = (v, label, icon) => h('button', { type: 'button', 'data-view': v, 'aria-pressed': String(viewOf(which) === v), 'aria-label': label,
    onclick: () => { setViewOf(which, v); changed(); } }, h('span', { html: icon }), h('span', { class: 'vt-label' }, label));
  return h('div', { class: 'view-toggle', role: 'group', 'aria-label': `Show ${name} as` }, btn('cards', 'Cards', ICON.stack), btn('list', 'Re-order', ICON.reorder));
}
function viewOf(which) { try { return localStorage.getItem(`doable-${which}-view`) === 'list' ? 'list' : 'cards'; } catch { return 'cards'; } }
function setViewOf(which, v) { try { localStorage.setItem(`doable-${which}-view`, v); } catch {} }

// ------------------------------------------------------------------ Today: the date, the two piles, today's cards, the writing box
// With nothing (left) for today, the pile is there instead, to pick from.
function showHome() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  const dateLine = dateChip();
  const list = h('section', { class: 'today', 'aria-labelledby': 'today-title' });
  const toggle = viewToggle('today', 'To-Day’s', () => paint());
  const addBar = h('div', { class: 'add-bar' },
    h('button', { class: 'btn primary add-btn', type: 'button', onclick: () => openNewCard('today') }, h('span', { html: ICON.plus }), 'Add a card'));
  const tiles = pileTiles('today');
  const guide = swipeGuide('Swipe left to put at back of pack', 'Swipe right when done');
  app.replaceChildren(header(dateLine), tiles,
    h('div', { class: 'today-head' }, h('h1', { class: 'today-title', id: 'today-title' }, 'To-Day’s'), toggle), guide, list, addBar);
  app.className = 'home';
  view = 'home'; doneView = null;
  home = { todoDeck: nav.todo, todayDeck: nav.today, doneDeck: nav.done, dateLine, list, toggle, guide };
  paint();
}

// The three piles across the top: To-Do’s (Pick more: the pile screen), To-Day’s (this screen; Do them: one card at a time)
// and Ta-Dah’s (Look back: the Ta-Dah’s screen).
const TILES = {
  todo: { icon: 'clipboard', action: 'Pick more', go: () => showPick() },
  today: { icon: 'sun', action: 'Do them', go: () => {
    if (view !== 'home') return toToday();
    setTodayView('cards'); paint(); scrollTo({ top: 0, behavior: 'smooth' });                  // already here: one card at a time
  } },
  done: { icon: 'check', action: 'Look back', go: () => showDone() },
};
// the three tiles for a screen; `current` is the one it's on
let nav = null;
function pileTiles(current) {
  nav = { todo: tile('todo', current), today: tile('today', current), done: tile('done', current) };
  tileCounts();
  return h('nav', { class: 'tiles', 'aria-label': 'Piles' }, nav.todo.el, nav.today.el, nav.done.el);
}
function tileCounts() {
  if (!nav) return;
  nav.todo.set(pile('todo').length);
  nav.today.set(pile('today').filter(c => !c.leaving).length);
  nav.done.set(state.doneToday);
}
function tile(name, current) {
  const t = TILES[name], count = h('b');
  const el = h('button', { class: `tile tile-${name}`, type: 'button', onclick: t.go, ...(name === current && { 'aria-current': 'page' }) },
    h('span', { class: 'tile-icon', html: ICON[t.icon] }), count,
    h('span', { class: 'tile-text' }, h('span', { class: 'tile-label' }, NAMES[name]), h('span', { class: 'tile-action' }, t.action, h('span', { html: ICON.next }))));
  return { el, stack: count, set(n) {                       // stack: what a card flies to, and what bumps when it lands
    count.textContent = n;
    el.setAttribute('aria-label', `${NAMES[name]}${name === 'done' ? ' today' : ''}: ${n}. ${t.action}`);
  } };
}

function paint() {
  tileCounts();
  if (view === 'pick') pickPile?.show();
  if (view === 'home' && home) {
    const today = pile('today').filter(c => !c.leaving);
    fillDate(home.dateLine);
    const asList = todayView() === 'list';
    home.toggle.hidden = !today.length;
    home.guide.hidden = !today.length || asList;
    home.toggle.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === (asList ? 'list' : 'cards'))));
    if (!today.length) { home.topKey = null; home.list.className = 'today'; home.list.replaceChildren(moreToday()); }   // nothing (left) on To-Day’s
    else if (asList) { home.topKey = null; home.list.className = 'today as-list'; if (!listDragging) home.list.replaceChildren(...today.map(todayCard)); }
    else if (!home.finishing) showTop(today);
  }
  if (view === 'done' && doneView) doneView.refresh();
}

// Nothing (left) on To-Day’s. With To-Do’s waiting, it says how many and asks you to pick some (Fancy a few more? once
// you’ve done some). Yes goes back to the pile screen, with every To-Do left, from the top. Nah wraps up the day: Doable
// stops asking until tomorrow (Pick more on the To-Do’s tile still works). With no To-Do’s either, it asks for cards
// (or, if you’ve done some today, Ta-Dah! All done: add more or kick back).
const todos = n => `${n} To-Do${n === 1 ? '' : '’s'}`;   // 1 To-Do, 2 To-Do’s
function moreToday() {
  const done = state.doneToday > 0, waiting = pile('todo').length;
  if (!waiting) return h('div', { class: 'more' },            // nothing in the pile either: just the words
    h('h2', {}, done ? 'Ta-Dah! All done.' : 'A clean slate!'),
    h('p', { class: 'hint' }, done ? 'If you want, add more cards, or just kick back and relax for a bit!'
      : 'Nothing on To-Day’s and no To-Do’s waiting. Tap Add a card below to write one down.'));
  if (restingToday()) return h('div', { class: 'more rest' },
    h('h2', {}, done ? 'That’s a wrap.' : 'A rest day.'),
    h('p', { class: 'hint' }, done ? `${tadahs(state.doneToday)} today. See you tomorrow.` : 'Lovely. See you tomorrow.'));
  return h('div', { class: 'more' },
    h('h2', {}, done ? 'Ta-Dah! All done.' : 'Nothing on To-Day’s yet.'),
    h('p', { class: 'hint' }, done ? `${todos(waiting)} still waiting. Fancy a few more?` : `You’ve got ${todos(waiting)} waiting. Pick some for today?`),
    h('div', { class: 'more-actions' },
      h('button', { class: 'btn secondary nah', type: 'button', onclick: () => { restToday(); paint(); } }, done ? 'Nah, I’m done' : 'Nah, rest day'),
      h('button', { class: 'btn primary yes', type: 'button', onclick: () => showPick() }, 'Yes')));
}
// "Nah": remembered on this device until tomorrow
const REST = 'doable-rest-day';
function restingToday() { try { return localStorage.getItem(REST) === dateKey(); } catch { return false; } }
function restToday() { try { localStorage.setItem(REST, dateKey()); } catch {} }
// back at it after a Nah (a card onto To-Day’s or into the To-Do’s, or a new card): finishing again asks again
function backAtIt() { try { localStorage.removeItem(REST); } catch {} }

// A row in To-Day’s list: a handle to drag it into place (or the ↑ and ↓ keys), and the to-do; tap to open it.
// where = { pile: 'today' or 'todo', list: the list's element, open: what opens the card }
const todayCard = c => listRow(c, { pile: 'today', list: home.list, open: c => openCard(c) });
function listRow(c, where) {
  const el = h('article', { class: 'card today-card', 'data-id': c.id,
    onclick: e => { if (!e.target.closest('.drag-handle')) where.open(c); } });   // tap anywhere but the handle to open it
  const grip = h('button', { class: 'drag-handle', type: 'button', 'aria-label': `Move: ${c.text}. Use the up and down arrow keys`, html: ICON.grip,
    onpointerdown: e => dragRow(e, c, el, where),
    onkeydown: e => {
      const at = pile(where.pile).filter(x => !x.leaving).indexOf(c);
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      reorder(c, at + (e.key === 'ArrowUp' ? -1 : 1), where.pile);
      where.list.querySelector(`[data-id="${c.id}"] .drag-handle`)?.focus();
    } });
  el.append(grip);
  el.append(h('button', { class: 'card-text', type: 'button' }, h('span', { class: 't' }, c.text), extras(c)));
  return el;
}
// To-Day’s as cards: the top card only, fanned over the rest, with Done. One thing at a time, against list paralysis.
// Tap the card to open it. Done: the box ticks and it says Ta-Dah!, the card flies onto the Ta-Dah’s tile, the next comes up.
function showTop(today) {
  const top = today[0];
  const key = [top.id, top.text, top.notes || '', top.due_on || '', Math.min(today.length, 3)].join('|');
  if (home.topKey === key) return;
  const fresh = home.topKey?.split('|')[0] !== String(top.id);
  home.topKey = key;
  let moved = false;                                        // a swipe isn't a tap
  const el = h('div', { class: 'card sort-card today-top', role: 'button', tabindex: '0', 'aria-label': `${top.text}. Open it`,
    onclick: () => { if (moved) { moved = false; return; } openCard(top); },
    onkeydown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openCard(top); } } },
    cardWords(top), dateMark(top), editMark(),
    h('span', { class: 'stamp yes', 'aria-hidden': 'true' }, 'Ta-Dah!'), h('span', { class: 'stamp no', 'aria-hidden': 'true' }, 'Later'));
  home.top = { c: top, el };
  // pull it right: done; left: back in the To-Do's
  let x0 = null, dx = 0;
  el.addEventListener('pointerdown', e => { if (e.button || home.finishing) return; x0 = e.clientX; dx = 0; moved = false; el.setPointerCapture(e.pointerId); el.classList.add('dragging'); });
  el.addEventListener('pointermove', e => {
    if (x0 == null) return;
    dx = e.clientX - x0;
    if (Math.abs(dx) > 6) moved = true;
    el.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
    el.style.setProperty('--yes', Math.max(0, Math.min(1, dx / 110)));
    el.style.setProperty('--no', Math.max(0, Math.min(1, -dx / 110)));
  });
  const up = () => {
    if (x0 == null) return;
    x0 = null; el.classList.remove('dragging');
    if (dx > 90) return settleTop(top, el, 'done');
    if (dx < -90) return settleTop(top, el, 'back');
    el.animate([{ transform: el.style.transform || 'none' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    el.style.transform = '';
    el.style.setProperty('--yes', 0); el.style.setProperty('--no', 0);
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  home.list.className = 'today as-cards';
  home.list.replaceChildren(h('div', { class: 'stage today-stage' }, h('div', { class: 'pile-stack' },
    ...(today.length > 2 ? [h('div', { class: 'card under u2' })] : []), ...(today.length > 1 ? [h('div', { class: 'card under u1' })] : []), el)));
  rule(el);
  if (fresh && !calm.matches) el.animate([{ transform: 'translateY(10px) scale(.96)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
}
// To-Day's top card, swiped (or the → and ← keys): done (Ta-Dah!, with Undo), or to the back of the pack (for later
// today). It flies off, then the next card comes up. (Not today, back in the To-Do's, is in its popup.)
async function settleTop(c, el, to) {
  if (c.leaving || !home) return;
  c.leaving = true; home.finishing = true;
  const dir = to === 'done' ? 1 : -1;
  if (!calm.matches) await el.animate([{ transform: el.style.transform || 'none' }, { transform: `translate(${dir * 110}vw, -30px) rotate(${dir * 16}deg)` }],
    { duration: 320, easing: 'ease-in', fill: 'forwards' }).finished;
  if (home) home.finishing = false;
  if (to === 'done') doneLater(c);
  else { home.topKey = null; move(c, 'today'); toast(pile('today').length > 1 ? 'To the back of the pack' : 'It’s the only one left!'); }
}
// A list: drag a card by its handle to put it in another place; the cards below make room as it goes.
let listDragging = false;
function dragRow(e, c, row, where) {
  if (e.button) return;
  e.preventDefault();
  const grip = e.currentTarget, list = where.list, rows = [...list.querySelectorAll('.today-card')], i = rows.indexOf(row);
  const rects = rows.map(r => r.getBoundingClientRect());
  const step = rows.length < 2 ? 0 : i + 1 < rows.length ? rects[i + 1].top - rects[i].top : rects[i].top - rects[i - 1].top;
  const y0 = e.clientY;
  let to = i;
  grip.setPointerCapture(e.pointerId);
  listDragging = true; row.classList.add('lifted'); list.classList.add('sorting');
  const follow = ev => {
    const dy = ev.clientY - y0;
    row.style.transform = `translateY(${dy}px)`;
    const mid = rects[i].top + rects[i].height / 2 + dy;
    to = rows.filter((r, j) => j !== i && rects[j].top + rects[j].height / 2 < mid).length;
    rows.forEach((r, j) => { if (j !== i) r.style.transform = j > i && j <= to ? `translateY(${-step}px)` : j < i && j >= to ? `translateY(${step}px)` : ''; });
  };
  const drop = () => {
    grip.removeEventListener('pointermove', follow); grip.removeEventListener('pointerup', drop); grip.removeEventListener('pointercancel', drop);
    list.classList.remove('sorting'); row.classList.remove('lifted');
    rows.forEach(r => { r.style.transform = ''; });
    listDragging = false;
    if (to !== i) reorder(c, to, where.pile); else paint();
  };
  grip.addEventListener('pointermove', follow); grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop);
}
// Put a card at place `to` (0 = first) in its pile (To-Day’s or To-Do’s), between its new neighbours.
function reorder(c, to, name = 'today') {
  const others = pile(name).filter(x => x !== c && !x.leaving);
  const at = Math.max(0, Math.min(to, others.length)), before = others[at - 1], after = others[at];
  if (pile(name).filter(x => !x.leaving).indexOf(c) === at) return;
  c.pos = !before ? (after ? after.pos - 1 : 0) : !after ? before.pos + 1 : (before.pos + after.pos) / 2;
  paint();
  save(c, { pile: name, pos: c.pos });
}
const todayView = () => viewOf('today');
const setTodayView = v => setViewOf('today', v);

const chip = c => c.due_on ? h('span', { class: 'chip' }, h('span', { html: ICON.cal }), shortDay(c.due_on)) : '';
const noteMark = c => c.notes ? h('span', { class: 'note-mark', title: 'Has details', 'aria-label': 'Has details', html: ICON.notes }) : '';
// what's on a card besides its name: its date, and a mark if it has details
const extras = c => (c.due_on || c.notes) ? h('span', { class: 'extras' }, chip(c), noteMark(c)) : '';

function fly(from, toDeck, ghost) {
  if (calm.matches || from.isConnected === false || !toDeck) return Promise.resolve();
  const a = from.getBoundingClientRect(), b = toDeck.stack.getBoundingClientRect();
  ghost ||= from.cloneNode(true);
  ghost.classList.add('ghost');
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.append(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const s = Math.max(b.width / a.width, 0.06);
  return ghost.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(6deg)`, opacity: 0.5 }],
    { duration: 540, easing: 'cubic-bezier(.55, 0, .2, 1)' }).finished.then(() => {
    ghost.remove();
    toDeck.stack.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  });
}
function collapse(el) {
  const cs = getComputedStyle(el);
  el.style.visibility = 'hidden';
  return el.animate([
    { height: `${el.offsetHeight}px`, minHeight: '0px', paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginBottom: '0px' },
    { height: '0px', minHeight: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: '-12px' },
  ], { duration: 280, delay: 140, easing: 'ease-in-out', fill: 'forwards' }).finished;
}

// ------------------------------------------------------------------ writing a card (typing or talking)
// One box: the words, the microphone and +. onAdded(card, from): what this screen does with a new card (already on top of
// the To do pile).
// Talk a card in: what's heard goes into the field as it comes. Tap the microphone again to stop.
let rec = null;
function dictate(field, mic, holder, after = () => {}) {
  if (rec) { rec.stop(); return; }
  try { rec = new SR(); } catch { toast('Voice isn’t available here. You can type instead.'); return; }
  rec.lang = navigator.language || 'en-GB';
  rec.interimResults = true;
  rec.continuous = false;
  const before = field.value.trim(), placeholder = field.placeholder, label = mic.getAttribute('aria-label');
  rec.onresult = e => {
    const said = [...e.results].map(r => r[0].transcript).join(' ').trim();
    const text = [before, said].filter(Boolean).join(' ');
    field.value = text.charAt(0).toUpperCase() + text.slice(1);
    after();
  };
  rec.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('The microphone is blocked. You can type instead.');
    else if (e.error === 'no-speech') toast('Didn’t catch that. Try again?');
    else if (e.error !== 'aborted') toast('Voice isn’t working just now. You can type instead.');
  };
  rec.onend = () => { rec = null; holder.classList.remove('listening'); field.placeholder = placeholder; mic.setAttribute('aria-label', label); after(); };
  holder.classList.add('listening');
  field.placeholder = 'Listening…';
  mic.setAttribute('aria-label', 'Stop listening');
  try { rec.start(); } catch { rec.onend(); }
}

// Open the browser's own date picker. A date means "not until then", so the earliest is tomorrow.
function openPicker(input) {
  input.min = dateKey(addDays(1));
  try { input.showPicker(); } catch { input.focus(); input.click(); }
}
// The date field behind a calendar button. It's invisible and sits on top of the button, so a tap on a phone lands on it
// and opens the phone's own date picker (an iPhone won't open one from code); with a mouse, a click opens it with
// showPicker. Phones ignore min, so a day before tomorrow is turned away.
function dateInput(value, onPick) {
  const input = h('input', { type: 'date', tabindex: '-1', 'aria-hidden': 'true', min: dateKey(addDays(1)) });
  input.value = value || '';
  input.addEventListener('click', () => { if (mouse.matches) openPicker(input); });
  input.addEventListener('change', () => {
    const v = input.value;
    if (!v || v === (value || '')) return;
    if (v <= dateKey()) { input.value = value || ''; toast('Pick tomorrow or later'); return; }
    value = v;
    onPick(v);
  });
  return input;
}

// ------------------------------------------------------------------ popups
function modal(cls, ...content) {
  const d = h('dialog', { class: cls }, ...content);
  // a tap outside the popup (on the dimmed page) closes it
  d.addEventListener('click', e => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  });
  d.addEventListener('close', () => {
    if (d.contains(toastEl)) { document.body.append(toastEl); if (toastEl.classList.contains('show')) toastEl.showPopover(); }
    d.remove();
  });
  document.body.append(d);
  d.showModal();
  if (toastEl.matches(':popover-open')) { d.append(toastEl); toastEl.hidePopover(); toastEl.showPopover(); }   // a message showing comes along, Undo and all
  return d;
}
const upSheet = (cls, ...content) => modal(`pop ${cls}`, ...content);   // a popup in the middle of the screen
const closeButton = (label, fn) => h('button', { class: 'x', type: 'button', 'aria-label': label, html: ICON.close, onclick: fn });

// Add a card: a blank card to fill in, with the date button in its corner, and room for details. With a date it's set
// aside until then, and that day it's back on the To do pile. Without one, it goes on today's list (to = 'today', from
// Today) or on top of the To do pile (to = 'pile', from the first screen). added(card) is told about it.
function openNewCard(to = 'today', added) {
  const plain = to === 'today' ? 'Add to To-Day’s' : 'Add to To-Do’s';
  let due = null, busy = false;
  const field = h('textarea', { class: 'sheet-name', rows: 2, maxlength: 500, placeholder: 'What needs doing?', 'aria-label': 'What needs doing?',
    enterkeyhint: 'done', autocomplete: 'off' });
  const grow = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px`; };
  field.addEventListener('input', grow);
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  const nameRow = h('div', { class: 'name-row' }, field);
  const details = h('textarea', { class: 'sheet-details', rows: 4, maxlength: 5000, 'aria-label': 'Details', placeholder: 'Add details' });
  const box = h('div', { class: 'card name-box new-card' }, nameRow, details);   // one card: the name on top, the details below
  const mic = SR && h('button', { class: 'mic', type: 'button', 'aria-label': 'Say it', html: ICON.mic, onclick: () => dictate(field, mic, box, grow) });
  if (mic) nameRow.append(mic);
  details.addEventListener('input', () => { details.style.height = 'auto'; details.style.height = `${Math.max(details.scrollHeight, 96)}px`; });
  const add = h('button', { class: 'btn primary', type: 'submit' }, plain);

  // the date button: a calendar icon, or the date it's set aside until (with a × to take it off)
  const input = dateInput(null, v => setDue(v));
  const corner = h('span', { class: 'date-corner' });
  function setDue(v) {
    due = v || null; input.value = due || '';
    add.textContent = due ? `Save for ${dayWord(due)}` : plain;
    corner.replaceChildren(...[due && h('button', { class: 'date-clear', type: 'button', 'aria-label': 'Take the date off', html: ICON.close, onclick: () => setDue(null) }),
      h('span', { class: 'picker' }, h('button', { class: `date-btn${due ? ' set' : ''}`, type: 'button', onclick: () => openPicker(input),
        'aria-label': due ? `Date: ${dayName(due)}. Change it` : 'Add a date' }, h('span', { html: ICON.cal }), due ? h('span', {}, shortDay(due)) : ''), input)].filter(Boolean));
  }
  setDue(null);

  const form = h('form', { class: 'new-card-form', onsubmit: async e => {
    e.preventDefault();
    const text = tidyText(field.value);
    if (!text) { field.focus(); return; }
    if (busy) return;
    busy = true; add.disabled = true;
    try {
      const { card } = await api('POST', '/api/cards', { text, notes: details.value, due_on: due, pile: to === 'today' && !due ? 'today' : undefined, date: dateKey() });
      cards.set(card.id, card);
      backAtIt();
      d.close();
      paint();
      added?.(card);
      if (due) toast(seeYou(due));
      else if (to === 'pile') toast('Added to your To-Do’s');
    } catch (err) {
      busy = false; add.disabled = false;
      if (!err.quiet) toast(err.message);
    }
  } }, h('div', { class: 'sheet-top' }, closeButton('Close', () => d.close()), corner), box,
    h('div', { class: 'actions' }, add));
  const d = upSheet('card-sheet new-card-sheet', form);
  field.focus();
}

// A card's sheet (tap a card in Today, or a search result): × and the date button at the top; the name and details, both
// editable (saved as you tap away); then Not today (back on the To do pile) and Done, and a small Throw away.
// pick: on the pile screen, the pile (its Not today and Today take the card's place)
function openCard(c, pick) {
  const field = h('textarea', { class: 'sheet-name', rows: 1, maxlength: 500, 'aria-label': 'Name', enterkeyhint: 'done' });
  field.value = c.text;
  const grow = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px`; };
  field.addEventListener('input', grow);
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); field.blur(); } });
  field.addEventListener('blur', () => { if (!tidyText(field.value)) field.value = c.text; else if (rename(c, field.value)) toast('Saved'); grow(); });
  const notes = detailsField(c);
  const act = (label, cls, fn) => h('button', { class: `btn ${cls}`, type: 'button', onclick: () => { d.close(); fn(); } }, label);
  const actions = pick ? [act('Not today', 'secondary', () => pick.next('later')), act('Today', 'primary', () => pick.next('today'))] : {
    today: [act('Not today', 'secondary', () => { move(c, 'todo', { to: 'bottom' }); toast('Back in your To-Do’s'); }), act('Mark as complete', 'go', () => doneLater(c))],
    todo: [act('Do today', 'primary', () => move(c, 'today'))],
    later: [act('Do today', 'primary', () => move(c, 'today'))],
    done: [act('Bin it', 'secondary', () => throwAway(c)), act('Put back in To-Do’s', 'primary', () => { move(c, 'todo'); toast('Back in your To-Do’s'); })],
  }[c.pile];
  const d = upSheet('card-sheet',
    h('div', { class: 'sheet-top' }, closeButton('Close', () => d.close()), c.pile !== 'done' && dateButton(c, () => d.close())),
    h('div', { class: 'card name-box' }, field, notes.el),        // one card: the name on top, the details below
    h('div', { class: 'actions' }, actions),
    c.pile !== 'done' && h('button', { class: 'btn quiet throw', type: 'button', onclick: () => { d.close(); throwAway(c); pick?.reopen(); } }, 'Bin it'));
  d.addEventListener('close', () => { rename(c, field.value); notes.save(); });
  if (pick) d.addEventListener('keydown', e => {                  // → Today, ← Not today (not while writing)
    if ((e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || e.target.closest('input, textarea')) return;
    e.preventDefault(); d.close(); pick.next(e.key === 'ArrowRight' ? 'today' : 'later');
  });
  requestAnimationFrame(() => { grow(); notes.grow(); });
}
// a card's details: editable, saved when you tap away
function detailsField(c) {
  const el = h('textarea', { class: 'sheet-details', rows: 4, maxlength: 5000, 'aria-label': 'Details', placeholder: 'Add details' });
  el.value = c.notes || '';
  const grow = () => { el.style.height = 'auto'; el.style.height = `${Math.max(el.scrollHeight, 128)}px`; };
  const save = () => {
    const v = el.value.replace(/[ \t]+$/gm, '').trim() || null;
    if (v === (c.notes || null)) return;
    c.notes = v; paint(); saveCard(c, { notes: v }); toast('Saved');
  };
  el.addEventListener('input', grow);
  el.addEventListener('blur', save);
  return { el, grow, save };
}
const saveCard = (c, body) => save(c, body);
// The date button at the top right of a card's sheet: a calendar icon, or the date the card's held until (with a × to take
// it off). Picking a date holds the card until then; that day it's back on the To do pile.
function dateButton(c, closeSheet) {
  const input = dateInput(c.due_on, v => { closeSheet(); setDate(c, v); });
  const btn = h('button', { class: `date-btn${c.due_on ? ' set' : ''}`, type: 'button', onclick: () => openPicker(input),
    'aria-label': c.due_on ? `Date: ${dayName(c.due_on)}. Change it` : 'Add a date' },
    h('span', { html: ICON.cal }), c.due_on ? h('span', {}, shortDay(c.due_on)) : '');
  return h('span', { class: 'date-corner' }, c.due_on && h('button', { class: 'date-clear', type: 'button', 'aria-label': 'Take the date off', html: ICON.close,
    onclick: () => { closeSheet(); setDate(c, null); } }), h('span', { class: 'picker' }, btn, input));
}
function doneLater(c) {
  const was = c.pos;
  move(c, 'done');
  home?.doneDeck.stack.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 320 });
  toast('Ta-Dah!', { label: 'Undo', run: () => move(c, 'today', { pos: was }) });
}

// ------------------------------------------------------------------ Done history
// Search your completed tasks; a calendar (today selected to start with) marking the days you completed tasks. Tap a day to
// see what was done; tap a task to open it in place: its name and details editable, and Put back in To do.
function showDone() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  if (view === 'pick') markSorted();                        // leaving the first screen counts as having been through it
  opened('done');
  const today = dateKey();
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1), selected = today, openId = null;
  let query = '', found = [], foundFor = null, asked = 0, timer = 0;
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Search your Ta-Dah’s', 'aria-label': 'Search your Ta-Dah’s',
    enterkeyhint: 'search', autocomplete: 'off', spellcheck: 'false' });
  const clear = h('button', { class: 'clear', type: 'button', 'aria-label': 'Clear the search', html: ICON.close,
    onclick: () => { search.value = ''; search.dispatchEvent(new Event('input')); search.focus(); } });
  const wrap = h('div', { class: 'search-wrap' }, h('span', { class: 'glass', html: ICON.search }), search, clear);
  const body = h('div', { class: 'done-body' });
  view = 'done'; home = null;
  app.className = 'done-view';
  app.replaceChildren(header(dateChip()), pileTiles('done'), h('h1', { class: 'page-title' }, 'Your Ta-Dah’s'), wrap, body);
  doneView = { refresh: render };
  search.addEventListener('input', () => {
    clearTimeout(timer);
    query = search.value.trim();
    wrap.classList.toggle('has-query', !!search.value);
    if (query) timer = setTimeout(find, 250);
    render();
  });
  render();
  fetchMonth();

  // the weeks shown: Monday on or before the 1st, to Sunday on or after the last day
  function range() {
    const start = addDays(-((month.getDay() + 6) % 7), month);
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    return { start, end: addDays(6 - (last.getDay() + 6) % 7, last) };
  }
  async function fetchMonth() {
    const { start, end } = range(), shown = month.getTime(), enc = encodeURIComponent;
    try {
      const data = await api('GET', `/api/calendar?from=${enc(start.toISOString())}&to=${enc(addDays(1, end).toISOString())}&start=${dateKey(start)}&end=${dateKey(end)}`);
      merge(data.cards);
      if (doneView && shown === month.getTime()) render();
    } catch (e) { if (!e.quiet) toast(e.message); }
  }
  async function find() {
    const ask = ++asked, q = query;
    try {
      const data = await api('GET', `/api/search?q=${encodeURIComponent(q)}`);
      if (ask !== asked) return;                            // a newer search has gone out
      merge(data.cards);
      found = data.cards.map(c => c.id); foundFor = q;
      if (doneView) render();
    } catch (e) { if (!e.quiet) toast(e.message); }
  }
  function showMonth(m) { month = m; render(); fetchMonth(); }
  function render() { if (view === 'done') body.replaceChildren(...(query ? results() : calendar())); }

  // what's on each day: the Ta-Dah's done then, and the To-Do's saved for it (still waiting for a day ahead, or back
  // in the To-Do's today)
  function byDay() {
    const done = new Map(), due = new Map(), put = (m, k, c) => { if (!m.has(k)) m.set(k, []); m.get(k).push(c); };
    for (const c of cards.values()) {
      if (c.pile === 'done') put(done, dateKey(new Date(c.done_at)), c);
      else if (c.due_on && (c.due_on > today ? c.pile === 'later' : c.due_on === today && c.pile !== 'bin')) put(due, c.due_on, c);
    }
    return { done, due };
  }
  function calendar() {
    const { done: days, due: plans } = byDay();
    const { start, end } = range(), cells = [];
    for (let day = start; day <= end; day = addDays(1, day)) {
      const k = dateKey(day), done = (days.get(k) || []).length, due = (plans.get(k) || []).length;
      if (day.getMonth() !== month.getMonth()) { cells.push(h('span', { class: 'cell out', 'aria-hidden': 'true' })); continue; }
      cells.push(h('button', { class: `cell${k === today ? ' now' : ''}${k === selected ? ' sel' : ''}${done ? ' has-done' : ''}${due ? ' has-due' : ''}`,
        type: 'button', 'aria-pressed': String(k === selected), onclick: () => { selected = k; openId = null; render(); },
        'aria-label': [dayName(k), done && tadahs(done), due && `${todos(due)} saved for it`].filter(Boolean).join(', ') },
      h('span', { class: 'n' }, day.getDate()), h('span', { class: 'dots' }, h('i', { class: 'dot' }), h('i', { class: 'dot due' }))));
    }
    const step = n => showMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
    const list = (days.get(selected) || []).slice().sort((a, b) => a.done_at.localeCompare(b.done_at));
    const planned = (plans.get(selected) || []).slice().sort((a, b) => a.pos - b.pos);
    const ahead = [...plans.entries()].filter(([k]) => k > today).sort(([a], [b]) => a.localeCompare(b)).flatMap(([, cs]) => cs);
    const summary = [planned.length && todos(planned.length), list.length && tadahs(list.length)].filter(Boolean).join(' · ');
    const nothing = selected > today ? 'Nothing saved for this day yet.' : selected === today ? 'No Ta-Dah’s yet today. The first one’s the best.' : 'A rest day.';
    return [
      h('div', { class: 'cal-nav' },
        h('button', { class: 'nav-btn', type: 'button', 'aria-label': 'Previous month', html: ICON.prev, onclick: () => step(-1) }),
        h('h2', { 'aria-live': 'polite' }, month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
        h('button', { class: 'nav-btn', type: 'button', 'aria-label': 'Next month', html: ICON.next, onclick: () => step(1) })),
      h('div', { class: 'cal-grid cal-head', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5, 6].map(i => h('span', {}, addDays(i, new Date(2024, 0, 1)).toLocaleDateString(undefined, { weekday: 'short' })))),
      h('div', { class: 'cal-grid' }, cells),
      h('h3', { class: 'day-head' }, dayName(selected), h('span', {}, summary)),
      planned.length || list.length ? h('div', { class: 'rows' }, planned.map(c => dueCard(c, false)), list.map(c => doneCard(c, false)))
        : h('p', { class: 'note' }, nothing),
      // today: everything saved for a day ahead, soonest first
      ...(selected === today && ahead.length ? [h('h3', { class: 'day-head ahead-head' }, 'Coming up', h('span', {}, todos(ahead.length))),
        h('div', { class: 'rows' }, ahead.map(c => dueCard(c, true)))] : []),
    ];
  }

  // a To-Do saved for a day: its name and the day; tap to open it (change or take off the date, Do today, Bin it)
  function dueCard(c, withDay) {
    const when = c.due_on === today ? 'Back in your To-Do’s today' : withDay ? `Saved for ${dayWord(c.due_on)}` : 'Saved for this day';
    return h('article', { class: 'card done-card due-card' },
      h('button', { class: 'done-head', type: 'button', onclick: () => openCard(c) },
        h('span', { class: 'what' }, h('span', { class: 't' }, c.text, noteMark(c)),
          h('span', { class: 'sub' }, h('span', { class: 'due-ico', html: ICON.cal }), when)),
        h('span', { class: 'chev', html: ICON.next })));
  }

  function results() {
    if (foundFor !== query) return [h('p', { class: 'note' }, 'Looking…')];
    const list = found.map(id => cards.get(id)).filter(c => c && c.pile === 'done');
    if (!list.length) return [h('p', { class: 'note' }, `No Ta-Dah’s with “${query}”.`)];
    return [h('h3', { class: 'day-head' }, tadahs(list.length), ''), h('div', { class: 'rows' }, list.map(c => doneCard(c, true)))];
  }

  // a completed task: its name and when it was done; tap to open it in place (name and details editable, Put back in To do)
  function doneCard(c, withDay) {
    const isOpen = openId === c.id;
    const when = withDay ? `${onDay(c.done_at, 'Done')} at ${timeOf(c.done_at)}` : `Done at ${timeOf(c.done_at)}`;
    const toggle = () => { openId = isOpen ? null : c.id; render(); };
    const head = h('button', { class: 'done-head', type: 'button', 'aria-expanded': String(isOpen), onclick: toggle },
      h('span', { class: 'what' }, isOpen ? '' : h('span', { class: 't' }, c.text, noteMark(c)),
        h('span', { class: 'sub' }, h('span', { class: 'ok', html: ICON.check }), when)),
      h('span', { class: 'chev', html: isOpen ? ICON.up : ICON.down }));
    if (!isOpen) return h('article', { class: 'card done-card' }, head);
    const name = h('textarea', { class: 'sheet-name', rows: 1, maxlength: 500, 'aria-label': 'Name', enterkeyhint: 'done' });
    name.value = c.text;
    const grow = () => { name.style.height = 'auto'; name.style.height = `${name.scrollHeight}px`; };
    name.addEventListener('input', grow);
    name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); name.blur(); } });
    name.addEventListener('blur', () => { if (!tidyText(name.value)) name.value = c.text; else if (rename(c, name.value)) toast('Saved'); });
    const notes = detailsField(c);
    requestAnimationFrame(() => { grow(); notes.grow(); });
    return h('article', { class: 'card done-card open' }, name, head, h('div', { class: 'details-box' }, notes.el),
      h('div', { class: 'done-actions' },
        h('button', { class: 'btn primary put-back', type: 'button', onclick: () => { move(c, 'todo'); toast('Back in your To-Do’s'); } },
          h('span', { html: ICON.topile }), 'Put back in To-Do’s'),
        h('button', { class: 'btn secondary bin-it', type: 'button', onclick: () => throwAway(c) }, h('span', { html: ICON.bin }), 'Bin it')));
  }
}

// ------------------------------------------------------------------ toast (a popover, so it shows over dialogs too)
let toastTimer = 0;
function toast(message, action) {
  clearTimeout(toastTimer);
  // An open dialog makes the rest of the page inert, so the toast must sit inside it for Undo to be clickable.
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
  if (toastEl.parentElement !== host) host.append(toastEl);
  toastEl.replaceChildren(h('span', {}, message),
    action ? h('button', { type: 'button', onclick: () => { hideToast(); action.run(); } }, action.label) : '');
  if (toastEl.matches(':popover-open')) toastEl.hidePopover();       // re-show, so it sits above anything opened since
  toastEl.showPopover();
  requestAnimationFrame(() => toastEl.classList.add('show'));
  toastTimer = setTimeout(hideToast, action ? 5000 : 3500);
}
function hideToast() {
  clearTimeout(toastTimer);
  toastEl.classList.remove('show');
  toastTimer = setTimeout(() => { if (toastEl.matches(':popover-open')) toastEl.hidePopover(); }, 220);
}

// ------------------------------------------------------------------ signing in: email and password
// steps: 'signin', 'create' (a new account), 'forgot' (email a code) and 'reset' (the code, and a new password)
function showSignIn(step = 'signin', email = '', note = '') {
  document.querySelectorAll('dialog').forEach(d => d.close());
  view = 'signin'; home = null; doneView = null; nav = null; cards.clear(); state.email = null; state.sortedOn = null;
  const msg = h('p', { class: 'form-msg', role: 'alert' }, note);
  const brand = h('div', { class: 'brand' }, logo('h1'), h('p', {}, 'Make today doable.'));
  const emailField = h('input', { class: 'field', type: 'email', name: 'email', autocomplete: 'username', inputmode: 'email', autocapitalize: 'off',
    spellcheck: 'false', required: true, placeholder: 'Email address', 'aria-label': 'Email address' });
  emailField.value = email;
  const password = (fresh, label) => h('input', { class: 'field', type: 'password', name: fresh ? 'new-password' : 'password',
    autocomplete: fresh ? 'new-password' : 'current-password', required: true, minlength: fresh ? 8 : null, placeholder: label, 'aria-label': label });
  const go = (label, to) => h('button', { class: 'link', type: 'button', onclick: () => showSignIn(to, emailField.value.trim()) }, label);
  // a form whose button is disabled while it works, and which shows what went wrong
  const form = (button, run, ...fields) => h('form', { class: 'signin-form', onsubmit: async e => {
    e.preventDefault(); msg.textContent = ''; button.disabled = true;
    try { await run(); }
    catch (err) {
      if (err.quiet) return;
      if (err.code === 'no-password') return showSignIn('forgot', emailField.value.trim(), err.message);
      msg.textContent = err.message; button.disabled = false;
    }
  } }, ...fields, button, msg);
  let body, first;

  if (step === 'signin') {
    const pw = password(false, 'Password');
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in');
    body = [form(button, async () => { await api('POST', '/api/login', { email: emailField.value, password: pw.value }); await load(); }, emailField, pw),
      h('div', { class: 'form-links' }, go('Forgot your password?', 'forgot'), go('New here? Make an account', 'create'))];
    first = email ? pw : emailField;
  } else if (step === 'create') {
    const pw = password(true, 'Password (at least 8 characters)');
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Create account');
    body = [form(button, async () => { await api('POST', '/api/signup', { email: emailField.value, password: pw.value }); await load(); }, emailField, pw),
      h('div', { class: 'form-links' }, go('Already have an account? Sign in', 'signin'))];
    first = email ? pw : emailField;
  } else if (step === 'forgot') {
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Email me a code');
    body = [h('p', { class: 'hint' }, 'No worries. We’ll email you a code to set a new one.'),
      form(button, async () => { await api('POST', '/api/login/start', { email: emailField.value }); showSignIn('reset', emailField.value.trim().toLowerCase()); }, emailField),
      h('div', { class: 'form-links' }, go('Back to sign in', 'signin'))];
    first = emailField;
  } else {
    const code = h('input', { class: 'field code', name: 'code', autocomplete: 'one-time-code', inputmode: 'numeric', maxlength: 6, required: true,
      placeholder: '······', 'aria-label': 'The 6-digit code from the email' });
    const pw = password(true, 'New password');
    code.addEventListener('input', () => { code.value = code.value.replace(/\D/g, '').slice(0, 6); if (code.value.length === 6) pw.focus(); });
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Set password and sign in');
    const again = h('button', { class: 'link', type: 'button', disabled: true, onclick: async () => {
      again.disabled = true; msg.textContent = '';
      try { await api('POST', '/api/login/start', { email }); toast('New code sent'); setTimeout(() => { again.disabled = false; }, 30e3); }
      catch (err) { msg.textContent = err.message; again.disabled = false; }
    } }, 'Send a new code');
    setTimeout(() => { again.disabled = false; }, 30e3);
    body = [h('p', { class: 'hint' }, 'Check your email: we’ve sent a 6-digit code to ', h('strong', {}, email), '. Enter it, then choose a new password (at least 8 characters).'),
      form(button, async () => { await api('POST', '/api/login/verify', { email, code: code.value, password: pw.value }); await load(); }, code, pw),
      h('div', { class: 'form-links' }, again, go('Back to sign in', 'signin'))];
    first = code;
  }
  app.className = '';
  app.replaceChildren(h('section', { class: 'signin' }, brand, ...body));
  first.focus();
}

// Signed in: set a password (an account made before passwords) or change it. From the ••• menu.
function openPassword() {
  const had = state.hasPassword;
  const pw = h('input', { class: 'field', type: 'password', name: 'new-password', autocomplete: 'new-password', required: true, minlength: 8,
    placeholder: 'New password', 'aria-label': 'New password, at least 8 characters' });
  const msg = h('p', { class: 'form-msg', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save password');
  const d = upSheet('password-sheet', h('form', { class: 'password-form', onsubmit: async e => {
    e.preventDefault(); msg.textContent = ''; save.disabled = true;
    try {
      await api('POST', '/api/password', { password: pw.value });
      state.hasPassword = true;
      d.close(); toast('Password saved');
    } catch (err) { if (!err.quiet) msg.textContent = err.message; save.disabled = false; }
  } }, h('h2', {}, had ? 'Change password' : 'Set a password'),
    h('p', { class: 'hint' }, had ? 'Choose a new password for ' : 'Then you can sign in on any device with ', h('strong', {}, state.email),
      had ? '. Use at least 8 characters.' : ' and this password. Use at least 8 characters.'),
    h('input', { type: 'email', name: 'email', autocomplete: 'username', value: state.email, hidden: true, readonly: true }), pw, msg,
    h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', onclick: () => d.close() }, 'Cancel'), save)));
  pw.focus();
}

async function signOut() {
  try { await api('POST', '/api/logout'); } catch { /* signed out here regardless */ }
  showSignIn();
}

// ------------------------------------------------------------------ start, and keep up with the day
async function start() {
  try { await load(); }
  catch (e) {
    if (e.quiet) return;
    app.replaceChildren(h('section', { class: 'signin' }, h('div', { class: 'empty' }, h('h2', {}, 'Can’t open Doable'), h('p', {}, e.message),
      h('button', { class: 'btn primary', type: 'button', onclick: start }, 'Try again'))));
  }
}
// Coming back to the app, or a new day while it's open: fetch afresh (yesterday's leftover cards go back on the pile,
// and a new day opens on the first screen).
function refresh() { if ((view === 'home' || view === 'pick' || view === 'done') && !document.hidden && !document.querySelector('dialog[open]')) reload(); }
document.addEventListener('visibilitychange', refresh);
setInterval(() => { if (state.loadedOn !== dateKey()) refresh(); }, 60e3);
start();
