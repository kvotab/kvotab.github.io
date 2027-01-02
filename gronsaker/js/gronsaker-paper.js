/* ==========================================================================
   GRÖNSAKSLANDET: ON PAPER

   For the door of a refrigerator, where everybody sees it and nobody has to
   take out a phone:

     week     a rainbow to colour for each day, and lines to write on: one
              paper for all of them, or a paper each
     bingo    the week's card, to cross in
     buy      what they want to taste, what is in season, and empty lines

     choose   the box with all three

   Nobody stands beside anybody else on a paper either: it is about all of
   them together, or about one.

   The browser prints #gr-paper and nothing else of the page for as long as it
   is there. When it is not, it prints what one is looking at (the rules for
   print, last in gronsaker.css). Every length on these papers is so many
   parts of 186 of their width: a millimetre, but on a phone.
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, button, seg, names } = root.GR_DOM;
  const P = root.GR_PICS, S = root.GR_STORE, G = root.GR_GAME, V = root.GR_VEG, W = root.GR_WEEK, { DAYS, MONTHS } = root.GR_SCENE;

  let app;
  const veg = id => S.veg(app.all, id), alone = () => app.all.family.length === 1, large = t => t.replace(/^./, c => c.toUpperCase());
  /** "Elsas", "Nils". */
  const whose = name => (/[sxz]$/i.test(name) ? name : name + 's');
  const weekOf = key => { const w = S.week(key); return `Vecka ${w.week}, ${W.range(w.days)}`; };

  /** One paper: what it is called, who it is for, a line of what to do, and what stands on it. */
  const sheet = (cls, title, under, who, how, ...kids) => h('section', { class: 'gr-pp ' + cls },
    h('div', { class: 'gr-pp-head' }, h('div', {}, h('h2', { text: title }), h('p', { text: under })), h('div', { class: 'gr-pp-who' }, who.map(m => P.headImg(m.animal)))),
    how ? h('p', { class: 'gr-pp-how', text: how }) : null, ...kids);
  const foot = text => h('p', { class: 'gr-pp-foot' }, text, ' ', h('b', { text: 'kvotab.se/gronsaker.html' }));

  // ── A week of rainbows ───────────────────────────────────────────────────

  const TINT = { rod: '#d9433a', gul: '#f0a020', gron: '#4c9a3d', lila: '#8a4a9c', vit: '#b99f6b' };
  /** Five bands to colour; a drop at each foot says which colour it waits for. */
  const bow = () => {
    const r = i => 48 - i * 8.2, y = 50, ring = i => `<path d="M${50 - r(i)} ${y}A${r(i)} ${r(i)} 0 0 1 ${50 + r(i)} ${y}"/>`, mid = i => (r(i) + r(i + 1)) / 2;
    return `<svg viewBox="0 0 100 52" aria-hidden="true"><g fill="none" stroke="#6f6a58" stroke-width=".9">${[0, 1, 2, 3, 4, 5].map(ring).join('')}<path d="M${50 - r(0)} ${y}H${50 - r(5)}M${50 + r(5)} ${y}H${50 + r(0)}"/></g>${V.COLOURS.map((c, i) => [-1, 1].map(k => `<circle cx="${50 + k * mid(i)}" cy="${y - 3.4}" r="2.3" fill="${TINT[c.id]}"/>`).join('')).join('')}</svg>`;
  };
  /** key: a day of the week; m: whose, or null for all of them. */
  function week(key, m) {
    const { days } = S.week(key), who = m ? [m] : app.all.family;
    return sheet('is-week', m && !alone() ? `${whose(m.name)} regnbågar` : 'Veckans regnbågar', weekOf(key), who, m || alone() ? 'Måla ett band för varje färg du äter, och skriv vad det var.' : 'Måla ett band för varje färg som någon av er äter, och skriv vad det var.',
      h('div', { class: 'gr-bowdays' }, days.map((d, i) => { const at = S.dateOf(d); return h('div', { class: 'gr-bowday' }, h('p', {}, h('b', { text: large(DAYS[i]) }), h('span', { text: `${at.getDate()} ${MONTHS[at.getMonth()]}` })), h('div', { class: 'gr-daybow', html: bow() }), h('div', { class: 'gr-writing' }, h('i'), h('i'), h('i'))); })),
      foot('Banden utifrån och in: rött, gult och orange, grönt, blått och lila, vitt och brunt. Skriv sedan upp dagen i Grönsakslandet, så växer det där:'));
  }

  // ── The card ─────────────────────────────────────────────────────────────

  function bingo() {
    const key = app.today(), { sign, shown } = root.GR_PLAY, { cells } = G.card(app.all, S.week(key).key);
    return sheet('is-bingo', 'Veckans bingo', weekOf(key), app.all.family, `Kryssa över rutan när ${app.you('ni', 'du')} har ätit det som står i den. Fyra i rad är en rad: vågrätt, lodrätt eller snett.`,
      h('div', { class: 'gr-squares' }, cells.map(x => h('div', { class: x.by ? 'is-done' : null }, h('span', { class: 'gr-sign' }, sign(x.key)), h('b', { text: shown(x) }), x.by ? h('span', { class: 'gr-square-tick' }, icon('check')) : null))),
      foot('Brickan fylls också i av sig själv, när dagarna skrivs upp i Grönsakslandet:'));
  }

  // ── To the shop ──────────────────────────────────────────────────────────

  const ROWS = 18;                     // on the paper, together with what is written there already
  const wished = () => app.all.wish.map(veg).filter(v => v && S.isOn(app.all, v));
  /** What is harvested in Sweden now, or comes from the store, the most usual first. */
  function season() {
    const month = Number(app.today().slice(5, 7)), on = wished().map(v => v.id);
    return { month, list: V.VEG.filter(v => G.inSeason(v.id, month) && G.offers(app.all, v) && !on.includes(v.id)).sort((a, b) => b.easy - a.easy).slice(0, 14) };
  }
  function buy() {
    const list = wished(), { month, list: now } = season(), row = v => h('li', {}, h('i'), v ? P.vegImg(v) : null, v ? h('b', { text: v.name }) : null);
    return sheet('is-buy', 'Att köpa', app.you(...(list.length ? ['Det här vill vi prova', 'Det här vill jag prova'] : ['Vad vill vi prova?', 'Vad vill jag prova?'])), app.all.family, '',
      h('ul', { class: 'gr-buying' }, list.map(row), Array.from({ length: Math.max(6, ROWS - list.length) }, () => row(null))),
      now.length ? h('p', { class: 'gr-pp-season' }, h('b', { text: `I säsong i ${MONTHS[month - 1]}: ` }), names(now.map(v => v.name.toLowerCase())) + '.') : null, foot('Listan kommer från Vill prova bland fröpåsarna i Grönsakslandet:'));
  }

  // ── To the printer ───────────────────────────────────────────────────────

  let asked = -1e9, times = 0;
  function clear() { const box = $('paper'); if (box) box.remove(); document.documentElement.classList.remove('gr-printing'); }
  async function print(sheets) {
    clear();
    const box = h('div', { id: 'gr-paper', 'aria-hidden': 'true' }, sheets);
    document.body.append(box); document.documentElement.classList.add('gr-printing');
    // Safari prints nothing in the place of a picture that it has not read yet.
    await Promise.all([...box.querySelectorAll('img')].map(i => P.ready(i.src).catch(() => { /* without it, then */ })));
    asked = performance.now(); times++;
    window.print();
  }
  // A phone makes the papers after print() has come back, and a computer waits in it: they are there until something else is done.
  const done = () => { if ($('paper') && performance.now() - asked > 5000) clear(); };
  document.addEventListener('pointerdown', done, true); document.addEventListener('keydown', done, true);

  // ── The three of them ────────────────────────────────────────────────────

  /** What the papers look like, small. */
  const small = {
    week: [0, 1, 2, 3, 4].map(i => `<g transform="translate(8 ${14 + i * 11})"><path d="M0 7a7 7 0 0 1 14 0" fill="none" stroke="${Object.values(TINT)[i]}" stroke-width="2.6"/><path d="M20 2h22M20 6h16" stroke="#b9b29a" stroke-width="1.4"/></g>`).join(''),
    bingo: Array.from({ length: 16 }, (_, i) => `<rect x="${8 + (i % 4) * 11}" y="${18 + Math.floor(i / 4) * 11}" width="9" height="9" rx="2" fill="${[1, 6, 11, 4].includes(i) ? '#cfe6b8' : '#f2ecd8'}"/>`).join('') + [1, 6, 11, 4].map(i => `<path d="M${10 + (i % 4) * 11} ${20 + Math.floor(i / 4) * 11}l5 5m0-5l-5 5" stroke="#2f7d4a" stroke-width="1.6"/>`).join(''),
    buy: [0, 1, 2, 3, 4, 5].map(i => `<g transform="translate(8 ${15 + i * 9})"><rect width="5.5" height="5.5" rx="1.2" fill="none" stroke="#6f6a58" stroke-width="1.2"/><path d="M10 3h${[26, 18, 30, 22, 32, 32][i]}" stroke="${i < 4 ? '#6f6a58' : '#d5ceb6'}" stroke-width="1.6"/></g>`).join(''),
  };
  const picture = k => h('div', { class: 'gr-print-pic', 'aria-hidden': 'true', html: `<svg viewBox="0 0 58 76"><path d="M8 8h26" stroke="#2c3527" stroke-width="2.6"/>${small[k]}</svg>` });

  // An iPad asks from the second time on whether the page may print, in words that sound like something is wrong.
  const asksBack = () => times > 0 && typeof navigator.standalone === 'boolean' && navigator.maxTouchPoints > 1;
  function choose() {
    const today = app.today(), now = S.monday(today), weeks = { now, later: S.plus(now, 7) }, list = wished().map(v => v.name.toLowerCase()), n = list.length;
    // At the end of a week it is the next one that a paper is wanted for.
    let when = S.weekday(today) > 4 ? 'later' : 'now', each = false;
    const one = (k, title, text, act, more, off) => h('section', { class: 'gr-print' }, picture(k), h('div', {}, h('h3', { text: title }), h('p', { class: 'gr-dim', text }), more, button({ icon: 'print', label: 'Skriv ut', aria: `Skriv ut: ${title}`, small: true, disabled: off, act })));
    app.sheet('Papper till kylskåpet', [
      one('week', 'Veckans regnbågar', 'En regnbåge att måla för varje dag, och rader att skriva på.', () => print(each ? app.all.family.map(m => week(weeks[when], m)) : [week(weeks[when], null)]),
        h('div', { class: 'gr-print-how' }, seg('Vilken vecka?', [['now', 'Den här veckan'], ['later', 'Nästa vecka']], when, v => { when = v; }), alone() ? null : seg('Hur många papper?', [['all', 'Ett för alla'], ['each', 'Ett var']], 'all', v => { each = v === 'each'; }))),
      one('bingo', 'Veckans bingo', `Brickan för vecka ${S.week(today).week}, att kryssa i med en penna.`, () => print([bingo()]), null, !G.card(app.all, S.week(today).key).cells.length),
      one('buy', 'Inköpslista', n ? `Det ${app.you('ni', 'du')} vill prova: ${n > 4 ? `${list.slice(0, 3).join(', ')} och ${n - 3} till` : names(list)}. Och tomma rader att fylla i.` : 'Tomma rader att fylla i. Tryck på stjärnan på en fröpåse, så står den med på listan.', () => print([buy()])),
      asksBack() ? h('p', { class: 'gr-dim' }, 'Säger surfplattan att sidan har blockerats från att skriva ut? Tryck på ', h('b', { text: 'Tillåt' }), '.') : null,
    ], choose);
  }

  root.GR_PAPER = { build: a => { app = a; }, choose, clear, print: { week: (key, m = null) => print([week(key, m)]), bingo: () => print([bingo()]), buy: () => print([buy()]) } };
})(window);
