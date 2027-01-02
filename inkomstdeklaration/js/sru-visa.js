/* ==========================================================================
   sru-visa.js — hur sidan ser ut

   Funktioner som tar arbetet och det uträknade och ger HTML. Här händer
   ingenting: sidans knappar och fält pekar med data-on-* på handlingarna i
   sru-ui.js, och sru-dom.js för in det som har ändrats.

   Allt som kommer ur en fil eller ett fält går genom esc().
   ========================================================================== */

const KVOT_SRU_VISA = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const S = iNode ? require('./sru.js') : KVOT_SRU;
  const P = iNode ? require('./sru-prova.js') : KVOT_SRU_PROVA;
  const K = iNode ? require('./sru-koppling.js') : KVOT_SRU_KOPPLING;
  const R = iNode ? require('./sru-rakna.js') : KVOT_SRU_RAKNA;
  const H = iNode ? require('./sru-hjalp.js') : KVOT_SRU_HJALP;
  const D = iNode ? require('./sru-data.js') : KVOT_SRU_DATA;

  const TECKEN = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, t => TECKEN[t]);
  const kr = P.visaTal;
  const antal = (n, ett, flera) => `${n} ${n === 1 ? ett : flera}`;
  const klasser = (...namn) => namn.filter(Boolean).join(' ');
  const harPunkt = (f) => f.punkt && f.punkt !== '–';
  const mening = (t) => t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.');

  // ── Ord och länkar ────────────────────────────────────────────────────────

  /** Namnet på en blankett när det finns flera av samma sort. */
  function namnet(r, b) {
    const lika = r.block.filter(x => x.namn === b.namn);
    return lika.length > 1 ? `${b.namn} ${lika.indexOf(b) + 1}` : b.namn;
  }

  const lank = (text, block, kod) => `<button type="button" class="sru-lank" data-on-click="sru:ga"
    data-block="${esc(block)}" data-kod="${esc(kod)}">${esc(text)}</button>`;

  /** Varifrån ett värde kommer, i några ord. */
  function kallan(cell) {
    if (cell.eget) return cell.varde === '' && !cell.text.trim() ? 'Tömd' : 'Eget värde';
    const ut = [];
    const konton = new Set(cell.delar.filter(d => d.slag === 'konton').flatMap(d => d.konton.map(k => k.konto)));
    if (konton.size) ut.push(antal(konton.size, 'konto', 'konton'));
    const over = [...new Set(cell.delar.filter(d => d.slag === 'overford').map(d => `${d.namn} ${d.punkt}`))];
    if (over.length) ut.push(over.length > 2 ? `${over.length} rader` : over.join(' och '));
    if (cell.delar.some(d => d.slag === 'summa')) ut.push('Summa');
    if (cell.delar.some(d => d.slag === 'forslag')) ut.push('Förslag');
    if (cell.delar.some(d => d.slag === 'beraknad')) ut.push('Uträknat');
    if (cell.delar.some(d => d.slag === 'ar' || d.slag === 'val')) ut.push('Underlaget');
    return ut.join(' + ');
  }

  // ── Fälten ────────────────────────────────────────────────────────────────

  /** Vad ett fält visar när man inte står i det. */
  function visat(f, cell) {
    if (cell.eget && (cell.varde === '' || cell.fel)) return cell.text;
    return P.visa(f, cell.varde);
  }

  const beskrivet = (f) => `${harPunkt(f) ? `${f.punkt} ` : ''}${f.text}`;

  let landnamn = null;
  function landet(kod) {
    try {
      landnamn = landnamn || new Intl.DisplayNames(['sv'], { type: 'region' });
      return landnamn.of(kod);
    } catch {
      return kod;
    }
  }

  /**
   * Fältet på en rad.
   *
   * @param {string} fel - felet som står på raden, eller ''; id:t på texten är
   *   radens, som i INK3R har två fält
   */
  function kontroll(b, f, cell, fel, extra = '') {
    const id = `f-${b.id}-${f.kod}`;
    const gemensamt = `id="${id}" data-kod="${f.kod}" aria-label="${esc(beskrivet(f) + extra)}"`
      + (fel ? ` aria-invalid="true" aria-describedby="fel-${b.id}-${f.forsta || f.kod}"` : '');
    if (f.typ === 'Str_X') {
      return `<input type="checkbox" ${gemensamt} data-on-change="sru:kryss"${cell.varde ? ' checked' : ''}>`;
    }
    if (f.typ === 'Landkod_EES') {
      const lander = D.LANDER.map(l => [l, landet(l)]).sort((x, y) => x[1].localeCompare(y[1], 'sv'));
      return `<select ${gemensamt} data-on-change="sru:skriv"><option value=""></option>${lander.map(([l, n]) =>
        `<option value="${l}"${l === cell.varde ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    }
    if (f.typ === 'Str_4000') {
      return `<textarea ${gemensamt} rows="12" data-on-input="sru:skriv">${esc(cell.eget ? cell.text : visat(f, cell))}</textarea>`;
    }
    const g = P.granser(f.typ);
    /* Telefonens sifferplatta har inget minustecken. */
    const tangenter = g && g.min >= 0 && !g.decimaler ? ' inputmode="numeric"' : '';
    const mall = /^Datum/.test(f.typ) ? ' placeholder="ÅÅÅÅ-MM-DD"' : '';
    return `<input type="text" ${gemensamt}${tangenter}${mall} autocomplete="off" spellcheck="false"
      data-on-input="sru:skriv" data-on-keydown="sru:tangent" value="${esc(visat(f, cell))}">`;
  }

  // ── Raderna på en blankett ────────────────────────────────────────────────

  const TEXTTYP = /^(Str_(12|36|80|250|1000)|Orgnr.*)$/;

  /* Rubriker som börjar en ny del av blanketten. De andra står under den del
     som är öppen. */
  const HUVUDDEL = /^(Tillgångar|Eget kapital och skulder|Resultaträkning|Skattemässiga justeringar|Övriga uppgifter|Upplysningar)/;

  /** Finns det något belopp från förra året på blanketten? */
  const harForra = (b) => [...b.falt.values()].some(c => c.forra);

  const orden = (sok) => (sok || '').trim().toLowerCase().split(/\s+/).filter(Boolean);

  /** Har en rad alla orden: i punkten, texten, koden eller kontona på den? */
  function stammer(ord, f, cell, andra) {
    const konton = cell.delar.filter(d => d.slag === 'konton').flatMap(d => d.konton);
    const text = [f.punkt, f.text, f.kod, andra ? andra.kod : '', f.grupp,
      ...konton.map(k => `${k.konto} ${k.namn}`)].join(' ').toLowerCase();
    return ord.every(o => text.includes(o));
  }

  /** De andra blanketterna som har det man söker, som [blankett, antal rader]. */
  function sokDar(r, b, ord) {
    return r.block.filter(x => x !== b && x.def).map(x => [x, x.def.falt.filter(f => {
      const cell = r.hamta(x, f.kod);
      return cell && stammer(ord, f, cell, null);
    }).length]).filter(([, n]) => n);
  }

  /**
   * Blankettens tabell som en rad <tbody>, en för varje rubrik, grupp och rad.
   *
   * @param {Object} c - { u, r, vy } där vy är { sok, ifyllda, oppna, i }
   */
  function tabellen(c, b) {
    const { r, vy } = c;
    const tva = b.namn === 'INK3R';
    const forra = harForra(b);
    const kolumner = 5 + (forra ? 1 : 0) + (tva ? 1 : 0);
    const andra = new Map(b.def.falt.filter(f => f.forsta).map(f => [f.forsta, f]));
    const harDelar = b.def.falt.some(f => f.rubrik.includes(' / '));
    const sok = orden(vy.sok);
    const ut = [];
    /* Rubriker väntar tills en rad under dem ska visas. */
    let stor = '';
    let under = '';
    let gruppen = '';
    let rader = 0;
    let ifyllda = 0;
    const spara = (nyckel, html) => ut.push(`<tbody data-nyckel="${nyckel}">${html}</tbody>`);

    for (const f of b.def.falt) {
      if (f.rubrik) {
        const [forst, sedan] = f.rubrik.split(' / ');
        const rubrik = (klass, text) => `<tr class="${klass}"><th colspan="${kolumner}" scope="rowgroup">${esc(text)}</th></tr>`;
        if (sedan || !harDelar || HUVUDDEL.test(forst)) {
          stor = rubrik('sru-rubrik', forst);
          under = sedan ? rubrik('sru-under', sedan) : '';
        } else under = rubrik('sru-under', forst);
        gruppen = '';
      }
      if (f.svar === 'Nej' || (f.forsta && tva && andra.get(f.forsta) === f)) continue;
      const cell = r.hamta(b, f.kod);
      if (!cell) continue;
      const tvilling = f.svar === 'Ja' ? b.def.avKod.get(f.par) : andra.get(f.kod);
      const cell2 = tvilling ? r.hamta(b, tvilling.kod) : null;
      const ifylld = !!(cell.varde || cell.eget || (cell2 && (cell2.varde || cell2.eget)));
      rader++;
      if (ifylld) ifyllda++;
      const traff = sok.length ? stammer(sok, f, cell, tvilling) : !vy.ifyllda || ifylld || vy.i === `${b.id}/${f.kod}`;
      if (traff) {
        if (stor || under) spara(`h-${b.id}-${f.kod}`, stor + under);
        stor = under = '';
        if (f.grupp && gruppen !== f.bas) {
          spara(`g-${b.id}-${f.bas}`, `<tr class="sru-grupp"><td>${esc(f.bas)}</td><td colspan="${kolumner - 1}">${esc(f.grupp)}</td></tr>`);
        }
        gruppen = f.grupp ? f.bas : '';
        spara(`r-${b.id}-${f.kod}`, rad(c, b, f, cell, { forra, tva, tvilling, cell2, kolumner }));
      }
      const del = b.delsummor.get(f.kod);
      if (del && !sok.length) {
        spara(`d-${b.id}-${f.kod}`, `<tr class="sru-delsumma"><td>${esc(del.punkt)}</td><td>${esc(del.text)}</td><td></td>`
          + `${forra ? '<td></td>' : ''}<td class="b"><output>${kr(del.belopp)}</output></td><td></td></tr>`);
      }
    }
    /* Koder som inte finns på blanketten, ur en fil från ett annat program. */
    for (const [kod, cell] of b.falt) {
      if (b.def.avKod.has(kod)) continue;
      spara(`x-${b.id}-${kod}`, `<tr class="sru-rad fel"><td></td><td>Fältkoden ${esc(kod)} finns inte på blanketten.
        <button type="button" class="sru-lank" data-on-click="sru:aterstall" data-kod="${esc(kod)}">Ta bort</button></td>
        <td class="k">${esc(kod)}</td>${forra ? '<td></td>' : ''}<td class="b">${esc(cell.varde)}</td><td></td></tr>`);
    }
    return { html: ut.join(''), rader, ifyllda, forra, tva, tom: !ut.length };
  }

  function rad(c, b, f, cell, k) {
    const id = `${b.id}/${f.kod}`;
    const oppen = c.vy.oppna.has(id);
    const fraga = f.svar === 'Ja';
    const lang = f.typ === 'Str_4000';
    const bred = TEXTTYP.test(f.typ);
    const felet = c.vy.i === id ? '' : cell.fel || '';
    const fel2 = k.cell2 && !fraga && c.vy.i !== `${b.id}/${k.tvilling.kod}` ? k.cell2.fel : '';
    const summa = cell.delar.some(d => d.slag === 'summa') || /^(7670|7770|8695|8795|7630|7730|8685|8785)$/.test(f.kod);
    const klass = klasser('sru-rad', cell.eget && !fraga && 'eget', (felet || fel2) && 'fel', summa && 'summa',
      !cell.varde && !(k.cell2 && k.cell2.varde) && 'tom', fraga && 'fraga', k.tva && k.tvilling && 'par', oppen && 'oppen', lang && 'lang');
    const text = fraga ? f.fraga : f.text;
    const forsta = `<tr class="${klass}" data-on-click="sru:rad" data-kod="${f.kod}">
      <td class="p">${harPunkt(f) ? esc(f.punkt) : ''}</td>
      <td class="t"><button type="button" class="sru-mer" aria-expanded="${oppen}" aria-controls="mer-${b.id}-${f.kod}"
        data-on-click="sru:mer" data-kod="${f.kod}">${esc(text)}</button>${felet || fel2
        ? `<span class="sru-radfel" id="fel-${b.id}-${f.kod}">${esc(mening(felet || fel2))}</span>` : ''}</td>`;
    const koden = `<td class="k">${f.kod}${fraga ? ` ${f.par}` : ''}</td>`;
    const forra = k.forra ? `<td class="f">${cell.forra ? kr(cell.forra) : ''}</td>` : '';
    let falten;
    if (fraga) {
      const ruta = (g, x, ord) => `<label class="sru-ruta"><input type="checkbox" id="f-${b.id}-${g.kod}" data-kod="${g.kod}"
        data-on-change="sru:kryss" aria-label="${esc(`${f.fraga}: ${ord}`)}"${x.varde ? ' checked' : ''}>${ord}</label>`;
      falten = `<td class="b" colspan="2">${ruta(f, cell, 'Ja')}${ruta(k.tvilling, k.cell2, 'Nej')}</td>`;
    } else if (bred) {
      falten = `<td class="b bred skriv" colspan="2">${kontroll(b, f, cell, felet)}</td>`;
    } else {
      const tecken = f.tecken === '+' || f.tecken === '-' ? `<span class="sru-tecken" aria-hidden="true">${f.tecken === '-' ? '−' : '+'}</span>` : '';
      const kalla = `<td class="s">${esc(kallan(cell))}</td>`;
      if (k.tva) falten = tvaKolumner(b, f, cell, { ...k, felet, fel2 }, tecken) + kalla;
      else {
        falten = `<td class="b${f.typ === 'Str_X' ? '' : ' skriv'}">${tecken}${lang ? '' : kontroll(b, f, cell, felet,
          f.tecken === '-' ? ', dras av' : '')}</td>${kalla}`;
      }
    }
    /* Ett fritextbrev är hela sin blankett. */
    if (lang) {
      const langd = cell.varde.length;
      return `<tr class="${klass}"><td colspan="${k.kolumner}" class="sru-brev"><label for="f-${b.id}-${f.kod}">${esc(f.text)}</label>
        ${kontroll(b, f, cell, felet)}<p>${antal(langd, 'tecken', 'tecken')} av högst 4 000. ${esc(H.hjalp(b.namn, f.kod, c.u.period))}</p>${felet
        ? `<span class="sru-radfel" id="fel-${b.id}-${f.kod}">${esc(mening(felet))}</span>` : ''}</td></tr>`;
    }
    return `${forsta}${koden}${forra}${falten}</tr>${oppen
      ? `<tr class="sru-detalj" id="mer-${b.id}-${f.kod}"><td></td><td colspan="${k.kolumner - 1}">${detaljen(c, b, f, cell, k)}</td></tr>` : ''}`;
  }

  /* INK3R har två belopp på varje rad: det bokförda, och det av det som ska
     tas upp eller dras av. Det justerade resultatet står bara i den andra. */
  function tvaKolumner(b, f, cell, k, tecken) {
    const justerat = f.kod === '8685' || f.kod === '8785';
    const ena = `<td class="b${justerat ? '' : ' skriv'}">${justerat ? '' : tecken + kontroll(b, f, cell, k.felet)}</td>`;
    if (justerat) return `${ena}<td class="b skriv">${tecken}${kontroll(b, f, cell, k.felet)}</td>`;
    if (!k.tvilling) return `${ena}<td class="b"></td>`;
    const lika = cell.varde && !k.cell2.varde && !k.cell2.eget
      ? `<button type="button" class="sru-lika" data-on-click="sru:lika" data-kod="${f.kod}"
          aria-label="${esc(`${beskrivet(f)}: samma belopp i båda kolumnerna`)}">=</button>` : '';
    return `${ena}<td class="b skriv">${lika}${kontroll(b, k.tvilling, k.cell2, k.fel2, ', som ska tas upp eller dras av')}</td>`;
  }

  // ── Det som fälls ut under en rad ─────────────────────────────────────────

  function detaljen(c, b, f, cell, k) {
    const ut = [];
    const hjalp = H.hjalp(b.namn, f.kod, c.u.period);
    /* Har raden förslag står beloppen där. */
    const hogst = c.r.hogst(b, f.kod);
    const grans = hogst && !c.r.forslag.some(g => g.block === b.id && g.kod === f.kod)
      ? `Gränsen är nu <b>${kr(hogst.belopp)}</b>.` : '';
    if (hjalp || grans) ut.push(`<p>${[esc(hjalp), grans].filter(Boolean).join(' ')}</p>`);
    if (cell.eget && !f.svar) {
      const auto = cell.auto && cell.auto !== cell.varde;
      ut.push(`<p>${cell.varde || cell.text.trim() ? 'Du har skrivit värdet själv.' : 'Du har tömt raden.'}${auto
        ? ` Uträknat är det <b>${esc(P.visa(f, cell.auto))}</b>.` : ''}
        <button type="button" class="sru-lank" data-on-click="sru:aterstall" data-kod="${f.kod}">${auto
        ? 'Använd det uträknade' : 'Ta bort det du skrivit'}</button></p>`);
    }
    for (const d of cell.delar) {
      if (d.slag === 'konton' && d.konton.length) ut.push(kontodelen(c, f, d));
      else if (d.slag === 'overford') ut.push(`<p>${kr(d.belopp)} från ${lank(`${d.namn} ${d.punkt}`, d.block, d.kod)}</p>`);
      else if (d.slag === 'summa') ut.push(`<p>${kr(d.belopp)} är summan: ${esc(d.av)}.</p>`);
      else if (d.slag === 'beraknad') ut.push(`<p>${kr(d.belopp)} är ${esc(d.text)}.</p>`);
      else if (d.slag === 'forslag') {
        ut.push(`<p>${kr(d.belopp)}: ${esc(d.text)} <button type="button" class="sru-lank" data-on-click="sru:forslag-bort"
          data-id="${esc(d.id)}">Ta bort</button></p>`);
      } else if (d.slag === 'ar') ut.push('<p>Räkenskapsåret i underlaget.</p>');
      else if (d.slag === 'val') ut.push('<p>”Förenklat årsbokslut” är inte valt i underlaget.</p>');
      else if (d.slag === 'nummer') ut.push('<p>Numreringen när det finns flera blanketter av samma sort.</p>');
    }
    if (k.cell2 && k.cell2.eget && !f.svar) {
      ut.push(`<p>Den andra kolumnen, fältkod ${k.tvilling.kod}: ${esc(visat(k.tvilling, k.cell2))}
        <button type="button" class="sru-lank" data-on-click="sru:aterstall" data-kod="${k.tvilling.kod}">Töm</button></p>`);
    }
    if (!ut.length) ut.push('<p>Inget underlag för raden. Fyll i den själv om det finns något att redovisa.</p>');
    ut.push(`<p class="sru-kod">Fältkod ${f.kod}${f.svar ? ` för Ja, ${f.par} för Nej` : ''}${k.tvilling && !f.svar
      ? ` i den första kolumnen, ${k.tvilling.kod} i den andra` : ''}</p>`);
    return ut.join('');
  }

  function kontodelen(c, f, d) {
    const rader = d.konton.map(k => `<tr><td class="kto">${esc(k.konto)}</td><td>${esc(k.namn)}</td>
      <td class="b">${kr(k.belopp)}</td><td>${flytta(c, k)}</td></tr>`).join('');
    return `<table class="sru-delkonton"><tbody>${rader}</tbody></table>`;
  }

  // ── Kontona ───────────────────────────────────────────────────────────────

  let valen = { nyckel: '', balans: '', resultat: '' };

  /** Raderna att välja bland, som <option>. Långa listor, så de sparas. */
  function alternativen(u, slag) {
    const nyckel = `${u.deklaration} ${u.period}`;
    if (valen.nyckel !== nyckel) {
      const rita = (s) => K.alternativ(s, u).map(g => `<optgroup label="${esc(g.rubrik || 'Rader')}">${g.rader.map(x =>
        `<option value="${x.kod}">${esc(`${x.punkt} ${kort(x.text, 60)}`)}</option>`).join('')}</optgroup>`).join('');
      valen = { nyckel, balans: rita('balans'), resultat: rita('resultat') };
    }
    return valen[slag];
  }

  const kort = (text, langd) => (text.length > langd ? `${text.slice(0, text.lastIndexOf(' ', langd - 2))} …` : text);

  /** Väljaren för vart ett konto ska. Det valda är det som gäller nu. */
  function flytta(c, k) {
    const { u, r } = c;
    const schema = r.bokblock ? r.bokblock.def : null;
    const val = u.kontoval[k.konto] || '';
    const f = schema && k.kod && schema.avKod.get(k.kod);
    const nu = val ? 'Enligt BAS' : f ? `${f.punkt} ${kort(f.text, 60)}` : k.grund === 'intern' ? 'Internt konto, räknas inte' : 'Ingen rad';
    let lista = alternativen(u, k.slag);
    if (val && val !== '-') lista = lista.replace(`<option value="${val}">`, `<option value="${val}" selected>`);
    return `<select class="sru-flytta" id="konto-${esc(k.konto)}${c.lista ? '-l' : ''}" data-konto="${esc(k.konto)}" data-on-change="sru:flytta"
      aria-label="${esc(`Rad för konto ${k.konto} ${k.namn}`)}"><option value=""${val ? '' : ' selected'}>${esc(nu)}</option>${lista}
      <option value="-"${val === '-' ? ' selected' : ''}>Räkna inte med kontot</option></select>`;
  }

  const GRUND = Object.freeze({ bas: 'BAS', forval: 'BAS lämnar valet öppet', namn: 'Valt efter kontonamnet',
    fil: 'Enligt filen', eget: 'Ditt val', utanfor: 'Räknas inte med', intern: 'Internt konto', '': 'Finns inte i BAS' });

  /** Kontona som är värda en titt: allt där BAS inte ensamt avgör. */
  const attSe = (k) => !!k.saldo && (!['bas', 'intern'].includes(k.grund) || !!k.avviker);

  /** Av dem de där varken du eller filen har sagt vad som gäller. */
  const oavgjort = (k) => ['', 'forval', 'namn'].includes(k.grund) || !!k.avviker;

  function kontona(c) {
    const { u, r, vy } = c;
    const med = r.koppling.konton.filter(k => k.saldo);
    if (!med.length) return '';
    const se = med.filter(attSe);
    const visas = vy.allaKonton ? med : se;
    const schema = r.bokblock ? r.bokblock.def : null;
    const utan = r.koppling.okopplade.length;
    const kvar = se.filter(oavgjort).length;
    const text = !se.length ? 'BAS ger varje konto en rad.' : !kvar ? 'Alla är avgjorda.'
      : `${antal(kvar, 'konto', 'konton')} att titta på${utan ? `, varav ${utan} utan rad` : ''}.`;
    const rader = visas.map(k => {
      const f = k.avviker && schema ? schema.avKod.get(k.avviker) : null;
      return `<tr data-nyckel="k-${esc(k.konto)}" class="${klasser(!k.koder.length && !k.grund && 'fel')}">
        <td class="kto">${esc(k.konto)}</td><td class="t">${esc(k.namn)}</td><td class="b">${kr(K.kronor(Math.round(k.saldo * 100)))}</td>
        <td class="v">${flytta({ ...c, lista: true }, k)}</td><td class="g">${esc(GRUND[k.grund])}${f ? `. Filen säger ${esc(f.punkt)}.
          <button type="button" class="sru-lank" data-on-click="sru:folj" data-konto="${esc(k.konto)}" data-kod="${f.kod}">Följ filen</button>` : ''}</td></tr>`;
    }).join('');
    return `<div class="sru-konton-huvud"><h3>Kontona</h3><p>${antal(med.length, 'konto', 'konton')} med saldo. ${text}</p>
      ${se.length < med.length ? `<button type="button" class="sru-knapp liten" data-on-click="sru:alla-konton" aria-expanded="${!!vy.allaKonton}">${vy.allaKonton
        ? (se.length ? 'Visa bara dem att titta på' : 'Dölj kontona') : 'Visa alla konton'}</button>` : ''}</div>
      ${visas.length ? `<div class="sru-rulla"><table class="sru-konton"><thead><tr><th scope="col">Konto</th><th scope="col">Namn</th>
        <th scope="col" class="b">Saldo</th><th scope="col">Rad på ${esc(schema ? r.bokblock.namn : 'blanketten')}</th><th scope="col">Varför</th></tr></thead>
        <tbody>${rader}</tbody></table></div>` : ''}`;
  }

  // ── Underlaget ────────────────────────────────────────────────────────────

  function kallkort(c) {
    const { u, r } = c;
    const ut = [];
    if (u.bok) {
      const b = u.bok;
      const rader = [[b.namn, b.orgnr].filter(Boolean).join(', '), b.ar ? `${b.ar.fran} – ${b.ar.till}` : '',
        [antal(r.koppling.konton.filter(k => k.saldo).length, 'konto', 'konton'), b.program].filter(Boolean).join(' · ')];
      ut.push(`<div class="sru-kallkort"><div><h3>${esc(b.fil)}</h3>${rader.filter(Boolean).map(t => `<p>${esc(t)}</p>`).join('')}</div>
        <div class="sru-knappar"><button type="button" class="sru-knapp liten" data-on-click="sru:valj-fil">Byt fil</button>
        <button type="button" class="sru-knapp liten" data-on-click="sru:ta-bort-fil">Ta bort</button></div>
        ${b.varningar.length ? `<ul class="sru-varningar">${b.varningar.map(v => `<li>${esc(v)}</li>`).join('')}</ul>` : ''}</div>`);
    }
    if (u.forraFil) {
      const f = u.forraFil;
      const blanketter = [...new Set(f.block.map(b => b.namn))];
      ut.push(`<div class="sru-kallkort"><div><h3>Förra årets deklaration</h3><p>${esc(f.fil)}, ${esc(f.block[0].period)}</p>
        <p>${esc(blanketter.join(', '))}</p></div><div class="sru-knappar"><button type="button" class="sru-knapp liten"
        data-on-click="sru:ta-bort-forra">Ta bort</button></div></div>`);
    }
    return ut.join('');
  }

  /** Vad som gäller för perioden: när det öppnar och när det stänger. */
  function periodtext(u, idag) {
    const t = S.tider(u.period);
    if (!t) return 'Sidan har inga datum för den här perioden.';
    const dek = S.deklaration(u.deklaration);
    const sist = dek.krets === 'fysisk' ? t.fysisk : t.juridisk;
    const ut = [];
    if (idag < t.test) ut.push(`Testinlämningen öppnar ${t.test} och inlämningen ${t.produktion}.`);
    else if (idag < t.produktion) ut.push(`Testinlämningen är öppen. Inlämningen öppnar ${t.produktion}.`);
    else if (!sist || idag <= sist) ut.push('Inlämningen är öppen.');
    if (sist) ut.push(idag > sist ? `Sista dag var ${sist}.` : `Sista dag är ${sist}.`);
    return ut.join(' ');
  }

  // ── Flikarna och bladet ───────────────────────────────────────────────────

  function flikarna(c) {
    const { r, vy, noter } = c;
    return r.block.map(b => {
      const vald = b.id === vy.flik;
      const fel = noter.filter(n => n.block === b.id && n.niva === 'fel').length;
      const tom = !R.harInnehall(b);
      return `<button type="button" role="tab" id="flik-${b.id}" data-block="${b.id}" class="${klasser('sru-flik', tom && 'tom')}"
        aria-selected="${vald}" aria-controls="sru-blad" tabindex="${vald ? 0 : -1}" data-on-click="sru:flik" data-on-keydown="sru:flik-tangent"
        ><b>${esc(namnet(r, b))}</b><span>${esc(b.def ? b.def.titel : '')}</span>${fel ? `<i aria-label="${antal(fel, 'fel', 'fel')}">${fel}</i>` : ''}</button>`;
    }).join('');
  }

  function blad(c) {
    const { u, r, vy } = c;
    const b = r.block.find(x => x.id === vy.flik);
    if (!b) {
      return '<p class="sru-tomt">Inga blanketter är valda. Lägg till en med listan ovanför.</p>';
    }
    const bort = '<button type="button" class="sru-knapp liten" data-on-click="sru:ta-bort-blankett">Ta bort blanketten</button>';
    if (!b.def) {
      return `<div class="sru-blad-huvud"><div><h3>${esc(b.namn)}</h3><p>Blanketten finns inte för ${esc(u.period)}.</p></div>
        <div class="sru-knappar">${bort}</div></div>`;
    }
    const t = tabellen(c, b);
    const annan = b.egetNummer;
    const n = annan ? S.nummer(b.ident.orgnr) : null;
    return `<div class="sru-blad-huvud"><div><h3 class="dold">${esc(namnet(r, b))} ${esc(b.def.titel)}</h3><p>${esc(b.def.om)}</p></div>
        <div class="sru-knappar">${annan ? '' : '<button type="button" class="sru-knapp liten" data-on-click="sru:annan">Gäller någon annan</button>'}${bort}</div></div>
      ${annan ? `<div class="sru-annan" role="group" aria-label="Den som blanketten gäller"><label>Person- eller organisationsnummer
          <input type="text" id="blad-orgnr" autocomplete="off" data-on-input="sru:annan-skriv" data-falt="orgnr" value="${esc(b.ident.orgnr)}"></label>
        <label>Namn <input type="text" id="blad-namn" autocomplete="off" data-on-input="sru:annan-skriv" data-falt="namn" value="${esc(b.ident.namn)}"></label>
        <button type="button" class="sru-knapp liten" data-on-click="sru:annan-bort">Gäller samma som deklarationen</button>
        ${n.fel && b.ident.orgnr.trim() && vy.i !== 'blad-orgnr' ? `<p class="sru-radfel">${esc(mening(n.fel))}</p>` : ''}</div>` : ''}
      ${b.namn === 'FRI' ? '' : `<div class="sru-verktyg"><input type="search" id="sru-sok" placeholder="Sök punkt, text, kod eller konto"
          aria-label="Sök på blanketten" autocomplete="off" data-on-input="sru:sok" value="${esc(vy.sok)}">
        <label class="sru-ruta"><input type="checkbox" id="sru-ifyllda" data-on-change="sru:ifyllda"${vy.ifyllda ? ' checked' : ''}>Bara ifyllda rader</label>
        ${t.tva ? '<button type="button" class="sru-knapp liten" data-on-click="sru:kopiera-kolumn">Samma belopp i båda kolumnerna</button>' : ''}
        <span class="sru-antal">${t.ifyllda} av ${t.rader} rader ifyllda</span></div>`}
      ${t.tom ? `<p class="sru-tomt">${vy.sok.trim() ? `Ingen rad på ${esc(namnet(r, b))} har det du söker.${sokDar(r, b, orden(vy.sok)).map(([x, n]) =>
        ` <button type="button" class="sru-lank" data-on-click="sru:sok-dar" data-block="${x.id}">${esc(namnet(r, x))} har ${antal(n, 'rad', 'rader')}</button>.`).join('')}`
        : 'Inga rader är ifyllda än.'}</p>`
        : `<table class="${klasser('sru-tabell', t.forra && 'med-forra', t.tva && 'tva')}">${b.namn === 'FRI' ? '' : huvudet(t)}${t.html}</table>`}`;
  }

  const huvudet = (t) => `<thead><tr><th scope="col" class="p"><span class="dold">Punkt</span></th><th scope="col" class="t">Benämning</th>
    <th scope="col" class="k">Kod</th>${t.forra ? '<th scope="col" class="f">Förra året</th>' : ''}${t.tva
    ? '<th scope="col" class="b">Bokfört</th><th scope="col" class="b">Tas upp eller dras av</th>' : '<th scope="col" class="b">Belopp</th>'}
    <th scope="col" class="s">Kommer från</th></tr></thead>`;

  /** Blanketterna att lägga till: deklarationens egna först, sedan de övriga. */
  function attLaggaTill(u) {
    const dek = S.deklaration(u.deklaration);
    const val = (namn) => `<option value="${namn}">${esc(`${namn} – ${S.beskrivning(namn).titel}`)}</option>`;
    const alla = S.blanketter(u.period);
    const egna = dek.blanketter.filter(n => alla.includes(n));
    const med = (test) => alla.filter(n => !egna.includes(n) && test(S.beskrivning(n).vem));
    const andra = dek.krets === 'fysisk' ? 'juridisk' : 'fysisk';
    const grupper = [[dek.namn, egna], ['Andra bilagor', med(v => v !== andra)],
      [andra === 'fysisk' ? 'För en fysisk person' : 'För ett företag eller en förening', med(v => v === andra)]];
    return `<option value="">Lägg till blankett</option>${grupper.map(([rubrik, lista]) =>
      `<optgroup label="${esc(rubrik)}">${lista.map(val).join('')}</optgroup>`).join('')}`;
  }

  // ── Panelen bredvid ───────────────────────────────────────────────────────

  function utfallet(c) {
    const rader = c.r.utfall;
    if (!rader.length) return '';
    return `<h3>Från resultat till beskattning</h3><dl class="sru-utfall">${rader.map(x => `<div class="${x.slag}"><dt>${x.kod
      ? lank(`${x.text}${x.punkt ? `, ${x.punkt}` : ''}`, x.block, x.kod) : esc(`${x.text}${x.punkt ? `, ${x.punkt}` : ''}`)}</dt>
      <dd>${kr(x.belopp)}</dd></div>`).join('')}</dl>`;
  }

  const LAGE = Object.freeze({ ok: ['✓', 'stämmer'], fel: ['✕', 'stämmer inte'], obs: ['!', 'bör ses över'] });

  function avstamningen(c) {
    const lista = c.r.avstamning;
    if (!lista.length) return '';
    return `<h3>Avstämning</h3><ul class="sru-avstamning">${lista.map(a => {
      const [tecken, ord] = LAGE[a.lage];
      const belopp = a.lage === 'ok' ? kr(a.rader[0][1]) : `skillnad ${kr(a.skillnad)}`;
      return `<li class="${a.lage}"><span class="sru-lage" role="img" aria-label="${ord}">${tecken}</span><span>${esc(a.titel)}</span><b>${belopp}</b>${a.lage === 'ok' ? ''
        : `<dl>${a.rader.map(([t, n]) => `<div><dt>${esc(t)}</dt><dd>${kr(n)}</dd></div>`).join('')}</dl><p>${esc(a.text)}</p>`}</li>`;
    }).join('')}</ul>`;
  }

  function forslagen(c) {
    const lista = c.r.forslag;
    if (!lista.length) return '';
    return `<h3>Förslag ur bokföringen</h3><p class="sru-liten">Kryssa för det som stämmer för er. Beloppet läggs till på raden.</p>
      ${lista.map(g => `<fieldset class="sru-forslag" data-nyckel="fs-${esc(g.id)}"><legend>${esc(g.rubrik)} ${lank(`${g.namn} ${g.punkt}`, g.block, g.kod)}</legend>
        <p>${esc(g.eget ? 'Raden har ett eget värde, så förslaget räknas inte med. Ta bort värdet för att använda det.' : g.text)}</p>
        ${g.poster.map(p => `<label class="sru-ruta${p.troligt ? ' troligt' : ''}"><input type="${g.slag === 'val' ? 'radio' : 'checkbox'}"
          id="fs-${esc(p.id)}" name="${esc(g.slag === 'val' ? g.id : p.id)}" data-id="${esc(p.id)}" data-grupp="${esc(g.id)}" data-on-change="sru:forslag"
          ${p.inlagd ? ' checked' : ''}${g.eget ? ' disabled' : ''}><span>${esc(p.text)}</span><b>${kr(p.belopp)}</b></label>`).join('')}
        ${g.slag === 'val' && g.poster.some(p => p.inlagd) && !g.eget ? `<button type="button" class="sru-lank" data-on-click="sru:forslag-inget"
          data-grupp="${esc(g.id)}">Inget av dem</button>` : ''}</fieldset>`).join('')}`;
  }

  const NIVA = Object.freeze({ fel: ['✕', 'Fel'], varning: ['!', 'Varning'], info: ['i', 'Att veta'] });
  const FA_NOTER = 8;

  function kontrollen(c) {
    const { noter, vy } = c;
    if (c.tomt) {
      return `<h3>Avstämning och kontroll</h3><p class="sru-liten">Det som inte stämmer, och det som är värt en titt, står här
        när bokföringen är inläst eller en blankett är ifylld.</p>`;
    }
    const raknat = (niva) => noter.filter(n => n.niva === niva).length;
    const [fel, varningar] = [raknat('fel'), raknat('varning')];
    const text = [fel ? antal(fel, 'fel', 'fel') : '', varningar ? antal(varningar, 'varning', 'varningar') : ''].filter(Boolean).join(', ');
    const visas = vy.allaNoter ? noter : noter.slice(0, FA_NOTER);
    return `<h3>Kontroll <span>${text || 'inget att anmärka på'}</span></h3>${noter.length ? `<ul class="sru-noter">${visas.map((n, i) =>
      `<li class="${n.niva}"><button type="button" data-on-click="sru:not" data-nr="${i}"><span class="sru-lage" role="img" aria-label="${NIVA[n.niva][1]}">${NIVA[n.niva][0]}</span>
        <span>${esc(n.text)}</span></button></li>`).join('')}</ul>${noter.length > FA_NOTER ? `<button type="button" class="sru-lank" data-on-click="sru:alla-noter">${vy.allaNoter
      ? 'Visa färre' : `Visa alla ${noter.length}`}</button>` : ''}` : ''}`;
  }

  function attForaIn(c) {
    const a = c.r.attForaIn;
    if (!a || !a.rader.length) return '';
    return `<h3>För in på ${esc(a.blankett)}</h3><p class="sru-liten">${a.blankett.endsWith('1')
      ? 'Filen innehåller bara bilagan. De här beloppen skriver du själv på Mina sidor eller på pappret.'
      : 'Huvudblanketten går inte att lämna med fil. De här beloppen skriver du själv på den.'}</p>
      <dl class="sru-utfall">${a.rader.map(x => `<div><dt>${lank(x.punkt, x.delar[0].block, x.delar[0].kod)} ${esc(x.text)}</dt><dd>${kr(x.belopp)}</dd></div>`).join('')}</dl>`;
  }

  /** Läget för avstämningen, förslagen och kontrollen, som länkar till dem. */
  function genvagar(c) {
    if (c.tomt) return '';
    const { r, noter } = c;
    const illa = r.avstamning.filter(a => a.lage !== 'ok').length;
    const kvar = r.forslag.reduce((n, g) => n + (g.eget || (g.slag === 'val' && g.poster.some(p => p.inlagd)) ? 0
      : g.slag === 'val' ? 1 : g.poster.filter(p => !p.inlagd).length), 0);
    const raknat = (niva) => noter.filter(n => n.niva === niva).length;
    const [fel, varningar] = [raknat('fel'), raknat('varning')];
    const varst = r.avstamning.some(a => a.lage === 'fel') ? 'fel' : illa ? 'obs' : 'ok';
    const ut = [];
    if (r.avstamning.length) ut.push(['sru-kort-avstamning', varst, illa ? `${illa} att stämma av` : 'Avstämt']);
    if (kvar) ut.push(['sru-kort-forslag', '', antal(kvar, 'förslag', 'förslag')]);
    ut.push(['sru-kort-kontroll', fel ? 'fel' : varningar ? 'obs' : 'ok',
      fel ? antal(fel, 'fel', 'fel') : varningar ? antal(varningar, 'varning', 'varningar') : 'Inga fel']);
    return ut.map(([mal, lage, text]) => `<button type="button" class="${lage}" data-on-click="sru:till-kort" data-mal="${mal}">${lage
      ? `<span class="sru-lage" aria-hidden="true">${LAGE[lage][0]}</span>` : ''}${esc(text)}</button>`).join('');
  }

  // ── Perioderna, som en tabell ─────────────────────────────────────────────

  function perioderna() {
    return `<table class="sru-perioder"><thead><tr><th scope="col">Period</th><th scope="col">Räkenskapsåret slutar</th><th scope="col">Testet öppnar</th>
      <th scope="col">Inlämningen öppnar</th><th scope="col">Sista dag, INK1</th><th scope="col">Sista dag, INK2–4</th></tr></thead><tbody>${D.PERIODER.map(p => {
      const del = S.PERIODER.find(x => p[0].endsWith(x.p));
      return `<tr><td>${p[0]}</td><td>${esc(`${del.text} ${p[0].slice(0, 4)}`)}</td><td>${p[1]}</td><td>${p[2]}</td><td>${p[3] || '–'}</td><td>${p[4]}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  // ── Underskriften, det sista steget ───────────────────────────────────────

  const UNDERSKRIFT = Object.freeze({
    INK2: '<b>Skriv under.</b> Filen är ingen underskrift. Deklarationen är inlämnad först när den som är behörig har skrivit '
      + 'under den på Mina sidor.',
    INK3: '<b>Lämna huvudblanketten för sig.</b> Bilagorna räknas som inlämnade utan underskrift, men sidan 1 av '
      + 'Inkomstdeklaration 3 går inte att lämna med fil. Den skrivs under av en firmatecknare.',
    INK4: '<b>Se efter om huvudblanketten behövs.</b> Bilagorna räknas som inlämnade utan underskrift. Sidan 1 av '
      + 'Inkomstdeklaration 4 lämnas för sig, men bara när bolaget ska betala fastighetsavgift, fastighetsskatt, '
      + 'avkastningsskatt eller särskild löneskatt.',
    NE: '<b>Lämna Inkomstdeklaration 1.</b> Bilagan räknas som inlämnad utan underskrift, men deklarationen den hör till '
      + 'fyller du i och skriver under på Mina sidor eller på papper.',
  });

  const underskriften = (deklaration) => UNDERSKRIFT[deklaration] || '';

  // ── Utkasten ──────────────────────────────────────────────────────────────

  function narSparat(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('sv-SE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  }

  const utkastnamn = (p) => (p.ident && p.ident.namn) || (p.bok && p.bok.namn) || 'Utan namn';

  function utkasten(lista) {
    if (!lista.length) return '';
    return `<h2>${lista.length === 1 ? 'Du har ett påbörjat arbete' : 'Du har påbörjade arbeten'}</h2><ul>${lista.map(p => {
      const dek = S.deklaration(p.deklaration);
      return `<li data-nyckel="u-${esc(p.id)}"><span><b>${esc(utkastnamn(p))}</b> ${esc(`${dek ? dek.namn : p.deklaration}, ${p.period}. Sparat ${narSparat(p.sparat)}.`)}</span>
        <button type="button" class="sru-knapp liten" data-on-click="sru:ateruppta" data-id="${esc(p.id)}">Återuppta</button>
        <button type="button" class="sru-knapp liten" data-on-click="sru:slang" data-id="${esc(p.id)}">Släng</button></li>`;
    }).join('')}</ul>`;
  }

  return { esc, visat, kallan, namnet, kontona, attSe, kallkort, periodtext, flikarna, blad, attLaggaTill, utfallet,
    avstamningen, forslagen, kontrollen, attForaIn, genvagar, perioderna, underskriften, utkasten, utkastnamn, GRUND };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_VISA;
