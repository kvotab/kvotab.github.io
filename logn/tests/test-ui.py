#!/usr/bin/env python3
"""logn.html in a real browser: the (i) panels, and the page still working.

The page loads without a script error and computes; every (i) slot has a topic
and every "Read more" a target (KvotInfo.audit()); the (i)s are where they
should be and as many as there should be; one opens its panel with its title,
between the site header and footer, and the ×, Escape and the same (i) close
it; a topic that marks the current choice follows the setting; "Read more"
opens the equations at the right heading; the hover tooltips are gone; and the
page does what it did before — a metric swap carries the distribution, a data
set is fitted, a second distribution brings the comparison. At the edges: the
chart follows its column when the window changes width; a chart setting that
does not pass is not drawn while others change; a percentile on the wrong side
of the median is no distribution, says why and marks its tab, and one beyond
the farthest a mean allows says how far that is, which typed is taken; a field
emptied is no distribution and no message; an
incomplete pair and a short data set each have one message; a percentile's
value is left as given; hiding a distribution shows in the comparison at once;
and the CSV is what it should be, its file let go only after a moment.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md), by default on ports 8813 and 9313 (LOGN_HTTP_PORT and
LOGN_CDP_PORT for others), then

    python3 logn/tests/test-ui.py

With LOGN_SHOTS=<folder> it also saves screenshots with a panel open, light
and dark, at 1500 × 950 and 420 × 900. Exit status is 0 when every check
passes.
"""
import asyncio
import base64
import json
import os
import sys
import urllib.request

import websockets

HTTP = int(os.environ.get('LOGN_HTTP_PORT', '8813'))
CDP = int(os.environ.get('LOGN_CDP_PORT', '9313'))

# Chrome's rule for a control inside a <summary> ("An interactive element was
# found within a <summary> element"): the summaries that break it, or ''.
NO_CONTROL_IN_SUMMARY = (
    "[...document.querySelectorAll('summary')].filter((s) => s.querySelector('a[href], audio[controls], button,"
    " details, embed, iframe, img[usemap], input:not([type=hidden]), label, object[usemap], select, textarea,"
    " video[controls], [tabindex], [contenteditable]')).map((s) => s.textContent.trim()).join(' | ')")
# The headings whose (i), in the slot before their <details>, is not centred
# on the summary's line and at its end, or ''; %s is the box holding the two.
HEADING_I_OFF = (
    "[...document.querySelectorAll('%s > details')].filter((d) => {"
    " const s = d.querySelector(':scope > summary');"
    " const b = d.previousElementSibling && d.previousElementSibling.querySelector('.info-btn');"
    " if (!s || !b || !s.getClientRects().length) return false;"
    " const cs = getComputedStyle(s), r = s.getBoundingClientRect(), q = b.getBoundingClientRect();"
    " const px = (v) => parseFloat(v) || 0;"
    " const top = r.top + px(cs.borderTopWidth) + px(cs.paddingTop);"
    " const bottom = r.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom);"
    " const right = r.right - px(cs.borderRightWidth) - px(cs.paddingRight);"
    " return Math.abs((q.top + q.bottom) / 2 - (top + bottom) / 2) > 0.5 || Math.abs(q.right - right) > 0.5;"
    "}).map((d) => d.querySelector('summary').textContent.trim()).join(' | ')")
URL = f'http://127.0.0.1:{HTTP}/logn.html'
SHOTS = os.environ.get('LOGN_SHOTS')

# One distribution on μ and σ draws these, as it did before there could be
# several (test-chrome-distributions.py in ../../resources/tests/site checks the same).
ORIGINAL_TRACES = ['Outer PDF', 'Shaded PDF', 'Outer PDF', 'P50', 'CDF (theoretical)']
# The (i)s on screen at load: the Distributions bar, the metric pills, the two
# panels, and the headings of Computed results, the chart, the settings and
# the equations. The Comparison's is there but hidden with its section, and
# the twelve settings are folded away with theirs.
AT_LOAD = ['set:dists', 'set:metrics', 'metric:mu', 'metric:sigma',
           'sec:results', 'sec:chart', 'sec:settings', 'sec:equations']
SETTINGS = ['set:digits', 'set:unit', 'set:logview', 'set:curves', 'set:raw', 'set:chartMin',
            'set:chartMax', 'set:band', 'set:shadeFrom', 'set:shadeTo', 'set:ref', 'set:refPct']
COLUMN = ['set:dists', 'set:metrics', 'metric:sigma', 'sec:results', 'sec:chart', 'sec:settings',
          'sec:equations']

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


class Page:
    def __init__(self, bws):
        self.bws = bws
        self.n = 0
        self.pending = {}
        self.sid = None
        self.errors = []
        self.theme_script = None

    async def call(self, method, params=None, session=None, timeout=60):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        return await asyncio.wait_for(fut, timeout)

    async def pump(self):
        async for raw in self.bws:
            r = json.loads(raw)
            if r.get('method') == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate',
                            {'expression': expr, 'returnByValue': True, 'awaitPromise': True},
                            session=self.sid)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return res.get('result', {}).get('value')

    async def load(self, width, height, theme):
        """A fresh page at this size, in this theme (set before the first paint)."""
        await self.call('Emulation.setDeviceMetricsOverride',
                        {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False},
                        session=self.sid)
        if self.theme_script:
            await self.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': self.theme_script},
                            session=self.sid)
        r = await self.call('Page.addScriptToEvaluateOnNewDocument',
                            {'source': f"try{{localStorage.setItem('kvot-theme', {json.dumps(theme)})}}catch(e){{}}"},
                            session=self.sid)
        self.theme_script = r['result']['identifier']
        await self.call('Page.navigate', {'url': URL}, session=self.sid)
        await settle(self, "!!(window.KvotInfo && document.getElementById('chart').data)", True)
        await asyncio.sleep(0.4)

    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png'}, session=self.sid)
        with open(os.path.join(SHOTS, name), 'wb') as f:
            f.write(base64.b64decode(r['result']['data']))


async def settle(page, expr, want, tries=40, pause=0.25):
    got = None
    for _ in range(tries):
        got = await page.ev(expr)
        if got == want:
            return got
        await asyncio.sleep(pause)
    return got


def js_click_info(key):
    return f"document.querySelector('[data-info=\"{key}\"]').click()"


def js_set(selector, value, event='input'):
    """Give a field a value as typing would, with the event the page listens for."""
    return ("(() => { const el = document.querySelector(%s); el.value = %s;"
            " el.dispatchEvent(new Event(%s, { bubbles: true })); })()"
            % (json.dumps(selector), json.dumps(value), json.dumps(event)))


def js_choose(*ids):
    """Take off the metrics chosen, choose these in this order, and say what the
    panels hold, first panel first."""
    return ("(() => { [...document.querySelectorAll('#tabs-header a.selected')].forEach((a) => a.click());"
            " for (const id of %s) document.querySelector('#tabs-header a[data-id=\"' + id + '\"]').click();"
            " return [...document.querySelectorAll('#metric-panels .metric-panel')].filter((p) => p.style.display !== 'none')"
            ".map((p) => p.querySelector('h4 .metric-info').dataset.infoKey.replace('metric:', '')); })()"
            % json.dumps(list(ids)))


# μ, σ and the mean of the selected distribution, '—' where there is none.
RESULT = "['res-mu', 'res-sigma', 'res-mean'].map((id) => document.getElementById(id).textContent).join(' ')"
# The message under the results, or '' while none is shown.
MESSAGE = ("(() => { const e = document.getElementById('result-error');"
           " return e.style.display === 'none' ? '' : e.textContent; })()")
# Whether the selected distribution's tab is marked as one no lognormal fits.
MARKED = "document.querySelector('#dist-tabs .dist-tab.selected').classList.contains('invalid')"
# The chart's width when it is that of its column, else -1.
CHART_FITS = ("(() => { const c = document.getElementById('chart');"
              " return c.layout.width === c.parentElement.clientWidth ? c.layout.width : -1; })()")
# The comparison's CSV as the button makes it. The link is caught before it
# downloads anything, and the file is read while the page still holds it.
CSV = r"""(async () => {
  const seen = { revoked: [] };
  const click = HTMLAnchorElement.prototype.click, revoke = URL.revokeObjectURL;
  HTMLAnchorElement.prototype.click = function () { seen.link = { href: this.href, name: this.download }; };
  URL.revokeObjectURL = (url) => { seen.revoked.push(url); revoke.call(URL, url); };
  try {
    document.querySelector('.cmp-csv').click();
    const atOnce = seen.revoked.length;
    const bytes = new Uint8Array(await (await fetch(seen.link.href)).arrayBuffer());
    await new Promise((resolve) => setTimeout(resolve, 1300));
    return { name: seen.link.name, atOnce,
             later: seen.revoked.length === 1 && seen.revoked[0] === seen.link.href,
             bom: bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF,
             rows: new TextDecoder().decode(bytes).split('\r\n') };
  } finally {
    HTMLAnchorElement.prototype.click = click;
    URL.revokeObjectURL = revoke;
  }
})()"""


PANEL = """(() => {
  const p = document.querySelector('.info-panel');
  if (!p) return null;
  const r = p.getBoundingClientRect();
  return { kicker: p.querySelector('.info-panel-kicker').textContent,
           title: p.querySelector('.info-panel-title').textContent,
           current: [...p.querySelectorAll('.info-choices dt.is-current')].map(d => d.textContent),
           top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right),
           headerBottom: Math.round(document.querySelector('header').getBoundingClientRect().bottom),
           footerTop: Math.round(document.querySelector('footer').getBoundingClientRect().top),
           width: document.documentElement.clientWidth };
})()"""

VISIBLE = "[...document.querySelectorAll('.kvot-info-slot .info-btn')].filter(b => b.checkVisibility()).map(b => b.dataset.info)"

# Where each (i) stands against its line: the right edge of the button, of
# the label line it is on, and of the field under that line.
GEOMETRY = """(() => {
  const right = el => el ? Math.round(el.getBoundingClientRect().right) : null;
  const out = { column: {}, settings: {} };
  for (const b of document.querySelectorAll('.kvot-info-slot .info-btn')) {
    if (!b.checkVisibility()) continue;
    const line = b.closest('.kvot-info-line');
    if (line) {
      const field = line.parentElement.querySelector('input:not([type=checkbox]), select');
      out.settings[b.dataset.info] = [right(b), right(line), right(field)];
    } else out.column[b.dataset.info] = right(b);
  }
  out.scrollX = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  return JSON.stringify(out);
})()"""


async def main():
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        page = Page(bws)
        asyncio.create_task(page.pump())
        tid = (await page.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        page.sid = (await page.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['result']['sessionId']
        await page.call('Runtime.enable', session=page.sid)
        await page.call('Page.enable', session=page.sid)
        await page.call('Network.enable', session=page.sid)
        await page.call('Network.clearBrowserCache', session=page.sid)
        await page.call('Network.setCacheDisabled', {'cacheDisabled': True}, session=page.sid)
        try:
            await page.load(1500, 950, 'light')

            # --- the page loads and computes --------------------------------
            check('no script errors on load', page.errors, [])
            check('μ = 0 and σ = 1 give a mean of 1.6487',
                  await page.ev("['res-mu','res-sigma','res-mean','res-median'].map(id => document.getElementById(id).textContent).join(' ')"),
                  '0 1 1.6487 1')
            check('the chart draws the traces it always drew',
                  await page.ev("document.getElementById('chart').data.map(t => t.name)"), ORIGINAL_TRACES)

            # --- every slot has a topic, every link a target ------------------
            audit = await page.ev("KvotInfo.audit()")
            check('32 topics', audit['topics'], 32)
            check('no slot without a topic', audit['noTopic'], [])
            check('no "Read more" without a target in the page', audit['brokenMore'], [])
            check('every slot with a topic has its (i)', audit['buttons'], audit['slots'])
            # A section heading's (i) is in the slot before its <details>, not in the
            # summary: Chrome reports every control inside a <summary>.
            check('no (i) slot is inside a <summary>', audit.get('inSummary'), [])
            check('nor any other control inside a <summary>', await page.ev(NO_CONTROL_IN_SUMMARY), '')
            check('each heading\'s (i) is centred on its line, at its end', await page.ev(HEADING_I_OFF % '.kvot-info-sec'), '')
            check('the (i)s on screen at load', await page.ev(VISIBLE), AT_LOAD)
            await page.ev("document.getElementById('settings-details').open = true")
            await asyncio.sleep(0.3)
            check('opening the settings shows one (i) per setting',
                  [k for k in await page.ev(VISIBLE) if k.startswith('set:') and k not in ('set:dists', 'set:metrics')],
                  SETTINGS)
            check('every (i) is named after its topic',
                  await page.ev("[...document.querySelectorAll('.kvot-info-slot .info-btn')].every(b => /^About \\S/.test(b.getAttribute('aria-label')))"),
                  True)

            # --- the tooltips are gone -----------------------------------------
            # (Not the full window's buttons at the bar's end, kvot-fullwin.js:
            # their title names an icon, as the footer's own switch has one.)
            check('the only titles left are on the dot of a distribution tab, which has no text',
                  await page.ev("[...document.querySelectorAll('#logn [title]')].filter(e => !e.closest('.kvot-fullwin, .kvot-fullwin-home')).map(e => e.className)"),
                  ['dist-swatch'])
            check('a metric field keeps its name without the tooltip',
                  await page.ev("document.querySelector('#metric1-content [data-field=\"mu\"]').getAttribute('aria-label')"),
                  'Mean of the natural logarithm')
            check('a setting is named by its label',
                  await page.ev("document.getElementById('chartMinPct').labels[0].textContent"), 'Chart minimum percentile')

            # --- where the (i)s stand ------------------------------------------
            geo = json.loads(await page.ev(GEOMETRY))
            rights = {geo['column'][k] for k in COLUMN}
            check('the (i)s of the bars, the right-hand panel and the headings line up', len(rights), 1)
            check('each setting’s (i) ends its label line, over the end of the field',
                  [k for k, (b, line, field) in geo['settings'].items()
                   if abs(b - line) > 1 or (field is not None and abs(line - field) > 1)], [])
            check('no horizontal scroll at 1500 px', geo['scrollX'], 0)
            tops = await page.ev("[" + ",".join(f"Math.round(document.querySelector('[data-info=\"{k}\"]').getBoundingClientRect().top)" for k in SETTINGS) + "]")
            check('the settings’ (i)s stand level, row by row',
                  [max(tops[:6]) - min(tops[:6]) <= 1, max(tops[6:]) - min(tops[6:]) <= 1], [True, True])

            # --- open, and close three ways ------------------------------------
            await page.ev(js_click_info('set:digits'))
            await asyncio.sleep(0.3)
            p = await page.ev(PANEL)
            check('an (i) opens its panel', p and p['title'], 'Significant digits')
            check('with the section as its kicker', p and p['kicker'], 'Display and chart settings')
            check('between the header and the footer',
                  p and [p['top'] == p['headerBottom'], p['bottom'] == p['footerTop'], p['right'] == p['width']],
                  [True, True, True])
            check('the (i) shows that it is open',
                  await page.ev("(() => { const b = document.querySelector('[data-info=\"set:digits\"]'); return b.classList.contains('is-open') + ':' + b.getAttribute('aria-expanded'); })()"),
                  'true:true')
            check('the current choice is marked', p and p['current'], ['5'])
            await page.ev("(() => { const s = document.getElementById('precisionSelect'); s.value = '7'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
            await asyncio.sleep(0.3)
            check('and follows the setting while the panel is open', (await page.ev(PANEL))['current'], ['7'])
            check('which the results follow too', await page.ev("document.getElementById('res-mean').textContent"), '1.648721')
            await page.ev("document.querySelector('.info-panel-close').click()")
            await asyncio.sleep(0.2)
            check('the × closes it', await page.ev("!document.querySelector('.info-panel')"), True)
            check('and gives the focus back to the (i)',
                  await page.ev("document.activeElement && document.activeElement.dataset.info"), 'set:digits')
            check('which no longer shows it open',
                  await page.ev("document.querySelector('[data-info=\"set:digits\"]').getAttribute('aria-expanded')"), 'false')

            await page.ev(js_click_info('metric:mu'))
            await asyncio.sleep(0.3)
            check('the panel heading’s (i) opens the topic of its metric', (await page.ev(PANEL))['title'], 'μ, the log-mean')
            try:
                for kind in ('keyDown', 'keyUp'):
                    await page.call('Input.dispatchKeyEvent', {'type': kind, 'key': 'Escape', 'code': 'Escape',
                                                               'windowsVirtualKeyCode': 27}, session=page.sid, timeout=10)
                await asyncio.sleep(0.2)
                check('Escape closes it', await page.ev("!document.querySelector('.info-panel')"), True)
            except asyncio.TimeoutError:
                print('skip  Escape: the browser stopped answering (headless Chrome 153 can hang on CDP keys)')
                await page.ev("KvotInfo.close()")

            await page.ev(js_click_info('sec:chart'))
            await asyncio.sleep(0.2)
            await page.ev(js_click_info('sec:chart'))
            await asyncio.sleep(0.2)
            check('the same (i) closes it', await page.ev("!document.querySelector('.info-panel')"), True)

            # --- "Read more" --------------------------------------------------
            await page.ev(js_click_info('metric:sigma'))
            await asyncio.sleep(0.3)
            check('a metric topic ends with a link to its equations',
                  await page.ev("document.querySelector('.info-panel-more').textContent"),
                  'Read more: Equations & formulas →')
            await page.ev("document.querySelector('.info-panel-more').click()")
            await asyncio.sleep(0.6)
            where = await page.ev("(() => ({ open: document.getElementById('equations-details').open,"
                                  " panel: !!document.querySelector('.info-panel'),"
                                  " top: Math.round(document.getElementById('eq-spread').getBoundingClientRect().top),"
                                  " header: Math.round(document.querySelector('header').getBoundingClientRect().bottom),"
                                  " footer: Math.round(document.querySelector('footer').getBoundingClientRect().top) }))()")
            check('which opens the equations', where['open'], True)
            check('closes the panel', where['panel'], False)
            # Near the end of the page it cannot reach the top; in view is what counts.
            check('and brings the Spread heading into view, clear of the header',
                  where['header'] < where['top'] < where['footer'] - 40, True)

            # --- topics that read the page -----------------------------------
            await page.ev("window.scrollTo(0, 0)")
            await page.ev(js_click_info('set:metrics'))
            await asyncio.sleep(0.3)
            check('with μ and σ chosen, the metrics topic says two are chosen',
                  await page.ev("[...document.querySelectorAll('.info-panel li')].at(-1).textContent"),
                  'Two metrics are chosen: deselect one to choose another.')
            await page.ev("document.querySelector('#tabs-header a[data-id=\"sigma\"]').click()")
            await asyncio.sleep(0.4)
            check('and with μ alone, which metrics are not available and why',
                  (await page.ev("[...document.querySelectorAll('.info-panel li')].map(li => li.textContent)"))[-3:],
                  ['gm: gm = e^μ, the same number as μ', 'min/max: min/max fixes the distribution on its own',
                   'data: a data set is fitted to a distribution of its own'])
            await page.ev("KvotInfo.close()")

            # --- a greyed-out metric says why when clicked ----------------------
            await page.ev("document.querySelector('#tabs-header a[data-id=\"GM\"]').click()")
            await asyncio.sleep(0.2)
            check('clicking a greyed-out metric says why',
                  await page.ev("document.getElementById('metric-info').textContent"), '"gm" cannot be combined with "μ".')
            check('and changes nothing',
                  await page.ev("[...document.querySelectorAll('#tabs-header a.selected')].map(a => a.dataset.id)"), ['mu'])

            # --- the page as it was: a swap carries the distribution -----------
            await page.ev("document.querySelector('#tabs-header a[data-id=\"GSD\"]').click()")
            await asyncio.sleep(0.4)
            check('choosing gsd after σ = 1 offers e^σ',
                  await page.ev("document.querySelector('#metric2-content [data-field=\"GSD\"]').value"), str(2.718281828459045))
            check('and the result has not moved', await page.ev("document.getElementById('res-mean').textContent"), '1.648721')
            check('the panel heading’s (i) follows the metric',
                  await page.ev("(() => { const b = document.querySelector('#metric2-panel h4 .info-btn'); return b.dataset.info + ' | ' + b.getAttribute('aria-label'); })()"),
                  'metric:GSD | About Geometric standard deviation (gsd)')

            # --- data, and its fit method --------------------------------------
            await page.ev("['mu', 'GSD', 'data'].forEach(id => document.querySelector('#tabs-header a[data-id=\"' + id + '\"]').click())")
            await asyncio.sleep(0.4)
            await page.ev("(() => { const t = document.querySelector('#metric1-content [data-field=\"data\"]'); t.value = '2 3 4 6 9 13 20 31 48'; t.dispatchEvent(new Event('input', { bubbles: true })); })()")
            await asyncio.sleep(0.4)
            check('a data set is fitted as before',
                  await page.ev("document.getElementById('res-mu').textContent + ' ' + document.getElementById('res-sigma').textContent"),
                  '2.225879 1.021352')
            check('the data panel has its (i) and the fit method its own',
                  [k for k in await page.ev(VISIBLE) if k in ('metric:data', 'set:fitMethod')], ['metric:data', 'set:fitMethod'])
            await page.ev("document.querySelector('#metric1-content [data-info=\"set:fitMethod\"]').click()")
            await asyncio.sleep(0.3)
            p = await page.ev(PANEL)
            check('the fit method’s (i) works in a cloned panel', p and p['title'], 'Fit method')
            check('and marks MLE', p and p['current'], ['Maximum likelihood (MLE)'])
            await page.ev("(() => { const s = document.querySelector('#metric1-content [data-field=\"data_method\"]'); s.value = 'MOM'; s.dispatchEvent(new Event('input', { bubbles: true })); })()")
            await asyncio.sleep(0.4)
            check('then MOM, once chosen', (await page.ev(PANEL))['current'], ['Method of moments (MOM)'])
            check('and the mean of the fit is that of the data (136/9)',
                  await page.ev("document.getElementById('res-mean').textContent"), '15.11111')
            await page.ev("KvotInfo.close()")

            # --- a second distribution: the comparison and its (i) -------------
            await page.ev("document.getElementById('dist-add').click()")
            await asyncio.sleep(0.5)
            check('a second distribution brings the comparison with its (i)',
                  'sec:compare' in await page.ev(VISIBLE), True)
            # The results heading now shows which distribution it is of, a chip
            # that makes its line taller; the (i)s follow their lines.
            check('with the chip on the results heading, every heading\'s (i) still centred on its line',
                  [await page.ev("!document.getElementById('computed-for').hidden"),
                   await page.ev(HEADING_I_OFF % '.kvot-info-sec')], [True, ''])
            await page.ev(js_click_info('set:dists'))
            await asyncio.sleep(0.3)
            check('the Distributions topic counts them',
                  await page.ev("document.querySelector('.info-facts dd').textContent"), '2 of 8')
            await page.ev("document.querySelector('#dist-tabs .dist-swatch').click()")
            await asyncio.sleep(0.4)
            check('and follows a distribution hidden in the chart',
                  await page.ev("[...document.querySelectorAll('.info-facts dd')][2].textContent"), 'A')
            await page.ev("KvotInfo.close()")
            check('no script errors during the session', page.errors, [])

            # --- the look, light and dark, wide and narrow -------------------
            for width, height, theme, key in ((1500, 950, 'light', 'set:metrics'), (1500, 950, 'dark', 'metric:mu'),
                                              (420, 900, 'light', 'sec:results'), (420, 900, 'dark', 'set:curves')):
                await page.load(width, height, theme)
                check(f'{width} px, {theme}: the theme is applied',
                      await page.ev("document.documentElement.getAttribute('data-theme')"), theme)
                await page.ev("document.getElementById('settings-details').open = true")
                await asyncio.sleep(0.3)
                geo = json.loads(await page.ev(GEOMETRY))
                check(f'{width} px, {theme}: the (i)s of the bars, panels and headings line up',
                      len({geo['column'][k] for k in COLUMN + ['sec:settings']}), 1)
                check(f'{width} px, {theme}: no horizontal scroll', geo['scrollX'], 0)
                check(f'{width} px, {theme}: each heading\'s (i) centred on its line, at its end',
                      await page.ev(HEADING_I_OFF % '.kvot-info-sec'), '')
                if key.startswith('set:') and key not in ('set:metrics',):
                    await page.ev(f"document.querySelector('[data-info=\"{key}\"]').scrollIntoView({{ block: 'center' }})")
                await page.ev(js_click_info(key))
                await asyncio.sleep(0.4)
                p = await page.ev(PANEL)
                check(f'{width} px, {theme}: the panel fits between the header and the footer',
                      p and [p['top'] == p['headerBottom'], p['bottom'] == p['footerTop'], p['right'] == p['width']],
                      [True, True, True])
                await page.shot(f'{theme}-{width}.png')
            check('no script errors in the four layouts', page.errors, [])

            # --- the chart, the settings and the fields at their edges -------
            # Each group on a fresh page, so that what one leaves behind (the
            # values a percentile keeps, say) cannot decide the next.
            await page.load(1500, 950, 'light')
            wide = await page.ev(CHART_FITS)
            await page.call('Emulation.setDeviceMetricsOverride',
                            {'width': 800, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
            narrow = await settle(page, f"(() => {{ const w = {CHART_FITS}; return w > 0 && w < {wide}; }})()", True)
            check('the chart is drawn again at its column’s width when the window narrows', [wide > 0, narrow], [True, True])
            await page.call('Emulation.setDeviceMetricsOverride',
                            {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
            check('and when it widens again', await settle(page, CHART_FITS, wide), wide)

            first_x = "document.getElementById('chart').data[0].x[0]"
            warning = "document.getElementById('chartSettingsWarning').textContent"
            drawn_from = await page.ev(first_x)
            await page.ev(js_set('#chartMinPct', '0'))
            check('a chart minimum of 0 is refused, with the reason', await page.ev(warning),
                  'Chart percentiles must satisfy 0 < minimum < maximum < 100.')
            await page.ev(js_set('#unitInput', 'mg/L'))
            await asyncio.sleep(0.2)
            check('a setting changed meanwhile is drawn, and the refused one still is not',
                  [await page.ev("document.getElementById('chart').layout.xaxis.title.text"),
                   await page.ev(first_x) == drawn_from], ['log₁₀(mg/L)', True])
            await page.ev(js_set('#metric1-content [data-field="mu"]', '0.5'))
            await asyncio.sleep(0.2)
            # From P0 the log₁₀ view would start at −∞, which comes back as None.
            moved = await page.ev(first_x)
            check('and a distribution changed meanwhile is drawn from P0.1 still',
                  [isinstance(moved, float) and moved > drawn_from, await page.ev(warning) != ''], [True, True])
            await page.ev(js_set('#chartMinPct', '1'))
            await asyncio.sleep(0.2)
            check('a minimum that passes is drawn at once',
                  [await page.ev(warning), isinstance(moved, float) and await page.ev(first_x) > moved], ['', True])

            await page.load(1500, 950, 'light')
            chosen = await page.ev(js_choose('mu', 'percentile'))
            await page.ev(js_set('#metric2-content [data-field="p"]', '95'))
            await page.ev(js_set('#metric2-content [data-field="x"]', '0.5'))
            check('μ = 0 and a P95 of 0.5, below the median, is no distribution, says why and marks its tab',
                  [chosen, await page.ev(RESULT), await page.ev(MESSAGE), await page.ev(MARKED)],
                  [['mu', 'percentile'], '— — —', 'P95 cannot be below the median, eμ = 1', True])
            await page.ev(js_set('#metric2-content [data-field="x"]', '2'))
            check('a P95 of 2 is one', ['—' in await page.ev(RESULT), await page.ev(MESSAGE), await page.ev(MARKED)],
                  [False, '', False])
            await page.ev(js_set('#metric2-content [data-field="x"]', ''))
            check('μ, then a percentile with its value emptied: no distribution and no message',
                  [await page.ev(RESULT), await page.ev(MESSAGE)], ['— — —', ''])
            chosen = await page.ev(js_choose('percentile', 'mu'))
            await page.ev(js_set('#metric1-content [data-field="x"]', ''))
            check('the same with the percentile first',
                  [chosen, await page.ev(RESULT), await page.ev(MESSAGE)], [['percentile', 'mu'], '— — —', ''])
            chosen = await page.ev(js_choose('mean', 'percentile'))
            await page.ev(js_set('#metric1-content [data-field="mean"]', '1'))
            await page.ev(js_set('#metric2-content [data-field="p"]', '95'))
            await page.ev(js_set('#metric2-content [data-field="x"]', '4'))
            check('a mean of 1 and a P95 of 4, beyond mean · e^(z²/2) = 3.868132, says how far a P95 can go',
                  [chosen, await page.ev(RESULT), await page.ev(MESSAGE)],
                  [['mean', 'percentile'], '— — —', 'P95 cannot be above 3.8681 when the mean is 1'])
            await page.ev(js_set('#metric2-content [data-field="x"]', '3.8681'))
            check('and that limit, typed, is a distribution', ['—' in await page.ev(RESULT), await page.ev(MESSAGE)], [False, ''])

            await page.load(1500, 950, 'light')
            await page.ev(js_choose('percentile'))
            check('one percentile is a pair of points, the second at the other end',
                  await page.ev("[...document.querySelectorAll('#metric-panels [data-field]')].map((el) => el.value).join(' ')"),
                  '5 1 95 10')
            await page.ev(js_set('#metric2-content [data-field="x"]', ''))
            second = await page.ev(MESSAGE)
            await page.ev(js_set('#metric2-content [data-field="x"]', '10'))
            await page.ev(js_set('#metric1-content [data-field="p"]', ''))
            check('a pair with either point incomplete says so, in the same words',
                  [await page.ev(MESSAGE), second], ['Please provide two complete percentile/value pairs.'] * 2)
            await page.ev(js_choose('data'))
            none = await page.ev(MESSAGE)
            await page.ev(js_set('#metric1-content [data-field="data"]', '5'))
            check('a data set of no value or one asks for two, in the same words',
                  [none, await page.ev(MESSAGE)], ['Please provide at least two positive values.'] * 2)

            await page.load(1500, 950, 'light')
            await page.ev(js_choose('mean', 'percentile'))
            await page.ev(js_set('#precisionSelect', '7', 'change'))
            check('a percentile beside the mean keeps the value it was given, through a second run',
                  await page.ev("document.querySelector('#metric2-content [data-field=\"x\"]').value"), '1')

            await page.load(1500, 950, 'light')
            await page.ev("document.getElementById('dist-add').click()")
            await page.ev("document.querySelector('#dist-tabs .dist-swatch').click()")
            check('hiding a distribution says so in the comparison at once',
                  await page.ev("[...document.querySelectorAll('#compare-table tr.cmp-state td')].map((td) => td.textContent)"),
                  ['', 'hidden in chart', ''])
            csv = await page.ev(CSV)
            check('the comparison downloads as CSV: a byte-order mark, then its rows',
                  isinstance(csv, dict) and [csv['name'], csv['bom'], csv['rows'][:3], len(csv['rows'])],
                  ['lognormal-comparison.csv', True, ['"Statistic","A","B"', '"μ","0","0"', '"σ","1","1"'], 15])
            check('and the file is let go a moment after, not while the browser may still be reading it',
                  isinstance(csv, dict) and [csv['atOnce'], csv['later']], [0, True])
            check('no script errors at the edges', page.errors, [])
        finally:
            await page.call('Target.closeTarget', {'targetId': tid})

    print(f'\n{checks} checks, {len(failures)} failed')
    if failures:
        print('\n'.join(f'  - {f}' for f in failures))
        sys.exit(1)


asyncio.run(main())
