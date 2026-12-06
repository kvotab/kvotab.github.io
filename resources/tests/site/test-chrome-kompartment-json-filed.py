"""Kompartment's JSON tab with the blocks filed by sub-system.

A file keeps its blocks in lists, a kind each, and **Blocks by sub-system**
shows them under their sub-systems' paths and then their own names instead --
an arrangement of the tab's text and of nothing else. See
kompartment/src/domain/nested.js and `setJsonFiled` in
kompartment/src/ui/app.js.

Checked in the page, on a model whose blocks of two sub-systems and of the
model's own level lie between each other in the lists:
  - the choice is off to begin with, and the text is the file's;
  - ticked, by a real click, every list of blocks is an object of sub-systems,
    the model's own level first as "", each an object of its blocks by name,
    and a block has no name or system of its own; nothing else has moved,
    nothing is offered to apply, and the choice is kept in this browser;
  - unticked again, the text is the very text it was;
  - a value edited in the filed text is applied to that block and to no other:
    every list in the order it was, and a block whose keys were in an order
    of their own keeps it;
  - a block written in after another comes straight after it in the list, one
    deleted is gone and nothing else has moved, and a sub-system the list had
    nothing of is put last;
  - a name written twice under one sub-system is said, with its line, before
    it can be applied, Show me puts the caret on the second, and Apply waits;
  - while it stands, the other arrangement is refused and the text is kept;
  - an edit not applied yet is carried into the other arrangement, still to
    apply;
  - a block that brings a name of its own is refused in words;
  - with the choice on, a text in the file's lists is applied as it is;
  - the choice is still on after the page is loaded again;
  - and that the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=four-compartment.json' % HTTP

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

SIM = {'start_time': 0, 'end_time': 10, 'rtol': 1e-6, 'abstol': 1e-9}
# The blocks of the two sub-systems and of the model's own level lie between
# each other in every list, and one block has its `system` after its values.
MODEL = {
    'name': 'Filed', 'simulation': SIM,
    'systems': ['North', 'North.NearField', 'South', 'South.NearField', 'Empty'],
    'parameters': [
        {'name': 'Volume', 'system': 'North.NearField', 'value': 2500.5, 'unit': 'm3'},
        {'name': 'Volume', 'value': 100, 'unit': 'm3', 'system': 'South.NearField'},
        {'name': 'k', 'value': 0.1, 'unit': '1/year'},
        {'name': 'porosity', 'system': 'North.NearField', 'value': 0.82},
        {'name': 'porosity', 'system': 'South.NearField', 'value': 0.8},
        {'name': 'depth', 'system': 'North.NearField', 'value': 3},
    ],
    'compartments': [
        {'name': 'Tank', 'system': 'North.NearField', 'initial': '1'},
        {'name': 'Sea', 'initial': '0'},
        {'name': 'Tank', 'system': 'South.NearField', 'initial': '1'},
    ],
    'transfers': [
        {'name': 'Out', 'system': 'North.NearField', 'from': 'North.NearField.Tank', 'to': 'Sea', 'rate': 'k * porosity'},
        {'name': 'Out', 'system': 'South.NearField', 'from': 'South.NearField.Tank', 'to': 'Sea', 'rate': 'k * porosity'},
    ],
}
KINDS = ['parameters', 'compartments', 'transfers']

RECT = """(() => { const e = %s; if (!e) return null; const r = e.getBoundingClientRect();
  return [r.x, r.y, r.width, r.height]; })()"""
TEXT = "document.querySelector('#json').value"
STATUS = "(() => { const s = document.querySelector('#json-check'); return s.hidden ? null : s.textContent; })()"
APPLY_OFF = "document.querySelector('#apply').disabled"
FILED = "document.querySelector('#json-filed').checked"


def names(blocks):
    """A list of blocks as `system.name`, in its order."""
    return ['%s.%s' % (b.get('system') or '', b['name']) for b in blocks]


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=100 * 1024 * 1024) as bws:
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
                               'returnByValue': True, 'timeout': 30000}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:300])
            return result.get('result', {}).get('value')

        async def mouse(kind, x, y, buttons=0):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': 'left' if kind != 'mouseMoved' else 'none',
                      'buttons': buttons, 'clickCount': 1}, session)

        async def click(expression):
            r = await ev(RECT % expression)
            if not r:
                return False
            x, y = r[0] + r[2] / 2, r[1] + r[3] / 2
            await mouse('mouseMoved', x, y)
            await mouse('mousePressed', x, y, 1)
            await mouse('mouseReleased', x, y, 0)
            await asyncio.sleep(0.4)
            return True

        async def tab(name):
            await ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % name)
            await asyncio.sleep(0.4)

        async def write(text):
            """The text put in the box as typing puts it, and the check waited for."""
            await ev("""(() => { const t = document.querySelector('#json');
              t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(text))
            await asyncio.sleep(0.7)

        async def apply():
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.7)

        async def now():
            return json.loads(await ev(TEXT))

        async def ready():
            for _ in range(100):
                await asyncio.sleep(0.15)
                try:
                    if await ev("!!document.querySelector('#json') && document.querySelectorAll('.graph-nodes .gnode').length > 1"):
                        return
                except AssertionError:
                    pass

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        session = (await cmd('Target.attachToTarget',
                             {'targetId': target, 'flatten': True}))['result']['sessionId']
        try:
            await cmd('Page.enable', {}, session)
            await cmd('Network.enable', {}, session)
            await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, session)
            await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS}, session)
            await cmd('Emulation.setDeviceMetricsOverride',
                      {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
            await cmd('Page.navigate', {'url': PAGE}, session)
            await ready()
            # A run before this one may have left the choice on in this browser.
            await ev("localStorage.removeItem('kompartment.jsonFiled')")
            await cmd('Page.navigate', {'url': PAGE}, session)
            await ready()
            await tab('model')

            # --- off to begin with -------------------------------------------------------
            check(await ev(FILED) is False, 'the choice starts on')
            await write(json.dumps(MODEL))
            check(await ev(APPLY_OFF) is False, 'the model is not offered: %s' % await ev(STATUS))
            await apply()
            listed_text = await ev(TEXT)
            listed = json.loads(listed_text)
            check(all(isinstance(listed[k], list) for k in KINDS), 'the file\'s text has no lists')
            check(names(listed['parameters']) == names(MODEL['parameters'])
                  and list(listed['parameters'][1])[:4] == ['name', 'value', 'unit', 'system'],
                  'the model was not taken as written: %s' % listed['parameters'])

            # --- ticked -------------------------------------------------------------------
            check(await click("document.querySelector('#json-filed')") and await ev(FILED) is True, 'the click did not tick it')
            filed_text = await ev(TEXT)
            filed = json.loads(filed_text)
            check(all(isinstance(filed[k], dict) for k in KINDS), 'a list of blocks is still a list')
            check(list(filed['parameters']) == ['', 'North.NearField', 'South.NearField']
                  and list(filed['parameters']['North.NearField']) == ['Volume', 'porosity', 'depth']
                  and list(filed['parameters']['']) == ['k']
                  and list(filed['compartments']) == ['', 'North.NearField', 'South.NearField'],
                  'the sub-systems or their blocks: %s' % {k: list(v) for k, v in filed['parameters'].items()})
            # A block is what it was in its list, less the two keys its place says.
            check(all(filed[k][b.get('system', '')][b['name']] == {key: v for key, v in b.items() if key not in ('name', 'system')}
                      for k in KINDS for b in listed[k])
                  and filed['parameters']['North.NearField']['Volume']['value'] == 2500.5
                  and filed['parameters']['South.NearField']['Volume']['value'] == 100,
                  'a block filed: %s' % filed['parameters']['North.NearField']['Volume'])
            check(list(filed) == list(listed) and all(filed[k] == listed[k] for k in listed if k not in KINDS),
                  'something that is not a block moved')
            check(await ev(APPLY_OFF) is True and await ev(STATUS) is None, 'the other arrangement reads as an edit')
            check(await ev("localStorage.getItem('kompartment.jsonFiled')") == 'on', 'the choice is not kept')
            check('"North.NearField": {\n      "Volume": {\n        "value": 2500.5,' in filed_text, 'the text is not laid out a key a line')

            # --- and unticked: the text it was --------------------------------------------
            await click("document.querySelector('#json-filed')")
            check(await ev(FILED) is False and await ev(TEXT) == listed_text, 'back in lists, the text is not the text it was')
            await click("document.querySelector('#json-filed')")
            check(await ev(TEXT) == filed_text, 'filed again, the text differs')

            # --- one value edited ---------------------------------------------------------
            await write(filed_text.replace('2500.5', '5'))
            status = await ev(STATUS)
            check(status and 'reads as a model' in status and await ev(APPLY_OFF) is False, 'the edit is not offered: %s' % status)
            await apply()
            after_text = await ev(TEXT)
            after = json.loads(after_text)
            check(isinstance(after['parameters'], dict) and after['parameters']['North.NearField']['Volume']['value'] == 5
                  and await ev(STATUS) is None, 'applied, the text is not the model filed: %s' % await ev(STATUS))
            await click("document.querySelector('#json-filed')")
            lists = await now()
            want = json.loads(listed_text)
            want['parameters'][0]['value'] = 5
            check(all(names(lists[k]) == names(listed[k]) for k in KINDS), 'a list changed its order: %s' % names(lists['parameters']))
            check(lists == want and [list(b) for b in lists['parameters']] == [list(b) for b in want['parameters']],
                  'more than the one value changed, or a block\'s keys moved: %s' % lists['parameters'])
            await click("document.querySelector('#json-filed')")

            # --- a block added, one deleted, a new sub-system ----------------------------------
            edited = json.loads(after_text)
            near = edited['parameters']['North.NearField']
            edited['parameters']['North.NearField'] = {'Volume': near['Volume'], 'Kd': {'value': 2},
                                                     'porosity': near['porosity']}
            edited['parameters']['West.NearField'] = {'Volume': {'value': 7}}
            await write(json.dumps(edited, indent=2))
            check(await ev(APPLY_OFF) is False, 'the added block is not offered: %s' % await ev(STATUS))
            await apply()
            await click("document.querySelector('#json-filed')")
            lists = await now()
            check(names(lists['parameters']) == ['North.NearField.Volume', 'North.NearField.Kd', 'South.NearField.Volume', '.k',
                                                 'North.NearField.porosity', 'South.NearField.porosity', 'West.NearField.Volume'],
                  'the added and the deleted block: %s' % names(lists['parameters']))
            check(list(lists['parameters'][2])[:4] == ['name', 'value', 'unit', 'system'], 'a block left alone lost the order of its keys')
            await click("document.querySelector('#json-filed')")
            base_text = await ev(TEXT)

            # --- a name twice ---------------------------------------------------------------
            twice = base_text.replace('      "Kd": {', '      "Kd": {\n        "value": 1\n      },\n      "Kd": {', 1)
            await write(twice)
            status = await ev(STATUS)
            second = twice.index('"Kd": {', twice.index('"Kd": {') + 1)
            line = twice.count('\n', 0, second) + 1
            check(status and status.startswith('Line %d, column 7: ' % line) and 'is there twice in "North.NearField" under "parameters"' in status,
                  'a name written twice: %s' % status)
            check(await ev(APPLY_OFF) is True, 'Apply is offered with a block written twice')
            bad = await ev("document.querySelector('.json-hl .jh-line.is-bad')?.textContent")
            check(bad is not None and bad.strip() == '"Kd": {', 'the line is not marked: %s' % bad)
            await ev("[...document.querySelectorAll('#json-check button')].find((b) => b.textContent === 'Show me').click()")
            caret = await ev("[document.querySelector('#json').selectionStart, document.querySelector('#json').selectionEnd]")
            check(caret == [second, second], 'Show me put the caret at %s, not %s' % (caret, second))

            # --- and the other arrangement refused meanwhile -------------------------------------
            await click("document.querySelector('#json-filed')")
            said = await ev("(() => { const f = document.querySelector('#flash'); return f && !f.hidden ? f.textContent : null; })()")
            check(await ev(FILED) is True and await ev(TEXT) == twice and said and 'cannot be arranged another way' in said,
                  'with a block twice the arrangement changed, or nothing was said: %s' % said)

            # --- an edit not applied yet is carried over ---------------------------------------
            await write(base_text.replace('"value": 0.8,', '"value": 0.5,', 1))
            check(await ev(APPLY_OFF) is False, 'the edit to carry is not offered: %s' % await ev(STATUS))
            await click("document.querySelector('#json-filed')")
            await asyncio.sleep(0.6)
            carried = await now()
            check(await ev(FILED) is False and isinstance(carried['parameters'], list)
                  and [b['value'] for b in carried['parameters'] if b['name'] == 'porosity'] == [0.82, 0.5]
                  and await ev(APPLY_OFF) is False and 'Edited' in (await ev(STATUS) or ''),
                  'the edit was not carried into the lists: %s' % await ev(STATUS))
            await apply()
            check(await ev(STATUS) is None and [b['value'] for b in (await now())['parameters'] if b['name'] == 'porosity'] == [0.82, 0.5],
                  'the carried edit was not applied')
            await click("document.querySelector('#json-filed')")
            base_text = await ev(TEXT)

            # --- a block with a name of its own ----------------------------------------------
            await write(base_text.replace('      "Kd": {', '      "Kd": {\n        "name": "Kd",', 1))
            status = await ev(STATUS)
            check(status and 'Not a model this tool can read' in status and 'has a "name" of its own' in status
                  and await ev(APPLY_OFF) is True, 'a block with a name of its own: %s' % status)

            # --- the file's lists, with the choice on ------------------------------------------
            await write(json.dumps(MODEL))
            check(await ev(APPLY_OFF) is False, 'a text in lists is refused with the choice on: %s' % await ev(STATUS))
            await apply()
            again = await now()
            check(isinstance(again['parameters'], dict) and again['parameters']['North.NearField']['Volume']['value'] == 2500.5
                  and await ev(TEXT) == filed_text, 'applied from lists, the text is not the model filed')

            # --- remembered ---------------------------------------------------------------------
            await cmd('Page.navigate', {'url': PAGE}, session)
            await ready()
            await tab('model')
            check(await ev(FILED) is True and isinstance((await now())['compartments'], dict), 'the choice was not there after a reload')
            await click("document.querySelector('#json-filed')")
            check(await ev("localStorage.getItem('kompartment.jsonFiled')") == 'off', 'unticked, the choice is not kept')

            errors = await ev('window.__errors')
            check(not errors, 'the page raised: %s' % errors)
        finally:
            await cmd('Target.closeTarget', {'targetId': target})

    for f in failures:
        print('FAIL', f)
    print('%d passed, %d failed' % (passed[0], len(failures)))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
