#!/usr/bin/env python3
"""rtm.html's Help in a real browser: the parts and their sections beside the text; the search of the text and of the (i)
panels; a link to another section and the way back; the tables that are filled from the page's own data; a model text of
the Help's put in the page; a narrow window; and the Help on paper. What the text says is held against the page by
test-help.js, and what a search finds by test-help-find.js, with no browser.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-help.py [part ...] [--together N]
"""
import base64
import re
import zlib

from rtm_parts import A, check, ex, main, shot

HELP = """(() => {
  const $ = (id) => document.getElementById(id);
  const cur = [...document.querySelectorAll('#rtmHelpToc a[aria-current]')];
  const hit = [...document.querySelectorAll('#rtmHelpHits [aria-current]')];
  return {
    said: $('rtmHelpSaid').textContent,
    q: $('rtmHelpFind').value,
    toc: !$('rtmHelpToc').hidden,
    hits: $('rtmHelpHits').hidden ? null : $('rtmHelpHits').children.length,
    reading: cur.map((a) => a.getAttribute('href')),
    open: [...document.querySelectorAll('#rtmHelpToc a[aria-expanded="true"]')].map((a) => a.textContent),
    hitAt: hit.map((a) => Number(a.dataset.i)),
    focus: document.activeElement ? document.activeElement.id : '',
    marks: window.__markTexts('rtm-help-find').length,
    at: window.__markTexts('rtm-help-at').length,
    back: $('rtmHelpBack').hidden ? '' : $('rtmHelpBack').textContent,
    hash: location.hash,
  };
})()"""
# Where an element of the Help stands in what is seen of the text: pixels under the text's top edge.
UNDER = ("(() => { const e = %s; const a = document.getElementById('rtmHelpText');"
         " return Math.round(e.getBoundingClientRect().top - a.getBoundingClientRect().top) + 0; })()")
PLACES = 'h2, h3, h4, p, li, dl > div, tr, pre'
# The words marked as the place gone to: whether there are any, all in sight, and in how many places of the text.
IN_PLACE = """(() => {
  const at = [...CSS.highlights.get('rtm-help-at')];
  const art = document.getElementById('rtmHelpText').getBoundingClientRect();
  const r = window.__live(at[0]).getBoundingClientRect();
  return [at.length > 0, r.top >= art.top && r.bottom <= art.bottom,
    new Set(at.map((x) => x.startContainer.parentElement.closest('%s'))).size]; })()""" % PLACES


async def the_help(page):
    """The Help tab opened by a press, and its contents made."""
    await A.press(page, '.rtm-tabs [data-tab="help"]')
    await A.need(page, "RtmUI.state.tab === 'help' && document.querySelectorAll('#rtmHelpToc a').length > 60", 'the Help and its contents')


async def at_top(page, ident):
    """Whether a heading is at the top of what is seen of the text; where it is not, how far under it."""
    u = await page.ev(UNDER % f"document.getElementById('{ident}')")
    return True if isinstance(u, (int, float)) and -1 <= u <= 12 else u


async def to(page, ident):
    await page.ev(f"RtmUI.helpAt('{ident}')")
    await A.need(page, f"document.querySelector('#rtmHelpToc a[aria-current]')?.getAttribute('href') === '#{ident}'", f'the section {ident}')


async def part_contents(page):
    await the_help(page)
    heads = await page.ev("[...document.querySelectorAll('#rtmHelpText h2.rtm-help-part, #rtmHelpText h3, #rtmHelpText h4')]"
                          ".map((h) => [h.id, h.textContent.replace(/\\s+/g, ' ').trim(), h.tagName])")
    toc = await page.ev("[...document.querySelectorAll('#rtmHelpToc a')].map((a) => [a.getAttribute('href').slice(1), a.textContent,"
                        " a.classList.contains('lvl2') ? 'H2' : a.classList.contains('lvl3') ? 'H3' : 'H4'])")
    parts = [h[1] for h in heads if h[2] == 'H2']
    check(f'the parts and their sections are listed beside the text, one entry a heading ({len(heads)}, {len(parts)} parts), each by the heading\'s words and to its address',
          [len(heads) > 80, 6 <= len(parts) <= 12, toc == heads, len({h[0] for h in heads}) == len(heads)], [True, True, True, True])
    lay = await page.ev("""(() => { const s = document.getElementById('rtmHelpSide').getBoundingClientRect();
      const a = document.getElementById('rtmHelpText').getBoundingClientRect(); const art = document.getElementById('rtmHelpText');
      const toc = document.getElementById('rtmHelpToc');
      return [s.right <= a.left + 1, Math.abs(s.top - a.top) < 2, art.scrollHeight > art.clientHeight + 1000,
        toc.scrollHeight <= toc.clientHeight + 1, art.scrollWidth <= art.clientWidth]; })()""")
    check('  to the left of the text, which moves by itself; the parts are few enough to be seen all at once, and nothing is wider than the text',
          lay, [True, True, True, True, True])
    # Only the part being read is open.
    await to(page, 'help-keys')
    h = await page.ev(HELP)
    shown = await page.ev("[...document.querySelectorAll('#rtmHelpToc a.lvl3, #rtmHelpToc a.lvl4')].filter((a) => a.getClientRects().length).map((a) => a.textContent)")
    about = [x[1] for x in heads[[x[0] for x in heads].index('help-about') + 1:]]
    check('the part being read has its sections shown, and the others are shut', [h['open'], shown == about, h['reading'], h['hash']],
          [['About this page'], True, ['#help-keys'], ''])
    await A.press(page, '#rtmHelpToc a[href="#help-part-start"]')
    h = await A.when(page, HELP, open=['Start here'], reading=['#help-part-start'])
    check('a part pressed goes to its beginning and opens it', [await at_top(page, 'help-part-start'), h['open']], [True, ['Start here']])
    await A.press(page, '#rtmHelpToc a[href="#help-first-column"]')
    h = await A.when(page, HELP, reading=['#help-first-column'])
    check('a section pressed is brought to the top of the text and marked', [await at_top(page, 'help-first-column'), h['reading']], [True, ['#help-first-column']])
    # The text moved by hand, into another part: the mark follows, and is in sight in the list.
    await page.ev("(() => { const a = document.getElementById('rtmHelpText');"
                  " a.scrollTop += document.getElementById('help-redox').getBoundingClientRect().top - a.getBoundingClientRect().top - 4; })()")
    seen = """(() => { const a = document.querySelector('#rtmHelpToc a[aria-current]').getBoundingClientRect();
      const b = document.getElementById('rtmHelpToc').getBoundingClientRect(); return a.height > 0 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1; })()"""
    h = await A.when(page, HELP, reading=['#help-redox'])
    check('the text moved by hand to another part: that part opens, the mark follows, and is in sight in the list',
          [h['reading'], h['open'], await page.ev(seen)], [['#help-redox'], ['Chemistry'], True])
    await page.ev("document.getElementById('rtmHelpText').scrollTop = 1e7")
    h = await A.when(page, HELP, reading=['#' + heads[-1][0]])
    check('at the text\'s end the last section is the one marked', [h['reading'], await page.ev(seen)], [['#' + heads[-1][0]], True])


async def part_search(page):
    await the_help(page)
    await page.ev("document.activeElement.blur()")
    await A.key(page, '/')
    await A.typed(page, 'calcite rate')
    h = await page.ev(HELP)
    n = h['hits']
    check('/ goes to the box; two words typed: the places that have both are listed where the parts were, and counted',
          [h['focus'], h['toc'], isinstance(n, int) and 5 <= n <= 100, h['said'], h['hitAt']], ['rtmHelpFind', False, True, f'{n} places.', []])
    hits = await page.ev("""[...document.querySelectorAll('#rtmHelpHits > *')].map((a) => {
      const snip = a.querySelector('.rtm-help-snip');
      return { head: a.classList.contains('head'), path: a.querySelector('.rtm-help-path').textContent, panel: a.tagName === 'BUTTON',
        marks: snip ? [...snip.querySelectorAll('mark')].map((m) => m.textContent.toLowerCase()) : null, to: a.getAttribute('href') }; })""")
    check('  each with the section it is in, and its words with those found marked',
          [x for x in hits if len(x['path']) < 4 or (not x['panel'] and not re.match(r'#help-', x['to'] or '')) or (x['marks'] is None) != x['head']
           or (x['marks'] is not None and not (x['marks'] and all(re.match('calcite|rate', m) for m in x['marks'])))], [])
    await A.key(page, 'Enter', A.SHIFT)
    check('Shift+Enter, before any place has been gone to, goes to the last', (await page.ev(HELP))['hitAt'], [n - 1])
    await page.ev("typeof KvotInfo !== 'undefined' && KvotInfo.current() && KvotInfo.close()")
    await A.fill(page, '#rtmHelpFind', 'calcite rate')
    texts = await page.ev("window.__markTexts('rtm-help-find').map((t) => t.toLowerCase())")
    in_text = [x for x in hits if not x['panel']]
    check('  the words are marked where they stand in the text', [len(texts) >= 2 * len(in_text), all(re.match('calcite|rate', t) for t in texts)], [True, True])
    # Enter from place to place, those that are panels opened.
    first = [i for i, x in enumerate(hits) if not x['panel']][:2]
    for _ in range(first[0] + 1):
        await A.key(page, 'Enter')
    h = await page.ev(HELP)
    check('Enter goes to the first place in the text: marked in the list, its words marked apart and in sight, all in one place',
          [h['hitAt'], h['focus'], await page.ev(IN_PLACE)], [[first[0]], 'rtmHelpFind', [True, True, 1]])
    await A.key(page, 'Enter')
    await A.key(page, 'Enter', A.SHIFT)
    check('Enter and Shift+Enter: on, and back again', (await page.ev(HELP))['hitAt'], [first[0]])
    await page.ev("document.getElementById('rtmHelpFind').focus()")
    await A.key(page, 'Escape')
    h = await page.ev(HELP)
    check('Esc empties the search: the parts are back, nothing is marked', [h['q'], h['toc'], h['hits'], h['said'], h['marks'], h['at'], h['focus']],
          ['', True, None, '', 0, 0, 'rtmHelpFind'])

    says = []
    for q in ('x', 'zzqqzz', 'zzqqzz calcite', 'water'):
        await A.fill(page, '#rtmHelpFind', q)
        h = await page.ev(HELP)
        says.append([h['said'] if q != 'water' else bool(re.fullmatch(r'[\d,]+ places, the first 100 listed\.', h['said'])), h['hits']])
    check('one letter, a word the Help has not, two words not in one place, a word in hundreds of places: each said in a line under the box',
          says, [['Two letters or more are looked for.', 0], ['No place in the Help has this.', 0], ['No place in the Help has all of these.', 0], [True, 100]])
    # What somebody new asks, in the words they have for it.
    lead = {}
    for q in ('getting started', 'how do I export to Excel?', 'half-life', 'front smeared', 'units'):
        await A.fill(page, '#rtmHelpFind', q)
        lead[q] = await page.ev("[...document.querySelectorAll('#rtmHelpHits > *')].slice(0, 3).map((a) => a.getAttribute('href') || a.dataset.i)")
    want = {'getting started': '#help-first', 'how do I export to Excel?': '#help-how-files', 'half-life': '#help-how-reactions', 'front smeared': '#help-trouble-answer', 'units': '#help-units'}
    check('questions in a newcomer\'s own words lead to the section that answers, among the first three', [q for q in want if want[q] not in lead[q]], [])
    # A row of a table: its cells with a blank between them, a setting's unit and default among them.
    await A.fill(page, '#rtmHelpFind', '"VELOCITY m per time unit"')
    rows = await page.ev("[...document.querySelectorAll('#rtmHelpHits .rtm-help-snip')].map((s) => s.textContent)")
    check('a table\'s row is a place, read with a blank between its cells, its unit filled in', [len(rows) >= 1, any(r.startswith('VELOCITY m per time unit') for r in rows)], [True, True])
    # The (i) panels are looked through too, and one is opened where the search leads to it.
    await A.fill(page, '#rtmHelpFind', 'absolute tolerance')
    panels = await page.ev("[...document.querySelectorAll('#rtmHelpHits > button')].map((b) => [b.dataset.i, b.querySelector('.rtm-help-path').textContent])")
    check('the (i) panels are among what is found', len(panels) >= 1, True)
    if panels:
        await A.press(page, f'#rtmHelpHits > button[data-i="{panels[0][0]}"]')
        check('  and one that is pressed opens beside the text', await A.until(
            page, "(() => { const p = document.getElementById('kvot-info-panel'); return !!p && /tolerance/i.test(p.textContent); })()"), True)
        await page.ev('KvotInfo.close()')
    await A.fill(page, '#rtmHelpFind', '')

    await A.press(page, '#rtmHelpSide .info-btn')
    await A.need(page, "!!document.querySelector('#kvot-info-panel .info-panel-more')", 'the panel of the (i) beside the search')
    await A.press(page, '#kvot-info-panel .info-panel-more')
    h = await A.when(page, HELP, reading=['#help-reading'])
    check('the (i) beside the box opens its panel, whose Read more goes to the section on finding things here',
          [await A.until(page, "!document.getElementById('kvot-info-panel')"), h['reading'],
           await page.ev("(() => { const r = document.getElementById('help-reading').getBoundingClientRect(); const a = document.getElementById('rtmHelpText').getBoundingClientRect();"
                         " return r.top >= a.top && r.bottom <= a.bottom; })()")], [True, ['#help-reading'], True])


async def part_links(page):
    await the_help(page)
    link = '#rtmHelpText > table a[href="#help-units"]'
    was = await page.ev(UNDER % f"document.querySelector('{link}')")
    await A.press(page, link)
    h = await A.when(page, HELP, reading=['#help-units'])
    check('a link in the text goes to its section, the address left as it is, and the way back is offered',
          [await at_top(page, 'help-units'), h['open'], h['hash'], h['back']], [True, ['Units and words'], '', '← Back to the beginning'])
    # On from there, and back twice.
    await to(page, 'help-matrix')
    await page.ev("document.querySelector('#help-ends ~ p a[href=\"#help-minerals\"], #help-redox ~ p a[href=\"#help-minerals\"], #rtmHelpText p a[href=\"#help-minerals\"]')"
                  ".scrollIntoView({ block: 'center' })")
    second = "[...document.querySelectorAll('#rtmHelpText p a[href=\"#help-minerals\"]')][0]"
    under = await page.ev(UNDER % second)
    await A.press(page, '#rtmHelpText p a[href="#help-minerals"]')
    h = await A.when(page, HELP, reading=['#help-minerals'])
    check('  a second link: the way back names the section it was in', [h['reading'], h['back'].startswith('← Back to ') and h['back'] != '← Back to the beginning'],
          [['#help-minerals'], True])
    await A.press(page, '#rtmHelpBack')
    back = await A.settle(page, f"Math.abs({UNDER % second} - {under}) <= 2", True)
    h = await page.ev(HELP)
    check('Back returns to the link as it stood, and the one before it is offered next', [back, h['back']], [True, '← Back to the beginning'])
    await A.press(page, '#rtmHelpBack')
    back = await A.settle(page, f"Math.abs({UNDER % f'document.querySelector({link!r})'} - {was}) <= 2", True)
    check('  and once more to where it began, where nothing more is offered', [back, (await page.ev(HELP))['back']], [True, ''])
    # An address with a section in it opens the Help there.
    other = await page.second(frag='#help-solver')
    await A.need(other, "RtmUI.state.tab === 'help'", 'the Help by its address')
    check('an address that names a section opens the page on it', (await A.when(other, HELP, reading=['#help-solver']))['reading'], ['#help-solver'])


async def part_filled(page):
    await the_help(page)
    rows = await page.ev("""[...document.querySelectorAll('#rtmHelpText tr[data-setting]')].map((r) => [r.dataset.setting, r.cells.length, r.cells[1].textContent, r.cells[2].textContent])""")
    by = {r[0]: r[1:] for r in rows}
    check(f'each setting\'s row has its unit and what it is when left out, from the compiler\'s own table ({len(rows)})',
          [len(rows) == await page.ev('Object.keys(RtmModel.SETTINGS).length'), all(r[1] == 4 for r in rows), by['VELOCITY'], by['CELLS']],
          [True, True, [4, 'm per time unit', '0'], [4, 'cells', '20']])
    solver = await page.ev("[...document.querySelectorAll('#help-solver-settings ~ table')][0].querySelectorAll('tbody tr').length")
    boxes = await page.ev("document.querySelectorAll('#sec-solver [data-info-key^=\"set:\"]').length")
    check('the solver\'s settings: a row for each that has an (i) in the panel', [solver == boxes, solver > 8], [True, True])
    await A.press(page, "#help-solver-settings ~ table tbody tr:first-child button")
    check('  and its name opens that (i)', await A.until(page, "!!document.getElementById('kvot-info-panel')"), True)
    await page.ev('KvotInfo.close()')
    n = await page.ev("document.querySelectorAll('#rtmHelpText button[data-on-click=\"rtm:helpExample\"]').length")
    check(f'every example has its row ({n})', n == await page.ev('RtmUI.EXAMPLES.filter((e) => e.id).length'), True)

    # A whole text of the Help's, put in the page.
    mine = '## A text of mine\n<SPECIES>\nQ 1\n<REACTIONS>\nQ => , k = 1\n'
    await A.set_text(page, mine)
    await A.compiled(page)
    await the_help(page)
    await to(page, 'help-first-water')
    await A.press(page, '.rtm-help-try:has(pre[data-try^="Limestone"]) button')
    await A.need(page, "/Limestone/.test(RtmUI.state.text)", 'the text of the lesson in the page')
    noted = await A.until(page, "/from the Help/.test(document.getElementById('rtmNotices').textContent)")
    check('Put it in the page: the lesson\'s text is in the text box, nothing is run by itself, and the text that was there is kept',
          [await page.ev("RtmUI.state.tab"), noted, await page.ev("!RtmUI.state.result"),
           await page.ev("!document.getElementById('rtmAsideNote').hidden && /A text of mine/.test(document.getElementById('rtmAsideText').textContent)")],
          ['model', True, True, True])
    await A.press(page, '#rtmNotices [data-on-click="rtm:run"]')
    await A.need(page, '!!RtmUI.state.result && !RtmUI.state.running', 'the lesson run')
    ca = await page.ev("(() => { const r = RtmUI.state.result; const n = r.model.species; const names = n.map((s) => s.name || s); return r.states[r.states.length - n.length + names.indexOf('Ca+2')]; })()")
    check('  Run it runs it, and the calcium comes to what the lesson says, 0.94 mmol/kgw', [isinstance(ca, (int, float)) and abs(ca - 0.94e-3) < 0.01e-3, ca], [True, ca])
    await A.press(page, '#rtmNotices [data-on-click="rtm:helpShow"]')
    await A.need(page, "RtmUI.state.tab === 'help'", 'the Help again')
    await the_help(page)
    check('  Back to the Help is where it was left', (await A.when(page, HELP, reading=['#help-first-water']))['reading'], ['#help-first-water'])
    # An example from its row.
    await to(page, 'help-examples')
    await A.press(page, '#rtmHelpText button[data-on-click="rtm:helpExample"][data-id="ab"]')
    await A.need(page, "RtmUI.state.example === 'ab' || document.getElementById('rtmExample').value === 'ab'", 'the example opened from the Help')
    check('an example pressed in the Help is opened as its card opens it', await A.until(page, "RtmUI.state.tab !== 'help' && !!RtmUI.state.result"), True)


async def part_narrow(page):
    await the_help(page)
    narrow = """(() => { const $ = (id) => document.getElementById(id);
      const s = $('rtmHelpSide').getBoundingClientRect(), a = $('rtmHelpText').getBoundingClientRect();
      const shown = (e) => !e.hidden && e.getClientRects().length > 0;
      return [s.bottom <= a.top + 1, shown($('rtmHelpTocToggle')), shown($('rtmHelpToc')), $('rtmHelpTocToggle').getAttribute('aria-expanded'),
        document.documentElement.scrollWidth <= window.innerWidth]; })()"""
    check('in a window 700 px wide the search is over the text, and the parts are behind the button Contents',
          await A.settle(page, narrow, [True, True, False, 'false', True]), [True, True, False, 'false', True])
    await A.press(page, '#rtmHelpTocToggle')
    check('  which shows them', (await page.ev(narrow))[1:4], [True, True, 'true'])
    await A.press(page, '#rtmHelpToc a[href="#help-model-text"]')
    check('  a part pressed leaves them open, on its sections', [(await page.ev(narrow))[2:4], (await A.when(page, HELP, open=['The model text']))['open']],
          [[True, 'true'], ['The model text']])
    await A.press(page, '#rtmHelpToc a[href="#help-find"]')
    check('  a section pressed puts them away and is gone to', [(await page.ev(narrow))[2:4], await at_top(page, 'help-find')], [[False, 'false'], True])
    await A.fill(page, '#rtmHelpFind', 'rename')
    h = await page.ev(HELP)
    box = await page.ev("(() => { const b = document.getElementById('rtmHelpHits').getBoundingClientRect(); const a = document.getElementById('rtmHelpText').getBoundingClientRect();"
                        " const p = document.querySelector('.rtm-pane[data-pane=\"help\"]').getBoundingClientRect();"
                        " return [b.height > 40, b.bottom <= a.top + 1, a.height >= 0.5 * p.height, a.height > 120]; })()")
    check('  what is found is listed over the text, which keeps more than half of the pane however short it is', [h['hits'] > 0, box], [True, [True, True, True, True]])
    await A.key(page, 'Enter')
    check('  and Enter goes to it there too', (await page.ev(HELP))['hitAt'], [0])
    await A.fill(page, '#rtmHelpFind', '')
    # On a phone: every table and listing within the window, by itself or in a box that scrolls.
    await A.size(page, 390, 664, True)
    out = await A.settle(page, """(() => { const a = document.getElementById('rtmHelpText'); const w = a.getBoundingClientRect();
      return [document.documentElement.scrollWidth <= innerWidth, a.scrollWidth <= a.clientWidth,
        [...a.children].filter((x) => x.getBoundingClientRect().right > w.right + 1).map((x) => x.tagName + ' ' + x.textContent.trim().slice(0, 30))]; })()""", [True, True, []])
    check('on a phone 390 px wide nothing of the text is outside it', out, [True, True, []])
part_narrow.opens = dict(width=700, height=900)


def text_of(pdf):
    """How many pages a PDF of Chrome's has, and its size: enough to tell one part from the whole."""
    return len(re.findall(rb'/Type\s*/Page[^s]', pdf)), len(pdf)


async def part_paper(page):
    await the_help(page)
    await to(page, 'help-first-column')
    under = await page.ev(UNDER % "document.getElementById('help-first-column')")
    # window.print() opens a window of the system's: what it does to the page is what beforeprint and afterprint do.
    await page.ev("window.__printed = []; window.print = () => { dispatchEvent(new Event('beforeprint'));"
                  " const art = document.getElementById('rtmHelpText');"
                  " window.__printed.push([document.documentElement.classList.contains('rtm-print-help'),"
                  "   [...art.children].filter((x) => x.matches('h2.rtm-help-part') && !x.classList.contains('rtm-noprint')).map((x) => x.textContent)]);"
                  " dispatchEvent(new Event('afterprint')); }")
    parts = await page.ev("[...document.querySelectorAll('#rtmHelpText h2.rtm-help-part')].map((x) => x.textContent)")
    await A.press(page, '[popovertarget="rtmHelpPaper"]')
    await A.press(page, '#rtmHelpPaper [data-what="part"]')
    await A.press(page, '[popovertarget="rtmHelpPaper"]')
    await A.press(page, '#rtmHelpPaper [data-what="all"]')
    got = await page.ev('window.__printed')
    check('Print: This part gives the part being read, and The whole Help every part', got, [[True, ['Start here']], [True, parts]])
    left = await page.ev("[document.documentElement.classList.contains('rtm-print-help'), document.querySelectorAll('#rtmHelpText .rtm-noprint').length]")
    check('  and afterwards the page is as it was, the text where it stood',
          [left, abs(await page.ev(UNDER % "document.getElementById('help-first-column')") - under) <= 2], [[False, 0], True])
    # On paper, as Chrome prints it: the text alone, with nothing cut off at the right.
    await ex(page, "dispatchEvent(new Event('beforeprint'));")
    await page.call('Emulation.setEmulatedMedia', {'media': 'print'}, session=page.sid)
    seen = await page.ev("""(() => { const shown = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length > 0).length;
      const art = document.getElementById('rtmHelpText');
      return { menus: shown('.rtm-tabs') + shown('#rtmHelpSide') + shown('.rtm-help-try .rtm-btn') + shown('header') + shown('footer'),
        whole: art.scrollHeight <= art.clientHeight + 2, dark: getComputedStyle(art).color }; })()""")
    check('on paper there is the text and nothing of the page about it, all of it and not a window of it, in black', seen, {'menus': 0, 'whole': True, 'dark': 'rgb(0, 0, 0)'})
    await page.call('Emulation.setEmulatedMedia', {'media': ''}, session=page.sid)
    await ex(page, "dispatchEvent(new Event('afterprint'));")
    r = await page.call('Page.printToPDF', {'paperWidth': 8.27, 'paperHeight': 11.69, 'marginTop': 0.6, 'marginBottom': 0.6, 'marginLeft': 0.6, 'marginRight': 0.6}, session=page.sid)
    pages, size = text_of(base64.b64decode(r['result']['data']))
    check(f'the whole Help is a book of between sixty and two hundred pages ({pages})', 60 <= pages <= 200, True)
    check('a file of it has text in it, not a picture', size > 200000, True)


main({'contents': part_contents, 'search': part_search, 'links': part_links, 'filled': part_filled, 'narrow': part_narrow, 'paper': part_paper})
