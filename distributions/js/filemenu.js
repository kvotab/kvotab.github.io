/* ==========================================================================
   distributions.html: THE FILE MENU AND THE LINKS

   The set of distributions out of the page and back: saved as a file and
   opened from one, copied as a link that carries the whole set after its #
   (link.js), and the page started again. Every set put in the place of
   another is a step that can be taken back (history.js), so nothing here
   asks before it does what it was told.

   A link opened on a page that holds nothing of the reader's own puts its
   set there at once; over a set of their own, it is offered in a line above
   the tabs, to be opened or left. The same line offers a set the page could
   not come up with (store.js), and tells what there is to see in a worked
   example (examples.js) for as long as the set is the example's.
   ========================================================================== */

import { initialState, exampleDists, isExample, readState, setText, linkText } from './state.js';
import { pack, unpack, readHash } from './link.js';
import { download } from './format.js';
import { el, copyText } from './dom.js';

/** The longest link copied: past this, mail and chat programs cut or refuse it. */
export const LINK_MAX = 60000;
const FILE_MAX = 60 * 1024 * 1024;

const how = (n) => `${n} distribution${n === 1 ? '' : 's'}`;

/* The line above the tabs that asks or tells something, with its buttons: one thing at a time, the next when it is answered. */
function askingLine(line, words, buttons) {
  const asked = [];
  function show() {
    const [first] = asked;
    line.hidden = !first;
    if (!first) return;
    words.replaceChildren(...(first.title ? [el('b', { text: `${first.title}. ` })] : []), first.text);
    buttons.replaceChildren(...first.buttons.map(([label, action], i) => el('button', { type: 'button', class: `ds-btn small${i || first.title ? ' secondary' : ''}`, 'data-on-click': action, text: label })));
  }
  const end = (key) => { const at = asked.findIndex((a) => a.key === key); if (at >= 0) asked.splice(at, 1); show(); };
  return { ask(one) { end(one.key); asked.push(one); show(); }, end };
}

const ASIDE = {
  unread: 'What this browser had kept of your distributions could not be read, so the page has started with its example. It is set aside as it was.',
  stuck: 'The page did not come up with your distributions the last time, so it has started with its example. They are set aside.',
  failed: 'The page could not start with your distributions, so it has started with its example. They are set aside.',
};

export function setupFile(app) {
  const $ = (id) => document.getElementById(id);
  const line = askingLine($('dsOffer'), $('dsOfferText'), $('dsOfferButtons'));
  let offered = null;      // the set a link brought, until it is opened or left

  /* ---- a link ---- */
  async function copyLink() {
    let why = '';
    const made = (async () => {
      const url = `${location.origin}${location.pathname}#set=${await pack(linkText(app.state))}`;
      if (url.length > LINK_MAX) { why = `The link would be ${url.length.toLocaleString('en')} characters long, more than most programs take: the data in the set are too many. Save the set as a file instead.`; throw new Error('too long'); }
      return url;
    })();
    /* a refusal is told below, whichever of the two ways it comes back */
    made.catch(() => {});
    try {
      await copyText(made);
      app.status(`The link is copied: ${(await made).length.toLocaleString('en')} characters, with the whole set in them.`);
    } catch (e) {
      app.status(why || 'The browser did not let the page copy; save the set as a file instead.', 'error');
    }
  }

  const clearHash = () => window.history.replaceState(null, '', location.pathname + location.search);

  async function openLink(packed) {
    let got;
    try { got = JSON.parse(await unpack(packed)); } catch (e) {
      app.status(`The set in the link could not be read: ${e instanceof SyntaxError ? 'it is not a set of distributions' : e.message}.`, 'error');
      return;
    }
    const next = readState(got);
    if (!next || !next.dists.length) { app.status('The set in the link could not be read: it is not a set of distributions.', 'error'); return; }
    /* a link says nothing of the Fit and Calculate tabs: they stay as they are */
    const keepOwn = () => { for (const k of ['fit', 'calc']) if (!(k in got)) next[k] = app.state[k]; };
    if (isExample(app.state)) { keepOwn(); app.replaceState(next, 'the set of a link opened'); app.status(`The link’s ${how(next.dists.length)}.`); return; }
    offered = () => { keepOwn(); app.replaceState(next, 'the set of a link opened'); };
    line.ask({
      key: 'link', text: `The link brought a set of ${how(next.dists.length)}. Opened, it takes the place of yours; Undo brings yours back.`,
      buttons: [['Open it', 'ds:offerOpen'], ['Leave it', 'ds:offerLeave']],
    });
  }
  function endOffer() { offered = null; line.end('link'); }

  /* ---- what the page could not come up with ---- */
  function offerAside() {
    const [first] = app.store.aside();
    if (!first) { line.end('aside'); return; }
    line.ask({
      key: 'aside', text: ASIDE[first.why] || ASIDE.unread,
      buttons: [['Save it as a file', 'ds:asideSave'], ...(first.why === 'unread' ? [] : [['Open it anyway', 'ds:asideOpen']]), ['Throw it away', 'ds:asideDrop']],
    });
  }
  function openAside() {
    const [first] = app.store.aside();
    let next = null;
    try { next = first && readState(JSON.parse(first.text)); } catch (e) { next = null; }
    if (!next) { app.status('It could not be read. Save it as a file to keep it.', 'error'); return; }
    try { app.replaceState(next, 'the set kept aside opened'); } catch (e) {
      app.replaceState({ ...initialState(), dists: exampleDists() }, 'the example back');
      app.status(`The page cannot show it: ${e.message}. Save it as a file to keep it.`, 'error');
      return;
    }
    app.store.drop(first.key);
    offerAside();
  }

  /* ---- an example ---- */
  let guided = '';         // the words of the example that is open
  app.guide = ({ title, text }) => {
    guided = text;
    line.ask({ key: 'example', title, text, buttons: [['Another example…', 'ds:examples'], ['Put this away', 'ds:guideEnd']] });
    app.showTitle();
  };
  function endGuide() { guided = ''; line.end('example'); app.showTitle(); }

  /** What the address asks for: a set, or a place of the Help. */
  function readAddress() {
    const h = readHash(location.hash);
    if (!h) return;
    if (h.help) { app.openHelp(h.help); return; }
    clearHash();
    endOffer();
    openLink(h.set);
  }
  window.addEventListener('hashchange', readAddress);

  /* ---- a file ---- */
  /** A saved set opened from its file. */
  async function openFile(file) {
    if (file.size > FILE_MAX) { app.status(`${file.name} is larger than ${FILE_MAX / 1024 / 1024} MB.`, 'error'); return; }
    let next = null;
    try { next = readState(JSON.parse(await file.text())); } catch (e) { next = null; }
    if (!next) { app.status(`${file.name} is not a set of distributions saved by this page.`, 'error'); return; }
    endOffer();
    app.replaceState(next, `${file.name} opened`);
    app.status(`${file.name}: ${how(next.dists.length)}.`);
  }

  registerActions({
    'ds:fileSave': () => download(app.fileName('distributions.json'), setText(app.state), 'application/json'),
    'ds:fileOpen': () => $('dsFile').click(),
    'ds:fileChosen': (ev, input) => { const f = input.files && input.files[0]; input.value = ''; if (f) app.takeFile(f); },
    'ds:copyLink': () => { copyLink(); },
    'ds:offerOpen': () => { const open = offered; endOffer(); if (open) open(); },
    'ds:offerLeave': () => endOffer(),
    'ds:asideSave': () => { const [first] = app.store.aside(); if (first) download('distributions-set-aside.json', first.text, 'application/json'); },
    'ds:guideEnd': endGuide,
    'ds:asideOpen': openAside,
    'ds:asideDrop': () => { const [first] = app.store.aside(); if (first) app.store.drop(first.key); offerAside(); },
    'ds:reset': (ev) => {
      ev.preventDefault();
      app.replaceState({ ...initialState(), dists: exampleDists() }, 'started again');
      app.status('Started again.', '', { label: 'Undo', action: 'ds:undo' });
    },
  });
  return {
    readAddress, offerAside, open: openFile,
    /** After every change: an example's words go when the set is no longer the example's. Whether they stand there. */
    guiding() {
      if (guided && app.state.about.text !== guided) { guided = ''; line.end('example'); }
      return !!guided;
    },
  };
}
