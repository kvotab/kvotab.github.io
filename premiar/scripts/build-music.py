#!/usr/bin/env python3
"""Makes premiar/js/premiar-music.js: the songs Premiär draws from when it
shows music videos.

    python3 premiar/scripts/build-music.py --cache <folder> [--fetch]
        [--chrome PORT --serve PORT --host NAME]

A song in the list is a well-known song with a music video on YouTube that
YouTube lets other pages show in its player. Nothing of a video is fetched
or kept here: the list holds each video's id, and the game plays it in
YouTube's own player.

Where it all comes from:

  * The songs, their years, titles, performers and video ids: Wikidata
    (CC0), its query service. A song counts as well known when it has an
    article in at least MIN_LINKS language editions of Wikipedia; its year
    is the earliest "publication date" Wikidata has for it.
  * Whether a video is there, and what it is called: YouTube's oEmbed
    address, which answers for a public video that may be embedded. A video
    is taken when its title names the song and one of its performers, says
    no year (a year in the player's title would give the answer away, or
    mislead) and is not a live, lyric or sound-only version.
  * Who is in the video: Wikidata lists everybody who has recorded a song,
    and a card names those the video names. A video of somebody who was not
    born, or not formed, by the song's year is of a later recording, which
    the year on the card would not fit: it is left out (Wikidata again, for
    each performer's year of birth or forming). A later recording by
    somebody who was already there cannot be told so: the few that have been
    found are listed in LATER, by hand.
  * Whether the video plays in a page other than YouTube's, and how long it
    is: asked of YouTube's player itself, in a Chrome that this script
    drives (--chrome: its remote-debugging port). Many music videos refuse
    a page at a bare address such as 127.0.0.1, so the page that asks is
    served here (--serve) and opened under a host name (--host) that the
    Chrome has been told is this machine:

      chrome --headless=new --remote-debugging-port=9374 --mute-audio \\
        --host-resolver-rules="MAP example.com 127.0.0.1" --user-data-dir=<folder>

    A video is cued, not played.

Everything fetched is kept in the cache folder, and what is there is not
fetched again: without --fetch nothing is fetched at all, and the list is
made from the cache as it is. The requests carry a plain User-Agent with no
name or address in it, a few at a time.
"""
import argparse
import asyncio
import collections
import concurrent.futures as cf
import http.server
import json
import os
import re
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'js', 'premiar-music.js')
UA = 'deck-build/1.0 (curl)'
MIN_LINKS = 8        # a song in the list has this many Wikipedias at least
KNOWN = 15           # "the best known": this many
SHORTEST, LONGEST = 100, 900     # seconds: a video outside these is no ordinary music video
STEP = 250           # songs asked about at a time
OLDEST = 1950        # the list starts here: what YouTube has for an older song is seldom a film of its time
EARLIEST = 3         # nobody is in a music video before this age
GRACE = 2            # years: the year Wikidata has for a group's forming is now and then that of its first record

# Videos left out by hand. Each is a later recording of a song by somebody who was already there in
# the song's year, so that no rule here can tell: the year on the card would be the first recording's.
LATER = {
    'NGrLb6W5YOM': "All by Myself: Céline Dion's of 1996; the year is Eric Carmen's",
    'Gd58QfrJ_Q0': "The Prayer: Anthony Callea's of 2004",
    '0iAzMRKFX3c': "Wind Beneath My Wings: Bette Midler's of 1988",
    'YicJPLT1dWU': "La Bamba: Los Lobos' of 1987",
    'iLBBRuVDOo4': "Astronomia: Vicetone's remix of 2014; the year is Tony Igy's",
    '25rL-ooWICU': "I Swear: All-4-One's of 1994; the year is John Michael Montgomery's",
}

# What a song is at Wikidata: a single, a song, a musical work, a track, a music video, a recording.
SONGS = {'Q134556', 'Q7366', 'Q105543609', 'Q55850593', 'Q7302866', 'Q193977', 'Q3302947'}
# A video id given one of these roles is no music video: trailers, sound-only and lyric videos, a countdown, a remix.
NOT_THE_VIDEO = {'Q622550', 'Q65972034', 'Q110996780', 'Q98406740', 'Q7302866', 'Q20871935', 'Q3302947',
                 'Q775594', 'Q214272'}
THE_VIDEO = {'Q55960075', 'Q193977'}      # "official music video", "music video"
OTHER_VERSION = re.compile(
    r'\b(live|lyrics?|letra|audio|cover|karaoke|instrumental|remix|reaction|teaser|trailer|medley|acoustic|'
    r'making of|behind the scenes|interview|full album|visuali[sz]er|slowed|nightcore|8d|rehearsal|'
    r'eurovision|melodifestivalen|sanremo|top of the pops|festival|concert|tour|unplugged|session|sessions|'
    r'paroles|testo|songtext|legendado|traducao|subtitulado|subtitulada|sub espanol|lirik)\b')
YEAR = re.compile(r'(?<!\d)(1[89]\d\d|20\d\d)(?!\d)')


def curl(url, data=None, timeout=120, accept=None, status=False):
    cmd = ['curl', '-sS', '-m', str(timeout), '-A', UA]
    if accept:
        cmd += ['-H', 'Accept: ' + accept]
    for k, v in (data or {}).items():
        cmd += ['--data-urlencode', f'{k}={v}']
    if data:
        cmd += ['-G']
    if status:
        cmd += ['-w', '\n%{http_code}']
    return subprocess.run(cmd + [url], capture_output=True, text=True).stdout


def sparql(query):
    for wait in (0, 10, 30, 60, 120):
        time.sleep(wait)
        out = curl('https://query.wikidata.org/sparql', {'query': query}, timeout=300,
                   accept='application/sparql-results+json')
        try:
            rows = json.loads(out)['results']['bindings']
        except Exception:
            continue
        time.sleep(0.5)
        return rows
    sys.exit('build-music.py: Wikidata did not answer: ' + query[:120])


def qid(binding):
    return binding['value'].rsplit('/', 1)[-1]


class Cache:
    def __init__(self, folder, fetch):
        self.folder = folder
        self.fetch = fetch
        os.makedirs(folder, exist_ok=True)

    def path(self, name):
        return os.path.join(self.folder, name)

    def load(self, name, default=None):
        p = self.path(name)
        if os.path.exists(p):
            return json.load(open(p, encoding='utf-8'))
        return default

    def save(self, name, value):
        p = self.path(name)
        json.dump(value, open(p + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False)
        os.replace(p + '.tmp', p)

    def json(self, name, make):
        value = self.load(name)
        if value is not None:
            return value
        if not self.fetch:
            sys.exit(f'build-music.py: {name} is not in the cache; run with --fetch')
        value = make()
        self.save(name, value)
        return value


# ── Wikidata ───────────────────────────────────────────────────────────────

def wd_songs():
    """Every song with a video id, a performer and a date: its years, links, ids, performers, kinds."""
    base = sparql('''SELECT ?s (MIN(YEAR(?d)) AS ?y) (SAMPLE(?l0) AS ?l) WHERE {
      ?s wdt:P1651 ?yt0; wdt:P175 ?p0; wdt:P577 ?d; wikibase:sitelinks ?l0 . FILTER(?l0 >= %d) } GROUP BY ?s''' % MIN_LINKS)
    songs = {qid(b['s']): {'y': int(b['y']['value']), 'l': int(b['l']['value']), 'yt': [], 'by': [], 'kinds': [],
                           't': None} for b in base}
    ids = sorted(songs)
    names = {}

    def label(b, key, old):
        # the English name, else the one given for every language
        v = b.get(key)
        if not v:
            return old
        return v['value'] if v.get('xml:lang') == 'en' or not old else old

    for i in range(0, len(ids), STEP):
        vals = ' '.join('wd:' + q for q in ids[i:i + STEP])
        for b in sparql('SELECT ?s ?yt ?rank ?role WHERE { VALUES ?s { %s } ?s p:P1651 ?st . ?st ps:P1651 ?yt; '
                        'wikibase:rank ?rank . OPTIONAL { ?st pq:P3831 ?role } }' % vals):
            e = [b['yt']['value'], b['rank']['value'].rsplit('#', 1)[1], qid(b['role']) if 'role' in b else '']
            if e not in songs[qid(b['s'])]['yt']:
                songs[qid(b['s'])]['yt'].append(e)
        for b in sparql('SELECT ?s ?t WHERE { VALUES ?s { %s } ?s rdfs:label ?t . FILTER(LANG(?t) IN ("en", "mul")) }' % vals):
            s = songs[qid(b['s'])]
            s['t'] = label(b, 't', s['t'])
        for b in sparql('SELECT ?s ?p ?n ?a WHERE { VALUES ?s { %s } ?s p:P175 ?st . ?st ps:P175 ?p . '
                        'OPTIONAL { ?st pq:P1545 ?n } OPTIONAL { ?p rdfs:label ?a . FILTER(LANG(?a) IN ("en", "mul")) } }' % vals):
            s = songs[qid(b['s'])]
            p = qid(b['p'])
            names[p] = label(b, 'a', names.get(p))
            if p not in [x[0] for x in s['by']]:
                s['by'].append([p, b['n']['value'] if 'n' in b else ''])
        for b in sparql('SELECT ?s ?k WHERE { VALUES ?s { %s } ?s wdt:P31 ?k }' % vals):
            s = songs[qid(b['s'])]
            if qid(b['k']) not in s['kinds']:
                s['kinds'].append(qid(b['k']))
        print(f'  Wikidata: {min(i + STEP, len(ids))} of {len(ids)} songs', file=sys.stderr)
    for s in songs.values():
        s['by'] = [[names.get(p), n] for p, n in s['by']]
    return songs


def wd_performers(ids):
    """For each song, the year each of its performers was born and the year it was formed, by name:
    a person has the first, a group the second. None where Wikidata does not say."""
    out = {}
    for i in range(0, len(ids), STEP):
        vals = ' '.join('wd:' + q for q in ids[i:i + STEP])
        seen = {}
        for b in sparql('SELECT ?s ?p ?a ?born ?formed WHERE { VALUES ?s { %s } ?s p:P175 ?st . ?st ps:P175 ?p . '
                        'OPTIONAL { ?p rdfs:label ?a . FILTER(LANG(?a) IN ("en", "mul")) } '
                        'OPTIONAL { ?p wdt:P569 ?bd . BIND(YEAR(?bd) AS ?born) } '
                        'OPTIONAL { ?p wdt:P571 ?fd . BIND(YEAR(?fd) AS ?formed) } }' % vals):
            e = seen.setdefault((qid(b['s']), qid(b['p'])), {'a': None, 'born': [], 'formed': []})
            if 'a' in b and (b['a'].get('xml:lang') == 'en' or not e['a']):
                e['a'] = b['a']['value']
            for key in ('born', 'formed'):
                if key in b:
                    e[key].append(int(b[key]['value']))
        for (q, p), e in seen.items():
            if e['a']:
                out.setdefault(q, {})[e['a']] = [min(e['born'], default=None), min(e['formed'], default=None)]
        print(f'  Wikidata, the performers: {min(i + STEP, len(ids))} of {len(ids)} songs', file=sys.stderr)
    return out


# ── YouTube ────────────────────────────────────────────────────────────────

def oembed_one(vid):
    """What YouTube says of a video to a page that would embed it: its title and channel, or the refusal."""
    url = 'https://www.youtube.com/oembed?format=json&url=' + urllib.parse.quote('https://www.youtube.com/watch?v=' + vid, safe='')
    for wait in (0, 5, 30):
        time.sleep(wait)
        out = curl(url, timeout=30, status=True)
        body, _, code = out.rpartition('\n')
        if code == '200':
            try:
                d = json.loads(body)
                return {'s': 200, 't': d.get('title') or '', 'a': d.get('author_name') or ''}
            except Exception:
                continue
        if code in ('400', '401', '403', '404'):
            return {'s': int(code)}
    return None


def oembed(cache, ids):
    got = cache.load('oembed.json', {})
    want = [v for v in ids if v not in got]
    if want and not cache.fetch:
        print(f'  {len(want)} videos have not been asked about (--fetch): left out', file=sys.stderr)
        return got
    done = 0
    with cf.ThreadPoolExecutor(3) as pool:
        for vid, r in zip(want, pool.map(oembed_one, want)):
            if r:
                got[vid] = r
            done += 1
            if done % 200 == 0 or done == len(want):
                cache.save('oembed.json', got)
                print(f'  YouTube: {done} of {len(want)} videos asked about', file=sys.stderr)
    return got


PAGE = b'''<!doctype html><meta charset="utf-8"><title>embed check</title>
<div id="box"></div>
<script>
const players = [];
let apiReady = false;
function onYouTubeIframeAPIReady() { apiReady = true; }
function player(i) {
  return new Promise((done) => {
    const div = document.createElement('div');
    div.id = 'p' + i;
    document.getElementById('box').appendChild(div);
    const p = new YT.Player(div.id, { width: 320, height: 200, host: 'https://www.youtube-nocookie.com',
      playerVars: { playsinline: 1 },
      events: { onReady: () => done(p), onError: (e) => p.told && p.told('error', e.data),
        onStateChange: (e) => p.told && p.told('state', e.data) } });
    players[i] = p;
  });
}
async function start(n) {
  while (!apiReady) await new Promise((r) => setTimeout(r, 100));
  await Promise.all(Array.from({ length: n }, (x, i) => player(i)));
  return n;
}
// Cue a video: YouTube's player says at once whether it may play here.
function check(i, id) {
  return new Promise((done) => {
    const p = players[i];
    let over = false;
    const fin = (r) => { if (!over) { over = true; clearTimeout(timer); p.told = null; done(r); } };
    const timer = setTimeout(() => fin({ e: 'time' }), 15000);
    p.told = (kind, data) => {
      if (kind === 'error') fin({ e: data });
      else if (data === 5) fin({ ok: 1, d: Math.round(p.getDuration() || 0) });
    };
    p.cueVideoById(id);
  });
}
</script>
<script src="https://www.youtube.com/iframe_api"></script>
'''


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(PAGE)))
        self.end_headers()
        self.wfile.write(PAGE)

    def log_message(self, *a):
        pass


async def embed_run(cache, got, want, chrome, serve, host, known_good):
    import urllib.request
    import websockets
    SLOTS = 4
    info = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{chrome}/json/version').read())
    n = 0

    async def call(ws, method, params=None):
        nonlocal n
        n += 1
        mine = n
        await ws.send(json.dumps({'id': mine, 'method': method, 'params': params or {}}))
        while True:
            r = json.loads(await asyncio.wait_for(ws.recv(), 90))
            if r.get('id') == mine:
                return r.get('result', {})

    b = await websockets.connect(info['webSocketDebuggerUrl'], max_size=2 ** 26)
    t = await call(b, 'Target.createTarget', {'url': f'http://{host}:{serve}/', 'newWindow': True})
    ws = await websockets.connect(f"ws://127.0.0.1:{chrome}/devtools/page/{t['targetId']}", max_size=2 ** 26)

    async def ev(js):
        r = await call(ws, 'Runtime.evaluate', {'expression': js, 'returnByValue': True, 'awaitPromise': True})
        return r.get('result', {}).get('value')

    try:
        for attempt in range(50):
            if await ev('typeof start === "function"'):
                break
            await asyncio.sleep(0.2)
        if await ev(f'start({SLOTS})') != SLOTS:
            sys.exit('build-music.py: YouTube\'s player did not start in the Chrome')
        done = 0
        for i in range(0, len(want), SLOTS):
            part = want[i:i + SLOTS]
            if i % (SLOTS * 25) == 0 and known_good:
                # a video known to play: when it does not, the answers are not about the videos
                c = json.loads(await ev(f'check(0, {json.dumps(known_good)}).then(JSON.stringify)'))
                if not c.get('ok'):
                    sys.exit(f'build-music.py: a video that played before does not now ({c}): stopped')
            js = 'Promise.all([' + ','.join(f'check({k}, {json.dumps(v)})' for k, v in enumerate(part)) + ']).then(JSON.stringify)'
            for vid, r in zip(part, json.loads(await ev(js))):
                if r.get('e') != 'time':
                    got[vid] = r
            done += len(part)
            if done % 200 < SLOTS or done >= len(want):
                cache.save('embed.json', got)
                print(f'  YouTube\'s player: {done} of {len(want)} videos cued', file=sys.stderr)
            await asyncio.sleep(0.15)
    finally:
        cache.save('embed.json', got)
        await call(b, 'Target.closeTarget', {'targetId': t['targetId']})


def embed(cache, ids, args):
    got = cache.load('embed.json', {})
    want = [v for v in ids if v not in got]
    if not want:
        return got
    if not (cache.fetch and args.chrome):
        print(f'  {len(want)} videos have not been cued in YouTube\'s player (--fetch --chrome): left out', file=sys.stderr)
        return got
    server = http.server.ThreadingHTTPServer(('127.0.0.1', args.serve), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    known_good = next((v for v, r in got.items() if r.get('ok')), None)
    try:
        asyncio.run(embed_run(cache, got, want, args.chrome, args.serve, args.host, known_good))
    finally:
        server.shutdown()
    return got


# ── The list ───────────────────────────────────────────────────────────────

def norm(text):
    s = unicodedata.normalize('NFKD', text or '').encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'[^a-z0-9 ]+', ' ', s.replace('&', ' and ').replace("'", ''))
    return re.sub(r'\s+', ' ', s).strip()


def inside(needle, hay):
    """Whether a name is said in a text: as words, or run together as channels write theirs."""
    if not needle:
        return False
    if re.search(r'(^| )' + re.escape(needle) + r'( |$)', hay):
        return True
    return len(needle) >= 5 and needle.replace(' ', '') in hay.replace(' ', '')


def named(song, o):
    """The song's performers that the video names, in its title or as its channel, in that order."""
    nt = norm(o['t'] + ' ' + o['a'])
    at = {}
    for a, n in song['by']:
        if a and (inside(norm(a), norm(o['t'])) or inside(norm(a), norm(o['a']))):
            na = norm(a)
            at.setdefault(a, nt.find(na) if na in nt else nt.replace(' ', '').find(na.replace(' ', '')))
    return sorted(at, key=lambda a: at[a])


def started(when):
    """The first year somebody can be in a video of: a person's EARLIEST years after their birth,
    a group's GRACE years before the year given for its forming. None where neither is known."""
    born, formed = when or (None, None)
    years = ([born + EARLIEST] if born is not None else []) + ([formed - GRACE] if formed is not None else [])
    return min(years, default=None)


def refusal(song, o, performers=None):
    """Why a video is not taken for a song, or None. performers: the song's, as wd_performers gives them."""
    if not o or o.get('s') != 200:
        return 'not there, or not to be embedded'
    title, author = o['t'], o['a']
    if author.endswith(' - Topic'):
        return 'sound only'
    nt, na = norm(title), norm(author)
    if YEAR.search(title):
        return 'a year in its title'
    ns = norm(song['t'])
    if not ns or not inside(ns, nt):
        return 'the title does not name the song'
    rest = nt.replace(ns, ' ')
    if OTHER_VERSION.search(rest) and not OTHER_VERSION.search(ns):
        return 'another version'
    who = named(song, o)
    if not who:
        return 'no performer named'
    # The year is the song's. A video of somebody who was not there yet that year is of a later
    # recording, and the year on the card would not be the one the video is from.
    first = [started((performers or {}).get(a)) for a in who]
    if any(y is not None and y > song['y'] for y in first):
        return 'performed by somebody who came later'
    return None


def by_line(song, o):
    """The performers the video names, in its order: Wikidata lists all who have recorded a song."""
    names = named(song, o)[:3]
    if len(names) == 1:
        return names[0]
    return ', '.join(names[:-1]) + ' & ' + names[-1]


def candidates(song):
    c = [e for e in song['yt'] if e[1] != 'DeprecatedRank' and e[2] not in NOT_THE_VIDEO]
    c.sort(key=lambda e: (e[1] != 'PreferredRank', e[2] not in THE_VIDEO))
    return [e[0] for e in c]


def build(cache, args):
    songs = cache.json('wd_songs.json', wd_songs)
    why = collections.Counter()
    eligible = {}
    for q, s in songs.items():
        if not s['t']:
            why['no title'] += 1
        elif not (set(s['kinds']) & SONGS):
            why['not a song'] += 1
        elif not any(a for a, n in s['by']):
            why['no performer with a name'] += 1
        elif s['y'] < OLDEST:
            why[f'older than {OLDEST}'] += 1
        elif not candidates(s):
            why['no video that is a music video'] += 1
        else:
            eligible[q] = s
    performers = cache.json('wd_performers.json', lambda: wd_performers(sorted(songs)))
    ids = sorted({v for s in eligible.values() for v in candidates(s)})
    told = oembed(cache, ids)
    fine = sorted({v for q, s in eligible.items() for v in candidates(s)
                   if v in told and not refusal(s, told[v], performers.get(q))})
    plays = embed(cache, fine, args)
    rows = {}
    for q, s in eligible.items():
        pick = None
        reasons = []
        for v in candidates(s):
            r = refusal(s, told.get(v), performers.get(q)) if v in told else 'not asked about'
            if not r and v in LATER:
                r = 'a later recording (left out by hand)'
            if not r:
                p = plays.get(v)
                if p is None:
                    r = 'not cued'
                elif not p.get('ok'):
                    r = 'does not play in another page'
                elif not (SHORTEST <= p.get('d', 0) <= LONGEST):
                    r = 'too short or too long'
            if not r:
                pick = v
                break
            reasons.append(r)
        if not pick:
            why[reasons[0]] += 1
            continue
        row = [s['y'], s['t'], by_line(s, told[pick]), pick, plays[pick]['d'], s['l']]
        if pick not in rows or rows[pick][5] < row[5]:
            rows[pick] = row
    out = sorted(rows.values(), key=lambda r: (r[0], r[1].lower(), r[3]))
    print(f'  {len(songs)} songs at Wikidata, {len(out)} in the list ({sum(r[5] >= KNOWN for r in out)} best known)', file=sys.stderr)
    for k, v in why.most_common():
        print(f'    left out, {k}: {v}', file=sys.stderr)
    dec = collections.Counter(r[0] // 10 * 10 for r in out)
    print('    by decade: ' + ', '.join(f'{d}s {n}' for d, n in sorted(dec.items())), file=sys.stderr)
    return out


JS = r'''/* ==========================================================================
   PREMIÄR - THE SONGS (premiar-music.js)

   Made by premiar/scripts/build-music.py: do not edit by hand.

   The songs the game draws from when it shows music videos: %(n)d well-known
   songs, each with the year it came out and the id of its music video on
   YouTube. The songs, years, titles and performers are Wikidata's (CC0).
   The videos are not here: the game plays each in YouTube's own player.

   A row: year, title, who performs it, the video's id on YouTube, its
   length in seconds, and in how many languages Wikipedia has an article on
   the song.

     PM_MUSIC.all()                      every song, as {id, y, t, by, v, d, k}
     PM_MUSIC.pool(settings)             those the settings allow
     PM_MUSIC.count(settings)            how many those are
     PM_MUSIC.draw(settings, recent, rand, n)   n of them for a game
     PM_MUSIC.page(card)                 the page its video is on
   ========================================================================== */

const PM_MUSIC = (() => {
  'use strict';

  const KNOWN = %(known)d;     // "the best known": an article in this many Wikipedias at least

  const SONGS = [
%(rows)s
  ];

  let cards = null;

  // A song's id starts with y: its video's id on YouTube follows.
  function all() {
    if (!cards) cards = SONGS.map((r) => ({ id: 'y' + r[3], y: r[0], t: r[1], by: r[2], v: r[3], d: r[4], k: r[5] }));
    return cards;
  }

  // The page of the video on YouTube, for whoever wants to see all of it.
  function page(card) {
    return 'https://www.youtube.com/watch?v=' + card.v;
  }

  function pool(settings) {
    const s = settings || {};
    return all().filter((c) => (s.pool === 'all' || c.k >= KNOWN) && (!s.from || c.y >= s.from) && (!s.to || c.y <= s.to));
  }

  function count(settings) {
    return pool(settings).length;
  }

  // n songs for a game: those not shown lately where there are enough of
  // them, and from the decades with few songs more often than their share
  // (by the square root of it), so that a game is not all recent songs.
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

  return { KNOWN, all, pool, count, draw, page };
})();

if (typeof module !== 'undefined') module.exports = PM_MUSIC;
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
    ap.add_argument('--chrome', type=int, default=0, metavar='PORT', help='the remote-debugging port of the Chrome that cues the videos')
    ap.add_argument('--serve', type=int, default=8874, metavar='PORT', help='the port the asking page is served on')
    ap.add_argument('--host', default='example.com', metavar='NAME', help='the host name the Chrome opens that page under')
    ap.add_argument('--dry', action='store_true', help='do not write the list')
    args = ap.parse_args()
    rows = build(Cache(args.cache, args.fetch), args)
    if not args.dry:
        write(rows)


if __name__ == '__main__':
    main()
