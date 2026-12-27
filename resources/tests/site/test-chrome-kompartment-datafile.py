"""Kompartment's page opening, running and saving a model that keeps its lists of values in a data file.

A model may keep its lists of values in an HDF5 file beside it (`data_file`, and a link where each list would
be: kompartment/src/domain/datalinks.js). The page keeps the links in the model and holds the file once; whatever
computes is handed the model with the lists read in (`engineRaw` in kompartment/src/ui/app.js). See the Guide's
*A sample kept in a data file beside the model*.

Checked with real presses and the page's own file pickers, on a model of twelve realisations made here by the
Python package (a list on a parameter, on two entries of an indexed one, and on two points of a lookup table):
  - Open… on the model asks for its data file; given it, the model opens with its links in the JSON tab and none
    of its numbers, and the distribution editor shows a list read from the file;
  - a run and a probabilistic run go, and the probabilistic run's median at the last time is the one of the same
    model with its lists written out (opened and run in the same page);
  - opened without its data file, the model is on screen and a run is refused, naming the file; the file given
    afterwards through Import… (*Use it*) lets the run go;
  - an archive holding the model and its data file opens without asking, and so do the model and its data file
    dropped together, and the model again while the page holds its file;
  - Save as a .zip writes the data file into the archive, which opens again as it is;
  - a lookup table read whole per realisation, its curves in the data file: the run dialog names it and says its
    first curves come round again, *Vary only some* lists it beside the inputs and holds it when it is not ticked,
    the run is the one of the same model with its curves written out, and the run log names it;
  - the Model section names the data file -- its folded heading too, amber while the file is not open -- and how
    many lists are in it; *Write them into the model* puts the numbers into the model, which names no file and
    runs, and one undo puts the links back; *Choose another…* takes the lists from another sample of the same
    lists, asking first, and undo and redo find each file again;
  - a model that names its data file by name alone runs with the file chosen for it under another name;
  - the distribution editor takes a list from a data file for a model that keeps none: the list's own row picked
    to begin with, another dataset's row by its name, the model then naming the file in the same edit as the list
    (one undo takes back both); a row of a matrix whose rows nothing names typed in, with the caret kept, a row
    past the last refused, and part of a row; and a list taken back into the model keeps its values;
  - and that the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Needs the Python package's own dependencies (none) to write the
files. Exit status is 0 when every check passes.
"""
import asyncio, base64, hashlib, io, json, math, os, shutil, sys, tempfile, urllib.request, zipfile
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=four-compartment.json' % HTTP
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
# A data file as h5py writes one, whose matrix /samples/m (3 by 5, (r+1)*10 + c + 0.5) names none of its rows.
H5PY_FILE = os.path.join(REPO, 'kompartment', 'test', 'fixtures', 'data-links.h5')
sys.path.insert(0, os.path.join(REPO, 'kompartment', 'python'))
import kompartment as kp  # noqa: E402

# Downloads caught at the link, and neither of the browser's own pickers, which no test can answer: Save takes the
# download path, and Open the file box that the page puts in itself.
PRELUDE = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
window.__downloads = [];
for (const own of ['showSaveFilePicker', 'showOpenFilePicker']) { try { delete window[own]; } catch (e) { window[own] = undefined; } }
const click = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function () {
  if (this.download && this.href.startsWith('blob:')) {
    window.__downloads.push({ name: this.download, href: this.href });
    return;
  }
  return click.call(this);
};"""


def sampled_model(R=12, seed=9):
    """As the Python package's tests make it: a list on k, on share's two entries and on two points of g."""
    state = [seed]

    def nxt():
        state[0] = (state[0] * 16807) % 2147483647
        return state[0] / 2147483647

    def lst(centre):
        return {'kind': 'pg', 'params': {}, 'values': [centre * math.exp(nxt() - 0.5) for _ in range(R)],
                'trmin': None, 'trmax': None, 'inorder': True, 'pos': 0}

    return {
        'name': 'Lists in a file',
        'simulation': {'start_time': 0, 'end_time': 60, 'output_points': 7, 'spacing': 'linear', 'solver': 'ndf',
                       'rtol': 1e-9, 'abstol': 1e-13, 'time_unit': 'year', 'iterations': R},
        'index_lists': [{'name': 'Paths', 'indices': [{'name': 'p1', 'enabled': True}, {'name': 'p2', 'enabled': True}]}],
        'parameters': [
            {'name': 'k', 'unit': '1/year', 'value': 0.05, 'index_lists': [], 'pdf': lst(0.05)},
            {'name': 'share', 'value': 0.5, 'index_lists': ['Paths'], 'entries': [
                {'index': {'Paths': 'p1'}, 'value': 0.5, 'pdf': lst(0.5)},
                {'index': {'Paths': 'p2'}, 'value': 0.25, 'pdf': lst(0.25)},
            ]},
        ],
        'lookups': [{'name': 'g', 'interpolation': 'linear', 'index_lists': [],
                     'points': [[0, 1, lst(1)], [30, 1.5], [60, 2, lst(2)]]}],
        'compartments': [{'name': 'A', 'initial': '1', 'index_lists': ['Paths']},
                         {'name': 'B', 'initial': '0', 'index_lists': ['Paths']}],
        'transfers': [{'name': 'out', 'from': 'A', 'to': 'B', 'rate': 'k * g * share', 'index_lists': ['Paths']}],
    }


def curves_model(R=12, C=5):
    """As the other engines' tests make it: g read whole per realisation, five curves from the third, under a k
    drawn from a uniform."""
    state = [4]

    def nxt():
        state[0] = (state[0] * 16807) % 2147483647
        return state[0] / 2147483647

    at0 = [0.5 + nxt() for _ in range(C)]
    at60 = [1.5 + nxt() for _ in range(C)]
    return {
        'name': 'Curves in a file',
        'simulation': {'start_time': 0, 'end_time': 60, 'output_points': 7, 'spacing': 'linear', 'solver': 'ndf',
                       'rtol': 1e-9, 'abstol': 1e-13, 'time_unit': 'year', 'iterations': R},
        'parameters': [{'name': 'k', 'unit': '1/year', 'value': 0.05, 'index_lists': [],
                        'pdf': {'kind': 'unif', 'params': {'min': 0.03, 'max': 0.07}, 'values': None,
                                'trmin': None, 'trmax': None, 'inorder': True, 'pos': 0}}],
        'lookups': [{'name': 'g', 'interpolation': 'linear', 'index_lists': [], 'points': [[0, 1], [30, 1.5], [60, 2]],
                     'realisations': {'values': [[a, 1.5, b] for a, b in zip(at0, at60)], 'pos': 2}}],
        'compartments': [{'name': 'A', 'initial': '1', 'index_lists': []},
                         {'name': 'B', 'initial': '0', 'index_lists': []}],
        'transfers': [{'name': 'out', 'from': 'A', 'to': 'B', 'rate': 'k * g', 'index_lists': []}],
    }


def write_files(folder):
    curves = curves_model()
    kp.Model.from_dict(curves).save(os.path.join(folder, 'curves-inline.json'))
    kp.Model.from_dict(curves).save(os.path.join(folder, 'curves.json'), data=os.path.join(folder, 'curves.h5'))
    raw = sampled_model()
    kp.Model.from_dict(raw).save(os.path.join(folder, 'inline.json'))
    kp.Model.from_dict(raw).save(os.path.join(folder, 'linked.json'), data=os.path.join(folder, 'lists.h5'))
    with zipfile.ZipFile(os.path.join(folder, 'bundle.zip'), 'w') as z:
        z.write(os.path.join(folder, 'linked.json'), 'lists-in-a-file.json')
        z.write(os.path.join(folder, 'lists.h5'), 'lists.h5')
    # The same model naming its data file by name alone, and the file under another name.
    with open(os.path.join(folder, 'linked.json')) as f:
        bare = json.load(f)
    bare['data_file'] = {'path': 'lists.h5'}
    with open(os.path.join(folder, 'nosha.json'), 'w') as f:
        json.dump(bare, f)
    shutil.copy(os.path.join(folder, 'lists.h5'), os.path.join(folder, 'renamed.h5'))
    # Another sample of the same lists: the same datasets, other numbers.
    other = sampled_model(seed=17)
    kp.Model.from_dict(other).save(os.path.join(folder, 'linked2.json'), data=os.path.join(folder, 'lists2.h5'))
    return {
        'k': raw['parameters'][0]['pdf']['values'],
        'k2': other['parameters'][0]['pdf']['values'],
        'share p2': raw['parameters'][1]['entries'][1]['pdf']['values'],
    }


def sha256_of(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


# What failed and how many passed, kept outside `main` so that a check that stops the run still has the ones before
# it said.
FAILURES = []
PASSED = [0]


async def main():
    folder = tempfile.mkdtemp(prefix='kompartment-datafile-')
    lists = write_files(folder)
    k_values = lists['k']
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        counter = [0]

        async def cmd(method, params=None, session=None):
            counter[0] += 1
            mid = counter[0]
            message = {'id': mid, 'method': method, 'params': params or {}}
            if session:
                message['sessionId'] = session
            await bws.send(json.dumps(message))
            while True:
                reply = json.loads(await bws.recv())
                if reply.get('id') == mid:
                    return reply

        async def ev(expression):
            reply = await cmd('Runtime.evaluate',
                              {'expression': expression, 'awaitPromise': True,
                               'returnByValue': True, 'timeout': 60000}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
            return result.get('result', {}).get('value')

        async def until(expression, what, tries=150, pause=0.1):
            for _ in range(tries):
                value = await ev(expression)
                if value:
                    return value
                await asyncio.sleep(pause)
            raise AssertionError('waited in vain for ' + what)

        async def give_file(path):
            """The page's own picker, which it puts in the document and clicks: the file set on it."""
            await until("!!document.querySelector('#file-picker')", 'the file picker')
            reply = await cmd('Runtime.evaluate', {'expression': "document.querySelector('#file-picker')"}, session)
            object_id = reply['result']['result']['objectId']
            await cmd('DOM.setFileInputFiles', {'files': [path], 'objectId': object_id}, session)
            await asyncio.sleep(0.3)

        async def open_file(path):
            await ev("document.querySelector('#open').click()")
            await give_file(path)

        async def press(text, within='dialog.modal'):
            ok = await ev("""(() => { const b = [...document.querySelectorAll(%s + ' button')]
              .find((x) => x.textContent.trim().startsWith(%s) && !x.disabled);
              if (!b) return false; b.click(); return true; })()""" % (json.dumps(within), json.dumps(text)))
            if not ok:
                raise AssertionError('no button %r in %s' % (text, within))
            await asyncio.sleep(0.4)

        async def dialog_title():
            return await ev("[...document.querySelectorAll('dialog.modal[open] .modal-title')].map((h) => h.textContent).pop() ?? null")

        async def close_dialogs():
            await ev("[...document.querySelectorAll('dialog.modal[open] .modal-close')].reverse().forEach((b) => b.click())")
            await asyncio.sleep(0.3)

        async def problems():
            return await ev("document.querySelector('#error')?.textContent ?? ''")

        async def flash_text():
            return await ev("document.querySelector('#flash')?.textContent ?? ''")

        async def tab(name):
            await ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % name)
            await asyncio.sleep(0.4)

        async def model_text():
            await tab('model')
            text = await ev("document.querySelector('#json').value")
            await tab('build')
            return text

        async def run_once():
            await ev("document.querySelector('#run').click()")
            await asyncio.sleep(0.3)
            await until("!document.querySelector('#run').disabled", 'the run to finish', tries=300)
            await asyncio.sleep(0.3)

        async def run_probabilistic(said=None):
            """Probabilistic… from the panel, the dialog's own Run, and the median at the last time of B [p1]. What
            the dialog says it will do, and the list of what will be sampled, go into `said` where one is given."""
            await until("!!document.querySelector('.sb-prob')", 'the Probabilistic button')
            await ev("document.querySelector('.sb-prob').click()")
            await asyncio.sleep(0.5)
            if said is not None:
                said.append(await ev("document.querySelector('dialog.modal[open] .prob-summary')?.textContent ?? ''"))
                said.append(await ev("document.querySelector('dialog.modal[open] .prob-plan')?.textContent ?? ''"))
            await press('Run')
            await until("!document.querySelector('#chart-discard').hidden", 'the sample', tries=600)
            await asyncio.sleep(0.5)
            # The Table tab, which lists each series' median at each time.
            await tab('table')
            await asyncio.sleep(0.6)
            cells = await ev("""(() => { const rows = [...document.querySelectorAll('#table-body table tr')];
              return rows.map((r) => [...r.children].map((c) => c.textContent.trim())); })()""")
            await tab('build')
            return cells

        async def model_json():
            return json.loads(await model_text())

        async def model_badge():
            """What the Model section's heading says while folded -- and whether amber -- or None."""
            return await ev("""(() => { const b = document.querySelector('#sb-top [data-section="model"] > summary .panel-section-badge');
              return b ? [b.textContent, b.classList.contains('is-missing')] : null; })()""")

        async def open_model_section():
            await ev("""(() => { const d = document.querySelector('#sb-top [data-section="model"]');
              if (d && !d.open) d.querySelector('summary').click(); })()""")
            await asyncio.sleep(0.4)

        async def datafile_line():
            await open_model_section()
            return await ev("document.querySelector('.model-datafile')?.textContent ?? null")

        async def open_editor(key='k'):
            """The settings of a block from the tree, and its distribution editor from them."""
            await ev("""(() => { const r = document.querySelector('#blocklist [data-key="b:%s"]');
              r.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })()""" % key)
            await until("!!document.querySelector('dialog.modal[open] .insp-pdf')", 'the settings of ' + key)
            await ev("document.querySelector('dialog.modal[open] .insp-pdf').click()")
            await until("!!document.querySelector('dialog.modal[open] .pdf-kept')", 'the distribution editor')

        async def set_select(selector, value):
            ok = await ev("""(() => { const s = document.querySelector(%s); if (!s) return false;
              s.value = %s; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === %s; })()"""
                          % (json.dumps(selector), json.dumps(value), json.dumps(value)))
            if not ok:
                raise AssertionError('no %s to set to %r' % (selector, value))
            await asyncio.sleep(0.4)

        async def press_top(text):
            """A button of the dialog on top: the editor's Done, not one in the settings under it."""
            ok = await ev("""(() => { const d = [...document.querySelectorAll('dialog.modal[open]')].pop();
              const b = d && [...d.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith(%s) && !x.disabled);
              if (!b) return false; b.click(); return true; })()""" % json.dumps(text))
            if not ok:
                raise AssertionError('no button %r in the dialog on top' % text)
            await asyncio.sleep(0.4)

        async def type_into(selector, text):
            """Typed with real key presses, the box's text selected first so the typing takes its place."""
            await ev("(() => { const i = document.querySelector(%s); i.focus(); i.select(); })()" % json.dumps(selector))
            for ch in text:
                await cmd('Input.insertText', {'text': ch}, session)
                await asyncio.sleep(0.25)
            await asyncio.sleep(0.3)

        async def editor_values():
            text = await ev("document.querySelector('dialog.modal[open] textarea.pdf-values')?.value ?? ''")
            return [float(v) for v in text.split()]

        async def editor_warnings():
            return await ev("[...document.querySelectorAll('dialog.modal[open] .pdf-warn')].map((p) => p.textContent).join(' | ')")

        async def undo(back=True):
            await ev("document.querySelector('#%s').click()" % ('undo' if back else 'redo'))
            await asyncio.sleep(0.8)

        failures = FAILURES
        passed = PASSED

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        session = (await cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}))['result']['sessionId']
        await cmd('Page.enable', {}, session)
        await cmd('DOM.enable', {}, session)
        await cmd('Network.enable', {}, session)
        await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, session)
        await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': PRELUDE}, session)
        await cmd('Emulation.setDeviceMetricsOverride',
                  {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
        await cmd('Page.navigate', {'url': PAGE}, session)
        await until("!!document.querySelector('#json') && document.querySelectorAll('.graph-nodes .gnode').length > 1",
                    'the page', tries=150, pause=0.15)

        # --- the same model with its lists written out, for the numbers to come out as ---------------------
        await open_file(os.path.join(folder, 'inline.json'))
        await until("document.title.includes('Lists in a file') || document.querySelectorAll('.graph-nodes .gnode').length === 2",
                    'the inline model')
        inline_table = await run_probabilistic()
        check(len(inline_table) > 3, 'the inline model\'s table is empty: %r' % inline_table[:3])

        # --- Open… on the linked model asks for its data file, and opens with it ---------------------------
        await open_file(os.path.join(folder, 'linked.json'))
        await until("!!document.querySelector('dialog.modal[open]')", 'the data file dialog')
        check(await dialog_title() == 'The model’s data file', 'the dialog is %r' % await dialog_title())
        await press('Choose')
        await give_file(os.path.join(folder, 'lists.h5'))
        await until("!document.querySelector('dialog.modal[open]')", 'the dialog to close')
        await asyncio.sleep(0.8)
        text = await model_text()
        check('"h5": "/parameters/k/values"' in text, 'the JSON tab has no link: %s' % text[:300])
        check(repr(k_values[3])[:12] not in text, 'the JSON tab holds the numbers of the list')
        check('"data_file"' in text and 'lists.h5' in text, 'the JSON tab does not name the data file')
        check(not (await problems()).strip(), 'problems on opening: %r' % await problems())

        # The distribution editor shows the list read from the file.
        await ev("""(() => { const r = document.querySelector('#blocklist [data-key="b:k"]');
          r.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })()""")
        await until("!!document.querySelector('dialog.modal[open] .insp-pdf')", 'the settings of k')
        await ev("document.querySelector('dialog.modal[open] .insp-pdf').click()")
        await until("!!document.querySelector('dialog.modal[open] textarea.pdf-values')", 'the distribution editor')
        shown = await ev("document.querySelector('dialog.modal[open] textarea.pdf-values').value")
        values = [float(v) for v in shown.split()]
        check(values == k_values, 'the editor shows %r, not the file\'s %r' % (values[:3], k_values[:3]))
        note = await ev("document.querySelector('dialog.modal[open] .pdf-linked')?.textContent ?? ''")
        check('data file' in note, 'the editor does not say where the list is: %r' % note)
        await close_dialogs()
        await close_dialogs()

        # A run and a probabilistic run, the latter the same as the model with its lists written out.
        await run_once()
        check(not (await problems()).strip(), 'the run was refused: %r' % await problems())
        linked_table = await run_probabilistic()
        check(linked_table == inline_table,
              'the probabilistic table differs from the inline model\'s: %r vs %r' % (linked_table[:4], inline_table[:4]))

        # --- Save as .zip: the data file goes into the archive -------------------------------------------
        await ev("window.__downloads = []")
        saved = await ev("""(async () => {
          const m = await import('/kompartment/src/ui/app.js');
          const file = await m.modelFileFor('saved.zip', undefined, {});
          const blob = new Blob([file.body]);
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          return btoa(s); })()""")
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(saved))) as z:
            names = z.namelist()
            check('lists.h5' in names, 'the archive holds %r, and no lists.h5' % names)
            model = json.loads(z.read([n for n in names if n.endswith('.json')][0]))
            check(model['data_file']['path'] == 'lists.h5', 'the archive\'s model names %r' % model['data_file'])
            with open(os.path.join(folder, 'saved.zip'), 'wb') as out:
                out.write(base64.b64decode(saved))

        # --- an archive with the model and its data file opens without asking -------------------------------
        for archive in ('bundle.zip', 'saved.zip'):
            await open_file(os.path.join(folder, archive))
            await asyncio.sleep(1.0)
            check(not await ev("!!document.querySelector('dialog.modal[open]')"), '%s asked for the data file' % archive)
            await run_once()
            check(not (await problems()).strip(), '%s: the run was refused: %r' % (archive, await problems()))

        # --- the model and its data file dropped together: opened with it, not asked ---------------------
        await open_file(os.path.join(folder, 'inline.json'))
        await asyncio.sleep(0.8)
        files = [os.path.join(folder, 'linked.json'), os.path.join(folder, 'lists.h5')]
        for kind in ('dragEnter', 'dragOver', 'drop'):
            await cmd('Input.dispatchDragEvent', {'type': kind, 'x': 700, 'y': 450,
                      'data': {'items': [], 'files': files, 'dragOperationsMask': 1}}, session)
            await asyncio.sleep(0.2)
        await asyncio.sleep(1.2)
        check(not await ev("!!document.querySelector('dialog.modal[open]')"), 'the dropped pair asked for the data file')
        text = await model_text()
        check('"h5": "/parameters/k/values"' in text, 'the dropped pair did not open the linked model')
        await run_once()
        check(not (await problems()).strip(), 'the dropped pair\'s run was refused: %r' % await problems())

        # --- opened again while the page holds its data file: not asked ------------------------------------
        await open_file(os.path.join(folder, 'linked.json'))
        await asyncio.sleep(1.0)
        check(not await ev("!!document.querySelector('dialog.modal[open]')"), 'the file the page holds was asked for again')
        await run_once()
        check(not (await problems()).strip(), 'the run with the held file was refused: %r' % await problems())

        # --- opened without its data file: on screen, a run refused; the file given afterwards ---------------
        # A model that keeps no lists in a file first, which the page lets the file go for.
        await open_file(os.path.join(folder, 'inline.json'))
        await asyncio.sleep(0.8)
        await open_file(os.path.join(folder, 'linked.json'))
        await until("!!document.querySelector('dialog.modal[open]')", 'the data file dialog')
        await press('Open without it')
        await asyncio.sleep(0.8)
        check('lists.h5' in await flash_text(), 'opening without it says nothing: %r' % await flash_text())
        await run_once()
        said = await problems()
        check('lists.h5' in said and 'not open here' in said, 'a run without the data file is not refused: %r' % said)
        await ev("document.querySelector('#import').click()")
        await give_file(os.path.join(folder, 'lists.h5'))
        await until("!!document.querySelector('dialog.modal[open]')", 'the import survey')
        await press('Use it')
        await asyncio.sleep(0.8)
        await close_dialogs()
        await run_once()
        check(not (await problems()).strip(), 'a run after the data file was given is refused: %r' % await problems())

        # --- a table read whole per realisation, its curves in the data file ----------------------------------
        await open_file(os.path.join(folder, 'curves-inline.json'))
        await until("document.title.includes('Curves in a file')", 'the curves written out')
        await asyncio.sleep(0.5)
        said = []
        inline_curves = await run_probabilistic(said)
        check(len(inline_curves) > 3, 'the curves\' table is empty: %r' % inline_curves[:3])
        check('1 lookup table read whole per realisation' in said[0], 'the dialog does not name the table: %r' % said[0])
        check('g has 5 curves from curve 3 for 12 realisations: after the last, the first come round again.' in said[0],
              'the dialog does not say the curves come round again: %r' % said[0])
        check('lookup table read whole — 5 curves, from curve 3' in said[1], 'the list does not name the table: %r' % said[1])
        await ev("document.querySelector('.stat-log').click()")
        await until("!!document.querySelector('dialog.modal[open] pre')", 'the run log')
        log = await ev("document.querySelector('dialog.modal[open] pre').textContent")
        check('  table g: a curve per realisation, from curve 3 of 5, back to the first after the last' in log,
              'the run log does not name the table: %r' % log[-500:])
        await close_dialogs()
        # Vary only some: the table is there by its name, beside k, and not ticked it is held.
        await ev("document.querySelector('.sb-prob').click()")
        await until("!!document.querySelector('dialog.modal[open] .prob-summary')", 'the Probabilistic dialog')
        await ev("""[...document.querySelectorAll('dialog.modal[open] .pdf-row')].find((r) => r.textContent.includes('Vary only some'))
          .querySelector('input[type=checkbox]').click()""")
        await asyncio.sleep(0.4)
        picks = await ev("[...document.querySelectorAll('dialog.modal[open] .prob-item.is-pick code')].map((c) => c.textContent)")
        check(picks == ['k', 'g'], 'Vary only some offers %r' % picks)
        await ev("""[...document.querySelectorAll('dialog.modal[open] .prob-item.is-pick')].find((l) => l.textContent.trim() === 'g')
          .querySelector('input').click()""")
        await asyncio.sleep(0.4)
        summary = await ev("document.querySelector('dialog.modal[open] .prob-summary').textContent")
        check('read whole per realisation' not in summary, 'a table not ticked is still said to vary: %r' % summary)
        await close_dialogs()
        await open_file(os.path.join(folder, 'curves.json'))
        await until("!!document.querySelector('dialog.modal[open]')", 'the data file dialog of the curves')
        await press('Choose')
        await give_file(os.path.join(folder, 'curves.h5'))
        await until("!document.querySelector('dialog.modal[open]')", 'the dialog to close')
        await asyncio.sleep(0.8)
        text = await model_text()
        check('"h5": "/lookups/g/realisations/_"' in text and '"realisation": "row"' in text,
              'the JSON tab has no link for the curves: %s' % text[:400])
        check(not (await problems()).strip(), 'problems on opening the curves: %r' % await problems())
        said = []
        linked_curves = await run_probabilistic(said)
        check(linked_curves == inline_curves,
              'the curves from the data file run otherwise: %r vs %r' % (linked_curves[:4], inline_curves[:4]))
        check('g has 5 curves from curve 3' in said[0], 'the curves read from the file are not counted: %r' % said[0])

        # --- the Model section names the data file, folded and open ---------------------------------------------
        await open_file(os.path.join(folder, 'linked.json'))
        await until("!!document.querySelector('dialog.modal[open]')", 'the data file dialog')
        await press('Open without it')
        await asyncio.sleep(0.8)
        check(await model_badge() == ['lists.h5 · not open', True], 'without its file the heading says %r' % await model_badge())
        line = await datafile_line()
        check(line is not None and 'lists.h5 — not open here' in line and '5 lists of values kept in it. Runs wait for it.' in line,
              'without its file the Model section says %r' % line)
        check(await ev("document.querySelector('.sb-datafile-write').disabled"), 'the lists can be written in without the file')
        await ev("document.querySelector('.sb-datafile-choose').click()")
        await give_file(os.path.join(folder, 'lists.h5'))
        await asyncio.sleep(0.8)
        check(await model_badge() == ['lists.h5', False], 'with its file the heading says %r' % await model_badge())
        line = await datafile_line()
        check(line is not None and '5 lists of values kept in it, and read from it here.' in line,
              'with its file the Model section says %r' % line)
        await run_once()
        check(not (await problems()).strip(), 'the file chosen in the Model section did not let the run go: %r' % await problems())

        # --- Write them into the model: the numbers in the model, which names no file; undo puts the links back --
        await ev("document.querySelector('.sb-datafile-write').click()")
        await until("!!document.querySelector('dialog.modal[open]')", 'the dialog asking to write the lists in')
        check(await dialog_title() == 'Write the lists into the model?', 'writing in asks with %r' % await dialog_title())
        said = await ev("document.querySelector('dialog.modal[open] .modal-body p')?.textContent ?? ''")
        check('5 lists of values, 60 numbers, is read from lists.h5' in said, 'writing in says %r' % said)
        await press_top('Write them in')
        model = await model_json()
        check('data_file' not in model, 'written in, the model still names %r' % model.get('data_file'))
        check(model['parameters'][0]['pdf']['values'] == k_values,
              'written in, k holds %r' % (model['parameters'][0]['pdf']['values'],))
        check(model['lookups'][0]['points'][2][2]['values'][:1] != [] and '"h5"' not in json.dumps(model),
              'written in, a link is left in the model')
        check(await datafile_line() is None and await model_badge() is None, 'written in, the Model section still names a data file')
        await run_once()
        check(not (await problems()).strip(), 'written in, the run was refused: %r' % await problems())
        await undo()
        model = await model_json()
        check(model.get('data_file', {}).get('path') == 'lists.h5'
              and model['parameters'][0]['pdf']['values'] == {'h5': '/parameters/k/values', 'row': 0},
              'undone, the model is not linked again: %r' % (model.get('data_file'),))
        await run_once()
        check(not (await problems()).strip(), 'undone, the run does not find the file: %r' % await problems())

        # --- Choose another: every list in it, asked first; undo and redo find each file again --------------------
        await open_model_section()
        await ev("document.querySelector('.sb-datafile-choose').click()")
        await give_file(os.path.join(folder, 'lists2.h5'))
        await until("!!document.querySelector('dialog.modal[open]')", 'the dialog asking about another file')
        check(await dialog_title() == 'Take the lists from lists2.h5?', 'another file asks with %r' % await dialog_title())
        await press_top('Take them from')
        model = await model_json()
        check(model['data_file'] == {'path': 'lists2.h5', 'sha256': sha256_of(os.path.join(folder, 'lists2.h5'))},
              'taken from another file, the model names %r' % (model['data_file'],))
        await open_editor('k')
        check(await editor_values() == lists['k2'], 'the editor does not show the other file\'s list')
        await close_dialogs()
        await close_dialogs()
        await run_once()
        check(not (await problems()).strip(), 'taken from another file, the run was refused: %r' % await problems())
        await undo()
        model = await model_json()
        check(model['data_file']['path'] == 'lists.h5', 'undone, the model names %r' % (model['data_file'],))
        await run_once()
        check(not (await problems()).strip(), 'undone, the model waits for its own file: %r' % await problems())
        await undo(back=False)
        await run_once()
        check(not (await problems()).strip(), 'redone, the model waits for the other file: %r' % await problems())

        # --- a model that names its file by name alone: the file chosen for it is its file, whatever its name ------
        await open_file(os.path.join(folder, 'inline.json'))
        await asyncio.sleep(0.8)
        await open_file(os.path.join(folder, 'nosha.json'))
        await until("!!document.querySelector('dialog.modal[open]')", 'the data file dialog of a model without a SHA-256')
        await press('Choose')
        await give_file(os.path.join(folder, 'renamed.h5'))
        await until("!document.querySelector('dialog.modal[open]')", 'the dialog to close')
        await asyncio.sleep(0.8)
        await run_once()
        said = await problems()
        check(not said.strip(), 'the file chosen under another name is not the model\'s: %r' % said)
        check(await model_badge() == ['lists.h5', False], 'the file chosen under another name is said to be missing: %r'
              % await model_badge())

        # --- the distribution editor takes a list from a data file, for a model that keeps none -------------------
        await open_file(os.path.join(folder, 'inline.json'))
        await asyncio.sleep(0.8)
        await open_editor('k')
        await set_select('dialog.modal[open] .pdf-kept', 'file')
        await press_top('Choose a data file')
        await give_file(os.path.join(folder, 'lists.h5'))
        await until("!!document.querySelector('dialog.modal[open] .pdf-dataset')", 'the datasets of the file')
        picked = await ev("""[document.querySelector('dialog.modal[open] .pdf-dataset').value,
          document.querySelector('dialog.modal[open] .pdf-pick-row')?.value]""")
        check(picked == ['/parameters/k/values', '0'], 'the list\'s own row is not picked to begin with: %r' % picked)
        check(await editor_values() == k_values, 'the editor does not show the row read')
        note = await ev("document.querySelector('dialog.modal[open] .pdf-linked')?.textContent ?? ''")
        check('which Done makes the model\'s data file' in note, 'the editor does not say the file becomes the model\'s: %r' % note)
        await set_select('dialog.modal[open] .pdf-dataset', '/parameters/share/values')
        await set_select('dialog.modal[open] .pdf-pick-row', '1')
        check(await editor_values() == lists['share p2'], 'the row named share [p2] is not its list')
        await set_select('dialog.modal[open] .pdf-dataset', '/parameters/k/values')
        await press_top('Done')
        await close_dialogs()
        model = await model_json()
        check(model['parameters'][0]['pdf']['values'] == {'h5': '/parameters/k/values', 'row': 0},
              'the list taken from the file is %r' % (model['parameters'][0]['pdf']['values'],))
        check(model.get('data_file') == {'path': 'lists.h5', 'sha256': sha256_of(os.path.join(folder, 'lists.h5'))},
              'the list was taken from a file the model does not name: %r' % (model.get('data_file'),))
        check(await model_badge() == ['lists.h5', False], 'the heading does not name the file: %r' % await model_badge())
        line = await datafile_line()
        check(line is not None and '1 list of values kept in it, and read from it here.' in line, 'the Model section says %r' % line)
        await run_once()
        check(not (await problems()).strip(), 'the list taken from the file is refused: %r' % await problems())
        await undo()
        model = await model_json()
        check('data_file' not in model and model['parameters'][0]['pdf']['values'] == k_values,
              'one undo did not take back both the list and the file: %r' % (model.get('data_file'),))

        # --- a matrix whose rows nothing names: the row typed, a row past the last, part of a row -----------------
        await open_editor('k')
        await set_select('dialog.modal[open] .pdf-kept', 'file')
        await press_top('Choose another')
        await give_file(H5PY_FILE)
        await until("!!document.querySelector('dialog.modal[open] .pdf-dataset')", 'the datasets of the h5py file')
        await set_select('dialog.modal[open] .pdf-dataset', '/samples/m')
        await type_into('dialog.modal[open] input.pdf-pick-row', '2')
        check(await ev("document.activeElement?.classList.contains('pdf-pick-row') ?? false"), 'typing a row took the caret away')
        check(await editor_values() == [30.5, 31.5, 32.5, 33.5, 34.5], 'row 2 typed in shows %r' % await editor_values())
        await type_into('dialog.modal[open] input.pdf-pick-row', '9')
        warned = await editor_warnings()
        check('which has 3 rows, and the link names row 9' in warned, 'a row past the last is not refused: %r' % warned)
        check(await ev("""[...[...document.querySelectorAll('dialog.modal[open]')].pop().querySelectorAll('button')]
          .find((b) => b.textContent.trim() === 'Done').disabled"""), 'Done takes a row past the last')
        await type_into('dialog.modal[open] input.pdf-pick-row', '2')
        await ev("document.querySelector('dialog.modal[open] .pdf-part').open = true")
        await type_into('dialog.modal[open] input.pdf-pick-start', '1')
        await type_into('dialog.modal[open] input.pdf-pick-count', '2')
        check(await editor_values() == [31.5, 32.5], 'part of the row shows %r' % await editor_values())
        await press_top('Done')
        await close_dialogs()
        model = await model_json()
        check(model['parameters'][0]['pdf']['values'] == {'h5': '/samples/m', 'row': 2, 'start': 1, 'count': 2},
              'the part of the row taken is %r' % (model['parameters'][0]['pdf']['values'],))
        check(model.get('data_file', {}).get('path') == 'data-links.h5', 'the model names %r' % (model.get('data_file'),))
        await run_once()
        check(not (await problems()).strip(), 'the part of the row is refused: %r' % await problems())

        # --- taken back into the model, the list keeps its values ---------------------------------------------------
        await open_editor('k')
        check(await ev("document.querySelector('dialog.modal[open] .pdf-kept').value") == 'file', 'a linked list opens as kept in the model')
        await set_select('dialog.modal[open] .pdf-kept', 'model')
        check(await editor_values() == [31.5, 32.5], 'taken into the model, the list shows %r' % await editor_values())
        await press_top('Done')
        await close_dialogs()
        model = await model_json()
        check(model['parameters'][0]['pdf']['values'] == [31.5, 32.5],
              'taken into the model, the list is %r' % (model['parameters'][0]['pdf']['values'],))

        errors = await ev('window.__errors')
        check(not errors, 'the page raised %r' % errors)

        await cmd('Target.closeTarget', {'targetId': target})
        for f in failures:
            print('FAIL', f)
        print('%d passed, %d failed' % (passed[0], len(failures)))
        return 1 if failures else 0


if __name__ == '__main__':
    try:
        code = asyncio.run(main())
    except Exception as e:  # a step that could not go on: the checks before it, and why it stopped
        for f in FAILURES:
            print('FAIL', f)
        print('FAIL stopped: %s: %s' % (type(e).__name__, e))
        print('%d passed, %d failed' % (PASSED[0], len(FAILURES) + 1))
        code = 1
    sys.exit(code)
