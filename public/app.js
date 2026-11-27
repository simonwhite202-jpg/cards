// Cards: one task per card. Write cards onto the To do pile; each day, go through the pile and pick what you'll do today;
// tick them off onto the Done pile, which remembers what you did and when.
'use strict';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const NAMES = { todo: 'To do', today: 'Today', done: 'Done' };
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;   // talking a card in, where the browser can
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const cards = new Map();                     // every card we know about, by id: all of To do and Today, and the Done cards loaded so far
const state = { email: null, doneCount: 0, doneToday: 0, doneMore: true, returned: null, loadedOn: null };
let home = null;                             // the parts of the main screen that change
let sheet = null;                            // the pile that's open, if any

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
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const tidyText = t => t.replace(/\s+/g, ' ').trim();

const pad = n => String(n).padStart(2, '0');
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
function dayName(key) {
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (key === dateKey()) return 'Today';
  if (key === dateKey(y)) return 'Yesterday';
  const [Y, M, D] = key.split('-').map(Number);
  return new Date(Y, M - 1, D).toLocaleDateString(undefined,
    { weekday: 'long', day: 'numeric', month: 'long', year: Y === new Date().getFullYear() ? undefined : 'numeric' });
}
const onDay = (iso, lead) => { const n = dayName(dateKey(new Date(iso))); return `${lead} ${/^(To|Yes)/.test(n) ? n.toLowerCase() : n}`; };
const timeOf = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function pile(name) {
  const list = [...cards.values()].filter(c => c.pile === name);
  return name === 'done' ? list.sort((a, b) => b.done_at.localeCompare(a.done_at)) : list.sort((a, b) => a.pos - b.pos);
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
  try { r = await fetch(url, opts); } catch { throw new Error('Can’t reach Cards just now. Check your connection.'); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/api/login')) { showSignIn(); throw Object.assign(new Error('Signed out'), { quiet: true }); }
  if (!r.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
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
  if (!home) showHome(); else paint();
}
const reload = () => load().catch(e => { if (!e.quiet) toast(e.message); });
const failed = e => { if (!e.quiet) toast(e.message); reload(); };

// Move a card to another pile. Shown at once; the server catches up.
function move(c, to, opts = {}) {
  const from = c.pile, midnight = startOfToday();
  const wasDoneToday = from === 'done' && c.done_at >= midnight;
  if (to === 'todo') Object.assign(c, { pos: opts.pos ?? edge('todo', opts.to === 'bottom' ? 1 : -1), today_on: null, done_at: null });
  if (to === 'today') Object.assign(c, { pos: opts.pos ?? edge('today', 1), today_on: dateKey(), done_at: null });
  if (to === 'done') c.done_at ||= new Date().toISOString();
  if (from !== 'done' && to === 'done') { state.doneCount++; if (c.done_at >= midnight) state.doneToday++; }
  if (from === 'done' && to !== 'done') { state.doneCount--; if (wasDoneToday) state.doneToday--; }
  c.pile = to; c.leaving = false;
  const seq = c.seq = (c.seq || 0) + 1;
  paint();
  api('PATCH', `/api/cards/${c.id}`, { pile: to, date: dateKey(), ...opts }).then(({ card }) => {
    if (seq !== c.seq) return;                              // moved again since; that request will settle it
    const shift = card.pos !== c.pos || card.pile !== c.pile;
    Object.assign(c, card);
    if (shift) paint();
  }).catch(failed);
}

function rename(c, text) {
  text = tidyText(text);
  if (!text || text === c.text) return;
  c.text = text; paint();
  api('PATCH', `/api/cards/${c.id}`, { text }).catch(failed);
}

function throwAway(c) {
  const was = { pile: c.pile, pos: c.pos };
  move(c, 'bin');
  toast('Thrown away', { label: 'Undo', run: () => move(c, was.pile, { pos: was.pos }) });
}

// ------------------------------------------------------------------ the main screen
function showHome() {
  const todoDeck = deck('todo'), doneDeck = deck('done');
  const dateLine = h('p', { class: 'date' });
  const list = h('section', { class: 'today', 'aria-label': 'Today’s cards' });
  const account = h('footer', { class: 'account' }, h('span', {}, state.email), ' · ', h('button', { class: 'link', type: 'button', onclick: signOut }, 'Sign out'));
  const write = composer();
  // the account line sits just below the fold, under the writing field: there if you scroll for it, out of the way otherwise
  app.replaceChildren(h('header', { class: 'top' }, todoDeck.el, h('div', { class: 'day' }, h('h1', {}, 'Today'), dateLine), doneDeck.el), list, write.el, account);
  app.className = 'home';
  home = { todoDeck, doneDeck, dateLine, list, write };
  paint();
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) write.field.focus();   // on a computer, just start typing
}

function deck(name) {
  const count = h('b');
  const stack = h('span', { class: 'stack' }, h('i'), h('i'), h('i'), count);
  const el = h('button', { class: `deck deck-${name}`, type: 'button', onclick: () => openPile(name) }, stack, h('span', {}, NAMES[name]));
  return { el, stack, set(n) {
    count.textContent = n; stack.dataset.n = Math.min(n, 3);
    el.setAttribute('aria-label', `${NAMES[name]} pile, ${plural(n, 'card')}`);
  } };
}

function paint() {
  if (home) {
    const todo = pile('todo'), today = pile('today').filter(c => !c.leaving);
    home.todoDeck.set(todo.length);
    home.doneDeck.set(state.doneCount);
    home.dateLine.textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    home.list.replaceChildren(...(today.length ? today.map(todayCard) : [emptyToday(todo.length)]));
  }
  if (sheet) sheet.refresh();
}

function todayCard(c) {
  const el = h('article', { class: 'card today-card' });
  const tick = h('button', { class: 'tick', type: 'button', 'aria-label': `Done: ${c.text}`, onclick: () => finish(c, el, tick) }, h('span', { html: ICON.check }));
  el.append(tick, h('button', { class: 'card-text', type: 'button', onclick: () => openCard(c) }, c.text));
  return el;
}

function emptyToday(todoCount) {
  const box = h('div', { class: 'empty' });
  const back = state.returned?.on === dateKey() ? state.returned.n : 0;
  const pick = label => h('button', { class: 'btn primary', type: 'button', onclick: openSort }, label);
  if (!todoCount && !state.doneCount)
    box.append(h('h2', {}, 'Start with a card'), h('p', {}, SR ? 'Write a task below, or tap the microphone and say it. One task per card.' : 'Write a task below. One task per card.'));
  else if (state.doneToday)
    box.append(h('h2', {}, 'All done for today'), h('p', {}, `You did ${state.doneToday} today.`),
      todoCount ? h('button', { class: 'btn quiet', type: 'button', onclick: openSort }, 'Pick more') : '');
  else if (todoCount)
    box.append(h('h2', {}, 'Nothing for today yet'),
      h('p', {}, back ? `New day. ${back === 1 ? 'Yesterday’s card is' : `Yesterday’s ${back} cards are`} back on top of your pile.` : 'Go through your pile and pick what you can do today.'),
      pick('Pick today’s cards'));
  else box.append(h('h2', {}, 'Your pile is empty'), h('p', {}, 'Write a card below whenever something comes up.'));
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
  if (calm.matches || from.isConnected === false) return Promise.resolve();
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
    toDeck.stack.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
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
function composer() {
  const field = h('textarea', { rows: 1, maxlength: 500, placeholder: 'Write a card…', 'aria-label': 'Write a card', enterkeyhint: 'done', autocomplete: 'off' });
  const mic = SR && h('button', { class: 'round mic', type: 'button', 'aria-label': 'Say a card', html: ICON.mic, onclick: listen });
  const send = h('button', { class: 'round send', type: 'submit', 'aria-label': 'Add card', html: ICON.up });
  const el = h('form', { class: `composer${SR ? '' : ' no-voice'}`, onsubmit: submit }, field, mic, send);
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
    if (!text) return;
    const from = field.getBoundingClientRect();
    field.value = ''; sync();                                // ready for the next one straight away
    try {
      const { card } = await api('POST', '/api/cards', { text });
      cards.set(card.id, card);
      const ghost = h('div', { class: 'card ghost-new' }, text);
      fly({ getBoundingClientRect: () => from }, home.todoDeck, ghost).then(paint);   // the count goes up as it lands
      toast('On your To do pile', { label: 'Do today', run: () => move(card, 'today') });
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
    rec.onend = () => { rec = null; el.classList.remove('listening'); field.placeholder = 'Write a card…'; mic.setAttribute('aria-label', 'Say a card'); sync(); };
    el.classList.add('listening');
    field.placeholder = 'Listening…';
    mic.setAttribute('aria-label', 'Stop listening');
    try { rec.start(); } catch { rec.onend(); }
  }
  return { el, field };
}

// ------------------------------------------------------------------ dialogs
function modal(cls, ...content) {
  const d = h('dialog', { class: cls }, ...content);
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => {
    if (d.contains(toastEl)) { document.body.append(toastEl); if (toastEl.classList.contains('show')) toastEl.showPopover(); }
    d.remove();
  });
  document.body.append(d);
  d.showModal();
  return d;
}
const closeButton = (label, fn) => h('button', { class: 'x', type: 'button', 'aria-label': label, html: ICON.close, onclick: fn });

// A pile, spread out on the desk
function openPile(name) {
  const count = h('span', { class: 'count' });
  const body = h('div', { class: 'sheet-body' });
  const d = modal('sheet', h('header', { class: 'sheet-head' }, h('h2', {}, NAMES[name], count), closeButton('Close', () => d.close())), body);
  d.addEventListener('close', () => { sheet = null; });
  sheet = { refresh: name === 'todo' ? todo : done };
  sheet.refresh();
  if (name === 'done') loadDone();

  function todo() {
    const list = pile('todo');
    count.textContent = list.length || '';
    body.replaceChildren(...(list.length
      ? [h('button', { class: 'btn primary', type: 'button', onclick: () => { d.close(); openSort(); } }, 'Pick today’s cards'),
         h('div', { class: 'grid' }, list.map(c => h('button', { class: 'card mini', type: 'button', onclick: () => openCard(c) }, h('span', {}, c.text))))]
      : [h('div', { class: 'empty' }, h('h2', {}, 'Your pile is empty'), h('p', {}, 'Cards you write go here, newest on top.'))]));
  }
  function done() {
    const list = pile('done');
    count.textContent = state.doneCount || '';
    if (!list.length) {
      body.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, 'Nothing done yet'), h('p', {}, 'Cards you tick off land here, with the time you did them.')));
      return;
    }
    const days = new Map();
    for (const c of list) { const k = dateKey(new Date(c.done_at)); if (!days.has(k)) days.set(k, []); days.get(k).push(c); }
    body.replaceChildren(...[...days].flatMap(([k, cs]) => [
      h('h3', { class: 'day-head' }, dayName(k), h('span', {}, cs.length)),
      h('div', { class: 'done-list' }, cs.map(c => h('button', { class: 'card done-card', type: 'button', onclick: () => openCard(c) },
        h('span', { class: 'check', html: ICON.check }), h('span', { class: 't' }, c.text), h('time', { datetime: c.done_at }, timeOf(c.done_at))))),
    ]), state.doneMore && list.length < state.doneCount ? h('button', { class: 'btn secondary more', type: 'button', onclick: e => loadDone(e.currentTarget) }, 'Show earlier') : '');
  }
}

async function loadDone(button) {
  const oldest = button && pile('done').at(-1);
  if (button) button.disabled = true;
  try {
    const data = await api('GET', `/api/done${oldest ? `?before=${encodeURIComponent(oldest.done_at)}` : ''}`);
    for (const c of data.cards) { const known = cards.get(c.id); if (!known || known.pile === 'done') cards.set(c.id, Object.assign(known || {}, c)); }
    if (button || !data.more) state.doneMore = data.more;
    paint();
  } catch (e) { if (!e.quiet) toast(e.message); if (button) button.disabled = false; }
}

// One card, picked up: change its words, or move it
function openCard(c) {
  const field = h('textarea', { class: 'card-edit', rows: 1, maxlength: 500, 'aria-label': 'Card', enterkeyhint: 'done' });
  field.value = c.text;
  const grow = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px`; };
  field.addEventListener('input', grow);
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); field.blur(); } });
  const meta = c.pile === 'done' ? `${onDay(c.done_at, 'Done')} at ${timeOf(c.done_at)}` : onDay(c.created_at, 'Written');
  const act = (label, cls, fn, first) => h('button', { class: `btn ${cls}`, type: 'button', autofocus: first, onclick: () => { d.close(); fn(); } }, label);
  const actions = {
    todo: [act('Do today', 'primary', () => move(c, 'today'), true)],
    today: [act('Back to pile', 'secondary', () => move(c, 'todo')), act('Done', 'go', () => doneLater(c), true)],
    done: [act('Put back on the pile', 'secondary', () => move(c, 'todo'), true)],
  }[c.pile];
  const d = modal('detail', h('div', { class: 'detail-inner' },
    h('div', { class: 'card big' }, field, h('p', { class: 'meta' }, meta)),
    h('div', { class: 'actions' }, actions),
    h('button', { class: 'btn quiet', type: 'button', onclick: () => { d.close(); throwAway(c); } }, 'Throw away')));
  d.addEventListener('close', () => rename(c, field.value));
  requestAnimationFrame(grow);
}
function doneLater(c) {
  const was = c.pos;
  move(c, 'done');
  home.doneDeck.stack.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: 320 });
  toast('Done', { label: 'Undo', run: () => move(c, 'today', { pos: was }) });
}

// Going through the pile, one card at a time: today, or not today?
function openSort() {
  const queue = pile('todo').map(c => c.id);
  let i = 0, picked = 0, current = null, busy = false;
  const progress = h('p', { class: 'progress' });
  const stage = h('div', { class: 'stage' });
  const controls = h('div', { class: 'sort-controls' },
    h('div', { class: 'actions' },
      h('button', { class: 'btn secondary', type: 'button', onclick: () => decide('later') }, 'Not today'),
      h('button', { class: 'btn primary', type: 'button', autofocus: true, onclick: () => decide('today') }, 'Today')),
    h('button', { class: 'btn quiet', type: 'button', onclick: () => decide('bin') }, 'Throw away'));
  const d = modal('sort', h('header', { class: 'sort-head' }, progress, closeButton('Stop', () => d.close())), stage, controls);
  d.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); decide('today'); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); decide('later'); }
  });
  show();

  function show() {
    while (i < queue.length && cards.get(queue[i])?.pile !== 'todo') i++;
    if (i >= queue.length) return end();
    const c = cards.get(queue[i]), left = queue.length - i - 1;
    progress.textContent = `${i + 1} of ${queue.length}`;
    const el = h('div', { class: 'card big sort-card' }, h('p', {}, c.text),
      h('span', { class: 'stamp yes', 'aria-hidden': 'true' }, 'Today'), h('span', { class: 'stamp no', 'aria-hidden': 'true' }, 'Not today'));
    stage.replaceChildren(...(left > 1 ? [h('div', { class: 'card under u2' })] : []), ...(left > 0 ? [h('div', { class: 'card under u1' })] : []), el);
    current = { c, el };
    drag(el);
    if (!calm.matches) el.animate([{ transform: 'translateY(10px) scale(.96)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
  }

  async function decide(kind) {
    if (busy || !current) return;
    busy = true;
    const { c, el } = current, dir = { today: 1, later: -1, bin: 0 }[kind];
    if (!calm.matches) {
      await el.animate([{ transform: el.style.transform || 'none' },
        dir ? { transform: `translate(${dir * 110}vw, -30px) rotate(${dir * 16}deg)` } : { transform: 'translateY(60px) scale(.85)', opacity: 0 }],
      { duration: 320, easing: 'ease-in', fill: 'forwards' }).finished;
    }
    if (kind === 'today') { move(c, 'today'); picked++; }
    else if (kind === 'later') move(c, 'todo', { to: 'bottom' });        // to the bottom of the pile, like a real card
    else throwAway(c);
    i++; busy = false;
    show();
  }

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
      if (Math.abs(dx) > 90) return decide(dx > 0 ? 'today' : 'later');
      el.animate([{ transform: el.style.transform || 'none' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
      el.style.transform = '';
      el.style.setProperty('--yes', 0); el.style.setProperty('--no', 0);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  function end() {
    current = null;
    progress.textContent = '';
    stage.replaceChildren(h('div', { class: 'sort-end' }, h('h2', {}, 'That’s the whole pile'),
      h('p', {}, picked ? `${plural(picked, 'card')} for today.` : 'Nothing picked for today. That’s fine too.')));
    const close = h('button', { class: 'btn primary', type: 'button', onclick: () => d.close() }, picked ? 'See today' : 'Close');
    controls.replaceChildren(close);
    close.focus();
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
    action && h('button', { type: 'button', onclick: () => { hideToast(); action.run(); } }, action.label));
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

// ------------------------------------------------------------------ signing in (and up: a new email simply starts a new account)
function showSignIn(step = 'email', email = '') {
  document.querySelectorAll('dialog').forEach(d => d.close());
  home = null; sheet = null; cards.clear(); state.email = null; state.returned = null; state.doneMore = true;
  const msg = h('p', { class: 'form-msg', role: 'alert' });
  const brand = h('div', { class: 'brand' }, h('span', { class: 'stack logo', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('h1', {}, 'Cards'), h('p', {}, 'One task per card.'));
  let form, input;
  if (step === 'email') {
    input = h('input', { class: 'field', type: 'email', name: 'email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'off', spellcheck: 'false',
      required: true, placeholder: 'Your email address', 'aria-label': 'Your email address' });
    input.value = email;
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Send me a code');
    form = h('form', { class: 'signin-form', onsubmit: async e => {
      e.preventDefault(); msg.textContent = ''; btn.disabled = true;
      try { await api('POST', '/api/login/start', { email: input.value }); showSignIn('code', input.value.trim().toLowerCase()); }
      catch (err) { msg.textContent = err.message; btn.disabled = false; }
    } }, input, btn, h('p', { class: 'hint' }, 'No password. We’ll email you a code, whether you’re new or coming back.'), msg);
  } else {
    input = h('input', { class: 'field code', name: 'code', autocomplete: 'one-time-code', inputmode: 'numeric', maxlength: 6, required: true,
      placeholder: '······', 'aria-label': 'The 6-digit code from the email' });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in');
    const again = h('button', { class: 'link', type: 'button', disabled: true, onclick: async () => {
      again.disabled = true; msg.textContent = '';
      try { await api('POST', '/api/login/start', { email }); toast('New code sent'); setTimeout(() => { again.disabled = false; }, 30e3); }
      catch (err) { msg.textContent = err.message; again.disabled = false; }
    } }, 'Send a new code');
    setTimeout(() => { again.disabled = false; }, 30e3);
    const verify = async () => {
      msg.textContent = ''; btn.disabled = true;
      try { await api('POST', '/api/login/verify', { email, code: input.value }); await load(); }
      catch (err) { msg.textContent = err.message; btn.disabled = false; input.select(); }
    };
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) verify(); });
    form = h('form', { class: 'signin-form', onsubmit: e => { e.preventDefault(); verify(); } },
      h('p', { class: 'hint' }, 'We’ve emailed a 6-digit code to ', h('strong', {}, email), '.'),
      input, btn, msg,
      h('div', { class: 'form-links' }, h('button', { class: 'link', type: 'button', onclick: () => showSignIn('email', email) }, 'Use a different email'), again));
  }
  app.className = '';
  app.replaceChildren(h('section', { class: 'signin' }, brand, form));
  input.focus();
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
    app.replaceChildren(h('section', { class: 'signin' }, h('div', { class: 'empty' }, h('h2', {}, 'Can’t open Cards'), h('p', {}, e.message),
      h('button', { class: 'btn primary', type: 'button', onclick: start }, 'Try again'))));
  }
}
// Coming back to the app, or a new day while it's open: fetch afresh (so yesterday's leftover cards go back on the pile).
function refresh() { if (home && !document.hidden && !document.querySelector('dialog[open]')) reload(); }
document.addEventListener('visibilitychange', refresh);
setInterval(() => { if (state.loadedOn !== dateKey()) refresh(); }, 60e3);
start();
