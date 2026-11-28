// Doable: one task per card. Each day Doable opens on the first screen: pick today's tasks from the To do pile, one card at
// a time (Today, or Not today: back to the pile, or held until a date, when it comes back to the pile). Then the Today
// screen: today's cards to tick off, the To do and Done piles, and a writing box. Done history shows what was completed,
// day by day, with a search.
'use strict';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const NAMES = { todo: 'To do', today: 'Today', done: 'Done' };
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;   // talking a card in, where the browser can
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const cards = new Map();                     // every card we know about, by id: all those not done yet, and the done ones loaded so far
const state = { email: null, doneCount: 0, doneToday: 0, returned: null, loadedOn: null, sortedOn: null, hasPassword: true };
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
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4.5 9.5 9 5"/><path d="M4.5 9.5h10a5 5 0 0 1 0 10H11"/></svg>',
  cards: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="17" width="20" height="20" rx="3" transform="rotate(-8 19 27)"/><rect x="17" y="19" width="20" height="20" rx="3" transform="rotate(6 27 29)"/><path d="M24 6v5M15 8.5l2.5 4M33 8.5l-2.5 4"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  notes: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9"/></svg>',
};
// the logo: a forest tick box, and "doable" (always lowercase)
const MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#0B3829" stroke="none"/>'
  + '<path d="M15 34l12 12.5L49.5 22" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const logo = tag => h(tag, { class: 'logo' }, h('span', { class: 'logo-mark', html: MARK }), h('span', { class: 'wordmark' }, 'doable'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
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
const onThe = key => near(key) ? dayWord(key) : `on ${dayName(key)}`;
// on a card: 'Tomorrow', or 'Thu 4 Dec'
const shortDay = key => near(key) || fromKey(key).toLocaleDateString(undefined,
  { weekday: 'short', day: 'numeric', month: 'short', year: thisYear(key) ? undefined : 'numeric' });
const onDay = (iso, lead) => `${lead} ${onThe(dateKey(new Date(iso)))}`;
const timeOf = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const longDate = () => new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });   // Friday 27 November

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
  if (data.returned) state.returned = { on: dateKey(), n: data.returned };
  state.sortedOn = data.sortedOn;
  state.hasPassword = data.hasPassword;
  route();
}

// Each day, Doable opens on the first screen (picking today's tasks) until you've picked a card for today, been through
// the pile or gone to Today; after that, on Today.
function route() {
  if (document.querySelector('dialog[open]')) return paint();          // don't pull the screen from under an open popup
  if (state.sortedOn !== dateKey()) { if (view !== 'pick') showPick(); }
  else if (view === 'pick' || view === 'done' || (view === 'home' && home)) paint();
  else showHome();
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
  toast(due && due > today ? `Saved for ${dayWord(due)}. It’ll be back in your To do pile that day.`
    : was === 'later' ? 'Back on your To do pile' : 'Date taken off');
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
  toast('Thrown away', { label: 'Undo', run: () => move(c, was.pile, { pos: was.pos }) });
}

// ------------------------------------------------------------------ every screen: the logo, and the ••• menu
function header() {
  return h('header', { class: 'bar' }, logo('div'), h('button', { class: 'menu-btn', type: 'button', 'aria-label': 'Menu', 'aria-haspopup': 'menu', html: ICON.dots, onclick: openMenu }));
}
// The ••• menu: the other screens, and your account
function openMenu(e) {
  const at = e.currentTarget.getBoundingClientRect();
  const item = (label, fn) => h('button', { class: 'menu-item', type: 'button', role: 'menuitem', onclick: () => { d.close(); fn(); } }, label);
  const d = modal('menu', h('p', { class: 'menu-who' }, state.email),
    view !== 'home' && item('Today', toToday),
    view !== 'done' && item('Done history', () => showDone()),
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

// ------------------------------------------------------------------ the first screen: pick today's tasks
// One card at a time from the top of the To do pile. Today adds it to today's cards; Not today offers Back to To do
// (the bottom of the pile), Pick a date (held until then) or Throw away. The end of the pile goes to Today, and so does
// Today in the ••• menu. An empty pile offers Add a card. Also opened from the To do pile on Today, to pick more.
let pickKeys = null;
function showPick() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  const firstToday = state.sortedOn !== dateKey();          // the day's first look at the pile: hello
  opened('pick');
  view = 'pick'; home = null; doneView = null;
  const seen = new Set();                                   // cards already decided this time round
  let picked = 0, decided = 0, busy = false, current = null;
  const sub = h('h2', { class: 'pick-title' }, 'Pick today’s tasks');
  const stage = h('div', { class: 'stage' });
  const controls = h('div', { class: 'sort-controls' });
  app.className = 'pick-view';
  app.replaceChildren(header(), h('section', { class: 'pick-screen' },
    h('h1', { class: 'hello' }, firstToday ? 'Hello, welcome to your day' : 'Pick today’s tasks'), h('p', { class: 'date-line' }, longDate()),
    firstToday && sub, stage, controls));
  pickKeys = e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); decide('today'); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); notNow(); }
  };
  show();

  function show() {
    if (view !== 'pick') return;
    const waiting = pile('todo').filter(c => !seen.has(c.id)), next = waiting[0];
    if (!next) {
      if (decided) return leave(true);                      // the whole pile's been through
      current = null; sub.hidden = true;
      stage.replaceChildren(h('div', { class: 'empty-pile', role: 'img', 'aria-label': 'Your pile is empty' }, h('span', { html: ICON.cards })));
      controls.replaceChildren(h('button', { class: 'btn primary add-card', type: 'button', onclick: () => openAdd(show) }, h('span', { html: ICON.plus }), 'Add a card'));
      return;
    }
    sub.hidden = false;
    if (current && current.c === next) return;
    const el = h('div', { class: 'card sort-card' }, h('p', {}, next.text), extras(next),
      h('span', { class: 'stamp yes', 'aria-hidden': 'true' }, 'Today'), h('span', { class: 'stamp no', 'aria-hidden': 'true' }, 'Not today'));
    // the cards underneath are the top card's size, fanned out behind it
    stage.replaceChildren(h('div', { class: 'pile-stack' },
      ...(waiting.length > 2 ? [h('div', { class: 'card under u2' })] : []), ...(waiting.length > 1 ? [h('div', { class: 'card under u1' })] : []), el));
    current = { c: next, el };
    drag(el);
    if (!calm.matches) el.animate([{ transform: 'translateY(10px) scale(.96)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
    if (!controls.querySelector('.actions')) controls.replaceChildren(h('div', { class: 'actions' },
      h('button', { class: 'btn secondary', type: 'button', onclick: notNow }, 'Not today'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => decide('today') }, 'Today')));
  }
  function notNow() { if (!busy && current) notToday((kind, date) => decide(kind, date)); }

  async function decide(kind, date) {
    if (busy || !current) return;
    busy = true;
    const { c, el } = current, dir = { today: 1, later: -1 }[kind] || 0;
    seen.add(c.id); decided++;
    if (!calm.matches) {
      await el.animate([{ transform: el.style.transform || 'none' },
        dir ? { transform: `translate(${dir * 110}vw, -30px) rotate(${dir * 16}deg)` }
          : { transform: kind === 'date' ? 'translateY(-50px) scale(.85)' : 'translateY(60px) scale(.85)', opacity: 0 }],
      { duration: 320, easing: 'ease-in', fill: 'forwards' }).finished;
    }
    if (kind === 'today') { move(c, 'today'); picked++; markSorted(); }  // today's tasks are chosen: from now on, open on Today
    else if (kind === 'later') move(c, 'todo', { to: 'bottom' });        // to the bottom of the pile, like a real card
    else if (kind === 'date') setDate(c, date);                          // held until then
    else throwAway(c);
    busy = false; current = null;
    show();
  }

  function leave(finished) {
    if (view !== 'pick') return;
    pickKeys = null;
    toToday();
    if (finished) toast(`That’s the whole pile. ${picked ? `${plural(picked, 'card')} for today.` : 'Nothing picked for today.'}`);
  }

  // swipe right for Today; left for Not today's choices
  function drag(el) {
    let x0 = null, dx = 0;
    el.addEventListener('pointerdown', e => { if (e.button || busy) return; x0 = e.clientX; dx = 0; el.setPointerCapture(e.pointerId); el.classList.add('dragging'); });
    el.addEventListener('pointermove', e => {
      if (x0 == null) return;
      dx = e.clientX - x0;
      el.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
      el.style.setProperty('--yes', Math.max(0, Math.min(1, dx / 110)));
      el.style.setProperty('--no', Math.max(0, Math.min(1, -dx / 110)));
    });
    const up = () => {
      if (x0 == null) return;
      x0 = null; el.classList.remove('dragging');
      if (dx > 90) return decide('today');
      el.animate([{ transform: el.style.transform || 'none' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
      el.style.transform = '';
      el.style.setProperty('--yes', 0); el.style.setProperty('--no', 0);
      if (dx < -90) notNow();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
}
document.addEventListener('keydown', e => {
  if (view === 'pick' && pickKeys && !document.querySelector('dialog[open]') && !e.target.closest('input, textarea')) pickKeys(e);
});

// Not today: back to the bottom of the To do pile, held until a date, or thrown away. then(kind, date) does it.
function notToday(then) {
  const when = h('input', { type: 'date', tabindex: '-1', 'aria-hidden': 'true' });
  when.addEventListener('change', () => { if (when.value) { d.close(); then('date', when.value); } });
  const option = (icon, label, fn) => h('button', { class: 'option', type: 'button', onclick: fn }, h('span', { html: ICON[icon] }), label);
  const d = upSheet('choice-sheet', h('h2', {}, 'Not today'),
    option('back', 'Back to To do', () => { d.close(); then('later'); }),
    h('span', { class: 'picker' }, option('cal', 'Pick a date', () => openPicker(when)), when),
    h('button', { class: 'btn quiet', type: 'button', onclick: () => { d.close(); then('bin'); } }, 'Throw away'));
}

// Add a card (when the pile is empty): the writing box in a sheet; each card goes on top of the pile.
function openAdd(added) {
  const write = composer(card => { added(card); toast('On your pile'); });
  upSheet('add-sheet', h('h2', {}, 'Add a card'), h('p', { class: 'hint' }, 'One task per card. Add as many as you like.'), write.el);
  write.field.focus();
}

// ------------------------------------------------------------------ Today: the date, the two piles, today's cards, the writing box
function showHome() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  const todoDeck = tile('todo'), doneDeck = tile('done');
  const dateLine = h('p', { class: 'date-line' });
  const list = h('section', { class: 'today', 'aria-labelledby': 'today-title' });
  const write = composer((card, from) => {                  // a new card flies onto the To do pile
    fly({ getBoundingClientRect: () => from }, home.todoDeck, h('div', { class: 'card ghost-new' }, card.text)).then(paint);
    toast('On your To do pile', { label: 'Do today', run: () => move(card, 'today') });
  });
  app.replaceChildren(header(), dateLine, h('nav', { class: 'tiles', 'aria-label': 'Piles' }, todoDeck.el, doneDeck.el),
    h('h1', { class: 'today-title', id: 'today-title' }, 'Today'), list, write.el);
  app.className = 'home';
  view = 'home'; doneView = null;
  home = { todoDeck, doneDeck, dateLine, list, write };
  paint();
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) write.field.focus();   // on a computer, just start typing
}

// The two piles: To do (tap to pick from it) and Done today (tap for Done history).
function tile(name) {
  const count = h('b');
  const el = h('button', { class: `tile tile-${name}`, type: 'button', onclick: name === 'done' ? () => showDone() : () => showPick() },
    h('span', { class: 'tile-icon', html: name === 'done' ? ICON.check : ICON.clipboard }), h('span', { class: 'tile-label' }, NAMES[name]), count);
  return { el, stack: count, set(n) {                       // stack: what a card flies to, and what bumps when it lands
    count.textContent = n;
    el.setAttribute('aria-label', name === 'done' ? `Done today: ${n}. Open Done history` : `To do: ${plural(n, 'card')}. Pick from it`);
  } };
}

function paint() {
  if (view === 'home' && home) {
    const todo = pile('todo'), today = pile('today').filter(c => !c.leaving);
    home.todoDeck.set(todo.length);
    home.doneDeck.set(state.doneToday);
    home.dateLine.textContent = longDate();
    home.list.replaceChildren(...(today.length ? today.map(todayCard) : [emptyToday(todo.length)]));
  }
  if (view === 'done' && doneView) doneView.refresh();
}

function todayCard(c) {
  const el = h('article', { class: 'card today-card', onclick: e => { if (!e.target.closest('.tick')) openCard(c); } });   // tap anywhere but the tick
  const tick = h('button', { class: 'tick', type: 'button', 'aria-label': `Done: ${c.text}`, onclick: () => finish(c, el, tick) }, h('span', { html: ICON.check }));
  el.append(h('button', { class: 'card-text', type: 'button' }, h('span', { class: 't' }, c.text), extras(c)), tick);
  return el;
}
const chip = c => c.due_on ? h('span', { class: 'chip' }, h('span', { html: ICON.cal }), shortDay(c.due_on)) : '';
const noteMark = c => c.notes ? h('span', { class: 'note-mark', title: 'Has details', 'aria-label': 'Has details', html: ICON.notes }) : '';
// what's on a card besides its name: its date, and a mark if it has details
const extras = c => (c.due_on || c.notes) ? h('span', { class: 'extras' }, chip(c), noteMark(c)) : '';

function emptyToday(todoCount) {
  const box = h('div', { class: 'empty' });
  const back = state.returned?.on === dateKey() ? state.returned.n : 0;
  const more = todoCount ? ' Tap To do to pick more.' : '';
  if (!todoCount && !state.doneCount)
    box.append(h('h2', {}, 'Start with a card'), h('p', {}, SR ? 'Add a task below, or tap the microphone and say it. One task per card.' : 'Add a task below. One task per card.'));
  else if (state.doneToday)
    box.append(h('h2', {}, 'All done for today'), h('p', {}, `You did ${state.doneToday} today.${more}`));
  else if (todoCount)
    box.append(h('h2', {}, 'Nothing for today yet'),
      h('p', {}, back ? `New day. ${back === 1 ? 'Yesterday’s card is' : `Yesterday’s ${back} cards are`} back on top of your pile.${more}` : 'Tap To do to pick what you can do today.'));
  else box.append(h('h2', {}, 'Your pile is empty'), h('p', {}, 'Add a card below whenever something comes up.'));
  return box;
}

// Tick a card off: it flies to the Done pile.
async function finish(c, el, tick) {
  if (c.leaving) return;
  c.leaving = true;
  tick.classList.add('on');
  const was = c.pos;
  if (!calm.matches) { await wait(260); await Promise.all([fly(el, home.doneDeck), collapse(el)]); }
  move(c, 'done');
  toast('Done', { label: 'Undo', run: () => move(c, 'today', { pos: was }) });
}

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
function composer(onAdded) {
  const field = h('textarea', { rows: 1, maxlength: 500, placeholder: 'Add a card', 'aria-label': 'Add a card', enterkeyhint: 'done', autocomplete: 'off' });
  const mic = SR && h('button', { class: 'mic', type: 'button', 'aria-label': 'Say a card', html: ICON.mic, onclick: listen });
  const send = h('button', { class: 'send', type: 'submit', 'aria-label': 'Add card', html: ICON.plus });
  const el = h('form', { class: `composer${SR ? '' : ' no-voice'}`, onsubmit: submit }, h('div', { class: 'field-wrap' }, field, mic, send));
  let rec = null;

  function sync() {
    el.classList.toggle('has-text', !!field.value.trim());
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 136)}px`;
  }
  field.addEventListener('input', sync);
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); el.requestSubmit(); } });

  async function submit(e) {
    e.preventDefault();
    const text = tidyText(field.value);
    if (!text) { field.focus(); return; }                    // + with nothing written: start writing
    const from = field.getBoundingClientRect();
    field.value = ''; sync();                                // ready for the next one straight away
    try {
      const { card } = await api('POST', '/api/cards', { text, date: dateKey() });
      cards.set(card.id, card);
      onAdded(card, from);
    } catch (err) {
      if (err.quiet) return;
      if (!field.value) { field.value = text; sync(); }
      toast(err.message);
    }
  }

  function listen() {
    if (rec) { rec.stop(); return; }
    try { rec = new SR(); } catch { toast('Voice isn’t available here. You can type instead.'); return; }
    rec.lang = navigator.language || 'en-GB';
    rec.interimResults = true;
    rec.continuous = false;
    const before = field.value.trim();
    rec.onresult = e => {
      const said = [...e.results].map(r => r[0].transcript).join(' ').trim();
      const text = [before, said].filter(Boolean).join(' ');
      field.value = text.charAt(0).toUpperCase() + text.slice(1);
      sync();
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('The microphone is blocked. You can type instead.');
      else if (e.error === 'no-speech') toast('Didn’t catch that. Try again?');
      else if (e.error !== 'aborted') toast('Voice isn’t working just now. You can type instead.');
    };
    rec.onend = () => { rec = null; el.classList.remove('listening'); field.placeholder = 'Add a card'; mic.setAttribute('aria-label', 'Say a card'); sync(); };
    el.classList.add('listening');
    field.placeholder = 'Listening…';
    mic.setAttribute('aria-label', 'Stop listening');
    try { rec.start(); } catch { rec.onend(); }
  }
  return { el, field };
}

// Open the browser's own date picker. A date means "not until then", so the earliest is tomorrow.
function openPicker(input) {
  input.min = dateKey(addDays(1));
  try { input.showPicker(); } catch { input.focus(); input.click(); }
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
  return d;
}
// a sheet that slides up from the bottom of the screen
const upSheet = (cls, ...content) => modal(`up-sheet ${cls}`, h('div', { class: 'grip', 'aria-hidden': 'true' }), ...content);
const closeButton = (label, fn) => h('button', { class: 'x', type: 'button', 'aria-label': label, html: ICON.close, onclick: fn });

// A card's sheet (tap a card in Today, or a search result): × and the date button at the top; the name and details, both
// editable (saved as you tap away); then Not today and Done.
function openCard(c) {
  const field = h('textarea', { class: 'sheet-name', rows: 1, maxlength: 500, 'aria-label': 'Name', enterkeyhint: 'done' });
  field.value = c.text;
  const grow = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px`; };
  field.addEventListener('input', grow);
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); field.blur(); } });
  field.addEventListener('blur', () => { if (!tidyText(field.value)) field.value = c.text; else if (rename(c, field.value)) toast('Saved'); grow(); });
  const notes = detailsField(c);
  const act = (label, cls, fn) => h('button', { class: `btn ${cls}`, type: 'button', onclick: () => { d.close(); fn(); } }, label);
  const actions = {
    today: [act('Not today', 'secondary', () => notToday((kind, date) => kind === 'later' ? (move(c, 'todo', { to: 'bottom' }), toast('Back on your To do pile'))
      : kind === 'date' ? setDate(c, date) : throwAway(c))), act('Done', 'go', () => doneLater(c))],
    todo: [act('Do today', 'primary', () => move(c, 'today'))],
    later: [act('Do today', 'primary', () => move(c, 'today'))],
    done: [act('Put back in To do', 'primary', () => { move(c, 'todo'); toast('Back on your To do pile'); })],
  }[c.pile];
  const d = upSheet('card-sheet',
    h('div', { class: 'sheet-top' }, closeButton('Close', () => d.close()), c.pile !== 'done' && dateButton(c, () => d.close())),
    h('div', { class: 'card name-box' }, field), h('div', { class: 'details-box' }, notes.el),
    h('div', { class: 'actions' }, actions));
  d.addEventListener('close', () => { rename(c, field.value); notes.save(); });
  requestAnimationFrame(() => { grow(); notes.grow(); });
}
// a card's details: editable, saved when you tap away
function detailsField(c) {
  const el = h('textarea', { class: 'sheet-details', rows: 4, maxlength: 5000, 'aria-label': 'Details', placeholder: 'Add details' });
  el.value = c.notes || '';
  const grow = () => { el.style.height = 'auto'; el.style.height = `${Math.max(el.scrollHeight, 96)}px`; };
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
  const input = h('input', { type: 'date', tabindex: '-1', 'aria-hidden': 'true' });
  input.value = c.due_on || '';
  input.addEventListener('change', () => { if (input.value && input.value !== c.due_on) { closeSheet(); setDate(c, input.value); } });
  const btn = h('button', { class: `date-btn${c.due_on ? ' set' : ''}`, type: 'button', onclick: () => openPicker(input),
    'aria-label': c.due_on ? `Date: ${dayName(c.due_on)}. Change it` : 'Hold until a date' },
    h('span', { html: ICON.cal }), c.due_on ? h('span', {}, shortDay(c.due_on)) : '');
  return h('span', { class: 'date-corner' }, c.due_on && h('button', { class: 'date-clear', type: 'button', 'aria-label': 'Take the date off', html: ICON.close,
    onclick: () => { closeSheet(); setDate(c, null); } }), h('span', { class: 'picker' }, btn, input));
}
function doneLater(c) {
  const was = c.pos;
  move(c, 'done');
  home?.doneDeck.stack.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 320 });
  toast('Done', { label: 'Undo', run: () => move(c, 'today', { pos: was }) });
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
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Search completed tasks', 'aria-label': 'Search completed tasks',
    enterkeyhint: 'search', autocomplete: 'off', spellcheck: 'false' });
  const clear = h('button', { class: 'clear', type: 'button', 'aria-label': 'Clear the search', html: ICON.close,
    onclick: () => { search.value = ''; search.dispatchEvent(new Event('input')); search.focus(); } });
  const wrap = h('div', { class: 'search-wrap' }, h('span', { class: 'glass', html: ICON.search }), search, clear);
  const body = h('div', { class: 'done-body' });
  view = 'done'; home = null;
  app.className = 'done-view';
  app.replaceChildren(header(), h('h1', { class: 'page-title' }, 'Done history'), wrap, body);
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

  function calendar() {
    const days = new Map();                                  // date → the cards completed that day
    for (const c of cards.values()) {
      if (c.pile !== 'done') continue;
      const k = dateKey(new Date(c.done_at));
      if (!days.has(k)) days.set(k, []); days.get(k).push(c);
    }
    const { start, end } = range(), cells = [];
    for (let day = start; day <= end; day = addDays(1, day)) {
      const k = dateKey(day), done = (days.get(k) || []).length;
      if (day.getMonth() !== month.getMonth()) { cells.push(h('span', { class: 'cell out', 'aria-hidden': 'true' })); continue; }
      cells.push(h('button', { class: `cell${k === today ? ' now' : ''}${k === selected ? ' sel' : ''}${done ? ' has-done' : ''}`,
        type: 'button', 'aria-pressed': String(k === selected), onclick: () => { selected = k; openId = null; render(); },
        'aria-label': [dayName(k), done && `${done} done`].filter(Boolean).join(', ') },
      h('span', { class: 'n' }, day.getDate()), h('i', { class: 'dot' })));
    }
    const step = n => showMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
    const list = (days.get(selected) || []).slice().sort((a, b) => a.done_at.localeCompare(b.done_at));
    return [
      h('div', { class: 'cal-nav' },
        h('button', { class: 'nav-btn', type: 'button', 'aria-label': 'Previous month', html: ICON.prev, onclick: () => step(-1) }),
        h('h2', { 'aria-live': 'polite' }, month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
        h('button', { class: 'nav-btn', type: 'button', 'aria-label': 'Next month', html: ICON.next, onclick: () => step(1) })),
      h('div', { class: 'cal-grid cal-head', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5, 6].map(i => h('span', {}, addDays(i, new Date(2024, 0, 1)).toLocaleDateString(undefined, { weekday: 'short' })))),
      h('div', { class: 'cal-grid' }, cells),
      h('h3', { class: 'day-head' }, dayName(selected), h('span', {}, list.length ? `${list.length} done` : '')),
      list.length ? h('div', { class: 'rows' }, list.map(c => doneCard(c, false)))
        : h('p', { class: 'note' }, selected === today ? 'Nothing done yet today.' : 'Nothing done this day.'),
    ];
  }

  function results() {
    if (foundFor !== query) return [h('p', { class: 'note' }, 'Looking…')];
    const list = found.map(id => cards.get(id)).filter(c => c && c.pile === 'done');
    if (!list.length) return [h('p', { class: 'note' }, `No completed tasks with “${query}”.`)];
    return [h('h3', { class: 'day-head' }, plural(list.length, 'completed task'), ''), h('div', { class: 'rows' }, list.map(c => doneCard(c, true)))];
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
      h('button', { class: 'btn primary put-back', type: 'button', onclick: () => { move(c, 'todo'); toast('Back on your To do pile'); } },
        h('span', { html: ICON.back }), 'Put back in To do'));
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
  view = 'signin'; home = null; doneView = null; cards.clear(); state.email = null; state.returned = null; state.sortedOn = null;
  const msg = h('p', { class: 'form-msg', role: 'alert' }, note);
  const brand = h('div', { class: 'brand' }, logo('h1'), h('p', {}, 'One task per card.'));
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
      h('div', { class: 'form-links' }, go('Forgot password?', 'forgot'), go('New here? Create an account', 'create'))];
    first = email ? pw : emailField;
  } else if (step === 'create') {
    const pw = password(true, 'Password (at least 8 characters)');
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Create account');
    body = [form(button, async () => { await api('POST', '/api/signup', { email: emailField.value, password: pw.value }); await load(); }, emailField, pw),
      h('div', { class: 'form-links' }, go('Already have an account? Sign in', 'signin'))];
    first = email ? pw : emailField;
  } else if (step === 'forgot') {
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Email me a code');
    body = [h('p', { class: 'hint' }, 'We’ll email you a code, so you can set a new password.'),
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
    body = [h('p', { class: 'hint' }, 'We’ve emailed a 6-digit code to ', h('strong', {}, email), '. Enter it, then choose a new password (at least 8 characters).'),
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
