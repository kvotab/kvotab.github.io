#!/usr/bin/env python3
"""svensk_text.html in a real browser: does the page do the thing.

test-core.js, test-shorter.js, test-work.js and test-film.js prove what is
done to the text, the list and the films. This proves the page around them,
with real keys and a real mouse, and with a stand-in for Chrome's translator,
whose answers must not change from run to run.

    python3 svensk_text/tests/test-ui.py              # all of it, half a minute or so
    python3 svensk_text/tests/test-ui.py run film     # these parts alone

The parts, each in a window of its own, four at a time:

start      the page as it opens; every (i) with its text; the theme
sample     the sample scene and the style rules, answered from Google's recording
run        a live run: what is asked, what waits for it, what is said after
stop       a run stopped, gone on with, failed, and with an answer missing
behind     a run in a tab behind another; the open model
work       a film's file translated, saved, loaded again and changed after
look       what needs a look, and the ways to deal with it
kinds      the kinds of what is wrong, and a name put back
edit       the Swedish edited, taken back and made again; the English edited
leave      what is not from the film left out; any subtitle left out, and kept
english    another English before a run, under one, twice, and taken back
shape      two subtitles joined, one split, one's own times
search     the search, its marks, and the replacing
times      the times of them all moved and stretched
film       a film opened, shown, played and gone by
tracks     the films with other subtitles in them, or with none to read
beside     a Swedish file beside the English, either one first
open       what is asked before work is let go of; files of other kinds; the drop
save       the file saved and copied, in each of its forms
keys       the keys, and where they do nothing
play       the subtitles played without a film
sizes      nothing over anything else, in seven windows
phone      what is different on a phone
elsewhere  no translator in the browser; work kept by the page's first version;
           no room to keep work; the front page

Serve the repository and start Chrome first. The ports are 8851 and 9351
unless ST_HTTP_PORT and ST_CDP_PORT say otherwise; check them with
`lsof -nP -iTCP:<port> -sTCP:LISTEN` first, because other sessions use ports
too:

    python3 resources/tests/serve.py 8851
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9351 --no-first-run --mute-audio \\
      --disable-backgrounding-occluded-windows --disable-renderer-backgrounding \\
      --user-data-dir=/tmp/sttest about:blank

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import json
import os
import re
import sys
import tempfile

from driver import CMD, HTTP, KEYS, NO_TRANSLATOR, SHIFT, STANDINS, play

HERE = os.path.dirname(os.path.abspath(__file__))
FILMS = os.path.join(HERE, 'fixtures')
TMP = tempfile.mkdtemp(prefix='st-test-')

# ---------------------------------------------------------------------------
# What the page is asked
# ---------------------------------------------------------------------------
J = json.dumps
SEL = 'ST.S.sel'
CALLS = '__tr.calls'
SHOWN = "Array.from(document.querySelectorAll('.st-row:not([hidden])'), r => +r.dataset.n)"
# All, Needs a look, Edited, Not translated; None where the filter is not there.
COUNTS = "Array.from(document.querySelectorAll('.st-seg button'), b => (b.hidden ? null : +b.querySelector('b').textContent))"
WAYS = "Array.from(document.querySelectorAll('#st-ways-row button'), b => b.textContent)"
KINDS = "Array.from(document.querySelectorAll('#st-kinds button'), b => b.textContent)"
STEPS = "ST.S.hist.back.length"
CHOSEN = "Array.from(document.querySelectorAll('.st-row.st-sel, .st-row[aria-current]'), r => +r.dataset.n)"
ASKING = "document.getElementById('st-confirm').open"
FOCUS = "(e => e.closest('.st-row') ? 'row ' + e.closest('.st-row').dataset.n + (e.tagName === 'TEXTAREA' ? ' editor' : '') : e.id || e.dataset.onClick || e.tagName)(document.activeElement)"
FILM_AT = "Math.round(document.getElementById('st-video').currentTime * 100) / 100"


def text(sel):
    return f"(document.querySelector({J(sel)}) || {{}}).textContent"


def there(sel):
    """Whether something is on the page to be seen."""
    return f"(e => !!e && e.getClientRects().length > 0)(document.querySelector({J(sel)}))"


def row(n, inside=''):
    return f'.st-row[data-n="{n}"]' + (' ' + inside if inside else '')


def act(n, action):
    """A row's button."""
    return row(n, f'[data-on-click="{action}"]')


def sv(n):
    return text(row(n, '.st-sv-text'))


def en(n):
    return text(row(n, '.st-en'))


def both(*exprs):
    return '[' + ', '.join(exprs) + ']'


def times(n):
    return f'(c => [c.start, c.end])(ST.S.p.cues[{n} - 1])'


SAID = f"(document.getElementById('st-say').hidden ? '' : {text('#st-say')})"
ALERT = f"(document.getElementById('st-alert').hidden ? '' : {text('#st-alert')})"
STATE = text('#st-state')
SCREEN = text('#st-sub')


# ---------------------------------------------------------------------------
# The files it opens
# ---------------------------------------------------------------------------
def clock(ms, mark=','):
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d}{mark}{ms % 1000:03d}'


def srt(cues):
    """A file's text of [(start, end, text)]."""
    return '\n\n'.join(f'{i + 1}\n{clock(a)} --> {clock(b)}\n{t}' for i, (a, b, t) in enumerate(cues)) + '\n'


def written(name, cues, encoding='utf-8'):
    path = os.path.join(TMP, name)
    with open(path, 'w', encoding=encoding) as f:
        f.write(cues if isinstance(cues, str) else srt(cues))
    return path


def in_a_row(texts, each=2500, gap=300, start=1000):
    return [(start + i * (each + gap), start + i * (each + gap) + each, t) for i, t in enumerate(texts)]


def test_film():
    """60 subtitles, the same eight over and over: a sound description, a speaker's label, italics, two speakers,
    a sentence over two subtitles and a filler, and a pause after every tenth."""
    said = ['Where were you last night?', "I don't know what you mean, Will.", '[phone ringing]', 'HOPE: You know exactly what I mean,',
            'and you know it.', '<i>Leave a message after the tone.</i>', '- Will?\n- Yeah?', 'Um, we need to talk about the money.']
    out, t = [], 1000
    for i in range(1, 61):
        d = 2000 + (i % 5) * 300
        out.append((t, t + d, said[i % 8]))
        t += d + (3000 if i % 10 == 0 else 250)
    return out


# What the stand-in answers for them.
GOOGLE = {
    'Where were you last night?': 'Var var du i går kväll?', "I don't know what you mean, Will.": 'Jag vet inte vad du menar, Will.',
    '[phone ringing]': '[telefonen ringer]',
    'You know exactly what I mean, and you know it.': 'Du vet precis vad jag menar, och du vet det.', 'Leave a message after the tone.': 'Lämna ett meddelande efter tonen.',
    'We need to talk about the money.': 'Vi måste prata om pengarna.', 'HOPE: You know exactly what I mean, and you know it.': 'HOPE: Du vet precis vad jag menar, och du vet det.',
}
TEST_FILM = written('Test.Film.en.srt', test_film())


async def with_film(t, path=TEST_FILM, translated=True, answers=GOOGLE, **window):
    """The page with a file opened in it and, unless it is told not to, translated."""
    await t.open(**window)
    await t.ev(f'Object.assign(__tr.mt, {J(answers)})')
    await opened(t, path)
    if translated:
        await run_through(t)


async def opened(t, *paths, into='#st-file-input', name=None, unsaved=False):
    """A file opened; with `unsaved`, over work that has to be let go of first."""
    await t.files(into, *paths)
    if unsaved:
        await t.need(ASKING, 'the question about what is not saved')
        await t.click('#st-confirm-other')
    await t.need(f"{text('#st-file-name')} === {J(name or os.path.basename(paths[0]))}", f'{os.path.basename(paths[0])} opened')


async def run_through(t):
    await t.click('#st-go')
    await t.need(f"!ST.S.job.running && {text('#st-c-todo')} === '0'", 'the end of the run')


# ---------------------------------------------------------------------------
# The parts
# ---------------------------------------------------------------------------
async def start(t):
    await t.open()
    await t.sees('the sample is on the screen', SCREEN, 'Will! Vart i helvete har du hållit hus?')
    t.check("in the site's header, with its title", await t.ev(text('header .title')), 'Svensk text')
    t.check('the menu leads home and to the other projects, not here', await t.ev(
        "['index', 'gitarr', 'svensk_text'].map(p => !!document.querySelector(`#menu a[href=\"./${p}.html\"]`))"), [True, True, False])
    t.check('and the footer', await t.ev("!!document.querySelector('footer .theme-toggle')"))
    t.check('what waits to be shown is not shown', await t.ev(
        "['st-drop', 'st-confirm', 'st-close', 'st-stop', 'st-progress', 'st-alert', 'st-eng-panel', 'st-rules-panel', 'st-times-panel', 'st-save-panel', 'st-replace', 'st-say',"
        " 'st-ways', 'st-list-empty', 'st-video', 'st-mute', 'st-full', 'st-tc', 'st-film-note', 'st-en-line'].filter(id => !document.getElementById(id) || document.getElementById(id).getClientRects().length)"), [])
    t.check('24 subtitles in 59 seconds', await t.ev(both(text('#st-file-name'), text('#st-file-meta'))), ['Sample scene', '24 subtitles · 00:59'])
    t.check('23 with something said, seven to look at, and no filter that would show nothing', await t.ev(COUNTS), [23, 7, None, None])
    t.check('Google in Chrome is chosen, its model not yet fetched', await t.settle(both("document.getElementById('st-eng-chrome').checked", text('#st-chrome-state')), [True, 'Ready to download']), [True, 'Ready to download'])
    t.check('the one thing to do next is to open a file', await t.ev("Array.from(document.querySelectorAll('.st-btn-go'), b => b.id).filter(id => id && document.getElementById(id).getClientRects().length)"), ['st-open'])
    t.check('nothing is wider than the window', await t.ev("document.documentElement.scrollWidth <= innerWidth && (c => c.scrollWidth <= c.clientWidth)(document.getElementById('st-content'))"))

    # The (i) panels.
    a = await t.ev('KvotInfo.audit()')
    t.check('every (i) has a text, and every text an (i)', [a['noTopic'], a['brokenMore'], a['inSummary'], a['slots'] == a['topics'] == a['buttons']], [[], [], [], True])
    bad = []
    for key in await t.ev("Object.keys(ST.TOPICS)"):
        await t.ev(f"KvotInfo.open({J(key)})")
        got = await t.settle(f"(p => !!p && p.getClientRects().length > 0 && p.textContent.length > 200)(document.getElementById('kvot-info-panel')) && KvotInfo.current() === {J(key)}", True)
        if got is not True:
            bad.append(key)
    t.check('each opens with something to say', bad, [])
    await t.key('Escape')
    await t.click('.st-card-h .info-btn')
    await t.sees('pressed, an (i) opens its own', 'KvotInfo.current()', 'translate')
    await t.key('Escape')
    await t.sees('and Esc closes it', "KvotInfo.current() || ''", '')

    # The two panels of the card stay until they are closed.
    for name, panel in (('translator', 'st-eng-panel'), ('style rules', 'st-rules-panel')):
        await t.click(f'[aria-controls="{panel}"]')
        t.check(f'the {name} open', await t.ev(both(there('#' + panel), f"document.querySelector('[aria-controls=\"{panel}\"]').getAttribute('aria-expanded')")), [True, 'true'])
    await t.click('#st-file-name')
    t.check('both stay when something else is pressed', await t.ev(both(there('#st-eng-panel'), there('#st-rules-panel'))), [True, True])
    await t.click('[aria-controls="st-eng-panel"]')
    t.check('and close by their button', await t.ev(both(there('#st-eng-panel'), there('#st-rules-panel'))), [False, True])

    # The theme.
    ink = "(c => { const x = c.getContext('2d').getImageData(2, Math.round(c.height / 2), 1, 1).data; return x[0] + x[1] + x[2]; })(document.getElementById('st-timeline'))"
    light = await t.ev(ink)
    await t.click('footer .theme-toggle')
    await t.sees('the theme changes', "document.documentElement.dataset.theme", 'dark')
    await t.sees('and the timeline is drawn anew in its colours', f'{ink} < {light} - 300')
    t.check('with no script error', t.errors, [])


async def sample(t):
    await t.open()
    t.check('subtitles 6 and 7 are one sentence, divided where Google would', await t.ev(both(sv(6), sv(7))),
            ['Om du hade svarat\ni telefonen bara en enda gång', 'hade vi inte behövt köra\nåtta mil för att leta efter dig.'])
    await t.click(act(1, 'st:keep'))
    await t.sees('Keep translates the door at once', both(sv(1), COUNTS), ['[dörren slår igen]', [24, 7, None, None]])
    await t.click(act(1, 'st:leave-out'))
    await t.sees('Leave out leaves it out', both(sv(1), COUNTS), ['Sound description, left out', [23, 7, None, None]])
    await t.click('#st-undo')
    await t.sees('and either can be taken back', sv(1), '[dörren slår igen]')
    await t.click('[aria-controls="st-rules-panel"]')
    await t.choose('#st-settings [name=sdh]', 'keep')
    await t.sees('"Translate them" brings in the sigh too', both(sv(1), sv(20), text('#st-c-all')), ['[dörren slår igen]', '(suckar) Du sålde pappas bil?', '24'])
    t.check('and the first step no longer says it removes them', await t.ev(text('#st-prep-desc')), 'Removes fillers (um, you know, like) and joins sentences that run over several subtitles.')
    await t.choose('#st-settings [name=sdh]', 'remove')
    await t.sees('"Leave them out" puts all of it back', both(sv(1), sv(20), COUNTS), ['Sound description, left out', 'Sålde du pappas bil?', [23, 7, None, None]])

    await t.choose('#st-settings [name=fillers]', False)
    await t.sees('fillers and all, when they are asked for', sv(3), 'Um, du vet… Jag blev uppehållen på jobbet.')
    await t.choose('#st-settings [name=fillers]', True)
    await t.sees('and out again', sv(3), 'Jag blev kvar på jobbet.')

    await t.choose('#st-settings [name=dash]', 'space')
    await t.sees('hyphens with a space', sv(4), '- Klockan två på natten?\n- Förlåt, okej?')
    await t.choose('#st-settings [name=dash]', 'nospace')
    await t.sees('and without', sv(4), '-Klockan två på natten?\n-Förlåt, okej?')
    await t.write('#st-settings [name=maxLen]', '30')
    await t.key('Enter')
    await t.sees('30 characters per line breaks the lines anew', both(sv(8), text('#st-rules-now')), ['Åkte ni in till stan?\nPå allvar?', '17 characters per second, 30 per line'])
    await t.write('#st-settings [name=maxLen]', 'many')
    await t.key('Enter')
    await t.sees('something that is no number is 42', both("document.querySelector('#st-settings [name=maxLen]').value", sv(8)), ['42', 'Åkte ni in till stan? På allvar?'])
    # A break of one's own is kept where it fits, and is not joined when the lines may be longer.
    await t.click(row(8, '.st-sv-text'))
    await t.key('a', CMD)
    await t.type('Åkte ni in')
    await t.key('Enter')
    await t.type('till stan? På allvar?')
    await t.key('Enter', CMD)
    await t.write('#st-settings [name=maxLen]', '30')
    await t.key('Enter')
    await t.sees('a break of your own stays where it fits', both(sv(8), sv(3)), ['Åkte ni in\ntill stan? På allvar?', 'Jag blev kvar på jobbet.'])
    await t.write('#st-settings [name=maxLen]', '42')
    await t.key('Enter')
    await t.sees('and when the lines may be longer again', both(sv(8), sv(7)), ['Åkte ni in\ntill stan? På allvar?', 'hade vi inte behövt köra\nåtta mil för att leta efter dig.'])
    await t.click('#st-undo')
    await t.choose('#st-settings [name=audience]', 'kids')
    await t.sees('for children more is too fast', f"[+{text('#st-c-attn')} > 7, {text('#st-rules-now')}]", [True, '13 characters per second, 42 per line'])
    await t.choose('#st-settings [name=audience]', 'adult')
    await t.sees('and for adults seven again', text('#st-c-attn'), '7')
    await t.choose('#st-settings [name=extend]', False)
    await t.sees('without the moment more, more is too fast', f"+{text('#st-c-attn')} > 7")
    await t.choose('#st-settings [name=extend]', True)
    t.check('none of it asked the translator', await t.ev(both(CALLS, '__tr.made')), [[], 0])
    t.check('with no script error', t.errors, [])


async def kept_at_once(t, what):
    """Whether the browser has it kept when the run ends, and not only some time later."""
    return await t.ev("new Promise(r => { const at = setInterval(() => { if (ST.S.job.running) return; clearInterval(at); r((localStorage.getItem('kvot-st-v1:project') || '').includes(%s)); }, 2); })" % J(what))


async def run(t):
    await t.open()
    await t.ev('__tr.hold = true')
    await t.click('#st-go')
    await t.need(f'{CALLS}.length > 0', 'the first request')
    await t.sees('a live run of the sample: Stop, the progress, and the state', both(STATE, there('#st-stop'), there('#st-progress'), there('#st-go')), ['Translating', True, True, False])
    await t.sees('the tab says how far it is', "/^\\d+% · Svensk text/.test(document.title)")
    t.check('it asked for the model on the click', await t.ev(both('__tr.made', text('#st-chrome-state'))), [1, 'Ready'])
    t.check('the rules that would change the English wait for it', await t.ev(
        f"[...['sdh', 'fillers', 'audience'].map(n => document.querySelector(`#st-settings [name=${{n}}]`).disabled), {text('#st-sdh-note')}]"),
        [True, True, False, 'Wait for the translation to finish, or stop it, to change this.'])
    await t.click(act(1, 'st:keep'))
    await t.sees('the door, kept while it goes, says it is on its way', sv(1), 'Translating…')
    await t.click('[data-on-click="st:join"]')
    await t.sees('joining has to wait, and says so', SAID, 'Wait for the translation to finish, or stop it, to do that.')
    await t.click(row(24, '.st-sv-text'))
    await t.type('Natti natti.')
    await t.key('Enter', CMD)
    await t.sees('a subtitle can be written while it goes', sv(24), 'Natti natti.')
    await t.click(row(7, '.st-sv-text'))
    await t.type('Då hade vi varit hemma nu.')
    await t.key('Enter', CMD)
    await t.sees('and half of a sentence that is asked for', sv(7), 'Då hade vi varit hemma nu.')
    await t.ev('__tr.go()')
    await t.need(f"!ST.S.job.running && {text('#st-alert')}.startsWith('Done.')", 'the end of the run')
    calls = await t.ev(CALLS)
    t.check('a sentence to a request, whole, and none asked for twice', [len(calls) == len(set(calls)), any('\n' in c for c in calls)], [True, False])
    t.check('the two halves of one together', "If you had answered your phone even once, we wouldn't have driven fifty miles looking for you." in calls)
    t.check('the fillers gone before it went', ['I got held up at work.' in calls, any(c.startswith('Um') for c in calls)], [True, False])
    t.check("the phrasebook's own not among them", ["Let's just call it a night." in calls, await t.ev(sv(23))], [False, 'Nu räcker det för i kväll.'])
    t.check('the door last, after the rest', [calls[-1], await t.ev(sv(1))], ['[door slams]', 'SV [door slams]'])
    t.check('two speakers, a hyphen each', await t.ev(sv(4)), "-SV At two in the morning?\n-SV I'm sorry, okay?")
    t.check('and what was written meanwhile is left alone, the other half translated', await t.ev(both(sv(24), sv(7), f"{sv(6)}.startsWith('SV If you had answered')")), ['Natti natti.', 'Då hade vi varit hemma nu.', True])
    t.check('the rules can be changed again', await t.ev("document.querySelector('#st-settings [name=sdh]').disabled"), False)
    t.check('the state, the title and the buttons are those of a finished film', await t.ev(both(STATE, 'document.title', there('#st-stop'), there('#st-progress'), there('#st-go'))),
            ['Done', 'Svensk text — kvot ab', False, False, False])
    n = await t.ev(text('#st-c-attn'))
    await t.sees('it says how many need a look', ALERT, f'Done. {n} subtitles need a look, mostly to shorten. Look at them')
    await t.click('#st-alert button')
    await t.sees('and leads to them', f"[ST.S.filter, {SHOWN}.length, {SHOWN}[0] === {SEL}]", ['attn', int(n), True])
    await opened(t, TEST_FILM)
    t.check('the sample is let go of without a question', await t.ev(ASKING), False)
    t.check('and the film shown whole, whatever the filter was', await t.ev(f'[ST.S.filter, {SHOWN}.length]'), ['all', 60])

    # A run while the tab is in the background, of a film with two made one before it.
    await opened(t, written('Miles.en.srt', in_a_row(['It is fifty miles to town.', 'I was at home.', 'Nobody saw you there.'])))
    await t.click(row(2, '.st-at'))
    await t.click('#st-now [data-on-click="st:join"]')
    await t.sees('two made one before there is any Swedish', both('ST.S.p.cues.length', STEPS), [2, 1])
    await t.ev("__tr.mt['It is fifty miles to town.'] = 'det är fem mil till stan.'; Object.defineProperty(document, 'hidden', { get: () => true, configurable: true })")
    await t.click('#st-go')
    t.check('when a run ends what it brought is kept, not some time after', await kept_at_once(t, 'SV Nobody saw you there.'))
    await t.sees('out of sight, the tab says that it is done', 'document.title', 'Done · Svensk text — kvot ab')
    await t.ev("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
    await t.sees('until it is looked at', 'document.title', 'Svensk text — kvot ab')
    await t.sees('an answer is mended: a capital as in the English, and the miles in kilometres', both(sv(1), sv(2)), ['Det är 80 km till stan.', 'SV I was at home. SV Nobody saw you there.'])
    await t.click(row(1, '.st-at'))
    await t.sees('and the panel says what was done to it', f"{text('#st-now')}.includes('Miles converted to km.')")
    t.check('the two made one before the run stay one, since the list as it was then has none of this', await t.ev(both(STEPS, "document.getElementById('st-undo').disabled")), [0, True])
    t.check('with no script error', t.errors, [])


async def stop(t):
    await with_film(t, translated=False)
    t.check('not translated: only that, and all of them', await t.ev(both(STATE, COUNTS)), ['Ready', [52, None, None, 52]])
    t.check('and the preview has the English until it is', await t.ev(both(SCREEN, "document.getElementById('st-sub').lang", text('#st-scr-empty'))), ["I don't know what you mean, Will.", 'en', 'Not translated yet'])
    await t.ev('__tr.hold = true')
    await t.click('#st-go')
    await t.need(f'{CALLS}.length > 0', 'the first request')
    await t.click('#st-stop')
    await t.sees('Stop says that it will', f"{text('#st-ptext')}.startsWith('Stopping after the current sentences…')")
    await t.ev('__tr.go()')
    await t.sees('and stops', ALERT, 'Stopped. Everything translated so far is kept. Press Resume to continue.')
    left = await t.ev("+document.getElementById('st-c-todo').textContent")
    t.check('with some done and the rest left', [await t.ev(both(STATE, text('#st-go'))), 0 < left < 52], [['Paused', 'Resume'], True])
    await t.click('#st-save-more')
    t.check('saving says what will be in English', (await t.ev(text('#st-save-info'))).startswith(f'{left} subtitles are not translated yet and will be saved in English.'))
    await t.key('Escape')
    await t.ev("__tr.calls.length = 0; __tr.fail = 'no more room'")
    # Everything the film says has been asked for already, and is not asked for twice.
    await t.click('#st-go')
    await t.sees('gone on with, it finishes from what it has', both(text('#st-c-todo'), CALLS, 'ST.S.job.running'), ['0', [], False])

    # Another film: the translator fails, and is asked for anew.
    other = written('Other.en.srt', in_a_row(['The first thing I saw was the sea.', 'The second thing was the boat.', 'It was not there.']))
    await opened(t, other, unsaved=True)
    await t.click('#st-go')
    await t.sees('a translator that fails says why, and what to do', ALERT, 'Translation stopped: no more room. Press Resume to try again.')
    t.check('nothing is lost by it', await t.ev(both(text('#st-c-todo'), STATE)), ['3', 'Ready'])
    made = await t.ev('__tr.made')
    await t.ev("__tr.fail = ''; __tr.mt['It was not there.'] = ' '")
    await t.click('#st-go')
    await t.sees('tried again, it goes', both(sv(1), sv(2), 'ST.S.job.running'), ['SV The first thing I saw was the sea.', 'SV The second thing was the boat.', False])
    t.check('with a translator asked for anew', await t.ev('__tr.made'), made + 1)
    t.check('the one it gave nothing for says so', await t.ev(both(sv(3), ALERT, text(row(3, '.st-issue')))),
            ['Not translated. Press Resume to try again, or type it here.', '1 subtitle was not translated. Press Resume to try again.', 'Not translated. The translator gave nothing back for it.'])
    await t.ev("delete __tr.mt['It was not there.']")
    await t.click('#st-go')
    await t.sees('and Resume asks for that one alone', both(sv(3), text('#st-c-todo'), f'{CALLS}.slice(-1)'), ['SV It was not there.', '0', ['It was not there.']])
    t.check('with no script error', t.errors, [])


# What a tab behind another one is for the page: out of sight, and a timer comes a second late or a minute. Here none comes.
BEHIND = "window.__timer = window.setTimeout; window.setTimeout = () => 1e9; Object.defineProperty(document, 'hidden', { get: () => true, configurable: true })"
IN_FRONT = "window.setTimeout = window.__timer; delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))"
# In place of the open model, which is 105 MB: it answers "SV " and the sentence, or what it is told to, and keeps the page busy for __busy ms.
OPEN_MODEL = """ST.S.opus.state = 'ready'; window.__asked = []; window.__says = {}; window.__busy = 0;
  ST.S.opus.pipe = async s => { __asked.push(s); const e = performance.now() + __busy; while (performance.now() < e); return [{ translation_text: __says[s] || 'SV ' + s }]; }"""


async def behind(t):
    await with_film(t, translated=False)
    await t.ev(BEHIND)
    await t.click('#st-go')
    await t.sees('behind another tab a run waits for no timer', both('ST.S.job.running', f'{COUNTS}[3]', 'document.title'), [False, None, 'Done · Svensk text — kvot ab'])
    await t.ev(IN_FRONT)

    # The open model: the same, and what it adds that nobody said.
    await opened(t, written('Open.en.srt', in_a_row(['I was at home.', 'Nobody saw you there.', 'It rained all night.'])), unsaved=True)
    await t.ev(OPEN_MODEL)
    await t.ev("__says['I was at home.'] = '- Jag var hemma..'; __says['Nobody saw you there.'] = 'Ingen såg dig där. - Nej.'")
    await t.click('[aria-controls="st-eng-panel"]')
    await t.click('#st-eng-opus')
    await t.sees('the open model chosen', both(text('#st-eng-now'), text('#st-opus-state')), ['Open model', 'Ready'])
    await t.ev(BEHIND)
    await t.click('#st-go')
    await t.sees('nor does the open model, asked a sentence at a time', both('ST.S.job.running', '__asked'), [False, ['I was at home.', 'Nobody saw you there.', 'It rained all night.']])
    await t.ev(IN_FRONT)
    await t.sees('its hyphen, its second full stop and the reply it made up are taken away', both(sv(1), sv(2), sv(3)), ['Jag var hemma.', 'Ingen såg dig där.', 'SV It rained all night.'])

    # It works in the page's own thread, so between two sentences the page has to come to what is pressed. The film
    # takes 16 seconds, for a press to come in time on a machine at work too.
    await opened(t, written('Long.en.srt', in_a_row([f'I counted {n} boats that day.' for n in range(100, 500)])), unsaved=True)
    await t.ev('__busy = 40; __asked.length = 0')
    await t.click('#st-go')
    await t.click('#st-stop')
    await t.sees('Stop is heard between two of its sentences', both('ST.S.job.running', STATE), [False, 'Paused'])
    t.check('with some of the film done and the rest left', await t.ev(f"(n => n > 0 && n < 400 && n + __asked.length === 400)(+{text('#st-c-todo')})"))
    t.check('with no script error', t.errors, [])


async def work(t):
    await with_film(t, translated=False)
    t.check('52 subtitles, 8 sound descriptions left out', await t.ev(text('#st-intro')), '52 subtitles, plus 8 sound descriptions left out.')
    t.check('what is next is to translate it', await t.ev(both(text('#st-go'), "document.getElementById('st-go').classList.contains('st-btn-go')", "document.getElementById('st-open').classList.contains('st-btn-go')")), ['Translate', True, False])
    await run_through(t)
    t.check('five sentences are asked for once each, though the film says them again and again', sorted(await t.ev(CALLS)), sorted(k for k in GOOGLE if 'HOPE' not in k and '[' not in k))
    t.check('the speaker, the sentence over two, the italics and the filler', await t.ev(both(sv(3), sv(4), sv(5), sv(7))),
            ['Du vet precis vad jag menar,', 'och du vet det.', 'Lämna ett meddelande efter tonen.', 'Vi måste prata om pengarna.'])
    t.check('a name stays and an answer is from the phrasebook', await t.ev(sv(6)), '-Will?\n-Ja?')
    t.check('the list is up to date when the run ends', await t.ev("document.querySelectorAll('#st-list .st-sv-text.st-muted').length"), 8)
    t.check('nothing needs a look, and what is next is to save it', await t.ev(both(ALERT, "document.getElementById('st-save').classList.contains('st-btn-go')")), ['Done. Every subtitle is within the limits.', True])

    await t.click('#st-save')
    await t.need('__saved.length === 1', 'the file')
    name, raw = await t.ev("[__saved[0].name, __saved[0].bytes]")
    raw = base64.b64decode(raw)
    t.check('saved under a Swedish name, in UTF-8 with a BOM and Windows line ends', [name, raw[:3] == b'\xef\xbb\xbf', b'\r\n' in raw and b'\n' not in raw.replace(b'\r\n', b'')], ['Test.Film.sv.srt', True, True])
    body = raw[3:].decode('utf-8')
    t.check('from the first subtitle, numbered 1', body.split('\r\n')[:3], ['1', '00:00:01,000 --> 00:00:03,300', 'Jag vet inte vad du menar, Will.'])
    t.check('all 52 of them, the italics back on', [body.count(' --> '), '<i>Lämna ett meddelande efter tonen.</i>' in body], [52, True])
    t.check('it says where it went', await t.ev(SAID), 'Saved Test.Film.sv.srt to your downloads.')

    await t.click(row(30, '.st-at'))
    await t.sees('a subtitle is chosen', SEL, 30)
    await t.ev('ST.saveNow()')
    await t.reload()
    await t.sees('after a reload the work is there, at the same subtitle', both(text('#st-file-name'), COUNTS, SEL, sv(3)), ['Test.Film.en.srt', [52, 0, None, None], 30, 'Du vet precis vad jag menar,'])

    # After the translation, a change of what is translated is seen to at once.
    await t.ev(f'Object.assign(__tr.mt, {J(GOOGLE)})')
    await t.click(act(2, 'st:keep'))
    await t.sees('Keep translates a sound description at once', both(sv(2), CALLS), ['[telefonen ringer]', ['[phone ringing]']])
    await t.click(act(2, 'st:leave-out'))
    await t.sees('Leave out leaves it out', sv(2), 'Sound description, left out')
    await t.click(act(2, 'st:keep'))
    await t.sees('and Keep has its Swedish still', both(sv(2), f'{CALLS}.length'), ['[telefonen ringer]', 1])
    await t.click(act(2, 'st:leave-out'))
    await t.ev('ST.saveNow()')
    await t.reload()
    await t.click(act(2, 'st:keep'))
    await t.sees('after a reload too', both(sv(2), CALLS), ['[telefonen ringer]', []])
    await t.ev(f'Object.assign(__tr.mt, {J(GOOGLE)});')
    await t.click(row(11, '.st-sv-text'))
    await t.key('a', CMD)
    await t.type('Det vet du mycket väl,')
    await t.key('Enter', CMD)
    await t.click('[aria-controls="st-rules-panel"]')
    await t.choose('#st-settings [name=sdh]', 'keep')
    await t.sees('"Translate them" translates what it changes, the labels with it', both(sv(3), sv(4), sv(10), COUNTS), ['HOPE: Du vet precis vad jag menar,', 'och du vet det.', '[telefonen ringer]', [60, 0, 1, None]])
    t.check('and only that', await t.ev(CALLS), ['HOPE: You know exactly what I mean, and you know it.', '[phone ringing]'])
    await t.click(row(11, '.st-at'))
    await t.sees('what you wrote yourself stays, and says that its English is another', both(sv(11), en(11), f"{text('#st-now')}.includes('The English changed with the setting for sound descriptions. Check the Swedish.')"),
                 ['Det vet du mycket väl,', 'HOPE: You know exactly what I mean,', True])
    await t.choose('#st-settings [name=sdh]', 'remove')
    await t.sees('"Leave them out" takes them out, the kept one too', both(sv(2), sv(3), COUNTS), ['Sound description, left out', 'Du vet precis vad jag menar,', [52, 0, 1, None]])
    await t.choose('#st-settings [name=fillers]', False)
    await t.sees('with the fillers in, those sentences are asked for anew', both(sv(7), f'{CALLS}.slice(-1)'), ['SV Um, we need to talk about the money.', ['Um, we need to talk about the money.']])
    await t.click('#st-close')
    await t.sees('closed with nothing unsaved but these', ASKING)
    await t.click('#st-confirm-other')
    await t.sees('the sample is back', both(text('#st-file-name'), "localStorage.getItem('kvot-st-v1:project')"), ['Sample scene', None])
    t.check('with no script error', t.errors, [])


async def look(t):
    await t.open()
    await t.click('[data-f="attn"]')
    await t.sees('the seven to look at, the first of them chosen', both(SHOWN, SEL), [[6, 7, 9, 12, 13, 15, 22], 6])
    t.check('what is wrong with it, and a shorter wording that fits', await t.ev(both(text(row(6, '.st-issue')), text(row(6, '.st-short')))),
            ['A little fast: 4 characters too many for 2.5 s.', 'Shorter Om du hade svarat i telefonen bara en enda gång'])
    t.check('one that does not fit says so', await t.ev(text(row(9, '.st-short .st-lbl'))), 'Shorter, still 4 too many')
    t.check('one kind of trouble only, so no kinds to choose', await t.ev(both(there('#st-kinds'), KINDS)), [False, []])
    ways = ['Use the shorter wording that fits', 'Borrow ¼ second from the one beside: 2 fewer', 'Quick readers, 20 characters per second: 4 fewer']
    t.check('three ways to deal with many at once', await t.ev(WAYS), ways)

    # Each way does what it promises.
    await t.click('[data-on-click="st:borrow"]')
    await t.sees('borrowing settles the two it promised', both(COUNTS, SAID), [[23, 5, None, None], 'A subtitle that is too fast now borrows up to ¼ second from the one beside it. It is one of the style rules.'])
    t.check('and is a style rule from then on', await t.ev(both("document.querySelector('#st-settings [name=borrow]').checked", f'{WAYS}.length')), [True, 2])
    await t.ev("ST.toggle('st-rules-panel', true)")
    await t.choose('#st-settings [name=borrow]', False)
    await t.sees('seven again without it', COUNTS, [23, 7, None, None])
    await t.click('[data-on-click="st:quick"]')
    await t.sees('quick readers settle the four they promised', both(COUNTS, SAID), [[23, 3, None, None], 'The limit is now 20 characters per second. It is one of the style rules.'])
    await t.choose('#st-settings [name=audience]', 'adult')
    await t.sees('and seven again', both(COUNTS, WAYS), [[23, 7, None, None], ways])
    await t.click('[data-on-click="st:shorter-all"]')
    await t.sees('the shorter wording that fits is taken', both(sv(6), COUNTS, SAID), ['Om du hade svarat bara en enda gång', [23, 6, 1, None], '1 subtitle shortened. It is under Edited. Undo'])
    await t.click('#st-say button')
    await t.sees('and given back', both(sv(6), COUNTS, SAID), ['Om du hade svarat\ni telefonen bara en enda gång', [23, 7, None, None], 'Undone: a shorter wording of 6.'])
    await t.click(row(6, '.st-sv-text'))
    await t.key('a', CMD)
    await t.type('Hade du svarat en gång')
    await t.click('[data-on-click="st:shorter-all"]')
    await t.sees('but not in the place of what is being typed', both(sv(6), 'ST.S.editing', COUNTS), ['Hade du svarat en gång', 0, [23, 6, 1, None]])
    await t.click('#st-undo')
    await t.sees('which can be taken back', COUNTS, [23, 7, None, None])

    # One at a time.
    await t.click(act(6, 'st:shorter'))
    await t.sees('Use it, and on to the next', both(sv(6), SEL, SHOWN), ['Om du hade svarat bara en enda gång', 7, [7, 9, 12, 13, 15, 22]])
    await t.click(act(7, 'st:fine'))
    await t.sees('OK as it is, and on to the next', both(SEL, SHOWN), [9, [9, 12, 13, 15, 22]])
    await t.click('[data-f="edited"]')
    await t.sees('Edited has the shortened one, with what was taken out', both(SHOWN, SEL, text(row(6, '.st-short')), text(row(6, 'del'))), [[6], 6, 'Changed Om du hade svarat i telefonen bara en enda gång', 'i telefonen'])
    await t.click(act(6, 'st:put-back'))
    await t.sees('Put back puts it back, and Edited has nothing more', both(sv(6), SHOWN, text('#st-list-empty')), ['Om du hade svarat\ni telefonen bara en enda gång', [], 'You have not changed any subtitle.'])
    await t.click('[data-f="all"]')
    await t.sees('and goes, being empty, when it is left', COUNTS, [23, 6, None, None])
    await t.click(row(7, '.st-at'))
    await t.sees('the one said to be all right says what it is all right about', text(row(7, '.st-issue')), 'A little fast: 8 characters too many for 2.8 s. All right as it is.')
    await t.click(act(7, 'st:again'))
    await t.sees('and can be looked at again', both(COUNTS, sv(7)), [[23, 7, None, None], 'hade vi inte behövt köra\nåtta mil för att leta efter dig.'])

    # All right as it is holds until the Swedish is another.
    await t.click(act(7, 'st:fine'))
    await t.sees('all right as it is', COUNTS, [23, 6, None, None])
    await t.click(row(7, '.st-sv-text'))
    await t.type(' Hela natten.')
    await t.key('Enter', CMD)
    await t.sees('with its Swedish changed it is looked at anew', f'ST.S.qa[6].fine || !ST.needsLook(ST.S.p.cues[6])', False)
    t.check('with no script error', t.errors, [])


async def kinds(t):
    said = {
        'How are you today?': 'Hur mår du i dag?', 'I have 25 cats and a dog.': 'Jag har katter och en hund.', 'Where is Red Carter now?': 'Var är Red Carter nu?', 'I saw Red there.': 'Jag såg Red där.',
        'Red, come here at once.': 'Röd, kom hit genast.', 'We gave Red the money.': 'Vi gav rött pengarna.', 'What is this thing you have there?': 'What is this thing you have there?',
        'He is six feet tall.': 'Han är sex fot lång.', 'Meet me at 3:30.': 'Möt mig halv nio.', 'This is said much too fast for anybody to read it.': 'Det här sägs alldeles för fort för att någon ska hinna läsa det.',
        "That's all.": 'Det var allt.', 'Red Carter!': '', 'We walked home along the river when the rain had stopped.': 'Vi gick hem till fots längs ån sedan regnet hade slutat.',
    }
    cues = in_a_row(list(said), each=3000)
    cues[9] = (cues[9][0], cues[9][0] + 1500, cues[9][2])
    cues[10] = (cues[9][1] + 100, cues[9][1] + 9100, cues[10][2])
    cues[11] = (cues[10][1] + 300, cues[10][1] + 2300, cues[11][2])
    cues[12] = (cues[11][1] + 300, cues[11][1] + 2400, cues[12][2])
    await with_film(t, written('Kinds.en.srt', cues), answers=said)
    t.check('a name translated as a word is put back where it is sure which word it was', await t.ev(sv(5)), 'Red, kom hit genast.')
    await t.click('[data-f="attn"]')
    await t.sees('the kinds of what is wrong, each with how many', KINDS, ['Too fast 2', 'Not Swedish 1', 'Name 1', 'Number or time 2', 'Measure 1', 'Too long or short a time 1'])
    t.check('and the eight; two names, the same in both languages, are not left in English', await t.ev(SHOWN), [2, 6, 7, 8, 9, 10, 11, 13])
    t.check('each says what it is', await t.ev(f"{SHOWN}.map(n => document.querySelector(`.st-row[data-n=\"${{n}}\"] .st-issue`).textContent)"), [
        'Check the number 25.', 'The name Red is not in the Swedish.', 'Looks untranslated.', '6 feet is about 1.8 metres.',
        'Check the time 3:30.', 'Too fast to read: 38 characters too many for 1.5 s.', '9.0 s on screen. The limit is 7.', 'A little fast: 3 characters too many for 3.1 s.'])
    t.check('a wording that is one character shorter is not worth offering', await t.ev(there(row(13, '.st-short'))), False)
    await t.click('[data-k="num"]')
    await t.sees('one kind alone', both(SHOWN, SEL, "document.querySelector('[data-k=num]').getAttribute('aria-pressed')"), [[2, 9], 2, 'true'])
    await t.key('n')
    await t.sees('and N goes on within it', SEL, 9)
    await t.click('[data-k="num"]')
    await t.sees('pressed again, all kinds', SHOWN, [2, 6, 7, 8, 9, 10, 11, 13])
    t.check('with no script error', t.errors, [])


async def edit(t):
    await t.open()
    await t.click(row(8, '.st-sv-text'))
    await t.sees('a press on the Swedish opens it, the cursor at its end', f"[{FOCUS}, document.activeElement.value, document.activeElement.selectionStart]", ['row 8 editor', 'Åkte ni in till stan? På allvar?', 32])
    t.check('with how much more there is room for', await t.ev(text('.st-meter')), '3 characters to spare15.232')
    await t.type(' Verkligen?')
    await t.sees('as it is typed the count and the preview follow', both(text('.st-meter b'), SCREEN), ['1 character too many', 'Åkte ni in till stan? På allvar? Verkligen?'])
    await t.key('Escape')
    await t.sees('Esc leaves it as it was', both(sv(8), FOCUS, STEPS, SCREEN), ['Åkte ni in till stan? På allvar?', 'row 8', 0, 'Åkte ni in till stan? På allvar?'])

    await t.key('Enter')
    await t.sees('Enter on a row opens it', FOCUS, 'row 8 editor')
    await t.ev("for (const key of ['Escape', 'Enter']) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))")
    t.check('closed and opened again at once, it stays open', await t.ev(f'new Promise(r => setTimeout(() => r({FOCUS}), 200))'), 'row 8 editor')
    await t.type(' Eller?')
    await t.click('#st-q')
    await t.sees('left for something else on the page, it is saved', both(sv(8), FOCUS), ['Åkte ni in till stan? På allvar? Eller?', 'st-q'])
    await t.click('#st-undo')
    await t.click(row(8, '.st-sv-text'))
    await t.key('a', CMD)
    await t.type('Åkte ni in till stan?')
    await t.click(row(10, '.st-at'))
    t.check('a press on another row saves it before anything else', await t.ev(sv(8)), 'Åkte ni in till stan?')
    await t.sees('and does what it was for', both(sv(8), SEL, COUNTS), ['Åkte ni in till stan?', 10, [23, 7, 1, None]])
    await t.click('#st-undo')
    await t.sees('Undo takes it back and goes there', both(sv(8), SEL, COUNTS, SAID), ['Åkte ni in till stan? På allvar?', 8, [23, 7, None, None], 'Undone: the edit of 8.'])
    t.check('which is then the one chosen, and the only one', await t.ev(CHOSEN), [8])
    await t.click('#st-redo')
    await t.sees('Redo makes it again', both(sv(8), SAID), ['Åkte ni in till stan?', 'Done again: the edit of 8.'])
    t.check('the panel has what it was translated as', await t.ev(text('#st-now .st-was-t')), 'Åkte ni in till stan? På allvar?')
    await t.click('#st-now [data-on-click="st:put-back-now"]')
    await t.sees('and puts it back', both(sv(8), COUNTS), ['Åkte ni in till stan? På allvar?', [23, 7, None, None]])

    # Two lines, by Enter; a hyphen each makes two speakers.
    await t.click(row(17, '.st-sv-text'))
    await t.key('a', CMD)
    await t.type('- Får du en bonus?')
    await t.key('Enter')
    await t.type('– Ja...')
    await t.click('[data-on-click="st:edit-save"]')
    await t.sees('Save writes it in the house style', sv(17), '-Får du en bonus?\n-Ja…')
    await t.sees('and stays there, since nothing was wrong with it', FOCUS, 'row 17')
    await t.click('#st-undo')
    await t.sees('taken back, it could be made again', both(sv(17), "document.getElementById('st-redo').disabled"), ['Jag får faktiskt en bonus.', False])
    await t.click(row(10, '.st-sv-text'))
    await t.type(' Eller?')
    await t.key('Enter', CMD)
    await t.sees('but not after another change', both(f"{sv(10)}.endsWith(' Eller?')", "document.getElementById('st-redo').disabled"), [True, True])
    await t.click('#st-undo')

    # Going through what needs a look.
    await t.click(row(12, '.st-sv-text'))
    await t.key('a', CMD)
    await t.type('Inget. Bara en kontroll.')
    await t.key('Enter', CMD)
    await t.sees('where one was wrong, saving opens the next that is', both(sv(12), FOCUS, SEL), ['Inget. Bara en kontroll.', 'row 13 editor', 13])
    await t.key('Escape')
    await t.click(row(5, '.st-sv-text'))
    await t.key('a', CMD)
    await t.key('Backspace')
    await t.key('Enter', CMD)
    await t.sees('emptied, a subtitle is left out', both(sv(5), text('#st-scr-empty')), ['Left out', 'Left out'])
    await t.click('#st-undo')
    await t.sees('and back', sv(5), 'Mamma har ringt dig hela natten.')

    # The English.
    await t.ev("__tr.mt['Did you all drive into town?'] = 'Körde ni in till stan allihop?'")
    await t.click(row(8, '.st-at'))
    await t.click('#st-now [data-on-click="st:en-edit"]')
    await t.sees('the English opens too', both("document.activeElement.className", "document.activeElement.value", text('#st-now .st-btn-go')), ['st-en-ta', 'You guys drove into the city? Seriously?', 'Translate it'])
    await t.key('Escape')
    await t.sees('and Esc leaves it', both(there('.st-en-ta'), en(8)), [False, 'You guys drove into the city? Seriously?'])
    before = await t.ev(STEPS)
    await t.click('#st-now [data-on-click="st:en-edit"]')
    await t.key('a', CMD)
    await t.type('Did you all drive into town? Seriously?')
    await t.click('[data-on-click="st:en-save"]')
    await t.sees('another English is translated at once', both(en(8), sv(8), CALLS), ['Did you all drive into town? Seriously?', 'Körde ni in till stan allihop? Seriöst?', ['Did you all drive into town?']])
    await t.sees('as one step', STEPS, before + 1)
    await t.click('#st-undo')
    await t.sees('and one Undo has both back', both(en(8), sv(8)), ['You guys drove into the city? Seriously?', 'Åkte ni in till stan? På allvar?'])
    await t.click('#st-redo')
    await t.sees('as has one Redo, with nothing to ask the translator for', both(en(8), sv(8), 'ST.S.job.running', f'{CALLS}.length'), ['Did you all drive into town? Seriously?', 'Körde ni in till stan allihop? Seriöst?', False, 1])
    t.check('with no script error', t.errors, [])


async def leave(t):
    said = ['Subtitles by somebody\nwww.example.com', 'Where were you last night?', 'You know exactly what I mean,', 'and you know it.', '[phone ringing]', 'We need to talk about the money.', '[sighs] Nobody saw you there.', 'Downloaded from\nEXAMPLE.ORG']
    advert, sound, out, intro = 'Advert or credit, left out', 'Sound description, left out', 'Left out', text('#st-intro')
    this, that, asked = '#st-now [data-on-click="st:leave-out-now"]', '#st-now [data-on-click="st:keep-now"]', f'{CALLS}.length'
    await with_film(t, written('Fetched.en.srt', in_a_row(said)))
    t.check('what is not from the film is left out as sounds are, and not asked for', await t.ev(both(sv(1), sv(5), sv(8), en(1), intro, CALLS)), [
        advert, sound, advert, said[0], '5 subtitles, plus 1 sound description and 2 adverts or credits left out.',
        ['Where were you last night?', 'You know exactly what I mean, and you know it.', 'We need to talk about the money.', 'Nobody saw you there.']])
    await t.click(act(1, 'st:keep'))
    await t.sees('Keep brings one back, translated', both(f"{sv(1)}.replace('\\n', ' ')", intro), ['SV Subtitles by somebody www.example.com', '6 subtitles, plus 1 sound description and 1 advert or credit left out.'])
    await t.click('[aria-controls="st-rules-panel"]')
    await t.choose('#st-settings [name=sdh]', 'keep')
    await t.sees('the setting for sounds is about sounds alone', both(sv(5), sv(8)), ['[telefonen ringer]', advert])
    await t.click(act(8, 'st:keep'))
    await t.sees('and an advert can be kept with the sounds in', f"{sv(8)}.slice(0, 13)", 'SV Downloaded')
    await t.click(act(8, 'st:leave-out'))
    await t.sees('and left out', sv(8), advert)
    await t.choose('#st-settings [name=sdh]', 'remove')
    await t.sees('and lets the advert stay that was kept', both(sv(5), f"{sv(1)}.slice(0, 12)"), [sound, 'SV Subtitles'])
    await t.click(act(1, 'st:leave-out'))
    await t.sees('till Leave out in its row', sv(1), advert)

    # Any other one, by the button for the one that is chosen.
    await t.click(row(7, '.st-at'))
    n = await t.ev(asked)
    await t.click(this)
    await t.sees('any subtitle can be left out, and the keyboard is where it can be had back', both(sv(7), text('#st-scr-empty'), SEL, FOCUS, intro), [
        out, out, 7, 'st:keep-now', '4 subtitles, plus 1 sound description, 2 adverts or credits and 1 subtitle left out.'])
    await t.choose('#st-settings [name=sdh]', 'keep')
    await t.choose('#st-settings [name=sdh]', 'remove')
    await t.sees('no setting brings it back', both(sv(5), sv(7)), [sound, out])
    await t.click('#st-save')
    await t.need('__saved.length === 1', 'the file')
    body = base64.b64decode(await t.ev('__saved[0].bytes')).decode('utf-8')
    t.check('the file is without them all', [body.count(' --> '), 'Nobody' in body, 'xample' in body, 'pengarna' in body], [4, False, False, True])
    await t.ev(f"document.querySelector({J(that)}).focus()")
    await t.key('Enter')
    await t.sees('Keep it brings it back as it was, and the keyboard is on it', both(sv(7), en(7), FOCUS), ['SV Nobody saw you there.', 'Nobody saw you there.', 'row 7'])
    t.check('with nothing to ask for but the sound', await t.ev(f'{CALLS}.slice({n})'), [])
    await t.click('#st-undo')
    await t.sees('Undo leaves it out again', both(sv(7), SAID), [out, 'Undone: subtitle 7 kept.'])
    await t.click('#st-undo')
    await t.sees('and once more has it back', both(sv(7), SAID), ['SV Nobody saw you there.', 'Undone: subtitle 7 left out.'])

    # What is typed in an open field was typed before the press.
    await t.click(row(3, '.st-sv-text'))
    await t.key('a', CMD)
    await t.type('Det vet du,')
    await t.click(this)
    await t.sees('left out with its field open, it is what was typed that is left out', both(sv(3), 'ST.S.editing', 'ST.S.hist.back.slice(-2).map(s => s.label)'), [out, 0, ['the edit of 3', 'subtitle 3 left out']])
    await t.click('#st-undo')
    await t.sees('and comes back', sv(3), 'Det vet du,')
    await t.click(row(3, '.st-sv-text'))
    await t.type(' tror jag,')
    await t.click('#st-now [data-on-click="st:put-back-now"]')
    await t.sees('Put back puts the translation back, the field open or not', both(sv(3), 'ST.S.editing', FOCUS), ['Du vet precis vad jag menar,', 0, 'row 3'])

    # A sound that is kept and made one with what is said follows the setting again.
    await t.click(act(5, 'st:keep'))
    await t.click(row(5, '.st-at'))
    await t.click('#st-now [data-on-click="st:join"]')
    await t.sees('a sound kept, and joined with what is said after it', en(5), '[phone ringing] We need to talk about the money.')
    await t.choose('#st-settings [name=sdh]', 'keep')
    await t.choose('#st-settings [name=sdh]', 'remove')
    await t.sees('goes with the others', en(5), 'We need to talk about the money.')

    # Before there is anything to leave out.
    await opened(t, written('Another.en.srt', in_a_row(['He never told me that.', 'This one is of no use.', 'She was in Rome.'])), unsaved=True)
    await t.ev('__tr.calls.length = 0')
    await t.click(row(2, '.st-at'))
    await t.click(this)
    await run_through(t)
    t.check('left out before the translation, it is not asked for', await t.ev(both(sv(2), CALLS)), [out, ['He never told me that.', 'She was in Rome.']])
    await t.click(that)
    await t.sees('and kept after it, it is, at once and alone', both(sv(2), f'{CALLS}.slice(2)'), ['SV This one is of no use.', ['This one is of no use.']])

    # In Swedish by itself there is no English to show what it was.
    await t.click('#st-close')
    await t.click('#st-confirm-other')
    await opened(t, written('Hel.sv.srt', SWEDISH))
    await t.click(row(1, '.st-at'))
    await t.click(this)
    await t.sees('in a Swedish file by itself it is struck out where it stands', both(sv(1), f"getComputedStyle(document.querySelector({J(row(1, '.st-sv-text'))})).textDecorationLine", f"{intro}.split('.')[0]"),
                 ['Var var du i går kväll?', 'line-through', '6 subtitles, in Swedish already, plus 1 subtitle left out'])
    await t.click('#st-save')
    await t.need('__saved.length === 2', 'the file')
    body = base64.b64decode(await t.ev('__saved[1].bytes')).decode('utf-8')
    t.check('and not in the file', [body.count(' --> '), 'Var var du' in body], [6, False])
    await t.click(that)
    await t.sees('kept, it is there', both(sv(1), COUNTS), ['Var var du i går kväll?', [7, 0, None, None]])
    t.check('with no script error', t.errors, [])


async def english(t):
    async def change(n, said):
        await t.click(row(n, '.st-at'))
        await t.click('#st-now [data-on-click="st:en-edit"]')
        await t.key('a', CMD)
        await t.type(said)
        await t.click('[data-on-click="st:en-save"]')

    async def held(do, calls=1):
        """Does it while the translator keeps its answers."""
        await t.ev('__tr.hold = true; __tr.calls.length = 0')
        await do
        await t.need(f'{CALLS}.length === {calls}', 'what is asked')
    still = 'ST.S.job.running'

    # Before there is any Swedish.
    await with_film(t, translated=False, answers={**GOOGLE, 'You know exactly what I mean, and so does he.': 'Du vet precis vad jag menar, och det gör han med.'})
    await change(4, 'and so does he.')
    t.check('changed before the translation, it is not asked for by itself', await t.ev(both(en(4), CALLS, STEPS, STATE)), ['and so does he.', [], 1, 'Ready'])
    await run_through(t)
    await t.sees('it goes with the rest', both(sv(3), sv(4)), ['Du vet precis vad jag menar,', 'och det gör han med.'])
    await t.click('#st-undo')
    await t.sees('taken back after that, the whole sentence is translated as it was', both(still, en(4), sv(3), sv(4)), [False, 'and you know it.', 'Du vet precis vad jag menar,', 'och du vet det.'])
    await t.click('#st-redo')
    await t.sees('and made again, as it was changed', both(still, en(4), sv(3), sv(4)), [False, 'and so does he.', 'Du vet precis vad jag menar,', 'och det gör han med.'])

    # While the translator is at it.
    await held(change(1, 'You went to the sea?'))
    await change(1, 'You went to the lake?')
    await t.ev('__tr.go()')
    await t.sees('changed twice, it is the second that is translated', both(still, en(1), sv(1)), [False, 'You went to the lake?', 'SV You went to the lake?'])
    await t.click('#st-undo')
    await t.sees('one step back it is the first, and that is', both(still, en(1), sv(1)), [False, 'You went to the sea?', 'SV You went to the sea?'])
    await t.click('#st-redo')
    await t.sees('and forward the second', both(still, en(1), sv(1)), [False, 'You went to the lake?', 'SV You went to the lake?'])
    await held(change(1, 'You went to the moon?'))
    await t.click('#st-undo')
    await t.sees('taken back while it is asked for, it has its Swedish back at once', both(still, en(1), sv(1)), [True, 'You went to the lake?', 'SV You went to the lake?'])
    await t.ev('__tr.go()')
    await t.sees('and the answer that comes then changes nothing', both(still, en(1), sv(1), "document.getElementById('st-redo').disabled"), [False, 'You went to the lake?', 'SV You went to the lake?', False])
    await t.click('#st-redo')
    await t.sees('made again, it has one', both(still, en(1), sv(1)), [False, 'You went to the moon?', 'SV You went to the moon?'])

    # Something else done and taken back meanwhile, and a sound description.
    await held(change(1, 'You went to the stars?'))
    await t.click(row(5, '.st-sv-text'))
    await t.type(' Snälla.')
    await t.key('Enter', CMD)
    await t.sees('another one is edited meanwhile', sv(5), 'Lämna ett meddelande efter tonen. Snälla.')
    await t.click('#st-undo')
    await t.ev('__tr.go()')
    await t.sees('the run ends', both(still, sv(1), sv(5)), [False, 'SV You went to the stars?', 'Lämna ett meddelande efter tonen.'])
    await t.click('#st-redo')
    await t.sees('and what was taken back while it ran can be made again', sv(5), 'Lämna ett meddelande efter tonen. Snälla.')
    await t.click('#st-undo')
    await t.click('#st-undo')
    await t.sees('then the two of them back, one step each', both(en(1), sv(1), sv(5)), ['You went to the moon?', 'SV You went to the moon?', 'Lämna ett meddelande efter tonen.'])
    await held(t.click(act(2, 'st:keep')))
    await t.click('#st-undo')
    await t.ev('__tr.go()')
    await t.sees('a sound description kept and let go of again stays out', both(still, sv(2)), [False, 'Sound description, left out'])
    await t.click('#st-redo')
    await t.sees('and kept again it is translated', both(still, sv(2)), [False, '[telefonen ringer]'])

    # A sentence over two subtitles, made two sentences and then one again.
    await held(change(19, 'You know it.'), 2)
    t.check('the other half of a sentence waits for a Swedish of its own', await t.ev(both(sv(19), sv(20))), ['Translating…', 'Translating…'])
    await t.ev('__tr.go()')
    await t.sees('and has it', both(still, sv(19), sv(20)), [False, 'SV You know it.', 'SV and you know it.'])
    await held(change(19, 'You know what I mean,'))
    t.check('one with it again, it waits too', await t.ev(both(sv(19), sv(20))), ['Translating…', 'Translating…'])
    await t.ev('__tr.go()')
    await t.sees('and they are translated as one', both(still, sv(19), sv(20), f'{CALLS}.slice(-1)'), [False, 'SV You know what I mean,', 'and you know it.', ['You know what I mean, and you know it.']])

    await held(change(19, 'You know nothing.'))
    await t.click('#st-undo')
    await t.ev('__tr.go()')
    await t.sees('made two and taken back meanwhile, neither half is another', both(still, sv(19), sv(20)), [False, 'SV You know what I mean,', 'and you know it.'])

    # The setting for speakers and sounds holds for what is typed, and for what comes back.
    await change(11, 'HOPE: You know very well,')
    await t.sees('a speaker typed is left out as the others are', both(still, en(11), sv(11)), [False, 'You know very well,', 'SV You know very well,'])
    await t.click('[aria-controls="st-rules-panel"]')
    await t.choose('#st-settings [name=sdh]', 'keep')
    await t.sees('and comes in with them', both(still, en(11), en(27)), [False, 'HOPE: You know very well,', 'HOPE: You know exactly what I mean,'])
    await t.click('#st-undo')
    await t.sees('an English from before the setting was changed comes back as the setting has it now', both(still, en(11), sv(11), sv(12)),
                 [False, 'HOPE: You know exactly what I mean,', 'HOPE: Du vet precis vad jag menar,', 'och du vet det.'])

    # Under a run of the whole film.
    numbers = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen']
    await opened(t, written('Lines.en.srt', in_a_row([f'My answer is number {n}.' for n in numbers])), unsaved=True)
    await held(t.click('#st-go'), 12)
    await change(14, 'My answer is a secret.')
    await change(3, 'My answer is a song.')
    await t.ev('__tr.go()')
    await t.sees('changed while the film is translated, one asked for already and one not yet', both(still, sv(3), sv(13), sv(14)), [False, 'SV My answer is a song.', 'SV My answer is number thirteen.', 'SV My answer is a secret.'])
    t.check('the one not yet asked for is asked for once, as it is now', [c for c in await t.ev(CALLS) if c in ('My answer is number fourteen.', 'My answer is a secret.')], ['My answer is a secret.'])
    t.check('with no script error', t.errors, [])


async def shape(t):
    await t.open()
    await t.click(row(18, '.st-at'))
    t.check('the panel is that of the one chosen', await t.ev(both(text('#st-now h2'), text('#st-now .st-now-t'))), ['Subtitle 18', "Where's the car, Will?"])
    await t.click('#st-now [data-on-click="st:join"]')
    await t.sees('joined with the next', both(sv(18), times(18), 'ST.S.p.cues.length', SAID), ['Var är bilen, Will? Jag sålde den.', [43300, 47200], 23, '18 and 19 are one subtitle. Undo'])
    t.check('the rest are numbered on', await t.ev(both(sv(19), "ST.S.p.cues.every((c, i) => c.n === i + 1)")), ['Sålde du pappas bil?', True])
    await t.click('#st-say button')
    await t.sees('Undo makes them two again', both(sv(18), sv(19), 'ST.S.p.cues.length'), ['Var är bilen, Will?', 'Jag sålde den.', 24])
    await t.click('#st-now [data-on-click="st:join-two"]')
    await t.sees('or joined as two speakers', both(sv(18), en(18)), ['-Var är bilen, Will?\n-Jag sålde den.', "- Where's the car, Will?\n- I sold it."])
    await t.click('#st-now [data-on-click="st:split"]')
    await t.sees('and split into the two', both(sv(18), sv(19), 'ST.S.p.cues.length'), ['Var är bilen, Will?', 'Jag sålde den.', 24])
    a, b = await t.ev(both(times(18), times(19)))
    t.check('its time divided between them, with two frames between', [a[0], b[1], b[0] - a[1], a[1] - a[0] > b[1] - b[0]], [43300, 47200, 84, True])
    await t.ev('__tr.hold = true')
    await t.click(row(8, '.st-at'))
    await t.click('#st-now [data-on-click="st:en-edit"]')
    await t.type(' Really?')
    await t.click('[data-on-click="st:en-save"]')
    await t.need(f'{CALLS}.length > 0', 'the request')
    await t.click('#st-undo')
    await t.click('#st-undo')
    await t.sees('while something is translated, two are not made one or the other way round', both(SAID, 'ST.S.p.cues.length'), ['Wait for the translation to finish, or stop it, to do that.', 24])
    await t.ev('__tr.go()')
    await t.need('!ST.S.job.running', 'the end of it')
    await t.click('#st-undo')
    await t.sees('and after it they are', 'ST.S.p.cues.length', 23)
    long = written('Long.en.srt', [(1000, 6000, 'The first of them.'), (6100, 11000, 'The second of them.'), (11100, 11900, 'Oh.')])

    # Its own times.
    await opened(t, long)
    t.check('another film has nothing to take back', await t.ev(both(STEPS, "document.getElementById('st-undo').disabled")), [0, True])
    await t.click('#st-now [data-on-click="st:join"]')
    await t.sees('two that would stand for ten seconds are not joined', SAID, 'Together they would be on screen for 10.0 s. The limit is 7.')
    await t.write('#st-now [name=start]', '0:01,5')
    await t.key('Enter')
    await t.sees('a time is written as one likes', both(times(1), "document.querySelector('#st-now [name=start]').value"), [[1500, 6000], '00:00:01,500'])
    await t.click('#st-now [name=end]')
    steps = await t.ev(STEPS)
    await t.key('ArrowUp')
    await t.sees('an arrow key sets the time a tenth of a second on, at once', both(times(1), text('#st-now .st-now-h .st-fine'), f"{text(row(1, '.st-dur'))}.startsWith('4.6 s')"), [[1500, 6100], '4.6 s', True])
    await t.key('ArrowUp', SHIFT)
    await t.sees('and with Shift a whole one, the keyboard still in the field', both("document.activeElement.name + ' ' + document.activeElement.value", times(1), text('#st-now .st-now-h .st-fine')), ['end 00:00:07,100', [1500, 7100], '5.6 s'])
    t.check('which is one step to take back', await t.ev(STEPS), steps + 1)
    await t.key('Enter')
    await t.sees('Enter leaves it at that', both(FOCUS, times(1), STEPS), ['BODY', [1500, 7100], steps + 1])
    await t.click('#st-now [name=start]')
    await t.key('ArrowUp')
    await t.key('ArrowDown')
    await t.sees('up and down again is no step', both(times(1), STEPS), [[1500, 7100], steps + 1])
    await t.key('ArrowDown', SHIFT)
    await t.key('ArrowDown', SHIFT)
    await t.sees('nor does it go to before the film begins', both(times(1), "document.activeElement.value"), [[0, 7100], '00:00:00,000'])
    await t.key('Escape')
    await t.key('z', CMD)
    await t.sees('one Undo has it back', both(times(1), STEPS, "document.querySelector('#st-now [name=start]').value"), [[1500, 7100], steps + 1, '00:00:01,500'])
    await t.write('#st-now [name=start]', '9')
    await t.key('Enter')
    await t.sees('one that cannot be says why, and the field has the old time again', both(SAID, "document.querySelector('#st-now [name=start]').value", times(1)),
                 ['It has to end at least 0.3 s after it starts.', '00:00:01,500', [1500, 7100]])
    await t.write('#st-now [name=start]', 'soon')
    await t.key('Enter')
    await t.sees('so does one that is no time', SAID, 'A time is written as 0:01:23,4, or in seconds as 83.4.')
    await t.write('#st-now [name=start]', '3')
    await t.key('Escape')
    await t.sees('Esc leaves the field as it was', both("document.querySelector('#st-now [name=start]').value", times(1)), ['00:00:01,500', [1500, 7100]])
    await t.click('#st-undo')
    await t.click('#st-undo')
    await t.sees('and two steps back have both times back', times(1), [1000, 6000])
    await t.click(row(3, '.st-at'))
    await t.click('#st-now [data-on-click="st:split"]')
    await t.sees('0.8 seconds are not split', SAID, 'It is on screen for 0.8 s, which is too short to split.')
    await opened(t, written('Quick.en.srt', [(1000, 1650, 'I was thinking about'), (1734, 3200, 'the old car.'), (5000, 8000, 'It is gone.')]))
    await t.ev("Object.assign(__tr.mt, { 'I was thinking about the old car.': 'Jag tänkte på den gamla bilen.', 'It is gone.': 'Den är borta.' })")
    await run_through(t)
    await t.sees('a sentence over two that nobody can read is offered as one', both(sv(1), sv(2), text(act(1, 'st:join-here'))), ['Jag tänkte på den gamla', 'bilen.', 'Join 1 and 2'])
    t.check('with only that one to look at', await t.ev(ALERT), 'Done. 1 subtitle needs a look. Look at it')
    await t.click(act(1, 'st:join-here'))
    await t.sees('and is one then, with nothing wrong', both(sv(1), times(1), COUNTS), ['Jag tänkte på den gamla bilen.', [1000, 3200], [2, 0, None, None]])
    t.check('with no script error', t.errors, [])


async def search(t):
    await t.open()
    await t.click('#st-q')
    await t.type('will')
    await t.sees('the search looks in both languages', SHOWN, [2, 9, 18, 24])
    t.check('and marks what it finds', await t.ev("[...CSS.highlights.get('st-found')].map(r => r.toString())"), ['Will', 'Will', 'Will', 'Will', 'Will', 'Will', 'Will', 'Will'])
    await t.key('Enter')
    await t.sees('Enter goes to the first', both(SEL, FOCUS), [2, 'row 2'])
    t.check('how many places there are in the Swedish', await t.ev(text('#st-rep-go')), 'Replace 3 in Swedish')
    await t.choose('#st-words', False)
    await t.sees('and in the middle of words', text('#st-rep-go'), 'Replace 4 in Swedish')
    await t.choose('#st-words', True)
    await t.write('#st-q', 'en')
    whole = await t.ev("ST.S.p.cues.filter(c => !c.removed).flatMap(c => c.sv.toLowerCase().split(/[^\\p{L}\\p{N}]+/u)).filter(w => w === 'en').length")
    ends = await t.ev("ST.S.p.cues.filter(c => !c.removed && /\\p{L}en(?!\\p{L})/u.test(c.sv)).length")
    await t.sees('a whole word is one from its start to its end', both(text('#st-rep-go'), f'{ends} > 0'), [f'Replace {whole} in Swedish', True])
    await t.write('#st-q', 'will')
    await t.write('#st-rep', 'Bill')
    await t.click('#st-rep-go')
    await t.sees('replaced in the Swedish alone, whole words only', both(sv(2), en(2), "ST.S.p.cues[8].sv", SAID),
                 ['Bill! Vart i helvete har du hållit hus?', 'Will! Where the hell have you been?', 'Hej, det här är dr Patels mottagning\nsom söker William Carter.', 'Replaced 3 places in 3 subtitles. Undo'])
    await t.click('#st-say button')
    await t.sees('and back with one Undo', both(sv(2), 'ST.S.p.cues[23].sv'), ['Will! Vart i helvete har du hållit hus?', '-God natt, Will.\n-God natt, syrran.'])

    await t.write('#st-q', 'förlåt')
    await t.sees('small or capital, it is found', both(SHOWN, text('#st-rep-go')), [[4, 21], 'Replace 2 in Swedish'])
    await t.write('#st-rep', 'ursäkta')
    await t.key('Enter')
    await t.sees('and a capital stays a capital', both('ST.S.p.cues[3].sv', 'ST.S.p.cues[20].sv'), ['-Klockan två på natten?\n-Ursäkta, okej?', 'Ursäkta. Jag behövde pengarna.'])
    await t.click('[data-f="edited"]')
    await t.write('#st-q', 'pengarna')
    await t.sees('with a filter on, only what it shows is searched', both(SHOWN, text('#st-rep-go')), [[21], 'Replace 1 in Swedish'])
    await t.write('#st-q', 'jag')
    await t.sees('and only there it is replaced, though others have it', both(SHOWN, text('#st-rep-go'), "ST.S.p.cues.filter(c => /\\bjag\\b/i.test(c.sv)).length > 3"), [[21], 'Replace 1 in Swedish', True])
    await t.write('#st-q', 'zebra')
    await t.sees('nothing found says so', both(SHOWN, text('#st-list-empty'), text('#st-rep-go'), "document.getElementById('st-rep-go').disabled"), [[], 'Nothing with “zebra” here.', 'Not in the Swedish', True])
    await t.write('#st-q', '')
    await t.sees('emptied, the filter is as it was and the replacing gone', both(SHOWN, there('#st-replace'), "CSS.highlights.has('st-found')"), [[4, 21], False, False])
    t.check('with no script error', t.errors, [])


async def shift(t):
    await with_film(t)
    await t.click('[aria-controls="st-times-panel"]')
    await t.sees('the times open, and say what they need a film for', both(there('#st-times-panel'), there('#st-here'), there('#st-here-none')), [True, False, True])
    await t.click('[data-on-click="st:later"]')
    await t.sees('all half a second later', both(times(1), times(52), text('#st-times-say')), [[1500, 3800], [await t.ev('ST.S.p.cues[51].start'), await t.ev('ST.S.p.cues[51].end')], 'All subtitles moved 0.5 s later. Undo'])
    await t.click('#st-times-say button')
    await t.sees('and back, with no more said of it', both(times(1), text('#st-times-say')), [[1000, 3300], ''])
    await t.write('#st-shift', '2,25')
    await t.click('[data-on-click="st:earlier"]')
    await t.sees('not to before the film begins', both(times(1), text('#st-times-say')), [[1000, 3300], 'Subtitle 1 would start before the film does. '])
    await t.write('#st-shift', 'x')
    await t.click('[data-on-click="st:later"]')
    await t.sees('nor by what is no number', both(times(1), text('#st-times-say')), [[1000, 3300], 'Write how many seconds, as 0.5. '])
    await t.key('Escape')
    await t.sees('Esc closes it, the keyboard on its button', both(there('#st-times-panel'), "document.activeElement.getAttribute('aria-controls')"), [False, 'st-times-panel'])

    await t.click(row(30, '.st-at'))
    was = await t.ev(both(times(29), times(30), times(60)))
    await t.click('[aria-controls="st-times-panel"]')
    await t.sees('from the chosen one on is offered', text('#st-shift-n'), 'from subtitle 30 on')
    await t.choose('#st-shift-from', 'on')
    await t.write('#st-shift', '10')
    await t.click('[data-on-click="st:later"]')
    await t.sees('and moves those alone', both(times(29), times(30), times(60)), [was[0], [x + 10000 for x in was[1]], [x + 10000 for x in was[2]]])
    await t.click('#st-times-say button')
    await t.choose('#st-fps-from', '25')
    await t.click('[data-on-click="st:pace"]')
    await t.sees('the same frame rate twice is no change', text('#st-times-say'), 'Choose two different frame rates. ')
    await t.choose('#st-fps-from', '23.976')
    await t.click('[data-on-click="st:pace"]')
    await t.sees('another frame rate stretches them all', times(60), [round(x * 23.976 / 25) for x in was[2]])
    await t.click('#st-file-name')
    await t.sees('a press beside it closes it', there('#st-times-panel'), False)
    await t.key('z', CMD)
    await t.sees('and the undo key has the times back', times(60), was[2])
    t.check('with no script error', t.errors, [])


async def film(t):
    await t.open()
    await t.click('#st-film-btn')           # opens the system's window, which no test reaches; the file is given to the field behind it
    await t.files('#st-film-input', os.path.join(FILMS, 'film.mkv'))
    await t.need(ASKING, 'the question which track')
    t.check('the tracks in the film, the best for this page chosen', await t.ev("Array.from(document.querySelectorAll('.st-choice'), l => [...l.children].slice(1).map(e => e.textContent).join(': ') + (l.querySelector('input').checked ? ' *' : ''))"),
            ['English (SDH): SRT', 'Swedish: SRT', 'English (only what is not in English): SRT', 'English: ASS *'])
    await t.key('Enter')
    await t.need('ST.hasFilm()', 'the film')
    await t.sees('its subtitles open, and the film behind the preview', both(text('#st-file-name'), 'ST.S.p.cues.length', there('#st-video'), text('#st-film-note')), ['film.mkv', 8, True, 'film.mkv Close the film'])
    t.check('with a button for the sound and one for the whole screen, and the time', await t.ev(both(there('#st-mute'), there('#st-full'), there('#st-tc'), there('#st-film-btn'))), [True, True, True, False])
    await t.sees('the film is where the chosen one is said', FILM_AT, 1.03)

    # By the timeline, and by the list.
    await t.click('#st-timeline', part=0.46)
    await t.sees('a press on the timeline goes there, and chooses the nearest', f"[Math.abs({FILM_AT} - 41.4) < 0.5, {SEL}]", [True, 7])
    await t.click(row(6, '.st-at'))
    await t.sees('a subtitle chosen takes the film to it', FILM_AT, 15.03)

    # Its own times by the film.
    await t.ev("document.getElementById('st-video').currentTime = 15.5")
    await t.sees('the film half a second on', FILM_AT, 15.5)
    await t.click('#st-now [data-which="start"]')
    await t.sees('Here starts it where the film is', times(6), [15500, 17250])
    await t.click('#st-undo')
    await t.sees('and back', times(6), [15000, 17250])

    # The times of all by the film: a line, and then one far from it.
    await t.click(row(1, '.st-at'))
    await t.ev("document.getElementById('st-video').currentTime = 3")
    await t.sees('the film at 3 s', FILM_AT, 3)
    await t.click('[aria-controls="st-times-panel"]')
    await t.sees('with a film, a line can be said to be said here', both(there('#st-here'), there('#st-here-none')), [True, False])
    await t.click('[data-on-click="st:here"]')
    await t.sees('all move with it', both(times(1), times(8)), [[3000, 5200], [82250, 85990]])
    t.check('and it says what to do if they drift', (await t.ev(text('#st-times-say'))).startswith('Moved, so that this line starts here. If they drift apart later'))
    await t.click(row(8, '.st-at'))
    await t.ev("document.getElementById('st-video').currentTime = 86.21")
    await t.sees('the film at the last line', FILM_AT, 86.21)
    await t.click('[aria-controls="st-times-panel"]')
    await t.click('[data-on-click="st:here"]')
    await t.sees('the second place sets the pace', both('ST.S.p.cues[0].start', 'ST.S.p.cues[7].start', text('#st-times-say')), [3000, 86210, 'Times fitted to two places in the film (5.00 % longer). Undo'])
    await t.click('#st-times-say button')
    await t.sees('and one Undo has the pace back', times(8), [82250, 85990])
    await t.key('Escape')

    # Playing.
    await t.click(row(1, '.st-at'))
    await t.click('#st-play')
    await t.sees('played, the list follows the film', f"{SEL} > 1 && ST.S.p.cues[{SEL} - 1].start <= document.getElementById('st-video').currentTime * 1000 + 50")
    t.check('while the button says Pause', await t.ev("document.getElementById('st-play').getAttribute('aria-label')"), 'Pause')
    await t.click('#st-play')
    await t.sees('and stops', both('!!ST.S.play', "document.getElementById('st-video').paused", "document.getElementById('st-play').getAttribute('aria-label')"), [False, True, 'Play'])
    await t.click('#st-mute')
    await t.sees('the sound goes off', both("document.getElementById('st-video').muted", "document.getElementById('st-mute').getAttribute('aria-label')"), [True, 'Sound on'])

    # Closed, and after a reload.
    await t.ev('ST.saveNow()')
    await t.reload()
    await t.sees('after a reload the film has to be opened again, and that is said', text('#st-film-note'), 'film.mkv has to be opened again to be shown: a page can’t open a file by itself.')
    await t.files('#st-film-input', os.path.join(FILMS, 'film.mkv'))
    await t.need(ASKING, 'the question')
    t.check('opened again, showing it with the subtitles there are is what is chosen', await t.ev("document.querySelector('.st-choice input:checked').value"), 'show')
    await t.click('#st-confirm-yes')
    await t.sees('and so it is, the times still moved', both('ST.hasFilm()', times(1)), [True, [3000, 5200]])
    await t.click('#st-film-note button')
    await t.sees('the film is closed, the subtitles stay', both('ST.hasFilm()', there('#st-video'), there('#st-film-btn'), 'ST.S.p.cues.length'), [False, False, True, 8])
    t.check('with no script error', t.errors, [])


async def tracks(t):
    await t.open()
    for name, kind in (('film.webm', 'WebVTT'), ('film.mp4', 'timed text')):
        await t.files('#st-film-input', os.path.join(FILMS, name))
        await t.need(f"{ASKING} && {text('#st-confirm-title')} === {J(name)}", f'the question for {name}')
        t.check(f'{name}: two tracks', await t.ev("Array.from(document.querySelectorAll('.st-choice'), l => l.innerText.replace('\\n', ': ')).filter(x => !x.startsWith('None'))"), [f'English: {kind}', f'Swedish: {kind}'])
        t.check(f'{name}: and no bar, which is for the reading', await t.ev(there('#st-confirm-bar')), False)
        await t.click('#st-confirm-yes')
        await t.sees(f'{name}: its English, and the film', both(text('#st-file-name'), 'ST.S.p.cues.length', 'ST.S.p.cues[7].raw', 'ST.hasFilm()'), [name, 8, 'Åsa & Olof <3 café', True])
    # A long film: its reading says how far it is, and can be stopped.
    await t.ev("(read => { Blob.prototype.arrayBuffer = async function () { await window.__slow; return read.call(this); }; })(Blob.prototype.arrayBuffer)")
    await t.files('#st-film-input', os.path.join(FILMS, 'film.mkv'))
    await t.need(ASKING, 'the question')
    await t.ev('window.__slow = new Promise(r => { window.__readOn = r; }); 0')
    await t.click('.st-choice:nth-child(3)')
    await t.click('#st-confirm-yes')
    await t.sees('while a film is read there is a bar, and only Cancel', both(text('#st-confirm-text'), there('#st-confirm-bar'), "Array.from(document.querySelectorAll('.st-dlg-acts button')).filter(b => b.getClientRects().length).map(b => b.textContent)"),
                 ['Reading the subtitles (Swedish) out of the film…', True, ['Cancel']])
    await t.click('#st-confirm-no')
    await t.ev('window.__readOn(); window.__slow = null')
    await t.sees('stopped, what was open stays', both(ASKING, text('#st-file-name'), 'ST.S.p.cues.length'), [False, 'film.mp4', 8])
    await t.files('#st-film-input', os.path.join(FILMS, 'film.mkv'))
    await t.need(ASKING, 'the question')
    await t.click('.st-choice:nth-child(3)')
    await t.click('#st-confirm-yes')
    await t.sees('a Swedish track opens as Swedish', both(STATE, sv(1), there('#st-steps')), ['In Swedish', 'Var var du i går kväll?', False])
    await t.click('#st-close')
    await t.sees('closed, the film goes too', both(text('#st-file-name'), 'ST.hasFilm()'), ['Sample scene', False])

    await t.files('#st-film-input', os.path.join(FILMS, 'ac3.mkv'))
    await t.sees('one track and nothing open: there is nothing to ask', both(ASKING, text('#st-file-name'), en(1)), [False, 'ac3.mkv', 'Hello there.'])
    await t.sees('sound this browser cannot play is said to be missing', text('#st-film-note'), 'ac3.mkv plays without its sound: this browser can’t play Dolby Digital (AC-3). Close the film')
    said = ['Hello everyone,', 'welcome back.', 'Today we look', 'at something new.', 'It is old, too.', 'Here it is.', 'Look.']
    await t.click('#st-close')
    await t.ev(f"ST_FILM.subtitles = (own => async (...a) => {{ ST_FILM.subtitles = own; return {J([dict(start=i * 2000, end=i * 2000 + 2000, raw=chr(10).join(said[max(0, i - 1):i + 1])) for i in range(len(said))])}; }})(ST_FILM.subtitles); 0")
    await t.files('#st-film-input', os.path.join(FILMS, 'ac3.mkv'))
    await t.sees('captions in it that roll have each line once', 'ST.S.p.cues.map(c => c.raw)', said)
    with open(os.path.join(FILMS, 'film.webm'), 'rb') as f:
        whole = f.read()
    broken = os.path.join(TMP, 'broken.mkv')
    with open(broken, 'wb') as f:
        f.write(b'not a film at all, whatever its name says')
    await t.files('#st-film-input', broken)
    await t.sees('a file that is no film says what it has not got', ALERT, 'broken.mkv has no subtitles this page can read. It is shown with the subtitles that are open.')
    await t.sees('and that it cannot be played', text('#st-film-note'), 'This browser can’t play broken.mkv. The subtitles are shown without it. Close the film')
    cut = os.path.join(TMP, 'cut.webm')
    with open(cut, 'wb') as f:
        f.write(whole[:len(whole) // 3])
    await t.click('#st-close')
    await t.files('#st-film-input', cut)
    await t.sees('one cut short is read as far as it goes, or said to be unreadable', f"{ASKING} || {ALERT}.length > 0")
    t.check('with no script error but the note in the console that a video could not be loaded', [e for e in t.errors if not re.match(r'\[resource-load\] video failed to load: blob:http://127\.0\.0\.1:\d+/[-0-9a-f]+ ', e)], [])


ENGLISH = in_a_row(['Where were you last night?', 'I was at home.', 'Nobody saw you there.', 'I was asleep all evening.', 'That is what they all say.', 'Then ask my sister.', 'We did. She was in Rome.', 'Oh.'])
SWEDISH = in_a_row(['Var var du i går kväll?', 'Jag var hemma.', 'Ingen såg dig där.', 'Jag sov hela kvällen.', 'Det säger de alla.', 'Fråga min syster då.', 'Det har vi gjort. Hon var i Rom.'])


async def beside(t):
    a, b = written('Alibi.en.srt', ENGLISH), written('Alibi.sv.srt', SWEDISH)
    await t.open()
    await opened(t, a)
    await t.files('#st-file-input', b)
    await t.need(ASKING, 'the question')
    t.check('a Swedish file asks where it goes', await t.ev(both(text('#st-confirm-title'), "Array.from(document.querySelectorAll('.st-choice b'), e => e.textContent)")), ['Alibi.sv.srt is in Swedish', ['Put it beside the English of Alibi.en.srt', 'Open it by itself']])
    await t.key('Escape')
    await t.sees('waved away, nothing happens', both(ASKING, text('#st-file-name'), 'ST.S.p.cues.every(c => c.sv == null)'), [False, 'Alibi.en.srt', True])
    await t.files('#st-file-input', b)
    await t.need(ASKING, 'the question')
    await t.click('#st-confirm-yes')
    await t.sees('beside the English, and what it lacks is told', both(sv(1), sv(7), en(7), COUNTS, SAID), [
        'Var var du i går kväll?', 'Det har vi gjort. Hon var i Rom.', 'We did. She was in Rome.', [8, 0, None, 1], 'The Swedish is beside the English. 1 subtitle is not translated: press Resume for those. Undo'])
    await t.click('#st-go')
    await t.sees('Resume translates that one alone', both(sv(8), CALLS, sv(1)), ['SV Oh.', ['Oh.'], 'Var var du i går kväll?'])

    # The other way round, and both at once.
    await t.click('#st-close')
    await t.click('#st-confirm-other')
    await opened(t, b)
    t.check('a Swedish file by itself is checked and can be saved', await t.ev(both(STATE, there('#st-go'), there('.st-th-en'), "document.getElementById('st-save').classList.contains('st-btn-go')")), ['In Swedish', False, False, True])
    await t.files('#st-file-input', a)
    await t.need(ASKING, 'the question')
    t.check('an English one then asks the same', await t.ev("Array.from(document.querySelectorAll('.st-choice b'), e => e.textContent)"), ['Put it beside the Swedish of Alibi.sv.srt', 'Open it by itself'])
    await t.click('#st-confirm-yes')
    await t.sees('and comes beside it', both(en(1), sv(1), COUNTS, there('.st-th-en')), ['Where were you last night?', 'Var var du i går kväll?', [8, 0, None, 1], True])
    await t.click('#st-close')
    await t.click('#st-confirm-other')
    await opened(t, b, a, name='Alibi.en.srt')
    await t.sees('both chosen at once need no question', both(ASKING, en(1), sv(1), COUNTS), [False, 'Where were you last night?', 'Var var du i går kväll?', [8, 0, None, 1]])
    await t.click('#st-close')
    await t.click('#st-confirm-other')
    await opened(t, b)
    await t.files('#st-file-input', written('Alibi.loud.srt', [(x, y, s.upper()) for x, y, s in ENGLISH]))
    await t.need(ASKING, 'the question')
    await t.click('#st-confirm-yes')
    await t.sees('an English one in capitals comes beside it in ordinary letters', both(en(1), sv(1), ALERT), [
        'Where were you last night?', 'Var var du i går kväll?', 'Alibi.loud.srt is written all in capitals. Its English is shown in ordinary letters here, and some names may lack their capital.'])

    # Two that do not belong together.
    other = written('Other.sv.srt', in_a_row(['Det var en gång en kung som inte ville äta.', 'Han hade en katt som inte heller ville det.', 'Och så var det med den saken.', 'Nu är det slut.', 'Det är sent.', 'Vi går hem.'], start=90000))
    await t.files('#st-file-input', other)
    await t.need(ASKING, 'the question')
    await t.click('#st-confirm-yes')
    await t.sees('two of different films are found out', SAID, 'Only 0 of 6 found their English by the times. The two files may be of different versions of the film. Undo')
    await t.click('#st-say button')
    await t.sees('and Undo has the one before', both(sv(1), 'ST.S.p.cues.length'), ['Var var du i går kväll?', 8])
    t.check('with no script error', t.errors, [])


async def ask(t):
    await with_film(t)
    other = written('Next.en.srt', ENGLISH)
    await t.files('#st-file-input', other)
    await t.need(ASKING, 'the question')
    t.check('work not saved is asked about', await t.ev(both(text('#st-confirm-title'), text('#st-confirm-text'), "Array.from(document.querySelectorAll('.st-dlg-acts button'), b => b.textContent)")),
            ['Open Next.en.srt?', 'The translation of Test.Film.en.srt has changes you have not saved. This browser keeps one film at a time.', ['Cancel', 'Open without saving', 'Save it, then open']])
    t.check('with nothing in it that is for another question', await t.ev(both(there('#st-confirm-bar'), there('.st-choice'))), [False, False])
    await t.click('#st-confirm-no')
    await t.sees('Cancel stays with it', both(ASKING, text('#st-file-name'), '__saved.length'), [False, 'Test.Film.en.srt', 0])
    await t.files('#st-file-input', other)
    await t.need(ASKING, 'the question')
    await t.click('#st-confirm-yes')
    await t.sees('saved, then opened', both(text('#st-file-name'), '__saved.map(f => f.name)'), ['Next.en.srt', ['Test.Film.sv.srt']])
    await opened(t, TEST_FILM)
    t.check('nothing translated in it, it goes without a word', await t.ev(ASKING), False)
    await run_through(t)
    await t.click('#st-save')
    await t.need('__saved.length === 2', 'the file')
    await opened(t, other)
    t.check('nor is what is saved asked about', await t.ev(ASKING), False)

    await opened(t, other, TEST_FILM)
    await t.sees('of two films at once it says which is open', SAID, 'One film at a time: Next.en.srt is open.')

    # Kinds of files.
    vtt = written('Web.en.vtt', 'WEBVTT\n\nNOTE made by hand\n\n00:01.000 --> 00:03.000 align:start\n<v Roger>Where were you last night?\n\n00:04.000 --> 00:06.000\nI was <i>at home</i>.\n')
    await opened(t, vtt)
    t.check('.vtt', await t.ev(both(en(1), "document.querySelector('.st-row[data-n=\"2\"] .st-en').innerHTML")), ['Where were you last night?', 'I was <em>at home</em>.'])
    ass = written('Styled.en.ass', '[Script Info]\nScriptType: v4.00+\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
                  'Dialogue: 0,0:00:04.00,0:00:06.00,Default,,0,0,0,,I was {\\i1}at home{\\i0}, all night.\nDialogue: 0,0:00:01.00,0:00:03.00,Default,Roger,0,0,0,,{\\an8}Where were you\\Nlast night?\nComment: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,not said\n')
    await opened(t, ass)
    t.check('.ass, in the order it is said', await t.ev(both('ST.S.p.cues.length', en(1), en(2), 'ST.S.p.cues[0].pos')), [2, 'Where were you\nlast night?', 'I was at home, all night.', '{\\an8}'])
    old = written('Old.en.srt', ''.join(srt([(1000, 3000, 'I’m at the café.')])), encoding='cp1252')
    await opened(t, old)
    t.check('an old one in Windows-1252', await t.ev(en(1)), 'I’m at the café.')
    loud = written('Loud.en.srt', [(a, b, x.upper()) for a, b, x in test_film()])
    await opened(t, loud)
    await t.sees('one all in capitals is put in ordinary letters, and the page says so', both(ALERT, en(8), en(3), en(4), 'ST.S.p.cues[1].removed'), [
        'Loud.en.srt is written all in capitals. Its English is shown in ordinary letters here, and some names may lack their capital.', 'Where were you last night?', 'You know exactly what I mean,', 'and you know it.', True])
    await run_through(t)
    t.check('and translated as any other', await t.ev(both(sv(8), sv(3), sv(4))), ['Var var du i går kväll?', 'Du vet precis vad jag menar,', 'och du vet det.'])
    german = written('Krimi.srt', in_a_row(['Wo warst du gestern Nacht?', 'Ich war zu Hause und habe geschlafen.', 'Niemand hat dich dort gesehen.', 'Das kann nicht sein.', 'Frag doch meine Schwester.', 'Sie war in Rom.', 'Ach so.', 'Und jetzt?',
                                            'Jetzt kommst du mit.', 'Ich komme nicht mit.', 'Du hast keine Wahl.', 'Doch.', 'Nein.', 'Na gut.']))
    await opened(t, german, unsaved=True)
    await t.sees('one that is not English says so', ALERT, 'Krimi.srt doesn’t look like English. The translators here take English only.')
    empty = written('Notes.txt', 'Milk\nBread\nButter\n')
    await t.files('#st-file-input', empty)
    await t.sees('one with no subtitles too, and what was open stays', both(ALERT, text('#st-file-name')), ['No subtitles found in Notes.txt. Pick an English .srt, .vtt or .ass file.', 'Krimi.srt'])

    # Dropped on the page.
    await t.ev("""(() => { const dt = new DataTransfer(); dt.items.add(new File([%s], 'Dropped.en.srt')); window.__dt = dt;
      for (const k of ['dragenter', 'dragover']) window.dispatchEvent(new DragEvent(k, { dataTransfer: dt, bubbles: true, cancelable: true })); })()""" % J(srt(ENGLISH)))
    await t.sees('a file held over the page is asked for', there('#st-drop'))
    await t.ev("window.dispatchEvent(new DragEvent('drop', { dataTransfer: __dt, bubbles: true, cancelable: true }))")
    await t.sees('and opened when it is let go', both(there('#st-drop'), text('#st-file-name'), en(1)), [False, 'Dropped.en.srt', 'Where were you last night?'])
    t.check('with no script error', t.errors, [])


async def save(t):
    await t.open()
    await t.click('#st-save-more')
    await t.sees('the choices of saving, under the name it will have', both(there('#st-save-panel'), text('#st-save-name'), text('#st-save')), [True, 'sample.sv.srt', 'Save .srt'])

    async def saved(name):
        n = await t.ev('__saved.length')
        await t.click('#st-save')
        got = await t.settle(f'__saved.length > {n} ? __saved[{n}].name : ""', name)
        t.check(f'saved as {name}', got, name)
        return base64.b64decode(await t.ev(f'(__saved[{n}] || {{ bytes: "" }}).bytes'))

    await t.choose('#st-both', 'both')
    await t.sees('with the English under it, the name says so', text('#st-save-name'), 'sample.sv-en.srt')
    body = (await saved('sample.sv-en.srt'))[3:].decode('utf-8').replace('\r\n', '\n').split('\n\n')
    t.check('the Swedish, and the English under it in one line', body[0].split('\n')[2:], ['Will! Vart i helvete har du hållit hus?', 'Will! Where the hell have you been?'])
    await t.choose('#st-both', 'sv')
    await t.choose('#st-format', 'vtt')
    await t.sees('.vtt is always in UTF-8', both(text('#st-save-name'), text('#st-save'), "document.getElementById('st-encoding').disabled"), ['sample.sv.vtt', 'Save .vtt', True])
    raw = await saved('sample.sv.vtt')
    t.check('and begins as one', raw.decode('utf-8').replace('\r\n', '\n').lstrip('\ufeff').startswith('WEBVTT\n\n'))
    await t.choose('#st-format', 'srt')
    await t.choose('#st-encoding', 'cp1252')
    raw = await saved('sample.sv.srt')
    t.check('Windows-1252 for an old television', ['hållit hus?'.encode('cp1252') in raw, raw[:3] != b'\xef\xbb\xbf'], [True, True])
    await t.choose('#st-format', 'vtt')
    raw = await saved('sample.sv.vtt')
    t.check('and .vtt in UTF-8 with that chosen too', 'hållit hus?'.encode() in raw)
    await t.choose('#st-format', 'srt')
    await t.key('Escape')
    await t.sees('Esc closes the choices, the keyboard on their button', both(there('#st-save-panel'), FOCUS), [False, 'st-save-more'])
    await t.click(row(2, '.st-sv-text'))
    await t.type(' Ł')
    await t.key('Enter', CMD)
    await saved('sample.sv.srt')
    await t.sees('what it has no letter for is told', SAID, 'Saved sample.sv.srt to your downloads. 1 character had no Windows-1252 version and became "?".')
    await t.choose('#st-encoding', 'utf8')
    raw = await saved('sample.sv.srt')
    t.check('UTF-8 without a mark before it', [raw[:1], 'Ł'.encode() in raw], [b'1', True])

    await t.ev("ST.toggle('st-save-panel', true)")
    await t.click('[data-on-click="st:copy"]')
    await t.sees('copied as text', both(text('#st-save-alert'), "__clip.text.startsWith('1\\n00:00:02,800 --> ')"), ['Copied. Paste it into a plain text file and save it as sample.sv.srt.', True])
    await t.ev('__clip.refuse = true')
    await t.click('[data-on-click="st:copy"]')
    await t.sees('where the browser will not, the text is there to be copied by hand', both(there('#st-copy-box'), "(b => b.value.length > 1000 && b.selectionStart === 0 && b.selectionEnd === b.value.length && document.activeElement === b)(document.getElementById('st-copy-box'))"), [True, True])
    t.check('with no script error', t.errors, [])


async def keys(t):
    await t.open()
    await t.key('j')
    await t.sees('J, the next', both(SEL, FOCUS), [3, 'row 3'])
    await t.key('k')
    await t.sees('K, the one before', SEL, 2)
    await t.key('k')
    await t.sees('and not to one that is left out', SEL, 2)
    await t.key('n')
    await t.sees('N, the next to look at', SEL, 6)
    await t.key('n')
    await t.key('N', SHIFT)
    await t.sees('Shift+N, the one before', SEL, 6)
    await t.key('s')
    await t.sees('S takes the shorter wording, and goes on', both('ST.S.p.cues[5].sv', SEL, FOCUS), ['Om du hade svarat bara en enda gång', 7, 'row 7'])
    await t.key('s')
    await t.sees('where there is none it says so', SAID, 'The page has no shorter wording for 7. Press E to edit it.')
    await t.key('a')
    await t.sees('A, all right as it is, and on', both('ST.S.qa[6].fine', SEL), [True, 9])
    await t.key('e')
    await t.sees('E edits it', FOCUS, 'row 9 editor')
    await t.key('j')
    await t.key('Enter', CMD)
    await t.sees('and a J in it is a letter', "ST.S.p.cues[8].sv.endsWith('Carter.j')")
    await t.key('Escape')
    await t.key('z', CMD)
    await t.sees('undo by the keys', "ST.S.p.cues[8].sv.endsWith('Carter.')")
    await t.key('Z', CMD | SHIFT)
    await t.sees('and redo', "ST.S.p.cues[8].sv.endsWith('Carter.j')")
    await t.key('/')
    await t.sees('/ goes to the search', FOCUS, 'st-q')
    await t.key('n')
    await t.sees('where an N is a letter too', "document.getElementById('st-q').value", 'n')
    await t.write('#st-q', '')
    await t.click('#st-file-name')
    await t.key('?')
    await t.sees('? has the list of them', 'KvotInfo.current()', 'keys')
    await t.key('Escape')
    await t.key('s', CMD)
    await t.sees('and the save key saves', '__saved.length', 1)
    await t.click(row(5, '.st-at'))
    await t.key('Enter')
    await t.sees('(Enter on nothing opens nothing)', f"{FOCUS}.includes('editor')", False)
    await t.ev(f"document.querySelector({J(row(5, '.st-sv-text'))}).focus()")
    await t.key('ArrowDown')
    await t.sees('the arrows go from row to row', FOCUS, 'row 6')
    await t.key('ArrowUp')
    await t.sees('both ways', FOCUS, 'row 5')
    await t.ev("document.getElementById('st-save-more').focus()")
    await t.key(' ')
    await t.sees('Space on a button presses it, and plays nothing', both(there('#st-save-panel'), '!!ST.S.play'), [True, False])
    await t.key('Escape')
    await t.click(row(24, '.st-at'))
    for _ in range(16):
        await t.key('k')
    await t.sees('gone up to, a row is not under the bar over the list', both(SEL, "(r => r.top >= document.getElementById('st-tools').getBoundingClientRect().bottom && r.bottom <= innerHeight)(document.querySelector('.st-row.st-sel').getBoundingClientRect())"), [8, True])
    await t.click(row(5, '.st-at'))
    t.check('one row is a stop of the Tab key', await t.ev("[...new Set(Array.from(document.querySelectorAll('.st-row [tabindex=\"0\"]'), e => +e.closest('.st-row').dataset.n))]"), [5])
    t.check('with no script error', t.errors, [])


async def playing(t):
    await t.open()
    # One subtitle plays for a second or two, which a machine at work may be too slow to see: the page writes it down.
    await t.ev("(now => { window.__played = []; Object.defineProperty(ST.S, 'play', { get: () => now, set: p => { now = p; if (p) __played.push(ST.S.sel); } }); })(ST.S.play)")
    await t.key(' ')
    await t.sees('Space plays, and the list follows', f'{SEL} > 2')
    t.check('the time runs on the screen', await t.ev(f"{text('#st-scr-tc')} > '00:00:05,2'"))
    await t.key(' ')
    await t.sees('and stops', both('!!ST.S.play', "document.getElementById('st-play').getAttribute('aria-label')"), [False, 'Play'])
    await t.click(row(19, '.st-at'))
    await t.key('r')
    await t.sees('R plays the chosen one', '__played', [2, 19])
    await t.sees('and stops after it, the same one chosen', both('!!ST.S.play', SEL), [False, 19])
    await t.click('#st-timeline', part=0.55)
    near = await t.ev(SEL)
    t.check('a press on the timeline chooses the subtitle there', await t.ev(f"(c => c.start <= 0.55 * 59800 && c.end >= 0.55 * 59800 - 400)(ST.S.p.cues[{near} - 1])"))
    for action, want in (('st:next', near + 1), ('st:prev', near)):
        await t.click(f'.st-transport [data-on-click="{action}"]')
        await t.sees(f'{action[3:]} by its button', SEL, want)
    t.check('with no script error', t.errors, [])


# What lies over something else that can be pressed: not the panels that open over the list, nor on a phone the
# answer over the page's foot.
OVER = """(() => { document.getElementById('st-content').scrollTop = 0; const b = [...document.querySelectorAll('#st button, #st input, #st select, #st textarea')].filter(e => e.getClientRects().length && !e.closest('.st-pop, .st-say'));
  const r = b.map(e => e.getBoundingClientRect()), out = [];
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) { const x = Math.min(r[i].right, r[j].right) - Math.max(r[i].left, r[j].left), y = Math.min(r[i].bottom, r[j].bottom) - Math.max(r[i].top, r[j].top);
    if (x > 1.5 && y > 1.5) out.push((b[i].textContent.trim() || b[i].id || b[i].className) + ' / ' + (b[j].textContent.trim() || b[j].id || b[j].className)); }
  return out; })()"""
# What is wider than what it is in, or cut off by it.
WIDE = """(() => { const c = document.getElementById('st-content'), w = c.clientWidth + c.getBoundingClientRect().left, out = [];
  if (document.documentElement.scrollWidth > innerWidth || c.scrollWidth > c.clientWidth) out.push('the page');
  for (const e of document.querySelectorAll('#st *')) { const r = e.getBoundingClientRect(); if (r.width && r.right > w + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('.st-screen')) out.push(e.id || e.className || e.tagName); }
  for (const e of document.querySelectorAll('#st button')) if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1) out.push('cut: ' + e.textContent.trim()); return out.slice(0, 5); })()"""


async def fits(t, at):
    """The page looked over in the state it is in."""
    t.check(f'{at}: nothing over anything else', await t.ev(OVER), [])
    t.check(f'{at}: nothing wider than the window', await t.ev(WIDE), [])


async def sizes(t):
    await t.open()
    for w, h in ((1600, 1000), (1400, 950), (1280, 640), (1100, 800), (1000, 760), (820, 1180), (700, 900)):
        await t.size(w, h)
        await t.settle('innerWidth', w)
        at = f'{w} × {h}'
        await t.ev("ST.setFilter('all')")
        await fits(t, f'{at}, the sample')
        await t.ev("ST.setFilter('attn'); ST.toggle('st-eng-panel', true); ST.toggle('st-rules-panel', true)")
        await fits(t, f'{at}, what needs a look and the two panels')
        await t.ev("ST.toggle('st-eng-panel', false); ST.toggle('st-rules-panel', false); document.getElementById('st-q').value = 'du'; ST.search('du')")
        await fits(t, f'{at}, a search')
        await t.ev("document.getElementById('st-q').value = ''; ST.search('')")
        for panel in ('st-times-panel', 'st-save-panel'):
            await t.ev(f"ST.toggle('{panel}', true)")
            t.check(f'{at}: {panel} is all in the window', await t.ev(f"(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0)(document.getElementById('{panel}').getBoundingClientRect())"))
            await t.ev(f"ST.toggle('{panel}', false)")
        if w >= 1000:
            t.check(f'{at}: the preview and the chosen one stay in the window', await t.ev("(r => r.bottom <= innerHeight + 1)(document.getElementById('st-side').getBoundingClientRect())") or await t.ev("(c => { c.scrollTop = 1e6; const r = document.getElementById('st-side').getBoundingClientRect(); const ok = r.top >= 0 && r.bottom <= innerHeight + 1; c.scrollTop = 0; return ok; })(document.getElementById('st-content'))"))
    t.check('with no script error', t.errors, [])


def phone(w, h):
    async def part(t):
        await t.open(w, h, True)
        await fits(t, 'the sample')
        small = "Array.from(document.querySelectorAll('#st input, #st select, #st textarea')).filter(e => e.getClientRects().length && !/checkbox|radio/.test(e.type) && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id || e.name || e.className)"
        await t.ev("ST.toggle('st-rules-panel', true)")
        t.check('no field makes an iPhone zoom', await t.ev(small), [])
        await fits(t, 'the style rules')
        await t.ev("ST.toggle('st-rules-panel', false)")
        await t.click('[data-f="attn"]')
        await t.sees('the filter pressed stays under the finger, the first chosen', f"[(r => r.top > 0 && r.bottom < innerHeight)(document.querySelector('[data-f=\"attn\"]').getBoundingClientRect()), {SEL}]", [True, 6])
        await fits(t, 'what needs a look')
        t.check("the chosen one's panel is under its row", await t.ev("document.getElementById('st-now').previousElementSibling === document.querySelector('.st-row[data-n=\"6\"]')"))
        t.check('and no field in it makes an iPhone zoom', await t.ev(small), [])
        await t.ev("window.__later = []; (st => { window.setTimeout = (f, ms, ...a) => (ms === 7000 ? __later.push(f) && 0 : st(f, ms, ...a)); })(window.setTimeout)")
        await t.click(act(6, 'st:shorter'))
        await t.sees('an answer lies over the foot of the page', f"[{SAID}, (r => r.bottom < document.querySelector('footer').getBoundingClientRect().top && r.left >= 0 && r.right <= innerWidth)(document.getElementById('st-say').getBoundingClientRect())]", ['6 is shortened. Undo', True])
        await t.ev('__later.splice(0).forEach(f => f())')
        await t.sees('and goes by itself after seven seconds', SAID, '')
        await t.click(row(9, '.st-sv-text'))
        await t.sees('the Swedish opens in its row', FOCUS, 'row 9 editor')
        t.check('no field there makes an iPhone zoom either', await t.ev(small), [])
        await fits(t, 'an open editor')
        await t.click('[data-on-click="st:edit-cancel"]')
        await t.click('[data-on-click="st:en-edit"]')
        await t.sees('the English opens under its row', "document.activeElement.className", 'st-en-ta')
        t.check('nor there', await t.ev(small), [])
        await fits(t, 'the English open')
        await t.click('[data-on-click="st:en-cancel"]')
        for panel in ('st-times-panel', 'st-save-panel'):
            await t.click(f'[aria-controls="{panel}"]')
            await t.sees(f'{panel} opens as wide as the page', f"(r => r.left >= 0 && r.right <= innerWidth && r.width > innerWidth - 60)(document.getElementById('{panel}').getBoundingClientRect())")
            t.check('no field in it makes an iPhone zoom', await t.ev(small), [])
            await t.click(f'[aria-controls="{panel}"]')
        t.check('a finger has room for every button', await t.ev("Array.from(document.querySelectorAll('#st .st-btn, #st .st-ibtn, #st .st-seg button')).filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 34).map(e => e.textContent.trim() || e.id)"), [])
        t.check('with no script error', t.errors, [])
    return part


FIRST_VERSION = {'p': {'name': 'Kept.en.srt', 'kind': 'file', 'cues': [
    {'n': 1, 'start': 1000, 'end': 3000, 'raw': 'Where were you?', 'pos': '', 'ital': False, 'en': 'Where were you?', 'removed': False, 'sv': 'Var var du?', 'why': '', 'by': 'google', 'err': '', 'pieces': None},
    {'n': 2, 'start': 3500, 'end': 6000, 'raw': 'At home.', 'pos': '', 'ital': False, 'en': 'At home.', 'removed': False, 'sv': 'Hemma hos mig.', 'why': '', 'by': 'you', 'prev': 'Hemma.', 'err': '', 'pieces': None},
    {'n': 3, 'start': 6500, 'end': 8000, 'raw': '[laughs]', 'pos': '', 'ital': False, 'en': '', 'removed': True, 'sv': None, 'why': '', 'by': '', 'err': '', 'pieces': None}]}, 'sel': 2}
FULL = """(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__full && String(v).length > 900) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; })();"""


async def elsewhere(t):
    await t.open(scripts=(NO_TRANSLATOR,))
    await t.sees('without the translator, the open model is chosen by itself', both("document.getElementById('st-eng-opus').checked", text('#st-chrome-state'), text('#st-eng-now')), [True, 'Not in this browser', 'Open model'])
    t.check('and its download announced', 'about 105 MB' in await t.ev(text('#st-estimate')))
    t.check('no script error there', t.errors, [])
    await t.close()

    await t.open(kept={'kvot-st-v1:project': J(FIRST_VERSION), 'kvot-st-v1:settings': J({'engine': 'chrome', 'engineChosen': False, 'audience': 'adult', 'maxLen': 42, 'dash': 'nospace', 'sdh': 'remove', 'fillers': True, 'extend': True, 'encoding': 'cp1252'})})
    await t.sees("work kept by the page's first version is there", both(text('#st-file-name'), sv(1), sv(2), SEL, COUNTS, 'ST.S.set.encoding'), ['Kept.en.srt', 'Var var du?', 'Hemma hos mig.', 2, [2, 0, 1, None], 'cp1252'])
    await t.click('#st-now [data-on-click="st:put-back-now"]')
    await t.sees('what was written before an edit can still be put back', sv(2), 'Hemma.')
    t.check('no script error there', t.errors, [])
    await t.close()

    await t.open(kept={'kvot-st-v1:project': '{"p": {"cues": "no', 'kvot-st-v1:settings': '[1, 2'})
    await t.sees('kept work that cannot be read is let be', text('#st-file-name'), 'Sample scene')
    t.check('no script error there', t.errors, [])
    await t.close()

    await t.open(scripts=(STANDINS, FULL))
    await opened(t, TEST_FILM)
    await t.ev('window.__full = true')
    await t.click('#st-go')
    await t.sees('no room to keep the work: it is said', SAID, 'This browser has no room to keep the work. Save it before you close the page.')
    await t.click('#st-save-more')
    await t.sees('where it is saved, too', f"{text('#st-save-info')}.startsWith('This browser has no room to keep the work, so save it before you close the page.')")
    await t.close()

    await t.open(url=f'http://127.0.0.1:{HTTP}/index.html')
    await t.sees('the front page has the card', "(a => a && a.querySelector('.project-card-title').textContent)(document.querySelector('#project-grid a[href=\"./svensk_text.html\"]'))", 'Svensk text')
    t.check('no script error there', t.errors, [])


PARTS = {
    'start': start, 'sample': sample, 'run': run, 'stop': stop, 'behind': behind, 'work': work, 'look': look, 'kinds': kinds, 'edit': edit, 'leave': leave, 'english': english, 'shape': shape, 'search': search, 'times': shift,
    'film': film, 'tracks': tracks, 'beside': beside, 'open': ask, 'save': save, 'keys': keys, 'play': playing, 'sizes': sizes,
    'phone': phone(390, 664), 'phone-375': phone(375, 548), 'phone-360': phone(360, 560), 'elsewhere': elsewhere,
}

if __name__ == '__main__':
    sys.exit(asyncio.run(play(PARTS, sys.argv[1:])))
