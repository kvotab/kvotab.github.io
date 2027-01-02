/* ==========================================================================
   sru-sie.js — läs bokföringen ur en SIE-fil

   SIE är det format svenska bokföringsprogram utbyter bokföring i
   (sie.se, SIE filformat utgåva 4C). Deklarationen behöver fyra saker ur den:

     vem och när     #ORGNR, #FNAMN, #FTYP, #RAR
     saldona         #UB för balanskonton och #RES för resultatkonton, för
                     räkenskapsåret och året före
     kontonamnen     #KONTO
     fältkoderna     #SRU, där företaget självt har sagt vart ett konto hör

   Saldona är debetpositiva: en tillgång och en kostnad är positiva, en skuld
   och en intäkt negativa. Verifikationerna läses inte.
   ========================================================================== */

const KVOT_SRU_SIE = (() => {
  'use strict';

  /* SIE föreskriver teckenuppsättningen PC8, det vill säga IBM:s kodsida 437,
     som webbläsaren inte kan avkoda. De låga 128 är ASCII; här är de höga. */
  const CP437 =
    'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';

  /* Byten för å, ä, ö, Å, Ä, Ö och é i de två teckenuppsättningarna. En del
     program skriver Windows-1252 trots att SIE föreskriver PC8. */
  const SVENSKA = {
    pc8: new Set([0x86, 0x84, 0x94, 0x8F, 0x8E, 0x99, 0x82]),
    windows: new Set([0xE5, 0xE4, 0xF6, 0xC5, 0xC4, 0xD6, 0xE9]),
  };

  /**
   * Avkoda filen. UTF-8 känns igen på sig själv; annars avgör vilken av de två
   * andra som ger flest svenska bokstäver, och PC8 vid lika.
   *
   * @param {Uint8Array} bytes
   * @returns {{text: string, kodning: string}}
   */
  function avkoda(bytes) {
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), kodning: 'UTF-8' };
    } catch {
      /* Inte UTF-8: då är det en av de två äldre. */
    }
    let pc8 = 0;
    let windows = 0;
    for (const b of bytes) {
      if (SVENSKA.pc8.has(b)) pc8++;
      else if (SVENSKA.windows.has(b)) windows++;
    }
    if (windows > pc8) {
      return { text: new TextDecoder('windows-1252').decode(bytes), kodning: 'Windows-1252' };
    }
    const delar = [];
    for (let i = 0; i < bytes.length; i += 8192) {
      let del = '';
      for (const b of bytes.subarray(i, i + 8192)) {
        del += b < 128 ? String.fromCharCode(b) : CP437[b - 128];
      }
      delar.push(del);
    }
    return { text: delar.join(''), kodning: 'PC8' };
  }

  /**
   * Dela en post i fält. Fält med mellanslag står inom citattecken, ett
   * citattecken inne i ett fält skrivs \", och en objektlista {…} är ett fält.
   *
   * @param {string} rad
   * @returns {string[]}
   */
  function falt(rad) {
    const ut = [];
    let i = 0;
    while (i < rad.length) {
      if (/\s/.test(rad[i])) { i++; continue; }
      let ord = '';
      if (rad[i] === '{') {
        const slut = rad.indexOf('}', i);
        const till = slut < 0 ? rad.length : slut + 1;
        ut.push(rad.slice(i, till));
        i = till;
        continue;
      }
      let citat = false;
      for (; i < rad.length; i++) {
        const c = rad[i];
        if (c === '\\' && rad[i + 1] === '"') { ord += '"'; i++; continue; }
        if (c === '"') { citat = !citat; continue; }
        if (!citat && (/\s/.test(c) || c === '{')) break;
        ord += c;
      }
      ut.push(ord);
    }
    return ut;
  }

  /** ÅÅÅÅMMDD blir ÅÅÅÅ-MM-DD; allt annat blir ''. */
  function datum(text) {
    const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(text || '').replace(/-/g, ''));
    return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
  }

  const ar = (falten) => {
    const fran = datum(falten[2]);
    const till = datum(falten[3]);
    return fran && till ? { fran, till } : null;
  };

  /**
   * Ett belopp. Decimaltecknet ska vara en punkt, men det finns program som
   * skriver ett komma, och som delar upp tusentalen.
   *
   * @returns {number} NaN när det inte går att läsa
   */
  function belopp(text) {
    const t = text.replace(/\s/g, '');
    if (!t) return NaN;
    if (/^[+-]?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
    if (/^[+-]?\d{1,3}(,\d{3})+\.\d{1,2}$/.test(t)) return Number(t.replace(/,/g, ''));
    return Number(/^[+-]?\d+,\d{1,2}$/.test(t) ? t.replace(',', '.') : t);
  }

  /**
   * Saldot i en post. "1 000.00" utan citattecken är två fält. Efter saldot får
   * det stå en kvantitet, så fälten hör ihop bara när det inte kan vara en:
   * kontot har ingen enhet, och fortsättningen har decimaler eller börjar på 0.
   *
   * @param {string[]} f - postens fält
   * @param {boolean} harEnhet - har kontot en enhet för kvantiteter (#ENHET)?
   * @returns {{text: string, delat: boolean}}
   */
  function saldot(f, harEnhet) {
    const [forst = '', ...resten] = f.slice(3);
    if (!harEnhet && /^[+-]?\d{1,3}$/.test(forst)) {
      let n = 0;
      while (/^\d{3}$/.test(resten[n])) n++;
      const grupper = resten.slice(0, /^\d{3}[.,]\d{1,2}$/.test(resten[n]) ? n + 1 : n);
      if (grupper.length > n || grupper.some(g => g[0] === '0')) return { text: [forst, ...grupper].join(' '), delat: true };
    }
    return { text: forst, delat: false };
  }

  /**
   * Läs filen.
   *
   * @param {string} text
   * @returns {Object} boken: { program, orgnr, namn, ftyp, kptyp, ar, forra,
   *   konton: Map, sru: Map, ub, ubForra, res, resForra, varningar, fel }.
   *   fel är '' när boken går att använda, annars vad som är fel med filen.
   */
  function las(text) {
    const bok = {
      program: '', orgnr: '', namn: '', ftyp: '', kptyp: '', valuta: '',
      ar: null, forra: null, omfattar: '',
      konton: new Map(), sru: new Map(),
      ub: new Map(), ubForra: new Map(), res: new Map(), resForra: new Map(),
      varningar: [], fel: '',
    };
    const ib = new Map();
    const enheter = new Set();
    /* Posterna vars belopp inte går att läsa, och ett belopp som är delat av mellanslag. */
    const olasta = [];
    let delat = '';
    let poster = 0;
    let verifikationer = 0;

    for (const ra of String(text).split(/\r\n|\n|\r/)) {
      const rad = ra.trim();
      if (rad[0] !== '#') continue;
      const post = /^#\S*/.exec(rad)[0].toUpperCase();
      if (post === '#VER') { verifikationer++; continue; }
      if (post === '#TRANS') continue;
      const f = falt(rad);
      switch (post) {
        case '#FLAGGA': case '#SIETYP': case '#FORMAT': case '#GEN': poster++; break;
        case '#PROGRAM': bok.program = f.slice(1).filter(Boolean).join(' '); break;
        case '#ORGNR': bok.orgnr = f[1] || ''; break;
        case '#FNAMN': bok.namn = f[1] || ''; break;
        case '#FTYP': bok.ftyp = (f[1] || '').toUpperCase(); break;
        case '#KPTYP': bok.kptyp = (f[1] || '').toUpperCase(); break;
        case '#VALUTA': bok.valuta = (f[1] || '').toUpperCase(); break;
        case '#OMFATTN': bok.omfattar = datum(f[1]); break;
        case '#RAR':
          if (f[1] === '0') bok.ar = ar(f);
          else if (f[1] === '-1') bok.forra = ar(f);
          break;
        case '#KONTO':
          poster++;
          if (f[1]) bok.konton.set(f[1], f[2] || '');
          break;
        case '#SRU':
          if (f[1] && /^\d{4}$/.test(f[2] || '')) {
            bok.sru.set(f[1], [...(bok.sru.get(f[1]) || []), f[2]]);
          }
          break;
        case '#ENHET': enheter.add(f[1]); break;
        case '#UB': case '#IB': case '#RES': {
          poster++;
          const mal = f[1] === '0'
            ? { '#UB': bok.ub, '#RES': bok.res, '#IB': ib }[post]
            : f[1] === '-1' ? { '#UB': bok.ubForra, '#RES': bok.resForra }[post] : null;
          /* Med en objektlista är det saldot för en del av kontot. */
          if (!mal || (f[3] || '')[0] === '{') break;
          const s = saldot(f, enheter.has(f[2]));
          const saldo = belopp(s.text);
          if (!f[2] || !Number.isFinite(saldo)) { olasta.push(rad.slice(0, 60)); break; }
          if (s.delat) delat = delat || s.text;
          mal.set(f[2], saldo);
          break;
        }
        default: break;
      }
    }

    /* Årets ingående balans är förra årets utgående. Den används för konton
       som saknar #UB -1, vilket alla gör när filen bara omfattar ett år. */
    for (const [konto, saldo] of ib) {
      if (!bok.ubForra.has(konto)) bok.ubForra.set(konto, saldo);
    }

    if (!poster && !verifikationer) {
      bok.fel = 'Filen ser inte ut som en SIE-fil. Exportera bokföringen som SIE, '
        + 'typ 1 eller 4, ur bokföringsprogrammet.';
    } else if (!bok.ub.size && !bok.res.size) {
      bok.fel = verifikationer
        ? 'Filen har verifikationer men inga saldon. Det är en fil för import mellan program '
          + '(SIE 4I). Exportera i stället årets bokföring med saldon, SIE typ 1 eller 4.'
        : olasta.length ? `Beloppen i filen går inte att läsa, som i raden ${olasta[0]}`
        : 'Filen har inga saldon: posterna #UB och #RES saknas.';
    }
    if (!bok.ar) {
      bok.varningar.push('Filen säger inte vilket räkenskapsår den gäller (#RAR saknas). '
        + 'Skriv årets första och sista dag själv. Beskattningsperioden följer av dem.');
    }
    if (bok.valuta && bok.valuta !== 'SEK') {
      bok.varningar.push(`Bokföringen är förd i ${bok.valuta}. Deklarationen lämnas i kronor: `
        + 'räkna om beloppen, eller exportera filen i kronor.');
    }
    if (!bok.fel && olasta.length) {
      bok.varningar.push(`${olasta.length > 1 ? `${olasta.length} saldon` : 'Ett saldo'} i filen går inte att läsa och räknas inte med. `
        + `${olasta.length > 3 ? 'De första raderna är' : olasta.length > 1 ? 'Raderna är' : 'Raden är'} ${olasta.slice(0, 3).join(', ')}`);
    }
    if (delat) {
      bok.varningar.push(`Filen har belopp med mellanslag i, som ${delat}. De är lästa som ett tal. `
        + 'Jämför beloppen med bokföringen.');
    }
    if (bok.omfattar && bok.ar && bok.omfattar < bok.ar.till) {
      bok.varningar.push(`Filen är exporterad ${bok.omfattar}, innan räkenskapsåret slutar `
        + `${bok.ar.till}. Exportera den igen när hela året är bokfört.`);
    }
    if (!bok.fel && !bok.res.size) {
      bok.varningar.push('Filen har inga resultatkonton med saldo (#RES).');
    }
    if (!bok.fel && !bok.ub.size) {
      bok.varningar.push('Filen har inga balanskonton med saldo (#UB).');
    }
    return bok;
  }

  /**
   * Kontona med saldo i år eller förra året, i nummerordning.
   *
   * @param {Object} bok
   * @returns {Object[]} { konto, namn, slag, saldo, forra, sru }, där slag är
   *   'balans' eller 'resultat' och saldona är debetpositiva
   */
  function konton(bok) {
    const nummer = new Set([...bok.ub.keys(), ...bok.ubForra.keys(),
      ...bok.res.keys(), ...bok.resForra.keys()]);
    return [...nummer]
      .map(konto => {
        /* Första siffran avgör, om inte filen har saldot i den andra sorten. */
        const iBalans = bok.ub.has(konto) || bok.ubForra.has(konto);
        const iResultat = bok.res.has(konto) || bok.resForra.has(konto);
        const balans = /^[12]/.test(konto) ? iBalans || !iResultat : !iResultat;
        return {
          konto,
          namn: bok.konton.get(konto) || '',
          slag: balans ? 'balans' : 'resultat',
          saldo: (balans ? bok.ub : bok.res).get(konto) || 0,
          forra: (balans ? bok.ubForra : bok.resForra).get(konto) || 0,
          sru: bok.sru.get(konto) || [],
        };
      })
      .filter(rad => rad.saldo || rad.forra)
      .sort((a, b) => (a.konto.padEnd(8, '0') < b.konto.padEnd(8, '0') ? -1 : 1));
  }

  return { avkoda, falt, las, konton };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_SIE;
