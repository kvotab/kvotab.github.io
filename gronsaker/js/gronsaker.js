/* ==========================================================================
   GRÖNSAKSLANDET (gronsaker.html)

   A family writes down which vegetables, fruits, berries, nuts and seeds each
   of them has eaten, and a garden grows from it. One person can do it for all,
   with a phone in one hand.

   This script holds the state and is the only one that changes it: every
   change goes through change(), which keeps it (GR_STORE.save) and lets
   everything on the page follow. take() is the way in for a state that comes
   from elsewhere: the same page in another window, the family's other phones,
   or a file.

     gronsaker-veg     the sorts, their kinds, groups and colours; dishes. A
                       "veg" is one of them in all the scripts, a pear too
     gronsaker-facts   when each is in season, and what is told of it
     gronsaker-text    the reader of words, lists and sentences
     gronsaker-store   what is remembered
     gronsaker-safe    copies of it, for when something has gone by mistake
     gronsaker-game    what comes of it: rainbow, clover, drops, packets, card,
                       week
     gronsaker-brush, -art, -art-fruit, -animals, -garden, -pictures   what is
                       drawn
     gronsaker-scene   the garden at the top of the day
     gronsaker-day     the day, where things are noted
     gronsaker-bars    who the next press is for, and what the last one did
     gronsaker-week, -packets, -play   the other tabs
     gronsaker-year    a month and a year, and the calendar that a day is
                       chosen in
     gronsaker-paper   what goes on the door of the refrigerator
     gronsaker-boxes   the first time, the family, settings, the things
     gronsaker-keep    to a file and from one, a table, the copies
     gronsaker-example somebody else's garden, to look at before one has any
     gronsaker-sound   what is heard, for whoever wants to
     gronsaker-family  the same garden on several phones; it comes in by link
   ========================================================================== */
const GR = (function () {
  'use strict';

  const { $, h, open, shut, toast, names, count, say, aim, lost, bared } = GR_DOM;
  const S = GR_STORE, G = GR_GAME, P = GR_PICS, Safe = GR_SAFE, Scene = GR_SCENE, Day = GR_DAY, Bars = GR_BARS, Boxes = GR_BOXES, Keep = GR_KEEP, Sound = GR_SOUND;
  const TABS = ['today', 'week', 'packets', 'play'], PANEL = { week: GR_WEEK, packets: GR_PACKETS, play: GR_PLAY };
  const ANIMALS = P.ANIMALS.map(a => a.id);

  let all = S.fresh(), day = S.today(), tab = 'today', stands = null, told = true, refused = false, noted = false, trial = false;

  // ── Kept ─────────────────────────────────────────────────────────────────

  const GAME = 'gronsaker';            // what the family's other phones know this page by
  // A browser that has been told to keep nothing may not even let one ask.
  const STORAGE = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const stored = () => { try { return STORAGE.getItem(S.KEY); } catch (e) { return null; } };
  let known = null, broken = false;    // the text that this page read or wrote last, and whether it could not be read

  /** What the browser has. A text that cannot be read is put aside as it is: whatever is noted next would be written over it. */
  function load() {
    known = stored();
    const kept = S.read(known, ANIMALS);
    broken = kept.broken;
    if (broken) Safe.aside.put(STORAGE, known, S.KEY);
    return kept.all;
  }
  /**
   * The same page in another window may have written something down since. This
   * one is told of it, but not at once, and on a phone a page that nobody sees
   * is asleep: before anything is changed here it goes on from what is there.
   * (What the browser had no room for is only here, and is not to be lost.)
   * What is there but cannot be read takes no good garden's place: this page
   * writes down again what it has.
   */
  function catchUp() {
    if (trial || stored() === known) return false;
    const more = refused && all, next = load();
    if (broken && all.family.length) { save(); return false; }
    take(more ? S.merge(next, more) : next, { keep: more });
    return true;
  }
  /** When the browser will keep nothing, a line says so for as long as it is so: whoever goes on noting in the belief that it is kept loses the day. */
  function save() {
    if (trial) return;
    refused = !S.save(STORAGE, all);
    if (!refused) known = stored();
    $('refused').hidden = !refused;
    app.phones.changed(GAME);
  }
  /** Changes something that nobody has eaten: a name, a wish, a choice. */
  function change(fn, o = {}) {
    forget();
    const late = catchUp(), aims = () => all.family.map(m => S.goal(all, m)).join(), was = aims();
    fn(); save();
    // Whoever is at their goal because it has been moved did not get there by the next press, which may be about somebody else.
    if (stands && aims() !== was) stands.done = G.goals(all, day).filter(g => g.done).map(g => g.id);
    if (late) follow(); else if (!o.quiet) refresh(o);
  }

  /*
    Some things no press brings back: somebody in the family goes, or a sort of
    their own, or all of it, or a file or an earlier copy is laid in. The page
    keeps a copy of how it was before (gronsaker-safe.js), and the line that
    says that it was done has an Ångra, until something else is changed here.
    What has come from the family's other phones meanwhile is not to be undone:
    then what went is laid together with it.
  */
  let undoing = null;                  // takes that line away
  const forget = () => { if (undoing) undoing(); undoing = null; };
  /** All that is the family's, to be held against how it is a while later. */
  const ours = () => JSON.stringify([all.family, all.days, all.own, all.dishes, all.dished, all.taste, all.wish, all.off, all.per]);
  /** fn changes it, by change() or take(). o: { said, the line; why, what the copy is called, if there is to be one; adds: nothing went, something came }. */
  function away(fn, o) {
    catchUp();
    const was = JSON.stringify(all), there = trial, copy = o.why && all.family.length && !trial ? Safe.before(was, o.why) : null;
    fn();
    if (trial !== there) return;       // (the last of them was taken out of the example, and with that it is over)
    Bars.hide();                       // the strip lies where the line will: there is one Ångra, for what was done last
    if (copy) copy.then(() => { Keep.rescue(); Boxes.copied(); });
    // (What has been added to a garden that several phones have is with the others already.)
    if (o.adds && app.shared()) { toast(o.said); return; }
    const is = ours();
    undoing = toast(o.said, null, { label: 'Ångra', act: () => {
      undoing = null; catchUp();
      const then = S.read(was, ANIMALS).all;
      take(o.adds || ours() === is ? S.back(all, then) : S.merge(all, then), { keep: true });
      Sound.play('back'); say('Ångrat');
      if (lost()) aim($('tab-' + tab));
    } });
  }

  // ── What was eaten ───────────────────────────────────────────────────────

  /**
   * Notes or takes back. list: [{ who, id, on }]. What was in fact changed is
   * put back by the undo that is given to the strip. Everything the press can
   * have brought about is looked for a moment later, when the vegetable is on
   * its way: with years of notes that takes a while on a phone.
   *
   *   o.day      another day than the one that is open. The page stays where it
   *              is, and nothing moves in the garden
   *   o.also     what else is to be remembered of it, and o.back what puts that
   *              back; both get the state
   *   o.from     where it was pressed
   *   o.tile     on a tile among the others
   *   o.many     a sentence or a dish: when all of it stood there, that is said
   *   o.silent   without the strip
   */
  function note(list, o = {}) {
    forget(); catchUp();
    if (!stands) tell();               // before the very first one nobody has looked how things stand
    const on = o.day || day, open = on === day;
    // (Somebody, or a sort of their own, may have been taken away in another window.)
    const sound = list.filter(c => S.veg(all, c.id) && all.family.some(m => m.id === c.who));
    // A sort is new when the family has some days behind it; before that everything is.
    const had = Object.keys(all.days).length > 3 ? G.packets(all) : null, before = open ? null : G.stands(all, on);
    // Ångra puts each sort back as it was for each of them, whatever has been pressed in the strip since. (But not what another phone has changed: take().)
    const was = [...new Set(sound.map(c => c.id))].flatMap(id => all.family.map(m => ({ who: m.id, id, on: S.has(all, on, m.id, id) })));
    if (!o.silent) back = { day: on, was };
    const done = sound.filter(c => S.put(all, on, c.who, c.id, c.on !== false));
    if (o.also) o.also(all);
    const dishes = () => JSON.stringify(Object.entries(all.dished).sort()), left = o.back && dishes(), also = o.back && (() => { if (dishes() === left) o.back(all); });
    if (o.also || done.length) save();
    if (!done.length) { if (o.many) toast('Det är redan uppskrivet.'); return; }
    noted = true;
    const given = done.filter(c => c.on !== false), ids = [...new Set(given.map(c => c.id))];
    // From where it was pressed to whoever ate it: a few of them if they are many.
    let wait = -1;
    if (open) ids.slice(0, 6).forEach((id, i) => {
      const who = given.filter(c => c.id === id).map(c => c.who), v = S.veg(all, id), fly = () => Scene.feed(who, v, o.from);
      if (i) setTimeout(fly, i * 110); else wait = fly();
    });
    refresh({ wait });
    if (!o.silent) {
      const undo = () => { note(was, { silent: true, day: on, also }); Bars.hide(); bared(); Sound.play('back'); say('Ångrat'); };
      // Several that went to the same ones, as a dish does, can be given and taken in the strip like a single one.
      const whom = id => sound.filter(c => c.id === id).map(c => c.who).sort().join(), same = ids.every(id => whom(id) === whom(ids[0]));
      Bars.given({ ids: ids.length ? ids : [done[0].id], day: on, to: same ? null : all.family.map(m => m.id).filter(m => given.some(c => c.who === m)), undo, tile: o.tile });
    } else Bars.refresh();
    if (given.length) Sound.play('crunch', wait); else Sound.play('back');
    const fresh = had ? ids.filter(id => !had.has(id)) : [];
    setTimeout(() => tell(fresh.filter(id => all.family.some(m => S.has(all, on, m.id, id))), before && { day: on, was: before }), Math.max(0, wait) + 60);
  }
  let back = null;                     // what the last Ångra puts back: { day, was }
  /** A press on a tile: for everybody who is ticked. */
  function press(id, from, tile = false) {
    const who = S.here(all), without = who.filter(m => !S.has(all, day, m, id)), on = without.length > 0;
    note((on ? without : who).map(m => ({ who: m, id, on })), { from, tile });
  }
  /** A press on a head in the strip: what it is about, one sort or a whole dish, for that one alone. */
  function turn(who, ids, on) {
    const pic = [...document.querySelectorAll('.gr-given-pic, .gr-given-text')].find(e => e.offsetWidth), give = !ids.every(id => S.has(all, on, who, id)), what = ids.length > 1 ? `${ids.length} sorter` : S.veg(all, ids[0]).name;
    note(ids.map(id => ({ who, id, on: give })), { day: on, from: pic && pic.getBoundingClientRect(), silent: true });
    say(`${what} ${Bars.told(ids.length, all.family.map(m => m.id).filter(m => ids.every(id => S.has(all, on, m, id))), on)}`);
  }
  /** The strip for something that was noted before. */
  const showGiven = id => Bars.given({ ids: [id], day, undo: null, said: `${S.veg(all, id).name}: vem åt?` });

  /** Is somebody in the middle of something: a box is open, or something is half written? */
  const busy = () => !!document.querySelector('dialog[open]') || (tab === 'today' && Day.busy()) || Boxes.begun();
  /**
   * Is the page to stay as it is for now, though something has come from another phone? So it is while somebody presses
   * or has just pressed, and in the middle of a sentence, a dish, a game, a question or a name. Not when the settings
   * are open, for there the phones are brought together, nor for what has been left lying for two minutes, nor on the
   * first page: the garden comes in place of what has been begun there.
   */
  function hands() {
    const still = GR_DOM.idle(), on = GR_DOM.writing();
    return still < 1500 || (still < 120000 && all.family.length > 0 && (GR_DOM.held() || (tab === 'today' && Day.busy()) || !!document.querySelector('#gr-game[open], #gr-animals[open], #gr-ask[open], #gr-sheet[open] .gr-btn-go') || (!!on && on.matches('#gr-settings input'))));
  }

  /*
    What has come to the garden has a box of its own, and a box that opens in
    the middle of a row of presses is in the way: it comes when nobody has
    pressed anything for a while, the strip with its heads and Ångra has gone
    again, no other box is open and nothing is half written.
  */
  const PAUSE = 1600;
  let coming = [], asks = 0;
  function present() {
    clearTimeout(asks);
    if (!coming.length) return;
    if (GR_DOM.idle() < PAUSE || GR_DOM.held() || document.hidden || !$('given').hidden || busy()) { asks = setTimeout(present, 200); return; }
    // What was taken back in the meantime has not come after all, and another window may have told of it.
    catchUp();
    coming = untold(G.things(G.points(all)).map(t => t.id));
    if (!coming.length) return;
    const id = coming.shift();
    all.seen.push(`${THING}:${id}`); save();
    Boxes.newThing(id); Sound.play('thing');
    present();
  }
  /*
    Each phone tells of each thing once, also of one that came by what was
    noted on another. So it remembers which it has told of, and before that
    that it does remember: a phone that does not has just met the family, or
    read a file, and finds the garden as it is. Of many at once the last few
    are told. One that has gone again is forgotten.
  */
  const THING = 'sak', FEW = 3;
  function untold(things) {
    const had = s => all.seen.includes(s), as = id => `${THING}:${id}`, tell = had(THING) ? things.filter(id => !had(as(id))).slice(-FEW) : [];
    const seen = [...all.seen.filter(s => s.split(':')[0] !== THING), THING, ...things.filter(id => !tell.includes(id)).map(as)];
    if (seen.length !== all.seen.length || !seen.every(had)) { all.seen = seen; save(); }
    return tell;
  }

  /** The bingo card that a press on a day has to do with: a day of last week fills last week's. */
  function plate(on) {
    const now = S.today(), w = S.week(on);
    return w.key === S.week(now).key ? 'veckans bricka' : w.key === S.week(S.plus(now, -7)).key ? 'förra veckans bricka' : `brickan för vecka ${w.week}`;
  }
  /** The kinds of a day in words: "grönsaker, bär och frön". Of the last one it is said which of the two it was. */
  function kindsOf(d) {
    const word = k => (k !== 'notter' ? GR_VEG.KINDS.find(x => x.id === k).whole.toLowerCase() : [...d.set].map(id => S.veg(all, id)).filter(v => v.kind === k).every(v => v.group === 'fron') ? 'frön' : 'nötter');
    return names(d.kinds.map(word)).replace(/^./, c => c.toUpperCase());
  }
  const clover = n => h('span', { class: 'gr-clover', html: P.clover(Array(n).fill(true)) });
  /** Some of them have reached their goal on a day, or with it the goal of its week. */
  function reached(list, on) {
    const now = S.today(), n = S.goal(all, list[0]), who = names(list.map(m => m.name)), goal = list.length > 1 ? 'sina mål' : 'sitt mål', alone = all.family.length === 1;
    if (S.weekly(all)) {
      const w = S.week(on), late = w.key !== S.week(now).key, many = n === 1 ? 'en sort' : `${count(n)} olika sorter`;
      if (alone) return `${late ? `Målet för vecka ${w.week}` : 'Veckans mål'} är nått: ${many}!`;
      return late ? `${who} nådde ${goal} för vecka ${w.week}!` : `${who} har nått ${goal} för veckan!`;
    }
    const when = Scene.dayWhen(on, now);
    return alone ? `Målet är nått: ${count(n)} ${n === 1 ? 'sort' : 'sorter'} ${when}!` : `${who} ${on === now ? `har nått ${goal}` : `nådde ${goal} ${when}`}!`;
  }
  /**
   * Says what a press has brought about, the greatest first and never more than
   * two things. far: { day, was }, when it was about another day than the one
   * that is open: then it is said, and the garden is left alone.
   */
  function tell(fresh = [], far = null) {
    if (!all.family.length) { stands = null; coming = []; return; }       // no garden: nothing stands in it, and nothing is to be remembered of it
    const on = far ? far.day : day, was = far ? far.was : stands, is = G.stands(all, on);
    if (far) stands = stands && G.stands(all, day); else stands = is;
    coming = untold(is.things);
    if (coming.length) { clearTimeout(asks); asks = setTimeout(present, 200); }
    if (!was || !(far || told)) { told = true; return; }
    const news = G.news(was, is), one = k => news.find(n => n.kind === k), who = news.filter(n => n.kind === 'goal').map(n => n.id), leaves = (one('clover') || {}).id;
    const cheer = (...of) => { if (!far) Scene.cheer(...of); };
    if (one('card')) { toast(`Hela ${plate(on)} är full! Alla sexton rutor.`); cheer(); Sound.play('rainbow'); }
    else if (one('row')) { toast(`Bingo! En hel rad på ${plate(on)}.${all.seen.includes('lek') ? '' : ' Den ligger under Lek.'}`); cheer(); Sound.play('row'); }
    else if (one('rainbow')) { toast('Hela regnbågen! Alla fem färgerna på en dag.'); cheer(); Sound.play('rainbow'); }
    else if (leaves === G.KINDS.length) { toast(`Fyrklöver! ${kindsOf(G.day(all, on))} på samma dag.`, clover(leaves)); cheer(null, 'clover'); Sound.play('rainbow'); }
    else if (who.length) { const list = who.map(id => all.family.find(m => m.id === id)); toast(reached(list, on), P.headImg(list[0].animal, 'gr-mini')); Sound.play('goal'); }
    else if (leaves) { toast(`Treklöver! ${kindsOf(G.day(all, on))} på samma dag.`, clover(leaves)); cheer(null, 'clover'); Sound.play('goal'); }
    else if (fresh.length) { const v = S.veg(all, fresh[0]); toast(fresh.length > 1 ? `${count(fresh.length).replace(/^./, c => c.toUpperCase())} nya fröpåsar!` : `Ny sort! ${v.name} har fått en egen fröpåse.`, P.vegImg(v, { happy: all.set.faces })); Sound.play('goal'); }
    // (A single square says nothing to whoever has not seen a card yet.)
    else if (one('square') && all.seen.includes('lek')) { const c = G.card(all, S.week(on).key).cells[one('square').id]; toast(`En ruta till på ${plate(on)}: ”${c.text}”.`); }
    who.forEach((id, i) => setTimeout(() => cheer(id), 250 * i));
    if (tab !== 'today') PANEL[tab].refresh();
  }

  // ── Who, and which day ───────────────────────────────────────────────────

  /**
   * With everybody ticked, a press on one means that one alone; after that each
   * press adds one or takes one away. When something has been noted since, the
   * next one is about somebody else: first what Elsa ate and then what Nils
   * did, not what both of them had.
   */
  function select(id) {
    if (all.family.length < 2) return;
    change(() => {
      const on = all.here.includes(id);
      all.here = on && all.here.length === 1 ? [] : noted ? [id] : on ? all.here.filter(x => x !== id) : [...all.here, id];
      if (all.here.length === all.family.length) all.here = [];
      if (!all.seen.includes('valj')) all.seen.push('valj');
    });
    noted = false;
    Bars.hide(); Sound.play('tick');
    say(`Nästa tryck gäller ${Day.toWhom(S.here(all))}`);
  }
  const selectAll = () => { change(() => { all.here = []; }); Sound.play('tick'); say('Nästa tryck gäller alla'); };

  function setDay(key) {
    const now = S.today();
    if (!S.isDay(key) || key > now) key = now;
    if (key === day) return;
    day = key; stands = null; told = false;
    Bars.hide(); Day.tidy();
    refresh({ anew: true }); tell();
    const n = Scene.dayName(day, now);
    say(n.name ? `${n.name}, ${n.date}` : n.date);
  }
  /*
    Breakfast was perhaps about one of them, or somebody noted what they forgot
    yesterday. Whoever takes up the phone at supper means everybody, and today:
    so it is after a while out of sight, and on a new day. A short look at
    something else changes nothing, and nor does half an hour when a box is
    open or something is half written. Where somebody has said that they
    mostly note for one of them on this phone, it is that one instead of
    everybody; the next press on another head then means that one alone.
  */
  const AWAY = 30 * 60000, LEFT = 'gronsaker.left';
  const leave = () => { if (trial) return; try { STORAGE.setItem(LEFT, String(Date.now())); } catch (e) { /* then it begins afresh the next time */ } };
  const lately = at => { const ms = Date.now() - at; return ms >= 0 && ms < AWAY; };
  const usual = () => (all.family.length > 1 && all.family.some(m => m.id === all.set.who) ? [all.set.who] : []);
  function afresh() { noted = true; if (all.here.join() !== usual().join()) { all.here = usual(); save(); } }
  /** id: whom one mostly notes for on this phone, or '' for everybody. */
  const mostly = (id, also = () => {}) => change(() => { if (id) all.set.who = id; else delete all.set.who; all.here = usual(); noted = true; also(all); });
  /** The page is seen again, or the clock has gone past four. */
  let seenDay = S.today(), slept = 0;
  function woken() {
    if (document.hidden) { if (!slept) { slept = Date.now(); leave(); } return; }
    const up = slept > 0, now = S.today(), old = seenDay, still = now === old && !(up && !lately(slept) && !busy());
    catchUp();
    slept = 0; seenDay = now;
    if (now !== old) Keep.morning(known);
    if (still) { if (tab === 'today' && all.family.length) Scene.refresh(); return; }
    afresh(); Day.tidy();
    // Another day that somebody is looking at as the clock passes four stays; but whoever takes up the phone in the morning means today. (Another day may be another week, with a card of its own.)
    if (day !== now && (day === old || up)) setDay(now); else refresh();
    // A box that has been left open over the night says what its button does now: the packet's is for everybody and today again, and a dish's is about yesterday.
    GR_PACKETS.taken();
    if (now !== old && turned && $('sheet').open) turned();
  }
  let turned = null;                   // what the box that is open does when a new day begins

  /*
    A long press on the app's icon offers three of the tabs, and each of them
    is an address that ends in #veckan, #fropasar or #lek. Where the page is
    open already the phone tells it of the address, or only of its end.
  */
  const SHORT = { '#veckan': 'week', '#fropasar': 'packets', '#lek': 'play' };
  function sent(url) {
    const t = SHORT[new URL(url, location.href).hash];
    if (!t) return;
    if (SHORT[location.hash]) history.replaceState(history.state, '', location.pathname + location.search);
    if (!all.family.length) return;
    for (const d of document.querySelectorAll('.gr-dialog[open]')) d.close();
    if (t === tab) $('content').scrollTop = 0; else show(t);
  }

  // ── The page as a whole ──────────────────────────────────────────────────

  function card() {
    // The week has a card from the first time the page is opened in it, and it does not change while the week lasts, but for squares that ask for something that has been left out since. A week without one gets none afterwards.
    if (!all.family.length) return;
    const now = S.today(), key = S.week(now).key, state = JSON.stringify([key, all.off, all.cards[key]]);
    if (!all.cards[key]) { all.cards[key] = G.deal(all, now); save(); }
    else if (state !== mended && G.mend(all, key)) save();
    mended = JSON.stringify([key, all.off, all.cards[key]]);
  }
  let mended = '';

  /** o.anew: another day, another family or another state; o.wait: when what is new shall come up. */
  function refresh(o = {}) {
    const hello = !all.family.length;
    if (hello && trial) { example(false); return; }        // (they have all been taken out of it)
    // (A garden that was here a moment ago has been emptied, on this phone or on another: the first page says how to get it back. One that the browser has thrown away has no mark either, and comes back by itself.)
    if (hello && !$('home').hidden && app.shared() && all.mark && !all.seen.includes('tomt')) { all.seen.push('tomt'); save(); }
    $('hello').hidden = !hello; $('home').hidden = hello; $('trial').hidden = !trial;
    document.documentElement.classList.toggle('gr-first', hello);
    document.documentElement.classList.toggle('gr-nofaces', !all.set.faces);
    Boxes.soundButton();
    if (hello) { Boxes.hello(); Bars.hide(); return; }
    Boxes.guest();
    card();
    for (const t of TABS) { const on = t === tab, b = $('tab-' + t); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; $(t).hidden = !on; }
    if (tab === 'today') { Scene.refresh(o); Day.refresh(o); } else PANEL[tab].refresh(o);
    Bars.refresh();
  }
  function show(t) {
    if (!TABS.includes(t)) return;
    const same = t === tab;
    tab = t; Bars.hide(); Day.tidy(); if (!same) GR_PACKETS.tidy();
    if (t === 'play' && all.family.length && !all.seen.includes('lek')) change(() => { all.seen.push('lek'); }, { quiet: true });
    refresh({ anew: !same && t === 'today' });
    if (same) $('content').scrollTo({ top: 0, behavior: GR_DOM.calm() ? 'auto' : 'smooth' }); else $('content').scrollTop = 0;
    // Whoever uses the keys pressed something that is not to be seen any longer: they go on from here.
    if (lost()) aim($('tab-' + t));
  }

  /**
   * Another state in place of this one, while the page is open. What somebody is writing is left alone, and a box that is
   * open goes on from the new one. next: the state, or what makes it of the one that the browser has now.
   */
  function take(next, o = {}) {
    if (!o.link) forget();
    if (typeof next === 'function') { catchUp(); next = next(all); }
    if (back) for (const c of back.was) { const on = S.has(next, back.day, c.who, c.id); if (on !== S.has(all, back.day, c.who, c.id)) c.on = on; }
    const lie = () => [...document.querySelectorAll('.gr-usual [data-veg]')].map(t => t.dataset.veg).join(), was = lie();
    all = next; stands = null; told = false;
    if (o.keep) save();
    steady(follow); tell();
    // A press that was on its way is not for another vegetable than the one that lay there.
    if (lie() !== was) bared();
  }
  function follow() { refresh({ anew: true }); Boxes.taken(); GR_PACKETS.taken(); }

  /**
   * An example to look at before one has a garden of one's own (gronsaker-example.js). Everything can be tried in it, and
   * nothing of it is kept: until it is over the page neither reads nor writes what the browser has.
   */
  function example(on) {
    forget();
    trial = on; all = on ? GR_EXAMPLE.make(S.today()) : load();
    day = S.today(); tab = 'today'; stands = null; told = false; noted = true; coming = []; back = null;
    Day.tidy(); Bars.hide(); bared();
    refresh({ anew: true }); tell();
    $('content').scrollTop = 0;
  }
  /** What one looks at of the day stays where it is, though something over it has another height than before. */
  function steady(draw) {
    const box = $('content'), top = box.getBoundingClientRect().top, on = tab === 'today' && box.scrollTop > 0 && [...$('add').querySelectorAll('.gr-askrow, .gr-usual, .gr-chest, .gr-shelf, .gr-chips, .gr-card')].find(e => e.getBoundingClientRect().bottom > top), at = on && on.getBoundingClientRect().top;
    draw();
    if (on && on.getClientRects().length) box.scrollTop += on.getBoundingClientRect().top - at;
  }

  /*
    The way in for the family's other phones (gronsaker-family.js). store() is
    what the browser has now, whichever window wrote it. On a phone that had no
    garden before the one of the others came, it is asked once who uses it
    (GR_BOXES.guest). The example is nobody's: while somebody looks at it the
    others meet what the browser has, and when they have a garden it is over.
  */
  const link = {
    store() { if (trial) return S.read(stored(), ANIMALS).all; catchUp(); return all; },
    stamp(mark) { if (trial) { S.save(STORAGE, { ...link.store(), mark }); return; } catchUp(); all.mark = mark; save(); },
    take(next) {
      if (trial) { if (!next.family.length) { S.save(STORAGE, next); return; } example(false); }
      if (!all.family.length && next.family.length && !next.seen.includes('gast')) next.seen.push('gast');
      take(next, { keep: true, link: true });
    },
    busy: hands,
  };
  /** The family link, or what is the same as none where it has not come (family/js/family.js). */
  const NONE = { changed() {}, refresh() {}, open() {}, on: () => false, also: () => '', me: () => '' };

  const app = {
    get all() { return all; }, get day() { return day; }, get tab() { return tab; }, get refused() { return refused; }, get trial() { return trial; },
    /** The page says ni to a family and du to one who is alone. */
    you: (ni, du) => (all.family.length === 1 ? du : ni),
    today: () => S.today(), change, away, note, press, turn, select, selectAll, mostly, setDay, show, take, showGiven, example,
    /** What the browser had kept and nobody could read, as it was. */
    damaged: { get: () => Safe.aside.get(STORAGE), drop: () => Safe.aside.drop(STORAGE) },
    get phones() { return typeof KVOT_FAMILY === 'undefined' ? NONE : KVOT_FAMILY; },
    /** Is the garden on other phones too? What a question about something that goes has to add then. */
    shared: () => !trial && app.phones.on(GAME), also: () => (trial ? '' : app.phones.also(GAME)),
    things: () => Boxes.things(), settings: at => Boxes.settings(at), packet: (id, o) => PANEL.packets.packet(id, o),
    /** morning: what it does when it is still open as a new day begins, where it says something of the day. */
    sheet(title, kids, morning = null) { $('sheet-title').textContent = title; $('sheet-body').replaceChildren(...kids.filter(Boolean)); turned = morning; return open('sheet'); },
  };

  function init() {
    all = load();
    const begun = known;
    // A page that a phone has thrown out meanwhile goes on where it was, for a while.
    let left = 0;
    try { left = Number(STORAGE.getItem(LEFT)); } catch (e) { /* it was never here */ }
    if (!all.days[day] || !lately(left)) afresh();
    for (const [t, i] of [['today', 'sprout'], ['week', 'week'], ['packets', 'packet'], ['play', 'play']]) $('tab-' + t).firstElementChild.innerHTML = GR_DOM.ICON[i];
    for (const m of [Scene, Day, Bars, Boxes, Keep, GR_WEEK, GR_YEAR, GR_PACKETS, GR_PLAY, GR_PAPER, Sound]) m.build(app);
    registerActions({
      'gr:tab': (e, el) => show(el.dataset.tab),
      'gr:tabkey': e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const t = TABS[(TABS.indexOf(tab) + d + TABS.length) % TABS.length]; show(t); $('tab-' + t).focus(); },
      'gr:help': () => Boxes.help(),
      'gr:settings': () => Boxes.settings(),
      'gr:sound': () => Boxes.turnSound(),
      'gr:keep': () => Keep.toFile(),
      'gr:own': () => { example(false); Boxes.toNames(); },
      'gr:install': () => Boxes.install(),
      'gr:close': (e, el) => shut(el.closest('dialog')),
      'gr:file': (e, el) => Keep.fromFile(el),
    });
    for (const d of document.querySelectorAll('.gr-dialog')) {
      // A press beside the box shuts it, but not one that began inside it. (A packet has a broad edge of its own colour, and that is the packet too.)
      const beside = e => { const r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
      let outside = false;
      d.addEventListener('pointerdown', e => { outside = beside(e); });
      d.addEventListener('click', e => { if (outside && beside(e) && !GR_DOM.stray(e)) d.close(); });
    }
    // The family link's own box has gone: the second of two quick taps is not for what lay under it, and who uses this phone may have been said there.
    document.addEventListener('close', e => { if (e.target.matches('.kvf-dialog')) { bared(); follow(); } }, true);
    document.addEventListener('visibilitychange', woken); window.addEventListener('pageshow', woken); window.addEventListener('focus', woken); window.addEventListener('pagehide', leave);
    setInterval(woken, 60000);
    window.addEventListener('storage', catchUp);
    window.addEventListener('hashchange', () => sent(location.href));
    if ('launchQueue' in window) launchQueue.setConsumer(p => { if (p.targetURL) sent(p.targetURL); });
    // What a phone has around the page is of the same paper, light or dark.
    const edge = document.querySelector('meta[name="theme-color"]'), paper = () => { edge.content = getComputedStyle(document.documentElement).getPropertyValue('--gr-paper').trim(); };
    new MutationObserver(paper).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); paper();
    let wide = window.innerWidth >= 640;
    window.addEventListener('resize', () => { const w = window.innerWidth >= 640; if (w === wide) return; wide = w; refresh(); });
    refresh({ anew: true }); tell();
    Keep.morning(begun);
    sent(location.href);
    Boxes.offline();
  }

  return { init, take, busy, app, link, inspect: () => ({ all, day, tab, stands, coming, trial, scene: Scene.look() }) };
})();
