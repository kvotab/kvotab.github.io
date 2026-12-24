"""End-to-end checks of skb_qa_summary.html: what can be done with what was read.

All of it on the page's own example, which is invented and has something of
everything the page looks for. Checked, with presses of the mouse and keys:

- the numbers of the overview, against those worked out by hand from the
  example's data;
- a number opens the parameters it counts: every number of the overview, of
  the filters' lists and of the files, under a dozen filters;
- the panel of a parameter: opened by a press or a key, walked through with
  its arrows and with those of the keyboard, shut again, and the line that was
  pressed where it was; the chart of a time series;
- the search, in the IDs and in all texts, and a column of IDs pasted into it;
- the filters' lists by the mouse: ticked, searched, shut by their own button;
- the browser's Back and Forward, and a link to a view;
- the columns of the parameters, kept over a reload, and their order;
- a list longer than what is drawn of it: where it stands after a filter, a
  sort, a look at another view and a step back, and the open parameter's line
  in sight wherever it was opened;
- the comparisons: with an earlier state, of two workbooks, two input sets and
  two cases;
- every export, read back: numbers as numbers, a sheet for each reviewer;
- on paper: what is shown, with its filters in words;
- no sideways scroll, and every list and menu inside the window, from a phone
  held sideways to a wide screen, with and without the panel;
- a name for every button and field, for whoever hears the page.

The page is driven in headless Chrome over CDP (qcpage.py). Run from the
repository root, with a server and a Chrome of your own:

    python3 resources/tests/serve.py 8765 &
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio \\
        --remote-debugging-port=9222 --user-data-dir=/tmp/qc-chrome about:blank &
    python3 skb_qa_summary/tests/test-ui-work.py

Needs openpyxl and websockets. Exit status is 0 when every check passes.
"""
import sys
sys.dont_write_bytecode = True

import base64
import csv
import io
import json
import os
import re

from openpyxl import load_workbook

from qcpage import QC_HEAD, URL, WIDE, book, run

NEAR, DRY, BIO, REGISTER = (f'Example/excel/{p}' for p in ('base_case/nearfield.xlsx', 'dry/nearfield_dry.xlsx', 'base_case/biosphere.xlsx', 'deliveries.xlsx'))
SHOWN = "[activeTab, filterState().params.length, [...$('active-filters').querySelectorAll('.qc-chip-text')].map(c => c.innerText)]"
IDS = "[...document.querySelectorAll('#params-body .id-btn')].map(b => b.textContent)"
TEXT = "(sel => document.querySelector(sel).innerText.replace(/\\s+/g, ' ').trim())"

# Every number that can be pressed under a view, each pressed from that view: how many there were, and those that opened something else.
PRESS_ALL = r"""
(view => {
  const wrong = []; let pressed = 0;
  restoring = true; /* so many steps are none of the browser's history: Chrome would stop taking any */
  const number = (b) => Number((b.querySelector('.lg-n, .look-n, .tile-value') || b).textContent.replace(/,/g, ''));
  const all = (from, selector, opens) => {
    showView(from);
    const n = document.querySelectorAll(selector).length;
    for (let k = 0; k < n; k++) {
      showView(from);
      const b = document.querySelectorAll(selector)[k], said = number(b), name = b.getAttribute('aria-label') || b.textContent.trim();
      if (b.disabled) { if (said) wrong.push([from, name, 'cannot be pressed']); continue; }
      b.click(); pressed++;
      const got = opens();
      if (got !== said) wrong.push([from, selector, name, said, got]);
    }
  };
  const params = () => (activeTab === 'params' && document.querySelectorAll('#params-body tr').length === filterState().params.length ? filterState().params.length : `${activeTab}: ${filterState().params.length}`);
  const over = { tab: 'overview', ...view };
  showView(over);
  for (const by of [...$('matrix-by').options].map((o) => o.value)) all({ ...over, by }, '#matrix .cell', params);
  all(over, '#status-legend button', params);
  all(over, '#looks .look', params);
  all(over, '.tile[data-go=params]', params);
  all(over, '#tile-flagged', params);
  all(over, '.tile[data-go="files:books"]', () => document.querySelectorAll('#books-body tr[data-book]').length);
  all(over, '#tile-sets', () => document.querySelectorAll('#sets-body tr[data-set]').length);
  /* The numbers of the filters' lists: what each value would keep, with the other lists as they are. */
  for (const f of FACETS.filter((x) => facetShown(x.key))) {
    showView(over);
    for (const [value, said] of facetCounts(f.key)) {
      showView(over); setFilter(f.key, [value]); pressed++;
      if (filterState().params.length !== said) wrong.push([over, f.key, value, said, filterState().params.length]);
    }
  }
  /* The files: the parameters of each, and the button that shows them. */
  for (const [part, line, open, list] of [['books', 'book', 'open-book', 'list-book'], ['sets', 'set', 'open-set', 'list-set']]) {
    const from = { ...view, tab: 'files', part };
    showView(from);
    for (const key of [...document.querySelectorAll(`#${part}-body tr[data-${line}]`)].map((tr) => tr.dataset[line])) {
      showView(from);
      const tr = document.querySelector(`#${part}-body tr[data-${line}="${CSS.escape(key)}"]`), said = Number(tr.querySelectorAll('td.num')[part === 'books' ? 0 : 1].textContent);
      if (!document.querySelector(`#${part}-body tr[data-${line}="${CSS.escape(key)}"] + tr.detail`)) tr.querySelector(`[data-${open}]`).click();
      const b = document.querySelector(`#${part}-body tr[data-${line}="${CSS.escape(key)}"] + tr.detail [data-${list}]`);
      if (!b) { if (said) wrong.push([from, key, 'no button']); continue; }
      b.click(); pressed++;
      if (filterState().params.length !== said) wrong.push([from, key, said, filterState().params.length]);
    }
  }
  showView({ tab: 'overview' });
  restoring = false;
  return [pressed, wrong];
})
"""


# The open list: how many lines are drawn, how far it is scrolled, the marked line, and whether that is in sight.
PLACE = """
(() => {
  const box = document.querySelector('.qc-view:not([hidden]) .table-wrap'), line = box.querySelector('tr.is-open');
  const top = box.getBoundingClientRect().top + box.clientTop, r = line?.getBoundingClientRect();
  return { drawn: box.querySelectorAll('tbody tr').length, top: Math.round(box.scrollTop), open: line?.querySelector('.id-btn').textContent ?? null,
           seen: !!r && r.top >= top + box.querySelector('thead').offsetHeight - 1 && r.bottom <= top + box.clientHeight + 1 };
})()
"""


async def long_lists(page, base, check):
    """1,200 parameters, of which a list draws 500 at first. One of them, k.0700, has two things to look at; another is on two rows; every tenth has a long name."""
    ev, click, key = page.ev, page.click, page.key
    path = os.path.join(base, 'many.xlsx')
    book(path, {'Data': [QC_HEAD] + [[f'k.{i:04}' + ('.with.a.name.of.two.lines.beside.the.panel' if i % 10 == 7 else ''), i, '' if i == 700 else 'Alm' if i % 2 else 'Berg', '', 'OK PSAR' if i == 700 else 'Preliminary' if i % 3 else 'OK-PSAR'] for i in range(1200)] + [['k.0010', 10, 'Berg', '', 'Preliminary']]})
    await page.open()
    await page.drop([path])
    await click('#tab-btn-params')

    async def scroll(to=9000):
        await ev(f"document.querySelector('.qc-view:not([hidden]) .table-wrap').scrollTop = {to}")

    foot = "[$('params-shown').textContent, $('params-more').hidden, $('params-all').hidden, document.querySelectorAll('#params-body tr').length]"
    says = [await ev(foot)]
    await click('#params-more')
    says.append(await ev(foot))
    await ev('rerender()')
    await click('#params-all')
    says.append(await ev(foot))
    check(says == [['The first 500 of 1,200 parameters: narrow the filters, or show more.', False, False, 500],
                   ['The first 1,000 of 1,200 parameters: narrow the filters, or show more.', False, False, 1000], ['1,200 parameters', True, True, 1200]],
          'a long list is drawn a part at a time', says)
    twice = await ev("[...document.querySelector('#params-body tr:nth-child(11)').cells].slice(0, 2).map(td => td.innerText.replace(/\\s+/g, ' '))")
    check(twice == ['k.0010', '10 2 rows'], 'a parameter with one value on several rows has that value', twice)
    over = [await ev(f"(showTab('{tab}'), openCard = {card}, render(), document.documentElement.scrollHeight - innerHeight)") for tab in ('params', 'rows', 'files') for card in ('null', 'model.params[3].key')]
    await ev("(openCard = null, showTab('params'), 1)")
    check(over == [0] * 6, 'the list ends where the window does, and the page itself does not scroll', over)

    # What is listed changes, or its order: from the top. Another view looked at, and nothing changed: where it was.
    tops = {}
    await scroll()
    await click('#tab-btn-overview')
    await click('#tab-btn-params')
    tops['another view'] = (await ev(PLACE))['top']
    await click('#tab-btn-overview')
    await ev('history.back()')
    await page.until("activeTab === 'params'")
    tops['a step back from another view'] = (await ev(PLACE))['top']
    await click('#params-head [data-sort="params:value"]')
    tops['a sort'] = (await ev(PLACE))['top']
    await scroll()
    await click('[data-facet=reviewer]')
    await click('#facet-pop input[value=Alm]')
    await key('Escape')
    tops['a filter'] = (await ev(PLACE))['top']
    await scroll()
    await ev('history.back()')
    await page.until('!filters.reviewer.size')
    tops['a step back to another filter'] = (await ev(PLACE))['top']
    await ev("setFilter('reviewer', ['Alm'])")
    await scroll()
    await click('#tab-btn-overview')
    await click('#clear-filters')
    await click('#tab-btn-params')
    tops['a filter gone, in another view'] = (await ev(PLACE))['top']
    await ev("(sortPressed('params', 'value'), sortPressed('params', 'value'), 1)")
    check(tops == {'another view': 9000, 'a step back from another view': 9000, 'a sort': 0, 'a filter': 0, 'a step back to another filter': 0, 'a filter gone, in another view': 0}, 'what changes a list puts it at its top, and a look at another view does not', tops)

    # The panel's arrows, and those of the keyboard, go on where the lines drawn end.
    await click('#params-body .id-btn[data-param="498"]')
    for _ in range(3):
        await click('#card-next')
    walked = await ev(PLACE)
    await click('#card-close')
    await ev('rerender()')
    await ev("document.querySelector('#params-body .id-btn[data-param=\"499\"]').focus()")
    await key('ArrowDown')
    keyed = await ev("[document.activeElement.textContent, document.querySelectorAll('#params-body tr').length]")
    check([walked['drawn'], walked['open'], walked['seen']] == [1000, 'k.0501', True] and keyed == ['k.0500', 1000], 'the arrows go on past the lines that are drawn, and the marked line is in sight', [walked, keyed])

    # Under a filter to one check, the overview does not name the others, though its parameters fail them too.
    named = "[...document.querySelectorAll('#looks .look')].map(b => b.innerText.replace(/\\s*\\n\\s*/g, ': '))"
    await click('#tab-btn-overview')
    looks = [await ev(named), await ev(f"(setFilter('check', ['noreviewer']), {named})")]
    await ev('clearFilters()')
    check([l for l in looks[0] if 'reference' not in l] == ['Status not in the list: 1', 'No reviewer named: 1', 'On several rows of a sheet: 1'] and looks[1] == ['No reviewer named: 1'], 'under a filter to one check, the overview names that one', looks)

    # Opened from the overview, its line is found in the lists; a step back shuts it, and the list stays.
    await ev('rerender()')
    await click('#looks .flag-item')
    found = []
    for tab in ('params', 'rows'):
        await click(f'#tab-btn-{tab}')
        found.append(await ev(PLACE))
    check([[f['drawn'], f['open'], f['seen']] for f in found] == [[1000, 'k.0700', True]] * 2, 'a parameter that was opened in another view has its line in sight', found)
    await ev("(closeCard(), showTab('params'), 1)")
    await scroll()
    line = "document.querySelector('#params-body .id-btn[data-param=\"%s\"]').getBoundingClientRect().top"
    at = await ev("(() => { const box = document.querySelector('#tab-params .table-wrap').getBoundingClientRect(); return document.elementFromPoint(box.x + 30, box.y + box.height / 2).closest('tr').dataset.paramRow; })()")
    was = await ev(line % at)
    await click(f'#params-body .id-btn[data-param="{at}"]')
    opened = await ev(PLACE)
    await ev('history.back()')
    await page.until('!openCard')
    now = await ev(PLACE)
    check(opened['seen'] and now['open'] is None and now['drawn'] == opened['drawn'] and abs(await ev(line % at) - was) <= 1 and abs(opened['top'] - now['top']) > 100,
          'Back shuts the panel, and the line stays where it was, though the lines above it are lower again', [at, was, await ev(line % at), opened, now])

    # On a phone the list is behind the panel, and goes along with it.
    await page.size(390, 844, phone=True)
    await ev("(clearFilters(), openParam(3, { opener: true }), 1)")
    await ev("(() => { for (let k = 0; k < 40; k++) $('card-next').click(); })()")
    await click('#card-close')
    phone = await ev("(() => { const b = document.querySelector('#tab-params .table-wrap').getBoundingClientRect(), r = document.activeElement.getBoundingClientRect(); return [document.activeElement.textContent, r.top > b.top && r.bottom < b.bottom]; })()")
    check(phone == ['k.0043', True], 'and on a phone the line that the reader had come to is in sight behind the panel', phone)
    await page.size(1280, 900)

    # A long series opened at one of its rows: its panel lists the points around that row, and marks it there and in the chart.
    path = os.path.join(base, 'series.xlsx')
    book(path, {'Data': [QC_HEAD + ['Time']] + [['flow', 5 + k % 7, 'Alm', '', 'In review', 100 * k] for k in range(30)]})
    await page.drop([path])
    await ev("showView({ tab: 'rows', q: 'flow' })")
    card = "(() => { const t = [...document.querySelectorAll('#card .points tbody tr')].slice(0, 30), says = (tr) => tr?.innerText.replace(/\\s+/g, ' ').trim(); return [says(t[0]), says(t[t.length - 1]), t.filter(tr => tr.matches('.is-open')).map(says), document.querySelectorAll('#card-chart .here').length, document.querySelector('.points-foot').innerText.replace(/\\s+/g, ' ').trim()]; })()"
    at = []
    for line in (21, 30, 3):
        await click(f'#data-body tr:nth-child({line}) .id-btn')
        at.append(await ev(card))
    await click('#card-all')
    at.append(await ev(card))
    await ev("(closeCard(), showTab('params'), openParam(model.params.find(e => e.id === 'flow').p))")
    at.append(await ev(card))
    check(at == [['1600 7 18', '2500 9 27', ['2000 11 22'], 1, '17–26 of 30 Show all Copy the values'], ['2000 11 22', '2900 6 31', ['2900 6 31'], 1, '21–30 of 30 Show all Copy the values'],
                 ['0 5 2', '900 7 11', ['200 7 4'], 1, '1–10 of 30 Show all Copy the values'], ['0 5 2', '2900 6 31', ['200 7 4'], 1, 'Copy the values'], ['0 5 2', '900 7 11', [], 0, '1–10 of 30 Show all Copy the values']],
          'a series that was opened at one of its rows shows the points around it, that one marked', at)


async def test(page, base, check):
    ev, click, key, until = page.ev, page.click, page.key, page.until
    await page.open()
    await ev("$('example-btn').focus()")
    await page.example()
    check(await ev('document.activeElement.id') == 'tab-btn-overview', 'once there is something to look at, the keyboard is at the tabs', await ev('document.activeElement.outerHTML'))

    async def text(selector):
        return await ev(f'{TEXT}({json.dumps(selector)})')

    # 1. The overview, against the example worked out by hand: 41 parameters, of which 6 OK-UPSAR and 17 OK-PSAR.
    check(await text('.qc-overview-head') == '56 % of the parameters approved 23 of 41 parameters approved (OK-PSAR, OK-UPSAR or OK-FSAR), 7 in review.',
          'the overview says how much is approved', await text('.qc-overview-head'))
    legend = await ev("[...document.querySelectorAll('#status-legend button')].map(b => b.innerText.trim().replace(/\\s+/g, ' '))")
    check(legend == ['OK-UPSAR 6', 'OK-PSAR 17', 'In review 7', 'Preliminary 8', 'OK PSAR 1', 'Mixed 1', '(Blank) 1'],
          'each status with its number, from done to not started, then what is not one of them', legend)
    tiles = await ev("[...document.querySelectorAll('.tile')].map(t => t.innerText.replace(/\\s*\\n\\s*/g, ' | '))")
    check(tiles == ['Parameters | 41 | 81 rows', 'Source workbooks | 4 | 5 sheets', 'QC reviewers | 4 | 11 rows with a comment',
                    'Needing attention | 5 | status or reviewer unclear', 'Input sets | 2 | 1 out of date'], 'the tiles', tiles)
    one = await ev("(() => { const e = model.params.find((x) => x.rows === 1 && !isBlank(rows[x.at[0]].comment)); showView({ tab: 'overview', file: [e.path], ids: [e.id] }); const says = [...document.querySelectorAll('.tile-sub')].map((t) => t.textContent); showView({ tab: 'overview' }); return says; })()")
    check(one[:3] == ['1 row', '1 sheet', '1 row with a comment'], 'and one is one', one)
    looks = await ev("[...document.querySelectorAll('#looks .look')].map(b => b.innerText.replace(/\\s*\\n\\s*/g, ': '))")
    check(looks == ['Rows disagree on status: 1', 'No status: 1', 'Status not in the list: 1', 'More than one reviewer: 1', 'No reviewer named: 1',
                    'Approved without a reference: 1', 'Value or distribution at odds: 1', 'Same value approved elsewhere: 1', 'Reviewer spelled in two ways: 1'],
          'one parameter of the example under each check it was made for', looks)
    flagged = await ev("[...document.querySelectorAll('#looks .flag-item')].map(b => [b.querySelector('.flag-id').textContent, b.querySelector('.flag-why').textContent])")
    check(flagged == [['vault.flow', 'rows disagree on status'], ['soil.depth', 'status “OK PSAR” is not one of the list: OK-PSAR?'], ['waste.activity.release', 'no status'],
                      ['lake.area', '2 reviewers'], ['waste.steel.corrosion', 'no reviewer']], 'those needing attention are named, with why', flagged)
    moved = await text('#movement-body')
    check(moved.startswith('7 changed status, 2 changed value, distribution or unit. Approved then 16, now 23.') and 'Preliminary → OK-PSAR 5' in moved, 'and what has moved since the snapshot', moved)
    head = await ev("[...document.querySelectorAll('#file-info button')].map(b => b.textContent)")
    check(head == ['4 source workbooks', '2 input-set exports', '5 TOML files', '1 workbook without QC columns'], 'the heading says what was read', head)
    rows = await ev("[...document.querySelectorAll('#matrix tbody tr')].map(tr => [...tr.children].slice(0, -1).map(td => td.innerText))")
    check(rows == [['Ceder', '3', '3', '7', '0', '1', '0', '1', '15'], ['Berg', '3', '2', '7', '0', '0', '1', '0', '13'], ['Alm', '1', '2', '3', '6', '0', '0', '0', '12'],
                   ['(Blank)', '1', '0', '0', '0', '0', '0', '0', '1'], ['berg', '0', '1', '0', '0', '0', '0', '0', '1']], 'the parameters by reviewer and status', rows)

    # 2. A number opens what it counts, whatever the filters.
    views = [{}, {'status': ['OK-PSAR', 'In review']}, {'reviewer': ['Alm', 'Berg']}, {'folder': ['Example/excel/base_case']}, {'folder': ['Example/excel/dry'], 'status': ['Mixed', 'Preliminary']},
             {'set': ['dry']}, {'check': ['noref', 'disagree']}, {'check': ['noref']}, {'q': 'kd'}, {'q': 'data report', 'all': 1, 'reviewer': ['Berg']}, {'change': ['status']},
             {'comment': ['late times to be looked at again']}, {'case': ['Example/config/CC02.toml']}, {'file': [NEAR, DRY]}, {'sheet': [f'{BIO} › water'], 'reviewer': ['Alm']},
             {'ids': ['silo.height', 'vault.flow', 'nothing.of.it']}]
    pressed, wrong = 0, []
    for view in views:
        n, bad = await ev(f'{PRESS_ALL}({json.dumps(view)})')
        pressed += n
        wrong += bad
    check(pressed > 600 and not wrong, f'every number opens what it counts ({pressed} pressed, under {len(views)} filters)', wrong[:12])
    # A parameter whose rows disagree is one, and Mixed, whichever of its rows a filter looks at.
    whole = await ev(f"(showView({{ tab: 'params', sheet: [{json.dumps(NEAR + ' › nearfield')}], comment: ['late times to be looked at again'] }}), [filterState().params.map(e => [e.id, e.status, e.rows]), filtered().length])")
    lake = await ev("(showView({ tab: 'params', reviewer: ['Alm'], q: 'lake' }), [filterState().params.map(e => [e.id, e.rows, [...e.reviewers]]), filtered().length])")
    check(whole == [[['vault.flow', 'Mixed', 9]], 9] and lake == [[['lake.area', 9, ['Ceder', 'Alm']]], 4], 'a filter chooses among the parameters, and leaves them as they are', [whole, lake])
    await ev("showView({ tab: 'overview' })")

    # 3. By hand: a cell, the filter's chip, and a name.
    await click('#matrix .cell[data-cell="Berg"][data-cell-status="In review"]')
    shown = await ev(SHOWN)
    check(shown == ['params', 2, ['Status: In review', 'Reviewer: Berg']] and await ev(IDS) == ['concrete.Kd.Sr', 'vault.concrete.De'], 'a press on a number of the matrix lists its parameters', [shown, await ev(IDS)])
    await click('#active-filters [data-unfilter="status"]')
    check(await ev(SHOWN) == ['params', 13, ['Reviewer: Berg']] and await ev("document.activeElement.dataset.unfilter") == 'reviewer', 'a chip takes its filter away, and the next one has the keyboard', await ev(SHOWN))
    await click('#clear-filters')
    check(await ev(SHOWN) == ['params', 41, []] and await ev("document.activeElement.id") == 'id-search' and await ev("$('active-filters').hidden"), 'Clear filters takes all of them away', await ev(SHOWN))
    await click('#tab-btn-overview')
    await ev("(() => { const s = $('matrix-by'); s.value = 'file'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    names = await ev("[...document.querySelectorAll('#matrix .name')].map(b => b.innerText)")
    await click(f'#matrix .name[data-only="{DRY}"]')
    check(names == ['biosphere.xlsx', 'nearfield.xlsx', 'deliveries.xlsx', 'nearfield_dry.xlsx'] and await ev(SHOWN) == ['overview', 6, ['Workbook: nearfield_dry.xlsx']],
          'a name of the matrix filters the page to it, and the view stays', [names, await ev(SHOWN)])
    await click('#tab-btn-params')

    # 4. The panel of a parameter: by the mouse, from a list that is narrower for it.
    await ev("clearFilters()")
    where = "document.querySelector('#params-body .id-btn[data-param=\"25\"]').getBoundingClientRect().top"
    await ev("document.querySelector('#params-body .id-btn[data-param=\"25\"]').scrollIntoView({block: 'center'})")
    was = await ev(where)
    await click('#params-body .id-btn[data-param="25"]')
    card = await ev(f"[$('card-title').textContent, {TEXT}('.card-tools .muted'), $('card').hidden, document.querySelector('#params-body tr.is-open .id-btn').textContent, Math.abs({where} - {was}) <= 1]")
    check(card == ['concrete.Kd.C', '26 of 41', False, 'concrete.Kd.C', True], 'an ID opens its parameter beside the list, and the line that was pressed stays where it was', card)
    says = await ev("[...document.querySelectorAll('#card h3')].map(h => h.textContent.replace(/Since .*/, 'Since')).concat($('card').querySelector('.big').innerText, $('card').querySelector('.dist').innerText)")
    check(says == ['Value', 'Since', 'Review', 'In the workbook', 'Used by', '0.005 m3/kg', 'lognormal: GM 0.005, GSD 2.5, min 0.00032, max 0.0781'], 'it says what the workbook does', says)
    await click('#card-next')
    await click('#card-next')
    check(await ev("[$('card-title').textContent, document.activeElement.id]") == ['concrete.Kd.Ni', 'card-next'], '› goes to the next one, and keeps the keyboard', await ev("[$('card-title').textContent, document.activeElement.id]"))
    old = await ev(f"{TEXT}('#card .card-body section:last-of-type')")
    check('Exported with another value:' in old and 'dry: 0.03, now 0.04' in old and '3 calculation cases: CC01, CC02 and CC03' in old, 'and what uses it, with the export that has another value', old)
    await click('#card-prev')
    await click('#card-close')
    check(await ev("[$('card').hidden, $('workspace').classList.contains('with-card'), document.querySelectorAll('tr.is-open').length, document.activeElement.textContent]") == [True, False, 0, 'concrete.Kd.Cl'],
          '× shuts it, and the keyboard is where the reader had come to in the list', await ev('document.activeElement.outerHTML'))
    #    By the keyboard: the arrows go from ID to ID, Enter opens one and moves to it, Escape shuts it and gives the keyboard back.
    await ev("document.querySelector('#params-body .id-btn').focus()")
    for _ in range(3):
        await key('ArrowDown')
    at = await ev('document.activeElement.textContent')
    await key('Enter')
    inside = await ev("[$('card-title').textContent, document.activeElement.id]")
    await key('Escape')
    check(at == 'soil.Kd.C' and inside == [at, 'card-title'] and await ev("[$('card').hidden, document.activeElement.textContent]") == [True, at], 'the keyboard goes to an ID, into its panel and back to it', [at, inside, await ev('document.activeElement.outerHTML')])
    for press in ('.id-btn', '.c-unit'):
        await click(f'#params-body tr[data-param-row="3"] {press}')
        await key('ArrowDown')
        check(await ev("[$('card-title').textContent, document.activeElement.textContent]") == ['soil.Kd.Cl', 'soil.Kd.Cl'], f'with the panel open by a press on {press}, the arrows take it along', await ev("[$('card-title').textContent, document.activeElement.outerHTML]"))
    #    Pressed at the foot of a list, where the panel leaves less room; from the panel to the same ID in another workbook, whose line is further down; and shut there.
    volume = await ev("model.params.filter((e) => e.id === 'vault.volume').map((e) => e.p)")
    for tab in ('params', 'rows'):
        await ev(f"(closeCard(), showTab('{tab}'), document.querySelector('#tab-{tab} .table-wrap').scrollTop = 0, 1)")
        went, has = [], "+document.activeElement.dataset.param"
        for press in (f'#tab-{tab} .id-btn[data-param="{volume[0]}"]', f'#card .others [data-param="{volume[1]}"]'):
            await click(press)
            place = await ev(PLACE)
            went.append([await ev("$('card').querySelector('.card-status .muted').textContent"), place['open'], place['seen'], await ev(has)])
        await click('#card-close')
        shut = await ev(has)
        check(went == [['nearfield.xlsx', 'vault.volume', True, volume[0]], ['nearfield_dry.xlsx', 'vault.volume', True, volume[1]]] and shut == volume[1],
              f'{tab}: pressed at the foot of the list, and opened from the panel, a parameter has its line in sight and the keyboard on it', [went, shut])
    pressed = await ev("model.params.find((e) => e.id === 'lake.depth').at[6]")
    await click(f'#tab-rows .id-btn[data-at="{pressed}"]')
    await click('#card-close')
    check(await ev("+document.activeElement.dataset.at") == pressed, 'shut again, the keyboard is on the row of the series that was pressed', await ev('document.activeElement.outerHTML'))
    await click('#tab-btn-params')
    #    A time series: its chart, read by the mouse and by the keys, its scale, all its points.
    await ev("openParam(model.params.find(e => e.id === 'lake.area').p)")
    box = await ev("(() => { $('card-chart').scrollIntoView({block: 'center'}); const r = document.querySelector('#card-chart svg').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
    says, points = "document.querySelector('#card-chart .readout').textContent", ['Time 0: 1900000', 'Time 50,000: 0', 'Time 100,000: 0']
    before, over = await ev(says), []
    for x, point in zip((20, 200, box[2] - 12), points):
        await page.send('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': box[0] + x, 'y': box[1] + box[3] / 2})
        over.append(await page.reads(says, point))
    await ev("document.querySelector('#card-chart svg').focus()")
    await page.send('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 5, 'y': 5})
    after = await page.reads(says, before)
    for name in ('Home', 'ArrowRight', 'ArrowRight'):
        await key(name)
    keyed = await page.reads(says, 'Time 1,000: 1600000')
    check([before, after] == ['Value over time'] * 2, 'the chart says what it is, and again once the mouse has left it', [before, after])
    check(over == points and keyed == 'Time 1,000: 1600000', 'the chart gives the value under the mouse, and the arrows go through its points', [over, keyed])
    review = await ev("[...document.querySelectorAll('#card .points table')].pop().innerText.replace(/\\s+/g, ' ').trim()")
    check(review == 'Rows Status Reviewer Comment 2–6 In review Ceder 7–10 In review Alm', 'rows that are reviewed alike are one line of its review', review)
    then = await ev("(openParam(model.params.find(e => e.id === 'silo.flow').p), [document.querySelectorAll('#card-chart path.was').length, [...document.querySelector('#card .points tbody').rows].map(tr => [...tr.cells].slice(0, 3).map(td => td.innerText)).slice(3, 6)])")
    check(then == [1, [['3000', '0.9', ''], ['5000', '1.4', '1.12'], ['10000', '1.5', '1.2']]], 'a series that has changed is drawn as it was too, with the values of then', then)
    elsewhere = await ev(f"(openParam(model.params.find(e => e.id === 'vault.concrete.density' && e.path === {json.dumps(DRY)}).p), {TEXT}('#card .others'))")
    check(elsewhere == 'nearfield.xlsx OK-PSAR the same value, Example/excel/base_case', 'the same ID in another workbook, and whether it has the same value', elsewhere)
    await click('#card .others .link-btn')
    check(await ev("model.whole.get(openCard).path") == NEAR, 'is opened from it')
    await click('#card [data-rows-param]')
    points = await ev("[activeTab, filtered().length, $('rows-shown').textContent, [...$('active-filters').querySelectorAll('.qc-chip-text')].map(c => c.innerText)]")
    check(points == ['rows', 1, '1 data point', ['Workbook: nearfield.xlsx', 'ID: vault.concrete.density']], 'and its data points are shown from it', points)
    await ev("closeCard(); clearFilters(); showTab('params')")

    # 5. The search.
    await ev("document.activeElement.blur()")
    await key('/')
    check(await ev('document.activeElement.id') == 'id-search', 'a slash goes to the search')
    await page.type('kd c')
    await until("document.querySelectorAll('#params-body tr').length < 41")
    check(await ev(IDS) == ['soil.Kd.C', 'soil.Kd.Cl', 'soil.Kd.Cs', 'concrete.Kd.C', 'concrete.Kd.Cl', 'concrete.Kd.Ni', 'concrete.Kd.Sr', 'concrete.Kd.Cs', 'concrete.Kd.Ra', 'concrete.Kd.U'],
          'the IDs with every word of it, whatever their case', await ev(IDS))
    await ev("$('id-search').value = ''")
    await page.type('laboratory')
    await until("document.querySelectorAll('#params-body tr').length === 0")
    await click('#search-where')
    check(await ev(IDS) == ['concrete.Kd.Sr'] and (await ev(SHOWN))[2] == ['Any text holds: laboratory'], 'All texts looks in the comments too', [await ev(IDS), await ev(SHOWN)])
    await click('#search-where')
    #    A column of IDs copied from a workbook, some with their sheet's name, as an input set has them.
    await ev("(() => { const s = $('id-search'); s.value = ''; s.focus(); const dt = new DataTransfer(); dt.setData('text/plain', 'SILO.height\\r\\nnearfield.vault.flow\\r\\nlake.depth\\r\\nno.such\\r\\nnor.this\\r\\n');"
             " s.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()")
    shown = await ev(SHOWN)
    check(shown == ['params', 4, ['IDs: a list of 5, 2 not found: no.such and nor.this']] and await ev(IDS) == ['lake.depth', 'vault.flow', 'silo.height', 'vault.flow'],
          'a pasted column of IDs keeps those parameters, and names the ones it does not find', [shown, await ev(IDS)])
    await ev('clearFilters()')

    # 6. A filter's list, by the mouse.
    await click('.qc-facet[data-facet="check"]')
    pop = await ev("[$('facet-pop').matches(':popover-open'), document.querySelector('.qc-facet[data-facet=check]').getAttribute('aria-expanded'), document.activeElement.closest('.qc-pop-find') !== null, [...document.querySelectorAll('#facet-pop .opt-group')].map(l => l.textContent)]")
    check(pop == [True, 'true', True, ['Needing attention', 'Worth a look']], 'a filter opens its list, with a long one’s search ready', pop)
    await page.type('reviewer')
    await until("!document.querySelector('[data-pop-shown]').hidden")
    choose = await ev("[document.querySelector('[data-pop-shown]').textContent, [...document.querySelectorAll('#facet-pop .qc-pop-list li:not([hidden])')].map(li => li.innerText.replace(/\\s+/g, ' ').trim())]")
    check(choose == ['Choose these 4', ['More than one reviewer 1', 'No reviewer named 1', 'Rows without a reviewer 0', 'Reviewer spelled in two ways 1']], 'which finds in it', choose)
    await click('[data-pop-shown]')
    check((await ev(SHOWN))[1] == 3 and await ev("document.querySelectorAll('#facet-pop input:checked').length") == 4, 'and what it finds can be chosen at once', await ev(SHOWN))
    await click('#facet-pop input[value="spelling"]')
    check((await ev(SHOWN))[1] == 2 and await text('#facet-pop .qc-pop-foot') == '3 chosen Choose these 4 Clear', 'and a tick taken away counts at once', [await ev(SHOWN), await text('#facet-pop .qc-pop-foot')])
    await click('.qc-facet[data-facet="check"]')
    await until("openFacet === null")
    shut = await ev("[$('facet-pop').matches(':popover-open'), document.activeElement.dataset.facet, document.activeElement.textContent, document.activeElement.getAttribute('aria-expanded')]")
    check(shut == [False, 'check', 'Checks 3', 'false'], 'its own button shuts it, and has the keyboard again', shut)
    await click('.qc-facet[data-facet="status"]')
    await click('#facet-pop [data-quick="approved"]')
    ticked = await ev("[...document.querySelectorAll('#facet-pop input:checked')].map(b => b.value)")
    await key('Escape')
    check(ticked == ['OK-PSAR', 'OK-UPSAR'] and not await ev("$('facet-pop').matches(':popover-open')"), 'the OK statuses are one press, and Escape shuts the list', ticked)
    await click('.qc-facet[data-facet="folder"]')
    await click('.qc-facet[data-facet="set"]')
    check(await ev("[openFacet, [...document.querySelectorAll('.qc-facet[aria-expanded=true]')].map(b => b.dataset.facet)]") == ['set', ['set']], 'one list’s button opens it while another is open', await ev('openFacet'))
    await key('Escape')
    await ev('clearFilters()')

    # 7. Back and Forward go through the steps, and a search is one of them.
    await ev("showTab('overview')")
    await click('#status-legend [data-list-status="In review"]')
    await ev("$('id-search').focus()")
    for letter in 'silo':
        await page.type(letter)
        await ev('new Promise(r => setTimeout(r, 150))')
    await click('#params-body .id-btn')
    step = "[activeTab, $('id-search').value, [...filters.status], openCard && model.whole.get(openCard).id]"
    steps = [await ev(step)]
    for _ in range(3):
        old = json.dumps(steps[-1])
        await ev('history.back()')
        await until(f'JSON.stringify({step}) !== {json.dumps(json.dumps(json.loads(old), separators=(",", ":")))}')
        steps.append(await ev(step))
    check(steps == [['params', 'silo', ['In review'], 'silo.bentonite.porosity'], ['params', 'silo', ['In review'], None], ['params', '', ['In review'], None], ['overview', '', [], None]], 'Back undoes a step at a time', steps)
    await ev('history.go(3)')
    await until("openCard")
    check(await ev(step) == steps[0], 'and Forward goes there again', await ev(step))
    #    A link to that view, opened anew, waits for the files.
    await ev("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } })")
    await click('#export-menu-btn')
    await click('#export-link-btn')
    await until("/link is copied/.test($('status-text').textContent)")
    link = await ev('window.__copied')
    await page.send('Page.navigate', {'url': 'about:blank'})
    await page.open(link)
    note = await ev("[!$('link-note').hidden, location.href]")
    await page.example()
    check(note == [True, URL] and await ev(step) == steps[0] and await ev("$('link-note').offsetParent === null"), 'a link opens the view once the files are there, and leaves the address as it was', [link, note, await ev(step)])
    await ev("closeCard(); clearFilters(); showTab('params')")

    # 8. The columns, and the order.
    heads = "[...document.querySelectorAll('#params-head th')].map(th => th.innerText.trim())"
    await click('#columns-btn')
    await click('#columns-pop input[value="reference"]')
    await click('#columns-pop input[value="unit"]')
    await key('Escape')
    want = ['ID', 'Value', 'QC status', 'QC reviewer', 'To look at', 'Reference', 'Workbook']
    check(await ev(heads) == want, 'the columns are chosen', await ev(heads))
    await page.open()
    await page.example()
    await ev("showTab('params')")
    check(await ev(heads) == want, 'and are the same on the next visit', await ev(heads))
    await click('#columns-btn')
    await click('#columns-pop [data-usual]')
    await key('Escape')
    check(await ev(heads) == ['ID', 'Value', 'Unit', 'QC status', 'QC reviewer', 'To look at', 'Workbook'], 'until the usual ones are asked for', await ev(heads))
    order = []
    for _ in range(3):
        await click('#params-head [data-sort="params:value"]')
        order.append(await ev("[document.querySelector('#params-head th[aria-sort]:not([aria-sort=none])')?.getAttribute('aria-sort') || 'none', ...[...document.querySelectorAll('#params-body .id-btn')].slice(0, 3).map(b => b.textContent)]"))
    check(order == [['descending', 'lake.area', 'vault.volume', 'vault.volume'], ['ascending', 'vault.concrete.De', 'vault.concrete.De', 'silo.bentonite.De'], ['none', 'soil.density', 'soil.porosity', 'soil.depth']],
          'a heading sorts by its column, then the other way, then not at all', order)

    # The line under the mouse is shaded from its first cell to its last, where that first cell is a heading too.
    shades = []
    for tab, line in (('overview', '#matrix tbody tr:nth-child(2)'), ('compare', '#states-body tr:nth-child(3)')):
        await ev(f"showTab('{tab}')")
        x, y = await ev(f"(() => {{ const r = document.querySelector('{line}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }})()")
        await page.send('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        await page.reads(f"document.querySelector('{line}').matches(':hover')", True)
        shades.append(await ev(f"[...new Set([...document.querySelector('{line}').cells].map((c) => getComputedStyle(c).backgroundColor))]"))
    check(all(len(s) == 1 and s != ['rgba(0, 0, 0, 0)'] for s in shades), 'the whole line under the mouse is shaded', shades)

    # 9. Comparing.
    await click('#tab-btn-compare')
    aspects = "Object.fromEntries([...document.querySelectorAll('#compare-aspects button')].map(b => [b.firstChild.textContent.trim(), +b.querySelector('span').textContent]))"
    got = await ev(aspects)
    check(got == {'All': 9, 'Approved then and now, with another value': 2, 'Value': 2, 'QC status': 7}, 'since the snapshot, by what differs', got)
    counted = await ev("[...document.querySelectorAll('#compare-aspects button')].map(b => b.dataset.aspect).map(a => { document.querySelector(`#compare-aspects [data-aspect=\"${a}\"]`).click(); return [a, +document.querySelector('#compare-aspects [aria-pressed=true] span').textContent, document.querySelectorAll('#compare-body tr').length]; })")
    check(all(n == k for _, n, k in counted), 'each of them lists as many as it says', counted)
    await click('#compare-aspects [data-aspect="slipped"]')
    slipped = await ev("[...document.querySelectorAll('#compare-body tr')].map(tr => tr.innerText.replace(/\\s+/g, ' ').trim())")
    check(slipped == ['silo.flow approved then and now Value 5 of 9 time points differ, the first at 5000: 1.12 → 1.4 nearfield.xlsx', 'silo.height approved then and now Value 48 → 50 nearfield.xlsx'], 'what was approved then and is now, with another value', slipped)
    await click('#compare-kinds [data-kind="books"]')
    sides = await ev("[$('compare-a').selectedOptions[0].textContent, $('compare-b').selectedOptions[0].textContent]")
    await ev(f"(() => {{ const s = $('compare-a'); s.value = {json.dumps(NEAR)}; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
    await ev(f"(() => {{ const s = $('compare-b'); s.value = {json.dumps(DRY)}; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
    says = [await text('#compare-says'), await ev(aspects)]
    check(says == ['3 parameters are the same, 17 are not.', {'All': 17, 'Value': 2, 'QC status': 3, 'QC comment': 1, 'Only in the first': 14}], 'one workbook with another', [sides, says])
    await click('#compare-swap')
    check(await ev("[comparing.a, comparing.b]") == [DRY, NEAR] and (await ev(aspects)).get('Only in the second') == 14, 'and the other way round', await ev(aspects))
    await ev(f"(() => {{ const s = $('compare-a'); s.value = {json.dumps(NEAR)}; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
    traded = [await ev("[comparing.a, comparing.b, $('compare-b').value]")]
    await ev(f"(() => {{ const pick = (side, v) => {{ const s = $('compare-' + side); s.value = v; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }}; pick('a', {json.dumps(DRY)}); pick('b', {json.dumps(BIO)}); pick('a', {json.dumps(BIO)}); }})()")
    traded.append(await ev("[comparing.a, comparing.b, $('compare-b').value]"))
    check(traded == [[NEAR, DRY, DRY], [BIO, DRY, DRY]], 'the one that is on the other side, chosen, changes places with it', traded)
    #    Under a filter, what is the same is counted under it too, and not only what differs.
    said = []
    for view in ({'status': ['In review']}, {'q': 'vault.len'}, {'q': 'lake'}):
        await ev(f"showView({json.dumps({'tab': 'compare', 'compare': None, **view})})")
        await ev(f"(Object.assign(comparing, {{ kind: 'books', a: {json.dumps(NEAR)}, b: {json.dumps(DRY)}, aspect: '' }}), render())")
        said.append([await text('#compare-says'), await ev("[...document.querySelectorAll('#compare-body .id-btn')].map(b => b.textContent)")])
    check(said == [['Of those that match the filters, 0 parameters are the same, 4 are not.', ['concrete.Kd.Cs', 'concrete.Kd.Sr', 'silo.bentonite.porosity', 'vault.concrete.De']],
                   ['Of those that match the filters, 1 parameter is the same.', []], ['Nothing here matches the filters.', []]], 'and the filters count for a comparison', said)
    await ev('clearFilters()')
    await click('#compare-kinds [data-kind="sets"]')
    says = [await text('#compare-says'), await ev(aspects), await text('#compare-extra')]
    check(says == ['27 parameters are the same, 7 are not.', {'All': 7, 'Value': 3, 'Read from': 6, 'QC status': 3, 'QC comment': 1},
                   'Raw data that differ Delivery or file base dry FLOW.run1 9 values — FLOW.run2 — 9 values Data files on one side only base dry run1 nearfield_dry, run2'], 'one input set with another, with their raw data', says)
    await click('#compare-kinds [data-kind="cases"]')
    await ev("(() => { const s = $('compare-b'); s.value = 'Example/config/CC03.toml'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    says = [await text('#compare-says'), await text('#compare-extra')]
    check(says[0] == '34 parameters are the same.' and 'Settings that differ' in says[1] and 'n_iter 1000 200' in says[1] and 'solver.tolerance 0.000001 1e-8' in says[1], 'one case with another: the same input, and the settings that differ', says)
    await ev("(filesPart = 'books', showTab('files'))")
    await click(f'[data-open-book="{DRY}"]')
    await click(f'[data-compare-book="{DRY}"]')
    check(await ev("[activeTab, comparing.kind, comparing.a, comparing.b]") == ['compare', 'books', DRY, NEAR], 'a workbook is compared, from its own line, with the one that has most of its IDs', await ev('comparing'))

    # 10. What the page gives.
    await ev("Object.assign(comparing, { kind: 'earlier', a: null, b: null }); showTab('overview')")
    name, data = await page.saved("$('export-xlsx-btn').click()")
    wb = load_workbook(io.BytesIO(data))
    sheets = {ws.title: [list(r) for r in ws.iter_rows(values_only=True)] for ws in wb}
    check(name == 'skb_qc_summary.xlsx' and wb.sheetnames == ['Summary', 'Parameters', 'Files', 'Values out of date', 'Calculation cases', 'Changed'], 'the Excel workbook has a sheet for each part', [name, wb.sheetnames])
    par = sheets['Parameters']
    at = {h: k for k, h in enumerate(par[0])}
    line = {(r[at['ID']], r[at['File']]): r for r in par[1:]}
    height, flow = line[('silo.height', 'nearfield.xlsx')], line[('vault.flow', 'nearfield.xlsx')]
    check(len(par) == 42 and height[at['Value']] == 50 and height[at['Rows']] == 1 and flow[at['Value']] == '12 … 60 (9 time points)' and flow[at['QC status']] == 'Mixed' and flow[at['Input sets']] == 'base',
          'every parameter, with numbers as numbers', [height, flow])
    check([r[1:5] for r in sheets['Values out of date'][1:]] == [['nearfield.concrete.Kd.Ni', 'value', 0.03, 0.04], ['nearfield.vault.concrete.De', 'value', 2e-12, 1.2e-12]], 'the values that an export has otherwise', sheets['Values out of date'])
    facts = {r[0]: r[1] for r in sheets['Summary'] if r[0]}
    check(facts.get('Parameters') == 41 and facts.get('Approved') == 23 and facts.get('Filters') == 'none' and facts.get('OK-PSAR') == 17, 'the summary has the overview’s numbers', sheets['Summary'])
    changed = {(r[0], r[2]): r[3:5] for r in sheets['Changed'][1:]}
    check(changed.get(('silo.height', 'Value')) == [48, 50] and changed.get(('silo.flow', 'Value')) == ['9 time points', '9 time points'], 'and what has changed is there, then and now', changed)
    name, data = await page.saved("$('export-work-btn').click()")
    wb = load_workbook(io.BytesIO(data))
    people = {ws.title: [r[3] for r in ws.iter_rows(min_row=2, values_only=True)] for ws in wb if ws.title != 'All'}
    total = [list(r) for r in wb['All'].iter_rows(min_row=2, values_only=True)]
    check(name == 'skb_qc_work_list.xlsx' and wb.sheetnames == ['All', 'Alm', 'Berg', 'berg 2', 'Ceder', 'No reviewer'] and people['No reviewer'] == ['waste.steel.corrosion'] and people['berg 2'] == ['concrete.Kd.Cs']
          and [r[:2] for r in total] == [['Alm', 3], ['Berg', 6], ['berg', 1], ['Ceder', 8], ['(Blank)', 1]] and all(len(people[s]) == n for s, n in (('Alm', 3), ('Berg', 6), ('Ceder', 8))),
          'the work list has a sheet for each reviewer with what is not approved', [wb.sheetnames, total, people])

    async def table(button):
        name, data = await page.saved(f"$('{button}').click()")
        return name, list(csv.reader(io.StringIO(data.decode('utf-8-sig')), delimiter=';'))
    late = await ev("(showTab('cases'), [...document.querySelectorAll('#cases-body tr[data-case]')].map(tr => [...tr.querySelectorAll('.chip.bad')].map(c => c.textContent)))")
    check(late == [[], ['export out of date'], []], 'the case whose export is out of date says so', late)
    await ev("setFilter('status', ['In review'])")
    name, out = await table('export-params-btn')
    check(name == 'skb_qc_parameters.csv' and len(out) == 8 and {r[4] for r in out[1:]} == {'In review'}, 'the parameters shown, as CSV', out[:3])
    name, out = await table('export-stale-btn')
    stale = [[r[1] for r in out[1:]]]
    for who in ('Berg', 'Alm'):
        await ev(f"(clearFilters(), setFilter('reviewer', ['{who}']))")
        stale.append(await ev("[EXPORTS['export-stale-btn'].there(), staleTable(filterState()).body.length]"))
    check(stale == [['nearfield.vault.concrete.De'], [True, 2], [False, 0]], 'the values out of date are those of the rows shown, and are offered where there are any', stale)
    await ev('clearFilters()')
    name, out = await table('export-cases-btn')
    check(name == 'skb_qc_cases.csv' and [r[0] for r in out[1:]] == ['CC01', 'CC02', 'CC03'] and out[2][2] == 'A drier climate, with a tenth of the water flow.' and out[2][6:9] == ['34', '17', '4'] and out[2][-1] == 'dry', 'the cases, their descriptions without markup', out)
    name, out = await table('export-stale-btn')
    check(name == 'skb_qc_out_of_date.csv' and len(out) == 3 and out[1][3:5] == ['0.03', '0.04'], 'the values out of date', out)
    await ev("showTab('compare')")
    name, out = await table('export-compare-btn')
    check(name == 'skb_qc_comparison.csv' and out[0] == ['ID', 'Workbook', 'What differs', 'Then', 'Now', 'Note', 'QC status'] and ['silo.height', NEAR, 'Value', '48', '50', '', 'approved then and now'] in out, 'and the comparison, a line for each difference', out[:3])
    await click('#export-menu-btn')
    items = await ev("[...document.querySelectorAll('#export-menu .qc-menu-item')].filter(b => !b.hidden).map(b => b.firstChild.textContent)")
    hint = await ev("$('export-compare-btn').dataset.hint")
    await until("!!document.activeElement.closest('#export-menu')")
    await key('ArrowUp')
    last = await ev('document.activeElement.id')
    await key('Escape')
    await click('#tab-btn-overview')
    await click('#export-menu-btn')
    fewer = await ev("$('export-compare-btn').hidden")
    await key('Escape')
    check(items == ['Excel workbook', 'Work list', 'Parameters', 'Data points', 'Files', 'Values out of date', 'Calculation cases', 'Comparison', 'Print', 'Copy a link to this view'] and last == 'export-link-btn' and hint.endswith('and now, a line for each difference') and fewer,
          'the menu has what there is to give, and its arrows go round', [items, last, hint, fewer])

    # 11. On paper: the view, with its filters in words, and nothing cut off at the right.
    async def sheets(tab):
        """The pages of the view on paper, each upright or across."""
        await ev(f"showTab('{tab}')")
        pdf = base64.b64decode((await page.send('Page.printToPDF', {'preferCSSPageSize': True, 'printBackground': False, 'paperWidth': 8.27, 'paperHeight': 11.69}))['data'])
        return ['across' if float(w) > float(h) else 'upright' for w, h in re.findall(rb'/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]', pdf)]
    if not page.safari:
        await ev("setFilter('reviewer', ['Alm'])")
        lies = [await sheets(tab) for tab in ('overview', 'rows', 'params')]
        noted = await ev("$('print-note').textContent")
        check(noted.startswith('Parameters, ') and noted.endswith('Showing only reviewer: Alm.'), 'a print says what it is of', noted)
        check([set(x) for x in lies] == [{'upright'}, {'across'}, {'across'}], 'the wide tables lie across the paper, the overview stands on it', lies)
        await ev("document.documentElement.dataset.theme = 'dark'")
        await page.send('Emulation.setEmulatedMedia', {'media': 'print', 'features': [{'name': 'prefers-color-scheme', 'value': 'dark'}]})
        await page.size(718, 1000)
        wide = {}
        for tab in ('overview', 'params', 'rows', 'files', 'cases', 'compare'):
            wide[tab] = await ev(f"(clearFilters(), showTab('{tab}'), Math.max(...[...document.querySelectorAll('.qc-view:not([hidden]) :is(table, .panel, .seg, p)')].filter(e => e.getClientRects().length).map(e => Math.round(e.getBoundingClientRect().right))) - 718)")
        check(max(wide.values()) <= 0, 'on A4 paper every view fits its width', wide)
        look = await ev("""(() => { showTab('params'); const th = document.querySelector('#params-head th'), of = (s, p) => { const e = document.querySelector(s); return !e || getComputedStyle(e).display === 'none' ? 'gone' : getComputedStyle(e)[p]; };
          return [of('header', 'display'), of('footer', 'display'), of('.qc-filters', 'display'), of('.qc-tabsbar', 'display'), of('#params-head .sort', 'display'), getComputedStyle(th, '::before').content, of('body', 'backgroundColor'), of('#params-body .id-btn', 'color'), of(':root', 'colorScheme')]; })()""")
        check(look == ['gone'] * 5 + ['"ID"', 'rgb(255, 255, 255)', 'rgb(22, 27, 34)', 'light'], 'without the page’s bars and buttons, its headings as text, dark on white in the dark theme too', look)
        await page.send('Emulation.setEmulatedMedia', {'media': '', 'features': [{'name': 'prefers-color-scheme', 'value': 'light'}]})
        await ev("document.documentElement.dataset.theme = 'light'")

    # 12. Every size: no sideways scroll, and what opens is inside the window.
    out_of = []
    for w, h, phone in ((320, 568, True), (360, 560, True), (375, 548, True), (390, 664, True), (667, 325, True), (844, 340, True), (768, 954, True), (1024, 700, False), (1100, 720, False), (1280, 720, False), (1600, 900, False), (1920, 1080, False)):
        await page.size(w, h, phone)
        for tab in ('overview', 'params', 'rows', 'files', 'cases', 'compare'):
            for card in ('false', 'true'):
                got = await ev(f"(() => {{ showTab('{tab}'); if ({card}) openParam(24); else closeCard(); return {WIDE}; }})()")
                if got[0] > got[1]:
                    out_of.append([w, h, tab, card, got])
        await ev("closeCard(); showTab('params')")
        popped = await ev("""(async () => {
          const bad = [], inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= document.documentElement.clientWidth + .5 && r.bottom <= innerHeight + .5 && r.height > 60; };
          for (const b of document.querySelectorAll('.qc-facet, #columns-btn, #export-menu-btn, #add-menu-btn, #notes-btn')) {
            b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            b.click();
            await new Promise((r) => setTimeout(r, 20));
            const pop = document.querySelector('.qc :popover-open');
            if (!pop || !inside(pop)) bad.push([b.textContent.trim(), pop && Object.values(pop.getBoundingClientRect().toJSON()).map(Math.round)]);
            pop?.hidePopover();
          }
          return bad; })()""")
        out_of += [[w, h, *b] for b in popped]
    check(not out_of, 'no sideways scroll, and every list and menu inside the window, at twelve sizes', out_of)
    await page.size(390, 664, True)
    marks = await ev("(() => { showTab('params'); const row = [...document.querySelectorAll('#params-body tr')].find(tr => tr.textContent.startsWith('silo.height')), mark = row.querySelector('.c-id > .sw').getBoundingClientRect(), own = getComputedStyle(row.querySelector('.c-id > .sw')).backgroundColor === getComputedStyle(row.querySelector('.badge .sw')).backgroundColor;"
                     " showTab('files'); filesPart = 'books'; render(); const bar = document.querySelector('#books-body .status-cell').getBoundingClientRect(); return [mark.width, own, mark.right < innerWidth, bar.right <= innerWidth]; })()")
    check(marks == [10, True, True, True], 'on a phone the status of a parameter and of a workbook is seen without a scroll sideways', marks)
    over = await ev("(() => { showTab('params'); openParam(24, { opener: true }); const r = $('card').getBoundingClientRect(); return [r.left, r.width === document.documentElement.clientWidth, document.activeElement.id]; })()")
    check(over == [0, True, 'card-title'], 'on a phone the panel is over the page, and has the keyboard', over)
    await click('#card-close')
    check(await ev("[$('card').hidden, document.activeElement.dataset.param]") == [True, '24'], 'and gives it back', await ev('document.activeElement.outerHTML'))
    await page.size(1280, 900)

    # 13. The full window, and a name for whoever hears the page.
    await click('.kvot-fullbtn')
    full = await ev("[document.documentElement.classList.contains('kvot-full'), getComputedStyle(document.querySelector('footer')).display, $('app').getBoundingClientRect().top < 20]")
    await click('.kvot-fullbtn')
    check(full == [True, 'none', True] and not await ev("document.documentElement.classList.contains('kvot-full')"), 'the page takes the full window, and leaves it', full)
    nameless = []
    for tab in () if page.safari else ('overview', 'params', 'rows', 'files', 'cases', 'compare'):
        await ev(f"(showTab('{tab}'), openParam(24))")
        for n in (await page.send('Accessibility.getFullAXTree'))['nodes']:
            role = n.get('role', {}).get('value')
            if not n.get('ignored') and role in ('button', 'checkbox', 'combobox', 'link', 'searchbox', 'textbox', 'tab', 'table', 'dialog', 'menuitem', 'image') and role != 'table' and not re.search(r'\w', n.get('name', {}).get('value', '')):
                nameless.append([tab, role, n.get('backendDOMNodeId')])
    check(not nameless, 'every button, field and picture has a name', nameless[:10])

    # 14. Lists longer than what is drawn of them.
    await long_lists(page, base, check)


if __name__ == '__main__':
    sys.exit(run(test))
