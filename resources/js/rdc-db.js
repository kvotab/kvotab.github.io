/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): WHERE THE CHAINS COME FROM

   The chains come from one database at a time: ICRP Publication 107, built
   into the page (rndecaydata.js), or a release of ENSDF. The ENSDF releases
   are the ones the Chart of Nuclides offers, from ensdf-sources.js: those on
   this site, those opened in this browser on either page, and NNDC's archive,
   which has to be downloaded first; ensdf-menu.js lists them as both pages
   do. An ENSDF chain is made into records of the ICRP 107 file's shape
   (rdc-ensdf.js), so what follows draws and decays a chain from either in
   the same way: getRn() hands out the chain's records while CHAIN_RECORDS
   holds them.

   The choice is kept for the next visit, and so are the chain settings. A
   database that has to be read again (one opened in this browser) leaves the
   element list empty until it is: a list of ICRP 107 nuclides that turned
   into another a few seconds later would be worse. The map of the page's
   scripts is in rdc.js.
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
var CHAIN_STORE = 'kvot.rdc.chain';

/* The database in use: its menu key, its name, the ENSDF database
   (rdc-ensdf.js) or null for ICRP 107, and its element list. */
var DB = icrpDatabase();
/* What the menu offers besides ICRP 107; ready once the releases on this
   site and those kept in this browser are known. */
var DBS = { releases: [], stored: [], archive: null, transient: null, ready: false };
var dbWanted = storedDatabase();
var dbLoading = dbWanted !== ICRP_KEY;
var CHAIN_OPT = storedChainSettings();
/* The last chain built from ENSDF: its settings and whether it was cut short. */
var chainMade = null;
/* A chain to draw again once the element list holds its start: its name,
   its inventory and its time horizon. */
var redrawKeep = null;
var pendingKeep = null;

/** The element list on show: nothing while another database is read. */
function activeTree() { return dbLoading ? [] : DB.tree; }

function storedDatabase() {
    try {
        var k = localStorage.getItem(DB_STORE);
        return k && (k === ICRP_KEY || /^[bs]:./.test(k)) ? k : ICRP_KEY;
    } catch (error) { return ICRP_KEY; }
}

function storedChainSettings() {
    var out = { minBranch: '0', life: ENSDF_CORE ? ENSDF_CORE.DEFAULT_LIFE : 'iso' };
    try {
        var s = JSON.parse(localStorage.getItem(CHAIN_STORE) || 'null');
        if (s && ENSDF_CORE) {
            if (ENSDF_CORE.BRANCH_OPTIONS.some(function (o) { return o.value === s.minBranch; })) out.minBranch = s.minBranch;
            if (ENSDF_CORE.LIFE_OPTIONS.some(function (o) { return o.id === s.life; })) out.life = s.life;
        }
    } catch (error) { /* storage unavailable or not ours: the defaults */ }
    return out;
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

/*
  What is on show, so that it can be drawn again from other data or other
  settings: the nuclide the chain starts from, the inventory of each member
  and the time horizon, or the element whose box is open.
*/
function chainKeep() {
    var tree = elementTree();
    var sel = tree && tree.get_selected(true)[0];
    if (!sel) return null;
    if (!isNuclideNode(sel)) return { element: sel.text };
    var ic = {};
    CY.nodes().forEach(function (n) { if (n.data('IC') > 0) ic[n.id()] = n.data('IC'); });
    return { name: sel.text, ic: ic, time: [document.getElementById('timeinput').value, document.getElementById('timeunit').value] };
}

/*
  Put a database in use: its element list, the search field's list, the
  menu, the title and the status line. The nuclide on show stays, with its
  inventory and time horizon, if the new database has it; U-238 otherwise.
*/
function useDatabase(next) {
    var keep = dbLoading ? null : chainKeep();
    /* The chain on show is the old database's: not a moment longer. */
    closeNodeMenu();
    CY.elements().remove();
    DB = next;
    dbLoading = false;
    CHAIN_RECORDS = null;
    chainMade = null;
    if (next.key === ICRP_KEY || /^[bs]:/.test(next.key)) storeSetting(DB_STORE, next.key);
    renderDbMenu();
    renderDbTitle();
    renderChainSettings();
    renderDbStatus();
    pendingKeep = keep || {};
    var tree = elementTree();
    tree.settings.core.data = DB.tree;
    tree.refresh(false, true);
    try { $('#search-input').catcomplete('option', 'source', searchSource(DB.tree)); } catch (error) { ignoreFailure('rdc:searchSource', error); }
}

/* Once the element list holds the new database: what was on show, again. */
function afterTreeRefresh() {
    var keep = pendingKeep;
    pendingKeep = null;
    if (!keep) return;
    var tree = elementTree();
    /* Written another way in the new database (an isomer that ICRP 107
       calls n), the nuclide is shown afresh. */
    var target = keep.name ? findExactTreeNode(tree, keep.name) : null;
    if (target) {
        if (target.text === keep.name) redrawKeep = keep;
        selectExactTreeNode(target.text);
    } else if (keep.element && findExactTreeNode(tree, keep.element)) {
        selectExactTreeNode(keep.element);
    } else if (!selectExactTreeNode('U-238')) {
        showUserError('The default radionuclide U-238 could not be found in the element list.');
    }
}

/* Each change of database in turn: one that takes a while to read (a
   release kept in this browser) is dropped when another was asked for in
   the meantime. */
var dbAsked = 0;

async function switchDatabase(key) {
    if (!key || (key === DB.key && !dbLoading)) return;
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
        } else if (key.indexOf('o:') === 0 && DBS.transient && DBS.transient.key === key) {
            next = ensdfDatabase(DBS.transient.src);
        }
        if (next && asked === dbAsked) useDatabase(next);
    } catch (error) {
        if (asked !== dbAsked) return;
        reportFailure('rdc:switchDatabase', error, { userMessage: 'The database could not be opened.' });
        /* With nothing on show yet, the data built into the page. */
        if (dbLoading) useDatabase(icrpDatabase());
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
        if (asked !== dbAsked) return;
        useDatabase(next);
        notifyUser(next.label + ': ' + next.ensdf.states.size.toLocaleString('en') + ' radioactive states read in ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s.', { tone: 'success' });
    } catch (error) {
        if (asked !== dbAsked) return;
        reportFailure('rdc:open', error, { userMessage: 'The ENSDF file could not be read.' });
        renderDbStatus();
    }
}

async function forgetDatabase() {
    if (DB.key.indexOf('s:') !== 0) return;
    try { await SRC.IDB.remove(DB.key.slice(2)); DBS.stored = await SRC.IDB.list(); } catch (error) { reportFailure('rdc:forget', error); }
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
    document.title = 'Radionuclide Decay Chains (' + DB.label + ') — kvot ab';
}

/* The status line: what is being read, or the database in use and, for a
   chain the drawing had to cut short, that it did. */
function renderDbStatus(text) {
    var el = document.getElementById('dbStatus');
    /* Something being read: the one status a phone, short of room, shows. */
    el.classList.toggle('busy', !!text || dbLoading);
    if (!text) {
        if (dbLoading) text = 'Loading…';
        else if (!DB.ensdf) text = ICRP_LABEL + ' · ' + collectRadionuclideNames(datatree).length.toLocaleString('en') + ' radionuclides';
        else text = DB.label + ' · ' + DB.ensdf.states.size.toLocaleString('en') + ' radioactive states';
        if (DB.ensdf && chainMade && chainMade.truncated) text += ' · this chain is cut at ' + chainMade.records.size + ' members';
    }
    el.textContent = text;
    el.title = text;
}

/* The chain settings, which only ENSDF has: ICRP 107's chains are as the
   file gives them. */
function renderChainSettings() {
    var box = document.getElementById('chainSettings');
    var branch = document.getElementById('chainBranch');
    var life = document.getElementById('chainLife');
    if (!ENSDF_CORE) return;
    if (!branch.options.length) {
        branch.innerHTML = ENSDF_CORE.BRANCH_OPTIONS.map(function (o) { return '<option value="' + o.value + '">' + kvotEscapeHtml(o.text) + '</option>'; }).join('');
        life.innerHTML = ENSDF_CORE.LIFE_OPTIONS.map(function (o) { return '<option value="' + o.id + '">' + kvotEscapeHtml(o.text) + '</option>'; }).join('');
    }
    branch.value = CHAIN_OPT.minBranch;
    life.value = CHAIN_OPT.life;
    box.hidden = !DB.ensdf;
}

function changeChainSettings() {
    CHAIN_OPT.minBranch = document.getElementById('chainBranch').value;
    CHAIN_OPT.life = document.getElementById('chainLife').value;
    storeSetting(CHAIN_STORE, JSON.stringify(CHAIN_OPT));
    var keep = chainKeep();
    if (keep && keep.name) {
        drawChain(keep.name, keep);
        runAndUpdateChart();
    }
}

/* A release in NNDC's archive that is not to hand, in this page's words
   (ensdf-menu.js). */
var GET_WORDS = { dim: 'db-get-dim', warn: 'db-get-warn', list: '', lacks: 'it will have', kept: 'in the menu here and on the Chart of Nuclides' };

function showGet(id) {
    var get = MENU.getDialog(DBS.archive, id, GET_WORDS);
    if (!get) return;
    document.getElementById('dbGetTitle').textContent = get.title;
    document.getElementById('dbGetBody').innerHTML = get.body;
    document.getElementById('dbGetOpen').textContent = get.button;
    var dlg = document.getElementById('dbGet');
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
}

function closeGet() {
    var dlg = document.getElementById('dbGet');
    if (!dlg.open) return;
    if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
}

/* The bar wraps on a narrow screen; what is laid out under it follows its
   height, and the graph is told that its box has changed. */
function watchDatabaseBar() {
    var bar = document.getElementById('databar');
    if (typeof ResizeObserver !== 'function') return;
    var last = 0, frame = 0;
    /* In the next frame, not in the observer's own: what moves then is not
       measured again in the same round, which the browser reports as an
       error ("ResizeObserver loop completed with undelivered notifications"). */
    new ResizeObserver(function () {
        if (frame) return;
        frame = requestAnimationFrame(function () {
            frame = 0;
            var h = Math.ceil(bar.getBoundingClientRect().height);
            if (!h || h === last) return;
            last = h;
            document.documentElement.style.setProperty('--rdc-bar-h', h + 'px');
            graphBoxChanged();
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
    document.getElementById('dbGetClose').addEventListener('click', closeGet);
    document.getElementById('dbGetOpen').addEventListener('click', function () { closeGet(); document.getElementById('dbFile').click(); });
    closeOnBackdrop(document.getElementById('dbGet'), closeGet);
    /* ENSDF files dropped anywhere on the page open as a database. */
    MENU.dropFiles(document.body, 'rdc-dropping', openChosen);
    watchDatabaseBar();
    renderChainSettings();
    renderDbMenu();
    renderDbStatus();
});

/* The menu fills as what it lists arrives; the database wanted is read last. */
async function startDatabases() {
    if (!SRC || !RE) { if (dbLoading) useDatabase(icrpDatabase()); return; }
    SRC.archive().then(function (archive) { DBS.archive = archive; renderDbMenu(); }, function () {});
    try { DBS.releases = await SRC.releases(); } catch (error) { DBS.releases = []; }
    try { DBS.stored = await SRC.IDB.list(); } catch (error) { DBS.stored = []; }
    DBS.ready = true;
    renderDbMenu();
    if (!dbLoading) return;
    var known = dbWanted.indexOf('b:') === 0 ? DBS.releases.some(function (r) { return 'b:' + r.id === dbWanted; })
        : DBS.stored.some(function (s) { return 's:' + s.key === dbWanted; });
    await switchDatabase(known ? dbWanted : ICRP_KEY);
}
