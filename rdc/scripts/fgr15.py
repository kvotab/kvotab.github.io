#!/usr/bin/env python3
"""The external dose coefficients of rdc.html, from EPA's data files.

  python3 rdc/scripts/fgr15.py DATA [--check]

Puts the effective dose rate coefficients of Federal Guidance Report No. 15
(EPA 402-R-25-001, revised July 2025) for an adult on soil contaminated evenly
to an infinite depth, (Sv/s)/(Bq/m3), into the page's decay data:

  resources/js/rndecaydata.js     each record's DCC_ext
  resources/js/rndecaydata.xlsx   the sheet FGR-15, and the column of the sheet
                                  Isotopes that looks them up there

They are the numbers of the report's Table 4-5 (adult), which the report's
electronic data give in the last column, e, of

  Nuclide_Coefficients/GRD_Volume/RefAdult_Soil_00.DAT

DATA is that file, or the ZIP file EPA distributes it in. --check writes
nothing and says what would change.

A nuclide whose coefficient is 0 in the report (it gives off nothing that
reaches a body outside the soil) has 0 here, which the page shows as none. All
that is not a coefficient is kept as it is, to the byte: the workbook's sheets
are changed in their XML and its other parts copied. Standard library only.
"""
import argparse
import pathlib
import re
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
JS = ROOT / 'resources/js/rndecaydata.js'
XLSX = ROOT / 'resources/js/rndecaydata.xlsx'
MEMBER = 'GRD_Volume/RefAdult_Soil_00.DAT'
COLUMNS = 31    # the nuclide, 29 organs and tissues, and e


def coefficients(path):
    """{nuclide: coefficient} from EPA's file, as the text it writes them in."""
    path = pathlib.Path(path)
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            names = [n for n in z.namelist() if n.endswith(MEMBER)]
            if len(names) != 1:
                sys.exit(f'{path.name} holds {len(names)} files named {MEMBER}, not one')
            text = z.read(names[0]).decode('latin-1')
    else:
        text = path.read_text(encoding='latin-1')
    if 'infinite' not in text[:400].lower() and 'soil' not in text[:400].lower():
        sys.exit(f'{path.name} does not read as coefficients for contaminated soil: {text[:80]!r}')
    out = {}
    for line in text.splitlines():
        cells = line.split()
        if not cells or not re.fullmatch(r'[A-Z][a-z]?-\d+[a-z]?', cells[0]):
            continue
        if len(cells) != COLUMNS:
            sys.exit(f'{cells[0]} has {len(cells)} columns, not {COLUMNS}')
        out[cells[0]] = cells[-1]
    return out


def into_js(text, new):
    """rndecaydata.js with the coefficients, and [(nuclide, old, new)] of those changed."""
    changed, seen, lines, name = [], set(), text.split('\n'), None
    for i, line in enumerate(lines):
        start = re.match(r'\t\{name:"([^"]+)",\s*$', line)
        if start:
            name = start.group(1)
        m = re.match(r'(\s*DCC_ext:)([^,]+)(,.*)$', line)
        if not m:
            continue
        seen.add(name)
        value, old = float(new.get(name, 0)), float(m.group(2))
        if value != old:
            changed.append((name, old, value))
            lines[i] = m.group(1) + (f'{value:e}' if value else '0') + m.group(3)
    out = '\n'.join(lines)
    missing = sorted(set(new) - seen)
    if missing:
        sys.exit(f'not in {JS.name}: {" ".join(missing)}')
    return out, changed


def shared_strings(z):
    xml = z.read('xl/sharedStrings.xml').decode('utf-8')
    return [''.join(re.findall(r'<t[^>]*>(.*?)</t>', si, re.S)) for si in re.findall(r'<si>(.*?)</si>', xml, re.S)]


def into_sheet(xml, column, strings, new, width):
    """A sheet with the coefficients in a column of numbers, the nuclides being in A."""
    count = 0

    def row(m):
        nonlocal count
        name = re.search(r'<c r="A\d+"[^>]*? t="s"[^>]*><v>(\d+)</v>', m.group(0))
        name = name and strings[int(name.group(1))]
        if name not in new:
            return m.group(0)
        value = float(new[name])
        text, n = re.subn(rf'(<c r="{column}\d+"[^>]*>(?:<f>[^<]*</f>)?<v>)([^<]*)(</v>)',
                          lambda c: c.group(0) if float(c.group(2)) == value else f'{c.group(1)}{value!r}{c.group(3)}'.replace('e-', 'E-'), m.group(0))
        if n != 1:
            sys.exit(f'the workbook has no number for {name} in column {column}')
        count += 1
        return text

    out = re.sub(r'<row .*?</row>', row, xml, flags=re.S)
    if count != width:
        sys.exit(f'{count} nuclides found in column {column}, not {width}')
    return out


def into_workbook(path, new):
    """The workbook's parts with the coefficients: [(ZipInfo, bytes)]."""
    with zipfile.ZipFile(path) as z:
        book = z.read('xl/workbook.xml').decode('utf-8')
        rels = z.read('xl/_rels/workbook.xml.rels').decode('utf-8')
        strings = shared_strings(z)

        def part(sheet):
            rid = re.search(rf'<sheet name="{sheet}"[^>]*r:id="(\w+)"', book).group(1)
            tag = next(t for t in re.findall(r'<Relationship [^>]*>', rels) if f'Id="{rid}"' in t)
            return 'xl/' + re.search(r'Target="([^"]+)"', tag).group(1)

        edits = {part('FGR-15'): 'B', part('Isotopes'): 'AB'}
        out = []
        for info in z.infolist():
            data = z.read(info.filename)
            if info.filename in edits:
                data = into_sheet(data.decode('utf-8'), edits[info.filename], strings, new, len(new)).encode('utf-8')
            out.append((info, data))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('data')
    ap.add_argument('--check', action='store_true')
    opt = ap.parse_args()
    new = coefficients(opt.data)
    if len(new) < 1200:
        sys.exit(f'only {len(new)} nuclides read')
    text = JS.read_text(encoding='utf-8')
    out, changed = into_js(text, new)
    parts = into_workbook(XLSX, new)
    print(f'{len(new)} nuclides read, {sum(float(v) > 0 for v in new.values())} with a coefficient; {len(changed)} change in {JS.name}')
    for name, old, value in changed[:5]:
        print(f'  {name}: {old:.3g} -> {value:.3g}')
    if opt.check:
        return
    JS.write_text(out, encoding='utf-8')
    spare = XLSX.with_suffix('.new')
    with zipfile.ZipFile(spare, 'w', zipfile.ZIP_DEFLATED) as z:
        for info, data in parts:
            z.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED)
    spare.replace(XLSX)


if __name__ == '__main__':
    main()
