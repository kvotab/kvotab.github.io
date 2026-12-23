/* ==========================================================================
   SKB REFERENCE CHECKER — zotero

   The Zotero client: settings, the library sources, matching a reference or
   a citation to a library item, and showing the result.

   Matching is zoterify.html's (zoterify-match.js), so both pages judge a
   reference the same way. A reference-list entry is read by zoterify's
   entry reader, so its whole author list, its year, its report number and
   its title words count; a citation is read by zoterify's citation reader.
   The result is one of matched, choose (ambiguous), year differs, possible
   and not found, with the items that led to it.

   The library is one of two kinds. zotero.sqlite, opened in the browser
   through sql.js (zoterify-zotero.js), gives the whole library at once, so
   an entry is matched against every item in milliseconds and a whole list
   can be checked in one go. A web source (a Zotero group or user library,
   Zotero desktop's local API, or a compatible endpoint) is searched with
   the queries below, and what comes back is matched the same way: there
   the result can only be as good as the search.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    /* ======================================================================
       Settings
       ====================================================================== */

    function updateZoteroSettingsVisibility() {
      const source = zoteroSourceType.value;
      document.querySelector('[data-setting="group-id"]').hidden = !['public-group', 'web-group'].includes(source);
      document.querySelector('[data-setting="user-id"]').hidden = source !== 'web-user';
      document.querySelector('[data-setting="custom-url"]').hidden = source !== 'custom';
      document.querySelector('[data-setting="local-url"]').hidden = source !== 'local';
      document.querySelectorAll('[data-setting^="sqlite"]').forEach(node => { node.hidden = source !== 'sqlite'; });
      document.querySelector('[data-setting="auth"]').hidden = source === 'sqlite';
      zoteroTestLocalAccess.hidden = source !== 'local';

      if (source === 'local' || source === 'sqlite') {
        zoteroAuthType.value = 'none';
        zoteroAuthType.disabled = true;
      } else {
        zoteroAuthType.disabled = false;
      }

      const auth = zoteroAuthType.value;
      document.querySelector('[data-setting="api-key"]').hidden = auth !== 'api-key';
      document.querySelector('[data-setting="username"]').hidden = auth !== 'basic';
      document.querySelector('[data-setting="password"]').hidden = auth !== 'basic';
    }

    /*
      Whether this site may reach Zotero on this computer. Chrome and Edge
      ask before a page on the web talks to localhost, and record the answer
      as the loopback-network permission. The older name for it,
      local-network-access, is not asked for: Chrome's guidance is that
      querying it crashes the renderer in the versions before the split. A
      browser that knows neither answers unknown.
    */
    async function getLocalNetworkPermissionState() {
      if (!navigator.permissions?.query) return 'unknown';
      try {
        const result = await navigator.permissions.query({ name: 'loopback-network' });
        return result.state;
      } catch {
        return 'unknown';
      }
    }

    function isWebAddress(text) {
      try { return /^https?:$/.test(new URL(text).protocol); } catch { return false; }
    }

    /* Whether a key, a user name or a password is written in an address. They
       have fields of their own, and are never remembered. */
    function holdsSecret(address) {
      const { username, password, searchParams } = new URL(address);
      return Boolean(username || password || searchParams.has('key'));
    }

    async function testLocalZoteroAccess() {
      const endpoint = zoteroLocalUrl.value.trim();
      if (!isWebAddress(endpoint)) {
        zoteroSettingsStatus.textContent = 'Give the whole address of the local API first.';
        return;
      }

      zoteroTestLocalAccess.disabled = true;
      const permissionBefore = await getLocalNetworkPermissionState();
      zoteroSettingsStatus.textContent = permissionBefore === 'denied'
        ? 'The browser does not let this site reach programs on this computer. Allow it in the browser’s settings for the site, under Local network access.'
        : 'Asking Zotero on this computer…';

      try {
        const testUrl = new URL(endpoint);
        testUrl.searchParams.set('format', 'json');
        testUrl.searchParams.set('limit', '1');
        testUrl.searchParams.set('v', ZOTERO_CONFIG.apiVersion);

        const response = await fetch(testUrl, zoteroFetchOptions({ sourceType: 'local' }));

        if (!response.ok) {
          throw new Error(`Zotero local API returned HTTP ${response.status}.`);
        }

        zoteroSettingsStatus.textContent = 'Zotero on this computer answers.';
      } catch (error) {
        const permissionAfter = await getLocalNetworkPermissionState();
        zoteroSettingsStatus.textContent = permissionAfter === 'denied'
          ? 'The browser did not let this site reach Zotero. Allow it in the browser’s settings for the site, under Local network access, and try again.'
          : 'Zotero did not answer. It has to be running, with “Allow other applications on this computer to communicate with Zotero” on in its settings, under Advanced.';
        console.warn('Local Zotero access test failed:', error);
      } finally {
        zoteroTestLocalAccess.disabled = false;
      }
    }

    function readZoteroSettingsForm() {
      return {
        sourceType: zoteroSourceType.value,
        groupId: zoteroGroupId.value.trim(),
        userId: zoteroUserId.value.trim(),
        customUrl: zoteroCustomUrl.value.trim(),
        localUrl: zoteroLocalUrl.value.trim(),
        authType: zoteroAuthType.value,
        apiKey: zoteroApiKey.value,
        username: zoteroUsername.value,
        password: zoteroPassword.value
      };
    }

    function writeZoteroSettingsForm(settings) {
      zoteroSourceType.value = settings.sourceType;
      zoteroGroupId.value = settings.groupId;
      zoteroUserId.value = settings.userId;
      zoteroCustomUrl.value = settings.customUrl;
      zoteroLocalUrl.value = settings.localUrl;
      zoteroAuthType.value = settings.authType;
      zoteroApiKey.value = settings.apiKey;
      zoteroUsername.value = settings.username;
      zoteroPassword.value = settings.password;
    }

    /* What is missing before the source can be asked; '' for nothing. */
    function missingInZoteroSettings(settings) {
      if (['public-group', 'web-group'].includes(settings.sourceType) && !/^\d+$/.test(settings.groupId)) return 'Give the group’s number: it is in the group’s address on zotero.org.';
      if (settings.sourceType === 'web-user' && !/^\d+$/.test(settings.userId)) return 'Give your user ID: zotero.org shows it under Settings, Security.';
      if (settings.sourceType === 'custom' && !isWebAddress(settings.customUrl)) return 'Give the whole address, with https:// at its start.';
      if (settings.sourceType === 'custom' && holdsSecret(settings.customUrl)) return 'Take the key or the password out of the address, and give it under “Sign in with”.';
      if (settings.sourceType === 'local' && !isWebAddress(settings.localUrl)) return 'Give the whole address of the local API.';
      if (settings.authType === 'api-key' && !settings.apiKey) return 'Give the API key.';
      if (settings.authType === 'basic' && (!settings.username || !settings.password)) return 'Give both the user name and the password.';
      return '';
    }

    /* Why no row can be checked now; '' where it can. */
    function zoteroProblem() {
      if (activeZoteroSettings.sourceType === 'sqlite') return usingLocalZoteroDatabase() ? '' : 'Open zotero.sqlite under Zotero library first.';
      return activeZoteroSettings.problem || '';
    }

    /*
      The form, taken as it stands at each change. A source with something
      missing is in use too, and says so when it is asked: the one chosen
      before is not asked in its stead.
    */
    function applyZoteroSettings() {
      const settings = readZoteroSettingsForm();
      if (settings.sourceType === 'local' || settings.sourceType === 'sqlite') Object.assign(settings, { authType: 'none', apiKey: '', username: '', password: '' });
      settings.problem = missingInZoteroSettings(settings);
      const changed = JSON.stringify(settings) !== JSON.stringify(activeZoteroSettings);
      activeZoteroSettings = settings;
      keepZoteroSettings();
      sayZoteroSource();
      if (changed) zoteroSourceChanged();
      updateZoteroBulkBars();
    }

    function stopZoteroSearches() {
      for (const run of [...zoteroBulkRuns.values(), ...activeInlineZoteroSearches.values()]) run.abort();
    }

    /* What was found in another library, or by other settings, is let go. */
    function zoteroSourceChanged() {
      zoteroSearchCache.clear();
      stopZoteroSearches();
      forgetZoteroResults();
      if (analysis) viewsChanged('findings', 'citations', 'list');
    }

    function sayZoteroSource() {
      const problem = zoteroProblem();
      zoteroSettingsStatus.textContent = activeZoteroSettings.sourceType === 'sqlite' && problem ? '' : problem || `In use: ${zoteroSourceName()}.`;
    }

    /* The source and how it is matched are remembered, and never a key, a
       user name or a password; nor the database, which is a file to open. */
    function keepZoteroSettings() {
      const { sourceType, groupId, userId, customUrl, localUrl } = activeZoteroSettings, address = text => isWebAddress(text) && !holdsSecret(text) ? text : '';
      keepWrite('zotero', { sourceType: sourceType === 'sqlite' ? DEFAULT_ZOTERO_SETTINGS.sourceType : sourceType, groupId, userId, customUrl: address(customUrl), localUrl: address(localUrl), level: zoteroMatchLevel.value, years: zoteroYearTolerance.value });
    }

    function readKeptZoteroSettings() {
      const kept = keepRead('zotero', {}), known = select => value => [...select.options].some(option => option.value === value);
      const settings = { ...DEFAULT_ZOTERO_SETTINGS };
      for (const name of ['groupId', 'userId', 'customUrl', 'localUrl']) if (kept[name] && typeof kept[name] === 'string') settings[name] = kept[name];
      if (known(zoteroSourceType)(kept.sourceType) && kept.sourceType !== 'sqlite') settings.sourceType = kept.sourceType;
      writeZoteroSettingsForm(settings);
      if (known(zoteroMatchLevel)(kept.level)) zoteroMatchLevel.value = kept.level;
      if (known(zoteroYearTolerance)(kept.years)) zoteroYearTolerance.value = kept.years;
      updateZoteroSettingsVisibility();
      applyZoteroSettings();
    }

    function restoreDefaultZoteroSettings() {
      writeZoteroSettingsForm(DEFAULT_ZOTERO_SETTINGS);
      zoteroMatchLevel.value = DEFAULT_ZOTERO_MATCHING.level;
      zoteroYearTolerance.value = String(DEFAULT_ZOTERO_MATCHING.yearTolerance);
      updateZoteroSettingsVisibility();
      applyZoteroSettings();
    }

    /** What a fit must be, as zoterify-match.js takes it. */
    function zoteroMatchOptions() {
      const level = ['lenient', 'balanced', 'strict'].includes(zoteroMatchLevel.value) ? zoteroMatchLevel.value : DEFAULT_ZOTERO_MATCHING.level;
      const yearTolerance = Number(zoteroYearTolerance.value);
      return { level, yearTolerance: Number.isInteger(yearTolerance) ? yearTolerance : DEFAULT_ZOTERO_MATCHING.yearTolerance };
    }

    /* ======================================================================
       zotero.sqlite, read in the browser

       The file Zotero desktop keeps in its data directory, with its -wal
       file when Zotero is running (the newest items are there until Zotero
       copies them into the database). It stays in this page: nothing is
       uploaded, and it is kept when another document is opened.
       ====================================================================== */

    let zoteroDatabase = null;   // { name, bytes, walName, walBytes, sqldb, info, items, libraryCount, byUri, byKey, walFrames, walNote, walMode, matcher, matcherKey, scopeItems }
    let zoteroPendingWal = null; // a -wal file chosen before its database

    function isZoteroDatabaseFile(file) {
      return /\.(?:sqlite|sqlite3|db)$|-wal$/i.test(String(file?.name || ''));
    }

    function usingLocalZoteroDatabase() {
      return activeZoteroSettings.sourceType === 'sqlite' && Boolean(zoteroDatabase?.items);
    }

    async function addZoteroDatabaseFiles(files) {
      const list = [...(files || [])];
      const database = list.find(file => /\.(?:sqlite|sqlite3|db)$/i.test(file.name));
      const wal = list.find(file => /-wal$/i.test(file.name));
      if (!database && !wal) {
        if (list.length) renderZoteroDatabaseInfo(`${list[0].name} is not an SQLite database. Choose zotero.sqlite from your Zotero data directory.`);
        return;
      }
      try {
        if (database) {
          const size = kvotFileTooLarge(database, KVOT_FILE_SIZE_LIMITS.dataset);
          if (size.tooLarge) throw new Error(size.reason);
          closeZoteroDatabase();
          zoteroDatabase = { name: database.name, bytes: new Uint8Array(await database.arrayBuffer()), walName: '', walBytes: null };
          if (zoteroPendingWal) {
            Object.assign(zoteroDatabase, zoteroPendingWal);
            zoteroPendingWal = null;
          }
        }
        if (wal) {
          const walPart = { walName: wal.name, walBytes: new Uint8Array(await wal.arrayBuffer()) };
          if (!zoteroDatabase) {
            zoteroPendingWal = walPart;
            renderZoteroDatabaseInfo(`${wal.name} will be read with the database; now choose zotero.sqlite.`);
            return;
          }
          Object.assign(zoteroDatabase, walPart);
        }
        await openZoteroDatabase();
      } catch (error) {
        renderZoteroDatabaseInfo(error.message);
      }
    }

    /* Let go of sql.js's handle on a database, if it holds one. */
    function closeZoteroSqlDb(database) {
      if (database?.sqldb) {
        try { database.sqldb.close(); } catch (error) { /* already closed */ }
      }
      if (database) database.sqldb = null;
    }

    function closeZoteroDatabase() {
      closeZoteroSqlDb(zoteroDatabase);
      zoteroDatabase = null;
    }

    async function openZoteroDatabase() {
      const database = zoteroDatabase;
      renderZoteroDatabaseInfo(null, `Opening ${database.name}…`);
      try {
        const SQL = await ZFZotero.loadSqlJs();
        await yieldToBrowser();
        if (zoteroDatabase !== database) return;
        closeZoteroSqlDb(database);
        Object.assign(database, ZFZotero.openDatabase(SQL, database.bytes, database.walBytes));
        database.items = ZFZotero.readItems(database.sqldb, database.info);
        /* A candidate names its library only where there is more than one. */
        database.libraryCount = new Set(database.items.map(item => item.libraryId)).size;
        database.byUri = new Map(database.items.map(item => [item.uri, item]));
        database.byKey = new Map();
        for (const item of database.items) if (!database.byKey.has(item.key)) database.byKey.set(item.key, item);
        database.matcher = null;
        database.matcherKey = '';
        ZFZotero.fillScope(zoteroDbScope, database.info, database.items);
        useZoteroDatabaseSource();
        renderZoteroDatabaseInfo();
      } catch (error) {
        closeZoteroSqlDb(database);
        database.items = null;
        ZFZotero.fillScope(zoteroDbScope, null);
        renderZoteroDatabaseInfo(`${database.name}: ${error.message}`);
      }
      updateZoteroBulkBars();
    }

    /* Opening a database is choosing it: it becomes the source at once. */
    function useZoteroDatabaseSource() {
      zoteroSourceType.value = 'sqlite';
      updateZoteroSettingsVisibility();
      applyZoteroSettings();
      zoteroSourceChanged();
    }

    function renderZoteroDatabaseInfo(error = null, progress = '') {
      const database = zoteroDatabase;
      if (error) { zoteroDbInfo.innerHTML = `<div class="zotero-db-warn">${escHtml(error)}</div>`; return; }
      if (progress) { zoteroDbInfo.innerHTML = `<div class="zotero-db-meta">${escHtml(progress)}</div>`; return; }
      if (!database?.items) { zoteroDbInfo.innerHTML = ''; return; }
      const libraries = ZFZotero.citableLibraries(database.info);
      const lines = [
        `<div class="zotero-db-name">${escHtml(database.name)}${database.walName ? ` + ${escHtml(database.walName)}` : ''}</div>`,
        `<div class="zotero-db-meta">${database.items.length.toLocaleString('en')} items in ${libraries.length === 1 ? 'one library' : `${libraries.length} libraries`}. It is read here and nothing is uploaded.</div>`
      ];
      const wal = ZFZotero.walStatus(database);
      if (wal) lines.push(`<div class="${wal.warn ? 'zotero-db-warn' : 'zotero-db-meta'}">${escHtml(wal.text)}</div>`);
      zoteroDbInfo.innerHTML = lines.join('');
    }

    /** The matcher over the chosen part of the library, rebuilt only when
        the part or the matching options change. */
    function localZoteroMatcher() {
      const database = zoteroDatabase;
      const scope = zoteroDbScope.value || '';
      const options = zoteroMatchOptions();
      const key = `${scope}|${options.level}|${options.yearTolerance}`;
      if (database.matcherKey !== key) {
        database.scopeItems = scope ? ZFZotero.readItems(database.sqldb, database.info, ZFZotero.scopeFromValue(scope)) : database.items;
        database.matcher = ZFMatch.createMatcher(database.scopeItems, options);
        database.matcherKey = key;
      }
      return database.matcher;
    }

    /* ======================================================================
       Web sources
       ====================================================================== */

    function getZoteroItemsEndpoint(settings) {
      switch (settings.sourceType) {
        case 'web-group':
        case 'public-group':
          return `https://api.zotero.org/groups/${encodeURIComponent(settings.groupId)}/items/top`;
        case 'web-user':
          return `https://api.zotero.org/users/${encodeURIComponent(settings.userId)}/items/top`;
        case 'local':
          return settings.localUrl;
        case 'custom':
          return settings.customUrl;
        default:
          throw new Error('Unsupported Zotero database source.');
      }
    }

    function getZoteroItemEndpoint(settings, itemKey) {
      const source = getZoteroItemsEndpoint(settings);
      const url = new URL(source);
      url.search = '';
      url.pathname = url.pathname.replace(/\/items\/top\/?$/i, '/items').replace(/\/$/, '');
      if (!/\/items$/i.test(url.pathname)) {
        if (/\/items\//i.test(url.pathname)) url.pathname = url.pathname.replace(/\/items\/.*$/i, '/items');
        else url.pathname += '/items';
      }
      url.pathname += `/${encodeURIComponent(itemKey)}`;
      return url;
    }

    /*
      What every request to a source is sent with. A request to Zotero
      desktop's local API says that it goes to this computer, which is what
      lets the browser ask the user, and the page be let through.
    */
    function zoteroFetchOptions(settings, extra = {}) {
      return {
        headers: createZoteroRequestHeaders(settings),
        ...extra,
        ...(settings.sourceType === 'local' ? { targetAddressSpace: 'loopback' } : {})
      };
    }

    /* What a source says by refusing. */
    const ZOTERO_REFUSALS = Object.freeze({
      403: 'the library is not public, or the key does not open it (HTTP 403)',
      404: 'there is nothing at that number or address (HTTP 404)',
      429: 'too many searches in too short a time (HTTP 429); try again in a while'
    });

    /* Zotero's servers say when they want to be left alone for a while: the
       next request to the same one, for any row, waits for that, where it is
       no longer than one sits and waits for. */
    const LONGEST_ZOTERO_REST = 120;   // seconds
    const zoteroRests = new Map();     // a server → until when
    const zoteroRestSeconds = (url = getZoteroItemsEndpoint(activeZoteroSettings)) => Math.max(0, Math.ceil(((zoteroRests.get(new URL(url).host) || 0) - Date.now()) / 1000));
    async function restForZotero(url, signal) {
      const seconds = zoteroRestSeconds(url);
      if (seconds > LONGEST_ZOTERO_REST) throw new Error(`${zoteroSourceName()} asks for a pause of ${Math.ceil(seconds / 60)} minutes; try again after that`);
      if (!seconds) return;
      await new Promise((resolve, reject) => {
        const stop = () => { clearTimeout(timer); reject(new DOMException('Search canceled', 'AbortError')); };
        const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, seconds * 1000);
        signal?.addEventListener('abort', stop, { once: true });
      });
    }

    /*
      One question to a source: the JSON it answers with, or an error that
      says in words what is wrong. A question is given up after half a
      minute, and one refused because there were too many is asked again
      after the time the server names.
    */
    async function askZotero(url, settings, signal) {
      for (let attempt = 1; ; attempt++) {
        await restForZotero(url, signal);
        const controller = new AbortController(), stop = () => controller.abort();
        signal?.addEventListener('abort', stop, { once: true });
        const timer = setTimeout(stop, ZOTERO_CONFIG.searchTimeoutMilliseconds);
        try {
          const response = await fetch(url, zoteroFetchOptions(settings, { signal: controller.signal }));
          const pause = Number(response.headers.get('Retry-After') || response.headers.get('Backoff')) || 0;
          const busy = response.status === 429 || response.status === 503;
          if (pause || busy) zoteroRests.set(new URL(url).host, Date.now() + Math.max(zoteroRestSeconds(url), pause || 10 * attempt) * 1000);
          if (busy && attempt < 4) continue;
          if (!response.ok) throw new Error(ZOTERO_REFUSALS[response.status] || `${zoteroSourceName()} answered with an error (HTTP ${response.status}); try again in a while`);
          return await response.json();
        } catch (error) {
          if (signal?.aborted) throw new DOMException('Search canceled', 'AbortError');
          if (error.name === 'AbortError') throw new Error(`${zoteroSourceName()} did not answer within half a minute`);
          if (error instanceof SyntaxError) throw new Error(`what ${zoteroSourceName()} answered is not Zotero’s`);
          if (error instanceof TypeError) throw new Error(zoteroOutOfReach(settings));
          throw error;
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener('abort', stop);
        }
      }
    }

    /* Why a source gave no answer at all, as far as a page is told. */
    function zoteroOutOfReach({ sourceType }) {
      if (sourceType === 'custom') return 'the address given could not be reached, or does not let a web page read it';
      if (sourceType !== 'local') return 'zotero.org could not be reached; is the computer on the net?';
      return 'the browser could not reach Zotero on this computer. It has to be running, with “Allow other applications on this computer to communicate with Zotero” on in its settings, under Advanced. ' + (location.protocol === 'file:'
        ? 'This page is opened with file://: serve the folder over http://localhost instead, and open the page there'
        : 'If it is, the browser may keep this site from it: press “Ask for access” under Zotero library, or allow it in the browser’s settings for the site, under Local network access');
    }

    async function fetchZoteroItemByKey(itemKey, signal) {
      const settings = activeZoteroSettings, url = getZoteroItemEndpoint(settings, itemKey);
      url.searchParams.set('format', 'json');
      if (settings.sourceType === 'local') url.searchParams.set('v', ZOTERO_CONFIG.apiVersion);
      const item = await askZotero(url, settings, signal);
      if (!item?.data) throw new Error('the item came without its data');
      return item;
    }

    function createZoteroRequestHeaders(settings) {
      /*
        The local Zotero API is read-only and requires no authentication.
        Avoid custom headers for local reads: a Zotero-API-Version header
        triggers a browser CORS preflight that the localhost service may not
        answer for pages opened from file:// (origin null).
      */
      const headers = { Accept: 'application/json' };
      if (settings.sourceType === 'local') return headers;

      headers['Zotero-API-Version'] = ZOTERO_CONFIG.apiVersion;
      if (settings.authType === 'api-key') {
        if (settings.sourceType === 'web-group' || settings.sourceType === 'web-user' || settings.sourceType === 'public-group') {
          headers['Zotero-API-Key'] = settings.apiKey;
        } else {
          headers.Authorization = `Bearer ${settings.apiKey}`;
        }
      } else if (settings.authType === 'basic') {
        headers.Authorization = `Basic ${btoa(unescape(encodeURIComponent(`${settings.username}:${settings.password}`)))}`;
      }

      return headers;
    }

    /* The items a search gives. One made before is answered from memory;
       anew asks the library again, for there may be more in it now. */
    async function searchZoteroItems(query, { qmode = 'titleCreatorYear', signal, anew = false } = {}) {
      const cleaned = String(query || '').replace(/\s+/g, ' ').trim();
      if (!cleaned) return [];
      const settings = activeZoteroSettings, endpoint = getZoteroItemsEndpoint(settings);
      const cacheKey = `${settings.sourceType}|${endpoint}|${qmode}|${cleaned.toLowerCase()}`;
      if (!anew && zoteroSearchCache.has(cacheKey)) return zoteroSearchCache.get(cacheKey);
      const parameters = new URLSearchParams({
        format: 'json', include: 'data', q: cleaned, qmode,
        itemType: '-attachment', limit: String(ZOTERO_CONFIG.searchResultLimit)
      });
      if (settings.sourceType === 'local') parameters.set('v', ZOTERO_CONFIG.apiVersion);
      const returned = await askZotero(`${endpoint}${endpoint.includes('?') ? '&' : '?'}${parameters}`, settings, signal);
      if (!Array.isArray(returned)) throw new Error(`what ${zoteroSourceName()} answered is not a list of items`);
      const items = returned.filter(item => !['attachment', 'note', 'annotation'].includes(item?.data?.itemType));
      zoteroSearchCache.set(cacheKey, items);
      return items;
    }

    /* The searches for a citation, the most exact first. */
    function buildZoteroQueriesForCitation(citation){
      const key=String(citation.key||'').trim(); if(!key)return[];
      if(citation.type==='skb-report')return[{query:key.replace(/^SKB\s+/i,''),qmode:'everything'}];
      /* A designation is an identifier; searching it whole is the strongest query. */
      if(citation.type==='designation')return dedupeQueries([{query:key,qmode:'everything'},{query:key.replace(/^\S+\s+/,''),qmode:'everything'},{query:key,qmode:'titleCreatorYear'}]);
      const year=key.match(/\b(?:1[89]\d{2}|20\d{2})[a-z]?\b/i)?.[0]||'';
      const authorText=key.replace(/\s+(?:1[89]\d{2}|20\d{2})[a-z]?\s*$/i,'').replace(/\bet\s+al\.?|\bm\.fl\.?/gi,'').trim();
      const authors=authorText.split(/\s+(?:and|och|&)\s+/i).map(value=>value.trim()).filter(Boolean);
      const compact=[...authors,year].filter(Boolean).join(' ');
      const queries=[
        {query:compact,qmode:'titleCreatorYear'},
        ...authors.map(author=>({query:[author,year].filter(Boolean).join(' '),qmode:'titleCreatorYear'})),
        {query:compact,qmode:'everything'}
      ];
      return dedupeQueries(queries);
    }
    function dedupeQueries(queries){ const seen=new Set(); return queries.filter(item=>{ if(!item.query)return false; const key=`${item.qmode}|${item.query.toLowerCase()}`; if(seen.has(key))return false; seen.add(key); return true; }); }
    function buildZoteroQueriesForFullReference(entry) {
      const queries = [];
      const reportKey = getDocumentReferenceReportKey(entry);
      const title = getDocumentReferenceTitle(entry);
      const authorYear = extractAuthorYearKey(entry.body) || entry.key || '';
      const year = getDocumentReferenceYear(entry) || '';
      const firstAuthor = extractFirstAuthorSurname(entry.body, authorYear);

      // Identifier query: strongest when Zotero quick search indexes the field.
      if (reportKey) {
        queries.push({
          query: reportKey.replace(/^SKB\s+/i, ''),
          qmode: 'everything'
        });
      }

      // Normalize punctuation and dash variants before title quick search.
      const normalizedTitle = normaliseTitle(title);
      if (normalizedTitle) {
        queries.push({ query: normalizedTitle, qmode: 'titleCreatorYear' });
      }

      // Short creator/year searches are more robust than one long combined query.
      if (firstAuthor && year) {
        queries.push({ query: `${firstAuthor} ${year}`, qmode: 'titleCreatorYear' });
      }
      if (firstAuthor) {
        queries.push({ query: firstAuthor, qmode: 'titleCreatorYear' });
      }
      if (authorYear) {
        queries.push({ query: authorYear, qmode: 'titleCreatorYear' });
      }

      return dedupeQueries(queries);
    }

    function extractFirstAuthorSurname(referenceText, authorYearKey = '') {
      const commaMatch = String(referenceText).match(/^\s*([^,]+),/);
      if (commaMatch) {
        const words = stripCreatorRoleSuffix(commaMatch[1]).split(/\s+/);
        while (words.length > 1 && isAuthorInitial(words.at(-1))) words.pop();
        if (words.length) return words.join(' ');
      }
      return String(authorYearKey)
        .replace(/\bet\s+al\.?/gi, '')
        .replace(/\bm\.fl\.?/gi, '')
        .replace(/\s+(?:1[89]\d{2}|20\d{2})[a-z]?.*$/i, '')
        .trim()
        .split(/\s+(?:and|och|&)\s+/i)[0]
        .trim();
    }

    /* ======================================================================
       What is matched

       The reference a row stands for, in the form zoterify-match.js reads.
       ====================================================================== */

    /*
      A reference-list entry. Its whole author list is known, so it is not
      "et al."; its title words settle between namesakes, and its report
      number, when it gives one after the title, settles "SKB, 2011." --
      but only for an item whose creators and year fit the entry too, as in
      zoterify, since an entry may name another report in passing. An entry
      entered under its number ("SKB TR-11-01. Title.", "SSMFS 2008:21.
      Title.") is the work that number names, as a citation of it would be.
      An entry with no readable author list is found by its title words, as
      an abbreviated name is.
    */
    function zoteroRefFromEntry(entry) {
      const text = String(entry.body || '').trim();
      // A numbered entry is read as one: its year may come last.
      const read = (entry.type === 'abbreviated-name' && ZFParse.readAbbreviatedEntry(text))
        || ZFParse.readEntry(entry.type === 'numbered' ? `1. ${text}` : text) || {};
      const listed = { authors: [], year: '', letter: '', yearKey: '', report: '', designation: '', abbrev: '', ...read, num: null, text };
      if (entry.type === 'abbreviated-name' && !listed.abbrev) listed.abbrev = entry.abbreviatedName || '';
      if (entry.type === 'skb-report' && !listed.report) listed.report = ZFParse.reportsIn(extractSkbReportKey(text, true) || '')[0] || '';
      if (entry.type === 'designation' && !listed.designation) listed.designation = extractDesignationKey(text, true) || '';
      const own = entry.type === 'skb-report' || entry.type === 'designation';
      return {
        authors: listed.authors, aliases: [], initials: [], etAl: false,
        year: listed.year, letter: listed.letter, yearKey: listed.yearKey, num: null,
        report: own ? listed.report : '', designation: own ? listed.designation : '',
        abbrev: listed.abbrev || (listed.authors.length ? '' : String(entry.key || text.slice(0, 40))),
        entry: listed
      };
    }

    /* A citation with no entry in the list, read the way zoterify reads one
       in running text: "Smith et al. 2020", "Vallery C 2001", "SKB
       TR-11-01", "SSMFS 2008:37". Null when it names nothing to look for. */
    function zoteroRefFromCitation(citation) {
      const key = String(citation.key || '').trim();
      if (!key) return null;
      const refs = ZFParse.findInParagraph(`(${key})`).flatMap(group => group.refs);
      return refs.length ? Object.assign(refs[0], { entry: null }) : null;
    }

    /* What a table's rows are checked by: the entries of the list, or the
       sources the list does not have, each by the first place it is cited. */
    function zoteroCheckSources(kind) {
      if (kind === 'reference') return currentRefEntries;
      const orphans = currentReport?.orphanCites || [];
      if (zoteroMissing.of !== orphans) Object.assign(zoteroMissing, { of: orphans, sources: uniqueBy(orphans, citation => normaliseKey(citation.key)) });
      return zoteroMissing.sources;
    }
    const zoteroMissing = { of: null, sources: [] };

    function zoteroRefFor(kind, source) {
      return kind === 'reference' ? zoteroRefFromEntry(source) : zoteroRefFromCitation(source);
    }

    function unreadableZoteroResult(note = '') {
      const why = 'The citation could not be read as authors and a year, a report number or a designation.';
      return { ref: null, status: 'none', item: null, confidence: 0, candidates: [], note: [note, why].filter(Boolean).join(' ') };
    }

    /*
      A Zotero field in the document names its items. When a field cites
      several, the ones that fit this citation are kept, and all of them on
      a tie; null when the field names none of the items given.
    */
    function zoteroFieldResult(ref, items) {
      if (!items.length) return null;
      let picked = items;
      if (items.length > 1 && ref) {
        const fit = ZFMatch.createMatcher(items, zoteroMatchOptions()).match(ref);
        if (fit.status === 'matched') picked = [fit.item];
        else if (fit.status === 'ambiguous') picked = fit.candidates.map(candidate => candidate.item);
      }
      return {
        ref, status: picked.length === 1 ? 'matched' : 'ambiguous', item: picked[0], confidence: 1, by: 'field', via: 'field',
        candidates: picked.map(item => ({ item, confidence: 1, entryConfirmed: false, by: 'field' }))
      };
    }

    /* The items of the database a Zotero field links to, by URI, else by key. */
    function zoteroLinkedItems(citation) {
      const found = [];
      for (const link of citation.zoteroFieldItems || []) {
        const item = (link.uri && zoteroDatabase.byUri.get(link.uri)) || zoteroDatabase.byKey.get(link.key);
        if (item && !found.includes(item)) found.push(item);
      }
      return found;
    }

    function matchInLocalZotero(kind, source, matcher = localZoteroMatcher()) {
      const ref = zoteroRefFor(kind, source);
      let note = '';
      if (kind === 'citation' && source.citationSource === 'zotero') {
        const direct = zoteroFieldResult(ref, zoteroLinkedItems(source));
        if (direct) return direct;
        const keys = [...new Set(source.zoteroItemKeys || [])];
        if (keys.length) note = `The Zotero field links to ${keys.join(', ')}, which ${zoteroDatabase.name} does not hold.`;
      }
      if (!ref) return unreadableZoteroResult(note);
      const result = matcher.match(ref);
      return { ...result, via: 'database', searched: zoteroDatabase.scopeItems.length, note: [note, result.note].filter(Boolean).join(' ') };
    }

    /* An API item as a library item, keeping what the page shows of it. */
    function zoteroItemFromApi(apiItem, serial) {
      const item = ZFZotero.itemFromApi(apiItem, serial);
      item.zoteroData = apiItem.data || {};
      item.recordUrl = apiItem.links?.alternate?.href || '';
      return item;
    }

    /*
      Whether more searches could change a result. An entry's is settled by an
      item with its report number, its designation or its title; a citation has
      only its names and year to go by, and the first search is for those.
    */
    function isSettled(kind, result) {
      if (kind === 'citation') return result.status === 'matched' || result.status === 'ambiguous';
      return result.status === 'matched' && Boolean(result.entryConfirmed || result.by);
    }

    async function matchByZoteroWebSearch(kind, source, signal, anew) {
      const ref = zoteroRefFor(kind, source);
      let note = '';
      const keys = [...new Set(source.zoteroItemKeys || [])];
      if (kind === 'citation' && source.citationSource === 'zotero' && keys.length) {
        const fetched = [], failures = [];
        for (const itemKey of keys) {
          try {
            fetched.push(await fetchZoteroItemByKey(itemKey, signal));
          } catch (error) {
            if (error.name === 'AbortError') throw error;
            failures.push(`${itemKey}: ${error.message}`);
          }
        }
        const direct = zoteroFieldResult(ref, fetched.map((item, index) => zoteroItemFromApi(item, index + 1)));
        if (direct) return direct;
        note = `The item the Zotero field links to could not be retrieved (${failures.join('; ')}); a search followed.`;
      }
      if (!ref) return unreadableZoteroResult(note);

      const queries = kind === 'reference' ? buildZoteroQueriesForFullReference(source) : buildZoteroQueriesForCitation(source);
      const pool = new Map();
      let result = null, failed = 0, lastError = null;
      for (const search of queries) {
        try {
          const items = await searchZoteroItems(search.query, { qmode: search.qmode, signal, anew });
          for (const item of items) if (item?.key && !pool.has(item.key)) pool.set(item.key, zoteroItemFromApi(item, pool.size + 1));
        } catch (error) {
          if (error.name === 'AbortError') throw error;
          console.warn('Zotero query failed:', search.query, error);
          failed++;
          lastError = error;
          continue;
        }
        result = ZFMatch.createMatcher([...pool.values()], zoteroMatchOptions()).match(ref);
        if (isSettled(kind, result)) break;
      }
      // Every query failing is a failure to report, not "not found".
      if (!result) throw lastError || new Error('there is nothing in it to search for');
      const missed = failed && result.status !== 'matched' ? `${plural(failed, 'search', 'searches')} of ${queries.length} failed: ${lastError.message}.` : '';
      return { ...result, via: 'web', searched: pool.size, note: [note, result.note, missed].filter(Boolean).join(' ') };
    }

    /* ======================================================================
       On the page

       Each row of the Citations and Reference list tabs gets a verdict in
       its Zotero cell and, in a row of its own below it spanning the table,
       the items behind the verdict: the cell is too narrow for a title, let
       alone a formatted reference.
       ====================================================================== */

    const ZOTERO_VERDICTS = Object.freeze({
      matched:   { label: 'Matched',      tone: 'good',  about: 'one item fits clearly better than any other' },
      ambiguous: { label: 'Choose',       tone: 'warn',  about: 'several items fit equally well' },
      year:      { label: 'Year differs', tone: 'warn',  about: 'the authors fit an item from another year' },
      possible:  { label: 'Possible',     tone: 'muted', about: 'only looser fits, of any year' },
      none:      { label: 'Not found',    tone: 'bad',   about: 'nothing in the library comes near' }
    });

    /*
      What was found, what a row says while it has no result, and which rows
      have their details open, by what was looked for: the tables are drawn
      again as they are filtered, and a document that is checked again after
      a setting changed keeps its results.
    */
    const zoteroResults = new Map();
    const zoteroMessages = new Map();
    const zoteroDetailsOpen = new Set();
    function zoteroResultKey(kind, source) { return `${kind} ${kind === 'reference' ? source.body : normaliseKey(source.key)}`; }
    function zoteroResultOf(kind, source) { return zoteroResults.get(zoteroResultKey(kind, source)) || null; }
    function forgetZoteroResults() {
      zoteroResults.clear();
      zoteroMessages.clear();
      zoteroDetailsOpen.clear();
      zoteroFormattedReferenceStore.clear();
      forgetZoteroTallies();
    }

    /* What a row says of its source: {id, key, result, message, open}. */
    function zoteroRow(kind, index) {
      const source = zoteroCheckSources(kind)[index], key = source ? zoteroResultKey(kind, source) : '';
      const message = zoteroMessages.get(key) || '';
      return { id: `${kind}-${index}`, key, message, result: message ? null : zoteroResults.get(key) || null, open: zoteroDetailsOpen.has(key) };
    }

    function zoteroVerdictHtml({ id, result, open }) {
      const shown = ZOTERO_VERDICTS[result.status] || ZOTERO_VERDICTS.none;
      return `<span class="zotero-verdict-chip ${shown.tone}">${escHtml(shown.label)}</span>`
        + `<button type="button" class="sr-link zotero-detail-toggle" data-detail="${id}" aria-controls="zotero-detail-${id}" aria-expanded="${open}">${open ? 'Hide' : 'Details'}</button>`;
    }

    function zoteroCellHtml(kind, index, title) {
      const row = zoteroRow(kind, index), searching = activeInlineZoteroSearches.has(row.id);
      return `<td class="zotero-cell" data-label="Zotero">
                  <button class="sr-btn tiny secondary zotero-row-btn${searching ? ' searching' : ''}" type="button" data-kind="${kind}" data-index="${index}" data-search-id="${row.id}" aria-label="${escHtml(title)}">${searching ? 'Stop' : 'Check'}</button>
                  <div class="zotero-verdict" id="zotero-verdict-${row.id}">${row.result ? zoteroVerdictHtml(row) : ''}</div>
                </td>`;
    }

    function zoteroDetailRowHtml(kind, index, columns) {
      const row = zoteroRow(kind, index);
      return `<tr class="zotero-detail-row" id="zotero-detail-${row.id}"${row.open ? '' : ' hidden'}><td colspan="${columns}"><div id="zotero-${row.id}">${zoteroDetailHtml(row)}</div></td></tr>`;
    }
    function zoteroDetailHtml({ message, result }) {
      return message ? `<div class="zotero-inline-status">${escHtml(message)}</div>` : result ? buildZoteroResultDetail(result) : '';
    }

    /* The button that checks every row, and what came of it. */
    function zoteroBulkBarHtml(kind) {
      const count = zoteroCheckSources(kind).length;
      if (!count) return '';
      const what = (kind === 'reference' ? ['entry', 'entries'] : currentRefEntries.length ? ['missing source', 'missing sources'] : ['source', 'sources'])[count === 1 ? 0 : 1];
      return `<div class="zotero-bulk">
          <button class="sr-btn small secondary zotero-check-all" type="button" data-kind="${kind}" data-words="Check ${count === 1 ? 'the' : `all ${count}`} ${what} in Zotero">Check ${count === 1 ? 'the' : `all ${count}`} ${what} in Zotero</button>
          <span class="zotero-bulk-hint" id="zotero-bulk-hint-${kind}"></span>
          <span class="zotero-bulk-status" id="zotero-bulk-status-${kind}" role="status">${zoteroTallies[kind] || ''}</span>
        </div>`;
    }
    /* What the last check of every row of a table came to. */
    const zoteroTallies = {};
    function forgetZoteroTallies() { for (const kind of Object.keys(zoteroTallies)) delete zoteroTallies[kind]; }

    /* Whether there is a library to check every row in: the database, once
       it is open, or a source on the web, which is asked row by row. */
    function updateZoteroBulkBars() {
      const problem = zoteroProblem(), database = usingLocalZoteroDatabase();
      for (const button of document.querySelectorAll('.zotero-check-all')) {
        if (button.classList.contains('searching')) continue;
        button.disabled = Boolean(problem);
        const hint = $(`zotero-bulk-hint-${button.dataset.kind}`);
        if (hint) hint.textContent = problem || (database ? '' : `By searches in ${zoteroSourceName()}, a few seconds for each.`);
      }
    }

    /* What the library is called in a sentence. */
    function zoteroSourceName() {
      return { 'public-group': 'SKB’s group on zotero.org', 'web-group': 'the group on zotero.org', 'web-user': 'the library on zotero.org',
        local: 'Zotero on this computer', custom: 'the library at the address given', sqlite: zoteroDatabase?.name || 'zotero.sqlite' }[activeZoteroSettings.sourceType] || 'Zotero';
    }

    /* A press in a table: true where it was one of Zotero's buttons. */
    function handleInlineZoteroClick(event) {
      const copyButton = event.target.closest('.zotero-copy-reference');
      if (copyButton) {
        copyFormattedZoteroReference(copyButton);
        return true;
      }
      const toggle = event.target.closest('.zotero-detail-toggle');
      if (toggle) {
        const [kind, index] = toggle.dataset.detail.split('-');
        setZoteroDetailOpen(kind, Number(index), !zoteroRow(kind, Number(index)).open);
        return true;
      }
      const checkAll = event.target.closest('.zotero-check-all');
      if (checkAll) {
        if (zoteroBulkRuns.has(checkAll.dataset.kind)) zoteroBulkRuns.get(checkAll.dataset.kind).abort();
        else runAllZoteroChecks(checkAll.dataset.kind, checkAll);
        return true;
      }
      const button = event.target.closest('.zotero-row-btn[data-search-id]');
      if (!button) return false;
      const searchId = button.dataset.searchId;
      if (activeInlineZoteroSearches.has(searchId)) activeInlineZoteroSearches.get(searchId).abort();
      else runZoteroCheck(button.dataset.kind, Number(button.dataset.index));
      return true;
    }

    /* The row's button says what a press on it does now. */
    function markZoteroSearch(id, searching) {
      const button = document.querySelector(`.zotero-row-btn[data-search-id="${id}"]`);
      if (!button) return;
      button.classList.toggle('searching', searching);
      button.textContent = searching ? 'Stop' : 'Check';
    }

    async function runZoteroCheck(kind, index) {
      const source = zoteroCheckSources(kind)[index];
      if (!source) return;
      const id = `${kind}-${index}`, problem = zoteroProblem();
      if (problem) {
        $('zotero-settings').open = true;
        showZoteroMessage(kind, index, problem);
        return;
      }
      if (usingLocalZoteroDatabase()) {
        renderZoteroResult(kind, index, matchInLocalZotero(kind, source), { open: true });
        zoteroChecked(kind);
        return;
      }

      const controller = new AbortController();
      activeInlineZoteroSearches.set(id, controller);
      markZoteroSearch(id, true);
      const linked = kind === 'citation' && source.citationSource === 'zotero' && source.zoteroItemKeys?.length;
      showZoteroMessage(kind, index, linked ? 'Fetching the item the Zotero field in the document links to…' : `Searching ${zoteroSourceName()}…`);
      try {
        const result = await matchByZoteroWebSearch(kind, source, controller.signal, Boolean(zoteroResultOf(kind, source)));
        if (zoteroCheckSources(kind)[index] !== source) return;   // another document
        renderZoteroResult(kind, index, result, { open: true });
        zoteroChecked(kind);
      } catch (error) {
        if (zoteroCheckSources(kind)[index] === source) showZoteroMessage(kind, index, error.name === 'AbortError' ? 'The search was stopped.' : `The search failed: ${error.message}.`);
      } finally {
        activeInlineZoteroSearches.delete(id);
        markZoteroSearch(id, false);
      }
    }

    const zoteroBulkRuns = new Map();
    /*
      Every row of a table. The database is matched against at once; a source
      on the web is searched for two rows at a time, which can be stopped. A
      row that has a result is not searched for again until every row has one:
      then those that were not matched are, anew.
    */
    async function runAllZoteroChecks(kind, button) {
      const sources = zoteroCheckSources(kind), database = usingLocalZoteroDatabase();
      if (zoteroProblem()) { updateZoteroBulkBars(); return; }
      const controller = new AbortController();
      zoteroBulkRuns.set(kind, controller);
      const tell = html => { const status = $(`zotero-bulk-status-${kind}`); if (status) status.innerHTML = html; };
      button.classList.add('searching');
      if (database) button.disabled = true; else button.textContent = 'Stop';
      const started = performance.now();
      const same = () => zoteroCheckSources(kind).length === sources.length && zoteroCheckSources(kind)[0] === sources[0];
      let done = 0, failed = null;
      try {
        if (database) {
          tell('Preparing the library…');
          await yieldToBrowser();
          const matcher = localZoteroMatcher();
          for (; done < sources.length; done++) {
            renderZoteroResult(kind, done, matchInLocalZotero(kind, sources[done], matcher), { open: false });
            if (done % 40 === 39) {
              tell(`Checked ${done + 1} of ${sources.length}…`);
              await yieldToBrowser();
            }
          }
        } else {
          const rows = sources.map((source, index) => ({ source, index, result: zoteroResultOf(kind, source) }));
          const anew = rows.every(({ result }) => result), waiting = rows.filter(({ result }) => anew ? result.status !== 'matched' : !result);
          done = sources.length - waiting.length;
          const worker = async () => {
            while (waiting.length && !controller.signal.aborted && !failed && same()) {
              const { source, index } = waiting.shift();
              tell(`${zoteroRestSeconds() ? `A pause of ${zoteroRestSeconds()} s, which ${escHtml(zoteroSourceName())} asks for; then` : `Searching ${escHtml(zoteroSourceName())}:`} ${done + 1} of ${sources.length}…`);
              try {
                const result = await matchByZoteroWebSearch(kind, source, controller.signal, anew);
                if (same()) renderZoteroResult(kind, index, result, { open: false });
                done++;
              } catch (error) {
                if (error.name !== 'AbortError') failed = error;
              }
            }
          };
          await Promise.all([worker(), worker()]);
        }
        if (!same()) return;
        const counts = {};
        for (const source of sources) { const result = zoteroResultOf(kind, source); if (result) counts[result.status] = (counts[result.status] || 0) + 1; }
        const tally = Object.keys(ZOTERO_VERDICTS).filter(verdict => counts[verdict])
          .map(verdict => `<span class="zotero-verdict-chip ${ZOTERO_VERDICTS[verdict].tone}">${counts[verdict]} ${escHtml(ZOTERO_VERDICTS[verdict].label.toLowerCase())}</span>`).join(' ');
        const against = database ? `${zoteroDatabase.scopeItems.length.toLocaleString('en')} items` : escHtml(zoteroSourceName());
        zoteroTallies[kind] = `${failed ? `The search failed: ${escHtml(failed.message)}. ` : ''}${done} ${done < sources.length ? `of ${sources.length} ` : ''}checked against ${against} in ${((performance.now() - started) / 1000).toFixed(1)} s: ${tally}`;
        tell(zoteroTallies[kind]);
        zoteroChecked(kind);
      } finally {
        zoteroBulkRuns.delete(kind);
        for (const each of new Set([button, document.querySelector(`.zotero-check-all[data-kind="${kind}"]`)].filter(Boolean))) {
          each.classList.remove('searching');
          each.textContent = each.dataset.words;
          each.disabled = false;
        }
        updateZoteroBulkBars();
      }
    }

    function setZoteroDetailOpen(kind, index, open) {
      const { key } = zoteroRow(kind, index);
      if (open) zoteroDetailsOpen.add(key); else zoteroDetailsOpen.delete(key);
      drawZoteroRow(kind, index);
    }

    /* What a row says instead of a result, until there is one. */
    function showZoteroMessage(kind, index, message) {
      const { key } = zoteroRow(kind, index);
      zoteroMessages.set(key, message);
      zoteroDetailsOpen.add(key);
      drawZoteroRow(kind, index);
    }

    /* Keep a result, and show it in its row where the row is on the page. */
    function renderZoteroResult(kind, index, result, { open }) {
      const { key } = zoteroRow(kind, index);
      zoteroResults.set(key, result);
      zoteroMessages.delete(key);
      if (open) zoteroDetailsOpen.add(key); else zoteroDetailsOpen.delete(key);
      drawZoteroRow(kind, index);
    }

    function drawZoteroRow(kind, index) {
      const row = zoteroRow(kind, index), verdict = $(`zotero-verdict-${row.id}`), detail = $(`zotero-detail-${row.id}`);
      if (!verdict || !detail) return;
      const focused = verdict.contains(document.activeElement);
      verdict.innerHTML = row.result ? zoteroVerdictHtml(row) : '';
      if (focused) verdict.querySelector('button')?.focus({ preventScroll: true });
      const line = verdict.closest('tr');
      if (row.result) line.setAttribute('data-zotero-status', row.result.status); else line.removeAttribute('data-zotero-status');
      detail.hidden = !row.open;
      $(`zotero-${row.id}`).innerHTML = zoteroDetailHtml(row);
    }

    function buildZoteroResultDetail(result) {
      const shown = ZOTERO_VERDICTS[result.status] || ZOTERO_VERDICTS.none;
      let against = '';
      if (result.via === 'field') against = 'the item the Zotero field in the document links to';
      else if (result.via === 'web') against = `the ${result.searched} item${result.searched === 1 ? '' : 's'} the Zotero search returned`;
      else if (result.via === 'database') {
        const scope = zoteroDbScope.value ? ` (${zoteroDbScope.selectedOptions[0]?.textContent.replace(/\s*\(\d[\d,]*\)$/, '') || 'part of the library'})` : '';
        against = `${result.searched.toLocaleString('en')} items in ${zoteroDatabase?.name || 'zotero.sqlite'}${scope}`;
      }
      const head = `<div class="zotero-detail-head"><span class="zotero-verdict-chip ${shown.tone}">${escHtml(shown.label)}</span><span>${escHtml(shown.about)}${against ? ` · matched against ${escHtml(against)}` : ''}</span></div>`;
      const note = result.note ? `<div class="zotero-inline-status">${escHtml(result.note)}</div>` : '';
      const cards = result.candidates.length
        ? `<div class="zotero-candidates">${result.candidates.map(candidate => buildInlineZoteroCandidate(candidate, result)).join('')}</div>`
        : '';
      return head + note + cards;
    }

    /*
      The record links. For an item of the database, zotero://select opens
      it in Zotero desktop; the address is built from the item's URI, which
      the database reader writes, and its parts are checked rather than the
      whole trusted. For an item from a web source, the link its endpoint
      gives is used as a URL rather than as text, and escaping does not help
      there: "javascript:alert(1)" contains nothing escHtml would touch. The
      settings panel lets the endpoint be any http(s) address the user names,
      so the response is not trusted to that extent: the scheme is checked.
    */
    function zoteroRecordLinks(item) {
      const links = [];
      const parts = !item.zoteroData && /^http:\/\/zotero\.org\/(?:groups\/(\d+)|users\/[A-Za-z0-9/]+?)\/items\/([A-Z0-9]{8})$/.exec(item.uri || '');
      if (parts) links.push(`<a href="${escHtml(parts[1] ? `zotero://select/groups/${parts[1]}/items/${parts[2]}` : `zotero://select/library/items/${parts[2]}`)}">Show in Zotero</a>`);
      const web = kvotSafeHttpUrl(item.recordUrl);
      if (web) links.push(`<a href="${escHtml(web)}" target="_blank" rel="noopener noreferrer">Open Zotero record ↗</a>`);
      return links.length ? `<div>${links.join(' · ')}</div>` : '';
    }

    function zoteroFitBadge(candidate) {
      const by = { report: 'report number', designation: 'designation', field: 'Zotero field' }[candidate.by];
      const share = `${Math.round(candidate.confidence * 100)}%`;
      // The share is mostly the fit of the names: say so, or a namesake
      // with another title reads as a "100%" match.
      const text = by || (candidate.entryConfirmed ? `title in entry · ${share}` : `names ${share}`);
      return `<span class="zotero-probability">${escHtml(text)}</span>`;
    }

    function zoteroMatchBasis(candidate, result) {
      if (candidate.by === 'field') return 'the Zotero citation field in the document links to this item';
      if (candidate.by === 'report') return 'its Report Number is the SKB report number given';
      if (candidate.by === 'designation') return 'its number or title carries the designation given';
      const ref = result.ref || {};
      if (ref.abbrev && !ref.entry?.authors?.length) return 'its title words are in the reference-list entry';
      const parts = [result.status === 'possible' ? 'the names fit loosely' : 'the names fit'];
      const cited = Number(ref.yearKey), found = Number(candidate.item.year);
      if (/^\d{4}$/.test(ref.yearKey || '') && /^\d{4}$/.test(candidate.item.year || '')) {
        parts.push(cited === found ? 'the same year' : `the year differs by ${Math.abs(cited - found)}`);
      }
      if (candidate.entryConfirmed) parts.push('its title is in the reference-list entry');
      return parts.join(', ');
    }

    function buildInlineZoteroCandidate(candidate, result) {
      const item = candidate.item;
      const candidateId = item.uri || item.recordUrl || item.key || item.title || 'item';
      const data = zoteroItemData(item);
      const formatted = formatSkbReference(data, currentLanguage);
      zoteroFormattedReferenceStore.set(candidateId, formatted);
      const names = item.authors.length ? item.authors : item.editors;
      const role = !item.authors.length && item.editors.length ? ' (editors)' : '';
      const number = item.csl?.number || '';
      const library = !item.zoteroData && zoteroDatabase?.libraryCount > 1
        ? (zoteroDatabase.info?.libraries || []).find(entry => entry.libraryID === item.libraryId)?.name || '' : '';
      return `
        <div class="zotero-candidate" data-zotero-candidate-id="${escHtml(candidateId)}">
          <div class="zotero-candidate-head">
            <div class="zotero-candidate-title">${escHtml(item.title || '(untitled Zotero item)')}</div>
            ${zoteroFitBadge(candidate)}
          </div>
          <div>${escHtml(names.join(', ') || 'No creator recorded')}${role} · ${escHtml(item.year || 'No year')}${library ? ` · ${escHtml(library)}` : ''}</div>
          ${number ? `<div>${item.itemTypeZotero === 'report' ? 'Report Number' : 'Number'}: ${escHtml(number)}</div>` : ''}
          ${data.language ? `<div>Language metadata: ${escHtml(data.language)}${formatted.languageNote ? ` → ${escHtml(formatted.languageNote)}` : ' → no language note required'}</div>` : '<div>Language metadata: not recorded</div>'}
          <div>Match basis: ${escHtml(zoteroMatchBasis(candidate, result))}</div>
          ${zoteroRecordLinks(item)}
          <div class="zotero-formatted-reference">${formatted.html}</div>
          <button class="sr-btn tiny secondary zotero-copy-reference" type="button" data-candidate-id="${escHtml(candidateId)}">Copy this reference</button>
        </div>`;
    }

    /* ======================================================================
       The SKB reference formatter
       ====================================================================== */

    /*
      An item's fields under Zotero's names, which formatSkbReference reads:
      as the web API gave them, or, for an item of the database, from the
      CSL-JSON the database reader builds.
    */
    function zoteroItemData(item) {
      if (item.zoteroData) return item.zoteroData;
      const csl = item.csl || {};
      const creators = [];
      for (const creatorType of ['author', 'editor', 'translator']) {
        for (const person of csl[creatorType] || []) {
          creators.push(person.literal !== undefined
            ? { creatorType, name: person.literal }
            : { creatorType, lastName: person.family || '', firstName: person.given || '' });
        }
      }
      const container = csl['container-title'] || '';
      return {
        itemType: item.itemTypeZotero, title: item.title, date: item.year, creators,
        publicationTitle: container, bookTitle: container, volume: csl.volume || '', pages: csl.page || '',
        place: csl['publisher-place'] || '', publisher: csl.publisher || '', reportNumber: csl.number || '',
        archive: csl.archive || '', archiveLocation: csl.archive_location || '', DOI: csl.DOI || '',
        language: csl.language || '', shortTitle: csl['title-short'] || ''
      };
    }

    function skbText(value) { return String(value || '').replace(/\s+/g, ' ').trim(); }
    function formatSkbName(creator) {
      if (creator.name) return skbText(creator.name);
      const family = skbText(creator.lastName);
      const given = skbText(creator.firstName);
      const initials = given.split(/[\s-]+/).filter(Boolean).map(part => part[0]?.toUpperCase() || '').join(' ');
      return [family, initials].filter(Boolean).join(' ');
    }
    function skbCreators(data, type) { return (data.creators || []).filter(c => c.creatorType === type); }
    /*
      The languages a language note names, with their English and Swedish
      names, as the page's two CSL styles name them (skbref/csl). A
      language is known by its code, its three-letter code where Zotero
      users write one, or either name.
    */
    const ZOTERO_LANGUAGES = Object.freeze({
      sv: ['Swedish', 'svenska', 'swe'], en: ['English', 'engelska', 'eng'],
      da: ['Danish', 'danska', 'dan'], no: ['Norwegian', 'norska', 'nor'],
      nb: ['Norwegian', 'norska'], nn: ['Norwegian', 'norska'],
      fi: ['Finnish', 'finska', 'fin'], is: ['Icelandic', 'isländska'], fo: ['Faroese', 'färöiska'],
      de: ['German', 'tyska', 'deu', 'ger'], fr: ['French', 'franska', 'fra', 'fre'],
      es: ['Spanish', 'spanska'], it: ['Italian', 'italienska'], nl: ['Dutch', 'nederländska'],
      pt: ['Portuguese', 'portugisiska'], pl: ['Polish', 'polska'], ru: ['Russian', 'ryska'],
      uk: ['Ukrainian', 'ukrainska'], et: ['Estonian', 'estniska'], lv: ['Latvian', 'lettiska'],
      lt: ['Lithuanian', 'litauiska'], cs: ['Czech', 'tjeckiska'], sk: ['Slovak', 'slovakiska'],
      sl: ['Slovenian', 'slovenska'], hr: ['Croatian', 'kroatiska'], sr: ['Serbian', 'serbiska'],
      bg: ['Bulgarian', 'bulgariska'], ro: ['Romanian', 'rumänska'], hu: ['Hungarian', 'ungerska'],
      el: ['Greek', 'grekiska'], tr: ['Turkish', 'turkiska'], ja: ['Japanese', 'japanska'],
      zh: ['Chinese', 'kinesiska'], ko: ['Korean', 'koreanska']
    });
    const ZOTERO_LANGUAGE_CODES = new Map(Object.entries(ZOTERO_LANGUAGES)
      .flatMap(([code, names]) => [code, ...names].map(name => [name.toLowerCase(), code])));

    /* A Zotero language field as a code of the table above: "sv-SE",
       "Swedish" and "svenska" are all "sv"; '' for one it does not hold. */
    function zoteroLanguageCode(value) {
      const normalized = skbText(value).toLowerCase().replace(/_/g, '-');
      return ZOTERO_LANGUAGE_CODES.get(normalized) || ZOTERO_LANGUAGE_CODES.get(normalized.split('-')[0]) || '';
    }

    /*
      The note 1215757 section 3.2 puts after a reference in another
      language, in the report's language: in an English report "(In
      Swedish.)" for any source not in English, in a Swedish one "(På
      tyska.)" for any source in neither Swedish nor English. A language the
      table does not hold is named as the field gives it.
    */
    function zoteroLanguageNote(value, reportLanguage = 'en') {
      const raw = skbText(value);
      const code = zoteroLanguageCode(raw);
      if (!raw || code === 'en' || (reportLanguage === 'sv' && code === 'sv')) return '';
      return reportLanguage === 'sv'
        ? `(På ${code ? ZOTERO_LANGUAGES[code][1] : raw}.)`
        : `(In ${code ? ZOTERO_LANGUAGES[code][0] : raw}.)`;
    }

    /* The words a reference is written with, in an English and in a Swedish
       report: those of the page's CSL styles. */
    const SKB_REFERENCE_TERMS = Object.freeze({
      en: { editors: count => count === 1 ? '(ed)' : '(eds)', noDate: 'n d', in: 'In' },
      sv: { editors: () => '(red)', noDate: 'u å', in: 'I' }
    });

    /* An item as an entry of an SKB reference list, in the report's language. */
    function formatSkbReference(data, reportLanguage = 'en') {
      data = data || {};
      const terms = SKB_REFERENCE_TERMS[reportLanguage] || SKB_REFERENCE_TERMS.en;
      let creators = skbCreators(data, 'author');
      let role = '';
      if (!creators.length) { creators = skbCreators(data, 'editor'); role = creators.length ? ` ${terms.editors(creators.length)}` : ''; }
      if (!creators.length) creators = skbCreators(data, 'translator');
      const author = creators.map(formatSkbName).filter(Boolean).join(', ') + role;
      const year = skbText(data.date).match(/\b(?:1[89]\d{2}|20\d{2})[a-z]?\b/i)?.[0] || terms.noDate;
      const headText = [author || skbText(data.title) || 'Untitled', year].join(', ') + '.';
      const title = skbText(data.title);
      const type = skbText(data.itemType);
      const parts = [];
      if (title && author) parts.push(title + '.');
      if (['journalArticle','magazineArticle','newspaperArticle'].includes(type)) {
        const journal = skbText(data.publicationTitle);
        const volume = skbText(data.volume);
        const pages = skbText(data.pages);
        const j = [journal, volume].filter(Boolean).join(' ');
        if (j || pages) parts.push([j, pages].filter(Boolean).join(', ') + '.');
        if (data.DOI) parts.push('https://doi.org/' + skbText(data.DOI).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,''));
      } else if (['book','bookSection','conferencePaper'].includes(type)) {
        const editors = skbCreators(data,'editor').map(formatSkbName).filter(Boolean);
        if (editors.length && type !== 'book') parts.push(`${terms.in} ${editors.join(', ')} ${terms.editors(editors.length)}.`);
        const container = skbText(data.bookTitle || data.proceedingsTitle || data.publicationTitle);
        const volume = skbText(data.volume);
        const placePublisher = [skbText(data.place), skbText(data.publisher)].filter(Boolean).join(': ');
        const pages = skbText(data.pages);
        const publication = [ [container,volume].filter(Boolean).join(' '), placePublisher, pages ].filter(Boolean).join(', ');
        if (publication) parts.push(publication + '.');
      } else {
        const number = skbText(data.reportNumber || data.number);
        const archive = [skbText(data.archive), skbText(data.archiveLocation)].filter(Boolean).join(' ');
        const publisher = skbText(data.publisher || data.institution || data.company);
        const tail = [number, archive, publisher].filter(Boolean).join(', ');
        if (tail) parts.push(tail + '.');
      }
      const languageNote = zoteroLanguageNote(data.language, reportLanguage);
      if (languageNote) parts.push(languageNote);
      const plain = [headText, ...parts].join(' ').replace(/\s+/g,' ').trim();
      const html = '<strong>' + escHtml(headText) + '</strong>' + (parts.length ? ' ' + parts.map(escHtml).join(' ') : '');
      return { plain, html, languageNote };
    }

    async function copyFormattedZoteroReference(button) {
      const formatted = zoteroFormattedReferenceStore.get(button.dataset.candidateId);
      if (formatted && await copyText(formatted.plain, formatted.html)) flashButton(button, 'Copied');
    }

    /* ======================================================================
       Reading a reference-list entry for the web queries
       ====================================================================== */

    /* “(red)”, “(ed)”, “(eds)” mark the role, not part of the name: a Zotero
       editor is recorded as “Nyström”, the reference list writes
       “Nyström B (red)”, and the two have to compare equal. */
    function stripCreatorRoleSuffix(value) {
      return String(value || '')
        .replace(/\s*\((?:red|ed|eds|editor|editors|utg)\.?\)\s*$/i, '')
        .trim();
    }
    function normaliseTitle(value) {
      return normaliseDashes(value || '')
        .normalize('NFC')
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-zà-öø-ÿ0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function stringSimilarity(firstValue, secondValue) {
      const first = normaliseTitle(firstValue).replace(/\s+/g, '');
      const second = normaliseTitle(secondValue).replace(/\s+/g, '');
      if (!first || !second) return 0;
      if (first === second) return 1;
      const bigrams = value => {
        const result = new Map();
        for (let index = 0; index < value.length - 1; index++) {
          const gram = value.slice(index, index + 2);
          result.set(gram, (result.get(gram) || 0) + 1);
        }
        return result;
      };
      const left = bigrams(first);
      const right = bigrams(second);
      let intersection = 0;
      for (const [gram, count] of left) {
        intersection += Math.min(count, right.get(gram) || 0);
      }
      return (2 * intersection) / Math.max(1, first.length + second.length - 2);
    }

    /* An entry led by its report number: "SKB TR-11-01. Title …". */
    const LEADING_SKB_REPORT = new RegExp(String.raw`^\s*SKB\s+${SKB_REPORT_NUMBER}\s*[.,]?\s*`, 'i');

    function getDocumentReferenceTitle(entry) {
      return String(entry.body || '')
        .replace(LEADING_SKB_REPORT, '')
        .replace(/^.+?,\s*(?:1[89]\d{2}|20\d{2})[a-z]?\s*(?:[.]\s*|(?=[A-ZÅÄÖÀ-ÖØ-Þ]))/u, '')
        .replace(/^.+?\s+(?:1[89]\d{2}|20\d{2})[a-z]?\s*(?:[.]\s*|(?=[A-ZÅÄÖÀ-ÖØ-Þ]))/u, '')
        .split(/\.\s+/)[0]
        .trim();
    }

    function getDocumentReferenceYear(entry) {
      return String(entry.body || '').match(/\b(?:1[89]\d{2}|20\d{2})[a-z]?\b/i)?.[0] || null;
    }

    function getDocumentReferenceReportKey(entry) {
      return extractSkbReportKey(entry.body || '');
    }
