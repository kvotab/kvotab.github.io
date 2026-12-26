/* ==========================================================================
   WINNETKAKORT - THE FIRST VIEW

   What there is to choose from: the day's cards at the top, once somebody
   has practised; the settings; the piles in their groups; and the bar at the
   foot with what is chosen. Who is practising is chosen here too.

   Mina framsteg, further down on the same view, has a file of its own
   (winnetkakort-progress.js).
   ========================================================================== */

const WK_HOME = (() => {
  'use strict';

  const S = WK_SETS, P = WK_PLAN, K = WK_KEEP, D = WK_DRAW;
  const $ = id => document.getElementById(id);
  const esc = kvotEscapeHtml;
  const pct = (n, of) => (of ? Math.round((1000 * n) / of) / 10 : 0);
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  /* ── The day's cards ─────────────────────────────────────────────────── */

  /** What the day's round is made of, in words. */
  function dayText(day) {
    const n = day.facts.length;
    if (!n) return 'Allt du har övat på sitter, och inget behöver repeteras i dag.';
    const parts = [
      day.ova && count(day.ova, 'svårt', 'svåra'), day.nara && `${day.nara} på gång`,
      day.rep && `${day.rep} att repetera`, day.nya && `${count(day.nya, 'nytt', 'nya')} ur ${WK.setOf(day.pile).title}`,
    ].filter(Boolean);
    const last = parts.pop();
    return `${n} kort: ${parts.length ? `${parts.join(', ')} och ${last}` : last}.`;
  }

  /** How far the day has come, as a line: "I dag: 12 av 20 kort · 4 dagar i rad". */
  function goalText() {
    const { days } = WK.profile(), { goal } = WK.settings(), today = WK.today();
    const n = days[today] ? days[today].n : 0;
    const row = P.inARow(days, today);
    const now = !goal ? `I dag: ${n} kort` : n >= goal ? `I dag: ${n} kort – målet är nått!` : `I dag: ${n} av ${goal} kort`;
    return row > 1 ? `${now} · ${row} dagar i rad` : now;
  }

  /** The last seven days as dots, today last with the day's goal around it. */
  function weekHtml() {
    const { days } = WK.profile(), { goal } = WK.settings(), today = WK.today();
    const week = P.lastDays(days, today, goal);
    const part = goal ? Math.min(1, week[6].n / goal) : week[6].level / 3;
    const dots = week.map(d => `<span class="wk-day${d.day === today ? ' wk-day-now' : ''}" data-level="${d.level}" title="${esc(`${P.dayName(d.day)}: ${d.n} kort`)}">
        <span class="wk-day-dot"${d.day === today ? ` style="--part:${pct(part, 1)}%"` : ''}></span>${P.WEEKDAYS[P.weekday(d.day)][0]}</span>`).join('');
    const said = week.map(d => `${P.WEEKDAYS[P.weekday(d.day)]} ${d.n}`).join(', ');
    return `<div class="wk-week" role="img" aria-label="${esc(`Kort de senaste sju dagarna: ${said}`)}">${dots}</div>`;
  }

  const goalHtml = () => `${weekHtml()}<p class="wk-goal-text">${esc(goalText())}</p>`;

  function renderToday() {
    const box = $('wk-today');
    const known = WK.practised();
    box.hidden = !known;
    /* What a Winnetka card is, for whoever has not practised yet. */
    $('wk-lead').hidden = known;
    if (!known) return;
    const left = WK_ROUND.unfinished(), day = WK.dayRound();
    const { days } = WK.profile(), { goal } = WK.settings();
    const enough = goal && days[WK.today()] && days[WK.today()].n >= goal;
    $('wk-goon').hidden = !left;
    if (left) $('wk-goon-text').textContent = `Du har ${left.left} kort kvar i ${left.title}.`;
    $('wk-day-text').textContent = dayText(day);
    const go = $('wk-day-go');
    go.hidden = !day.facts.length;
    go.textContent = enough ? 'Öva lite till' : 'Öva dagens kort';
    /* One button in colour: what is begun comes before what is new. */
    go.classList.toggle('wk-btn-go', !left);
    $('wk-goal').innerHTML = goalHtml();
  }

  /* ── The piles ───────────────────────────────────────────────────────── */

  const selected = new Set();

  function example(set) {
    const f = set.facts[Math.floor(set.facts.length * 0.6)] || set.facts[0];
    return f ? D.asked(S.question(f, f.kind === 'op' ? f.form0 : 'text'), WK.settings().signs) : '';
  }

  function tileHtml(set, next) {
    const n = set.facts.length;
    let kan = 0, nara = 0;
    for (const f of set.facts) {
      const st = WK.statusOf(f.key);
      if (st === 'kan') kan++;
      else if (st === 'nara') nara++;
    }
    const { best, minute } = WK.profile();
    const real = WK.isReal(set.id), all = real && kan === n && n > 0;
    const meta = [`${n} kort`, real && kan && `${kan} kan`, best[set.id] && `rekord ${WK.mmss(best[set.id])}`, minute[set.id] && `${minute[set.id]} på en minut`].filter(Boolean).join(' · ');
    return `<button type="button" class="wk-tile" data-set="${esc(set.id)}" aria-pressed="${selected.has(set.id)}" data-on-click="wk:toggle">
        <span class="wk-tile-band" aria-hidden="true"></span>
        ${set.id === next ? '<span class="wk-tile-next">Nästa</span>' : ''}
        <span class="wk-tile-title">${esc(set.title)}${all ? ' <span class="wk-tile-star" role="img" aria-label="hela högen sitter">★</span>' : ''}</span>
        <span class="wk-tile-eg">${esc(example(set))}</span>
        ${real ? `<span class="wk-meter" aria-hidden="true"><span class="wk-meter-kan" style="width:${pct(kan, n)}%"></span><span class="wk-meter-nara" style="width:${pct(nara, n)}%"></span></span>` : ''}
        <span class="wk-tile-meta">${esc(meta)}</span>
        <span class="wk-tile-tick" aria-hidden="true"></span>
      </button>`;
  }

  /* A pile of one's own, with what can be done to it under it. */
  function ownTileHtml(set) {
    const button = (action, text) => `<button type="button" class="wk-btn wk-btn-quiet" data-set="${esc(set.id)}" data-on-click="${action}">${text}</button>`;
    return `<div class="wk-owntile">${tileHtml(set)}<div class="wk-ownbar">${button('wk:editPile', 'Ändra')}${button('wk:sharePile', 'Dela')}${button('wk:dropPile', 'Ta bort')}</div></div>`;
  }

  function groupHtml(g, tiles, foot = '') {
    const shut = WK.profile().folded.includes(g.id);
    const facts = new Set(g.sets.filter(s => WK.isReal(s.id)).flatMap(s => s.facts.map(f => f.key)));
    const kan = [...facts].filter(key => WK.statusOf(key) === 'kan').length;
    return `<section class="wk-group" style="--wk-c: var(--wk-${g.color})" aria-labelledby="wk-g-${g.id}">
        <div class="wk-group-head">
          <h2 id="wk-g-${g.id}"><button type="button" class="wk-fold" aria-expanded="${!shut}" aria-controls="wk-gb-${g.id}" data-group="${g.id}" data-on-click="wk:fold">${esc(g.title)}</button></h2>
          ${g.grade ? `<span class="wk-grade">${esc(g.grade)}</span>` : ''}${kan ? `<span class="wk-group-sum">${kan} av ${facts.size} kan</span>` : ''}
        </div>
        <div class="wk-group-body" id="wk-gb-${g.id}"${shut ? ' hidden' : ''}>
          <p class="wk-group-desc">${esc(g.desc)}</p>
          ${tiles ? `<div class="wk-tiles">${tiles}</div>` : ''}${foot}
        </div>
      </section>`;
  }

  function ownGroupHtml() {
    const sets = WK.ownPiles();
    return groupHtml({
      id: 'egna', title: 'Mina högar', color: 'accent', grade: '', sets,
      desc: 'Högar du skriver själv: läxan, talen i boken eller frågor vars svar är ett tal. Alla som övar här ser dem.',
    }, sets.map(ownTileHtml).join(''), '<button type="button" class="wk-btn wk-newpile" id="wk-newpile" data-on-click="wk:newPile">＋ Ny hög</button>');
  }

  function renderGroups() {
    const sets = [WK.HARD, WK.REPEAT].map(WK.setOf);
    for (const s of sets) if (!s.facts.length) selected.delete(s.id);
    for (const id of selected) if (!WK.setOf(id)) selected.delete(id);
    const gathered = sets.filter(s => s.facts.length);
    const next = WK.practised() ? WK.nextPile() : '';
    const own = ownGroupHtml(), mine = WK.ownPiles().length > 0;
    $('wk-groups').innerHTML = (gathered.length ? groupHtml({
      id: 'hard', title: 'Att öva på', color: 'accent', grade: '', sets: gathered,
      desc: 'Korten som hamnade i Öva mer-högen senast, och de du kan men inte har sett på ett tag. Från alla högar.',
    }, gathered.map(s => tileHtml(s)).join('')) : '')
      + (mine ? own : '') + S.GROUPS.map(g => groupHtml(g, g.sets.map(s => tileHtml(s, next)).join(''))).join('') + (mine ? '' : own);
  }

  function fold(el) {
    const { folded } = WK.profile(), id = el.dataset.group;
    const shut = !folded.includes(id);
    if (shut) folded.push(id); else folded.splice(folded.indexOf(id), 1);
    WK.save();
    el.setAttribute('aria-expanded', String(!shut));
    $(`wk-gb-${id}`).hidden = shut;
  }

  /* Tiles are drawn in pile order; the selection is listed the same way. */
  const selectedIds = () => [WK.HARD, WK.REPEAT, ...WK.store().own.map(o => o.id), ...S.allSets.map(s => s.id)].filter(id => selected.has(id));

  function renderSelection() {
    const ids = selectedIds(), facts = WK.factsOf(ids), per = WK.settings().count;
    let text = 'Välj en eller flera högar att öva på.';
    if (ids.length) {
      const names = ids.map(id => WK.setOf(id).title);
      text = `${names.length <= 3 ? names.join(', ') : `${names.length} högar`} · ${facts.length} kort`;
      if (per === K.MINUTE) text += ' · en minut';
      else if (per && facts.length > per) text += ` · ${per} åt gången`;
    }
    $('wk-selbar-text').textContent = text;
    $('wk-start').disabled = !facts.length;
    $('wk-print-btn').disabled = !facts.length;
    $('wk-clear').hidden = !ids.length;
  }

  /** Choose this pile and nothing else, and show it: a group that is closed is opened. */
  function select(id) {
    selected.clear();
    selected.add(id);
    renderGroups();
    renderSelection();
    const tile = document.querySelector(`.wk-tile[data-set="${id}"]`);
    const shut = tile && tile.closest('.wk-group-body[hidden]');
    if (shut) fold(document.querySelector(`.wk-fold[aria-controls="${shut.id}"]`));
    if (tile) { tile.scrollIntoView({ block: 'center' }); tile.focus({ preventScroll: true }); }
  }

  /* ── Who practises, and the settings ─────────────────────────────────── */

  function renderWho() {
    const { profiles, current } = WK.store();
    $('wk-who').innerHTML = Object.entries(profiles)
      .map(([id, p]) => `<option value="${esc(id)}"${id === current ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
    if (renamed !== current) showRename(false);
    $('wk-rename-btn').textContent = `Byt namn på ${WK.profile().name}`;
    for (const [id, text] of [['wk-reset', 'Nollställ framstegen för'], ['wk-remove', 'Ta bort']]) {
      WK.disarm($(id));
      $(id).textContent = `${text} ${WK.profile().name}`;
    }
    $('wk-remove').hidden = Object.keys(profiles).length < 2;
  }

  function renderSettings() {
    const st = WK.settings();
    for (const input of document.querySelectorAll('#wk-settings input[type=radio]')) input.checked = String(st[input.name]) === input.value;
    for (const input of document.querySelectorAll('#wk-settings input[type=checkbox]')) input.checked = !!st[input.name];
    /* Turning by itself is about answers that are written. */
    $('wk-direkt').hidden = st.mode !== 'skriv';
    const parts = [
      st.mode === 'skriv' ? 'Skriv svaret' : 'Vänd kortet',
      st.limit ? `snabbt inom ${st.limit} s` : 'ingen tidsgräns',
      st.count === K.MINUTE ? 'en minut' : st.count ? `${st.count} kort per omgång` : 'hela högen',
    ];
    const look = WK.profile().look;
    if (look !== CARD_LOOKS.DEFAULT) parts.push(CARD_LOOKS.label(look));
    $('wk-settings-sum').textContent = parts.join(' · ');
    /* The picker, its little cards in the chosen signs - made again only when
       those change, so the tile just pressed keeps the focus - and the page
       in the look. */
    const picker = $('wk-looks');
    if (picker.dataset.signs !== st.signs) {
      picker.innerHTML = CARD_LOOKS.pickerHtml(look, 'wk:look', `7 ${S.SIGNS[st.signs]['*']} 8`);
      picker.dataset.signs = st.signs;
    } else {
      CARD_LOOKS.markPicked(picker, look);
    }
    CARD_LOOKS.apply(look);
  }

  function settingChanged(name) {
    renderSettings();
    renderSelection();
    if (['count', 'goal'].includes(name)) renderToday();
    if (name === 'signs') renderGroups();
    if (['signs', 'goal'].includes(name)) WK_PROGRESS.render();
  }

  function addPerson() {
    const name = K.tidy($('wk-newwho').value);
    if (!name) { $('wk-newwho').focus(); return; }
    const store = WK.store();
    const id = K.nextId('p', Object.keys(store.profiles), !!store.mark);
    store.profiles[id] = K.newProfile(name);
    choosePerson(id);
    showNewPerson(false);
    $('wk-who').focus();
  }

  function choosePerson(id) {
    if (!WK.store().profiles[id]) return;
    WK.store().current = id;
    WK.save();
    WK.applySettings();
    WK_PROGRESS.start();
    render();
  }

  /* A name is asked for where its button is: the field takes the button's place. */
  function showField(box, button, on, value = '') {
    $(box).hidden = !on;
    $(button).hidden = on;
    if (!on) return;
    const input = $(box).querySelector('input');
    input.value = value;
    input.focus();
    input.select();
  }

  const showNewPerson = on => showField('wk-newperson', 'wk-newperson-btn', on);
  const cancelPerson = () => { showNewPerson(false); $('wk-newperson-btn').focus(); };

  /* Whose name is being written. It is not to become that of whoever is in their place when another tab has taken them away. */
  let renamed = '';
  function showRename(on) {
    renamed = on ? WK.store().current : '';
    showField('wk-rename', 'wk-rename-btn', on, WK.profile().name);
  }
  const cancelRename = () => { showRename(false); $('wk-rename-btn').focus(); };

  function renamePerson() {
    if (renamed !== WK.store().current) return; // the press by which it was found that they have been taken away
    const name = K.tidy($('wk-called').value);
    if (!name) { $('wk-called').focus(); return; }
    WK.profile().name = name;
    WK.save();
    cancelRename();
    renderWho();
  }

  function nameKey(e, done, cancel) {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    if (e.key === 'Enter') done(); else cancel();
  }

  /* ── The view ────────────────────────────────────────────────────────── */

  let drawn = ''; // the day the view was drawn for

  function render() {
    drawn = WK.today();
    renderWho();
    renderSettings();
    renderToday();
    renderGroups();
    renderSelection();
    WK_PROGRESS.render();
  }

  /* Where the view was when a round was begun, to come back to it: how far it
     was scrolled, and the button that was pressed. */
  let left = null;

  function leave() {
    if ($('wk-home').hidden) return;
    const el = document.activeElement;
    left = { top: $('wk-scroll').scrollTop, focus: el && el.id && $('wk-home').contains(el) ? el.id : '' };
  }

  function comeBack() {
    if (!left) return;
    $('wk-scroll').scrollTop = left.top;
    const el = left.focus && $(left.focus);
    if (el && !el.disabled && el.getClientRects().length) el.focus({ preventScroll: true });
    else $('wk-home').focus({ preventScroll: true });
    left = null;
  }

  function init() {
    registerActions({
      'wk:toggle': (e, el) => {
        const id = el.dataset.set;
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        el.setAttribute('aria-pressed', String(selected.has(id)));
        renderSelection();
      },
      'wk:clear': () => { selected.clear(); renderGroups(); renderSelection(); },
      'wk:start': () => WK_ROUND.start(selectedIds()),
      'wk:fold': (e, el) => fold(el),
      'wk:letGo': () => { WK.profile().round = null; WK.save(); renderToday(); $('wk-day-go').focus({ preventScroll: true }); },
      /* A look is each person's own. */
      'wk:look': (e, el) => {
        if (!CARD_LOOKS.valid(el.dataset.look)) return;
        WK.profile().look = el.dataset.look;
        WK.save();
        renderSettings();
      },
      'wk:who': (e, el) => choosePerson(el.value),
      'wk:newPerson': () => showNewPerson(true),
      'wk:addPerson': () => addPerson(),
      'wk:cancelPerson': () => cancelPerson(),
      'wk:newNameKey': e => nameKey(e, addPerson, cancelPerson),
      'wk:renamePerson': () => showRename(true),
      'wk:saveName': () => renamePerson(),
      'wk:cancelRename': () => cancelRename(),
      'wk:renameKey': e => nameKey(e, renamePerson, cancelRename),
      'wk:resetPerson': (e, el) => {
        const p = WK.profile();
        if (!WK.armed(el, `Tryck igen för att radera allt för ${p.name}${WK.everywhere()}`)) return;
        const { name, look, settings } = p;
        WK.store().profiles[WK.store().current] = { ...K.newProfile(name, settings), look };
        WK.save();
        render();
        notifyUser(`Framstegen för ${name} är raderade.`, { tone: 'success' });
      },
      'wk:removePerson': (e, el) => {
        const { profiles, current } = WK.store(), { name } = WK.profile();
        if (Object.keys(profiles).length < 2 || !WK.armed(el, `Tryck igen för att ta bort ${name}${WK.everywhere()}`)) return;
        delete profiles[current];
        choosePerson(Object.keys(profiles)[0]);
        notifyUser(`${name} är borttagen.`, { tone: 'success' });
      },
    });
    $('wk-home').tabIndex = -1;
  }

  return { init, render, drawnOn: () => drawn, renderSettings, settingChanged, goalHtml, selectedIds, select, leave, comeBack };
})();
