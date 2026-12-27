/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE HELP

   The Help's text is in ensdf.html, a section for each subject. This file
   makes its contents from the headings and searches it; opens it at a
   subject -- from an (i), from a link, or from the page's address
   (ensdf.html#help-chain); fills in what it says of the release on show;
   and makes the report of a problem, for its reader to send. Here are also
   the texts of the (i) panels that belong to no one view: the chart, the
   chain, and the panel's tabs but Radiation and Trends, which have their own.

   Searching: a paragraph, a list item or a table's row stays when it has
   every word typed, the words of the headings over it among them. Letters
   are compared folded, one character for one, so that a place found in the
   folded text is the same place in the text itself: case, a small figure
   against the figure, the dashes and quotes of print against a keyboard's.
   A nuclide is found by either way of writing it: Cs-137 finds 137Cs. The
   map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, otherTab,
    // ensdf-ui-save.js
    copyText, releaseName,
  } = ui;

  /* ---------------------------------------------------------------------
     Its subjects
     --------------------------------------------------------------------- */
  const headings = () => [...$('nzHelpText').querySelectorAll('.nz-topic > h3')];

  /* The contents, a list for each part of the Help: once, as it is first opened. */
  function makeParts() {
    const nav = $('nzHelpParts');
    if (nav.childElementCount) return;
    nav.innerHTML = [...$('nzHelpText').querySelectorAll('.nz-help-part')].map((part) => {
      const name = part.querySelector('h2').textContent;
      const links = [...part.querySelectorAll('.nz-topic > h3')].map((h) => `<li><a href="#${esc(h.id)}" data-on-click="nz:helpGo" data-topic="${esc(h.id)}">${esc(h.textContent)}</a></li>`);
      return `<div class="nz-help-group"><p>${esc(name)}</p><ul aria-label="${esc(name)}">${links.join('')}</ul></div>`;
    }).join('');
  }

  /* What an address may name: a heading of the Help. */
  const helpTopic = (text) => (/^(help-|nzHelp)[\w-]*$/.test(text) && headings().some((h) => h.id === text) ? text : '');

  /**
   * The Help opened at a subject, with the keyboard on its heading.
   * @param {string} [id] - the heading's id; without one, the Help as it stands
   */
  function showHelp(id) {
    ui.setTab('help');
    const h = id && $(id);
    if (!h || !$('nzHelpText').contains(h)) return;
    /* A subject that the search has put away: the search gives way to it. */
    if (!h.getClientRects().length && $('nzHelpFind').value) { $('nzHelpFind').value = ''; find(); }
    h.scrollIntoView({ block: 'start' });
    h.focus({ preventScroll: true });
  }

  /* The Help tab has come on show. */
  function renderHelp() {
    makeParts();
    const html = releaseHtml();
    if ($('nzHelpRelease').dataset.had !== html) { $('nzHelpRelease').innerHTML = html; $('nzHelpRelease').dataset.had = html; places = null; }
    $('nzHelpVersion').textContent = `Version ${pageVersion()}`;
  }

  /* What is on show, in its figures. */
  function releaseHtml() {
    if (!state.source) return 'No database is open.';
    const r = state.source.summary.release, n = (v) => (v || 0).toLocaleString('en');
    const day = /^\d{4}-\d\d-\d\d$/.test(r.built || '') ? new Date(`${r.built}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
    const from = state.source.kind === 'builtin' ? `, read from <code>${esc(r.source || '')}</code>${day ? ` on ${day}` : ''}` : ', read in this browser from what you opened';
    const unseen = r.unobserved ? ` Another ${n(r.unobserved)}, searched for and not observed, ${r.unobserved === 1 ? 'is' : 'are'} not drawn.` : '';
    return `On show: <b>${esc(releaseName())}</b>, with ${n(r.nuclides)} ${r.nuclides === 1 ? 'nuclide' : 'nuclides'}, ${n(r.states)} ground states and isomers and ${n(r.datasets)} data sets${from}.${unseen}`;
  }

  /* ---------------------------------------------------------------------
     Searched
     --------------------------------------------------------------------- */
  /* What a keyboard types for what the Help prints. */
  const AS_TYPED = {
    '‘': "'", '’': "'", '“': '"', '”': '"', '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '−': '-', '×': 'x', 'µ': 'u', 'μ': 'u', '⁺': '+', '⁻': '-',
    '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
    '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
    '\u00A0': ' ', '\u2009': ' ', '\u202F': ' ', '\n': ' ', '\t': ' ',
  };
  const fold = (text) => [...String(text)].map((c) => AS_TYPED[c] || (c.length === 1 && c.toLowerCase().length === 1 ? c.toLowerCase() : c)).join('');

  /* A word that reads as a nuclide, either way round, has its other spellings with it. */
  const NUCLIDE = /^(?:([a-z]{1,2})-?(\d{1,3})(m\d?)?|(\d{1,3})(m\d?)?-?([a-z]{1,2}))$/;
  function wordsOf(text) {
    return [...new Set(fold(text).replace(/"/g, ' ').split(/\s+/).filter(Boolean))].map((word) => {
      const m = NUCLIDE.exec(word);
      if (!m) return { word, also: [] };
      const [el, a, iso] = m[1] ? [m[1], m[2], m[3] || ''] : [m[6], m[4], m[5] || ''];
      return { word, also: [`${el}-${a}${iso}`, `${el} ${a}${iso}`, `${el}${a}${iso}`, `${a}${iso}${el}`].filter((w) => w !== word) };
    });
  }
  const alnum = (c) => c !== undefined && /[a-z\d]/.test(c);
  /* Where a word stands in a folded text, as [[from, to]]. Another spelling of a nuclide counts only by itself: Co-60 is not in Co-601. */
  function standsAt(folded, { word, also }) {
    const out = [];
    const look = (w, alone) => {
      for (let i = folded.indexOf(w); i >= 0; i = folded.indexOf(w, i + 1)) if (!alone || (!alnum(folded[i - 1]) && !alnum(folded[i + w.length]))) out.push([i, i + w.length]);
    };
    look(word, false);
    for (const w of also) look(w, true);
    return out;
  }

  /*
    The places of the Help: each paragraph, item and row, with its text
    folded and that of the headings it is under. Read once, and again when
    the text of the release on show has been put in.
  */
  const LINES = 'p, li, tbody tr';
  let places = null;
  function read() {
    if (places) return places;
    places = [];
    for (const topic of $('nzHelpText').querySelectorAll('.nz-topic')) {
      const over = fold(topic.querySelector('h3').textContent);
      let under = null;
      for (const el of topic.querySelectorAll(`h4, ${LINES}`)) {
        if (el.tagName === 'H4') { under = el; continue; }
        if (el.parentElement.closest(LINES)) continue;
        places.push({ topic, under, el, folded: fold(el.textContent), over: `${over} ${under ? fold(under.textContent) : ''}` });
      }
    }
    return places;
  }

  /* The words found, marked where they stand: by the browser's own highlights, which leave the text as it is. */
  const MARKS = 'nz-help-found';
  const canMark = typeof Highlight === 'function' && typeof CSS !== 'undefined' && !!CSS.highlights;
  function mark(shown, words) {
    if (!canMark) return;
    CSS.highlights.delete(MARKS);
    const ranges = [];
    for (const { el, folded } of shown) {
      const at = words.flatMap((w) => standsAt(folded, w));
      if (!at.length) continue;
      const texts = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let from = 0;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) { texts.push([n, from]); from += n.data.length; }
      const point = (i, end) => { const t = texts.findLast(([, start]) => (end ? start < i : start <= i)) || texts[0]; return [t[0], i - t[1]]; };
      for (const [a, b] of at) {
        const [n0, i0] = point(a, false), [n1, i1] = point(b, true);
        ranges.push(new StaticRange({ startContainer: n0, startOffset: i0, endContainer: n1, endOffset: i1 }));
      }
    }
    if (ranges.length) CSS.highlights.set(MARKS, new Highlight(...ranges));
  }

  function find() {
    const words = wordsOf($('nzHelpFind').value), text = $('nzHelpText');
    const few = words.map((w) => w.word).join('').length < 2;
    $('nzHelpParts').hidden = !few;
    text.classList.toggle('nz-finding', !few);
    if (few) {
      for (const el of text.querySelectorAll('[hidden]')) el.hidden = false;
      mark([], []);
      $('nzHelpFound').textContent = '';
      return;
    }
    const shown = read().filter((p) => {
      const on = words.every((w) => standsAt(p.folded, w).length || standsAt(p.over, w).length);
      p.el.hidden = !on;
      return on;
    });
    /* A heading, a table and a part with nothing left under it go too. */
    const topics = new Set(shown.map((p) => p.topic)), under = new Set(shown.map((p) => p.under));
    for (const topic of text.querySelectorAll('.nz-topic')) topic.hidden = !topics.has(topic);
    for (const h of text.querySelectorAll('.nz-topic h4')) h.hidden = !under.has(h);
    for (const t of text.querySelectorAll('.nz-topic table, .nz-topic ul, .nz-topic ol')) t.hidden = ![...t.querySelectorAll('li, tbody tr')].some((x) => !x.hidden);
    for (const part of text.querySelectorAll('.nz-help-part')) part.hidden = ![...part.querySelectorAll('.nz-topic')].some((x) => !x.hidden);
    mark(shown, words);
    /* The first of them in view, also from a subject far down: in the panel, or on a phone in the page. */
    $('nzPaneHelp').scrollTop = 0;
    ui.panelFromTop();
    $('nzHelpFound').textContent = topics.size ? `Found in ${topics.size === 1 ? 'one subject' : `${topics.size} subjects`}.` : 'Nothing in the Help has these words.';
  }

  /* ---------------------------------------------------------------------
     The report of a problem
     --------------------------------------------------------------------- */
  /* What the page has told its reader in this visit: a message is gone after some seconds, and a report needs it. The
     site's reporters (kvot-errors.js) do what they did, and what they are given is kept here. */
  const MOST_TOLD = 30;
  const told = [];         // {at, tone, text, where, detail}
  (function hear() {
    const report = window.reportFailure, show = window.showFailureBanner;
    let now = null;        // the failure being reported, whose words the message has
    const put = (x) => { told.push({ at: new Date(), tone: 'info', text: '', where: '', detail: '', ...x }); if (told.length > MOST_TOLD) told.shift(); return told[told.length - 1]; };
    window.reportFailure = (where, error, options) => {
      now = put({ tone: 'error', where: String(where), detail: error && error.message ? `${error.name || 'Error'}: ${error.message}` : String(error) });
      try { report(where, error, options); } finally { now = null; }
    };
    window.showFailureBanner = (text, tone = 'error') => {
      if (now) now.text = String(text); else put({ tone, text: String(text) });
      show(text, tone);
    };
  }());

  /* Which version of the page this is: the day its scripts were last changed. */
  function pageVersion() {
    const days = [...document.scripts].map((s) => (/[?&]v=(\d{8})/.exec(s.src) || [])[1]).filter(Boolean).sort();
    const last = days[days.length - 1];
    return last ? `${last.slice(0, 4)}-${last.slice(4, 6)}-${last.slice(6)}` : 'unknown';
  }

  function reportText() {
    const r = state.source && state.source.summary.release;
    const clock = (at) => at.toTimeString().slice(0, 8);
    const root = document.documentElement;
    return [
      'What I did, and what happened:', '', '',
      `Chart of Nuclides, version ${pageVersion()}, at ${location.host || 'a copy on a computer'}`,
      `Database: ${r ? `${releaseName()}, ${r.nuclides} nuclides${state.source.kind === 'builtin' ? '' : ', opened in the browser'}` : 'none'}`,
      `On show: ${r ? ui.addressOf({ whole: true }) : location.href}`,
      `Browser: ${navigator.userAgent}`,
      `Window: ${innerWidth} × ${innerHeight}, ${devicePixelRatio} ${devicePixelRatio === 1 ? 'dot' : 'dots'} a pixel, ${root.dataset.theme === 'dark' ? 'dark' : 'light'}${root.classList.contains('nz-full') ? ', full window' : ''}`,
      told.length ? 'Messages:' : 'No messages.',
      ...told.map((m) => [`  ${clock(m.at)} ${m.text || '(not told)'}`, ...[m.where && `in ${m.where}`, m.detail].filter(Boolean).map((t) => `      ${t}`)].join('\n')),
      '',
    ].join('\n');
  }

  /* The report as a message in the reader's own mail program, for them to address: whom to is at the foot of the site's
     pages, and the dialog says so. A message longer than this is cut by some programs. */
  const MOST_MAILED = 1500;
  function mailAddress() {
    const text = $('nzReportText').value;
    const cut = text.length > MOST_MAILED ? `${text.slice(0, MOST_MAILED)}\n… (the rest: press Copy, and paste it here)` : text;
    $('nzReportMail').href = `mailto:?subject=${encodeURIComponent('Chart of Nuclides: a problem')}&body=${encodeURIComponent(cut)}`;
  }

  /* ---------------------------------------------------------------------
     The (i) panels that belong to no one view
     --------------------------------------------------------------------- */
  /* Plain text, which has no superscripts: names with a hyphen. No Greek letter in a heading: the panel sets them in capitals. */
  const TOPICS = {
    chart: () => {
      const on = (...ids) => ids.includes(state.colour);
      return {
        kicker: 'Chart',
        title: 'What the colours and marks show',
        lead: 'Each cell is a nuclide in its ground state, with its number of neutrons across and of protons up. A press on it opens the nuclide in the panel, and the frames and arrows are its decay chain.',
        sections: [
          { heading: 'Colour by', choices: [
            ['Half-life', 'How long the ground state lives. Stable nuclides are the darkest, or in the dark theme the lightest.', on('halflife')],
            ['Decay mode', 'The way most of its decays go.', on('mode')],
            ['Energy released', 'The Q-value of a decay. Where it is negative the decay cannot happen.', on('qb', 'qe', 'qa', 'q2b', 'qbn')],
            ['Energy to remove', 'What it takes to take one or two neutrons or protons out. Beyond the drip lines it is negative; past a closed shell it falls.', on('sn', 'sp', 's2n', 's2p')],
            ['E(2⁺₁), even-even', 'The energy of the first 2⁺ level, for nuclides with even numbers of both protons and neutrons. It is high at closed shells.', on('e2')],
            ['Evaluation date', 'When the nuclide’s adopted data were last entered.', on('year')],
          ] },
          { heading: 'Marks', list: [
            'A notch in a cell’s corner: the nuclide has isomers.',
            'Double lines: the magic numbers 2, 8, 20, 28, 50, 82 and 126.',
            '**Chain** draws the decay chain of the nuclide over the chart. The settings beside the view tabs say which members and branches are in it.',
            'Press an entry of the legend to keep its nuclides picked out, and **Show all** to let go of them.',
            'Grey: no value, or one that does not agree with those of the neighbouring nuclides.',
          ] },
        ],
        more: { label: 'The chart', id: 'help-chart' },
      };
    },
    chain: () => ({
      kicker: 'Decay chain',
      title: 'What is drawn of a chain',
      lead: 'The chain begins with the nuclide you chose. A box is a nuclide or an isomer, and an arrow goes to what it decays to, with the share of its decays that go that way. A press on a box opens that member in the panel and leaves the chain as it is.',
      sections: [
        { heading: 'Settings, beside the view tabs', text: 'The chart draws the same chain, so they are for both.', choices: [
          ['Direction: daughters', 'Everything the nuclide decays to.', state.chainOpt.dir !== 'up'],
          ['Direction: parents', 'Every nuclide that decays to it, directly or through others, with only the branches that lead to it.', state.chainOpt.dir === 'up'],
          ['Branches', 'A branch that takes less than this share of a nuclide’s decays is left out.'],
          ['Members', 'With T½ ≥ 1 y, say, every member that lives less is left out, but never the one the chain begins with. The arrow goes straight on to where it decays, and is marked “via” it. The Inventory tab takes the chain as it is drawn.'],
        ] },
        { heading: 'Layout', choices: [
          ['grid', 'Atomic number across and mass number down: α decay goes down and to the left, β⁻ decay to the right. The colours are those of the half-lives.', state.chainOpt.style !== 'series'],
          ['series', 'α decay straight down, β decay across, so that a long series is a column. It is how Radionuclide Decay Chains draws it.', state.chainOpt.style === 'series'],
        ] },
        { heading: 'Signs', list: [
          'A dashed arrow and `*`: a branch that ENSDF does not state, and that the page has inferred.',
          '`†`: a share that goes through a branch known only as a limit.',
        ] },
      ],
      more: { label: 'The decay chain', id: 'help-chain' },
    }),
    nuclide: {
      kicker: 'Nuclide',
      title: 'How the values are to be read',
      lead: 'The small figures after a value are the uncertainty of its last ones: 30.08 y 9 is 30.08 ± 0.09 years.',
      sections: [
        { heading: 'Life and decay', list: [
          '**Partial T½**: the half-life the state would have if it decayed that way alone.',
          '**By its decay data set**: the adopted data do not state the branch, and the data set of the decay does. **Inferred**: neither does, and the Q-values leave only one way open. **Assumed**: an excited state with no decay given decays by gamma emission.',
          '`*` after a parent: the share is inferred or assumed in the same way.',
          'A spin or parity in brackets is not certain.',
        ] },
        { heading: 'Energy and heat', list: [
          '**Energy per decay** is what the nuclide itself gives off, without its neutrinos: Cs-137 has next to no photons, since the 662 keV line is that of Ba-137m.',
          '**Decay heat** is that energy for a gram, and for 1 TBq. The second figure has the short-lived daughters with it: those that live less than a tenth as long as the nuclide, and less than a year.',
          'What fission sets free is not counted. A ≥ says that not all of the energy is known.',
        ] },
        { heading: 'Q-values and separation energies', list: [
          'Those of the ground state. **From systematics** is not measured, but estimated from the neighbouring nuclides.',
          'Some are worked out from the values of other nuclides, and the row says which: a Q-value for two beta decays is the sum of two.',
          'A value that does not agree with those of the neighbours stands as the file has it, with a word of warning.',
        ] },
      ],
      more: { label: 'Notation and terms', id: 'help-terms' },
    },
    levels: {
      kicker: 'Levels',
      title: 'How a row is read',
      lead: 'Each row is a level: its energy in keV, its spin and parity, and its half-life where it is known. The γ rays that leave it stand under it.',
      sections: [
        { heading: 'A gamma ray', text: '`γ 455.490 3 (100) E2 → 0.0` is, in order: its energy, with the uncertainty of the last figures; in brackets its intensity beside the others from the same level, the strongest as a rule 100; its multipolarity; and the energy of the level it ends in.' },
        { heading: 'Find', list: [
          '`1147` keeps the levels at that energy, and those that a γ ray of that energy leaves.',
          '`500-600` keeps what lies between.',
          '`2+` keeps the levels that may have that spin and parity.',
          '`1 ns` keeps the levels that live that long or longer, and `< 1 ns` those that live shorter.',
        ] },
        { heading: 'Marks', list: ['**g.s.**, **m**, **m2**: the level is the ground state or an isomer, and a press shows it as the nuclide’s state.', '`?`: the evaluators are not certain of the level.', '`+X`: the energy is counted from a level whose own is not known.'] },
      ],
      more: { label: 'Levels, radiation and data sets', id: 'nzHelpRadiation' },
    },
    datasets: {
      kicker: 'Data sets',
      title: 'What the evaluators had to go by',
      lead: 'Everything ENSDF files under the nuclide: one data set of adopted values, and one for each decay and each kind of reaction in which its levels have been seen.',
      sections: [
        { heading: 'The kinds', choices: [
          ['adopted', 'The recommended values, from all the others together. The Nuclide and Levels tabs have them.'],
          ['decay', 'Of a decay that ends in this nuclide. A press on its name opens that decay as a scheme.'],
          ['reaction', 'Of levels seen when a target is hit by something: (n,γ) is a neutron taken up, and a γ ray given off.'],
        ] },
        { heading: 'References', text: 'A key such as 1977We02 is a paper: its year, two letters of the first author’s name, and a number. It opens in NNDC’s Nuclear Science References.' },
      ],
      more: { label: 'Levels, radiation and data sets', id: 'nzHelpRadiation' },
    },
    inventory: () => ({
      kicker: 'Inventory',
      title: 'What is left, and what has grown in',
      lead: 'Give a member of the chain an amount at the start, and every other is followed over time. The nuclide that the chain begins with has 1 Bq until you type something else.',
      sections: [
        { heading: 'Inventory of', choices: [
          ['the chain', 'The chain on show, as it is drawn: any of its members can have an amount.', state.inv.of !== 'mix'],
          ['several nuclides', 'As many as you like, with amounts of their own, and all that they decay to. Paste them as a list, one on each line: `Cs-137 5 MBq`.', state.inv.of === 'mix'],
        ] },
        { heading: 'Amounts', list: ['In Bq, Ci, mol, atoms, g or a multiple of them. The unit can be typed with the number: `37 kBq`.', '**By dates** counts the time from the day the amounts are of to another day.'] },
        { heading: 'Time', list: [
          'The table shows the values at the time under the pointer, or at the one typed at **Values at**. A press on the chart gives the table back to the pointer.',
          '**Run through** moves the time from the start to the end. In the drawing of the chain each box fills to its member’s share of the whole.',
          '**When is a value reached?** answers the other way: how long until the activity is down to this.',
        ] },
        { heading: 'Members left out', text: 'A member that the chain’s settings leave out decays as fast as it is made, and what it gives off is counted with the one that feeds it. Set **Members** to all, and each is followed by itself.' },
      ],
      more: { label: 'Inventory over time', id: 'help-inventory' },
    }),
  };

  /* The (i) and its panel are the site's (kvot-info.js); each view adds its own topic to these. */
  function setupHelp() {
    KvotInfo.setup({ topics: TOPICS, onMore: (more) => showHelp(more.id) });
    /* The panel is a part of the page with a name, as whoever does not see it finds it. */
    document.addEventListener('kvot-info-change', () => {
      const panel = $('kvot-info-panel'), title = panel && panel.querySelector('.info-panel-title');
      if (!title) return;
      title.id = 'nzInfoTitle';
      panel.setAttribute('aria-labelledby', title.id);
    });
    $('nzReportMail').addEventListener('pointerdown', mailAddress);
    $('nzReportMail').addEventListener('click', mailAddress);
  }

  registerActions({
    'nz:help': () => {
      /* The ? of the toolbar: to the Help, and from it back to the nuclide. */
      if (state.tab === 'help' && !ui.panelFolded()) { ui.setTab('nuclide'); return; }
      showHelp();
      $('nzHelpFind').focus({ preventScroll: true });
    },
    'nz:helpGo': (ev, el) => {
      if (otherTab(ev, el)) return;
      ev.preventDefault();
      showHelp(el.dataset.topic);
    },
    'nz:helpFind': () => find(),
    'nz:helpKey': (ev, el) => {
      if (ev.key === 'Escape' && el.value) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        el.value = '';
        find();
      } else if (ev.key === 'Enter') {
        const h = headings().find((x) => x.getClientRects().length);
        if (h && el.value) { h.scrollIntoView({ block: 'start' }); h.focus({ preventScroll: true }); }
      }
    },
    'nz:report': () => {
      const field = $('nzReportText');
      field.value = reportText();
      $('nzReportSay').textContent = '';
      $('nzReport').showModal();
      /* What the reader did is written over the rest. */
      field.focus({ preventScroll: true });
      field.setSelectionRange(field.value.indexOf('\n') + 1, field.value.indexOf('\n') + 1);
      field.scrollTop = 0;
    },
    /* Said in the dialog: the page's own messages are behind it. */
    'nz:reportCopy': () => copyText($('nzReportText').value).then(() => { $('nzReportSay').textContent = 'Copied.'; }, (e) => {
      ignoreFailure('ensdf:report', e);
      $('nzReportSay').textContent = 'The browser did not let the page copy: mark the text, and copy it with the keys.';
    }),
    'nz:reportClose': () => $('nzReport').close(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    showHelp, helpTopic, renderHelp, setupHelp,
  });
}(EnsdfUI));
