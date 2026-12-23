/* ==========================================================================
   sru-underlag.js — underlaget till deklarationen, för pärmen

   Filerna till Skatteverket säger vad som deklarerades men inte varför. Här
   blir samma sak tabeller som går att läsa: vilka rader som är ifyllda, vilka
   konton varje belopp kommer ur, hur kontona är kopplade och vad som var kvar
   att anmärka på. De skrivs till Excel eller till papper, ur samma tabeller.
   ========================================================================== */

const KVOT_SRU_UNDERLAG = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const S = iNode ? require('./sru.js') : KVOT_SRU;
  const P = iNode ? require('./sru-prova.js') : KVOT_SRU_PROVA;
  const K = iNode ? require('./sru-koppling.js') : KVOT_SRU_KOPPLING;
  const R = iNode ? require('./sru-rakna.js') : KVOT_SRU_RAKNA;
  const V = iNode ? require('./sru-visa.js') : KVOT_SRU_VISA;

  const NIVA = { fel: 'Fel', varning: 'Varning', info: 'Att veta' };
  const LAGE = { ok: 'Stämmer', fel: 'Stämmer inte', obs: 'Bör ses över' };

  /** Var beloppet kommer ifrån, utskrivet: kontona och raderna vid namn. */
  function kallan(f, cell) {
    const delar = cell.delar.map(d => {
      if (d.slag === 'konton') return `Konto ${d.konton.map(k => k.konto).join(', ')}`;
      if (d.slag === 'overford') return `${d.namn} ${d.punkt}`;
      if (d.slag === 'summa') return `Summa: ${d.av}`;
      if (d.slag === 'forslag') return d.text;
      if (d.slag === 'beraknad') return d.text;
      if (d.slag === 'ar' || d.slag === 'val') return 'Underlaget';
      return '';
    }).filter(Boolean);
    if (!cell.eget) return delar.join('. ');
    const auto = cell.auto && cell.auto !== cell.varde ? ` Uträknat: ${P.visa(f, cell.auto)}${delar.length ? ` (${delar.join('. ')})` : ''}.` : '';
    return `${cell.varde ? 'Skrivet för hand.' : 'Tömt för hand.'}${auto}`;
  }

  /** Ett belopp som tal, allt annat som det läses. */
  function vardet(f, varde) {
    return P.arTal(f) && varde !== '' ? Number(varde) : P.visa(f, varde);
  }

  function oversikten(u, r) {
    const rader = [
      ['Deklaration', r.deklaration.namn], ['Gäller', [u.ident.namn, u.ident.orgnr].filter(Boolean).join(', ')],
      ['Räkenskapsår', u.ar.fran ? `${u.ar.fran} – ${u.ar.till}` : ''], ['Beskattningsperiod', u.period],
      ['Bokföring', u.bok ? [u.bok.fil, u.bok.program].filter(Boolean).join(', ') : 'Ingen fil'],
      ['Förra årets deklaration', u.forraFil ? u.forraFil.fil : ''],
    ].filter(([, v]) => v).map(celler => ({ celler }));
    if (r.utfall.length) {
      rader.push({ slag: 'rubrik', celler: ['Från resultat till beskattning'] });
      for (const x of r.utfall) {
        rader.push({ slag: x.slag === 'summa' ? 'summa' : '', celler: [`${x.text}${x.punkt ? `, ${x.punkt}` : ''}`, x.belopp] });
      }
    }
    for (const a of r.avstamning) {
      rader.push({ slag: 'rubrik', celler: [a.titel] });
      for (const x of a.rader) rader.push({ celler: x });
      rader.push({ slag: 'summa', celler: ['Skillnad', a.skillnad] });
      rader.push({ celler: [LAGE[a.lage], a.text] });
    }
    if (r.attForaIn && r.attForaIn.rader.length) {
      rader.push({ slag: 'rubrik', celler: [`Förs in på ${r.attForaIn.blankett}`] });
      for (const x of r.attForaIn.rader) rader.push({ celler: [`${x.punkt} ${x.text}`, x.belopp] });
    }
    return { flik: 'Översikt', titel: 'Underlag till deklarationen', kolumner: [['', 44], ['', 40]], rader };
  }

  function blanketten(r, b) {
    const forra = [...b.falt.values()].some(c => c.forra);
    const rader = [];
    let rubrik = '';
    for (const f of b.def.falt) {
      if (f.rubrik) rubrik = f.rubrik.replace(' / ', ', ');
      const cell = r.hamta(b, f.kod);
      if (cell && (cell.varde !== '' || cell.forra)) {
        if (rubrik) rader.push({ slag: 'rubrik', celler: [rubrik] });
        rubrik = '';
        const text = [f.grupp, f.text].filter(Boolean).join(': ') + (f.forsta ? ', som ska tas upp eller dras av' : '');
        const tecken = f.tecken === '-' ? '−' : f.tecken === '+' ? '+' : '';
        rader.push({ slag: cell.delar.some(d => d.slag === 'summa') ? 'summa' : '',
          celler: [f.punkt === '–' ? '' : f.punkt, text, f.kod, ...(forra ? [cell.forra || ''] : []), tecken,
            vardet(f, cell.varde), kallan(f, cell)] });
      }
      const del = b.delsummor.get(f.kod);
      if (del) rader.push({ slag: 'summa', celler: [del.punkt, del.text, '', ...(forra ? [''] : []), '=', del.belopp, ''] });
    }
    const namn = V.namnet(r, b);
    return { flik: namn, titel: `${namn} ${b.def.titel}`,
      under: b.egetNummer ? [b.ident.namn, b.ident.orgnr].filter(Boolean).join(', ') : '',
      kolumner: [['Punkt', 8], ['Benämning', 62], ['Kod', 7], ...(forra ? [['Förra året', 13, 'b']] : []), ['', 3], ['Belopp', 15, 'b'],
        ['Kommer från', 44]], rader };
  }

  function kontona(r) {
    const schema = r.bokblock ? r.bokblock.def : null;
    const rader = r.koppling.konton.filter(k => k.saldo || k.forra).map(k => {
      const f = schema && k.kod ? schema.avKod.get(k.kod) : null;
      const avviker = k.avviker && schema ? `. Filen anger fältkod ${k.avviker}.` : '';
      return { celler: [k.konto, k.namn, K.kronor(Math.round(k.saldo * 100)), K.kronor(Math.round(k.forra * 100)),
        f ? f.punkt : '', f ? f.text : '', V.GRUND[k.grund] + avviker] };
    });
    return { flik: 'Konton', titel: 'Kontona och deras rader', kolumner: [['Konto', 9], ['Namn', 40], ['Saldo', 14, 'b'], ['Förra året', 14, 'b'],
      ['Punkt', 8], ['Rad', 50], ['Varför', 34]], rader };
  }

  /**
   * Allt som tabeller.
   *
   * @param {Object} u - underlaget
   * @param {Object} r - från KVOT_SRU_RAKNA.rakna(u)
   * @param {Object[]} noter - från KVOT_SRU_KONTROLL.kontrollera(u, r)
   * @returns {Object[]} { flik, titel, under, kolumner: [[rubrik, bredd, slag]],
   *   rader: [{ slag: ''|'rubrik'|'summa', celler }] }; en kolumn av slaget 'b'
   *   har belopp, och ett tal i en cell är ett belopp
   */
  function tabeller(u, r, noter) {
    const ut = [oversikten(u, r)];
    for (const b of r.block) if (b.def && R.harInnehall(b)) ut.push(blanketten(r, b));
    if (r.koppling.konton.length) ut.push(kontona(r));
    if (noter.length) {
      ut.push({ flik: 'Kontroll', titel: 'Kvar att titta på', kolumner: [['', 11], ['', 100]],
        rader: noter.map(n => ({ celler: [NIVA[n.niva], n.text] })) });
    }
    return ut;
  }

  // ── På papper ─────────────────────────────────────────────────────────────

  function html(u, r, noter, idag) {
    const { esc } = V;
    return tabeller(u, r, noter).map((t, i) => {
      const bredd = t.kolumner.length;
      /* Ett datum i beloppens kolumn ställs som ett belopp, en text som en text. */
      const cell = (v, k) => (typeof v === 'number' ? `<td class="b">${P.visaTal(v)}</td>`
        : `<td${(t.kolumner[k] || [])[2] && v.length < 16 ? ' class="b"' : ''}>${esc(v)}</td>`);
      const huvud = t.kolumner.some(([namn]) => namn)
        ? `<thead><tr>${t.kolumner.map(([namn, , slag]) => `<th scope="col"${slag ? ` class="${slag}"` : ''}>${esc(namn)}</th>`).join('')}</tr></thead>` : '';
      return `<section>${i ? '' : `<p class="nar">Utskrivet ${esc(idag)}</p>`}<h2>${esc(t.titel)}</h2>${t.under ? `<p>${esc(t.under)}</p>` : ''}
        <table class="${bredd === 2 ? 'smal' : ''}">${huvud}<tbody>${t.rader.map(rad => (rad.slag === 'rubrik'
        ? `<tr class="rubrik"><th colspan="${bredd}">${esc(rad.celler[0])}</th></tr>`
        : `<tr class="${rad.slag || ''}">${rad.celler.map(cell).join('')}</tr>`)).join('')}</tbody></table></section>`;
    }).join('');
  }

  // ── I Excel ───────────────────────────────────────────────────────────────

  /* xlsxwrite.js skriver en text som börjar med likhetstecken som en formel. Ett
     kontonamn ur en fil ska aldrig bli det. Styrtecken får inte stå i XML. */
  const celltext = (v) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/^=/, ' =');

  /**
   * Arbetsboken, en flik för varje tabell.
   *
   * @param {Function} Writer - XlsxWriter ur resources/js/xlsxwrite.js
   * @returns {Promise<Blob>}
   */
  async function excel(u, r, noter, Writer) {
    const bok = new Writer('underlag.xlsx');
    const f = {
      titel: bok.addFormat({ bold: true, font_size: 14 }), huvud: bok.addFormat({ bold: true, bottom: 1 }),
      rubrik: bok.addFormat({ bold: true, bg_color: 'F2F4F6' }), text: bok.addFormat({ text_wrap: true, valign: 'top' }),
      belopp: bok.addFormat({ num_format: '#,##0', valign: 'top' }),
      summatext: bok.addFormat({ bold: true, text_wrap: true, valign: 'top' }),
      summa: bok.addFormat({ bold: true, num_format: '#,##0', valign: 'top' }),
    };
    for (const t of tabeller(u, r, noter)) {
      const flik = t.flik;
      t.kolumner.forEach(([, bredd], i) => bok.setColumn(i, i, bredd, undefined, {}, flik));
      let nr = 0;
      bok.writeString(nr++, 0, celltext(t.titel), f.titel, flik);
      if (t.under) bok.writeString(nr++, 0, celltext(t.under), undefined, flik);
      if (t.kolumner.some(([namn]) => namn)) {
        nr++;
        t.kolumner.forEach(([namn], i) => bok.writeString(nr, i, namn, f.huvud, flik));
        nr++;
        bok.freezePanes(flik, nr);
      }
      for (const rad of t.rader) {
        rad.celler.forEach((v, i) => {
          const summa = rad.slag === 'summa';
          if (typeof v === 'number') bok.writeNumber(nr, i, v, summa ? f.summa : f.belopp, flik);
          else if (v !== '') bok.writeString(nr, i, celltext(v), rad.slag === 'rubrik' ? f.rubrik : summa ? f.summatext : f.text, flik);
        });
        nr++;
      }
      bok.fitToPage(flik, { width: 1, height: 0, landscape: t.kolumner.length > 2 });
    }
    return bok.save();
  }

  return { tabeller, html, excel };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_UNDERLAG;
