#!/usr/bin/env python3
"""Makes premiar/js/premiar-deck.js: the films Premiär draws from.

    python3 premiar/scripts/build-deck.py --cache <folder> [--fetch] [--probe N]

A film in the deck is a well-known film with a trailer that a browser can
play straight from where it is kept. Nothing of a trailer is fetched or kept
here: the deck holds where each one is, and the game plays it from there.

Where it all comes from:

  * The films, their years and their titles (the original and the Swedish):
    Wikidata (CC0), its query service. A film counts as well known when it
    has an article in at least MIN_LINKS language editions of Wikipedia; its
    year is that of its first showing (the earliest "publication date").
    Horror is told by Wikidata's genre, and by the Internet Archive's
    subject where it says so.
  * The trailers: the Internet Archive's collection movie_trailers (the items
    named turner_video_<n>, each with the film's title and year and a file
    <n>.mp4), and the trailers that Wikidata says a film has on Wikimedia
    Commons (free files; their smaller WebM copies are used). A film and an
    Archive item belong together when the titles are the same and the
    Archive's year is one of the film's years at Wikidata. A trailer on
    Commons is preferred to one at the Archive.

Everything fetched is kept in the cache folder, and a file that is there is
not fetched again: without --fetch nothing is fetched at all, and the deck
is made from the cache as it is. --probe N asks ffprobe about N of the
chosen files (their first bytes), to see that browsers can play them.

The requests carry a plain User-Agent with no name or address in it. They
are few and slow on purpose: the Archive's file lists are asked for eight at
a time, Wikidata's lists a band at a time.
"""
import argparse
import collections
import concurrent.futures as cf
import hashlib
import json
import os
import random
import re
import subprocess
import sys
import time
import unicodedata
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'js', 'premiar-deck.js')
UA = 'film-deck-build/1.0 (curl)'
MIN_LINKS = 20       # a film in the deck has this many Wikipedias at least
KNOWN = 38           # "the best known": this many
HEAVY = 4.5          # Mbit/s: an .mp4 heavier than this gives way to a lighter .m4v of the same trailer
NOT_TRAILERS = {'clip', 'featurette', 'opening credits', 'behind the scenes', 'bloopers'}
BANDS = [(100, 10000), (80, 99), (65, 79), (55, 64), (48, 54), (42, 47), (37, 41), (33, 36), (30, 32),
         (27, 29), (25, 26), (23, 24), (21, 22), (20, 20)]


def curl(url, data=None, timeout=120, accept=None):
    cmd = ['curl', '-sS', '-m', str(timeout), '-A', UA]
    if accept:
        cmd += ['-H', 'Accept: ' + accept]
    for k, v in (data or {}).items():
        cmd += ['--data-urlencode', f'{k}={v}']
    if data:
        cmd += ['-G']
    return subprocess.run(cmd + [url], capture_output=True, text=True).stdout


def sparql(query, tries=4):
    for attempt in range(tries):
        out = curl('https://query.wikidata.org/sparql', {'query': query}, accept='application/sparql-results+json')
        try:
            return json.loads(out)['results']['bindings']
        except Exception:
            time.sleep(5)
    sys.exit('build-deck.py: Wikidata did not answer: ' + query[:120])


def qid(binding):
    return binding['value'].rsplit('/', 1)[1]


class Cache:
    def __init__(self, folder, fetch):
        self.folder = folder
        self.fetch = fetch
        os.makedirs(os.path.join(folder, 'meta'), exist_ok=True)

    def path(self, name):
        return os.path.join(self.folder, name)

    def json(self, name, make):
        p = self.path(name)
        if os.path.exists(p):
            return json.load(open(p, encoding='utf-8'))
        if not self.fetch:
            sys.exit(f'build-deck.py: {name} is not in the cache; run with --fetch')
        value = make()
        json.dump(value, open(p + '.tmp', 'w', encoding='utf-8'))
        os.replace(p + '.tmp', p)
        return value


# ── Wikidata ───────────────────────────────────────────────────────────────

def wd_films():
    """Films with MIN_LINKS sitelinks or more: {Q: {links, year, en, sv}}. An English title that is the
    same in every language is kept under Wikidata's label for all languages ("mul"), so that is asked for too."""
    films = {}
    for lo, hi in BANDS:
        rows = sparql('''SELECT ?f ?links (MIN(YEAR(?d)) AS ?year) (SAMPLE(?en) AS ?len) (SAMPLE(?mul) AS ?lmul) (SAMPLE(?sv) AS ?lsv) WHERE {
          ?f wdt:P31 wd:Q11424 ; wikibase:sitelinks ?links ; wdt:P577 ?d .
          FILTER(?links >= %d && ?links <= %d)
          OPTIONAL { ?f rdfs:label ?en FILTER(LANG(?en) = "en") }
          OPTIONAL { ?f rdfs:label ?mul FILTER(LANG(?mul) = "mul") }
          OPTIONAL { ?f rdfs:label ?sv FILTER(LANG(?sv) = "sv") }
        } GROUP BY ?f ?links''' % (lo, hi))
        for x in rows:
            name = x.get('len', {}).get('value') or x.get('lmul', {}).get('value')
            films[qid(x['f'])] = {'links': int(x['links']['value']), 'year': int(x['year']['value']), 'en': name,
                                  'sv': x.get('lsv', {}).get('value')}
        print(f'  Wikidata films with {lo}-{hi} links: {len(rows)}', file=sys.stderr)
        time.sleep(2)
    return films


def wd_years(qids):
    """Every year a film has a publication date in: {Q: [years]}."""
    out = collections.defaultdict(set)
    for i in range(0, len(qids), 300):
        part = ' '.join('wd:' + q for q in qids[i:i + 300])
        for x in sparql('SELECT DISTINCT ?f (YEAR(?d) AS ?y) WHERE { VALUES ?f { %s } ?f wdt:P577 ?d }' % part):
            out[qid(x['f'])].add(int(x['y']['value']))
        time.sleep(1)
    return {q: sorted(v) for q, v in out.items()}


def wd_horror():
    rows = sparql('''SELECT DISTINCT ?f WHERE { ?f wdt:P31 wd:Q11424 ; wikibase:sitelinks ?links ; wdt:P136 ?g .
      ?g wdt:P279* wd:Q200092 . FILTER(?links >= %d) }''' % MIN_LINKS)
    return sorted(qid(x['f']) for x in rows)


def wd_commons():
    """Films with a trailer on Wikimedia Commons: [[Q, file name]]."""
    rows = sparql('''SELECT ?f ?v WHERE { ?f wdt:P31 wd:Q11424 ; p:P10 ?s . ?s ps:P10 ?v ; pq:P3831 wd:Q622550 . }''')
    return sorted([qid(x['f']), urllib.parse.unquote(x['v']['value'].rsplit('/', 1)[1]).replace('_', ' ')] for x in rows)


def commons_info(names):
    """What Commons has of each file: its type, length, size and the smaller copies it has made."""
    out = {}
    for i in range(0, len(names), 40):
        part = names[i:i + 40]
        raw = curl('https://commons.wikimedia.org/w/api.php', {
            'action': 'query', 'format': 'json', 'formatversion': '2', 'prop': 'videoinfo',
            'viprop': 'url|mime|size|derivatives', 'titles': '|'.join('File:' + n for n in part)})
        try:
            pages = json.loads(raw)['query']['pages']
        except Exception:
            sys.exit('build-deck.py: Commons did not answer')
        for p in pages:
            vi = (p.get('videoinfo') or [None])[0]
            if not vi:
                continue
            out[p['title'][5:]] = {
                'url': vi.get('url'), 'mime': vi.get('mime'), 'duration': vi.get('duration'), 'height': vi.get('height'),
                'derivatives': [{'url': d.get('src'), 'type': d.get('type'), 'height': d.get('height'),
                                 'key': d.get('transcodekey')} for d in vi.get('derivatives') or []]}
        time.sleep(1)
    return out


# ── The Internet Archive ───────────────────────────────────────────────────

def ia_catalogue():
    """Every turner_video_* item of the collection: identifier, title, year, subject, downloads."""
    items, cursor = [], None
    while True:
        params = {'q': 'collection:movie_trailers AND identifier:turner_video_*',
                  'fields': 'identifier,title,year,subject,downloads', 'count': '10000'}
        if cursor:
            params['cursor'] = cursor
        d = json.loads(curl('https://archive.org/services/search/v1/scrape', params))
        items += d['items']
        cursor = d.get('cursor')
        print(f'  Archive catalogue: {len(items)} of {d.get("total")}', file=sys.stderr)
        if not cursor:
            return items
        time.sleep(1)


def ia_files(cache, wanted):
    """The video files of each item, from the Archive's metadata API, into cache/meta/<identifier>.json."""
    def one(ident):
        p = cache.path(f'meta/{ident}.json')
        if os.path.exists(p):
            return
        for attempt in range(3):
            try:
                d = json.loads(curl(f'https://archive.org/metadata/{ident}', timeout=40))
                files = [{k: f.get(k) for k in ('name', 'format', 'size', 'length', 'width', 'height', 'source')}
                         for f in d.get('files', [])
                         if str(f.get('name', '')).lower().endswith(('.mp4', '.m4v', '.webm', '.ogv', '.mov'))]
                json.dump({'files': files}, open(p + '.tmp', 'w'))
                os.replace(p + '.tmp', p)
                return
            except Exception:
                time.sleep(2)
    todo = [i for i in wanted if not os.path.exists(cache.path(f'meta/{i}.json'))]
    if todo and not cache.fetch:
        print(f'  {len(todo)} file lists are not in the cache (run with --fetch): those items are left out', file=sys.stderr)
        return
    with cf.ThreadPoolExecutor(8) as pool:
        for n, _ in enumerate(pool.map(one, todo), 1):
            if n % 500 == 0:
                print(f'  Archive file lists: {n} of {len(todo)}', file=sys.stderr)


# ── Putting them together ──────────────────────────────────────────────────

def norm(title):
    s = unicodedata.normalize('NFKD', title or '').encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'[^a-z0-9 ]+', ' ', s.replace('&', ' and '))
    s = re.sub(r'^(the|a|an) ', '', s.strip())
    return re.sub(r'\s+', ' ', s).strip()


def subjects(item):
    s = item.get('subject') or []
    return [t.lower() for t in ([s] if isinstance(s, str) else s)]


def best_file(cache, ident):
    """The file of an Archive item to play, as (score, extension, seconds), or None. Every item has <n>.mp4;
    some also a smaller <n>.m4v, taken where the .mp4 is heavy."""
    p = cache.path(f'meta/{ident}.json')
    if not os.path.exists(p):
        return None
    num = ident[len('turner_video_'):]
    files = {f['name']: f for f in json.load(open(p))['files'] if not f['name'].startswith('history/')}
    picks = {}
    for ext in ('mp4', 'm4v'):
        f = files.get(f'{num}.{ext}')
        try:
            size, length, height = int(f['size']), float(f['length']), int(f.get('height') or 0)
        except Exception:
            continue
        if 20 <= length <= 300 and height >= 200:
            picks[ext] = (size * 8 / length / 1e6, length, height)
    if not picks:
        return None
    ext = 'mp4' if 'mp4' in picks else 'm4v'
    if ext == 'mp4' and 'm4v' in picks and picks['mp4'][0] > HEAVY and picks['m4v'][0] < picks['mp4'][0]:
        ext = 'm4v'
    rate, length, height = picks[ext]
    score = (1 if 45 <= length <= 210 else 0, min(height, 720), -rate)
    return score, ext, round(length)


def commons_pick(info):
    """The copy of a Commons file to play: the WebM that Commons has made of it at 480 lines, else at 360, 720
    or 240, else the file itself when it is WebM. Gives (path after .../commons/, seconds) or None."""
    if not info or not info.get('duration') or not 20 <= info['duration'] <= 300:
        return None
    made = {d['key']: d['url'] for d in info['derivatives']
            if d.get('url') and d.get('key') and d['key'].endswith('.vp9.webm') and '/transcoded/' in d['url']}
    url = next((made[k] for k in ('480p.vp9.webm', '360p.vp9.webm', '720p.vp9.webm', '240p.vp9.webm') if k in made), None)
    if not url and info.get('mime') == 'video/webm':
        url = info.get('url')
    if not url:
        return None
    m = re.match(r'https://upload\.wikimedia\.org/wikipedia/commons/(.+?)(?:\?.*)?$', url)
    # the path as it is spelt, not as an address writes it: url_of and the game write the address
    return (urllib.parse.unquote(m.group(1)), round(info['duration'])) if m else None


def build(cache):
    films = cache.json('wd_films.json', wd_films)
    for f in films.values():       # an older cache keeps the label for all languages apart
        f['en'] = f.get('en') or f.get('mul')
    catalogue = cache.json('ia_catalogue.json', ia_catalogue)
    horror = set(cache.json('wd_horror.json', wd_horror))
    commons = cache.json('wd_commons.json', wd_commons)

    by_title = collections.defaultdict(list)
    for item in catalogue:
        if item.get('year') and item.get('title') and not (set(subjects(item)) & NOT_TRAILERS):
            by_title[norm(item['title'])].append(item)

    # a film and the items with its title, within a year of its first
    near = {}
    for q, f in films.items():
        if not f.get('en'):
            continue
        c = [x for x in by_title.get(norm(f['en']), []) if abs(int(x['year']) - f['year']) <= 1]
        if c:
            near[q] = c
    # ... of which those whose year is one of the film's own years
    off = sorted(q for q, c in near.items() if any(int(x['year']) != films[q]['year'] for x in c))
    years = cache.json('wd_years.json', lambda: wd_years(off))
    same = collections.defaultdict(list)
    for q, f in films.items():
        if f.get('en'):
            same[norm(f['en'])].append(q)
    matched = {}
    for q, c in near.items():
        own = set(years.get(q, [])) | {films[q]['year']}
        c = [x for x in c if int(x['year']) in own]
        # two films of one title within the years: the items cannot be told apart
        twins = [p for p in same[norm(films[q]['en'])] if p != q and abs(films[p]['year'] - films[q]['year']) <= 1]
        if c and not twins:
            c.sort(key=lambda x: (0 if 'trailer' in subjects(x) else 1, -int(x.get('downloads') or 0)))
            matched[q] = c[:4]
    wanted = list(dict.fromkeys(x['identifier'] for k in range(4) for c in matched.values() if len(c) > k for x in [c[k]]))
    ia_files(cache, wanted)

    names = sorted({n for q, n in commons if q in films})
    info = cache.json('commons_info.json', lambda: commons_info(names))

    rows = []
    sources = collections.Counter()
    for q, f in films.items():
        title = f['en']
        if not title:
            continue
        where = None
        for cq, name in commons:
            if cq == q:
                pick = commons_pick(info.get(name))
                if pick:
                    where = ('c' + pick[0], pick[1], False)
                    break
        if not where and q in matched:
            best = None
            for x in matched[q]:
                b = best_file(cache, x['identifier'])
                if b and (best is None or b[0] > best[0][0]):
                    best = (b, x)
            if best:
                (score, ext, seconds), x = best
                num = x['identifier'][len('turner_video_'):]
                where = ('i' + num + ('' if ext == 'mp4' else '.' + ext), seconds, 'horror' in subjects(x))
        if not where:
            continue
        sources[where[0][0]] += 1
        sv = f.get('sv') or ''
        rows.append([f['year'], title, '' if norm(sv) == norm(title) else sv, where[0], where[1],
                     1 if (q in horror or where[2]) else 0, f['links']])
    rows.sort(key=lambda r: (r[0], r[1]))
    print(f'  films in the deck: {len(rows)} ({sources["c"]} on Commons, {sources["i"]} at the Archive); '
          f'best known: {sum(1 for r in rows if r[6] >= KNOWN)}; horror: {sum(r[5] for r in rows)}', file=sys.stderr)
    return rows


def url_of(where):
    if where[0] == 'c':
        return 'https://upload.wikimedia.org/wikipedia/commons/' + urllib.parse.quote(where[1:])
    m = re.match(r'i(\d+)(?:\.(\w+))?$', where)
    return f'https://archive.org/download/turner_video_{m.group(1)}/{m.group(1)}.{m.group(2) or "mp4"}'


def probe(rows, n):
    """Asks ffprobe about n of the files: the codecs a browser must know, and the length. The Archive's are
    asked four at a time; Commons answers "too many requests" to that, so its files are asked one at a time,
    with a pause, and once more after a longer one."""
    sample = random.Random(1).sample(rows, min(n, len(rows)))

    def one(r):
        out = subprocess.run(['ffprobe', '-v', 'error', '-user_agent', UA, '-show_entries', 'stream=codec_type,codec_name:format=duration',
                              '-of', 'json', url_of(r[3])], capture_output=True, text=True, timeout=120).stdout
        try:
            d = json.loads(out)
            codecs = {s['codec_type']: s['codec_name'] for s in d['streams']}
            return r, codecs, float(d['format']['duration'])
        except Exception:
            return r, None, 0

    def slowly(r):
        for pause in (1.5, 20, 60):
            got = one(r)
            time.sleep(pause)
            if got[1]:
                break
        return got

    bad = 0
    with cf.ThreadPoolExecutor(4) as pool:
        results = list(pool.map(one, [r for r in sample if r[3][0] == 'i']))
    results += [slowly(r) for r in sample if r[3][0] == 'c']
    for r, codecs, dur in results:
        ok = codecs and codecs.get('video') in ('h264', 'vp9', 'vp8', 'av1') and codecs.get('audio') in ('aac', 'opus', 'vorbis', 'mp3', None)
        if not ok or abs(dur - r[4]) > 3:
            bad += 1
            print(f'  NOT PLAYABLE? {r[1]} ({r[0]}) {r[3]}: {codecs} {dur:.0f} s (listed {r[4]})', file=sys.stderr)
    print(f'  probed {len(sample)}: {len(sample) - bad} as expected', file=sys.stderr)


JS = r'''/* ==========================================================================
   PREMIÄR - THE FILMS (premiar-deck.js)

   Made by premiar/scripts/build-deck.py: do not edit by hand.

   The films the game draws from: %(n)d well-known films, each with the year
   of its first showing and where a trailer of it can be played from. The
   films, years and titles are Wikidata's (CC0). The trailers are not here:
   a row says where one is kept, at the Internet Archive (its collection of
   film trailers) or on Wikimedia Commons, and the game plays it from there.

   A row: year, title, the Swedish title ('' where it is the same), where
   the trailer is, its length in seconds, 1 for a horror film, and in how
   many languages Wikipedia has an article on the film.

     PM_DECK.all()                      every film, as {id, y, t, sv, d, h, k}
     PM_DECK.pool(settings)             those the settings allow
     PM_DECK.count(settings)            how many those are
     PM_DECK.draw(settings, recent, rand, n)   n of them for a game
     PM_DECK.url(card)                  where its trailer is played from
     PM_DECK.page(card)                 the page there that it is on
   ========================================================================== */

const PM_DECK = (() => {
  'use strict';

  const KNOWN = %(known)d;     // "the best known": an article in this many Wikipedias at least
  const ARCHIVE = 'https://archive.org/download/turner_video_';
  const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/';

  const FILMS = [
%(rows)s
  ];

  let cards = null;

  function all() {
    if (!cards) cards = FILMS.map((r) => ({ id: r[3], y: r[0], t: r[1], sv: r[2], d: r[4], h: r[5] === 1, k: r[6] }));
    return cards;
  }

  // The address of a film's trailer. An id starts with i (the Archive:
  // the item's number, and the file's ending where it is not .mp4) or
  // with c (Commons: the file's path).
  function url(card) {
    const id = String(card.id);
    if (id[0] === 'c') return COMMONS + id.slice(1).split('/').map(encodeURIComponent).join('/');
    const m = /^i(\d+)(?:\.(\w+))?$/.exec(id);
    return m ? ARCHIVE + m[1] + '/' + m[1] + '.' + (m[2] || 'mp4') : '';
  }

  // The page of the trailer at the Archive or on Commons, for whoever
  // wants to see all of it.
  function page(card) {
    const id = String(card.id);
    if (id[0] === 'c') {
      const at = id.slice(1).split('/');
      return 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(at[at[0] === 'transcoded' ? 3 : 2]);
    }
    const m = /^i(\d+)/.exec(id);
    return m ? 'https://archive.org/details/turner_video_' + m[1] : '';
  }

  function pool(settings) {
    const s = settings || {};
    return all().filter((c) => (s.pool === 'all' || c.k >= KNOWN) && (!s.from || c.y >= s.from) && (!s.to || c.y <= s.to)
      && (s.horror !== false || !c.h));
  }

  function count(settings) {
    return pool(settings).length;
  }

  // n films for a game: those not shown lately where there are enough of
  // them, and from the decades with few films more often than their share
  // (by the square root of it), so that a game is not all recent films.
  // rand: a function giving numbers in [0, 1).
  function draw(settings, recent, rand, n) {
    let from = pool(settings);
    const seen = recent || new Set();
    const fresh = from.filter((c) => !seen.has(c.id));
    if (fresh.length >= Math.min(n, 80)) from = fresh;
    const per = new Map();
    for (const c of from) {
      const dec = Math.floor(c.y / 10);
      per.set(dec, (per.get(dec) || 0) + 1);
    }
    return from
      .map((c) => [-Math.log(1 - rand()) * Math.sqrt(per.get(Math.floor(c.y / 10))), c])
      .sort((a, b) => a[0] - b[0])
      .slice(0, n)
      .map((x) => x[1]);
  }

  return { KNOWN, all, pool, count, draw, url, page };
})();

if (typeof module !== 'undefined') module.exports = PM_DECK;
'''


def write(rows):
    lines = ['    ' + json.dumps(r, ensure_ascii=False, separators=(',', ':')) + ',' for r in rows]
    text = JS % {'n': len(rows), 'known': KNOWN, 'rows': '\n'.join(lines)}
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(text)
    print(f'  wrote {os.path.relpath(OUT)}: {len(text.encode("utf-8")):,} bytes', file=sys.stderr)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--cache', required=True, help='the folder that keeps what has been fetched')
    ap.add_argument('--fetch', action='store_true', help='fetch what the cache does not have')
    ap.add_argument('--probe', type=int, default=0, metavar='N', help='ask ffprobe about N of the chosen files')
    ap.add_argument('--dry', action='store_true', help='do not write the deck')
    args = ap.parse_args()
    rows = build(Cache(args.cache, args.fetch))
    if args.probe:
        probe(rows, args.probe)
    if not args.dry:
        write(rows)


if __name__ == '__main__':
    main()
