/* ==========================================================================
   GRÖNSAKSLANDET: THE GAMES

     bingo    the week's card: sixteen squares that fill by themselves as the
              days are noted. Four in a row, across, down or aslant, bring five
              drops of water
     wheel    Smakhjulet: a turn of it says what to taste next
     guess    Gissa vad: a small piece of a picture, and four names

   The card is the whole family's. The other two are for whoever holds the
   phone, and keep no score from one time to the next.
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, button, open, shut, aim, renew, stray, swapped, names, calm } = root.GR_DOM;
  const P = root.GR_PICS, S = root.GR_STORE, G = root.GR_GAME, V = root.GR_VEG, F = root.GR_FACTS, Sound = root.GR_SOUND, { DAYS } = root.GR_SCENE;

  let app;
  const veg = id => S.veg(app.all, id);
  const thisWeek = () => S.week(app.today()).key;

  // ── The card ─────────────────────────────────────────────────────────────

  const BOW = `<svg viewBox="0 0 24 13" width="44" height="24" aria-hidden="true">${['#e8574a', '#fdb92f', '#57ad46', '#9a5bb0'].map((c, i) => `<path d="M${2 + i * 2.2} 13A${10 - i * 2.2} ${10 - i * 2.2} 0 0 1 ${22 - i * 2.2} 13" fill="none" stroke="${c}" stroke-width="2.3"/>`).join('')}</svg>`;
  const FLAG = '<svg viewBox="0 0 32 20" width="42" height="26" aria-hidden="true"><rect width="32" height="20" rx="2.5" fill="#1b6aa5"/><path d="M12 0v20M0 10h32" stroke="#fecc02" stroke-width="4"/></svg>';
  const GOAL = '<svg viewBox="0 0 32 32" width="38" height="38" aria-hidden="true"><path d="M8 29V4" stroke="#8a5a2c" stroke-width="3" stroke-linecap="round"/><path d="M9.5 5h17l-4.5 6 4.5 6h-17z" fill="#e8574a"/></svg>';

  // Of a whole kind there are two or three pictures, so that nobody takes one of them for what is asked for.
  const KIND = {
    under: ['morot', 'rodbeta'], blad: ['gronsallad', 'spenat'], kal: ['blomkal', 'broccoli'], kaltva: ['rodkal', 'broccoli'], kaltre: ['blomkal', 'rodkal', 'broccoli'], balja: ['arter', 'kikarter'], baljatva: ['gronabonor', 'linser'], lok: ['gullok', 'rodlok'], svamp: ['champinjoner', 'kantareller'],
    frukt: ['apple', 'banan'], frukttva: ['paron', 'apelsin'], frukttre: ['apple', 'kiwi', 'banan'], citrus: ['citron', 'apelsin'], bar: ['blabar', 'jordgubbar'], bartva: ['hallon', 'blabar'], bartre: ['jordgubbar', 'blabar', 'hallon'], skogsbar: ['lingon', 'blabar'],
    not: ['hasselnotter', 'solrosfron'], nottva: ['valnotter', 'cashewnotter'], fron: ['pumpafron', 'solrosfron'], frontva: ['sesamfron', 'pumpafron'],
  };
  /** Nobody is shown what they are allergic to: then another one that would do. */
  const likes = k => { const { all } = app, want = KIND[k.slice(2)], on = want.filter(id => S.isOn(all, veg(id))); return [...on, ...G.would(all, k).filter(id => !on.includes(id))].slice(0, want.length); };
  const NUMBER = { sju: ['7'], tio: ['10'], gront: ['3'], femtre: ['5', '5', '5'], femfem: ['5', '×', '5'] };
  const star = () => h('span', { class: 'gr-starsign' }, icon('star'));
  /** What stands in a square over its words. A vegetable that this page does not know, dealt by a later one, is a star. */
  function sign(k) {
    const [kind, id] = k.split(':'), { all } = app;
    if (kind === 'v') return veg(id) ? P.vegImg(veg(id)) : star();
    if (kind === 'b') return h('b', { class: 'gr-letter', text: id.toUpperCase() });
    if (V.COLOURS.some(c => c.id === id)) return h('i', { class: 'gr-ball', 'data-c': id });
    if (KIND[id]) return h('span', { class: 'gr-pair' }, likes(k).map(x => P.vegImg(veg(x))));
    if (G.TASKS[id] && G.TASKS[id].leaves) return h('span', { class: 'gr-clover', html: P.clover(Array(G.TASKS[id].leaves).fill(true)) });
    if (NUMBER[id]) return h('span', { class: 'gr-numbers' }, NUMBER[id].map(n => h('b', { class: 'gr-letter' + (id === 'gront' ? ' is-green' : ''), text: n })));
    if (id === 'alla') return h('span', { class: 'gr-pair' }, all.family.slice(0, 2).map(m => P.headImg(m.animal)));
    if (id === 'ny') return star();
    return h('span', { html: id === 'regnbage' || id === 'farger' ? BOW : id === 'sasong' ? FLAG : GOAL });
  }

  /** What a square asks for, as it is written there: with soft hyphens where a long word may be divided. */
  const shown = x => ((x.key.startsWith('v:') && veg(x.key.slice(2))) || {}).shown || x.text.replace('regnb', 'regn\u00ADb').replace('citrusf', 'citrus\u00ADf');

  function bingo() {
    const { all } = app, key = thisWeek(), c = G.card(all, key);
    if (!c.cells.length) return null;
    const lit = new Set(c.rows.flatMap(i => G.LINES[i])), done = c.cells.filter(x => x.by).length;
    const missing = G.LINES.map(l => l.filter(i => !c.cells[i].by)).filter(l => l.length === 1).map(l => l[0]);
    const near = [...new Set(missing)];
    const say = c.full ? 'Hela brickan är full! På måndag kommer en ny.'
      : near.length ? `En ruta kvar till ${c.rows.length ? 'nästa rad' : 'en rad'}: ${near.slice(0, 2).map(i => `”${c.cells[i].text}”`).join(' eller ')}.`
      : c.rows.length ? `${c.rows.length === 1 ? 'En rad är klar' : `${c.rows.length} rader är klara`}. Fler går att fylla till och med söndag.`
      : `Rutorna fylls av sig själva när ${app.you('ni', 'du')} skriver upp. Fyra i rad ger fem droppar vatten.`;
    return h('section', { class: 'gr-card' },
      h('div', { class: 'gr-card-head' }, h('h2', { text: 'Veckans bingo' }), h('span', { class: 'gr-dim', text: `${done} av 16 rutor` })),
      h('div', { class: 'gr-bingo' }, c.cells.map((x, i) => {
        const did = x.by && x.by.map(veg).filter(Boolean)[0];
        return h('button', { type: 'button', class: 'gr-square' + (x.by ? ' is-done' : '') + (lit.has(i) ? ' is-line' : ''), 'data-at': i, 'aria-label': `${x.text}: ${x.by ? 'klart' + (did ? ' med ' + did.name.toLowerCase() : '') : 'inte än'}`, on: { click: e => { if (!stray(e)) square(i); } } },
          h('span', { class: 'gr-sign', 'aria-hidden': 'true' }, did ? P.vegImg(did, { happy: all.set.faces }) : sign(x.key)), h('span', { class: 'gr-square-text', text: shown(x) }), x.by ? h('span', { class: 'gr-square-tick' }, icon('check')) : null);
      })),
      h('p', { class: 'gr-dim', text: say }), h('div', { class: 'gr-row' }, button({ icon: 'print', label: 'Skriv ut brickan', small: true, act: () => root.GR_PAPER.print.bingo() })));
  }

  /** The drawers that this family has in its game, in words: "grönsaker, frukt, bär och frön". The last may have an "och" of its own, and gets a comma. */
  const drawers = and => { const l = G.played(app.all).map(k => G.kind(app.all, k).whole.toLowerCase()); return /och/.test(l[l.length - 1]) ? `${l.slice(0, -1).join(', ')}, ${and} ${l[l.length - 1]}` : names(l, and); };
  // What the squares mean that are about a day or about the family; the second is for one who is alone.
  const MEANS = {
    alla: ['Två eller fler av er äter samma sort på samma dag.'],
    mal: ['Någon av er når sitt mål för dagen. Målen står under Familjen och inställningar.', 'Du når ditt mål för dagen. Målet står under Familjen och inställningar.'],
    malalla: ['Alla når sina mål på samma dag. Målen står under Familjen och inställningar.'],
    sju: ['Tillsammans äter ni minst sju olika sorter på en dag.', 'Du äter minst sju olika sorter på en dag.'],
    tio: ['Tillsammans äter ni minst tio olika sorter på en dag.', 'Du äter minst tio olika sorter på en dag.'],
    gront: ['Tre olika gröna sorter på samma dag. Hela familjen räknas ihop.', 'Tre olika gröna sorter på samma dag.'],
    femtre: ['Minst fem sorter tillsammans, tre dagar den här veckan.', 'Minst fem sorter om dagen, tre dagar den här veckan.'],
    femfem: ['Minst fem sorter tillsammans, fem dagar den här veckan.', 'Minst fem sorter om dagen, fem dagar den här veckan.'],
    farger: ['Fyra av regnbågens fem färger på samma dag: rött, gult, grönt, lila och vitt. Orange räknas som gult, blått som lila och brunt som vitt.'],
    regnbage: ['Rött, gult, grönt, lila och vitt på samma dag. Orange räknas som gult, blått som lila och brunt som vitt.'],
    ny: ['Någon får en sort uppskriven för första gången.', 'En sort som du inte har skrivit upp förut.'],
    get klover() { return [G.played(app.all).length > 3 ? `Något ur tre av lådorna på samma dag: ${drawers('eller')}.` : `Något ur alla tre lådorna på samma dag: ${drawers('och')}.`]; },
    get fyrklover() { return [`Något ur alla fyra lådorna på samma dag: ${drawers('och')}.`]; },
    sasong: ['Något som skördas i Sverige nu, eller som finns från svenskt lager.'],
  };
  function square(i) {
    const { all } = app, key = thisWeek(), x = G.card(all, key).cells[i];
    if (!x) { app.show('play'); return; }          // a new week has begun, with a card of its own. (And on another phone the square may be swapped while this one is looked at.)
    const id = x.key.split(':')[1], month = Number(app.today().slice(5, 7)), other = { icon: 'again', label: 'Byt ruta', act: () => { if (thisWeek() === key && app.all.cards[key][i] === x.key) change(i); else app.show('play'); } };
    if (x.key.startsWith('v:') && !x.by && veg(id)) { app.packet(id, { extra: other }); return; }
    const by = (x.by || []).map(veg).filter(Boolean), day = (x.by || []).filter(S.isDay).pop();
    const would = (id === 'sasong' ? V.VEG.filter(v => G.inSeason(v.id, month) && G.offers(all, v)).map(v => v.id) : G.would(all, x.key)).map(veg).filter(Boolean).sort((a, b) => b.easy + (G.inSeason(b.id, month) ? 1 : 0) - a.easy - (G.inSeason(a.id, month) ? 1 : 0));
    const chip = v => h('button', { type: 'button', class: 'gr-chip', on: { click: e => { if (stray(e)) return; shut('sheet'); app.packet(v.id); } } }, P.vegImg(v), v.name);
    app.sheet(x.text, [
      MEANS[id] ? h('p', { text: app.you(MEANS[id][0], MEANS[id][1] || MEANS[id][0]) }) : null,
      x.text === G.asks(all, 'v:') ? h('p', { text: 'Den här rutan kommer från en nyare version av sidan. Den går att byta.' }) : null,
      x.by ? h('p', { class: 'gr-over', text: day ? `Klart ${DAYS[S.weekday(day)] === DAYS[S.weekday(app.today())] ? 'i dag' : `i ${DAYS[S.weekday(day)]}s`}!` : 'Klart!' }) : null,
      by.length ? h('div', { class: 'gr-row' }, by.map(chip)) : null,
      !x.by && would.length ? h('p', { class: 'gr-dim', text: 'Till exempel:' }) : null,
      !x.by && would.length ? h('div', { class: 'gr-row' }, would.slice(0, 10).map(chip)) : null,
      !x.by && would.some(v => v.group === 'notter') && (G.TASKS[id] || {}).kind === 'notter' ? h('p', { class: 'gr-stop is-care', text: F.CHOKE }) : null,
      !x.by && (G.TASKS[id] || {}).kind === 'notter' ? h('p', { class: 'gr-dim', text: 'Är någon allergisk? Välj vad som ska vara med under Familjen och inställningar.' }) : null,
      x.by ? null : h('div', { class: 'gr-dialog-foot' }, button({ ...other, quiet: true, act: () => { shut('sheet'); other.act(); } })),
    ]);
  }
  /** Another square, one that is not full already. */
  function change(i) {
    const key = thisWeek();
    app.change(() => { const { all } = app, first = G.firsts(all); for (let n = 0; n < 24; n++) if (!G.swap(all, key, i, Math.random) || !G.card(all, key, first).cells[i].by) break; });
    const b = $('play').querySelector(`[data-at="${i}"]`);
    if (b) { b.classList.add('is-new'); aim(b); }
  }

  // ── A dialog for the other two ───────────────────────────────────────────

  function game(title, kids) { $('game-title').textContent = title; $('game-body').replaceChildren(...kids); return open('game'); }

  // ── The wheel ────────────────────────────────────────────────────────────

  const PARTS = 10, STEP = 360 / PARTS;
  function wheel() {
    let ids = [], at = 0, busy = false;
    const disc = h('div', { class: 'gr-disc' }), hand = h('div', { class: 'gr-hand', html: '<svg viewBox="0 0 30 34" width="30" height="34"><path d="M15 32L3 8A12.5 9 0 0 1 27 8Z" fill="#d9433a" stroke="#fffdf5" stroke-width="3" stroke-linejoin="round"/></svg>' });
    const box = h('button', { type: 'button', class: 'gr-wheel', 'aria-label': 'Snurra hjulet', on: { click: () => turn() } }, disc, h('i', { class: 'gr-hub' }), hand);
    const said = h('div', { class: 'gr-wheel-said', 'aria-live': 'polite' }), go = button({ icon: 'wheel', label: 'Snurra', go: true, act: () => turn() });
    const foot = h('div', { class: 'gr-dialog-foot is-middle' }, go);
    function deal() {
      ids = G.wheel(app.all, app.today(), Math.random, PARTS);
      disc.replaceChildren(...ids.map((id, i) => h('span', { style: `--turn:${i * STEP}deg`, 'data-c': veg(id).colour }, P.vegImg(veg(id)))));
      disc.style.background = `conic-gradient(from ${-STEP / 2}deg, ${ids.map((id, i) => `${i % 2 ? '#fff6dc' : '#ffe6a6'} ${i * STEP}deg ${(i + 1) * STEP}deg`).join(', ')})`;
    }
    // Whoever shuts the box while it turns hears no more of it.
    const gone = () => !box.isConnected || !$('game').open;
    function turn() {
      if (busy) return;
      // It keeps the focus while the wheel turns.
      busy = true; go.setAttribute('aria-disabled', 'true'); said.replaceChildren(h('p', { class: 'gr-dim', text: '…' }));
      const k = Math.floor(Math.random() * PARTS), rest = (Math.random() - 0.5) * STEP * 0.6, to = at - (at % 360) + 360 * 5 - k * STEP + rest;
      const end = () => { at = to; disc.style.transform = `rotate(${at}deg)`; busy = false; go.removeAttribute('aria-disabled'); if (!gone()) tell(ids[k]); };
      if (calm()) { end(); return; }
      const a = disc.animate([{ transform: `rotate(${at}deg)` }, { transform: `rotate(${to}deg)` }], { duration: 4300, easing: 'cubic-bezier(.13, .62, .12, 1)', fill: 'forwards' });
      // It clicks by the hand for each part that goes by.
      let last = null;
      const look = () => {
        if (!busy || gone()) return;
        const m = new DOMMatrixReadOnly(getComputedStyle(disc).transform), part = Math.floor((Math.atan2(m.b, m.a) * 180 / Math.PI + 360 + STEP / 2) / STEP);
        if (last !== null && part !== last) { Sound.play('click'); hand.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-14deg)' }, { transform: 'rotate(0)' }], { duration: 120 }); }
        last = part; requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      a.finished.then(() => { a.cancel(); end(); }, () => { busy = false; });
    }
    function tell(id) {
      const v = veg(id), had = G.packets(app.all).has(id), wished = app.all.wish.includes(id), care = F.care(v);
      const wish = button({ icon: wished ? 'star' : 'wish', label: wished ? 'På listan' : app.you('Det vill vi prova', 'Det vill jag prova'), small: true, disabled: wished, act: (e, b) => { app.change(() => { if (!app.all.wish.includes(id)) app.all.wish.push(id); }); b.setAttribute('aria-disabled', 'true'); b.firstElementChild.replaceWith(icon('star')); b.lastElementChild.textContent = 'På listan'; Sound.play('right'); } });
      const line = h('p', { class: 'gr-dim', text: had ? `Det har ${app.you('ni', 'du')} ätit förut, men det var ett tag sedan.` : app.you('Det har ingen av er skrivit upp än.', 'Det har du inte skrivit upp än.') });
      said.replaceChildren(...[h('p', { class: 'gr-wheel-name' }, h('b', { text: `${v.name}!` })), line, care ? h('p', { class: 'gr-stop is-care', text: care }) : null,
        h('div', { class: 'gr-row is-middle' }, wish, button({ label: 'Läs mer', aria: `Läs mer om ${v.name.toLowerCase()}`, small: true, quiet: true, act: () => app.packet(id, { after: () => { if (G.together(app.all, app.day).has(id)) line.textContent = 'Uppskrivet.'; } }) }))].filter(Boolean));
      go.lastElementChild.textContent = 'Snurra igen';
      Sound.play('goal'); swapped();
    }
    deal();
    said.append(h('p', { class: 'gr-dim', text: `Vad ska ${app.you('ni', 'du')} smaka härnäst?` }));
    game('Smakhjulet', [box, said, foot]);
    aim(go);
  }

  // ── Guess ────────────────────────────────────────────────────────────────

  const ROUNDS = 6, SIZE = [46, 42, 38, 34, 31, 28];
  /** The piece of a picture that has most to look at, or nearly: { x, y } of its corner, in hundredths. */
  function piece(im, side) {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), seen = [];
    c.width = c.height = 100; g.drawImage(im, 0, 0, 100, 100);
    const d = g.getImageData(0, 0, 100, 100).data;
    for (let n = 0; n < 40; n++) {
      const x = Math.floor(Math.random() * (100 - side)), y = Math.floor(Math.random() * (100 - side)), sum = [0, 0, 0], sq = [0, 0, 0];
      let full = 0, all = 0;
      for (let j = y; j < y + side; j += 2) for (let i = x; i < x + side; i += 2) { const at = (j * 100 + i) * 4; all++; if (d[at + 3] < 128) continue; full++; for (let k = 0; k < 3; k++) { sum[k] += d[at + k]; sq[k] += d[at + k] ** 2; } }
      if (full / all < 0.62) continue;
      seen.push([sum.reduce((s, v, k) => s + sq[k] / full - (v / full) ** 2, 0), x, y]);
    }
    if (!seen.length) return { x: 50 - side / 2, y: 50 - side / 2 };
    seen.sort((a, b) => b[0] - a[0]);
    const [, x, y] = seen[Math.floor(Math.random() * Math.min(5, seen.length))];
    return { x, y };
  }

  /** again: it was asked for on the last page of the one before. */
  function guess(again = false) {
    const list = G.quiz(app.all, Math.random, ROUNDS), right = [];
    let round = 0, made = 0;
    const title = 'Gissa vad';
    async function ask() {
      const mine = ++made, q = list[round], v = veg(q.id), side = SIZE[round];
      const img = P.vegImg(v), frame = h('div', { class: 'gr-frame' }, img), line = h('p', { class: 'gr-guess-said', 'aria-live': 'polite', text: 'Vad är det här en bit av?' });
      let spot = { x: 50 - side / 2, y: 50 - side / 2 };
      try { spot = piece(await P.ready(P.veg(v)), side); } catch (e) { /* the middle, then */ }
      if (mine !== made) return;
      const zoom = 100 / side;
      img.style.cssText = `width:${zoom * 100}%;left:${-spot.x * zoom}%;top:${-spot.y * zoom}%`;
      const next = button({ label: round === ROUNDS - 1 ? 'Hur gick det?' : 'Nästa', icon: 'next', after: true, go: true, act: () => { round++; if (round < ROUNDS) ask(); else end(); swapped(); } });
      next.style.visibility = 'hidden';
      const options = h('div', { class: 'gr-options' }, q.options.map(id => h('button', { type: 'button', class: 'gr-btn', 'data-option': id, 'aria-label': veg(id).name, text: veg(id).shown, on: { click: (e) => { if (!stray(e)) answer(id); } } })));
      const answer = id => {
        if (options.classList.contains('is-told')) return;
        const ok = id === q.id;
        right.push(ok); options.classList.add('is-told');
        for (const b of options.children) { const is = b.dataset.option; b.classList.toggle('is-right', is === q.id); b.classList.toggle('is-wrong', is === id && !ok); if (is === q.id) b.append(h('span', { class: 'gr-square-tick' }, icon('check'))); b.setAttribute('aria-disabled', 'true'); }
        frame.classList.add('is-whole'); img.style.cssText = 'width:100%;left:0%;top:0%';
        line.textContent = ok ? `Rätt! ${v.name}.` : `Det var ${v.name.toLowerCase()}.`;
        dots.children[round].className = ok ? 'is-right' : 'is-wrong';
        Sound.play(ok ? 'right' : 'wrong');
        next.style.visibility = ''; aim(next);
      };
      const dots = h('div', { class: 'gr-rounds', role: 'img', 'aria-label': `Fråga ${round + 1} av ${ROUNDS}` }, list.map((_, i) => h('i', { class: i < right.length ? (right[i] ? 'is-right' : 'is-wrong') : i === round ? 'is-now' : null })));
      $('game-title').textContent = title;
      $('game-body').replaceChildren(dots, frame, line, options, h('div', { class: 'gr-dialog-foot is-middle' }, next));
      if (mine > 1 || again) aim(options.firstElementChild);
    }
    function end() {
      const n = right.filter(Boolean).length;
      const more = button({ icon: 'again', label: 'Spela igen', go: true, act: () => guess(true) });
      $('game-body').replaceChildren(
        h('p', { class: 'gr-big is-middle' }, h('b', { text: `${n} av ${ROUNDS}` })),
        h('p', { class: 'is-middle', text: n === ROUNDS ? app.you('Alla rätt! Ni är riktiga kännare.', 'Alla rätt! Du är en riktig kännare.') : n >= 4 ? 'Bra gissat!' : 'Det är inte lätt när man bara ser en bit.' }),
        h('p', { class: 'gr-dim is-middle', text: app.you('Vilken är ni mest nyfikna på? Tryck, så får ni veta mer.', 'Vilken är du mest nyfiken på? Tryck, så får du veta mer.') }),
        h('div', { class: 'gr-grid gr-guessed' }, list.map((q, i) => h('button', { type: 'button', class: 'gr-tile', 'data-c': veg(q.id).colour, 'aria-label': `${veg(q.id).name}, ${right[i] ? 'rätt' : 'fel'}`, on: { click: e => { if (!stray(e)) app.packet(q.id); } } }, h('span', { class: 'gr-tile-pic' }, P.vegImg(veg(q.id), { happy: right[i] })), h('span', { class: 'gr-tile-name', text: veg(q.id).shown })))),
        h('div', { class: 'gr-dialog-foot is-middle' }, button({ label: 'Stäng', quiet: true, act: () => shut('game') }), more));
      aim(more);
      if (n === ROUNDS) { Sound.play('rainbow'); root.GR_SCENE.burst($('game-body').querySelector('.gr-big').getBoundingClientRect(), 26, 150); } else Sound.play('goal');
    }
    game(title, [h('div', { class: 'gr-frame' })]);
    ask();
  }

  // ── The tab ──────────────────────────────────────────────────────────────

  const DISPLAY = ['tomat', 'banan', 'broccoli', 'blabar', 'morot', 'jordgubbar', 'majs', 'kiwi'];
  function offer(title, text, label, sign_, act, cls) {
    return h('section', { class: 'gr-card gr-offer ' + cls }, sign_, h('div', {}, h('h2', { text: title }), h('p', { class: 'gr-dim', text })), button({ label, go: true, act }));
  }
  function refresh() {
    const offers = h('div', { class: 'gr-offers' },
      offer('Smakhjulet', `Snurra och låt hjulet välja vad ${app.you('ni', 'du')} ska smaka härnäst.`, 'Snurra', h('div', { class: 'gr-offer-pic gr-disc is-small', 'aria-hidden': 'true' }, DISPLAY.map((id, i) => h('span', { style: `--turn:${i * 45}deg` }, P.vegImg(V.BY[id])))), wheel, 'is-wheel'),
      offer('Gissa vad', 'Bara en liten bit syns. Vad är det?', 'Gissa', h('div', { class: 'gr-offer-pic gr-frame', 'aria-hidden': 'true' }, P.vegImg(V.BY.rodkal)), () => guess(), 'is-guess'));
    renew($('play'), [bingo(), offers].filter(Boolean));
  }

  root.GR_PLAY = { build: a => { app = a; }, refresh, wheel, guess, piece, sign, shown };
})(window);
