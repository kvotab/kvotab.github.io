/* ==========================================================================
   arsred-noter-ui.js — det som räknas ur bokföringen men går att rätta

   Förändringen av eget kapital och noterna om anläggningstillgångarna är
   slutsatser: bokföringen har saldona, och vad som hänt däremellan läses ut ur
   verifikationerna eller är det som brukar stämma. Därför visas de färdiga,
   och varje tabell har en knapp för den som vet bättre.

   En tabell som rättas ritas inte om medan någon skriver i den. Bara summorna
   och skillnaden mot balansräkningen följer med.
   ========================================================================== */

const KVOT_ARSRED_NOTER_UI = (() => {
  'use strict';

  const B = KVOT_ARSRED_BYGG;
  const M = KVOT_ARSRED_MODELL;
  const N = KVOT_ARSRED_NOTER;
  const T = KVOT_ARSRED_TAXONOMI;
  const S = KVOT_ARSRED_SIDA;
  const K = KVOT_ARSRED_KALLA;
  const UI = KVOT_ARSRED_BYGG_UI;
  const { state } = UI;
  const esc = kvotEscapeHtml;
  const $ = (id) => document.getElementById(id);

  /* Vad som rättas just nu. */
  let rattarEk = false;
  const rattarNot = new Set();

  const knapp = (text, handling, data = '') =>
    `<button type="button" class="ar-btn liten" data-on-click="${handling}" ${data}>${text}</button>`;
  const cell = (v) => `<td class="belopp">${v === undefined ? '' : B.fmt(v)}</td>`;

  /* Det som inte gick att läsa står kvar när tabellen ritas om. Annars stod det
     gamla beloppet där, medan sidan klagade på något som inte syns. */
  const beloppfalt = (id, varde, etikett, handling, data) => `<input type="text" class="ar-belopp" id="${id}"
    value="${state.olasliga.has(id) ? esc(state.olasliga.get(id).skrivet) : varde ? (varde < 0 ? '-' : '') + B.belopp(varde) : ''}"
    aria-label="${esc(etikett)}" autocomplete="off" data-on-input="${handling}" ${data}>`;

  /** Läs ett belopp ur en tabell. Går det inte att läsa står det gamla kvar, och fältet säger till. */
  function las(falt, satt) {
    const varde = B.tal(falt.value);
    const olasligt = Number.isNaN(varde);
    falt.classList.toggle('saknas', olasligt);
    if (olasligt) {
      falt.setAttribute('aria-invalid', 'true');
      state.olasliga.set(falt.id, { skrivet: falt.value, text: `”${falt.value.trim()}” går inte att läsa som ett tal (${falt.getAttribute('aria-label')}).` });
      return;
    }
    falt.removeAttribute('aria-invalid');
    state.olasliga.delete(falt.id);
    satt(Math.round(varde || 0));
  }

  const glomOlasliga = (borjan) => {
    for (const id of [...state.olasliga.keys()]) if (id.startsWith(borjan)) state.olasliga.delete(id);
  };

  // ── Förändringen av eget kapital ──────────────────────────────────────────

  const RADNAMN = new Map(T.RORELSER);
  const rubrik = (kolumn) => B.EK.get(kolumn).rubrik;
  const kan = (nyckel, kolumn) => kolumn !== B.TOTALT && B.EK.get(kolumn).rorelser.has(nyckel);
  const synliga = () => state.egnaRader.filter(rad => !rad.borta);

  function ritaEgetKapital() {
    const ruta = $('bygg-eget-kapital');
    const k = state.egetKapital;
    if (!k) { ruta.innerHTML = ''; return; }
    if (!state.egnaRader.length) rattarEk = false;

    const rader = k.rader.filter(rad => !(rattarEk && rad.egen));
    if (rattarEk) {
      /* Egna rader visas också när de är tomma: någon ska skriva i dem. */
      const plats = (nyckel) => T.RORELSER.findIndex(([n]) => n === nyckel);
      for (const egen of synliga()) {
        const at = rader.findIndex(rad => rad.summa || (rad.nyckel && plats(rad.nyckel) > plats(egen.nyckel)));
        rader.splice(at < 0 ? rader.length : at, 0, { label: RADNAMN.get(egen.nyckel), nyckel: egen.nyckel, falt: true, celler: egen.celler });
      }
    }
    const rad = (r) => `<tr class="${r.summa ? 'summa' : ''}"${r.nyckel ? ` data-nyckel="${r.nyckel}"` : ''}>
      <th scope="row">${esc(r.label)}${r.egen && !rattarEk ? ' <span class="ar-note-inline">rättad</span>' : ''}</th>
      ${k.kolumner.map(kolumn => {
        if (!r.falt) return cell(r.celler[kolumn]);
        if (kolumn === B.TOTALT) return `<td class="belopp" data-totalt>${B.fmt(radsumma(r.nyckel))}</td>`;
        return `<td class="belopp">${kan(r.nyckel, kolumn) ? beloppfalt(`ek-${r.nyckel}-${kolumn}`, r.celler[kolumn],
          `${r.label}, ${rubrik(kolumn)}`, 'ek:cell', `data-nyckel="${r.nyckel}" data-kolumn="${kolumn}"`) : ''}</td>`;
      }).join('')}
      ${rattarEk ? `<td>${r.falt ? knapp('Ta bort', 'ek:bort', `data-nyckel="${r.nyckel}" aria-label="Ta bort raden ${esc(r.label)}"`) : ''}</td>` : ''}</tr>`;

    const fler = !rattarEk ? [] : T.RORELSER.filter(([nyckel]) => !rader.some(r => r.nyckel === nyckel)
      && k.kolumner.some(kolumn => kan(nyckel, kolumn)));
    ruta.innerHTML = `
      <div class="ar-table-wrap"><table class="ar-table ar-matris">
        <thead><tr><th></th>${k.kolumner.map(kolumn => `<th class="belopp" scope="col">${esc(rubrik(kolumn))}</th>`).join('')}${
          rattarEk ? '<th></th>' : ''}</tr></thead>
        <tbody>${rader.map(rad).join('')}</tbody>
      </table></div>
      <div id="bygg-ek-skillnad">${skillnadEk()}</div>
      <div class="ar-btn-row">
        ${rattarEk ? knapp('Klar', 'ek:klar') : knapp('Rätta raderna', 'ek:ratta')}
        ${state.egnaRader.length ? knapp('Räkna ur bokföringen igen', 'ek:aterstall') : ''}
        ${fler.length ? `<select class="ar-fler" data-on-change="ek:ny" aria-label="Lägg till en rad"><option value="">Lägg till en rad …</option>${
          fler.map(([nyckel, namn]) => `<option value="${nyckel}">${esc(namn)}</option>`).join('')}</select>` : ''}
      </div>`;
  }

  const radsumma = (nyckel) => Object.values(state.egnaRader.find(rad => rad.nyckel === nyckel).celler)
    .reduce((sum, v) => sum + (v || 0), 0);

  function skillnadEk() {
    const { skillnader } = state.egetKapital;
    /* En ensam krona är avrundningen. */
    const krona = ({ belopp }) => Math.abs(belopp) === 1;
    return skillnader.length ? `<ul class="ar-problem${skillnader.every(krona) ? ' ar-info-list' : ''}">${skillnader.map((rad) =>
      `<li>${esc(rubrik(rad.kolumn))}: ${krona(rad) ? 'raderna skiljer en krona från utgående belopp. Det är avrundningen till hela kronor.'
        : `det fattas ${B.fmt(rad.belopp)} kr för att raderna ska gå från ingående till utgående belopp.`}</li>`).join('')}</ul>` : '';
  }

  function raknaEk() {
    state.egetKapital = B.egetKapitalMatris(state.statements, state.egnaRader);
  }

  // ── Anläggningsnoterna ────────────────────────────────────────────────────

  const nottabell = (rader) => `<div class="ar-table-wrap"><table class="ar-table ar-nottabell"><tbody>${rader.join('')}</tbody></table></div>`;
  const notrad = (etikett, varde, klass = '') => `<tr class="${klass}"><th scope="row">${esc(etikett)}</th>${varde}</tr>`;

  function visaNot(not) {
    const medIb = !!state.book.foregaende;
    return nottabell([
      ...not.delar.flatMap((del, i) => [
        ...(medIb ? [notrad(`Ingående ${N.NAMN[del.slag]}`, cell(del.ib), i ? 'grupp' : '')] : []),
        ...del.rorelser.map(r => notrad(r.etikett, cell(r.belopp))),
        notrad(`Utgående ${N.NAMN[del.slag]}`, cell(del.ub), 'summa'),
      ]),
      notrad('Redovisat värde', cell(not.summa), 'grupp summa'),
    ]);
  }

  function rattaNot(not) {
    const egen = state.egnaNoter[not.post];
    const mall = N.POST.get(not.post);
    const falt = (slag, element, varde, etikett) => `<td class="belopp">${beloppfalt(`not-${not.post}-${slag}-${element || 'ib'}`, varde,
      `${mall.rubrik}, ${etikett}`, 'not:cell', `data-post="${not.post}" data-slag="${slag}" data-element="${element}"`)}</td>`;
    const delar = mall.delar.filter(del => egen[del.slag]);
    const fler = mall.delar.map(del => [del, del.rorelser.filter(r => !egen[del.slag] || !(r.element in egen[del.slag].rorelser))])
      .filter(([, rorelser]) => rorelser.length);
    return nottabell([
      ...delar.flatMap((del, i) => [
        notrad(`Ingående ${N.NAMN[del.slag]}`, falt(del.slag, '', egen[del.slag].ib, `ingående ${N.NAMN[del.slag]}`), i ? 'grupp' : ''),
        ...del.rorelser.filter(r => r.element in egen[del.slag].rorelser)
          .map(r => notrad(r.etikett, falt(del.slag, r.element, egen[del.slag].rorelser[r.element], `${r.etikett}, ${N.NAMN[del.slag]}`))),
        notrad(`Utgående ${N.NAMN[del.slag]}`, `<td class="belopp" data-ub="${del.slag}"></td>`, 'summa'),
      ]),
      notrad('Redovisat värde', '<td class="belopp" data-summa></td>', 'grupp summa'),
    ]) + `<p class="ar-note-inline">Skriv det som minskar värdet med minustecken: avskrivningar, försäljningar.</p>
      <select class="ar-fler" data-on-change="not:ny" data-post="${not.post}" aria-label="Lägg till en rad i noten"><option value="">Lägg till en rad …</option>${
        fler.map(([del, rorelser]) => `<optgroup label="${esc(N.NAMN[del.slag].replace(/^./, c => c.toUpperCase()))}">${rorelser.map(r =>
          `<option value="${del.slag} ${r.element}">${esc(r.etikett)}</option>`).join('')}</optgroup>`).join('')}</select>`;
  }

  function notruta(not) {
    const { post } = not;
    const rattar = rattarNot.has(post);
    const id = `bygg-not-kommentar-${post}`;
    return `<h4>${esc(not.rubrik)}</h4>
      ${not.konton.length ? `<p class="ar-note-inline">Konto ${esc(not.konton.join(', '))}${not.egen && !rattar ? ', rättad av dig' : ''}</p>` : ''}
      ${rattar ? rattaNot(not) : visaNot(not)}
      <div data-skillnad></div>
      <div class="ar-btn-row">
        ${rattar ? knapp('Klar', 'not:klar', `data-post="${post}"`) : knapp('Rätta noten', 'not:ratta', `data-post="${post}"`)}
        ${state.egnaNoter[post] ? knapp('Räkna ur bokföringen igen', 'not:aterstall', `data-post="${post}"`) : ''}
      </div>
      <div class="ar-field"><label for="${id}">Kommentar till noten</label>
        <input type="text" id="${id}" value="${esc(state.minne[id] || '')}" data-on-input="bygg:minne" autocomplete="off"></div>`;
  }

  /** Summorna i en not, och skillnaden mot balansräkningen. */
  function summeraNot(not) {
    const ruta = $(`bygg-not-${not.post}`);
    for (const el of ruta.querySelectorAll('[data-ub]')) {
      const del = not.delar.find(d => d.slag === el.dataset.ub);
      el.textContent = B.fmt(del ? del.ub : 0);
    }
    const summa = ruta.querySelector('[data-summa]');
    if (summa) summa.textContent = B.fmt(not.summa);
    const bs = not.summa - not.skillnad;
    /* En krona från förra året är avrundningen. */
    ruta.querySelector('[data-skillnad]').innerHTML = not.skillnad
      ? `<ul class="ar-problem"><li>Noten slutar på ${B.fmt(not.summa)} kr, balansräkningen på ${B.fmt(bs)} kr.</li></ul>`
      : Math.abs(not.skillnadFg) > 1 ? `<ul class="ar-problem ar-info-list"><li>Noten börjar på ${B.fmt(not.ingaende)} kr, förra årets balansräkning slutade på `
        + `${B.fmt(not.ingaende - not.skillnadFg)} kr.</li></ul>` : '';
  }

  function ritaNot(not) {
    $(`bygg-not-${not.post}`).innerHTML = notruta(not);
    summeraNot(not);
    K.ritaAlla();
  }

  function ritaAnlaggningsnoter() {
    $('bygg-anlaggning-ruta').hidden = !state.noter.length;
    for (const post of [...rattarNot]) if (!state.egnaNoter[post]) rattarNot.delete(post);
    $('bygg-anlaggningsnoter').innerHTML = state.noter.map(not =>
      `<div class="ar-not" id="bygg-not-${not.post}">${notruta(not)}</div>`).join('');
    state.noter.forEach(summeraNot);
  }

  function raknaNot(post) {
    const not = N.egenNot(post, state.egnaNoter[post], state.statements);
    const at = state.noter.findIndex(n => n.post === post);
    not.konton = state.noter[at].konton;
    state.noter[at] = not;
    return not;
  }

  // ── Avskrivningstiderna ───────────────────────────────────────────────────

  function ritaAvskrivningar() {
    const noter = state.noter.length ? N.skrivsAv(state.noter) : [];
    $('bygg-avskrivning-ruta').hidden = !noter.length;
    $('bygg-avskrivningar').innerHTML = noter.map(not => {
      const falt = (del, etikett, varde, extra = '') => {
        const id = `bygg-avskr-${del}-${not.post}`;
        return `<div class="ar-field"><label for="${id}">${etikett}</label>
          <input type="text" id="${id}" value="${esc(varde)}" data-on-input="bygg:minne" autocomplete="off" ${extra}></div>`;
      };
      const minns = (del, annars = '') => {
        const id = `bygg-avskr-${del}-${not.post}`;
        if (id in state.minne) return state.minne[id];
        if (annars) K.satt(id, 'harlett');
        return annars;
      };
      const tid = N.avskrivningstid(not);
      return `<div class="ar-fields tre">
        ${falt('namn', 'Tillgång', minns('namn'), `placeholder="${esc(not.rubrik)}"`)}
        ${falt('ar', 'Avskrivningstid, år', minns('ar', tid ? String(tid) : ''), 'data-kravs="1"')}
        ${falt('procent', 'eller procent per år', minns('procent'))}
      </div>`;
    }).join('');
  }

  // ── De övriga ─────────────────────────────────────────────────────────────

  function ritaOvriga() {
    const s = state.statements;
    const poster = s ? T.IS.filter(row => B.POSTER.has(row.n) && s.is.get(row.n)) : [];
    $('bygg-exceptionella-poster').innerHTML = poster.map(({ n, l }) => `<label class="ar-kryss"><input type="checkbox"
      id="bygg-exceptionell-${n}" data-on-change="bygg:minne"${state.minne[`bygg-exceptionell-${n}`] ? ' checked' : ''}> ${esc(l)}</label>`).join('');
    const delade = s ? N.deladeSkulder(s.bs) : [];
    $('bygg-delade-ruta').hidden = !delade.length;
    $('bygg-delade-text').textContent = delade.map(({ namn }) => namn).join(', ');
  }

  /** En ny bok av samma år: det som öppnats för rättning men inte ändrats räknas ur den. */
  function klart() {
    rattarEk = false;
    rattarNot.clear();
    state.olasliga.clear();
    state.egnaRader = M.rattadeRader(state.book, state);
    state.egnaNoter = M.rattadeNoter(state.book, state);
  }

  function rita() {
    if (!state.book) { rattarEk = false; rattarNot.clear(); }
    ritaEgetKapital();
    ritaAnlaggningsnoter();
    ritaAvskrivningar();
    ritaOvriga();
    K.ritaAlla();
    /* Ett fält som inte finns längre har ingen att klaga hos. */
    for (const id of [...state.olasliga.keys()]) if (!$(id)) state.olasliga.delete(id);
    /* En not som bara skrivs när den behövs visas öppen när den är ifylld. */
    for (const ruta of document.querySelectorAll('#bygg-fler-noter details')) {
      if ([...ruta.querySelectorAll('input:not([type=checkbox]), textarea')].some(el => el.value.trim())) ruta.open = true;
    }
  }

  // ── Handlingar ────────────────────────────────────────────────────────────

  const andrad = () => { UI.efterFalt(); KVOT_ARSRED_UTKAST.sparaSnart(); };

  S.handlingar({
    'ek:ratta': () => {
      if (!state.egnaRader.length) {
        state.egnaRader = state.egetKapital.rader.filter(rad => rad.nyckel).map(({ nyckel, celler }) => {
          const { [B.TOTALT]: bort, ...egna } = celler;
          return { nyckel, celler: egna };
        });
        raknaEk();
      }
      rattarEk = true;
      ritaEgetKapital();
      const forst = document.querySelector('#bygg-eget-kapital input');
      if (forst) forst.focus();
      andrad();
    },
    'ek:klar': () => {
      rattarEk = false;
      glomOlasliga('ek-');
      state.egnaRader = M.rattadeRader(state.book, state);
      raknaEk();
      ritaEgetKapital();
      document.querySelector('#bygg-eget-kapital button').focus();
      andrad();
    },
    'ek:aterstall': () => {
      state.egnaRader = [];
      glomOlasliga('ek-');
      raknaEk();
      ritaEgetKapital();
      document.querySelector('#bygg-eget-kapital button').focus();
      andrad();
    },
    'ek:cell': (event, falt) => {
      const { nyckel, kolumn } = falt.dataset;
      las(falt, (belopp) => { state.egnaRader.find(rad => rad.nyckel === nyckel).celler[kolumn] = belopp; });
      raknaEk();
      falt.closest('tr').querySelector('[data-totalt]').textContent = B.fmt(radsumma(nyckel));
      $('bygg-ek-skillnad').innerHTML = skillnadEk();
      andrad();
    },
    'ek:ny': (event, val) => {
      const nyckel = val.value;
      const fanns = state.egnaRader.find(rad => rad.nyckel === nyckel);
      if (fanns) fanns.borta = false; else state.egnaRader.push({ nyckel, celler: {} });
      raknaEk();
      ritaEgetKapital();
      document.querySelector(`#bygg-eget-kapital tr[data-nyckel="${nyckel}"] input`).focus();
      andrad();
    },
    /* En struken rad finns kvar som tom. Annars räknade sidan fram den igen. */
    'ek:bort': (event, el) => {
      const rad = state.egnaRader.find(r => r.nyckel === el.dataset.nyckel);
      Object.assign(rad, { celler: {}, borta: true });
      glomOlasliga(`ek-${rad.nyckel}-`);
      raknaEk();
      ritaEgetKapital();
      document.querySelector('#bygg-eget-kapital .ar-btn-row button').focus();
      andrad();
    },

    'not:ratta': (event, { dataset: { post } }) => {
      const not = state.noter.find(n => n.post === post);
      if (!state.egnaNoter[post]) { state.egnaNoter[post] = N.tillEgen(not); raknaNot(post); }
      rattarNot.add(post);
      ritaNot(state.noter.find(n => n.post === post));
      const forst = $(`bygg-not-${post}`).querySelector('input');
      if (forst) forst.focus();
      andrad();
    },
    'not:klar': (event, { dataset: { post } }) => {
      rattarNot.delete(post);
      glomOlasliga(`not-${post}-`);
      if (!(post in M.rattadeNoter(state.book, state))) delete state.egnaNoter[post];
      UI.efterBokforing();
      const ruta = $(`bygg-not-${post}`);
      if (ruta) ruta.querySelector('button').focus();
      KVOT_ARSRED_UTKAST.sparaSnart();
    },
    'not:aterstall': (event, { dataset: { post } }) => {
      delete state.egnaNoter[post];
      rattarNot.delete(post);
      glomOlasliga(`not-${post}-`);
      UI.efterBokforing();
      const ruta = $(`bygg-not-${post}`);
      if (ruta) ruta.querySelector('button').focus();
      KVOT_ARSRED_UTKAST.sparaSnart();
    },
    'not:cell': (event, falt) => {
      const { post, slag, element } = falt.dataset;
      const egen = state.egnaNoter[post][slag];
      las(falt, (belopp) => { if (element) egen.rorelser[element] = belopp; else egen.ib = belopp; });
      summeraNot(raknaNot(post));
      andrad();
    },
    'not:ny': (event, val) => {
      const { post } = val.dataset;
      const [slag, element] = val.value.split(' ');
      const egna = state.egnaNoter[post];
      if (!egna[slag]) egna[slag] = { ib: 0, rorelser: {} };
      egna[slag].rorelser[element] = 0;
      ritaNot(raknaNot(post));
      ritaAvskrivningar();
      K.ritaAlla();
      $(`not-${post}-${slag}-${element}`).focus();
      andrad();
    },
  });

  return { rita, klart };
})();
