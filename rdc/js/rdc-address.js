/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE ADDRESS OF A CHAIN

   A nuclide chosen gives the page an address, rdc.html#Ra-226, and an entry
   of its own in the browser's history: Back and Forward go between the
   chains looked at, each with the inventory, the lines and the times it was
   left with, and so does a page loaded again. The page as it opens has no
   such address and shows U-238. A copied link says more: the database, the
   chain settings, the inventory and the chart (rdc-link.js has the rules).

   What a link brings is for the look at it: the database and the settings
   the visitor has chosen for themself are left as they are kept, and are
   back at the next visit. While they are the link's, the addresses made from
   there name them too. The map of the page's scripts is in rdc.js.
   ========================================================================== */

/* What the page shows of itself. */
var START_PLACE = { name: 'U-238' };

/* The database and the chain settings in use are a link's, not the visitor's. */
var linkedDatabase = !!(bootPlace && placeDatabase(bootPlace)) && dbWanted !== storedDatabase();
var linkedSettings = false;

/*
  The entries of the history that are this page's, each with a number, and
  what the chain of each had when it was left. In the tab's own storage, for
  a page loaded again or come back to.
*/
var PLACES_STORE = 'kvot.rdc.places';
var MOST_PLACES = 50;
var placesLeft = (function () {
    try { return JSON.parse(sessionStorage.getItem(PLACES_STORE)) || {}; } catch (error) { return {}; }
})();
var placeId = history.state && history.state.rdc;
if (!placeId) {
    placeId = nextPlaceId();
    history.replaceState({ rdc: placeId }, '');
}
/* The nuclide the entry on show is of, and whether it was made by a name typed
   or walked to in the search field. */
var placeName = null;
var placeTyped = false;

function nextPlaceId() {
    return 1 + Object.keys(placesLeft).reduce(function (most, id) { return Math.max(most, Number(id) || 0); }, placeId || 0);
}
/* What the entry now on show had when it was left, if it has been. */
function placeKept() {
    return placesLeft[placeId] || null;
}

/** What the chain on show has, kept with its entry: before another takes its place. */
function leavePlace() {
    var keep = chainKeep();
    if (!keep || !keep.name) return;
    placesLeft[placeId] = keep;
    var ids = Object.keys(placesLeft).map(Number).sort(function (a, b) { return a - b; });
    ids.slice(0, Math.max(0, ids.length - MOST_PLACES)).forEach(function (id) { delete placesLeft[id]; });
}
window.addEventListener('pagehide', function () {
    leavePlace();
    try { sessionStorage.setItem(PLACES_STORE, JSON.stringify(placesLeft)); } catch (error) { /* storage unavailable */ }
});

/* A nuclide's address; with what a link brought, while that is in use. */
function addressOf(name) {
    var place = { name: name };
    if (linkedDatabase) place.db = databaseCode();
    if (linkedSettings) Object.assign(place, { branches: chainSettings().minBranch, life: chainSettings().life });
    return '#' + RdcLink.format(place);
}

/*
  A nuclide the visitor has chosen: an entry of its own. While names are typed
  or walked to in the search field, they share one: every suggestion on the way
  to the one wanted would be a step of Back otherwise.
*/
function choosePlace(name, typed) {
    var address = addressOf(name);
    if (typed && placeTyped) {
        history.replaceState({ rdc: placeId }, '', address);
    } else {
        placeId = nextPlaceId();
        history.pushState({ rdc: placeId }, '', address);
    }
    delete placesLeft[placeId];
    placeTyped = !!typed;
}

/* The address on show said something that is so no longer -- an inventory since
   changed, a database since chosen: from here it names the nuclide. */
function settlePlace() {
    var start = CY.nodes().first();
    if (!location.hash || start.empty() || location.hash === addressOf(start.id())) return;
    history.replaceState(history.state, '', addressOf(start.id()));
}
function placeChanged() {
    if (location.hash.includes(';')) settlePlace();
}

// ── Going to a place ─────────────────────────────────────────────────────────
/*
  Show the place an address names (null for the page's own start), with what
  it had when it was left, if it has been. Another database is read first.
*/
function showPlace(place, keep) {
    if (place && /^help-/.test(place.name)) {
        openHelp(place.name);
        place = null;
    }
    place = place || START_PLACE;
    /* The list is not there yet: this is what will be shown when it is, from
       another database if the address asks for one. */
    if (dbLoading) {
        bootPlace = place;
        var wanted = placeDatabase(place) || storedDatabase();
        if (wanted === dbWanted) return;
        dbWanted = wanted;
        if (DBS.ready) readWantedDatabase();
        return;
    }
    /* A place that names no database is seen in the visitor's own. */
    var key = placeDatabase(place) || (linkedDatabase ? storedDatabase() : DB.key);
    if (key !== DB.key && knownDatabase(key)) {
        switchDatabase(key, { place: place, keep: keep });
        return;
    }
    /* A database still being read for another place is not wanted any more. */
    dbAsked++;
    renderDbMenu();
    renderDbStatus();
    showInList(place, keep);
}

/* The settings that come with a place, in use without being kept. A link that
   names its database and no settings means that database's own. */
function takePlaceSettings(place) {
    var key = placeDatabase(place);
    if (place.branches || place.life || (key && key === DB.key)) {
        var given = { minBranch: place.branches || defaultChainSettings(dbKind()).minBranch, life: place.life || defaultChainSettings(dbKind()).life };
        CHAIN_OPTS[dbKind()] = chainSettingsFrom(dbKind(), given);
        linkedSettings = JSON.stringify(chainSettings()) !== JSON.stringify(storedChainSettings(dbKind()));
        renderChainSettings();
    } else if (linkedSettings) {
        CHAIN_OPTS[dbKind()] = storedChainSettings(dbKind());
        linkedSettings = false;
        renderChainSettings();
    }
    var quantity = document.getElementById('chartunit');
    var show = place.show || (place.start ? 'Bq' : null);
    if (show && Array.from(quantity.options).some(function (option) { return option.value === show; })) quantity.value = show;
    if (place.log) {
        XAXISTYPE = place.log.includes('x') ? 'log' : 'linear';
        YAXISTYPE = place.log.includes('y') ? 'log' : 'linear';
        renderChartSwitches();
    }
}

/* The place in the element list on show, and what an address cannot be taken
   by its word for, said: it may have been written by hand. */
function showInList(place, keep) {
    var target = findExactTreeNode(elementTree(), place.name);
    var key = placeDatabase(place), wrong = [];
    if (key && key !== DB.key) wrong.push('The link is to ' + (key === ICRP_KEY ? ICRP_LABEL : 'a release of ENSDF (' + place.db.slice('ensdf-'.length) + ') that is not on this site') + '; this is ' + DB.label + '.');
    if (!target) wrong.push('There is no \u201C' + place.name.slice(0, 30) + '\u201D with a half-life in ' + DB.label + '; this is the chain of ' + START_PLACE.name + '.');
    takePlaceSettings(place);
    if (target && isNuclideNode(target)) {
        if (keep && keep.name === target.text) redrawKeep = keep;
        else if (place.start || place.until || place.at) {
            redrawKeep = { name: target.text, ic: place.start || {}, at: place.at, time: place.until ? [shortNumber(place.until.value), place.until.unit] : null };
        }
    }
    if (!selectExactTreeNode(target ? target.text : START_PLACE.name)) wrong = ['The default radionuclide U-238 could not be found in the element list.'];
    if (wrong.length) showUserError(wrong.join(' '));
}

/* Back, Forward, a link of the page's own or an address typed over the one there. */
window.addEventListener('popstate', function (event) {
    leavePlace();
    placeTyped = false;
    placeId = event.state && event.state.rdc;
    if (!placeId) {
        placeId = nextPlaceId();
        history.replaceState({ rdc: placeId }, '');
    }
    showPlace(RdcLink.parse(location.hash), placeKept());
});

// ── The link to copy ─────────────────────────────────────────────────────────
/** The link to the chain on show as it is: {url, note}, note what it cannot say. */
function placeLink() {
    var start = CY.nodes().first();
    if (start.empty()) { notifyUser('Choose a radionuclide first: the link is to its decay chain.'); return null; }
    var keep = chainKeep(), settings = chainSettings(), usual = defaultChainSettings(dbKind());
    var place = { name: keep.name, db: databaseCode() };
    if (settings.minBranch !== usual.minBranch || !place.db) place.branches = settings.minBranch;
    if (settings.life !== usual.life || !place.db) place.life = settings.life;
    if (inventoryGiven()) {
        var log = (XAXISTYPE === 'log' ? 'x' : '') + (YAXISTYPE === 'log' ? 'y' : '') || 'none';
        Object.assign(place, {
            start: keep.ic, until: { value: readNumber(keep.time[0]), unit: keep.time[1] }, at: keep.at,
            show: document.getElementById('chartunit').value === 'Bq' ? '' : document.getElementById('chartunit').value,
            log: log === 'x' ? '' : log,
        });
    }
    return {
        url: location.origin + location.pathname + '#' + RdcLink.format(place),
        note: place.db ? '' : 'It does not name ' + DB.label + ', which only this browser has: whoever opens the link sees the nuclide in the database their page is set to.',
    };
}
