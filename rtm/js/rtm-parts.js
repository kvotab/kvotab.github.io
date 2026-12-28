/* ==========================================================================
   WHAT THE PAGE IS MADE OF (RtmParts)

   Every file of the site's that rtm.html can ask for, read off the sources
   themselves: the page's tags, what a stylesheet names by url(), what a
   worker and a module import, and the addresses that a script has in quotes,
   which are the files it fetches when they are first needed. So nobody keeps
   a list, and a stamp (?v=) stands only where it is used.

   A file that is fetched late is therefore named whole, in quotes, from the
   page's own folder: 'rtm/js/rtm-mix.js?v=…'. One whose name is put together
   as the page runs is not found here, and is then not there without a network
   (rtm-ui-offline.js). The examples' pictures are such: rtm-ui-gallery.js,
   which has their addresses, gives them.

   What a file names is remembered with the copy (known), so that each is read
   through once and not at every visit.

   No page and no network in here: what reads the files is given.
   ========================================================================== */
const RtmParts = (() => {
  /** The folders of the site's that a script of the page's names a file in. */
  const FOLDERS = 'rtm|resources|vendors|facsimile|simplefunctions|distributions|kompartment';
  /** A script that the page starts itself, as soon as it is there: its solver's worker. Whatever else a script names is fetched late. */
  const STARTED = /\/rtm-worker-entry\.js$/;

  const pathOf = (url) => new URL(url).pathname;

  /** Whether a file names others: a stylesheet, a manifest, a script of the site's own. What others have made is one file each. */
  const names = (url) => /\.(?:css|js|webmanifest)$/.test(pathOf(url)) && !/\/vendors\//.test(pathOf(url));
  /** Whether an address tells the version of what lies there, by ?v= or by a number in the name (as in rtm-sw.js). */
  const lasting = (url) => new URL(url).searchParams.has('v') || /-\d+(?:\.\d+)+\./.test(pathOf(url));

  /** The files in the tags of a page that is at `at`: its scripts, styles, icons and pictures, what it fetches ahead, its manifest. */
  function ofPage(html, at) {
    const files = new Set();
    for (const [, tag, rest] of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(script|link|img)\b([^>]*)>/g)) {
      const [, rel = ''] = /\srel="([^"]*)"/.exec(rest) || [];
      const [, to] = /\s(?:src|href)="([^"]+)"/.exec(rest) || [];
      if (!to || (tag === 'link' && !/\b(?:stylesheet|icon|apple-touch-icon|preload|manifest)\b/.test(rel))) continue;
      const url = new URL(to, at);
      if (url.origin === new URL(at).origin) files.add(url.href);
    }
    return [...files];
  }

  /**
   * What the text of a file at `at` names: [{ url, late, along }], late where it is only fetched when it is first needed,
   * and along where it comes with the file itself, whenever that is. `base` is the page's own address, from which its
   * scripts name files, and `late` what holds of the file itself.
   */
  function named(at, text, base, late = false) {
    const found = new Map();
    const add = (to, from, when, along = false) => {
      const url = new URL(to, from);
      if (url.origin === new URL(at).origin && !found.has(url.href)) found.set(url.href, { url: url.href, late: when, along });
    };
    if (/\.css$/.test(pathOf(at))) {
      for (const [, to] of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) if (!/^data:/.test(to)) add(to, at, late);
    } else if (/\.webmanifest$/.test(pathOf(at))) {
      for (const [, to] of text.matchAll(/"src"\s*:\s*"([^"]+)"/g)) add(to, at, late);
    } else {
      // What a worker brings in and what a module does come with it, and are named from where it is itself.
      for (const [, list] of text.matchAll(/\bimportScripts\(([^)]*)\)/g)) for (const [, to] of list.matchAll(/['"]([^'"]+)['"]/g)) add(to, at, late, true);
      for (const [, to] of text.matchAll(/^\s*(?:import|export)\b[^'";]*?(?:\bfrom\s*)?['"](\.[^'"]+)['"]/gm)) add(to, at, late, true);
      const quoted = new RegExp(`(['"\`])((?:\\./)?(?:${FOLDERS})/[\\w./-]+\\.(?:js|css|svg|png|webp|woff2)(?:\\?v=\\w+)?)\\1`, 'g');
      for (const [, , to] of text.matchAll(quoted)) add(to, base, late || !STARTED.test(pathOf(new URL(to, base).href)));
    }
    return [...found.values()];
  }

  /**
   * The page gone through from the files given, [{ url, late }]: `read(url, late)` gives the text of each, once, or what it
   * names where that is known (as `named` has it), or null where there is nothing to look through; and what it names is
   * gone through after it. What comes back is them all, by address, in the order they were found: Map url → late. What is
   * needed at once is read before the first late one.
   */
  async function walk(files, read, base) {
    const seen = new Map(files.map(({ url, late }) => [url, late]));
    const waiting = [files.filter((f) => !f.late).map((f) => f.url), files.filter((f) => f.late).map((f) => f.url)];
    for (const queue of waiting) {
      for (const url of queue) {
        const got = await read(url, seen.get(url));
        if (!got || !names(url)) continue;
        for (const next of typeof got === 'string' ? named(url, got, base, seen.get(url)) : got) {
          if (seen.has(next.url)) continue;
          seen.set(next.url, next.late);
          waiting[next.late ? 1 : 0].push(next.url);
        }
      }
    }
    return seen;
  }

  /** The kinds of files there are, to a person: what every visit needs, and what is fetched late, each with the files it has. */
  const AT_ONCE = 'The page itself, its solver and its charts';
  const LATE = [
    ['PHREEQC, with its database phreeqc.dat', /\/vendors\/phreeqc\/|\/rtm-phreeqc/],
    ['The Batch tab\'s Simple Functions and reference waters', /\/simplefunctions\/|\/rtm-sf-|\/rtm-mix\.js$/],
    ['The Uncertainty tab\'s distributions and sensitivity indices', /\/distributions\/|\/rtm-gsa\/|\/kompartment\/|\/rndecaydata\.js$/],
    ['Excel and .zip files, read and written', /\/xlsx|\/jszip/],
    ['The pictures of the examples', /\/images\/examples\//],
    ['The problems of Check this page, with their answers', /\/rtm-cases\.js$/],
    ['The other parts that are fetched when they are first used', /./],
  ];
  const KINDS = [AT_ONCE, ...LATE.map(([kind]) => kind)];
  const kindOf = (url, late) => (late ? LATE.find(([, has]) => has.test(pathOf(url)))[0] : AT_ONCE);

  /** Which version of the page this is: the build it says it is, and the files that it has in its tags. */
  const versionOf = (html, at) => ({ build: (/<html\b[^>]*\sdata-build="([^"]*)"/.exec(html) || ['', ''])[1], files: ofPage(html, at) });

  /**
   * What is known of the files: what each names, read off it once. `saved` is what text() gave at an earlier visit. `mark`
   * tells that a file is the one that was read: 'v' where its address does that (lasting), else a mark of the site's, such
   * as its ETag; without one ('') nothing is known of it, and it is read again.
   */
  function known(saved) {
    const files = new Map();
    try { for (const [url, mark, list] of JSON.parse(saved)) files.set(url, { mark, list }); } catch (e) { files.clear(); /* none was saved */ }
    return {
      /** What the file at this address names, as `named` has it, or null where it is not known; `late`, what holds of the file itself. */
      of(url, mark, late) {
        const one = files.get(url);
        return one && mark && one.mark === mark ? one.list.map(([to, when, along]) => ({ url: to, late: late || !!when, along: !!along })) : null;
      },
      /** `list`: what it names, for one that is not late itself. */
      add(url, mark, list) { files.set(url, { mark, list: list.map(({ url: to, late, along }) => [to, late ? 1 : 0, along ? 1 : 0]) }); },
      drop(url) { files.delete(url); },
      /** To be saved: what is known of the files at these addresses, `urls`. */
      text: (urls) => JSON.stringify([...files].filter(([url]) => urls.has(url)).map(([url, { mark, list }]) => [url, mark, list])),
    };
  }

  return { FOLDERS, KINDS, names, lasting, ofPage, named, walk, kindOf, versionOf, known };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = RtmParts;
