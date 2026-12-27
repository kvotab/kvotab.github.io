/* ==========================================================================
   BOKSTÄVER: HOW IT GOES, FOR WHOEVER HELPS

   A parent or a teacher wants to know three things: whether it is done often
   enough, which letters still go another way, and how; and which of them it is
   fair to ask for in the homework. All of it is told from what is kept
   (bokstaver-store.js): nothing here is another measure of its own.

     open(app, id)   the dialog, for whoever writes here or for another of them
     about(w, day)   what there is to tell of a writer. It needs no page: Node
                     runs it in tests/test-over.js
     bars(w)         how far each set has come, for the first page as well

   It is written about the writer, not to them, and as anything else on the
   page it says what to do next rather than what is missing.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const GL = node ? require('./bokstaver-glyphs.js') : root.BK_GLYPHS;
  const S = node ? require('./bokstaver-store.js') : root.BK_STORE;
  const J = node ? require('./bokstaver-judge.js') : root.BK_JUDGE;
  const SAY = node ? require('./bokstaver-say.js') : root.BK_SAY;
  const FRAME = { base: 0, unit: 1, left: 0 };

  // ── What there is to tell ────────────────────────────────────────────────

  const NAMES = { small: 'små bokstäver', big: 'stora bokstäver', figure: 'siffror' }, WEEKS = 4;
  const good = q => q.way === 'right' || q.way === 'almost';
  /** The latest look there is at how a letter is written when nobody has said anything. */
  const seen = q => q.after || q.before || null;

  /*
      weeks    the last four weeks, Monday to Sunday: { day, on, come } each,
               `come` for a day that is still to come
      lately   how many of the last 28 days somebody wrote
      since    days since the last time, or null
      sets     [{ set, name, all, learned, begun }]
      other    letters whose latest look went another way and that do not sit
               yet: [{ ch, ink, text, begun }], `text` says how
      sits, on the letters that sit, and those that are on their way
      looked   whether anybody has looked at all
  */
  function about(w, day) {
    const monday = day - ((day + 3) % 7), first = monday - 7 * (WEEKS - 1), wrote = new Set(w.days), all = S.taught(w).slice().sort((a, b) => order(a) - order(b));
    const days = w.days.filter(d => d <= day), level = ch => S.peek(w, ch).level, other = [];
    for (const ch of all) {
      const look = seen(S.peek(w, ch));
      if (!look || good(look) || level(ch) >= S.SITS) continue;
      const v = J.judge(S.unpack(look.ink), ch, { frame: FRAME, left: w.left, style: S.styleOf(w) });
      // Judged anew it may be something else than it was then: then only the letter is named.
      other.push({ ch, ink: look.ink, text: v.way === 'other' ? SAY.explain(v).text : v.way === 'none' ? 'Svår att läsa.' : '', begun: level(ch) > 0 });
    }
    return {
      weeks: Array.from({ length: WEEKS }, (_, k) => Array.from({ length: 7 }, (_2, i) => { const d = first + 7 * k + i; return { day: d, on: wrote.has(d), come: d > day }; })),
      lately: days.filter(d => d > day - 28).length, total: days.length, since: days.length ? day - days[days.length - 1] : null,
      sets: w.sets.map(set => ({ set, name: NAMES[set], ...S.progress(w, set) })), other,
      sits: all.filter(ch => level(ch) >= S.SITS), on: all.filter(ch => level(ch) > 0 && level(ch) < S.SITS), looked: all.some(ch => seen(S.peek(w, ch))),
    };
  }
  const ORDER = Object.values(GL.SETS).flat(), order = ch => ORDER.indexOf(ch);

  /** The one thing to do now, for whoever helps. */
  function advice(a) {
    if (a.since === null) return 'Inget är skrivet än. Börja med Kollen: den tar tre minuter och visar vilka bokstäver som är värda att byta väg på.';
    if (a.since > 6) return `Det är ${a.since} dagar sedan sist. Börja om med ett kort pass: bokstäverna som väntar kommer tillbaka några i taget.`;
    if (a.lately < 8 && a.total > 3) return 'Kortare och oftare ger mest. Tre gånger i veckan räcker långt, gärna vid samma tid på dagen.';
    if (a.other.length) return 'Låt läxan vara i fred för de bokstäver som inte sitter än. De byter väg här först, och på papperet sedan.';
    return a.sits.length > 5 ? 'Nu är det dags för papperet: be om att få se bokstäverna som sitter i en läxa eller en inköpslista.' : 'Fortsätt så. De första bokstäverna sitter efter ungefär en vecka.';
  }

  const api = { about, advice, WEEKS };
  if (node) { module.exports = api; return; }

  // ── The dialog ───────────────────────────────────────────────────────────

  const D = root.BK_DRAW, PAPER = root.BK_PAPER, { $, h, button, open: show, anew, dateText, several, listed } = root.BK_DOM;

  /** How far each set has come: how many sit, and how many are on their way. */
  const bars = w => w.sets.map(set => ({ set, name: NAMES[set], ...S.progress(w, set) })).map(q => h('div', { class: 'bk-prog' },
    h('p', {}, h('b', { text: `${q.learned} av ${q.all}` }), ` ${q.name}${q.begun ? `, ${q.begun} på väg` : ''}`),
    h('div', { class: 'bk-bar2', role: 'img', 'aria-label': `${q.learned} sitter, ${q.begun} på väg` }, h('i', { class: 'is-in', style: `width:${q.learned / q.all * 100}%` }), h('i', { class: 'is-on', style: `width:${q.begun / q.all * 100}%` }))));

  const part = (title, ...kids) => h('section', {}, h('h3', { text: title }), ...kids), line = text => h('p', { text });

  /** What the dialog shows of a writer, and what is printed of it. */
  function drawn(w, day) {
    const a = about(w, day), week = ['må', 'ti', 'on', 'to', 'fr', 'lö', 'sö'], MOST = 8, more = a.other.slice(MOST), same = w.same.filter(q => q.day <= day);
    const kids = [h('p', { class: 'bk-over-now', text: advice(a) })];
    kids.push(part('Dagar med pennan',
      line(a.total ? `${several(a.lately, 'dag', 'dagar')} de senaste fyra veckorna, ${a.total} sammanlagt. ${a.since === 0 ? 'Skrev i dag.' : a.since === 1 ? 'Skrev senast i går.' : `Skrev senast den ${dateText(day - a.since)}.`}` : 'Inga än.'),
      h('div', { class: 'bk-month', role: 'img', 'aria-label': `De senaste fyra veckorna: ${listed(a.weeks.flat().filter(q => q.on).map(q => dateText(q.day))) || 'inga dagar'}` },
        week.map(t => h('span', { class: 'is-head', text: t })), a.weeks.flat().map(q => h('span', { class: (q.on ? 'is-on' : '') + (q.come ? ' is-come' : '') + (q.day === day ? ' is-today' : ''), title: dateText(q.day, true) })))));
    kids.push(part('Så långt', ...bars(w)));
    kids.push(part('Går en annan väg', ...(a.other.length ? [
      h('ul', { class: 'bk-ways' }, a.other.slice(0, MOST).map(q => h('li', {}, h('span', { class: 'bk-ways-pic', html: D.inkSvg(q.ink, { wide: 130 }) }), h('span', {}, h('b', { text: `${SAY.cap(SAY.theOne(q.ch))}${q.begun ? ', på väg' : ''}.` }), ' ', q.text)))),
      more.length ? line(`Och ${listed(more.map(q => q.ch))}.`) : null,
    ] : [line(a.looked ? 'Inga. Alla bokstäver som har skrivits i Kollen går rätt väg, eller sitter.' : 'Det vet sidan först när Kollen är gjord.')])));
    kids.push(part('Att be om i läxan',
      line(a.sits.length ? `De här sitter i handen: ${listed(a.sits)}. Be gärna om att få se dem på papper.` : 'Inga än. Vänta tills de första bokstäverna sitter.'),
      a.on.length ? line(`På väg, men inte att kräva: ${listed(a.on)}.`) : null));
    if (same.length) {
      const was = same[0], now = same[same.length - 1], told = q => `${q.right} av ${q.all} bokstäver rätt väg${q.pace ? `, ${q.pace} bokstäver i minuten` : ''}`;
      kids.push(part('Samma mening', line(same.length > 1 ? `Den ${dateText(was.day)}: ${told(was)}. Den ${dateText(now.day)}: ${told(now)}.` : `Den ${dateText(now.day)}: ${told(now)}.`)));
    }
    return kids;
  }

  let whom = null;
  function open(app, id) {
    const store = app.latest(), w = store.writers.find(q => q.id === (id || whom)) || app.me() || store.writers[0], day = S.dayOf();
    whom = w ? w.id : null;
    $('over-title').textContent = w ? `Översikt: ${w.who}` : 'Översikt';
    if (!w) { $('over-body').replaceChildren(h('p', { class: 'bk-dim', text: 'Här syns hur det går, så snart någon har börjat skriva.' })); show('over'); return; }
    const body = h('div', { class: 'bk-overview', style: `--ink:${D.inkOf(w.ink)[0]}` }, drawn(w, day));
    $('over-body').replaceChildren(...[
      store.writers.length > 1 ? h('div', { class: 'bk-chips', role: 'group', 'aria-label': 'Vem' }, store.writers.map(q => button({ label: q.who, pressed: q === w, act: () => anew($('over-body'), () => open(app, q.id)) }))) : null,
      body,
      h('div', { class: 'bk-dialog-foot' }, button({ icon: 'print', label: 'Skriv ut', act: () => PAPER.print(PAPER.report({ title: `Översikt: ${w.who}, ${dateText(day)}`, body: body.innerHTML }), 'report') })),
    ].filter(Boolean));
    show('over');
  }

  root.BK_OVER = { ...api, bars, open, NAMES };
})(typeof window !== 'undefined' ? window : globalThis);
