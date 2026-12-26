"""The landing page (index.html), and the projects on the page for an address
that is not there (404.html).

What is drawn by landing.js: the cards with their pictures, the search over
them, the groups to jump between, the projects opened lately, and what can be
done with the contact details. And what the page is as a document: that it
scrolls, prints and is found again on the way back from a project.

    python3 resources/tests/site/test-chrome-landing.py            # every part
    python3 resources/tests/site/test-chrome-landing.py search bar # these

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. The parts run side by side, each in a browser context of its own, so
that nothing is kept from one to another. Nothing outside this machine is
asked for. Exit status is 0 when every check passes.

Opening a file from the page is test-chrome-landing-files.py, and the site's
menu, whose search is the same, test-chrome-nav-menu.py.
"""
import asyncio, base64, json, pathlib, re, sys

from landing_driver import SITE, Tab, run

ROOT = pathlib.Path(__file__).resolve().parents[3]

# What the search shows, read off the page.
SHOWN = """
  const shown = e => e.getClientRects().length > 0;
  const f = document.querySelector('.finder-field');
  return {
    cards: [...document.querySelectorAll('.project-card')].filter(shown).map(c => c.querySelector('.project-card-title').textContent),
    picked: [...document.querySelectorAll('.project-card.picked')].map(c => c.querySelector('.project-card-title').textContent),
    headings: [...document.querySelectorAll('#project-grid .project-group-title')].filter(shown).map(h => h.textContent),
    counts: [...document.querySelectorAll('.finder-count')].map(c => +c.textContent),
    status: document.querySelector('.finder-status').textContent,
    marks: [...document.querySelectorAll('.project-card mark')].filter(shown).map(m => m.textContent.toLowerCase()).filter((m, i, all) => all.indexOf(m) === i),
    also: [...document.querySelectorAll('.project-card-why')].filter(shown).map(w => w.textContent),
    field: f.value, focus: document.activeElement === f ? 'field' : document.activeElement.className,
  };"""


async def cards(t, chrome):
    """Every project has a card, in the menu's order, with its picture; and the texts keep to their lines."""
    tab = await Tab(chrome).open()
    await tab.load()
    await tab.until("[...document.querySelectorAll('.project-card-icon')].every(i => i.complete)")
    got = await tab.js("""return {
        order: KVOT.projectGroups().map(g => [g.label, g.projects.map(p => p.label)]),
        drawn: [...document.querySelectorAll('#project-grid .project-group')].map(g => [g.querySelector('.project-group-title').textContent,
          [...g.querySelectorAll('.project-card-title')].map(e => e.textContent)]),
        blind: [...document.querySelectorAll('.project-card')].filter(c => !(c.querySelector('img').naturalWidth > 0)).map(c => c.getAttribute('href')),
        spoken: [...document.querySelectorAll('.project-card img')].filter(i => i.alt !== '').length,
        wordless: KVOT.PROJECTS.filter(p => !p.words).map(p => p.href),
        strip: [...document.querySelectorAll('.finder-groups a')].map(a => a.textContent),
        landmarks: ['main', 'header', 'footer', 'nav.finder-groups[aria-label]'].map(s => document.querySelectorAll(s).length),
        levels: [...document.querySelectorAll('main :is(h1, h2, h3)')].map(h => +h.tagName[1]).filter((l, i, all) => l !== all[i - 1]),
      };""")
    t.check('the cards, group by group, in the order of the menu', got['drawn'], got['order'])
    t.check('every card has its picture', got['blind'], [])
    t.check('which says nothing to a screen reader', got['spoken'], 0)
    t.check('every project has words to be found by', got['wordless'], [])
    t.check('over them the groups, each with how many it has', got['strip'], [f'{label} {len(of)}' for label, of in got['order']])
    t.check('one main part, one header, one footer, and the groups are a navigation', got['landmarks'], [1, 1, 1, 1])
    t.check('the headings go down a level at a time', got['levels'], [1, 2, 3, 2])

    # The descriptions are to be read at a glance.
    lines = """
      const over = [];
      for (const c of document.querySelectorAll('.project-card')) {
        const of = (e, most) => { const n = Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)); if (n > most) over.push(`${e.textContent.slice(0, 30)}: ${n}`); };
        of(c.querySelector('.project-card-title'), MOST > 2 ? 2 : 1);
        of(c.querySelector('.project-card-desc'), MOST);
      }
      return [over, document.documentElement.scrollWidth <= innerWidth];"""
    for width, height, phone, most in ((1920, 1080, False, 2), (1440, 900, False, 2), (1280, 800, False, 2), (1024, 768, False, 3),
                                       (768, 1024, True, 3), (560, 800, True, 2), (390, 664, True, 2), (360, 640, True, 3), (320, 568, True, 3)):
        await tab.screen(width, height, phone)
        t.check(f'{width} px wide: a title on {"one line" if most < 3 else "two lines"}, a description on {most} at most, nothing out at the side',
                await tab.js(lines.replace('MOST', str(most))), [[], True])
    t.check('nothing went wrong', tab.faults, [])
    await tab.close()


async def search(t, chrome):
    tab = await Tab(chrome).open()
    await tab.load()
    everything = await tab.js(SHOWN)
    t.check('at first every project, none picked, nothing said', [len(everything['cards']), everything['picked'], everything['status'], everything['marks']],
            [await tab.ev('KVOT.PROJECTS.length'), [], '', []])
    many = len(everything['cards'])

    # What is typed, all that it finds (None: at least the picked one), what Enter opens.
    for text, finds, picks in (
            ('farf', ['FARF31 Far-Field Transport'], 'FARF31 Far-Field Transport'),
            ('dose', None, 'Dose Coefficients'),
            ('text', None, 'Svensk text'),
            ('DOSE coeff', ['Dose Coefficients'], 'Dose Coefficients'),
            ('arsredovisning', ['Digital årsredovisning'], 'Digital årsredovisning'),
            ('guitar', ['Gitarrstämmare'], 'Gitarrstämmare'),
            ('gita', ['Digital årsredovisning', 'Gitarrstämmare'], 'Gitarrstämmare'),
            ('karta', ['Swedish Coordinate Conversions'], 'Swedish Coordinate Conversions'),
            ('rt90', ['Swedish Coordinate Conversions'], 'Swedish Coordinate Conversions'),
            ('.sqlite', ['Zoterify'], 'Zoterify'),
            ('halveringstid', ['Chart of Nuclides', 'Radionuclide Decay Chains'], 'Chart of Nuclides'),
            ('pendeltåg', ['Uppsala → Solna', 'Solna → Uppsala'], 'Uppsala → Solna'),
            ('accounts and tax', ['Digital årsredovisning', 'Inkomstdeklaration'], 'Digital årsredovisning')):
        await tab.search(text)
        got = await tab.js(SHOWN)
        if finds is not None:
            t.check(f'“{text}” finds', got['cards'], finds)
        t.check(f'“{text}”: the one that Enter opens', got['picked'], [picks])
        t.check(f'“{text}”: how many is said, and by group', [got['status'], sum(got['counts'])], [f'{len(got["cards"])} of {many} projects', len(got['cards'])])
        # The site's menu searches the same way.
        same = await tab.js(f"""const m = document.querySelector('.nav-search'), v = {json.dumps(text)};
            m.value = v; m.dispatchEvent(new Event('input'));
            const found = [...document.querySelectorAll('#menu li[data-project]')].filter(li => !li.hidden).map(li => li.textContent.trim());
            const picked = [...document.querySelectorAll('#menu .nav-picked')].map(a => a.textContent.trim());
            m.value = ''; m.dispatchEvent(new Event('input')); return [found, picked];""")
        t.check(f'“{text}” in the menu finds the same', same, [got['cards'], got['picked']])

    await tab.search('dose')
    got = await tab.js(SHOWN)
    t.check('what was looked for is marked on the cards', got['marks'], ['dose'])
    t.check('a heading without a card is left out', [len(got['headings']) < 6, 'Nuclear data and dose' in got['headings']], [True, True])
    t.check('and its group above is faded', await tab.js("return [...document.querySelectorAll('.finder-groups a')].every(a => a.classList.contains('none') === (a.querySelector('.finder-count').textContent === '0'))"))
    await tab.search('halveringstid')
    t.check('a word that is not on the card is said there', (await tab.js(SHOWN))['also'], ['also: halveringstid', 'also: halveringstid'])
    await tab.search('stammare')
    t.check('letters are marked whatever their accents', (await tab.js(SHOWN))['marks'], ['stämmare'])

    # Misspelt, and not there at all.
    for text, closest in (('komparment', ['Kompartment']), ('sudoko', ['Sudoku']), ('dsoe', None), ('radinuclide', None)):
        await tab.search(text)
        got = await tab.js(SHOWN)
        t.check(f'“{text}” finds nothing, and the closest are shown', [got['status'], bool(got['cards']), len(got['cards']) <= 6, len(got['picked'])],
                [f'Nothing matches “{text}”. The closest:', True, True, 1])
        if closest:
            t.check(f'“{text}”: which', got['cards'], closest)
    await tab.search('qqqq')
    got = await tab.js(SHOWN)
    t.check('“qqqq” is like nothing', [got['cards'], got['picked'], got['status']], [[], [], 'Nothing matches “qqqq”. Try another word, in English or Swedish.'])
    await tab.search('qqqq zzzz')
    got = await tab.js(SHOWN)
    t.check('and two such words are no more like something than one', [got['cards'], got['status']], [[], 'Nothing matches “qqqq zzzz”. Try another word, in English or Swedish.'])
    await tab.search('<img src=x onerror=alert(1)>')
    t.check('what is typed is text', await tab.js("return [document.querySelectorAll('.finder-status img, .project-card img[src=x]').length, document.querySelector('.finder-status').textContent.includes('<img')]"), [0, True])

    # The keyboard.
    await tab.key('Escape')
    got = await tab.js(SHOWN)
    t.check('Escape empties the field and shows everything again', [got['field'], len(got['cards']), got['status'], got['picked'], got['marks'], got['focus']],
            ['', many, '', [], [], 'field'])
    await tab.key('Escape')
    t.check('once more leaves it', (await tab.js(SHOWN))['focus'] != 'field')
    await tab.key('/')
    got = await tab.js(SHOWN)
    t.check('/ comes to the field and is not written there', [got['focus'], got['field']], ['field', ''])
    await tab.key('/')
    t.check('there it is a letter like any other', (await tab.js(SHOWN))['field'], '/')
    await tab.search('spel')
    found = (await tab.js(SHOWN))['cards']
    walked = []
    for key in ('ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowUp'):
        await tab.key(key)
        walked.append(await tab.js("const c = document.activeElement.closest('.project-card'); return c ? c.querySelector('.project-card-title').textContent : document.activeElement.className"))
    t.check('five are games', len(found), 5)
    t.check('the arrows walk them, three to a row, and lead back to the field', walked,
            [found[0], found[1], found[2], found[1], found[2], found[4], found[1], 'finder-field'])
    await tab.key('ArrowDown')
    await tab.key('Escape')
    t.check('Escape leads back to it too', (await tab.js(SHOWN))['focus'], 'field')
    await tab.search('in swedish')
    column = """const cards = [...document.querySelectorAll('#projects-everyday ~ .project-grid .project-card:not([hidden])')];
        %s; return [cards.length > 4, cards.indexOf(document.activeElement)];"""
    walked = [await tab.js(column % 'cards[1].focus()')]
    for key in ('ArrowDown', 'ArrowUp'):
        await tab.key(key)
        walked.append(await tab.js(column % ''))
    t.check('down and up they stay in their column', walked, [[True, 1], [True, 4], [True, 1]])
    await tab.search('')
    await tab.ev('scrollTo(0, document.documentElement.scrollHeight)')
    await tab.settled()
    await tab.search('in')
    t.check('written from far down the page: what is found is shown from its beginning', await tab.js("""
        const bar = document.querySelector('.finder').getBoundingClientRect(), first = document.querySelector('.project-card:not([hidden])').getBoundingClientRect();
        return [document.documentElement.scrollHeight > 2 * innerHeight, first.top >= bar.bottom, first.top - bar.bottom < 80];"""), [True, True, True])
    await tab.search('')
    await tab.ev("scrollTo(0, 0); document.querySelector('.project-card').focus()")
    before = await tab.ev('scrollY')
    await tab.key('ArrowDown')
    t.check('without a search the arrows scroll, and the card keeps the keyboard',
            [await tab.until(f'scrollY > {before}') is not None, await tab.ev("document.activeElement === document.querySelector('.project-card')")], [True, True])

    # A group's link makes a new entry in the browser's history: the search is kept with that one too.
    await tab.search('dose')
    await tab.ev("document.querySelector('.finder-groups a:not(.none)').click()")
    t.check('a group chosen keeps the search', [await tab.until("location.hash.startsWith('#projects-') && !!history.state && history.state.find === 'dose'"),
                                                (await tab.js(SHOWN))['field']], [True, 'dose'])
    await tab.search('dose')
    await tab.key('Enter')
    t.check('Enter opens the one picked', await tab.until("location.pathname === '/dose_coefficients.html' && document.readyState !== 'loading'"))
    await tab.ev('history.back()')
    await tab.until("location.pathname === '/index.html' && !!document.querySelector('.project-card')")
    got = await tab.js(SHOWN)
    t.check('and Back finds the search as it was', [got['field'], got['picked'], got['status'].endswith(f'of {many} projects')], ['dose', ['Dose Coefficients'], True])
    t.check('it is kept as a card is pressed, though the typing has not come to rest', await tab.js("""
        const f = document.querySelector('.finder-field'); f.value = 'farf'; f.dispatchEvent(new Event('input', { bubbles: true }));
        addEventListener('click', e => e.preventDefault(), { once: true });
        document.querySelector('.project-card:not([hidden])').click(); return history.state.find;"""), 'farf')
    t.check('nothing went wrong', tab.faults, [])
    await tab.close()


async def thumb(t, chrome):
    """A phone, whose keyboard takes the lower half of the window: the field goes to the top of it, and what is found is right under the field."""
    tab = await Tab(chrome).open(375, 549, True)
    over_keyboard = 287                              # as Safari has it on an iPhone SE
    await tab.load()
    phone = """
      const box = e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }, shown = s => [...document.querySelectorAll(s)].some(e => e.getClientRects().length > 0);
      const found = [...document.querySelectorAll('.project-card')].filter(c => c.getClientRects().length).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      const header = box(document.querySelector('header'))[1], field = box(document.querySelector('.finder-field'));
      return { found: found.map(c => c.querySelector('.project-card-title').textContent), first: found.length ? box(found[0]) : null, field: field[1],
               top: field[0] >= header + 4 && field[0] <= header + 12, groups: shown('.finder-groups') || shown('.project-group-title'), footer: shown('footer'),
               said: box(document.querySelector('.finder-status')), wide: document.documentElement.scrollWidth <= innerWidth };"""
    menu = (await tab.js(phone))['found']
    await tab.press('.finder-field')
    t.check('pressed, the field has the footer out of the way', (await tab.js(phone))['footer'], False)
    t.check('and the page is where it was: a browser that shows a keyboard moves it itself', await tab.ev('scrollY'), 0)
    for text, first, many in (('dose', 'Dose Coefficients', 4), ('farf', 'FARF31 Far-Field Transport', 1), ('gita', 'Gitarrstämmare', 2)):
        await tab.search(text)
        await tab.settled()
        got = await tab.js(phone)
        t.check(f'“{text}”: one list, the likeliest first', [got['found'][0], len(got['found']), got['groups'], got['wide']], [first, many, False, True])
        t.check(f'“{text}”: which is under the field and over the keyboard, whole', [got['top'], got['field'] <= got['said'][0], got['said'][1] <= got['first'][0], got['first'][1] <= over_keyboard], [True] * 4)
    await tab.search('in')
    start = (await tab.js(phone))['first']
    await tab.ev('scrollBy(0, 900)')
    await tab.settled()
    got = await tab.js(phone)
    t.check('the field stays there while a long list goes by', [got['top'], got['first'][1] < 0], [True, True])
    await tab.type(' ')
    await tab.settled()
    t.check('and what is written next is shown from its beginning', (await tab.js(phone))['first'], start)
    await tab.call('Input.synthesizeScrollGesture', {'x': 180, 'y': 400, 'yDistance': -200, 'gestureSourceType': 'touch', 'speed': 2000})
    t.check('dragged by a finger, the list has the keyboard go', [await tab.until("document.activeElement !== document.querySelector('.finder-field')", 10), (await tab.js(phone))['footer']], [True, True])
    await tab.search('')
    await tab.settled()
    got = await tab.js(phone)
    t.check('the search over, the groups are back, and the projects in the order of the menu', [got['groups'], got['found'] == menu], [True, True])
    t.check('nothing went wrong', tab.faults, [])
    await tab.close()

    # A tablet on its side: wide, but with a keyboard no higher than this.
    tab = await Tab(chrome).open(1180, 330, True)
    await tab.load()
    await tab.search('dose')
    await tab.settled()
    t.check('a tablet: the likeliest is under the bar and over the keyboard, whole', await tab.js("""
        const bar = document.querySelector('.finder').getBoundingClientRect(), best = document.querySelector('.picked').getBoundingClientRect();
        return [bar.top >= document.querySelector('header').getBoundingClientRect().bottom, best.top >= bar.bottom, best.bottom <= innerHeight];"""), [True, True, True])
    await tab.close()


# Where things are, against the two bars.
PLACE = """
  const box = s => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; };
  const now = document.querySelector('.finder-groups [aria-current]');
  return { header: box('header'), footer: box('footer'), finder: box('.finder'), lead: box('.finder-lead'), row: box('.finder-row'),
           stuck: document.querySelector('.finder').classList.contains('stuck'), now: now && now.firstChild.data.trim(), y: Math.round(scrollY),
           most: document.documentElement.scrollHeight - innerHeight };"""


async def bar(t, chrome):
    """The bar over the projects stays while they go by, and a group's link leads to its heading."""
    async def at_rest(tab):
        last = None
        for _ in range(200):
            now = await tab.ev('scrollY')
            if now == last:
                break
            last = now
            await tab.settled()
        await tab.settled()

    async def on(name, *screen):
        tab = await Tab(chrome).open(*screen)
        await tab.load()
        got = await tab.js(PLACE)
        t.check(f'{name}: at the top the bar is in its place, and no group is marked', [got['stuck'], got['now'], got['finder'][0] > got['header'][1]], [False, None, True])
        small = screen[0] <= 700
        labels = await tab.js("return [...document.querySelectorAll('.finder-groups a')].map(a => a.firstChild.data.trim())")
        for i, label in enumerate(labels):
            await tab.press(f'.finder-groups a:nth-child({i + 1})') if not small else await tab.ev(f"document.querySelector('.finder-groups a:nth-child({i + 1})').click()")
            await at_rest(tab)
            got = await tab.js(PLACE)
            title = await tab.js(f"const r = document.querySelectorAll('#project-grid .project-group-title')[{i}].getBoundingClientRect(); return [r.top, r.bottom]")
            t.check(f'{name}: {label} is just under the bar, and marked there',
                    [got['now'], 0 <= title[0] - got['row'][1] <= 30 or got['y'] == got['most'], got['stuck']], [label, True, True])
            if i == 0:
                t.check(f'{name}: the bar is under the header', got['row' if small else 'finder'][0], got['header'][1])
                t.check(f'{name}: ' + ('only the groups stay there' if small else 'with the search in it'),
                        got['lead'][1] <= got['header'][1] if small else got['lead'][0] >= got['header'][1])
        strip = await tab.js("""const s = document.querySelector('.finder-groups'), a = s.querySelector('[aria-current]').getBoundingClientRect(), b = s.getBoundingClientRect();
            return a.left >= b.left - 1 && a.right <= b.right + 1""")
        t.check(f'{name}: the marked group is in sight', strip)
        await tab.press('.landing-nav a[href="#contact"]')
        await at_rest(tab)
        got = await tab.js(PLACE + '')
        contact = await tab.js("const r = document.getElementById('contact').getBoundingClientRect(); return [r.top, r.bottom]")
        t.check(f'{name}: contact, from the header: clear of what is over it',
                contact[0] >= max(got['header'][1], got['finder'][1] if got['finder'][1] > 0 else 0) and contact[1] < got['footer'][0])
        await tab.ev('scrollTo(0, 0)')
        await at_rest(tab)
        got = await tab.js(PLACE)
        t.check(f'{name}: back at the top all is as it was', [got['stuck'], got['now'], await tab.ev("document.querySelector('.finder-groups').scrollLeft")], [False, None, 0])
        t.check(f'{name}: nothing went wrong', tab.faults, [])
        await tab.close()

    async def straight_to(place, selector):
        tab = await Tab(chrome).open()
        await tab.load(f'index.html#{place}')
        await at_rest(tab)
        got = await tab.js(PLACE)
        top = await tab.ev(f"document.querySelector('{selector}').getBoundingClientRect().top")
        t.check(f'an address with #{place} opens there', [got['y'] > 0, got['header'][1] <= top < 460], [True, True])
        await tab.close()

    await asyncio.gather(on('a computer', 1440, 900), on('a tablet', 768, 1024, True), on('a phone', 390, 664, True),
                         straight_to('projects-models', '#projects-models'), straight_to('contact', '#contact'), straight_to('links', '#links'))


async def scrolls(t, chrome):
    """The page scrolls as a document: at once by the keyboard, and it is found again where it was left."""
    tab = await Tab(chrome).open()
    for key in (' ', 'PageDown', 'ArrowDown', 'End'):
        await tab.load()
        await tab.key(key)
        t.check(f'{"Space" if key == " " else key} scrolls the page as soon as it is open', await tab.until('scrollY > 0', 5) is not None)
    for how in ('as the browser does it', 'the page loaded anew'):
        await tab.load()
        if how == 'the page loaded anew':
            await tab.ev("addEventListener('unload', () => {})")          # Chrome keeps no such page
        await tab.ev("document.querySelector('.project-card[href=\"./rtm.html\"]').scrollIntoView({ block: 'center' })")
        await tab.settled()
        left = await tab.js("return document.querySelector('.project-card[href=\"./rtm.html\"]').getBoundingClientRect().top")
        await tab.press('.project-card[href="./rtm.html"]')
        await tab.until("location.pathname === '/rtm.html' && document.readyState === 'complete'")
        await tab.ev('history.back()')
        await tab.until("location.pathname === '/index.html' && document.readyState === 'complete' && !!document.querySelector('.recent-list a')")
        await tab.settled()
        await tab.settled()
        back = await tab.js("return document.querySelector('.project-card[href=\"./rtm.html\"]').getBoundingClientRect().top")
        # Loaded anew it is a row lower, the row of what was opened lately.
        t.check(f'Back from a project ({how}): the page is where it was left', abs(back - left) < 60)
        await tab.ev('localStorage.clear()')
    # A browser may keep the page itself and show it again. This Chrome may not, so it is told what it would tell.
    await tab.load()
    await tab.ev("document.querySelector('.project-card[href=\"./rtm.html\"]').scrollIntoView({ block: 'center' })")
    await tab.settled()
    where = "return [document.querySelector('.project-card[href=\"./rtm.html\"]').getBoundingClientRect().top, document.querySelectorAll('.recent-list a').length]"
    left = await tab.js(where)
    await tab.ev("localStorage.setItem('kvot-recent', '[\"rtm.html\",\"rb.html\"]'); dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))")
    await tab.settled()
    back = await tab.js(where)
    t.check('Back to a page that the browser kept: what was opened is in the row, and nothing has moved', [left[1], back[1], abs(back[0] - left[0]) < 1.5], [0, 2, True])
    await tab.search('dose')
    await tab.ev("dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))")
    t.check('Back to a search that was kept so: the row stays away', await tab.ev("document.querySelector('.recent').getClientRects().length"), 0)
    t.check('nothing went wrong', [f for f in tab.faults if 'unload' not in f], [])
    await tab.close()


async def lately(t, chrome):
    """The projects opened from the page, the latest first, five at most, until they are forgotten."""
    ROW = """const r = document.querySelector('.recent'), shown = r.getClientRects().length > 0;
             return shown ? [...r.querySelectorAll('.recent-list a')].map(a => a.textContent) : null;"""
    tab = await Tab(chrome).open()
    await tab.load()
    t.check('nothing has been opened yet', await tab.js(ROW), None)
    # A press opens the project in this tab; that it is remembered does not need the leaving.
    await tab.ev("for (const type of ['click', 'auxclick']) addEventListener(type, e => { if (e.target.closest('a')) e.preventDefault(); })")
    for page in ('logn', 'rb', 'rdc', 'logn'):
        await tab.ev(f"document.querySelector('.project-card[href=\"./{page}.html\"]').click()")
    await tab.load()
    t.check('those opened, the latest first and each once', await tab.js(ROW), ['Lognormal Conversions', 'Radionuclide Decay Chains', 'Data Browser'])
    t.check('kept as the pages\' names, in this browser', await tab.js("return JSON.parse(localStorage.getItem('kvot-recent'))"), ['logn.html', 'rdc.html', 'rb.html'])
    t.check('each with its picture and its address', await tab.js("""return [...document.querySelectorAll('.recent-list a')].map(a => [a.getAttribute('href'), a.querySelector('img').naturalWidth > 0])"""),
            [['./logn.html', True], ['./rdc.html', True], ['./rb.html', True]])
    await tab.ev("for (const type of ['click', 'auxclick']) addEventListener(type, e => { if (e.target.closest('a')) e.preventDefault(); })")
    for page in ('proj', 'smui', 'pylab', 'ensdf'):
        await tab.ev(f"document.querySelector('.project-card[href=\"./{page}.html\"]').click()")
    # In the menu too, and by the middle button, which opens a new tab.
    await tab.ev("document.querySelector('#menu a[href=\"./sudoku.html\"]').click()")
    await tab.ev("document.querySelector('.project-card[href=\"./karaoke.html\"]').dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }))")
    await tab.ev("document.querySelector('.project-card[href=\"./piano.html\"]').dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 2 }))")
    await tab.load()
    t.check('five at most; from the menu too; and not by the right button', await tab.js(ROW), ['Karaoke', 'Sudoku', 'Chart of Nuclides', 'PyLAB', 'User Interface for statsmodels'])
    # Opened in another tab, a project is in the row when one is back in this one.
    await tab.ev("document.querySelector('.recent-list a').focus(); localStorage.setItem('kvot-recent', '[\"rtm.html\"]'); document.dispatchEvent(new Event('visibilitychange'))")
    t.check('as soon as the tab is looked at again', await tab.js(ROW), ['Reactive Transport'])
    await tab.ev("document.querySelector('.recent-list a').focus(); document.dispatchEvent(new Event('visibilitychange'))")
    t.check('and where nothing is new the keyboard stays where it was', await tab.ev("document.activeElement === document.querySelector('.recent-list a')"))
    await tab.search('dose')
    t.check('out of the way of a search', await tab.js(ROW), None)
    await tab.search('')
    t.check('and there again after it', await tab.js(ROW), ['Reactive Transport'])
    await tab.press('.recent-forget')
    t.check('Forget: the row goes, and so does what was kept', [await tab.js(ROW), await tab.ev("localStorage.getItem('kvot-recent')"), await tab.ev("document.activeElement === document.querySelector('.finder-groups a')")], [None, None, True])
    # What is in the storage may be anything.
    for kept in ('not json', '{"a":1}', '["nowhere.html", 7, null, "rb.html"]', '7'):
        await tab.ev(f"localStorage.setItem('kvot-recent', {json.dumps(kept)})")
        await tab.load()
        t.check(f'{kept} in the storage does no harm', [await tab.js(ROW), tab.faults], [['Data Browser'] if 'rb' in kept else None, []])
    await tab.close()

    # A browser that keeps nothing.
    tab = await Tab(chrome).open(before="Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } });")
    await tab.load()
    await tab.ev("for (const type of ['click', 'auxclick']) addEventListener(type, e => { if (e.target.closest('a')) e.preventDefault(); })")
    await tab.ev("document.querySelector('.project-card').click()")
    await tab.search('dose')
    got = await tab.js(SHOWN)
    t.check('where nothing can be kept the page works, and keeps nothing', [got['picked'], await tab.js(ROW), tab.faults], [['Dose Coefficients'], None, []])
    await tab.close()


async def contact(t, chrome):
    tab = await Tab(chrome).open(before="""
      window.__put = [];
      window.__refuse = false;
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: s => window.__refuse ? Promise.reject(new DOMException('no', 'NotAllowedError')) : (window.__put.push(s), Promise.resolve()) } });""")
    await tab.load()
    t.check('every line has its sign', await tab.js("return [...document.querySelectorAll('[data-contact-icon]')].map(e => e.querySelectorAll('svg path, svg polygon').length > 0)"), [True] * 5)
    t.check('the mail and the phone are links', await tab.js("return [...document.querySelectorAll('.contact-list dd > a')].map(a => [a.getAttribute('href'), a.textContent])"),
            [['mailto:pa@kvotab.se', 'pa@kvotab.se'], ['tel:+46733822313', '+46 733 822 313']])
    # What is said goes again after a moment: it is written down as it comes.
    await tab.ev("""(() => { window.__said = []; const said = document.querySelector('.contact-said');
      for (const e of [said, ...document.querySelectorAll('button.contact-action')]) new MutationObserver(() => { if (e.textContent) __said.push(e.textContent); }).observe(e, { childList: true, characterData: true, subtree: true }); })()""")
    copied = []
    for i, (name, value) in enumerate((('mail address', 'pa@kvotab.se'), ('phone number', '+46 733 822 313'), ('organisation number', '559162-0306'), ('VAT number', 'SE559162030601'))):
        button = f'[aria-label="Copy the {name}"]'
        await tab.ev(f"document.querySelector('{button}').scrollIntoView({{ block: 'center' }})")
        await tab.press(button)
        copied.append(value)
        t.check(f'the {name}: copied, and said', [await tab.until(f"['copied', 'The {name} is copied.'].every(s => __said.includes(s))"), await tab.js('return __said.splice(0) && window.__put')], [True, copied])
    t.check('and the button says copy again', await tab.until("[...document.querySelectorAll('button.contact-action:not(.contact-map)')].every(b => b.textContent === 'copy')"))
    # Refused, the page copies the old way, or leaves the text chosen.
    await tab.ev("window.__refuse = true; document.execCommand = () => { window.__put.push('old:' + getSelection()); return true; }")
    await tab.press('[aria-label="Copy the VAT number"]')
    t.check('refused the clipboard: the old way', [await tab.until("window.__put.at(-1).startsWith('old:') && window.__put.at(-1)"), await tab.until("__said.includes('copied')")], ['old:SE559162030601', True])
    await tab.ev("document.execCommand = () => false; __said.length = 0")
    await tab.press('[aria-label="Copy the organisation number"]')
    t.check('that refused too: the text is left chosen, and it is said how to copy it',
            [await tab.until("__said.includes('chosen') && __said.find(s => s.startsWith('This browser'))"), await tab.ev('getSelection().toString()')],
            ['This browser does not let the page copy. The text is chosen: copy it with the keyboard.', '559162-0306'])
    await tab.ev("window.__refuse = false; __said.length = 0")
    await tab.press('[aria-label="Copy the VAT number"]')
    t.check('and the next copy puts that away', await tab.until("__said.includes('copied') && !document.querySelector('.contact-said').classList.contains('shown')"))

    # The office on a map.
    await tab.ev("document.querySelector('.contact-map').scrollIntoView({ block: 'center' })")
    await tab.press('.contact-map')
    opened = "getComputedStyle(document.getElementById('kvotmap')).visibility === 'visible' && !!document.querySelector('.map-close')"
    t.check('map: the office map opens', await tab.until(opened))
    # (what has the keyboard after a press is not the same in every browser)
    await tab.ev("window.__had = document.activeElement")
    closed = "return [getComputedStyle(document.getElementById('kvotmap')).visibility, document.activeElement === window.__had, scrollY > 0]"
    await tab.key('Escape')
    t.check('Escape closes it, and the page under it is as it was', await tab.js(closed), ['hidden', True, True])
    await tab.press('.contact-map')
    await tab.until(opened)
    t.check('its corner has the way out', await tab.js("const b = document.querySelector('.map-close'); return [b.getAttribute('aria-label'), b.getBoundingClientRect().width >= 24]"), ['Close the map', True])
    await tab.press('.map-close')
    t.check('which closes it, and gives the keyboard back', await tab.js(closed), ['hidden', True, True])
    await tab.press('.contact-map')
    await tab.until(opened)
    await tab.press('.landing-nav a[href="#links"]')
    t.check('and so does a link of the header, which leads down the page', await tab.js("return [getComputedStyle(document.getElementById('kvotmap')).visibility, location.hash]"), ['hidden', '#links'])
    t.check('nothing went wrong', [f for f in tab.faults if 'jawg' not in f and 'ERR_' not in f], [])

    # The links: every one a full address, and what an abbreviation stands for is told.
    links = await tab.js("return [...document.querySelectorAll('.link-sheet a')].map(a => [a.textContent, a.getAttribute('href'), a.title])")
    t.check('the links are secure addresses', [l for l in links if not l[1].startswith('https://')], [])
    t.check('an abbreviation is spelt out', [l[0] for l in links if re.fullmatch(r'[A-Z]{3,}\d?', l[0]) and not l[2] and l[0] != 'MATLAB'], [])
    rows = await tab.js("""return [...document.querySelectorAll('.contact-list > div, .link-sheet > div')].map(d => [d.querySelector('dt').textContent.trim(), Math.abs(d.querySelector('dt').getBoundingClientRect().top - d.querySelector('dd').getBoundingClientRect().top) < 12])""")
    t.check('what a line is about stands beside it', [r for r in rows if not r[1]], [])
    await tab.close()

    # The card for an address book.
    card = (ROOT / 'resources/kvot-ab.vcf').read_bytes()
    text = card.decode('utf-8').replace('\r\n', '\n')
    fields = dict(line.split(':', 1) for line in text.strip().split('\n'))
    t.check('the contact card is a vCard with the lines ended as they are to be', [text.startswith('BEGIN:VCARD\nVERSION:3.0\n'), text.endswith('END:VCARD\n'), card.count(b'\n') == card.count(b'\r\n')], [True, True, True])
    t.check('and says what the page says', [fields['FN'], fields['EMAIL;TYPE=WORK'], fields['TEL;TYPE=WORK,VOICE'], fields['ADR;TYPE=WORK'], '559162-0306' in fields['NOTE'], 'SE559162030601' in fields['NOTE']],
            ['Kvot AB', 'pa@kvotab.se', '+46733822313', ';;Valhallagatan 16;Uppsala;;753 34;Sweden', True, True])


async def missing(t, chrome):
    """404.html, served by GitHub Pages under whatever address was asked for."""
    tab = await Tab(chrome).open()
    page = (ROOT / '404.html').read_text(encoding='utf-8')
    await tab.call('Fetch.enable', {'patterns': [{'urlPattern': f'{SITE}/*', 'resourceType': 'Document'}]})

    async def answer():
        while True:
            for method, p in list(tab.paused):
                tab.paused.remove((method, p))
                await tab.call('Fetch.fulfillRequest', {'requestId': p['requestId'], 'responseCode': 404, 'responseHeaders': [{'name': 'Content-Type', 'value': 'text/html; charset=utf-8'}],
                                                        'body': base64.b64encode(page.encode()).decode()})
            await asyncio.sleep(0.01)

    tab.paused = []
    heard = tab.heard
    tab.heard = lambda m, p: tab.paused.append((m, p)) if m == 'Fetch.requestPaused' else heard(m, p)
    answering = asyncio.create_task(answer())
    for address, meant in (('farf31.html', 'Did you mean FARF31 Far-Field Transport?'), ('Dose', 'Did you mean Dose Coefficients?'), ('kompartmnt/', 'Did you mean Kompartment?'),
                           ('tools/old/sudoko.html', 'Did you mean Sudoku?'), ('solna-uppsala', 'Did you mean Uppsala → Solna or Solna → Uppsala?'), ('zzzz.php', None), ('%E0%A4%A', None), ('a', None), ('in', None)):
        await tab.load(address)
        got = await tab.js("const m = document.getElementById('meant'); return [m.hidden ? null : m.textContent, document.querySelectorAll('.project-card').length === KVOT.PROJECTS.length]")
        t.check(f'/{address}', [got, tab.faults], [[meant, True], []])
    await tab.load('some/where/else.html')
    t.check('a card leads to the site\'s top, not beside the address asked for', await tab.js("return document.querySelector('.project-card').href"), f'{SITE}/rb.html')
    await tab.press('.finder-groups a:nth-child(3)')
    await tab.settled()
    t.check('the groups lead down this page, not to another', [await tab.ev('location.pathname'), await tab.until('scrollY > 0', 5)], ['/some/where/else.html', True])
    await tab.search('dose')
    got = await tab.js(SHOWN)
    t.check('the search works there too', [got['picked'], got['status'].startswith(f'{len(got["cards"])} of')], [['Dose Coefficients'], True])
    t.check('and nothing is said to have been opened lately', await tab.js("return document.querySelectorAll('.recent').length"), 0)
    # A phone: there is little more on this page than the one project found.
    await tab.screen(375, 549, True)
    await tab.load('nowhere')
    await tab.search('farf')
    await tab.settled()
    t.check('on a phone the field goes to the top here too', await tab.js("""
        const from = document.querySelector('header').getBoundingClientRect().bottom, top = document.querySelector('.finder-field').getBoundingClientRect().top;
        return [document.querySelectorAll('.project-card:not([hidden])').length, top >= from + 4, top <= from + 12];"""), [1, True, True])
    answering.cancel()
    await tab.close()


async def paper(t, chrome):
    """Printed: the text alone, every project with its address, whatever is open or looked for on the screen."""
    tab = await Tab(chrome).open(theme='dark')
    await tab.load()
    await tab.call('Emulation.setEmulatedMedia', {'media': 'print', 'features': [{'name': 'prefers-color-scheme', 'value': 'dark'}]})
    got = await tab.js("""
      const shown = s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length).length;
      const c = document.querySelector('.project-card-title');
      return { off: ['header', 'footer', '.nav-toggle', '#menu .nav-panel', '.finder-field', '.finder-open', '.finder-groups', '.links', 'button', '#kvotmap'].filter(s => shown(s)),
               cards: shown('.project-card'), paths: shown('.project-card-path'), contact: shown('.contact-list dd'),
               ink: getComputedStyle(c).color, paper: getComputedStyle(document.querySelector('.landing')).backgroundImage };""")
    t.check('no bars, buttons or fields', got['off'], [])
    t.check('every project with its address, and the contact details', [got['cards'], got['paths'], got['contact']], [await tab.ev('KVOT.PROJECTS.length')] * 2 + [5])
    t.check('dark on white from a dark screen too', [got['ink'], got['paper']], ['rgb(22, 27, 34)', 'none'])
    pdf = base64.b64decode((await tab.call('Page.printToPDF', {'paperWidth': 8.27, 'paperHeight': 11.69, 'printBackground': True}))['data'])
    t.check('on two sheets of A4', len(re.findall(rb'/Type\s*/Page\b', pdf)), 2)
    await tab.close()


async def unscripted(t, chrome):
    """Without scripts there is a list of the projects, and the rest of the page."""
    tab = await Tab(chrome).open()
    await tab.call('Emulation.setScriptExecutionDisabled', {'value': True})
    await tab.call('Page.navigate', {'url': f'{SITE}/index.html'})
    await tab.until("document.readyState === 'complete' && location.pathname === '/index.html'")
    got = await tab.js("""const shown = e => e.getClientRects().length > 0;
      return { links: [...document.querySelectorAll('.link-list a')].filter(shown).map(a => a.getAttribute('href')),
               contact: [...document.querySelectorAll('.contact-list dd')].filter(shown).length, dead: [...document.querySelectorAll('button')].filter(shown).length };""")
    here = sorted('./' + p.name for p in ROOT.glob('*.html'))
    t.check('the projects as links', len(got['links']) > 30 and (len(here) < 10 or not [l for l in got['links'] if l not in here]))
    t.check('the contact details, and no button that does nothing', [got['contact'], got['dead']], [5, 0])
    await tab.close()


PARTS = [cards, search, thumb, bar, scrolls, lately, contact, missing, paper, unscripted]


if __name__ == '__main__':
    asyncio.run(run(PARTS, sys.argv[1:]))
