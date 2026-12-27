#!/usr/bin/env python3
"""bokstaver.html in a real browser without a network, with one that says nothing
and with a server in trouble; a new version that is lost half way, and one that
comes whole; a file that comes empty; and the page as an app.

test-offline.js has the rules of bokstaver-sw.js one by one; this has the worker,
the page and its copy together. No server is asked for: each part has one of its
own, on an address of its own, that gives the site's files out of the repository,
or others in their place, and can be cut off or made to say nothing. (The
browser's own switch for that does not hold for a service worker.)

    python3 bokstaver/tests/test-offline.py                 # all of it
    python3 bokstaver/tests/test-offline.py copy silent     # some parts
    python3 bokstaver/tests/test-offline.py --list          # which there are

Start a browser as test-ui.py says (port 9378, or BK_CDP_PORT). Exit status is 0
when every check passes.
"""
import asyncio
import json
import os
import re
import sys

sys.dont_write_bytecode = True      # no __pycache__ beside the tests
from checks import ROOT, Site, home, main, me, part, settings, teach
WHOLE = 'BK_KEPT.whole()'


async def visit(c, site, at='/bokstaver.html'):
    """The page on that site, with the browser's own copies of files as anybody has them."""
    p = await c.page()
    await p.call('Network.setCacheDisabled', {'cacheDisabled': False})
    await go(p, site, at)
    return p


async def go(p, site, at='/bokstaver.html'):
    await p.call('Page.navigate', {'url': site.origin + at})
    await p.ready()


async def kept(p):
    """What is kept, by the name of the copy: the addresses in it."""
    return json.loads(await p.ev("(async () => { const out = {}; for (const n of await caches.keys()) out[n] = (await (await caches.open(n)).keys()).map(r => r.url.slice(location.origin.length)); return JSON.stringify(out); })()"))


async def waited(p):
    """How long the page was waited for, in ms, whatever it then took to begin. (In Firefox the fetching begins, it says, when the worker has answered.)"""
    return await p.ev("performance.getEntriesByType('navigation')[0].responseStart")


async def begin(p, who='Kim'):
    """Somebody new."""
    await p.type('#bk-who-field', who)
    await p.press('Höger', '#bk-hello button')
    await p.press('Kom igång')
    await home(p)


async def quiet(p):
    """The browser's own complaints about what did not come: they are what the part is about."""
    await p.faults(r'Failed to load resource|ERR_|Failed to fetch|net::|FetchEvent\.respondWith')


@part
async def copy(c):
    """The first visit leaves a copy that the page opens from, and is written on, when there is no network."""
    async with Site() as site:
        # (come by the short address, as from a link that somebody was sent)
        p = await visit(c, site, '/bokstaver/?x=1#y')
        c.ok('the short address leads to the page, with what stands after it', await p.ev('location.href.slice(location.origin.length)'), '/bokstaver.html?x=1#y')
        await begin(p)
        await p.when(WHOLE, 'the copy to be whole')
        has = await kept(p)
        c.ok('one copy, with a name of its own', list(has), ['bokstaver-v1'])
        urls = has['bokstaver-v1']
        parts = await p.js("BK_OFFLINE.partsOf(document.documentElement.outerHTML).map(u => new URL(u, location.href).href.slice(location.origin.length))")
        c.ok('the page has many parts', len(parts), lambda n: n > 40)
        c.ok('all that the page names is in it', [u for u in parts if u not in urls], [])
        c.ok('and the page itself, in its place', [u for u in urls if u.startswith('/bokstaver.html')], ['/bokstaver.html'])
        c.ok('and its letters', any(u.endswith('.woff2') for u in urls))
        c.ok('nothing of the site\'s other pages', [u for u in urls if not re.match(r'/(bokstaver|resources|vendors/font|family|cyklar/js/cyklar-qr\.js)', u)], [])

        site.set('off')
        await p.reload()
        c.ok('without a network the page is there', await p.js("[BK.inspect().me.who, document.getElementById('bk-oops').hidden]"), ['Kim', True])
        c.ok('with its own letters', await p.ev("document.fonts.load('16px \"IBM Plex Sans\"').then(f => f.length > 0)"))
        await settings(p)
        await p.when(WHOLE)
        await p.when("document.getElementById('bk-settings').textContent.includes('Den fungerar också utan internet.')", 'the settings to say so')
        await p.key('Escape')
        await p.press('Bokstäver', '.bk-tabs button')
        await p.click('.bk-tile[aria-label^="Lilla l,"]')
        await teach(p, 'l')
        await p.press('Till startsidan')
        await home(p)
        await p.reload()
        w = await me(p)
        c.ok('what was done is kept', [len(w['days']), w['letters']['l']['level']], [1, 1])
        await go(p, site, '/bokstaver')
        c.ok('the shorter address does as well', await p.js('BK.inspect().me.who'), 'Kim')
        await go(p, site, '/bokstaver/#y')
        c.ok('and the short one', await p.js('[BK.inspect().me.who, location.href.slice(location.origin.length)]'), ['Kim', '/bokstaver.html#y'])
        await go(p, site, '/bokstaver.html?x=1#y')
        c.ok('and whatever stands after it', await p.js('BK.inspect().me.who'), 'Kim')
        await quiet(p)


@part
async def silent(c):
    """A network that takes what is asked and never answers: a train, or a hotspot with nothing behind it."""
    async with Site(patience=None) as site:
        p = await visit(c, site)
        await begin(p)
        await p.when(WHOLE, 'the copy to be whole')
        site.set('silent')
        await go(p, site)
        c.ok('the page is waited for, but not for ever', await waited(p), lambda ms: 3800 < ms < 15000)
        c.ok('and is there', await p.js('BK.inspect().me.who'), 'Kim')
        await go(p, site)
        c.ok('the next time it is not waited for', await waited(p), lambda ms: ms < 3000)
        site.set('on')
        n = len(site.asked)
        await go(p, site)
        c.ok('the site is asked all the same', await site.heard('/bokstaver.html', n))
        await quiet(p)


@part
async def trouble(c):
    """A server that answers with a mistake of its own."""
    async with Site() as site:
        p = await visit(c, site)
        await begin(p)
        await p.when(WHOLE, 'the copy to be whole')
        site.set('trouble')
        await p.reload()
        c.ok('the page is there', await p.js("[BK.inspect().me.who, document.getElementById('bk-oops').hidden]"), ['Kim', True])
        c.ok('and the mistake is not kept', [u for u in (await kept(p))['bokstaver-v1'] if u.startswith('/bokstaver.html')], ['/bokstaver.html'])
        await quiet(p)


@part
async def versions(c):
    """A new version of the page: the earlier one is kept whole until all of the new is here."""
    page = open(os.path.join(ROOT, 'bokstaver.html'), encoding='utf-8').read()
    was = re.search(r'bokstaver/js/bokstaver-help\.js\?v=\w+', page).group(0)
    new = was.split('?')[0] + '?v=next'
    help_js = open(os.path.join(ROOT, was.split('?')[0]), 'rb').read()
    async with Site() as site:
        p = await visit(c, site)
        await begin(p)
        await p.when(WHOLE, 'the copy to be whole')
        c.ok('the version there was', await p.js('window.__version || null'), None)

        # The new page comes with all of its scripts, but not all else that it is made of: it begins, and what is kept is the earlier one still.
        name = re.search(r'bokstaver/bokstaver\.webmanifest\?v=\w+', page).group(0)
        for how, came in (('missing', None), ('empty', b'')):
            other = f"{name.split('?')[0]}?v={how}"
            site.other.update({'bokstaver.html': page.replace(name, other).encode(), other: came})
            await go(p, site)
            c.ok(f'a part of it is {how}: the copy is not said to be whole', await p.ev('BK_OFFLINE.warm()'), False)
            site.set('off')
            await p.reload()
            c.ok(f'a part was {how}: the earlier one is what opens without a network', await p.js(f"[BK.inspect().me.who, !!document.querySelector('link[href*=\"v={how}\"]')]"), ['Kim', False])
            site.set('on')

        # The new page comes, and one of its scripts does not.
        site.other.update({'bokstaver.html': page.replace(was, new).encode(), new: None})
        await p.call('Page.navigate', {'url': site.origin + '/bokstaver.html'})
        await p.when("document.readyState === 'complete' && !document.getElementById('bk-oops').hidden", 'the page to say that it is not whole')
        c.has('it says what can be done', await p.text('#bk-oops'), 'Kontrollera att det finns internet', 'Det som är gjort ligger kvar.')
        site.set('off')
        await p.press('Ladda om sidan', '#bk-oops button')
        await p.when("document.getElementById('bk-oops').hidden", 'the earlier version')
        await p.ready()
        await p.faults('BK_HELP|script failed to load')      # that is what was to happen
        c.ok('the connection is lost half way: the earlier one is there, whole', await p.js("[BK.inspect().me.who, !!document.querySelector('script[src*=\"v=next\"]')]"), ['Kim', False])

        # The new version whole.
        site.set('on')
        site.other[new] = help_js + b'\nwindow.__version = "next";\n'
        await go(p, site)
        c.ok('the new one comes', await p.js('window.__version'), 'next')
        await p.when(WHOLE, 'the new copy to be whole')
        urls = (await kept(p))['bokstaver-v1']
        c.ok('and takes the place of the earlier, whose file goes', [u for u in urls if 'bokstaver-help' in u or u.startswith('/bokstaver.html')], lambda got: sorted(got) == ['/bokstaver.html', '/' + new])
        site.set('off')
        await p.reload()
        c.ok('it is the one that opens without a network', await p.js('[window.__version, BK.inspect().me.who]'), ['next', 'Kim'])
        await quiet(p)


@part
async def empty(c):
    """A script that comes with nothing in it, and is kept so by the browser: loading the page again gets it anew."""
    async with Site() as site:
        site.other['bokstaver/js/bokstaver-line.js'] = b''
        p = await c.page()
        await p.call('Network.setCacheDisabled', {'cacheDisabled': False})
        await p.call('Page.navigate', {'url': site.origin + '/bokstaver.html'})
        await p.when("document.readyState === 'complete' && !document.getElementById('bk-oops').hidden", 'the page to say that it is not whole')
        del site.other['bokstaver/js/bokstaver-line.js']
        await p.press('Ladda om sidan', '#bk-oops button')
        await p.ready()
        c.ok('it is whole', await p.js("[document.getElementById('bk-oops').hidden, typeof BK_LINE]"), [True, 'object'])
        await p.when(WHOLE, 'the copy to be whole')
        await quiet(p)

        # Emptied once more, on the site: what is kept stands.
        site.other['bokstaver/js/bokstaver-line.js'] = b''
        await p.reload()
        c.ok('one that is kept is not asked for', await p.js("document.getElementById('bk-oops').hidden"), True)
        await quiet(p)


@part
async def others(c):
    """The site's other pages, and what other pages keep, are none of its concern."""
    async with Site() as site:
        p = await visit(c, site)
        await p.when(WHOLE, 'the copy to be whole')
        c.ok('the worker has the page and its folder', await p.ev("navigator.serviceWorker.getRegistrations().then(l => l.map(r => r.scope.slice(location.origin.length)).join())"), '/bokstaver')
        await p.ev("(async () => { for (const n of ['rb-v1', 'sudoku-v2']) await (await caches.open(n)).put('/x', new Response('x')); (await navigator.serviceWorker.getRegistration()).unregister(); })()")
        await p.reload()
        await p.when(WHOLE)
        c.ok('what others keep stays', sorted(await kept(p)), ['bokstaver-v1', 'rb-v1', 'sudoku-v2'])
        site.other['elsewhere.html'] = b'<!doctype html><title>elsewhere</title><p>elsewhere'
        await p.call('Page.navigate', {'url': site.origin + '/elsewhere.html'})
        await p.when("document.title === 'elsewhere'")
        c.ok('another page of the site is not its', await p.ev('navigator.serviceWorker.controller === null'))
        await quiet(p)


@part
async def app(c):
    """The page as an app of its own: what the browser needs to make one."""
    async with Site() as site:
        p = await visit(c, site)
        await p.when(WHOLE, 'the copy to be whole')
        link = await p.js("(e => [e.href.slice(location.origin.length).split('?')[0], document.querySelector('link[rel=\"apple-touch-icon\"]').href.slice(location.origin.length)])(document.querySelector('link[rel=\"manifest\"]'))")
        c.ok('it names its manifest, and a picture for a home screen', link, ['/bokstaver/bokstaver.webmanifest', '/resources/images/bokstaver-icon-180.png'])
        if p.browser.pencil:        # only Chrome can be asked
            got = await p.call('Page.getAppManifest')
            c.ok('the manifest has nothing wrong in it', got.get('errors'), [])
            c.ok('and is found where the page says', got.get('url', '').split('?')[0], site.origin + '/bokstaver/bokstaver.webmanifest')
            bad = (await p.call('Page.getInstallabilityErrors')).get('installabilityErrors', [])
            c.ok('nothing is in the way of it but the test\'s own window', [e['errorId'] for e in bad if e['errorId'] != 'in-incognito'], [])


if __name__ == '__main__':
    sys.exit(asyncio.run(main('the page does as well without a network')))
