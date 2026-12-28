/* ==========================================================================
   RTM.HTML, THE PAGE: WHAT IS KEPT HERE

   Much stays in the browser between visits so that nothing is lost: the text
   and its earlier versions, the reader's own models, the last runs and
   batches, a database, the page itself. This window lists what there is and
   how much of each. What has a place of its own in the page is looked through
   there; the rest is forgotten here. One button puts it all in a file
   (rtm-ui-work.js); and one takes all of it away, as on a computer that
   others use too (rtm-store.js does it, as the page is loaded again).

   How long it stays is the browser's to say, which the window tells: one that
   runs short of room clears the pages that it has not promised to keep, and
   is asked for that promise when a model, a run or a database is kept; and
   Safari clears by the calendar.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, howMany, afterPress, redraw, state, saveState, notice,
    // rtm-ui-pq.js
    pqForgetKept,
    // rtm-ui-panel.js
    openWindow,
    // rtm-ui-gallery.js
    openGallery,
    // rtm-ui-kept.js
    sureOf, forgetRuns, forgetBatches, keptHere, loadAgain,
    // rtm-ui-offline.js
    copySize, isApp,
  } = ui;

  const library = RtmLibrary.openStore();
  const databases = RtmDatabases.openStore();
  const looking = () => $('rtmKeeps').open;
  const say = (text) => { $('rtmKeepsSaid').textContent = text; };
  const WHERE = 'All of it is in this browser on this computer, and is sent nowhere.';

  /** What the settings and the texts take, in bytes: they are the page's keys in localStorage. */
  function keysSize() {
    let bytes = 0;
    try { for (const key of Object.keys(localStorage)) if (RtmStore.KEYS.test(key)) bytes += key.length + localStorage.getItem(key).length; } catch (e) { /* nothing is kept there */ }
    return bytes;
  }
  const sizeOf = (list) => RtmFiles.sizeSaid(list.reduce((sum, { size }) => sum + size, 0));

  let models = 0;             // how many of the reader's own there are, for the last word before all goes
  /** What there is: [what it is, how much, and its button: { word, action, or what is forgotten and by what }]. */
  async function rows() {
    const none = { versions: 0, runs: [], beside: [], batches: [] };
    // (Asked of the stores, and not of what this tab knows: another may have kept something since.)
    const [{ versions, runs, beside, batches }, mine, bases, copy] = await Promise.all([
      keptHere().catch(() => none), library.all().catch(() => []), databases.list().catch(() => []), copySize().catch(() => 0),
    ]);
    models = mine.length;
    const show = (action, list) => ({ word: 'Show…', action, list });
    return [
      ['The text in the page, the settings, and what you typed on the PHREEQC and Batch tabs and over a report', RtmFiles.sizeSaid(keysSize())],
      versions && ['Earlier versions of your texts', howMany(versions, 'version'), show('rtm:versions')],
      state.aside.length && ['Texts that another took the place of', howMany(state.aside.length, 'text'), show('rtm:keepsGallery', 'mine')],
      models && ['Your models', howMany(models, 'model'), show('rtm:keepsGallery', 'mine')],
      runs.length && ['The last run, which is drawn again when the page is loaded', `${runs.length > 1 ? `of ${runs.length} tabs, ` : ''}${sizeOf(runs)}`, { id: 'rtmKeepsRuns', of: 'runs' }],
      beside.length && ['Runs that you keep to compare with', `${howMany(beside.length, 'run')}, ${sizeOf(beside)}`, show('rtm:keptRuns')],
      batches.length && ['The last table of waters on the Batch tab, and what came out of it', `${batches.length > 1 ? `of ${batches.length} tabs, ` : ''}${sizeOf(batches)}`, { id: 'rtmKeepsBatches', of: 'batches' }],
      ...bases.map(({ name, size }, i) => [`The database ${name}`, RtmFiles.sizeSaid(size), { id: `rtmKeepsDb${i}`, of: 'database', name }]),
      copy && ['The page itself, so that it opens without a network', RtmFiles.sizeSaid(copy), show('rtm:offline')],
    ].filter(Boolean);
  }

  function rowOf([what, many, button]) {
    const row = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = what;
    const td = document.createElement('td');
    td.textContent = many;
    const at = document.createElement('td');
    if (button) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rtm-more';
      b.textContent = button.word || 'Forget';
      b.setAttribute('aria-label', `${b.textContent.replace('…', '')}: ${what}`);
      b.dataset.onClick = button.action || 'rtm:keepsForget';
      if (button.id) b.id = button.id;
      if (button.list) b.dataset.list = button.list;
      if (button.of) b.dataset.of = button.of;
      if (button.name) b.dataset.name = button.name;
      at.append(b);
    }
    row.append(th, td, at);
    return row;
  }

  /* ---------------------------------------------------------------------
     How long it stays
     --------------------------------------------------------------------- */
  /** Safari clears a page that has not been opened for seven days on which Safari was used, whatever it has promised; one made an app it leaves alone. */
  const sevenDays = () => /^Apple/.test(navigator.vendor || '') && !isApp();
  /** Whether the browser has promised not to clear this when it runs short of room: true, false, or null where it does not say. */
  async function promised() {
    try { return await navigator.storage.persisted(); } catch (e) { return null; }
  }
  /** It asked for that promise: whether it gave it. */
  async function askIt() {
    try { return await promised() === true || await navigator.storage.persist() === true; } catch (e) { return false; }
  }

  let asked = false;
  /**
   * Something is kept that the reader chose to keep: the browser is asked for its promise, once a visit, and what Safari
   * does is said, once. (Firefox puts the question to the reader, so there only the window's own button asks.)
   */
  function askToKeep() {
    if (sevenDays() && !state.toldSevenDays) {
      state.toldSevenDays = true;
      saveState();
      notice('sevenDays', 'Safari forgets what a page keeps, your models and the runs you have kept too, when you have not opened the page for seven days on which you used Safari. Save as a file what you want to be sure of.',
        { buttons: [{ word: 'Save everything…', action: 'rtm:work' }, { word: 'What is kept here…', action: 'rtm:keeps' }], shut: true });
    }
    if (asked || /firefox/i.test(navigator.userAgent)) return;
    asked = true;
    askIt();
  }

  const BE_SURE = 'Save as a file what you want to be sure of.';
  /** What there is to say of it; `refused` where the browser has just been asked and has not promised. */
  function howLong(yes, refused) {
    if (!library.keeps()) return 'This browser keeps nothing for the page once it is closed, as in a private window.';
    if (sevenDays()) return `Safari forgets it when you have not opened the page for seven days on which you used Safari. ${BE_SURE} The page made an app is left alone, but begins with nothing in it: “Without a network…”, in the Help, says how that is done.`;
    if (yes) return 'The browser has promised to keep it until you forget it here, or clear the browser’s own data.';
    return `The browser may clear it when the computer runs short of room. ${refused ? 'It has not promised otherwise: it does so more readily for a page that is opened often, or has a bookmark. ' : ''}${BE_SURE}`;
  }

  let drawing = 0;
  async function draw(refused = false) {
    const mark = ++drawing;
    const list = await rows();
    const yes = await promised();
    afterPress(() => {
      if (mark !== drawing) return;
      redraw($('rtmKeepsList'), list.map(rowOf));
      $('rtmKeepsHow').textContent = howLong(yes, refused);
      $('rtmKeepsAsk').hidden = !library.keeps() || sevenDays() || yes !== false || refused;
      keyboardIn();
    });
  }
  /** Where the button that had the keyboard has gone with what it was for, the window's own has it. (Firefox lets one that has just been hidden keep it for a moment.) */
  function keyboardIn() {
    const at = document.activeElement;
    if (looking() && (!$('rtmKeeps').contains(at) || at.hidden)) $('rtmKeepsAll').focus({ preventScroll: true });
  }

  async function forgetOne({ id, dataset: { of, name = '' } }) {
    if (!sureOf(id, 'Forget', 'Forget for good')) return;
    const gone = { runs: 'The last run is no longer kept. The one on show stays until the page is closed.', batches: 'The last table is no longer kept. The one that is open stays until the page is closed.', database: `${name} is no longer kept. Where it is in use it stays so until the page is closed.` };
    try {
      if (of === 'runs') await forgetRuns();
      else if (of === 'batches') await forgetBatches();
      else await pqForgetKept(name);
      say(gone[of]);
    } catch (e) { say(`It could not be taken away: ${e.message}.`); }
    await draw();
  }

  function forgetAll() {
    if (!sureOf('rtmKeepsAll', 'Forget everything', models ? `Forget it all, your ${howMany(models, 'model')} too` : 'Forget it all for good')) return;
    try { RtmStore.forgetNext(); } catch (e) {
      say('This browser lets the page keep nothing: there is nothing to forget.');
      return;
    }
    say('Everything is being forgotten, and the page is loaded again…');
    loadAgain();
  }

  /** As the page starts: where all of it has just been forgotten, that is said. */
  function initKeeps() {
    if (!RtmStore.forgotten) return;
    notice('forgotten', 'Everything that the page kept in this browser is gone. Close the page now, and nothing of yours is left here. What you do from now on is kept again.', { shut: true });
  }

  registerActions({
    'rtm:keeps': () => {
      for (const id of ['rtmGallery', 'rtmOffline']) $(id).close();
      say(WHERE);
      openWindow('rtmKeeps');
      draw();
    },
    'rtm:keepsGallery': (ev, b) => {
      $('rtmKeeps').close();
      openGallery(b.dataset.list);
    },
    'rtm:keepsForget': (ev, b) => { forgetOne(b); },
    'rtm:keepsAsk': async () => { draw(!await askIt()); },
    'rtm:keepsAll': () => { forgetAll(); },
  });

  // What other files use of this one.
  Object.assign(ui, {
    initKeeps, askToKeep,
  });
}(RtmUI));
