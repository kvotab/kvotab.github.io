"""Opening a file from the landing page: which projects are offered for it, and
that the one chosen gets it.

    python3 resources/tests/site/test-chrome-landing-files.py               # all
    python3 resources/tests/site/test-chrome-landing-files.py asked proj    # these

landing-open.js knows by a file's type, and for a few by what is in it, which
projects take it; it opens the one chosen in a tab of its own and drops the
file there. Nothing on the project's side knows of this, so a change to how a
project takes a dropped file can break it without a word: here a file is handed
to every project that is offered for one, and looked for on that project's page.
The files are made here, or are small fixtures of the projects' own tests.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. The projects fetch their libraries from the CDNs they always do. Exit
status is 0 when every check passes.
"""
import asyncio, base64, io, json, mimetypes, pathlib, re, struct, sys, tempfile, wave, zlib

from landing_driver import Tab, run

ROOT = pathlib.Path(__file__).resolve().parents[3]
SCRIPT = (ROOT / 'resources/js/landing-open.js').read_text(encoding='utf-8')

# The dialog as it stands.
ASKED = """const d = document.querySelector('.opener');
  return !d.open ? null : { title: d.querySelector('.opener-title').textContent, note: d.querySelector('.opener-note').textContent,
    of: [...d.querySelectorAll('.opener-list button')].map(b => b.querySelector('.opener-name').textContent),
    as: [...d.querySelectorAll('.opener-as')].map(b => b.textContent), blind: [...d.querySelectorAll('.opener-list img')].filter(i => !i.getAttribute('src')).length,
    said: d.querySelector('.opener-said').textContent, focus: document.activeElement.textContent };"""

# Everything there is to read on a page, in its fields and its frames too.
READ = """(() => { const out = []; const walk = doc => { if (doc.body) out.push(doc.body.innerText);
    doc.querySelectorAll('input:not([type=file]), textarea').forEach(i => out.push(i.value));
    doc.querySelectorAll('iframe').forEach(f => { try { if (f.contentDocument) walk(f.contentDocument); } catch (e) {} }); };
  walk(document); return out.join('\\n'); })()"""


async def drop(tab, *files):
    """Files let go of on the landing page: (name, contents) each, of the types that the system gives them."""
    await tab.ev(f"""(() => {{
      const held = new DataTransfer();
      for (const [name, type, data] of {json.dumps([[n, mimetypes.guess_type(n)[0] or '', base64.b64encode(c if isinstance(c, bytes) else c.encode()).decode()] for n, c in files])}) {{
        held.items.add(new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name, {{ type }}));
      }}
      const last = document.querySelector('.opener'); if (last.open) last.close();
      document.querySelector('.opener-title').textContent = '';
      for (const type of ['dragenter', 'dragover', 'drop']) document.querySelector('.landing').dispatchEvent(new DragEvent(type, {{ bubbles: true, cancelable: true, dataTransfer: held }}));
    }})()""")
    await tab.until("document.querySelector('.opener').open && document.querySelector('.opener-title').textContent", 10)


async def asked(t, chrome):
    """What the page says of a file, and how it is said."""
    tab = await Tab(chrome).open()
    await tab.load()
    projects = await tab.js("return Object.fromEntries(KVOT.PROJECTS.map(p => [p.href.slice(2), p.label]))")
    named = set(re.findall(r"'(\w+\.html)'", SCRIPT))
    t.check('every page that is offered is a project', sorted(p for p in named if p not in projects), [])
    # The one project that lists what it opens where it can be read from here.
    opens = re.search(r'const OPEN_EXT = \[(.*?)\]', (ROOT / 'smui/js/smui-app.js').read_text(encoding='utf-8')).group(1)
    offered = [e for types, takers in re.findall(r"^    \['([\w ]+)', \{(.*?)\}\]", SCRIPT, re.M | re.S) if "'smui.html'" in takers for e in types.split()]
    t.check('statsmodels opens every type that it is offered for', [len(offered) > 20, [e for e in offered if f"'.{e}'" not in opens]], [True, []])

    for name, contents, want in (
            ('data.h5', '', ['Data Browser', 'User Interface for statsmodels', 'Simple Functions']),
            ('DATA.H5', '', ['Data Browser', 'User Interface for statsmodels', 'Simple Functions']),
            ('flow.nc', '', ['Data Browser', 'User Interface for statsmodels']),
            ('runs.npz', '', ['Data Browser']),
            ('report.docx', '', ['Zoterify', 'SKB Reference Checker']),
            ('bok.se', '', ['Digital årsredovisning', 'Inkomstdeklaration']),
            ('song.flac', '', ['Karaoke']),
            ('any.json', '{"a": 1}', ['Data Browser', 'User Interface for statsmodels', 'Kompartment']),
            # What is in it says whose it is, before what its type could be.
            ('case.json', '{"app": "kvot-farf31", "version": 1}', ['FARF31 Far-Field Transport', 'Data Browser', 'User Interface for statsmodels', 'Kompartment']),
            ('places.json', '{"type": "FeatureCollection", "features": []}', ['Swedish Coordinate Conversions', 'Data Browser', 'User Interface for statsmodels', 'Kompartment']),
            ('ensdf.060', ' 60NI    ADOPTED LEVELS', ['Chart of Nuclides', 'Dose Coefficients'])):
        await drop(tab, (name, contents))
        got = await tab.js(ASKED)
        t.check(f'{name}: {contents or "by its type"}', [got['title'], got['of'], got['blind']], [f'Open {name} in', want, 0])
    t.check('the likeliest has the keyboard, and each says as what', [got['focus'].startswith('Chart of Nuclides'), got['as']], [True, ['as decay data', 'as decay data']])
    await tab.key('ArrowDown')
    down = (await tab.js(ASKED))['focus']
    await tab.key('ArrowUp')
    t.check('the arrows go down the list and up', [down.startswith('Dose'), (await tab.js(ASKED))['focus'].startswith('Chart')], [True, True])
    await tab.key('Escape')
    t.check('Escape closes it', await tab.until("!document.querySelector('.opener').open"))

    await drop(tab, ('one.csv', '1'), ('two.csv', '2'))
    got = await tab.js(ASKED)
    t.check('several files: the projects that take them all', [got['title'], got['of'][0], 'the files from this one' in got['note']], ['Open 2 files in', 'User Interface for statsmodels', True])
    await drop(tab, ('one.mp3', ''), ('two.docx', ''))
    t.check('a mixture that no project takes', [(await tab.js(ASKED))[k] for k in ('title', 'note', 'of')], ['2 files', 'No project takes all of these together. Try one of them at a time.', []])
    await drop(tab, ('some.xyz', ''))
    t.check('a type that no project opens', [(await tab.js(ASKED))[k] for k in ('title', 'note', 'of')], ['some.xyz', 'No project here opens .xyz files.', []])
    await drop(tab, ('README', 'hello'))
    t.check('no type', (await tab.js(ASKED))['note'].startswith('The file’s name does not say what type it is'))
    await drop(tab, ('<img src=x onerror=alert(1)>.csv', ''))
    t.check('a name is text', await tab.js("return [document.querySelectorAll('.opener-title img').length, document.querySelector('.opener-title').textContent]"), [0, 'Open <img src=x onerror=alert(1)>.csv in'])
    await tab.press('.opener-close')
    t.check('the cross closes it', await tab.until("!document.querySelector('.opener').open"))

    # Real drags, from outside the browser: a file, a folder, and none of them a link of the page's own.
    with tempfile.TemporaryDirectory() as folder:
        (pathlib.Path(folder) / 'sub').mkdir()
        (pathlib.Path(folder) / 'points.gpx').write_text('<gpx/>')
        for path, title in ((f'{folder}/points.gpx', 'Open points.gpx in'), (f'{folder}/sub', 'sub')):
            data = {'items': [], 'files': [path], 'dragOperationsMask': 1}
            await tab.call('Input.dispatchDragEvent', {'type': 'dragEnter', 'x': 600, 'y': 400, 'data': data})
            for _ in range(50):                      # a browser tells it again and again
                await tab.call('Input.dispatchDragEvent', {'type': 'dragOver', 'x': 600, 'y': 400, 'data': data})
                said = await tab.ev("(() => { const v = document.querySelector('.drop-veil'); return !v.hidden && v.textContent; })()")
                if said:
                    break
            t.check('while it is held over the page the page says what will happen', said, 'Drop it to see which projects open it')
            await tab.call('Input.dispatchDragEvent', {'type': 'drop', 'x': 600, 'y': 400, 'data': data})
            await tab.until(f"document.querySelector('.opener-title').textContent === {json.dumps(title)}", 10)
            got = await tab.js(ASKED)
            t.check(f'let go: {title}', [got['title'], await tab.ev("document.querySelector('.drop-veil').hidden")], [title, True])
        t.check('a folder is not taken, and it is said who takes one', [got['of'], got['note'].startswith('This is a folder.')], [[], True])
        await tab.key('Escape')
        await tab.call('Input.dispatchDragEvent', {'type': 'dragEnter', 'x': 600, 'y': 400, 'data': data})
        await tab.call('Input.dispatchDragEvent', {'type': 'dragOver', 'x': 600, 'y': 400, 'data': data})
        await tab.call('Input.dispatchDragEvent', {'type': 'dragCancel', 'x': 600, 'y': 400, 'data': data})
        t.check('given up, the page is as it was', await tab.until("document.querySelector('.drop-veil').hidden"))
    await tab.ev("""(() => { const held = new DataTransfer(); held.setData('text/plain', 'x'); const l = document.querySelector('.project-card');
      l.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: held })); held.items.add(new File([], 'x.csv')); l.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: held })); })()""")
    t.check('a link of the page dragged about is no file', await tab.ev("document.querySelector('.drop-veil').hidden"))
    await tab.ev("document.querySelector('.project-card').dispatchEvent(new DragEvent('dragend', { bubbles: true }))")

    # The button: the same, by the browser's own window.
    await tab.call('Page.setInterceptFileChooserDialog', {'enabled': True})
    await tab.ev("window.__pressed = 0; document.querySelector('.finder-tools input[type=file]').addEventListener('click', () => { window.__pressed++; })")
    await tab.press('.finder-open')
    t.check('“Open a file…” opens the browser’s window for one', await tab.until('window.__pressed === 1'))
    t.check('nothing went wrong', tab.faults, [])

    # The project's tab cannot open, or goes away.
    await tab.ev("window.open = () => null")
    await drop(tab, ('points.gpx', '<gpx/>'))
    await tab.press('.opener-list button')
    t.check('where no tab may open it is said what to do', (await tab.js(ASKED))['said'],
            'The browser did not let a new tab open. Allow it for this page, or open Swedish Coordinate Conversions yourself and drop the file there.')
    await tab.ev("window.open = () => ({ closed: true })")
    await tab.press('.opener-list button')
    t.check('a tab that is closed at once', await tab.until("document.querySelector('.opener-said').textContent.includes('was closed') && document.querySelector('.opener-said').textContent"),
            'Swedish Coordinate Conversions was closed before it had the file.')

    # A page that has just come up may answer before it can do anything with a file: here one that only notes what comes.
    await tab.ev("""(() => { const frame = document.createElement('iframe'); document.body.append(frame);
      const page = frame.contentWindow, came = window.__came = [];
      for (const type of ['dragover', 'drop']) page.addEventListener(type, e => { e.preventDefault(); came.push([type, performance.now(), e.dataTransfer.files.length]); });
      window.open = () => page; })()""")
    await tab.press('.opener-list button')
    await tab.until("!document.querySelector('.opener').open", 10)
    t.check('the file is let go of once, and not at the first answer', await tab.js("""
        const drops = __came.filter(c => c[0] === 'drop'); return [drops.length, drops[0][2], __came[0][0], drops[0][1] - __came[0][1] > 150];"""), [1, 1, 'dragover', True])
    await tab.close()


def silence():
    out = io.BytesIO()
    with wave.open(out, 'wb') as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(8000), w.writeframes(bytes(16000))
    return out.getvalue()


BOOKS = '\r\n'.join('''#FLAGGA 0
#PROGRAM "x" 1
#FORMAT PC8
#GEN 20250101
#SIETYP 4
#ORGNR 556677-8899
#FNAMN "Exempel AB"
#RAR 0 20240101 20241231
#KONTO 1930 "Bank"
#KONTO 2081 "Aktiekapital"
#KONTO 2099 "Arets resultat"
#KONTO 3001 "Intakter"
#KONTO 8999 "Arets resultat"
#UB 0 1930 125000
#UB 0 2081 -25000
#UB 0 2099 -100000
#RES 0 3001 -100000
#RES 0 8999 100000
'''.split('\n'))

def picture():
    """A PNG of nothing but a disc."""
    n, chunk = 120, lambda kind, data: struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    rows = b''.join(b'\0' + bytes(0 if (x - 60) ** 2 + (y - 60) ** 2 < 1600 else 255 for x in range(n)) for y in range(n))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 0, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


# The project's page, the file, what is in it, and what is then to be read on
# the page: something out of the file, or what is said about it. (Its name
# alone may stand there before the page has it.) Where the place for files is
# not in view as the page opens, also what shows that it has been brought there.
HANDED = [
    ('rb', 'numbers.json', '{"weights": [1, 2, 3]}', '/ (numbers.json)'),
    ('rb', 'depths.csv', 'depth,flow\n1,2\n3,4\n', '/ (depths.csv)'),
    ('smui', 'table.csv', 'height,weight\n1,2\n3,4\n', 'Opened table.csv: 2 rows × 2 columns'),
    ('pylab', 'script.m', 'x = 1;\n', 'when it is ready'),
    ('kompartment', 'decay.json', ROOT / 'kompartment/examples/decay-chain.json', 'Neptunium series ingrowth'),
    ('rtm', 'mine.rtm', '<SETTINGS>\nTEND = 7.25\n', 'TEND = 7.25'),
    ('facsimile', 'mine.fac', '* a model of 1987 ;\n', 'a model of 1987'),
    ('FARF31', 'in.dat', ROOT / 'farf31/tests/fixture/in.dat', 'uchain'),
    ('erosion_corrosion', 'holes.csv', 'a,b\n1,2\n', 'holes.csv: Not a hydro table'),
    ('SimpleFunctions', 'water.csv', 'pH,Ca,Cl,Na,SO4,Si,I,HCO3\n7.21,0.02,0.1,0.09,0.003,0.0002,0.15,0.002\n', 'water.csv'),
    ('distributions', 'values.txt', '1.25\n2.5\n3.75\n4.125\n6.5\n', '4.125',
     "document.getElementById('tab-fit').getAttribute('aria-selected') === 'true'"),
    ('proj', 'points.csv', 'name,lat,lon\nUppsala,59.8586,17.6389\nSolna,59.36,18.0009\n', 'points.csv: 2 rows'),
    ('ensdf', 'ensdf.003', ROOT / 'ensdf/tests/fixture/ensdf.003', 'ensdf.003: '),
    ('dose_coefficients', 'ensdf.003', ROOT / 'ensdf/tests/fixture/ensdf.003', 'ensdf.003'),
    ('canister_inventory', 'packed.json', '{"C-1": {"packing_date": "2045-01-01", "fuel_elements": {}}}', 'packed.json'),
    ('skb_qa_summary', 'case.toml', 'title = "x"\n', '1 TOML file read'),
    ('skbref', 'report.docx', ROOT / 'zoterify/tests/fixtures/fixture.docx', 'report.docx'),
    ('zoterify', 'report.docx', ROOT / 'zoterify/tests/fixtures/fixture.docx', 'report.docx is open.'),
    ('arsredovisning', 'bok.se', BOOKS, 'Exempel AB'),
    ('arsredovisning', 'handling.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body><p>x</p></body></html>', 'handling.xhtml',
     "(r => r.top < 640 && r.bottom > 0)(document.getElementById('drop-zone').getBoundingClientRect())"),       # 640: a small window
    ('inkomstdeklaration', 'bok.se', BOOKS, 'Exempel AB'),
    ('svensk_text', 'film.srt', '1\n00:00:01,000 --> 00:00:02,000\nA quiet morning\n', 'A quiet morning'),
    ('karaoke', 'Tystnaden.wav', silence(), 'Tystnaden'),
    ('vectorize', 'ring.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><circle cx="40" cy="30" r="20"/></svg>', '80 × 60 px'),
    ('sudoku', 'photo.png', picture(), 'No sudoku grid was found'),
]


def handed(page, name, contents, want, shown=None):
    """The part that hands one file to one project."""
    async def part(t, chrome):
        tab = await Tab(chrome).open(outside=True)
        await tab.load()
        await drop(tab, (name, contents.read_bytes() if isinstance(contents, pathlib.Path) else contents))
        at = await tab.js(f"""const label = KVOT.PROJECTS.find(p => p.href === './{page}.html').label;
            return [...document.querySelectorAll('.opener-name')].findIndex(e => e.textContent === label)""")
        if not t.check(f'{name}: it is offered', at >= 0):
            return await tab.close()
        await tab.press(f'.opener-list li:nth-child({at + 1}) button')
        opened = await tab.opened()
        t.check(f'{name}: the project opens in a tab of its own', opened is not None)
        if opened:
            t.check(f'{name}: it has the file', bool(await opened.until(f'{READ}.includes({json.dumps(want)})', 90)))
            if shown:
                t.check(f'{name}: and shows it', bool(await opened.until(shown)))
            t.check(f'{name}: and this page has done with it', await tab.until("!document.querySelector('.opener').open"))
            t.check(f'{name}: the project is one of those opened lately', await tab.js("return JSON.parse(localStorage.getItem('kvot-recent'))"), [f'{page}.html'])
        await tab.close()
    part.__name__ = page
    return part


PARTS = [asked] + [handed(*h) for h in HANDED]

if __name__ == '__main__':
    asyncio.run(run(PARTS, sys.argv[1:], together=5))
