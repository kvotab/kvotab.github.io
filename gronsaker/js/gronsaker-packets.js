/* ==========================================================================
   GRÖNSAKSLANDET: THE SEED PACKETS

   One for each sort that the page knows, and one for each of the family's own:
   an outline until somebody has tasted it, then a packet in its colour with a
   mark for each step it has grown (GR_GAME.LEVELS). On the back is what is told
   of it, when Swedish ones are to be had, how often each in the family has
   eaten it and what they think of it.

   What the family has left out of its game has no packet, unless somebody has
   eaten it. A single sort is left out on the back of its packet, and then
   nothing there asks anybody to taste it.

   The few that the page never proposes do have their packets, so that whoever
   is curious finds them, with what there is to be careful about on the back,
   and can wish for them. But neither they nor what is left out are missed: only
   somebody who has tasted one has it counted among theirs.

   Nobody has to like anything. What one can think of a sort is "inte än",
   "okej" or "gott", and there is no word for never.

   A name that is written shows the packets of that name, and nothing else. The
   field for it is the same one for as long as the page is open: what stands
   round it is drawn anew, and a phone's keyboard stays up meanwhile.
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, button, open, shut, aim, lost, renew, say, thumb, toast, shareText, names, stray, swapped } = root.GR_DOM;
  const P = root.GR_PICS, S = root.GR_STORE, G = root.GR_GAME, V = root.GR_VEG, F = root.GR_FACTS, T = root.GR_TEXT, { MONTHS } = root.GR_SCENE;

  let app, parts, who = null, view = 'all', kind = null;   // whose packets, null for the family's; which of them, and of which kind
  const veg = id => S.veg(app.all, id);
  const alone = () => app.all.family.length === 1;
  const days = n => `${n} ${n === 1 ? 'dag' : 'dagar'}`;
  const GOOD = 3;
  const likes = (id, m) => (app.all.taste[m] || {})[id] === GOOD;

  // ── All of them ──────────────────────────────────────────────────────────

  const VIEWS = [['all', 'Alla'], ['had', 'Har smakat'], ['left', 'Kvar'], ['season', 'I säsong'], ['good', 'Gott'], ['wish', 'Vill prova']];
  const NONE = {
    had: () => `Här kommer påsarna att ligga när ${app.you('ni', 'du')} har smakat.`,
    left: () => 'Inga kvar. Alla påsar är öppnade!',
    season: () => 'Inget av det skördas i Sverige den här månaden.',
    good: () => 'Öppna en påse och tryck på det gladaste ansiktet, så samlas favoriterna här.',
    wish: () => `Tryck på stjärnan på en påse, eller snurra på Smakhjulet. Det ${app.you('ni', 'du')} vill prova hamnar här.`,
  };

  function pack(v, p) {
    const n = p ? G.level(p.days) : 0, wish = app.all.wish.includes(v.id);
    return h('button', { type: 'button', class: 'gr-pack' + (n ? '' : ' is-none'), 'data-c': v.colour, 'data-pack': v.id, 'data-k': v.id, 'aria-label': `${v.name}: ${n ? `${G.LEVELS[n - 1].name.toLowerCase()}, ${days(p.days)}` : 'inte smakat än'}${wish ? ', vill prova' : ''}`, on: { click: e => { if (stray(e)) return; if (thumb()) parts.field.blur(); packet(v.id); } } },
      P.vegImg(v, { happy: n > 0 && app.all.set.faces }), h('span', { class: 'gr-pack-name', text: v.shown }),
      h('span', { class: 'gr-steps', 'aria-hidden': 'true' }, G.LEVELS.map((l, i) => h('i', { class: i < n ? 'is-on' : null }))),
      wish ? h('span', { class: 'gr-pack-wish' }, icon('star')) : null);
  }

  function refresh() {
    const { all } = app;
    if (who && !all.family.some(m => m.id === who)) who = null;
    const had = G.packets(all, who), ever = who ? G.packets(all) : had, m = all.family.find(x => x.id === who);
    // Those that there is a packet of, and those of them that are counted: what the page may propose, and what has been tasted all the same.
    const there = v => S.isOn(all, v) || ever.has(v.id), counts = v => G.offers(all, v) || had.has(v.id), counted = V.VEG.filter(counts), known = list => list.filter(v => had.has(v.id)).length;
    const kinds = V.KINDS.map(k => ({ k: G.kind(all, k.id), list: counted.filter(v => v.kind === k.id) })).filter(x => x.list.length);
    if (!kinds.some(x => x.k.id === kind)) kind = null;
    const some = who ? [who] : all.family.map(x => x.id), month = Number(app.today().slice(5, 7));
    const ok = { all: () => true, had: v => had.has(v.id), left: v => counts(v) && !had.has(v.id), season: v => G.inSeason(v.id, month), good: v => some.some(x => likes(v.id, x)), wish: v => all.wish.includes(v.id) }[view];
    const groups = [...V.GROUPS.map(g => [g.name, V.VEG.filter(v => v.group === g.id)]), ['Egna', all.own.map(o => veg(o.id))]].map(([name, list]) => [name, list.filter(v => there(v) && (!kind || v.kind === kind))])
      .map(([name, list]) => [name, list.filter(ok), known(list), list.filter(counts).length]).filter(g => g[1].length);
    const person = (id, name, animal) => h('button', { type: 'button', class: 'gr-person', style: animal ? `--c:${P.animal(animal).colour}` : '--c:var(--gr-green)', 'data-k': 'who-' + id, 'aria-pressed': String(who === id), on: { click: () => { who = id; refresh(); } } }, animal ? P.headImg(animal) : null, h('span', { text: name }));
    const row = alone() ? null : h('div', { class: 'gr-chips gr-packwho', 'data-row': 'packwho', role: 'group', 'aria-label': 'Vems påsar?' }, person(null, 'Hela familjen'), all.family.map(x => person(x.id, x.name, x.animal)));
    renew(parts.top, [
      h('section', { class: 'gr-card gr-packhead' },
        h('p', { class: 'gr-packsum' }, h('b', { text: String(known(counted)) }), h('span', { text: `av ${counted.length} fröpåsar${m ? ` för ${m.name}` : ''}` })),
        kinds.length > 1 ? h('div', { class: 'gr-packkinds', role: 'group', 'aria-label': 'Vilka påsar?' }, kinds.map(({ k, list }) => {
          const n = known(list);
          return h('button', { type: 'button', class: 'gr-packkind', 'data-kind': k.id, 'data-k': 'kind-' + k.id, 'aria-pressed': String(kind === k.id), 'aria-label': `${k.whole}: ${n} av ${list.length}`, on: { click: () => { kind = kind === k.id ? null : k.id; if (!tidy()) refresh(); } } },
            P.vegImg(V.BY[k.pics[0]]), h('span', { text: k.name }), h('i', { class: 'gr-meter is-green' }, h('i', { style: `width:${(n / list.length * 100).toFixed(1)}%` })), h('small', { text: `${n} av ${list.length}` }));
        })) : h('div', { class: 'gr-meter is-green', 'aria-hidden': 'true' }, h('i', { style: `width:${(known(counted) / counted.length * 100).toFixed(1)}%` })),
        h('p', { class: 'gr-dim', text: `En ny sort ger en ny påse. Sorten växer för varje dag ${app.you('ni', 'du')} äter den: frö, grodd, planta, skörd.` })),
      row,
    ].filter(Boolean));
    renew(parts.rest, [
      h('div', { class: 'gr-chips', 'data-row': 'packviews', role: 'group', 'aria-label': 'Visa' }, VIEWS.map(([id, name]) => h('button', { type: 'button', class: 'gr-chip', 'data-view': id, 'data-k': 'view-' + id, 'aria-pressed': String(view === id), on: { click: () => { view = id; refresh(); } } }, name))),
      view === 'wish' && groups.length && buying().length ? h('div', { class: 'gr-row' }, button({ icon: 'share', label: 'Dela som inköpslista', small: true, act: shopping }), button({ icon: 'print', label: 'Skriv ut listan', small: true, act: () => root.GR_PAPER.print.buy() })) : null,
      view === 'season' && groups.length ? h('p', { class: 'gr-dim', text: `Skördas i Sverige i ${MONTHS[month - 1]}, eller finns från svenskt lager.` }) : null,
      ...groups.map(([name, list, n, of]) => h('section', { class: 'gr-group' }, h('h3', {}, name, view === 'all' && of ? h('small', { text: ` ${n} av ${of}` }) : null), h('div', { class: 'gr-packs' }, list.map(v => pack(v, had.get(v.id)))))),
      groups.length ? null : h('p', { class: 'gr-dim gr-none', text: NONE[view]() }),
    ].filter(Boolean));
    seek();
  }

  // ── Looking for one ──────────────────────────────────────────────────────

  /** What there is of that name: { list: those with a packet, note: what to say of it }. */
  function results(text) {
    const { all } = app, own = root.GR_DAY, word = text.trim(), said = T.noteFor(text);
    if (said && said.first) return { list: [], note: [own.remark(said, '')] };
    const ids = T.find(text, all.own), near = ids.length ? ids : T.like(text, all.own), ever = G.packets(all), list = near.map(veg).filter(v => S.isOn(all, v) || ever.has(v.id)), out = near.map(veg).find(v => !list.includes(v));
    const line = t => h('p', { class: 'gr-dim', text: t }), short = T.wordsOf(word).length < 3 && word.length <= 24;
    const note = said ? [own.remark(said)] : !near.length ? [line(`Ingen fröpåse heter ”${word}”.`), short ? h('div', { class: 'gr-row' }, button({ icon: 'plus', label: `Lägg till ”${word}”`, small: true, act: () => own.ownSheet(word, name => { parts.field.value = name; seek(); }) })) : null]
      : !list.length ? [line(`${out.name} har ingen fröpåse här: ${app.you('ni', 'du')} har valt bort ${shutOff(out) ? shutOff(out).name.toLowerCase() : 'den'}.`)] : !ids.length ? [line(`Ingen fröpåse heter ”${word}”. ${list.length > 1 ? 'Kanske någon av de här?' : 'Kanske den här?'}`)] : [];
    return { list, note: note.filter(Boolean) };
  }
  let telling = 0;
  /** What the field says, as things are now. */
  function seek() {
    const text = parts.field.value, on = !!text.trim();
    clearTimeout(telling);
    parts.clear.hidden = !text; parts.rest.hidden = on; parts.found.hidden = !on;
    if (!on) { parts.found.replaceChildren(); return; }
    const had = G.packets(app.all, who), { list, note } = results(text);
    renew(parts.found, [...note, list.length ? h('div', { class: 'gr-packs' }, list.map(v => pack(v, had.get(v.id)))) : null].filter(Boolean));
  }
  function typed() {
    if (kind) { kind = null; refresh(); } else seek();
    // Told when the writing has paused, and not for every letter.
    if (parts.field.value.trim()) telling = setTimeout(() => { const all = [...parts.found.querySelectorAll('.gr-pack')].map(b => veg(b.dataset.pack).name.toLowerCase()); say(all.length ? `${all.length} ${all.length === 1 ? 'fröpåse' : 'fröpåsar'}: ${names(all.slice(0, 4))}` : parts.found.textContent); }, 900);
  }
  /** Enter is for the one that is meant, when that is clear; on a phone the keyboard makes room for them all. */
  function enter(e) {
    if (e.key === 'Escape' && parts.field.value) { e.preventDefault(); tidy(); return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const all = [...parts.found.querySelectorAll('.gr-pack')], sure = T.sure(parts.field.value, app.all.own), one = all.length === 1 ? all[0] : all.find(b => b.dataset.pack === sure);
    if (one) one.click(); else if (thumb()) parts.field.blur();
  }
  /** Empties the field. Was there anything in it? */
  function tidy() {
    if (!parts.field.value) return false;
    parts.field.value = '';
    refresh();
    return true;
  }
  function build(a) {
    app = a;
    // (While somebody writes on a phone the field stands at the top, and what is found stands under it.)
    const field = h('input', { type: 'text', id: 'gr-seek', 'aria-label': 'Sök bland fröpåsarna', placeholder: 'Sök bland fröpåsarna', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', on: { input: typed, keydown: enter, focus: () => { if (thumb()) row.scrollIntoView({ block: 'start' }); } } });
    const clear = h('button', { type: 'button', class: 'gr-clear', 'aria-label': 'Töm fältet', hidden: true, on: { click: () => { tidy(); field.focus(); } } }, icon('cross')), row = h('div', { class: 'gr-field' }, icon('look'), field, clear), part = () => h('div', { class: 'gr-packpart' });
    parts = { field, clear, top: part(), rest: part(), found: part() };
    parts.found.classList.add('gr-packfound'); parts.found.hidden = true;
    $('packets').replaceChildren(parts.top, row, parts.rest, parts.found);
  }

  /** (Nobody is sent to buy what somebody is allergic to, whenever it was wished for. When nothing else is wished for there is no list.) */
  const buying = () => app.all.wish.map(veg).filter(v => v && S.isOn(app.all, v)).map(v => v.name.toLowerCase());
  async function shopping() { if (await shareText(`Att köpa: ${names(buying())}.`)) toast('Listan är kopierad.'); }

  // ── The back of one ──────────────────────────────────────────────────────

  /** Months in words: [7, 8, 9] is "juli–september", and 11 to 2 goes over the new year. */
  function spell(list) {
    const on = new Set(list), out = [], next = m => m % 12 + 1;
    if (on.size === 12) return 'hela året';
    for (let m = 1; m <= 12; m++) {
      if (!on.has(m) || on.has(m === 1 ? 12 : m - 1)) continue;
      let end = m;
      while (on.has(next(end))) end = next(end);
      out.push(m === end ? MONTHS[m - 1] : `${MONTHS[m - 1]}–${MONTHS[end - 1]}`);
    }
    return names(out);
  }

  function season(v) {
    const s = F.SEASON[v.id];
    if (!s) return null;                       // one of the family's own
    const [fresh, kept, note] = s, now = Number(app.today().slice(5, 7));
    if (!fresh.length) return h('p', { class: 'gr-dim', text: note });
    const text = `${v.kind === 'bar' || v.id === 'kantareller' ? 'Plockas' : 'Skördas'} i Sverige ${spell(fresh)}${kept.length ? ` och finns från lager ${spell(kept)}` : ''}.${note ? ' ' + note : ''}`;
    return h('div', { class: 'gr-season' },
      h('div', { class: 'gr-months', 'aria-hidden': 'true' }, MONTHS.map((m, i) => h('i', { class: [fresh.includes(i + 1) ? 'is-fresh' : kept.includes(i + 1) ? 'is-kept' : '', i + 1 === now ? 'is-now' : ''].join(' ').trim() || null, text: m[0].toUpperCase() }))),
      h('p', {}, fresh.includes(now) ? h('b', { text: 'I säsong nu. ' }) : kept.includes(now) ? h('b', { text: 'Från svenskt lager nu. ' }) : null, text));
  }

  const ONE = { gront: 'Grönsak', frukt: 'Frukt', bar: 'Bär', notter: 'Nöt' };
  const FACE = mouth => `<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" focusable="false"><circle class="f-skin" cx="12" cy="12" r="10.2"/><path class="f-line" d="M8.6 9.3v1M15.4 9.3v1"/>${mouth}</svg>`;
  const TASTES = [
    [1, 'inte än', FACE('<path class="f-line" d="M8.8 16h6.4"/>')],
    [2, 'okej', FACE('<path class="f-line" d="M8 14.3c2 2.5 6 2.5 8 0"/>')],
    [GOOD, 'gott', FACE('<path class="f-mouth" d="M7.2 13.3h9.6c0 3.3-2 5.3-4.8 5.3s-4.8-2-4.8-5.3z"/>')],
  ];
  function tastes(v, p) {
    const box = h('div', { class: 'gr-tastes' }), patient = h('p', { class: 'gr-dim', text: S.isOn(app.all, v) && !v.quiet ? 'En ny smak kan behöva många försök. Men kliade det, eller blev det utslag? Prova då inte igen, utan fråga BVC eller 1177.' : 'Kliade det, eller blev det utslag? Fråga BVC eller 1177.' });
    const say = () => { patient.hidden = !app.all.family.some(m => (app.all.taste[m.id] || {})[v.id] === 1); };
    box.append(h('div', { class: 'gr-tasterow is-head', 'aria-hidden': 'true' }, h('span'), h('span'), TASTES.map(t => h('small', { text: t[1] }))));
    for (const m of app.all.family) {
      const mine = G.packets(app.all, m.id).get(v.id), now = () => (app.all.taste[m.id] || {})[v.id] || 0;
      const faces = TASTES.map(([n, name, svg]) => h('button', { type: 'button', class: 'gr-face-btn', 'data-taste': n, 'aria-pressed': String(now() === n), 'aria-label': `${m.name}: ${name}`, html: svg, on: { click: () => {
        const was = now();
        app.change(() => { const { taste } = app.all, t = taste[m.id] || (taste[m.id] = {}); if (was === n) delete t[v.id]; else t[v.id] = n; if (!Object.keys(t).length) delete taste[m.id]; });
        faces.forEach((b, i) => b.setAttribute('aria-pressed', String(now() === TASTES[i][0]))); say();
        root.GR_SOUND.play(n === GOOD && now() === GOOD ? 'right' : 'tick');
      } } }));
      box.append(h('div', { class: 'gr-tasterow' }, P.headImg(m.animal), h('span', {}, h('b', { text: m.name }), h('small', { text: mine ? days(mine.days) : 'inget uppskrivet' })), faces));
    }
    say();
    return [h('h3', { text: app.you('Vad tycker ni?', 'Vad tycker du?') }), box, patient];
  }

  /** The half or the whole kind that it belongs to, when that is switched off as a whole: "Nötter", "Frukt". */
  const shutOff = v => V.WHOLE.find(w => app.all.off.includes(w.id) && [v.kind, 'g' + (v.own ? v.kind : v.group)].includes(w.id)) || null;
  /** Why the page does not propose it, or null when it does. */
  function reason(v) {
    const whole = shutOff(v);
    if (whole) return `${app.you('Ni', 'Du')} har stängt av ${whole.name.toLowerCase()} under Familjen och inställningar. Därför föreslås den inte.`;
    if (app.all.off.includes(v.id)) return 'Den föreslås inte. Det går ändå att skriva upp den.';
    return v.quiet ? `${F.WHY[v.id]} Därför föreslår sidan den aldrig.` : null;
  }
  /** For somebody who is allergic: the sort is left out of all that the page proposes, or taken in again. */
  function allergy(v) {
    if (shutOff(v) || (v.quiet && !app.all.off.includes(v.id))) return null;
    const out = app.all.off.includes(v.id);
    return h('div', { class: 'gr-allergy' }, button({ icon: out ? 'again' : 'ban', label: out ? 'Ta med den igen' : 'Allergi? Föreslå den inte', small: true, quiet: true, act: () => { root.GR_BOXES.leave(v.id, !out); again(); aim($('packet-body').querySelector('.gr-allergy button')); swapped(); } }));
  }
  /** Does a tip name something that the family has left out? */
  const barred = text => { const { own } = app.all, d = T.dictionary(own), w = T.wordsOf(text); return w.some((x, i) => [x, w.slice(i, i + 2).join(' ')].some(y => d.has(y) && !S.isOn(app.all, veg(d.get(y))))); };

  // What the next step is, after "3 dagar till med majs, ...".
  const GROWS = [null, 'så gror det', 'så blir det en planta', 'så är det skördedags'];
  let extra = null;                    // a button more at the foot, from where it was opened
  function fill(id) {
    const { all } = app, v = veg(id), why = reason(v), care = F.care(v);
    const p = G.packets(all).get(id), n = p ? G.level(p.days) : 0, f = F.FACTS[id] || {}, next = G.LEVELS[n], left = next ? next.at - (p ? p.days : 0) : 0;
    const wish = button({ icon: 'wish', label: 'Vill prova', cls: 'gr-wish', pressed: all.wish.includes(id), act: (e, b) => {
      app.change(() => { app.all.wish = app.all.wish.includes(id) ? app.all.wish.filter(x => x !== id) : [...app.all.wish, id]; });
      const on = app.all.wish.includes(id);
      b.setAttribute('aria-pressed', String(on)); b.firstElementChild.replaceWith(icon(on ? 'star' : 'wish'));
      root.GR_SOUND.play('tick');
    } });
    if (all.wish.includes(id)) wish.firstElementChild.replaceWith(icon('star'));
    const here = S.here(all), rest = here.filter(m => !S.has(all, app.day, m, id)), today = app.day === app.today();
    const eat = button({ icon: rest.length ? 'plus' : 'check', go: true, disabled: !rest.length, label: rest.length ? `Skriv upp${alone() ? '' : ' för ' + root.GR_DAY.toWhom(here)}${today ? '' : `, ${root.GR_SCENE.dayName(app.day, app.today()).date}`}` : 'Uppskrivet', act: () => { shut('packet'); app.press(id, null); } });
    $('packet').dataset.c = v.colour; $('packet').dataset.of = id;
    renew($('packet-body'), [
      h('div', { class: 'gr-back-top' }, P.vegImg(v, { happy: n > 0 && all.set.faces }),
        h('div', {}, h('h2', { id: 'gr-packet-title', 'aria-label': v.name, text: v.shown }), h('p', { text: v.own ? `${ONE[v.kind]}, ${app.you('er egen', 'din egen')}` : v.group === 'fron' ? 'Frö' : ONE[v.kind] }), S.isOn(all, v) ? wish : null),
        h('button', { type: 'button', class: 'gr-iconbtn', 'aria-label': 'Stäng', on: { click: () => shut('packet') } }, icon('cross'))),
      why ? h('p', { class: 'gr-stop', text: why }) : null,
      h('div', { class: 'gr-grown' }, h('ol', { class: 'gr-levels', 'aria-hidden': 'true' }, G.LEVELS.map((l, i) => h('li', { class: i < n ? 'is-on' : null }, h('span', { text: l.name })))),
        h('p', {}, p ? h('b', { text: `${days(p.days)}. ` }) : null, n ? (!next ? 'Det har vuxit så långt det går.' : why ? null : `${days(left)} till med ${v.name.toLowerCase()}, ${GROWS[n]}.`) : why ? 'Inget uppskrivet.' : `Smaka en gång, så får ${app.you('ni', 'du')} fröet.`)),
      season(v),
      f.fact ? h('div', { class: 'gr-fact' }, h('h3', { text: app.you('Visste ni?', 'Visste du?') }), h('p', { text: f.fact }), f.more ? (p || why ? h('p', { text: f.more }) : h('p', { class: 'gr-dim', text: `Smaka, så får ${app.you('ni', 'du')} veta en sak till.` })) : null) : null,
      care ? h('p', { class: 'gr-stop is-care', text: care }) : null,
      f.tip && (!why || v.quiet) && !barred(f.tip) ? h('div', { class: 'gr-fact is-tip' }, h('h3', { text: 'Prova så här' }), h('p', { text: f.tip })) : null,
      ...tastes(v, p),
      allergy(v),
      h('div', { class: 'gr-dialog-foot' }, extra ? button({ ...extra, quiet: true, act: () => { const { act } = extra; shut('packet'); act(); } }) : null, eat),
    ].filter(Boolean));
  }
  /** The same packet drawn anew, with what it was opened with. */
  const again = () => fill($('packet').dataset.of);
  /** o: { after: what is to be done when it has been shut, extra: { icon, label, act }, a button more at its foot } */
  function packet(id, o = {}) {
    const { after } = o;
    if (!veg(id)) return;
    extra = o.extra || null;
    fill(id);
    // Where it was opened from may be gone, as the strip is after a while: then to the same vegetable, or to the tab.
    open('packet', () => { if (after) after(); if (lost()) aim([...$(app.tab).querySelectorAll(`[data-pack="${id}"], [data-veg="${id}"]`)].find(e => e.getClientRects().length) || $('tab-' + app.tab)); });
  }

  /** Another state has come while a packet is open: it tells what stands there now. */
  function taken() { const d = $('packet'); if (!d.open) return; if (veg(d.dataset.of)) { again(); swapped(); } else shut(d); }

  root.GR_PACKETS = { build, refresh, packet, taken, spell, tidy };
})(window);
