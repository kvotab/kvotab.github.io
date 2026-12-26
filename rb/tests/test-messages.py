"""What the page tells its reader: the banner, the sign in the files bar, the
list of messages, and the report of a problem (rb-messages.js).

    python3 resources/tests/serve.py 8893          (from the root of the site)
    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 rb/tests/test-messages.py [part …]

The parts: banner, list, report, phone.
"""
import asyncio
import re
import sys
import tempfile
import urllib.parse

import h5py
import numpy as np

from page import SHIFT, Browser, check, report

PARTS = ('banner', 'list', 'report', 'phone')

HOSTILE = '<img src=x onerror="window.__run = true">.h5'

WITHIN = r"""
window.__copied = [];
window.addEventListener('DOMContentLoaded', () => {
  navigator.clipboard.writeText = (text) => { __copied.push(text); return Promise.resolve(); };
});
/* The banner's clock, twenty times as fast; how long it was asked for is kept */
window.__asked = [];
const __own = window.setTimeout;
window.setTimeout = (f, ms, ...rest) => {
  if (f && f.name === 'hideFailureBanner') { __asked.push(ms); return __own(f, ms / 20, ...rest); }
  return __own(f, ms, ...rest);
};
window.__shown = (e) => !!e && e.getClientRects().length > 0 && e.checkVisibility();
window.__text = (e) => (__shown(e) ? e.textContent.trim() : '');
window.__banner = () => {
  const b = document.getElementById('failureBanner');
  return __shown(b) ? [__text(b.querySelector('.failure-banner-text')), __text(b.querySelector('.failure-banner-more')), b.className.replace(/failure-banner|show/g, '').trim()] : null;
};
window.__sign = () => { const s = document.getElementById('rbMessages'); return __shown(s) ? s.title : null; };
window.__dialog = () => {
  const d = document.getElementById('messagesDialog');
  if (!__shown(d)) return null;
  return { says: [...d.querySelectorAll('.rb-msg-text')].map(__text), none: __text(d.querySelector('.rb-msg-none')), status: __text(d.querySelector('.python-copied')) };
};
window.__press = (words) => { const b = [...document.querySelectorAll('#messagesDialog button, #messagesDialog a')].find(b => b.textContent === words); b.scrollIntoView({ block: 'nearest' }); b.click(); };
"""

SIGN_OF_ONE = '1 message of what went wrong: read it, or report a problem'


async def of_banner(browser, folder):
    print('\nthe banner')
    page = await browser.page('/rb.html', before=WITHIN)
    check('a page where nothing has gone wrong has no sign of it', await page.ev('[__sign(), __banner()]'), [None, None])
    await page.ev("notifyUser('There is no chart to download yet.')")
    check('what is not an error is said without a way to report it', await page.ev('[__banner(), __sign()]'), [['There is no chart to download yet.', '', 'tone-info'], None])
    await page.ev("reportFailure('loadThing', new TypeError('x is not a function'), { userMessage: 'climate.h5 could not be opened' })")
    check('an error has one, and a sign is in the files bar', await page.ev('[__banner(), __sign()]'), [['climate.h5 could not be opened (x is not a function)', 'Details', 'tone-error'], SIGN_OF_ONE])
    await page.ev("reportFailure('loadThing', new Error('two'), { userMessage: 'soil.h5 could not be opened' })")
    check('of several at once the banner says how many there are to read', (await page.ev('__banner()'))[1], 'All 2 messages')
    check('  and so does the sign', await page.ev('__sign()'), '2 messages of what went wrong: read them, or report a problem')
    check('  which is its name for a screen reader too', await page.ev("document.getElementById('rbMessages').getAttribute('aria-label') === __sign()"))
    await page.ev("reportFailure('aside', new Error('three'))")
    check('what the reader was not told of changes neither', await page.ev('[__banner()[1], __sign().slice(0, 2)]'), ['All 2 messages', '2 '])
    await page.until('!__banner()', 'the banner gone')
    check('it goes by itself', await page.ev('__asked'), [6000, 12000, 12000])
    await page.ev("reportFailure('loadThing', new Error('four'), { userMessage: 'It failed' })")
    check('an error after it is one again', (await page.ev('__banner()'))[1], 'Details')
    await page.move('#failureBanner .failure-banner-text')
    # (what would have hidden it: a clock like its own, set after it)
    await page.ev('new Promise(told => setTimeout(() => told(true), 700))')
    check('  and stays while the mouse is on it', (await page.ev('__banner()'))[0], 'It failed (four)')
    await page.ev("reportFailure('loadThing', new Error('five'), { userMessage: 'It failed' })")
    await page.ev('new Promise(told => setTimeout(() => told(true), 700))')
    check('  what comes meanwhile too', (await page.ev('__banner()'))[:2], ['It failed (five)', 'All 2 messages'])
    await page.send('Input.dispatchMouseEvent', type='mouseMoved', x=5, y=700)
    await page.until('!__banner()', 'the banner gone')
    check('  until it has left', (await page.ev('__asked'))[-1], 4000)
    await page.ev("setTimeout(() => { throw new Error('out of a timer'); }, 0); Promise.reject(new Error('left alone')); true")
    await page.until("_messages.filter(m => /timer|alone/.test(m.detail)).length === 2", 'both heard')
    check('errors that nobody foresaw are told, and kept', await page.ev("_messages.filter(m => /timer|alone/.test(m.detail)).map(m => m.text).sort()"),
          ['A background task failed (left alone)', 'Something on this page stopped working (out of a timer)'])
    await page.close()


async def of_list(browser, folder):
    print('\nthe list')
    page = await browser.page('/rb.html', before=WITHIN)
    await page.ev(f"reportFailure('openFile', new Error('not HDF5'), {{ userMessage: {HOSTILE!r} + ' could not be opened' }})")
    await page.ev("notifyUser('Saved.', { tone: 'success' })")
    await page.ev("reportFailure('drawChart', new RangeError('too long'), { userMessage: 'The chart could not be drawn' })")
    await page.click('#failureBanner .failure-banner-more')
    await page.until('__dialog()', 'the dialog')
    check('the last error is the first, and what is not one is left out', (await page.ev('__dialog()'))['says'],
          ['The chart could not be drawn (too long)', f'{HOSTILE} could not be opened (not HDF5)'])
    check('  the banner is gone', await page.ev('__banner()'), None)
    check('  a name is written as it is, whatever is in it', await page.ev("[document.querySelectorAll('#messagesDialog img').length, window.__run === undefined]"), [0, True])
    check('the keyboard is in the report, where what was done is to be written', await page.ev("[document.activeElement.id, document.activeElement.selectionStart, document.activeElement.value.slice(0, 33)]"), ['messagesReport', 31, 'What I did, and what happened:\n\n\n'])
    check('  the page under it has none of it', await page.ev("(() => { const d = document.querySelector('#messagesDialog [role=dialog]'); return [d.getAttribute('aria-modal'), document.getElementById(d.getAttribute('aria-labelledby')).textContent]; })()"), ['true', 'Messages and problem reports'])
    check('the details are folded away', await page.ev("[...document.querySelectorAll('#messagesDialog pre')].map(__shown)"), [False, False])
    await page.click('#messagesDialog summary')
    await page.until("__shown(document.querySelector('#messagesDialog pre'))", 'unfolded')
    detail = await page.ev("document.querySelector('#messagesDialog pre').textContent")
    check('  what was being done, and what the error said', detail.split('\n')[:2], ['in drawChart', 'RangeError: too long'])
    await page.ev("document.querySelector('#messagesDialog .rb-msg-list').focus()")
    await page.key('Tab', SHIFT)
    check('the keyboard stays within', await page.ev("document.activeElement.textContent"), 'Write an e-mail')
    await page.key('Tab')
    check('  either way', await page.ev("document.activeElement.className"), 'rb-msg-list')
    await page.key('Escape')
    await page.until('!__dialog()', 'the dialog closed')
    check('closed, the keyboard is on the sign', await page.ev('document.activeElement.id'), 'rbMessages')
    await page.click('#rbMessages')
    await page.until('__dialog()', 'the dialog again')
    await page.ev("reportFailure('later', new Error('meanwhile'), { userMessage: 'Another' }); __press('Clear')")
    check('cleared, there is nothing', await page.ev('__dialog()'), {'says': [], 'none': 'Nothing has gone wrong in this visit.', 'status': ''})
    check('  in the report either', await page.ev("/No messages\\./.test(document.getElementById('messagesReport').value)"))
    await page.ev("__press('Close')")
    check('  and no sign', await page.ev('[__dialog(), __sign()]'), [None, None])
    await page.ev("for (let i = 0; i < 130; i++) reportFailure('many', new Error(String(i)))")
    check('no more than a hundred are kept, the last ones', await page.ev("[_messages.length, _messages[0].detail.split('\\n')[0], _messages[99].detail.split('\\n')[0]]"), [100, 'Error: 30', 'Error: 129'])
    await page.close()


async def of_report(browser, folder):
    print('\nthe report')
    page = await browser.page('/rb.html', before=WITHIN)
    await page.ev('waitForH5Wasm().then(() => true)')
    await page.drop([folder + '/secret name.h5', folder + '/table.csv'])
    await page.until("fileOrder.length === 2 && document.querySelectorAll('#tree .tree-item.root-node').length === 2", 'the files open')
    await page.drop([folder + '/broken.h5'])
    await page.until('__banner()', 'the failure told')
    told = (await page.ev('__banner()'))[0]
    check('a file that cannot be read is told by its name', 'broken.h5' in told)
    await page.click('#failureBanner .failure-banner-more')
    await page.until('__dialog()', 'the dialog')
    text = await page.ev("document.getElementById('messagesReport').value")
    lines = text.split('\n')
    check('the version is the day of the newest script', bool(re.search(r'^Data Browser, version 20\d\d-\d\d-\d\d at 127\.0\.0\.1:\d+$', text, re.M)))
    check('  of all that the page has', await page.ev("pageVersion() === [...document.scripts].map(s => (/v=(\\d{8})/.exec(s.src) || [])[1]).filter(Boolean).sort().pop().replace(/(....)(..)(..)/, '$1-$2-$3')"))
    check('the browser and its window', [f'Browser: {await page.ev("navigator.userAgent")}' in lines, any(re.match(r'Window: 1400 × 1000, (1 dot|2 dots) a pixel, light', line) for line in lines)], [True, True])
    at = lines.index('Files open: ')
    check('the open files are there by their kinds and sizes', lines[at + 1:at + 3], ['  .h5, 5.9 kB, in memory', '  .csv, 10 B, converted as it was opened'])
    check('  without their names', 'secret' in text, False)
    said = [i for i, line in enumerate(lines) if re.match(r'\d\d:\d\d:\d\d ', line) and line[9:] == told]
    check('what was told, with the time, and what was being done', [len(said), lines[said[0] + 1].startswith('    in ') if said else None], [1, True])
    check('  and nothing of the addresses of the scripts', 'http' in text.split('Messages:')[1], False)
    await page.type('Dropped it.')
    await page.ev("__press('Copy')")
    await page.until("__dialog().status === 'Copied'", 'copied')
    check('it is copied as its reader has made it', (await page.ev('__copied[0]')).split('\n')[:3], ['What I did, and what happened:', 'Dropped it.', ''])
    await page.ev("(() => { const a = [...document.querySelectorAll('#messagesDialog a')].pop(); a.addEventListener('click', e => { window.__href = a.href; e.preventDefault(); }); })()")
    await page.click('[...document.querySelectorAll("#messagesDialog a")].pop()')
    href = await page.ev('__href')
    parts = urllib.parse.parse_qs(urllib.parse.urlsplit(href).query)
    foot = await page.ev("[...document.querySelectorAll('footer a[href^=\"mailto:\"]')].map(a => a.getAttribute('href').replace('mailto:', ''))")
    check('an e-mail is to the address at the foot of the page', [urllib.parse.urlsplit(href).path], foot[:1])
    check('  with the report in it', [parts['subject'][0], parts['body'][0].split('\n')[1]], ['Data Browser: a problem', 'Dropped it.'])
    await page.ev("document.getElementById('messagesReport').value = 'å'.repeat(1600); __press('Write an e-mail')")   # (as an aid presses it, without a pointer)
    body = urllib.parse.parse_qs(urllib.parse.urlsplit(await page.ev('__href')).query)['body'][0]
    check('  one too long for a mail program is cut, and says so', [body.count('å'), body.split('\n')[1]], [1500, '… (the rest: press Copy, and paste it here)'])
    # a fault in what shows a selection: planted, there being none known
    await page.ev("closeMessages(), window.__shows = showNodeAttributes, window.showNodeAttributes = () => { throw new TypeError('x is null'); }, putSelection({ mode: 'group', items: [{ path: '/', fileKey: 'table.csv' }] })")
    check('what is selected and cannot be shown: that is told too', (await page.ev('__banner()'))[:1], ['What is selected could not be shown. It is a fault of this page (x is null).'])
    await page.ev("window.showNodeAttributes = __shows, putSelection({ mode: 'group', items: [{ path: '/', fileKey: 'table.csv' }] })")
    await page.until("document.querySelectorAll('#info .info-section, #info .rb-contents').length > 0", 'what the next selection shows')
    await page.close()

    print('\nin words for its reader')
    page = await browser.page('/rb.html', before=WITHIN)
    said = await page.ev("""(async () => {
      const thrown = async (f) => { try { await f(); } catch (e) { return e; } };
      const file = (name) => new DOMException('The requested file could not be read, typically due to permission problems.', name);
      const wasm = () => new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,7,5,1,1,102,0,0,10,5,1,3,0,0,11]))).exports.f();
      return Object.entries({
        'no answer': whyFailed(await thrown(() => fetch('http://127.0.0.1:1/x.h5'))),
        'Firefox': whyFailed(new TypeError('NetworkError when attempting to fetch resource.')), 'Safari': whyFailed(new TypeError('Load failed')),
        'status': [404, 403, 429, 503, 418].map(n => whyFailed(new Error(`HTTP ${n}`))),
        'moved': whyFailed(file('NotReadableError')), 'gone': whyFailed(file('NotFoundError')),
        'too large': whyFailed(await thrown(() => new Float64Array(2 ** 52))), 'allocation': whyFailed(new RangeError('Array buffer allocation failed')),
        'cut': whyFailed(await thrown(() => new DataView(new ArrayBuffer(4)).getInt32(2))),
        'stopped': whyFailed(await thrown(wasm)), 'aborted': whyFailed(new Error('Aborted(OOM). Build with -sASSERTIONS for more info.')),
        'a fault': whyFailed(await thrown(() => null.x)),
        'written': whyFailed('it holds no table'), 'whole': whyFailed(new Error('It is empty.')), 'in brackets': whyFailed('It is damaged. (HDF5 says: no.)'),
        'named': [['a.h5', 'a.h5: It is cut short.'], ['a.h5', 'a.h5 could not be read: it is cut short'], ['a.h5', 'a.h5 is empty.'], ['a', 'ab: no'], ['a.h5', new Error('the time is not a number')]].map(([n, e]) => notOpened(n, e)),
        'from': notOpened('a.h5', 'HTTP 404', ' from Google Drive'),
      });
    })()""")
    said = dict(said)
    no_answer = 'No answer came that the page may read: the address is wrong, the server cannot be reached, or it does not let other sites read its files (CORS). A file that has been downloaded can be opened from this computer.'
    check('a request without an answer, as each browser has it', [said['no answer'], said['Firefox'], said['Safari']], [no_answer] * 3)
    check('a server that says no', said['status'], [
        'The server answered HTTP 404: there is no such file there.', 'The server answered HTTP 403: it does not give the file to everyone.',
        'The server answered HTTP 429: it has been asked too often, and may answer in a while.', 'The server answered HTTP 503: it is in trouble itself, and may answer later.',
        'The server answered HTTP 418: it does not give the file.'])
    check('a file on the disk that has moved', [said['moved'], said['gone']], ['The browser cannot read it: it has been changed or moved since it was chosen, or another program holds it. Choose it again.', 'It is no longer where it was.'])
    check('no more memory', [said['too large'], said['allocation']], ['There is not enough memory for it. Close files that are not needed, or other tabs, and try again.'] * 2)
    check('a file that ends too soon', said['cut'], 'It ends before all that it says it holds: it is cut short, or damaged.')
    check('HDF5 itself stopped', [said['stopped'], said['aborted']], ['The part of the page that reads HDF5 has stopped. Load the page again to go on.'] * 2)
    check('a fault of the page is called that', bool(re.match(r'It is a fault of this page \(.*null.*\)\.', said['a fault'])))
    check('what was written for the reader is a sentence', [said['written'], said['whole'], said['in brackets']], ['It holds no table.', 'It is empty.', 'It is damaged. (HDF5 says: no.)'])
    check('  with the name of the file once', said['named'], ['a.h5 could not be opened. It is cut short.', 'a.h5 could not be opened. It is cut short.', 'a.h5 could not be opened. It is empty.', 'a could not be opened. Ab: no.', 'a.h5 could not be opened. The time is not a number.'])
    check('  and where it was to come from', said['from'], 'a.h5 could not be opened from Google Drive. The server answered HTTP 404: there is no such file there.')
    await page.close()


async def of_phone(browser, folder):
    print('\non a phone')
    page = await browser.page('/rb.html', size=(390, 760), mobile=True, before=WITHIN)
    await page.ev("reportFailure('loadThing', new TypeError('x is not a function'), { userMessage: 'climate.h5 could not be opened' })")
    check('the banner is within the window', await page.ev("(() => { const b = document.getElementById('failureBanner').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; })()"))
    await page.click('#failureBanner .failure-banner-more')
    await page.until('__dialog()', 'the dialog')
    check('the dialog too, its buttons to be reached', await page.ev("""(() => {
      const d = document.querySelector('#messagesDialog [role=dialog]').getBoundingClientRect();
      const b = [...document.querySelectorAll('#messagesDialog .url-dialog-buttons > *')].filter(__shown).map(b => b.getBoundingClientRect());
      return [d.left >= 0 && d.right <= innerWidth, d.top >= 0, b.every(r => r.left >= d.left && r.right <= d.right), document.documentElement.scrollWidth <= innerWidth];
    })()"""), [True, True, True, True])
    check('  and its field is not zoomed into', await page.ev("parseFloat(getComputedStyle(document.getElementById('messagesReport')).fontSize) >= 16"))
    await page.close()


def folder_of(where):
    with h5py.File(where + '/secret name.h5', 'w') as f:
        f['x'] = np.arange(500.0)
    with open(where + '/table.csv', 'w', encoding='utf-8') as f:
        f.write('a;b\n1;2\n3;')
    with open(where + '/secret name.h5', 'rb') as f:
        whole = f.read()
    with open(where + '/broken.h5', 'wb') as f:
        f.write(whole[:900])


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    with tempfile.TemporaryDirectory() as folder:
        folder_of(folder)
        async with Browser() as browser:
            for part, run in (('banner', of_banner), ('list', of_list), ('report', of_report), ('phone', of_phone)):
                if part in asked:
                    await run(browser, folder)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
