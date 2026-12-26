/**
 * site.js - Shared components for kvot ab website
 * Generates header, navigation, footer, and map for all pages.
 */

const KVOT = (() => {
  // ── Icons ──────────────────────────────────────────────────────────────────
  // Path data lives in kvot-icons.js; see the note there.

  if (typeof KVOT_ICONS === 'undefined') {
    /* A bare destructuring TypeError here would say nothing about the cause. */
    reportFailure('site.js', new Error('kvot-icons.js must load before site.js'), {
      userMessage: 'The page could not draw its header and footer.'
    });
  }
  const { LOGO_SVG, MARKER_SVG, ICON_ADDRESS, ICON_PHONE, ICON_MAIL,
          ICON_LINKEDIN, ICON_MATLAB, ICON_GITHUB, ICON_ORGNR, ICON_VAT } =
    (typeof KVOT_ICONS === 'undefined' ? {} : KVOT_ICONS);

  // ── All projects ───────────────────────────────────────────────────────────

  /*
    The menu and the landing page list the projects under these headings, in
    this order, and each project names its own. Within a heading the projects
    keep their order in ALL_PROJECTS. A project naming a heading that is not
    here is listed under "Other" at the end rather than left out.

    `words` is what else somebody might look for a project by, in English and
    in Swedish: what it is about, and the files it opens. The search in the menu
    and on the landing page reads them; no page shows them. Leave out what the
    name and the description already say.
  */
  const PROJECT_GROUPS = [
    { id: 'data', label: 'Data and statistics' },
    { id: 'nuclear', label: 'Nuclear data and dose' },
    { id: 'models', label: 'Modelling' },
    { id: 'documents', label: 'Reports and references' },
    { id: 'accounts', label: 'Accounts and tax' },
    { id: 'everyday', label: 'Everyday' },
  ];

  const ALL_PROJECTS = [
    {
      href: './rb.html',
      label: 'Data Browser',
      group: 'data',
      desc: 'Open HDF5, NetCDF, MATLAB, CSV and JSON files: walk the tree, plot and export.',
      words: 'h5 he5 hdf nc npy npz numpy fig xml excel viewer compare datafil visa jämför',
    },
    {
      href: './ensdf.html',
      label: 'Chart of Nuclides',
      group: 'nuclear',
      desc: 'Every ENSDF nuclide by N and Z, with its levels, radiation and decay chain.',
      words: 'isotope half-life gamma alpha beta energy spectrum nuklidkarta isotop halveringstid sönderfall',
    },
    {
      href: './distributions.html',
      label: 'Probability Distributions',
      group: 'data',
      desc: 'Define, compare, sample and fit 38\u00a0families of probability distributions.',
      words: 'normal lognormal weibull triangular histogram Monte Carlo percentile AIC mixture bootstrap sannolikhetsfördelning slumptal statistik',
    },
    {
      href: './kompartment.html',
      label: 'Kompartment',
      group: 'models',
      desc: 'Draw compartment models and solve them, with uncertainty and calibration.',
      words: 'box model ODE differential equations Ecolego eco eas sensitivity Sobol Monte Carlo biosphere kompartmentmodell känslighetsanalys osäkerhet',
    },
    {
      href: './smui.html',
      label: 'User Interface for statsmodels',
      group: 'data',
      desc: 'A statistics workbench in the style of JMP, computed by statsmodels.',
      words: 'regression ANOVA t-test GLM mixed model time series table csv xlsx SPSS SAS Stata Parquet Python statistik dataanalys tabell',
    },
    {
      href: './pylab.html',
      label: 'PyLAB',
      group: 'data',
      desc: 'A desktop for programs in the MATLAB language, compiled to Python and NumPy.',
      words: 'Octave script m-file mat plot matrix SciPy editor debugger programmering matris',
    },
    {
      href: './rtm.html',
      label: 'Reactive Transport',
      group: 'models',
      desc: 'Write reactions the usual way and solve them in a batch reactor or a column.',
      words: 'chemistry PHREEQC kinetics equilibrium diffusion advection batch groundwater kemi grundvatten jämvikt',
    },
    {
      href: './skbref.html',
      label: 'SKB Reference Checker',
      group: 'documents',
      desc: 'Check citations and reference lists against the SKB reference guides.',
      words: 'report Word docx PDF SKBdoc writing guide Zotero referenser referenslista rapport',
    },
    {
      href: './zoterify.html',
      label: 'Zoterify',
      group: 'documents',
      desc: 'Turn the plain-text citations in a Word document into live Zotero citations.',
      words: 'reference bibliography docx sqlite referenser källhänvisningar',
    },
    {
      href: './skb_qa_summary.html',
      label: 'SKB QC Summary',
      group: 'documents',
      desc: 'How far the QC review has come: by workbook, input set and calculation case.',
      words: 'quality QA workbook Excel xlsx kvalitet granskning indata',
    },
    {
      href: './dose_coefficients.html',
      label: 'Dose Coefficients',
      group: 'nuclear',
      desc: 'Dose coefficients by age for ingestion and inhalation, and for external exposure.',
      words: 'sievert becquerel Sv/Bq ICRP 60 103 119 158 radon thoron intake risk radiation protection stråldos doskoefficienter intag strålskydd',
    },
    {
      href: './proj.html',
      label: 'Swedish Coordinate Conversions',
      group: 'data',
      desc: 'Convert between WGS\u00a084, SWEREF\u00a099 and RT\u00a090, one point or a pasted list.',
      words: 'map GPS latitude longitude address gpx kml geojson csv karta koordinater adress ort',
    },
    {
      href: './FARF31.html',
      label: 'FARF31 Far-Field Transport',
      group: 'models',
      desc: 'SKB’s far-field model: decay chains along a stream tube, with matrix diffusion.',
      words: 'KBS-3 geosphere fracture rock sorption retention advection dispersion nuclide geosfär berg spricka',
    },
    {
      href: './facsimile.html',
      label: 'Canister Radiolysis',
      group: 'models',
      desc: 'The FACSIMILE radiolysis and corrosion model of the gas in an intact canister.',
      words: 'KBS-3 spent fuel kinetics reactions fac radiolys kapsel',
    },
    {
      href: './erosion_corrosion.html',
      label: 'Erosion and Corrosion',
      group: 'models',
      desc: 'SKB’s buffer erosion and canister corrosion for every deposition hole of a KBS-3 layout.',
      words: 'bentonite copper sulphide failure PSAR SR-Site buffert kapsel korrosion sulfid',
    },
    {
      href: './SimpleFunctions.html',
      label: 'Simple Functions',
      group: 'models',
      desc: 'Radionuclide solubility limits in a failed canister, by SKB’s Simple Functions.',
      words: 'speciation groundwater thermodynamic uranium plutonium radium löslighet grundvatten kapsel',
    },
    {
      href: './rdc.html',
      label: 'Radionuclide Decay Chains',
      group: 'nuclear',
      desc: 'Explore decay chains from ICRP\u00a0107 or ENSDF and plot activity over time.',
      words: 'half-life becquerel Bq isotope Bateman inventory sönderfallskedja halveringstid aktivitet',
    },
    {
      href: './canister_inventory.html',
      label: 'Canister Inventory',
      group: 'nuclear',
      desc: 'A spent-fuel inventory canister by canister, at any time, beside PSAR\u2019s.',
      words: 'decay heat burnup reactor becquerel KBS-3 kapsel inventarium resteffekt bränsle',
    },
    {
      href: './logn.html',
      label: 'Lognormal Conversions',
      group: 'data',
      desc: 'Convert a lognormal between μ and σ, geometric mean and GSD, and percentiles.',
      words: 'standard deviation mode CV error factor detection limit probability plot log-normal lognormalfördelning medelvärde standardavvikelse',
    },
    {
      href: './arsredovisning.html',
      label: 'Digital årsredovisning',
      group: 'accounts',
      desc: 'Build a K2 annual report from a SIE file, as iXBRL for Bolagsverket.',
      words: 'accounts bokslut aktiebolag balansräkning resultaträkning bokföring noter',
    },
    {
      href: './inkomstdeklaration.html',
      label: 'Inkomstdeklaration',
      group: 'accounts',
      desc: 'Build the SRU files for Skatteverket from a SIE file.',
      words: 'tax return income INK2 INK3 INK4 NE skatt bolagsskatt aktiebolag enskild firma',
    },
    {
      href: './flashcards.html',
      label: 'Glosor',
      group: 'everyday',
      desc: 'Practise English and Spanish vocabulary on cards, in Swedish.',
      words: 'words languages school homework ord läxa språk engelska spanska skola',
    },
    {
      href: './winnetkakort.html',
      label: 'Winnetkakort',
      group: 'everyday',
      desc: 'Practise the arithmetic facts on Winnetka cards, in Swedish.',
      words: 'maths mathematics multiplication tables addition subtraction division fractions percent matte matematik multiplikationstabellen gånger huvudräkning skola',
    },
    {
      href: './blockmodellen.html',
      label: 'Blockmodellen',
      group: 'everyday',
      desc: 'Learn the Singapore bar model for word problems, step by step, in Swedish.',
      words: 'maths mathematics fractions ratio percent matte matematik textuppgifter problemlösning bråk procent skola',
    },
    {
      href: './bokstaver.html',
      label: 'Bokstäver',
      group: 'everyday',
      desc: 'Learn to write every letter the right way, with a pen on an iPad, in Swedish.',
      words: 'handwriting penmanship alphabet print Apple Pencil handstil skriva för hand bokstav alfabetet textning siffror skola',
    },
    {
      href: './gronsaker.html',
      label: 'Grönsakslandet',
      group: 'everyday',
      desc: 'Note the greens, fruit and nuts your family eats, and a garden grows, in Swedish.',
      words: 'food eating healthy habit tracker children kids vegetables greens berries seeds game grönsaker grönt frukt bär nötter frön mat äta nyttigt barn familj spel bingo',
    },
    {
      href: './gitarr.html',
      label: 'Gitarrstämmare',
      group: 'everyday',
      desc: 'Tune a guitar by microphone, in Swedish: which key to turn, and which way.',
      words: 'guitar tuner strings pitch DADGAD capo music gitarr strängar musik',
    },
    {
      href: './piano.html',
      label: 'Pianoskolan',
      group: 'everyday',
      desc: 'Learn the piano in short lessons, in Swedish: it listens as you play.',
      words: 'music notes sheet MIDI keyboard Christmas songs noter musik lektioner julsånger',
    },
    {
      href: './tangent.html',
      label: 'Tangent',
      group: 'everyday',
      desc: 'A party game for up to eight on one screen, with one button each.',
      words: 'multiplayer iPad gamepad spel sällskapsspel fest',
    },
    {
      href: './cyklar.html',
      label: 'Ute och cyklar',
      group: 'everyday',
      desc: 'A drawing party game on phones, with or without a big screen: one of you bluffs.',
      words: 'multiplayer draw rita spel sällskapsspel fest',
    },
    {
      href: './premiar.html',
      label: 'Premiär',
      group: 'everyday',
      desc: 'A party game of film trailers or music videos, put in a line by their year.',
      words: 'multiplayer movies quiz filmer spel sällskapsspel fest',
    },
    {
      href: './karaoke.html',
      label: 'Karaoke',
      group: 'everyday',
      desc: 'Sing along to any song on YouTube, or to your own music with the singer turned down.',
      words: 'music lyrics singing sjunga sång låttexter musik',
    },
    {
      href: './sudoku.html',
      label: 'Sudoku',
      group: 'everyday',
      desc: 'Seven levels, hints that teach X-Wing and beyond, puzzles from a photo.',
      words: 'puzzle solver daily game pussel lösare spel',
    },
    {
      href: './svensk_text.html',
      label: 'Svensk text',
      group: 'everyday',
      desc: 'Translate English subtitles into Swedish for free, with Chrome’s own translator.',
      words: 'srt vtt ass movie captions undertexter översätta översättning film',
    },
    {
      href: './vectorize.html',
      label: 'Vectorize',
      group: 'everyday',
      desc: 'Trace a drawing, scan or logo into a smooth SVG: drop, paste or link an image.',
      words: 'picture photograph png jpg dxf pdf outline vektorisera bild teckning logotyp',
    },
    {
      href: './uppsala.html',
      label: 'Uppsala → Solna',
      group: 'everyday',
      desc: 'Live departures of the next SL commuter trains from Uppsala\u00a0C towards Solna.',
      words: 'timetable platform pendeltåg tåg avgångar tidtabell',
    },
    {
      href: './solna.html',
      label: 'Solna → Uppsala',
      group: 'everyday',
      desc: 'Live departures of the next SL commuter trains from Solna to Uppsala\u00a0C.',
      words: 'timetable platform pendeltåg tåg avgångar tidtabell',
    },
  ];

  // ── Map tile configuration (single source of truth; also used by proj-map.js) ────

  const TILE_ACCESS_TOKEN = 'ENe8N6YxrncW4x3EDSJgqDZUylzlnpOMk4WCgzYhdm0sAP6l0dr6BlQaijzEznsa';
  // Jawg publishes the same cartography light and dark, so the basemap can
  // follow the site's theme without any label or line moving on the switch.
  const TILE_STYLES = { light: 'jawg-light', dark: 'jawg-dark' };
  function tileUrl(theme) {
    const style = TILE_STYLES[theme] || TILE_STYLES.light;
    return `https://tile.jawg.io/${style}/{z}/{x}/{y}.png?access-token=${TILE_ACCESS_TOKEN}`;
  }
  // The credit Jawg's terms (5.6) ask for on every map, always visible in a
  // corner of it: "© JawgMaps" linked to jawg.io, then "© OpenStreetMap"
  // linked to its copyright page, which OpenStreetMap's own guidelines accept
  // ("OSM" they do not). It may not be hidden or collapsed.
  const TILE_ATTRIBUTION =
    '<a href="https://www.jawg.io" title="Tiles Courtesy of Jawg Maps" target="_blank" rel="noopener noreferrer">&copy; <b>Jawg</b>Maps</a>' +
    ' | <a href="https://www.openstreetmap.org/copyright" title="OpenStreetMap is open data licensed under ODbL" target="_blank" rel="noopener noreferrer">&copy; OpenStreetMap</a>';
  const TILE_MAX_ZOOM = 22;

  // Leaflet is only needed when a map is actually revealed, so it is fetched
  // on demand rather than blocking every page load. Hashes pin the CDN copy.
  const LEAFLET_CSS = {
    href: 'https://unpkg.com/leaflet@1.9.2/dist/leaflet.css',
    integrity: 'sha384-kxXhFDZB0L84bBV/apPOb8zGC+fsQ1dBPpKXPUXc1zRymi4BaueVyC27iDDPdssp',
  };
  const LEAFLET_JS = {
    src: 'https://unpkg.com/leaflet@1.9.2/dist/leaflet.js',
    integrity: 'sha384-zrFQ4BIvCMUhUb6NKv9N6+lGhC7+M9l7lyLfVaa/dqQtK4PLTS6LZNvAyPJvls7U',
  };

  // ── Helper: create an SVG icon ─────────────────────────────────────────────

  function svgIcon(viewBox, pathD, opts = {}) {
    const cls = opts.class || 'smallsvg';
    const title = opts.title || '';
    const extra = opts.extra || '';
    return `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" ${extra}><title>${title}</title>${pathD}</svg>`;
  }

  // ── Theme Management ───────────────────────────────────────────────────────

  const THEME_KEY = 'kvot-theme';

  // localStorage throws in some privacy modes and under file:// — never let
  // that take the rest of the page down with it.
  function storedTheme() {
    try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
  }

  function rememberTheme(theme) {
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* ignore */ }
  }

  // A page may pin the theme it falls back to when the visitor has not chosen
  // one, by putting data-theme-default on <html>. uppsala.html and solna.html
  // do it on a phone: there the board fills the screen and the site chrome is
  // hidden, toggle and all, so a dark system setting produced a dark board
  // with no way to change it. A theme the visitor has actually chosen still
  // wins over this — it is a default, not an override.
  function pageDefaultTheme() {
    const pinned = document.documentElement.getAttribute('data-theme-default');
    return pinned === 'light' || pinned === 'dark' ? pinned : null;
  }

  function systemTheme() {
    return pageDefaultTheme()
      || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }

  function getPreferredTheme() {
    return storedTheme() || systemTheme();
  }

  // Apply a theme without recording it as a deliberate choice. Persisting here
  // would turn the very first page view into an explicit preference and cut the
  // site off from later system theme changes.
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelectorAll('.theme-toggle').forEach(btn => {
      btn.textContent = theme === 'dark' ? '☀️' : '🌙';
      btn.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      btn.setAttribute('aria-label', btn.title);
    });
    // notify listeners that theme changed
    document.documentElement.dispatchEvent(new CustomEvent('kvot-theme-change',{detail:{theme}}));
  }

  // Apply *and* remember — for an explicit choice by the visitor.
  function setTheme(theme) {
    applyTheme(theme);
    rememberTheme(theme);
  }

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function toggleTheme() {
    setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  }

  // Apply theme immediately on load (before render). The inline boot snippet in
  // each page's <head> has usually done this already; this keeps pages without
  // it correct.
  applyTheme(getPreferredTheme());

  // Follow the system while the visitor has not chosen for themselves.
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    // Back through getPreferredTheme, so a page that has pinned a default is
    // not dragged off it the moment the system flips.
    if (!storedTheme()) applyTheme(getPreferredTheme());
  });

  // ── Header ─────────────────────────────────────────────────────────────────

  function renderHeader(title, extraHTML = '') {
    const header = document.querySelector('header');
    if (!header) {
      /* Silently returning here used to make the whole site chrome vanish on a
         page that had forgotten its <header> element, with no clue why. */
      reportFailure('KVOT.renderHeader', new Error('No <header> element on this page'));
      return;
    }
    // A page with a title gets it as its <h1>; pages that supply their own
    // heading in the content (the landing page) pass an empty title.
    const heading = title
      ? `<h1 class="title">${title}</h1>`
      : '<section class="title"></section>';
    header.innerHTML = LOGO_SVG + heading + extraHTML + '<section></section>';
  }

  // ── Navigation toggle + menu ───────────────────────────────────────────────
  /*
    The hamburger opens every project under its heading. As a single list it
    had grown taller than a laptop's screen, and the menu, being fixed, could
    not be scrolled: the last projects were out of reach. The headings now sit
    side by side where there is room, the panel scrolls inside itself where
    there is not (a phone, a short window), and a field at the top narrows the
    list as one types.

    #menu covers the window below the header and dims the page; a click there
    closes the menu without reaching the page underneath. It and the toggle
    stay children of <body>, because several pages' full-window modes hide
    them as `body > .nav-toggle` and `body > #menu`. It is a div with a role
    rather than a <nav>, since rdc.css styles every <nav> for rdc.html's own.
  */

  // The headings in PROJECT_GROUPS order, each with its projects.
  function projectGroups() {
    const known = new Set(PROJECT_GROUPS.map(g => g.id));
    const groups = PROJECT_GROUPS.map(g => ({ ...g, projects: ALL_PROJECTS.filter(p => p.group === g.id) }));
    groups.push({ id: 'other', label: 'Other', projects: ALL_PROJECTS.filter(p => !known.has(p.group)) });
    return groups.filter(g => g.projects.length);
  }

  // Accents folded away and case ignored, so "arsredovisning" finds
  // Digital årsredovisning and "stammare" the guitar tuner.
  function foldForSearch(text) {
    return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  // A text's words, folded. A file's type may be typed with its dot.
  function searchWords(text) {
    return foldForSearch(text).split(/\s+/).map(w => w.replace(/^\.+(?=\w)/, '')).filter(Boolean);
  }

  /*
    The projects a search finds, in the menu's order, each with how well it
    fits; the menu and the landing page both ask here. A project is found when
    it has every word of the search:

      rank 0  in its name or file name, the search as it is written at the
              beginning of a word there
           1  in its name or file name
           2  with its description and its heading as well
           3  with its other words as well (`words` in ALL_PROJECTS)

    The first three read anywhere in the text, so that "nuclide" finds the
    radionuclides. The other words are read from their beginning alone: a short
    one would be found inside half of them. A word with a figure in it is also
    looked for with the spaces closed up, for "rt90" and "icrp107". An empty
    search finds every project.
  */
  let searchIndex = null;

  function findProjects(query) {
    searchIndex = searchIndex || projectGroups().flatMap(g => g.projects.map(p => {
      // The page's file name, after the last slash: a tool's own repository
      // links the pages it does not hold on kvotab.se, by their whole address.
      const file = p.href.replace(/^.*\//, '').replace(/\.html$/, '').replace(/_/g, ' ');
      const name = foldForSearch(p.label + ' ' + file);
      const text = name + ' ' + foldForSearch(p.desc + ' ' + g.label);
      return { project: p, name, text, closed: text.replace(/\s+/g, ''), others: searchWords(p.words || '') };
    }));

    const words = searchWords(query);
    const together = ' ' + words.join(' ');
    const found = [];
    for (const e of searchIndex) {
      const inText = w => e.text.includes(w) || (/\d/.test(w) && e.closed.includes(w));
      const rank = words.every(w => e.name.includes(w)) ? ((' ' + e.name).includes(together) ? 0 : 1)
        : words.every(inText) ? 2
        : words.every(w => inText(w) || e.others.some(o => o.startsWith(w))) ? 3
        : null;
      if (rank !== null) found.push({ project: e.project, rank });
    }
    return found;
  }

  function renderNav(currentPage) {
    const header = document.querySelector('header');
    if (!header) {
      reportFailure('KVOT.renderNav', new Error('No <header> element to anchor the navigation to'));
      return;
    }

    // Hamburger toggle. A real <button> so it is focusable, operable with
    // Enter/Space and announced with its expanded state.
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'nav-toggle';
    toggle.setAttribute('aria-label', 'Toggle navigation');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'menu');
    toggle.innerHTML = '<span class="bar-top"></span><span class="bar-mid"></span><span class="bar-bot"></span>';
    header.insertAdjacentElement('afterend', toggle);

    // The page one is on keeps its place in the list, marked, but is not a
    // link: the list shows where one is without offering the page again.
    const here = './' + currentPage;
    const entry = p => p.href === here
      ? `<span class="nav-current" aria-current="page">${p.label}</span>`
      : `<a href="${p.href}">${p.label}</a>`;
    const home = here === './index.html'
      ? '<span class="nav-home nav-current" aria-current="page">home</span>'
      : '<a class="nav-home" href="./index.html">home</a>';
    const groups = projectGroups();

    const menu = document.createElement('div');
    menu.id = 'menu';
    menu.setAttribute('role', 'navigation');
    menu.setAttribute('aria-label', 'Site');
    menu.innerHTML = `
      <div class="nav-panel">
        <div class="nav-top">
          <div class="nav-find">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>
            <input type="search" class="nav-search" placeholder="Find a project" aria-label="Find a project"
                   autocomplete="off" spellcheck="false" enterkeyhint="go">
          </div>
          ${home}
        </div>
        <div class="nav-groups">
          <div class="nav-cols">${groups.map(g => `
            <div class="nav-group">
              <div class="nav-group-label" id="nav-group-${g.id}">${g.label}</div>
              <ul aria-labelledby="nav-group-${g.id}">${g.projects.map(p => `
                <li data-project="${ALL_PROJECTS.indexOf(p)}">${entry(p)}</li>`).join('')}
              </ul>
            </div>`).join('')}
          </div>
          <p class="nav-empty" role="status"></p>
        </div>
      </div>`;
    toggle.insertAdjacentElement('afterend', menu);

    const panel = menu.querySelector('.nav-panel');
    const search = menu.querySelector('.nav-search');
    const scroller = menu.querySelector('.nav-groups');
    const empty = menu.querySelector('.nav-empty');

    const entries = [...menu.querySelectorAll('li[data-project]')].map(li => ({
      li,
      link: li.querySelector('a'),
      project: ALL_PROJECTS[li.dataset.project],
    }));
    let picked = null;

    function pick(link) {
      if (picked) picked.classList.remove('nav-picked');
      picked = link;
      if (picked) picked.classList.add('nav-picked');
    }

    // What the search leaves out is hidden, and the best of what it finds is
    // the one Enter opens.
    function filterMenu() {
      const ranks = new Map(findProjects(search.value).map(f => [f.project, f.rank]));
      let best = null;
      for (const e of entries) {
        e.li.hidden = !ranks.has(e.project);
        if (e.li.hidden || !e.link) continue;
        if (!best || ranks.get(e.project) < ranks.get(best.project)) best = e;
      }
      menu.querySelectorAll('.nav-group').forEach(g => {
        g.hidden = !g.querySelector('li:not([hidden])');
      });
      pick(best && search.value.trim() ? best.link : null);
      empty.textContent = ranks.size ? '' : `No project matches “${search.value.trim()}”.`;
    }
    search.addEventListener('input', filterMenu);

    // With a mouse or trackpad one can type straight away. On a touch screen
    // the keyboard would cover half the list, so the field waits for a tap.
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

    function setMenuOpen(open) {
      if (open === menu.classList.contains('open')) return;
      toggle.classList.toggle('opened', open);
      menu.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open) return;
      // Every opening starts from the whole list, scrolled to the top.
      search.value = '';
      filterMenu();
      scroller.scrollTop = 0;
      if (finePointer.matches) search.focus({ preventScroll: true });
    }

    function closeMenu() {
      setMenuOpen(false);
    }

    // Toggle handler
    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setMenuOpen(!menu.classList.contains('open'));
    });

    // Close when clicking a link
    menu.querySelectorAll('a').forEach(a => a.addEventListener('click', closeMenu));

    // Close when clicking anywhere outside the panel, the dimmed page included
    document.addEventListener('click', function (e) {
      if (!panel.contains(e.target) && !toggle.contains(e.target)) {
        closeMenu();
      }
    });

    // Close when the keyboard moves on past the menu, so focus never sits in
    // the page underneath while the menu still covers it.
    menu.addEventListener('focusout', function (e) {
      const to = e.relatedTarget;
      if (to && !menu.contains(to) && to !== toggle) closeMenu();
    });

    // Up and down walk the field and the projects in view, Enter in the field
    // opens the project it has picked out, and typing on a project goes on in
    // the field. Keys stop here, Escape apart, so that typing a name cannot
    // set off a page's own shortcuts underneath.
    menu.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') return;
      e.stopPropagation();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const stops = [search, ...entries.filter(x => x.link && !x.li.hidden).map(x => x.link)];
        const at = stops.indexOf(document.activeElement);
        if (at < 0) return;
        const next = e.key === 'ArrowDown' ? (at === 0 && picked) || stops[at + 1] : stops[at - 1];
        if (!next) return;
        e.preventDefault();
        next.focus();
      } else if (e.key === 'Enter' && e.target === search) {
        if (!picked) return;
        e.preventDefault();
        picked.click();
      } else if (e.target !== search && e.key.length === 1 && e.key !== ' '
                 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        search.focus();
      }
    });
    menu.addEventListener('keyup', function (e) {
      if (e.key !== 'Escape') e.stopPropagation();
    });

    // Close on Escape key, returning focus to the control that opened it
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !menu.classList.contains('open')) return;
      closeMenu();
      toggle.focus();
    });
  }

  // ── Footer ─────────────────────────────────────────────────────────────────

  function renderFooter(extraIcons = '') {
    const footer = document.querySelector('footer');
    if (!footer) {
      reportFailure('KVOT.renderFooter', new Error('No <footer> element on this page'));
      return;
    }

    const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
    const themeIcon = currentTheme === 'dark' ? '☀️' : '🌙';
    const themeTitle = currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

    footer.innerHTML = `
    <div class="footer-content">
      <span class="footer-center">
        <span class="footer-name">kvot ab |</span>
        <button type="button" class="icon-btn" data-on-click="kvot:toggleMap" aria-label="Show or hide the office map">
          ${svgIcon('0 0 32 32', ICON_ADDRESS, { title: 'address' })}
        </button>
        <span class="footer-address">valhallagatan 16 &bull; 753 34 &bull; uppsala</span> |
        <a href="tel:+46733822313">${svgIcon('0 0 512 512', ICON_PHONE, { title: 'phone' })}</a>
        <a href="mailto:pa@kvotab.se">${svgIcon('0 0 512 512', ICON_MAIL, { title: 'mail' })}</a>
        <a href="https://linkedin.com/in/per-anders-ekstrom" target="_blank" rel="noopener noreferrer">${svgIcon('0 0 448 512', ICON_LINKEDIN, { title: 'linkedin' })}</a>
        <a href="https://www.mathworks.com/matlabcentral/profile/authors/718179" target="_blank" rel="noopener noreferrer">${svgIcon('0 0 24 24', ICON_MATLAB, { title: 'matlab' })}</a>
        <a href="https://github.com/kvotab" target="_blank" rel="noopener noreferrer">${svgIcon('0 0 98 96', ICON_GITHUB, { title: 'github' })}</a>
        ${extraIcons}
        | <a class="footer-notices" href="THIRD-PARTY-NOTICES.md" title="Licences of the libraries, fonts and data used here">notices</a>
      </span>
      <button type="button" class="theme-toggle" data-on-click="kvot:toggleTheme" title="${themeTitle}" aria-label="${themeTitle}">${themeIcon}</button>
    </div>`;
  }

  // ── Leaflet Map ────────────────────────────────────────────────────────────

  const OFFICE_COORDS = [59.87072523185025, 17.63431259999659];

  let leafletPromise = null;
  let registeredMapId = 'kvotmap';
  const mapInstances = {};

  // Fetch Leaflet the first time a map is actually needed.
  function loadLeaflet() {
    if (typeof L !== 'undefined') return Promise.resolve(L);
    if (leafletPromise) return leafletPromise;

    leafletPromise = new Promise((resolve, reject) => {
      if (!document.querySelector(`link[href="${LEAFLET_CSS.href}"]`)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = LEAFLET_CSS.href;
        link.integrity = LEAFLET_CSS.integrity;
        link.crossOrigin = 'anonymous';
        document.head.appendChild(link);
      }
      const script = document.createElement('script');
      script.src = LEAFLET_JS.src;
      script.integrity = LEAFLET_JS.integrity;
      script.crossOrigin = 'anonymous';
      script.onload = () => resolve(L);
      script.onerror = () => {
        leafletPromise = null;
        reject(new Error('Leaflet could not be loaded'));
      };
      document.head.appendChild(script);
    });
    return leafletPromise;
  }

  // Register the office map container. The map itself is built on first reveal,
  // so pages that are never asked for it pay nothing.
  function initMap(elementId) {
    const id = elementId || registeredMapId;
    const el = document.getElementById(id);
    if (!el) return null;
    registeredMapId = id;
    el.style.visibility = 'hidden';
    return null;
  }

  /*
    A base tile layer that follows the light/dark switch. Leaflet keeps the
    tile grid and only re-requests the images, so the view does not jump or
    reset when the theme changes. The layer is returned detached: the caller
    decides when it goes on the map, and one that is currently off the map
    (proj.html while satellite is showing) still picks up the new style, so it
    comes back in the right theme rather than in the one it was built in.
  */
  function themedTileLayer(options = {}) {
    const layer = L.tileLayer(tileUrl(currentTheme()), options);
    document.documentElement.addEventListener('kvot-theme-change', e => {
      layer.setUrl(tileUrl(e.detail.theme));
    });
    return layer;
  }

  function buildMap(el) {
    if (mapInstances[el.id]) return mapInstances[el.id];

    const svgMarker = L.divIcon({
      html: MARKER_SVG,
      className: '',
      iconSize: [70, 70],
      iconAnchor: [25, 5],
    });

    const map = L.map(el).setView(OFFICE_COORDS, 14);
    // The tiles' credit alone in the corner: Leaflet's own link is a courtesy
    // its licence does not ask of a page.
    map.attributionControl.setPrefix(false);
    themedTileLayer({ attribution: TILE_ATTRIBUTION, maxZoom: TILE_MAX_ZOOM }).addTo(map);
    L.marker(OFFICE_COORDS, { icon: svgMarker, title: 'kvot ab, valhallagatan 16, uppsala' }).addTo(map);

    // The way back to the page, in the corner where one looks for it.
    const close = L.control({ position: 'topright' });
    close.onAdd = () => {
      const button = L.DomUtil.create('button', 'map-close');
      button.type = 'button';
      button.title = 'Close the map (Esc)';
      button.setAttribute('aria-label', 'Close the map');
      button.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 3l10 10M13 3L3 13"/></svg>';
      L.DomEvent.disableClickPropagation(button);
      button.addEventListener('click', () => toggleMap(el.id));
      return button;
    };
    close.addTo(map);

    mapInstances[el.id] = map;
    return map;
  }

  // The map that is open, and what had the keyboard when it was opened: it
  // gets it back when the map is closed from within.
  let openMap = null;
  let mapOpener = null;

  // Escape closes the map, and nothing of the page under it. The site's menu
  // opens over the map and is closed first.
  function closeMapOnEscape(e) {
    if (e.key !== 'Escape' || !openMap || document.querySelector('#menu.open')) return;
    e.preventDefault();
    e.stopPropagation();
    toggleMap(openMap.id);
  }

  // A link to a place on this page would lead there under the map.
  function closeMapOnLink(e) {
    const link = openMap && e.target.closest('a[href]');
    if (link && link.hash && link.pathname === location.pathname && !openMap.contains(link)) toggleMap(openMap.id);
  }

  function toggleMap(elementId) {
    const el = document.getElementById(elementId || registeredMapId);
    if (!el) return;

    const showing = el.style.visibility === 'hidden' || !el.style.visibility;
    if (!showing) {
      if (el.contains(document.activeElement) && mapOpener) mapOpener.focus({ preventScroll: true });
      el.style.visibility = 'hidden';
      openMap = mapOpener = null;
      document.removeEventListener('keydown', closeMapOnEscape, true);
      document.removeEventListener('click', closeMapOnLink);
      return;
    }
    openMap = el;
    mapOpener = document.activeElement;
    el.style.visibility = 'visible';
    document.addEventListener('keydown', closeMapOnEscape, true);
    document.addEventListener('click', closeMapOnLink);

    loadLeaflet().then(() => {
      // The container was hidden while Leaflet sized itself; make it re-measure.
      buildMap(el).invalidateSize();
    }).catch(error => {
      el.textContent = '';
      if (openMap === el) toggleMap(el.id);
      reportFailure('KVOT.toggleMap', error, { userMessage: 'The office map could not be loaded.' });
    });
  }

  // ── Project cards ──────────────────────────────────────────────────────────

  // The same headings as the menu, each over a grid of its own cards. A card
  // ends with its page's file name, which says nothing a reader of the link
  // needs to hear again, so it is hidden from the link's spoken name. `icon`
  // gives the address of a project's picture, for a page that wants them.
  function renderProjectCards(elementId, { icon = null } = {}) {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.innerHTML = projectGroups().map(g => `
      <section class="project-group" aria-labelledby="projects-${g.id}">
        <h3 class="project-group-title" id="projects-${g.id}">${g.label}</h3>
        <div class="project-grid">${g.projects.map(p => `
          <a class="project-card" href="${p.href}">${icon ? `
            <img class="project-card-icon" src="${icon(p)}" alt="" width="40" height="40" decoding="async">` : ''}
            <span class="project-card-title">${p.label}</span>
            <span class="project-card-desc">${p.desc}</span>
            <span class="project-card-path" aria-hidden="true">${p.href.replace(/^\.\//, '')}</span>
          </a>`).join('')}
        </div>
      </section>`).join('');
  }

  // ── Visit count ────────────────────────────────────────────────────────────
  /*
    A page says once, when it is first looked at, that it has been opened: one
    request to GoatCounter (goatcounter.com), where Kvot AB reads how many
    visits each page has had. The request is made here and not by GoatCounter's
    own script, so no code from elsewhere runs on the pages for this, and what
    leaves is what these lines write:

      p   the page: the path of its canonical address ("/rb.html", "/" for the
          landing page), or of its own address where it has none (the 404
          page, so the address that was not found). Never the query or the
          fragment, which on rb.html can hold a Google Drive file's ID and on
          other pages what a share link carries.
      r   where the visitor came from, when that is another site: the site
          ("https://www.google.com"), never the page on it.

    The browser adds what every request carries, the IP address and its own
    name. The request goes without cookies and without a Referer header, so
    GoatCounter is told of the page by `p` alone. GoatCounter keeps counts and
    no IP address; privacy.html says so to the visitor, under "Visit counts",
    and has to be kept in step with what is sent here.

    Nothing is sent
      - while COUNT_SITE is empty;
      - anywhere but on kvotab.se: not from a local copy, a test's server, a
        file:// page or the pages the VS Code extension carries;
      - from a frame, or from a browser a program is driving;
      - when the browser says Do Not Track or Global Privacy Control;
      - when the visitor has switched the count off on privacy.html, which
        keeps COUNT_OFF_KEY in this browser's storage. privacy.html writes the
        key by its name: change it in both.

    A count that does not arrive (a content blocker, no network) is nothing the
    visitor asked for, and fails without a word.
  */
  const COUNT_HOST = 'kvotab.se';
  // The site's code at GoatCounter, whose pages are https://<code>.goatcounter.com.
  const COUNT_SITE = 'kvotab';
  const COUNT_OFF_KEY = 'kvot-nocount';

  function visitCountDeclined() {
    if (navigator.globalPrivacyControl === true) return true;
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return true;
    // Storage that cannot be read holds no choice.
    try { return localStorage.getItem(COUNT_OFF_KEY) === '1'; } catch (e) { return false; }
  }

  // The address the count goes to, or null when this visit is not counted.
  function visitCountUrl() {
    if (!COUNT_SITE || location.hostname !== COUNT_HOST) return null;
    if (window.self !== window.top || navigator.webdriver) return null;
    if (visitCountDeclined()) return null;

    let path = location.pathname;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) {
      try {
        const address = new URL(canonical.href);
        if (address.hostname === COUNT_HOST) path = address.pathname;
      } catch (e) { /* not an address: the page's own path stands */ }
    }
    const query = new URLSearchParams({ p: path.slice(0, 200) });

    try {
      const from = new URL(document.referrer);
      const sameSite = from.hostname === COUNT_HOST || from.hostname.endsWith('.' + COUNT_HOST);
      if (from.hostname && !sameSite) query.set('r', `${from.protocol}//${from.host}`);
    } catch (e) { /* no referrer: the address was typed, or the link's site sends none */ }

    return `https://${COUNT_SITE}.goatcounter.com/count?${query}`;
  }

  function countVisit() {
    const url = visitCountUrl();
    if (!url) return;
    try {
      fetch(url, {
        mode: 'no-cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        keepalive: true,
      }).catch(e => ignoreFailure('countVisit', e));
    } catch (e) {
      ignoreFailure('countVisit', e);
    }
  }

  // A page opened in a background tab, or loaded ahead of a click, is a visit
  // from the moment it is shown, and no visit if it never is.
  if (document.visibilityState === 'visible') {
    countVisit();
  } else {
    document.addEventListener('visibilitychange', function shown() {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', shown);
      countVisit();
    });
  }

  // ── Actions declared by the chrome this module renders ────────────────────
  /*
    Namespaced so a page cannot collide with them. Registered once, at load,
    against the shared dispatcher in kvot-actions.js.
  */
  if (typeof registerActions === 'function') {
    registerActions({
      'kvot:toggleTheme': () => toggleTheme(),
      'kvot:toggleMap': () => toggleMap(),
    });
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  return {
    renderHeader,
    renderNav,
    renderFooter,
    renderProjectCards,
    initMap,
    toggleMap,
    toggleTheme,
    svgIcon,
    ICON_ADDRESS,
    ICON_PHONE,
    ICON_MAIL,
    ICON_ORGNR,
    ICON_VAT,
    PROJECTS: ALL_PROJECTS,
    projectGroups,
    findProjects,
    foldForSearch,
    tileUrl,
    themedTileLayer,
    currentTheme,
    TILE_ATTRIBUTION,
    TILE_MAX_ZOOM,
  };
})();
