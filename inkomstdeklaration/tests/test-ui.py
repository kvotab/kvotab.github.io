"""inkomstdeklaration.html in a real browser, with real keys, presses and files.

    python3 inkomstdeklaration/tests/test-ui.py            every part
    python3 inkomstdeklaration/tests/test-ui.py falt filer  these only

The server and the browser it needs are described in driver.py. What the
amounts should be is worked out in the Node tests; here the page must show them,
follow what is typed and pressed, and make the files.
"""
import base64
import json
import os
import re
import sys
import zipfile
from io import BytesIO

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from driver import ORIGIN, made, run  # noqa: E402

FILE_BUTTONS = ('#sru-hamta', '#sru-hamta-info', '#sru-hamta-blanketter', '#sru-mapp')
CARDS = {'avstamning': '#sru-kort-avstamning', 'forslag': '#sru-kort-forslag', 'kontroll': '#sru-kort-kontroll', 'utfall': '#sru-kort-utfall', 'forain': '#sru-kort-forain'}
ALEX = ('640823', '3234')


def kr(n):
    """An amount as the page writes it."""
    return ('\u2212' if n < 0 else '') + f'{abs(n):,}'.replace(',', '\u00a0')


def box(code):
    return f'#sru-blad [data-kod="{code}"]:is(input, textarea, select)'


def book(declaration, period='2026P4', change=''):
    return made(f'X.sie({json.dumps(declaration)}, {json.dumps(period)}){change}')


def blanketter(declaration, period='2026P4', orgnr=None):
    """The file the page would make of an example."""
    who = f', orgnr: {json.dumps(orgnr)}' if orgnr else ''
    return made(f"""(() => {{ const b = SIE.las(X.sie('{declaration}', '{period}')); const w = A.medBok(A.nytt('INK2', '{period}', 'x'), b, SIE.konton(b), 'x');
      return S.blanketterSru(R.filblock(R.rakna(A.underlag(w, '2027-02-01'))), {{ ...w.ident{who}, datum: '20270201', tid: '100000' }}); }})()""")


INFO = made("S.infoSru({ orgnr: '556677-8899', namn: 'Byrån i Umeå AB', adress: 'Storgatan 1', postnr: '903 26', postort: 'Umeå', kontakt: 'Kim', email: 'kim@example.se', telefon: '090-10 00 00', datum: '20270201', tid: '100000' })")
ELSEWHERE = f"performance.getEntriesByType('resource').map(e => e.name).filter(u => /^http/.test(u) && !u.startsWith({json.dumps(ORIGIN)}))"


# ── The page, and the four examples ──────────────────────────────────────────

async def start(p, check):
    """An empty page: it says what to do first, and what cannot be done yet."""
    await p.load()
    check('its name', [await p.ev('document.title'), await p.ev("document.querySelector('header').innerText.includes('Inkomstdeklaration')")], ['Inkomstdeklaration — kvot ab', True])
    check('what to do first', [await p.shown('#sru-valj'), await p.shown('#sru-exempel'), await p.text('#sru-drop .sru-om-tom')],
          [True, True, 'Släpp bokföringen här, en SIE-fil ur bokföringsprogrammet.'])
    check('nothing that has nothing to say', [s for s in ('#sru-borja-om', '#sru-aterta', '#sru-besked', '#sru-kallor', '#sru-k1-rad', '#sru-ar-fel', '#sru-kort-utfall',
                                                          '#sru-kort-avstamning', '#sru-kort-forslag', '#sru-kort-forain', '#failureBanner') if await p.shown(s)], [])
    check('the last whole year', [await p.ev(f"document.querySelector('{s}').value") for s in ('#sru-deklaration', '#sru-ar-fran', '#sru-ar-till', '#sru-period')], ['INK2', '2026-01-01', '2026-12-31', '2026P4'])
    check('and when it is to be sent', await p.text('#sru-periodnot'), 'Inlämningen är öppen. Sista dag är 2027-08-02.')
    check('there are no files yet', [[await p.ev(f"document.querySelector('{s}').disabled") for s in FILE_BUTTONS], await p.text('#sru-klart')],
          [[True] * 4, 'Filerna görs av det som står på blanketterna. När de är ifyllda går filerna att hämta här.'])
    check('nor anything to remark on', await p.text(CARDS['kontroll']),
          'Avstämning och kontroll Det som inte stämmer, och det som är värt en titt, står här när bokföringen är inläst eller en blankett är ifylld.')
    check('the forms are there to be filled in by hand', await p.ev("[...document.querySelectorAll('.sru-flik b')].map(e => e.textContent)"), ['INK2', 'INK2R', 'INK2S'])
    await p.choose('#sru-deklaration', 'NE')
    check('for a person: a personal number and K1', [await p.text('#sru-orgnr-text'), await p.shown('#sru-k1-rad'), await p.ev("document.getElementById('sru-k1').checked"), await p.text('#sru-periodnot')],
          ['Personnummer', True, True, 'Inlämningen är öppen. Sista dag är 2027-05-03.'])
    await p.choose('#sru-period', '2026P2')
    check('the year follows the period', [await p.ev(f"document.getElementById('sru-ar-{s}').value") for s in ('fran', 'till')], ['2025-07-01', '2026-06-30'])
    check('nothing was asked of anybody else', await p.ev(ELSEWHERE), [])


async def exempel(p, check):
    """The examples: the page shows what the rules say, on every form."""
    names = {'INK2': (['INK2', 'INK2R', 'INK2S'], 'INK2R'), 'INK3': (['INK3R', 'INK3S'], 'INK3R'), 'INK4': (['INK4R', 'INK4S', 'INK4DU 1', 'INK4DU 2'], 'INK4R'), 'NE': (['NE'], 'NE')}
    for d, (tabs, first) in names.items():
        await p.load()
        await p.example(d)
        check(f'{d}: its forms, the accounts’ own in front', await p.ev("[[...document.querySelectorAll('.sru-flik b')].map(e => e.textContent), document.querySelector('.sru-flik[aria-selected=true] b').textContent]"), [tabs, first])
        check(f'{d}: the book it came from', [await p.text('#sru-kallor h3'), await p.shown('#sru-exempel'), await p.ev("document.getElementById('sru-valj').classList.contains('primar')")], ['exempel.se', False, False])
        want = json.loads(made(f"""JSON.stringify((() => {{ const V = require({json.dumps(os.path.join(os.environ.get('SRU_JS') or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'js'), 'sru-visa.js'))});
          const b = SIE.las(X.sie('{d}', '2026P4')), w = A.medBok(A.nytt('INK2', '2026P4', 'x'), b, SIE.konton(b), 'x'), r = R.rakna(A.underlag(w, '2027-02-01'));
          return r.block.map(b => Object.fromEntries([...b.falt].filter(([k, c]) => c.varde).map(([k, c]) => [k, V.visat(b.def.avKod.get(k), c)]))); }})())"""))
        got = []
        for t in tabs:
            await p.tab_named(t)
            got.append(await p.ev("Object.fromEntries([...document.querySelectorAll('#sru-blad .sru-tabell :is(input, select, textarea)[data-kod]')].map(e => [e.dataset.kod, e.type === 'checkbox' ? (e.checked ? 'X' : '') : e.value]).filter(([k, v]) => v))"))
        check(f'{d}: every row shows what the rules give, and no other', got, want)
        check(f'{d}: balanced, and the result the books’ own', await p.ev("[...document.querySelectorAll('.sru-avstamning > li')].slice(0, 2).map(e => e.className)"), ['ok', 'ok'])
        check(f'{d}: what is left before the files can be made', await p.text('#sru-klart'), 'Filerna kan inte skapas än. Det som fattas är postnummer och postort för den som skickar.')
    check('for NE: what goes into Inkomstdeklaration 1', await p.text(CARDS['forain']), 'För in på Inkomstdeklaration 1 Filen innehåller bara bilagan. De här beloppen skriver du själv på Mina sidor eller på pappret. '
          f'10.1 Överskott av aktiv näringsverksamhet enskild {kr(365200)}')
    check('nothing was asked of anybody else', await p.ev(ELSEWHERE), [])


async def forslag(p, check):
    """The suggestions: ticked, they are on the row; unticked, they are gone."""
    await p.load()
    await p.example('INK2')
    ids = ['7653:6072', '7653:6982', '7754:8314', '8026:2893', '7654:schablon', '7132:7412']
    check('as many as the button says', [await p.text('#sru-genvagar button:nth-child(2)'), await p.ev("document.querySelectorAll('.sru-forslag input').length")], ['6 förslag', 6])
    for i in ids:
        await p.press(f'[id="fs-{i}"]')
        await p.need(f'{i} ticked', f"document.getElementById('fs-{i}').checked")
    check('the taxable result and the tax', await p.ev("[...document.querySelectorAll('.sru-utfall dd')].slice(0, 5).map(e => e.textContent)"), [kr(211608), kr(66045), kr(277653), kr(57195), kr(8733)])
    check('everything goes together', await p.ev("[...document.querySelectorAll('.sru-avstamning > li')].map(e => e.className)"), ['ok'] * 4)
    check('and there is nothing left to suggest', await p.ev("[...document.querySelectorAll('#sru-genvagar button')].map(e => e.textContent.trim().replace(/^[✓!✕]/, ''))"), ['Avstämt', '1 fel'])
    await p.press('.sru-forslag .sru-lank[data-kod="7653"]')
    await p.need('the row it goes to', "document.activeElement.id === 'f-b3-7653'")
    check('the amount is on its row', [await p.field('7653'), await p.row('7653', 's')], [kr(7500), 'Förslag'])
    await p.press('#sru-blad .sru-mer[data-kod="7653"]')
    await p.need('the row folded out', "!!document.querySelector('#mer-b3-7653')")
    await p.press('#mer-b3-7653 [data-on-click="sru:forslag-bort"]')
    check('taken away from the row, it is unticked beside it', [await p.until("document.getElementById('fs-7653:6072').checked", False), await p.field('7653')], [False, kr(3000)])
    await p.write(box('7653'), '1')
    check('with a value of one’s own there, it says why it cannot be ticked', [await p.ev("document.getElementById('fs-7653:6072').disabled"), await p.text('.sru-forslag[data-nyckel="fs-INK2S:7653"] p')],
          [True, 'Raden har ett eget värde, så förslaget räknas inte med. Ta bort värdet för att använda det.'])

    await p.load()
    await p.example('NE')
    check('for a person’s fees, one of two', await p.ev("[...document.querySelectorAll('.sru-forslag input[type=radio]')].map(e => e.id)"), ['fs-7714:25', 'fs-7714:10'])
    await p.press('[id="fs-7714:10"]')
    await p.press('[id="fs-7714:25"]')
    check('the last one pressed is the one', [await p.until("document.getElementById('fs-7714:25').checked"), await p.ev("document.getElementById('fs-7714:10').checked"), await p.field('7714'), await p.work('Object.keys(d.godtagna)')],
          [True, False, kr(91300), ['7714:25']])
    await p.press('.sru-forslag [data-on-click="sru:forslag-inget"]')
    check('or none', [await p.until("document.getElementById('fs-7714:25').checked", False), await p.field('7714'), await p.work('d.godtagna')], [False, '', {}])


# ── Writing on the forms ─────────────────────────────────────────────────────

async def falt(p, check):
    """The fields: typed in with the keyboard, while everything else follows."""
    await p.load()
    await p.example('INK2')
    row = box('7410')
    await p.ev(f"""document.querySelector('{row}').__same = 1;
      window.__gone = 0; new MutationObserver(l => {{ for (const m of l) for (const n of m.removedNodes) if (n.nodeType === 1 && n.matches('tbody, tr, input')) window.__gone++; }})
        .observe(document.getElementById('sru-blad'), {{ childList: true, subtree: true }})""")
    await p.write(row, '2000000', leave=False)
    check('while it is typed, it stands as typed', [await p.field('7410'), await p.ev(f"document.activeElement === document.querySelector('{row}') && document.activeElement.__same")], ['2000000', 1])
    check('no row and no field is drawn anew', await p.ev('window.__gone'), 0)
    check('the reconciliation follows at once, and says which row you wrote yourself', [await p.text('.sru-avstamning > li:nth-child(2) b'), await p.text('.sru-avstamning > li:nth-child(2) p')],
          [f'skillnad {kr(-150000)}', 'Du har själv skrivit 3.1.'])
    await p.key('Tab')
    check('left, it is written with spaces, as a value of one’s own', [await p.until(f"document.querySelector('{row}').value", kr(2000000)), await p.row('7410', 's')], [kr(2000000), 'Eget värde'])
    await p.write(row, '12', leave=False)
    await p.key('Escape')
    check('Escape puts back what stood there', [await p.field('7410'), await p.work('d.block[1].egna'), await p.ev('getSelection().toString().length > 0 || document.activeElement.selectionEnd > document.activeElement.selectionStart')],
          [kr(2000000), {'7410': kr(2000000)}, True])
    await p.press('#sru-blad .sru-mer[data-kod="7410"]')
    check('folded out: what it would have been, and the account', [await p.until("!!document.querySelector('#mer-b2-7410')"), f'Uträknat är det {kr(1850000)}.' in (await p.text('#mer-b2-7410')), await p.ev("document.querySelector('#mer-b2-7410 .kto').textContent")],
          [True, True, '3001'])
    await p.press('#mer-b2-7410 [data-on-click="sru:aterstall"]')
    check('and back to it', [await p.until(f"document.querySelector('{row}').value", kr(1850000)), await p.work('d.block[1].egna'), await p.row('7410', 's')], [kr(1850000), {}, '1 konto'])

    # What cannot be read
    await p.write(row, '12x', leave=False)
    check('an amount half typed is not a fault yet', [await p.ev(f"document.querySelector('{row}').getAttribute('aria-invalid')"), await p.ev("document.querySelector('#fel-b2-7410')")], [None, None])
    remarks = "['inget belopp', 'postnummer'].map(t => document.querySelector('.sru-noter').textContent.includes(t))"
    check('nor remarked on, while the other remarks stay', await p.ev(remarks), [False, True])
    await p.key('Tab')
    check('until it is left', await p.until(remarks, [True, True]), [True, True])
    check('left, it is', [await p.until(f"document.querySelector('{row}').getAttribute('aria-invalid')", 'true'), await p.field('7410'), bool(await p.text('#fel-b2-7410')), await p.text('.sru-flik[aria-selected=true] i')],
          ['true', '12x', True, '1'])
    await p.write('#lev-postnr', '75334')
    await p.write('#lev-postort', 'Uppsala')
    check('and the files say so', await p.text('#sru-klart'), 'Filerna går att hämta, men Skatteverket avvisar dem så länge ett fel är kvar i kontrollen.')
    await p.press('.sru-noter li.fel button')
    check('the remark leads to the row', await p.until('document.activeElement.id', 'f-b2-7410'), 'f-b2-7410')
    await p.ev('document.activeElement.select()')
    await p.key('Backspace')
    await p.key('Tab')
    check('emptied, the row is empty and not what the books say', [await p.until(f"document.querySelector('{row}').value", ''), await p.row('7410', 's'), await p.work('d.block[1].egna')], ['', 'Tömd', {'7410': ''}])

    # From row to row
    await p.press(box('7411'))
    order = await p.ev("[...document.querySelectorAll('#sru-blad .sru-tabell td.b input')].map(e => e.dataset.kod)")
    at = order.index('7411')
    seen = []
    for k, shift in (('Enter', False), ('ArrowDown', False), ('ArrowUp', False), ('Enter', True), ('Enter', True)):
        await p.key(k, shift)
        seen.append(await p.ev('document.activeElement.dataset.kod'))
    check('Enter and the arrows go from row to row', seen, [order[at + 1], order[at + 2], order[at + 1], order[at], order[at - 1]])

    # Folding out by pressing anywhere on the row
    await p.press('#sru-blad tr.sru-rad[data-kod="7513"] td.k')
    check('a press on the row folds it out', [await p.until("!!document.querySelector('#mer-b2-7513')"), await p.ev("document.querySelector('.sru-mer[data-kod=\"7513\"]').getAttribute('aria-expanded')"), await p.ev("document.querySelectorAll('#mer-b2-7513 .sru-delkonton tr').length")], [True, 'true', await p.ev("KVOT_SRU_UI.resultat.koppling.konton.filter(k => k.saldo && k.kod === '7513').length")])
    await p.press(box('7513'))
    check('a press in the field does not fold it in', await p.shown('#mer-b2-7513'))
    await p.press('#sru-blad .sru-mer[data-kod="7513"]')
    check('its name does', await p.until("!!document.querySelector('#mer-b2-7513')", False), False)

    # Yes and No
    await p.tab_named('INK2S')
    await p.press('#f-b3-8040')
    await p.press('#f-b3-8041')
    check('Yes and No shut each other out', [await p.until("document.getElementById('f-b3-8040').checked", False), await p.ev("document.getElementById('f-b3-8041').checked"), await p.work('d.block[2].egna')], [False, True, {'8041': 'X'}])
    await p.press('#f-b3-8041')
    check('and neither is an answer that is missing', [await p.until("document.getElementById('f-b3-8041').checked", False), await p.work('d.block[2].egna')], [False, {}])

    # On NE the capital is worked out from the debts further down. With only the filled rows shown, its row goes when the debt does.
    await p.load()
    await p.choose('#sru-deklaration', 'NE')
    debt = box('7380')
    await p.write(debt, '700')
    await p.press('#sru-ifyllda')
    rows = "[...document.querySelectorAll('#sru-blad .sru-rad')].map(e => e.dataset.kod)"
    dates = ['7011', '7012']
    await p.need('the filled rows', rows, [*dates, '7300', '7380'])
    await p.write(debt, '', leave=False)
    seen = [await p.until(rows, [*dates, '7380'])]
    await p.type('900')
    check('a row that comes and goes above the one that is written in takes no key from it', [*seen, await p.until(rows, [*dates, '7300', '7380']), await p.field('7380'), await p.field('7300')], [[*dates, '7380'], [*dates, '7300', '7380'], '900', kr(-900)])

    # INK3R has two amounts on each row, and beside an empty second one the button that copies the first. It goes at the first key.
    await p.load()
    await p.example('INK3')
    second = box('8771')
    got = []
    for rows in ('all', 'the filled', 'those searched for'):
        if rows == 'the filled':
            await p.press('#sru-ifyllda')
        elif rows != 'all':
            await p.press('#sru-ifyllda')
            await p.press('#sru-sok')
            await p.type('8771')
        await p.need(f'the button, with {rows} rows shown', "!!document.querySelector('#sru-blad .sru-lika[data-kod=\"8571\"], #sru-blad .sru-lika + [data-kod=\"8771\"]')")
        await p.write(second, '120000', leave=False)
        got.append([await p.field('8771'), await p.ev(f"document.activeElement === document.querySelector('{second}')"), await p.ev("(KVOT_SRU_UI.filerna().blanketter.match(/#UPPGIFT 8771 .*/) || [''])[0].trim()")])
        await p.write(second, '')
    check('a button that goes from beside the field takes no key from it', got, [['120000', True, '#UPPGIFT 8771 120000']] * 3)
    check('and the field one writes in is never moved, in whatever order the rest comes', await p.ev(ORDERS), [[['bac', True], ['cab', True], ['b', True], ['.b.a', True], ['acb', True], ['b', True], ['a.cb.', True]], 0])


#: Some things with names and some without, put in one order after another while one of them has the keyboard.
ORDERS = """(() => {
  const host = document.body.appendChild(document.createElement('div'));
  const draw = (order) => KVOT_SRU_DOM.byt(host, [...order].map(k => (k === '.' ? '<i>x</i>' : `<input data-nyckel="${k}">`)).join(''));
  draw('.ab.c');
  const b = host.querySelector('[data-nyckel=b]');
  let left = 0;
  b.focus();
  b.addEventListener('blur', () => left++);
  const got = ['bac', 'cab', 'b', '.b.a', 'acb', 'b', 'a.cb.'].map(order => { draw(order); return [[...host.children].map(e => e.dataset.nyckel || '.').join(''), document.activeElement === b]; });
  const result = [got, left];
  host.remove();
  return result;
})()"""


#: Lists that are not as tall as the text field beside them, or too low to be hit.
UNEVEN = """(h => [...[['#sru-deklaration', '#sru-orgnr'], ['#sru-period', '#sru-orgnr'], ['#sru-blad td.skriv > select', '#sru-blad td.skriv > input[type=text]']]
    .map(pair => pair.map(s => h(document.querySelector(s)))).filter(([list, field]) => list && Math.abs(list - field) > 1),
  ...[...document.querySelectorAll('#sru select')].filter(e => e.checkVisibility() && h(e) < 24).map(e => [e.id, h(e)])])(e => e && e.getBoundingClientRect().height)"""


async def andra(p, check):
    """The fields that are not amounts: numbers, letters, countries, dates and boxes."""
    await p.load()
    await p.example('INK2')
    await p.choose('#sru-lagg-till', 'FRI')
    await p.need('the letter', "!!document.querySelector('#sru-blad textarea')")
    await p.press('#sru-blad textarea')
    await p.type('Se punkt 4.13.')
    await p.key('Enter')
    await p.type('Rad två')
    # A line break is two of the 4,000 signs: it is written \\n in the file.
    check('a letter has lines', [await p.field('99'), await p.until("/^23 tecken/.test(document.querySelector('.sru-brev p').textContent)")], ['Se punkt 4.13.\nRad två', True])
    await p.choose('#sru-lagg-till', 'K10')
    await p.need('K10', f"!!document.querySelector('{box('4530')}')")
    await p.write(box('4530'), '5599999991')
    check('a company’s number is written with its dash', await p.until(f"document.querySelector('{box('4530')}').value", '559999-9991'), '559999-9991')
    await p.write(box('4530'), '559999-9992')
    check('and one digit wrong is a fault', [await p.until(f"document.querySelector('{box('4530')}').getAttribute('aria-invalid')", 'true'), 'ontrollsiffra' in (await p.text('#fel-b5-4530'))], ['true', True])
    await p.choose('#sru-lagg-till', 'K2')
    await p.need('K2', f"!!document.querySelector('{box('3863')}')")
    check('the countries, in Swedish and in order', await p.ev(f"(o => [o.length > 25, o.includes('Tyskland'), JSON.stringify(o.slice(1)) === JSON.stringify(o.slice(1).sort((a, b) => a.localeCompare(b, 'sv')))])([...document.querySelector('{box('3863')}').options].map(x => x.textContent))"), [True, True, True])
    await p.choose(box('3863'), 'DE')
    check('one of them chosen', [await p.work("d.block.find(b => b.namn === 'K2').egna"), await p.field('3863')], [{'3863': 'DE'}, 'DE'])
    await p.press('.sru-flik:first-child')
    await p.tab_named('K2')
    check('is still chosen when the form is shown again', await p.field('3863'), 'DE')
    check('a list is as tall as the fields beside it', await p.ev(UNEVEN), [])

    # The year
    await p.write('#sru-ar-till', '20260630')
    check('a year’s last day, typed as digits, moves the period', [await p.until("document.getElementById('sru-ar-till').value", '2026-06-30'), await p.ev("document.getElementById('sru-period').value")], ['2026-06-30', '2026P2'])
    await p.write('#sru-ar-till', '2026-06-31')
    check('a day there is none stands until it is put right', [await p.until("document.getElementById('sru-ar-till').getAttribute('aria-invalid')", 'true'), await p.ev("document.getElementById('sru-ar-till').value"), await p.text('#sru-ar-fel')],
          ['true', '2026-06-31', 'Skriv datumet som 2026-12-31.'])
    await p.write('#sru-namn', 'Nytt namn AB')
    check('also when something else is written', [await p.ev("document.getElementById('sru-ar-till').value"), await p.shown('#sru-ar-fel')], ['2026-06-31', True])
    await p.write('#sru-ar-till', '2026-12-31')
    check('and then it is right', [await p.until("document.getElementById('sru-ar-till').hasAttribute('aria-invalid')", False), await p.shown('#sru-ar-fel'), await p.ev("document.getElementById('sru-period').value")], [False, False, '2026P4'])

    # The limits
    await p.tab_named('INK2R')
    await p.press('#sru-blad .sru-mer[data-kod="7525"]')
    limit = json.loads(made("""JSON.stringify((() => { const b = SIE.las(X.sie('INK2', '2026P4')), w = A.medBok(A.nytt('INK2', '2026P4', 'x'), b, SIE.konton(b), 'x'), r = R.rakna(A.underlag(w, '2027-02-01'));
      return r.hogst(r.block[1], '7525').belopp; })())"""))
    check('folded out, a row with a limit says what it is now', [limit > 60000, await p.until(f"document.querySelector('#mer-b2-7525').innerText.includes('Gränsen är nu {kr(limit)}.')")], [True, True])

    await p.load()
    await p.example('NE')
    await p.press('#sru-k1')
    await p.press('#sru-blad .sru-mer[data-kod="7704"]')
    help_ = "(/överstiger (.*) kronor/.exec((document.querySelector('#mer-b1-7704') || {}).textContent) || [])[1]"
    limits = [await p.until(help_, '15 000')]
    await p.choose('#sru-period', '2025P4')
    check('the help on a row is that of its year', [*limits, await p.until(help_, '11 000')], ['15 000', '11 000'])
    await p.choose('#sru-period', '2026P4')
    check('without K1 the box for it is ticked on the form', [await p.until("document.querySelector('#f-b1-7023').checked"), await p.row('7023', 's') if await p.shown('#f-b1-7023') else None], [True, 'Underlaget'])


async def kontona(p, check):
    """The accounts and their rows, and moving one."""
    await p.load()
    await p.example('INK2')
    check('the one that BAS leaves open', [await p.ev("[...document.querySelectorAll('#sru-konton .kto')].map(e => e.textContent)"), '1 konto att titta på.' in (await p.text('.sru-konton-huvud p'))], [['4010'], True])
    await p.press('#sru-konton [data-on-click="sru:alla-konton"]')
    count = await p.ev("KVOT_SRU_UI.resultat.koppling.konton.filter(k => k.saldo).length")
    check('all of them', [await p.until("document.querySelectorAll('#sru-konton tbody tr').length", count), count > 20], [count, True])
    before = [await p.field('7511'), await p.field('7512')]
    await p.choose('#konto-4010-l', '7512')
    check('moved from goods to trade goods', [before, await p.until(f"document.querySelector('{box('7511')}').value", ''), await p.field('7512'), await p.ev("document.getElementById('konto-4010-l').value"), 'Alla är avgjorda.' in (await p.text('.sru-konton-huvud p'))],
          [[kr(640000), ''], '', kr(640000), '7512', True])
    await p.choose('#konto-6110-l', '-')
    check('one left out is missed', [await p.until("document.querySelectorAll('.sru-avstamning > li')[1].className", 'fel'), 'Du har räknat bort konto 6110.' in (await p.text('.sru-avstamning > li:nth-child(2)'))], ['fel', True])
    await p.choose('#konto-6110-l', '')
    check('and put back', await p.until("document.querySelectorAll('.sru-avstamning > li')[1].className", 'ok'), 'ok')
    await p.press('#sru-blad .sru-mer[data-kod="7512"]')
    await p.need('the row folded out', "!!document.querySelector('#mer-b2-7512 .sru-flytta')")
    await p.choose('#mer-b2-7512 .sru-flytta', '')
    check('also from the row itself', [await p.until(f"document.querySelector('{box('7511')}').value", kr(640000)), await p.work('d.kontoval')], [kr(640000), {}])

    # Another declaration, and back
    await p.choose('#konto-4010-l', '7512')
    await p.press('[id="fs-7653:6072"]')
    await p.need('a suggestion accepted', "KVOT_SRU_UI.arbete.godtagna['7653:6072']")
    await p.choose('#sru-deklaration', 'INK4')
    check('another declaration: the rows chosen and the suggestions accepted are gone, and that can be undone', [await p.until('KVOT_SRU_UI.arbete.deklaration', 'INK4'), await p.work('[d.kontoval, d.godtagna]'), await p.text('#sru-besked-text'), await p.shown('#sru-angra')],
          ['INK4', [{}, {}], 'Blanketterna är utbytta mot dem för den valda deklarationen.', True])
    await p.press('#sru-angra')
    check('and is as it was', [await p.until('KVOT_SRU_UI.arbete.deklaration', 'INK2'), await p.work('[d.kontoval, d.godtagna]'), await p.ev("document.getElementById('sru-deklaration').value")], ['INK2', [{'4010': '7512'}, {'7653:6072': True}], 'INK2'])

    # A file that says something else than BAS
    sie = book('INK2', change=".replace('#KONTO 6110', '#SRU 6110 7514\\r\\n#KONTO 6110').replace('#KONTO 5010', '#SRU 5010 7511\\r\\n#KONTO 5010')")
    await p.load()
    await p.open(p.file('bok.se', sie))
    await p.need('the file read', '!!KVOT_SRU_UI.arbete.bok')
    asked = await p.ev("[...document.querySelectorAll('#sru-konton [data-on-click=\"sru:folj\"]')].map(e => e.dataset.konto)")
    check('where the file says another row, one can follow it', len(asked) >= 1, True)
    konto = asked[0]
    code = await p.ev(f"document.querySelector('#sru-konton [data-konto=\"{konto}\"][data-on-click=\"sru:folj\"]').dataset.kod")
    await p.press(f'#sru-konton [data-konto="{konto}"][data-on-click="sru:folj"]')
    check('and then it is one’s own choice', [await p.until('KVOT_SRU_UI.arbete.kontoval', {konto: code}), await p.ev(f"document.getElementById('konto-{konto}-l').value")], [{konto: code}, code])

    await p.press('#sru-kallor [data-on-click="sru:ta-bort-fil"]')
    check('the book taken away', [await p.until('KVOT_SRU_UI.arbete.bok', None), await p.text('#sru-besked-text'), await p.text('#sru-konton'), await p.shown('#sru-kallor')], [None, 'Bokföringen är borttagen. Det du har skrivit själv är kvar.', '', False])
    await p.press('#sru-angra')
    check('and put back again', [await p.until('!!KVOT_SRU_UI.arbete.bok'), await p.shown('#sru-besked'), await p.work('d.kontoval')], [True, False, {konto: code}])


# ── The forms and the panel ──────────────────────────────────────────────────

async def flikar(p, check):
    """The row of forms: by keyboard, more of them, fewer, and for somebody else."""
    await p.load()
    await p.example('INK4')
    await p.press('.sru-flik[aria-selected=true]')
    seen = []
    for k in ('ArrowRight', 'End', 'ArrowRight', 'ArrowLeft', 'Home'):
        await p.key(k)
        seen.append(await p.ev("[document.activeElement.querySelector('b').textContent, document.activeElement.getAttribute('aria-selected'), document.querySelectorAll('.sru-flik[tabindex=\"0\"]').length].join(' ')"))
    check('arrows, Home and End, round the ends', seen, ['INK4S true 1', 'INK4DU 2 true 1', 'INK4R true 1', 'INK4DU 2 true 1', 'INK4R true 1'])
    check('one form is the one shown, by name', await p.ev("[document.getElementById('sru-blad').getAttribute('aria-labelledby'), document.querySelector('.sru-flik[aria-selected=true]').id]"), ['flik-b1', 'flik-b1'])

    await p.choose('#sru-lagg-till', 'INK4DU')
    check('a third partner, after the second', [await p.until("[...document.querySelectorAll('.sru-flik b')].map(e => e.textContent)", ['INK4R', 'INK4S', 'INK4DU 1', 'INK4DU 2', 'INK4DU 3']), await p.ev("document.querySelector('.sru-flik[aria-selected=true] b').textContent"), await p.ev("document.getElementById('sru-lagg-till').value")],
          [['INK4R', 'INK4S', 'INK4DU 1', 'INK4DU 2', 'INK4DU 3'], 'INK4DU 3', ''])
    await p.write(box('8100'), '640823-3234')
    await p.press('#sru-blad [data-on-click="sru:ta-bort-blankett"]')
    check('taken away', [await p.until("document.querySelectorAll('.sru-flik').length", 4), await p.text('#sru-besked-text'), await p.ev("document.querySelector('.sru-flik[aria-selected=true] b').textContent")], [4, 'INK4DU 3 är borttagen.', 'INK4DU 2'])
    await p.press('#sru-angra')
    check('and back, as it was and in front', [await p.until("document.querySelectorAll('.sru-flik').length", 5), await p.ev("document.querySelector('.sru-flik[aria-selected=true] b').textContent"), await p.field('8100')], [5, 'INK4DU 3', '19640823-3234'])
    for _ in range(5):
        await p.press('#sru-blad [data-on-click="sru:ta-bort-blankett"]')
    check('all of them taken away', [await p.until("document.querySelectorAll('.sru-flik').length", 0), await p.text('#sru-blad')], [0, 'Inga blanketter är valda. Lägg till en med listan ovanför.'])
    await p.choose('#sru-lagg-till', 'INK4R')
    check('and one put there again has the books’ amounts', [await p.until("document.querySelectorAll('.sru-flik').length", 1), await p.field('7281') != ''], [1, True])

    # For somebody else
    await p.load()
    await p.example('INK2')
    await p.choose('#sru-lagg-till', 'K10')
    await p.need('K10', f"!!document.querySelector('{box('4530')}')")
    await p.write(box('4530'), '559999-9991')
    check('a person’s form in a company’s declaration is remarked on', 'K10 lämnas av en person, men numret är ett organisationsnummer.' in await p.text(CARDS['kontroll']))
    await p.press('#sru-blad [data-on-click="sru:annan"]')
    check('for somebody else: the number at once', await p.until('document.activeElement.id', 'blad-orgnr'), 'blad-orgnr')
    await p.type('640823-32')
    check('no fault while it is typed', await p.shown('.sru-annan .sru-radfel'), False)
    await p.key('Tab')
    check('but when it is left', await p.until("!!document.querySelector('.sru-annan .sru-radfel')"), True)
    await p.write('#blad-orgnr', '640823-3234')
    await p.write('#blad-namn', 'Kim Ek')
    check('a whole number is right, and the remark is gone', [await p.until("!!document.querySelector('.sru-annan .sru-radfel')", False), 'K10 lämnas av en person' in await p.text(CARDS['kontroll']), await p.work('d.block[3].ident')], [False, False, {'orgnr': '640823-3234', 'namn': 'Kim Ek'}])
    await p.write('#blad-namn', 'Kim #1')
    said = "[...document.querySelectorAll('.sru-noter button')].findIndex(e => e.textContent.includes('K10 avser får inte innehålla tecknet #')) + 1"
    await p.need('a remark on the name', f'{said} > 0')
    await p.press(f'.sru-noter li:nth-child({await p.ev(said)}) button')
    check('a name the files cannot have is remarked on, and the remark leads to it', await p.until('document.activeElement.id', 'blad-namn'), 'blad-namn')
    await p.press('#sru-blad [data-on-click="sru:annan-bort"]')
    check('and the declaration’s own again', [await p.until("!!document.querySelector('.sru-annan')", False), await p.work('d.block[3].ident')], [False, None])


async def panel(p, check):
    """Searching, the rows that are filled in, and the links from beside."""
    await p.load()
    await p.example('INK2')
    rows = "document.querySelectorAll('#sru-blad .sru-rad').length"
    every = await p.ev(rows)
    await p.press('#sru-ifyllda')
    filled = await p.ev("[...KVOT_SRU_UI.resultat.block[1].falt.values()].filter(c => c.varde).length")
    check('only the rows that are filled in', [await p.until(rows, filled), filled < every], [filled, True])
    await p.press('#sru-ifyllda')
    await p.press('#sru-sok')
    await p.type('6072')
    check('a search for an account that is on another form', [await p.until(rows, 1), await p.ev("document.querySelector('#sru-blad .sru-rad').dataset.kod")], [1, '7513'])
    await p.ev("document.getElementById('sru-sok').select()")
    await p.type('4.3c')
    check('and for a point that is', await p.until("(document.querySelector('.sru-tomt') || {}).textContent || ''", 'Ingen rad på INK2R har det du söker. INK2S har 1 rad.'), 'Ingen rad på INK2R har det du söker. INK2S har 1 rad.')
    await p.press('#sru-blad [data-on-click="sru:sok-dar"]')
    check('leads there, with the search', [await p.until("document.querySelector('.sru-flik[aria-selected=true] b').textContent", 'INK2S'), await p.ev("[document.getElementById('sru-sok').value, document.activeElement.id]"), await p.ev(rows)], ['INK2S', ['4.3c', 'sru-sok'], 1])
    await p.tab_named('INK2R')
    check('another form begins without it', [await p.ev("document.getElementById('sru-sok').value"), await p.ev(rows)], ['', every])

    await p.press('.sru-utfall .sru-lank')
    check('a line beside leads to its row, on whatever form', await p.until("[document.querySelector('.sru-flik[aria-selected=true] b').textContent, document.activeElement.id].join(' ')", 'INK2S f-b3-7650'), 'INK2S f-b3-7650')
    await p.press('#sru-blad .sru-mer[data-kod="7650"]')
    await p.press('#mer-b3-7650 [data-on-click="sru:ga"]')
    check('and so does the row it is carried from', await p.until("[document.querySelector('.sru-flik[aria-selected=true] b').textContent, document.activeElement.id].join(' ')", 'INK2R f-b2-7450'), 'INK2R f-b2-7450')
    check('in sight', await p.ev("(r => r.top > 0 && r.bottom < innerHeight)(document.activeElement.getBoundingClientRect())"), True)

    await p.write('#lev-postnr', '75334')
    await p.write('#lev-postort', 'Uppsala')
    await p.ev("document.querySelector('.sru-skicka details').open = true")
    await p.write('#lev-email', 'inte en adress')
    await p.ev("document.querySelector('.sru-skicka details').open = false")
    text = "[...document.querySelectorAll('.sru-noter button')].find(e => /post/.test(e.textContent))"
    await p.need('a remark on the address', f'!!({text})')
    await p.press('.sru-noter li:nth-child(' + str(await p.ev(f"[...document.querySelectorAll('.sru-noter button')].indexOf({text}) + 1")) + ') button')
    check('a remark on a field that is folded in opens it', [await p.until('document.activeElement.id', 'lev-email'), await p.ev("document.querySelector('.sru-skicka details').open")], ['lev-email', True])
    await p.press('#sru-genvagar button:last-child')
    check('the buttons over the sheet lead to what they count', await p.until("(r => r.top >= 0 && r.top < innerHeight)(document.getElementById('sru-kort-kontroll').getBoundingClientRect())"), True)

    # A file that is only half of what it should be: a remark for each thing, more than there is room for
    await p.load()
    await p.open(p.file('BLANKETTER.SRU', (blanketter('INK2') + '').replace('#UPPGIFT 7410', '#UPPGIFT 9999 1\r\n#UPPGIFT 7410').replace('#UPPGIFT 7281 541008', '#UPPGIFT 7281 -5').encode('latin-1')))
    await p.need('the file opened', "KVOT_SRU_UI.arbete.ident.namn", 'Exempelbolaget AB')
    await p.press('#sru-blad [data-on-click="sru:ta-bort-blankett"]')
    for f in ('N9', 'N8', 'N7'):
        await p.choose('#sru-lagg-till', f)
        await p.need(f, "document.querySelector('.sru-flik[aria-selected=true] b').textContent", f)
    some = "document.querySelectorAll('.sru-noter li').length"
    check('eight remarks at first', await p.ev(some), 8)
    await p.press('#sru-kort-kontroll [data-on-click="sru:alla-noter"]')
    check('and all of them when asked for', [await p.until(f'{some} > 8'), await p.text('#sru-kort-kontroll > .sru-lank')], [True, 'Visa färre'])

    async def follow(words):
        n = await p.ev(f"[...document.querySelectorAll('.sru-noter button')].findIndex(e => e.textContent.includes({json.dumps(words)})) + 1")
        await p.need(f'a remark: {words}', 'true', bool(n))
        await p.press(f'.sru-noter li:nth-child({n}) button')
    here = "[document.querySelector('.sru-flik[aria-selected=true] b').textContent, document.activeElement.id || document.activeElement.textContent]"
    seen_ = "(e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })"
    await follow('INK2 saknas eller är tom')
    check('a form missing: to the list of forms', [await p.until("document.activeElement.id", 'sru-lagg-till'), await p.ev(f"{seen_}(document.activeElement)")], ['sru-lagg-till', True])
    await follow('fältkoden 9999')
    check('a code that is not on the form: to the button that takes it away', await p.until(here, ['INK2R', 'Ta bort']), ['INK2R', 'Ta bort'])
    await p.key('Enter')
    check('and it is gone', await p.until("KVOT_SRU_UI.arbete.block.some(b => '9999' in b.egna)", False), False)
    await follow('N8 är tom')
    check('an empty form: to it', [await p.until(here + '[0]', 'N8'), await p.until(f"{seen_}(document.getElementById('sru-blad'))")], ['N8', True])
    await follow('Balansräkningen går inte ihop')
    check('what does not go together: to the reconciliation, with its form in front', [await p.until(here + '[0]', 'INK2R'), await p.until(f"{seen_}(document.getElementById('sru-kort-avstamning'))")], ['INK2R', True])
    await p.write(box('7410'), '12x', leave=False)
    at = "[...document.querySelectorAll('.sru-noter button')].map(e => e.textContent)"
    question = next((i + 1 for i, t in enumerate(await p.ev(at)) if 'en fråga är obesvarad' in t), 0)
    await p.need('a remark on a question, after where the fault will be', 'true', question > 1)
    await p.press(f'.sru-noter li:nth-child({question}) button')
    check('pressed straight from a field with a fault in it, a remark leads to where it said', await p.until('document.activeElement.id', 'f-b3-8040'), 'f-b3-8040')
    check('and the fault left behind is remarked on', await p.until(f"{at}.some(t => t.includes('inget belopp'))"), True)
    n = await p.ev(f"{at}.findIndex(t => t.includes('inget belopp')) + 1")
    await p.ev(f"document.querySelector('.sru-noter li:nth-child({n}) button').focus()")
    await p.key('Enter')
    check('with the keyboard it is the list as it stands', await p.until('document.activeElement.id', 'f-b2-7410'), 'f-b2-7410')
    await p.choose('#sru-period', '2027P2')
    await follow('Skatteverket tar emot filer för 2027P2')
    check('the period: to it', await p.until('document.activeElement.id', 'sru-period'), 'sru-period')
    await p.press('#sru-kort-kontroll [data-on-click="sru:alla-noter"]')
    check('and fewer again', await p.until(some, 8), 8)

    await p.load()
    await p.open(p.file('bok.se', book('INK2', change=".replace('#UB 0 1930', '#UB 0 1300 5000.00\\r\\n#UB 0 1930')")))
    await p.need('the file read', '!!KVOT_SRU_UI.arbete.bok')
    await follow('Konto 1300 har ingen rad')
    check('an account without a row: to its list of rows', [await p.until('document.activeElement.id', 'konto-1300-l'), await p.ev(f'{seen_}(document.activeElement)')], ['konto-1300-l', True])
    await p.choose('#konto-1300-l', '7233')
    check('and given one there, it is on it', [await p.until("document.querySelectorAll('#sru-konton tr.fel').length", 0), await p.field('7233')], [0, kr(5000)])

    # INK3R has two amounts on each row
    await p.load()
    await p.example('INK3')
    empty = "[...document.querySelectorAll('#sru-blad .sru-lika')].length"
    first = await p.ev(empty)
    code = await p.ev("document.querySelector('#sru-blad .sru-lika').dataset.kod")
    await p.press(f'#sru-blad .sru-lika[data-kod="{code}"]')
    check('the same amount in the second column, a row at a time', [await p.until(empty, first - 1), await p.work('Object.keys(d.block[0].egna).length')], [first - 1, 1])
    await p.press('#sru-blad [data-on-click="sru:kopiera-kolumn"]')
    check('or all of them at once', [await p.until(empty, 0), await p.work('Object.keys(d.block[0].egna).length'), await p.text('#sru-besked-text')], [0, first, 'Beloppen är kopierade till den andra kolumnen, där den var tom.'])
    await p.press('#sru-angra')
    check('and undone', await p.until(empty, first - 1), first - 1)


# ── Files ────────────────────────────────────────────────────────────────────

async def filer(p, check):
    """What can be opened, what it does to what is begun, and what cannot be."""
    await p.load()
    await p.drop(p.file('hb.se', book('INK4')))
    check('a file let go over the page', [p.over, await p.until('(KVOT_SRU_UI.arbete.bok || {}).fil', 'hb.se'), await p.work('d.deklaration'), await p.ev("document.documentElement.classList.contains('sru-slapp')"), await p.ev('location.pathname')],
          [True, 'hb.se', 'INK4', False, '/inkomstdeklaration.html'])

    # With the cursor in a field that the file fills in
    fields = "['sru-orgnr', 'sru-namn'].map(i => document.getElementById(i).value)"
    await p.load()
    await p.press('#sru-orgnr')
    await p.drop(p.file('ab.se', book('INK2')))
    await p.need('the file read', '!!KVOT_SRU_UI.arbete.bok')
    check('the field one stands in is filled in like the others', await p.until(fields, ['559999-9991', 'Exempelbolaget AB']), ['559999-9991', 'Exempelbolaget AB'])
    await p.load()
    await p.tab_named('INK2R')
    await p.press(box('7410'))
    await p.drop(p.file('ab.se', book('INK2')))
    await p.need('the file read', '!!KVOT_SRU_UI.arbete.bok')
    check('on a form as well', await p.until(f"document.querySelector('{box('7410')}').value", kr(1850000)), kr(1850000))
    await p.key('Escape')
    await p.write(box('7410'), '12', leave=False)
    await p.key('Escape')
    check('and Escape gives back what the file said', [await p.field('7410'), await p.work('d.block[1].egna')], [kr(1850000), {}])
    await p.load()
    await p.write('#sru-namn', 'Mitt namn', leave=False)
    await p.drop(p.file('ab.se', book('INK2')))
    await p.need('the file read', '!!KVOT_SRU_UI.arbete.bok')
    check('what is being written in it stays', [await p.ev(fields), await p.work('d.ident.namn')], [['559999-9991', 'Mitt namn'], 'Mitt namn'])
    draft = p.file('utkast.json', await p.ev("JSON.stringify(KVOT_SRU_UTKAST.packa({ ...KVOT_SRU_UI.arbete, id: 'annat', ident: { orgnr: '556677-8899', namn: 'Ett annat AB' } }, true))"))
    await p.write('#sru-namn', 'Halvt', leave=False)
    await p.drop(draft)
    check('but not when another work takes its place', [await p.until('KVOT_SRU_UI.arbete.ident.namn', 'Ett annat AB'), await p.until(fields, ['556677-8899', 'Ett annat AB'])], ['Ett annat AB', ['556677-8899', 'Ett annat AB']])

    # Amounts with a comma, and one that cannot be read
    await p.load()
    await p.open(p.file('komma.se', book('INK2', change=".replace(/^(#(?:UB|RES|IB) .*)\\.(\\d\\d)/gm, '$1,$2').replace(/$/, '#UB 0 1940 x\\r\\n')")))
    await p.need('the file read', '!!KVOT_SRU_UI.arbete.bok')
    check('a file with decimal commas is read as any other', [await p.field('7410'), await p.ev("[...document.querySelectorAll('.sru-avstamning > li')].slice(0, 2).map(e => e.className)")], [kr(1850000), ['ok', 'ok']])
    check('and what it has that cannot be read is said', 'Raden är #UB 0 1940 x' in await p.text('#sru-kallor'), True)

    # Another company
    await p.load()
    await p.drop(p.file('hb.se', book('INK4')))
    await p.need('the file read', "(KVOT_SRU_UI.arbete.bok || {}).fil", 'hb.se')
    await p.write(box('7281'), '1')
    await p.saved()
    await p.open(p.file('ab.se', book('INK2')))
    await p.need('the question', "document.getElementById('sru-fraga').open")
    check('another company’s file: asked, with both names', [await p.text('#sru-fraga-titel'), await p.text('#sru-fraga-text'), await p.ev("[...document.querySelectorAll('#sru-fraga button')].map(e => e.textContent)")],
          ['Filen är från ett annat företag', 'ab.se gäller Exempelbolaget AB, året som slutar 2026-12-31. Det du har påbörjat gäller Exempelbolaget HB, året som slutar 2026-12-31.', ['Börja på en ny deklaration', 'Behåll det jag har skrivit', 'Avbryt']])
    await p.drop(p.file('annat.se', book('INK3')))
    check('a file let go meanwhile is let be', [await p.ev('location.pathname'), await p.ev("document.getElementById('sru-fraga').open"), await p.work('d.bok.fil')], ['/inkomstdeklaration.html', True, 'hb.se'])
    await p.key('Escape')
    check('Escape: nothing has happened', [await p.until("document.getElementById('sru-fraga').open", False), await p.work('d.bok.fil')], [False, 'hb.se'])
    await p.open(p.file('ab.se', book('INK2')))
    await p.answer('nytt')
    check('a new declaration, and the old one kept', [await p.until('KVOT_SRU_UI.arbete.bok.fil', 'ab.se'), await p.work('[d.deklaration, d.ident.namn]'), await p.text('#sru-aterta b'), await p.shown('#sru-angra')], ['ab.se', ['INK2', 'Exempelbolaget AB'], 'Exempelbolaget HB', True])
    await p.press('#sru-angra')
    check('undone, and the new one is not left behind', [await p.until('KVOT_SRU_UI.arbete.bok.fil', 'hb.se'), await p.field('7281'), await p.shown('#sru-aterta'), await p.ev('KVOT_SRU_UTKAST.sparade().length')], ['hb.se', '1', False, 1])
    await p.open(p.file('ab.se', book('INK2')))
    await p.answer('behall')
    check('or the book changed and what is written kept', [await p.until('KVOT_SRU_UI.arbete.bok.fil', 'ab.se'), await p.work('[d.deklaration, d.ident.namn, d.block[0].egna]')], ['ab.se', ['INK4', 'Exempelbolaget AB', {'7281': '1'}]])

    # Another year, and the same again
    await p.load()
    await p.example('INK2')
    await p.open(p.file('ab25.se', book('INK2', '2025P4')))
    await p.need('the question', "document.getElementById('sru-fraga').open")
    check('another year’s file', await p.text('#sru-fraga-titel'), 'Filen är för ett annat år')
    await p.answer('')
    await p.open(p.file('igen.se', book('INK2')))
    check('the same company and year takes the old one’s place', [await p.until('KVOT_SRU_UI.arbete.bok.fil', 'igen.se'), await p.text('#sru-besked-text')], ['igen.se', 'igen.se är inläst.'])

    # Last year's declaration
    old = p.file('BLANKETTER.SRU', blanketter('INK2', '2025P4').encode('latin-1'))
    await p.open(old)
    await p.need('the question', "document.getElementById('sru-fraga').open")
    check('last year’s file: what it can be used for', [await p.text('#sru-fraga-titel'), await p.ev("[...document.querySelectorAll('#sru-fraga button')].map(e => e.textContent)")],
          ['BLANKETTER.SRU är en deklaration för 2025P4', ['Använd som förra årets', 'Öppna den', 'Avbryt']])
    await p.answer('forra')
    was = json.loads(made("JSON.stringify((() => { const b = SIE.las(X.sie('INK2', '2025P4')), w = A.medBok(A.nytt('INK2', '2025P4', 'x'), b, SIE.konton(b), 'x'), r = R.rakna(A.underlag(w, '2026-02-01')); return r.hamta(r.block[1], '7513').varde; })())"))
    await p.tab_named('INK2R')
    check('its amounts beside this year’s', [await p.until("(document.querySelector('#sru-blad tr[data-kod=\"7513\"] .f') || {}).textContent", kr(int(was))), await p.ev("[...document.querySelectorAll('#sru-kallor h3')].map(e => e.textContent)"), await p.shown('#sru-drop')], [kr(int(was)), ['igen.se', 'Förra årets deklaration'], False])
    await p.press('#sru-kallor [data-on-click="sru:ta-bort-forra"]')
    check('and taken away', [await p.until("document.querySelectorAll('#sru-kallor h3').length", 1), await p.shown('#sru-drop')], [1, True])
    await p.open(old)
    await p.answer('oppna')
    check('or opened, to go on with it', [await p.until("KVOT_SRU_UI.arbete.period", '2025P4'), await p.work('[d.bok, d.ident.namn, d.ar.till]'), await p.text('#sru-besked-text')], ['2025P4', [None, 'Exempelbolaget AB', '2025-12-31'], 'BLANKETTER.SRU är öppnad.'])

    # The same year's file, with something begun: that is kept
    await p.load()
    await p.example('INK2')
    both = blanketter('INK2').replace('#FIL_SLUT', '') + blanketter('INK2', '2025P4')
    await p.open(p.file('BLANKETTER.SRU', both.encode('latin-1')))
    await p.need('the question', "document.getElementById('sru-fraga').open")
    check('a file for the same year: only to open, and what becomes of what is begun', [await p.text('#sru-fraga-titel'), await p.text('#sru-fraga-text'), await p.ev("[...document.querySelectorAll('#sru-fraga button')].map(e => e.textContent)")],
          ['BLANKETTER.SRU är en deklaration för 2025P4, 2026P4', 'Det du har påbörjat ligger kvar som ett utkast om du öppnar filen.', ['Öppna den', 'Avbryt']])
    await p.answer('oppna')
    check('of two periods in it, one is opened and the other named', [await p.until("KVOT_SRU_UI.arbete.bok", None), await p.work('[d.period, d.block.length]'), await p.text('#sru-besked-text'), await p.ev("document.querySelectorAll('#sru-aterta li').length")],
          [None, ['2026P4', 3], 'BLANKETTER.SRU är öppnad. Den har också INK2 för 2025P4, INK2R för 2025P4 och INK2S för 2025P4, som inte är med här.', 1])

    # Who sends, and several files at once
    await p.load()
    await p.drop(p.file('INFO.SRU', INFO.encode('latin-1')), p.file('ab.se', book('INK2')))
    check('several files, each to its place', [await p.until("(KVOT_SRU_UI.arbete.bok || {}).fil", 'ab.se'), await p.until("document.getElementById('lev-namn').value", 'Byrån i Umeå AB'), await p.ev("['orgnr', 'postnr', 'postort', 'email'].map(k => document.getElementById('lev-' + k).value)"), await p.ev("document.getElementById('lev-samma').checked")],
          ['ab.se', 'Byrån i Umeå AB', ['556677-8899', '90326', 'Umeå', 'kim@example.se'], False])
    check('and the files can be made', [await p.ev(f"document.querySelector('{s}').disabled") for s in FILE_BUTTONS], [False] * 4)
    await p.press('#lev-samma')
    check('or not: then it is the declaration’s, to be changed', [await p.until("document.getElementById('lev-orgnr').disabled"), await p.press('#lev-samma'), await p.until("document.getElementById('lev-orgnr').disabled", False),
                                                                 await p.ev("['orgnr', 'namn'].map(k => document.getElementById('lev-' + k).value)")], [True, None, False, ['559999-9991', 'Exempelbolaget AB']])
    await p.press('#lev-samma')
    check('the sender the same as the declaration’s', [await p.until("document.getElementById('lev-namn').value", 'Exempelbolaget AB'), await p.ev("document.getElementById('lev-orgnr').disabled")], ['Exempelbolaget AB', True])

    # What is no file of the kind
    for name, content, says in (
            ('bild.png', b'\x89PNG\r\n\x1a\n' + bytes(200), 'bild.png är inte en fil som sidan känner igen.'),
            ('tom.txt', b'', 'tom.txt är inte en fil som sidan känner igen.'),
            ('tom.se', '#FLAGGA 0\r\n#SIETYP 4\r\n#KONTO 1930 "Bank"\r\n', 'tom.se: Filen har inga saldon: posterna #UB och #RES saknas.'),
            ('tom.sru', '#BLANKETT XYZ\r\n#FIL_SLUT\r\n', 'tom.sru: Blankettypen "XYZ" går inte att tolka.'),
            ('trasig.json', '{"slag": "kvot-inkomstdeklaration", ', 'trasig.json går inte att läsa som ett utkast.'),
            ('nyare.json', '{"slag": "kvot-inkomstdeklaration", "version": 9}', 'Utkastet är sparat med en nyare version av sidan.')):
        await p.open(p.file(name, content))
        check(f'{name}: said in words', (await p.banner())[:len(says)], says)
    big = os.path.join(p.folder, 'stor.se')
    with open(big, 'wb') as f:
        f.truncate(21 * 1024 * 1024)
    await p.open(big)
    check('a file too big', await p.banner(), 'stor.se är större än 20 MB och öppnas inte.')
    check('and what was begun is still there', await p.work('d.bok.fil'), 'ab.se')
    check('nothing was sent anywhere', await p.ev(ELSEWHERE), [])

    # The button, and a file taken over the page and away again
    await p.load()
    await p.call('Page.setInterceptFileChooserDialog', {'enabled': True})
    await p.press('#sru-valj')
    check('the button asks for files, more than one if need be', await p.chooser(), 'selectMultiple')
    await p.call('Page.setInterceptFileChooserDialog', {'enabled': False})
    await p.drop(p.file('ab.se', book('INK2')), end='dragCancel')
    check('taken away again, the page is as it was', [p.over, await p.until("document.documentElement.classList.contains('sru-slapp')", False), await p.work('d.bok')], [True, False, None])
    check('text that is dragged is none of its business', await p.ev("""(() => { const data = new DataTransfer(); data.setData('text/plain', 'hej');
      const goes = (kind) => document.body.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: data }));
      return [goes('dragover'), document.documentElement.classList.contains('sru-slapp'), goes('drop')]; })()"""), [True, False, True])
    await p.open(p.file('BLANKETTER.SRU', blanketter('INK2').replace('#UPPGIFT 7410 1850000', '#UPPGIFT 7410 1850000\r\n#UPPGIFT 7410 5').replace('#FIL_SLUT', '#HEJ\r\n#FIL_SLUT').encode('latin-1')))
    says = 'BLANKETTER.SRU är öppnad. INK2R har fältkoden 7410 två gånger. Den första gäller. Okänd post #HEJ.'
    check('what is odd in a file is said when it is opened', await p.until("document.getElementById('sru-besked-text').textContent", says), says)


# ── Kept in the browser ──────────────────────────────────────────────────────

KEPT = "Object.keys(localStorage).filter(k => k.startsWith('kvot-sru-utkast:'))"


async def spara(p, check):
    """What is begun is there the next time, without personal numbers."""
    await p.load()
    await p.example('NE')
    await p.write(box('7410') if await p.shown(box('7410')) else box('7400'), '700000')
    await p.write('#lev-kontakt', f'Alex {ALEX[0]}-{ALEX[1]}') if await p.shown('#lev-kontakt') else None
    await p.choose('#sru-lagg-till', 'N9')
    await p.need('N9', "document.querySelector('.sru-flik[aria-selected=true] b').textContent", 'N9')
    await p.saved()
    check('it says so', bool(re.fullmatch(p.SAYS_KEPT, await p.text('#sru-sparat'))))
    check('there is no personal number in the storage', [await p.ev(f'{KEPT}.length'), await p.ev(f"new RegExp('{ALEX[0]}[-+ ]?{ALEX[1]}').test(JSON.stringify({{ ...localStorage }}) + JSON.stringify({{ ...sessionStorage }}))"), await p.work('d.ident.orgnr')], [1, False, '19640823-3234'])
    own = await p.work('d.block[0].egna')
    await p.reload()
    check('loaded again, it goes on where it was', [await p.work('d.bok && d.bok.fil'), await p.work('d.block[0].egna'), await p.ev("document.querySelector('.sru-flik[aria-selected=true] b').textContent"), await p.shown('#sru-aterta')], ['exempel.se', own, 'N9', False])
    check('and asks for the number again', [await p.work('d.ident.orgnr'), await p.text('#sru-besked-text')], ['', 'Personnummer sparas inte. Skriv det igen.'])
    await p.write('#sru-orgnr', '640823-3234')
    check('the message goes when something is written', await p.until("document.getElementById('sru-besked').hidden"), True)
    await p.saved()

    await p.press('#sru-borja-om')
    check('begun anew: an empty page, and the old one listed', [await p.until('KVOT_SRU_UI.arbete.bok', None), await p.text('#sru-besked-text'), await p.ev("[...document.querySelectorAll('#sru-aterta li b')].map(e => e.textContent)"), await p.work('d.deklaration')],
          [None, 'Sidan är tom igen. Det du höll på med ligger kvar som ett utkast.', ['Alex Exempelsson'], 'NE'])
    await p.press('#sru-angra')
    check('and undone, with the number', [await p.until("(KVOT_SRU_UI.arbete.bok || {}).fil", 'exempel.se'), await p.work('d.ident.orgnr'), await p.shown('#sru-aterta')], ['exempel.se', '640823-3234', False])
    await p.press('#sru-borja-om')
    await p.need('an empty page', 'KVOT_SRU_UI.arbete.bok', None)
    await p.example('INK2')
    await p.saved()
    check('two begun, one of them open', [await p.ev(f'{KEPT}.length'), await p.ev("document.querySelectorAll('#sru-aterta li').length")], [2, 1])
    await p.press('#sru-aterta [data-on-click="sru:ateruppta"]')
    check('the other one taken up', [await p.until('KVOT_SRU_UI.arbete.ident.namn', 'Alex Exempelsson'), await p.ev("[...document.querySelectorAll('#sru-aterta li b')].map(e => e.textContent)")], ['Alex Exempelsson', ['Exempelbolaget AB']])
    front = "document.querySelector('.sru-flik[aria-selected=true] b').textContent"
    await p.press('#sru-aterta [data-on-click="sru:ateruppta"]')
    check('and the first again: the accounts’ form in front, and nothing to be told', [await p.until('KVOT_SRU_UI.arbete.ident.namn', 'Exempelbolaget AB'), await p.ev(front), await p.shown('#sru-besked')], ['Exempelbolaget AB', 'INK2R', False])
    await p.press('#sru-aterta [data-on-click="sru:ateruppta"]')
    await p.need('the other one again', 'KVOT_SRU_UI.arbete.ident.namn', 'Alex Exempelsson')
    await p.press('#sru-aterta [data-on-click="sru:slang"]')
    check('and the first thrown away', [await p.until(f'{KEPT}.length', 1), await p.shown('#sru-aterta'), await p.text('#sru-besked-text')], [1, False, 'Utkastet är slängt.'])
    await p.press('#sru-angra')
    check('which can be undone, and what is open stays open', [await p.until(f'{KEPT}.length', 2), await p.ev("[...document.querySelectorAll('#sru-aterta li b')].map(e => e.textContent)"), await p.shown('#sru-besked'), await p.work('d.ident.namn')],
          [2, ['Exempelbolaget AB'], False, 'Alex Exempelsson'])
    await p.press('#sru-aterta [data-on-click="sru:slang"]')
    await p.need('thrown away again', f'{KEPT}.length', 1)
    await p.ev("addEventListener('beforeunload', () => {}, { once: true })")
    await p.write('#sru-namn', 'Alex E')
    await p.reload()
    check('what was written just before the page was left is there', [await p.work('d.ident.namn'), p.dialogs], ['Alex E', []])

    # Ten are kept
    names = "KVOT_SRU_UTKAST.sparade().map(p => p.ident.namn)"
    listed = "[...document.querySelectorAll('#sru-aterta li b')].map(e => e.textContent)"
    tens = [f'Arbete {i}' for i in range(9, -1, -1)]
    gave_way = 'Sidan sparar tio arbeten, så det äldsta fick ge plats: {}, 2026P4.'

    async def ten():
        await p.load()
        await p.ev("""for (let i = 0; i < 10; i++) {
          const d = KVOT_SRU_UTKAST.packa({ ...KVOT_SRU_UI.arbete, id: `g${i}`, ident: { orgnr: '', namn: `Arbete ${i}` } }, false);
          localStorage.setItem(KVOT_SRU_UTKAST.PLATS + d.id, JSON.stringify({ ...d, sparat: `2026-12-${10 + i}T10:00:00.000Z` }));
        }""")
        await p.reload()
        await p.need('ten listed', listed, tens)
    await ten()
    await p.example('INK2')
    await p.saved()
    check('an eleventh: which one gave way is said, and it is not listed any longer', [await p.until("document.getElementById('sru-besked-text').textContent", gave_way.format('Arbete 0')), await p.shown('#sru-angra'), await p.ev(listed), len(await p.ev(names))], [gave_way.format('Arbete 0'), True, tens[:-1], 10])
    await p.call('Emulation.setDeviceMetricsOverride', {'width': 375, 'height': 760, 'deviceScaleFactor': 1, 'mobile': False})
    check('on a phone’s width it has the width of the screen', await p.until("(r => [innerWidth, r.left, document.documentElement.clientWidth - r.right].map(Math.round))(document.getElementById('sru-besked').getBoundingClientRect())", [375, 12, 12]), [375, 12, 12])
    await p.call('Emulation.setDeviceMetricsOverride', {'width': 1400, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False})
    await p.write('#sru-namn', 'Det elfte')
    await p.saved()
    check('that stands while one goes on writing', [await p.shown('#sru-besked'), await p.text('#sru-besked-text')], [True, gave_way.format('Arbete 0')])
    await p.press('#sru-angra')
    check('undone, it is there again, and so is what one is at', [await p.until(listed, tens), await p.ev(names), await p.shown('#sru-besked'), await p.work('d.ident.namn')], [tens, ['Det elfte', *tens], False, 'Det elfte'])
    await p.write('#sru-namn', 'Det elfte igen')
    await p.saved()
    check('and stays', [await p.ev(names), await p.shown('#sru-besked')], [['Det elfte igen', *tens], False])
    await ten()
    await p.example('INK2')
    await p.need('what gave way is said', "document.getElementById('sru-besked-text').textContent", gave_way.format('Arbete 0'))
    await p.press('#sru-besked [data-on-click="sru:stang-besked"]')
    await p.write('#sru-namn', 'Det elfte')
    await p.saved()
    check('the message taken away does not come back', [await p.shown('#sru-besked'), len(await p.ev(names))], [False, 10])
    await ten()
    await p.ev("(real => { window.setTimeout = (f, ms, ...a) => (ms === 800 ? 1e9 : real(f, ms, ...a)); })(window.setTimeout)")
    await p.example('INK2')
    await p.press('#sru-aterta li:last-child [data-on-click="sru:ateruppta"]')
    check('the oldest taken up before the eleventh was kept: the next one gives way', [await p.until('KVOT_SRU_UI.arbete.ident.namn', 'Arbete 0'), await p.text('#sru-besked-text'), await p.ev(names)], ['Arbete 0', gave_way.format('Arbete 1'), ['Exempelbolaget AB', *tens[:-2], 'Arbete 0']])
    await p.press('#sru-aterta li:first-child [data-on-click="sru:slang"]')
    check('what is undone is all that is said', await p.until("document.getElementById('sru-besked-text').textContent", 'Utkastet är slängt. ' + gave_way.format('Arbete 1')), 'Utkastet är slängt. ' + gave_way.format('Arbete 1'))
    await p.press('#sru-angra')
    check('both are back', await p.until(names, ['Exempelbolaget AB', *tens]), ['Exempelbolaget AB', *tens])

    # Where nothing can be kept
    await p.load(before="Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };")
    await p.example('INK2')
    check('no storage: it says what to do', await p.until("document.getElementById('sru-sparat').textContent", 'Webbläsaren tillåter inte att arbetet sparas här. Spara ett utkast som fil.'), 'Webbläsaren tillåter inte att arbetet sparas här. Spara ett utkast som fil.')
    old = p.file('BLANKETTER.SRU', blanketter('INK2').encode('latin-1'))
    await p.open(old)
    await p.need('the question', "document.getElementById('sru-fraga').open")
    check('nor does it say that it is kept', await p.text('#sru-fraga-text'), 'Det du har påbörjat går förlorat om du öppnar filen. Spara det först som ett utkast, under Spara mer.')
    await p.answer('')
    await p.press('#sru-borja-om')
    check('not here either', await p.until("document.getElementById('sru-besked-text').textContent", 'Sidan är tom igen.'), 'Sidan är tom igen.')
    await p.press('#sru-angra')
    await p.need('the work back', '!!KVOT_SRU_UI.arbete.bok')
    await p.until("document.getElementById('sru-sparat').textContent", 'Webbläsaren tillåter inte att arbetet sparas här. Spara ett utkast som fil.')
    await p.ev('window.__before = 1')
    await p.call('Page.reload')
    await p.need('the page again', f'!window.__before && {p.READY}')
    check('and the page is not left without a question', p.dialogs, ['beforeunload'])
    p.dialogs.clear()

    # A draft kept earlier, and now no room
    await p.load()
    await p.example('INK2')
    await p.saved()
    await p.press('#sru-borja-om')
    await p.need('an empty page', 'KVOT_SRU_UI.arbete.bok', None)
    await p.ev("Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }")
    await p.example('INK3')
    await p.press('#sru-aterta [data-on-click="sru:ateruppta"]')
    check('another draft taken up: the one that could not be kept can be had back', [await p.until('KVOT_SRU_UI.arbete.deklaration', 'INK2'), await p.text('#sru-besked-text'), await p.shown('#sru-angra')], ['INK2', 'Det du höll på med gick inte att spara.', True])
    await p.press('#sru-angra')
    check('is back', await p.until('KVOT_SRU_UI.arbete.deklaration', 'INK3'), 'INK3')
    await p.ev('window.__before = 1')
    await p.call('Page.navigate', {'url': f'{ORIGIN}/robots.txt'})
    await p.until("location.pathname === '/robots.txt'")
    p.dialogs.clear()


async def nasta_ar(p, check):
    """From one year to the next: last year's work is at hand when this year's books are opened."""
    button = '#sru-forra-arbetet'
    offered = f"(e => e.checkVisibility() && e.textContent)(document.querySelector('{button}'))"
    says = 'Hämta ur arbetet för 2025P4'
    column = "[...document.querySelectorAll('#sru-blad .sru-tabell th')].some(e => e.textContent === 'Förra året')"
    headings = "[...document.querySelectorAll('#sru-kallor h3')].map(e => e.textContent)"
    await p.load()
    await p.example('INK2', '2025P4')
    await p.choose('#konto-4010-l', '7512')
    await p.write('#lev-postnr', '75334')
    await p.write('#lev-postort', 'Uppsala')
    was = await p.field('7512')
    file = await p.ev('KVOT_SRU_UI.filerna().blanketter')
    await p.saved()
    check('the first year there is has none before it', await p.ev(offered), False)
    await p.press('#sru-borja-om')
    await p.need('an empty page', 'KVOT_SRU_UI.arbete.bok', None)
    check('nor has an empty page', await p.ev(offered), False)
    await p.example('INK2', '2026P4')
    check('this year’s books: last year’s work is offered', await p.until(offered, says), says)
    wrong = {}
    for w in (320, 390, 721, 1061, 1400):
        await p.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False})
        await p.need(f'{w} px', 'innerWidth', w)
        if got := await p.ev(OUTSIDE):
            wrong[w] = got
        elif (room := await p.ev("document.querySelector('#sru-drop .sru-om-bok').clientWidth")) < 200:
            wrong[w] = f'{room} px for the text beside it'
    check('there is room for it, on a phone and on a wide screen', wrong, {})
    check('and nothing is taken from it unasked', [await p.work('[d.forraFil, d.kontoval, d.leverantor.postort]'), await p.field('7511')], [[None, {}, ''], kr(640000)])
    await p.saved()
    await p.reload()
    seen = [await p.until(offered, says)]
    await p.press('#sru-aterta [data-on-click="sru:slang"]')
    seen.append(await p.until(offered, False))
    await p.press('#sru-angra')
    check('it is there when the page is opened again, for as long as last year’s draft is', [*seen, await p.until(offered, says)], [says, False, says])
    await p.press(button)
    told = 'Hämtat ur arbetet för 2025P4: beloppen, raden du valde för ett konto och uppgifterna om den som skickar.'
    check('taken along: said in words', await p.until("document.getElementById('sru-besked-text').textContent", told), told)
    check('last year’s amounts, the row for the account, and who sends', [await p.row('7512', 'f'), await p.field('7512'), await p.field('7511'), await p.ev("['postnr', 'postort'].map(k => document.getElementById('lev-' + k).value)")], [was, kr(640000), '', ['75334', 'Uppsala']])
    check('it is among the files, and not offered again', [await p.ev(headings), await p.ev(offered)], [['exempel.se', 'Förra årets deklaration'], False])
    await p.press('#sru-angra')
    check('undone', [await p.until(offered, says), await p.work('[d.forraFil, d.kontoval, d.leverantor.postort]')], [says, [None, {}, '']])
    await p.press(button)
    await p.need('taken along again', '!!KVOT_SRU_UI.arbete.forraFil')
    await p.press('#sru-kallor [data-on-click="sru:ta-bort-forra"]')
    check('taken away, it is offered again', await p.until(offered, says), says)
    await p.press('#sru-borja-om')
    await p.need('an empty page', 'KVOT_SRU_UI.arbete.bok', None)
    await p.open(p.file('BLANKETTER.SRU', file))
    await p.answer('forra')
    await p.need('last year’s file', '!!KVOT_SRU_UI.arbete.forraFil')
    check('nor is it offered beside last year’s own file', [await p.work('[d.period, d.ident.namn]'), await p.ev(offered)], [['2026P4', 'Exempelbolaget AB'], False])

    # This year's books, with last year's work in front
    await p.load()
    await p.example('INK2', '2025P4')
    await p.choose('#konto-4010-l', '7512')
    await p.open(p.file('ab26.se', book('INK2')))
    await p.need('the question', "document.getElementById('sru-fraga').open")
    check('the question says what comes along', await p.text('#sru-fraga-text'), 'ab26.se gäller Exempelbolaget AB, året som slutar 2026-12-31. Det du har påbörjat gäller Exempelbolaget AB, året som slutar 2025-12-31. '
          'Börjar du på en ny visas de beloppen som förra årets, och raderna du har valt för kontona gäller också i år.')
    await p.answer('nytt')
    told = 'ab26.se är inläst. Hämtat ur arbetet för 2025P4: beloppen och raden du valde för ett konto.'
    check('and it does', [await p.until("document.getElementById('sru-besked-text').textContent", told), await p.work('[d.period, d.kontoval]'), await p.row('7512', 'f'), await p.ev("document.querySelectorAll('#sru-aterta li').length")], [told, ['2026P4', {'4010': '7512'}], was, 1])
    await p.press('#sru-angra')
    check('undone, last year’s is in front again', [await p.until('KVOT_SRU_UI.arbete.period', '2025P4'), await p.work('[d.bok.fil, d.forraFil]')], ['2025P4', ['exempel.se', None]])

    # Books with nothing but zeros
    await p.load()
    await p.open(p.file('tom25.se', book('INK2', '2025P4', change=".replace(/^(#(?:IB|UB|RES) \\S+ \\d+) \\S+/gm, '$1 0')")))
    await p.need('the empty books', "(KVOT_SRU_UI.arbete.bok || {}).fil", 'tom25.se')
    await p.open(p.file('ab26.se', book('INK2')))
    await p.answer('nytt')
    told = 'ab26.se är inläst. Arbetet för 2025P4 har inga belopp att hämta.'
    check('there was nothing to bring: it says so', [await p.until("document.getElementById('sru-besked-text').textContent", told), await p.work('d.forraFil')], [told, None])
    await p.press('#sru-angra')
    await p.need('last year’s books again', 'KVOT_SRU_UI.arbete.bok.fil', 'tom25.se')

    # Another company's
    await p.open(p.file('annat.se', book('INK2', change=".replaceAll('559999-9991', '556677-8899').replaceAll('Exempelbolaget', 'Annatbolaget')")))
    await p.need('the question', "document.getElementById('sru-fraga').open")
    check('another company’s books: nothing of that', 'Börjar du på en ny' in await p.text('#sru-fraga-text'), False)
    await p.answer('nytt')
    await p.need('the other company', 'KVOT_SRU_UI.arbete.ident.namn', 'Annatbolaget AB')
    check('nor is it offered', [await p.ev("document.querySelectorAll('#sru-aterta li').length"), await p.ev(offered), await p.work('d.forraFil')], [1, False, None])

    # A person's: the number is not kept
    await p.load()
    await p.example('NE', '2025P4')
    await p.saved()
    await p.press('#sru-borja-om')
    await p.need('an empty page', 'KVOT_SRU_UI.arbete.bok', None)
    await p.choose('#sru-period', '2026P4')
    await p.write('#sru-namn', 'Alex', leave=False)
    seen = [await p.ev(offered)]
    await p.type(' Exempelsson')
    check('filled in by hand, it is offered once it is seen whose it is', [*seen, await p.until(offered, says)], [False, says])
    await p.write('#sru-namn', '')
    await p.example('NE', '2026P4')
    await p.need('it offered', offered, says)
    await p.press(button)
    await p.need('taken along', '!!KVOT_SRU_UI.arbete.forraFil')
    before = await p.row('7400', 'f')
    await p.saved()
    await p.reload()
    seen = [await p.row('7400', 'f')]
    await p.write('#sru-orgnr', '640823-3234')
    check('a person’s amounts from last year are there when the page is opened again, and when the number is typed', [before != '', [*seen, await p.row('7400', 'f')], await p.ev(column)], [True, [before, before], True])


async def tva_flikar(p, check):
    """The same work open in two tabs: neither writes over the other."""
    await p.load()
    await p.example('INK2')
    await p.saved()
    q = await p.second()
    check('a new tab begins empty, with the work listed', [await q.work('d.bok'), await q.ev("document.querySelectorAll('#sru-aterta li').length")], [None, 1])
    await q.press('#sru-aterta [data-on-click="sru:ateruppta"]')
    await q.need('the work taken up there', 'KVOT_SRU_UI.arbete.ident.namn', 'Exempelbolaget AB')
    check('it is the same work', await q.work('d.id'), await p.work('d.id'))
    await q.write('#sru-namn', 'I den andra fliken')
    await q.saved()
    await p.write('#sru-namn', 'I den första fliken')
    await p.saved()
    names = "KVOT_SRU_UTKAST.sparade().map(p => p.ident.namn).sort()"
    check('changed in both, both are kept', await p.until(names, ['I den andra fliken', 'I den första fliken']), ['I den andra fliken', 'I den första fliken'])
    await p.write('#sru-namn', 'Den första igen')
    await p.saved()
    await q.write('#sru-namn', 'Den andra igen')
    await q.saved()
    check('and go on being two', await p.until(names, ['Den andra igen', 'Den första igen']), ['Den andra igen', 'Den första igen'])
    await p.reload()
    await q.reload()
    check('each tab goes on with its own', [await p.work('d.ident.namn'), await q.work('d.ident.namn')], ['Den första igen', 'Den andra igen'])

    # Written here, and kept there before this one has been
    await p.load()
    await p.example('INK2')
    await p.saved()
    r = await p.second()
    await r.press('#sru-aterta [data-on-click="sru:ateruppta"]')
    await r.need('the work taken up there', 'KVOT_SRU_UI.arbete.ident.namn', 'Exempelbolaget AB')
    await p.ev("(real => { window.__held = []; window.setTimeout = (f, ms, ...a) => (ms === 800 ? window.__held.push(f) : real(f, ms, ...a)); })(window.setTimeout)")
    await p.write('#sru-namn', 'Skrivet här')
    await r.write('#sru-namn', 'Sparat där')
    await r.saved()
    check('what is not kept yet gets a place of its own', await p.until(f"KVOT_SRU_UI.arbete.id !== {json.dumps(await r.work('d.id'))}"), True)
    await p.ev('window.__held.at(-1)()')
    check('and both are kept', await p.until(names, ['Skrivet här', 'Sparat där']), ['Skrivet här', 'Sparat där'])

    # One tab has only looked, or undoes something, when the work has been changed in the other
    async def both(tab):
        """The example begun here, and taken up in the other tab, which is at it already or is a new one."""
        await p.load()
        await p.example('INK2')
        await p.saved()
        if tab:
            await tab.reload()
        else:
            tab = await p.second()
        return tab

    async def taken_up(tab, name='Exempelbolaget AB'):
        await tab.press(f"#sru-aterta li:nth-child({await tab.ev(f'[...document.querySelectorAll(`#sru-aterta li b`)].findIndex(e => e.textContent === {json.dumps(name)}) + 1')}) [data-on-click=\"sru:ateruppta\"]")
        await tab.need(f'{name} taken up', 'KVOT_SRU_UI.arbete.ident.namn', name)
    s = await both(None)
    await taken_up(s)
    await p.write('#sru-namn', 'Nyare')
    await p.saved()
    await s.need('kept in the first', names, ['Nyare'])
    await s.press('#sru-borja-om')
    check('begun anew where nothing was changed: the newer work is still there', [await s.until('KVOT_SRU_UI.arbete.bok', None), await s.ev(names), await s.ev("[...document.querySelectorAll('#sru-aterta li b')].map(e => e.textContent)")], [None, ['Nyare'], ['Nyare']])
    await s.press('#sru-angra')
    await s.need('back', 'KVOT_SRU_UI.arbete.ident.namn', 'Exempelbolaget AB')
    await s.write('#sru-namn', 'Skrivet i den andra')
    await s.saved()
    check('undone and gone on with, it is another one', await s.ev(names), ['Nyare', 'Skrivet i den andra'])

    await both(s)
    await taken_up(s)
    await p.write('#sru-namn', 'Nyare')
    await p.saved()
    await s.need('kept in the first', names, ['Nyare'])
    await s.open(s.file('BLANKETTER.SRU', blanketter('INK4').encode('latin-1')))
    await s.need('the question', "document.getElementById('sru-fraga').open")
    check('asked about another file, it writes nothing either', [await s.text('#sru-fraga-text'), await s.ev(names)], ['Det du har påbörjat ligger kvar som ett utkast om du öppnar filen.', ['Nyare']])
    await s.answer('')
    await p.press('#sru-borja-om')
    await p.need('an empty page', 'KVOT_SRU_UI.arbete.bok', None)
    await s.press('#sru-borja-om')
    await s.need('an empty page', 'KVOT_SRU_UI.arbete.bok', None)
    await taken_up(s, 'Nyare')
    await s.write('#sru-namn', 'Nyast')
    await s.saved()
    await p.need('kept in the second', names, ['Nyast'])
    check('taken up once more, it is the same work and goes on in its place', await s.ev(names), ['Nyast'])
    await p.press('#sru-angra')
    await p.need('back', 'KVOT_SRU_UI.arbete.ident.namn', 'Nyare')
    await p.press('#sru-ifyllda')
    check('undone in the first: nothing is written over', await p.ev(names), ['Nyast'])
    await p.write('#sru-namn', 'Ångrat')
    await p.saved()
    check('and gone on with, it has a place of its own', await p.ev(names), ['Nyast', 'Ångrat'])

    await both(s)
    await p.open(p.file('hb.se', book('INK4')))
    await p.answer('nytt')
    await p.need('the other company', 'KVOT_SRU_UI.arbete.ident.namn', 'Exempelbolaget HB')
    await p.saved()
    await s.need('listed in the second', "[...document.querySelectorAll('#sru-aterta li b')].map(e => e.textContent)", ['Exempelbolaget HB', 'Exempelbolaget AB'])
    await taken_up(s, 'Exempelbolaget HB')
    await s.write('#sru-namn', 'Vidare där')
    await s.saved()
    await p.need('kept in the second', names, ['Exempelbolaget AB', 'Vidare där'])
    await p.press('#sru-angra')
    check('a file opened and that undone: what has been done with it elsewhere is kept', [await p.until('KVOT_SRU_UI.arbete.ident.namn', 'Exempelbolaget AB'), await p.ev(names)], ['Exempelbolaget AB', ['Exempelbolaget AB', 'Vidare där']])

    # A tab that only looks
    before = await p.ev(f'JSON.stringify({KEPT}.map(k => localStorage.getItem(k)))')
    await q.press('#sru-ifyllda')
    await q.press('.sru-flik:first-child')
    await q.until("document.querySelector('.sru-flik[aria-selected=true] b').textContent", 'INK2')
    check('looking around changes nothing that is kept', await p.ev(f'JSON.stringify({KEPT}.map(k => localStorage.getItem(k)))'), before)


# ── The files that are made ──────────────────────────────────────────────────

def without_time(text):
    return re.sub(r'(#SKAPAD|#IDENTITET \d+) \d{8} \d{6}', r'\1', text)


async def hamta(p, check):
    """The two files, a draft, and a folder to put them in."""
    await p.load()
    await p.example('INK2')
    await p.write('#sru-namn', 'Ångström & Ö AB')
    await p.write('#lev-postnr', '753 34')
    await p.write('#lev-postort', 'Uppsala')
    check('ready', [await p.until("document.getElementById('sru-klart').textContent", 'Filerna är klara att hämta.'), await p.ev("document.getElementById('sru-klart').className")], ['Filerna är klara att hämta.', 'sru-klart'])
    await p.press('#sru-hamta')
    files = await p.downloads(2)
    check('two files with the names they must have', sorted(files), ['BLANKETTER.SRU', 'INFO.SRU'])
    info, forms = (files.get(n, b'').decode('latin-1') for n in ('INFO.SRU', 'BLANKETTER.SRU'))
    want = json.loads(made("""JSON.stringify((() => { const b = SIE.las(X.sie('INK2', '2026P4')); let w = A.medBok(A.nytt('INK2', '2026P4', 'x'), b, SIE.konton(b), 'x');
      w = { ...w, ident: { ...w.ident, namn: 'Ångström & Ö AB' }, leverantor: { ...w.leverantor, postnr: '753 34', postort: 'Uppsala' } }; const u = A.underlag(w, '2027-02-01'), t = { datum: '20270201', tid: '100000' };
      return [S.infoSru({ ...u.leverantor, ...t }), S.blanketterSru(R.filblock(R.rakna(u)), { ...u.ident, ...t })]; })())"""))
    check('with what the rules give, in ISO 8859-1', [without_time(info), without_time(forms), b'\xc5ngstr\xf6m & \xd6 AB' in files.get('INFO.SRU', b'')], [*map(without_time, want), True])
    check('and the time they were made', re.findall(r'#SKAPAD (\d{8})|#IDENTITET \d+ (\d{8})', info + forms)[0][0] or re.findall(r'#IDENTITET \d+ (\d{8})', forms)[0], '20270201')
    menu = "document.getElementById('sru-spara-meny').open"
    for one, name in (('info', 'INFO.SRU'), ('blanketter', 'BLANKETTER.SRU')):
        await p.press('#sru-spara-meny > summary')
        await p.press(f'#sru-hamta-{one}')
        check(f'{name} by itself, and the menu is closed', [sorted(await p.downloads(1)), await p.until(menu, False)], [[name], False])
    await p.press('#sru-spara-meny > summary')
    await p.need('the menu', menu)
    await p.press('#filerna')
    check('it is closed by a press beside it too', await p.until(menu, False), False)

    await p.press('#sru-visa-filer > summary')
    check('what is in them, on the page', [without_time(await p.until("document.getElementById('sru-text-info').textContent !== '' && document.getElementById('sru-text-info').textContent") or ''), without_time(await p.ev("document.getElementById('sru-text-blanketter').textContent"))], [without_time(t) for t in (info, forms)])
    await p.tab_named('INK2R')
    await p.write(box('7410'), '7')
    check('which follows what is written', await p.until("/#UPPGIFT 7410 7\\r?\\n/.test(document.getElementById('sru-text-blanketter').textContent)"), True)

    # As a draft, and opened again
    await p.press('#sru-spara-meny > summary')
    await p.press('[data-on-click="sru:spara-utkast"]')
    draft = await p.downloads(1)
    check('a draft with the name of what it is of', list(draft), ['Ångström-Ö-AB-2026P4.json'])
    packed = json.loads(next(iter(draft.values()), b'{}') or b'{}')
    check('it says that the numbers are in it', [packed.get('medNummer'), packed.get('ident')], [True, {'orgnr': '559999-9991', 'namn': 'Ångström & Ö AB'}])
    was = await p.work('d')
    await p.press('#sru-borja-om')
    await p.need('an empty page', 'KVOT_SRU_UI.arbete.bok', None)
    await p.open(p.file('utkast.json', next(iter(draft.values()), b'')))
    await p.need('the draft opened', '!!KVOT_SRU_UI.arbete.bok')
    check('opened, it is what it was', [await p.work('d'), await p.text('#sru-besked-text')], [was, 'utkast.json är öppnad.'])
    kept = "KVOT_SRU_UTKAST.sparade().map(d => d.id)"
    await p.press('#sru-angra')
    check('undone, the browser still has the one it had', [await p.until('KVOT_SRU_UI.arbete.bok', None), await p.ev(kept)], [None, [was['id']]])
    await p.open(p.file('utkast.json', next(iter(draft.values()), b'')))
    await p.need('the draft opened again', '!!KVOT_SRU_UI.arbete.bok')

    # Two drafts of the same work, with a letter each
    def with_letters(*texts):
        first = len(packed['block'])
        letters = [{'id': f'b{first + i + 1}', 'namn': 'FRI', 'ident': None, 'egna': {'99': t}} for i, t in enumerate(texts)]
        return json.dumps({**packed, 'block': packed['block'] + letters, 'nasta': first + len(texts) + 1})

    letter = "(document.querySelector('#sru-blad textarea') || {}).value"
    await p.open(p.file('ett.json', with_letters('Första brevet')))
    await p.need('the first letter', "KVOT_SRU_UI.arbete.block.length", 4)
    await p.tab_named('FRI')
    check('a draft with a letter', await p.ev(letter), 'Första brevet')
    await p.open(p.file('tva.json', with_letters('Andra brevet')))
    check('another one, with the letter in front', await p.until(letter, 'Andra brevet'), 'Andra brevet')
    await p.saved()
    check('neither has taken the place of the other, nor of the work they were made from', await p.ev("KVOT_SRU_UTKAST.sparade().map(d => ((d.block[3] || {}).egna || {})['99'] || '').sort()"), ['', 'Andra brevet', 'Första brevet'])

    # The files made here, opened here
    await p.load()
    await p.drop(p.file('INFO.SRU', files.get('INFO.SRU', b'')), p.file('BLANKETTER.SRU', files.get('BLANKETTER.SRU', b'')))
    await p.need('the files opened', "KVOT_SRU_UI.arbete.ident.namn", 'Ångström & Ö AB')
    check('both files opened again give the same files', [without_time(await p.ev('KVOT_SRU_UI.filerna().info')), without_time(await p.ev('KVOT_SRU_UI.filerna().blanketter'))], [without_time(t) for t in (info, forms)])

    # In a folder: Chrome's picker is a box of its own, so a stand-in takes the files
    await p.ev("""window.__put = {}; window.showDirectoryPicker = async () => ({ name: 'Deklaration 2026', getFileHandle: async (n, o) => ({ createWritable: async () => ({
      write: async (d) => { window.__put[n] = [o.create, new TextDecoder('latin1').decode(d)]; }, close: async () => { window.__put[n].push('closed'); } }) }) })""")
    await p.press('#sru-mapp')
    check('put in a folder', [await p.until("document.getElementById('sru-besked-text').textContent", 'INFO.SRU och BLANKETTER.SRU ligger i mappen Deklaration 2026.'), await p.ev('Object.keys(__put)'), without_time((await p.ev("__put['BLANKETTER.SRU']"))[1]), (await p.ev("__put['INFO.SRU']"))[::2]],
          ['INFO.SRU och BLANKETTER.SRU ligger i mappen Deklaration 2026.', ['INFO.SRU', 'BLANKETTER.SRU'], without_time(forms), [True, 'closed']])
    await p.ev("document.getElementById('sru-besked').hidden = true; window.showDirectoryPicker = async () => { throw new DOMException('no', 'AbortError'); }")
    await p.press('#sru-mapp')
    check('and none chosen is no fault', [await p.shown('#sru-besked'), await p.shown('#failureBanner')], [False, False])
    await p.ev("window.showDirectoryPicker = async () => { throw new DOMException('may not', 'NotAllowedError'); }")
    await p.press('#sru-mapp')
    check('but a folder that cannot be used is', bool(await p.banner()), True)
    p.console.clear()
    await p.write('#sru-namn', '')
    await p.press('#sru-spara-meny > summary')
    await p.press('[data-on-click="sru:spara-utkast"]')
    check('a draft of nobody has a name too', list(await p.downloads(1)), ['deklaration-2026P4.json'])

    # More than Skatteverket takes: 252 letters, each of them far too long
    await p.load()
    await p.open(p.file('stor.json', with_letters(*['x' * 20000] * 252)))
    says = 'BLANKETTER.SRU är större än 5 MB, och Skatteverket tar inte emot den.'
    check('a file that is too large says so', await p.until("document.getElementById('sru-klart').textContent", says), says)


async def excel(p, check):
    """The workbook. JSZip comes from cdnjs, so this part needs the network."""
    await p.load()
    await p.example('INK2')
    await p.call('Network.setBlockedURLs', {'urls': ['*cdnjs.cloudflare.com*']})
    await p.press('#sru-spara-meny > summary')
    await p.press('[data-on-click="sru:excel"]')
    check('without a connection it says what is wrong', await p.banner(), 'Excelfilen kunde inte skapas: det som skriver den gick inte att hämta. Är datorn uppkopplad?')
    await p.call('Network.setBlockedURLs', {'urls': []})
    p.console[:] = [t for t in p.console if 'cdnjs' not in t]
    if await p.ev("fetch('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js').then(r => r.ok, () => false)") is not True:
        print('excel: cdnjs could not be reached, so the workbook itself was not tried')
        return
    await p.press('#sru-spara-meny > summary')
    await p.press('[data-on-click="sru:excel"]')
    saved = await p.downloads(1)
    check('and with one, there it is', list(saved), ['Exempelbolaget-AB-2026P4.xlsx'])
    book_ = zipfile.ZipFile(BytesIO(next(iter(saved.values()), b'')))
    sheets = re.findall(r'<sheet [^>]*name="([^"]+)"', book_.read('xl/workbook.xml').decode())
    check('a sheet for each table', sheets, ['Översikt', 'INK2', 'INK2R', 'INK2S', 'Konton', 'Kontroll'])
    cells = [book_.read(n).decode() for n in book_.namelist() if n.startswith('xl/worksheets/sheet')]
    check('amounts are numbers, and nothing is a formula', [any('<v>1850000</v>' in c for c in cells), any('<f>' in c for c in cells)], [True, False])
    p.keep('underlag.xlsx', next(iter(saved.values()), b''))


async def papper(p, check):
    """On paper: the tables only, in black on white whatever the page looks like."""
    await p.load(theme='dark')
    await p.example('INK2')
    await p.ev("window.print = () => { window.__printed = document.getElementById('sru-papper').children.length; }")
    await p.press('#sru-spara-meny > summary')
    await p.press('[data-on-click="sru:skriv-ut"]')
    check('the tables are there when the printing starts', await p.until('window.__printed', 6), 6)
    check('with the day it is', await p.ev("document.querySelector('#sru-papper .nar').textContent"), 'Utskrivet 2027-02-01')
    check('and are not on the page itself', await p.shown('#sru-papper h2'), False)
    await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
    check('on paper, they are all there is', await p.ev("""(() => { const seen = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const e = w.currentNode.parentElement; if (w.currentNode.nodeValue.trim() && e.checkVisibility({ visibilityProperty: true }) && !e.closest('#sru-papper')) seen.push(w.currentNode.nodeValue.trim().slice(0, 40)); } return seen; })()"""), [])
    check('in black on white', await p.ev("""(() => { const bad = new Set(); for (const e of document.querySelectorAll('#sru-papper :is(td, th, h2, p)')) { const c = getComputedStyle(e).color.match(/[\\d.]+/g).map(Number); if (Math.max(...c.slice(0, 3)) > 110) bad.add(e.tagName + ' ' + getComputedStyle(e).color); }
      const b = getComputedStyle(document.body).backgroundColor; if (!/255, 255, 255|0, 0, 0, 0/.test(b)) bad.add('page ' + b); return [...bad]; })()"""), [])
    data = base64.b64decode((await p.call('Page.printToPDF', {'preferCSSPageSize': True}))['data'])
    check('a file of some pages', [data[:5], 2 <= len(re.findall(rb'/Type\s*/Page\b', data)) <= 12], [b'%PDF-', True])
    p.keep('underlag.pdf', data)
    await p.call('Emulation.setEmulatedMedia', {'media': ''})


# ── How it looks ─────────────────────────────────────────────────────────────

# Fields whose text does not have room, and whatever goes outside the window. An amount has at most twelve digits; a phone has room for ten.
OUTSIDE = """(() => {
  const out = [], w = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > w) out.push('the page is ' + document.documentElement.scrollWidth + ' wide');
  for (const e of document.querySelectorAll('#sru *, header *, footer *, #sru-besked, #sru-fraga[open]')) {
    if (!e.checkVisibility({ visibilityProperty: true }) || e.closest('.sru-rulla, .sru-flikar, pre, nav, .dold, details:not([open]) > :not(summary)')) continue;
    const r = e.getBoundingClientRect();
    if (r.width && (r.right > w + 1 || r.left < -1)) out.push(`${e.tagName}.${e.className} ${Math.round(r.left)}–${Math.round(r.right)}`);
    if (e.matches('input[type=text]') && e.scrollWidth > e.clientWidth + 1 && (w > 720 || e.value.length < 14)) out.push(`no room for ${e.value} in ${e.id}`);
  }
  const width = (e) => Math.round(e.getBoundingClientRect().width);
  for (const e of document.querySelectorAll('#sru-konton .sru-rulla')) {
    if (e.scrollWidth > e.clientWidth) out.push(`${e.scrollWidth - e.clientWidth} px of the accounts to be pulled forward`);
    if (width(e.querySelector('.t')) < 110) out.push(`${width(e.querySelector('.t'))} px for the name of an account`);
  }
  const text = document.querySelector('#sru-blad tr.sru-rad > .t');
  if (text && width(text) < (w > 720 ? 160 : 100)) out.push(`${width(text)} px for the text of a row`);
  return out.slice(0, 5);
})()"""


async def bredd(p, check):
    """From a small phone to a wide screen: nothing outside, and room for every amount."""
    for d, forms in {'INK2': ['INK2R', 'INK2S', 'N3B', 'K10'], 'INK3': ['INK3R'], 'NE': ['NE']}.items():
        await p.load()
        await p.example(d)
        for f in forms:
            if await p.tab_id(f) is None:
                await p.choose('#sru-lagg-till', f)
                await p.need(f, "document.querySelector('.sru-flik[aria-selected=true] b').textContent", f)
        if d == 'INK2':
            await p.tab_named('INK2R')
            await p.write(box('7410'), '999999999999')
            await p.write(box('7411'), '9999999999')
            await p.press('#sru-konton [data-on-click="sru:alla-konton"]')
            await p.press('#sru-blad .sru-mer[data-kod="7513"]')
            await p.press('#sru-blad .sru-mer[data-kod="7410"]')
        for f in forms:
            await p.tab_named(f)
            wrong = {}
            for w in (320, 360, 414, 560, 700, 720, 721, 768, 834, 900, 1024, 1060, 1061, 1200, 1280, 1440, 1920):
                await p.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False})
                await p.need(f'{w} px', 'innerWidth', w)
                got = await p.ev(OUTSIDE)
                if got:
                    wrong[w] = got
            check(f'{f}: nothing outside the window and room for the amounts, 320 to 1920 px', wrong, {})
            await p.call('Emulation.setDeviceMetricsOverride', {'width': 1400, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False})
            await p.need('1400 px', 'innerWidth', 1400)


async def telefon(p, check):
    """A phone, with fingers."""
    await p.load(width=360, height=740, touch=True)
    await p.tap('#sru-exempel')
    await p.need('the example read', '!!KVOT_SRU_UI.arbete.bok')
    small = "[...document.querySelectorAll('input:not([type=checkbox], [type=radio], [type=file]), select, textarea')].filter(e => e.checkVisibility({ visibilityProperty: true }) && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id || e.className)"
    check('a tap in a field does not zoom the page', await p.ev(small), [])
    check('a list is as tall as the fields beside it', await p.ev(UNEVEN), [])
    check('nothing outside', await p.ev(OUTSIDE), [])
    await p.shot('phone-1.png')
    await p.tap('#sru-blad .sru-mer[data-kod="7511"]')
    check('a tap on a row folds it out', [await p.until("!!document.querySelector('#mer-b2-7511')"), await p.ev(OUTSIDE), await p.ev(small)], [True, [], []])
    await p.tap(box('7410'))
    await p.need('the keyboard in the field', 'document.activeElement.dataset.kod', '7410')
    await p.ev('document.activeElement.select()')
    await p.type('5')
    await p.key('Enter')
    check('Enter goes on to the next row', [await p.ev('document.activeElement.dataset.kod'), await p.field('7410')], ['7411', '5'])
    check('digits only on its keyboard where there is no minus', await p.ev(f"document.querySelector('{box('7410')}').inputMode + '|' + document.querySelector('{box('7450')}').inputMode"), await p.ev("(t => (t('7410') ? 'numeric' : '') + '|' + (t('7450') ? 'numeric' : ''))(k => { const f = KVOT_SRU.faltkod('INK2R', k, '2026P4'), g = KVOT_SRU_PROVA.granser(f.typ); return g.min >= 0 && !g.decimaler; })"))
    await p.tap('#sru-spara-meny > summary')
    check('the menu has the width of the row, and is inside the window', await p.ev("(([m, b]) => [m.left - b.left, m.right - b.right, m.left >= 0 && m.right <= innerWidth && m.width > 200])(['#sru-spara-meny > div', '#sru-spara-meny'].map(s => document.querySelector(s).getBoundingClientRect()))"), [0, 0, True])
    await p.shot('phone-2.png')
    await p.tap('#filerna')
    await p.open(p.file('hb.se', book('INK4')))
    await p.need('the question', "document.getElementById('sru-fraga').open")
    check('and so is a question', [await p.ev("(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight)(document.getElementById('sru-fraga').getBoundingClientRect())"), await p.ev(small)], [True, []])
    await p.shot('phone-3.png')
    await p.tap('#sru-fraga [data-svar="nytt"]')
    check('and a message', [await p.until("KVOT_SRU_UI.arbete.bok.fil", 'hb.se'), await p.ev("(r => r.left >= 0 && r.right <= innerWidth && r.bottom <= document.querySelector('footer').getBoundingClientRect().top)(document.getElementById('sru-besked').getBoundingClientRect())")], ['hb.se', True])
    for name in ('INK4S', 'INK4DU 1'):
        await p.tap(f'#{await p.tab_id(name)}')
        await p.need(name, "document.querySelector('.sru-flik[aria-selected=true] b').textContent", name)
        check(f'{name} on a phone', [await p.ev(OUTSIDE), await p.ev(small)], [[], []])
    accounts = "(b => [b.scrollWidth <= b.clientWidth, [...b.querySelectorAll('select')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 250; })])(document.querySelector('#sru-konton .sru-rulla'))"
    await p.tap('#sru-konton [data-on-click="sru:alla-konton"]')
    check('the accounts and their rows without pulling sideways', await p.until(accounts, [True, True]), [True, True])
    check('and no headings of columns that are not there', await p.ev("[...document.querySelectorAll('#sru-konton thead, #sru-blad thead')].map(e => e.checkVisibility())"), [False, False])
    await p.ev("document.getElementById('sru-perioder').closest('details').open = true")
    dates = "(b => { b.scrollLeft = 200; const r = b.getBoundingClientRect(), c = b.querySelector('tbody td').getBoundingClientRect(); return [b.scrollLeft, Math.round(c.left - r.left), document.elementFromPoint(c.left + 5, c.top + 5) === b.querySelector('tbody td')]; })(document.getElementById('sru-perioder'))"
    await p.ev("document.getElementById('sru-perioder').scrollIntoView({ block: 'center' })")
    check('the dates are pulled sideways, and the period they are for stays', await p.ev(dates), [200, 0, True])
    large = "[...document.querySelectorAll('#sru button, #sru select, #sru summary, .sru-ruta')].filter(e => e.checkVisibility({ visibilityProperty: true }) && !e.closest('p, li, td, dt, .sru-panel') && e.getBoundingClientRect().height < 24).map(e => e.id || e.className || e.textContent.slice(0, 20))"
    check('the buttons are large enough to hit', await p.ev(large), [])
    await p.load(width=844, height=390, touch=True)
    await p.example('INK2')
    check('a phone on its side', [await p.ev(small), await p.ev(OUTSIDE)], [[], []])
    await p.load(width=360, height=740, touch=True)
    await p.example('INK3')
    pair = """(e => [...e.querySelectorAll('td.b')].map(c => getComputedStyle(c, '::before').content.slice(1, -1)).concat(...[...e.querySelectorAll('input')].map((i, n, all) => i.getBoundingClientRect().width > 100 && (!n || i.getBoundingClientRect().left > all[0].getBoundingClientRect().right))))(document.querySelector('#sru-blad tr[data-kod="8651"]'))"""
    check('two amounts on a row stand side by side, each with its heading', await p.ev(pair), ['Bokfört', 'Tas upp eller dras av', True, True])
    check('and one amount at the right, as on the other forms', await p.ev("(e => innerWidth - e.getBoundingClientRect().right < 30)(document.querySelector('#sru-blad tr.sru-rad:not(.par) td.skriv input'))"), True)


# The contrast of every text there is with what is behind it, as WCAG counts it.
CONTRAST = """(() => {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const light = ([r, g, b]) => [r, g, b].map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = (e) => { const stack = []; for (let n = e; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3]) stack.push(c); if (c[3] === 1) break; } return stack.reverse().reduce((b, c) => over(c, b), [255, 255, 255, 1]); };
  const bad = new Map();
  const look = (e, color, what) => {
    const s = getComputedStyle(e), size = parseFloat(s.fontSize), need = size >= 24 || (size >= 18.66 && s.fontWeight >= 700) ? 3 : 4.5;
    const b = behind(e), f = over(rgba(color), b), [hi, lo] = [light(f), light(b)].sort((x, y) => y - x), ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < need) bad.set(`${e.tagName.toLowerCase()}.${e.className} ${what}`, Math.round(ratio * 100) / 100);
  };
  for (const e of document.querySelectorAll('#sru *, #sru-besked, #sru-besked *, #sru-fraga[open], #sru-fraga[open] *')) {
    if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.matches(':disabled, option, optgroup') || e.closest(':disabled')) continue;
    if ([...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) || (e.matches('input[type=text], select, textarea') && e.value)) look(e, getComputedStyle(e).color, 'text');
    if (e.matches('input[placeholder]') && !e.value) look(e, getComputedStyle(e, '::placeholder').color, 'placeholder');
  }
  return Object.fromEntries(bad);
})()"""


async def utseende(p, check):
    """Light and dark: every text can be read, the open form is one with its sheet, and the keyboard can be seen."""
    for theme in ('light', 'dark'):
        await p.load(theme=theme)
        check(f'{theme}: an empty page can be read', await p.ev(CONTRAST), {})
        await p.example('INK2')
        await p.write(box('7410'), '12x')
        await p.write(box('7411'), '5')
        await p.press('#sru-konton [data-on-click="sru:alla-konton"]')
        await p.press('#sru-blad .sru-mer[data-kod="7411"]')
        await p.need('the row folded out', "!!document.querySelector('#mer-b2-7411')")
        await p.ev("document.querySelectorAll('#sru details').forEach(e => { e.open = true; })")
        await p.write('#sru-ar-till', '2026-02-31')
        await p.need('the fault in the year', "!!document.querySelector('#sru-ar-till[aria-invalid]')")
        check(f'{theme}: with a book, a fault, a value of one’s own and all folded out', await p.ev(CONTRAST), {})
        line = "(a => a[0] !== a[1])(['#sru-ar-till', '#sru-ar-fran'].map(s => getComputedStyle(document.querySelector(s)).borderTopColor))"
        check(f'{theme}: a field with a fault has a line of another colour', await p.ev(line), True)
        marks = "(c => [c[0].line !== c[2].line, c[1].line === c[2].line, ...c.map(e => e.bar !== 'none')])(['7410', '7411', '7412'].map(k => document.querySelector(`#sru-blad tr[data-kod=\"${k}\"] td.b`)).map(e => ({ line: getComputedStyle(e.querySelector('input')).borderBottomColor, bar: getComputedStyle(e).boxShadow })))"
        check(f'{theme}: and so has a row of a form, and a value of one’s own a bar beside it', await p.ev(marks), [True, True, True, True, False])
        await p.shot(f'look-{theme}.png')
        await p.tab_named('INK2S')
        check(f'{theme}: INK2S', await p.ev(CONTRAST), {})
        ground = "['.sru-flik[aria-selected=true]', '#sru-blad', '.sru-flik[aria-selected=false]'].map(s => { for (let e = document.querySelector(s); e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/, 0\\)$/.test(c)) return c; } })"
        opened, sheet, other = await p.ev(ground)
        check(f'{theme}: the open form has the colour of the sheet under it, and the others not', [opened == sheet, other != sheet], [True, True])
        await p.open(p.file('hb.se', book('INK4')))
        await p.need('the question', "document.getElementById('sru-fraga').open")
        check(f'{theme}: a question can be read', await p.ev(CONTRAST), {})
        await p.answer('nytt')
        await p.need('the message', "!document.getElementById('sru-besked').hidden")
        check(f'{theme}: and a message', await p.ev(CONTRAST), {})
        await p.press('.sru-flik[aria-selected=true]')
        rings = {}
        for _ in range(60):
            await p.key('Tab')
            got = await p.ev("(e => { const s = getComputedStyle(e), c = getComputedStyle(e.closest('label, .sru-ruta, td') || e); return e === document.body ? '' : [e.id || e.className || e.tagName, s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1 || s.boxShadow !== 'none' || c.outlineStyle !== 'none' || c.boxShadow !== 'none']; })(document.activeElement)")
            if got and not got[1]:
                rings[got[0]] = 1
        check(f'{theme}: where the keyboard is can be seen', rings, {})


async def tangenter(p, check):
    """Without a mouse, from the top of the page to the files."""
    await p.load()
    await p.example('INK2')
    await p.ev("document.getElementById('sru-valj') && document.getElementById('sru-deklaration').focus()")
    order = []
    for _ in range(400):
        await p.key('Tab')
        got = await p.ev("(e => e.closest('#sru') ? (e.id || e.dataset.kod || e.className || e.tagName) : '')(document.activeElement)")
        if not got:
            break
        order.append(got)
    stops = ['sru-orgnr', 'sru-ar-till', 'sru-period', 'flik-b2', 'sru-lagg-till', 'sru-sok', 'f-b2-7201', 'f-b2-7528', 'lev-samma', 'lev-postnr']
    found = [s for s in stops if s in order]
    check('Tab reaches them all, in the order they stand', [found, [order.index(s) for s in found] == sorted(order.index(s) for s in found)], [stops, True])
    check('the row of forms is one stop', [s for s in order if s.startswith('flik-')], ['flik-b2'])
    check('a button that does nothing yet is passed by', 'sru-hamta' in order, False)

    check('everything there is to use has a name', await p.nameless(), [])
    await p.ev("document.querySelector('#sru-blad .sru-mer[data-kod=\"7513\"]').focus()")
    await p.key('Enter')
    check('a row folded out with Enter', await p.until("!!document.querySelector('#mer-b2-7513')"), True)
    check('and the keyboard is where it was', await p.ev("document.activeElement.matches('.sru-mer[data-kod=\"7513\"]')"), True)
    await p.key(' ')
    check('folded in with the space bar', await p.until("!!document.querySelector('#mer-b2-7513')", False), False)

    await p.ev("document.querySelector('#sru-spara-meny > summary').focus()")
    await p.key('Enter')
    await p.need('the menu', "document.getElementById('sru-spara-meny').open")
    await p.key('Tab')
    check('into the menu', await p.ev("document.activeElement.dataset.onClick"), 'sru:excel')
    await p.key('Escape')
    check('Escape closes it and goes back', [await p.until("document.getElementById('sru-spara-meny').open", False), await p.ev("document.activeElement.tagName")], [False, 'SUMMARY'])

    await p.ev("document.getElementById('sru-namn').focus()")
    await p.open(p.file('hb.se', book('INK4')))
    await p.need('the question', "document.getElementById('sru-fraga').open")
    check('a question has the keyboard, and a name', [await p.ev("document.activeElement.closest('#sru-fraga') !== null"), await p.nameless()], [True, []])
    await p.key('Tab')
    await p.key('Tab')
    await p.key('Enter')
    check('answered with it: Avbryt, and back where one was', [await p.until("document.getElementById('sru-fraga').open", False), await p.work('d.bok.fil'), await p.ev('document.activeElement.id')], [False, 'exempel.se', 'sru-namn'])


# ── Drawn in place ───────────────────────────────────────────────────────────

SNAPSHOT = """(() => {
  const out = [];
  /* A work that is read again numbers its forms from the first. */
  const order = [...document.querySelectorAll('.sru-flik')].map(e => e.dataset.block);
  const number = (t) => t.replace(/\\bb\\d+\\b/g, (b) => (order.includes(b) ? `B${order.indexOf(b) + 1}` : b));
  const walk = (n) => {
    if (n.nodeType === 3) { const t = n.nodeValue.replace(/\\s+/g, ' ').trim(); if (t) out.push(t); return; }
    if (n.nodeType !== 1) return;
    const names = [...n.attributes].filter(a => a.name !== 'style').map(a => `${a.name}=${a.name === 'class' ? a.value.replace(/ ?blink/, '') : number(a.value.replace(/\\s+/g, ' '))}`).sort().join(' ');
    out.push(`<${n.tagName} ${names} ${n.matches('input, select, textarea') ? `[${n.value}|${n.checked ?? ''}]` : ''}>`);
    n.childNodes.forEach(walk);
  };
  for (const id of ['sru-kallor', 'sru-konton', 'sru-flikar', 'sru-lagg-till', 'sru-blad', 'sru-genvagar', 'sru-period', 'sru-klart', ...['utfall', 'avstamning', 'forslag', 'forain', 'kontroll'].map(k => `sru-kort-${k}`)]) walk(document.getElementById(id));
  return out;
})()"""


# 150 things done at random, the same every time: written, ticked, moved, folded out, added and taken away.
CHANGES = """(async () => {
  let seed = 11; const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const pick = (s) => { const l = [...document.querySelectorAll(s)].filter(e => !e.disabled && e.checkVisibility()); return l.length ? l[random(l.length)] : null; };
  const fire = (e, ...kinds) => kinds.forEach(k => e.dispatchEvent(new Event(k, { bubbles: true })));
  const set = (e, v) => { e.focus(); e.value = v; fire(e, 'input'); e.blur(); };
  const done = {};
  for (let i = 0; i < 150; i++) {
    const what = random(12);
    const e = [() => pick('#sru-blad .sru-tabell input[type=text]'), () => pick('#sru-blad .sru-tabell input[type=text]'), () => pick('#sru-blad .sru-tabell input[type=text]'), () => pick('.sru-flik'), () => pick('#sru-blad input[type=checkbox]:not(#sru-ifyllda)'),
      () => pick('.sru-forslag input'), () => pick('#sru-konton select'), () => pick('#sru-blad .sru-mer'), () => document.getElementById('sru-lagg-till'), () => pick('#sru-blad .sru-detalj [data-on-click="sru:aterstall"]'),
      () => (random(3) ? null : pick('#sru-blad [data-on-click="sru:ta-bort-blankett"]')), () => pick('#sru-konton [data-on-click="sru:alla-konton"]')][what]();
    if (!e) continue;
    done[what] = (done[what] || 0) + 1;
    /* What is not a whole number in a field for one is not kept: it may be half of a personal number. */
    if (what < 3) set(e, e.closest('.bred') ? '559999-9991' : ['', '5', '120000', '12x', '-7', '99'][random(6)]);
    else if (what === 6) { e.value = e.options[random(e.options.length)].value; fire(e, 'change'); }
    else if (what === 8) { e.value = ['N9', 'K10', 'FRI', 'INK4DU', 'N3B'][random(5)]; fire(e, 'change'); }
    else e.click();
  }
  document.querySelectorAll('#sru-blad .sru-mer[aria-expanded=true]').forEach(e => e.click());
  if (document.querySelector('#sru-konton [data-on-click="sru:alla-konton"][aria-expanded=true]')) document.querySelector('#sru-konton [data-on-click="sru:alla-konton"]').click();
  document.activeElement.blur();
  return Object.keys(done).length;
})()"""


async def ritning(p, check):
    """The page is changed where it stands. After many changes it must be what it is when it is drawn from nothing."""
    for d in ('INK2', 'INK3', 'INK4'):
        await p.load()
        await p.example(d)
        steps = await p.ev(CHANGES)
        await p.saved()
        before = await p.ev(SNAPSHOT)
        await p.reload()
        after = await p.ev(SNAPSHOT)
        different = [(a, b) for a, b in zip(before, after) if a != b][:3] if isinstance(before, list) and isinstance(after, list) else [before, after]
        check(f'{d}: 150 changes later it is what it is drawn from nothing', [steps >= 10, len(before) == len(after), different], [True, True, []])


async def helfonster(p, check):
    """The full window: the site's bars are away, and the row of forms stays at the top."""
    await p.load()
    await p.example('INK2')
    await p.press('.kvot-fullbtn')
    check('the bars are away', await p.until("['header', 'footer'].map(s => document.querySelector(s).getBoundingClientRect().height)", [0, 0]), [0, 0])
    await p.ev("document.querySelector('#sru-blad tr[data-kod=\"7528\"]').scrollIntoView({ block: 'center' })")
    check('the row of forms stays in sight', await p.until("(r => r.top >= 0 && r.top < 60)(document.querySelector('.sru-flikrad').getBoundingClientRect())"), True)
    await p.press('.kvot-fullbtn')
    check('and back', await p.until("document.querySelector('header').getBoundingClientRect().height > 0"), True)


PARTS = {f.__name__: f for f in (start, exempel, forslag, falt, andra, kontona, flikar, panel, filer, spara, nasta_ar, tva_flikar, hamta, excel,
                                 papper, bredd, telefon, utseende, tangenter, ritning, helfonster)}

if __name__ == '__main__':
    run(PARTS)
