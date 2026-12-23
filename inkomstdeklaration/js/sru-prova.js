/* ==========================================================================
   sru-prova.js — läs det som skrivs i ett fält, och pröva det mot fältets regler

   Ett belopp skrivs som man skriver belopp: 12 345, 12345,60 kr, −500. Filen
   vill ha hela kronor utan annat än ett minustecken. Datum skrivs 2025-12-31
   och ska in som 20251231, nummer med eller utan bindestreck och sekel.

   Vad en datatyp tillåter står i Skatteverkets värdeförråd, som följer med
   sru-data.js. Gränserna läses ur dess text i stället för att skrivas av.
   ========================================================================== */

const KVOT_SRU_PROVA = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const S = iNode ? require('./sru.js') : KVOT_SRU;
  const D = iNode ? require('./sru-data.js') : KVOT_SRU_DATA;

  /** Gränserna för en taltyp: { min, max, decimaler }, eller null för annat. */
  const kanda = new Map();
  function granser(typ) {
    if (!kanda.has(typ)) {
      const m = /^(Numeriskt|Andel|Decimal)/.test(typ)
        && /\(?\s*(-?\d+(?:\.\d+)?)\s*\)?\s*-\s*(\d+(?:\.(\d+))?)\s*$/.exec(D.TYPER[typ] || '');
      kanda.set(typ, m ? { min: Number(m[1]), max: Number(m[2]), decimaler: (m[3] || '').length } : null);
    }
    return kanda.get(typ);
  }

  const arTal = (falt) => !!granser(falt.typ);

  /* Kronor, till skillnad från antal, procent och numrering. */
  const iKronor = (falt, g) => !g.decimaler && g.max > 1e9 && !/^Antal/i.test(falt.text || '');
  const gruppera = (siffror) => siffror.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');

  /** Ett tal med blanksteg mellan tusentalen, som det visas. */
  function visaTal(tal) {
    const [hela, del] = String(Math.abs(tal)).split('.');
    return (tal < 0 ? '−' : '') + gruppera(hela) + (del ? ',' + del : '');
  }

  /*
    Siffrorna i ett belopp, med punkt som decimaltecken; '' när texten inte är
    ett tal. Komma och punkt kan båda skilja tusental eller decimaler. En
    punkt följd av tre siffror är tusental där bara heltal får stå.
  */
  function siffror(text, heltal) {
    let t = String(text).replace(/[\s\u00a0\u202f\u2009']/g, '').replace(/[−–—]/g, '-')
      .replace(/(kr|sek|%|:-)\.?$/i, '');
    if (/^[^-].*-$/.test(t)) t = '-' + t.slice(0, -1);
    const m = /^([+-]?)([\d.,]+)$/.exec(t);
    if (!m) return '';
    let tal = m[2];
    const sista = Math.max(tal.lastIndexOf('.'), tal.lastIndexOf(','));
    if (sista >= 0) {
      const tecken = tal[sista];
      const annat = tecken === '.' ? ',' : '.';
      const flera = tal.indexOf(tecken) !== sista;
      const tusental = /^\d{1,3}([.,]\d{3})+$/.test(tal) && !tal.includes(annat);
      if (tusental && (flera || (heltal && tecken === '.'))) tal = tal.split(tecken).join('');
      else if (flera) return '';
      else tal = tal.slice(0, sista).split(annat).join('') + '.' + tal.slice(sista + 1);
    }
    const n = /^(\d+)(?:\.(\d*))?$/.exec(tal);
    if (!n) return '';
    const hela = n[1].replace(/^0+(?=\d)/, '');
    const del = (n[2] || '').replace(/0+$/, '');
    const minus = m[1] === '-' && (Number(hela) || del) ? '-' : '';
    return minus + hela + (del ? '.' + del : '');
  }

  /** ÅÅÅÅMMDD ur 2025-12-31, 20251231 eller 2025/12/31; '' när dagen inte finns. */
  function datum(text) {
    const m = /^(\d{4})[-./ ]?(\d{1,2})[-./ ]?(\d{1,2})$/.exec(String(text).trim());
    if (!m || (m[2].length + m[3].length < 4 && !/[-./ ]/.test(text))) return '';
    const [ar, manad, dag] = m.slice(1).map(Number);
    const d = new Date(Date.UTC(ar, manad - 1, dag));
    if (d.getUTCFullYear() !== ar || d.getUTCMonth() !== manad - 1 || d.getUTCDate() !== dag) return '';
    return m[1] + m[2].padStart(2, '0') + m[3].padStart(2, '0');
  }

  const SLAG = {
    Orgnr_Id: [['org', 'person', 'samordning', 'dodsbo'], ''],
    Orgnr_Id_O: [['org'], 'ska vara ett organisationsnummer'],
    Orgnr_Id_P: [['person', 'samordning'], 'ska vara ett personnummer eller samordningsnummer'],
    Orgnr_Id_PD: [['person', 'samordning', 'dodsbo'],
      'ska vara ett personnummer, ett samordningsnummer eller ett dödsbos nummer'],
  };

  /**
   * Läs det som står i ett fält.
   *
   * @param {Object} falt - fältet ur KVOT_SRU.blankett()
   * @param {string} text - som det skrevs
   * @returns {{varde: string, tal: number|null, fel: string}} varde är det som
   *   ska stå i filen, '' för ett tomt fält. fel är vad som är fel med det, i
   *   en mening som börjar med liten bokstav; varde är då '' om det inte
   *   finns något att visa ändå.
   */
  function tolka(falt, text) {
    const t = String(text ?? '').trim();
    const ut = (varde, fel = '', tal = null) => ({ varde, tal, fel });
    if (!t) return ut('');
    const typ = falt.typ || '';

    const g = granser(typ);
    if (g) {
      let s = siffror(t, !g.decimaler);
      if (!s) return ut('', `”${t}” är inget ${iKronor(falt, g) ? 'belopp' : 'tal'}`);
      let del = (s.split('.')[1] || '').length;
      /* Ören: belopp ska vara avrundade till hela kronor. */
      if (del && del <= 2 && iKronor(falt, g)) {
        s = String(Math.sign(Number(s)) * Math.round(Math.abs(Number(s))) || 0);
        del = 0;
      }
      if (del > g.decimaler) return ut(s, g.decimaler ? `får ha högst ${g.decimaler} decimaler` : 'ska vara ett helt tal');
      const tal = Number(s);
      if (tal < g.min) {
        return ut(s, g.min === 0
          ? `får inte vara negativt${falt.tecken === '+' || falt.tecken === '-'
            ? ': tecknet står förtryckt på blanketten' : ''}`
          : `får vara lägst ${visaTal(g.min)}`, tal);
      }
      if (tal > g.max) return ut(s, `får vara högst ${visaTal(g.max)}`, tal);
      return ut(s, '', tal);
    }
    if (/^Datum/.test(typ)) {
      const d = datum(t);
      if (!d) return ut('', 'ska vara ett datum, som 2025-12-31');
      /* Värdeförrådet anger vilka år som tillåts: "ÅÅÅÅ: 1900 - 2026". */
      const ar = /ÅÅÅÅ:\s*(\d{4})\s*-\s*(\d{4})/.exec(D.TYPER[typ] || '');
      if (ar && d.slice(0, 4) < ar[1]) return ut(d, `får inte vara före år ${ar[1]}`);
      return ut(d);
    }
    if (SLAG[typ]) {
      const n = S.nummer(t);
      if (!n.id) return ut('', n.fel);
      if (!SLAG[typ][0].includes(n.slag)) return ut(n.id, SLAG[typ][1]);
      return ut(n.id, n.fel);
    }
    if (typ === 'Str_X') return /^(x|ja|1|sant)$/i.test(t) ? ut('X') : ut('', 'är en kryssruta: X eller tomt');
    if (typ === 'Landkod_EES') {
      const land = t.toUpperCase();
      return D.LANDER.includes(land) ? ut(land) : ut('', 'ska vara en landskod med två bokstäver, som FI');
    }
    if (typ === 'BetalningsAr') return /^\d{4}$/.test(t) ? ut(t) : ut('', 'ska vara ett årtal med fyra siffror');
    const max = /^Str_(\d+)$/.exec(typ);
    if (typ === 'Str_4000') {
      const brev = S.brevtext(t);
      const frammande = S.filtext(t).frammande;
      if (frammande.length) return ut(brev, frammandeText(frammande));
      return brev.length > 4000 ? ut(brev, `får vara högst 4 000 tecken och är ${visaTal(brev.length)}`) : ut(brev);
    }
    const { text: rent, frammande } = S.filtext(t);
    if (frammande.length) return ut(rent, frammandeText(frammande));
    if (rent.includes('#')) return ut(rent, 'får inte innehålla tecknet #');
    if (max && rent.length > Number(max[1])) {
      return ut(rent, `får vara högst ${max[1]} tecken och är ${rent.length}`);
    }
    return ut(rent);
  }

  const frammandeText = (tecken) => `har ${tecken.length === 1 ? 'ett tecken' : 'tecken'} som inte går `
    + `att skriva i filen: ${tecken.join(' ')}`;

  /** Ett filvärde som man läser det: 20251231 → 2025-12-31, 1234 → 1 234. */
  function visa(falt, varde) {
    const v = String(varde ?? '');
    if (!v) return '';
    if (granser(falt.typ)) return /^-?\d+(\.\d+)?$/.test(v) ? visaTalText(v) : v;
    if (/^Datum/.test(falt.typ) && /^\d{8}$/.test(v)) return `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6)}`;
    if (SLAG[falt.typ]) return S.visaNummer(v);
    if (falt.typ === 'Str_4000') return v.replace(/\\n/g, '\n');
    return v;
  }

  /* Som visaTal, men på texten, så att inga siffror går förlorade. */
  function visaTalText(v) {
    const [hela, del] = v.replace('-', '').split('.');
    return (v[0] === '-' ? '−' : '') + gruppera(hela) + (del ? ',' + del : '');
  }

  // ── Reglerna mellan fälten ────────────────────────────────────────────────

  /**
   * Vad i fältets regel som inte är uppfyllt.
   *
   * @param {Object} falt - ett fält som är ifyllt
   * @param {function(string): string} hamta - fältkod -> filvärde, '' när tomt
   * @returns {Object[]} { slag: 'uteslut'|'krav', koder }
   */
  function bryter(falt, hamta) {
    const ut = [];
    for (const villkor of (falt.regel || '').split(' ')) {
      const m = /^([!?])([\d/]+)(<>0|>0)?$/.exec(villkor);
      if (!m) continue;
      const koder = m[2].split('/');
      if (m[1] === '?') {
        if (!koder.some(k => hamta(k))) ut.push({ slag: 'krav', koder });
        continue;
      }
      const i = koder.filter(k => {
        const v = hamta(k);
        if (!v) return false;
        return m[3] === '<>0' ? Number(v) !== 0 : m[3] === '>0' ? Number(v) > 0 : true;
      });
      if (i.length) ut.push({ slag: 'uteslut', koder: i });
    }
    return ut;
  }

  /** Ska värdet lämnas oprövat? Regeln "ingen kontroll om 7050 är ifyllt". */
  function oprovat(falt, hamta) {
    const m = /~(\d{4})/.exec(falt.regel || '');
    return !!m && !!hamta(m[1]);
  }

  return { granser, arTal, tolka, visa, visaTal, datum, bryter, oprovat };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_PROVA;
