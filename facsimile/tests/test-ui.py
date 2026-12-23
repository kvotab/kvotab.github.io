#!/usr/bin/env python3
"""Drives facsimile.html in headless Chrome and checks the charts survive use.

The three fixed charts are drawn once per redraw, but the fourth -- "Your own
selection" -- is emptied and rebuilt as series are ticked, as the time axis
changes and as the list is cleared. That is where a chart can be destroyed from
under Plotly, so every one of those paths is exercised here.

Each check reads back `<traces Plotly holds>:<traces Plotly has drawn>`. Both
halves matter: a graph div that has been emptied by hand still reports its
traces in `gd.data`, and draws none of them. Counting only the first half is
how the bug this test was written for went unnoticed.

Start the server and the browser first (as in ../../rb/tests/README.md):

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9222 --no-first-run \\
      --disable-renderer-backgrounding --disable-backgrounding-occluded-windows \\
      --user-data-dir=/tmp/factest --disable-gpu about:blank

(the two flags about the background: on a busy computer Chrome otherwise gives
the worker of a page nobody looks at so little time that it seems to hang)

then

    python3 facsimile/tests/test-ui.py

Other ports with FAC_HTTP_PORT and FAC_CDP_PORT, for when another session
has the usual two:

    FAC_HTTP_PORT=8812 FAC_CDP_PORT=9312 python3 facsimile/tests/test-ui.py

Exit status is 0 when every check passes.
"""
import asyncio
import json
import os
import shutil
import sys
import tempfile
import urllib.request
import zipfile
from xml.etree import ElementTree as ET

import websockets

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'rb', 'tests'))
from driver import open_page  # noqa: E402

HTTP = int(os.environ.get('FAC_HTTP_PORT', '8765'))
CDP = int(os.environ.get('FAC_CDP_PORT', '9222'))
if CDP != 9222:
    # The Data Browser's driver asks port 9222 for the list of tabs, and it
    # is that page's file rather than this one's; its question is sent to the
    # port given here instead.
    _urlopen = urllib.request.urlopen

    def _urlopen_on_cdp(url, *args, **kwargs):
        if isinstance(url, str):
            url = url.replace('127.0.0.1:9222/', f'127.0.0.1:{CDP}/')
        return _urlopen(url, *args, **kwargs)

    urllib.request.urlopen = _urlopen_on_cdp

SITE = f'http://127.0.0.1:{HTTP}/'
URL = f'{SITE}facsimile.html'
# Long enough to exercise the whole machinery, short enough to answer at once.
TEND_YEARS = 0.01
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

failures = []
checks = 0


def check(label, got, want):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}: {got!r}' + ('' if ok else f'  (expected {want!r})'))
    if not ok:
        failures.append(label)


async def settle(page, expr, want, tries=240, pause=0.25):
    """Polls until `expr` returns `want`; returns the last value seen."""
    value = None
    for _ in range(tries):
        value = await page.ev(expr)
        if value == want:
            return value
        await asyncio.sleep(pause)
    return value


def held_and_drawn(div):
    """`<traces held>:<traces drawn>` for a Plotly div, or 'none'."""
    return f"""(() => {{
      const d = document.getElementById('{div}');
      if (!d.data) return 'none';
      return d.data.length + ':' + d.querySelectorAll('.scatterlayer .trace').length;
    }})()"""


CUSTOM = held_and_drawn('chart4')
SERIES_NAMES = "(() => { const d = document.getElementById('chart4'); "\
               "return d.data ? d.data.map(t => t.name).join(',') : ''; })()"
# The same, with the unit taken off each trace name: which series are drawn,
# asked in a way that does not also assert how they are labelled.
SERIES_BARE = "(() => { const d = document.getElementById('chart4'); "\
              "return d.data ? d.data.map(t => t.name.replace(/ \\(.*\\)$/, '')).join(',') : ''; })()"
POINTS = "(() => { const d = document.getElementById('chart4'); "\
         "return d.data && d.data[0] ? d.data[0].x.length : -1; })()"


async def open_rb_tab(bws, settle_seconds=6):
    """Attaches to the Data Browser tab the page opened, if it is there."""
    listing = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/list'))
    target = next((t for t in listing if 'rb.html' in t.get('url', '')), None)
    if not target:
        return None
    ws = await websockets.connect(target['webSocketDebuggerUrl'], max_size=64 * 1024 * 1024)
    counter = [0]

    async def send(method, params=None):
        counter[0] += 1
        await ws.send(json.dumps({'id': counter[0], 'method': method, 'params': params or {}}))
        while True:
            r = json.loads(await ws.recv())
            if r.get('id') == counter[0]:
                return r

    async def ev(expr, timeout=60):
        r = await asyncio.wait_for(send('Runtime.evaluate', {
            'expression': expr, 'returnByValue': True, 'awaitPromise': True}), timeout)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return res.get('result', {}).get('value')

    await send('Runtime.enable')
    # The tree is rebuilt after the file mounts; give it a moment to settle.
    await asyncio.sleep(settle_seconds)
    return type('RB', (), {'ev': staticmethod(ev)})(), target['id']


async def drag(page, x0, y0, x1, y1, steps=6):
    """A real mouse drag, as the resize handle sees one."""
    await page.send('Input.dispatchMouseEvent', {
        'type': 'mousePressed', 'x': x0, 'y': y0, 'button': 'left', 'clickCount': 1})
    for i in range(1, steps + 1):
        await page.send('Input.dispatchMouseEvent', {
            'type': 'mouseMoved', 'button': 'left', 'buttons': 1,
            'x': x0 + (x1 - x0) * i / steps, 'y': y0 + (y1 - y0) * i / steps})
    await page.send('Input.dispatchMouseEvent', {
        'type': 'mouseReleased', 'x': x1, 'y': y1, 'button': 'left', 'clickCount': 1})
    await asyncio.sleep(0.25)


async def drag_in(page, kind, x, y, files=None, text=None):
    """One step of a drag from outside the page, through the browser's own
    drag machinery: `files` are paths on this machine, `text` a plain-text
    drag. `kind` is dragEnter, dragOver, drop or dragCancel."""
    data = {'items': [{'mimeType': 'text/plain', 'data': text}] if text is not None else [],
            'dragOperationsMask': 1}
    if files is not None:
        data['files'] = files
    return await page.send('Input.dispatchDragEvent', {'type': kind, 'x': x, 'y': y, 'data': data})


async def drop_in(page, x, y, files=None, text=None):
    """Brought over the page and let go."""
    for kind in ('dragEnter', 'dragOver', 'drop'):
        await drag_in(page, kind, x, y, files, text)
    await asyncio.sleep(0.3)


async def click(page, selector):
    # As a user gesture: a click is one, and the browser will not open a tab
    # for a page that has not had one -- which is what stops the HDF5 handoff.
    return await page.ev(f"(() => {{ const el = document.querySelector({json.dumps(selector)}); "
                         f"if (!el) return 'missing'; el.click(); return 'clicked'; }})()",
                         user_gesture=True)


async def press(page, selector):
    """A click of the mouse in the middle of the element. It lands on whatever
    is on top there, so a button that something covers is not pressed."""
    x, y = await page.ev("(() => { const e = document.querySelector(" + json.dumps(selector) + ");"
                         " e.scrollIntoView({ block: 'nearest', inline: 'nearest' });"
                         " const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
    for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
        await page.send('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
    await asyncio.sleep(0.3)


async def reload(page):
    """Loads the page again and waits for it to start. Page.navigate to the
    address the page is on would not: that is a navigation within the
    document, and nothing runs again, the head's script included. The marker
    tells the new page from the old one."""
    await page.ev("window.facOldPage = true")
    await page.send('Page.reload', {'ignoreCache': True})
    return await settle(page, "!window.facOldPage && !!document.getElementById('facStatus')"
                        " && document.getElementById('facStatus').textContent !== 'Loading…'", True)


async def set_control(page, selector, value, event='change'):
    return await page.ev(f"""(() => {{
      const el = document.querySelector({json.dumps(selector)});
      if (!el) return 'missing';
      el.value = {json.dumps(value)};
      el.dispatchEvent(new Event({json.dumps(event)}, {{ bubbles: true }}));
      return el.value;
    }})()""")


async def tick(page, index):
    """Ticks the index-th series checkbox as a click on it would."""
    return await page.ev(f"""(() => {{
      const el = document.querySelectorAll('#facSeries input[type=checkbox]')[{index}];
      if (!el) return 'no checkbox {index}';
      el.checked = !el.checked;
      el.dispatchEvent(new Event('change', {{ bubbles: true }}));
      return el.value;
    }})()""")


async def main():
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=64 * 1024 * 1024) as bws:
        tid, page = await open_page(bws, url=URL, settle=3)
        try:
            await page.send('Emulation.setDeviceMetricsOverride',
                            {'width': 1600, 'height': 1000, 'deviceScaleFactor': 1, 'mobile': False})
            # Nothing kept from an earlier visit: the text, the settings, the
            # series ticked, the tab, the full window. Taken away from another
            # document of the same address, since the page writes its state as
            # it is left and a removal made in it does not last.
            await page.send('Page.navigate', {'url': f'{SITE}facsimile/css/facsimile.css'})
            await settle(page, "location.pathname.endsWith('.css') && document.readyState === 'complete'", True)
            await page.ev("Object.keys(localStorage).filter((k) => k.startsWith('kvot-facsimile') || k.startsWith('kvot.facsimile'))"
                          ".forEach((k) => localStorage.removeItem(k))")
            await page.send('Page.navigate', {'url': URL})
            check('the page boots', await settle(
                page, "!!document.getElementById('facStatus') && document.getElementById('facStatus').textContent !== 'Loading…'", True), True)

            # Reset puts the model and the settings of the solver back as they
            # come, whatever is in them.
            await click(page, '[data-on-click="fac:resetModel"]')
            check('Reset gives a model that compiles', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 15)", 'Model compiled:'),
                'Model compiled:')
            # Settled on, not read once, for the reason the note below gives:
            # the status line already said "Model compiled" before Reset was
            # clicked, so the wait above can return before Reset's own compile
            # has come back and the panel still shows the previous case.
            check('Reset restores the scenario', await settle(
                page, "document.querySelector('[data-setting=\"DOSERI\"]').value", '238.0'), '238.0')
            # Settled on rather than read once: the status line already said
            # "Model compiled" before Reset was clicked, so waiting on it can
            # return before Reset's own compile has come back from the worker.
            check('and the scenario list says which one', await settle(
                page, "document.getElementById('facPreset').value", '13g'), '13g')
            # And every solver setting to its default, the per-species box and
            # the advanced ones included; a few are set otherwise first.
            for sel, val in (('#facKappa', '0.05'), ('#facMaxPoints', '5000'), ('#facAtolSpecies', 'O2 1e-20')):
                await set_control(page, sel, val)
            await page.ev("(() => { const b = document.getElementById('facSmoothEst'); b.checked = false;"
                          " b.dispatchEvent(new Event('change', { bubbles: true })); })()")
            await click(page, '[data-on-click="fac:resetModel"]')
            defaults = ('ndf false 1e-5 1e-30  max false 5 1 0 0 auto analytic 1e-3 20 2000000 5 0 20000 '
                        'false true true true')
            check('Reset puts every solver setting back to its default', await settle(page, """(() => {
              const v = (id) => { const el = document.getElementById(id);
                return el.type === 'checkbox' ? String(el.checked) : el.value; };
              return ['facMethod', 'facBdf', 'facRtol', 'facAtol', 'facAtolSpecies', 'facNorm', 'facNormControl',
                'facMaxOrder', 'facMinOrder', 'facHmax', 'facH0', 'facMatrix', 'facJacobian', 'facKappa',
                'facJacAge', 'facMaxSteps', 'facBelowTol', 'facStagnation', 'facMaxPoints', 'facAutoAtol',
                'facSmoothEst', 'facClamp', 'facNonNeg'].map(v).join(' ');
            })()""", defaults), defaults)

            # --- the settings and the model text are one thing ------------------
            # A setting has one copy, the line in the text; the panel is a view
            # of it. Both directions are checked, and so is the line itself --
            # the comment on it has to survive being written through.
            # Each of these waits on the thing it is checking. The status line
            # cannot be waited on here: it already says "Model compiled" from
            # the compile before, so a wait for that text returns at once and
            # the check reads the panel as it was.
            await set_control(page, '[data-setting="DOSERI"]', '99.5')
            check('a setting typed in the panel reaches the text', await settle(page,
                r"/^DOSERI\s*=\s*99\.5\s+# Initial dose rate/m"
                ".test(document.getElementById('facModelText').value)", True), True)
            # What the value works out to is on the field as data-value: the
            # tooltip that carried it is now the row's (i).
            check('and the compiled setting follows it', await settle(page,
                "document.querySelector('[data-setting=\"DOSERI\"]').dataset.value",
                '99.5'), '99.5')
            check('and the scenario is no longer a preset', await settle(page,
                "document.getElementById('facPreset').value", ''), '')

            # The other way: the text is edited, the panel follows.
            await page.ev(
                "(() => { const ta = document.getElementById('facModelText');"
                r" ta.value = ta.value.replace(/^STEELAREA(\s*=\s*)[^#]*/m, 'STEELAREA$142    ');"
                " ta.dispatchEvent(new Event('input', { bubbles: true })); })()")
            check('a setting typed in the text reaches the panel', await settle(page,
                "document.querySelector('[data-setting=\"STEELAREA\"]').value", '42'), '42')

            # A scenario writes itself into the text, and is then recognised in it.
            await set_control(page, '#facPreset', '16a')
            check('choosing a scenario writes it into the text', await settle(page,
                r"/^PRESSI\s*=\s*0\.01\s+# Initial gas pressure/m"
                ".test(document.getElementById('facModelText').value)", True), True)
            check('and the panel shows it', await settle(page,
                "document.querySelector('[data-setting=\"PRESSI\"]').value", '0.01'), '0.01')
            check('and the scenario list stays on it', await settle(page,
                "document.getElementById('facPreset').value", '16a'), '16a')
            check('and the settings it does not name are left alone', await page.ev(
                "document.querySelector('[data-setting=\"TEND\"]').value"), '500')

            # Back to where the rest of the checks expect to start.
            await click(page, '[data-on-click="fac:resetModel"]')
            check('Reset comes back to the scenario it started on', await settle(page,
                "document.getElementById('facPreset').value", '13g'), '13g')
            check('and to the text it started with', await page.ev(
                "document.getElementById('facModelText').value === FACSIMILE_DEFAULT_MODEL"), True)

            await set_control(page, '[data-setting="TEND"]', str(TEND_YEARS))
            await settle(page, "document.querySelector('[data-setting=\"TEND\"]').dataset.value",
                         str(TEND_YEARS))

            # Nothing has been solved yet: ticking must say so rather than throw.
            await tick(page, 0)
            await asyncio.sleep(0.3)
            check('ticking before a run shows the placeholder', await page.ev(
                "!document.getElementById('chart4Empty').hidden"), True)
            await tick(page, 0)

            await click(page, '#facRun')
            check('the run finishes', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 4)", 'Done'), 'Done')

            check('the series list is populated',
                  await page.ev("document.querySelectorAll('#facSeries input').length") > 50, True)

            # Kompartment's solvers, under the same method names.
            check('every solver is offered', await page.ev(
                "[...document.getElementById('facMethod').options].map(o => o.value).join(',')"),
                'ndf,auto,ros23,dp45,'
                'julia_auto,julia_fbdf,julia_fbdf_krylov,julia_qndf,julia_kencarp4,'
                'julia_radau5,julia_rodas5p,julia_rosenbrock23,julia_trbdf2,julia_tsit5,julia_vern7')
            check('and the page knows every one of them', await page.ev(
                "[...document.getElementById('facMethod').options].map(o => o.value)"
                ".every((id) => ['ndf', 'ros23', 'dp45'].includes(id) || FacsimileOdeJulia.is(id))"), True)
            # Auto: explicit until the model turns stiff, which this one is
            # from the start, then the NDF; the footer says how many steps
            # each took.
            await set_control(page, '#facMethod', 'auto')
            await click(page, '#facRun')
            check('Auto runs in the page', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 4)",
                'Done', tries=240), 'Done')
            check('and the footer says which methods took the steps', await settle(
                page, "/Methods: (Tsit5|Vern7) \\d+ steps?, NDF [\\d,]+; 1 switch/"
                      ".test(document.getElementById('facStats').textContent)", True), True)
            # FBDF is the one that solves this model comfortably; the others
            # are covered by the package's own tests under
            # resources/tests/ode/julia/.
            await set_control(page, '#facMethod', 'julia_fbdf')
            await click(page, '#facRun')
            check('a Julia-port solver runs in the page', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 4)",
                'Done', tries=240), 'Done')
            # Settled on, not read once: the status line is written before the
            # footer is, so waiting on "Done" can arrive between the two.
            check('and says which solver did it', await settle(
                page, "document.getElementById('facStats').textContent.startsWith('FBDF')",
                True), True)
            check('and it drew', await page.ev(
                "(() => { const d = document.getElementById('chart3');"
                " return d.querySelectorAll('.scatterlayer .trace').length; })()") > 0, True)
            await set_control(page, '#facMethod', 'ndf')

            # --- the settings follow the solver --------------------------------
            # Opened first: everything but Method, rtol and atol lives in the
            # folded half now, and a row inside a hidden container computes to
            # display:none whatever updateSolverOptions did with it. Whether
            # it starts folded is asserted further down, from a known stored
            # state; here it is only put into a known one.
            if await page.ev("document.getElementById('facSolverAdvanced').hidden"):
                await click(page, '#facSolverMore')
            check('the advanced settings can be opened', await page.ev(
                "document.getElementById('facSolverAdvanced').hidden"), False)
            # A knob that does nothing is worse than a missing one, because
            # nothing tells the reader which it is. Each solver family declares
            # what it reads beside the code that passes the settings on.
            shown = ("[...document.querySelectorAll('[data-solver-opt]')]"
                     ".filter(el => getComputedStyle(el).display !== 'none')"
                     ".map(el => el.dataset.solverOpt).join(' ')")
            builtin = ('rtol atol bdf atolSpecies norm normControl maxOrder hmax h0 matrix jacobian '
                       'belowTolRun maxSteps stagnationTol autoAtol clamp nonNegative')
            check('the built-in NDF shows its own settings', await page.ev(shown), builtin)
            # The plain BDFs are the same integrator with every kappa zero: a
            # switch on the NDF rather than an entry of their own, so ticking
            # it changes nothing else that is shown -- and the run says it
            # ran the BDF formulas.
            check('BDF is a switch, off', await page.ev(
                "document.getElementById('facBdf').checked"), False)
            await page.ev("(() => { const b = document.getElementById('facBdf'); b.checked = true;"
                          " b.dispatchEvent(new Event('change', { bubbles: true })); })()")
            check('and with it on, the NDF shows the same settings', await page.ev(shown), builtin)
            # Run at once: a change of setting schedules a recompile 150 ms
            # later, and the run has to cancel it. Left to fire, it queued
            # behind the run and its "Model compiled" replaced the "Done".
            await click(page, '#facRun')
            check('the NDF runs with the BDF formulas', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 4)",
                'Done', tries=240), 'Done')
            await asyncio.sleep(0.6)
            check('and no recompile after it says otherwise', await page.ev(
                "document.getElementById('facStatus').textContent.slice(0, 4)"), 'Done')
            check('and says it ran the BDF formulas', await settle(
                page, "document.getElementById('facStats').textContent.startsWith('BDF')",
                True), True)
            # QNDF has the same switch, which makes it QBDF; FBDF has none.
            await set_control(page, '#facMethod', 'julia_qndf')
            check('QNDF offers the switch', 'bdf' in (await page.ev(shown)).split(), True)
            await set_control(page, '#facMethod', 'julia_fbdf')
            check('FBDF does not', 'bdf' in (await page.ev(shown)).split(), False)
            await page.ev("(() => { const b = document.getElementById('facBdf'); b.checked = false;"
                          " b.dispatchEvent(new Event('change', { bubbles: true })); })()")

            await set_control(page, '#facMethod', 'julia_rodas5p')
            # Rosenbrock: no nonlinear iteration to give a tolerance to, and a
            # Jacobian that is part of the method rather than an optimisation,
            # so it is re-formed every step and has no age to set.
            check('a Rosenbrock method hides order, Newton and Jacobian age',
                  await page.ev(shown),
                  'rtol atol atolSpecies norm hmax h0 matrix jacobian belowTolRun maxSteps autoAtol clamp nonNegative')
            check('and says which, rather than just hiding them', await page.ev(
                "document.getElementById('facSolverNote').textContent.split('.')[0]"),
                'Rodas5P does not read the BDF switch, norm control, the maximum order, the minimum order, '
                'the Newton tolerance, how long a Jacobian is reused, the stall '
                'tolerance and smoothing the error estimate, so they are not shown')

            await set_control(page, '#facMethod', 'julia_fbdf')
            check('a variable-order method shows both order limits and the Newton tolerance',
                  await page.ev(shown),
                  'rtol atol atolSpecies norm maxOrder minOrder hmax h0 matrix jacobian '
                  'kappa maxJacAge belowTolRun maxSteps autoAtol clamp nonNegative')

            await set_control(page, '#facMethod', 'julia_trbdf2')
            check('an ESDIRK adds error smoothing', await page.ev(shown),
                  'rtol atol atolSpecies norm hmax h0 matrix jacobian kappa maxJacAge '
                  'belowTolRun maxSteps autoAtol smoothEst clamp nonNegative')

            # Radau measures its error against Hairer's own transformed
            # tolerances, in a norm of its own that this setting cannot reach.
            # Fixed at order 5 in three stages, so there is no order to cap
            # either -- it is the only method here that hides both.
            await set_control(page, '#facMethod', 'julia_radau5')
            check('Radau hides the error norm and the order it does not read',
                  await page.ev(shown),
                  'rtol atol atolSpecies hmax h0 matrix jacobian kappa maxJacAge '
                  'belowTolRun maxSteps autoAtol smoothEst clamp nonNegative')
            # Hiding is by an attribute the stylesheet has to honour: an author
            # `display` beats the browser's own [hidden] { display: none }, and
            # both of these row types carry one. Checked while a solver that
            # hides the error norm is selected.
            check('hidden really means hidden', await page.ev(
                "getComputedStyle(document.querySelector('[data-solver-opt=\"norm\"]')).display"),
                'none')
            # The explicit methods form no matrix and read no Jacobian.
            await set_control(page, '#facMethod', 'julia_tsit5')
            check('an explicit method hides the matrix, the Jacobian and its age', await page.ev(shown),
                  'rtol atol atolSpecies norm hmax h0 belowTolRun maxSteps autoAtol clamp nonNegative')
            await set_control(page, '#facMethod', 'dp45')
            check('and Dormand-Prince reads the steps and nothing of a matrix', await page.ev(shown),
                  'rtol atol atolSpecies hmax h0 maxSteps clamp nonNegative')
            check('and says how far it keeps species non-negative', await page.ev(
                "document.getElementById('facSolverNote').textContent"
                ".includes('without the damped derivative of the NDF')"), True)
            await set_control(page, '#facMethod', 'ros23')
            check('Rosenbrock 2-3 reads its Jacobian and the steps', await page.ev(shown),
                  'rtol atol atolSpecies hmax h0 jacobian maxSteps clamp nonNegative')
            # Auto reads what the NDF reads, the NDF being where it ends up.
            await set_control(page, '#facMethod', 'auto')
            check('Auto shows the NDF\u2019s settings', await page.ev(shown), builtin)

            # --- units, and where a scenario comes from -------------------------
            # The unit is shown apart from the name so the filter box above
            # still matches what the reader typed.
            check('a series with a unit says so in the list', await page.ev("""
              (() => {
                const l = [...document.querySelectorAll('#facSeries label')]
                  .find(e => e.textContent.trim().startsWith('H2OTOTAL'));
                const u = l && l.querySelector('.fac-unit');
                return u ? u.textContent.trim() : (l ? 'no unit shown' : 'no such series');
              })()"""), 'g')
            # Found by value, not by what is shown: the list does not print the
            # `[state] ` tag any more -- the Species group says it instead.
            check('and a species falls back to the model\u2019s own unit', await page.ev("""
              (() => {
                const el = document.querySelector('#facSeries input[value="[state] H2O"]');
                const l = el && el.closest('label');
                const u = l && l.querySelector('.fac-unit');
                return u ? u.textContent.trim() : 'none';
              })()"""), 'mol/cm\u00b3')
            # The hover box: Plotly's default is near-white whatever the page
            # is, which put light text on a light box in the dark theme.
            check('the hover label is told the page\u2019s own colours', await page.ev(
                "(() => { const gd = document.getElementById('chart1');"
                " const h = gd && gd.layout && gd.layout.hoverlabel;"
                " return !!(h && h.bgcolor && h.font && h.font.color); })()"), True)

            # --- per-species absolute tolerances -------------------------------
            # The one setting here that is a little language rather than a
            # number, so it is the one that can be typed wrong. A bad line has
            # to be caught before the run, not swallowed by it.
            await set_control(page, '#facMethod', 'ndf')
            note = "document.getElementById('facSolverNote').textContent"
            bad = "document.getElementById('facAtolSpecies').classList.contains('bad')"

            await set_control(page, '#facAtolSpecies', 'H2O 1e-12\nOH = 1e-22')
            check('a readable list is accepted', await page.ev(bad), False)

            await set_control(page, '#facAtolSpecies', 'NOSUCHSPECIES 1e-12')
            check('a species the model does not have is caught', await page.ev(bad), True)
            check('and named, rather than just reddened',
                  'NOSUCHSPECIES' in (await page.ev(note)), True)

            await set_control(page, '#facAtolSpecies', 'H2O')
            check('a line that is not a name and a number is caught too',
                  await page.ev(bad), True)

            await set_control(page, '#facAtolSpecies', 'H2O -1')
            check('and so is a negative tolerance', await page.ev(bad), True)
            # Refused at the click, not left to fail somewhere in the solver.
            await click(page, '#facRun')
            check('and Run refuses it with the reason', await settle(
                page, "document.getElementById('facStatus').textContent"
                      ".startsWith('Per-species absolute tolerance')", True, tries=40), True)

            # A run that actually uses one, so the whole path is exercised: the
            # page parses, the worker resolves against its own compile, and the
            # solver is handed 63 tolerances instead of one.
            await set_control(page, '#facAtolSpecies', 'E 1e-26, HP 1e-26')
            check('the list clears', await page.ev(bad), False)
            # Waited for, not slept through: changing a solver setting schedules
            # a compile, and a compile that lands after the run finishes
            # overwrites "Done" with "Model compiled:" -- which is what this
            # check saw the first time it was written.
            await settle(page, "document.getElementById('facStatus').textContent.slice(0, 15)",
                         'Model compiled:', tries=40)
            await click(page, '#facRun')
            check('and a run with per-species tolerances finishes', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 4)",
                'Done', tries=240), 'Done')
            await set_control(page, '#facAtolSpecies', '')
            await settle(page, "document.getElementById('facStatus').textContent.slice(0, 15)",
                         'Model compiled:', tries=40)

            # Non-negativity is accepted by both families and means different
            # things. Saying "yes" to one tick box without saying which would
            # be a small lie.
            await set_control(page, '#facMethod', 'julia_fbdf')
            check('and a port says how far it honours non-negativity', await page.ev(
                "document.getElementById('facSolverNote').textContent"
                ".includes('projecting each accepted step')"), True)

            await set_control(page, '#facMethod', 'ndf')

            # --- the reported bug: a second series, then the time axis --------
            first = await tick(page, 0)
            await asyncio.sleep(0.4)
            check('one series ticked draws one trace', await page.ev(CUSTOM), '1:1')

            await tick(page, 1)
            await asyncio.sleep(0.4)
            check('a second series draws two traces', await page.ev(CUSTOM), '2:2')

            await tick(page, 2)
            await asyncio.sleep(0.4)
            check('a third series draws three traces', await page.ev(CUSTOM), '3:3')

            await set_control(page, '#facXAxis', 'TIMY')
            await asyncio.sleep(0.6)
            check('changing the time axis keeps the three traces', await page.ev(CUSTOM), '3:3')
            check('the time axis is now years', await page.ev(
                "document.getElementById('chart4').layout.xaxis.title.text"), 'time (years)')

            # --- the lower end of a log time axis -----------------------------
            # Left to the data it starts at the first stored point, which on
            # this model is a fraction of a second, so most of the width goes
            # on the interval before anything has happened.
            check('the lower end is offered on a log axis', await page.ev(
                "document.getElementById('facXMinWrap').hidden"), False)
            check('and starts at 1e-4', await page.ev(
                "document.getElementById('facXMin').value"), '1e-4')
            check('named in the unit of the axis', await page.ev(
                "document.getElementById('facXMinUnit').textContent"), 'years')
            check('which follows the axis', await page.ev(
                "document.getElementById('chart4').layout.xaxis.range[0]"), -4.0)
            check('and the early points are left out, not just hidden', await page.ev(
                "document.getElementById('chart4').data[0].x[0] >= 1e-4"), True)

            # The axis is in years here and the run is a hundredth of one, so
            # a thousandth is inside the data and the end is asked for exactly.
            await set_control(page, '#facXMin', '1e-3')
            await asyncio.sleep(0.6)
            check('a lower end typed in moves the axis', await page.ev(
                "document.getElementById('chart4').layout.xaxis.range[0]"), -3.0)
            check('and the traces survive it', await page.ev(CUSTOM), '3:3')

            # Plotly writes the range it worked out back into the layout, so an
            # axis left to the data is not one with no range -- it is one whose
            # range reaches back to where the data does.
            await set_control(page, '#facXMin', '')
            await asyncio.sleep(0.6)
            check('emptying it gives the data back its say', await page.ev(
                "document.getElementById('chart4').data[0].x[0] < 1e-6"), True)
            check('which takes the axis back with it', await page.ev(
                "document.getElementById('chart4').layout.xaxis.range[0] < -6"), True)
            await set_control(page, '#facXMin', '1e-4')
            await asyncio.sleep(0.5)

            await set_control(page, '#facXAxis', 'TIMH-lin')
            await asyncio.sleep(0.6)
            check('a linear time axis keeps the traces', await page.ev(CUSTOM), '3:3')
            check('a linear time axis plots the t = 0 point too', await page.ev(POINTS) > 0, True)
            # An author `display` beats the browser's [hidden] { display: none },
            # so the attribute alone is not evidence that it went away.
            check('the lower end is put away on a linear axis', await page.ev(
                "getComputedStyle(document.getElementById('facXMinWrap')).display"), 'none')
            check('and the lower end is not applied to it', await page.ev(
                "document.getElementById('chart4').data[0].x[0]"), 0)

            await page.ev("""(() => { const el = document.getElementById('facCustomLog');
              el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); })()""")
            await asyncio.sleep(0.5)
            check('the log-y toggle keeps the traces', await page.ev(CUSTOM), '3:3')
            check('the y axis is linear', await page.ev(
                "document.getElementById('chart4').layout.yaxis.type"), 'linear')

            # --- unticking, clearing, and coming back -------------------------
            await tick(page, 1)
            await asyncio.sleep(0.4)
            check('unticking one leaves two traces', await page.ev(CUSTOM), '2:2')

            await click(page, '[data-on-click="fac:clearSeries"]')
            await asyncio.sleep(0.4)
            check('clearing lets Plotly go of the div', await page.ev(CUSTOM), 'none')
            check('clearing shows the placeholder', await page.ev(
                "!document.getElementById('chart4Empty').hidden && document.getElementById('chart4').hidden"), True)

            await tick(page, 0)
            await asyncio.sleep(0.4)
            check('ticking again after a clear draws again', await page.ev(CUSTOM), '1:1')
            check('and draws the series that was ticked', await page.ev(SERIES_BARE), first)
            # And labels it with its unit, which is what the legend is for.
            # Read from the list rather than assumed: which series sits at
            # index 0 is the model's business, not this test's.
            unit = await page.ev(
                "(() => { const l = [...document.querySelectorAll('#facSeries label')]"
                f".find(e => e.querySelector('input').value === {json.dumps(first)});"
                " const u = l && l.querySelector('.fac-unit');"
                " return u ? u.textContent.trim() : ''; })()")
            check('and labels it with its unit', await page.ev(SERIES_NAMES),
                  f'{first} ({unit})' if unit else first)

            # --- the picker's shape ---------------------------------------------
            # Named groups rather than one wall of a hundred and thirty names,
            # and what is ticked repeated as chips above, each of which
            # removes its own. A reaction that named its net rate is a fourth
            # kind of thing and gets a group to itself.
            check('the names are grouped by what they are', await page.ev(
                "[...document.querySelectorAll('#facSeries .fac-group h4')]"
                ".map(h => h.firstChild.textContent.trim()).join(',')"),
                'Outputs,Equations,Reaction rates,Species')
            check('the named corrosion rates are in that group', await page.ev(
                "(() => { const g = [...document.querySelectorAll('#facSeries .fac-group')]"
                ".find(e => e.querySelector('h4').firstChild.textContent.trim() === 'Reaction rates');"
                " return g ? [...g.querySelectorAll('input')].map(i => i.value).join(',') : ''; })()"),
                'RH2OIN,ROXID,ROXIDW,RANOX')
            check('what is ticked is shown as a chip', await page.ev(
                "[...document.querySelectorAll('.fac-chip')].map(c => c.dataset.series).join(',')"),
                first)
            check('and the pill is marked as picked', await page.ev(
                "document.querySelectorAll('#facSeries .fac-item.on').length"), 1)
            # A chip removes its own series, which is the quickest way back out
            # of a selection made deep in a scrolling list.
            await click(page, '.fac-chip')
            await asyncio.sleep(0.4)
            check('clicking a chip unticks that series', await page.ev(
                "document.querySelectorAll('#facSeries .fac-item.on').length"), 0)
            check('and takes its trace with it', await page.ev(CUSTOM), 'none')
            check('and the chips go away with the last one', await page.ev(
                "document.getElementById('facSeriesChips').hidden"), True)
            await tick(page, 0)
            await asyncio.sleep(0.4)
            check('ticking again brings both back', await page.ev(
                "document.querySelectorAll('#facSeries .fac-item.on').length"
                " + ':' + document.querySelectorAll('.fac-chip').length"), '1:1')

            # --- the filter ----------------------------------------------------
            await set_control(page, '#facSeriesFilter', 'NH3', event='input')
            await asyncio.sleep(0.4)
            total = await page.ev("document.querySelectorAll('#facSeries label').length")
            shown = await page.ev("[...document.querySelectorAll('#facSeries label')]"
                                  ".filter((l) => l.offsetParent !== null).length")
            check('the filter hides the names that do not match', 0 < shown < total, True)
            check('the filter keeps the names that do match', await page.ev(
                "[...document.querySelectorAll('#facSeries label')]"
                ".filter((l) => l.offsetParent !== null).every((l) => l.textContent.includes('NH3'))"), True)
            check('the ticked series survives filtering', await page.ev(CUSTOM), '1:1')

            await set_control(page, '#facSeriesFilter', '', event='input')
            await asyncio.sleep(0.3)
            check('clearing the filter shows every name again', await page.ev(
                "[...document.querySelectorAll('#facSeries label')]"
                ".filter((l) => l.offsetParent !== null).length"), total)

            # --- the other three charts, the tabs, a second run ----------------
            for cid, label in (('chart1', 'temperature'), ('chart2', 'water'), ('chart3', 'species')):
                held = await page.ev(held_and_drawn(cid))
                n, drawn = (held.split(':') + ['0'])[:2] if held != 'none' else ('0', '0')
                check(f'the {label} chart draws every trace it holds', (held != 'none', n == drawn), (True, True))

            await click(page, '[data-tab="table"]')
            await asyncio.sleep(0.6)
            check('the table fills', await page.ev(
                "document.querySelectorAll('#facTable tbody tr').length") > 0, True)

            # --- the model's own output times -----------------------------------
            # A <TIMES> section asks for values at times of its own, between
            # the solver's steps. The option appears only when the model has
            # one, the table switches to it, and the entries of the Export menu
            # stop saying "every solver step" -- which they would otherwise be
            # doing while writing something else.
            check('the output-times option is offered', await page.ev(
                "!document.querySelector('#facTableRows option[value=times]').hidden"), True)
            check('and says how many there are', await page.ev(
                r"/\(\d+\)/.test(document.querySelector('#facTableRows option[value=times]').textContent)"), True)
            steps_rows = await page.ev("document.querySelectorAll('#facTable tbody tr').length")
            await set_control(page, '#facTableRows', 'times')
            await asyncio.sleep(0.5)
            grid_rows = await page.ev("document.querySelectorAll('#facTable tbody tr').length")
            check('choosing it changes the rows', grid_rows not in (0, steps_rows), True)
            check('and the note says where they came from', await page.ev(
                "document.getElementById('facTableNote').textContent.includes('the model asks for')"), True)
            check('and the entries of the Export menu say what they will write', await page.ev(
                "['facCsvBtn', 'facXlsxBtn'].map((id) => document.getElementById(id).dataset.hint).join(' | ')"),
                'these columns, the output times | everything, the output times')
            # The run is a hundredth of a year, so most of the grid is past its
            # end; the times that are there have to be the ones asked for, in
            # order. The clock is TIMH, which is not the first column -- the
            # equations are reported before the outputs -- so it is found by
            # its heading rather than by position.
            check('the times are the ones the model asked for, in order', await page.ev(
                "(() => { const heads = [...document.querySelectorAll('#facTable thead th')]"
                ".map(h => h.dataset.name);"
                " const k = heads.indexOf('TIMH');"
                " if (k < 0) return 'no TIMH column';"
                " const r = [...document.querySelectorAll('#facTable tbody tr')]"
                ".map(x => parseFloat(x.cells[k].textContent));"
                " if (!(r.length > 1)) return 'too few rows';"
                " if (!r.every((v, i) => i === 0 || v > r[i - 1])) return 'not increasing';"
                " const want = [1, 2, 3, 4, 4.2, 4.5, 4.8, 5];"
                " const missing = want.filter(w => !r.some(v => Math.abs(v - w) < 1e-6));"
                " return missing.length ? 'missing ' + missing.join(',') : 'ok'; })()"), 'ok')
            await set_control(page, '#facTableRows', '200')
            await asyncio.sleep(0.4)
            check('and going back they say so again', await page.ev(
                "['facCsvBtn', 'facXlsxBtn'].map((id) => document.getElementById(id).dataset.hint).join(' | ')"),
                'these columns, every solver step | everything, every solver step')

            # --- Export, Excel ---------------------------------------------------
            # It built the workbook and never handed it over (save() only
            # makes the file), so the button did nothing at all from the day
            # it was added until 2026-10-04. Read back with the standard
            # library: the three sheets of the Python port's layout, and a row
            # for every solver step under the headings.
            downloads = tempfile.mkdtemp(prefix='fac-xlsx-')
            ran_rtol = None
            try:
                await page.send('Browser.setDownloadBehavior', {'behavior': 'allow', 'downloadPath': downloads})
                steps = int(await page.ev(
                    "(document.getElementById('facTableNote').textContent.match(/of ([\\d,]+) rows/) || [, '0'])[1]"
                    ".replace(/,/g, '')"))
                # The workbook describes the run, as the HDF5 file does: a
                # tolerance typed after it is not the one it was run at.
                ran_rtol = await page.ev("document.getElementById('facRtol').value")
                await set_control(page, '#facRtol', '0.0123')
                await click(page, '[data-on-click="fac:downloadXlsx"]')
                got = []
                for _ in range(80):
                    got = [f for f in os.listdir(downloads) if f.endswith('.xlsx')]
                    if got:
                        break
                    await asyncio.sleep(0.25)
                check('Excel saves a workbook named after the case that was run', got, [f'canister_13g_TEND-{TEND_YEARS}.xlsx'])
                if got:
                    with zipfile.ZipFile(os.path.join(downloads, got[0])) as z:
                        ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
                        names = [s.get('name') for s in ET.fromstring(z.read('xl/workbook.xml')).iter(f"{{{ns['m']}}}sheet")]
                        check('with the sheets of the Python port', names, ['SETTINGS', 'DATA', 'STATES'])
                        rows = [len(ET.fromstring(z.read(f'xl/worksheets/sheet{i}.xml')).findall('.//m:row', ns))
                                for i in (2, 3)]
                        check('and a row for each solver step under the headings, on DATA and STATES',
                              rows, [steps + 1, steps + 1])
                        shared = [''.join(t.text or '' for t in si.iter(f"{{{ns['m']}}}t"))
                                  for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', ns)]

                        def cell(c):
                            v = c.find('m:v', ns)
                            if v is None:
                                return ''.join(t.text or '' for t in c.iter(f"{{{ns['m']}}}t"))
                            return shared[int(v.text)] if c.get('t') == 's' else v.text
                        sheet = {}
                        for row in ET.fromstring(z.read('xl/worksheets/sheet1.xml')).findall('.//m:row', ns):
                            got_cells = [cell(c) for c in row.findall('m:c', ns)]
                            if len(got_cells) >= 2:
                                sheet[got_cells[0]] = got_cells[1]
                        check('and SETTINGS has the tolerance the run used, not one typed since',
                              float(sheet.get('RTOL', 'nan')), float(ran_rtol))
            finally:
                shutil.rmtree(downloads, ignore_errors=True)
                if ran_rtol is not None:
                    await set_control(page, '#facRtol', ran_rtol)

            await click(page, '[data-tab="jacobian"]')
            await asyncio.sleep(0.5)
            check('the Jacobian is drawn', await page.ev(
                "document.getElementById('facJacCanvas').width") > 0, True)
            await click(page, '[data-tab="charts"]')
            await asyncio.sleep(0.8)
            check('returning to the charts keeps the custom plot', await page.ev(CUSTOM), '1:1')

            await click(page, '#facRun')
            await settle(page, "document.getElementById('facStatus').textContent.slice(0, 4)", 'Done')
            await asyncio.sleep(0.6)
            check('a second run keeps the custom plot', await page.ev(CUSTOM), '1:1')

            # --- handing the run to the Data Browser ----------------------------
            # The status line only says this once the other tab has mounted the
            # file with h5wasm -- the real library -- and answered, so reading
            # it back is an end-to-end check of the writer and the handoff.
            await click(page, '#facToHdf5')
            handed = await settle(page, "document.getElementById('facStatus').textContent.includes("
                                        "'is open in the Data Browser')", True, tries=240, pause=0.5)
            check('the run reaches the Data Browser', handed, True)
            if handed:
                opened = await open_rb_tab(bws)
                if opened is None:
                    check('the Data Browser tab is there', False, True)
                else:
                    rb, rb_tid = opened
                    try:
                        # Named for the case, which is the preset with the
                        # one setting that was typed over.
                        check('it holds the file it was handed', await rb.ev(
                            "Object.keys(loadedFiles)[0] || ''"), f'canister_13g_TEND-{TEND_YEARS}.h5')
                        tree = await rb.ev("document.getElementById('tree').textContent")
                        for name in ('Results', 'Species', 'Equations', 'Settings', 'Model', 'time'):
                            check(f'and shows /{name} in the tree', name in tree, True)
                        check('and reads the species back through h5wasm', await rb.ev("""(() => {
                          const f = loadedFiles[Object.keys(loadedFiles)[0]];
                          const d = f.get('/Species/H2');
                          return d && d.value ? d.value.length : -1;
                        })()""") > 0, True)
                        # A dataset each, and openable: this is the shape the
                        # browser can actually show, which attributes on the
                        # group were not.
                        check('with the case openable in the tree', await rb.ev("""(() => {
                          const f = loadedFiles[Object.keys(loadedFiles)[0]];
                          const d = f.get('/Settings/DOSERI');
                          return d && d.value ? String(d.value[0]) : 'missing';
                        })()"""), '238')
                        check('each saying what it is', await rb.ev("""(() => {
                          const f = loadedFiles[Object.keys(loadedFiles)[0]];
                          const a = f.get('/Constants/NA').attrs;
                          return [a.unit.value, a.description.value].join(' | ');
                        })()"""), '1/mol | Avogadro constant (1/mol)')
                    finally:
                        await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget',
                                                   'params': {'targetId': rb_tid}}))

            # --- a long run: progress, and getting out of it --------------------
            # Made long on purpose: a maximum step of a ten-thousandth of a
            # year over five hundred of them is five million steps, where the
            # same case unconstrained is five thousand. That is the shape of
            # run the reader has to be able to watch and to get out of.
            await set_control(page, '[data-setting="TEND"]', '500')
            await settle(page, "document.querySelector('[data-setting=\"TEND\"]').dataset.value", '500')
            await set_control(page, '#facHmax', '1e-4')
            await click(page, '#facRun')
            running = await settle(page, "/^Running NDF:/.test("
                                         "document.getElementById('facStatus').textContent)", True, tries=60)
            check('a long run says it is running', running, True)
            await asyncio.sleep(4)
            status = await page.ev("document.getElementById('facStatus').textContent")
            check('and how far it has got, against what was asked',
                  ' of 500,' in status and ' steps,' in status, True)
            check('and the bar is shown', await page.ev(
                "!document.getElementById('facProgress').hidden"), True)
            check('and says it is working', await page.ev(
                "document.getElementById('facProgress').classList.contains('working')"), True)
            # Honest, not flattering: a log clock read nine tenths done here.
            filled = await page.ev(
                "parseFloat(document.getElementById('facProgress').firstElementChild.style.width) || 0")
            check('and the fill is the share of the run actually solved', 0 <= filled < 25, True)
            check('and the steps are climbing', await page.ev(
                "(document.getElementById('facStatus').textContent.match(/([\\d,]+) steps/) || [])[1]"
                ".replace(/,/g, '') > 1000"), True)

            await click(page, '#facStop')
            check('Stop ends it', await settle(
                page, "document.getElementById('facStatus').textContent", 'Stopped.', tries=40), 'Stopped.')
            check('and hands the page back', await settle(
                page, "document.getElementById('facRun').disabled", False), False)
            check('and puts the bar away', await page.ev(
                "document.getElementById('facProgress').hidden"), True)
            # The footer was set to "Running..." when the run began and nothing
            # else writes it on this path, so left alone it says so for good.
            check('and the footer stops saying the run is going on', await page.ev(
                "document.getElementById('facStats').textContent.includes('Running')"), False)

            await set_control(page, '#facHmax', '0')
            await set_control(page, '[data-setting="TEND"]', str(TEND_YEARS))
            await settle(page, "document.querySelector('[data-setting=\"TEND\"]').dataset.value",
                         str(TEND_YEARS))

            # --- the model editor -----------------------------------------------
            # Typing a new output at the end of the file, a character at a time,
            # through the browser's own input pipeline. The compiler objects to
            # the half-written line, and must do so without touching the caret:
            # a textarea replaces a selection with the next character typed.
            await click(page, '[data-tab="model"]')
            await asyncio.sleep(0.4)
            await page.ev("""(() => { const ta = document.getElementById('facModelText');
              ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); })()""")
            await page.send('Input.insertText', {'text': '\nfoo'})
            await asyncio.sleep(1.6)   # past the editor's debounce
            check('a half-written line leaves the caret alone', await page.ev(
                "(() => { const ta = document.getElementById('facModelText'); "
                "return ta.selectionStart === ta.selectionEnd && ta.selectionEnd === ta.value.length; })()"), True)
            check('a half-written line is reported quietly', await page.ev(
                "document.getElementById('facModelInfo').textContent.includes('not finished yet')"), True)
            check('a half-written line does not redden the editor', await page.ev(
                "document.getElementById('facModelText').classList.contains('error')"), False)

            await page.send('Input.insertText', {'text': ' = TMP*2'})
            await asyncio.sleep(1.6)
            check('what was typed is still there', await page.ev(
                "document.getElementById('facModelText').value.trimEnd().endsWith('foo = TMP*2')"), True)
            check('and it compiles', await page.ev(
                "document.getElementById('facModelInfo').textContent.includes('outputs')"), True)

            # A new output is plottable once it has been solved for: the series
            # list offers what the last run produced, not what the text defines.
            await click(page, '#facRun')
            await settle(page, "document.getElementById('facStatus').textContent.slice(0, 4)", 'Done')
            await click(page, '[data-tab="charts"]')
            await asyncio.sleep(0.6)
            check('the new output reaches the series list after a run', await page.ev(
                "[...document.querySelectorAll('#facSeries input')].some((el) => el.value === 'foo')"), True)
            await page.ev("""(() => {
              const el = [...document.querySelectorAll('#facSeries input')].find((x) => x.value === 'foo');
              el.checked = true;
              el.dispatchEvent(new Event('change', { bubbles: true }));
            })()""")
            await asyncio.sleep(0.5)
            check('and it draws', await page.ev(CUSTOM), '2:2')
            check('as a trace of its own', 'foo' in (await page.ev(SERIES_NAMES)), True)
            await click(page, '[data-tab="model"]')
            await asyncio.sleep(0.4)

            # Left alone, an unfinished line becomes an error with a way to it.
            await page.ev("""(() => { const ta = document.getElementById('facModelText');
              ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); })()""")
            await page.send('Input.insertText', {'text': '\nbar'})
            await asyncio.sleep(1.6)
            await page.ev("document.getElementById('facModelText').blur()")
            await asyncio.sleep(0.3)
            check('leaving the line turns the note into an error', await page.ev(
                "document.querySelector('#facModelInfo .err') !== null"), True)
            check('the error offers to go to the line', await page.ev(
                "!!document.querySelector('[data-on-click=\"fac:gotoError\"]')"), True)
            await click(page, '[data-on-click="fac:gotoError"]')
            await asyncio.sleep(0.3)
            check('going to the line puts a caret there, not a selection', await page.ev("""(() => {
              const ta = document.getElementById('facModelText');
              const line = ta.value.slice(0, ta.selectionStart).split('\\n').length;
              const total = ta.value.split('\\n').length;
              return ta.selectionStart === ta.selectionEnd && line === total;
            })()"""), True)

            # --- the panel: pinned buttons, collapsible sections, a drag ---------
            # On the charts, so that the drag can be seen to reach them.
            await click(page, '[data-tab="charts"]')
            await asyncio.sleep(0.6)
            check('Run is outside the part that scrolls', await page.ev(
                "!document.getElementById('facSideScroll').contains(document.getElementById('facRun'))"), True)
            # Every section opened first: which are open is remembered between
            # visits, and a panel with most of it folded away has nothing to
            # scroll -- which reads as a failure of the footer, not of the
            # state this test happens to have inherited.
            await page.ev("document.querySelectorAll('.fac-sec')"
                          ".forEach((d) => { d.open = true; })")
            await asyncio.sleep(0.3)
            before_top = await page.ev("document.getElementById('facRun').getBoundingClientRect().top")
            scrolled = await page.ev(
                "(() => { const el = document.getElementById('facSideScroll');"
                " el.scrollTop = el.scrollHeight; return el.scrollTop; })()")
            check('the panel has more in it than fits', scrolled > 0, True)
            check('and Run does not move when it is scrolled', await page.ev(
                "document.getElementById('facRun').getBoundingClientRect().top"), before_top)

            # Measured rather than asked: Chrome hides the contents of a closed
            # <details> with content-visibility, which leaves them with an
            # offsetParent and a stale geometry, so only the height of the
            # section itself says whether it is shut.
            # Opened first: which sections are open is remembered between
            # visits, so a previous run of this test may have left it shut.
            shape = json.loads(await page.ev(
                "(() => { const d = document.getElementById('sec-solver');"
                " d.open = true;"
                " const open = d.getBoundingClientRect().height;"
                " d.querySelector('summary').click();"
                " const shut = d.getBoundingClientRect().height;"
                " return JSON.stringify([open, shut, d.open]); })()"))
            check('a section closes when its heading is clicked', shape[2], False)
            check('and takes its contents with it', shape[0] > 200 and shape[1] < 60, True)
            check('and opens again', await page.ev(
                "(() => { const d = document.getElementById('sec-case');"
                " d.querySelector('summary').click(); d.querySelector('summary').click();"
                " return d.open; })()"), True)

            width_before = await page.ev("document.getElementById('facSide').getBoundingClientRect().width")
            grip = json.loads(await page.ev(
                "(() => { const r = document.getElementById('facResize').getBoundingClientRect();"
                " return JSON.stringify([r.left + r.width / 2, r.top + 240]); })()"))
            await drag(page, grip[0], grip[1], grip[0] + 120, grip[1])
            width_after = await page.ev("document.getElementById('facSide').getBoundingClientRect().width")
            check('the panel can be dragged wider', abs(width_after - width_before - 120) < 2, True)
            check('and the charts are re-measured to match', await page.ev(
                "(() => { const d = document.getElementById('chart4');"
                " return Math.abs(d._fullLayout.width - d.getBoundingClientRect().width) < 2; })()"), True)

            grip = json.loads(await page.ev(
                "(() => { const r = document.getElementById('facResize').getBoundingClientRect();"
                " return JSON.stringify([r.left + r.width / 2, r.top + 240]); })()"))
            await drag(page, grip[0], grip[1], grip[0] - 600, grip[1])
            check('and not narrower than its contents', await page.ev(
                "Math.round(document.getElementById('facSide').getBoundingClientRect().width)"), 260)

            # What it remembers: the width it was dragged to and the section
            # that was closed have to come back on the next visit.
            await drag(page, *json.loads(await page.ev(
                "(() => { const r = document.getElementById('facResize').getBoundingClientRect();"
                " return JSON.stringify([r.left + r.width / 2, r.top + 240,"
                " r.left + r.width / 2 + 180, r.top + 240]); })()")))
            kept = await page.ev("Math.round(document.getElementById('facSide').getBoundingClientRect().width)")
            await page.send('Page.navigate', {'url': URL})
            await asyncio.sleep(3)
            await settle(page, "document.getElementById('facStatus').textContent !== 'Loading…'", True)
            check('the width survives a reload', await page.ev(
                "Math.round(document.getElementById('facSide').getBoundingClientRect().width)"), kept)
            check('and so does the section that was closed', await page.ev(
                "document.getElementById('sec-solver').open"), False)
            check('double-clicking the handle puts the width back', await page.ev(
                "(() => { const h = document.getElementById('facResize');"
                " h.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));"
                " return Math.round(document.getElementById('facSide').getBoundingClientRect().width); })()"), 340)

            # --- the water model is a setting -----------------------------------
            # H2OPAIR 0 is the substitution the page defaults to; 1 is
            # FACSIMILE's own evaporation/condensation pair, which needs an
            # extra species and two more reactions. Both have to compile and
            # run, and choosing a scenario has to put it back to 0 -- that is
            # the model the published cases were run with.
            await click(page, '[data-on-click="fac:resetModel"]')
            await settle(page, "document.getElementById('facStatus').textContent.slice(0, 15)",
                         'Model compiled:', tries=60)
            check('the water model is a case setting', await page.ev(
                "document.querySelector('[data-setting=\"H2OPAIR\"]').value"), '0')
            base = await page.ev("document.getElementById('facStatus').textContent")
            await set_control(page, '[data-setting="H2OPAIR"]', '1')
            await settle(page, "document.getElementById('facStatus').textContent !== "
                               + json.dumps(base), True, tries=60)
            check('the pair compiles, with a species and two reactions more',
                  await page.ev("document.getElementById('facStatus').textContent"
                                ".match(/(\\d+) species, (\\d+) reactions/).slice(1).join(',')"),
                  '64,264')
            await click(page, '#facRun')
            check('and runs', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 4)",
                'Done', tries=240), 'Done')
            await set_control(page, '#facPreset', '13g')
            await settle(page, "document.querySelector('[data-setting=\"H2OPAIR\"]').value",
                         '0', tries=60)
            check('and choosing a scenario puts it back', await page.ev(
                "document.querySelector('[data-setting=\"H2OPAIR\"]').value"), '0')

            # --- the advanced half of the Solver panel --------------------------
            # Method, rtol and atol are what a reader changes; the other
            # fifteen arrive folded. Seeded from another page of the same
            # origin, as the stored-solver check below is and for the same
            # reason: this page writes its own state back as it unloads.
            await page.send('Page.navigate', {'url': SITE})
            await asyncio.sleep(1.5)
            await page.ev("""(() => {
              const kept = JSON.parse(localStorage.getItem('kvot-facsimile-v1'));
              delete (kept.sections || {})['sec-solver-advanced'];
              localStorage.setItem('kvot-facsimile-v1', JSON.stringify(kept));
            })()""")
            await page.send('Page.navigate', {'url': URL})
            await asyncio.sleep(3)
            await settle(page, "document.getElementById('facStatus').textContent !== 'Loading\u2026'", True)
            # The Solver section itself is left folded by the section checks
            # above, and everything inside a closed <details> is invisible --
            # which would make the visibility check below pass for the wrong
            # reason, and then fail once it was measured properly.
            await page.ev("document.getElementById('sec-solver').open = true")
            await asyncio.sleep(0.3)
            check('the advanced settings start folded away', await page.ev(
                "document.getElementById('facSolverAdvanced').hidden"), True)
            # checkVisibility, not getComputedStyle().display: `display` is not
            # inherited, so a row inside a display:none container still reports
            # its own value and every one of them would look visible here.
            check('leaving the three a reader changes', await page.ev(
                "[...document.querySelectorAll('[data-solver-opt]')]"
                ".filter(el => el.checkVisibility())"
                ".map(el => el.dataset.solverOpt).join(' ')"), 'rtol atol')
            check('behind a link that says what it opens', await page.ev(
                "document.getElementById('facSolverMore').textContent"), 'Advanced settings')
            await click(page, '#facSolverMore')
            check('which opens them', await page.ev(
                "document.getElementById('facSolverAdvanced').hidden"), False)
            check('and becomes the way back', await page.ev(
                "document.getElementById('facSolverMore').textContent"), 'Hide advanced settings')
            check('and says so to a screen reader too', await page.ev(
                "document.getElementById('facSolverMore').getAttribute('aria-expanded')"), 'true')
            await click(page, '#facSolverMore')
            check('and folds them again', await page.ev(
                "document.getElementById('facSolverAdvanced').hidden"), True)
            # Remembered between visits, like the sections it is stored with.
            await page.send('Page.navigate', {'url': URL})
            await asyncio.sleep(3)
            await settle(page, "document.getElementById('facStatus').textContent !== 'Loading\u2026'", True)
            check('and the choice survives a reload', await page.ev(
                "document.getElementById('facSolverAdvanced').hidden"), True)

            # --- where a scenario comes from -----------------------------------
            # Every preset says where its case is defined; a hand-typed case
            # says nothing rather than borrowing a citation. Left to the end
            # because choosing a preset rewrites the model text, which renames
            # the exported file and throws away the run the checks above want.
            #
            # Reset first: the editor was exercised earlier and a preset is
            # only recognised when every one of its settings could be written
            # back into the text. Without this the page stays on "custom" and
            # the reference is correctly empty -- which reads as a broken
            # feature and is not one.
            await click(page, '[data-on-click="fac:resetModel"]')
            await settle(page, "document.getElementById('facStatus').textContent.slice(0, 15)",
                         'Model compiled:', tries=60)
            await set_control(page, '#facPreset', '2b')
            await settle(page, "document.getElementById('facPresetDesc')"
                               ".textContent.slice(0, 3)", '2b:', tries=60)
            check('a preset says where its case is defined', await page.ev(
                "document.getElementById('facPresetRef').textContent"),
                'SKB TR-22-15, Table 3-1 (p 17), Case 2b. Results: section 3.2.2, p 22 '
                '(sensitivity to steel area and system volume).')
            check('and the line is shown', await page.ev(
                "document.getElementById('facPresetRef').hidden"), False)
            await set_control(page, '#facPreset', '13g')
            await settle(page, "document.getElementById('facPresetDesc')"
                               ".textContent.slice(0, 4)", '13g:', tries=60)
            # A zero-argon variant is not in TR-22-15, but it is not
            # undocumented: it is one of the seven cases of the delivery note
            # on removing the argon, and the line says so and names the
            # FACSIMILE file it was run as.
            check('a variant cites the note it comes from instead of the report', await page.ev(
                "(() => { const t = document.getElementById('facPresetRef').textContent;"
                " return t.startsWith('Case 13g of the note') && t.includes('Zero Argon')"
                " && t.includes('skbcanister13g.fac'); })()"), True)

            # --- a stored text written against an older built-in model ----------
            # The page restores what was in the editor last time, which is right
            # until the built-in model changes underneath it: the stored copy
            # then wins for ever, and nothing done to the browser touches it,
            # because it is in localStorage and not the cache. A scenario that
            # wants a setting the old text has no line for cannot be applied,
            # which is how it is noticed -- "no line for H2OPAIR".
            #
            # Seeded as an older, unedited visit: a stamp that is not today's
            # build, textEdited false, and a setting of the reader's own.
            await page.send('Page.navigate', {'url': SITE})
            await asyncio.sleep(1.5)
            # The seed is checked, not assumed: it is written into another
            # page's localStorage and read back by a third navigation, and a
            # seed that quietly did not take looks exactly like a migration
            # that quietly did not run.
            seeded = await page.ev(r"""(() => {
              const kept = JSON.parse(localStorage.getItem('kvot-facsimile-v1') || 'null');
              if (!kept || typeof kept.text !== 'string') return 'nothing stored';
              kept.text = kept.text
                .split('\n').filter(l => !/^H2OPAIR\s*=/.test(l)).join('\n')
                .replace(/^DOSERI(\s*=\s*)\S+/m, 'DOSERI$1123.0');
              kept.modelStamp = 'an-older-build';
              kept.textEdited = false;
              localStorage.setItem('kvot-facsimile-v1', JSON.stringify(kept));
              return (/^H2OPAIR/m.test(kept.text) ? 'H2OPAIR still there' : 'no H2OPAIR')
                + ', ' + ((kept.text.match(/^DOSERI\s*=\s*(\S+)/m) || [, 'no DOSERI line'])[1]);
            })()""")
            check('an older visit can be put in storage', seeded, 'no H2OPAIR, 123.0')
            await page.send('Page.navigate', {'url': URL})
            await asyncio.sleep(3)
            await settle(page, "document.getElementById('facStatus').textContent !== 'Loading\u2026'", True)
            check('an older stored text is brought forward to the built-in one',
                  await page.ev("/^H2OPAIR\\s*=/m.test("
                                "document.getElementById('facModelText').value)"), True)
            check('carrying the settings the reader had changed', await settle(
                page, "document.querySelector('[data-setting=\"DOSERI\"]').value", '123.0'), '123.0')
            check('and saying so rather than doing it silently', await page.ev(
                "document.getElementById('facStatus').textContent"
                ".includes('your settings were carried over')"), True)
            # Said once: the stamp has been rewritten, so the next visit is
            # an ordinary one.
            await page.send('Page.navigate', {'url': URL})
            await asyncio.sleep(3)
            await settle(page, "document.getElementById('facStatus').textContent !== 'Loading\u2026'", True)
            check('and only once', await page.ev(
                "document.getElementById('facStatus').textContent"
                ".includes('your settings were carried over')"), False)
            await click(page, '[data-on-click="fac:resetModel"]')
            await settle(page, "document.querySelector('[data-setting=\"DOSERI\"]').value",
                         '238.0', tries=60)

            # --- a stored solver that has since been removed -------------------
            # ode23s and LSODA were on the menu and are not any more, and a
            # reader who had one selected has it in localStorage. Assigning a
            # value no option carries leaves the select showing nothing, and
            # the run then asks the engine for a solver that is not there.
            #
            # Seeded from another page of the same origin on purpose: this page
            # writes its state back as it unloads, so anything written into
            # storage while it is open is overwritten on the way out.
            await page.send('Page.navigate', {'url': SITE})
            await asyncio.sleep(1.5)
            seeded = await page.ev("""(() => {
              const raw = localStorage.getItem('kvot-facsimile-v1');
              if (!raw) return 'nothing stored';
              const kept = JSON.parse(raw);
              kept.solver = Object.assign({}, kept.solver, { method: 'ode23s' });
              localStorage.setItem('kvot-facsimile-v1', JSON.stringify(kept));
              return 'ode23s';
            })()""")
            check('a removed solver can be put in storage', seeded, 'ode23s')
            await page.send('Page.navigate', {'url': URL})
            await asyncio.sleep(3)
            await settle(page, "document.getElementById('facStatus').textContent !== 'Loading\u2026'", True)
            check('and the page falls back to the NDF rather than showing nothing',
                  await page.ev("document.getElementById('facMethod').value"), 'ndf')

            # The same path, one step gentler: a visit from before the built-in
            # solver was named for its formulas has 'ode15s' stored. It is the
            # same solver, so it must come back selected and not merely default
            # to something -- which is indistinguishable here, so the check is
            # that the value is the NDF rather than that nothing broke.
            await page.send('Page.navigate', {'url': SITE})
            await asyncio.sleep(1.5)
            await page.ev("""(() => {
              const kept = JSON.parse(localStorage.getItem('kvot-facsimile-v1'));
              kept.solver = Object.assign({}, kept.solver, { method: 'ode15s' });
              localStorage.setItem('kvot-facsimile-v1', JSON.stringify(kept));
            })()""")
            await page.send('Page.navigate', {'url': URL})
            await asyncio.sleep(3)
            await settle(page, "document.getElementById('facStatus').textContent !== 'Loading\u2026'", True)
            check('and the old name for the built-in solver still selects it',
                  await page.ev("document.getElementById('facMethod').value"), 'ndf')

            # BDF and QBDF were menu entries, and are now the BDF formulas
            # switch on the NDF and on QNDF. A visit that had one chosen gets
            # that method with the switch on, which is the same run.
            for old, method in (('bdf', 'ndf'), ('julia_qbdf', 'julia_qndf')):
                await page.send('Page.navigate', {'url': SITE})
                await asyncio.sleep(1.5)
                await page.ev("""(() => {
                  const kept = JSON.parse(localStorage.getItem('kvot-facsimile-v1'));
                  kept.solver = Object.assign({}, kept.solver, { method: %s, bdf: false });
                  localStorage.setItem('kvot-facsimile-v1', JSON.stringify(kept));
                })()""" % json.dumps(old))
                await page.send('Page.navigate', {'url': URL})
                await asyncio.sleep(3)
                await settle(page, "document.getElementById('facStatus').textContent !== 'Loading\u2026'", True)
                check(f'a stored {old} comes back as {method} with the BDF switch on', await page.ev(
                    "document.getElementById('facMethod').value + ' ' + document.getElementById('facBdf').checked"),
                    f'{method} true')
            # Reset first: the editor was exercised earlier by typing a
            # half-written output into the model, and that text is in storage
            # too. Reset also puts the method back, which is the point here --
            # it must not put back the one that was just taken off the menu.
            await click(page, '[data-on-click="fac:resetModel"]')
            await settle(page, "document.getElementById('facStatus').textContent.slice(0, 15)",
                         'Model compiled:')
            check('and Reset leaves a solver that exists',
                  await page.ev("document.getElementById('facMethod').value"), 'ndf')
            check('with the BDF switch off',
                  await page.ev("document.getElementById('facBdf').checked"), False)
            await set_control(page, '[data-setting="TEND"]', str(TEND_YEARS))
            await settle(page, "document.querySelector('[data-setting=\"TEND\"]').dataset.value",
                         str(TEND_YEARS))
            # Clicked once and then waited on: putting the click inside the
            # polled expression starts a fresh run on every poll.
            await click(page, '#facRun')
            check('and a run still starts', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 4)",
                'Done', tries=120), 'Done')

            # --- the foot of the panel stays still ----------------------------
            # Run, Stop and Check Jacobian sit at the bottom of a flex column,
            # so anything below them that changes height moves them: a status
            # line of one line against four, and the progress bar appearing the
            # moment Run is pressed, walked the buttons about under the pointer.
            tops = []
            for text in ['Stopped.', 'x ' * 220,
                         'Model compiled: 64 species, 264 reactions. Ready to run.']:
                await page.ev("document.getElementById('facStatus').textContent = %s"
                              % json.dumps(text))
                await asyncio.sleep(0.25)
                tops.append(await page.ev(
                    "Math.round(document.getElementById('facRun').getBoundingClientRect().top)"))
            await page.ev("document.getElementById('facProgress').hidden = false")
            await asyncio.sleep(0.25)
            tops.append(await page.ev(
                "Math.round(document.getElementById('facRun').getBoundingClientRect().top)"))
            await page.ev("document.getElementById('facProgress').hidden = true")
            check(f'the Run button does not move with the status below it ({tops})',
                  len(set(tops)) == 1, True)
            await page.ev("document.getElementById('facStatus').textContent = %s"
                          % json.dumps('x ' * 220))
            await asyncio.sleep(0.25)
            check('and the status scrolls instead of growing', await page.ev(
                "(() => { const el = document.getElementById('facStatus');"
                " return el.scrollHeight > el.clientHeight; })()"), True)

            # --- the window does not scroll -----------------------------------
            # The page is one screen: a panel and a work area, both of which
            # scroll inside themselves. The hidden checkbox in a species cell
            # is absolutely placed, and with no positioned ancestor of its own
            # it took .content as its containing block, escaped every clip and
            # added the cell's static position to the page: a chart tab of
            # sixty species grew the window several hundred pixels of nothing.
            check('the window itself does not scroll', await page.ev(
                "(() => { const de = document.documentElement;"
                " return de.scrollHeight - de.clientHeight; })()"), 0)

            # --- a model file dropped on the page -------------------------------
            # Real drags, sent through the browser's own drag machinery rather
            # than events made up in the page, because what matters is how the
            # page answers the browser. A drag carrying a file has to be
            # cancelled or the browser will not drop it, and a file dropped
            # where the page does not take it is shown by the browser in place
            # of the page. That last part never happens over DevTools -- a page
            # with no drop handling at all stays put there too -- so it is the
            # cancelling that is checked, by a listener on the window, which
            # hears each event after the page's own listener on the document.
            await click(page, '[data-on-click="fac:resetModel"]')
            await settle(page, "document.getElementById('facModelText').value === FACSIMILE_DEFAULT_MODEL", True)
            langmuir = os.path.join(REPO, 'facsimile', 'data', 'facsimile-langmuir.fac')
            canister = os.path.join(REPO, 'facsimile', 'data', 'facsimile-canister.fac')
            with open(langmuir, encoding='utf-8') as fh:
                langmuir_text = fh.read()
            with open(canister, encoding='utf-8') as fh:
                canister_text = fh.read()
            editor_holds = "document.getElementById('facModelText').value === %s"
            overlay_shown = "document.getElementById('facDrop').checkVisibility()"
            banner = "(document.querySelector('#failureBanner .failure-banner-text') || {}).textContent"
            await page.ev("""(() => {
              window.facDragSeen = [];
              for (const type of ['dragover', 'drop']) {
                window.addEventListener(type, (ev) => window.facDragSeen.push(`${type}:${ev.defaultPrevented}`));
              }
            })()""")

            await click(page, '[data-tab="charts"]')
            await asyncio.sleep(0.4)
            cx, cy = json.loads(await page.ev(
                "(() => { const r = document.getElementById('chart1').getBoundingClientRect();"
                " return JSON.stringify([r.left + r.width / 2, r.top + r.height / 2]); })()"))
            await drag_in(page, 'dragEnter', cx, cy, files=[langmuir])
            await drag_in(page, 'dragOver', cx, cy, files=[langmuir])
            await asyncio.sleep(0.2)
            check('a file dragged over the page brings up the overlay', await page.ev(overlay_shown), True)
            check('and the page takes the drag', await page.ev("window.facDragSeen.at(-1)"), 'dragover:true')
            await drag_in(page, 'drop', cx, cy, files=[langmuir])
            check('letting go opens the file in the editor', await settle(
                page, editor_holds % json.dumps(langmuir_text), True), True)
            check("and the drop is the page's, not the browser's", await page.ev(
                "window.facDragSeen.at(-1)"), 'drop:true')
            check('and the overlay goes', await page.ev(overlay_shown), False)
            check('and the Model tab comes up to show it', await page.ev(
                "!document.getElementById('pane-model').hidden"), True)
            check('and it is compiled', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 26)",
                'Model compiled: 2 species,'), 'Model compiled: 2 species,')

            # Onto the editor itself, where a text area would otherwise take a
            # drop as something to insert.
            tx, ty = json.loads(await page.ev(
                "(() => { const r = document.getElementById('facModelText').getBoundingClientRect();"
                " return JSON.stringify([r.left + 200, r.top + 80]); })()"))
            await drop_in(page, tx, ty, files=[canister])
            check('a file dropped on the editor replaces the text rather than going into it', await settle(
                page, editor_holds % json.dumps(canister_text), True), True)
            check('and is compiled', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 27)",
                'Model compiled: 64 species,'), 'Model compiled: 64 species,')

            # Refused, and saying why: what is neither a model nor results, more
            # than one file, and a file far larger than any model. Each would
            # otherwise have replaced the text in the editor.
            await drop_in(page, tx, ty, files=[os.path.join(REPO, 'facsimile', 'tests', 'README.md')])
            check('a file that is not a model is refused', await page.ev(banner),
                  'README.md was not opened: a model is a .fac, .txt or .in file, and results to compare with are a '
                  '.prn, .csv or .tsv file or an Excel workbook. Rename it if it is one of these.')
            await drop_in(page, tx, ty, files=[langmuir, canister])
            check('and so are two files at once', await page.ev(banner),
                  'Drop one model file at a time: that was 2 files.')
            big_dir = tempfile.mkdtemp(prefix='factest-')
            try:
                big = os.path.join(big_dir, 'solver-log.txt')
                with open(big, 'wb') as fh:
                    fh.truncate(17 * 1024 * 1024)
                await drop_in(page, tx, ty, files=[big])
                check('and a file far larger than a model', await page.ev(banner),
                      'solver-log.txt was not opened: it is 17 MB, and a model file can be at most 16 MB.')
            finally:
                shutil.rmtree(big_dir, ignore_errors=True)
            check('none of which touched the text', await page.ev(editor_holds % json.dumps(canister_text)), True)

            # A drag carrying text is not the page's business: the editor
            # takes it where it is let go, as any text area does, and the
            # overlay does not appear.
            await drag_in(page, 'dragEnter', tx, ty, text='ZZDROPPEDZZ')
            await drag_in(page, 'dragOver', tx, ty, text='ZZDROPPEDZZ')
            await asyncio.sleep(0.2)
            check('a drag carrying text brings no overlay', await page.ev(overlay_shown), False)
            check('and is left to the browser', await page.ev("window.facDragSeen.at(-1)"), 'dragover:false')
            await drag_in(page, 'drop', tx, ty, text='ZZDROPPEDZZ')
            check('which drops the text into the editor', await settle(
                page, "document.getElementById('facModelText').value.includes('ZZDROPPEDZZ')", True), True)

            # A drag that ends without the page hearing it leave -- an element
            # the pointer had entered is redrawn from under it, and the leave
            # that would balance the count never comes -- leaves the overlay
            # up. Made here with an enter and nothing after it. No mouse event
            # reaches a page during a drag, so the next one takes it away.
            await page.ev("""(() => {
              const dt = new DataTransfer();
              dt.items.add(new File(['x'], 'x.fac'));
              document.getElementById('facModelText').dispatchEvent(
                new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
            })()""")
            stuck = await page.ev(overlay_shown)
            await page.send('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': tx + 10, 'y': ty + 10})
            await asyncio.sleep(0.2)
            check('an overlay left up by a drag that never said it left goes at the next mouse move',
                  [stuck, await page.ev(overlay_shown)], [True, False])

            # Open… goes through the same reading.
            await page.send('Page.setInterceptFileChooserDialog', {'enabled': True})
            await click(page, '[data-on-click="fac:loadFile"]')
            root = (await page.send('DOM.getDocument', {'depth': 0}))['result']['root']['nodeId']
            node = (await page.send('DOM.querySelector',
                                    {'nodeId': root, 'selector': '#facFileInput'}))['result']['nodeId']
            await page.send('DOM.setFileInputFiles', {'nodeId': node, 'files': [langmuir]})
            await page.send('Page.setInterceptFileChooserDialog', {'enabled': False})
            check('Open… still reads a file into the editor', await settle(
                page, editor_holds % json.dumps(langmuir_text), True), True)

            # Dropped while a run is going. The run carries on with the model
            # it started with; the new text is compiled once the worker is
            # free rather than queued behind the run, where Stop would throw
            # it away; and what is recorded about the run is the text it
            # solved, not the one that arrived meanwhile. A maximum step of
            # 0.005 years makes the 500-year case last a few seconds.
            async def run_and_drop():
                await click(page, '[data-on-click="fac:resetModel"]')
                await settle(page, "document.getElementById('facModelText').value === FACSIMILE_DEFAULT_MODEL", True)
                await set_control(page, '#facHmax', '0.005')
                await click(page, '#facRun')
                await settle(page, "/^Running NDF:/.test(document.getElementById('facStatus').textContent)",
                             True, tries=100, pause=0.05)
                await drop_in(page, tx, ty, files=[langmuir])
                return await page.ev("document.getElementById('facRun').disabled")

            check('a file dropped during a run lands while it is still going', await run_and_drop(), True)
            check('and is in the editor at once', await settle(
                page, editor_holds % json.dumps(langmuir_text), True, tries=20), True)
            await click(page, '#facStop')
            check('and is compiled when the run is stopped, not lost with it', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 26)",
                'Model compiled: 2 species,'), 'Model compiled: 2 species,')

            check('dropped during a run that is left to finish', await run_and_drop(), True)
            check('it is compiled when the run is over', await settle(
                page, "document.getElementById('facStatus').textContent.slice(0, 26)",
                'Model compiled: 2 species,', tries=240), 'Model compiled: 2 species,')
            check('which it was, rather than stopped', await page.ev(
                "/^NDF: [\\d,]+ steps/.test(document.getElementById('facStats').textContent)"), True)
            # The HDF5 file is caught on its way to the disk and searched for a
            # line of each model: it keeps the text a line per string.
            recorded = await page.ev("""(async () => {
              const saved = [];
              const make = URL.createObjectURL;
              const revoke = URL.revokeObjectURL;
              const follow = HTMLAnchorElement.prototype.click;
              URL.createObjectURL = (blob) => { saved.push(blob); return 'blob:captured'; };
              URL.revokeObjectURL = () => {};
              HTMLAnchorElement.prototype.click = () => {};
              try {
                document.querySelector('[data-on-click="fac:downloadHdf5"]').click();
              } finally {
                URL.createObjectURL = make;
                URL.revokeObjectURL = revoke;
                HTMLAnchorElement.prototype.click = follow;
              }
              if (!saved.length) return 'nothing written';
              const bytes = await saved[0].text();
              return ['Radiolysis and corrosion in the gas of an intact KBS-3 canister',
                      'A worked differential-algebraic model'].map((line) => bytes.includes(line)).join(',');
            })()""")
            check('and the HDF5 file of the run holds the text it solved, not the one dropped during it',
                  recorded, 'true,false')

            await set_control(page, '#facHmax', '0')
            await click(page, '[data-on-click="fac:resetModel"]')
            check('Reset puts the built-in model back after all that', await settle(
                page, "document.getElementById('facModelText').value === FACSIMILE_DEFAULT_MODEL", True), True)

            # --- the (i) beside each setting, heading and toolbar ----------------
            # They replace the hover tooltips the rows had. Every slot has to
            # have a topic and every Help link a heading to land on; the panel
            # opens between the header and the footer with its topic's title;
            # the same (i), the x and Escape close it; a topic that marks the
            # choice in force follows the control while it is open; and Read
            # more goes to the Help tab, at the heading it names. Escape is
            # sent through the browser's own input: it is the page's keydown
            # handler that closes the panel, not a dialog's close request, so
            # it is not the Escape that hangs headless Chrome over a <dialog>.
            await click(page, '[data-tab="charts"]')
            await settle(page, "document.querySelectorAll('#facSettings [data-setting]').length > 0", True)
            await page.ev("(() => { for (const id of ['sec-case', 'sec-solver', 'sec-run'])"
                          " document.getElementById(id).open = true; })()")
            folded = await page.ev("document.getElementById('facSolverAdvanced').hidden")
            if folded:
                await click(page, '#facSolverMore')
            await asyncio.sleep(0.3)
            errors_before = len([1 for kind, _ in page.logs if kind in ('error', 'exception')])
            with open(os.path.join(REPO, 'facsimile.html'), encoding='utf-8') as fh:
                static_slots = fh.read().count('class="kvot-info-slot"')
            audit = json.loads(await page.ev("JSON.stringify(KvotInfo.audit())"))
            check('every (i) has a topic', audit['noTopic'], [])
            check('and every Help link in them has a heading to go to', audit['brokenMore'], [])
            check('every slot has its button', audit['buttons'], audit['slots'])
            check(f'at least the {static_slots} of the markup', audit['buttons'] >= static_slots, True)
            check('and one on every case setting', await page.ev(
                "document.querySelectorAll('#facSettings .info-btn').length"
                " === document.querySelectorAll('#facSettings [data-setting]').length"), True)
            check('no setting is left with a hover tooltip', await page.ev(
                "[...document.querySelectorAll('#facSide [title]')].map(e => e.id || e.tagName).join(',')"), '')
            check('the (i)s of the panel are in one line down its right-hand edge', await page.ev(
                "new Set([...document.querySelectorAll('#facSide .info-btn')].filter(b => b.checkVisibility())"
                ".map(b => Math.round(b.getBoundingClientRect().right))).size"), 1)
            # Chrome reports every control inside a <summary> -- a button, a
            # link, a field, a label, anything with a tabindex -- as "An
            # interactive element was found within a <summary> element", and
            # the headings' (i)s were five of them. They are beside the
            # summary now, drawn on its line.
            check('nothing that is a control is inside a <summary>', await page.ev(
                "[...document.querySelectorAll('summary')].filter(s => s.querySelector("
                "'a[href], audio[controls], button, details, embed, iframe, img[usemap], input:not([type=hidden]),"
                " label, object[usemap], select, textarea, video[controls], [tabindex], [contenteditable]'))"
                ".map(s => s.closest('details').id).join(',')"), '')
            check('and each heading\'s (i) is on its heading\'s line', await page.ev(
                "[...document.querySelectorAll('details.fac-sec')].filter(d => {"
                " const t = d.querySelector('summary .fac-sec-title').getBoundingClientRect();"
                " const b = d.parentElement.querySelector(':scope > .kvot-info-slot .info-btn');"
                " if (!b) return true; const r = b.getBoundingClientRect();"
                " return Math.abs((r.top + r.bottom) / 2 - (t.top + t.bottom) / 2) > 0.5"
                " || r.left < t.right; }).map(d => d.id).join(',')"), '')

            panel_title = "(document.querySelector('.info-panel .info-panel-title') || {}).textContent"
            panel_open = "!!document.querySelector('.info-panel')"
            await click(page, '[data-info="set:rtol"]')
            check('an (i) opens the panel with its topic', await page.ev(panel_title), 'Relative tolerance')
            check('between the header and the footer', await page.ev(
                "(() => { const p = document.querySelector('.info-panel').getBoundingClientRect();"
                " const h = document.querySelector('header').getBoundingClientRect();"
                " const f = document.querySelector('footer').getBoundingClientRect();"
                " return Math.abs(p.top - h.bottom) < 1 && Math.abs(p.bottom - f.top) < 1; })()"), True)
            check('and says which (i) it belongs to', await page.ev(
                "document.querySelector('[data-info=\"set:rtol\"]').getAttribute('aria-expanded')"), 'true')
            await click(page, '[data-info="set:rtol"]')
            check('the same (i) closes it', await page.ev(panel_open), False)

            await click(page, '[data-info="sec:solver"]')
            check('a section heading has one', await page.ev(panel_title), 'Solver')
            check('which does not fold the section', await page.ev(
                "document.getElementById('sec-solver').open"), True)
            await click(page, '.info-panel-close')
            check('the x closes it', await page.ev(panel_open), False)

            await click(page, '[data-info="set:norm"]')
            opened_norm = await page.ev(panel_title)
            for kind in ('keyDown', 'keyUp'):
                await asyncio.wait_for(page.send('Input.dispatchKeyEvent', {
                    'type': kind, 'key': 'Escape', 'code': 'Escape', 'windowsVirtualKeyCode': 27}), 20)
            check('and so does Escape', [opened_norm, await settle(page, panel_open, False, tries=20)],
                  ['Error norm', False])
            check('which gives the focus back to the (i)', await page.ev(
                "document.activeElement && document.activeElement.dataset.info"), 'set:norm')

            # A topic that marks the choice in force is asked again while open.
            chosen = ("[...document.querySelectorAll('.info-panel .info-choices dt.is-current')]"
                      ".map(d => d.textContent).join(',')")
            await click(page, '[data-info="set:method"]')
            check('a choice topic marks the one in force', await page.ev(chosen), 'NDF')
            await set_control(page, '#facMethod', 'julia_fbdf')
            check('and follows the control while it is open', await page.ev(chosen), 'FBDF (Julia port)')
            await set_control(page, '#facMethod', 'ndf')
            await page.ev("KvotInfo.close()")

            # A case setting's topic is made from its line in the model text.
            await click(page, '[data-info="case:DOSERI"]')
            check('a case setting has one, named from its line', await page.ev(panel_title), 'Initial dose rate')
            check('with the line itself', await page.ev(
                "document.querySelector('.info-panel .info-facts dd').textContent"), 'DOSERI = 238.0')
            check('and what the scenarios set it to', await page.ev(
                "[...document.querySelectorAll('.info-panel li')].map(li => li.textContent)"
                ".some(t => t === '238 in 22 of the 39')"), True)
            await page.ev("KvotInfo.close()")

            await click(page, '[data-info="pane:charts"]')
            check('so has each tab’s toolbar', await page.ev(panel_title), 'Charts')
            await page.ev("KvotInfo.close()")

            await click(page, '[data-info="set:belowTolRun"]')
            await click(page, '.info-panel-more')
            await asyncio.sleep(0.3)
            check('Read more in Help goes to the Help tab and closes the panel', await page.ev(
                "!document.getElementById('pane-help').hidden && !document.querySelector('.info-panel')"), True)
            check('at the heading it names', await page.ev(
                "(() => { const h = document.getElementById('help-floor').getBoundingClientRect();"
                " const p = document.getElementById('pane-help').getBoundingClientRect();"
                " return Math.abs(h.top - p.top) < 2; })()"), True)
            check('and none of it raised an error', len([1 for kind, _ in page.logs
                                                         if kind in ('error', 'exception')]) - errors_before, 0)
            await click(page, '[data-tab="charts"]')
            if folded:
                await click(page, '#facSolverMore')

            # --- the full window ------------------------------------------------
            # The button at the right end of the tab bar takes the site's
            # header, menu and footer away and puts them back. In the full
            # window the kvot mark at the left of the bar goes to the home page
            # and the site's theme switch is beside the button. The choice is
            # kept, and the page's head applies it on the next visit before
            # anything is drawn. Pressed with the mouse, so a button that
            # something covers fails.
            full_state = """JSON.stringify((() => {
              const shown = (s) => { const e = document.querySelector(s);
                return !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0; };
              const c = document.querySelector('.content').getBoundingClientRect(), b = document.getElementById('facFull');
              return { on: document.documentElement.classList.contains('fac-full'),
                site: [shown('body > header'), shown('body > footer'), shown('body > .nav-toggle')],
                top: Math.round(c.top), fills: Math.round(c.height) === innerHeight,
                mine: [shown('.fac-homelink'), shown('.fac-tabbar .theme-toggle')],
                pressed: b.getAttribute('aria-pressed'), title: b.title,
                corners: [...b.querySelectorAll('path')].map((p) => getComputedStyle(p).display),
                pane: Math.round(document.getElementById('pane-charts').getBoundingClientRect().height),
                stored: localStorage.getItem('kvot.facsimile.full') }; })())"""
            theme_state = ("[document.documentElement.dataset.theme,"
                           " document.querySelector('.fac-tabbar .theme-toggle').textContent,"
                           " localStorage.getItem('kvot-theme')]")
            before = json.loads(await page.ev(full_state))
            check('the site’s header, menu and footer are round the page; the mark and the bar’s theme switch are not shown',
                  (before['on'], before['site'], before['top'], before['mine'], before['pressed'], before['corners']),
                  (False, [True, True, True], 43, [False, False], 'false', ['inline', 'none']))
            check('the full-window button ends the tab bar, outside the tablist, which holds the eight tabs',
                  await page.ev("""(() => { const bar = document.querySelector('.fac-tabbar'), end = document.querySelector('.fac-tabend');
                    return [document.getElementById('facFull') === [...bar.querySelectorAll('button')].pop(),
                      Math.abs(end.getBoundingClientRect().right - bar.getBoundingClientRect().right) <= 1,
                      [...document.querySelector('[role=tablist]').children].map((t) => t.dataset.tab).join(',')]; })()"""),
                  [True, True, 'charts,table,reactions,compare,model,jacobian,code,help'])
            await press(page, '#facFull')
            full = json.loads(await page.ev(full_state))
            check('the button: no site header, menu or footer, and the page has the whole window',
                  (full['on'], full['site'], full['top'], full['fills']), (True, [False, False, False], 0, True))
            check('... the charts pane taking the height the header and footer had', full['pane'] - before['pane'], 74)
            check('... the button saying it puts them back, its corners pointing in, the choice kept',
                  (full['pressed'], full['title'], full['corners'], full['stored']),
                  ('true', 'Show the site’s header and footer again', ['none', 'inline'], '1'))
            check('... the kvot mark at the left of the bar going to the home page, the theme switch beside the button',
                  (full['mine'], await page.ev("""(() => { const a = document.querySelector('.fac-homelink'), img = a.querySelector('img');
                    const first = document.querySelector('.fac-tabs button').getBoundingClientRect(), end = document.querySelector('.fac-tabend');
                    return [a.getAttribute('href'), img.complete && img.naturalWidth > 0, img.alt, a.getBoundingClientRect().right <= first.left,
                      end.firstElementChild.classList.contains('theme-toggle') && end.lastElementChild.id === 'facFull']; })()""")),
                  ([True, True], ['./index.html', True, 'kvot ab: the home page', True, True]))
            first = await page.ev(theme_state)
            await press(page, '.fac-tabbar .theme-toggle')
            mid = await page.ev(theme_state)
            await press(page, '.fac-tabbar .theme-toggle')
            last = await page.ev(theme_state)
            flip = {'light': 'dark', 'dark': 'light'}
            check('its theme switch changes the theme and keeps it, as the footer’s does, and back',
                  [mid[0] == flip.get(first[0]), mid[1] == ('☀️' if mid[0] == 'dark' else '🌙'), mid[2] == mid[0],
                   last[0] == first[0], last[2] == last[0]], [True] * 5)
            if first[2] is None:
                await page.ev("localStorage.removeItem('kvot-theme')")
            await press(page, '.fac-tabs [data-tab="table"]')
            check('the tabs work as before', await page.ev(
                "[!document.getElementById('pane-table').hidden,"
                " [...document.querySelectorAll('.fac-tabbar button.active')].map((b) => b.dataset.tab)]"), [True, ['table']])
            await press(page, '.fac-tabs [data-tab="charts"]')
            # With no header or footer to keep clear of, an (i)'s panel has the
            # whole height of the window.
            await click(page, '[data-info="set:rtol"]')
            check('an (i)’s panel has the whole height of the window', await page.ev(
                "(() => { const p = document.querySelector('.info-panel').getBoundingClientRect();"
                " return [Math.round(p.top), Math.round(p.bottom) === innerHeight]; })()"), [0, True])
            await click(page, '[data-info="set:rtol"]')

            # The next visit. A script given to the browser before the page
            # loads records the page at the moment the parser reaches
            # facsimile-ui.js: the parser lets the observer's callback run
            # before it runs a script, so the page's own script has not run yet
            # (the button is not marked pressed), and only the head's can have
            # put the page in the full window.
            early_probe = """new MutationObserver((records, observer) => {
              if (window.facEarly || !document.querySelector('script[src*="facsimile-ui.js"]')) return;
              const h = document.querySelector('body > header'), b = document.getElementById('facFull');
              window.facEarly = { full: document.documentElement.classList.contains('fac-full'),
                header: h ? getComputedStyle(h).display : null,
                top: Math.round(document.querySelector('.content').getBoundingClientRect().top),
                corners: [...b.querySelectorAll('path')].map((p) => getComputedStyle(p).display),
                pressed: b.getAttribute('aria-pressed') };
              observer.disconnect();
            }).observe(document, { childList: true, subtree: true });"""
            early = await page.send('Page.addScriptToEvaluateOnNewDocument', {'source': early_probe})
            await reload(page)
            await page.send('Page.removeScriptToEvaluateOnNewDocument', {'identifier': early['result']['identifier']})
            check('the next visit is in the full window before the page’s script runs: no header while it loads',
                  await page.ev('window.facEarly || null'),
                  {'full': True, 'header': 'none', 'top': 0, 'corners': ['none', 'inline'], 'pressed': 'false'})
            again = json.loads(await page.ev(full_state))
            check('... and once it has run, its button is pressed', (again['on'], again['pressed'], again['fills']),
                  (True, 'true', True))

            # A phone: the mark, the switch and the button stay at the ends of
            # the bar and the tabs scroll between them, the last one included.
            await page.send('Emulation.setDeviceMetricsOverride',
                            {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True})
            await asyncio.sleep(0.6)
            check('phone: the mark at the left of the bar, the switch and the button at its right, the tabs scrolling between',
                  await page.ev("""(() => { document.querySelector('.fac-tabbar').scrollIntoView();
                    const bar = document.querySelector('.fac-tabbar').getBoundingClientRect(), tabs = document.querySelector('.fac-tabs'),
                      t = tabs.getBoundingClientRect(), mark = document.querySelector('.fac-homelink').getBoundingClientRect(),
                      end = document.querySelector('.fac-tabend').getBoundingClientRect();
                    return [Math.round(bar.left), Math.round(bar.right) === innerWidth, mark.right <= t.left + 0.5,
                      end.left >= t.right - 0.5, Math.abs(end.right - bar.right) <= 1, tabs.scrollWidth > tabs.clientWidth,
                      document.documentElement.scrollWidth <= innerWidth + 1]; })()"""),
                  [0, True, True, True, True, True, True])
            await press(page, '.fac-tabs [data-tab="help"]')
            check('... where the last tab can be scrolled to and pressed', await page.ev(
                "(() => { const h = document.querySelector('.fac-tabs [data-tab=\"help\"]').getBoundingClientRect(),"
                " t = document.querySelector('.fac-tabs').getBoundingClientRect();"
                " return [!document.getElementById('pane-help').hidden, h.left >= t.left && h.right <= t.right]; })()"),
                [True, True])
            await press(page, '.fac-tabs [data-tab="charts"]')
            await press(page, '#facFull')
            back = json.loads(await page.ev(full_state))
            check('the button again: the site’s header, menu and footer back, and that is kept too',
                  (back['on'], back['site'], back['pressed'], back['stored']), (False, [True, True, True], 'false', '0'))
            await page.ev("localStorage.removeItem('kvot.facsimile.full')")
            await page.send('Emulation.setDeviceMetricsOverride',
                            {'width': 1600, 'height': 1000, 'deviceScaleFactor': 1, 'mobile': False})
            await asyncio.sleep(0.4)

            # --- colouring the model text ---------------------------------------
            # Last, and from a fresh load of the page, for two reasons: the
            # colouring is remembered between visits, so a check that changed
            # it would be read by everything after it and by the next run of
            # this file; and the default can only be seen when nothing is
            # stored, which means clearing the entry and navigating back.
            #
            # The coloured copy is a second element underneath the textarea, so
            # the two have to agree on every metric that decides where a
            # character lands. A mismatch is invisible in an empty file and
            # glaring in a full one, which is why it is measured here rather
            # than eyeballed.
            await page.send('Page.navigate', {'url': SITE})
            await asyncio.sleep(1.2)
            check('the stored colouring choice can be cleared', await page.ev(r"""(() => {
              const kept = JSON.parse(localStorage.getItem('kvot-facsimile-v1') || 'null');
              if (!kept) return 'nothing stored';
              delete kept.syntax;
              localStorage.setItem('kvot-facsimile-v1', JSON.stringify(kept));
              return 'syntax' in JSON.parse(localStorage.getItem('kvot-facsimile-v1')) ? 'still there' : 'cleared';
            })()"""), 'cleared')
            await page.send('Page.navigate', {'url': URL})
            await asyncio.sleep(2.5)
            await settle(page, "document.getElementById('facStatus').textContent !== 'Loading…'", True)
            await click(page, '[data-tab="model"]')
            await asyncio.sleep(0.5)

            check('a visit that has never said otherwise gets the colouring', await page.ev(
                "document.getElementById('facCodeBox').classList.contains('hl')"
                " && document.getElementById('facSyntax').checked"), True)
            check('and the coloured copy holds the same text as the box', await page.ev(
                "(() => { const ta = document.getElementById('facModelText');"
                " const pre = document.querySelector('#facHighlight code');"
                " return pre.textContent.replace(/\\n$/, '') === ta.value; })()"), True)
            check('with the sections, comments, numbers, functions and keywords marked up', await page.ev(
                "(() => { const q = (c) => document.querySelectorAll('#facHighlight .' + c).length;"
                " return [q('hl-sec') > 5, q('hl-com') > 20, q('hl-num') > 50, q('hl-fn') > 5, q('hl-key') > 5]"
                ".join(','); })()"), 'true,true,true,true,true')
            check('a keyword is only one where it means something', await page.ev(
                "[...document.querySelectorAll('#facHighlight .hl-key')]"
                ".every(e => ['kf', 'kb', 'keq', 'rf', 'rb', 'rate', 'up', 'down', 'both', 'stop',"
                " 'log', 'lin'].includes(e.textContent))"), True)
            check('and the two boxes are laid out identically', await page.ev(
                "(() => { const ta = document.getElementById('facModelText');"
                " const pre = document.getElementById('facHighlight');"
                " const a = getComputedStyle(ta), b = getComputedStyle(pre);"
                " return ['fontFamily', 'fontSize', 'lineHeight', 'letterSpacing', 'paddingLeft',"
                " 'paddingTop', 'borderLeftWidth', 'tabSize', 'whiteSpace'].every(k => a[k] === b[k]); })()"), True)
            # The copy's <code> and what it holds in the textarea's face too: left to the browser, <code> takes its own
            # monospace -- Menlo here, Consolas or whatever a reader has chosen elsewhere -- and the copy's letters drift
            # from where the caret and the selection are.
            check('and the copy is drawn in the textarea\'s face, its <code> and every span in it', await page.ev(
                "(() => { const f = (el) => getComputedStyle(el).fontFamily;"
                " const ta = document.getElementById('facModelText'), code = document.querySelector('#facHighlight code');"
                " return f(code) === f(ta) && [...code.querySelectorAll('span')].every((x) => f(x) === f(ta)); })()"), True)
            check('and the same size in the same place, to the pixel', await page.ev(
                "(() => { const ta = document.getElementById('facModelText').getBoundingClientRect();"
                " const pre = document.getElementById('facHighlight').getBoundingClientRect();"
                " return Math.abs(ta.width - pre.width) < 0.5 && Math.abs(ta.height - pre.height) < 0.5"
                " && Math.abs(ta.top - pre.top) < 0.5 && Math.abs(ta.left - pre.left) < 0.5; })()"), True)
            # Scrolling the box has to take the copy with it, or the colours
            # stop lining up with the characters they belong to.
            await page.ev("(() => { const ta = document.getElementById('facModelText');"
                          " ta.scrollTop = 900; ta.dispatchEvent(new Event('scroll')); })()")
            await asyncio.sleep(0.3)
            check('scrolling the box scrolls the copy with it', await page.ev(
                "(() => { const ta = document.getElementById('facModelText');"
                " const pre = document.getElementById('facHighlight');"
                " return ta.scrollTop > 0 && pre.scrollTop === ta.scrollTop; })()"), True)
            # Typing has to repaint at once: the textarea's own text is
            # transparent, so a copy left behind would show the reader nothing.
            await page.ev("(() => { const ta = document.getElementById('facModelText');"
                          " ta.value = ta.value + '# a new comment line\\n';"
                          " ta.dispatchEvent(new Event('input', { bubbles: true })); })()")
            check('typing repaints the copy at once', await page.ev(
                "document.querySelector('#facHighlight code').textContent.includes('a new comment line')"), True)
            check('and colours what was typed', await page.ev(
                "[...document.querySelectorAll('#facHighlight .hl-com')]"
                ".some(e => e.textContent.includes('a new comment line'))"), True)

            await page.ev("(() => { const c = document.getElementById('facSyntax');"
                          " c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()")
            check('turning it off hides the copy', await page.ev(
                "(() => { const box = document.getElementById('facCodeBox');"
                " const pre = document.getElementById('facHighlight');"
                " return !box.classList.contains('hl') && getComputedStyle(pre).display === 'none'; })()"), True)
            # Reported as the colour itself rather than as a yes or no: when
            # this goes wrong the value is the whole diagnosis. The colour
            # comes over a moment, by the transition the site's fields have.
            check('and gives the box its own text back', await settle(page,
                "(() => { const c = getComputedStyle(document.getElementById('facModelText')).color;"
                " return /^rgba?\\([^)]*,\\s*0\\)$/.test(c) ? 'transparent: ' + c : 'opaque'; })()", 'opaque', tries=80), 'opaque')
            check('the choice is written to storage at once', await page.ev(
                "JSON.parse(localStorage.getItem('kvot-facsimile-v1') || '{}').syntax"), False)

            await page.send('Page.navigate', {'url': URL})
            await asyncio.sleep(2.5)
            await settle(page, "document.getElementById('facStatus').textContent !== 'Loading…'", True)
            check('and survives a reload', await page.ev(
                "!document.getElementById('facSyntax').checked"
                " && !document.getElementById('facCodeBox').classList.contains('hl')"), True)
            # Left on, which is the default, so the next run of this file
            # starts where this one found the page.
            await page.ev("(() => { const c = document.getElementById('facSyntax');"
                          " c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); })()")
            await asyncio.sleep(0.3)
            check('and can be turned back on', await page.ev(
                "document.getElementById('facCodeBox').classList.contains('hl')"), True)

            errors = [f'{kind}: {text}' for kind, text in page.logs if kind in ('error', 'exception')]
            check('no console errors', errors, [])
        finally:
            await bws.send(json.dumps({'id': 99, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
