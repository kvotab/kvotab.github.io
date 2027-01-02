/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): WHERE THE CHAINS COME FROM

   The chains come from one database at a time: ICRP Publication 107, built
   into the page (rndecaydata.js), or a release of ENSDF. The ENSDF releases
   are the ones the Chart of Nuclides offers, from ensdf-sources.js: those on
   this site, those opened in this browser on either page, and NNDC's archive,
   which has to be downloaded first; ensdf-menu.js lists them as both pages
   do. An ENSDF chain is made into records of the ICRP 107 file's shape
   (rdc-ensdf.js), and so is an ICRP 107 chain with members left out, so what
   follows draws and decays a chain from either in the same way: getRn()
   hands out the chain's records while CHAIN_RECORDS holds them.

   The choice is kept for the next visit, and so are the chain settings, those
   for ICRP 107 and those for ENSDF each by themselves. A link that names a
   database and settings (rdc-address.js) is shown with them, and leaves what
   is kept as it is. A database that has to be read again (one opened in this
   browser) leaves the element list empty until it is: a list of ICRP 107
   nuclides that turned into another a few seconds later would be worse. The
   map of the page's scripts is in rdc.js.
   ========================================================================== */

var SRC = window.KVOT_ENSDF_SOURCES;
var RE = window.KVOT_RDC_ENSDF;
var ENSDF_CORE = window.KVOT_ENSDF_CORE;
var MENU = window.KVOT_ENSDF_MENU;
var ICRP_KEY = 'icrp';
var ICRP_LABEL = 'ICRP Publication 107';
var ICRP_LINK = 'https://www.icrp.org/publication.asp?id=ICRP%20Publication%20107';
var ENSDF_LINK = 'https://www.nndc.bnl.gov/ensdf/';
var DB_STORE = 'kvot.rdc.db';
/* The chain settings kept: ENSDF's, and ICRP 107's. */
var CHAIN_STORES = { ensdf: 'kvot.rdc.chain', icrp: 'kvot.rdc.chain.icrp' };

/* The database in use: its menu key, its name, the ENSDF database
   (rdc-ensdf.js) or null for ICRP 107, and its element list. */
var DB = icrpDatabase();
/* What the menu offers besides ICRP 107; ready once the releases on this
   site and those kept in this browser are known. */
var DBS = { releases: [], stored: [], archive: null, transient: [], ready: false };
/* The place the page's address names as it opens, or null; until the first
   database is in use, one gone to since. */
var bootPlace = RdcLink.parse(location.hash);
var dbWanted = (bootPlace && placeDatabase(bootPlace)) || storedDatabase();
var dbLoading = dbWanted !== ICRP_KEY;
/* The chain settings in use, by the kind of database. */
var CHAIN_OPTS = { ensdf: storedChainSettings('ensdf'), icrp: storedChainSettings('icrp') };
/* The last chain made by the chain settings: which they were, and whether it
   was cut short. null where the chain is as the ICRP 107 file has it. */
var chainMade = null;
/* What the chain drawn next is to have again: chainKeep()'s. */
var redrawKeep = null;
/* What is to be shown once the element list holds another database: {keep},
   what was on show, or {place, keep}, a place and what it had. */
var pending = null;

/** The element list on show: nothing while another database is read. */
function activeTree() { return dbLoading ? [] : DB.tree; }

function storedDatabase() {
    try {
        var k = localStorage.getItem(DB_STORE);
        return k && (k === ICRP_KEY || /^[bs]:./.test(k)) ? k : ICRP_KEY;
    } catch (error) { return ICRP_KEY; }
}

/* The settings a kind of database starts with: every branch and, of ENSDF,
   which has isomers of nanoseconds, all but the shortest-lived isomers; the
   ICRP 107 file's chains are whole. */
function defaultChainSettings(kind) {
    return { minBranch: '0', life: kind === 'icrp' ? 'all' : ENSDF_CORE.DEFAULT_LIFE };
}

/* Settings taken from storage or an address: what is a choice of the menus. */
function chainSettingsFrom(kind, given) {
    var out = defaultChainSettings(kind);
    if (!given) return out;
    if (ENSDF_CORE.BRANCH_OPTIONS.some(function (o) { return o.value === given.minBranch; })) out.minBranch = given.minBranch;
    if (ENSDF_CORE.LIFE_OPTIONS.some(function (o) { return o.id === given.life; })) out.life = given.life;
    return out;
}
function storedChainSettings(kind) {
    return chainSettingsFrom(kind, keptSetting(CHAIN_STORES[kind]));
}

/** The kind of the database in use, and its chain settings. */
function dbKind() {
    return DB.ensdf ? 'ensdf' : 'icrp';
}
function chainSettings() {
    return CHAIN_OPTS[dbKind()];
}
function isWholeChain(settings) {
    var whole = defaultChainSettings('icrp');
    return settings.minBranch === whole.minBranch && settings.life === whole.life;
}

/* The databases by the codes of the page's addresses (rdc-link.js), and back;
   one opened from files has no code: nobody else has it. */
function placeDatabase(place) {
    return !place.db ? null : place.db === 'icrp107' ? ICRP_KEY : 'b:' + place.db.slice('ensdf-'.length);
}
function databaseCode() {
    return DB.key === ICRP_KEY ? 'icrp107' : DB.key.indexOf('b:') === 0 ? 'ensdf-' + DB.key.slice(2) : null;
}

/* ICRP 107 again, as the page has it built in. */
function icrpDatabase() {
    return { key: ICRP_KEY, label: ICRP_LABEL, ensdf: null, tree: datatree };
}

/* A database from ensdf-sources.js, made ready for the page. */
function ensdfDatabase(src) {
    var db = RE.database(src.summary, decaydata);
    return { key: src.key, label: src.label || db.label, ensdf: db, tree: RE.elementTree(db, datatree), src: src };
}

/* The ICRP 107 file in the form ENSDF is in: made when something first asks
   for it, chains with members left out or a nuclide's parents. */
var icrpKept = null;
function icrpData() {
    if (!icrpKept) icrpKept = RE.icrpDatabase(decaydata);
    return icrpKept;
}

/** A nuclide's half-life in the database in use, as text without markup. */
function lifeInUse(name) {
    if (DB.ensdf) return plainLife(RE.lifeOf(DB.ensdf, name));
    var rec = icrpRn(name);
    return rec ? plainLife(rec.Halflife) : '';
}

/* The records of the chain that starts from a nuclide, by the chain settings:
   the ICRP 107 file's own where nothing is to be left out. false where the
   database has no such nuclide. */
function makeChain(name) {
    CHAIN_RECORDS = null;
    chainMade = null;
    if (DB.ensdf || !isWholeChain(chainSettings())) {
        chainMade = RE.chain(DB.ensdf || icrpData(), name, chainSettings());
        CHAIN_RECORDS = chainMade ? chainMade.records : new Map();
        if (!chainMade) { renderDbStatus(); return false; }
    }
    renderDbStatus();
    return true;
}

/*
  What is on show, so that it can be drawn again from other data or other
  settings, or gone back to: the nuclide the chain starts from, the inventory
  and the line of each member, the chart's time horizon, the time the circles
  show and the times of the table; or the element whose box is open.
*/
function chainKeep() {
    var start = CY.nodes().first();
    if (start.empty()) {
        var tree = elementTree(), sel = tree && tree.get_selected(true)[0];
        return sel && !isNuclideNode(sel) ? { element: sel.text } : null;
    }
    var ic = {}, lines = {};
    CY.nodes().forEach(function (n) {
        if (n.data('type') !== TYPE_NUCLIDE) return;
        if (n.data('IC') > 0) ic[n.id()] = n.data('IC');
        if (n.data('restyled')) lines[n.id()] = { color: n.data('color'), dash: n.data('dash') };
    });
    return {
        name: start.id(), ic: ic, lines: lines, at: shownTime, times: tableTimesTyped ? TABLE_TIMES.value : null,
        time: [document.getElementById('timeinput').value, document.getElementById('timeunit').value],
    };
}

/*
  Put a database in use: its element list, the search field's list, the
  menu, the title and the status line. The nuclide on show stays, with its
  inventory and time horizon, if the new database has it; U-238 otherwise.
  Asked for by an address (how, showPlace() in rdc-address.js), it is the
  address's place that is shown, and the choice is not kept. Nor is the
  database kept that only stands in (standIn) for one that could not be had:
  the next visit asks for that one again.
*/
function useDatabase(next, how, standIn) {
    var place = how && how.place;
    pending = place ? how : { keep: chainKeep() || {} };
    /* The chain on show is the old database's: not a moment longer. */
    closeNodeMenu();
    clearChain();
    DB = next;
    dbLoading = false;
    CHAIN_RECORDS = null;
    chainMade = null;
    linkedDatabase = !!(place && placeDatabase(place) === next.key && next.key !== storedDatabase());
    if (!linkedDatabase && !standIn && (next.key === ICRP_KEY || /^[bs]:/.test(next.key))) storeSetting(DB_STORE, next.key);
    chainLineOpen = !!next.ensdf;
    renderDbMenu();
    renderDbTitle();
    renderChainSettings();
    renderDbStatus();
    var tree = elementTree();
    tree.settings.core.data = listData();
    tree.refresh(false, true);
}

/* Once the element list holds the new database: the place asked for, or what
   was on show, again. */
function afterTreeRefresh() {
    var what = pending, keep = what && what.keep;
    pending = null;
    if (!what) return;
    if (what.place) { showInList(what.place, keep); return; }
    placeShown = placeId;
    var tree = elementTree();
    /* Written another way in the new database (an isomer that ICRP 107
       calls n), the nuclide is shown afresh. */
    var target = keep.name ? findExactTreeNode(tree, keep.name) : null;
    if (target) {
        if (target.text === keep.name) redrawKeep = keep;
        selectExactTreeNode(target.text);
    } else if (keep.element && findExactTreeNode(tree, keep.element)) {
        selectExactTreeNode(keep.element);
    } else if (!selectExactTreeNode(startName())) {
        showUserError(noNuclides());
    }
    settlePlace();
}

/* The nuclide the page shows of itself: U-238, or the first there is in a
   database without it, such as a file of a few mass numbers. */
function startName() {
    if (findExactTreeNode(elementTree(), START_PLACE.name)) return START_PLACE.name;
    return collectRadionuclideNames(DB.tree)[0] || START_PLACE.name;
}
function noNuclides() {
    return 'There is no radionuclide with a half-life in ' + DB.label + ', so there is no chain to draw.';
}

/* Each change of database in turn: one that takes a while to read (a
   release kept in this browser) is dropped when another was asked for in
   the meantime. */
var dbAsked = 0;
function dropDatabaseAsked() {
    dbAsked++;
    renderDbMenu();
    renderDbStatus();
}

async function switchDatabase(key, how, standIn) {
    if (!key) return;
    if (key === DB.key && !dbLoading) {
        /* The one in use, chosen again while another is being read: that one is not wanted after all. */
        dropDatabaseAsked();
        placeShown = placeId;
        placeChanged();
        return;
    }
    if (key.indexOf('n:') === 0) {
        /* Not to hand: say where to get it, and stay on the database in use. */
        renderDbMenu();
        showGet(key.slice(2));
        return;
    }
    var asked = ++dbAsked;
    try {
        var next = null;
        if (key === ICRP_KEY) {
            next = icrpDatabase();
        } else if (key.indexOf('b:') === 0) {
            var rel = DBS.releases.find(function (r) { return 'b:' + r.id === key; });
            if (!rel) throw new Error('that release is not on this site');
            renderDbStatus('Loading ' + rel.label + '…');
            next = ensdfDatabase(await SRC.builtinSource(rel));
        } else if (key.indexOf('s:') === 0) {
            var rec = (await SRC.IDB.list()).find(function (r) { return r.key === key.slice(2); });
            if (!rec) throw new Error('that database is no longer kept in this browser');
            next = await readFiles(rec.files, rec);
        } else if (key.indexOf('o:') === 0 && MENU.unkept(DBS, key)) {
            next = ensdfDatabase(MENU.unkept(DBS, key).src);
        }
        if (!next) return;
        /* An amount being given to a nuclide of the chain on show is given first, and goes with it. */
        await amountSettled();
        if (asked === dbAsked) useDatabase(next, how, standIn);
    } catch (error) {
        if (asked !== dbAsked) return;
        placeShown = placeId;
        reportFailure('rdc:switchDatabase', error, { userMessage: 'The database could not be opened.' });
        /* With nothing on show yet, the data built into the page. */
        if (dbLoading) useDatabase(icrpDatabase(), how, true);
        else { renderDbMenu(); renderDbStatus(); }
    }
}

/* Files a visitor opened, or a database kept in this browser read again,
   as a database for the page. Files just opened are kept in this browser
   if it lets us, and offered by the menu from then on. */
async function readFiles(files, rec) {
    var names = files.map(function (f) { return f.name || 'file'; }).join(', ');
    renderDbStatus('Reading ' + names + '…');
    var res = await SRC.read(files, rec, function (p) { renderDbStatus('Reading ' + names + ': ' + p.done + ' of ' + p.total + ' files'); });
    if (!rec) MENU.afterRead(DBS, res);
    return ensdfDatabase(res.src);
}

async function openChosen(files) {
    files = MENU.filesToRead(files, closeGet);
    if (!files) return;
    var asked = ++dbAsked;
    try {
        var t0 = performance.now();
        var next = await readFiles(files, null);
        renderDbMenu();
        await amountSettled();
        if (asked !== dbAsked) return;
        useDatabase(next);
        notifyUser(next.label + ': ' + statesText(next.ensdf.states.size) + ' read in ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s.', { tone: 'success' });
    } catch (error) {
        if (asked !== dbAsked) return;
        reportFailure('rdc:open', error, { userMessage: 'The ENSDF file could not be read.' });
        renderDbStatus();
    }
}

async function forgetDatabase() {
    if (DB.key.indexOf('s:') !== 0) return;
    try {
        await SRC.IDB.remove(DB.key.slice(2));
        DBS.stored = await SRC.IDB.list();
    } catch (error) {
        reportFailure('rdc:forget', error, { userMessage: 'The browser did not let go of the opened database: it is still kept.' });
        return;
    }
    await switchDatabase(DBS.releases.length ? 'b:' + DBS.releases[0].id : ICRP_KEY);
    renderDbMenu();
    notifyUser('The opened database is no longer kept in this browser.');
}

/* The menu: ICRP 107, then ENSDF as ensdf-menu.js lists it -- and NNDC's
   archive not before what is to hand is known, or the release on this site
   would stand among NNDC's for a moment. */
function renderDbMenu() {
    var sel = document.getElementById('dbSelect');
    var ensdf = MENU.entries({ releases: DBS.releases, stored: DBS.stored, transient: DBS.transient, archive: DBS.ready ? DBS.archive : null });
    sel.innerHTML = MENU.optgroups([
        ['Built into the page', [{ value: ICRP_KEY, text: ICRP_LABEL }]],
        ['ENSDF on this site', ensdf.here],
        ['ENSDF opened in this browser', ensdf.opened],
        ['ENSDF at NNDC: download, then open', ensdf.nndc],
    ]);
    var want = dbLoading ? dbWanted : DB.key;
    sel.value = Array.from(sel.options).some(function (o) { return o.value === want; }) ? want : DB.key;
    document.getElementById('dbForget').hidden = !(!dbLoading && DB.key.indexOf('s:') === 0);
}

/* The header's small print and the window's title name the database. */
function renderDbTitle() {
    var link = document.querySelector('header .title a');
    if (link) {
        link.textContent = DB.label;
        link.href = DB.ensdf ? ENSDF_LINK : ICRP_LINK;
    }
    /* The nuclide first: it tells the tabs and the browser's history apart. */
    var start = CY.nodes().first();
    document.title = (start.empty() ? '' : start.id() + ' \u00b7 ') + 'Radionuclide Decay Chains (' + DB.label + ') — kvot ab';
}

function statesText(count) {
    return count.toLocaleString('en') + ' radioactive state' + (count === 1 ? '' : 's');
}

/* The status line: what is being read, or the database in use and, for a
   chain the drawing had to cut short, that it did. */
function renderDbStatus(text) {
    var el = document.getElementById('dbStatus');
    /* Something being read: the one status a phone, short of room, shows. */
    el.classList.toggle('busy', !!text || dbLoading);
    /* The database's name goes first where the bar is short of room: the
       menu beside it has it. */
    var name = make('span', 'databar-status-name');
    if (!text) {
        if (dbLoading) text = 'Loading…';
        else {
            name.textContent = (DB.ensdf ? DB.label : ICRP_LABEL) + ' · ';
            text = DB.ensdf ? statesText(DB.ensdf.states.size)
                : collectRadionuclideNames(datatree).length.toLocaleString('en') + ' radionuclides';
        }
        if (chainMade && chainMade.truncated) text += ' · this chain is cut at ' + chainMade.records.size + ' members';
    }
    el.replaceChildren(name, text);
    el.title = el.textContent;
}

/* The chain settings of the database in use. On a phone they have a line of
   the bar to themselves, which a button there opens and closes: open where
   they matter most, with ENSDF. */
var chainLineOpen = false;
function renderChainSettings() {
    var branch = document.getElementById('chainBranch');
    var life = document.getElementById('chainLife');
    if (!branch.options.length) {
        branch.innerHTML = ENSDF_CORE.BRANCH_OPTIONS.map(function (o) { return '<option value="' + o.value + '">' + kvotEscapeHtml(o.text) + '</option>'; }).join('');
        life.innerHTML = ENSDF_CORE.LIFE_OPTIONS.map(function (o) { return '<option value="' + o.id + '">' + kvotEscapeHtml(o.text) + '</option>'; }).join('');
    }
    var now = chainSettings(), usual = defaultChainSettings(dbKind());
    branch.value = now.minBranch;
    life.value = now.life;
    /* Marked where a member or a branch may be missing because of it. */
    branch.classList.toggle('is-set', now.minBranch !== usual.minBranch);
    life.classList.toggle('is-set', now.life !== usual.life);
    var toggle = document.getElementById('chainToggle');
    toggle.setAttribute('aria-expanded', chainLineOpen ? 'true' : 'false');
    toggle.classList.toggle('is-set', now.minBranch !== usual.minBranch || now.life !== usual.life);
    document.getElementById('chainSettings').classList.toggle('is-open', chainLineOpen);
}

function changeChainSettings() {
    var settings = { minBranch: document.getElementById('chainBranch').value, life: document.getElementById('chainLife').value };
    CHAIN_OPTS[dbKind()] = settings;
    storeSetting(CHAIN_STORES[dbKind()], JSON.stringify(settings));
    renderChainSettings();
    if (linkedSettings === dbKind()) linkedSettings = '';
    settlePlace();
    var keep = chainKeep();
    if (keep && keep.name) {
        drawChain(keep.name, keep);
        runAndUpdateChart();
    }
}

/* A release in NNDC's archive that is not to hand: the dialog that says how
   to get it, in this page's words (ensdf-menu.js). */
var GET_WORDS = { dim: 'db-get-dim', warn: 'db-get-warn', list: '', lacks: 'it will have', kept: 'in the menu here and on the Chart of Nuclides' };

function showGet(id) {
    MENU.showGet('dbGet', DBS.archive, id, GET_WORDS);
}

function closeGet() {
    MENU.closeGet('dbGet');
}

/* The bar wraps on a narrow screen; what is laid out under it follows its
   height, and the graph is told that its box has changed. A chain that stands
   as it was fitted to the box is fitted to the new one. */
function watchDatabaseBar() {
    var bar = document.getElementById('databar');
    var last = 0, frame = 0;
    function follow() {
        var h = Math.ceil(bar.getBoundingClientRect().height);
        if (!h || h === last) return;
        last = h;
        var fitted = isGraphFitted();
        document.documentElement.style.setProperty('--rdc-bar-h', h + 'px');
        graphBoxChanged();
        if (fitted) fitDecayGraph();
    }
    /* At once, for the first chain. */
    follow();
    if (typeof ResizeObserver !== 'function') return;
    /* In the next frame, not in the observer's own: what moves then is not
       measured again in the same round, which the browser reports as an
       error ("ResizeObserver loop completed with undelivered notifications"). */
    new ResizeObserver(function () {
        if (frame) return;
        frame = requestAnimationFrame(function () {
            frame = 0;
            follow();
        });
    }).observe(bar);
}

document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('dbSelect').addEventListener('change', function (ev) { switchDatabase(ev.target.value); });
    document.getElementById('dbOpen').addEventListener('click', function () { document.getElementById('dbFile').click(); });
    document.getElementById('dbFile').addEventListener('change', function (ev) { var f = Array.from(ev.target.files || []); ev.target.value = ''; openChosen(f); });
    document.getElementById('dbForget').addEventListener('click', forgetDatabase);
    document.getElementById('chainBranch').addEventListener('change', changeChainSettings);
    document.getElementById('chainLife').addEventListener('change', changeChainSettings);
    document.getElementById('chainToggle').addEventListener('click', function () { chainLineOpen = !chainLineOpen; renderChainSettings(); });
    document.getElementById('dbGetClose').addEventListener('click', closeGet);
    document.getElementById('dbGetOpen').addEventListener('click', function () { closeGet(); document.getElementById('dbFile').click(); });
    closeOnBackdrop(document.getElementById('dbGet'), closeGet);
    /* ENSDF files dropped anywhere on the page open as a database. */
    MENU.dropFiles(document.body, 'rdc-dropping', openChosen);
    renderChainSettings();
    renderDbMenu();
    renderDbStatus();
    watchDatabaseBar();
});

/* What this browser keeps could not be asked for. */
var storedUnread = false;

/* The menu fills as what it lists arrives; the database wanted is read last. */
async function startDatabases() {
    if (SRC) {
        SRC.archive().then(function (archive) { DBS.archive = archive; renderDbMenu(); }, function () {});
        try { DBS.releases = await SRC.releases(); } catch (error) { DBS.releases = []; }
        /* The release of ENSDF read last gives way to the newest on this site; one that an address names does not. */
        if (/^b:/.test(dbWanted) && DBS.releases.length && !(bootPlace && placeDatabase(bootPlace))) dbWanted = 'b:' + DBS.releases[0].id;
        try { DBS.stored = await SRC.IDB.list(); } catch (error) { DBS.stored = []; storedUnread = true; }
        DBS.ready = true;
        renderDbMenu();
    }
    if (dbLoading) await readWantedDatabase();
}

/* The page's first database, or ICRP 107 where that is not to hand, for the
   place its address names by the time it has been read. */
async function readWantedDatabase() {
    var known = knownDatabase(dbWanted), named = bootPlace && placeDatabase(bootPlace);
    /* The list of the releases, or of what the browser keeps, did not come: not a reason to forget the visitor's own. */
    var lost = !known && !named && (/^b:/.test(dbWanted) ? !DBS.releases.length : storedUnread);
    var wanted = dbWanted;
    await switchDatabase(known ? dbWanted : ICRP_KEY, {
        get place() { return bootPlace || START_PLACE; },
        get keep() { return placeKept(); },
    }, lost);
    if (known || named) return;   // what an address names and is not here, showInList() says
    notifyUser(!lost ? 'The database of your last visit is no longer kept in this browser. The chains are drawn from ' + ICRP_LABEL + '.'
        : (/^b:/.test(wanted) ? 'The releases of ENSDF did not load' : 'The browser did not give back the opened database') + ', so the chains are drawn from ' + ICRP_LABEL + '. Load the page again to try once more.');
}

/* Whether a database is to hand: ICRP 107, a release on this site, or one
   kept in this browser. */
function knownDatabase(key) {
    return key === ICRP_KEY || (key.indexOf('b:') === 0 ? DBS.releases.some(function (r) { return 'b:' + r.id === key; })
        : DBS.stored.some(function (s) { return 's:' + s.key === key; }));
}
