/* ==========================================================================
   BLOCKMODELLEN - THE TAB "RITA" (blockmodellen.html)

   A model of the pupil's own, for a problem out of a school book: what it
   is called, the board it is drawn on (blockmodellen-board.js), whether it
   is enough to work with, and the pupil's answer held against it. The page
   never says what the answer is.

   Every model is kept in this browser as it is drawn, the last thirty of
   them, and a family can have them on all its devices (blockmodellen-family.js).
   One can be printed, saved as a picture, or sent as a link: the whole model
   stands in the link, and whoever opens it gets one of their own.
   ========================================================================== */

const BM_RITA = (() => {
  'use strict';

  const P = BM_PROBLEMS;
  const D = BM_DRAW;
  const O = BM_OWN;
  const { h } = BM_DOM;
  const KEY = 'blockmodellen.rita.v1';

  /*
     page: { host      the tab's panel
             today()   the day, for the list
             keys()    are there to be number keys on the page?
             ask       a question with two answers (title, text, yes, no, then)
             link      a link shown to be copied by hand (title, text, url)
             paper     prints what the function it is given puts on the paper
             right()   an answer was right: returns the badges that gave
             stored(key)              what the browser has under a key
             busy, steady, strangers, reread, redrawSoon, also   as they are in blockmodellen.js }
  */
  function create(page) {
    let shelf = O.cleanShelf(null);
    let model = O.blank();            // what is on the board, as it was kept last
    let keptAt = 0;
    let board = null;
    const el = {};

    /* ── What is kept ───────────────────────────────────────────────────── */

    const disk = page.stored(KEY);
    const save = () => disk.write(shelf);
    function load() { shelf = O.cleanShelf(disk.read()); model = entry() ? entry().own : O.blank(); }
    /* What another tab has kept. Which model is on the board is this tab's own
       matter. It is false when somebody else practises here now, until the page
       shows it: what the one before does is not to be among their models. */
    function reread() {
      const raw = disk.news();
      if (raw) {
        const other = page.strangers(shelf, raw);
        shelf = O.cleanShelf(Object.assign({}, raw, { open: shelf.open }));
        page.redrawSoon(other);
      }
      return page.reread();
    }
    const entry = () => shelf.list.find(e => e.id === shelf.open) || null;
    /* Does the list have what is on the board, as it is there? */
    const inStep = () => { const e = entry(); return !!e && (e.own === model || O.same(e.own, O.clean(model))); };
    const own = () => model;
    const drawn = m => !O.isBlank(Object.assign(O.copy(m), { title: '', answer: null }));
    const kept = () => shelf.list.filter(e => !O.isBlank(e.own));
    /* What is on the board now. Where another tab has drawn on the same model
       meanwhile, or taken it away, this becomes a model of its own. */
    function keep(next) {
      if (!reread()) return;
      if (inStep()) Object.assign(entry(), { own: next, day: page.today() });
      else shelf = O.shelve(shelf, next, page.today());
      model = next;
      keptAt = Date.now();
      save();
    }

    /* ── The panel ──────────────────────────────────────────────────────── */

    function build() {
      const btn = (what, text, icon, cls) => h('button', { type: 'button', class: `bm-btn ${cls || 'bm-btn-quiet'}`, 'data-do': what }, icon ? h('span', { icon }) : null, text);
      const item = (what, icon, text) => h('button', { type: 'button', role: 'menuitem', tabindex: '-1', 'data-do': what }, h('span', { icon }), text);
      el.title = h('input', { type: 'text', id: 'bm-own-title', class: 'bm-nameinput', maxlength: String(O.MAX.title), autocomplete: 'off', spellcheck: 'false', placeholder: 'Till exempel: Sidan 45, uppgift 12' });
      el.menuBtn = h('button', { type: 'button', class: 'bm-btn bm-btn-quiet', 'data-do': 'menu', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': 'bm-own-menu', text: 'Spara och dela …' });
      el.menu = h('div', { class: 'bm-menu', id: 'bm-own-menu', role: 'menu', 'aria-label': 'Spara och dela', hidden: true },
        item('print', 'print', 'Skriv ut'), item('picture', 'image', 'Spara som bild'), item('link', 'link', 'Kopiera länk'));
      el.starts = h('div', { class: 'bm-starts' },
        h('p', { class: 'bm-dim', text: 'Börja från en sort, eller rita fritt här under.' }),
        h('div', { class: 'bm-startgrid' }, ...P.TYPES.map(t => h('button', { type: 'button', class: 'bm-start', 'data-do': 'start', 'data-type': t.id }, h('span', { class: 'bm-start-pic' }, BM_SHEET.miniPic(t.id)), h('span', { text: t.title })))));
      el.say = h('p', { class: 'bm-feedback bm-own-say', role: 'status' });
      el.answer = h('input', { type: 'text', id: 'bm-own-answer', class: 'bm-input', inputmode: 'decimal', maxlength: '12', autocomplete: 'off', spellcheck: 'false' });
      el.list = h('section', { class: 'bm-own-list', 'aria-label': 'Dina modeller' });
      board = BM_BOARD.create({ own: own(), change: changed, keys: () => (page.keys() ? 'own' : false) });

      page.host.replaceChildren(
        h('p', { class: 'bm-dim', text: 'Rita modellen till en uppgift ur matteboken. Sidan säger om modellen räcker för att räkna ut svaret, och om ditt svar stämmer med den.' }),
        h('div', { class: 'bm-own-head' },
          h('label', { class: 'bm-own-name' }, h('span', { text: 'Uppgift' }), el.title),
          h('div', { class: 'bm-own-acts' }, btn('new', 'Ny modell', 'plus'), h('div', { class: 'bm-menubox' }, el.menuBtn, el.menu))),
        el.starts,
        board.el,
        h('div', { class: 'bm-own-check' },
          btn('check', 'Kolla modellen'),
          h('span', { class: 'bm-own-answer' }, h('label', { for: 'bm-own-answer', text: 'Mitt svar' }), el.answer, btn('answer', 'Kolla svaret', null, 'bm-btn-go')),
          el.say),
        el.list);

      el.title.addEventListener('input', () => { keep(O.setTitle(own(), el.title.value)); board.take(own()); card(); });
      el.answer.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) doing.answer(); } });
      page.host.addEventListener('click', e => {
        const b = e.target.closest('[data-do]');
        if (b && !board.el.contains(b) && doing[b.getAttribute('data-do')]) doing[b.getAttribute('data-do')](b);
      });
      el.menu.addEventListener('keydown', e => {
        const all = [...el.menu.children], at = all.indexOf(document.activeElement), n = all.length;
        const to = { ArrowDown: (at + 1) % n, ArrowUp: (at + n - 1) % n, Home: 0, End: n - 1 }[e.key];
        if (to !== undefined) { e.preventDefault(); all[to].focus(); }
        else if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') { e.preventDefault(); el.menuBtn.focus(); } menu(false); }
      });
      document.addEventListener('pointerdown', e => { if (!el.menu.hidden && !e.target.closest('.bm-menubox')) menu(false); });
    }

    /* The panel as the model that is open has it. */
    function fill() {
      el.title.value = own().title;
      el.answer.value = own().answer === null ? '' : O.show(own().answer);
      el.starts.hidden = drawn(own());
      menu(false);
      tell('', '');
      list();
    }
    function tell(state, text) {
      el.say.textContent = text;
      el.say.setAttribute('data-state', state);
    }
    function menu(on) {
      el.menu.hidden = !on;
      el.menuBtn.setAttribute('aria-expanded', String(on));
      if (on) el.menu.firstElementChild.focus();
    }
    /* Told by the board: what was said of the model before is no longer so. */
    function changed(next) {
      keep(next);
      el.starts.hidden = drawn(next);
      tell('', '');
      card();
    }

    /* ── The models kept ────────────────────────────────────────────────── */

    function picture(m) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'bm-svg bm-mini is-mini');
      svg.setAttribute('aria-hidden', 'true');
      D.render(svg, Object.assign(O.view(m), { mini: true, values: {} }), { width: 72 });
      return svg;
    }
    const inCard = e => [h('span', { class: 'bm-own-pic' }, picture(e.own)),
      h('span', { class: 'bm-own-text' }, h('b', { text: O.nameOf(e.own) }), e.day ? h('small', { text: BM_RESULTS.dayText(e.day, page.today()) }) : null)];
    function list() {
      const all = kept();
      el.list.hidden = !all.length;
      if (!all.length) { el.list.replaceChildren(); return; }
      el.list.replaceChildren(
        h('h2', { text: `Dina modeller (${all.length})` }),
        h('ul', {}, ...all.map(e => h('li', { 'data-id': String(e.id) },
          h('button', { type: 'button', class: 'bm-own-card', 'data-do': 'open', 'data-id': String(e.id), 'aria-current': e.id === shelf.open ? 'true' : null }, ...inCard(e)),
          h('button', { type: 'button', class: 'bm-iconbtn bm-iconbtn-small', 'data-do': 'remove', 'data-id': String(e.id), 'aria-label': `Ta bort ${O.nameOf(e.own)}`, title: 'Ta bort', icon: 'trash' })))));
    }
    /* The open one's card alone; the list where it comes or goes. */
    function card() {
      const e = entry();
      const b = e && el.list.querySelector(`.bm-own-card[data-id="${e.id}"]`);
      if (!b || O.isBlank(e.own)) { list(); return; }
      b.replaceChildren(...inCard(e));
      b.nextElementSibling.setAttribute('aria-label', `Ta bort ${O.nameOf(e.own)}`);
    }
    /* The model of this number on the board: the first one if it is gone, and a blank one if all are. */
    function put(id) {
      if (!shelf.list.length) shelf = O.shelve(shelf, O.blank(), page.today());
      const e = shelf.list.find(x => x.id === id) || shelf.list[0];
      shelf.open = e.id;
      model = e.own;
      board.set(model);
      fill();
    }
    function open(id) { reread(); put(id); save(); }
    /* A model put in the list and opened; one that is there already is opened. */
    function add(m) {
      reread();
      const there = shelf.list.find(e => O.same(e.own, m));
      if (!there) shelf = O.shelve(shelf, m, page.today());
      put(there ? there.id : shelf.open);
      save();
    }
    /* The list is another than the one that this was drawn from. A blank model
       stays on the board: it has nothing to do with what is in the list. With
       another who draws here (other) theirs is on it. */
    function redraw(other) {
      if (!board) return;
      if (other || (!inStep() && !O.isBlank(model))) { page.steady(() => put(shelf.open)); return; }
      if (!inStep()) shelf.open = null;
      page.steady(list);
    }

    /* ── In a link, and as a picture ────────────────────────────────────── */

    const linkTo = m => `${location.href.split('#')[0]}#rita=${O.encode(m)}`;
    async function copyLink() {
      const url = linkTo(own());
      try {
        await navigator.clipboard.writeText(url);
        tell('good', 'Länken är kopierad. Den som öppnar den får modellen bland sina egna.');
      } catch (e) {
        page.link('Länk till modellen', 'Kopiera länken här. Den som öppnar den får modellen bland sina egna.', url);
      }
    }
    const fileName = m => `blockmodell-${O.nameOf(m).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'utan-namn'}.png`;
    async function savePicture() {
      let blob;
      try { blob = await BM_PAPER.picture(own()); } catch (e) { tell('bad', 'Det gick inte att göra en bild i den här webbläsaren. Pröva Skriv ut.'); return; }
      const name = fileName(own());
      // On a phone or a tablet the picture goes where the pupil says, to the
      // photos for one; elsewhere it is a file.
      const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
      if (file && matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
      }
      const a = h('a', { href: URL.createObjectURL(blob), download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      tell('good', `Bilden är sparad som ${name}.`);
    }

    /* ── What the pupil does ────────────────────────────────────────────── */

    const doing = {
      'new': () => {
        if (!O.isBlank(own())) {
          if (!reread()) return;
          shelf = O.shelve(shelf, O.blank(), page.today());
          put(shelf.open);
          save();
        }
        el.title.focus();
      },
      start: b => { board.redraw(O.start(b.getAttribute('data-type'))); },
      open: b => { open(Number(b.getAttribute('data-id'))); page.host.scrollIntoView({ block: 'start' }); },
      remove: b => {
        const id = Number(b.getAttribute('data-id')), e = shelf.list.find(x => x.id === id);
        if (!e) return; // another tab has just done it
        page.ask('Ta bort modellen?', `”${O.nameOf(e.own)}” tas bort${page.also() ? `.${page.also()}` : ' härifrån. Det går inte att ångra.'}`, 'Ta bort', 'Avbryt', () => {
          if (!reread()) return;
          shelf.list = shelf.list.filter(x => x.id !== id || !O.same(x.own, e.own)); // one that has been drawn on since stays
          if (shelf.list.some(x => x.id === shelf.open)) list(); else put(null);
          save();
        });
      },
      menu: () => menu(el.menu.hidden),
      print: () => { menu(false); page.paper(() => BM_PAPER.own(own())); },
      picture: () => { menu(false); el.menuBtn.focus(); savePicture(); },
      link: () => { menu(false); el.menuBtn.focus(); copyLink(); },
      check: () => { const s = BM_BOARD.sayAlone(own()); tell(s.state, s.text); },
      answer: () => {
        const v = O.number(el.answer.value);
        const s = BM_BOARD.sayAnswer(own(), v);
        if (v !== null) { keep(O.setAnswer(own(), v)); board.take(own()); card(); }
        const badges = s.right ? page.right() : [];
        tell(s.state, s.text + (badges.length ? ` Nytt märke: ${P.joinAnd(badges.map(b => b.title))}.` : ''));
      },
    };

    load();
    return {
      /* The tab is opened. */
      show() {
        if (!shelf.list.length) shelf = O.shelve(shelf, O.blank(), page.today());
        if (!board) { model = entry().own; build(); }
        fill();
        board.refresh();
      },
      /* A model out of a link; false where there is none in it. */
      take(text) {
        const m = O.decode(text);
        if (!m) { tell('bad', 'Länken gick inte att läsa. Den kan ha blivit avklippt.'); return false; }
        add(m);
        tell('', 'Här är modellen från länken. Den ligger nu bland dina egna.');
        return true;
      },
      load,
      reread,
      redraw,
      /* Is somebody drawing or writing here, or is there an answer that is not looked at yet? */
      busy() {
        const on = document.activeElement;
        return !!board && (Date.now() - keptAt < 5000 || !!board.field() || !el.menu.hidden || (page.host.contains(on) && on.matches('input')) || O.number(el.answer.value) !== own().answer);
      },
      own,
      drawn: () => drawn(own()),
      linkTo,
      board: () => board,
      /* For blockmodellen-family.js. */
      door: {
        store: () => { reread(); return shelf; }, save, busy: page.busy,
        take(next) {
          const other = page.strangers(shelf, next);
          shelf = next;
          save();
          redraw(other);
        },
      },
    };
  }

  return { create };
})();
