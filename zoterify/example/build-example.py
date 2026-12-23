#!/usr/bin/env python3
"""Build the example that zoterify.html opens from its first screen.

    python3 build-example.py             # writes example.docx and example.sqlite beside this file

A short report on the ice of small lakes, and a Zotero library to go with
it. The works, the people and the results are invented. Between them the
two have one of each thing the page asks about or says:

    matched           by the title in the reference list
    choose            Berglund 2015: the list has two such works
    year differs      Petrov 2009: the list and the library have 2008
    possible          National Ice Survey 2012: the title is there under other names
    not found         Novak & Sato 2020: in the list, with a DOI, not in the library
                      Ferreira 2014: in neither
    not a citation    a program with its year; the date, 12 March 2022, is read past
    nothing cites it  Petrov 2008, Winter 2005

The database has the tables that zoterify/tests/build-fixtures.py makes.
zoterify/tests/test-ui.py opens the example and checks what comes out.
"""
import importlib.util
import os
import sqlite3
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('fixtures', os.path.join(HERE, '..', 'tests', 'build-fixtures.py'))
fx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fx)
r, p, W, R = fx.r, fx.p, fx.W, fx.R

# --------------------------------------------------------------------------
# The library: type, key, fields, creators
# --------------------------------------------------------------------------
BOOK, ARTICLE, REPORT = 3, 5, 7
LIMNOLOGY = 'Journal of Invented Limnology'


def by(*names):
    return [(last, first, 'author', 0) for last, first in names]


ITEMS = [
    (ARTICLE, 'BERGLUN1', {'title': 'Depth and the date of freezing', 'date': '2015-02-00 February 2015', 'publicationTitle': LIMNOLOGY, 'volume': '12', 'pages': '101-118'}, by(('Berglund', 'Asta'))),
    (ARTICLE, 'BERGLUN2', {'title': 'Wind and the date of freezing', 'date': '2015-06-00 June 2015', 'publicationTitle': LIMNOLOGY, 'volume': '12', 'pages': '119-131'}, by(('Berglund', 'Asta'))),
    (BOOK, 'EKBLAD11', {'title': 'Three centuries of ice records', 'date': '2011-00-00 2011', 'publisher': 'Northern Press', 'place': 'Uddby'}, by(('Ekblad', 'Signe'))),
    (ARTICLE, 'HAAPAL17', {'title': 'A thermometer for thin ice', 'date': '2017-00-00 2017', 'publicationTitle': 'Instruments and Ice', 'volume': '4', 'pages': '7-15'}, by(('Haapala', 'Toivo'))),
    (REPORT, 'LINDQV19', {'title': 'Later every winter: the ice of forty parishes', 'date': '2019-00-00 2019', 'reportNumber': '19-03', 'publisher': 'National Ice Survey'},
     by(('Lindqvist', 'Maj'), ('Arvidsson', 'Per'), ('Zhou', 'Lin'))),
    (ARTICLE, 'MOREAU18', {'title': 'Reading the old almanacs', 'date': '2018-00-00 2018', 'publicationTitle': 'Ice History', 'volume': '2', 'pages': '55-71'}, by(('Moreau', 'Claire'), ('Tanaka', 'Yuki'))),
    (BOOK, 'STENBE12', {'title': 'Handbook of lake ice', 'date': '2012-00-00 2012', 'publisher': 'National Ice Survey'}, by(('Stenberg', 'Olle'), ('Dahl', 'Rut'))),
    (BOOK, 'OKAFOR16', {'title': 'Heat in still water', 'date': '2016-00-00 2016', 'publisher': 'Harbour Press'}, by(('Okafor', 'Ngozi'))),
    (ARTICLE, 'PETROV08', {'title': 'The winter without ice', 'date': '2008-00-00 2008', 'publicationTitle': 'Ice History', 'volume': '1', 'pages': '12-20'}, by(('Petrov', 'Kiril'))),
    (BOOK, 'WINTER05', {'title': 'Skating on small lakes', 'date': '2005-00-00 2005', 'publisher': 'Northern Press'}, by(('Winter', 'Alma'))),
    # not in the report: what a search of the library may find beside the rest
    (ARTICLE, 'SATO0017', {'title': 'Salt in the ditches of a northern road', 'date': '2017-00-00 2017', 'publicationTitle': LIMNOLOGY, 'volume': '14', 'pages': '40-52'}, by(('Sato', 'Hana'))),
    (BOOK, 'HAAPAL12', {'title': 'Instruments for cold water', 'date': '2012-00-00 2012', 'publisher': 'Harbour Press'}, by(('Haapala', 'Toivo'))),
    (REPORT, 'SURVEY14', {'title': 'Ice thickness in the winter of 2013', 'date': '2014-00-00 2014', 'reportNumber': '14-01', 'publisher': 'National Ice Survey'}, [('National Ice Survey', '', 'author', 1)]),
]


def build_database():
    path = os.path.join(HERE, 'example.sqlite')
    if os.path.exists(path):
        os.remove(path)
    c = sqlite3.connect(path)
    c.execute('PRAGMA page_size = 1024')
    c.executescript(fx.SCHEMA)
    c.execute("INSERT INTO libraries (libraryID, type, editable, filesEditable) VALUES (1, 'user', 1, 1)")
    c.execute("INSERT INTO settings VALUES ('account', 'localUserKey', 'EXAMPLE1')")
    c.executemany('INSERT INTO itemTypes (itemTypeID, typeName) VALUES (?,?)', fx.ITEM_TYPES.items())
    c.executemany('INSERT INTO fields (fieldID, fieldName) VALUES (?,?)', fx.FIELDS.items())
    c.executemany('INSERT INTO creatorTypes VALUES (?,?)', fx.CREATOR_TYPES.items())
    c.executemany('INSERT INTO itemTypeCreatorTypes VALUES (?,?,1)', fx.PRIMARY)
    for k, (kind, key, fields, creators) in enumerate(ITEMS):
        fx.insert_item(c, (k + 1, 1, kind, key, f'2024-01-{k + 1:02d} 10:00:00', fields, creators))
    # dates of the rows themselves, for a file that comes out the same each time
    c.execute("UPDATE items SET dateModified = dateAdded, clientDateModified = dateAdded")
    c.commit()
    c.execute('VACUUM')
    c.close()


# --------------------------------------------------------------------------
# The report
# --------------------------------------------------------------------------
NOTE = '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="1"/></w:r>'
ITALIC = '<w:i/>'

BODY = [
    p(r('When small lakes freeze'), style='Title'),
    p(r('An invented report, to try Zoterify with. The works, the people and the results in it do not exist.', ITALIC)),
    p(r('Introduction'), style='Heading1'),
    p(r('The day on which a small lake freezes over has been written down in some parishes for three centuries (Ekblad 2011; Moreau & Tanaka 2018).'), NOTE,
      r(' Lindqvist et al. (2019, p. 14) put those records together and found that the ice now comes eleven days later than it did. '
        'Why deep lakes follow the air more slowly than shallow ones is less well known (see Okafor 2016, Chapter 3).')),
    p(r('Method'), style='Heading1'),
    p(r('Forty lakes were visited in one winter, the last of them on a still morning (12 March 2022). The temperature of the water was taken with the instrument of '
        'Haapala (2017), and the days were counted as in Moreau & Tanaka (2018). The sums were done in a spreadsheet (Excel 2019).')),
    p(r('Results'), style='Heading1'),
    p(r('Shallow lakes froze first, and sheltered ones before open ones (Berglund 2015). One lake did not freeze at all, which has been seen before (Petrov 2009). '
        'Under a metre of snow the ice hardly grew (National Ice Survey 2012; Ferreira 2014).')),
    p(r('Lakes beside a road froze a day later than the others. The salt that is spread there lowers the freezing point by less than a tenth of a degree (Novak & Sato 2020), '
        'so the reason is another.')),
    p(r('Discussion'), style='Heading1'),
    p(r('The depth of a lake explains more than the weather of the week before (Okafor 2016; Lindqvist et al. 2019). Haapala (2017) warns that a thermometer lowered through '
        'the first ice disturbs the water it measures.')),
    p(r('References'), style='Heading1'),
    *(p(r(text), style='Reference') for text in (
        'Berglund A, 2015. Depth and the date of freezing. Journal of Invented Limnology 12, 101–118.',
        'Berglund A, 2015. Wind and the date of freezing. Journal of Invented Limnology 12, 119–131.',
        'Ekblad S, 2011. Three centuries of ice records. Uddby: Northern Press.',
        'Haapala T, 2017. A thermometer for thin ice. Instruments and Ice 4, 7–15.',
        'Lindqvist M, Arvidsson P, Zhou L, 2019. Later every winter: the ice of forty parishes. Report 19-03, National Ice Survey.',
        'Moreau C, Tanaka Y, 2018. Reading the old almanacs. Ice History 2, 55–71.',
        'National Ice Survey, 2012. Handbook of lake ice. National Ice Survey.',
        'Novak J, Sato H, 2020. Road salt and the freezing of small lakes. Journal of Invented Limnology 17, 3–19. https://doi.org/10.5555/invented.2020.17.3',
        'Okafor N, 2016. Heat in still water. Harbour Press.',
        'Petrov K, 2008. The winter without ice. Ice History 1, 12–20.',
        'Winter A, 2005. Skating on small lakes. Northern Press.',
    )),
]

DOCUMENT = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:document xmlns:w="{W}" xmlns:r="{R}"><w:body>' + ''.join(BODY)
            + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/>'
            '</w:sectPr></w:body></w:document>')

FOOTNOTES = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:footnotes xmlns:w="{W}" xmlns:r="{R}">'
             '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>'
             '<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>'
             '<w:footnote w:id="1"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>'
             + r(' The records of one parish were lost in a fire, and are known from a copy (Ekblad 2011, pp. 40–52).') + '</w:p></w:footnote></w:footnotes>')


def paragraph_style(style_id, name, ppr='', rpr='', extra=''):
    return (f'<w:style w:type="paragraph" w:styleId="{style_id}"{extra}><w:name w:val="{name}"/>'
            + ('' if style_id == 'Normal' else '<w:basedOn w:val="Normal"/>')
            + (f'<w:pPr>{ppr}</w:pPr>' if ppr else '') + (f'<w:rPr>{rpr}</w:rPr>' if rpr else '') + '</w:style>')


STYLES = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:styles xmlns:w="{W}">'
          '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault>'
          '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
          + paragraph_style('Normal', 'Normal', extra=' w:default="1"')
          + paragraph_style('Title', 'Title', '<w:spacing w:after="120" w:line="240" w:lineRule="auto"/>', '<w:b/><w:sz w:val="44"/>')
          + paragraph_style('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="320" w:after="80"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="28"/>')
          + paragraph_style('Reference', 'Reference', '<w:spacing w:after="80"/><w:ind w:left="425" w:hanging="425"/>')
          + paragraph_style('FootnoteText', 'footnote text', '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>', '<w:sz w:val="18"/>')
          + '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>'
          '</w:styles>')

NO_COMMENTS = '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>'


def without(text, piece):
    if text.count(piece) != 1:
        raise SystemExit(f'build-fixtures.py has changed: {piece[:60]}')
    return text.replace(piece, '')


def build_docx():
    relationship = '<Relationship Id="{}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/{}" Target="{}"{}/>'
    rels = without(fx.DOC_RELS, relationship.format('rId4', 'comments', 'comments.xml', ''))
    rels = without(rels, relationship.format('rId20', 'hyperlink', 'https://example.org/smith', ' TargetMode="External"'))
    parts = [('[Content_Types].xml', without(fx.CONTENT_TYPES, NO_COMMENTS)), ('_rels/.rels', fx.ROOT_RELS), ('word/document.xml', DOCUMENT),
             ('word/_rels/document.xml.rels', rels), ('word/styles.xml', STYLES), ('word/settings.xml', fx.SETTINGS),
             ('word/footnotes.xml', FOOTNOTES), ('docProps/core.xml', fx.CORE.replace('Zoterify fixture', 'When small lakes freeze'))]
    with zipfile.ZipFile(os.path.join(HERE, 'example.docx'), 'w', zipfile.ZIP_DEFLATED) as z:
        for name, text in parts:
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, text.encode('utf-8'))


if __name__ == '__main__':
    build_database()
    build_docx()
    print('wrote example.docx and example.sqlite')
