"""Skriv inkomstdeklaration/js/sru-data.js ur Skatteverkets och BAS egna tabeller.

Källorna ska ligga i två kataloger:

  SRU_KALLOR  en underkatalog per utgåva, med utgåvans namn: 2025P4, 2026P4.
              I var och en ligger utgåvans zip uppackad: en fältnamnstabell
              per blankett och värdeförrådet. De hämtas från "Teknisk
              information om filöverföring":
              https://www.skatteverket.se/foretag/inkomstdeklaration/
              forredovisningsbyraer/tekniskinformationomfiloverforing.
              4.13948c0e18e810bfa0cca8.html

  SRU_BAS     BAS kopplingstabeller, alla i samma katalog:
              https://www.bas.se/kontoplaner/sru/

Kör:  SRU_KALLOR=./skv SRU_BAS=./bas python3 inkomstdeklaration/scripts/gen-sru.py

Utgåvan byts en gång om året: hämta den nya, lägg den i en egen underkatalog
och lägg in dess datum i PERIODER nedan. Skriptet säger till om en blankett
saknar beskrivning, om en regeltext inte går att tolka och om BAS pekar på en
fältkod som inte finns på blanketten; det slutar då utan att skriva något.
"""
import json, os, re, xml.etree.ElementTree as ET, zipfile

import xlrd

SKV = os.environ.get('SRU_KALLOR', './skv')
BAS = os.environ.get('SRU_BAS', './bas')
OUT = os.environ.get('SRU_UT') or os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'js', 'sru-data.js')

# ── Inlämningarna ─────────────────────────────────────────────────────────────
# Vilka blanketter som hör ihop, vilken av dem som är räkenskapsschemat och
# vilken BAS-tabell som fyller det. "krets" säger om inlämningen görs av en
# juridisk eller en fysisk person, och paras ihop med samma ord i BESKRIVNING
# när väljaren ska sortera fram de blanketter som kan bli aktuella.
DEKLARATIONER = [
    {'id': 'INK2', 'namn': 'Inkomstdeklaration 2',
     'vem': 'Aktiebolag och ekonomiska föreningar',
     'blanketter': ['INK2', 'INK2R', 'INK2S'], 'rakenskapsschema': 'INK2R', 'bas': 'INK2', 'krets': 'juridisk'},
    {'id': 'INK3', 'namn': 'Bilagor till Inkomstdeklaration 3',
     'vem': 'Ideella föreningar, stiftelser och trossamfund',
     'blanketter': ['INK3R', 'INK3S', 'INK3K', 'INK3SUF', 'INK3SUS'],
     'rakenskapsschema': 'INK3R', 'bas': 'INK3', 'krets': 'juridisk'},
    {'id': 'INK4', 'namn': 'Bilagor till Inkomstdeklaration 4',
     'vem': 'Handelsbolag och kommanditbolag',
     'blanketter': ['INK4R', 'INK4S', 'INK4DU'], 'rakenskapsschema': 'INK4R', 'bas': 'INK4', 'krets': 'juridisk'},
    {'id': 'NE', 'namn': 'NE — enskild näringsverksamhet',
     'vem': 'Enskilda näringsidkare, bilaga till Inkomstdeklaration 1',
     'blanketter': ['NE', 'NEA'], 'rakenskapsschema': 'NE', 'bas': 'NE', 'krets': 'fysisk'},
]

# ── Vad blanketterna heter ────────────────────────────────────────────────────
# Fältnamnstabellerna bär bara blankettens SKV-nummer, inte dess namn — en
# tabell över 37 koder utan en rad om vad var och en är gör valet till en
# gissning. Namnen är därför skrivna av hand ur Skatteverkets blankettregister
# (sidorna /blanketter/info/<SKV-nummer>), och den korta raden efter namnet är
# en sammanfattning av vad blanketten innehåller.
#
# "vem" säger vem som lämnar blanketten, och används bara till att sortera
# fram de rimliga i väljaren:
#
#   juridisk  aktiebolag, föreningar, stiftelser, handelsbolag — INK2/3/4
#   fysisk    fysiska personer och dödsbon — bilagor till INK1, dit NE hör
#   bada      förekommer hos båda
#
# Indelningen är en hjälp att hitta rätt, inte en regel om vad som får lämnas.
# Sidans lista har därför alla blanketter, i tre grupper.
BESKRIVNING = {
    'INK1': ('Inkomstdeklaration 1',
             'Huvudblankett för fysiska personer och dödsbon', 'fysisk'),
    'INK2': ('Inkomstdeklaration 2',
             'Huvudblankett för aktiebolag och ekonomiska föreningar', 'juridisk'),
    'INK2R': ('Räkenskapsschema',
              'Balans- och resultaträkning för aktiebolag (bilaga till INK2)', 'juridisk'),
    'INK2S': ('Skattemässiga justeringar',
              'Från bokfört till skattemässigt resultat (bilaga till INK2)', 'juridisk'),
    'INK3K': ('Kapitalinkomster m.m.',
              'För den som bara har inkomst av kapital eller från handelsbolag '
              '(bilaga till INK3)', 'juridisk'),
    'INK3R': ('Räkenskapsschema',
              'Balans- och resultaträkning för föreningar och stiftelser '
              '(bilaga till INK3)', 'juridisk'),
    'INK3S': ('Skattemässiga justeringar',
              'Från bokfört till skattemässigt resultat (bilaga till INK3)', 'juridisk'),
    'INK3SUF': ('Särskild uppgift – ideella föreningar och trossamfund',
                'Ändamål, verksamhet och fullföljd för den som är allmännyttig '
                '(bilaga till INK3)', 'juridisk'),
    'INK3SUS': ('Särskild uppgift – stiftelser',
                'Ändamål, destinatärer och utbetalningar (bilaga till INK3)', 'juridisk'),
    'INK4R': ('Räkenskapsschema',
              'Balans- och resultaträkning för handelsbolag (bilaga till INK4)', 'juridisk'),
    'INK4S': ('Skattemässiga justeringar',
              'Från bokfört till skattemässigt resultat (bilaga till INK4)', 'juridisk'),
    'INK4DU': ('Delägaruppgifter',
               'Ett block per delägare i handelsbolaget (bilaga till INK4)', 'juridisk'),
    'NE': ('Inkomst av näringsverksamhet',
           'Årsbokslut och skattemässiga justeringar för enskilda näringsidkare '
           '(bilaga till INK1)', 'fysisk'),
    'NEA': ('Komplement till NE',
            'En blankett per verksamhet när flera redovisas var för sig', 'fysisk'),
    'N3A': ('Andel i handelsbolag – fysisk person och dödsbo',
            'Delägarens del av bolagets resultat (bilaga till INK1)', 'fysisk'),
    'N3B': ('Andel i handelsbolag – juridisk person',
            'Delägarens del av bolagets resultat', 'juridisk'),
    'N4': ('Uppskov – näringsverksamhet',
           'Uppskov med beskattning vid andelsbyte m.m.', 'bada'),
    'N7': ('Övertagande – fonder och fördelningsbelopp',
           'Övertagna periodiseringsfonder, expansionsfond och sparat '
           'fördelningsbelopp', 'bada'),
    'N8': ('Skogsavdrag och substansminskningsavdrag', 'En rad per fastighet', 'bada'),
    'N9': ('Begränsning av ränteavdrag m.m.',
           'Negativt räntenetto. Bifogas INK2, INK3 eller INK4 i vissa fall', 'juridisk'),
    'N12': ('Ersättningsfond',
            'Avsatt, nyttjad och återförd ersättningsfond (bilaga till NE, INK2, '
            'INK3 eller INK4)', 'bada'),
    'K2': ('Uppskov – bostad',
           'Återföring eller slutligt uppskov efter en bostadsförsäljning', 'fysisk'),
    'K4': ('Försäljning – värdepapper m.m.',
           'Aktier, fonder och andra delägarrätter', 'fysisk'),
    'K5': ('Försäljning – småhus', 'Kapitalvinst eller kapitalförlust på ett småhus',
           'fysisk'),
    'K6': ('Försäljning – bostadsrätt',
           'Kapitalvinst eller kapitalförlust på en bostadsrätt', 'fysisk'),
    'K7': ('Försäljning – näringsfastighet',
           'Kapitalvinst eller kapitalförlust på en näringsfastighet', 'fysisk'),
    'K8': ('Försäljning – näringsbostadsrätt',
           'Kapitalvinst eller kapitalförlust på en näringsbostadsrätt', 'fysisk'),
    'K9': ('Försäljning och bostadsförmån – oäkta bostadsrätt',
           'Andel i ett oäkta bostadsföretag', 'fysisk'),
    'K10': ('Kvalificerade andelar – fåmansföretag',
            'Gränsbelopp, utdelning och kapitalvinst för delägaren', 'fysisk'),
    'K10A': ('Kvalificerade övriga delägarrätter',
             'Konvertibler, optioner och vinstandelsbevis i fåmansföretag', 'fysisk'),
    'K11': ('Investeraravdrag', 'Avdrag för andelar i mindre företag', 'fysisk'),
    'K12': ('Okvalificerade andelar – onoterade företag',
            'Utdelning och kapitalvinst på onoterade andelar', 'fysisk'),
    'K13': ('Andelsbyte – kvalificerade andelar m.m.',
            'Uppskov med beskattningen vid ett andelsbyte', 'fysisk'),
    'K15A': ('Avyttring – andel i handelsbolag',
             'Kapitalvinst på en andel i ett handelsbolag', 'fysisk'),
    'K15B': ('Avyttring – andel i handelsbolag, näring',
             'När avyttringen redovisas i inkomstslaget näringsverksamhet', 'fysisk'),
    'FRI': ('Fritextbrev',
            'Övriga upplysningar till Skatteverket om det som deklareras', 'bada'),
    'T1': ('Inkomst av tjänst i vissa fall',
           'Lön, arvode, royalty och forskarstipendium utan kontrolluppgift', 'fysisk'),
    'T2': ('Inkomstgivande hobby', 'Överskott eller underskott av en hobbyverksamhet',
           'fysisk'),
}

# ── Beskattningsperioderna ────────────────────────────────────────────────────
# [period, testingången öppnar, produktionsingången öppnar, sista dag för en
# fysisk person, sista dag för en juridisk person]. Avskrivna ur tabellerna i
# "Nyheter från och med beskattningsperiod …", kapitel 3, i varje utgåva.
# INK1 lämnas bara för P4.
PERIODER = [
    ['2025P4', '2025-12-15', '2026-01-07', '2026-05-04', '2026-08-03'],
    ['2026P1', '2026-03-10', '2026-04-24', '', '2026-12-01'],
    ['2026P2', '2026-03-10', '2026-04-24', '', '2027-01-15'],
    ['2026P3', '2026-03-10', '2026-04-24', '', '2027-04-01'],
    ['2026P4', '2026-12-15', '2027-01-07', '2027-05-03', '2027-08-02'],
    ['2027P1', '2027-01-07', '2027-02-01', '', '2027-12-01'],
    ['2027P2', '2027-03-10', '2027-04-23', '', '2028-01-17'],
    ['2027P3', '2027-03-10', '2027-04-23', '', '2028-04-03'],
]

# ── Blanketternas rubriker ────────────────────────────────────────────────────
# Fältnamnstabellen är en rak lista; rubrikerna står bara på blankettbilden
# (SKV269 blankettbilder med fältnamn). Avskrivna ur den, med koden för
# rubrikens första fält. Två nivåer: en rubrik, eller "rubrik / underrubrik".
RUBRIKER = {
    'INK2': [('7104', 'Underlag för inkomstskatt'), ('7131', 'Underlag för riskskatt'),
             ('7132', 'Underlag för särskild löneskatt'),
             ('7153', 'Underlag för avkastningsskatt'),
             ('1581', 'Underlag för skattereduktion'), ('1582', 'Underlag för skattereduktion')],
    'INK2R': [('7201', 'Tillgångar / Immateriella anläggningstillgångar'),
              ('7214', 'Materiella anläggningstillgångar'),
              ('7230', 'Finansiella anläggningstillgångar'),
              ('7241', 'Varulager m.m.'), ('7251', 'Kortfristiga fordringar'),
              ('7270', 'Kortfristiga placeringar'), ('7281', 'Kassa och bank'),
              ('7301', 'Eget kapital och skulder / Eget kapital'),
              ('7321', 'Obeskattade reserver'), ('7331', 'Avsättningar'),
              ('7350', 'Långfristiga skulder'), ('7360', 'Kortfristiga skulder'),
              ('7410', 'Resultaträkning')],
    'INK2S': [('7650', 'Skattemässiga justeringar'), ('8020', 'Övriga uppgifter'),
              ('8040', 'Upplysningar om årsredovisningen')],
    'INK3K': [('8602', 'Intäkts- och kostnadsposter')],
    'INK3R': [('8720', 'Tillgångar / Anläggningstillgångar'), ('8726', 'Omsättningstillgångar'),
              ('8735', 'Eget kapital och skulder / Eget kapital'),
              ('8736', 'Obeskattade reserver'), ('8738', 'Avsättningar'), ('8740', 'Skulder'),
              ('8650', 'Resultaträkning / Intäkter'), ('8750', 'Kostnader'),
              ('8655', 'Finansiella poster'), ('8659', 'Bokslutsdispositioner m.m.'),
              ('8663', 'Årets resultat')],
    'INK3S': [('8686', 'Skattemässiga justeringar'), ('8030', 'Övriga uppgifter'),
              ('8040', 'Upplysningar om årsbokslutet/årsredovisningen')],
    'INK3SUF': [('8822', 'Ändamål enligt stadgarna'), ('8614', 'Fastighet'),
                ('8640', 'Intäkter som du inte ska betala skatt för'),
                ('8713', 'Kostnader som du inte kan göra avdrag för')],
    'INK3SUS': [('8806', 'Ändamål enligt stadgarna')],
    'INK4R': [('7201', 'Tillgångar / Immateriella anläggningstillgångar'),
              ('7214', 'Materiella anläggningstillgångar'),
              ('7236', 'Finansiella anläggningstillgångar'), ('7247', 'Varulager m.m.'),
              ('7253', 'Kortfristiga fordringar'), ('7272', 'Kortfristiga placeringar m.m.'),
              ('7310', 'Eget kapital och skulder / Eget kapital'),
              ('7322', 'Obeskattade reserver'), ('7331', 'Avsättningar'),
              ('7353', 'Långfristiga skulder'), ('7362', 'Kortfristiga skulder'),
              ('7410', 'Resultaträkning')],
    'INK4S': [('7650', 'Skattemässiga justeringar'), ('8020', 'Övriga uppgifter'),
              ('8040', 'Upplysningar')],
    'NE': [('7200', 'Tillgångar / Anläggningstillgångar'), ('7240', 'Omsättningstillgångar'),
           ('7300', 'Eget kapital och skulder / Eget kapital'), ('7320', 'Obeskattade reserver'),
           ('7330', 'Avsättningar'), ('7380', 'Skulder'),
           ('7400', 'Resultaträkning / Intäkter'), ('7500', 'Kostnader'),
           ('7504', 'Avskrivningar'), ('7440', 'Årets resultat'),
           ('8046', 'Upplysningar om årsbokslutet'),
           ('7600', 'Skattemässiga justeringar av bokfört resultat'),
           ('8000', 'Övriga uppgifter')],
    'NEA': [('7200', 'Tillgångar / Anläggningstillgångar'), ('7240', 'Omsättningstillgångar'),
            ('7300', 'Eget kapital och skulder / Eget kapital'), ('7320', 'Obeskattade reserver'),
            ('7330', 'Avsättningar'), ('7380', 'Skulder'),
            ('7400', 'Resultaträkning / Intäkter'), ('7500', 'Kostnader'),
            ('7504', 'Avskrivningar'), ('7440', 'Årets resultat'),
            ('7600', 'Skattemässiga justeringar av bokfört resultat')],
    'N3B': [('7800', 'A. Beräkning av resultat'),
            ('7806', 'B. Beräkning av anskaffningsutgift för handelsbolaget'),
            ('8080', 'C. Begränsat ansvar')],
    'N4': [('8500', 'A. Andelsbyten / 1. Vinst avyttrade aktier/andelar'),
           ('8512', '2. Begärt uppskov'),
           ('8532', '3. Vinst vid byte av mottagna aktier/andelar'),
           ('8544', '4. Uppskov som ska tas upp som intäkt'),
           ('8557', 'B. Koncerninterna andelsavyttringar / 1. Uppskov som ska tas upp som intäkt'),
           ('8570', 'C. Övrigt / 1. Specifikation av kvarvarande uppskov (frivillig uppgift)')],
    'N7': [('8580', 'A. Uppgifter om övertagare och överlåtare m.m.'),
           ('8346', 'B. Fonder och fördelningsbelopp som har övertagits')],
    'N8': [('8440', 'A. Skogsavdrag / 1. Begärt skogsavdrag för beskattningsåret'),
           ('8450', '2. Återfört skogsavdrag för beskattningsåret'),
           ('8400', '3. Ökat eller minskat avdragsutrymme på grund av förvärv eller överlåtelse'),
           ('8441', 'B. Skogsavdrag på fastighet i utlandet / 1. Fylls i det år avdraget görs'),
           ('8444', '2. Fastighet i utlandet vid beskattningsårets utgång'),
           ('8447', '3. Ny ägare om fastigheten har överlåtits genom arv, gåva eller liknande'),
           ('8460', 'C. Substansminskningsavdrag / 1. Begärt substansminskningsavdrag för beskattningsåret'),
           ('8480', '2. Återfört substansminskningsavdrag för beskattningsåret'),
           ('8465', '3. Ökat eller minskat avdragsutrymme på grund av förvärv eller överlåtelse')],
    'N9': [('8200', 'A. Ränteutgifter som ska ingå i räntenettot'),
           ('8209', 'B. Ränteinkomster och beräkning av räntenetto'),
           ('8215', 'C. Koncernutjämning av räntenetto'),
           ('8221', 'Övertaget negativt räntenetto från koncernföretag'),
           ('8231', 'D. Avdragsunderlag och avdragsutrymme (EBITDA-regeln)'),
           ('8326', 'E. Avdrag för årets negativa räntenetto och kvarstående negativa räntenetton'),
           ('8247', 'F. Förenklingsregeln för företag i intressegemenskap / Intressegemenskap 1'),
           ('8263', 'Intressegemenskap 2'),
           ('8279', 'G. Kvarstående negativa räntenetton (frivillig uppgift)'),
           ('8282', 'Specifikation av kvarstående negativa räntenetton')],
    'N12': [('8930', 'A. Avdrag för avsättning till ersättningsfond'),
            ('8940', 'B1. Nyttjad ersättningsfond'),
            ('8950', 'B2. Fonden har nyttjats för avskrivning av byggnad eller markanläggning'),
            ('8960', 'B2. Fonden har nyttjats för anskaffning av mark'),
            ('8970', 'C. Återfört avdrag för ersättningsfond')],
}

# Punkter med bokstäver hör ihop under en gemensam mening på blanketten:
# "4.3 Bokförda kostnader som inte ska dras av", a, b och c. Fältnamnstabellen
# upprepar meningen på somliga rader och utelämnar den på andra.
GRUPPER = {
    'INK2S': {'4.3': 'Bokförda kostnader som inte ska dras av',
              '4.4': 'Kostnader som ska dras av men som inte ingår i det redovisade resultatet',
              '4.5': 'Bokförda intäkter som inte ska tas upp',
              '4.6': 'Intäkter som ska tas upp men som inte ingår i det redovisade resultatet',
              '4.7': 'Avyttring av delägarrätter',
              '4.8': 'Andel i handelsbolag (inkl. avyttring)',
              '4.14': 'Underskott'},
    'INK4S': {'4.3': 'Bokförda kostnader som inte ska dras av',
              '4.4': 'Kostnader som ska dras av men som inte ingår i det redovisade resultatet',
              '4.5': 'Bokförda intäkter som inte ska tas upp',
              '4.6': 'Intäkter som ska tas upp men som inte ingår i det redovisade resultatet',
              '4.8': 'Andel i handelsbolag (inkl. avyttring)',
              '4.10': 'Bokfört resultat avyttrad fastighet/bostadsrätt',
              '4.11': 'Bokfört resultat avyttrade värdepapper'},
    'INK3S': {'7.3': 'Underskott',
              '7.5': 'Intäkter som ska tas upp men som inte ingår i det redovisade resultatet'},
    'N3A': {'5': 'Övriga justeringar av redovisat resultat',
            '6': 'Avyttring av värdepapper och andelar i handelsbolag',
            '31': 'Utnyttjat underskott'},
    'N3B': {'3': 'Avyttring av fastighet/bostadsrätt', '4': 'Avyttring av värdepapper',
            '5': 'Övriga justeringar av redovisat resultat'},
    'N7': {'1': 'Periodiseringsfond'},
    'INK2': {}, 'K10A': {},
}

# Rader vars text i fältnamnstabellen inte går att använda som den är: den är
# avhuggen, upprepar en mening på flera rader eller säger något annat än
# blankettbilden. Texten här är blankettbildens.
ETIKETTER = {
    ('INK3R', '8663'): 'Årets resultat enligt bokföringen, vinst (flyttas inte vidare)',
    ('INK3R', '8763'): 'Årets resultat enligt bokföringen, förlust (flyttas inte vidare)',
    ('INK3R', '8762'): 'Skatt på årets resultat',
    ('INK3S', '8686'): 'Justerat resultat, vinst (från p. 6.21)',
    ('INK3S', '8786'): 'Justerat resultat, förlust (från p. 6.21)',
    ('INK3S', '8688'): 'Beräknad schablonintäkt på kvarvarande periodiseringsfonder vid '
                       'beskattningsårets ingång',
    ('INK3K', '8602'): 'Resultat från handelsbolagsandel enligt blankett N3B: överskott',
    ('INK3K', '8703'): 'Resultat från handelsbolagsandel enligt blankett N3B: underskott',
    ('INK3SUF', '8614'): 'Uthyrd del av fastighetens yta, i procent',
    ('INK3SUF', '8615'): 'Uthyrd del av fastighetens yta, i kvadratmeter',
    ('INK2S', '7662'): 'Återföringar vid avyttring av fastighet, t.ex. värdeminskningsavdrag, '
                       'skogsavdrag och substansminskningsavdrag',
    ('INK2S', '7760'): 'Skattemässig justering av bokfört resultat vid avyttring av '
                       'näringsfastighet och näringsbostadsrätt',
    ('INK2R', '7331'): 'Avsättningar för pensioner och liknande förpliktelser enligt lag '
                       '(1967:531) om tryggande av pensionsutfästelse m.m.',
    ('INK4R', '7311'): 'Delägarnas nettouttag (minus) eller nettotillskott (plus)',
    ('INK4R', '7310'): 'Ingående kapital (vid kapitalbrist anges minus)',
    ('INK4S', '7766'): 'Delägarnas förmåner och andra uttagna varor och tjänster: '
                       'bokförd intäkt av gjorda uttag',
    ('NE', '8000'): 'Kostnader har dragits av för personbil eller lätt lastbil som är leasad i '
                    'näringsverksamheten eller bokförd som tillgång',
    ('NE', '8002'): 'Bilkostnader för egen bil som har dragits av enligt schablon',
    ('N8', '8440'): 'Belopp', ('N8', '8456'): 'Summa',
}

# Rena stavfel i fältnamnstabellerna. Texten är annars Skatteverkets egen.
STAVFEL = [
    ('Skattesskulder', 'Skatteskulder'), ('Nettomsättning', 'Nettoomsättning'),
    ('Undersott', 'Underskott'), ('förgående', 'föregående'), ('Aterstående', 'Återstående'),
    ('Outnyttat', 'Outnyttjat'), ('utländsk bolag', 'utländskt bolag'),
    ('Bostdsrätts', 'Bostadsrätts'), ('bostdsrätts', 'bostadsrätts'),
    ('Bostadsättsföreningens', 'Bostadsrättsföreningens'), ('Inköpssdatum', 'Inköpsdatum'),
    ('expansionfond', 'expansionsfond'), ('avyttringstidp.en', 'avyttringstidpunkten'),
    ('periodiserings-fonder', 'periodiseringsfonder'), ('pensions- försäkringar', 'pensionsförsäkringar'),
    ('anläggnings- tillgångar', 'anläggningstillgångar'), ('. .Positivt', '. Positivt'),
    ('av nköpspris', 'av inköpspris'), ('Di del av', 'Din del av'),
    ('efterdelavyttring', 'efter delavyttring'), ('p. 3.1som', 'p. 3.1 som'),
    ('7 506 000))', '7 506 000)'), ('avdragsunderlag i punkt 10', 'avdragsunderlag i punkt 10)'),
]

# Text som upprepas på varje rad, fast den står i rubriken, och rader där
# blankettens två kolumner har skrivits ihop utan skiljetecken.
BYT = {
    'INK3SUF': [('Föreningar/Trossamfund: Intäkter: ', ''), ('Föreningar/Trossamfund: Kostnader: ', ''),
                ('Föreningens/trossamfundets ändamål enligt stadgarna - ', '')],
    'INK3SUS': [('Stiftelsens ändamål enligt stadgarna - ', '')],
    'N12': [('Byggnad/Markanläggning Fysisk person - ', 'Byggnad/markanläggning, fysisk person: '),
            ('Byggnad/Markanläggning Juridisk person', 'Byggnad/markanläggning, juridisk person'),
            ('Mark Försäkringsersättning', 'Mark: försäkringsersättning')],
}

# ── BAS ───────────────────────────────────────────────────────────────────────
# Två tabeller för aktiebolag och två för föreningar: en i intervallform och
# en i den äldre formen med "exkl.". De säger samma sak, men intervalltabellen
# för aktiebolag har tappat tre kontogrupper (2473, 2860-2873 och 4921-4929)
# och den för föreningar tre konton. Intervalltabellen gäller, och den andra
# fyller bara de konton som saknas i den.
BAS_FIL = {'INK2': ('INK2_P1_intervall', 'INK2_P1-'),
           'INK3': ('INK3_P1_Intervall', 'INK3_P1-'),
           'INK4': ('INK4_P1_Intervall', None),
           'NE': ('NE_EJ_K1-Intervall', None)}
BAS_K1 = 'NE_K1-'

# BAS lägger årets resultat för föreningar på en fältkod som inte finns på
# blanketten, 8665. Blanketten har två rader: 8663 för en vinst och 8763 för
# en förlust. Handelsbolagets årsresultat per delägare har på samma sätt en
# rad för vinst och en för förlust; BAS skriver den andra i ord.
RATTELSER = {
    'INK3': {'8665': ('8663', '8763')},
    'INK4': {'7312': ('7312', '7313')},
}

# Konton som BAS lägger på två rader med samma tecken: där avgör inte beloppet
# utan vad kontot används till, och valet är användarens.
VAL = {'INK2': [('7511', '7512')], 'INK4': [('7511', '7512')], 'INK3': [],
       'NE': [('7400', '7401'), ('7504', '7505')],
       'NE_K1': [('7400', '7401'), ('7504', '7505')]}


class Fel(SystemExit):
    pass


def platta(text):
    return re.sub(r'\s+', ' ', str(text)).strip()


# ── Skatteverkets fältnamnstabeller ───────────────────────────────────────────

def utgavor():
    ut = sorted(d for d in os.listdir(SKV) if re.fullmatch(r'\d{4}P4', d))
    if not ut:
        raise Fel('ingen utgåva i %s: lägg varje utgåva i en egen katalog, 2026P4' % SKV)
    return ut


def filer(katalog):
    """Fältnamnstabellerna i en utgåva: blankettens namn -> filens sökväg."""
    ut = {}
    for fil in sorted(os.listdir(katalog)):
        if not fil.lower().endswith('.xls') or '_' not in fil:
            continue
        stam = fil.split('_')[0]
        # Värdeförrådet och landskoderna är inga blanketter. Fritextbrevet är
        # det inte heller, men lämnas som ett blankettblock som heter FRI.
        if stam in ('Vardeforrad', 'Landskoder'):
            continue
        ut['FRI' if stam == 'Fritext' else stam] = os.path.join(katalog, fil)
    return ut


def ratta(text):
    for fel, ratt in STAVFEL:
        text = text.replace(fel, ratt)
    return text


BOKSTAV = r'([a-g])'


def punkt_av(blankett, text, bas):
    """Dela en fälttext i punkt och resten. Returnerar (punkt, bas, rest).

    bas är den senaste punkten med siffra, som en rad med bara "b." hänger på.
    """
    prov = [
        (r'([A-G]\.\d+(?:\.\d+)?)\s+', lambda m: (m[1], '')),
        (r'(\d+\.\d+)' + BOKSTAV + r'\.\s+', lambda m: (m[1] + m[2], m[1])),
        (r'(\d+\.\d+)\s' + BOKSTAV + r'\s+(?=[A-ZÅÄÖ])', lambda m: (m[1] + m[2], m[1])),
        (r'(\d+\.\d+)\s+(?:Underskott\s+)' + BOKSTAV + r'\.\s+', lambda m: (m[1] + m[2], m[1])),
        (r'(\d+)\.' + BOKSTAV + r'\.\s+', lambda m: (m[1] + m[2], m[1])),
        (r'(\d+\.\d+)\s+', lambda m: (m[1], m[1])),
        (r'([BR]\d+)\.\s+', lambda m: (m[1], '')),
        (r'(\d+)\.\s+', lambda m: (m[1], m[1])),
    ]
    if blankett in ('N12', 'K9'):
        prov.append((r'(\d)\s+(?=[A-ZÅÄÖ])', lambda m: (m[1], '')))
    for uttryck, bygg in prov:
        m = re.match(uttryck, text)
        if m:
            punkt, ny = bygg(m)
            return punkt, ny, text[m.end():]
    m = re.match(BOKSTAV + r'\.\s+', text)
    if m:
        return (bas + m[1] if bas else m[1]), bas, text[m.end():]
    return '', bas, text


def stor(text):
    return text[:1].upper() + text[1:]


def etikett_av(blankett, kod, punkt, bas, rest, rubrik, tecken):
    """Benämningen, utan det som redan står i punkten, rubriken eller tecknet."""
    if (blankett, kod) in ETIKETTER:
        return ETIKETTER[(blankett, kod)]
    text = rest
    for gammal, ny in BYT.get(blankett, []):
        text = text.replace(gammal, ny)
    bokstav = punkt[-1] if punkt and punkt[-1].isalpha() else ''
    grupp = GRUPPER.get(blankett, {}).get(bas if bokstav else punkt, '')
    if bokstav:
        # "Bokförda kostnader som inte ska dras av: a. Skatt på årets resultat"
        m = re.search(r'(?:^|[\s:])%s\.\s+(.+)$' % bokstav, text)
        if m:
            text = m[1]
        elif grupp:
            for start in (grupp, 'Resultat från andel i handelsbolag'):
                if text.startswith(start):
                    text = re.sub(r'^[:.]?\s+', '', text[len(start):]) or text
    if rubrik:
        for start in (rubrik, re.sub(r'\s+m\.m\.$', '', rubrik)):
            m = re.match(re.escape(start) + r'(,\s+|\s+(?=[A-ZÅÄÖ]))(.+)$', text)
            if m:
                text = m[2]
                break
    # Det förtryckta tecknet står i en egen kolumn.
    if tecken in ('+', '-'):
        text = re.sub(r'\s*\((?:\+|-)\)$', '', text)
        text = re.sub(r'\s*[+-]\s*(\((?:enligt redovisningen|som ska tas upp/dras av)\))$', r' \1', text)
        text = re.sub(r'[\s.:]*\s[+-]$', '', text)
    text = re.sub(r'\s*\((?:enligt redovisningen|som ska tas upp/dras av)\)$', '', text)
    return stor(platta(text).rstrip(':').rstrip())


# ── Reglerna ──────────────────────────────────────────────────────────────────
# Kolumnen "Regel" är skriven för människor. Den har åtta former, och de
# skrivs om till korta uttryck som sidan kan pröva:
#
#   !7550        fältet får inte finnas om 7550 finns
#   !7550<>0     … om 7550 finns och inte är noll
#   !7909>0      … om 7909 finns och är större än noll
#   ?3840/3850   fältet får bara finnas om något av 3840 och 3850 finns
#   ~7050        värdet prövas inte om 7050 är ifyllt
#   @bokslut     datumet ska ligga i den beskattningsperiod filen lämnas för
#
# Flera villkor skiljs åt med mellanslag och ska alla vara uppfyllda.

def regel_av(text, regelbok):
    ut = []
    for del_ in [platta(d) for d in str(text).split('|')]:
        if not del_:
            continue
        rent = del_.rstrip('.')
        if re.fullmatch(r'Regel_[A-Z]', rent):
            namngiven = regelbok.get(rent)
            if not namngiven:
                raise Fel('regeln %s saknas i värdeförrådet' % rent)
            koder = '/'.join(re.findall(r'\d{4}', namngiven))
            ut.append(('?' if 'endast förekomma' in namngiven else '!') + koder)
            continue
        m = re.fullmatch(r'Får ej förekomma om (\d{4}(?:/\d{4})*) finns med'
                         r'(?: och (?:den |är |\d{4} )?(<>|>) 0)?', rent)
        if m:
            ut.append('!' + m[1] + (m[2] + '0' if m[2] else ''))
            continue
        m = re.fullmatch(r'Kan endast förekomma om (?:någon av )?(\d{4}(?:/\d{4})*) finns med', rent)
        if m:
            ut.append('?' + m[1])
            continue
        m = re.fullmatch(r'Ingen kontroll av värdet sker om (\d{4}) är ifyllt', rent)
        if m:
            ut.append('~' + m[1])
            continue
        if rent.startswith('Tillåtna bokslutsdatum'):
            ut.append('@bokslut')
            continue
        if rent == 'Fältet finns bara för elektronisk inlämning':
            continue
        raise Fel('okänd regeltext: ' + del_)
    return ' '.join(ut)


def vardeforrad(katalog):
    fil = [f for f in os.listdir(katalog) if f.startswith('Vardeforrad')][0]
    ark = xlrd.open_workbook(os.path.join(katalog, fil)).sheet_by_index(0)
    ut = {}
    for r in range(ark.nrows):
        namn = platta(ark.cell_value(r, 0))
        regel = platta(ark.cell_value(r, 1)) if ark.ncols > 1 else ''
        if re.fullmatch(r'[A-Za-zÅÄÖåäö_0-9]+', namn) and regel:
            ut[namn] = regel
    # Fritextbrevets datatyp står inte i värdeförrådet, bara i dess egen tabell.
    ut['Str_4000'] = 'Str_4000'
    return ut


def blankett(namn, sokvag, forrad):
    """En blankett: version och fält, i fältnamnstabellens ordning.

    Ett fält är [kod, punkt, benämning, datatyp, tecken, obligatoriskt, regel].
    """
    ark = xlrd.open_workbook(sokvag).sheet_by_index(0)
    rubriker = dict(RUBRIKER.get(namn, []))
    rubrik, bas, falt, texter = '', '', [], {}
    for r in range(ark.nrows):
        cell = [str(ark.cell_value(r, c)) for c in range(ark.ncols)] + [''] * 6
        kod = platta(cell[1]).split('.')[0]
        if not re.fullmatch(r'99' if namn == 'FRI' else r'\d{4}', kod):
            continue
        if kod in rubriker:
            rubrik = rubriker[kod].split(' / ')[-1]
        typ = platta(cell[2])
        tecken = platta(cell[4])
        if typ not in forrad:
            raise Fel('%s %s: datatypen %s saknas i värdeförrådet' % (namn, kod, typ))
        if tecken not in ('+', '-', '*', ''):
            raise Fel('%s %s: okänt tecken %r' % (namn, kod, tecken))
        punkt, bas, rest = punkt_av(namn, ratta(platta(cell[0])), bas)
        if namn == 'FRI':
            # Regeln där säger hur radbrytningar skrivs; brevtext() i sru.js gör det.
            falt.append([kod, '', 'Övriga upplysningar till Skatteverket', typ, '', 1, ''])
            continue
        falt.append([kod, punkt, etikett_av(namn, kod, punkt, bas, rest, rubrik, tecken), typ,
                     tecken, 1 if platta(cell[3]).upper().startswith('J') else 0,
                     regel_av(cell[5], forrad)])
        texter[kod] = platta(cell[0])
    koder = [f[0] for f in falt]
    dubbla = sorted({k for k in koder if koder.count(k) > 1})
    if dubbla:
        raise Fel('%s har dubbla fältkoder: %s' % (namn, dubbla))
    # Versionen står i filnamnet efter blankettens namn. Den används inte i
    # #BLANKETT, som bär beskattningsperioden, men är värd att visa.
    return {'skv': os.path.basename(sokvag)[:-4].split('_', 1)[1], 'falt': falt,
            'par': kolumnpar(namn, falt, texter)}


def kolumnpar(namn, falt, texter):
    """INK3R har två beloppskolumner: det bokförda och den del av det som ska
    tas upp eller dras av. Raden är densamma, fältkoden är tjugo högre, och
    texten säger för de flesta rader vilken av kolumnerna den hör till."""
    if namn != 'INK3R':
        return {}
    koder = {f[0]: f for f in falt}
    ut = {}
    for f in falt:
        andra = koder.get(str(int(f[0]) + 20))
        if f[1].startswith('6.') and andra and andra[1] == f[1] and andra[4] == f[4]:
            ut[f[0]] = andra[0]
    for kod, text in texter.items():
        if 'dras av)' in text and kod not in ut.values() and kod not in ('8685', '8785'):
            raise Fel('INK3R %s: hittar inte raden i första kolumnen' % kod)
    return ut


# ── BAS kopplingstabeller ─────────────────────────────────────────────────────

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}


def xlsx_rader(path):
    z = zipfile.ZipFile(path)
    delade = []
    if 'xl/sharedStrings.xml' in z.namelist():
        t = ET.fromstring(z.read('xl/sharedStrings.xml'))
        for si in t.findall('m:si', NS):
            delade.append(''.join(n.text or '' for n in si.iter('{%s}t' % NS['m'])))
    ark = [n for n in z.namelist() if n.startswith('xl/worksheets/sheet')][0]
    t = ET.fromstring(z.read(ark))
    ut = []
    for rad in t.iter('{%s}row' % NS['m']):
        celler = {}
        for c in rad.findall('m:c', NS):
            ref = re.match(r'([A-Z]+)', c.get('r') or 'A').group(1)
            v = c.find('m:v', NS)
            val = '' if v is None else v.text
            if c.get('t') == 's' and val is not None:
                val = delade[int(val)]
            celler[ref] = (val or '').strip()
        ut.append(celler)
    return ut


def bas_fil(borjan):
    traffar = sorted(f for f in os.listdir(BAS) if f.startswith(borjan))
    if not traffar:
        raise Fel('saknar BAS-tabell: ' + borjan)
    return os.path.join(BAS, traffar[-1])


def kontospann(bit):
    """Ett kontouttryck till (från, till), eller None.

    BAS skriver x för en godtycklig siffra: 123x är 1230-1239 och 12xx är
    1200-1299. Ett intervall kan ha sådana i båda ändarna, och då gäller den
    lägsta respektive den högsta.
    """
    def ett(s):
        s = s.strip().lower()
        if len(s) != 4 or not re.fullmatch(r'\d{1,4}x{0,3}', s):
            return None
        return int(s.replace('x', '0')), int(s.replace('x', '9'))

    bit = re.sub(r'\s+', '', bit.replace('–', '-').replace('—', '-'))
    delar = bit.split('-')
    if len(delar) == 2:
        a, b = ett(delar[0]), ett(delar[1])
        return (a[0], b[1]) if a and b and a[0] <= b[1] else None
    return ett(bit)


def konton_i(uttryck, var):
    """Alla konton ett uttryck i BAS tabell omfattar.

    Villkoren "(Om netto +)", "(+)" och ett inledande plus eller minus säger
    vilken halva av ett par raden är. Det framgår redan av blankettens
    förtryckta tecken, och prövas mot det i kontrollera_bas().
    """
    ut = set()
    for bit in re.split(r'[,.;](?![^(]*\))', uttryck.replace('\u2013', '-')):
        undantag = re.search(r'exkl\.?\s*([^)]+)', bit, re.I)
        rent = re.sub(r'\([^)]*\)', '', bit).strip()
        rent = re.sub(r'^[+-]\s*', '', rent).strip()
        if not rent:
            continue
        spann = kontospann(rent)
        if not spann:
            raise Fel('%s: kan inte läsa kontona %r' % (var, bit))
        ut |= set(range(spann[0], spann[1] + 1))
        # Undantaget står efter det sista intervallet men gäller alla före
        # det: "246x-247x, 286x-287x (exkl. 2473, 2873)".
        if undantag:
            for u in re.split(r',|\soch\s', undantag[1]):
                us = kontospann(u)
                if not us:
                    raise Fel('%s: kan inte läsa undantaget %r' % (var, u))
                ut -= set(range(us[0], us[1] + 1))
    return ut


def bas_tabell(sokvag, rattelser):
    """BAS tabell som konto -> fältkoder, i tabellens ordning."""
    ut = {}
    for rad in xlsx_rader(sokvag):
        kod, uttryck = rad.get('A', ''), rad.get('D', '')
        if not re.fullmatch(r'\d{4}', kod) or not re.search(r'\d', uttryck):
            continue
        # INK4 2.22 och INK3 6.1-6.3 har ord i stället för konton.
        if re.match(r'(Om beloppet|Summeras|\(1\))', uttryck):
            continue
        for konto in konton_i(uttryck, os.path.basename(sokvag) + ' ' + kod):
            rader = ut.setdefault(konto, [])
            for k in rattelser.get(kod, (kod,)):
                if k not in rader:
                    rader.append(k)
    return ut


def bas_k1(sokvag, vanlig):
    """Tabellen för förenklat årsbokslut, utbyggd till hela kontoplanen.

    BAS anger bara de konton som finns i kontoplanen för förenklat årsbokslut,
    och nästan alla slutar på noll: 2610 är gruppen för utgående moms. Den som
    för sina böcker i ett vanligt program har underkonton, och de följer sin
    grupp. I tur och ordning gäller

      1. kontots tiotal, om det står i tabellen (2611 följer 2610),
      2. den vanliga tabellen, om den har en enda rad för kontot,
      3. kontots hundratal, om det står i tabellen (3110 följer 3100),
      4. den vanliga tabellen, med sina val.
    """
    tio, hundra = {}, {}
    kod = ''
    for rad in xlsx_rader(sokvag):
        if re.fullmatch(r'\d{4}', rad.get('A', '')):
            kod = rad['A']
        elif rad.get('A'):
            kod = ''
        uttryck = rad.get('D', '').replace('\u2013', '-')
        spann = kontospann(uttryck) if re.fullmatch(r'\d{4}(-\d{4})?', uttryck) else None
        if not kod or not spann:
            continue
        for konto in range(spann[0], spann[1] + 1, 10):
            rader = tio.setdefault(konto // 10, [])
            if kod not in rader:
                rader.append(kod)
            if konto % 100 == 0 and spann[0] == spann[1]:
                rader = hundra.setdefault(konto // 100, [])
                if kod not in rader:
                    rader.append(kod)
    ut = {}
    for konto in range(1000, 9000):
        egen = vanlig.get(konto, [])
        if konto // 10 in tio:
            ut[konto] = tio[konto // 10]
        elif len(egen) == 1:
            ut[konto] = egen
        elif konto // 100 in hundra:
            ut[konto] = hundra[konto // 100]
        elif egen:
            ut[konto] = egen
    return ut


def intervall(tabell):
    """Konto -> koder till [[från, till, kod, …], …], utan överlapp."""
    ut = []
    for konto in sorted(tabell):
        koder = tabell[konto]
        if ut and ut[-1][1] == konto - 1 and ut[-1][2:] == koder:
            ut[-1][1] = konto
        else:
            ut.append([konto, konto] + koder)
    return ut


def kontrollera_bas(namn, tabell, falt):
    """Varje fältkod ska finnas på blanketten, och varje delat konto förstås."""
    tecken = {f[0]: f[4] for f in falt}
    for konto, koder in sorted(tabell.items()):
        for kod in koder:
            if kod not in tecken:
                raise Fel('BAS %s: konto %d pekar på %s, som inte finns på blanketten'
                          % (namn, konto, kod))
        if len(koder) == 1:
            continue
        if len(koder) == 2 and {tecken[k] for k in koder} == {'+', '-'}:
            continue
        if tuple(sorted(koder)) in VAL[namn]:
            continue
        raise Fel('BAS %s: konto %d står på %s, varken ett par eller ett känt val'
                  % (namn, konto, koder))


# ── Skriv filen ───────────────────────────────────────────────────────────────

HUVUD = '''/* ==========================================================================
   sru-data.js — blanketternas fältkoder och BAS kopplingstabeller

   Genererad, inte skriven. Två källor, båda de officiella:

     Skatteverkets fältnamnstabeller, en per blankettblock, ur utgåvorna på
     "Teknisk information om filöverföring". De säger vilka fältkoder en
     blankett har, vilken datatyp varje kod bär, om den är obligatorisk,
     vilket tecken som står förtryckt på pappersblanketten och vilka fält som
     utesluter eller förutsätter varandra.

     BAS kopplingstabeller från bas.se, som säger vilka konton som summeras
     till vilken fältkod.

   Tre saker är skrivna för hand i generatorn, var och en med sin källa:
   blanketternas namn, rubrikerna ur blankettbilden och beskattningsperiodernas
   datum. Uppenbara stavfel i fältnamnen är rättade.

   UTGAVOR har en post per utgåva, den äldsta först. En utgåva gäller från
   sin egen period till dess nästa tar vid, tre perioder senare. Varje
   blankett är [version, fält], och ett fält är

     [kod, punkt, benämning, datatyp, tecken, obligatoriskt, regel]

   En blankett som är likadan som i utgåvan före är utelämnad, och ett fält
   som är likadant står bara med sin kod.

   Regeln är ett eller flera villkor med mellanslag emellan: !7550<>0 "får
   inte finnas om 7550 finns och inte är noll", ?3840/3850 "bara om något av
   dem finns", ~7050 "värdet prövas inte om 7050 är ifyllt", @bokslut "datumet
   ska ligga i den period filen lämnas för".

   BAS har en rad per kontointervall, [från, till, fältkod, …], utan överlapp.
   Två fältkoder är antingen ett par med plus och minus förtryckt, där
   beloppets tecken avgör, eller ett val som bara användaren kan göra.

   Regenerera med inkomstdeklaration/scripts/gen-sru.py när Skatteverket ger
   ut en ny utgåva.
   ========================================================================== */

const KVOT_SRU_DATA = Object.freeze({
'''


def js(varde):
    return json.dumps(varde, ensure_ascii=False, separators=(',', ':'))


def kort(falt):
    """Fältet utan tomma värden på slutet."""
    ut = list(falt)
    while ut and ut[-1] in ('', 0):
        ut.pop()
    return ut


def main():
    alla, forrad = {}, {}
    for utgava in utgavor():
        katalog = os.path.join(SKV, utgava)
        forrad[utgava] = vardeforrad(katalog)
        alla[utgava] = {}
        for namn, sokvag in filer(katalog).items():
            data = blankett(namn, sokvag, forrad[utgava])
            # En fil utan fältkoder är ingen blankett att fylla i.
            if data['falt']:
                alla[utgava][namn] = data
                if namn not in BESKRIVNING:
                    raise Fel('blanketten %s saknar beskrivning' % namn)

    # Datatyperna är desamma i utgåvorna, utom vilket år ett datum får bära.
    typer = {}
    for utgava in forrad:
        for namn, regel in forrad[utgava].items():
            if namn.startswith('Regel_'):
                continue
            tidigare = typer.setdefault(namn, regel)
            if tidigare != regel and namn != 'Datum_A':
                raise Fel('datatypen %s har ändrats: %r -> %r' % (namn, tidigare, regel))
    lander = re.findall(r'\b[A-Z]{2}\b', typer['Landkod_EES'].split(':')[-1])

    tabeller = {}
    for d in DEKLARATIONER:
        namn = d['bas']
        rattelser = RATTELSER.get(namn, {})
        intervallfil, andra = BAS_FIL[namn]
        tabell = bas_tabell(bas_fil(intervallfil), rattelser)
        if andra:
            hel = bas_tabell(bas_fil(andra), rattelser)
            lagda = {}
            for konto, koder in hel.items():
                if konto not in tabell:
                    tabell[konto] = koder
                    lagda[konto] = koder
                elif sorted(tabell[konto]) != sorted(koder):
                    print('  %s: konto %d har %s i den ena tabellen och %s i den andra'
                          % (namn, konto, tabell[konto], koder))
            for rad in intervall(lagda):
                print('  %s: %s-%s saknas i intervalltabellen, tagna ur den andra: %s'
                      % (namn, rad[0], rad[1], '/'.join(rad[2:])))
        tabeller[namn] = tabell
    tabeller['NE_K1'] = bas_k1(bas_fil(BAS_K1), tabeller['NE'])
    for utgava in alla:
        for d in DEKLARATIONER:
            falt = alla[utgava][d['rakenskapsschema']]['falt']
            kontrollera_bas(d['bas'], tabeller[d['bas']], falt)
            if d['bas'] == 'NE':
                kontrollera_bas('NE_K1', tabeller['NE_K1'], falt)

    for namn, rader in RUBRIKER.items():
        finns = {f[0] for u in alla.values() if namn in u for f in u[namn]['falt']}
        for kod, _ in rader:
            if kod not in finns:
                raise Fel('rubriken vid %s %s har inget fält' % (namn, kod))

    ut = [HUVUD]
    ut.append('  /* Vilka blanketter som hör till vilken inlämning. */\n')
    ut.append('  DEKLARATIONER: [\n' + ''.join('    %s,\n' % js(d) for d in DEKLARATIONER) + '  ],\n')
    ut.append('\n  /* Vad varje blankett heter och vem som lämnar den. */\n  BESKRIVNING: {\n')
    namn_i_nagon = sorted({n for u in alla.values() for n in u})
    for namn in namn_i_nagon:
        titel, om, vem = BESKRIVNING[namn]
        ut.append('    %s: %s,\n' % (namn, js({'titel': titel, 'om': om, 'vem': vem})))
    ut.append('  },\n')
    ut.append('\n  /* [period, testingången öppnar, inlämningen öppnar, sista dag fysisk, '
              'sista dag juridisk]. */\n')
    ut.append('  PERIODER: [\n' + ''.join('    %s,\n' % js(p) for p in PERIODER) + '  ],\n')
    ut.append('\n  /* Rubriken före ett fält: fältkod -> "rubrik" eller "rubrik / underrubrik". */\n')
    ut.append('  RUBRIKER: {\n' + ''.join('    %s: %s,\n' % (n, js(dict(r)))
                                          for n, r in RUBRIKER.items()) + '  },\n')
    ut.append('\n  /* Den gemensamma meningen över punkter med bokstav: punkt -> mening. */\n')
    ut.append('  GRUPPER: {\n' + ''.join('    %s: %s,\n' % (n, js(g))
                                         for n, g in GRUPPER.items() if g) + '  },\n')
    par = alla[max(alla)]['INK3R']['par']
    if any(u['INK3R']['par'] != par for u in alla.values()):
        raise Fel('INK3R har olika kolumnpar i utgåvorna')
    ut.append('\n  /* INK3R:s två kolumner: bokfört belopp -> den del som ska tas upp/dras av. */\n')
    ut.append('  KOLUMNPAR: { INK3R: %s },\n' % js(par))
    ut.append('\n  /* Fältkoderna, utgåva för utgåva. */\n  UTGAVOR: [\n')
    fore = {}
    for utgava in alla:
        ut.append("    { id: '%s', blanketter: {\n" % utgava)
        nya = lika = 0
        for namn in sorted(alla[utgava]):
            data = alla[utgava][namn]
            gammal = fore.get(namn)
            if gammal and gammal['skv'] == data['skv'] and gammal['falt'] == data['falt']:
                lika += 1
                continue
            forra = {f[0]: f for f in gammal['falt']} if gammal else {}
            rader = [f[0] if forra.get(f[0]) == f else kort(f) for f in data['falt']]
            ut.append('      %s: %s,\n' % (namn, js([data['skv'], rader])))
            nya += 1
        borta = sorted(set(fore) - set(alla[utgava]))
        if borta:
            raise Fel('blanketter som försvunnit i %s: %s' % (utgava, borta))
        ut.append('    } },\n')
        print('%s: %d blanketter, %d skrivna och %d lika som förut'
              % (utgava, len(alla[utgava]), nya, lika))
        fore = alla[utgava]
    ut.append('  ],\n')
    ut.append('\n  /* Konton till fältkoder: [från, till, fältkod, …]. NE_K1 gäller förenklat\n'
              '     årsbokslut. */\n  BAS: {\n')
    for namn, tabell in tabeller.items():
        rader = intervall(tabell)
        ut.append('    %s: %s,\n' % (namn, js(rader)))
        print('BAS %-6s %4d intervall, %4d konton' % (namn, len(rader), len(tabell)))
    ut.append('  },\n')
    ut.append('\n  /* Skatteverkets värdeförråd: vad varje datatyp tillåter. */\n  TYPER: {\n')
    for namn in sorted(typer):
        ut.append('    %s: %s,\n' % (namn, js(typer[namn])))
    ut.append('  },\n')
    ut.append('\n  /* Landskoderna i Landkod_EES. */\n  LANDER: %s,\n' % js(lander))
    ut.append('});\n\n')
    ut.append("if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_DATA;\n")
    # Allt är läst och prövat innan filen öppnas: en halv fil är värre än ingen.
    text = ''.join(ut)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(text)
    print('skrev', OUT, os.path.getsize(OUT), 'byte')


if __name__ == '__main__':
    main()
