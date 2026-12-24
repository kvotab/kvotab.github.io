/* ==========================================================================
   THE LANDING PAGE  (index.html, and the projects on 404.html)

   Draws site.js's project cards with their pictures and, over them, what leads
   to the right one: a search, the groups to jump between and the projects
   opened lately. Opening a file from here is landing-open.js.

     LANDING.projects(gridId, { recent })   the cards, and what is over them
     LANDING.contact()                      the copy buttons and the map
     LANDING.suggest(elementId)             404.html: what the address may mean

   The projects themselves, their descriptions and the words the search reads
   are ALL_PROJECTS in site.js: a new project is added there, and its picture
   is resources/images/<its page's name>-icon.svg.
   ========================================================================== */

const LANDING = (() => {
  'use strict';

  const pageOf = project => project.href.replace(/^\.\//, '');

  // ── The pictures ───────────────────────────────────────────────────────────

  // The projects whose picture does not go by their page's name.
  const ICONS = {
    'kompartment.html': './kompartment/icon.svg',
    'dose_coefficients.html': './resources/images/dose-icon.svg',
    'uppsala.html': './resources/images/sl-icon.svg',
    'solna.html': './resources/images/sl-icon.svg',
  };

  function iconOf(project) {
    const page = pageOf(project);
    return ICONS[page] || `./resources/images/${page.replace(/\.html$/, '').toLowerCase()}-icon.svg`;
  }

  // ── The projects opened lately ─────────────────────────────────────────────
  /*
    The addresses of the projects opened from this page, the latest first, kept
    in this browser's storage and sent nowhere. privacy.html says so, and has
    to be kept in step with what is kept here.
  */
  const RECENT_KEY = 'kvot-recent';
  const RECENT_MOST = 5;

  function recentProjects() {
    let kept = [];
    try { kept = JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch (e) { /* none, or not to be read */ }
    if (!Array.isArray(kept)) return [];
    return kept.map(page => KVOT.PROJECTS.find(p => pageOf(p) === page)).filter(Boolean);
  }

  function remember(project) {
    const pages = [project, ...recentProjects().filter(p => p !== project)].slice(0, RECENT_MOST).map(pageOf);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(pages)); } catch (e) { /* nothing is kept, then */ }
  }

  function forget() {
    try { localStorage.removeItem(RECENT_KEY); } catch (e) { /* nothing was kept */ }
  }

  // A project's link pressed on this page, in the menu too, in this tab or a new one.
  function rememberPressed(e) {
    if (e.type === 'auxclick' && e.button !== 1) return;
    const link = e.target.closest && e.target.closest('a[href]');
    const project = link && KVOT.PROJECTS.find(p => p.href === link.getAttribute('href'));
    if (project) remember(project);
  }

  // ── What a search finds ────────────────────────────────────────────────────

  const wordsOf = text => KVOT.foldForSearch(text).match(/[a-z0-9]+/g) || [];

  // How many letters have to be put in, left out, changed or swapped with the
  // next one to make one word of the other.
  function distance(a, b) {
    const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
    for (let i = 1; i <= a.length; i++) {
      rows[i] = [i];
      for (let j = 1; j <= b.length; j++) {
        const same = a[i - 1] === b[j - 1] ? 0 : 1;
        rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + same);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
        }
      }
    }
    return rows[a.length][b.length];
  }

  // Whether a word is one of these, or near one: the beginning of it, or a
  // letter or two away from it or from its beginning. 1 for one of them, a
  // little less for one that is near, 0 for none.
  function likeness(word, words) {
    if (words.some(w => w.startsWith(word))) return 1;
    const most = word.length < 4 ? 0 : word.length < 7 ? 1 : 2;
    let least = most + 1;
    for (const w of words) {
      for (const n of [word.length - 1, word.length, word.length + 1, w.length]) {
        least = Math.min(least, distance(word, w.slice(0, n)));
      }
    }
    return least <= most ? 1 - 0.1 * least : 0;
  }

  // The projects nearest to a search that finds none: those with the most of
  // its words, a misspelt one counted for the one it is nearest to.
  function closest(query) {
    const all = wordsOf(query);
    const words = all.some(w => w.length > 2) ? all.filter(w => w.length > 2) : all;
    const scored = KVOT.PROJECTS.map(project => {
      const own = wordsOf(`${project.label} ${pageOf(project).replace(/\.html$/, '')} ${project.desc} ${project.words || ''}`);
      return { project, score: words.reduce((sum, w) => sum + likeness(w, own), 0) };
    });
    const best = Math.max(...scored.map(s => s.score));
    if (best < 0.75) return [];
    return scored.filter(s => s.score > best - 0.05).map(s => s.project).slice(0, 6);
  }

  // A text with the words of the search marked in it, accents and case aside.
  function marked(text, words) {
    let folded = '';
    const at = [];                    // where in the text each folded letter came from
    for (let i = 0; i < text.length; i++) {
      for (const letter of KVOT.foldForSearch(text[i])) { folded += letter; at.push(i); }
    }
    const hit = new Array(text.length).fill(false);
    for (const word of words) {
      for (let i = folded.indexOf(word); i >= 0; i = folded.indexOf(word, i + 1)) {
        for (let k = i; k < i + word.length; k++) hit[at[k]] = true;
      }
    }
    const out = document.createDocumentFragment();
    for (let i = 0; i < text.length;) {
      let j = i;
      while (j < text.length && hit[j] === hit[i]) j++;
      const piece = document.createTextNode(text.slice(i, j));
      if (hit[i]) {
        const mark = document.createElement('mark');
        mark.append(piece);
        out.append(mark);
      } else {
        out.append(piece);
      }
      i = j;
    }
    return out;
  }

  // ── The cards, and what is over them ───────────────────────────────────────

  function element(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
      if (name in el && name !== 'role') el[name] = value; else el.setAttribute(name, value);
    }
    el.append(...children);
    return el;
  }

  function projects(gridId, { recent = false } = {}) {
    const grid = document.getElementById(gridId);
    const finder = document.querySelector('.finder');
    if (!grid || !finder) return;
    const section = grid.closest('.projects');
    const narrow = window.matchMedia('(max-width: 700px)');
    KVOT.renderProjectCards(gridId, { icon: iconOf });

    const cards = [...grid.querySelectorAll('.project-card')].map(el => ({
      el,
      project: KVOT.PROJECTS.find(p => p.href === el.getAttribute('href')),
      title: el.querySelector('.project-card-title'),
      desc: el.querySelector('.project-card-desc'),
    }));

    // ── Drawn ──
    // (Not autocomplete="off": Safari empties such a field on the way back from
    // another page, and leaves the cards found. A field without a name has
    // nothing suggested for it.)
    const field = element('input', {
      type: 'search', className: 'finder-field', placeholder: 'Find a project', 'aria-label': 'Find a project',
      spellcheck: false, 'aria-controls': gridId, enterkeyhint: 'go',
    });
    const status = element('p', { className: 'finder-status', role: 'status' });
    const search = element('div', { className: 'finder-search' });
    search.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>';
    search.append(field, element('kbd', { className: 'finder-key', title: 'Press / to come here', 'aria-hidden': 'true' }, '/'));
    finder.querySelector('.finder-lead').append(element('div', { className: 'finder-tools' }, search));

    const groups = KVOT.projectGroups().map(g => {
      const count = element('span', { className: 'finder-count' }, String(g.projects.length));
      // The whole address: on 404.html a bare "#..." would lead to the front page (its <base>).
      const link = element('a', { href: `${location.pathname}${location.search}#projects-${g.id}` }, g.label, ' ', count);
      return { link, count, of: g.projects.length, title: document.getElementById(`projects-${g.id}`) };
    });
    const strip = element('nav', { className: 'finder-groups', 'aria-label': 'Groups of projects' }, ...groups.map(g => g.link));
    finder.append(element('div', { className: 'finder-row' }, strip, status));

    // ── The projects opened lately ──
    const row = element('section', { className: 'recent', 'aria-labelledby': 'recent-title' });
    let drawn = null;
    if (recent) {
      grid.before(row);
      drawRecent();
      document.addEventListener('click', rememberPressed);
      document.addEventListener('auxclick', rememberPressed);
      // Back from a project, in this tab or another, the page may be the very
      // one that was left. The row may be new or taller then, and the page
      // stays where it was.
      const again = () => {
        const before = grid.getBoundingClientRect().top;
        drawRecent();
        window.scrollBy(0, grid.getBoundingClientRect().top - before);
      };
      window.addEventListener('pageshow', e => { if (e.persisted) again(); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });
    }

    function drawRecent() {
      const opened = recentProjects();
      row.hidden = !opened.length || !!field.value.trim();
      const pages = opened.map(pageOf).join(' ');
      if (pages === drawn) return;
      drawn = pages;
      row.replaceChildren();
      if (!opened.length) return;
      const clear = element('button', { type: 'button', className: 'recent-forget', title: 'Clear this list, which only this browser keeps' }, 'Forget');
      // (The keyboard goes on from the groups. In the field it would bring up a phone's.)
      clear.addEventListener('click', () => { forget(); drawRecent(); groups[0].link.focus({ preventScroll: true }); });
      row.append(
        element('h3', { className: 'project-group-title', id: 'recent-title' }, 'Opened lately'),
        element('ul', { className: 'recent-list' }, ...opened.map(p => element('li', {},
          element('a', { href: p.href, title: p.desc },
            element('img', { src: iconOf(p), alt: '', width: 20, height: 20 }), element('span', {}, p.label))))),
        clear);
    }

    // ── The search ──
    let best = null;
    let resting = 0;

    function draw(card, words) {
      card.title.replaceChildren(marked(card.project.label, words));
      card.desc.replaceChildren(marked(card.project.desc, words));
      // Found by a word that is nowhere on the card: the word is said.
      const why = card.el.querySelector('.project-card-why');
      if (why) why.remove();
      const seen = KVOT.foldForSearch(`${card.project.label} ${card.project.desc}`);
      const unseen = (card.project.words || '').split(/\s+/)
        .filter(own => words.some(w => !seen.includes(w) && KVOT.foldForSearch(own).startsWith(w)));
      if (!unseen.length) return;
      card.desc.after(element('span', { className: 'project-card-why' }, 'also: ', marked(unseen.join(', '), words)));
    }

    function find() {
      const query = field.value.trim();
      const ranks = new Map(KVOT.findProjects(query).map(f => [f.project, f.rank]));
      const near = ranks.size ? [] : closest(query);
      // A word of one letter is in every card and says nothing marked.
      const words = query.toLowerCase().split(/\s+/).map(w => KVOT.foldForSearch(w).replace(/^\.+(?=\w)/, '')).filter(w => w.length > 1);
      const shows = p => !query || ranks.has(p) || near.includes(p);

      let first = null;
      for (const card of cards) {
        card.el.hidden = !shows(card.project);
        card.el.style.setProperty('--rank', query && ranks.get(card.project) || 0);
        draw(card, card.el.hidden || near.length ? [] : words);
        if (card.el.hidden) continue;
        if (!first || ranks.get(card.project) < ranks.get(first.project)) first = card;
      }
      if (best) best.el.classList.remove('picked');
      best = query ? first : null;
      if (best) best.el.classList.add('picked');

      for (const g of groups) {
        const section = g.title.closest('.project-group');
        const shown = section.querySelectorAll('.project-card:not([hidden])').length;
        section.hidden = !shown;
        g.count.textContent = String(shown);
        g.link.classList.toggle('none', !shown);
      }
      if (section.classList.contains('finding') !== !!query) {
        section.classList.toggle('finding', !!query);
        measure();
      }
      row.hidden = !!query || !row.children.length;
      status.textContent = !query ? ''
        : ranks.size ? `${ranks.size} of ${cards.length} projects`
        : near.length ? `Nothing matches “${query}”. The closest:`
        : `Nothing matches “${query}”. Try another word, in English or Swedish.`;
      clearTimeout(resting);
      resting = setTimeout(keep, 300);
      follow();
    }

    /*
      What is found is shown from its beginning, wherever the page was. And if
      the likeliest is out of sight, as under the keyboard of a tablet or a
      phone, the bar goes to the top of the window; in a narrow window always,
      so that the page does not move back and forth from letter to letter. (Not
      before something is written: as the keyboard comes up Safari moves the
      page itself, as far as was needed before anything else had moved it.)
    */
    const seen = () => window.visualViewport || { height: window.innerHeight, pageTop: window.scrollY };

    function toTop() {
      const header = parseFloat(getComputedStyle(finder).getPropertyValue('--header-height'));
      const past = section.getBoundingClientRect().top + (narrow.matches ? leadOf('.finder-tools') : 0) - header;
      const under = best ? best.el.getBoundingClientRect().bottom - (seen().pageTop - window.scrollY) - seen().height : 0;
      if (past < 0 || under > 0 || narrow.matches) window.scrollBy(0, past);
    }
    field.addEventListener('input', () => { find(); if (field.value.trim()) toTop(); });
    // The list dragged by a finger: a keyboard on the screen makes room.
    document.addEventListener('touchmove', e => {
      if (document.activeElement !== field || e.target === field) return;
      if (narrow.matches || seen().height < 0.8 * window.innerHeight) field.blur();
    }, { passive: true });

    // Back from a project the search is still there. It is kept once the typing
    // rests, and before a link is followed: Safari refuses a page that does this
    // a hundred times in ten seconds, which a key held down would.
    const looked = () => history.state && history.state.find || '';
    function keep() {
      clearTimeout(resting);
      const query = field.value.trim();
      if (looked() === query) return;
      try { history.replaceState({ ...history.state, find: query }, ''); } catch (e) { ignoreFailure('LANDING.keep', e); }
    }
    document.addEventListener('click', keep, true);
    window.addEventListener('hashchange', () => { if (field.value.trim()) find(); });

    // ── The keyboard ──
    // The card nearest above, below or beside another, as they lie on the page.
    function beside(card, key) {
      const from = card.getBoundingClientRect();
      const shown = cards.filter(c => !c.el.hidden).map(c => c.el);
      if (key === 'ArrowRight') return shown[shown.indexOf(card) + 1];
      if (key === 'ArrowLeft') return shown[shown.indexOf(card) - 1];
      let nearest = null, least = Infinity;
      for (const el of shown) {
        const to = el.getBoundingClientRect();
        const down = key === 'ArrowDown' ? to.top - from.bottom : from.top - to.bottom;
        if (down < -1) continue;
        const far = down * 10 + Math.abs(to.left - from.left);
        if (far < least) { least = far; nearest = el; }
      }
      return nearest;
    }

    field.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if (e.key === 'Enter' && best) {
        e.preventDefault();
        best.el.click();
      } else if (e.key === 'ArrowDown' && best) {
        e.preventDefault();
        best.el.focus();
      } else if (e.key === 'Escape') {
        if (!field.value) { field.blur(); return; }
        e.preventDefault();
        field.value = '';
        find();
      }
    });
    // The arrows walk what a search has found; without one they scroll the page.
    grid.addEventListener('keydown', e => {
      const card = e.target.closest('.project-card');
      if (!card || !field.value.trim() || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.key === 'Escape') { field.focus(); return; }
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      (beside(card, e.key) || (e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? field : card)).focus();
    });
    document.addEventListener('keydown', e => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (e.target.closest('input, textarea, select, [contenteditable], dialog')) return;
      e.preventDefault();
      field.focus();
      field.select();
    });

    // ── The bar over the cards, as the page scrolls ──
    /*
      The bar stays under the header while the projects go by. In a narrow
      window it is its last row alone that stays, the groups: the rows above it
      go in under the header first. During a search there the groups are away,
      and the field stays too. landing.css has the two heights from here.
    */
    let asked = 0;
    let current = null;

    // How far down the bar one of its rows begins, with a little air over the field.
    function leadOf(row) {
      return finder.querySelector(row).getBoundingClientRect().top - finder.getBoundingClientRect().top - (row === '.finder-tools' ? 8 : 0);
    }

    function measure() {
      const whole = finder.getBoundingClientRect().height;
      const lead = !narrow.matches ? 0 : leadOf(section.classList.contains('finding') ? '.finder-tools' : '.finder-row');
      document.documentElement.style.setProperty('--finder-lead', `${Math.round(lead)}px`);
      document.documentElement.style.setProperty('--finder-stays', `${Math.round(whole - lead)}px`);
      follow();
    }

    // Which group is in view, and whether the bar has left its place.
    function follow() {
      const bar = finder.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(finder).top) || 0;
      finder.classList.toggle('stuck', window.scrollY > 0 && bar.top <= top + 0.5);
      let now = null;
      for (const g of groups) {
        const box = g.title.getBoundingClientRect();
        if (box.height && box.top <= bar.bottom + 24) now = g;
      }
      if (now === current) return;
      if (current) current.link.removeAttribute('aria-current');
      current = now;
      if (now) now.link.setAttribute('aria-current', 'true');
      strip.scrollLeft = now ? now.link.offsetLeft - (strip.clientWidth - now.link.offsetWidth) / 2 : 0;
    }
    const soon = () => { cancelAnimationFrame(asked); asked = requestAnimationFrame(follow); };
    window.addEventListener('scroll', soon, { passive: true });
    if (window.visualViewport) visualViewport.addEventListener('resize', soon);     // a phone's keyboard
    new ResizeObserver(measure).observe(finder);
    narrow.addEventListener('change', measure);

    field.value = looked();
    find();
    measure();
  }

  // ── Contact ────────────────────────────────────────────────────────────────

  // The text put on the clipboard; or, where the browser does not let a page
  // do that, left chosen for the keyboard to copy. True if it was copied.
  async function copy(text, el) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      ignoreFailure('LANDING.copy', e);        // refused, or there is no clipboard: the old way
    }
    const chosen = window.getSelection();
    chosen.selectAllChildren(el);
    if (chosen.toString().trim() !== text) return false;
    try { return document.execCommand('copy'); } catch (e) { return false; }
  }

  function contact() {
    const drawn = {
      mail: ['0 0 512 512', KVOT.ICON_MAIL],
      phone: ['0 0 512 512', KVOT.ICON_PHONE],
      address: ['0 0 32 32', KVOT.ICON_ADDRESS],
      orgnr: ['0 0 1024 1024', KVOT.ICON_ORGNR],
      vat: ['0 0 122.88 111.5', KVOT.ICON_VAT],
    };
    document.querySelectorAll('[data-contact-icon]').forEach(el => {
      const [box, path] = drawn[el.dataset.contactIcon];
      el.innerHTML = `<svg viewBox="${box}" aria-hidden="true" focusable="false">${path}</svg>`;
    });

    const said = element('p', { className: 'contact-said', role: 'status' });
    document.querySelector('.contact-list').after(said);
    let settle = () => {};             // puts the button pressed last back as it was
    document.querySelectorAll('[data-copy]').forEach(el => {
      const button = element('button', { type: 'button', className: 'contact-action', 'aria-label': `Copy the ${el.dataset.copyName}` }, 'copy');
      button.addEventListener('click', async () => {
        const done = await copy(el.dataset.copy, el);
        settle();
        button.textContent = done ? 'copied' : 'chosen';
        said.textContent = done ? `The ${el.dataset.copyName} is copied.`
          : 'This browser does not let the page copy. The text is chosen: copy it with the keyboard.';
        said.classList.toggle('shown', !done);
        const later = setTimeout(() => settle(), done ? 1500 : 6000);
        settle = () => {
          clearTimeout(later);
          button.textContent = 'copy';
          said.textContent = '';
          said.classList.remove('shown');
          settle = () => {};
        };
      });
      el.after(button);
    });

    const map = document.querySelector('.contact-map');
    if (map) {
      map.hidden = false;
      map.addEventListener('click', () => KVOT.toggleMap());
    }
  }

  // ── The address that is not there (404.html) ───────────────────────────────

  // The projects that an address may have been meant for: "/farf31.html" is
  // FARF31.html, "/dose" the dose coefficients.
  function suggest(elementId) {
    const el = document.getElementById(elementId);
    if (!el) return;
    let asked = '';
    try { asked = decodeURIComponent(location.pathname); } catch (e) { return; }
    asked = asked.replace(/\.\w+$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (asked.length < 2) return;
    const named = KVOT.findProjects(asked).filter(f => f.rank < 2).map(f => f.project);
    const meant = named.length ? named : closest(asked);
    if (!meant.length || meant.length > 4) return;
    const links = meant.flatMap((p, i) => [i ? (i === meant.length - 1 ? ' or ' : ', ') : '', element('a', { href: p.href }, p.label)]);
    el.replaceChildren('Did you mean ', ...links, '?');
    el.hidden = false;
  }

  return { projects, contact, suggest, iconOf, remember, element };
})();
