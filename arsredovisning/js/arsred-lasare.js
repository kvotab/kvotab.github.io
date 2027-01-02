/* ==========================================================================
   arsred-lasare.js — vad en tidigare årsredovisning kan bidra med

   En SIE-fil bär siffror. Den bär inte verksamhetsbeskrivningen, sätet,
   avskrivningstiderna, vilka som skriver under eller de äldre årens tal i
   flerårsöversikten. Allt det stod i förra årets årsredovisning.

   Tre format läses:

     iXBRL   Exakt. Uppgifterna hämtas ur taggarna, och åren skiljs åt av sina
             kontexter och inte av var i filen de står.
     docx    Tolkat. Texten läses ur word/document.xml, med tabellcellerna
             åtskilda så att flerårsöversikten går att läsa som en tabell.
     pdf     Tolkat, och sämst. En PDF vet inget om tabeller. Bitar på samma
             höjd blir en rad, och glappen mellan dem avgör vad som är ett
             mellanslag och vad som är en ny kolumn.

   Den här filen läser och föreslår. Den rör inte sidan, och fyller inte i
   något: det gör arsred-tidigare.js, när någon sagt till.
   ========================================================================== */

const KVOT_ARSRED_LASARE = (() => {
  'use strict';

  const B = KVOT_ARSRED_BYGG;
  const T = KVOT_ARSRED_TAXONOMI;

  /** Ett fel i filen, sagt så att den som valt den förstår det. */
  class Lasfel extends Error {}

  // ── Zip ───────────────────────────────────────────────────────────────────

  const STORST = 64 * 1024 * 1024;

  /**
   * Filerna i en zip. Ingen av dem packas upp förrän den läses.
   *
   * @param {Uint8Array} bytes
   * @returns {{namn: string, las: Function}[]} las() ger innehållet
   */
  function zipfiler(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const trasig = () => new Lasfel('Zip-filen är skadad.');
    /* Slutposten ligger sist och kan följas av en kommentar, så den söks
       bakifrån. */
    let slut = -1;
    for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 65558; i--) {
      if (view.getUint32(i, true) === 0x06054b50) { slut = i; break; }
    }
    if (slut < 0) throw new Lasfel('Filen är inte en zip-fil.');

    const ut = [];
    let at = view.getUint32(slut + 16, true);
    for (let i = view.getUint16(slut + 10, true); i > 0; i--) {
      if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw trasig();
      const metod = view.getUint16(at + 10, true);
      const packad = view.getUint32(at + 20, true);
      const namnlangd = view.getUint16(at + 28, true);
      const lokal = view.getUint32(at + 42, true);
      const namn = new TextDecoder('utf-8').decode(bytes.subarray(at + 46, at + 46 + namnlangd));
      ut.push({ namn, las: () => packaUpp(lokal, packad, metod) });
      at += 46 + namnlangd + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }

    async function packaUpp(lokal, packad, metod) {
      if (lokal + 30 > bytes.length) throw trasig();
      /* De lokala huvudenas längder kan skilja sig från dem i katalogen. */
      const borjan = lokal + 30 + view.getUint16(lokal + 26, true) + view.getUint16(lokal + 28, true);
      const data = bytes.subarray(borjan, borjan + packad);
      if (data.length < packad) throw trasig();
      if (metod === 0) return data;
      if (metod !== 8) throw new Lasfel('Zip-filen är packad på ett sätt som sidan inte läser.');
      if (typeof DecompressionStream !== 'function') {
        throw new Lasfel('Webbläsaren är för gammal för att packa upp filen.');
      }
      const lasare = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const delar = [];
      let langd = 0;
      for (;;) {
        const { done, value } = await lasare.read().catch(() => { throw trasig(); });
        if (done) break;
        langd += value.length;
        /* En liten fil kan packas upp till vad som helst. */
        if (langd > STORST) { lasare.cancel(); throw new Lasfel('Filen är för stor uppackad.'); }
        delar.push(value);
      }
      const hel = new Uint8Array(langd);
      let plats = 0;
      for (const del of delar) { hel.set(del, plats); plats += del.length; }
      return hel;
    }
    return ut;
  }

  // ── De tre formaten till text ─────────────────────────────────────────────

  /**
   * Texten i en Word-fil. Styckena blir rader och tabellcellerna åtskiljs med
   * tabb.
   *
   * @param {Uint8Array} bytes
   * @returns {Promise<string>}
   */
  async function textFromDocx(bytes) {
    const del = zipfiler(bytes).find(fil => fil.namn === 'word/document.xml');
    if (!del) throw new Lasfel('Filen är inte ett Word-dokument.');
    const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(await del.las()), 'application/xml');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const rader = [];

    const stycke = (p) => {
      let text = '';
      for (const node of p.getElementsByTagNameNS(W, '*')) {
        if (node.localName === 't') text += node.textContent;
        else if (node.localName === 'tab') text += '\t';
        else if (node.localName === 'br' || node.localName === 'cr') text += '\n';
      }
      return text.replace(/[ \u00a0]+/g, ' ').trim();
    };

    for (const node of doc.documentElement.getElementsByTagNameNS(W, '*')) {
      if (node.localName === 'tbl') {
        /* Bara det som hör till just den här tabellen. En tabell inuti den
           kommer för sig. */
        const egna = (i, namn, inom) => [...i.getElementsByTagNameNS(W, namn)].filter(el => el.closest(`*|${inom}`) === i);
        for (const rad of egna(node, 'tr', 'tbl')) {
          rader.push(egna(rad, 'tc', 'tr').map(cell => egna(cell, 'p', 'tc').map(stycke).filter(Boolean).join(' ').replace(/\s+/g, ' ')).join('\t'));
        }
      } else if (node.localName === 'p' && !node.closest('*|tbl')) {
        const text = stycke(node);
        if (text) rader.push(text);
      }
    }
    return rader.join('\n');
  }

  const IX = ['http://www.xbrl.org/2013/inlineXBRL', 'http://www.xbrl.org/2008/inlineXBRL'];
  const XBRLI = 'http://www.xbrl.org/2003/instance';
  const BLOCK = new Set(['p', 'div', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

  /** ”se-gen-base:Tillgangar” utan sitt förled. */
  const lokalt = (qname) => String(qname || '').split(':').pop();

  /** Texten i ett faktum, med sina radbrytningar och utan det som undantagits. */
  function faktatext(el, fortsattningar) {
    let text = '';
    const ga = (node) => {
      for (const barn of node.childNodes) {
        if (barn.nodeType === 3) { text += barn.data.replace(/\s+/g, ' '); continue; }
        if (barn.nodeType !== 1 || (IX.includes(barn.namespaceURI) && barn.localName === 'exclude')) continue;
        if (barn.localName === 'br') { text += '\n'; continue; }
        ga(barn);
        if (BLOCK.has(barn.localName)) text += '\n';
      }
    };
    /* Ett långt faktum kan vara delat i flera bitar. */
    const sedda = new Set();
    for (let del = el; del && !sedda.has(del); del = fortsattningar.get(del.getAttribute('continuedAt'))) {
      sedda.add(del);
      ga(del);
    }
    return text.split('\n').map(rad => rad.replace(/ +/g, ' ').trim()).join('\n').replace(/\n{2,}/g, '\n').trim();
  }

  /**
   * Talet i ett taggat belopp, utan sin skala och sitt tecken.
   *
   * Texten är skriven för en läsare, 7 773 000 eller 1,234.50. Formatet säger
   * vilket tecken som är decimaltecken.
   *
   * @param {string} text
   * @param {string} format - taggens format
   * @returns {number} NaN när texten inte är ett tal
   */
  function skrivetTal(text, format) {
    const slag = lokalt(format).toLowerCase().replace(/-/g, '');
    let ren = String(text || '').replace(/[\s\u00a0\u202f\u2009']/g, '').replace(/[\u2212\u2013\u2014]/g, '-');
    if (/^(fixedzero|zerodash|numdash)$/.test(slag)) ren = '0';
    else if (/comma(decimal)?$/.test(slag)) ren = ren.replace(/\./g, '').replace(',', '.');
    else if (/dot(decimal)?$/.test(slag)) ren = ren.replace(/,/g, '');
    else ren = ren.lastIndexOf(',') > ren.lastIndexOf('.') ? ren.replace(/\./g, '').replace(',', '.') : ren.replace(/,/g, '');
    return /^-?\d+(\.\d+)?$/.test(ren) ? Number(ren) : NaN;
  }

  /**
   * De taggade uppgifterna i en iXBRL-handling.
   *
   * @param {Document} doc
   * @returns {{fakta: Object[], perioder: Map}} fakta: { el, namn, kontext, text,
   *   varde, tupel, grupp }, i den ordning de står; perioder: kontext -> { from, tom }
   */
  function faktaUr(doc) {
    const elements = (local) => IX.flatMap(ns => [...doc.getElementsByTagNameNS(ns, local)]);
    const fortsattningar = new Map(elements('continuation').map(el => [el.getAttribute('id'), el]));
    const grupper = new Map(elements('tuple').map(el => [el.getAttribute('tupleID'), lokalt(el.getAttribute('name'))]));
    const fakta = IX.flatMap(ns => [...doc.getElementsByTagNameNS(ns, '*')])
      .filter(el => el.localName === 'nonNumeric' || el.localName === 'nonFraction')
      .map(el => {
        const text = faktatext(el, fortsattningar);
        let varde;
        if (el.localName === 'nonFraction') {
          const ren = text.replace(/^[-–\u2212(]\s*|\)$/g, '');
          varde = skrivetTal(ren, el.getAttribute('format'));
          if (Number.isNaN(varde)) varde = B.tal(ren);
          if (/^[-–]?$/.test(text)) varde = 0;
          if (varde !== undefined && !Number.isNaN(varde)) {
            varde *= 10 ** Number(el.getAttribute('scale') || 0) * (el.getAttribute('sign') === '-' ? -1 : 1);
          }
        }
        const tupel = el.getAttribute('tupleRef') || '';
        return { el, namn: lokalt(el.getAttribute('name')), kontext: el.getAttribute('contextRef') || '', text, varde,
                 tupel, grupp: grupper.get(tupel) || '' };
      });

    const perioder = new Map();
    for (const kontext of doc.getElementsByTagNameNS(XBRLI, 'context')) {
      const dag = (local) => {
        const el = kontext.getElementsByTagNameNS(XBRLI, local)[0];
        return el ? el.textContent.trim().slice(0, 10) : '';
      };
      const tom = dag('endDate') || dag('instant');
      if (tom) perioder.set(kontext.getAttribute('id'), { from: dag('startDate'), tom });
    }
    return { fakta, perioder };
  }

  /** Texten och de taggade uppgifterna i en iXBRL-handling. */
  function textFromIxbrl(xhtml) {
    const doc = new DOMParser().parseFromString(xhtml, 'application/xhtml+xml');
    if (doc.getElementsByTagName('parsererror')[0]) throw new Lasfel('Filen går inte att läsa: den är inte giltig XHTML.');
    const { fakta: alla, perioder } = faktaUr(doc);
    const fakta = alla.filter(faktum => faktum.namn);
    if (!fakta.length) throw new Lasfel('Filen har inga taggade uppgifter. Är det en årsredovisning i formatet iXBRL?');
    const text = KVOT_ARSRED_EXPORT.blocksFromIxbrl(xhtml).blocks
      .map(b => (b.type === 'table'
        ? b.head.concat(b.rows).map(rad => rad.celler.map(c => c.text.replace(/\n/g, ' ')).join('\t')).join('\n')
        : b.text || (b.rader || []).map(r => r.text).join('\n') || b.namn || ''))
      .filter(Boolean).join('\n\n');
    return { text, fakta, perioder };
  }

  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const PDFJS_INTEGRITY = 'sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==';

  /**
   * Raderna på en PDF-sida, ur dess lösryckta bitar.
   *
   * @param {{str: string, x: number, y: number, bredd: number, grad: number}[]} bitar
   * @returns {string[]}
   */
  function raderUr(bitar) {
    const rader = [];
    for (const bit of [...bitar].sort((a, b) => b.y - a.y)) {
      const rad = rader[rader.length - 1];
      /* Halvfet och vanlig text på samma rad kan ligga en hårsmån isär. */
      if (rad && rad.y - bit.y < Math.max(1.5, bit.grad * 0.3)) rad.bitar.push(bit);
      else rader.push({ y: bit.y, bitar: [bit] });
    }
    return rader.map(({ bitar: rad }) => {
      let text = '';
      let slut = null;
      for (const bit of rad.sort((a, b) => a.x - b.x)) {
        const glapp = slut === null ? 0 : (bit.x - slut) / (bit.grad || 10);
        /* Ett mellanslag är en fjärdedels bokstavshöjd. Är glappet bredare än
           en hel är det en ny kolumn. */
        text += (slut === null || glapp < 0.12 ? '' : glapp < 1 ? ' ' : '\t') + bit.str;
        slut = bit.x + bit.bredd;
      }
      return text.replace(/[ \u00a0]+/g, ' ').replace(/ ?\t[ \t]*/g, '\t').trim();
    }).filter(Boolean);
  }

  /** Texten i en PDF, rad för rad. */
  async function textFromPdf(bytes) {
    try {
      await KVOT_ARSRED_SIDA.skript(PDFJS + 'pdf.min.js', PDFJS_INTEGRITY);
    } catch (error) {
      ignoreFailure('arsred-lasare.pdfjs', error);
      throw new Lasfel('PDF-läsaren gick inte att hämta från nätet. iXBRL- och Word-filer läses utan den.');
    }
    const pdfjs = window.pdfjsLib;
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    let doc;
    try { doc = await pdfjs.getDocument({ data: bytes }).promise; }
    catch (error) {
      ignoreFailure('arsred-lasare.pdf', error);
      throw new Lasfel(error && error.name === 'PasswordException' ? 'PDF-filen har ett lösenord. Spara den utan och försök igen.'
        : 'PDF-filen går inte att läsa.');
    }
    const sidor = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const { items } = await (await doc.getPage(i)).getTextContent();
      sidor.push(raderUr(items.filter(item => item.str && item.str.trim()).map(item => ({
        str: item.str, x: item.transform[4], y: item.transform[5], bredd: item.width || 0,
        grad: Math.hypot(item.transform[2], item.transform[3]) || 10,
      }))).join('\n'));
    }
    doc.destroy();
    const text = sidor.join('\n');
    if (text.trim().length < 40) throw new Lasfel('PDF-filen har ingen text. Den är förmodligen inskannad, och bilder går inte att läsa.');
    return text;
  }

  /**
   * Läs en tidigare årsredovisning.
   *
   * @param {File} fil
   * @returns {Promise<{slag: string, text: string, fakta: Object[], perioder: Map}>}
   */
  async function las(fil) {
    const bytes = new Uint8Array(await fil.arrayBuffer());
    if (/\.(xhtml|html?|xml)$/i.test(fil.name)) return { slag: 'iXBRL', ...textFromIxbrl(new TextDecoder('utf-8').decode(bytes)) };
    const tolkad = { fakta: [], perioder: new Map() };
    if (/\.docx$/i.test(fil.name)) return { slag: 'Word', text: await textFromDocx(bytes), ...tolkad };
    if (/\.pdf$/i.test(fil.name)) return { slag: 'PDF', text: await textFromPdf(bytes), ...tolkad };
    throw new Lasfel(/\.doc$/i.test(fil.name) ? 'Det äldre Word-formatet .doc läses inte. Spara filen som .docx.'
      : 'Sidan läser årsredovisningar som iXBRL (.xhtml), Word (.docx) och PDF.');
  }

  // ── Ur texten ─────────────────────────────────────────────────────────────

  /*
    Var ett avsnitt tar slut när källan inte är taggad. En tomrad räcker inte:
    Word-filer skiljer ofta styckena åt med bara ett radbyte, och då löpte
    redovisningsprinciperna vidare ned i underskriften. Mönstren är de rubriker
    en årsredovisning byter avsnitt vid, och en rad med tabb i, som är en
    tabellrad och alltså aldrig löpande text.
  */
  const AVSNITTSSLUT = new RegExp('\\n(?=(?:'
    + 'Not \\d|Noter|Underskrift|Fastställelse|Revisionsberättelse'
    + '|Resultaträkning|Balansräkning|Flerårsöversikt|Förändring(?:ar)? (?:av|i) eget kapital'
    + '|Resultatdisposition|Förslag till|Förvaltningsberättelse|Allmänna upplysningar'
    + '|Nyckeltalsdefinitioner|(?:Företaget|Bolaget) har sitt säte|Väsentliga händelser'
    + '|(?:Företagets|Bolagets) resultat och ställning|Avskrivning'
    + '|Tjänste- och entreprenaduppdrag|Bristande jämförbarhet'
    + '|[A-ZÅÄÖ][a-zåäöA-ZÅÄÖ\\- ]{1,30} (?:den )?\\d{1,4}[ -]'
    + '))|\\n[^\\n]*\\t|\\n\\s*\\n');

  /**
   * Texten mellan en rubrik och nästa avsnitt.
   *
   * @param {string} text
   * @param {string} rubrik - ett mönster
   * @param {string} [stopp] - ett eget slut, som mönster
   * @returns {string}
   */
  function avsnitt(text, rubrik, stopp) {
    const start = new RegExp(`(?:^|\\n)[^\\n\\t]{0,12}?(?:${rubrik})[ ]*:?\\s*`, 'i').exec(text);
    if (!start) return '';
    let resten = text.slice(start.index + start[0].length);
    for (const slut of [stopp && new RegExp(stopp, 'i').exec(resten), AVSNITTSSLUT.exec(resten)]) {
      if (slut) resten = resten.slice(0, Math.min(slut.index, resten.length));
    }
    return resten.replace(/\s+/g, ' ').trim();
  }

  /** Stycket som börjar med en fras, frasen inräknad. */
  function stycketFran(text, fras) {
    const start = text.indexOf(fras);
    if (start < 0) return '';
    const resten = text.slice(start);
    const slut = AVSNITTSSLUT.exec(resten.slice(fras.length));
    return (slut ? resten.slice(0, fras.length + slut.index) : resten).replace(/\s+/g, ' ').trim();
  }

  const celler = (text) => text.split('\n').map(rad => rad.split('\t').map(cell => cell.trim()));

  /** Stycket under tabellen med avskrivningstider, som inte har någon egen rubrik. */
  function underAvskrivningarna(text) {
    const rader = text.split('\n');
    let i = rader.findIndex(rad => /^Tillämpade avskrivningstider\s*:?\s*$/i.test(rad)) + 1;
    if (!i) return '';
    while (i < rader.length && (!rader[i].trim() || rader[i].includes('\t') || /^(År|Procent per år)$/i.test(rader[i].trim()))) i++;
    const resten = '\n' + rader.slice(i).join('\n');
    const slut = AVSNITTSSLUT.exec(resten);
    return (slut ? resten.slice(0, slut.index) : resten).replace(/\s+/g, ' ').trim();
  }

  /**
   * Organisationsnumren i en text, i den ordning de står.
   *
   * Ett personnummer har samma form, men en månad där ett bolag har minst 20.
   */
  function orgnummerI(text) {
    return [...new Set([...text.matchAll(/(^|[^\d-])(\d{2}[2-9]\d{3})\s?[-–\u2011]\s?(\d{4})(?![\d-])/g)].map(([, , a, b]) => `${a}-${b}`))]
      .filter(nummer => KVOT_ARSRED_RAD.luhn(nummer));
  }

  /**
   * Antalet aktier ur utdelningen och utdelningen per aktie.
   *
   * Beloppet per aktie är avrundat. Bara när ett enda antal ger det skrivna
   * beloppet är det ett svar.
   *
   * @param {string} text
   * @returns {number|undefined}
   */
  function antalAktier(text) {
    const traff = /\(\s*([\d \u00a0]+(?:[.,]\d+)?)\s*(?:kronor|kr) per aktie\s*\)([^\d]{0,40}([\d][\d \u00a0]*))?/i.exec(text);
    if (!traff || !traff[3]) return undefined;
    const per = B.tal(traff[1]);
    const summa = B.tal(traff[3]);
    if (!per || !summa) return undefined;
    const antal = Math.round(summa / per);
    const decimaler = (/[.,](\d+)\s*$/.exec(traff[1]) || ['', ''])[1].length;
    const stammer = (n) => n > 0 && Math.abs(summa / n - per) <= 0.5 * 10 ** -decimaler + 1e-9;
    if (Math.abs(antal * per - summa) < 1e-6) return antal;
    return stammer(antal) && !stammer(antal - 1) && !stammer(antal + 1) ? antal : undefined;
  }

  const ROLL = /\b(styrelseordförande|styrelseledamot|styrelsesuppleant|ordförande|ordinarie ledamot|ledamot|suppleant|verkställande direktör|vd|likvidator(?:ssuppleant)?)\b/i;
  const NAMN = /^[A-ZÅÄÖÉÜ][\wåäöéüÅÄÖÉÜ'’\-]*\.?(?:\s+(?:[A-ZÅÄÖÉÜ][\wåäöéüÅÄÖÉÜ'’\-]*\.?|von|af|de|van|der)){1,4}$/;
  const RUBRIKORD = /^(not|noter|fastställelse|revisor|vår revision|årsredovisning|underskrift|resultat|balans|bolag|företag|styrelsen|org)/i;

  /** ”Anna Maria af Ek” till tilltalsnamn och efternamn. */
  function delaNamn(namn) {
    const ord = namn.trim().split(/\s+/);
    let grans = ord.length - 1;
    while (grans > 1 && /^(von|af|de|van|der)$/i.test(ord[grans - 1])) grans--;
    return { tilltalsnamn: ord.slice(0, grans).join(' '), efternamn: ord.slice(grans).join(' ') };
  }

  const ORTSRAD = /^([A-ZÅÄÖ][a-zåäöA-ZÅÄÖ\- ]{1,30}?)[ ,]+(?:den[ ]+)?(?:\d{4}-\d{2}-\d{2}|\d{1,2}[ ]+(?:januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december))/;
  /* Det som kan stå före ett datum utan att vara en ort. */
  const INTE_ORT = /^(räkenskapsår|verksamhetsår|period|bokslut|balansdag|årsredovisning|årsstämma|stämma|not|sida|datum|den|per|från|till|för|org|upprättad|utskriven)/i;

  /**
   * Var årsredovisningen är undertecknad, och av vilka.
   *
   * Raden har en ort och ett datum. Fastställelseintyget kan ha en likadan, så
   * den med flest namn under sig gäller.
   *
   * @param {string} text
   * @returns {{ort: string, personer: Object[]}} personer: { tilltalsnamn, efternamn, roll }
   */
  function undertecknat(text) {
    const rader = celler(text);
    let bast = { ort: '', personer: [] };
    rader.forEach((rad, i) => {
      const [, ort] = ORTSRAD.exec(rad.find(Boolean) || '') || [];
      if (!ort || INTE_ORT.test(ort)) return;
      const personer = namnUnder(rader, i);
      if (!bast.ort || personer.length > bast.personer.length) bast = { ort: ort.trim(), personer };
    });
    return bast;
  }

  const underskrifter = (text) => undertecknat(text).personer;

  /** Namnen under en rad, ett per rad eller i kolumner, med rollen på samma rad eller raden under. */
  function namnUnder(rader, start) {
    const ut = [];
    for (let i = start + 1; i < rader.length && i < start + 24 && ut.length < 8; i++) {
      if (RUBRIKORD.test(rader[i][0])) break;
      rader[i].forEach((cell, kolumn) => {
        const roll = ROLL.exec(cell);
        const namn = (roll ? cell.slice(0, roll.index) : cell).replace(/[,\s]+$/, '');
        if (!NAMN.test(namn)) return;
        const under = (rader[i + 1] || [])[kolumn] || '';
        const text2 = roll ? cell.slice(roll.index) : ROLL.test(under) && !NAMN.test(under.replace(ROLL, '').trim()) ? under : '';
        ut.push({ ...delaNamn(namn), roll: text2.replace(/^./, c => c.toUpperCase()).replace(/^Vd$/i, 'Verkställande direktör') });
      });
    }
    return ut;
  }

  // ── Förslagen ─────────────────────────────────────────────────────────────

  const FLERAR = Object.freeze([
    ['netto', 'Nettoomsattning', 'Nettoomsättning', 'nettoomsättning'],
    ['resultat', 'ResultatEfterFinansiellaPoster', 'Resultat efter finansiella poster', 'resultat efter fin'],
    ['soliditet', 'Soliditet', 'Soliditet', 'soliditet'],
  ]);

  /* Fälten som hämtas som de står: [fält, vad det är, taggen]. */
  const TEXTER = Object.freeze([
    ['bygg-verksamhet', 'Allmänt om verksamheten', 'AllmantVerksamheten'],
    ['bygg-sate', 'Säte', 'ForetagetsSate'],
    ['bygg-principer', 'Redovisningsprinciper', 'RedovisningsVarderingsprinciper'],
    ['bygg-nyckeltal', 'Nyckeltalsdefinitioner', 'Nyckeltalsdefinitioner'],
    ['bygg-yttrande', 'Styrelsens yttrande om utdelningen', 'StyrelsensYttrandeVinstutdelning'],
    ['bygg-avskrivning-kommentar', 'Kommentar till avskrivningarna', 'AvskrivningarMateriellaAnlaggningstillgangarKommentar'],
    ['bygg-moderforetag', 'Moderföretag', 'NotUpplysningModerforetagKommentar'],
    ['bygg-kommentar-eget-kapital', 'Kommentar till eget kapital', 'ForandringEgetKapitalKommentar'],
    ['bygg-ort', 'Ort för underskriften', 'UndertecknandeArsredovisningOrt'],
  ]);

  const UR_TEXTEN = {
    'bygg-verksamhet': (text) => avsnitt(text, 'Allmänt om verksamheten|Information om verksamheten|Verksamhetens art och inriktning|Verksamheten',
      '(?:Företaget|Bolaget) har sitt säte|Väsentliga händelser|Flerårsöversikt'),
    'bygg-sate': (text) => ((/\b(?:har (?:sitt )?säte i|säte är|säte:)\s+([A-ZÅÄÖ][^.,\n\t]{1,40})/i.exec(text) || [])[1] || '').trim(),
    'bygg-principer': (text) => avsnitt(text, 'Allmänna upplysningar', 'Nyckeltalsdefinitioner')
      || avsnitt(text, 'Redovisnings- och värderingsprinciper|Redovisningsprinciper', 'Nyckeltalsdefinitioner'),
    'bygg-nyckeltal': (text) => avsnitt(text, 'Nyckeltalsdefinitioner|Definition(?:er)? av nyckeltal'),
    'bygg-yttrande': (text) => stycketFran(text, 'Styrelsen anser att förslaget är förenligt'),
    'bygg-avskrivning-kommentar': underAvskrivningarna,
    'bygg-moderforetag': (text) => avsnitt(text, 'Uppgift(?:er)? om moderföretag(?:et)?'),
    'bygg-ort': (text) => undertecknat(text).ort,
  };

  /** Året en handling gäller: ur taggarna, och annars ur försättsbladet. */
  function handlingensAr({ text, fakta, perioder }) {
    const sista = fakta.find(f => f.namn === 'RakenskapsarSistaDag');
    const ar = [...perioder.values()].filter(p => p.from);
    if (sista) {
      const hel = ar.find(p => p.tom === sista.text);
      return hel || { from: '', tom: sista.text };
    }
    if (ar.length) return ar.reduce((a, b) => (b.tom > a.tom ? b : a));
    const skrivet = /(\d{4}-\d{2}-\d{2})\s*(?:[–—-]|till och med|t\.?o\.?m\.?|till)\s*(\d{4}-\d{2}-\d{2})/i.exec(text);
    return skrivet ? { from: skrivet[1], tom: skrivet[2] } : null;
  }

  /**
   * Vad den tidigare årsredovisningen kan bidra med.
   *
   * @param {Object} handling - från las()
   * @param {Object} mal - vad sidan behöver:
   *   { orgnr, foretagsnamn, fg: {from, tom}, aldre: [{ index, from, tom }], avskrivning: [{ post, rubrik }] }
   * @returns {{rader: Object[], noteringar: string[], ar: Object|null, annat: boolean, osaker: boolean}}
   *   rader: { id, label, varde, kalla, exakt } eller, för underskrifterna, med personer;
   *   annat: filen gäller ett annat bolag; osaker: det går inte att säga vilket bolag den gäller
   */
  function foresla(handling, mal) {
    const { text, fakta, perioder } = handling;
    const rader = [];
    const noteringar = [];
    const ar = handlingensAr(handling);
    const lagg = (id, label, varde, kalla, exakt = false) => {
      if (varde === undefined || varde === null || String(varde).trim() === '') return;
      rader.push({ id, label, varde: String(varde), kalla, exakt });
    };

    /** Ett faktum för ett visst år, och annars det första. */
    const alla = (namn, tom) => fakta.filter(f => f.namn === namn && f.text !== ''
      && (!tom || (perioder.get(f.kontext) || {}).tom === tom));
    const faktum = (namn) => alla(namn, ar && ar.tom)[0] || alla(namn)[0];

    const { annat, osaker } = vems();
    if (ar && mal.fg && mal.fg.tom && ar.tom < mal.fg.tom) {
      noteringar.push(`Filen gäller räkenskapsåret som slutade ${ar.tom}. Förra året slutade ${mal.fg.tom}.`);
    }

    for (const [id, label, namn] of TEXTER) {
      const taggat = faktum(namn);
      if (taggat) lagg(id, label, taggat.text, 'taggat', true);
      else if (UR_TEXTEN[id]) lagg(id, label, UR_TEXTEN[id](text), 'ur texten');
    }

    const regel = /(huvudregeln|alternativregeln)/i.exec((faktum('RedovisningsprinciperTjansteOchEntreprenaduppdrag') || {}).text || '')
      || /fast pris[^.\n]{0,80}(huvudregeln|alternativregeln)/i.exec(text);
    if (regel) lagg('bygg-tjansteuppdrag', 'Uppdrag till fast pris', regel[1].toLowerCase(), fakta.length ? 'taggat' : 'ur texten', !!fakta.length);

    const rapport = faktum('FinansiellRapportList');
    if (rapport && /VerkstallandeDirektor/i.test(rapport.text)) lagg('bygg-avgivande', 'Avges av styrelsen och VD', 'vd', 'taggat', true);
    else if (!rapport && /Styrelsen och verkställande direktören[^.\n]{0,80}avger/i.test(text)) {
      lagg('bygg-avgivande', 'Avges av styrelsen och VD', 'vd', 'ur texten');
    }

    lagg('bygg-antal-aktier', 'Antal aktier', antalAktier(text), 'räknat ur kronor per aktie');
    flerar();
    anstallda();
    avskrivningstider();
    personer();
    return { rader, noteringar, ar, annat, osaker };

    /**
     * Gäller filen bolaget i bokföringen? Numret i taggarna avgör, och annars
     * namnet där. Saknas taggar söks båda i texten. Det första numret är
     * handlingens eget: en not om ett moder- eller dotterföretag har också ett.
     */
    function vems() {
      const siffror = (nummer) => String(nummer || '').replace(/\D/g, '').slice(-10);
      const eget = siffror(mal.orgnr);
      const namn = B.bolagsnamn(mal.foretagsnamn);
      const [nummer, kallas] = [faktum('Organisationsnummer'), faktum('ForetagetsNamn')].map(f => (f ? f.text : ''));
      const annans = (...vem) => {
        noteringar.push(`Filen gäller ${vem.filter(Boolean).join(', ')}, och inte bolaget i bokföringen.`);
        return { annat: true, osaker: false };
      };
      const oklart = (vad) => {
        noteringar.push(`${vad} Kontrollera att det är bolagets egen årsredovisning.`);
        return { annat: false, osaker: true };
      };
      const ratt = { annat: false, osaker: false };
      if (nummer && eget) return siffror(nummer) === eget ? ratt : annans(kallas, nummer);
      if (kallas && namn) return B.bolagsnamn(kallas) === namn ? ratt : annans(kallas, nummer);

      const numren = orgnummerI(text);
      const namnet = !!namn && ` ${B.bolagsnamn(text)} `.includes(` ${namn} `);
      if (eget && numren.length) {
        if (siffror(numren[0]) === eget) return ratt;
        if (numren.some(n => siffror(n) === eget)) return oklart(`Filen nämner ${numren[0]} före bolagets eget organisationsnummer.`);
        return namnet ? oklart(`Filen har organisationsnumret ${numren[0]}, och bolaget i bokföringen ${B.orgnummer(mal.orgnr)}.`) : annans(numren[0]);
      }
      return !namn || namnet ? ratt : oklart('Filen nämner inte bolaget i bokföringen.');
    }

    function flerar() {
      const behovs = (mal.aldre || []).filter(year => year.tom);
      if (!behovs.length) return;
      const etikett = (year) => KVOT_ARSRED_MODELL.periodEtikett(year);
      /* Ett år med bara nollor är ett år som ingen fyllde i. */
      const nollor = [];
      let funna = 0;
      const laggAr = (year, varden, kalla, exakt) => {
        if (!varden.length) return;
        if (varden.every(([, , v]) => !B.tal(v))) { nollor.push(etikett(year)); return; }
        funna++;
        for (const [del, label, v] of varden) lagg(`bygg-ar${year.index}-${del}`, `${etikett(year)}: ${label}`, v, kalla, exakt);
      };
      const omNollor = () => {
        if (nollor.length) noteringar.push(`I filens flerårsöversikt har ${nollor.join(' och ')} bara nollor. De hämtas inte.`);
      };
      for (const year of behovs) {
        laggAr(year, FLERAR.flatMap(([del, element, label]) => {
          const hit = alla(element, year.tom).find(f => Number.isFinite(f.varde));
          return hit ? [[del, label, del === 'soliditet' ? iProcent(hit) : tusental(hit.varde / 1000)]] : [];
        }), 'taggat', true);
      }
      if (funna || fakta.length) { omNollor(); return; }

      /* Ur texten. Kolumnen avgörs av årets namn och inte av sin plats, så en
         årsredovisning från ett annat år fungerar också. */
      const rad = celler(text);
      const arscell = (cell) => /^\d{4}(\/\d{2}(\d{2})?)?$/.test(cell);
      const huvud = rad.findIndex(cells => cells.filter(arscell).length >= 2);
      if (huvud < 0) {
        noteringar.push('Ingen flerårsöversikt hittades i filen. De äldre åren får skrivas in för hand.');
        return;
      }
      const varden = new Map();
      for (let i = huvud + 1; i < rad.length && varden.size < FLERAR.length; i++) {
        const cells = rad[i];
        if (!cells.some(Boolean)) continue;
        /* Ett stycke, eller en ny tabell: då är översikten slut. */
        if (cells.length < 2 || cells.filter(arscell).length >= 2) break;
        const traff = FLERAR.find(([del, , , borjan]) => !varden.has(del) && cells[0].toLowerCase().startsWith(borjan));
        if (traff) varden.set(traff[0], cells);
      }
      /* Rubrikradens första cell är ofta tom, och en PDF har inga tomma
         celler. Då räknas kolumnerna från höger. */
      const kolumner = rad[huvud];
      for (const year of behovs) {
        const namn = [etikett(year), `${year.from.slice(0, 4)}/${year.tom.slice(0, 4)}`, year.tom.slice(0, 4)];
        const at = kolumner.findIndex(cell => namn.includes(cell));
        if (at < 0) continue;
        laggAr(year, FLERAR.flatMap(([del, , label]) => {
          const cells = varden.get(del);
          const varde = cells && cells[cells.length - (kolumner.length - at)];
          return varde && Number.isFinite(B.tal(varde)) ? [[del, label, varde]] : [];
        }), 'flerårsöversikten', false);
      }
      omNollor();
      if (!funna && !nollor.length) {
        noteringar.push(`Filens flerårsöversikt visar ${kolumner.filter(arscell).join(', ')}. Inget av åren är ${
          behovs.map(etikett).join(' eller ')}, som fattas här.`);
      }
    }

    function anstallda() {
      if (!mal.fg || !mal.fg.tom) return;
      const vad = 'Medelantalet anställda, föregående år';
      const taggat = alla('MedelantaletAnstallda', mal.fg.tom)[0];
      if (taggat) { lagg('bygg-anstallda-fg', vad, taggat.text, 'taggat', true); return; }
      const rad = celler(text);
      const at = rad.findIndex(cells => cells.length >= 2 && /^Medelantal(et)? anställda/i.test(cells[0]));
      if (at < 0) return;
      /* Slutdatumet i kolumnens rubrik säger vilket år den gäller. Rubriken kan
         vara delad på två rader. En ensam rad med ett datum är rubrik bara när
         det finns en enda kolumn. */
      let kolumn = -1;
      for (let i = at - 1; i >= 0 && i >= at - 4 && kolumn < 0; i--) {
        if (rad[i].length < 2 && rad[at].length > 2) continue;
        const plats = rad[i].findIndex(cell => cell.includes(mal.fg.tom));
        if (plats >= 0) kolumn = rad[at].length - (rad[i].length - plats);
      }
      if (kolumn < 1 && ar && ar.tom === mal.fg.tom) kolumn = 1;
      const varde = kolumn > 0 ? rad[at][kolumn] : '';
      if (varde && Number.isFinite(B.tal(varde))) lagg('bygg-anstallda-fg', vad, varde, 'noten om anställda');
    }

    function avskrivningstider() {
      const etikett = (rubrik, del) => `${rubrik}: ${del === 'ar' ? 'avskrivningstid, år' : 'avskrivning, procent'}`;
      const rader2 = celler(text);
      for (const { post, rubrik } of mal.avskrivning || []) {
        const tupel = T.AVSKRIVNING.find(([p]) => p === post);
        /* Taggen är densamma för byggnader och inventarier. Gruppen den står i
           säger vilket det är. */
        const barn = (slut) => (tupel ? alla(tupel[2] + slut).filter(f => f.grupp === tupel[1]).map(f => f.text) : []);
        const ar2 = spann(barn('Nyttjandeperiod'));
        const procent = spann(barn('Avskrivningsprocent'));
        if (ar2 || procent) {
          const del = ar2 ? 'ar' : 'procent';
          lagg(`bygg-avskr-${del}-${post}`, etikett(rubrik, del), ar2 || procent, 'taggat', true);
          continue;
        }
        const galler = (cells) => cells[0].toLowerCase().startsWith(rubrik.toLowerCase());
        const rad = rader2.find(cells => galler(cells) && /\d\s*(år|%)/.test(cells.slice(1).join(' ') || cells[0]));
        const traff = rad && /(\d+(?:[,.]\d+)?(?:\s*[–-]\s*\d+(?:[,.]\d+)?)?)\s*(år|%)/.exec(rad.join(' '));
        if (traff) {
          const del = traff[2] === 'år' ? 'ar' : 'procent';
          lagg(`bygg-avskr-${del}-${post}`, etikett(rubrik, del), traff[1], 'ur texten');
          continue;
        }
        /* Enheten kan stå i kolumnens rubrik i stället: År, eller Procent per
           år. Har raden inte lika många celler går det inte att veta vilken
           kolumn talet hör till. */
        const enhet = (cell) => (/^(antal )?år$/i.test(cell) ? 'ar' : /^(procent|%)( per år)?$/i.test(cell) ? 'procent' : '');
        const huvud = rader2.findIndex(cells => cells.some(enhet));
        if (huvud < 0) continue;
        const kolumner = rader2[huvud].filter(Boolean);
        const celler2 = rader2.slice(huvud + 1, huvud + 24).find(galler);
        if (!celler2 || celler2.length !== kolumner.length + 1) continue;
        kolumner.forEach((kolumn, i) => {
          if (enhet(kolumn) && /^\d+([,.]\d+)?(\s*[–-]\s*\d+([,.]\d+)?)?$/.test(celler2[i + 1])) {
            lagg(`bygg-avskr-${enhet(kolumn)}-${post}`, etikett(rubrik, enhet(kolumn)), celler2[i + 1], 'ur texten');
          }
        });
      }
    }

    function personer() {
      const falt = { UnderskriftHandlingTilltalsnamn: 'tilltalsnamn', UnderskriftHandlingEfternamn: 'efternamn', UnderskriftHandlingRoll: 'roll' };
      const grupper = new Map();
      for (const f of fakta) {
        /* Revisorn skriver under med samma taggar, i en grupp för sig. */
        if (!f.tupel || !falt[f.namn] || /Revisor/i.test(f.grupp)) continue;
        if (!grupper.has(f.tupel)) grupper.set(f.tupel, { tilltalsnamn: '', efternamn: '', roll: '' });
        grupper.get(f.tupel)[falt[f.namn]] = f.text;
      }
      const taggade = [...grupper.values()].filter(p => p.efternamn);
      const folk = taggade.length ? taggade : underskrifter(text);
      if (!folk.length) return;
      rader.push({ id: 'underskrifter', label: 'Underskrifter', kalla: taggade.length ? 'taggat' : 'ur texten', exakt: !!taggade.length, personer: folk,
                   varde: folk.map(p => `${p.tilltalsnamn} ${p.efternamn}`.trim() + (p.roll ? ` (${p.roll})` : '')).join(', ') });
    }
  }

  const tusental = (v) => { const helt = Math.round(v); return (helt < 0 ? '-' : '') + B.belopp(helt); };

  const skala = (faktum) => Number(faktum.el.getAttribute('scale')) || 0;

  /* Soliditeten är taggad som ett förhållande, 0,915, och läses i procent.
     Somliga program taggar procenttalet. */
  const iProcent = (faktum) => String(Math.round(faktum.varde * (skala(faktum) < 0 || Math.abs(faktum.varde) <= 1 ? 1000 : 10)) / 10).replace('.', ',');

  /** Flera avskrivningstider i samma post: ”3” och ”10” blir ”3–10”. */
  function spann(varden) {
    const tal = [...new Set(varden.flatMap(text => (text.match(/\d+(?:[,.]\d+)?/g) || []).map(n => B.tal(n))))].sort((a, b) => a - b);
    const skriv = (n) => String(n).replace('.', ',');
    return !tal.length ? '' : tal.length === 1 ? skriv(tal[0]) : `${skriv(tal[0])}–${skriv(tal[tal.length - 1])}`;
  }

  // ── Jämförelsen med förra årets siffror ───────────────────────────────────

  /**
   * Skiljer sig jämförelseåret från det som stod i förra årets årsredovisning?
   *
   * @param {Object} handling - från las()
   * @param {string} tom - jämförelseårets sista dag
   * @param {Object} statements - från rakna()
   * @returns {{antal: number, olika: Object[]}|null} null när handlingen inte
   *   har några taggade belopp för året; olika: { namn, dar, har }
   */
  function jamfor({ fakta, perioder }, tom, statements) {
    /* Flerårsöversikten är i tusental. Räkningens egen rad är noggrannare. */
    const dar = new Map();
    for (const f of fakta) {
      if (f.tupel || !Number.isFinite(f.varde) || (perioder.get(f.kontext) || {}).tom !== tom) continue;
      if (!dar.has(f.namn) || skala(f) < skala(dar.get(f.namn))) dar.set(f.namn, f);
    }
    const rader = [...T.IS, ...T.BS].filter(row => !row.a);
    const namn = new Set(rader.map(row => row.n));
    if (![...dar.keys()].some(n => namn.has(n))) return null;
    const har = (n) => statements.isFg.get(n) ?? statements.bsFg.get(n) ?? 0;
    let antal = 0;
    const olika = [];
    for (const n of namn) {
      const f = dar.get(n);
      if (!f && !har(n)) continue;
      antal++;
      const v = f ? f.varde : 0;
      /* En krona hit eller dit är avrundningen. */
      if (Math.abs(v - har(n)) > (f ? Math.max(1, 0.5 * 10 ** skala(f)) : 1)) olika.push({ namn: n, dar: v, har: har(n) });
    }
    return { antal, olika };
  }

  return { Lasfel, las, foresla, jamfor, iProcent, skrivetTal, zipfiler, faktaUr, textFromDocx, textFromIxbrl, textFromPdf, raderUr,
           handlingensAr, antalAktier, underskrifter, delaNamn, avsnitt };
})();

/* Så att samma kod kan köras i Node för test. */
if (typeof module === 'object' && module.exports) module.exports = KVOT_ARSRED_LASARE;
