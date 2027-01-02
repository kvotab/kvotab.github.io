/* ==========================================================================
   arsred-bygg.js — bygg en K2-årsredovisning i iXBRL ur bokföringen

   Tar en SIE-fil (eller en Spiris-export som CSV), kopplar BAS-kontona till
   K2-taxonomins element, räknar fram uppställningen och skriver ut en
   iXBRL-handling som steg B1 på samma sida kan läsa in och kontrollera.

   Tre saker gör att detta går att göra utan att gissa:

     - Uppställningen är hämtad, inte påhittad. arsred-taxonomi.js är
       genererad ur de officiella länkbaserna, så radernas ordning, deras
       svenska etiketter och vilka rader som summerar vilka kommer från
       taxonomin själv.

     - Tecknen följer elementens balansriktning. Ett SIE-saldo är
       debetpositivt; taxonomins värde är positivt i elementets egen riktning.
       Ett kreditelement får därför saldot negerat, och ingenting behöver
       specialfall per konto.

     - Kontokopplingen är synlig. Den kommer ur taxonomins egen tabell från
       BAS-konto till post, och där tabellen har luckor ur BAS egen koppling
       till INK2 eller sidans eget förslag; varje konto säger vilket.
       Det går att ändra per konto, och konton utan koppling räknas inte tyst
       bort — de listas.

   Det som inte kan komma ur bokföringen — verksamhetsbeskrivning, väsentliga
   händelser, resultatdisposition, underskrifter — skrivs i formuläret. Det är
   uppgifter, inte beräkningar.
   ========================================================================== */

const KVOT_ARSRED_BYGG = (() => {
  'use strict';

  const T = KVOT_ARSRED_TAXONOMI;

  /* SIE 4 föreskriver teckenuppsättningen PC8, alltså IBM CP437, som varken
     TextDecoder eller någon annan webbläsar-API känner till. Tabellen är de
     128 höga byten; de låga är ASCII. Filer som ändå är UTF-8 upptäcks först,
     så båda fungerar. */
  const CP437_HIGH =
    'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';

  /** Elementets balansriktning, ur taxonomin. */
  const BALANCE = (() => {
    const map = new Map();
    for (const section of [T.CD, T.DR, T.IS, T.BS, T.NOTER, T.SIGN]) {
      for (const row of section) if (row.b) map.set(row.n, row.b);
    }
    return map;
  })();

  /** Svensk etikett för ett element, ur taxonomin. Räkningarna går före: i
      förvaltningsberättelsen heter Aktiekapital ”Belopp vid årets ingång”. */
  const LABEL = (() => {
    const map = new Map();
    for (const section of [T.IS, T.BS, T.CD, T.DR, T.NOTER, T.SIGN]) {
      for (const row of section) if (!map.has(row.n)) map.set(row.n, row.l);
    }
    return map;
  })();

  function labelOf(name) { return LABEL.get(name) || name; }

  // ── Läsa in bokföringen ───────────────────────────────────────────────────

  /* Byten för å, ä, ö, Å, Ä, Ö och é i PC8 och i Windows-1252. SIE föreskriver
     PC8, men en del program skriver Windows ändå, och samma byte är olika
     tecken i de två: 0xE5 är å i den ena och σ i den andra. */
  const SVENSKA_PC8 = new Set([0x86, 0x84, 0x94, 0x8F, 0x8E, 0x99, 0x82]);
  const SVENSKA_WINDOWS = new Set([0xE5, 0xE4, 0xF6, 0xC5, 0xC4, 0xD6, 0xE9]);

  /**
   * Avkoda en SIE-fil.
   *
   * UTF-8 känns igen på sig själv. Annars avgör de svenska bokstäverna: filen
   * läses med den tabell som ger flest av dem, och PC8 vid lika.
   *
   * @param {Uint8Array} bytes
   * @returns {{text: string, encoding: string}}
   */
  function decodeSie(bytes) {
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'UTF-8' };
    } catch (error) {
      ignoreFailure('arsred-bygg.decode', error);
    }
    let pc8 = 0;
    let windows = 0;
    for (const byte of bytes) {
      if (SVENSKA_PC8.has(byte)) pc8++;
      else if (SVENSKA_WINDOWS.has(byte)) windows++;
    }
    if (windows > pc8) {
      return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'Windows-1252' };
    }
    const delar = [];
    for (let i = 0; i < bytes.length; i += 8192) {
      let del = '';
      for (const byte of bytes.subarray(i, i + 8192)) {
        del += byte < 128 ? String.fromCharCode(byte) : CP437_HIGH[byte - 128];
      }
      delar.push(del);
    }
    return { text: delar.join(''), encoding: 'CP437 (PC8)' };
  }

  /**
   * Dela en SIE-rad i fält, med citerade fält hållna samman.
   *
   * SIE citerar fält som innehåller mellanslag. Ett citattecken inne i ett
   * sådant fält skrivs \" — ett bakstreck framför något annat är bara ett
   * bakstreck. Ett tomt citerat fält är ett fält: hoppades det över flyttades
   * alla efter det ett steg. En objektlista, {…}, är ett enda fält.
   *
   * @param {string} line
   * @returns {string[]}
   */
  function sieFields(line) {
    const fields = [];
    let i = 0;
    while (i < line.length) {
      if (/\s/.test(line[i])) { i++; continue; }
      let field = '';
      if (line[i] === '{') {
        let quoted = false;
        while (i < line.length) {
          if (line[i] === '"') quoted = !quoted;
          field += line[i];
          if (line[i++] === '}' && !quoted) break;
        }
        fields.push(field);
        continue;
      }
      let quoted = false;
      while (i < line.length) {
        const character = line[i];
        if (character === '\\' && line[i + 1] === '"') { field += '"'; i += 2; continue; }
        if (character === '"') { quoted = !quoted; i++; continue; }
        if (!quoted && (/\s/.test(character) || character === '{')) break;
        field += character;
        i++;
      }
      fields.push(field);
    }
    return fields;
  }

  /** Ett datum på SIE:s form ÅÅÅÅMMDD blir ÅÅÅÅ-MM-DD. */
  function sieDate(value) {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length === 8
      ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`
      : '';
  }

  /**
   * Ett belopp i en SIE-fil. Formatet har decimalpunkt, men några program
   * skriver komma.
   *
   * @param {string} value
   * @returns {number} NaN för det som inte är ett tal
   */
  function sieBelopp(value) {
    const amount = Number(value || NaN);
    return Number.isNaN(amount) ? tal(value) ?? NaN : amount;
  }

  /** En tom bokföringsmodell. */
  function tomBok(kalla) {
    return {
      kalla,
      program: '',
      orgnr: '',
      foretagsnamn: '',
      rakenskapsar: null,      // { from, tom } för år 0
      foregaende: null,        // { from, tom } för år -1
      kontonamn: new Map(),    // kontonummer -> namn
      ib: new Map(),           // kontonummer -> ingående balans, år 0
      ub: new Map(),           // utgående balans, år 0
      ubFg: new Map(),         // utgående balans, år -1
      res: new Map(),          // resultatsaldo, år 0
      resFg: new Map(),        // resultatsaldo, år -1
      aldre: [],               // åren före det: { from, tom, ub, res }, nyast först
      verifikationer: [],      // de som rör anläggningstillgångar, år 0
      varningar: [],
    };
  }

  /* Konton vars rörelser under året behövs: noten om en anläggningstillgång
     ska skilja inköp från försäljning, och det syns inte i saldona. */
  const arAnlaggning = (konto) => /^1[0-3]\d\d/.test(konto);

  /**
   * Läs en SIE-fil till bokföringsmodellen.
   *
   * Identitet, räkenskapsår, kontonamn och saldon, för så många år som filen
   * bär. Av verifikationerna behålls bara de som rör anläggningstillgångar;
   * resten av årsredovisningen bygger på saldon, och att hålla tusentals
   * transaktioner skulle bara kosta minne.
   *
   * @param {string} text
   * @returns {Object} bokföringsmodellen
   */
  function parseSie(text) {
    const book = tomBok('SIE');
    const ar = new Map();      // årsnummer, 0, -1, -2 … -> { from, tom, ub, res }
    const aret = (index) => {
      if (!/^(0|-\d)$/.test(index || '')) return null;
      if (!ar.has(index)) ar.set(index, { from: '', tom: '', ub: new Map(), res: new Map() });
      return ar.get(index);
    };
    let ver = null;
    let foretagstyp = '';
    let valuta = '';
    let omfattning = '';
    const olasta = [];         // rader vars belopp inte är ett tal

    for (const rawLine of text.split(/\r?\n|\r/)) {
      const line = rawLine.trim();
      if (line === '}') {
        if (ver) {
          ver.rader = ver.rader.filter(([konto]) => arAnlaggning(konto));
          if (ver.rader.length) book.verifikationer.push(ver);
        }
        ver = null;
        continue;
      }
      if (line[0] !== '#') continue;
      const tag = /^#\S*/.exec(line)[0].toUpperCase();
      /* En fil med verifikationer är till största delen rader som inte rör en
         anläggningstillgång. De delas inte upp i fält förrän de behövs. */
      if (tag === '#TRANS' && !ver) continue;
      const fields = sieFields(line);

      switch (tag) {
        case '#PROGRAM':
          book.program = fields.slice(1).filter(Boolean).join(' ');
          break;
        case '#ORGNR':
          book.orgnr = fields[1] || '';
          break;
        case '#FNAMN':
          book.foretagsnamn = fields[1] || '';
          break;
        case '#FTYP':
          foretagstyp = (fields[1] || '').toUpperCase();
          break;
        case '#VALUTA':
          valuta = (fields[1] || '').toUpperCase();
          break;
        case '#OMFATTN':
          omfattning = sieDate(fields[1]);
          break;
        case '#RAR': {
          const year = aret(fields[1]);
          if (year) { year.from = sieDate(fields[2]); year.tom = sieDate(fields[3]); }
          break;
        }
        case '#KONTO':
          if (fields[1]) book.kontonamn.set(fields[1], fields[2] || fields[1]);
          break;
        case '#UB': case '#IB': case '#RES': {
          const year = aret(fields[1]);
          const konto = fields[2];
          const amount = sieBelopp(fields[3]);
          if (!year || !konto) break;
          if (!Number.isFinite(amount)) { olasta.push(line); break; }
          if (tag === '#RES') year.res.set(konto, amount);
          else if (tag === '#UB') year.ub.set(konto, amount);
          else if (fields[1] === '0') book.ib.set(konto, amount);
          break;
        }
        case '#VER':
          ver = { nr: [fields[1], fields[2]].filter(Boolean).join(' '), datum: sieDate(fields[3]),
                  text: fields[4] || '', rader: [] };
          break;
        /* #RTRANS följs alltid av samma rad som #TRANS, och #BTRANS är struken.
           Bara #TRANS räknas. */
        case '#TRANS': {
          const amount = sieBelopp(/^\{/.test(fields[2] || '') ? fields[3] : fields[2]);
          if (Number.isFinite(amount)) { if (fields[1]) ver.rader.push([fields[1], amount]); }
          else if (arAnlaggning(fields[1])) olasta.push(line);
          break;
        }
        default:
          break;
      }
    }

    const ta = (index) => ar.get(index) || { from: '', tom: '', ub: new Map(), res: new Map() };
    const period = (year) => (year.from && year.tom ? { from: year.from, tom: year.tom } : null);
    book.rakenskapsar = period(ta('0'));
    book.foregaende = period(ta('-1'));
    book.ub = ta('0').ub;
    book.res = ta('0').res;
    book.ubFg = ta('-1').ub;
    book.resFg = ta('-1').res;
    /* #IB 0 är föregående års utgående balans. Den används bara för konton som
       saknar #UB -1, vilket alla gör när filen bara omfattar ett år. */
    for (const [konto, amount] of book.ib) {
      if (!book.ubFg.has(konto)) book.ubFg.set(konto, amount);
    }
    if (!book.ib.size) book.ib = new Map(book.ubFg);
    for (let index = 2; index <= 9; index++) {
      const year = ar.get('-' + index);
      if (year && period(year) && (year.ub.size || year.res.size)) book.aldre.push(year);
    }
    if (book.rakenskapsar) {
      book.verifikationer = book.verifikationer.filter(v => !v.datum
        || (v.datum >= book.rakenskapsar.from && v.datum <= book.rakenskapsar.tom));
    }

    if (!book.rakenskapsar) book.varningar.push('Filen saknar #RAR 0 — räkenskapsåret är okänt.');
    if (!book.orgnr) book.varningar.push('Filen saknar #ORGNR.');
    if (!book.ub.size) book.varningar.push('Filen saknar utgående balanser (#UB).');
    if (!book.res.size) book.varningar.push('Filen saknar resultatsaldon (#RES).');
    if (foretagstyp && foretagstyp !== 'AB') {
      book.varningar.push(`Filen säger att företaget är av typen ${foretagstyp}. Sidan skriver `
        + 'årsredovisningar för aktiebolag (AB).');
    }
    if (valuta && valuta !== 'SEK') {
      book.varningar.push(`Bokföringen är förd i ${valuta}. Sidan räknar med svenska kronor.`);
    }
    if (omfattning && book.rakenskapsar && omfattning < book.rakenskapsar.tom) {
      book.varningar.push(`Filen omfattar bokföringen till och med ${omfattning}, men `
        + `räkenskapsåret slutar ${book.rakenskapsar.tom}. Exportera den igen när hela året är bokfört.`);
    }
    if (olasta.length) {
      book.varningar.push(`${olasta.length === 1 ? 'En rad har ett belopp' : `${olasta.length} rader har belopp`} som inte går att `
        + `läsa, och är inte med: ${olasta.slice(0, 3).map(line => line.slice(0, 80)).join(' och ')}${olasta.length > 3 ? ' med flera' : ''}.`);
    }
    return book;
  }

  /** Ett bolags namn så att det går att jämföra: utan AB, skiljetecken och versaler. */
  const bolagsnamn = (namn) => String(namn || '').normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter(ord => ord && !/^(ab|aktiebolag|aktiebolaget|publ)$/.test(ord)).join(' ');

  /**
   * Gäller två böcker samma bolag?
   *
   * Organisationsnumret avgör när båda har ett. En SIE-fil behöver inte ha
   * något, och då avgör namnen.
   *
   * @param {Object} a - { orgnr, foretagsnamn }
   * @param {Object} b
   * @returns {boolean|undefined} undefined när det inte går att säga
   */
  function sammaBolag(a, b) {
    const siffror = (book) => String(book.orgnr || '').replace(/\D/g, '').slice(-10);
    for (const det of [siffror, (book) => bolagsnamn(book.foretagsnamn)]) {
      if (det(a) && det(b)) return det(a) === det(b);
    }
    return undefined;
  }

  /** Årets data som ett år bland andra. */
  function arUr(book, vilket) {
    if (vilket === 0) return book.rakenskapsar && { ...book.rakenskapsar, ub: book.ub, res: book.res };
    return book.foregaende && { ...book.foregaende, ub: book.ubFg, res: book.resFg };
  }

  /**
   * Lägg ihop böckerna för två år i samma företag.
   *
   * Flerårsöversikten vill ha fyra år och en SIE-fil bär oftast två, så filen
   * från två år tillbaka fyller resten. Den nyare boken är den årsredovisningen
   * gäller; den äldre fyller bara i år som den nyare saknar.
   *
   * Har den nyare ett års saldon är de hela året. Ett konto som bara den äldre
   * har är flyttat eller bokat om sedan dess, och hör inte dit: då räknades det
   * två gånger.
   *
   * Ingen av de två böckerna ändras.
   *
   * @param {Object} a
   * @param {Object} b
   * @returns {{book: Object, text: string}} boken, och vad som hände i ord
   */
  function laggSamman(a, b) {
    const slut = (book) => (book.rakenskapsar ? book.rakenskapsar.tom : '');
    if (sammaBolag(a, b) === false) return { book: b, text: '', annat: true };
    if (!slut(a) || !slut(b)) return { book: b, text: '', annat: false };
    /* Samma år en gång till är en ny export av samma bok: den senaste gäller,
       och åren den inte bär finns kvar från den förra. */
    const [nyare, gammal] = slut(a) > slut(b) ? [a, b] : [b, a];
    const ny = { ...nyare, aldre: [...nyare.aldre], kontonamn: new Map(nyare.kontonamn) };
    const kandidater = [arUr(gammal, 0), arUr(gammal, -1), ...gammal.aldre]
      .filter(year => year && (year.ub.size || year.res.size) && year.tom < slut(ny));
    const nya = [];
    for (const year of kandidater) {
      const fg = ny.foregaende;
      if (!fg || year.tom === fg.tom) {
        if (!fg) ny.foregaende = { from: year.from, tom: year.tom };
        const fattas = [['resFg', 'res'], ['ubFg', 'ub']].filter(([har, far]) => !ny[har].size && year[far].size);
        for (const [har, far] of fattas) ny[har] = new Map(year[far]);
        if (fattas.length) nya.push(year);
      } else if (year.tom < fg.tom && !ny.aldre.some(x => x.tom === year.tom)) {
        ny.aldre.push(year);
        nya.push(year);
      }
    }
    ny.aldre.sort((x, y) => (x.tom < y.tom ? 1 : -1));
    /* Året börjar med det som det förra slutade på. */
    if (!ny.ib.size) ny.ib = new Map(ny.ubFg);
    for (const [konto, namn] of gammal.kontonamn) if (!ny.kontonamn.has(konto)) ny.kontonamn.set(konto, namn);
    if (slut(a) === slut(b)) return { book: ny, annat: false, text: '' };
    return { book: ny, annat: false, text: nya.length
      ? `Räkenskapsår som slutar ${nya.map(year => year.tom).join(' och ')} hämtades ur den äldre filen.`
      : 'Den äldre filen hade inget år som inte redan fanns.' };
  }

  /**
   * Läs en Spiris-export som CSV till samma modell.
   *
   * Exporten är en utskrift snarare än ett utbytesformat: rubrikrader,
   * tomrader och summarader blandas med kontoraderna, och bara kontoraderna
   * har formen "NNNN Namn;belopp;belopp;belopp;belopp". Huvudet bär
   * företagsnamn, organisationsnummer och de två perioderna.
   *
   * Balansräkningen och resultaträkningen exporteras var för sig, så två
   * filer läses in i tur och ordning och slås ihop. Den halva som läses byts
   * hel: ett konto som inte längre står i den finns inte kvar. Den andra
   * halvan är som den var.
   *
   * @param {string} text
   * @param {Object} [into] - boken med den andra halvan, som inte ändras
   * @returns {Object}
   */
  function parseSpirisCsv(text, into) {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/);
    const resultat = /resultatr/i.test(lines[0] || '');
    const tom = tomBok('Spiris CSV');
    const book = into ? { ...into, kontonamn: new Map(into.kontonamn), varningar: [...into.varningar],
      ...Object.fromEntries((resultat ? ['res', 'resFg'] : ['ub', 'ubFg', 'ib']).map(namn => [namn, tom[namn]])) } : tom;
    if (into && into.kalla === 'SIE') book.kalla = 'SIE + Spiris CSV';

    for (const line of lines) {
      const period = /Avser perioden\s+(\d{4}-\d{2}-\d{2})\s*-\s*(\d{4}-\d{2}-\d{2})/.exec(line);
      if (period && !book.rakenskapsar) book.rakenskapsar = { from: period[1], tom: period[2] };
      const forra = /Period fg år:?\s*(\d{4}-\d{2}-\d{2})\s*-\s*(\d{4}-\d{2}-\d{2})/.exec(line);
      if (forra && !book.foregaende) book.foregaende = { from: forra[1], tom: forra[2] };
      if (!book.orgnr && /^\d{6}-\d{4}\s*$/.test(line)) book.orgnr = line.trim();
      if (!book.foretagsnamn && /^[A-ZÅÄÖ][^;]{2,60}$/.test(line.trim())
          && !/^(TILLGÅNGAR|EGET KAPITAL|SUMMA|BERÄKNAT)/i.test(line.trim())
          && !/r[aä]kning/i.test(line)) {
        book.foretagsnamn = line.trim();
      }

      const cells = line.split(';');
      const konto = /^\s*(\d{4})\s+(.+?)\s*$/.exec(cells[0] || '');
      if (!konto || cells.length < 4) continue;

      const number = (value) => {
        const cleaned = String(value || '').replace(/\s| /g, '').replace(',', '.');
        const parsed = Number(cleaned);
        return Number.isFinite(parsed) ? parsed : null;
      };

      /* Balansräkningen har kolumnerna början, förändring, slut, fg år;
         resultaträkningen perioden, fg år, ackumulerat, ack fg år. */
      const nu = number(resultat ? cells[1] : cells[3]);
      const fg = number(resultat ? cells[2] : cells[4]);
      if (nu === null) continue;

      book.kontonamn.set(konto[1], konto[2]);
      /* Spiris skriver ut resultaträkningen med intäkter positiva och
         kostnader negativa, alltså tvärtemot SIE:s debetpositiva saldon.
         Modellen håller genomgående SIE:s konvention. */
      if (resultat) {
        book.res.set(konto[1], -nu);
        if (fg !== null) book.resFg.set(konto[1], -fg);
      } else {
        book.ub.set(konto[1], nu);
        if (fg !== null) book.ubFg.set(konto[1], fg);
        const ib = number(cells[1]);
        if (ib !== null) book.ib.set(konto[1], ib);
      }
    }

    if (!book.ub.size && !book.res.size) {
      book.varningar.push('Inga kontorader hittades i filen. Är det en Spiris-export av '
        + 'balans- eller resultaträkning?');
    }
    return book;
  }

  // ── Kontokoppling ─────────────────────────────────────────────────────────

  /* Posterna ett konto kan kopplas till. En summa eller en rubrik är ingen
     post: summan räknas fram ur sina delar. */
  const POSTER = new Set([...T.IS, ...T.BS]
    .filter(row => !row.a && !T.CALC[row.n]).map(row => row.n));

  /**
   * Posten ett BAS-konto föreslås höra till, och var förslaget kommer ifrån.
   *
   * @param {string|number} konto
   * @param {string} [from] - räkenskapsårets första dag; ett år som började
   *   före BAS 2026 följer den äldre kontoplanen där de två skiljer sig
   * @returns {string[]} [element, källa], med källan ur taxonomifilen:
   *   b, s eller e. Tomma strängar när kontonumret inte avgör saken.
   */
  function forslag(konto, from) {
    /* Ett underkonto, 19301, hör dit sitt huvudkonto hör. */
    const siffror = /^\d{4,}$/.exec(String(konto).trim());
    if (!siffror) return ['', ''];
    const number = Number(siffror[0].slice(0, 4));
    const listor = from && from < T.BAS_FRAN ? [T.BAS_TIDIGARE, T.BAS] : [T.BAS];
    for (const lista of listor) {
      for (const [fran, till, element, kalla] of lista) {
        if (number >= fran && number <= till) return [element, kalla];
      }
    }
    return ['', ''];
  }

  /**
   * Taxonomielementet ett BAS-konto föreslås höra till.
   *
   * @param {string|number} konto
   * @param {string} [from]
   * @returns {string} elementnamn, eller '' för konton som lämnas utanför
   */
  function defaultElement(konto, from) { return forslag(konto, from)[0]; }

  /* 8990-8999 bär bokföringsprogrammets egen resultatrad. Den lämnas utanför,
     men inte för att någon glömt den. */
  const arResultatrad = (konto) => /^899\d/.test(konto);

  /**
   * Balanskonto eller resultatkonto.
   *
   * Första siffran avgör i BAS. Ett konto som bara har saldo av det andra
   * slaget följer saldot, så att inget belopp försvinner.
   */
  function kontotyp(book, konto) {
    const iRes = book.res.has(konto) || book.resFg.has(konto);
    const iUb = book.ub.has(konto) || book.ubFg.has(konto);
    if (/^[12]/.test(konto) && iUb) return 'balans';
    if (/^[3-8]/.test(konto) && iRes) return 'resultat';
    return iRes ? 'resultat' : 'balans';
  }

  /**
   * Alla konton med saldo, med sitt föreslagna element.
   *
   * @param {Object} book
   * @returns {Object[]} { konto, namn, ib, ub, ubFg, res, resFg, element, kalla, typ }
   */
  function accounts(book) {
    const numbers = new Set([...book.ub.keys(), ...book.ubFg.keys(),
                             ...book.res.keys(), ...book.resFg.keys()]);
    const from = book.rakenskapsar ? book.rakenskapsar.from : '';
    const ib = book.ib || book.ubFg;
    return [...numbers].sort((a, b) => Number(a) - Number(b)).map(konto => {
      const [element, kalla] = forslag(konto, from);
      return {
        konto,
        namn: book.kontonamn.get(konto) || '',
        ib: ib.get(konto) ?? 0,
        ub: book.ub.get(konto) ?? 0,
        ubFg: book.ubFg.get(konto) ?? 0,
        res: book.res.get(konto) ?? 0,
        resFg: book.resFg.get(konto) ?? 0,
        element,
        kalla,
        typ: kontotyp(book, konto),
      };
    });
  }

  /* Öre, som heltal. Summor av kronor med decimaler drar iväg i sista siffran,
     och en avrundning som ska gå jämnt ut tål inte det. */
  const ore = (kronor) => Math.round((Number(kronor) || 0) * 100);

  /* Närmaste hela krona, halva uppåt även under noll: då ger en summa och dess
     delar samma utfall oavsett tecken. */
  const helKrona = (oren) => Math.floor((oren + 50) / 100) || 0;

  /*
    Ett saldo mot Skatteverket är en skuld eller en fordran beroende på åt
    vilket håll det står, och vilket det är visar bara summan: 2510 skuld för
    skatten minus 2518 betald preliminärskatt är en post, inte två. Hela
    gruppen flyttas därför tillsammans, och varje år för sig — en fordran i
    fjol gör inte årets skuld till en fordran.
  */
  const OMFORINGAR = [
    { namn: 'Skattekontona', galler: row => row.element === 'Skatteskulder',
      debet: true, till: 'OvrigaFordringarKortfristiga', text: 'skatteskuld' },
    { namn: 'Momskontona', galler: row => row.element === 'OvrigaKortfristigaSkulder' && /^26/.test(row.konto),
      debet: true, till: 'OvrigaFordringarKortfristiga', text: 'momsskuld' },
    { namn: 'Skattekontot', galler: row => row.element === 'OvrigaFordringarKortfristiga' && /^163/.test(row.konto),
      debet: false, till: 'OvrigaKortfristigaSkulder', text: 'fordran' },
  ];

  /**
   * Flytta skatt, moms och skattekonto till den sida saldot står på.
   *
   * Kopplingen (row.element) rörs inte. Flytten står i row.flytt, per år, och
   * räknas om från början varje gång.
   *
   * @param {Object[]} rows - från accounts()
   * @param {string[]} [slut] - balansdagarna, för texten
   * @returns {string[]} texter om vad som flyttats
   */
  function reclassify(rows, slut = []) {
    const notes = [];
    for (const row of rows) delete row.flytt;
    for (const regel of OMFORINGAR) {
      const grupp = rows.filter(row => row.typ === 'balans' && regel.galler(row));
      const flyttade = [];
      for (const [ar, falt] of [['nu', 'ub'], ['fg', 'ubFg']]) {
        const netto = grupp.reduce((sum, row) => sum + ore(row[falt]), 0);
        if (regel.debet ? netto <= 0 : netto >= 0) continue;
        for (const row of grupp) row.flytt = { ...row.flytt, [ar]: regel.till };
        const dag = slut[ar === 'nu' ? 0 : 1] || (ar === 'nu' ? 'i år' : 'förra året');
        flyttade.push(`${fmt(Math.abs(netto) / 100)} kr ${dag}`);
      }
      if (!flyttade.length) continue;
      const bar = grupp.filter(row => row.ub || row.ubFg);
      const vem = bar.length === 1 ? `Konto ${bar[0].konto} ${bar[0].namn}`.trim()
        : `${regel.namn} ${bar.map(row => row.konto).join(', ')}`;
      notes.push(`${vem} har ${bar.length === 1 ? '' : 'tillsammans '}${regel.debet ? 'debetsaldo' : 'kreditsaldo'} `
        + `(${flyttade.join(' och ')}) och redovisas som ${regel.debet ? 'kortfristig fordran' : 'kortfristig skuld'} `
        + `i stället för ${regel.text}.`);
    }
    return notes;
  }

  /** Posten kontots saldo räknas till, ett visst år. */
  function postFor(row, ar) {
    const element = (row.flytt && row.flytt[ar]) || row.element;
    return POSTER.has(element) ? element : '';
  }

  // ── Uppställningen ────────────────────────────────────────────────────────

  /**
   * Summera kontona till taxonomins element, med rätt tecken, i öre.
   *
   * @param {Object[]} rows - från accounts()
   * @returns {Object} { period, periodFg, balans, balansFg } element -> öre
   */
  function aggregate(rows) {
    const out = { period: new Map(), periodFg: new Map(), balans: new Map(), balansFg: new Map() };

    const add = (bucket, element, saldo) => {
      const oren = ore(saldo);
      if (!element || !oren) return;
      /* Taxonomins värde är positivt i elementets egen riktning; SIE-saldot är
         debetpositivt. Ett kreditelement får därför saldot negerat. */
      const value = BALANCE.get(element) === 'credit' ? -oren : oren;
      bucket.set(element, (bucket.get(element) || 0) + value);
    };

    for (const row of rows) {
      if (row.typ === 'resultat') {
        add(out.period, postFor(row, 'nu'), row.res);
        add(out.periodFg, postFor(row, 'fg'), row.resFg);
      } else {
        add(out.balans, postFor(row, 'nu'), row.ub);
        add(out.balansFg, postFor(row, 'fg'), row.ubFg);
      }
    }
    return out;
  }

  /**
   * Fyll i summeringsraderna, med taxonomins egna vikter.
   *
   * @param {Map} values - post -> belopp
   * @param {string} rot - uppställningens slutsumma
   * @returns {Map} samma karta, kompletterad med summorna ovanför posterna
   */
  function computeTotals(values, rot) {
    const summera = (name) => {
      let sum = values.get(name) || 0;
      let any = values.has(name);
      for (const [child, weight] of T.CALC[name] || []) {
        const value = summera(child);
        if (value === undefined) continue;
        sum += value * weight;
        any = true;
      }
      if (any) values.set(name, sum);
      return any ? sum : undefined;
    };
    summera(rot);
    return values;
  }

  /**
   * Hela kronor som går jämnt ut.
   *
   * Avrundas varje rad för sig blir summan av raderna en annan än den avrundade
   * summan, och årsredovisningen motsäger sig själv på en krona här och där.
   * Här vägs därför alla sätt att avrunda räkningen mot varandra, och det
   * billigaste där varje summa är summan av sina rader väljs. Det kostar
   *
   *   mest    när en rad hamnar mer än en krona från sitt värde, eller en summa
   *           mer än två,
   *   mycket  när en rad får ett annat belopp än det den helst har, eller när
   *           den är jämna kronor i böckerna och ändå ändras: ett lån på
   *           1 200 000 kr är inte 1 199 999 kr,
   *   lite    för varje öre från värdet: mest för slutsumman, dubbelt för andra
   *           summor, och minst för ett stort belopp, så att det är det som ger
   *           efter av två lika.
   *
   * En summas bästa sätt beror bara på raderna under den, så räkningen löses
   * nedifrån och upp.
   *
   * @param {Map} exakt - från computeTotals(), i öre
   * @param {string} rot - uppställningens slutsumma
   * @param {Map} last - rader vars hela kronor redan är bestämda
   * @param {Map} [helst] - rad -> { varde, vikt }, det belopp den helst har
   * @returns {Map} slutsummans möjliga belopp -> { kostnad, rader }, där rader()
   *   är uppställningen med den slutsumman: element -> hela kronor
   */
  function helaKronor(exakt, rot, last, helst = new Map()) {
    const kostnad = (name, varde, arSumma) => {
      const oren = exakt.get(name);
      const avstand = Math.abs(varde * 100 - oren);
      const vill = helst.get(name);
      return (avstand > (arSumma ? 200 : 100) ? 1e7 * avstand : arSumma && avstand > 100 ? 5e3 : 0)
        + (vill && vill.varde !== varde ? vill.vikt : 0)
        + (!arSumma && avstand && oren % 100 === 0 ? 2e4 : 0)
        + avstand * (name === rot ? 10 : arSumma ? 2 : 1 + 100 / (100 + Math.abs(oren)));
    };
    /* Rad -> de belopp den kan få -> { kostnad, delar: raderna under den, då }. */
    const satt = new Map();
    const los = (name) => {
      const barn = (T.CALC[name] || []).filter(([child]) => exakt.has(child));
      let summor = new Map([[0, { kostnad: 0, delar: null }]]);
      for (const [child, weight] of barn) {
        const nya = new Map();
        for (const [varde, val] of los(child)) {
          for (const [hittills, fore] of summor) {
            const summa = hittills + weight * varde;
            const pris = fore.kostnad + val.kostnad;
            if (nya.has(summa) && nya.get(summa).kostnad <= pris) continue;
            nya.set(summa, { kostnad: pris, delar: { child, varde, fore: fore.delar } });
          }
        }
        summor = nya;
      }
      const nara = helKrona(exakt.get(name));
      const belopp = new Map();
      for (const varde of last.has(name) ? [last.get(name)] : [nara, nara + 1, nara - 1, nara + 2, nara - 2]) {
        const under = summor.get(barn.length ? varde : 0);
        if (under) belopp.set(varde, { kostnad: under.kostnad + kostnad(name, varde, barn.length > 0), delar: under.delar });
      }
      satt.set(name, belopp);
      return belopp;
    };
    const valj = (ut, name, varde) => {
      ut.set(name, varde);
      for (let del = satt.get(name).get(varde).delar; del; del = del.fore) valj(ut, del.child, del.varde);
      return ut;
    };
    if (!exakt.has(rot)) return new Map([[0, { kostnad: 0, rader: () => new Map() }]]);
    return new Map([...los(rot)].map(([varde, { kostnad: pris }]) =>
      [varde, { kostnad: pris, rader: () => valj(new Map(), rot, varde) }]));
  }

  const ihop = (...rakningar) => ({
    kostnad: rakningar.reduce((sum, { kostnad }) => sum + kostnad, 0),
    rader: () => new Map(rakningar.flatMap(({ rader }) => [...rader()])),
  });

  /**
   * Den billigaste av en sidas räkningar, eller av två sidors som slutar på
   * samma belopp.
   *
   * @param {...Map} sidor - från helaKronor()
   * @returns {{kostnad: number, rader: Function}|undefined} inget när sidorna
   *   inte har något belopp gemensamt
   */
  function billigast(...sidor) {
    return [...sidor[0].keys()].filter(varde => sidor.every(sida => sida.has(varde)))
      .map(varde => ihop(...sidor.map(sida => sida.get(varde))))
      .reduce((a, b) => (!a || b.kostnad < a.kostnad ? b : a), undefined);
  }

  /* Öresutjämningen i en bok som är förd i hela kronor får inte se ut som ett
     fel. En hel krona är ett. */
  const LIKA = 100;

  /**
   * De belopp som balansräkningens rader helst har, sett från året före.
   *
   * Det som inte har rört sig visar samma belopp båda åren: en tillgång på
   * 29 424,50 kr får inte se ut att ha minskat med en krona. Har den ändrats med
   * jämna kronor skiljer det precis så många: då går noten ihop utan att
   * maskinen för 350 000 kr kostar 350 001 kr där.
   *
   * Eget kapital följs från år till år i en tabell, kolumn för kolumn. Där är
   * beloppet förra årets och det som hänt sedan dess, vart och ett i hela
   * kronor. Annars blir en krona över på raden där förra årets resultat
   * balanseras.
   *
   * @param {Map} bs - från computeTotals(), i öre
   * @param {Object} fore - räkningarna för året före, från arsrakningar()
   * @returns {Map} rad -> { varde, vikt }
   */
  function helstBelopp(bs, fore) {
    const helst = new Map();
    for (const [name, varde] of fore.bs) {
      const hant = bs.get(name) - fore.exakt.bs.get(name);
      if (hant === 0) helst.set(name, { varde, vikt: 2e4 });
      else if (hant % 100 === 0 && !T.CALC[name]) helst.set(name, { varde: varde + hant / 100, vikt: 1e4 });
    }
    for (const [name] of [...T.CALC.BundetEgetKapital, ...T.CALC.FrittEgetKapital]) {
      if (!bs.has(name) || name === 'AretsResultatEgetKapital') continue;
      const fran = name === 'BalanseratResultat' ? [name, 'AretsResultatEgetKapital'] : [name];
      const [exakt, hela] = [fore.exakt.bs, fore.bs]
        .map(karta => fran.reduce((sum, rad) => sum + (karta.get(rad) ?? 0), 0));
      const hant = bs.get(name) - exakt;
      helst.set(name, { varde: hela + (Math.abs(hant) < LIKA ? 0 : helKrona(hant)), vikt: 1e5 });
    }
    return helst;
  }

  /**
   * Resultaträkningen och balansräkningen i hela kronor.
   *
   * Går de ihop står slutsumman och årets resultat i samma hela kronor på båda
   * ställena. De är helst närmaste hela krona, men ger hellre efter än ett
   * belopp som någon känner igen, och då den av dem som har kortast väg.
   *
   * @param {Map} is - från computeTotals(), i öre
   * @param {Map} bs - från computeTotals(), i öre
   * @param {Map} helst - från helstBelopp()
   * @param {boolean} stammer - om räkningarna går ihop i böckerna
   * @returns {{is: Map, bs: Map}} element -> hela kronor
   */
  function iHelaKronor(is, bs, helst, stammer) {
    const tillgangar = helaKronor(bs, 'Tillgangar', new Map(), helst);
    const sammaResultat = stammer && is.size && bs.has('AretsResultatEgetKapital');
    let bast;
    for (const [resultat, rakning] of helaKronor(is, 'AretsResultat', new Map())) {
      const last = new Map(sammaResultat ? [['AretsResultatEgetKapital', resultat]] : []);
      const skulder = helaKronor(bs, 'EgetKapitalSkulder', last, helst);
      const balans = (stammer && billigast(tillgangar, skulder)) || ihop(billigast(tillgangar), billigast(skulder));
      const kostnad = rakning.kostnad + balans.kostnad;
      if (!bast || kostnad < bast.kostnad) bast = { kostnad, is: rakning.rader, bs: balans.rader };
    }
    return { is: bast.is(), bs: bast.bs() };
  }

  /**
   * Ett års räkningar, i hela kronor och i öre.
   *
   * @param {Map} period - från aggregate()
   * @param {Map} balans - från aggregate()
   * @param {Object} ar - { rows, saldo, forra, dag } för den som inte bokfört
   *   årets resultat; forra är fältet med saldot ett år tidigare. fore är
   *   räkningarna för året före, när de är kända
   * @returns {Object}
   */
  function arsrakningar(period, balans, ar) {
    const noteringar = [];
    const is = computeTotals(new Map(period), 'AretsResultat');
    let poster = new Map(balans);
    let bs = computeTotals(computeTotals(new Map(poster), 'Tillgangar'), 'EgetKapitalSkulder');
    const resultat = is.get('AretsResultat') ?? 0;
    const g = (name) => bs.get(name) ?? 0;

    /*
      Fattas det i eget kapital precis vad resultaträkningen slutar på är
      årets resultat inte bokfört på 2099 än. Många program gör det först när
      året stängs, och filen är skriven innan dess. Ligger det kvar ett
      resultat på kontot, orört sedan i fjol, är det förra årets: det hör till
      balanserat resultat.
    */
    const fattas = g('Tillgangar') - g('EgetKapitalSkulder');
    if (Math.abs(fattas) >= LIKA && Math.abs(fattas - resultat) < LIKA) {
      const bokfort = poster.get('AretsResultatEgetKapital') || 0;
      const konton = ar.rows.filter(row => row.typ === 'balans' && row.element === 'AretsResultatEgetKapital');
      const orort = bokfort && (!ar.forra
        || Math.abs(konton.reduce((sum, row) => sum + ore(row[ar.saldo]) - ore(row[ar.forra]), 0)) < LIKA);
      if (!bokfort || orort) {
        poster.set('AretsResultatEgetKapital', resultat);
        if (bokfort) {
          poster.set('BalanseratResultat', (poster.get('BalanseratResultat') || 0) + bokfort);
        }
        bs = computeTotals(computeTotals(new Map(poster), 'Tillgangar'), 'EgetKapitalSkulder');
        noteringar.push(`Årets resultat, ${fmt(resultat / 100)} kr, är inte bokfört mot eget kapital`
          + `${ar.dag ? ' ' + ar.dag : ''}. Det är tillagt i balansräkningen här`
          + (bokfort ? `, och ${fmt(bokfort / 100)} kr som ligger kvar på ${konton.map(row => row.konto).join(', ')} `
            + 'sedan året innan räknas till balanserat resultat.' : '.')
          + ' Bokför det i ert program också.');
      }
    }

    const avvikelser = [];
    const jamfor = (left, right, text) => {
      if (Math.abs(left - right) < LIKA) return;
      avvikelser.push(`${text}: ${fmt(left / 100)} mot ${fmt(right / 100)}, `
        + `skillnad ${fmt((left - right) / 100)}.`);
    };
    /* Årets resultat i balansräkningen ska vara detsamma som resultaträkningens
       sista rad. Skiljer de sig är något konto felkopplat, och det är värt att
       säga rakt ut snarare än att låta balansräkningen tyst gå ihop ändå. */
    if (is.size || !ar.fg) {
      jamfor(resultat, g('AretsResultatEgetKapital'),
             'Årets resultat i resultaträkningen mot balansräkningen');
    }
    jamfor(g('Tillgangar'), g('EgetKapitalSkulder'),
           'Summa tillgångar mot summa eget kapital och skulder');

    const { fore } = ar;
    const helst = fore && fore.bs.size && !fore.avvikelser.length ? helstBelopp(bs, fore) : new Map();
    return { ...iHelaKronor(is, bs, helst, !avvikelser.length), exakt: { is, bs }, avvikelser, noteringar };
  }

  /**
   * Hela uppställningen, klar att visa och att tagga.
   *
   * Beloppen är hela kronor som summerar till sina summor. De exakta finns i
   * exakt, i öre, för den som vill följa en rad tillbaka till sina konton.
   *
   * @param {Object[]} rows - från accounts(), efter reclassify()
   * @param {string[]} [slut] - balansdagarna, för texterna
   * @returns {Object} { is, isFg, bs, bsFg, avvikelser, avvikelserFg, noteringar, exakt }
   */
  function statements(rows, slut = []) {
    const sums = aggregate(rows);
    const fg = arsrakningar(sums.periodFg, sums.balansFg,
                            { rows, saldo: 'ubFg', forra: '', dag: slut[1], fg: true });
    const nu = arsrakningar(sums.period, sums.balans,
                            { rows, saldo: 'ub', forra: 'ib', dag: slut[0], fore: fg });

    /* En post under en halv krona båda åren har inget att visa, och inte heller
       en summa över bara sådana. */
    const visas = (name, ena, andra) => {
      const barn = (T.CALC[name] || []).filter(([child]) => visas(child, ena, andra));
      const syns = barn.length > 0 || !!ena.get(name) || !!andra.get(name);
      if (!syns) { ena.delete(name); andra.delete(name); }
      return syns;
    };
    visas('AretsResultat', nu.is, fg.is);
    visas('Tillgangar', nu.bs, fg.bs);
    visas('EgetKapitalSkulder', nu.bs, fg.bs);
    /* En balansräkning har två sidor, också när den ena slutar på noll. */
    for (const { bs } of [nu, fg]) {
      if (bs.size) for (const rot of ['Tillgangar', 'EgetKapitalSkulder']) if (!bs.has(rot)) bs.set(rot, 0);
    }

    const noteringar = [...nu.noteringar, ...fg.noteringar];
    const resultatrad = rows.filter(row => arResultatrad(row.konto) && !row.element);
    const bokfort = resultatrad.reduce((sum, row) => sum + ore(row.res), 0);
    const raknat = nu.exakt.is.get('AretsResultat') ?? 0;
    if (bokfort && Math.abs(bokfort - raknat) >= LIKA) {
      noteringar.push(`Konto ${resultatrad.map(row => row.konto).join(', ')} säger att årets resultat är `
        + `${fmt(bokfort / 100)} kr, men resultatkontona ger ${fmt(raknat / 100)} kr. Något konto saknar post, `
        + 'eller så är resultatet bokfört innan den sista verifikationen.');
    }
    return { is: nu.is, isFg: fg.is, bs: nu.bs, bsFg: fg.bs,
             avvikelser: nu.avvikelser, avvikelserFg: fg.avvikelser, noteringar,
             exakt: { is: nu.exakt.is, isFg: fg.exakt.is, bs: nu.exakt.bs, bsFg: fg.exakt.bs } };
  }

  /* Bolagsskatten. Ändras den ändras soliditeten. */
  const SKATTESATS = 0.206;

  /**
   * Eget kapital med de obeskattade reserverna.
   *
   * De räknas som eget kapital efter avdrag för den uppskjutna skatt de bär,
   * alltså till 79,4 procent, både i soliditeten och när hälften av
   * aktiekapitalet är förbrukat (25 kap. 14 § aktiebolagslagen).
   *
   * @param {Map} bs
   * @returns {number}
   */
  function justeratEgetKapital(bs) {
    return (bs.get('EgetKapital') || 0) + (bs.get('ObeskattadeReserver') || 0) * (1 - SKATTESATS);
  }

  /**
   * Soliditet, i procent med en decimal.
   *
   * @param {Map} bs
   * @returns {number|undefined}
   */
  function soliditet(bs) {
    const summa = bs.get('Tillgangar') || 0;
    return summa ? Math.round((justeratEgetKapital(bs) / summa) * 1000) / 10 : undefined;
  }

  /**
   * Flerårsöversiktens tre mått för ett äldre år ur bokföringen.
   *
   * @param {Object} year - { from, tom, ub, res } ur book.aldre
   * @param {Map} koppling - konto -> post, så som kontona är kopplade i år
   * @returns {Object} { Nettoomsattning, ResultatEfterFinansiellaPoster, Soliditet }
   */
  function nyckeltal(year, koppling) {
    const rows = accounts({ rakenskapsar: year, kontonamn: new Map(), ub: year.ub, ubFg: new Map(),
                            res: year.res, resFg: new Map() });
    for (const row of rows) if (koppling.has(row.konto)) row.element = koppling.get(row.konto);
    reclassify(rows);
    const s = statements(rows);
    return {
      Nettoomsattning: s.is.get('Nettoomsattning'),
      ResultatEfterFinansiellaPoster: s.is.get('ResultatEfterFinansiellaPoster'),
      Soliditet: soliditet(s.bs),
    };
  }

  function fmt(value) {
    return (Math.round(Number(value) || 0)).toLocaleString('sv-SE');
  }

  /**
   * Läs ett tal som någon har skrivit: 1 234 567, 1234567,50 kr, −12, 1.234.567.
   *
   * Finns både punkt och komma är det sista av dem decimaltecknet. Ett ensamt
   * komma är ett decimalkomma. En ensam punkt är det också, utom framför exakt
   * tre siffror: 12.500 är tolv tusen femhundra i en svensk årsredovisning.
   *
   * Ett streck för sig är som i en tabell: där finns inget belopp.
   *
   * @param {*} text
   * @returns {number|undefined} undefined för ett tomt fält, NaN för något som
   *   inte är ett tal
   */
  function tal(text) {
    const ren = String(text ?? '').replace(/\s/g, '').replace(/^[\u2212\u2013\u2014]/, '-').replace(/(kr\.?|sek|%|:-|,-)$/i, '');
    if (!ren || ren === '-') return undefined;
    const komma = ren.lastIndexOf(',');
    const punkt = ren.lastIndexOf('.');
    const bada = komma >= 0 && punkt >= 0;
    const flera = ren.split(/[.,]/).length > 2;
    const tusental = /^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(ren);
    const plats = bada || (!flera && !tusental) ? Math.max(komma, punkt) : -1;
    const hela = plats < 0 ? ren : ren.slice(0, plats);
    const del = plats < 0 ? '' : ren.slice(plats + 1);
    /* Punkter och kommatecken i det hela talet skiljer tusental, och står då
       framför tre siffror var. */
    const helt = /^[+-]?(\d*|\d{1,3}([.,]\d{3})+)$/.test(hela);
    if (!helt || !/^\d*$/.test(del) || !/\d/.test(hela + del)) return NaN;
    return Number(`${hela.replace(/[.,]/g, '')}.${del}0`);
  }

  // ── Publikt ───────────────────────────────────────────────────────────────

  return {
    decodeSie, sieFields, parseSie, parseSpirisCsv, sammaBolag, bolagsnamn, laggSamman,
    forslag, defaultElement, accounts, reclassify, postFor, arResultatrad,
    aggregate, computeTotals, statements, soliditet, justeratEgetKapital, nyckeltal,
    labelOf, fmt, tal, ore, helKrona,
    BALANCE, LABEL, POSTER,
  };
})();

/* Så att samma kod kan köras i Node för test. */
if (typeof module === 'object' && module.exports) module.exports = KVOT_ARSRED_BYGG;

/* ==========================================================================
   arsred-ixbrl.js — skriv ut handlingen

   Lagd i samma fil som uppställningen därför att de två hänger ihop: det som
   räknas fram här ovanför är precis det som taggas här nedanför, med samma
   element och samma tecken.
   ========================================================================== */

Object.assign(KVOT_ARSRED_BYGG, (() => {
  'use strict';

  const T = KVOT_ARSRED_TAXONOMI;
  const B = KVOT_ARSRED_BYGG;

  /** Element -> { p: prefix, b: balansriktning, l: etikett, t: period } ur taxonomin. */
  const META = (() => {
    const map = new Map();
    for (const section of [T.CD, T.DR, T.IS, T.BS, T.NOTER, T.SIGN]) {
      for (const row of section) if (!map.has(row.n)) map.set(row.n, row);
    }
    /* Anläggningsnoternas belopp är balansdagsvärden och deras rörelser hör
       till året. */
    for (const not of T.ANLAGGNING) {
      for (const [, element, rorelser] of not.delar) {
        map.set(element, { n: element, p: 'se-gen-base', t: 'instant', l: element });
        for (const [namn, etikett] of rorelser) {
          map.set(namn, { n: namn, p: 'se-gen-base', t: 'duration', l: etikett });
        }
      }
      if (!map.has(not.kommentar)) {
        map.set(not.kommentar, { n: not.kommentar, p: 'se-gen-base', t: 'duration', l: 'Kommentar till not' });
      }
    }
    return map;
  })();

  /* Fastställelseintygets element ligger utanför K2-formulären. */
  const BOL = new Map((T.BOL || []).map(([name, kontext, label]) => [name, { kontext, label }]));

  function qname(name) {
    if (BOL.has(name)) return `se-bol-base:${name}`;
    const row = META.get(name);
    return `${row ? row.p : 'se-gen-base'}:${name}`;
  }

  /**
   * Kontexten ett faktum hör hemma i, för ett givet år.
   *
   * Elementets periodType avgör: en balanspost får en balansdagskontext, en
   * resultatpost en periodkontext. Ingen anropare väljer kontext, så en
   * balansomslutning kan inte hamna mot räkenskapsåret i stället för mot
   * balansdagen.
   *
   * @param {string} name
   * @param {number} [year] - 0 för innevarande år, 1 för föregående
   * @returns {string}
   */
  function contextFor(name, year = 0) {
    if (BOL.has(name)) return BOL.get(name).kontext + year;
    const row = META.get(name);
    return (row && row.t === 'instant' ? 'balans' : 'period') + year;
  }

  /**
   * Var i summeringen ett element hamnar: förälder och vikt.
   *
   * Byggs en gång ur calculation-länkbaserna och används för att avgöra vilka
   * rader som ska skrivas ut med minustecken.
   */
  const CALC_PARENT = (() => {
    const map = new Map();
    for (const [parent, children] of Object.entries(T.CALC)) {
      for (const [child, weight] of children) {
        if (!map.has(child)) map.set(child, { parent, weight });
      }
    }
    return map;
  })();

  /**
   * Radens tecken i uppställningen, som produkten av vikterna upp till toppen.
   *
   * En kostnad summeras positivt in i Summa rörelsekostnader, men den summan
   * dras i sin tur av från rörelseresultatet. Produkten blir -1, vilket är
   * precis när raden ska tryckas med minustecken — och det är också varför
   * regeln inte kan vara "kostnadskonton får minus": den gäller lika för
   * Summa rörelsekostnader och för Skatt på årets resultat.
   *
   * @param {string} name
   * @returns {number} 1 eller -1
   */
  function displaySign(name) {
    let weight = 1;
    let current = name;
    const seen = new Set();
    while (CALC_PARENT.has(current) && !seen.has(current)) {
      seen.add(current);
      const step = CALC_PARENT.get(current);
      weight *= step.weight;
      current = step.parent;
    }
    return weight < 0 ? -1 : 1;
  }

  // ── Utskrift ──────────────────────────────────────────────────────────────

  /* Styrtecken som följt med i en inklistrad text finns inte i XML 1.0, och ett
     enda av dem gör att hela handlingen inte går att öppna. */
  const OTILLATNA = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

  const esc = (value) => String(value ?? '').replace(OTILLATNA, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  /*
    Hur ett faktum ska stå på sidan. Inte allt är kronor: soliditeten är ett
    förhållandetal som visas i procent, och medelantalet anställda är ett antal.
    Bolagsverkets exempelfil skriver soliditeten som "33,7" med scale="-2", så
    att det taggade värdet blir 0,337 medan läsaren ser procenttalet — och utan
    tusenavskiljare, eftersom ixt:numcomma inte tar några.

    Reglerna står per element i stället för att skickas in vid varje anrop. Den
    som lägger till en rad i uppställningen ska inte behöva veta det här.
  */
  const NORMAL = Object.freeze({
    unit: 'SEK', decimals: 'INF', scale: 0, format: 'ixt:numspacecomma', decimaler: 0,
  });
  const PROCENT = Object.freeze({
    unit: 'procent', scale: -2, format: 'ixt:numcomma', decimaler: 1,
  });
  const PRESENTATION = Object.freeze({
    Soliditet: PROCENT,
    Rorelsemarginal: PROCENT,
    AvkastningTotaltKapital: PROCENT,
    AvkastningEgetKapital: PROCENT,
    AvkastningSysselsattKapital: PROCENT,
    Kassalikviditet: PROCENT,
    /* Halva tjänster räknas: 0,5 anställda är inte en. */
    MedelantaletAnstallda: { unit: 'antal-anstallda', format: 'ixt:numcomma', decimaler: 'efter behov' },
  });

  function presentation(name) {
    return Object.assign({}, NORMAL, PRESENTATION[name] || {});
  }

  /**
   * Beloppet som text, utan tecken.
   *
   * Grupperat med hårt mellanslag och med komma som decimaltecken, alltså
   * precis det ixt:numspacecomma läser tillbaka.
   *
   * @param {number} value
   * @param {number|string} [decimaler] - antal, eller 'efter behov' för högst två
   * @returns {string}
   */
  function belopp(value, decimaler = 0) {
    const tal = Math.abs(Number(value) || 0);
    const [hela, del] = tal.toFixed(typeof decimaler === 'number' ? decimaler : 2).split('.');
    const brak = typeof decimaler === 'number' ? del : del.replace(/0+$/, '');
    return hela.replace(/\B(?=(\d{3})+$)/g, '\u00a0') + (brak ? ',' + brak : '');
  }

  /* Ett faktum i en grupp (tupel) bär gruppens id och sin plats i den. */
  const iGrupp = (opts) => (opts.tupel ? ` tupleRef="${opts.tupel}" order="${opts.plats}.0"` : '');

  /**
   * Ett numeriskt faktum, med rätt tecken både i XBRL och på sidan.
   *
   * Värdet är positivt i elementets egen balansriktning, precis som taxonomin
   * vill ha det. Är värdet negativt bär faktumet sign="-" och texten beloppet
   * utan tecken. Minustecknet som syns på sidan står utanför elementet — det
   * är så Bolagsverkets egen exempelfil skriver ut sina kostnader, och det gör
   * att ixt:numspacecomma aldrig behöver läsa ett tecken den inte tar.
   *
   * @param {string} name - elementets lokala namn
   * @param {number} year
   * @param {number} value
   * @param {Object} [opts] - unit, decimals, visaTecken
   * @returns {string} HTML
   */
  function fact(name, year, value, opts = {}) {
    const rules = Object.assign(presentation(name), opts);
    const context = contextFor(name, year);
    const text = belopp(value, rules.decimaler);
    /* Ett tal som avrundas till noll har inget tecken att visa. */
    const noll = !/[1-9]/.test(text);
    const negative = !noll && Number(value) < 0;
    /* Rörelserna i eget kapital och i noterna saknar balansriktning i
       taxonomin: riktningen ligger i elementets namn, och Bolagsverkets
       exempelfil taggar en utdelning som ett positivt tal med minustecknet
       utanför. visaTecken låter raden bära minus på sidan utan att faktumets
       värde vänds — summeringen skulle annars gå fel hos mottagaren medan den
       såg rätt ut hos läsaren. */
    const shown = (Number(value) || 0)
      * (opts.visaTecken !== undefined ? opts.visaTecken : displaySign(name));
    const lead = shown < 0 && !noll ? '-' : '';
    return lead + `<ix:nonFraction contextRef="${context}" name="${qname(name)}" `
      + `unitRef="${rules.unit}" decimals="${rules.decimals}" scale="${rules.scale}"`
      + (rules.format ? ` format="${rules.format}"` : '')
      + (negative ? ' sign="-"' : '') + iGrupp(opts)
      + `>${text}</ix:nonFraction>`;
  }

  /** Ett textfaktum. Radbrytningen står kvar i värdet, så att orden inte klibbar ihop. */
  function textFact(name, year, value, opts = {}) {
    if (value === undefined || value === null || value === '') return '';
    const context = contextFor(name, year);
    const escaped = esc(value).replace(/\r?\n/g, '<br/>\n');
    return `<ix:nonNumeric contextRef="${context}" name="${qname(name)}"${iGrupp(opts)}`
      + `>${escaped}</ix:nonNumeric>`;
  }

  /** En grupp av faktum som hör ihop, t.ex. namn och roll på en som skriver under. */
  function tupel(name, id) {
    return `<ix:tuple name="se-gaap-ext:${name}" tupleID="${id}"></ix:tuple>`;
  }

  /** Ett faktum vars värde är en medlem i en lista. */
  function listFact(name, year, member) {
    return `<ix:nonNumeric contextRef="${contextFor(name, year)}" name="${qname(name)}">`
      + `se-mem-base:${member}</ix:nonNumeric>`;
  }

  /* De rader en svensk årsredovisning brukar sätta i versaler: balansräkningens
     två sidor och deras slutsummor. */
  const VERSALER = new Set([
    'TillgangarAbstract', 'Tillgangar', 'EgetKapitalSkulderAbstract', 'EgetKapitalSkulder',
  ]);

  /**
   * En uppställning som tabell, med Not-kolumn.
   *
   * Rader utan värden hoppas över, och en rubrik vars hela underträd är tomt
   * följer med ut — en balansräkning för ett litet bolag skulle annars bestå
   * mest av tomma rubriker för poster företaget inte har.
   *
   * @param {Object[]} layout - T.IS eller T.BS
   * @param {Map} values
   * @param {Map} valuesFg
   * @param {Map} noter - element -> notnummer
   * @returns {string} HTML
   */
  function statementTable(layout, values, valuesFg, noter) {
    const keep = new Set();
    for (let i = 0; i < layout.length; i++) {
      const row = layout[i];
      if (row.a) continue;
      if (!values.has(row.n) && !valuesFg.has(row.n)) continue;
      keep.add(i);
      let depth = row.d;
      for (let j = i - 1; j >= 0 && depth > 0; j--) {
        if (layout[j].d < depth) { keep.add(j); depth = layout[j].d; }
      }
    }

    const rows = [];
    for (let i = 0; i < layout.length; i++) {
      if (!keep.has(i)) continue;
      const row = layout[i];
      /* Uppställningens toppnivå heter samma sak som rubriken alldeles ovanför
         tabellen. En gång räcker. */
      if (row.a && row.d === 0) continue;
      const indent = '&#160;'.repeat(Math.max(0, row.d - 1) * 3);
      const label = VERSALER.has(row.n) ? row.l.toUpperCase() : row.l;
      const klass = (VERSALER.has(row.n) ? ' versal' : '')
        + (!row.a && T.CALC[row.n] ? ' delsumma' : '');

      if (row.a) {
        rows.push(`<tr><th colspan="4" class="rubrik lvl${row.d}${klass}">`
          + `${indent}${esc(label)}</th></tr>`);
        continue;
      }
      const nu = values.get(row.n);
      const fg = valuesFg.get(row.n);
      const not = noter && noter.get(row.n);
      rows.push(`<tr class="lvl${row.d}${klass}">`
        + `<td class="post">${indent}${esc(label)}</td>`
        + `<td class="not">${not || ''}</td>`
        + `<td class="belopp">${nu === undefined ? '' : fact(row.n, 0, nu)}</td>`
        + `<td class="belopp">${fg === undefined ? '' : fact(row.n, 1, fg)}</td>`
        + '</tr>');
    }
    return rows.join('\n');
  }

  /* Handlingens egen stilmall. Den bäddas in i filen — en årsredovisning som
     hämtar sitt utseende utifrån ser olika ut beroende på var den öppnas, och
     Bolagsverkets kontroll släpper inte igenom externa resurser. */
  const STIL = `
      body { font-family: "Times New Roman", Times, serif; margin: 0 auto; max-width: 46em;
             padding: 2em; line-height: 1.45; }
      h2 { font-size: 118%; margin: 1.8em 0 .5em; }
      h3 { font-size: 104%; margin: 1.4em 0 .3em; }
      h4 { font-size: 100%; margin: .9em 0 .2em; }
      p { margin: 0 0 .7em; }
      .titelsida { text-align: center; margin: 3em 0 3.5em; }
      .titelsida .titel { font-size: 200%; margin: 0 0 .2em; }
      .titelsida .for { margin: 0 0 .2em; }
      .titelsida .namn { font-size: 150%; margin: 0 0 .1em; }
      .titelsida .orgnr { margin: 0 0 2em; }
      .titelsida .rubrik-ar { margin: 0 0 .1em; }
      .titelsida .ar { margin: 0; }
      .rubrik-in { font-weight: bold; margin-right: .5em; }
      .hel { white-space: nowrap; }
      table { width: 100%; border-collapse: collapse; margin: .5em 0 1.2em; }
      td, th { padding: .16em .4em; text-align: left; vertical-align: bottom; font-weight: normal; }
      th.rubrik { font-weight: bold; padding-top: .7em; }
      td.belopp, th.belopp { text-align: right; white-space: nowrap; }
      td.not, th.not { text-align: center; width: 2.5em; }
      thead th { border-bottom: 1px solid #000; }
      tr.versal td, tr.versal th, th.versal { font-weight: bold; }
      tr.summa td, tr.delsumma td.belopp { border-top: 1px solid #000; }
      tr.grupp td { padding-top: .8em; }
      .bred { font-size: 88%; }
      .bred th { vertical-align: bottom; white-space: normal; }
      .underskrift { margin: 2.2em 0 0; }
      .underskrift .namn { margin: 0; border-top: 1px solid #000; padding-top: .2em; width: 18em; }
      .underskrift .roll { margin: 0; font-style: italic; }
      .underskrift .dag { margin: 0; }
      @page { margin: 20mm 18mm; }
      @media print {
        body { max-width: none; padding: 0; }
        h2, h3, h4, thead { break-after: avoid; }
        tr, .underskrift { break-inside: avoid; }
      }
  `;

  // ── Hela handlingen ───────────────────────────────────────────────────────

  const AVGIVANDE = Object.freeze({
    styrelsen: 'FinansiellRapportStyrelsenAvgerArsredovisningMember',
    vd: 'FinansiellRapportStyrelsenVerkstallandeDirektorenAvgerArsredovisningMember',
    likvidator: 'FinansiellRapportLikvidatornAvgerArsredovisningMember',
  });

  /** Den lydelse schemat tillåter som passar: vinst eller ansamlad förlust. */
  function lydelse(name, forlust) {
    const texter = T.INTYG[name];
    return texter.find(text => /ansamlad förlust/.test(text) === !!forlust) || texter[0];
  }

  /**
   * Fastställelseintyget.
   *
   * Lydelserna är Bolagsverkets, ord för ord: schemat räknar upp dem, och en
   * annan text i de elementen gör handlingen ogiltig. Datumet för stämman har
   * ett eget element och står därför bredvid meningen, inte i den.
   */
  function faststallelseintyg(m) {
    const fi = m.faststallelseintyg;
    if (!fi || !fi.datumArsstamma) return '';
    const forlust = (m.resultatdisposition || {}).summa < 0;
    const beslut = fi.godkant === false
      ? `<p>${textFact('ArsstammaResultatDispositionInteGodkannaStyrelsensForslag', 0,
          lydelse('ArsstammaResultatDispositionInteGodkannaStyrelsensForslag', forlust))}</p>
    <p>${textFact('ArsstammaResultatDispositionBeslutstext', 0, fi.beslut)}</p>`
      : `<p>${textFact('ArsstammaResultatDispositionGodkannaStyrelsensForslag', 0,
          lydelse('ArsstammaResultatDispositionGodkannaStyrelsensForslag', forlust))}</p>`;
    return `
    <h2>Fastställelseintyg</h2>
    <p>${textFact('FaststallelseResultatBalansrakning', 0, T.INTYG.FaststallelseResultatBalansrakning[0])}
       <span class="hel">${textFact('Arsstamma', 0, fi.datumArsstamma)}</span>.</p>
    ${beslut}
    <p>${textFact('IntygandeOriginalInnehall', 0, T.INTYG.IntygandeOriginalInnehall[0])}</p>
    <div class="underskrift">
      <p class="dag">${textFact('UnderskriftFaststallelseintygElektroniskt', 0,
        T.INTYG.UnderskriftFaststallelseintygElektroniskt[0])}</p>
      <p class="namn">${textFact('UnderskriftFaststallelseintygForetradareTilltalsnamn', 0, fi.tilltalsnamn)} ${textFact('UnderskriftFaststallelseintygForetradareEfternamn', 0, fi.efternamn)}</p>
      <p class="roll">${textFact('UnderskriftFaststallelseintygForetradareForetradarroll', 0, fi.roll)}</p>
      <p class="dag">${textFact('UnderskriftFastallelseintygDatum', 0, fi.datum)}</p>
    </div>`;
  }

  /**
   * Underskrifterna.
   *
   * Årsredovisningen ska vara daterad, med dagen då innehållet bestämdes, och
   * säga vilken dag var och en skrev under. Det är två olika uppgifter med var
   * sitt element, också när det är samma dag. Namn, roll och dag hör ihop och
   * står i en grupp per person; utan grupperna vore två personer sex lösa
   * uppgifter som ingen dator kan para ihop.
   */
  function underskrifter(m) {
    const personer = (m.underskrifter || []).filter(p => p.efternamn);
    const klart = m.klartDatum || m.datum;
    const datering = textFact('UndertecknandeArsredovisningDatum', 0, klart);
    const ort = textFact('UndertecknandeArsredovisningOrt', 0, m.ort);
    return `
    <h2>Underskrifter</h2>
${klart === m.datum ? `    <p>${ort} den ${datering}</p>`
    : `    <p>Årsredovisningens innehåll bestämdes den ${datering}.</p>
    <p>${ort} den ${esc(m.datum)}</p>`}
${personer.map((person, index) => {
    const id = `underskrift${index + 1}`;
    const f = (name, plats, value) => textFact(name, 0, value, { tupel: id, plats });
    return `    <div class="underskrift">
      ${tupel('UnderskriftArsredovisningForetradareTuple', id)}
      <p class="namn">${f('UnderskriftHandlingTilltalsnamn', 1, person.tilltalsnamn)} ${f('UnderskriftHandlingEfternamn', 2, person.efternamn)}</p>
      <p class="roll">${f('UnderskriftHandlingRoll', 3, person.roll)}</p>
      <p class="dag">${f('UndertecknandeDatum', 4, person.datum || m.datum)}</p>
    </div>`;
  }).join('\n')}`;
  }

  /**
   * Skriv hela årsredovisningen som en iXBRL-handling.
   *
   * Uppställningen följer den form en svensk K2-årsredovisning brukar ha:
   * titelsidans block, en inledande mening om vem som avger den och i vilken
   * valuta, förvaltningsberättelse med flerårsöversikt i tusental, förändring
   * av eget kapital som matris, resultatdisposition med sin egen vedertagna
   * lydelse, räkningarna med en Not-kolumn, och noterna numrerade.
   *
   * @param {Object} m - modellen: bokföringens siffror plus det som skrivits in
   * @returns {string} XHTML
   */
  function buildIxbrl(m) {
    const ar = m.rakenskapsar;
    const fg = m.foregaende;
    const orgnr = orgnummer(m.orgnr);

    const context = (id, period) => `          <xbrli:context id="${id}">
            <xbrli:entity>
              <xbrli:identifier scheme="http://www.bolagsverket.se">${esc(orgnr)}</xbrli:identifier>
            </xbrli:entity>
            <xbrli:period>${period}</xbrli:period>
          </xbrli:context>`;

    /* Ett år i taget: varje år behöver både en period och en balansdag,
       eftersom flerårsöversikten blandar resultatmått med balansomslutning. */
    const ar1 = [ar, fg, ...(m.tidigareAr || [])];
    const contexts = [];
    ar1.forEach((period, index) => {
      if (!period) return;
      contexts.push(context('period' + index,
        `<xbrli:startDate>${period.from}</xbrli:startDate>`
        + `<xbrli:endDate>${period.tom}</xbrli:endDate>`));
      contexts.push(context('balans' + index, `<xbrli:instant>${period.tom}</xbrli:instant>`));
    });

    const hidden = [
      listFact('SprakHandlingUpprattadList', 0, 'SprakSvenskaMember'),
      listFact('LandForetagetsSateList', 0, 'LandSverigeMember'),
      listFact('RedovisningsvalutaHandlingList', 0, 'ValutaSvenskaKronorMember'),
      listFact('BeloppsformatList', 0, 'BeloppsformatNormalformMember'),
      listFact('FinansiellRapportList', 0, AVGIVANDE[m.avgivande] || AVGIVANDE.styrelsen),
      textFact('RakenskapsarForstaDag', 0, ar.from),
      textFact('RakenskapsarSistaDag', 0, ar.tom),
    ].map(f => '            ' + f).join('\n');

    const noter = KVOT_ARSRED_NOTER.noter(m);
    const avgivare = m.avgivande === 'likvidator' ? 'Likvidatorn'
      : m.avgivande === 'vd' ? 'Styrelsen och verkställande direktören' : 'Styrelsen';

    return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="${T.NS.xhtml}" xml:lang="sv"
${Object.entries(T.NS).filter(([k]) => k !== 'xhtml')
  .map(([k, v]) => `      xmlns:${k}="${v}"`).join('\n')}>
  <head>
    <title>${esc(orgnr)} ${esc(m.foretagsnamn)} - Årsredovisning</title>
    <meta name="programvara" content="kvot ab arsredovisning.html"/>
    <meta name="programversion" content="${esc(m.programversion || '1')}"/>
    <style type="text/css">${STIL}</style>
  </head>
  <body>
    <div style="display:none">
      <ix:header>
        <ix:hidden>
${hidden}
        </ix:hidden>
        <ix:references>
${T.ENTRY.map(href => `          <link:schemaRef xlink:type="simple" xlink:href="${href}"/>`).join('\n')}
        </ix:references>
        <ix:resources>
${contexts.join('\n')}
          <xbrli:unit id="SEK"><xbrli:measure>iso4217:SEK</xbrli:measure></xbrli:unit>
          <xbrli:unit id="procent"><xbrli:measure>xbrli:pure</xbrli:measure></xbrli:unit>
          <xbrli:unit id="antal-anstallda">
            <xbrli:measure>se-k2-type:AntalAnstallda</xbrli:measure>
          </xbrli:unit>
        </ix:resources>
      </ix:header>
    </div>

    <div class="titelsida">
      <p class="titel">Årsredovisning</p>
      <p class="for">för</p>
      <p class="namn">${textFact('ForetagetsNamn', 0, m.foretagsnamn)}</p>
      <p class="orgnr">${textFact('Organisationsnummer', 0, orgnr)}</p>
      <p class="rubrik-ar">Räkenskapsåret</p>
      <p class="ar"><span class="hel">${esc(ar.from)} – ${esc(ar.tom)}</span></p>
    </div>

    <p>${esc(avgivare)} för ${esc(m.foretagsnamn)} avger följande årsredovisning för
       räkenskapsåret <span class="hel">${esc(ar.from)} – ${esc(ar.tom)}</span>.</p>
    <p>Årsredovisningen är upprättad i svenska kronor, SEK. Om inte annat särskilt anges,
       redovisas alla belopp i hela kronor (kr).</p>

    <h2>Förvaltningsberättelse</h2>
    <p><span class="rubrik-in">Allmänt om verksamheten</span>
       ${textFact('AllmantVerksamheten', 0, m.verksamhet)}</p>
${m.sate ? `    <p>Företaget har sitt säte i ${textFact('ForetagetsSate', 0, m.sate)}.</p>` : ''}
${m.vasentligaHandelser ? `    <p><span class="rubrik-in">Väsentliga händelser under räkenskapsåret</span>
       ${textFact('VasentligaHandelserRakenskapsaret', 0, m.vasentligaHandelser)}</p>` : ''}

${flerarsoversikt(m)}
${egetKapital(m)}
${resultatdisposition(m)}

    <p>Företagets resultat och ställning i övrigt framgår av efterföljande resultat- och
       balansräkning med noter.</p>

    <h2>Resultaträkning</h2>
    <table>
      <thead><tr><th></th><th class="not">Not</th>
        <th class="belopp">${esc(ar.from)}<br/>– ${esc(ar.tom)}</th>
        <th class="belopp">${fg ? esc(fg.from) + '<br/>– ' + esc(fg.tom) : ''}</th></tr></thead>
      <tbody>
${statementTable(T.IS, m.is, fg ? m.isFg : new Map(), noter.nummer)}
      </tbody>
    </table>

    <h2>Balansräkning</h2>
    <table>
      <thead><tr><th></th><th class="not">Not</th>
        <th class="belopp">${esc(ar.tom)}</th>
        <th class="belopp">${fg ? esc(fg.tom) : ''}</th></tr></thead>
      <tbody>
${statementTable(T.BS, m.bs, fg ? m.bsFg : new Map(), noter.nummer)}
      </tbody>
    </table>

    <h2>Noter</h2>
${noter.lista.map(not => `    <h3>Not ${not.nr} ${esc(not.rubrik)}</h3>
${not.html}`).join('\n')}
${underskrifter(m)}
${faststallelseintyg(m)}
  </body>
</html>
`;
  }

  /** Organisationsnumret som det skrivs i handlingen: 556999-9997. */
  function orgnummer(value) {
    return String(value || '').replace(/\D/g, '').replace(/^(?:16)?(\d{6})(\d{4})$/, '$1-$2');
  }

  /**
   * Flerårsöversikten, i tusental kronor.
   *
   * Tusentalen är en presentation, inte en avrundning av faktumet: texten är
   * talet i tkr och scale="3" säger att det taggade värdet är tusen gånger
   * större, medan decimals="-3" talar om att noggrannheten slutar där. Så gör
   * Bolagsverkets egen exempelfil, och så slipper översikten stå i kronor
   * bredvid en rubrik som säger Tkr.
   */
  function flerarsoversikt(m) {
    const rader = m.flerarsoversikt || [];
    if (!rader.length) return '';
    const tkr = { scale: 3, decimals: '-3', decimaler: 0 };
    const rad = (name, label, opts) => rader.some(y => y.varden[name] !== undefined)
      ? `        <tr><td>${esc(label)}</td>`
        + rader.map(y => `<td class="belopp">${y.varden[name] === undefined ? ''
            : fact(name, y.ar, opts === tkr ? y.varden[name] / 1000 : y.varden[name], opts)}</td>`)
          .join('') + '</tr>'
      : '';
    return `    <h3>Flerårsöversikt (Tkr)</h3>
    <table>
      <thead><tr><th></th>${rader.map(y =>
        `<th class="belopp">${esc(y.rubrik)}</th>`).join('')}</tr></thead>
      <tbody>
${[rad('Nettoomsattning', 'Nettoomsättning', tkr),
   rad('ResultatEfterFinansiellaPoster', 'Resultat efter finansiella poster', tkr),
   rad('Soliditet', 'Soliditet (%)', undefined)].filter(Boolean).join('\n')}
      </tbody>
    </table>
${m.kommentarFlerarsoversikt ? `    <p>${textFact('KommentarFlerarsoversikt', 0,
      m.kommentarFlerarsoversikt)}</p>` : ''}`;
  }

  // ── Förändringen av eget kapital ──────────────────────────────────────────

  const TOTALT = 'ForandringEgetKapitalTotalt';
  const EK = new Map(T.EGETKAPITAL.map(kolumn => [kolumn.element, {
    rubrik: kolumn.rubrik,
    rorelser: new Map(kolumn.rorelser.map(([nyckel, element, riktning]) => [nyckel, { element, riktning }])),
  }]));

  /**
   * Vad som rört sig över eget kapital under året, kolumn för kolumn.
   *
   * Bara ingående och utgående belopp står i böckerna; rörelserna däremellan
   * är slutsatser. Årets och förra årets resultat är givna. Det balanserade
   * resultat som sedan fattas är utdelning, och det som kommit till ett
   * aktieägartillskott — för de flesta mindre bolag stämmer det. Den som vet
   * bättre skriver in en rad själv, och då fördelas bara det som återstår.
   *
   * Räkningen sker i ören och avrundas sist, men årets och förra årets resultat
   * är de hela kronor som står i räkningarna. Blir en krona över läggs den på
   * raden där förra årets resultat balanseras, och ser inte ut som en
   * utdelning. Räkningarna är avrundade så att det sällan händer.
   *
   * @param {Object} s - uppställningen, från statements()
   * @param {Object[]} [egna] - egna rader: { nyckel, celler: { kolumn: kronor } },
   *   med plus när kolumnen ökar
   * @returns {{kolumner: string[], rader: Object[], skillnader: Object[]}}
   */
  function egetKapitalMatris(s, egna = []) {
    const ing = (name) => s.exakt.bsFg.get(name) ?? 0;
    const utg = (name) => s.exakt.bs.get(name) ?? 0;
    const namn = [...EK.keys()].filter(name => name !== TOTALT);
    const rorelser = new Map();
    const lagg = (nyckel, kolumn, belopp) => {
      if (!belopp || !EK.has(kolumn) || !EK.get(kolumn).rorelser.has(nyckel)) return;
      if (!rorelser.has(nyckel)) rorelser.set(nyckel, new Map());
      const rad = rorelser.get(nyckel);
      rad.set(kolumn, (rad.get(kolumn) || 0) + belopp);
    };
    /* En egen rad ersätter den sidan annars hade räknat fram. */
    const skrivna = new Set(egna.map(rad => rad.nyckel));
    for (const rad of egna) {
      for (const [kolumn, kronor] of Object.entries(rad.celler)) lagg(rad.nyckel, kolumn, B.ore(kronor));
    }
    const foresla = (nyckel, celler) => {
      if (skrivna.has(nyckel)) return;
      for (const [kolumn, oren] of Object.entries(celler)) lagg(nyckel, kolumn, oren);
    };
    const kvar = (kolumn) => {
      const rest = [...rorelser.values()].reduce((sum, rad) => sum - (rad.get(kolumn) || 0),
                                                 utg(kolumn) - ing(kolumn));
      return Math.abs(rest) < 100 ? 0 : rest;
    };

    const BR = 'BalanseratResultat';
    const AR = 'AretsResultatEgetKapital';
    foresla('nyrakning', { [AR]: -ing(AR), [BR]: ing(AR) });
    foresla('arets', { [AR]: utg(AR) });
    for (const [kolumn, upp, ner] of [
      ['Aktiekapital', 'nyemission', 'minskning'],
      ['EjRegistreratAktiekapital', 'nyemission', 'nyemission'],
      ['OverkursfondBunden', 'nyemission', 'minskningOverkurs'],
      ['Uppskrivningsfond', 'uppskrivning', 'upplosning'],
      ['Reservfond', 'reservfond', 'reservfond'],
      ['Overkursfond', 'nyemission', 'nyrakning'],
    ]) {
      const rest = kvar(kolumn);
      if (!rest) continue;
      /* Nytt kapital betalas in. En reservfond fylls ur det balanserade
         resultatet, och det som lämnar en fond hamnar där. */
      const motpost = rest > 0 ? kolumn === 'Reservfond' : !/Aktiekapital/.test(kolumn);
      foresla(rest > 0 ? upp : ner, { [kolumn]: rest, ...(motpost ? { [BR]: -rest } : {}) });
    }
    foresla(kvar(BR) < 0 ? 'utdelning' : 'tillskott', { [BR]: kvar(BR) });

    const kolumner = namn.filter(name => s.bsFg.get(name) || s.bs.get(name)
      || [...rorelser.values()].some(rad => rad.get(name)));
    /* Så många öre skiljer det tryckta resultatet från det exakta. */
    const [nu, fg] = [[s.bs, utg], [s.bsFg, ing]].map(([hela, exakt]) => 100 * (hela.get(AR) || 0) - exakt(AR));
    const tryckt = { arets: { [AR]: nu }, nyrakning: { [AR]: -fg, [BR]: fg } };
    const skillnader = [];
    for (const kolumn of kolumner) {
      const celler = [...rorelser].filter(([, rad]) => rad.has(kolumn));
      for (const [nyckel, rad] of celler) {
        const oren = skrivna.has(nyckel) ? 0 : tryckt[nyckel]?.[kolumn] || 0;
        rad.set(kolumn, B.helKrona(rad.get(kolumn) + oren));
      }
      const rest = celler.reduce((sum, [, rad]) => sum - rad.get(kolumn),
                                 (s.bs.get(kolumn) || 0) - (s.bsFg.get(kolumn) || 0));
      const [, barare] = celler.filter(([nyckel]) => !skrivna.has(nyckel))
        .sort(([a, x], [b, y]) => (b === 'nyrakning') - (a === 'nyrakning')
          || Math.abs(y.get(kolumn)) - Math.abs(x.get(kolumn)))[0] || [];
      if (rest && barare && Math.abs(rest) <= celler.length + 1) barare.set(kolumn, barare.get(kolumn) + rest);
      else if (rest) skillnader.push({ kolumn, belopp: rest });
    }

    const summa = (celler) => Object.fromEntries([...celler,
      [TOTALT, celler.reduce((sum, [, belopp]) => sum + (belopp || 0), 0)]]);
    const rader = [];
    if (s.bsFg.size) {
      rader.push({ label: 'Belopp vid årets ingång', year: 1,
                   celler: summa(kolumner.map(k => [k, s.bsFg.get(k) || 0])) });
    }
    for (const [nyckel, etikett] of T.RORELSER) {
      const rad = rorelser.get(nyckel);
      if (!rad || ![...rad.values()].some(Boolean)) continue;
      rader.push({ label: etikett, year: 0, nyckel, egen: skrivna.has(nyckel),
                   celler: summa(kolumner.filter(k => rad.get(k)).map(k => [k, rad.get(k)])) });
    }
    rader.push({ label: 'Belopp vid årets utgång', year: 0, summa: true,
                 celler: summa(kolumner.map(k => [k, s.bs.get(k) || 0])) });
    return { kolumner: [...kolumner, TOTALT], rader, skillnader };
  }

  /**
   * Förändring av eget kapital, som matris.
   *
   * Ingående och utgående balans bär kolumnens eget element och en balansdag.
   * Raderna däremellan bär förändringselementet för just den rörelsen och
   * årets period.
   */
  function egetKapital(m) {
    const k = m.egetKapital;
    if (!k || !k.rader || !k.rader.length) return '';
    const cell = (rad, kolumn) => {
      const v = rad.celler[kolumn];
      if (v === undefined) return '<td class="belopp"></td>';
      if (!rad.nyckel) return `<td class="belopp">${fact(kolumn, rad.year, v)}</td>`;
      const rorelse = EK.get(kolumn).rorelser.get(rad.nyckel);
      if (!rorelse) return '<td class="belopp"></td>';
      return `<td class="belopp">${fact(rorelse.element, rad.year, v * rorelse.riktning,
        { visaTecken: rorelse.riktning })}</td>`;
    };

    return `    <h3>Förändring av eget kapital</h3>
    <table${k.kolumner.length > 6 ? ' class="bred"' : ''}>
      <thead><tr><th></th>${k.kolumner.map(kolumn =>
        `<th class="belopp">${esc(EK.get(kolumn).rubrik)}</th>`).join('')}</tr></thead>
      <tbody>
${k.rader.map(rad => `        <tr${rad.summa ? ' class="summa"' : ''}>`
  + `<td>${esc(rad.label)}</td>`
  + k.kolumner.map(kolumn => cell(rad, kolumn)).join('') + '</tr>').join('\n')}
      </tbody>
    </table>
${m.kommentarEgetKapital ? `    <p>${textFact('ForandringEgetKapitalKommentar', 0,
      m.kommentarEgetKapital)}</p>` : ''}`;
  }

  /**
   * Resultatdispositionen, med den lydelse en svensk årsredovisning brukar ha.
   *
   * Är det fria egna kapitalet negativt finns inga vinstmedel att förfoga
   * över, utan en ansamlad förlust att behandla.
   */
  function resultatdisposition(m) {
    const d = m.resultatdisposition || {};
    const rad = (name, label, value) => value === undefined || value === null ? ''
      : `        <tr><td>${esc(label)}</td>`
        + `<td class="belopp">${fact(name, 0, value)}</td></tr>`;
    const summarad = (name, value) => `        <tr class="summa"><td></td>`
      + `<td class="belopp">${fact(name, 0, value)}</td></tr>`;
    const perAktie = d.antalAktier && d.utdelning ? d.utdelning / d.antalAktier : 0;
    const perText = !perAktie ? '' : ` (${belopp(perAktie,
      Number.isInteger(perAktie) ? 0 : 2)} kronor per aktie)`;
    const forlust = d.summa < 0;

    return `    <h3>Resultatdisposition</h3>
    <p>${esc(m.avgivande === 'likvidator' ? 'Likvidatorn' : 'Styrelsen')} föreslår att ${forlust
      ? 'den ansamlade förlusten:' : 'till förfogande stående vinstmedel:'}</p>
    <table>
      <tbody>
${[d.overkursfond ? rad('Overkursfond', 'fri överkursfond', d.overkursfond) : '',
   rad('BalanseratResultat', 'balanserat resultat', d.balanserat),
   rad('AretsResultatEgetKapital', 'årets resultat', d.aretsResultat),
   summarad('FrittEgetKapital', d.summa)].filter(Boolean).join('\n')}
      </tbody>
    </table>
    <table>
      <tbody>
${[d.utdelning ? rad('ForslagDispositionUtdelning',
       `disponeras så att till aktieägare utdelas${perText}`, d.utdelning) : '',
   rad('ForslagDispositionBalanserasINyRakning', d.utdelning ? 'i ny räkning överföres'
     : forlust ? 'behandlas så att i ny räkning överföres' : 'disponeras så att i ny räkning överföres',
       d.balanserasINyRakning),
   summarad('ForslagDisposition', d.summa)].filter(Boolean).join('\n')}
      </tbody>
    </table>
${m.yttrandeVinstutdelning ? `    <p>${textFact('StyrelsensYttrandeVinstutdelning', 0,
      m.yttrandeVinstutdelning)}</p>` : ''}`;
  }

  return { buildIxbrl, displaySign, qname, META, EK, TOTALT, egetKapitalMatris, orgnummer,
           fact, textFact, tupel, esc, belopp };
})());
