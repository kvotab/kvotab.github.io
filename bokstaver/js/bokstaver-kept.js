/* ==========================================================================
   BOKSTÄVER: WHAT IS KEPT, AS THE PAGE SEES IT

   bokstaver-store.js knows what is kept, bokstaver-safe.js has the copies of
   it, bokstaver-offline.js the copy of the page itself. Here is when they are
   made, and all that is said and pressed about them:

     write      puts the store down, and sees to it that somebody hears of it
                when the browser will not have it
     notice     a line over the page that stays until it is put right: what is
                done is not kept, what was kept cannot be read, the site has a
                newer version of the page
     days       Tidigare dagar: the copies, and how one of them is got back
     toFile, fromFile, remove
     paper      the blank paper of the exercise with that name, on this device:
                one for each of those who write here

   Whatever takes something away, or puts something else in its place, makes a
   copy first, and has a button that undoes it.
   ========================================================================== */
(function (root) {
  'use strict';

  const S = root.BK_STORE, SAFE = root.BK_SAFE, OFFLINE = root.BK_OFFLINE, SAY = root.BK_SAY;
  const { $, h, button, ask, open, shut, toast, keepFile, dateText, farText, listed } = root.BK_DOM;
  const LAST = 'bokstaver.file', PAPER = 'bokstaver.paper', HOUR = 3600e3;
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, drop = k => { try { const had = localStorage.getItem(k) !== null; localStorage.removeItem(k); return had; } catch (e) { return false; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };

  let app = null;     // the page: bokstaver.js

  // ── A line that stays ────────────────────────────────────────────────────

  const told = new Map(), ORDER = ['kept', 'damaged', 'newer'];
  /** Something to say, { head, text, acts, shut }, or nothing any more. Of several the gravest is shown. */
  function notice(about, o) {
    if (o) told.set(about, o); else if (!told.delete(about)) return;
    const k = ORDER.find(q => told.has(q)), box = $('notice'), q = told.get(k);
    box.hidden = !q;
    box.replaceChildren(...(q ? [
      h('p', {}, h('b', { text: q.head }), q.text ? ` ${q.text}` : ''),
      h('div', { class: 'bk-notice-acts' }, q.acts.map(b => button({ small: true, ...b })), q.shut ? button({ label: 'Stäng', small: true, cls: 'bk-btn-quiet', act: () => notice(k, null) }) : null),
    ] : []));
  }

  // ── Put down ─────────────────────────────────────────────────────────────

  const storage = { getItem: k => localStorage.getItem(k), setItem: (k, text) => localStorage.setItem(k, text) }; // a browser may refuse to be asked
  /** The text that was put down, or false. What can be done without gives its room to what cannot. */
  function write(all) {
    let text = S.save(storage, all);
    if (text === false && [SAFE.dropAside(), ...papers().map(drop)].some(Boolean)) text = S.save(storage, all);
    if (text !== false) { notice('kept', null); copySoon(); } else if (!told.has('kept')) {
      const full = put(PAPER, '');
      notice('kept', {
        head: 'Det som görs nu sparas inte.',
        text: full ? 'Webbläsaren har inte plats för mer. Spara till fil innan sidan stängs.' : 'Webbläsaren sparar inget här, kanske för att fönstret är privat. Spara till fil innan sidan stängs, om du vill ha kvar det.',
        acts: [{ icon: 'file', label: 'Spara till fil', act: toFile }],
      });
    }
    return text;
  }

  // ── Copies ───────────────────────────────────────────────────────────────

  let soon = 0, some = false, can = true;   // there are copies; this browser can have them
  /** The day's copy, as soon as nobody writes. */
  function copySoon() { clearTimeout(soon); soon = setTimeout(() => (app.stage() ? copySoon() : copy()), 3000); }
  async function copy() {
    clearTimeout(soon); soon = 0;
    try { if (await SAFE.put(app.latest())) some = true; } catch (e) { ignoreFailure('bokstaver: the copy of the day', e); }
  }
  /*
    How it stands before something is taken away or put in its place, and
    whether to go on. Where something would be lost without a copy, `go` is
    what the button says that goes on all the same; of a browser that never
    has any it has been said already.
  */
  async function before(go) {
    try { if (await SAFE.put(app.latest(), 'before')) some = true; return true; } catch (e) { ignoreFailure('bokstaver: a copy before a change', e); }
    return !go || !can || ask({ title: 'Det blev ingen kopia', text: 'Det gick inte att lägga undan hur det är nu. Du kan ångra direkt efteråt, men inte senare.', yes: go, no: 'Avbryt' });
  }

  const dayName = day => { const ago = S.dayOf() - day; return ago === 0 ? 'I dag' : ago === 1 ? 'I går' : SAY.cap(dateText(day, true)); };
  const clock = at => new Date(at).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });

  async function days() {
    const body = $('days-body'), foot = kids => h('div', { class: 'bk-dialog-foot' }, kids);
    let list = null, waited = false, later = false;
    // Mostly they are there at once. If they are not, the box is, so that nobody presses in vain.
    const slow = setTimeout(() => { waited = true; body.replaceChildren(h('p', { class: 'bk-dim', text: 'Ett ögonblick …' })); open('days'); }, 300);
    try { list = await SAFE.list(); } catch (e) { later = !!e.later; ignoreFailure('bokstaver: the copies', e); }
    clearTimeout(slow);
    if (waited && !$('days').open) return; // shut again meanwhile
    if (!list) {
      body.replaceChildren(h('p', { text: some || later ? 'Kopiorna går inte att läsa just nu. Ladda om sidan och försök igen.' : 'Den här webbläsaren kan inte lägga undan några kopior. Spara till fil då och då i stället.' }), foot(button({ icon: 'file', label: 'Spara till fil', disabled: !app.all().writers.length, act: toFile })));
      open('days');
      return;
    }
    const of = c => c.who.map(w => `${w.who}: ${farText(w.learned, w.days)}`).join('. ');
    body.replaceChildren(...[
      h('p', { text: list.length ? 'En kopia läggs undan varje dag som någon skriver, och innan något tas bort. Har något försvunnit kan du hämta tillbaka hur det var.' : 'Inga än. En kopia läggs undan varje dag som någon skriver.' }),
      list.length ? h('ul', { class: 'bk-copies' }, list.map(c => {
        const name = c.why === 'day' ? dayName(c.day) : `${dayName(c.day)} ${clock(c.at)}, före en ändring`;
        return h('li', {}, h('span', {}, h('b', { text: name }), h('small', { text: of(c) })), button({ icon: 'undo', label: 'Hämta tillbaka', small: true, aria: `Hämta tillbaka: ${name}`, act: () => restore(c, name) }));
      })) : null,
      list.length ? foot(button({ icon: 'trash', label: 'Ta bort alla kopior', cls: 'bk-btn-quiet', act: clear })) : null,
    ].filter(Boolean));
    open('days');
  }
  async function clear() {
    if (!await ask({ title: 'Ta bort alla kopior?', text: 'Det som är gjort finns kvar, men det går inte längre att gå tillbaka till hur det var tidigare.', yes: 'Ta bort kopiorna', no: 'Behåll' })) return;
    const due = soon;
    clearTimeout(soon); soon = 0; // the one that was to be made in a moment as well: the next is made when somebody has written more
    try { await SAFE.clear(); some = false; toast('Kopiorna är borttagna.'); } catch (e) { if (due) copySoon(); reportFailure('bokstaver: taking the copies away', e); toast('Kopiorna gick inte att ta bort. Försök igen.'); }
    days();
  }

  const shutAll = () => { for (const d of document.querySelectorAll('.bk-dialog[open]')) shut(d); };
  /** Something else in the place of what is here, with a button that puts it back. In a family nothing is put in the place of anything: the others have it too. */
  function instead(next, text) {
    const was = S.read(JSON.stringify(app.latest())), me = app.me() && app.me().id;
    app.replace(next);
    shutAll(); app.home('today');
    toast(text, app.shared() ? {} : { label: 'Ångra', act: () => { app.replace(was, me); app.home('today'); toast('Ångrat.'); } });
  }
  let fetching = false;
  /** Once, though it is pressed twice: the second time what is undone would be the first, and no more. */
  async function restore(c, name) {
    if (fetching) return;
    fetching = true;
    try {
      const copy2 = await SAFE.get(c.key);
      // Another window has taken it away, or made newer ones that took its place, since the list was drawn.
      if (!copy2) { toast('Den kopian finns inte kvar.'); days(); return; }
      if (!await before(app.shared() ? '' : 'Hämta ändå')) return;
      notice('damaged', null);
      instead(app.shared() ? S.merge(app.latest(), copy2) : { ...copy2, mark: undefined }, app.shared() ? 'Det som fanns i kopian är tillbaka.' : `Allt är som det var: ${name.charAt(0).toLowerCase()}${name.slice(1)}.`);
    } catch (e) { reportFailure('bokstaver: reading a copy', e); toast('Kopian gick inte att läsa.'); } finally { fetching = false; }
  }

  /** What was kept cannot be read: it is put aside, and the page begins anew. */
  function damaged(text) {
    SAFE.putAside(text);
    reportFailure('bokstaver: reading what is kept', new Error(`not a store: ${text.length} characters`));
    notice('damaged', { head: 'Det som var sparat gick inte att läsa.', text: 'Finns det en kopia från en tidigare dag kan du hämta tillbaka den. Har du en sparad fil går den att läsa in.', acts: [{ icon: 'days', label: 'Tidigare dagar', act: days }, { icon: 'fetch', label: 'Läs in fil', act: pick }], shut: true });
  }

  // ── Files ────────────────────────────────────────────────────────────────

  const pick = () => $('file').click();
  async function toFile() {
    if (!await keepFile(new Blob([S.toFile(app.latest())], { type: 'application/json' }), `bokstaver-${S.dateOf(S.dayOf())}.json`)) return;
    put(LAST, String(S.dayOf()));
    toast('Filen är sparad.');
    app.settled();
  }
  /** The day when somebody last saved to a file on this device, or null. */
  const lastFile = () => { const d = Number(get(LAST)); return Number.isInteger(d) && d > 0 && d <= S.dayOf() ? d : null; };

  async function fromFile(input) {
    const f = input.files[0];
    input.value = '';
    if (!f) return;
    let r;
    try { r = f.size < 3e7 ? S.fromFile(await f.text()) : { error: 'Filen är för stor för att komma från den här sidan.' }; } catch (e) { ignoreFailure('bokstaver: reading a file', e); r = { error: 'Filen gick inte att öppna. Ligger den i molnet kan den behöva hämtas hem först.' }; }
    if (r.error) { toast(r.error); return; }
    await before();
    notice('damaged', null);
    const next = S.merge(app.latest(), r.all), here = w => next.writers.find(q => q.id === w.id) || next.writers.find(q => S.sameName(q.who, w.who));
    const of = r.all.writers, called = list => listed(list.map(w => w.who)), out = of.filter(w => !here(w));
    // Nobody has been chosen here: it is the one whose file it is.
    if (app.me()) next.now = app.me().id; else next.now = of.length === 1 && !out.length ? here(of[0]).id : null;
    instead(next, [of.length > out.length ? `Inläst: ${called(of.filter(here))}.` : '', out.length ? `${called(out)} fick inte plats: det finns plats för ${S.ROOM.writers} som skriver.` : ''].join(' ').trim());
  }

  // ── Somebody goes ────────────────────────────────────────────────────────

  async function remove() {
    const { id, who } = app.me(), also = app.family() ? app.family().also('bokstaver') : '', back = can ? 'Ångrar du dig finns en kopia under Tidigare dagar.' : 'Du kan ångra det direkt efteråt, men inte senare.';
    if (!await ask({ title: `Ta bort ${who}?`, text: `Alla bokstäver, dagar och bläck försvinner.${also || ` ${back}`}`, yes: `Ta bort ${who}`, no: 'Behåll' }) || !await before(also ? '' : 'Ta bort ändå')) return;
    const was = S.read(JSON.stringify(app.latest())), gone = was.writers.filter(w => w.id === id), page = paper(id).text();
    app.replace({ ...app.latest(), writers: app.latest().writers.filter(w => w.id !== id) });
    paper(id).drop();
    shutAll(); app.home('today');
    toast(`${who} är borttagen.`, { label: 'Ångra', act: () => { app.replace(S.merge(app.latest(), { ...S.fresh(), writers: gone }), id); if (page) put(paperOf(id), page); app.home('today'); toast(`${who} är tillbaka.`); } });
  }

  // ── The blank paper ──────────────────────────────────────────────────────

  /*
    Everybody who writes here has one: { who, ink, by }, the strokes and the ink
    each was written with, under a name of its own. There was a time when the
    device had a single one, under PAPER alone. That one is its writer's until
    they have written on it again.
  */
  const paperOf = id => `${PAPER}.${id}`;
  /** The names of all there are. */
  const papers = () => { try { return Object.keys(localStorage).filter(k => k === PAPER || k.startsWith(paperOf(''))); } catch (e) { return []; } };
  /** What was last written on it by somebody: get() gives strokes for the pad, and set() puts them down. */
  function paper(id) {
    const old = () => { try { const text = get(PAPER); return text && JSON.parse(text).who === id ? text : null; } catch (e) { return null; } };
    const gone = () => { if (old()) drop(PAPER); drop(paperOf(id)); }, text = () => get(paperOf(id)) || old();
    return {
      text, drop: gone,
      get() {
        try {
          const q = JSON.parse(text() || 'null');
          if (!q || !Array.isArray(q.ink)) return [];
          const ok = q.ink.map((r, i) => ({ row: r, by: q.by && q.by[i] })).filter(({ row }) => S.isStroke(row, Infinity)).slice(0, 4000), runs = S.unpack(ok.map(o => o.row));
          return runs.map((pts, i) => ({ pts, no: i + 1, ink: S.INKS.some(k => k.id === ok[i].by) ? ok[i].by : 'bla' }));
        } catch (e) { return []; }
      },
      set(strokes) { if (!strokes.length) gone(); else if (put(paperOf(id), JSON.stringify({ who: id, ink: S.pack(strokes.map(r => r.pts)), by: strokes.map(r => r.ink) })) && old()) drop(PAPER); },
    };
  }

  // ── Without a connection, and a newer version ────────────────────────────

  let offline = false, looked = Date.now();
  async function register() {
    try { offline = await OFFLINE.register(); } catch (e) { ignoreFailure('bokstaver: the copy for use without a connection', e); }
    app.settled();
  }
  /** Whether the site has a newer version: asked when the page is come back to, once an hour at the most. */
  async function newer() {
    if (document.hidden || app.stage() || Date.now() - looked < HOUR || !OFFLINE.ready()) return;
    looked = Date.now();
    try { if (await OFFLINE.newer()) notice('newer', { head: 'Det finns en nyare version av sidan.', acts: [{ icon: 'again', label: 'Ladda om', act: () => location.reload() }], shut: true }); } catch (e) { /* no connection: another time */ }
  }

  /** The page has begun. */
  function begin(page) {
    app = page;
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (soon) copy(); } else newer(); });
    OFFLINE.onWay(() => app.settled());
  }
  /** When there is time for it. */
  function rest() {
    // (A browser that is slow to answer while the page begins can have copies all the same.)
    SAFE.list().then(list => { some = list.length > 0; app.settled(); }).catch(e => { if (!e.later) can = false; ignoreFailure('bokstaver: the copies', e); });
    register();
  }

  root.BK_KEPT = { begin, rest, write, notice, copy, days, damaged, pick, toFile, lastFile, fromFile, remove, paper, some: () => some, whole: () => offline, ago: ms => { looked -= ms; } };
})(window);
