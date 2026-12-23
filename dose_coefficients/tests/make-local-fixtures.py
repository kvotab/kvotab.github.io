#!/usr/bin/env python3
"""Write the reference dose coefficients the tests compare with into local/.

They are the ICRP's own results and not ours to publish, so they stay out of
the repository (local/ is in .gitignore) and the tests skip what needs them
when they are missing.

    python3 dose_coefficients/tests/make-local-fixtures.py \
        [--mdb PATH/icrp72.mdb] [--elements PATH/elements] [--inmop PATH/InMoPdata]
        [--icrp119 PATH/icrp-119.pdf] [--icrpdose PATH/app/DATA] [--oir PATH/viewer.zip]

  --mdb       icrp72.mdb from ORNL's Radiological Toolbox (app/data), the
              ICRP 72 dose coefficients with every organ dose to two
              figures (those of the ICRP's database, below); read with
              mdb-export (brew install mdbtools). Writes local/icrp72.json.
  --icrpdose  the DATA folder of the ICRP Database of Dose Coefficients:
              Workers and Members of the Public (the ICRPDOSE installer,
              unpacked with innoextract; it need not be run): a file per
              nuclide with, for each age, route and form, the dose of every
              tissue integrated to 1, 7 and 30 days, 1, 5, 10, 20, 30 and 45
              years and 50 years or the age of 70, as the program PLEIADES
              calculated them for Publications 67 to 72, to the seven figures
              of a 4-byte real. Writes local/icrpdose.json (members of the
              public: ingestion, inhalation at 1 um, gases).
  --elements  the folder of transcribed element files for the ICRP 103
              system (one <El>.json per element, with the "doses" tables of
              Publication 158 and the Part 2 and 3 drafts). Writes
              local/icrp103.json, and local/radon.json from the radon file's
              tables of doses per exposure in homes (Section 32, Annex C).
  --inmop     the InMoPdata folder of the ICRP InMoP Electronic Annex
              (v.1.23.2.2, dataset v.1.2 of 2025.08.25), which accompanies
              Publication 158: for every nuclide of its elements, e and the
              committed equivalent doses of the reference male and female for
              injection, ingestion, inhalation at eleven aerosol sizes and
              gases, and its RadonData.txt (radon and thoron gas). Its
              licence asks that results obtained with it name it as their
              source. Writes local/inmop.json (e at every size, organ doses at
              1 um).
  --icrp119   the corrected version of ICRP Publication 119 (PDF, read with
              pdftotext from poppler): its Tables F.1 and G.1, the
              coefficients for ingestion and inhalation by members of the
              public. Writes local/icrp119.json.
  --fgr15     fgr15_data_2025_05_28.zip from EPA's page of Federal Guidance
              Report 15 (the 2025 revision): its Nuclide_Coefficients, the
              equivalent dose rate of 29 tissues and e for 1252 nuclides in
              seven geometries at six ages. Writes local/fgr15.json.
  --fgr12     DCAL's DAT/EXT folder: the DFFUL files, Federal Guidance Report
              12's dose rates of 25 organs, H_R and H_E for 825 nuclides in
              seven geometries, with the ICRP 38 names that the page writes
              otherwise (as dose_coefficients/scripts/gen-dose-icrp60.mjs's RENAME_38). Writes
              local/fgr12.json.
  --oir       oir_data_viewer_for_p134-p137-p141.zip, the ICRP's OIR Data
              Viewer (the electronic annex of Publications 134, 137 and 141,
              for workers), read from the zip itself: for some nuclides the
              activity in the whole body and in a day's urine and faeces at
              the times after an injection of 1 Bq. Writes local/oir.json.

Any may be left out; what is given is written.
"""
import argparse
import csv
import io
import json
import os
import struct
import subprocess
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
LOCAL = os.path.join(HERE, 'local')
HOME = os.path.expanduser('~')
DEFAULT_MDB = os.path.join(HOME, 'Downloads/icrp-dc/ornl/x/RadToolbox3_Setup/out/app/data/icrp72.mdb')
DEFAULT_ELEMENTS = os.path.join(HOME, 'Downloads/icrp-dc/work103/elements')
DEFAULT_INMOP = os.path.join(HOME, 'Downloads/ICRP/InMoP Electronic Annex 2025.08-3.25/InMoPdata')
DEFAULT_119 = os.path.join(HOME, 'Downloads/ICRP/eckerman-et-al-2013-icrp-publication-119-compendium-of-dose-coefficients-based-on-icrp-publication-60.pdf')
DEFAULT_FGR15 = os.path.join(HOME, 'Downloads/fgr/fgr15_data_2025_05_28.zip')
DEFAULT_FGR12 = os.path.join(HOME, 'Downloads/icrp-dc/ornl/x/DCAL01_setup/out/app/DAT/EXT')
DEFAULT_ICRPDOSE = os.path.join(HOME, 'Downloads/icrp-dc/icrpcd/DATA')
DEFAULT_OIR = os.path.join(HOME, 'Downloads/ICRP/oir_data_viewer_for_p134-p137-p141.zip')

AGES = {'Newborn': 100, '1 yr-old': 365, '5 yr-old': 1825, '10 yr-old': 3650, '15 yr-old': 5475, 'Adult': 7300}
# The database's column names, as the tests name the tissues. Some of its
# tables misspell them ("Tye", "Kindeys", "Thyriod", "Bone Suface", "SKin").
RENAME = {'Extratrachial Airways': 'ET', 'SKin': 'Skin', 'Kindeys': 'Kidneys', 'Thyriod': 'Thyroid', 'Bone Suface': 'Bone Surface'}
TYPE = ('Type', 'Tye')


def icrp72(mdb):
    out = []
    for route in ('Ingestion', 'Inhalation'):
        for label, age in AGES.items():
            table = f'{route} {label}'
            text = subprocess.run(['mdb-export', mdb, table], check=True, capture_output=True, text=True).stdout
            for row in csv.DictReader(io.StringIO(text)):
                H = {}
                for k, v in row.items():
                    if k in ('Nuclide', 'Half Life', 'f1') + TYPE or v in (None, ''):
                        continue
                    H[RENAME.get(k, k)] = float(v)
                out.append({
                    'route': route.lower(), 'age': age, 'nuclide': row['Nuclide'], 'halfLife': row['Half Life'],
                    'type': row.get('Type') or row.get('Tye') or None, 'f1': row.get('f1'), 'H': H,
                })
    return out


def radon_homes(folder):
    """The radon and thoron results of Publication 158 (Tables 32.7, 32.8, C.7,
    C.8, C.9), from the radonExposure block of the radon file."""
    path = os.path.join(folder, 'Rn.json')
    if not os.path.exists(path):
        return None
    with open(path, encoding='utf-8') as f:
        rx = json.load(f).get('radonExposure')
    if not rx:
        return None
    c = rx['annexC']
    return {'table32_7': rx['radonHomes']['values'], 'table32_8': rx['thoronHomes']['values'], 'tableC7': c['gasAlone']['values'],
            'tableC8': c['progenyByMode']['rows'], 'tableC9': {k: v for k, v in c['progenyVsFpFpn'].items() if k not in ('table', 'title', 'formula', 'ages', 'footnotes')}}


def icrp103(folder):
    out = []
    for name in sorted(os.listdir(folder)):
        if not name.endswith('.json'):
            continue
        with open(os.path.join(folder, name), encoding='utf-8') as f:
            el = json.load(f)
        for t in el.get('doses') or []:
            for r in t['rows']:
                out.append({'element': el['element'], 'nuclide': t['nuclide'], 'table': t.get('table'), 'route': r['route'],
                            'form': r['form'], 'label': r.get('label'), 'e': r['e']})
    return out


# The InMoP data files (.eir), as read here: a header with the nuclide's name;
# then for injection, ingestion and inhalation a count of materials and per
# material a name and a note (length-prefixed Latin-1 strings) and fA at the
# six ages (float32); then 366 float32 dose values, for inhalation once per
# aerosol size (each size block repeats the name, the note and fA); then a
# count of gases and vapours, each like an ingested material. The 366 values
# are, per age, 30 tissues of the male then 30 of the female, and after the
# six ages e at each age. The tissue order is the viewer's own (INMOP_ORGANS).
INMOP_ORGANS = ['R_marrow', 'Colon', 'Lungs', 'St_wall', 'Breast', 'Ovaries', 'Testes', 'UB_wall', 'Oesophagus', 'Liver',
                'Thyroid', 'Endost_BS', 'Brain', 'S_glands', 'Skin', 'Adrenals', 'ET', 'GB_wall', 'Ht_wall', 'Kidneys',
                'LN_Total', 'Muscle', 'O_mucosa', 'Pancreas', 'Prostate', 'SI_wall', 'Spleen', 'Thymus', 'Uterus', 'Remainder']
INMOP_SIZES = [[0.001, 'AMTD'], [0.003, 'AMTD'], [0.01, 'AMTD'], [0.03, 'AMTD'], [0.1, 'AMTD'],
               [0.3, 'AMAD'], [1, 'AMAD'], [3, 'AMAD'], [5, 'AMAD'], [10, 'AMAD'], [20, 'AMAD']]


def eir(path):
    b = open(path, 'rb').read()
    p = b.index(b'\tInjection') - 1

    def text():
        nonlocal p
        n = b[p]
        p += 1 + n
        return b[p - n:p].decode('latin-1')

    def floats(n):
        nonlocal p
        p += 4 * n
        return [float('%.5g' % x) for x in struct.unpack_from('<%df' % n, b, p - 4 * n)]

    def doses():
        d = floats(366)
        return {'e': d[360:], 'hM': [d[a * 60:a * 60 + 30] for a in range(6)], 'hF': [d[a * 60 + 30:a * 60 + 60] for a in range(6)]}

    out = {}
    for route in ('injection', 'ingestion', 'inhalation'):
        n = b[p]
        p += 1
        out[route] = []
        for _ in range(n):
            m = {'name': text().strip(), 'note': text(), 'fA': floats(6)}
            if route == 'inhalation':
                m['sizes'] = []
                for _ in INMOP_SIZES:
                    text(), text(), floats(6)
                    d = doses()
                    m['sizes'].append(d['e'])
                    if len(m['sizes']) == 7:  # 1 um
                        m.update(d)
            else:
                m.update(doses())
            out[route].append(m)
    n = b[p]
    p += 1
    out['gas'] = []
    for _ in range(n):
        m = {'name': text().strip(), 'note': text(), 'fA': floats(6)}
        m.update(doses())
        out['gas'].append(m)
    if p != len(b):
        raise ValueError(f'{path}: {len(b) - p} bytes left over')
    return out


def radon(path):
    """RadonData.txt: e and h_T (29 tissues, no remainder) of the Rn-222 and
    Rn-220 gases per intake, by age, in ';'-separated rows."""
    out = {}
    nuclide, age = None, -1
    for line in open(path, encoding='utf-8'):
        f = [x.strip() for x in line.rstrip('\n').split(';')]
        if f[0].startswith('Dose coefficients for radon gas'):
            nuclide, age = ('Rn-222' if 'Rn-222' in f[0] else 'Rn-220'), -1
        elif f[0].startswith('Committed equivalent doses and effective doses per exposure'):
            nuclide = None
        elif nuclide and len(f) > 2 and f[1].startswith('Dose coefficient e(50)'):
            age += 1
        elif nuclide and (f[0].startswith('Ingestion') or f[0].startswith('Inhalation') or f[0] == ''):
            if f[0]:
                route = 'ingestion' if f[0].startswith('Ingestion') else 'gas'
                rec = out.setdefault(nuclide, {}).setdefault(route, [{'name': f[0], 'note': '', 'fA': None,
                                                                         'e': [None] * 6, 'hM': [None] * 6, 'hF': [None] * 6}])[0]
                rec['e'][age] = float(f[1])
            sex = 'hM' if f[2] == 'Male' else 'hF'
            vals = [float(x) for x in f[3:3 + 29]]
            rec[sex][age] = vals + [None]
    return out


def inmop(folder):
    nuclides = {}
    for name in sorted(os.listdir(folder)):
        if name.endswith('.eir'):
            nuclides[name[:-4]] = eir(os.path.join(folder, name))
    rn = os.path.join(folder, 'RadonData.txt')
    if os.path.exists(rn):
        nuclides.update(radon(rn))
    return {'source': 'ICRP InMoP Electronic Annex v.1.23.2.2, dataset v.1.2 (2025.08.25)',
            'organs': INMOP_ORGANS, 'sizes': INMOP_SIZES, 'nuclides': nuclides}


def icrp119(pdf):
    """Tables F.1 (ingestion) and G.1 (inhalation, 1 um) of ICRP 119 for members
    of the public: per row the nuclide, absorption type (G.1), f1 of the
    infant and of the older ages, footnote marks, and e at the six ages.
    pdftotext writes the minus sign of the exponents as \\x02."""
    import re
    text = subprocess.run(['pdftotext', '-layout', pdf, '-'], check=True, capture_output=True, text=True).stdout
    L = text.replace('\x02', '-').split('\n')

    def section(start, end):
        i = next(k for k, l in enumerate(L) if l.startswith(start))
        j = next(k for k in range(i + 1, len(L)) if L[k].lstrip().startswith(end))
        return L[i:j]
    coef = re.compile(r'^(\d\.\d)E-(\d\d)$')

    def parse(lines, kind):
        rows, cur = [], None
        for s in lines:
            if not re.search(r'\d\.\dE-\d\d', s):
                continue
            m = re.match(r'^\s*([A-Z][a-z]?-\d+[a-z]*)\s+(.*)$', s)
            if m:
                cur, toks = m.group(1), m.group(2).split()[2:]  # after the half-life
            elif cur:
                toks = s.split()
                if toks and toks[0].startswith('('):
                    toks = toks[1:]
            else:
                continue
            typ = None
            if kind == 'G':
                typ, toks = toks[0], toks[1:]
            f1 = [re.match(r'^(\d+(?:\.\d+)?)(.*)$', t) for t in (toks[0], toks[2])] if len(toks) == 8 else None
            vals = [coef.match(t) for t in [toks[1]] + toks[3:]] if f1 else None
            if not f1 or not all(f1) or not all(vals):
                raise ValueError(f'ICRP 119 table {kind}.1: cannot read: {s.strip()}')
            rows.append({'nuclide': cur, 'type': typ, 'f1inf': float(f1[0].group(1)), 'f1': float(f1[1].group(1)),
                         'mark': f1[0].group(2) + '|' + f1[1].group(2),
                         'e': [float(v.group(1)) * 10 ** -int(v.group(2)) for v in vals]})
        return rows
    return {'source': 'ICRP Publication 119 (corrected version), Tables F.1 and G.1',
            'ingestion': parse(section('Table F.1.', 'ANNEX G'), 'F'),
            'inhalation': parse(section('Table G.1.', 'Table H.1'), 'G')}


# FGR 15's files: the page's geometries and ages, and the files' names for them.
FGR15_AGES = [('newborn', 'newborn', 'Newborn'), ('1', '01yr', '1-y-old'), ('5', '05yr', '5-y-old'), ('10', '10yr', '10-y-old'),
              ('15', '15yr', '15-y-old'), ('adult', 'RefAdult', 'RefAdult')]
FGR15_FILES = {
    'air': lambda a: [f'Submersion/{a[1]}_Sub.DAT'], 'water': lambda a: [f'Immersion/{a[2]}_Imm.DAT'],
    'surface': lambda a: [f'GRD_Surface/{a[1]}_GrdPl.DAT'],
    # one of them writes Soil__01 for Soil_01
    'soil1': lambda a: [f'GRD_Volume/{a[2]}_Soil_01.DAT', f'GRD_Volume/{a[2]}_Soil__01.DAT'],
    'soil5': lambda a: [f'GRD_Volume/{a[2]}_Soil_05.DAT', f'GRD_Volume/{a[2]}_Soil__05.DAT'],
    'soil15': lambda a: [f'GRD_Volume/{a[2]}_Soil_15.DAT', f'GRD_Volume/{a[2]}_Soil__15.DAT'],
    'soilInf': lambda a: [f'GRD_Volume/{a[2]}_Soil_00.DAT'],
}


def fgr15(path):
    import zipfile
    z = zipfile.ZipFile(path)
    names = set(z.namelist())
    out = {}
    for geo, files in FGR15_FILES.items():
        out[geo] = {}
        for a in FGR15_AGES:
            name = next(f'Nuclide_Coefficients/{f}' for f in files(a) if f'Nuclide_Coefficients/{f}' in names)
            lines = z.read(name).decode('latin-1').replace('\r\n', '\n').replace('\r', '\n').split('\n')
            head = next(i for i, l in enumerate(lines) if l.startswith('Nuclide '))
            cols = lines[head].split()[1:]
            rows = {}
            for l in lines[head + 1:]:
                t = l.split()
                if len(t) == len(cols) + 1 and t[0][:1].isalpha() and '-' in t[0]:
                    rows[t[0]] = [float(x) for x in t[1:]]
            out[geo][a[0]] = {'columns': cols, 'rows': rows}
    return out


RENAME_38 = {
    'Eu-150a': 'Eu-150m', 'Eu-150b': 'Eu-150', 'In-110a': 'In-110m', 'In-110b': 'In-110', 'Ir-186a': 'Ir-186', 'Ir-186b': 'Ir-186m',
    'Ir-192m': 'Ir-192n', 'Nb-89a': 'Nb-89m', 'Nb-89b': 'Nb-89', 'Nb-98': 'Nb-98m', 'Np-236a': 'Np-236', 'Np-236b': 'Np-236m',
    'Re-182a': 'Re-182m', 'Re-182b': 'Re-182', 'Sb-120a': 'Sb-120', 'Sb-120b': 'Sb-120m', 'Sb-128a': 'Sb-128m', 'Sb-128b': 'Sb-128',
    'Ta-178a': 'Ta-178', 'Ta-178b': 'Ta-178m', 'Rh-102': 'Rh-102m', 'Rh-102m': 'Rh-102', 'Ta-180': 'Ta-180m', 'Ta-180m': 'Ta-180',
    'Es-250': 'Es-250m',
}
FGR12_FILES = {'air': 'DFFUL.SUB', 'water': 'DFFUL.IMM', 'surface': 'DFFULSUR.GRD', 'soil1': 'DFFUL1.GRD', 'soil5': 'DFFUL5.GRD',
               'soil15': 'DFFUL15.GRD', 'soilInf': 'DFFULINF.GRD'}


FGR12_MONO = {'air': ('TABLEII4', 1), 'water': ('TABLEII5', 1), 'surface': ('TABLEII6', 1e-4), 'soil1': ('TABLII12', 1e-6),
              'soil5': ('TABLII13', 1e-6), 'soil15': ('TABLII14', 1e-6), 'soilInf': ('TABLII15', 1e-6)}


def fgr12_mono_e(folder):
    """FGR 12's effective dose (ICRP 60) per photon at each energy, Gy s-1 per Bq m-3 (m-2): the E row of its tables."""
    out = {}
    for geo, (name, f) in FGR12_MONO.items():
        with open(os.path.join(folder, name + '.DAT'), encoding='latin-1') as fh:
            lines = fh.read().replace('\r\n', '\n').replace('\r', '\n').split('\n')
        row = next(l for l in lines if l[1:17].strip() == 'E')
        out[geo] = [float(x) * f for x in row[17:].split()]
    return out


def fgr12(folder):
    out = {}
    for geo, name in FGR12_FILES.items():
        with open(os.path.join(folder, name), encoding='latin-1') as f:
            lines = f.read().replace('\r\n', '\n').replace('\r', '\n').split('\n')
        cols = lines[2].replace('H sub R', 'H_R').replace('H sub E', 'H_E').split()[1:]
        rows = {}
        for l in lines[3:]:
            name7 = l[1:8].strip()
            if not name7 or '-' not in name7:
                continue
            # Format(1X,A7,27E9.2); DFFULINF.GRD writes H-3's zero as 0.0oE+00.
            vals = [float((l[i:i + 9].strip() or '0').replace('o', '0')) for i in range(8, 8 + 9 * len(cols), 9)]
            rows[RENAME_38.get(name7, name7)] = vals
        out[geo] = {'columns': cols, 'rows': rows}
    return out


# The ICRP database's nuclide files: Fortran unformatted records, little-endian
# (a length before and after each). A header record per class of person, then a
# record per intake form: name (12 characters: nuclide, class, form), an
# integer k, f1 (4-byte real; 0.99 for 1), the number of series, a count per
# series, their total, and the values. 36 series make a block: one block for
# ingestion and for gases, ten for inhalation (the AMADs 0.001 to 10 um; 1 um
# is the seventh). A series is a tissue's dose integrated to the times of
# ICRPDOSE_TIMES, left off where later values no longer differ.
ICRPDOSE_CLASS = {'E1': 7300, 'E2': 100, 'E3': 365, 'E4': 1825, 'E5': 3650, 'E6': 5475}  # members of the public, by age (days)
ICRPDOSE_SERIES = {0: 'Ovaries', 1: 'Testes', 2: 'Breast', 3: 'Red marrow', 4: 'Thyroid', 5: 'Bone surface', 6: 'Stomach', 7: 'Small intestine',
                   8: 'Upper large intestine', 9: 'Lower large intestine', 10: 'Liver', 11: 'Kidneys', 12: 'Spleen', 13: 'Pancreas', 14: 'Adrenals',
                   15: 'Skin', 16: 'Bladder', 17: 'Thymus', 18: 'Uterus', 19: 'Remainder', 20: 'Brain', 23: 'Muscle',
                   # the parts ET and the lungs are made of: ET = 0.001, 0.998, 0.001 of the three; the lungs 0.167, 0.167, 0.333, 0.333, 0.001 of the five
                   24: 'ET part 1', 25: 'ET part 2', 26: 'ET part 3', 27: 'Lung part 1', 28: 'Lung part 2', 29: 'Lung part 3', 30: 'Lung part 4', 31: 'Lung part 5',
                   32: 'ET', 33: 'Lung', 34: 'Colon', 35: 'E'}
ICRPDOSE_TIMES = ['1 d', '7 d', '30 d', '1 y', '5 y', '10 y', '20 y', '30 y', '45 y', '50 y or to the age of 70']
# The database's names that are not the page's. Publication 72 prints both
# isomers of a pair under one name, told apart by the half-life; the files
# of such a pair end in L or S, the longer and the shorter lived. And it has
# Publication 38's names where Publication 119 (its Table 2.3) has those of
# Publication 107, which are the page's (dose_coefficients/scripts/gen-dose-icrp60.mjs's
# RENAME_38; dose_coefficients/js/names72.js has what Publication 72 prints).
ICRPDOSE_NAMES = {
    'Eu-150L': 'Eu-150', 'Eu-150S': 'Eu-150m', 'In-110L': 'In-110', 'In-110S': 'In-110m', 'Ir-186L': 'Ir-186', 'Ir-186S': 'Ir-186m',
    'Ir-190mL': 'Ir-190n', 'Ir-190mS': 'Ir-190m', 'Ir-192m': 'Ir-192n', 'Nb-89L': 'Nb-89', 'Nb-89S': 'Nb-89m', 'Nb-98': 'Nb-98m',
    'Np-236L': 'Np-236', 'Np-236S': 'Np-236m', 'Re-182L': 'Re-182', 'Re-182S': 'Re-182m', 'Sb-120L': 'Sb-120m', 'Sb-120S': 'Sb-120',
    'Sb-124mL': 'Sb-124n', 'Sb-128L': 'Sb-128', 'Sb-128S': 'Sb-128m', 'Ta-178L': 'Ta-178m', 'Tb-156mL': 'Tb-156m', 'Tb-156mS': 'Tb-156n',
    'Es-250': 'Es-250m', 'Rh-102': 'Rh-102m', 'Rh-102m': 'Rh-102', 'Ta-180': 'Ta-180m', 'Ta-180m': 'Ta-180',
}
# A chemical form with files of its own has an element code of its own
# there (read off the effective doses of Publication 72's Table A.3); the
# plain files of those elements hold the form named last.
ICRPDOSE_FORMS = {
    'Hl': ('H', 'tritium gas'), 'Hm': ('H', 'tritiated methane'), 'Ot': ('H', 'organically bound tritium'), 'H': ('H', 'tritiated water'),
    'Cx': ('C', 'carbon dioxide'), 'Cy': ('C', 'carbon monoxide'), 'Cz': ('C', 'methane'), 'C': ('C', 'organic carbon'),
    'So': ('S', 'organic sulphur'), 'Sx': ('S', 'sulphur dioxide'), 'S': ('S', 'inorganic sulphur'),
    'Im': ('I', 'methyl iodide'), 'I': ('I', 'iodine'), 'Hi': ('Hg', 'inorganic mercury'), 'Hg': ('Hg', 'organic mercury'),
}


def icrpdose(folder):
    import re
    rows = []
    for fn in sorted(os.listdir(folder)):
        m = re.match(r'^([A-Z]+)-(\d+)(M?)([LS]?)$', fn)
        if not m:
            continue
        el, mass, meta, pair = m.groups()
        own = el[0] + el[1:].lower() + '-' + mass + meta.lower() + pair  # the database's name: an isomer pair's files end in L or S
        code = el[0] + el[1:].lower()
        element, chemical = ICRPDOSE_FORMS.get(code, (code, None))
        name = ICRPDOSE_NAMES.get(own, element + own[len(code):])
        with open(os.path.join(folder, fn), 'rb') as f:
            b = f.read()
        off = 0
        while off + 4 <= len(b):
            n = struct.unpack_from('<i', b, off)[0]
            rec = b[off + 4: off + 4 + n]
            off += 8 + n
            cls, form = rec[8:10].decode('latin-1'), rec[10:12].decode('latin-1').strip()
            if not form or cls not in ICRPDOSE_CLASS:
                continue
            k, f1, count = struct.unpack_from('<ifi', rec, 12)
            lengths = struct.unpack_from(f'<{count}i', rec, 24)
            total = struct.unpack_from('<i', rec, 24 + 4 * count)[0]
            values = struct.unpack_from(f'<{total}f', rec, 28 + 4 * count)
            if total != sum(lengths) or 28 + 4 * count + 4 * total != len(rec) or count % 36:
                raise ValueError(f'{fn}: a record of {cls} {form} does not parse')
            block = 6 if k in (1, 2, 3) else 0  # 1 um
            start = sum(lengths[:36 * block])
            H = {}
            for i in range(36):
                series = values[start: start + lengths[36 * block + i]]
                start += lengths[36 * block + i]
                if i in ICRPDOSE_SERIES:
                    H[ICRPDOSE_SERIES[i]] = [float(f'{v:.7g}') for v in series]
            rows.append({'nuclide': name, 'file': own, 'form': chemical, 'age': ICRPDOSE_CLASS[cls],
                         'route': 'ingestion' if k == 0 else 'inhalation' if k in (1, 2, 3) else 'gas',
                         'type': 'FMS'[k - 1] if k in (1, 2, 3) else None, 'f1': round(float(f1), 7), 'H': H})
    return rows


# Nuclides whose curves are kept: water, a pool that turns over slowly, bone and
# liver seekers, the thyroid, muscle, short half-lives and long.
OIR_NUCLIDES = ('H-3', 'C-14', 'Co-60', 'Sr-90', 'Tc-99m', 'Ru-106', 'I-131', 'Cs-137', 'Ra-226', 'U-238', 'Pu-239', 'Am-241')


def oir_times():
    """The times of the viewer's curves, days. They are not in its files, but
    they are round: a day's excreta have a value at the whole days only, and
    the values of an exponential give the others."""
    out = [0.0]
    for end, step in ((1 / 8, 1 / 24), (2, 1 / 8), (5, 1 / 4), (10, 1 / 2), (100, 1), (360, 10), (370, 5), (1090, 10), (1100, 5), (3600, 100), (3650, 50), (4000, 350), (6000, 1000)):
        first = out[-1]
        out += [first + k * step for k in range(1, round((end - first) / step) + 1)]
    return out


def oir(path):
    """{times, nuclides: {name: {body, urine, faeces}}}, Bq per Bq injected.
    A nuclide's .ird file has, for each intake, a label ("Injection", after
    its length), 62 doses (float32), nine bytes of names and codes, and curves
    one after another, each a count (uint16) and so many float32: some organs,
    and last the whole body, a day's urine and a day's faeces. A curve ends
    where nothing is left, and later times than these are left out."""
    times, out = oir_times(), {}
    whole = [i for i, t in enumerate(times) if t >= 1 and t == int(t)]
    with zipfile.ZipFile(path) as z:
        files = {os.path.basename(n)[:-4]: n for n in z.namelist() if n.lower().endswith('.ird')}
        for name in OIR_NUCLIDES:
            b = z.read(files[name])
            at = b.index(b'\x09Injection') + 10 + 4 * 62 + 9
            curves = []
            while 1 <= (n := struct.unpack_from('<H', b, at)[0]) <= 400:
                curves.append(struct.unpack_from(f'<{n}f', b, at + 2))
                at += 2 + 4 * n
            body, urine, faeces = curves[-3:]
            if body[0] != 1 or any(c[i] for c in (urine, faeces) for i in range(min(len(c), len(times))) if i not in whole):
                raise ValueError(f'{files[name]}: the curves after the injection do not parse')
            out[name] = {k: [float(f'{v:.7g}') for v in c[:len(times)]] for k, c in (('body', body), ('urine', urine), ('faeces', faeces))}
    return {'times': times, 'nuclides': out}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--mdb', default=DEFAULT_MDB)
    ap.add_argument('--elements', default=DEFAULT_ELEMENTS)
    ap.add_argument('--inmop', default=DEFAULT_INMOP)
    ap.add_argument('--icrp119', default=DEFAULT_119)
    ap.add_argument('--fgr15', default=DEFAULT_FGR15)
    ap.add_argument('--fgr12', default=DEFAULT_FGR12)
    ap.add_argument('--icrpdose', default=DEFAULT_ICRPDOSE)
    ap.add_argument('--oir', default=DEFAULT_OIR)
    a = ap.parse_args()
    os.makedirs(LOCAL, exist_ok=True)
    wrote = 0
    if a.mdb and os.path.exists(a.mdb):
        rows = icrp72(a.mdb)
        with open(os.path.join(LOCAL, 'icrp72.json'), 'w', encoding='utf-8') as f:
            json.dump(rows, f)
        print(f'local/icrp72.json: {len(rows)} rows from {a.mdb}')
        wrote += 1
    else:
        print(f'no {a.mdb}: local/icrp72.json not written', file=sys.stderr)
    if a.elements and os.path.isdir(a.elements):
        rows = icrp103(a.elements)
        with open(os.path.join(LOCAL, 'icrp103.json'), 'w', encoding='utf-8') as f:
            json.dump(rows, f)
        print(f'local/icrp103.json: {len(rows)} rows from {a.elements}')
        rn = radon_homes(a.elements)
        if rn:
            with open(os.path.join(LOCAL, 'radon.json'), 'w', encoding='utf-8') as f:
                json.dump(rn, f)
            print(f'local/radon.json: Tables 32.7, 32.8, C.7, C.8 and C.9 from {a.elements}/Rn.json')
        wrote += 1
    else:
        print(f'no {a.elements}: local/icrp103.json not written', file=sys.stderr)
    if a.inmop and os.path.isdir(a.inmop):
        data = inmop(a.inmop)
        with open(os.path.join(LOCAL, 'inmop.json'), 'w', encoding='utf-8') as f:
            json.dump(data, f)
        print(f'local/inmop.json: {len(data["nuclides"])} nuclides from {a.inmop}')
        wrote += 1
    else:
        print(f'no {a.inmop}: local/inmop.json not written', file=sys.stderr)
    if a.icrp119 and os.path.exists(a.icrp119):
        data = icrp119(a.icrp119)
        with open(os.path.join(LOCAL, 'icrp119.json'), 'w', encoding='utf-8') as f:
            json.dump(data, f)
        print(f'local/icrp119.json: {len(data["ingestion"])} ingestion and {len(data["inhalation"])} inhalation rows from {a.icrp119}')
        wrote += 1
    else:
        print(f'no {a.icrp119}: local/icrp119.json not written', file=sys.stderr)
    if a.fgr15 and os.path.exists(a.fgr15):
        data = fgr15(a.fgr15)
        with open(os.path.join(LOCAL, 'fgr15.json'), 'w', encoding='utf-8') as f:
            json.dump({'source': os.path.basename(a.fgr15), 'units': 'Sv s-1 per Bq m-3 (m-2 on the ground surface)', 'geometries': data}, f)
        print(f'local/fgr15.json: {len(data["air"]["adult"]["rows"])} nuclides, {len(data)} geometries, 6 ages from {a.fgr15}')
        wrote += 1
    else:
        print(f'no {a.fgr15}: local/fgr15.json not written', file=sys.stderr)
    if a.fgr12 and os.path.isdir(a.fgr12):
        data = fgr12(a.fgr12)
        with open(os.path.join(LOCAL, 'fgr12.json'), 'w', encoding='utf-8') as f:
            json.dump({'source': 'DCAL DAT/EXT DFFUL files', 'units': 'Sv s-1 per Bq m-3 (m-2 on the ground surface)', 'geometries': data,
                       'monoE': fgr12_mono_e(a.fgr12)}, f)
        print(f'local/fgr12.json: {len(data["air"]["rows"])} nuclides, {len(data)} geometries from {a.fgr12}')
        wrote += 1
    else:
        print(f'no {a.fgr12}: local/fgr12.json not written', file=sys.stderr)
    if a.icrpdose and os.path.isdir(a.icrpdose):
        rows = icrpdose(a.icrpdose)
        with open(os.path.join(LOCAL, 'icrpdose.json'), 'w', encoding='utf-8') as f:
            json.dump({'source': 'ICRP Database of Dose Coefficients: Workers and Members of the Public (ICRPDOSE), DATA files',
                       'units': 'Sv per Bq, integrated to each time', 'times': ICRPDOSE_TIMES, 'rows': rows}, f)
        print(f'local/icrpdose.json: {len(rows)} cases of {len({r["nuclide"] for r in rows})} nuclides from {a.icrpdose}')
        wrote += 1
    else:
        print(f'no {a.icrpdose}: local/icrpdose.json not written', file=sys.stderr)
    if a.oir and os.path.exists(a.oir):
        data = oir(a.oir)
        with open(os.path.join(LOCAL, 'oir.json'), 'w', encoding='utf-8') as f:
            json.dump(data, f)
        print(f'local/oir.json: the curves of {len(data["nuclides"])} nuclides at {len(data["times"])} times from {a.oir}')
        wrote += 1
    else:
        print(f'no {a.oir}: local/oir.json not written', file=sys.stderr)
    return 0 if wrote else 1


if __name__ == '__main__':
    sys.exit(main())
