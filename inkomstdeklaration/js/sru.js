/* ==========================================================================
   sru.js — blanketterna, perioderna, numren och de två filerna

   Två filer ska lämnas, och båda måste stämma:

     INFO.SRU        vem som skickar, och vilken datafil som följer med
     BLANKETTER.SRU  ett blankettblock per blankett, med fältkod och värde

   Posternas ordning är föreskriven och teckenuppsättningen är ISO 8859-1.
   Person- och organisationsnummer skrivs med tolv siffror. Är något av det
   fel avvisas hela filen.

   Reglerna står i "Teknisk information om filöverföring" på skatteverket.se.
   Uppgifterna om varje blankett kommer ur sru-data.js. Filen har ingen sida i
   sig: den går att köra i Node, vilket proven gör.
   ========================================================================== */

const KVOT_SRU = (() => {
  'use strict';

  const D = typeof KVOT_SRU_DATA === 'undefined' ? require('./sru-data.js') : KVOT_SRU_DATA;

  // ── Beskattningsperioderna ────────────────────────────────────────────────

  /*
    Perioden bestäms av när räkenskapsåret slutar, inte av vilket år det är.
    Skatteförfarandelagen delar kalenderåret i fyra delar efter räkenskaps-
    årets sista dag.
  */
  const PERIODER = Object.freeze([
    { p: 'P1', fran: '01-01', till: '04-30', text: '1 januari – 30 april', kort: 'jan–apr' },
    { p: 'P2', fran: '05-01', till: '06-30', text: '1 maj – 30 juni', kort: 'maj–juni' },
    { p: 'P3', fran: '07-01', till: '08-31', text: '1 juli – 31 augusti', kort: 'juli–aug' },
    { p: 'P4', fran: '09-01', till: '12-31', text: '1 september – 31 december', kort: 'sep–dec' },
  ]);

  /**
   * Beskattningsperioden för ett räkenskapsår.
   *
   * @param {string} sistaDagen - ÅÅÅÅ-MM-DD
   * @returns {string} till exempel 2026P2, eller '' om datumet inte går att läsa
   */
  function periodFor(sistaDagen) {
    const m = /^(\d{4})-(\d{2}-\d{2})$/.exec(String(sistaDagen || '').trim());
    if (!m) return '';
    const del = PERIODER.find(x => m[2] >= x.fran && m[2] <= x.till);
    return del ? m[1] + del.p : '';
  }

  /** Perioden ett antal steg senare; ett negativt antal är tidigare. */
  function stega(period, antal) {
    const m = /^(\d{4})P([1-4])$/.exec(period || '');
    if (!m) return '';
    const n = Number(m[1]) * 4 + Number(m[2]) - 1 + antal;
    return `${Math.floor(n / 4)}P${(n % 4) + 1}`;
  }

  /**
   * Datumen Skatteverket har publicerat för en period.
   *
   * @param {string} period
   * @returns {Object|null} { test, produktion, fysisk, juridisk }: när test-
   *   ingången och inlämningen öppnar och sista dag att lämna, för en fysisk
   *   person (Inkomstdeklaration 1) och en juridisk. null när perioden inte
   *   står i någon av utgåvorna.
   */
  function tider(period) {
    const rad = D.PERIODER.find(p => p[0] === period);
    return rad ? { test: rad[1], produktion: rad[2], fysisk: rad[3], juridisk: rad[4] } : null;
  }

  // ── Utgåvorna ─────────────────────────────────────────────────────────────

  /*
    Skatteverket ger ut fältkoderna en gång om året, och en utgåva gäller i
    fyra perioder: 2026P4 till och med 2027P3. Datafilen har varje utgåva som
    en ändring av den före; här blir de hela.
  */
  const SIDOR = [[/^Tillgångar/, 'T'], [/^Eget kapital och skulder/, 'S'], [/^Resultaträkning/, 'R'],
    [/^Skattemässiga justeringar/, 'J'], [/^(Övriga uppgifter|Upplysningar)/, '']];

  function byggBlankett(namn, skv, rader, forra) {
    const om = D.BESKRIVNING[namn] || { titel: '', om: '', vem: 'bada' };
    const rubriker = D.RUBRIKER[namn] || {};
    const grupper = D.GRUPPER[namn] || {};
    const andraKolumnen = new Map(Object.entries(D.KOLUMNPAR[namn] || {}).map(([a, b]) => [b, a]));
    let sida = '';
    const falt = rader.map(rad => {
      const f = typeof rad === 'string' ? forra.get(rad) : rad;
      const [kod, punkt = '', text = '', typ = '', tecken = '', obl = 0, regel = ''] = f;
      const rubrik = rubriker[kod] || '';
      if (rubrik) {
        const traff = SIDOR.find(([uttryck]) => uttryck.test(rubrik));
        if (traff) sida = traff[1];
      }
      const bas = /^(\d+(?:\.\d+)?)[a-g]$/.exec(punkt);
      return {
        kod, punkt, text, typ, tecken, obl: !!obl, regel, rubrik, sida,
        grupp: bas ? grupper[bas[1]] || '' : '', bas: bas ? bas[1] : '',
        /* INK3R:s andra kolumn, "som ska tas upp/dras av": koden i den första. */
        forsta: andraKolumnen.get(kod) || '',
      };
    });
    const avKod = new Map(falt.map(f => [f.kod, f]));
    for (const f of falt) {
      /* Ja och Nej på samma fråga: två kryssrutor som utesluter varandra. */
      const m = /^!(\d{4})$/.exec(f.regel);
      const andra = m && avKod.get(m[1]);
      if (andra && f.typ === 'Str_X' && andra.typ === 'Str_X') {
        const svar = /(?:: | - )(Ja|Nej)$/.exec(f.text);
        f.par = andra.kod;
        f.svar = svar ? svar[1] : '';
        f.fraga = svar ? f.text.slice(0, -svar[0].length) : f.text;
      }
    }
    return Object.freeze({ namn, skv, titel: om.titel, om: om.om, vem: om.vem, falt, avKod, rader });
  }

  const utgavor = [];
  function allaUtgavor() {
    if (utgavor.length) return utgavor;
    let fore = new Map();
    let rakader = new Map();
    for (const { id, blanketter } of D.UTGAVOR) {
      const nu = new Map(fore);
      const ra = new Map(rakader);
      for (const [namn, [skv, rader]] of Object.entries(blanketter)) {
        const forra = rakader.get(namn) || new Map();
        nu.set(namn, byggBlankett(namn, skv, rader, forra));
        ra.set(namn, new Map(rader.map(r => (typeof r === 'string' ? [r, forra.get(r)] : [r[0], r]))));
      }
      utgavor.push({ id, till: stega(id, 3), blanketter: nu });
      fore = nu;
      rakader = ra;
    }
    return utgavor;
  }

  /**
   * Utgåvan en period hör till.
   *
   * @param {string} [period] - utan period gäller den senaste utgåvan
   * @returns {{id: string, till: string, exakt: boolean}} exakt är falskt för
   *   en period före den första eller efter den sista utgåvan; då är det den
   *   närmaste som svarar
   */
  function utgavaFor(period) {
    const alla = allaUtgavor();
    const p = period || alla[alla.length - 1].id;
    let vald = alla[0];
    for (const u of alla) if (u.id <= p) vald = u;
    return { id: vald.id, till: vald.till, exakt: p >= vald.id && p <= vald.till };
  }

  function blankettkarta(period) {
    const id = utgavaFor(period).id;
    return allaUtgavor().find(u => u.id === id).blanketter;
  }

  /** Blanketterna i utgåvan, i bokstavsordning. */
  function blanketter(period) {
    return [...blankettkarta(period).keys()].sort((a, b) => a.localeCompare(b, 'sv', { numeric: true }));
  }

  /**
   * En blankett: { namn, skv, titel, om, vem, falt, avKod }, eller null.
   *
   * Ett fält är { kod, punkt, text, typ, tecken, obl, regel, rubrik, grupp,
   * sida, forsta }. sida är T för tillgångar, S för eget kapital och skulder,
   * R för resultaträkningen och J för skattemässiga justeringar.
   */
  function blankett(namn, period) { return blankettkarta(period).get(namn) || null; }

  /** Fältets rad på blanketten, eller null. */
  function faltkod(namn, kod, period) {
    const b = blankett(namn, period);
    return (b && b.avKod.get(String(kod))) || null;
  }

  /** Vad blanketten heter, vad den innehåller och vem som lämnar den. */
  function beskrivning(namn) { return D.BESKRIVNING[namn] || null; }

  /** Inlämningen: dess blanketter, räkenskapsschema och BAS-tabell. */
  function deklaration(id) { return D.DEKLARATIONER.find(d => d.id === id) || null; }

  /**
   * Perioderna att välja bland: de utgåvorna gäller för och tre år bakåt, den
   * senaste först, och räkenskapsårets egen om den ligger utanför.
   */
  function perioder(sistaDagen) {
    const alla = allaUtgavor();
    const ut = [];
    for (let p = alla[alla.length - 1].till; p >= stega(alla[0].id, -12); p = stega(p, -1)) ut.push(p);
    const egen = periodFor(sistaDagen);
    if (egen && !ut.includes(egen)) ut.push(egen);
    return ut.sort().reverse();
  }

  // ── Person- och organisationsnummer ───────────────────────────────────────

  /** Stämmer kontrollsiffran? Luhn-algoritmen över de tio sista siffrorna. */
  function kontrollsiffra(tio) {
    let summa = 0;
    for (let i = 0; i < 10; i++) {
      const n = Number(tio[i]) * (i % 2 ? 1 : 2);
      summa += n > 9 ? n - 9 : n;
    }
    return summa % 10 === 0;
  }

  const datumFinns = (ar, manad, dag) => {
    const d = new Date(Date.UTC(ar, manad - 1, dag));
    d.setUTCFullYear(ar);
    return d.getUTCMonth() === manad - 1 && d.getUTCDate() === dag;
  };

  /**
   * Tolka ett person-, samordnings- eller organisationsnummer.
   *
   * Filen vill ha tolv siffror: 16 först för en juridisk person, födelse-
   * seklet för en fysisk. Ett organisationsnummer känns igen på att tredje
   * och fjärde siffran är minst 20, vilket ingen månad är. Med två siffror
   * för året gäller det senaste år som passar, och ett plustecken i stället
   * för bindestreck säger att personen har fyllt hundra.
   *
   *   111111-1116 → 201111111116     030910+1416 → 190309101416
   *   640823-3234 → 196408233234     556000-0100 → 165560000100
   *
   * @param {string} text
   * @param {Date} [idag]
   * @returns {{id: string, slag: string, fel: string}} slag är 'org',
   *   'person', 'samordning', 'dodsbo' eller ''. id är '' när numret inte har
   *   rätt form, men ifyllt när bara kontrollsiffran är fel.
   */
  function nummer(text, idag = new Date()) {
    let ren = String(text ?? '').replace(/[\s\u00a0]/g, '').replace(/[–—−]/g, '-');
    if (!ren) return { id: '', slag: '', fel: 'numret saknas' };
    /* Momsregistreringsnumret är organisationsnumret med SE före och 01 efter. */
    const moms = /^SE(\d{10})01$/i.exec(ren);
    if (moms) ren = moms[1];
    const m = /^(\d{2})?(\d{6})([-+]?)(\d{4})$/.exec(ren);
    if (!m) {
      return { id: '', slag: '', fel: 'numret ska ha tio eller tolv siffror, som 556000-0100' };
    }
    const tio = m[2] + m[4];
    const org = Number(tio.slice(2, 4)) >= 20;
    let sekel = m[1] || '';
    let slag = 'org';
    if (sekel === '16' || (!sekel && org)) {
      if (!org) return { id: '', slag: '', fel: '16 står först bara i ett organisationsnummer' };
      sekel = '16';
      /* Dödsbon har nummer som börjar på 1, det gemensamma distriktet på 3. */
      if (/^[13]/.test(tio)) slag = 'dodsbo';
    } else {
      if (org) return { id: '', slag: '', fel: 'ett organisationsnummer skrivs med 16 först' };
      const yy = Number(tio.slice(0, 2));
      const manad = Number(tio.slice(2, 4));
      const dag = Number(tio.slice(4, 6));
      slag = dag > 60 ? 'samordning' : 'person';
      const fodd = dag > 60 ? dag - 60 : dag;
      if (!sekel) {
        const nu = Date.UTC(idag.getFullYear(), idag.getMonth(), idag.getDate());
        let ar = 2000 + yy;
        if (Date.UTC(ar, manad - 1, fodd) > nu) ar -= 100;
        if (m[3] === '+') ar -= 100;
        sekel = String(ar).slice(0, 2);
      }
      if (!/^(18|19|20)$/.test(sekel)) {
        return { id: '', slag: '', fel: 'numret ska börja med 16, 18, 19 eller 20' };
      }
      if (!datumFinns(Number(sekel + tio.slice(0, 2)), manad, fodd)) {
        return { id: '', slag: '', fel: 'numret börjar inte med ett datum som finns' };
      }
    }
    return { id: sekel + tio, slag,
      fel: kontrollsiffra(tio) ? '' : 'kontrollsiffran, den sista, stämmer inte' };
  }

  /** Numret med tolv siffror; siffrorna som de är när de inte går att tolka. */
  function identitet(text) {
    return nummer(text).id || String(text ?? '').replace(/\D/g, '');
  }

  /** Tolv siffror som man läser dem: 556000-0100, 19640823-3234. */
  function visaNummer(id) {
    const s = String(id || '');
    if (!/^\d{12}$/.test(s)) return s;
    return s.startsWith('16') ? `${s.slice(2, 8)}-${s.slice(8)}` : `${s.slice(0, 8)}-${s.slice(8)}`;
  }

  // ── Tecknen ───────────────────────────────────────────────────────────────

  /* Tecken som ordbehandlare och telefoner sätter in av sig själva och som
     inte finns i ISO 8859-1, med det man menade. */
  const BYT = new Map(Object.entries({
    '–': '-', '—': '-', '−': '-', '‑': '-', '‘': "'", '’': "'", '‚': "'", '“': '"', '”': '"',
    '„': '"', '…': '...', '•': '-', '€': 'EUR', '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ',
    '\u200b': '', '\ufeff': '', '\t': ' ', '™': '(TM)',
  }));

  /**
   * Text för filen: ISO 8859-1, på en rad.
   *
   * @param {string} text
   * @returns {{text: string, frammande: string[]}} frammande är de tecken som
   *   varken finns i teckenuppsättningen eller har en motsvarighet
   */
  function filtext(text) {
    const frammande = [];
    let ut = '';
    for (const c of String(text ?? '').normalize('NFC').replace(/\r\n|[\r\n\u2028\u2029]/g, ' ')) {
      const byt = BYT.get(c);
      if (byt !== undefined) { ut += byt; continue; }
      const kod = c.codePointAt(0);
      if ((kod >= 0x20 && kod < 0x7f) || (kod >= 0xa0 && kod <= 0xff)) { ut += c; continue; }
      if (!frammande.includes(c)) frammande.push(c);
      ut += '?';
    }
    return { text: ut.replace(/ {2,}/g, ' ').trim(), frammande };
  }

  /** Filens byte. Text som gått genom filtext() ryms alltid. */
  function latin1(text) {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      const kod = text.charCodeAt(i);
      bytes[i] = kod <= 0xff ? kod : 0x3f;
    }
    return bytes;
  }

  /** Text ur en fil: ISO 8859-1 som föreskrivet, eller UTF-8 när den är det. */
  function avkoda(bytes) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }

  // ── Skriva filerna ────────────────────────────────────────────────────────

  const tva = (n) => String(n).padStart(2, '0');

  /** Datum och klockslag som filerna vill ha dem: ÅÅÅÅMMDD och TTMMSS. */
  function stampel(d = new Date()) {
    return { datum: `${d.getFullYear()}${tva(d.getMonth() + 1)}${tva(d.getDate())}`,
      tid: `${tva(d.getHours())}${tva(d.getMinutes())}${tva(d.getSeconds())}` };
  }

  /**
   * INFO.SRU — vem som skickar, och vilken datafil som följer.
   *
   * @param {Object} u - uppgiftslämnaren: { orgnr, namn, adress, postnr,
   *   postort, avdelning, kontakt, email, telefon, fax }, och datum och tid
   * @returns {string}
   */
  function infoSru(u) {
    const nu = stampel();
    const post = (namn, varde, max = 250) => {
      const text = filtext(varde).text.slice(0, max);
      return text ? `${namn} ${text}` : null;
    };
    return [
      '#DATABESKRIVNING_START',
      '#PRODUKT SRU',
      post('#MEDIAID', u.mediaid),
      `#SKAPAD ${u.datum || nu.datum} ${u.tid || nu.tid}`,
      '#PROGRAM kvot ab inkomstdeklaration.html',
      '#FILNAMN BLANKETTER.SRU',
      '#DATABESKRIVNING_SLUT',
      '#MEDIELEV_START',
      `#ORGNR ${identitet(u.orgnr)}`,
      `#NAMN ${filtext(u.namn).text.slice(0, 250)}`,
      post('#ADRESS', u.adress),
      `#POSTNR ${String(u.postnr || '').replace(/\D/g, '')}`,
      `#POSTORT ${filtext(u.postort).text.slice(0, 250)}`,
      post('#AVDELNING', u.avdelning),
      post('#KONTAKT', u.kontakt),
      post('#EMAIL', u.email),
      post('#TELEFON', u.telefon, 15),
      post('#FAX', u.fax, 15),
      '#MEDIELEV_SLUT',
    ].filter(Boolean).join('\r\n') + '\r\n';
  }

  /**
   * BLANKETTER.SRU — ett block per blankett.
   *
   * @param {Object[]} block - { namn, period, varden: Map(kod -> filvärde),
   *   ident: { orgnr, namn } }; ident är null när blanketten avser den
   *   deklarationen gäller
   * @param {Object} ident - den deklarationen avser: { orgnr, namn, datum, tid }
   * @returns {string}
   */
  function blanketterSru(block, ident) {
    const nu = stampel();
    const rader = [];
    for (const b of block) {
      if (!b.varden || !b.varden.size) continue;
      const vem = b.ident || ident;
      rader.push(`#BLANKETT ${b.namn}-${b.period}`);
      rader.push(`#IDENTITET ${identitet(vem.orgnr)} ${ident.datum || nu.datum} ${ident.tid || nu.tid}`);
      const namn = filtext(vem.namn).text.slice(0, 250);
      if (namn) rader.push(`#NAMN ${namn}`);
      /* Blankettens egen ordning, så att filen går att läsa bredvid pappret.
         En kod som inte finns på blanketten kommer sist. */
      const def = blankett(b.namn, b.period);
      const plats = new Map((def ? def.falt : []).map((f, i) => [f.kod, i]));
      const koder = [...b.varden.keys()]
        .sort((x, y) => (plats.get(x) ?? 9999) - (plats.get(y) ?? 9999));
      for (const kod of koder) rader.push(`#UPPGIFT ${kod} ${b.varden.get(kod)}`);
      rader.push('#BLANKETTSLUT');
    }
    rader.push('#FIL_SLUT');
    return rader.join('\r\n') + '\r\n';
  }

  /** Fritextbrevet på en rad: radbrytningar som \n och inga citattecken. */
  function brevtext(text) {
    return String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
      .map(rad => filtext(rad).text.replace(/"/g, "'")).join('\\n');
  }

  // ── Läsa filerna ──────────────────────────────────────────────────────────

  const somText = (indata) => (typeof indata === 'string' ? indata : avkoda(indata));

  /** Posterna i en SRU-fil som [namn, resten]. */
  function* poster(text) {
    for (const ra of text.split(/\r\n|\n|\r/)) {
      /* Också de här två delar rader, men inte poster. */
      const rad = ra.replace(/[\u2028\u2029]/g, ' ').trim();
      if (!rad) continue;
      const m = /^(\S+)\s*(.*)$/.exec(rad);
      yield [m[1].toUpperCase(), m[2]];
    }
  }

  /**
   * Vad är det för fil?
   *
   * @param {string} text
   * @returns {string} 'info', 'blanketter', 'utkast', 'sie' eller ''
   */
  function filslag(text) {
    const borjan = text.slice(0, 20000);
    if (/^\s*\{/.test(borjan)) return 'utkast';
    if (/^\s*#(DATABESKRIVNING_START|MEDIELEV_START)/m.test(borjan)) return 'info';
    if (/^\s*#BLANKETT\s/m.test(borjan)) return 'blanketter';
    if (/^\s*#(FLAGGA|SIETYP|KONTO|UB|IB|RES|VER|FNAMN)\b/m.test(borjan)) return 'sie';
    return '';
  }

  /**
   * Läs en BLANKETTER.SRU, den man själv skrivit eller en från ett annat
   * program. Varje block har sitt eget nummer: samma fil kan bära blanketter
   * för flera personer.
   *
   * @param {Uint8Array|string} indata
   * @returns {{block: Object[], fel: string[]}} ett block är { namn, period,
   *   orgnr, vem, varden: Map }
   */
  function lasBlanketterSru(indata) {
    const block = [];
    const fel = [];
    let nu = null;
    for (const [post, rest] of poster(somText(indata))) {
      switch (post) {
        case '#BLANKETT': {
          const m = /^([A-Z0-9]+)\s*-\s*(\d{4}P[1-4])$/.exec(rest.toUpperCase());
          nu = m ? { namn: m[1], period: m[2], orgnr: '', vem: '', varden: new Map() } : null;
          if (nu) block.push(nu);
          else fel.push(`Blankettypen "${rest}" går inte att tolka.`);
          break;
        }
        case '#IDENTITET': if (nu) nu.orgnr = rest.split(/\s+/)[0] || ''; break;
        case '#NAMN': if (nu) nu.vem = rest; break;
        case '#UPPGIFT': {
          const m = /^(\d{2,4})(?:\s+(.*))?$/.exec(rest);
          if (!nu) { fel.push(`En uppgift står utanför blankettblocken: ${rest}`); break; }
          if (!m) { fel.push(`Fältkoden i "${rest}" går inte att tolka.`); break; }
          if (nu.varden.has(m[1])) {
            fel.push(`${nu.namn} har fältkoden ${m[1]} två gånger. Den första gäller.`);
            break;
          }
          nu.varden.set(m[1], m[2] || '');
          break;
        }
        case '#BLANKETTSLUT': nu = null; break;
        case '#SYSTEMINFO': case '#FIL_SLUT': break;
        default: if (post[0] === '#') fel.push(`Okänd post ${post}.`);
      }
    }
    if (!block.length) fel.push('Filen innehåller inga blankettblock.');
    return { block, fel };
  }

  const INFOPOSTER = { '#ORGNR': 'orgnr', '#NAMN': 'namn', '#ADRESS': 'adress', '#POSTNR': 'postnr',
    '#POSTORT': 'postort', '#AVDELNING': 'avdelning', '#KONTAKT': 'kontakt', '#EMAIL': 'email',
    '#TELEFON': 'telefon' };

  /** Uppgiftslämnaren ur en INFO.SRU. */
  function lasInfoSru(indata) {
    const ut = {};
    for (const [post, rest] of poster(somText(indata))) {
      if (INFOPOSTER[post] && rest) ut[INFOPOSTER[post]] = rest;
    }
    return ut;
  }

  return {
    PERIODER, periodFor, stega, tider, perioder,
    utgavaFor, blanketter, blankett, faltkod, beskrivning, deklaration,
    nummer, identitet, visaNummer,
    filtext, latin1, avkoda, stampel, infoSru, blanketterSru, brevtext,
    filslag, lasBlanketterSru, lasInfoSru,
  };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU;
