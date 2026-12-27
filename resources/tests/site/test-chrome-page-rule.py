"""The pages keep their security rule, and Chrome fetches their scripts together.

HTML that gets into a page, as from a file somebody opens, may hold a <base
href>, which would lead every relative address of the page to another site. The
pages' rule, a Content-Security-Policy, stops that, and <object>. GitHub Pages
sends no headers of ours, so the rule has to stand in the page; but after a
<meta> tag with such a rule Chrome does not look further down the page while it
waits for a script: it asks for each one only when the one before it has come and
has run. So the first script of these pages puts the tag in. Chrome does not see
the tag when it looks ahead, and the rule holds from there on.

  written     each page of PAGES has that script, before anything is fetched; and
              no other page in the site's top folder has such a rule
  <page>      each of them in Chrome: no script after the head is answered until
              all of them have been asked for (those in the head are let through:
              until they have come Chrome may ask for only two of the others, with
              or without the rule); then a <base> and an <object> are put into the
              page, as a file might bring them, and neither has any effect

Needs the server and Chrome, on the ports SITE_HTTP_PORT and SITE_CDP_PORT:

    python3 resources/tests/site/test-chrome-page-rule.py
    python3 resources/tests/site/test-chrome-page-rule.py written rb    # only these
"""
import asyncio, json, os, re, subprocess, sys, time
from urllib.parse import urljoin

from landing_driver import SITE, Tab, run

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
PAGES = '''FARF31 SimpleFunctions blockmodellen bokstaver canister_inventory cyklar distributions dose_coefficients ensdf erosion_corrosion facsimile flashcards
           gitarr gronsaker karaoke kompartment piano premiar pylab rb rtm smui sudoku svensk_text tangent vectorize winnetkakort zoterify'''.split()
LINE = re.compile(re.escape("<script>document.currentScript.replaceWith(Object.assign(document.createElement('meta'), { httpEquiv: 'Content-Security-Policy', content: ")
                  + '"[^"]+"' + re.escape(' }));</script>'))      # (what the rule says is not looked at here: the page's own part tries it)

# What a file might bring, put into the head and into the body; and what became of it.
HOSTILE = """(async () => {
  const told = new Set(), was = document.baseURI;
  addEventListener('securitypolicyviolation', e => told.add(e.effectiveDirective));
  const put = (where, html) => { const e = document.createElement('div'); e.innerHTML = html; where.append(...e.childNodes); };
  put(document.head, '<base href="https://example.org/elsewhere/">');
  put(document.body, `<base href="https://example.org/elsewhere/"><object id="hostile" type="image/svg+xml" data="${location.origin}/resources/images/kvot-logotype.svg"></object>`);
  for (let n = 0; n < 200 && told.size < 2; n++) await new Promise(r => setTimeout(r, 25));
  const object = document.getElementById('hostile'), link = Object.assign(document.createElement('a'), { href: './index.html' }).href;
  return JSON.stringify({ base: document.baseURI === was, link, shown: !!object.contentDocument, told: [...told].sort() });
})()"""


def source(name):
    with open(os.path.join(ROOT, name), encoding='utf-8') as f:
        return re.sub(r'<!--.*?-->', '', f.read(), flags=re.S)


def waited_for(html):
    """The addresses of the scripts that the reading of the page waits for."""
    return [src for attrs, src in re.findall(r'<script\b([^>]*\bsrc="([^"]+)"[^>]*)>', html) if not re.search(r'\b(async|defer)\b|type="module"', attrs)]


async def written(t, chrome):
    for page in PAGES:
        html = source(f'{page}.html')
        line = LINE.search(html)
        t.check(f'{page}: a script puts the rule in, once', (bool(line), html.lower().count('content-security-policy')), (True, 1))
        t.check(f'{page}: and does it before anything is fetched', re.search(r'<script|<link|<style|<img', html).start(), line and line.start())
    known = subprocess.run(['git', 'ls-files', '*.html'], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split('\n')      # (a page kept out of the repository is not on the site)
    others = [name for name in known if name and '/' not in name and name[:-5] not in PAGES]
    t.check('no other page has such a rule: one that has belongs in PAGES', (bool(others), [name for name in others if 'content-security-policy' in source(name).lower()]), (True, []))


class Held(Tab):
    """A tab where these scripts are held back."""

    def heard(self, method, p):
        if method == 'Fetch.requestPaused':
            self.last = time.monotonic()
            if p['request']['url'] in self.scripts:
                self.asked_for.add(p['request']['url'])
            else:
                asyncio.ensure_future(self.call('Fetch.continueRequest', {'requestId': p['requestId']}))
        super().heard(method, p)


def opened(page):
    async def part(t, chrome):
        tab = await Held(chrome).open()
        body = source(f'{page}.html').split('<body', 1)[1]
        tab.scripts = {url for url in (urljoin(f'{SITE}/', src) for src in waited_for(body)) if url.startswith(f'{SITE}/')}
        tab.asked_for, tab.last = set(), time.monotonic()
        await tab.call('Fetch.enable', {'patterns': [{'urlPattern': f'{SITE}/*', 'resourceType': 'Script'}]})
        await tab.call('Page.navigate', {'url': f'{SITE}/{page}.html'})
        while tab.asked_for != tab.scripts and time.monotonic() < tab.last + 45:      # (since the last one came)
            await asyncio.sleep(0.05)
        t.check(f'no script after the head is answered, and all {len(tab.scripts)} are asked for', (len(tab.asked_for), bool(tab.scripts)), (len(tab.scripts), True))
        await tab.call('Fetch.disable')      # lets go of them all
        await tab.until("location.href !== 'about:blank' && document.readyState === 'complete'")
        got = json.loads(await tab.ev(HOSTILE))
        t.check('a <base> that a file brings leads no address elsewhere', (got['base'], got['link']), (True, f'{SITE}/index.html'))
        t.check('an <object> that a file brings shows nothing', got['shown'], False)
        t.check('and the browser says that both were stopped', got['told'], ['base-uri', 'object-src'])
        await tab.close()
    part.__name__ = page
    return part


if __name__ == '__main__':
    asyncio.run(run([written] + [opened(page) for page in PAGES], sys.argv[1:], together=4))
