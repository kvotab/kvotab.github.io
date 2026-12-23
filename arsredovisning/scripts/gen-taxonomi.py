"""Skriv arsredovisning/js/arsred-taxonomi.js ur K2-taxonomins officiella filer.

Kör:

    LINKBASES=/någon/mapp python3 arsredovisning/scripts/gen-taxonomi.py --hamta
    LINKBASES=/någon/mapp python3 arsredovisning/scripts/gen-taxonomi.py

Det första hämtar filerna i KALLOR till mappen, det andra läser dem och skriver
arsred-taxonomi.js. Ingenting utom BAS-luckorna och ordningen på raderna i
förändringen av eget kapital är skrivet för hand.
"""
import collections
import html
import json
import os
import re
import sys

SRC = os.path.join(os.environ.get('LINKBASES', '.'), '')
OUT = os.environ.get('UT') or os.path.join(
    os.path.dirname(os.path.abspath(__file__)), '..', 'js', 'arsred-taxonomi.js')

# Filens namn här -> var den ligger på http://xbrl.taxonomier.se/
VERSION = '2021-10-31'
_FORM = 'se/fr/gaap/k2/form/%s/' + VERSION + '/%s-' + VERSION + '-%s.xml'
_GEN = 'se/common/base/se-gen-base/' + VERSION + '/se-gen-base-' + VERSION
_BAS = 'se/common/shared/reference/bas/se-gen-base/' + VERSION + '/se-gen-base-%s-' + VERSION + '-ref-bas.xml'
KALLOR = {
    'labels-sv.xml': _GEN + '-label-std-sv.xml',
    'gen-base.xsd': _GEN + '.xsd',
    'k2ext-label-sv.xml': 'se/common/domain/gaap/se-k2-ext/%s/se-k2-ext-%s-label-sv.xml' % (VERSION, VERSION),
    'fcd-presentation.xml': _FORM % ('se-k2-fcd', 'se-k2-fcd', 'presentation'),
    'fdr-presentation.xml': _FORM % ('se-k2-fdr', 'se-k2-fdr', 'presentation'),
    'fdr-calculation.xml': _FORM % ('se-k2-fdr', 'se-k2-fdr', 'calculation'),
    'fisbn-pres.xml': _FORM % ('se-k2-fisbn', 'se-k2-fisbn', 'presentation'),
    'fisbn-calc.xml': _FORM % ('se-k2-fisbn', 'se-k2-fisbn', 'calculation'),
    'fbs-pres.xml': _FORM % ('se-k2-fbs', 'se-k2-fbs', 'presentation'),
    'fbs-calc.xml': _FORM % ('se-k2-fbs', 'se-k2-fbs', 'calculation'),
    'fdisc-presentation.xml': _FORM % ('se-k2-fdisc', 'se-k2-fdisc', 'presentation'),
    'fsign-presentation.xml': _FORM % ('se-k2-fsign', 'se-k2-fsign', 'presentation'),
    # Taxonomins egen koppling från BAS-konto till element, en fil per kontoplan.
    'ref-bas-2026.xml': _BAS % 'rbas2026',
    'ref-bas-2024.xml': _BAS % 'rbas2024',
    # Bolagsverkets del: fastställelseintyget och de lydelser det får ha.
    'comp-base.xsd': 'se/common/base/se-comp-base/2020-12-01/se-comp-base-2020-12-01.xsd',
}

if '--hamta' in sys.argv:
    import urllib.request
    os.makedirs(SRC, exist_ok=True)
    for namn, stig in KALLOR.items():
        if os.path.exists(SRC + namn):
            continue
        with urllib.request.urlopen('http://xbrl.taxonomier.se/' + stig, timeout=60) as svar:
            data = svar.read()
        with open(SRC + namn, 'wb') as f:
            f.write(data)
        print('hämtade', namn)
    sys.exit(0)


def las(namn):
    with open(SRC + namn, encoding='utf-8') as f:
        return f.read()


# ── Läs länkbaserna ───────────────────────────────────────────────────────────

def _labels(namn):
    """Alla etiketter per element och roll ur en label-länkbas."""
    s = las(namn)
    loc = {m.group(2): m.group(1).split('_', 1)[-1]
           for m in re.finditer(r'<link:loc[^>]*xlink:href="[^"#]*#([^"]+)"[^>]*xlink:label="([^"]+)"', s)}
    res = collections.defaultdict(dict)
    for m in re.finditer(r'<link:label\b([^>]*)>(.*?)</link:label>', s, re.S):
        a, body = m.group(1), re.sub(r'\s+', ' ', m.group(2)).strip()
        lab = (re.search(r'xlink:label="([^"]+)"', a) or [None, None])[1]
        role = (re.search(r'xlink:role="[^"]*/([^"/]+)"', a) or [None, None])[1]
        if lab: res[lab][role] = body
    out = collections.defaultdict(dict)
    for a, b in re.findall(r'<link:labelArc[^>]*xlink:from="([^"]+)"[^>]*xlink:to="([^"]+)"', s):
        if a in loc and b in res: out[loc[a]].update(res[b])
    return out

STD = _labels('labels-sv.xml')       # se-gen-base, rollen label
EXT = _labels('k2ext-label-sv.xml')  # se-k2-ext, terse/total/periodStart/periodEnd

def label_for(name, pref):
    """Etiketten uppställningen ber om, annars standardetiketten.

    Fallordningen är medveten. Ett element som bara bär periodStart- och
    periodEndLabel i K2-utvidgningen — Aktiekapital och BalanseratResultat gör
    det, för förändringar i eget kapital — fick annars "Belopp vid årets
    ingång" som namn mitt i balansräkningen."""
    if pref:
        for src in (EXT, STD):
            if pref in src.get(name, {}):
                return src[name][pref]
    if 'label' in STD.get(name, {}):
        return STD[name]['label']
    for role in ('terseLabel', 'label', 'verboseLabel'):
        if role in EXT.get(name, {}):
            return EXT[name][role]
    return name

def _arcs(namn, arc):
    s = las(namn)
    loc, pref = {}, {}
    for m in re.finditer(r'<link:loc[^>]*xlink:href="[^"#]*#([^"]+)"[^>]*xlink:label="([^"]+)"', s):
        ident = m.group(1)
        name = ident.split('_', 1)[-1]
        loc[m.group(2)] = name
        # Prefixet står i locatorns id, före understrecket.
        if '_' in ident:
            pref.setdefault(name, ident.rsplit('_', 1)[0])
    PREFIX.update(pref)
    rows = []
    for m in re.finditer(r'<link:%s\b([^>]*)/?>' % arc, s):
        a = m.group(1)
        g = lambda k: (re.search(k + r'="([^"]+)"', a) or [None, None])[1]
        p, c = loc.get(g('xlink:from')), loc.get(g('xlink:to'))
        if p and c:
            rows.append((p, c, float(g('order') or 0),
                         (g('preferredLabel') or '').rsplit('/', 1)[-1], float(g('weight') or 1)))
    return rows

PREFIX = {}
BAL, PERIOD = {}, {}
for m in re.finditer(r'<xsd:element\b([^>]*)/?>', las('gen-base.xsd')):
    a = m.group(1)
    g = lambda k: (re.search(k + r'="([^"]+)"', a) or [None, None])[1]
    if not g('name'):
        continue
    if g('xbrli:balance'):
        BAL[g('name')] = g('xbrli:balance')
    # periodType avgör vilken sorts kontext faktumet får. Balansposter är
    # instant, resultatposter duration; taggas en balanspost mot en period
    # blir instansen ogiltig.
    if g('xbrli:periodType'):
        PERIOD[g('name')] = g('xbrli:periodType')

def _tree(arcs):
    kids = collections.defaultdict(list)
    children = set()
    for p, c, o, pl, w in arcs:
        kids[p].append((o, c, pl)); children.add(c)
    out = []
    def walk(n, d, pl):
        out.append({'n': n, 'd': d, 'l': label_for(n, pl),
                    'a': n.endswith('Abstract') or n.endswith('Tuple'),
                    'b': BAL.get(n, ''), 'p': PREFIX.get(n, 'se-gen-base'),
                    't': PERIOD.get(n, ''), 'pl': pl})
        for o, c, p in sorted(kids.get(n, [])):
            walk(c, d + 1, p)
    for r in sorted(p for p in kids if p not in children):
        walk(r, 0, '')
    return out

SECTIONS = {'cd': ('fcd', False), 'dr': ('fdr', True), 'is': ('fisbn', True),
            'bs': ('fbs', True), 'disc': ('fdisc', False), 'sign': ('fsign', False)}
PRES = {'fisbn': 'fisbn-pres.xml', 'fbs': 'fbs-pres.xml'}
CALCF = {'fisbn': 'fisbn-calc.xml', 'fbs': 'fbs-calc.xml'}
d = {}
for key, (form, has_calc) in SECTIONS.items():
    pres = PRES.get(form, form + '-presentation.xml')
    d[key] = {'rows': _tree(_arcs(pres, 'presentationArc')), 'calc': collections.defaultdict(list)}
    if has_calc:
        for p, c, o, pl, w in _arcs(CALCF.get(form, form + '-calculation.xml'), 'calculationArc'):
            d[key]['calc'][p].append([c, w])

def rows(section, keep=None, drop=None):
    out = []
    for r in d[section]['rows']:
        if drop and any(re.search(p, r['n']) for p in drop): continue
        if keep and not any(re.search(p, r['n']) for p in keep): continue
        out.append({'n': r['n'], 'd': r['d'], 'l': r['l'], 'p': r['p'],
                    **({'a': 1} if r['a'] else {}),
                    **({'b': r['b']} if r['b'] else {}),
                    **({'t': r['t']} if r['t'] else {})})
    return out

# Räkningarna går in hela: de är den lagstadgade uppställningen.
IS = rows('is')
BS = rows('bs')
SIGN = rows('sign')
CD = rows('cd')

# Förvaltningsberättelsen och noterna är stora; det här är vad ett mindre
# aktiebolag behöver av dem.
DR_KEEP = [r'^Forvaltningsberattelse', r'^VerksamhetenAbstract$', r'^AllmantVerksamheten$',
           r'^VasentligaHandelserRakenskapsaret$', r'^Flerarsoversikt', r'^Nettoomsattning$',
           r'^ResultatEfterFinansiellaPoster$', r'^Soliditet$', r'^Tillgangar$',
           r'^MedelantaletAnstallda$', r'^KommentarFlerarsoversikt$',
           r'^ForandringEgetKapital', r'^ForandringEgetKapita', r'^Aktiekapital$', r'^Reservfond$', r'^Overkursfond',
           r'^Uppskrivningsfond$', r'^BalanseratResultat$', r'^AretsResultatEgetKapital$',
           r'^BundetEgetKapital$', r'^FrittEgetKapital', r'^Resultatdisposition$',
           r'^ForslagDisposition', r'^DispositionerVinstForlustKommentar$',
           r'^ResultatdispositionAbstract$', r'^Nyckeltalsdefinitioner$',
           r'^StyrelsensYttrandeVinstutdelning$', r'^KommentarFlerarsoversikt$',
           r'^ForandringEgetKapitalKommentar$']
DR = rows('dr', keep=DR_KEEP)

NOT_KEEP = [r'^NoterAbstract$', r'^RedovisningsprinciperAbstract$',
            r'^RedovisningsVarderingsprinciper$', r'^NotMedelantaletAnstallda',
            r'^MedelantaletAnstallda', r'^NotStalldaSakerheter$', r'^StalldaSakerheter$',
            r'^NotEventualforpliktelser$', r'^EventualForpliktelser$',
            r'^UpplysningarBalansrakningenAbstract$', r'^OvrigaUpplysningarAbstract$',
            r'^AvskrivningsprincipMateriellAnlaggningstillgang',
            r'^AvskrivningsprincipImmateriellAnlaggningstillgang',
            r'^AvskrivningarMateriellaAnlaggningstillgangarKommentar$',
            r'^RedovisningsprinciperTjansteOchEntreprenaduppdrag$',
            r'^RedovisningsprinciperBristandeJamforbarhetAndradePrinciper$',
            r'^NotExceptionellaIntakterKostnaderKommentar$',
            r'^NotLanSakerheterAtagandenFormanLedandeBefattningshavare$',
            r'^LangfristigaSkulderForfallerSenare5Ar$', r'^NotLangfristigaSkulderKommentar$',
            r'^StalldaSakerheter(Foretagsinteckningar|Fastighetsinteckningar|TillgangarAganderattsforbehall'
            r'|BelanadeFordringar|AndraStalldaSakerheter)$', r'^NotStalldaSakerheterKommentarer$',
            r'^NotEventualForpliktelserKommentar$',
            r'^TillgangarAvsattningarSkulder(Post|Balanspost|PerTyp)$',
            r'^NotUpplysningModerforetagKommentar$',
            r'^NotVasentligaHandelserRakenskapsaretsSlut$', r'^NotAndraOvrigaUpplysningar$']
NOTER = []
_sedda = set()
for r in rows('disc', keep=NOT_KEEP):
    # Avskrivningsprincipernas element står en gång per tillgångsslag i formuläret.
    if r['n'].startswith('Avskrivningsprincip') and r['n'] in _sedda:
        continue
    _sedda.add(r['n'])
    NOTER.append(r)

CALC = {}
for section in ('is', 'bs'):
    for parent, kids in d[section]['calc'].items():
        CALC.setdefault(parent, [])
        for name, weight in kids:
            if [name, weight] not in CALC[parent]:
                CALC[parent].append([name, weight])

# ── Noter om anläggningstillgångar ────────────────────────────────────────────

# Ett förändringselements värde är positivt i den riktning namnet anger: en
# försäljning minskar anskaffningsvärdet och en återförd nedskrivning minskar de
# ackumulerade nedskrivningarna, men båda taggas som positiva tal. -1 märker de
# rörelserna. Resten ökar gruppens belopp, eller går åt endera hållet
# (omklassificering, fusion, omräkningsdifferens) och bär då sitt eget tecken.
MINSKAR = re.compile(r'Forsaljningar(Utrangeringar|RespUtrangeringar)?$|AterfordaNedskrivningar$'
                     r'|RegleradeFordringar$|Bortskriv|AretsAmorteringar$|AterbetalningLamnatAktieagartillskott$'
                     r'|Aterbetal(da|ade)Forskott$|AretsAvskrivningarUppskrivetBelopp$')
DELAR = (('uppskrivning', re.compile(r'Uppskrivningar$')), ('nedskrivning', re.compile(r'Nedskrivningar$')),
         ('avskrivning', re.compile(r'Avskrivningar$')),
         ('anskaffning', re.compile(r'(Anskaffningsvarden|BetaldaForskott)$')))

def anlaggningsnoter():
    ut, trad = [], d['disc']['rows']
    for i, r in enumerate(trad):
        if not (r['d'] == 2 and re.match('Not[A-Z]', r['n'])):
            continue
        slut = next((j for j in range(i + 1, len(trad)) if trad[j]['d'] <= r['d']), len(trad))
        barn = trad[i + 1:slut]
        summa = next((x for x in barn if x['d'] == 3 and x['pl'] == 'totalLabel'), None)
        if not summa or not any(x['pl'] == 'periodStartLabel' for x in barn) or summa['n'] == 'StalldaSakerheter':
            continue
        delar, oppen = [], None
        for x in barn:
            if x['d'] == 4 and x['pl'] == 'periodStartLabel':
                slag = next((k for k, p in DELAR if p.search(x['n'])), None)
                assert slag, x['n']
                oppen = [slag, x['n'], []]
                delar.append(oppen)
            elif x['d'] == 3:
                # Efter tabellen kommer t.ex. förteckningen över ägda företag.
                oppen = None
            elif x['d'] == 5 and oppen and not x['a']:
                oppen[2].append([x['n'], x['l'], -1 if MINSKAR.search(x['n']) else 1])
        kommentar = next((x['n'] for x in barn if x['d'] == 3 and x['n'].startswith('Not')
                          and x['n'].endswith('Kommentar')), '')
        ut.append({'post': summa['n'], 'rubrik': next(x['l'] for x in BS if x['n'] == summa['n']),
                   'kommentar': kommentar, 'delar': delar})
    return ut

ANLAGGNING = anlaggningsnoter()
assert len(ANLAGGNING) == 19, len(ANLAGGNING)
_poster = {r['n'] for r in BS}
assert all(n['post'] in _poster for n in ANLAGGNING)

# Avskrivningsprinciperna är tupler, en per tillgångsslag; barnen heter olika för
# materiella och immateriella tillgångar.
AVSKRIVNING = []
for r in d['disc']['rows']:
    m = re.match(r'Avskrivningsprincip(Im)?[mM]ateriellaAnlaggningstillgangar(\w+)Tuple$', r['n'])
    if m:
        post = {'Byggnader': 'ByggnaderMark'}.get(m.group(2), m.group(2))
        assert post in _poster, post
        AVSKRIVNING.append([post, r['n'], 'AvskrivningsprincipImmateriellAnlaggningstillgang' if m.group(1)
                            else 'AvskrivningsprincipMateriellAnlaggningstillgang'])
assert len(AVSKRIVNING) == 8, len(AVSKRIVNING)

# ── Förändringen av eget kapital ──────────────────────────────────────────────

# Raderna i matrisen, i den ordning en årsredovisning brukar ha dem. Elementet är
# olika i varje kolumn; nyckeln är det som håller ihop raden.
RORELSER = [
    ['nyrakning', 'Balanseras i ny räkning', r'BalanserasNyRakning$'],
    ['utdelning', 'Utdelning', r'Utdelning$'],
    ['tillskott', 'Erhållna aktieägartillskott', r'ErhallnaAktieagartillskott$'],
    ['aterbetalning', 'Återbetalning av aktieägartillskott', r'AterbetalningAktieagartillskott$'],
    ['nyemission', 'Nyemission', r'Nyemission$'],
    ['fondemission', 'Fondemission', r'Fondemission$'],
    ['minskning', 'Minskning av aktiekapital', r'(MinskningAktiekapital|AterbetalningAktieagare)$'],
    ['minskningOverkurs', 'Minskning av bunden överkursfond', r'MinskningBunden\w+$'],
    ['reservfond', 'Förändring av reservfond', r'(ForandringReservfond|AretsResultatReservfond)$'],
    ['forlust', 'Täckning av förlust', r'TackningForlust$'],
    ['uppskrivning', 'Uppskrivning av anläggningstillgång', r'UppskrivningAnlaggningstillgang$'],
    ['upplosning', 'Upplösning av uppskrivningsfond', r'UpplosningUppskrivningsfond$'],
    ['egnaAktier', 'Förvärv av egna aktier', r'(Resultat|Forandring)EgnaAktier$'],
    ['overlatelse', 'Överlåtelse av egna aktier', r'OverlatelseEgnaAktier$'],
    ['fusion', 'Fusionsdifferens', r'Fusionsdifferens$'],
    ['arets', 'Årets resultat', r'(AretsResultat|Totalt)AretsResultat$'],
]
# Som ovan: -1 där ett positivt värde betyder att kolumnen minskar.
EK_MINSKAR = {
    'utdelning': '*', 'aterbetalning': '*', 'egnaAktier': '*', 'minskningOverkurs': 'OverkursfondBunden Totalt',
    'nyrakning': 'Overkursfond AretsResultatEgetKapital', 'minskning': 'Aktiekapital Totalt',
    'forlust': 'Aktiekapital OverkursfondBunden Uppskrivningsfond Reservfond Overkursfond',
    'upplosning': 'Uppskrivningsfond',
    'fondemission': 'Uppskrivningsfond Reservfond Overkursfond BalanseratResultat AretsResultatEgetKapital',
}

def egetkapital():
    ut, trad = [], d['dr']['rows']
    start = next(i for i, r in enumerate(trad) if r['n'] == 'ForandringEgetKapitalAbstract')
    djup = trad[start]['d']
    kolumn = None
    for r in trad[start + 1:]:
        if r['d'] <= djup:
            break
        if r['d'] == djup + 1:
            kolumn = {'rubrik': r['l'], 'element': None, 'rorelser': []}
            ut.append(kolumn)
        elif r['pl'] == 'periodStartLabel':
            kolumn['element'] = r['n']
        elif r['d'] == djup + 3:
            nyckel = next((k for k, _, p in RORELSER if re.search(p, r['n'])), None)
            assert nyckel, r['n']
            kort = 'Totalt' if kolumn['element'].endswith('Totalt') else kolumn['element']
            minskar = EK_MINSKAR.get(nyckel, '')
            kolumn['rorelser'].append([nyckel, r['n'],
                                       -1 if minskar == '*' or kort in minskar.split() else 1])
    return ut

EGETKAPITAL = egetkapital()
assert [k['element'] for k in EGETKAPITAL] == [
    'Aktiekapital', 'EjRegistreratAktiekapital', 'OverkursfondBunden', 'Uppskrivningsfond', 'Reservfond',
    'Overkursfond', 'BalanseratResultat', 'AretsResultatEgetKapital', 'ForandringEgetKapitalTotalt']
for k in EGETKAPITAL:
    nycklar = [x[0] for x in k['rorelser']]
    assert len(nycklar) == len(set(nycklar)), (k['element'], nycklar)

# ── BAS-konto -> element ──────────────────────────────────────────────────────

def ref_bas(namn):
    """Taxonomins egen koppling: konto -> element i räkningarna, utan summor.

    Länkbasen anger intervall som "30xx-37xx", "1336-1337" eller "221x". Ett
    konto står på sin post och på varje summa ovanför den; bara posten är med."""
    s = las(namn)
    loc = dict((b, a.split('_', 1)[-1]) for a, b in
               re.findall(r'<link:loc\b[^>]*xlink:href="[^"#]*#([^"]+)"[^>]*xlink:label="([^"]+)"', s))
    ref = collections.defaultdict(list)
    for m in re.finditer(r'<link:reference\b([^>]*)>(.*?)</link:reference>', s, re.S):
        lab = re.search(r'xlink:label="([^"]+)"', m.group(1)).group(1)
        ref[lab] += re.findall(r'<ref:Number>([^<]+)</ref:Number>', m.group(2))
    poster = {r['n'] for r in IS + BS if not r.get('a') and r['n'] not in CALC}
    ut = collections.defaultdict(set)
    for a, b in re.findall(r'<link:referenceArc\b[^>]*xlink:from="([^"]+)"[^>]*xlink:to="([^"]+)"', s):
        if loc[a] not in poster:
            continue
        for tal in ref[b]:
            fran, till = (tal.split('-') + [tal])[:2]
            for konto in range(int(fran.replace('x', '0')), int(till.replace('x', '9')) + 1):
                ut[konto].add(loc[a])
    return ut

BAS26, BAS24 = ref_bas('ref-bas-2026.xml'), ref_bas('ref-bas-2024.xml')
assert BAS26 and not [k for k, v in BAS26.items() if len(v) > 1]

# Vad taxonomins tabell inte täcker. 's' är hämtat ur den koppling till raderna i
# INK2 som BAS ger ut (https://www.bas.se/kontoplaner/sru/), och de raderna följer
# samma uppställning; 'e' är sidans eget förslag, efter vad som står på raderna
# intill i kontoplanen. Det som inte går att avgöra av kontonumret står inte med,
# och lämnas till den som läser. Den första raden som har kontot gäller.
LUCKOR = [
    [1010, 1019, 'KoncessionerPatentLicenserVarumarkenLiknandeRattigheter', 'e'],
    [1090, 1099, 'KoncessionerPatentLicenserVarumarkenLiknandeRattigheter', 'e'],
    [1100, 1109, 'ByggnaderMark', 'e'], [1160, 1179, 'ByggnaderMark', 'e'], [1190, 1199, 'ByggnaderMark', 'e'],
    [1200, 1209, 'MaskinerAndraTekniskaAnlaggningar', 'e'],
    [1270, 1279, 'InventarierVerktygInstallationer', 'e'],
    [1330, 1339, 'AndelarIntresseforetagGemensamtStyrdaForetag', 's'],
    [1340, 1349, 'FordringarIntresseforetagGemensamtStyrdaForetagLangfristiga', 's'],
    [1370, 1379, 'AndraLangfristigaFordringar', 's'],
    [1390, 1399, 'AndraLangfristigaFordringar', 'e'],
    [1400, 1409, 'LagerRavarorFornodenheter', 'e'], [1430, 1439, 'LagerRavarorFornodenheter', 'e'],
    [1500, 1509, 'Kundfordringar', 'e'], [1590, 1599, 'Kundfordringar', 'e'],
    [1540, 1549, 'Kundfordringar', 's'], [1580, 1589, 'Kundfordringar', 's'],
    [1570, 1579, 'FordringarIntresseforetagGemensamtStyrdaForetagKortfristiga', 's'],
    [1670, 1679, 'FordringarIntresseforetagGemensamtStyrdaForetagKortfristiga', 's'],
    [1600, 1609, 'OvrigaFordringarKortfristiga', 'e'], [1610, 1699, 'OvrigaFordringarKortfristiga', 's'],
    [1800, 1899, 'OvrigaKortfristigaPlaceringar', 's'],
    [1900, 1909, 'KassaBankExklRedovisningsmedel', 'e'],
    [2090, 2090, 'BalanseratResultat', 'e'], [2092, 2092, 'BalanseratResultat', 'e'],
    [2100, 2109, 'Periodiseringsfonder', 'e'],
    [2160, 2199, 'OvrigaObeskattadeReserver', 's'],
    [2200, 2209, 'OvrigaAvsattningar', 'e'], [2210, 2299, 'OvrigaAvsattningar', 's'],
    [2370, 2379, 'SkulderIntresseforetagGemensamtStyrdaForetagLangfristiga', 's'],
    [2300, 2309, 'OvrigaLangfristigaSkulder', 'e'], [2310, 2399, 'OvrigaLangfristigaSkulder', 's'],
    [2470, 2479, 'SkulderIntresseforetagGemensamtStyrdaForetagKortfristiga', 's'],
    [2500, 2599, 'Skatteskulder', 's'],
    [2870, 2879, 'SkulderIntresseforetagGemensamtStyrdaForetagKortfristiga', 's'],
    [2600, 2899, 'OvrigaKortfristigaSkulder', 's'],
    [4900, 4999, 'ForandringLagerProdukterIArbeteFardigaVarorPagaendeArbetenAnnansRakning', 's'],
    [7700, 7799, 'AvskrivningarNedskrivningarMateriellaImmateriellaAnlaggningstillgangar', 's'],
    [8000, 8099, 'ResultatAndelarKoncernforetag', 's'],
    [8100, 8199, 'ResultatAndelarIntresseforetagGemensamtStyrda', 's'],
    [8200, 8299, 'ResultatOvrigaFinansiellaAnlaggningstillgangar', 's'],
    [8300, 8399, 'OvrigaRanteintakterLiknandeResultatposter', 's'],
    [8840, 8849, 'OvrigaBokslutsdispositioner', 's'], [8860, 8899, 'OvrigaBokslutsdispositioner', 's'],
    [8900, 8979, 'SkattAretsResultat', 's'],
]

def valj(konto):
    if konto in BAS26:
        return next(iter(BAS26[konto])), 'b'
    # 8990-8999 bär bokföringsprogrammets egen resultatrad. Räknades den med
    # blev årets resultat dubbelt, eftersom det räknas fram ur raderna ovanför.
    if 8990 <= konto <= 8999:
        return '', 'e'
    for fran, till, element, kalla in LUCKOR:
        if fran <= konto <= till:
            return element, kalla
    return None

def intervall(par):
    """Hopslagna intervall [från, till, *värden] ur (konto, värden)."""
    ut = []
    for konto, varden in par:
        if ut and ut[-1][1] == konto - 1 and ut[-1][2:] == list(varden):
            ut[-1][1] = konto
        else:
            ut.append([konto, konto, *varden])
    return ut

BAS = intervall((k, valj(k)) for k in range(1000, 9000) if valj(k))
# Bokslut för år som började före BAS 2026 använder den äldre kontoplanen. Bara
# konton där den är entydig och säger något annat står här.
BAS_TIDIGARE = intervall((k, (next(iter(v)), 'b')) for k, v in sorted(BAS24.items())
                         if len(v) == 1 and valj(k) and next(iter(v)) != valj(k)[0])
_kanda = {r['n'] for r in IS + BS if not r.get('a') and r['n'] not in CALC}
assert all(r[2] in _kanda or not r[2] for r in BAS + BAS_TIDIGARE)

# ── Fastställelseintyget ──────────────────────────────────────────────────────

_comp = las('comp-base.xsd')
_typer = {m.group(1): [html.unescape(v) for v in re.findall(r'<xsd:enumeration value="([^"]*)"', m.group(2))]
          for m in re.finditer(r'<xsd:complexType name="(\w+)">(.*?)</xsd:complexType>', _comp, re.S)}
BOL = [
    ['FaststallelseResultatBalansrakning', 'balans', 'Intyg om fastställd resultat- och balansräkning'],
    ['Arsstamma', 'balans', 'Datum för årsstämman'],
    ['ArsstammaResultatDispositionGodkannaStyrelsensForslag', 'balans', 'Årsstämmans beslut om vinstdisposition'],
    ['ArsstammaResultatDispositionInteGodkannaStyrelsensForslag', 'balans', 'Årsstämmans beslut att inte följa förslaget'],
    ['ArsstammaResultatDispositionBeslutstext', 'balans', 'Vad årsstämman beslöt i stället'],
    ['IntygandeOriginalInnehall', 'balans', 'Intyg om att innehållet motsvarar originalet'],
    ['UnderskriftFaststallelseintygElektroniskt', 'balans', 'Elektroniskt underskriven av'],
    ['UnderskriftFaststallelseintygForetradareTilltalsnamn', 'period', 'Tilltalsnamn'],
    ['UnderskriftFaststallelseintygForetradareEfternamn', 'period', 'Efternamn'],
    ['UnderskriftFaststallelseintygForetradareForetradarroll', 'period', 'Företrädarroll'],
    ['UnderskriftFastallelseintygDatum', 'balans', 'Datum för underskrift av fastställelseintyget'],
]
# Kontexten skrivs för hand men kontrolleras mot schemat.
INTYG = {}
for namn, kontext, _ in BOL:
    a = re.search(r'<xsd:element name="%s"[^>]*>' % namn, _comp).group(0)
    assert re.search(r'periodType="(\w+)"', a).group(1) == {'balans': 'instant', 'period': 'duration'}[kontext], namn
    lydelser = _typer.get(re.search(r' type="(?:[\w-]+:)?(\w+)"', a).group(1))
    if lydelser:
        INTYG[namn] = lydelser
assert len(INTYG) == 6, sorted(INTYG)

# ── Skriv filen ───────────────────────────────────────────────────────────────

HEADER = '''/* ==========================================================================
   arsred-taxonomi.js — K2-taxonomins uppställning, som data

   Genererad ur Bolagsverkets och taxonomier.se:s officiella länkbaser för
   K2-taxonomin 2021-10-31:

     se-k2-fisbn  resultaträkning, kostnadsslagsindelad   (presentation + calculation)
     se-k2-fbs    balansräkning                           (presentation + calculation)
     se-k2-fdr    förvaltningsberättelse                  (presentation)
     se-k2-fdisc  noter                                   (presentation)
     se-k2-fsign  underskrifter                           (presentation)
     se-k2-fcd    dokumentuppgifter                       (presentation)
     se-gen-base  elementens balansriktning, svenska etiketter och BAS-konton
     se-k2-ext    terse- och totalLabel för uppställningen
     se-comp-base fastställelseintyget och de lydelser det får ha

   Rader: n = elementnamn, d = djup i uppställningen, l = svensk etikett,
   p = namnrymdsprefix, a = rubrikrad utan eget värde, b = debit eller credit,
   t = instant eller duration, vilket avgör vilken sorts kontext faktumet får.

   Balansriktningen är det som gör tecknen rätt utan gissningar. Ett SIE-saldo
   är debetpositivt; taxonomins värde är positivt i elementets egen riktning,
   så ett kreditelement får saldot negerat. Nettoomsättning 3041 står som
   -1 924 852 i SIE och blir +1 924 852 i taxonomin; kostnadskonto 5010 står
   som +60 000 och förblir +60 000, precis som i Bolagsverkets exempelfil, där
   minustecknet framför kostnaderna är text utanför det taggade elementet.

   Förvaltningsberättelsen och noterna är beskurna till det ett mindre
   aktiebolag behöver; resultat- och balansräkningen är kompletta.

   Regenerera med arsredovisning/scripts/gen-taxonomi.py om taxonomin uppdateras.
   ========================================================================== */

const KVOT_ARSRED_TAXONOMI = Object.freeze({
'''

def js(name, value, indent='  '):
    return '%s%s: %s,\n' % (indent, name, json.dumps(value, ensure_ascii=False, separators=(',', ':')))

def js_rader(name, values, indent='  '):
    """Som js(), men med en rad per värde, så att en ändring syns i en diff."""
    inre = ',\n'.join(indent + '  ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for v in values)
    return '%s%s: [\n%s,\n%s],\n' % (indent, name, inre, indent)

with open(OUT, 'w', encoding='utf-8') as f:
    f.write(HEADER)
    f.write('  /* Taxonomiingångarna. Samma par som Bolagsverkets exempelfil och som\n'
            '     Gredor skickar i produktion. */\n')
    f.write(js('ENTRY', ['http://xbrl.taxonomier.se/se/fr/gaap/k2/risbs/2021-10-31/se-k2-risbs-2021-10-31.xsd',
                         'http://xbrl.taxonomier.se/se/fr/gaap/coa/rplc/2020-12-01/se-coa-rplc-2020-12-01.xsd']))
    f.write('\n  /* Namnrymderna handlingen deklarerar. */\n')
    f.write(js('NS', {
        'xhtml': 'http://www.w3.org/1999/xhtml',
        'ix': 'http://www.xbrl.org/2013/inlineXBRL',
        'ixt': 'http://www.xbrl.org/inlineXBRL/transformation/2010-04-20',
        'link': 'http://www.xbrl.org/2003/linkbase',
        'xlink': 'http://www.w3.org/1999/xlink',
        'xbrli': 'http://www.xbrl.org/2003/instance',
        'iso4217': 'http://www.xbrl.org/2003/iso4217',
        'se-gen-base': 'http://www.taxonomier.se/se/fr/gen-base/2021-10-31',
        'se-cd-base': 'http://www.taxonomier.se/se/fr/cd-base/2021-10-31',
        'se-mem-base': 'http://www.taxonomier.se/se/fr/mem-base/2021-10-31',
        'se-gaap-ext': 'http://www.taxonomier.se/se/fr/gaap/gaap-ext/2021-10-31',
        'se-bol-base': 'http://www.bolagsverket.se/se/fr/comp-base/2020-12-01',
        'se-k2-type': 'http://www.taxonomier.se/se/fr/k2/datatype',
    }))
    for name, value, note in (
            ('CD', CD, 'Dokumentuppgifter, de fakta som ligger i ix:hidden.'),
            ('DR', DR, 'Förvaltningsberättelse: verksamheten, flerårsöversikt,\n     förändringar i eget kapital och resultatdisposition.'),
            ('IS', IS, 'Resultaträkning, kostnadsslagsindelad. Komplett.'),
            ('BS', BS, 'Balansräkning. Komplett.'),
            ('NOTER', NOTER, 'Noter: redovisningsprinciper, medelantalet anställda,\n     ställda säkerheter, eventualförpliktelser och de övriga ett mindre bolag\n     kan behöva. Anläggningstillgångarnas noter står för sig i ANLAGGNING.'),
            ('SIGN', SIGN, 'Underskrifter och revisorspåteckning.')):
        f.write('\n  /* %s */\n' % note)
        f.write(js(name, value))
    f.write('\n  /* Summeringar ur calculation-länkbaserna: förälder -> [barn, vikt].\n'
            '     Vikten är relativ förälderns balansriktning, så en kostnad som\n'
            '     minskar ett kreditsaldo har vikt -1. */\n')
    f.write(js('CALC', CALC))
    f.write('\n  /* Noterna om anläggningstillgångar, en per post: ingående och utgående\n'
            '     belopp har samma element på var sin balansdag, och rörelserna\n'
            '     däremellan ett element var. Rörelser: [element, etikett, riktning],\n'
            '     där -1 betyder att ett positivt värde minskar gruppens belopp. */\n')
    f.write(js_rader('ANLAGGNING', ANLAGGNING))
    f.write('\n  /* Avskrivningsprinciper: [post, tupel, början på barnens namn]. */\n')
    f.write(js_rader('AVSKRIVNING', AVSKRIVNING))
    f.write('\n  /* Förändringen av eget kapital, en kolumn i taget: elementet för ingående\n'
            '     och utgående belopp, och rörelserna som [nyckel, element, riktning].\n'
            '     Nyckeln håller ihop raden; riktningen är som i ANLAGGNING. */\n')
    f.write(js_rader('EGETKAPITAL', EGETKAPITAL))
    f.write(js('RORELSER', [[k, l] for k, l, _ in RORELSER]))
    f.write('\n  /* BAS-kontointervall -> post: [från, till, element, källa]. Källan är\n'
            '     b = taxonomins egen koppling till BAS 2026 (se-gen-base-rbas2026)\n'
            '     s = BAS egen koppling till raderna i INK2, där taxonomins har luckor\n'
            '     e = sidans eget förslag, där ingen av dem säger något.\n'
            '     Ett konto som inte står här går inte att avgöra av sitt nummer. Tomt\n'
            '     element betyder att kontot lämnas utanför: 8990-8999 bär\n'
            '     bokföringsprogrammets egen resultatrad, och årets resultat räknas fram\n'
            '     ur raderna ovanför. Varje koppling går att ändra per konto på sidan. */\n')
    f.write(js_rader('BAS', BAS))
    f.write('\n  /* Räkenskapsår som började tidigare än så följer den äldre kontoplanen,\n'
            '     som säger något annat om de här kontona. */\n')
    f.write(js('BAS_FRAN', '2026-01-01'))
    f.write(js_rader('BAS_TIDIGARE', BAS_TIDIGARE))
    f.write("\n  /* Fastställelseintyget. Elementen ligger i se-bol-base, alltså i\n"
            "     Bolagsverkets egen del av taxonomin, och nås via coa-ingången. Vilken\n"
            "     kontext varje faktum bär är blandat där: intygandet hör till\n"
            "     balansdagen, företrädarens namn till räkenskapsåret.\n"
            "     Stavningen UnderskriftFastallelseintygDatum saknar ett s. Det är\n"
            "     taxonomins egen stavning, inte ett skrivfel här. */\n")
    f.write(js('BOL', BOL))
    f.write("\n  /* De lydelser schemat tillåter, ord för ord. En annan text, eller samma\n"
            "     text med ett datum i, gör handlingen ogiltig. */\n")
    f.write(js('INTYG', INTYG))
    f.write('});\n')
print('skrev', OUT)
