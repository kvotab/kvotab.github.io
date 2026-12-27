/* ==========================================================================
   GRÖNSAKSLANDET: THE TWO STRIPS

     who      at the top, when the garden has been scrolled out of sight: the
              family's heads, with whom the next press is for
     given    after a press: what was noted and for whom, and for which day if
              that was not today. A press on a head takes it from that one, or
              gives it, and so it is for a whole dish; Ångra puts everything
              back as it was before. It comes where the question was, which the
              press has answered, and hides nothing there that one presses; at
              the lower edge when the question is out of sight, and then not
              until nobody has pressed anything for a moment, for there it
              comes over the vegetables

   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, stray, bared, calm, renew, aim, say, idle, held, count } = root.GR_DOM, P = root.GR_PICS, S = root.GR_STORE;

  let app, away = false, timer = 0, now = null;

  // ── Who ──────────────────────────────────────────────────────────────────

  function head(m, on, act, extra = null) {
    return h('button', { type: 'button', class: 'gr-headbtn', 'data-who': m.id, 'aria-pressed': String(on), 'aria-label': m.name, title: m.name, style: `--c:${P.animal(m.animal).colour}`, on: { click: act } }, P.headImg(m.animal), extra);
  }
  let drawn = '';
  function who() {
    const { all, day } = app, bar = $('who'), show = away && app.tab === 'today' && all.family.length > 1;
    bar.hidden = !show;
    if (!show) { drawn = ''; return; }
    const here = all.here.length ? S.here(all) : [], key = JSON.stringify([all.family, here, all.family.map(m => S.eaten(all, day, m.id).length > 0)]);
    if (key === drawn) return;
    drawn = key;
    // (Who has something noted that day, but not how much: side by side the numbers would be held against each other.)
    renew(bar, [h('button', { type: 'button', class: 'gr-chip gr-who-all', 'aria-pressed': String(!here.length), on: { click: () => app.selectAll() } }, 'Alla'),
      h('div', { class: 'gr-who-heads', 'data-row': 'who' }, all.family.map(m => head(m, here.includes(m.id), () => app.select(m.id), S.eaten(all, day, m.id).length ? h('span', { class: 'gr-headtick is-noted' }, icon('check')) : null)))]);
    bar.classList.toggle('is-some', !!here.length);
  }

  // ── Given ────────────────────────────────────────────────────────────────

  // It fades before it goes, so that a finger on its way to it still finds it, and not the vegetable underneath.
  const STAY = 7000, FADE = 500;
  function rest() {
    const bar = $('given');
    clearTimeout(timer); bar.classList.remove('is-going');
    timer = setTimeout(() => {
      if (bar.matches(':hover, :focus-within') && !matchMedia('(pointer: coarse)').matches) { rest(); return; }
      bar.classList.add('is-going'); timer = setTimeout(() => { const where = bar.getBoundingClientRect(); hide(); bared(where); }, FADE);
    }, STAY);
  }
  function hide() {
    const bar = $('given'), had = bar.contains(document.activeElement), one = now && now.ids.length === 1 && now.ids[0];
    clearTimeout(timer); clearTimeout(coming); coming = 0; now = under = null; bar.hidden = true; bar.classList.remove('is-going');
    // Whoever undid something by the keys goes on from the vegetable, or its packet, where there is one on the tab that is open; else from the field, or from the tab.
    if (had) aim((one && [...$(app.tab).querySelectorAll('.gr-tile, .gr-pack')].find(t => (t.dataset.veg || t.dataset.pack) === one && t.getClientRects().length)) || $(app.tab === 'today' ? 'find' : 'tab-' + app.tab));
  }

  const BAR = 56;                      // so high is the bar of heads
  /** What one sees of the day: between the bar of heads and the tabs, and over a keyboard. down: as it will be further down, when the bar has come. */
  function sight(down = false) {
    const box = $('content').getBoundingClientRect(), bar = $('who'), tabs = document.querySelector('.gr-tabs'), eye = window.visualViewport;
    return [Math.max(bar.hidden ? box.top + (down && app.all.family.length > 1 ? BAR : 0) : bar.getBoundingClientRect().bottom, eye ? eye.offsetTop : 0), Math.min(getComputedStyle(tabs).position === 'fixed' ? tabs.getBoundingClientRect().top : box.bottom, eye ? eye.offsetTop + eye.height : Infinity)];
  }
  const low = () => $('given').parentNode !== $('askrow');
  /** Is its place over the question, or at the lower edge, where the heads of a large family have room for a row of their own? */
  function lowly() {
    const r = $('askrow').getBoundingClientRect(), mid = (r.top + r.bottom) / 2, [top, foot] = sight();
    return $('given').classList.contains('is-two') || !r.height || mid - 28 < top || mid + 28 > foot;
  }
  /** The lower edge belongs to what is being written, as long as that has a button of its own there. */
  const taken = () => !!document.querySelector('#gr-today:not([hidden]) .gr-read-foot');
  function room() { if (!$('given').hidden && low() && taken()) hide(); }
  /** Puts it there. True if it was elsewhere. */
  function place(bar) {
    const down = lowly(), was = low();
    if (down !== was) { if (down) $('who').after(bar); else $('askrow').append(bar); }
    return down !== was;
  }

  /*
    At the lower edge it can come over what was pressed, and over its
    neighbours, that may be next: the day goes up until they are clear of it.
    But whoever notes a whole salad presses twice in a second, along a row, and
    nothing may move under their finger: the strip and the day wait until they
    pause. If a press comes just then all the same, nobody has had the time to
    aim anew: it is for the vegetable that stood there a moment ago.
  */
  const PAUSE = 700, MOMENT = 450;
  let turned = -1e9, top = 0, far = 0, under = null, coming = 0;
  /** up: so far the day goes up by itself. */
  const turn = (up = 0) => { turned = performance.now(); top = $('content').scrollTop; far = up; };
  const young = () => performance.now() - turned < MOMENT;
  /** Is it on its way? */
  const due = () => coming > 0;
  /**
   * The vegetable that a press was aimed at when things have just moved, or null; undefined when they have not. Whoever has
   * moved the day themselves since has aimed at what lies there now, though the strip may have come over it.
   */
  function before(e) {
    if (!(e.detail > 0) || !young()) return undefined;
    const up = $('content').scrollTop - top, there = document.elementsFromPoint(e.clientX, e.clientY - (up > far + 1 ? 0 : Math.max(0, up))).map(x => x.closest('.gr-today .gr-tile[data-veg]'));
    return there.find(Boolean) || null;
  }

  /** A vegetable was pressed among the others: it shall be seen when the strip is there. */
  function clear(tile) {
    const bar = $('given');
    under = tile;
    if (!bar.hidden && low()) { clearTimeout(coming); coming = setTimeout(late, PAUSE); }
  }
  function late() {
    const bar = $('given'), left = PAUSE - idle();
    coming = 0;
    if (held() || left > 0) { coming = setTimeout(late, Math.max(left, 60)); return; }
    if (bar.hidden) come();
    const over = under && under.isConnected && low() ? under.getBoundingClientRect().bottom + 8 - bar.offsetTop : 0;
    under = null;
    if (over > 0) { turn(over); $('content').scrollBy({ top: over, behavior: calm() ? 'auto' : 'smooth' }); }
  }

  /**
   * To whom so many sorts have gone, "till Elsa och Nils, i går", or for one who
   * is alone that they stand there; and when nobody has them, that they are gone.
   */
  function told(n, who, day) {
    const { all } = app, today = app.today(), what = !who.length ? (n > 1 ? 'borttagna' : 'borttaget') : all.family.length > 1 ? 'till ' + root.GR_DAY.toWhom(who) : n > 1 ? 'uppskrivna' : 'uppskrivet';
    return what + (day === today ? '' : ', ' + root.GR_SCENE.dayWhen(day, today));
  }

  /**
   * o: { ids, day }; to: who has had something of them, where it was not all of
   * them the same (then there are no heads); undo: what puts it back, or null;
   * tile: it was pressed among the others; said: other words for whoever listens.
   */
  function given(o) {
    now = o;
    draw();
    if (!now) return;
    say(o.said || `${name()} ${told(o.ids.length, o.to || havers(), o.day)}`);
    clearTimeout(coming); coming = 0;
    if (o.tile && $('given').hidden && lowly()) coming = setTimeout(late, PAUSE); else come();
  }
  function come() {
    const bar = $('given'), moved = place(bar);
    if (low() && taken()) { hide(); return; }
    if (bar.hidden || moved) {
      bar.hidden = false; fit();
      if (low()) turn();
      if (!calm()) bar.animate([{ transform: `translateY(${low() ? 24 : 9}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
    }
    rest();
  }

  const name = () => (now.ids.length > 1 ? `${now.ids.length} sorter` : S.veg(app.all, now.ids[0]).name);
  /** Those who have had all that the strip is about. */
  const havers = () => app.all.family.filter(m => now.ids.every(id => S.has(app.all, now.day, m.id, id))).map(m => m.id);

  function draw() {
    if (!now) return;
    const { all } = app, bar = $('given'), { ids, day } = now, many = ids.length > 1, one = many ? null : ids[0], sorts = ids.map(id => S.veg(all, id));
    if (sorts.some(v => !v)) { hide(); return; }
    if (now.to) now.to = now.to.filter(id => ids.some(v => S.has(all, day, id, v))); // (somebody may have taken it back on another phone)
    const v = sorts[0], had = now.to || havers(), text = told(ids.length, had, day), late = day !== app.today() && root.GR_SCENE.dayWhen(day, app.today()), some = had.length > 1 ? `till ${count(had.length)} av er` : null;
    const heads = !now.to && all.family.length > 1 ? h('div', { class: 'gr-given-who', 'data-row': 'given', role: 'group', 'aria-label': `Vem åt ${many ? 'dem' : v.name}?` }, all.family.map(m => head(m, had.includes(m.id), e => { if (!stray(e)) app.turn(m.id, ids, day); }, h('span', { class: 'gr-headtick' }, icon('check'))))) : null;
    // On a narrow phone the heads stand closer, and those of a large family have a row of their own, closer too if they are nine or ten.
    // (161: what is beside them, and 62 for the name. 41: the strip's own edges.)
    const each = window.innerWidth < 480 ? Math.floor((window.innerWidth - 161) / all.family.length) : 44, two = !!heads && each < 38;
    bar.classList.toggle('is-two', two);
    bar.style.setProperty('--each', `${Math.min(44, two ? Math.max(32, Math.floor((window.innerWidth - 41) / all.family.length)) : each)}px`);
    bar.classList.toggle('has-heads', !!heads);
    bar.style.setProperty('--room', heads && all.family.length > 5 ? '760px' : '600px');
    const more = { type: 'button', on: { click: e => { if (!stray(e)) app.packet(one); } } };
    renew(bar, [
      ...(one ? [h('button', { ...more, class: 'gr-given-pic', tabindex: -1, 'aria-hidden': 'true' }, P.vegImg(v, { happy: had.length > 0 && all.set.faces }))] : [h('span', { class: 'gr-given-pic' }, sorts.slice(0, 3).map(x => P.vegImg(x, { happy: had.length > 0 && all.set.faces })))]),
      h(one ? 'button' : 'span', one ? { ...more, class: 'gr-given-text', 'aria-label': `Mer om ${v.name}` } : { class: 'gr-given-text' }, h('b', { text: one ? v.shown : name() }), h('small', { text, 'data-brief': (heads && late) || some })),
      ...(heads ? [heads] : []),
      ...(now.undo ? [h('button', { type: 'button', class: 'gr-given-undo', 'aria-label': 'Ångra', on: { click: e => { const u = now && now.undo; if (u && !stray(e)) u(); } } }, icon('undo'), h('span', { text: 'Ångra' }))] : [])]);
    fit();
  }
  /** Where the names of several have no room their number is said, for the heads show who; and which day it was goes before that. */
  function fit() { const t = $('given').querySelector('small'); if (t.dataset.brief && t.scrollWidth > t.clientWidth) t.textContent = t.dataset.brief; }

  function build(a) {
    app = a;
    new IntersectionObserver(l => { away = !l[l.length - 1].isIntersecting; who(); }, { root: $('content'), rootMargin: '-60px 0px 0px 0px' }).observe($('scene'));
    $('given').addEventListener('pointerdown', () => { if (now) rest(); });
    // A press on a strip that has just come, on whichever part of it, was meant for the vegetable that was there before.
    $('given').addEventListener('click', e => { const t = before(e); if (t === undefined) return; e.stopPropagation(); if (t) t.click(); }, true);
  }
  /** Something has changed underneath: heads and ticks follow. */
  function refresh() { who(); if (now) { draw(); if (!$('given').hidden) rest(); } }

  root.GR_BARS = { build, refresh, given, told, hide, room, clear, before, young, due, sight };
})(window);
