/* ==========================================================================
   arsred-export.js — årsredovisningen som Word och PDF

   Båda läses ur den färdiga iXBRL-handlingen, inte ur någon egen modell vid
   sidan av. Handlingen är det som lämnas in, och en läskopia byggd av något
   annat skulle kunna glida isär från den utan att någon märker det. Står texten
   i kopian står den i det som skickas.

   Därför fungerar det också för en handling som ett annat program skrivit.

   Ingenting hämtas utifrån. Zip-skrivaren och PDF-skrivaren finns för att sidan
   ska fungera lika bra utan nät som med, och för att en årsredovisning på några
   kilobyte inte är värd ett bibliotek.
   ========================================================================== */

const KVOT_ARSRED_EXPORT = (() => {
  'use strict';

  // ── Tecken och deras bredder ──────────────────────────────────────────────

  /*
    PDF:ens standardtypsnitt behöver inte bäddas in, men deras bredder måste
    vara kända här för att belopp ska kunna högerställas och stycken radbrytas.
    Tabellerna är glyfbredder i 1/1000 em för koderna 0-255 i WinAnsiEncoding,
    hämtade ur Adobes AFM-filer för Times.
  */
  const WIDTHS = (() => {
    const packed = {
      roman: '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541,250,250,0,333,500,444,1000,500,500,333,1000,556,333,889,0,611,0,0,333,333,444,444,350,500,1000,333,980,389,333,722,0,444,722,250,333,500,500,500,500,200,500,333,760,276,500,564,250,760,333,400,564,250,250,333,500,453,250,333,250,310,500,750,750,750,444,722,722,722,722,722,722,889,667,611,611,611,611,333,333,333,333,722,722,722,722,722,722,722,564,722,722,722,722,722,722,556,500,444,444,444,444,444,444,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,564,500,500,500,500,500,500,500,500',
      bold: '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,250,333,555,500,500,1000,833,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520,250,250,0,333,500,500,1000,500,500,333,1000,556,333,1000,0,667,0,0,333,333,500,500,350,500,1000,333,1000,389,333,722,0,444,722,250,333,500,500,500,500,220,500,333,747,300,500,570,250,747,333,400,570,250,250,333,556,540,250,333,250,330,500,750,750,750,500,722,722,722,722,722,722,1000,722,667,667,667,667,389,389,389,389,722,722,778,778,778,778,778,570,778,722,722,722,722,722,611,556,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,570,500,556,556,556,556,500,556,500',
      italic: '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,250,333,420,500,500,833,778,214,333,333,500,675,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,675,675,675,500,920,611,611,667,722,611,611,722,722,333,444,667,556,833,667,722,611,722,611,500,556,722,611,833,611,556,556,389,278,389,422,500,333,500,500,444,500,444,278,500,500,278,278,444,278,722,500,500,500,500,389,389,278,500,444,667,444,444,389,400,275,400,541,250,250,0,333,500,556,889,500,500,333,1000,500,333,944,0,556,0,0,333,333,556,556,350,500,889,333,980,389,333,667,0,389,556,250,389,500,500,500,500,275,500,333,760,276,500,675,250,760,333,400,675,250,250,333,500,523,250,333,250,310,500,750,750,750,500,611,611,611,611,611,611,889,667,611,611,611,611,333,333,333,333,722,667,722,722,722,722,722,675,722,722,722,722,722,556,611,500,500,500,500,500,500,500,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,675,500,500,500,500,500,444,500,444',
    };
    const out = {};
    for (const [name, text] of Object.entries(packed)) out[name] = text.split(',').map(Number);
    return out;
  })();

  /*
    WinAnsi är cp1252, som är latin-1 utom i 0x80-0x9F där Microsoft lade
    typografiska tecken. Tankstrecket och de böjda citattecknen bor där, och de
    förekommer i en årsredovisning. Fem koder i intervallet är odefinierade, så
    kartan skrivs kod för kod i stället för som en sträng.
  */
  const CP1252_HIGH = new Map([
    ['\u20ac', 0x80], ['\u201a', 0x82], ['\u0192', 0x83], ['\u201e', 0x84], ['\u2026', 0x85], ['\u2020', 0x86],
    ['\u2021', 0x87], ['\u02c6', 0x88], ['\u2030', 0x89], ['\u0160', 0x8a], ['\u2039', 0x8b], ['\u0152', 0x8c],
    ['\u017d', 0x8e], ['\u2018', 0x91], ['\u2019', 0x92], ['\u201c', 0x93], ['\u201d', 0x94], ['\u2022', 0x95],
    ['\u2013', 0x96], ['\u2014', 0x97], ['\u02dc', 0x98], ['\u2122', 0x99], ['\u0161', 0x9a], ['\u203a', 0x9b],
    ['\u0153', 0x9c], ['\u017e', 0x9e], ['\u0178', 0x9f],
  ]);

  /*
    Namn har fler bokstäver än cp1252: Kovač, Żuk, Öztürk Şahin. Typsnitten har
    dem, under sina glyfnamn, och koderna 1-31 är lediga i WinAnsi. De som
    behövs får var sin sådan kod när de först används.
  */
  const GLYF = new Map(('ĀAmacron āamacron ĂAbreve ăabreve ĄAogonek ąaogonek ĆCacute ćcacute ČCcaron čccaron ĎDcaron ďdcaron '
    + 'ĐDcroat đdcroat ĒEmacron ēemacron ĖEdotaccent ėedotaccent ĘEogonek ęeogonek ĚEcaron ěecaron ĞGbreve ğgbreve '
    + 'ĢGcommaaccent ģgcommaaccent ĪImacron īimacron ĮIogonek įiogonek İIdotaccent ıdotlessi ĶKcommaaccent ķkcommaaccent '
    + 'ĹLacute ĺlacute ĻLcommaaccent ļlcommaaccent ĽLcaron ľlcaron ŁLslash łlslash ŃNacute ńnacute ŅNcommaaccent '
    + 'ņncommaaccent ŇNcaron ňncaron ŌOmacron ōomacron ŐOhungarumlaut őohungarumlaut ŔRacute ŕracute ŘRcaron řrcaron '
    + 'ŚSacute śsacute ŞScedilla şscedilla ȘScommaaccent șscommaaccent ŢTcommaaccent ţtcommaaccent ȚTcommaaccent '
    + 'țtcommaaccent ŤTcaron ťtcaron ŪUmacron ūumacron ŮUring ůuring ŰUhungarumlaut űuhungarumlaut ŲUogonek ųuogonek '
    + 'ŹZacute źzacute ŻZdotaccent żzdotaccent \u2212minus \u2264lessequal \u2265greaterequal \u2260notequal')
    .split(' ').map(par => [par[0], par.slice(1)]));
  const GRUND = { 'ı': 'i', 'đ': 'd', 'Đ': 'D', 'ł': 'l', 'Ł': 'L', '\u2212': '+', '\u2264': '+', '\u2265': '+', '\u2260': '+' };

  /* Tecken som bara är ett annat sätt att skriva ett som finns. */
  const LIKA = new Map([['\u202f', 0xa0], ['\u2009', 0xa0], ['\u2007', 0xa0], ['\u2010', 0x2d], ['\u2011', 0x2d], ['\u00ad', 0x2d]]);

  const LEDIGA = [...Array(31).keys()].map(i => i + 1).filter(kod => kod !== 9 && kod !== 10 && kod !== 13);

  /** Teckenkoderna i en PDF: WinAnsi, och de extra bokstäver just den har. */
  function nyKodning() {
    const extra = new Map();
    const saknas = new Set();
    return {
      extra,
      saknas,
      bytes: (text) => winAnsi(text, (tecken) => {
        if (extra.has(tecken)) return extra.get(tecken);
        if (!GLYF.has(tecken) || extra.size >= LEDIGA.length) { saknas.add(tecken); return 0x3f; }
        extra.set(tecken, LEDIGA[extra.size]);
        return extra.get(tecken);
      }),
    };
  }

  /**
   * Text som WinAnsi-byte.
   *
   * Ett tecken som inte finns blir ett frågetecken hellre än att tyst
   * försvinna. Frågetecknet syns när någon läser igenom kopian.
   *
   * @param {string} text
   * @param {Function} [annat] - tecken -> kod, för dem WinAnsi inte har
   * @returns {number[]}
   */
  function winAnsi(text, annat = () => 0x3f) {
    const bytes = [];
    for (const tecken of String(text ?? '')) {
      const kod = tecken.codePointAt(0);
      if ((kod >= 0x20 && kod < 0x80) || (kod >= 0xa0 && kod <= 0xff && kod !== 0xad)) bytes.push(kod);
      else if (kod < 0x20) bytes.push(0x20);
      else bytes.push(CP1252_HIGH.get(tecken) ?? LIKA.get(tecken) ?? annat(tecken));
    }
    return bytes;
  }

  /**
   * Textens bredd i punkter.
   *
   * @param {string} text
   * @param {string} font - roman, bold eller italic
   * @param {number} size
   * @returns {number}
   */
  function textWidth(text, font, size) {
    const table = WIDTHS[font] || WIDTHS.roman;
    let total = 0;
    for (const tecken of String(text ?? '')) {
      /* En bokstav med accent är lika bred som bokstaven. */
      const [kod] = winAnsi(tecken, (t) => (GLYF.has(t) ? (GRUND[t] || t.normalize('NFD')[0]).charCodeAt(0) : 0x3f));
      total += table[kod] || 0;
    }
    return total * size / 1000;
  }

  // ── Handlingen som block ──────────────────────────────────────────────────

  const NS_XHTML = 'http://www.w3.org/1999/xhtml';
  const TEXTBLOCK = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'div', 'section',
                             'article', 'main', 'header', 'footer', 'aside', 'blockquote', 'center', 'figure', 'figcaption', 'pre',
                             'address', 'hr', 'fieldset']);
  const HOPPA = new Set(['style', 'script', 'title', 'head', 'template', 'noscript']);

  const dold = (el) => (el.localName === 'header' && el.namespaceURI !== NS_XHTML) || HOPPA.has(el.localName)
    || el.hasAttribute('hidden') || /display\s*:\s*none/i.test(el.getAttribute('style') || '');

  /**
   * Texten i ett element, med <br/> som enda radbrytning.
   *
   * Radbrytningarna i källan är indrag, inte innehåll. De hårda mellanslagen är
   * innehåll: de håller ihop 1 234 567 till ett tal.
   *
   * @param {Node|Node[]} vad
   * @returns {string}
   */
  function blockText(vad) {
    let text = '';
    const ga = (node) => {
      if (node.nodeType === 3) text += node.data.replace(/[ \t\r\n\f]+/g, ' ');
      else if (node.nodeType === 1 && !dold(node)) {
        /* Två stycken i samma cell står på var sin rad. */
        const brott = TEXTBLOCK.has(node.localName) || node.localName === 'br' ? '\n' : '';
        text += brott;
        node.childNodes.forEach(ga);
        text += brott;
      }
    };
    (Array.isArray(vad) ? vad : [...vad.childNodes]).forEach(ga);
    return text.replace(/ +/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
  }

  const klasser = (el) => (el.getAttribute('class') || '').split(/\s+/);
  const stil = (el) => el.getAttribute('style') || '';

  /**
   * Dela upp en iXBRL-handling i de block en Word-fil eller en PDF består av.
   *
   * Går igenom handlingen i den ordning den läses, hur djupt texten än ligger:
   * andra program lägger sina stycken i sidor, kolumner och taggar.
   *
   * @param {string} xhtml
   * @returns {{title: string, namn: string, orgnr: string, blocks: Object[]}}
   * @throws {Error} om filen inte går att tolka som XHTML
   */
  function blocksFromIxbrl(xhtml) {
    const doc = new DOMParser().parseFromString(xhtml, 'application/xhtml+xml');
    const failure = doc.getElementsByTagName('parsererror')[0];
    if (failure) throw new Error((failure.textContent || 'okänt XML-fel').replace(/\s+/g, ' ').trim());

    const blocks = [];
    const harBlock = (el) => [...el.getElementsByTagName('*')].some(barn => TEXTBLOCK.has(barn.localName));

    const ga = (foralder) => {
      let lopande = [];
      const avsluta = () => {
        const text = blockText(lopande);
        if (text) blocks.push({ type: 'para', text });
        lopande = [];
      };
      for (const node of foralder.childNodes) {
        if (node.nodeType === 3) { lopande.push(node); continue; }
        if (node.nodeType !== 1 || dold(node)) continue;
        const namn = node.localName;
        if (!TEXTBLOCK.has(namn) && !harBlock(node)) { lopande.push(node); continue; }
        avsluta();
        if (/page-break-before\s*:\s*always|break-before\s*:\s*page/i.test(stil(node)) && blocks.length) blocks.push({ type: 'sida' });
        ett(node, namn);
      }
      avsluta();
    };

    const ett = (node, namn) => {
      if (/^h[1-6]$/.test(namn)) {
        const text = blockText(node);
        if (text) blocks.push({ type: 'heading', level: Number(namn[1]), text });
      } else if (namn === 'p' || namn === 'dt' || namn === 'dd' || namn === 'pre') {
        const text = blockText(node);
        if (!text) return;
        /* En inledande rubrik står fet först i stycket och fortsätter på samma
           rad. Så ser en svensk förvaltningsberättelse ut. */
        const forst = node.firstElementChild;
        const runin = forst && klasser(forst).includes('rubrik-in') ? blockText(forst) : '';
        blocks.push(runin ? { type: 'para', runin, text: text.slice(runin.length).trim() } : { type: 'para', text });
      } else if (namn === 'table') {
        const tabell = tableBlock(node);
        if (tabell.head.length || tabell.rows.length) blocks.push(tabell);
      } else if (namn === 'ul' || namn === 'ol') {
        [...node.children].filter(barn => barn.localName === 'li').forEach((punkt, i) => {
          const text = blockText(punkt);
          if (text) blocks.push({ type: 'para', punkt: namn === 'ol' ? `${i + 1}.` : '•', text });
        });
      } else if (klasser(node).includes('titelsida')) {
        blocks.push({ type: 'title', rader: [...node.children].map(rad => ({ text: blockText(rad), klass: rad.getAttribute('class') || '' })).filter(rad => rad.text) });
      } else if (klasser(node).includes('underskrift')) {
        blocks.push({ type: 'signature', rader: [...node.children].filter(barn => barn.localName === 'p')
          .map(rad => ({ text: blockText(rad).replace(/\n/g, ' '), klass: rad.getAttribute('class') || '' })).filter(rad => rad.text) });
      } else {
        ga(node);
      }
    };

    const body = doc.getElementsByTagNameNS(NS_XHTML, 'body')[0] || doc.documentElement;
    ga(body);
    const titel = doc.getElementsByTagNameNS(NS_XHTML, 'title')[0];
    const faktum = (namn) => {
      const el = [...doc.getElementsByTagName('*')].find(e => /inlineXBRL$/.test(e.namespaceURI || '') && (e.getAttribute('name') || '').split(':').pop() === namn);
      return el ? blockText(el).replace(/\n/g, ' ') : '';
    };
    return { title: titel ? blockText(titel) : 'Årsredovisning', namn: faktum('ForetagetsNamn'), orgnr: faktum('Organisationsnummer'), blocks };
  }

  /** En tabell: rader med celler, och vad raden är. */
  function tableBlock(table) {
    const ar = (el) => el.localName === 'tr' && el.closest('table') === table;
    const rad = (tr, iHuvud) => {
      const klass = klasser(tr);
      return {
        summa: klass.includes('summa'),
        delsumma: klass.includes('delsumma'),
        grupp: klass.includes('grupp'),
        rubrik: false,
        celler: [...tr.children].filter(cell => /^t[dh]$/.test(cell.localName)).map((cell, i) => {
          const egna = klasser(cell);
          const text = blockText(cell);
          const not = egna.includes('not');
          const hoger = !not && (egna.includes('belopp') || /text-align\s*:\s*(right|end)/i.test(stil(cell)) || cell.getAttribute('align') === 'right'
            || (i > 0 && /^[-\u2212\u2013]?\s*[\d\s\u00a0\u202f.,]+\s*%?$/.test(text)));
          const indrag = /^\u00a0+/.exec(text);
          return {
            text: indrag ? text.slice(indrag[0].length) : text,
            right: hoger,
            center: not,
            bold: !iHuvud && (cell.localName === 'th' || klass.includes('versal') || egna.includes('versal')),
            span: Math.max(1, Number(cell.getAttribute('colspan')) || 1),
            indent: indrag ? Math.round(indrag[0].length / 3) : 0,
          };
        }),
      };
    };
    const alla = [...table.getElementsByTagName('tr')].filter(ar);
    const head = alla.filter(tr => tr.parentElement.localName === 'thead').map(tr => rad(tr, true));
    const rows = alla.filter(tr => tr.parentElement.localName !== 'thead').map(tr => rad(tr, false)).filter(r => r.celler.length);
    const columns = Math.max(1, ...head.concat(rows).map(r => r.celler.reduce((sum, cell) => sum + cell.span, 0)));
    /* En rad med bara en text i, över hela bredden, är en rubrik i tabellen. */
    for (const r of rows) r.rubrik = r.celler.filter(cell => cell.text).length === 1 && r.celler[0].bold && !!r.celler[0].text;
    return { type: 'table', head, rows, columns };
  }

  /**
   * Hur hårt varje block hör ihop med det som följer.
   *
   *   3  en rubrik med det den står över, ett stycke som slutar med kolon med
   *      det som det inleder, och ort och dag med den första underskriften
   *   2  den övriga texten i ett avsnitt som slutar med underskrifter
   *   1  underskrifterna med varandra
   *   0  inte alls
   *
   * Det starkaste går före när allt inte ryms på samma sida.
   *
   * @param {Object[]} blocks - från blocksFromIxbrl
   * @returns {number[]}
   */
  function samhorighet(blocks) {
    const slag = (i) => (blocks[i] ? blocks[i].type : 'sida');
    let underskrift = false;
    const led = [];
    for (let i = blocks.length - 1; i >= 0; i--) {
      const [detta, nasta] = [slag(i), slag(i + 1)];
      if (nasta === 'heading' || nasta === 'sida') underskrift = false;
      else if (nasta === 'signature') underskrift = true;
      led[i] = detta === 'sida' || nasta === 'sida' ? 0
        : detta === 'heading' ? 3
        : nasta === 'heading' ? 0
        : detta === 'para' && (nasta === 'signature' || /:$/.test(blocks[i].text)) ? 3
        : !underskrift ? 0 : detta === 'signature' ? 1 : 2;
    }
    return led;
  }

  /**
   * Hur breda kolumnerna ska vara.
   *
   * En beloppkolumn blir så bred som sitt bredaste belopp, och rubriken över den
   * får bryta raden mellan orden. Texten i den första kolumnen tar resten.
   *
   * @param {Object} tabell - från tableBlock
   * @param {number} bredd - hela tabellens, i punkter
   * @param {number} storsta - största graden
   * @returns {{grad: number, kolumner: number[]}}
   */
  function kolumnbredder(tabell, bredd, storsta) {
    const alla = tabell.head.concat(tabell.rows);
    const behov = (grad) => {
      const ut = new Array(tabell.columns).fill(0);
      alla.forEach((rad, r) => {
        let at = 0;
        for (const cell of rad.celler) {
          if (cell.span === 1 && at > 0) {
            const delar = r < tabell.head.length || !cell.right ? cell.text.split(/[ \n]+/) : cell.text.split('\n');
            for (const del of delar) ut[at] = Math.max(ut[at], textWidth(del, cell.bold ? 'bold' : 'roman', grad) + 9);
          }
          at += cell.span;
        }
      });
      return ut;
    };
    let grad = storsta;
    let ut = behov(grad);
    const summa = (lista) => lista.slice(1).reduce((sum, v) => sum + v, 0);
    while (summa(ut) > bredd - 92 && grad > 5.5) { grad -= 0.5; ut = behov(grad); }
    /* Få kolumner behöver inte stå tätt. */
    if (tabell.columns < 6) {
      const luft = ut.map((v, i) => (i && v > 24 ? Math.max(v, 74) : v));
      if (summa(luft) < bredd * 0.62) ut = luft;
    }
    ut[0] = Math.max(60, bredd - summa(ut));
    return { grad, kolumner: ut };
  }

  // ── Zip, utan komprimering ────────────────────────────────────────────────

  /*
    En docx är en zip. Posterna lagras okomprimerade, vilket zip-formatet
    tillåter och Word läser utan invändning: en årsredovisning är några
    kilobyte, och en deflate-implementation här skulle vara mer kod än hela
    resten av filen.
  */
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  /**
   * Bygg en zip av namngivna filer.
   *
   * @param {Array<{name: string, data: Uint8Array}>} entries
   * @returns {Uint8Array}
   */
  function zipStore(entries) {
    const chunks = [];
    const central = [];
    let offset = 0;

    const u16 = (value) => [value & 0xff, (value >>> 8) & 0xff];
    const u32 = (value) => [value & 0xff, (value >>> 8) & 0xff,
                            (value >>> 16) & 0xff, (value >>> 24) & 0xff];

    for (const entry of entries) {
      const name = winAnsi(entry.name);
      const crc = crc32(entry.data);
      const size = entry.data.length;
      /* Tidsstämpeln sätts till en fast tidpunkt så att samma innehåll ger
         samma byte. En fil som ändrar sig av sig själv går inte att jämföra. */
      const header = [...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0),
                      ...u16(0), ...u16(0x21), ...u32(crc), ...u32(size), ...u32(size),
                      ...u16(name.length), ...u16(0), ...name];
      chunks.push(Uint8Array.from(header), entry.data);
      central.push([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0),
                    ...u16(0), ...u16(0x21), ...u32(crc), ...u32(size), ...u32(size),
                    ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
                    ...u32(0), ...u32(offset), ...name]);
      offset += header.length + size;
    }

    const directory = central.flat();
    const end = [...u32(0x06054b50), ...u16(0), ...u16(0),
                 ...u16(entries.length), ...u16(entries.length),
                 ...u32(directory.length), ...u32(offset), ...u16(0)];
    chunks.push(Uint8Array.from(directory), Uint8Array.from(end));

    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const out = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
    return out;
  }

  const utf8 = (text) => new TextEncoder().encode(text);

  /* Så stor del av en sida får en tabell ta och ändå stå hel, med rum över för
     rubrikerna ovanför. */
  const ODELAD = 0.85;

  // ── Word ──────────────────────────────────────────────────────────────────

  /* Styrtecken får inte stå i XML, hur de än kommit in i texten. */
  const xml = (value) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* Ordningen på egenskaperna nedan är schemats. Word klagar på en annan. */
  const stycke = (inre, { stil: namn = '', ihop = false, linje = false, fore, efter, indrag = 0, hang = 0, just = '' } = {}) => {
    const avstand = (fore === undefined ? '' : ` w:before="${fore}"`) + (efter === undefined ? '' : ` w:after="${efter}"`);
    const egenskaper = (namn ? `<w:pStyle w:val="${namn}"/>` : '') + (ihop ? '<w:keepNext/>' : '')
      + (linje ? '<w:pBdr><w:top w:val="single" w:sz="6" w:space="2" w:color="000000"/></w:pBdr>' : '')
      + (avstand ? `<w:spacing${avstand}/>` : '')
      + (indrag || hang ? `<w:ind w:left="${indrag}"${hang ? ` w:hanging="${hang}"` : ''}/>` : '')
      + (linje ? '<w:ind w:right="5400"/>' : '')
      + (just ? `<w:jc w:val="${just}"/>` : '');
    return `<w:p>${egenskaper ? `<w:pPr>${egenskaper}</w:pPr>` : ''}${inre}</w:p>`;
  };

  /** Text med radbrytningar som Word förstår. */
  function runs(text, { bold, italic, size } = {}) {
    const props = (bold ? '<w:b/>' : '') + (italic ? '<w:i/>' : '') + (size ? `<w:sz w:val="${Math.round(size * 2)}"/>` : '');
    return String(text ?? '').split('\n').map((line, index) => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${index ? '<w:br/>' : ''}`
      + `<w:t xml:space="preserve">${xml(line)}</w:t></w:r>`).join('');
  }

  const TWIP = 20;
  const WORDBREDD = 11906 - 1418 - 1134;
  const WORDHOJD = (16838 - 1134 - 1134) / TWIP;

  function docxBody(blocks) {
    const led = samhorighet(blocks);
    return blocks.map((block, nr) => {
      const ihop = led[nr] > 0;
      if (block.type === 'title') {
        return block.rader.map(({ text, klass }) => {
          const stor = /titel/.test(klass) ? 22 : /\bnamn\b/.test(klass) ? 16 : 11;
          return stycke(runs(text, { size: stor, bold: stor > 11 }), { efter: /orgnr/.test(klass) ? 480 : 80, just: 'center' });
        }).join('') + '<w:p/>';
      }
      if (block.type === 'sida') return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      if (block.type === 'heading') return stycke(runs(block.text), { stil: `Heading${Math.min(4, Math.max(1, block.level - 1))}` });
      if (block.type === 'para') {
        return stycke((block.punkt ? runs(block.punkt + '\u00a0\u00a0') : '') + (block.runin ? runs(block.runin + ' ', { bold: true }) : '') + runs(block.text),
          block.punkt ? { ihop, indrag: 360, hang: 260 } : { ihop });
      }
      if (block.type === 'signature') {
        const namn = Math.max(0, block.rader.findIndex(rad => /namn/.test(rad.klass)));
        return block.rader.map((rad, i) => stycke(runs(rad.text, { italic: /roll/.test(rad.klass) }),
          { ihop: ihop || i < block.rader.length - 1, linje: i === namn, fore: i === namn ? 560 : i ? 0 : 360, efter: 0 })).join('') + stycke('', { ihop });
      }
      return docxTable(block);
    }).join('');
  }

  function docxTable(block) {
    const { grad, kolumner } = kolumnbredder(block, WORDBREDD / TWIP, 10);
    const bredd = kolumner.map(v => Math.round(v * TWIP));
    bredd[0] += WORDBREDD - bredd.reduce((sum, v) => sum + v, 0);
    const linje = (var_) => `<w:${var_} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`;

    /* Ungefär så hög blir tabellen i Word. */
    const hojd = block.head.concat(block.rows).reduce((sum, r) => sum + grad * 1.2 + 2 + (r.grupp || r.rubrik ? 5 : 0), 0);
    const rad = (r, i, lista, iHuvud) => {
      let at = 0;
      const nasta = lista[i + 1];
      /* En tabell som ryms på en sida delas inte. I en längre följer rubriken
         med sin första rad, och summan med det den summerar. */
      const ihop = iHuvud || (nasta && (hojd < WORDHOJD * ODELAD || r.rubrik || nasta.summa || nasta.delsumma));
      const celler = r.celler.map(cell => {
        const w = bredd.slice(at, at + cell.span).reduce((sum, v) => sum + v, 0);
        at += cell.span;
        const kant = iHuvud ? linje('bottom') : r.summa || (r.delsumma && cell.right) ? linje('top') : '';
        return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${cell.span > 1 ? `<w:gridSpan w:val="${cell.span}"/>` : ''}`
          + `${kant ? `<w:tcBorders>${kant}</w:tcBorders>` : ''}<w:vAlign w:val="bottom"/></w:tcPr>`
          + stycke(runs(cell.text, { bold: cell.bold, size: grad }), { ihop, fore: r.grupp || r.rubrik ? 120 : 20, efter: 20, indrag: cell.indent * 160,
                                                                       just: cell.right ? 'right' : cell.center ? 'center' : '' }) + '</w:tc>';
      });
      /* En rad med för få celler får en tom, annars är tabellen trasig. */
      if (at < block.columns) {
        const w = bredd.slice(at).reduce((sum, v) => sum + v, 0);
        celler.push(`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${block.columns - at > 1 ? `<w:gridSpan w:val="${block.columns - at}"/>` : ''}</w:tcPr><w:p/></w:tc>`);
      }
      return `<w:tr><w:trPr><w:cantSplit/>${iHuvud ? '<w:tblHeader/>' : ''}</w:trPr>${celler.join('')}</w:tr>`;
    };
    return `<w:tbl><w:tblPr><w:tblW w:w="${WORDBREDD}" w:type="dxa"/><w:tblLayout w:type="fixed"/>`
      + '<w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr>'
      + `<w:tblGrid>${bredd.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`
      + block.head.map((r, i) => rad(r, i, block.head, true)).join('') + block.rows.map((r, i) => rad(r, i, block.rows, false)).join('')
      + '</w:tbl><w:p/>';
  }

  const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const XMLRAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  const rubrikstil = (niva, grad, fore, efter) => `<w:style w:type="paragraph" w:styleId="Heading${niva}"><w:name w:val="heading ${niva}"/>`
    + '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
    + `<w:pPr><w:keepNext/><w:spacing w:before="${fore}" w:after="${efter}"/><w:outlineLvl w:val="${niva - 1}"/></w:pPr>`
    + `<w:rPr><w:b/><w:sz w:val="${grad * 2}"/></w:rPr></w:style>`;

  const DOCX_STYLES = `${XMLRAD}<w:styles ${W_NS}>`
    + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>'
    + '<w:sz w:val="22"/><w:lang w:val="sv-SE"/></w:rPr></w:rPrDefault></w:docDefaults>'
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="120"/></w:pPr></w:style>'
    + rubrikstil(1, 14, 320, 120) + rubrikstil(2, 12, 240, 80) + rubrikstil(3, 11, 180, 60) + rubrikstil(4, 11, 140, 60)
    + '</w:styles>';

  const falt = (kod) => `<w:r><w:rPr><w:sz w:val="17"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="17"/></w:rPr><w:instrText xml:space="preserve"> ${kod} </w:instrText></w:r>`
    + '<w:r><w:rPr><w:sz w:val="17"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="17"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="17"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>';

  const sidfot = (doc) => [doc.namn, doc.orgnr].filter(Boolean).join(', ') || doc.title;

  /**
   * Årsredovisningen som en .docx.
   *
   * @param {Object} doc - från blocksFromIxbrl
   * @returns {Blob}
   */
  function buildDocx(doc) {
    const document = `${XMLRAD}<w:document ${W_NS}><w:body>${docxBody(doc.blocks)}`
      + '<w:sectPr><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="11906" w:h="16838"/>'
      + '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="567" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr></w:body></w:document>';
    const footer = `${XMLRAD}<w:ftr ${W_NS}><w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="${WORDBREDD}"/></w:tabs></w:pPr>`
      + `${runs(sidfot(doc), { size: 8.5 })}<w:r><w:tab/></w:r>${falt('PAGE')}${runs(' (', { size: 8.5 })}${falt('NUMPAGES')}${runs(')', { size: 8.5 })}</w:p></w:ftr>`;
    const typ = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const relationer = (rader) => `${XMLRAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + rader.map(([id, slag, mal]) => `<Relationship Id="${id}" Type="${slag}" Target="${mal}"/>`).join('') + '</Relationships>';

    const zip = zipStore([
      { name: '[Content_Types].xml', data: utf8(`${XMLRAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
        + '<Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        + `<Override PartName="/word/document.xml" ContentType="${typ}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${typ}.styles+xml"/>`
        + `<Override PartName="/word/footer1.xml" ContentType="${typ}.footer+xml"/>`
        + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>') },
      { name: '_rels/.rels', data: utf8(relationer([['rId1', `${rel}/officeDocument`, 'word/document.xml'],
        ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml']])) },
      { name: 'docProps/core.xml', data: utf8(`${XMLRAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" `
        + `xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(doc.title)}</dc:title><dc:language>sv-SE</dc:language></cp:coreProperties>`) },
      { name: 'word/document.xml', data: utf8(document) },
      { name: 'word/styles.xml', data: utf8(DOCX_STYLES) },
      { name: 'word/footer1.xml', data: utf8(footer) },
      { name: 'word/_rels/document.xml.rels', data: utf8(relationer([['rId1', `${rel}/styles`, 'styles.xml'], ['rId2', `${rel}/footer`, 'footer1.xml']])) },
    ]);
    return new Blob([zip], { type: `${typ}.document` });
  }

  // ── PDF ───────────────────────────────────────────────────────────────────

  /*
    Sidan är A4 och typsnitten är tre av PDF:ens fjorton inbyggda, som inte
    behöver bäddas in. Därför går det att skriva en PDF här utan bibliotek och
    utan att ta med en fontfil: det räcker att veta hur breda tecknen är.
  */
  const PAGE = Object.freeze({ width: 595.28, height: 841.89, left: 60, right: 56, top: 60, bottom: 66 });
  const SIZE = Object.freeze({ h1: 17, h2: 14, h3: 11.5, h4: 10.5, body: 10.5, table: 9.5, fot: 8.5 });
  const LEADING = 1.35;
  const FONT_ID = Object.freeze({ roman: '/F1', bold: '/F2', italic: '/F3' });

  /** En PDF-sträng. Tre tecken betyder något för formatet självt, och skrivs med omvänt snedstreck. */
  function pdfString(text, kodning) {
    let out = '(';
    for (const byte of kodning.bytes(text)) {
      const character = String.fromCharCode(byte);
      out += (character === '(' || character === ')' || character === '\\') ? '\\' + character : character;
    }
    return out + ')';
  }

  /**
   * Bryt text till rader som ryms inom en bredd.
   *
   * Ett ord som ensamt är bredare än raden får stå över kanten hellre än att
   * brytas mitt i. Ett hårt mellanslag bryts aldrig.
   *
   * @param {string} text
   * @param {number} width
   * @param {string} font
   * @param {number} size
   * @returns {string[]}
   */
  function wrap(text, width, font, size) {
    const lines = [];
    for (const paragraph of String(text ?? '').split('\n')) {
      let line = '';
      for (const word of paragraph.split(/[ \t]+/)) {
        if (!word) continue;
        const candidate = line ? line + ' ' + word : word;
        if (line && textWidth(candidate, font, size) > width) { lines.push(line); line = word; }
        else line = candidate;
      }
      lines.push(line);
    }
    return lines;
  }

  /**
   * Årsredovisningen som en PDF.
   *
   * Varje block mäts innan det skrivs, så att det som hör ihop står på samma
   * sida när det ryms på en. En tabell delas bara när den är för lång för en
   * sida, och får då sitt huvud igen överst på nästa.
   *
   * @param {Object} doc - från blocksFromIxbrl
   * @returns {Blob}
   */
  function buildPdf(doc) {
    const kodning = nyKodning();
    const bredd = PAGE.width - PAGE.left - PAGE.right;
    const hel = PAGE.height - PAGE.top - PAGE.bottom;
    const pages = [{ ops: [] }];
    let page = pages[0];
    let y = PAGE.height - PAGE.top;

    const nySida = () => { page = { ops: [] }; pages.push(page); y = PAGE.height - PAGE.top; };
    const overst = () => y >= PAGE.height - PAGE.top - 0.01;
    /** Ryms det inte här börjar en ny sida. */
    const plats = (hojd) => { if (y - hojd < PAGE.bottom - 0.01 && !overst()) { nySida(); return true; } return false; };

    const skriv = (text, x, font, size, dy = 0) => {
      if (text) page.ops.push(`BT ${FONT_ID[font]} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${(y + dy).toFixed(2)} Tm ${pdfString(text, kodning)} Tj ET`);
    };
    const linje = (x1, x2, tjocklek, dy) => {
      const at = (y + dy).toFixed(2);
      page.ops.push(`${tjocklek} w ${x1.toFixed(2)} ${at} m ${x2.toFixed(2)} ${at} l S`);
    };

    // Varje block: { hojd, minst, skriv }. minst är vad det som står över behöver under sig.
    const MATT = {
      title(block) {
        const rader = block.rader.map(({ text, klass }) => {
          const size = /titel/.test(klass) ? 22 : /\bnamn\b/.test(klass) ? 15 : SIZE.body;
          return { text, size, font: size > SIZE.body ? 'bold' : 'roman', efter: /orgnr/.test(klass) ? 26 : 0 };
        });
        const hojd = 74 + rader.reduce((sum, r) => sum + r.size * LEADING + r.efter, 0);
        return { hojd, minst: hojd, skriv() {
          y -= 40;
          for (const r of rader) {
            y -= r.size * LEADING;
            skriv(r.text, PAGE.left + (bredd - textWidth(r.text, r.font, r.size)) / 2, r.font, r.size);
            y -= r.efter;
          }
          y -= 34;
        } };
      },

      para(block) {
        const size = SIZE.body;
        const indrag = block.punkt ? 14 : 0;
        const inledning = block.runin ? textWidth(block.runin + ' ', 'bold', size) : 0;
        let rader;
        if (inledning) {
          const forsta = wrap(block.text, bredd - inledning, 'roman', size)[0] || '';
          const resten = block.text.slice(forsta.length).trim();
          rader = [forsta, ...(resten ? wrap(resten, bredd, 'roman', size) : [])];
        } else rader = wrap(block.text, bredd - indrag, 'roman', size);
        const rad = size * LEADING;
        return { hojd: rader.length * rad + size * 0.45, minst: Math.min(2, rader.length) * rad, skriv() {
          rader.forEach((text, i) => {
            /* En ensam rad lämnas inte kvar, och ingen ensam rad flyttas. */
            if (i === 0) plats(Math.min(2, rader.length) * rad); else plats(i === rader.length - 2 ? 2 * rad : rad);
            y -= rad;
            if (!i && block.runin) skriv(block.runin, PAGE.left, 'bold', size);
            if (!i && block.punkt) skriv(block.punkt, PAGE.left, 'roman', size);
            skriv(text, PAGE.left + (i ? indrag : indrag + inledning), 'roman', size);
          });
          y -= size * 0.45;
        } };
      },

      heading(block) {
        const size = SIZE[`h${Math.min(4, Math.max(1, block.level))}`];
        const rader = wrap(block.text, bredd, 'bold', size);
        const fore = size * (block.level < 3 ? 1.2 : 0.9);
        const hojd = fore + rader.length * size * LEADING + size * 0.35;
        return { hojd, minst: hojd, skriv() {
          if (!overst()) y -= fore;
          for (const text of rader) { y -= size * LEADING; skriv(text, PAGE.left, 'bold', size); }
          y -= size * 0.35;
        } };
      },

      signature(block) {
        const rad = SIZE.body * LEADING;
        const namn = Math.max(0, block.rader.findIndex(r => /namn/.test(r.klass)));
        const hojd = 40 + block.rader.length * rad + 8;
        return { hojd, minst: hojd, skriv() {
          plats(hojd);
          if (!namn) y -= 36;
          block.rader.forEach((r, i) => {
            if (i === namn) { if (namn) y -= 30; linje(PAGE.left, PAGE.left + 200, 0.6, -3); y -= 3; }
            y -= rad;
            skriv(r.text, PAGE.left, /roll/.test(r.klass) ? 'italic' : 'roman', SIZE.body);
          });
          y -= 8;
        } };
      },

      table(block) {
        const { grad, kolumner } = kolumnbredder(block, bredd, SIZE.table);
        const x = kolumner.map((_, i) => PAGE.left + kolumner.slice(0, i).reduce((sum, v) => sum + v, 0));
        const rad = grad * LEADING;
        const matt = (r, iHuvud) => {
          let at = 0;
          const celler = r.celler.map(cell => {
            const fran = at;
            at += cell.span;
            const w = kolumner.slice(fran, at).reduce((sum, v) => sum + v, 0);
            const font = cell.bold ? 'bold' : 'roman';
            const indrag = cell.indent * 9;
            return { ...cell, x: x[fran], w, font, indrag, rader: wrap(cell.text, w - indrag - 6, font, grad) };
          });
          const fore = iHuvud ? 0 : r.rubrik ? grad * 0.6 : r.grupp ? grad * 0.75 : r.summa || r.delsumma ? grad * 0.25 : 0;
          return { ...r, iHuvud, celler, fore, hojd: Math.max(1, ...celler.map(c => c.rader.length)) * rad + fore + (iHuvud ? 3 : 0.6) };
        };
        const huvud = block.head.map(r => matt(r, true));
        const rader = block.rows.map(r => matt(r, false));
        const summa = (lista) => lista.reduce((sum, r) => sum + r.hojd, 0);
        /* Rader som hör ihop: en rubrik och raden under, en summa och raden
           över. */
        const klump = (i) => {
          let n = i + 1;
          while (n < rader.length && (rader[n - 1].rubrik || ((rader[n].summa || rader[n].delsumma) && n - i < 3))) n++;
          return summa(rader.slice(i, n));
        };
        const hojd = 4 + summa(huvud) + summa(rader) + 10;
        const ihop = hojd < hel * ODELAD;

        const rita = (r) => {
          y -= r.fore;
          const hogst = Math.max(1, ...r.celler.map(c => c.rader.length));
          for (const c of r.celler) {
            if (r.summa || (r.delsumma && c.right)) linje(c.x + (c.right ? 3 : 0), c.x + c.w, 0.5, -0.6);
            c.rader.forEach((text, i) => {
              const bred = textWidth(text, c.font, grad);
              const at = c.right ? c.x + c.w - 3 - bred : c.center ? c.x + (c.w - bred) / 2 : c.x + c.indrag;
              /* Cellerna står på samma nederkant, som i handlingen. */
              skriv(text, at, c.font, grad, -rad * (hogst - c.rader.length + i + 1));
            });
          }
          y -= hogst * rad + (r.iHuvud ? 3 : 0.6);
          if (r.iHuvud) linje(PAGE.left, PAGE.left + bredd, 0.7, -0.4);
        };
        return { hojd, minst: ihop ? hojd : 4 + summa(huvud) + (rader.length ? klump(0) : 0), skriv() {
          plats(ihop ? hojd : 4 + summa(huvud) + (rader.length ? klump(0) : 0));
          y -= 4;
          huvud.forEach(rita);
          rader.forEach((r, i) => {
            /* Bara den som börjar en klump får börja en sida. */
            const mitt = i && (rader[i - 1].rubrik || r.summa || r.delsumma);
            if (plats(mitt ? r.hojd : klump(i))) huvud.forEach(rita);
            rita(r);
          });
          y -= 10;
        } };
      },

      sida: () => ({ hojd: 0, minst: 0, skriv() { if (!overst()) nySida(); } }),
    };

    const mattade = doc.blocks.map(block => MATT[block.type](block));
    const led = samhorighet(doc.blocks);
    /* Så högt är blocket med allt som hör ihop med det, minst så hårt. */
    const kedja = (i, hart) => {
      let hojd = 0;
      while (led[i] >= hart) hojd += mattade[i++].hojd;
      return hojd + mattade[i].minst;
    };
    mattade.forEach((matt, i) => {
      if (led[i]) plats([1, 2, 3].map(hart => kedja(i, hart)).find(hojd => hojd <= hel) || matt.minst);
      matt.skriv();
    });

    /* Sidfoten skrivs sist, när antalet sidor är känt. */
    pages.forEach((sida, i) => {
      if (!i) return;
      page = sida;
      y = PAGE.bottom - 30;
      const nummer = `${i + 1} (${pages.length})`;
      skriv(sidfot(doc), PAGE.left, 'roman', SIZE.fot);
      skriv(nummer, PAGE.left + bredd - textWidth(nummer, 'roman', SIZE.fot), 'roman', SIZE.fot);
    });

    const blob = new Blob([assemblePdf(pages, doc.title, kodning)], { type: 'application/pdf' });
    blob.saknas = [...kodning.saknas];
    return blob;
  }

  /**
   * Sätt ihop objekten till en fil, med korsreferenstabellen som pekar rätt.
   *
   * Byggs som en sträng där varje tecken är en byte, så att teckenindex och
   * byteoffset är samma tal. Ett UTF-8-steg på slutet skulle flytta varje offset
   * efter första tecknet över 127 och göra tabellen fel.
   *
   * @param {Object[]} pages
   * @param {string} title
   * @param {Object} kodning - från nyKodning()
   * @returns {Uint8Array}
   */
  function assemblePdf(pages, title, kodning) {
    const objects = [];
    const add = (body) => { objects.push(body); return objects.length; };

    const catalog = add('');            // 1, fylls i när sidträdet är känt
    const pageTree = add('');           // 2
    const extra = [...kodning.extra].map(([tecken, kod]) => `${kod} /${GLYF.get(tecken)}`).join(' ');
    const encoding = extra ? add(`<< /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [ ${extra} ] >>`) : 0;
    const fonts = ['Times-Roman', 'Times-Bold', 'Times-Italic'].map(name =>
      add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding ${encoding ? `${encoding} 0 R` : '/WinAnsiEncoding'} >>`));

    const pageIds = [];
    for (const item of pages) {
      const stream = item.ops.join('\n');
      const contents = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      pageIds.push(add(`<< /Type /Page /Parent ${pageTree} 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] `
        + `/Resources << /Font << /F1 ${fonts[0]} 0 R /F2 ${fonts[1]} 0 R /F3 ${fonts[2]} 0 R >> >> /Contents ${contents} 0 R >>`));
    }

    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pageTree} 0 R /Lang (sv-SE) /ViewerPreferences << /DisplayDocTitle true >> >>`;
    objects[pageTree - 1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map(id => id + ' 0 R').join(' ')}] >>`;
    /* Titeln är en egen sorts text, i UTF-16, och klarar alla tecken. */
    const utf16 = '\xfe\xff' + [...String(title)].flatMap(tecken => tecken.split('')).map(t =>
      String.fromCharCode(t.charCodeAt(0) >> 8, t.charCodeAt(0) & 0xff)).join('');
    const info = add(`<< /Title (${utf16.replace(/[\\()]/g, '\\$&').replace(/\r/g, '\\r')}) /Producer (kvot ab) >>`);

    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets = [];
    objects.forEach((body, index) => {
      offsets.push(out.length);
      out += `${index + 1} 0 obj\n${body}\nendobj\n`;
    });

    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) out += String(offset).padStart(10, '0') + ' 00000 n \n';
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\n`
      + `startxref\n${xref}\n%%EOF\n`;

    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }

  // ── Att lämna ifrån sig filen ─────────────────────────────────────────────

  /** Spara en blob under ett namn. */
  function saveAs(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    /* Att återkalla direkt kapplöper med nedladdningen i vissa webbläsare. */
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  /**
   * Lämna en iXBRL-handling som Word eller PDF.
   *
   * @param {string} xhtml
   * @param {'docx'|'pdf'} kind
   * @param {string} basename - med eller utan filändelse
   * @returns {boolean} om det gick
   */
  function exportDocument(xhtml, kind, basename) {
    let doc;
    try {
      doc = blocksFromIxbrl(xhtml);
    } catch (error) {
      reportFailure('arsred-export.parse', error, {
        userMessage: 'Handlingen gick inte att läsa som XHTML, så den kan inte exporteras.',
      });
      return false;
    }
    if (!doc.blocks.length) {
      showFailureBanner('Handlingen innehåller ingen text att exportera.', 'error');
      return false;
    }
    const name = (basename || 'arsredovisning').replace(/\.[^.]+$/, '');
    const blob = kind === 'pdf' ? buildPdf(doc) : buildDocx(doc);
    saveAs(blob, `${name}.${kind}`);
    if (blob.saknas && blob.saknas.length) {
      showFailureBanner(`PDF-filen har frågetecken där det skulle stå ${blob.saknas.slice(0, 8).join(' ')}. Tecknen finns inte i dess typsnitt. Word-filen har dem.`, 'info');
    }
    return true;
  }

  return { winAnsi, textWidth, wrap, blocksFromIxbrl, kolumnbredder, zipStore, crc32, buildDocx, buildPdf, saveAs, exportDocument, WIDTHS };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_ARSRED_EXPORT;
