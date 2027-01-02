/* ==========================================================================
   arsred.js — del B, att granska en handling innan den lämnas in

   Filen läses in, kontrolleras av arsred-kontroll.js, visas så som den ser ut
   och går att gå igenom tagg för tagg. Den kan komma från del A, från ett
   bokslutsprogram eller från någon annan.

   Sidan lämnar inte in den, och är inte tänkt att göra det. Bolagsverkets
   tjänst släpper bara igenom den som har ett avtal, visar upp ett certifikat
   och ringer från en adress de öppnat för. En webbläsare gör inget av det.

   Ingenting laddas upp och ingenting sparas.
   ========================================================================== */

const KVOT_ARSRED = (() => {
  'use strict';

  const C = KVOT_ARSRED_KONTROLL;
  const L = KVOT_ARSRED_LASARE;
  const B = KVOT_ARSRED_BYGG;
  const S = KVOT_ARSRED_SIDA;
  const esc = kvotEscapeHtml;
  const $ = (id) => document.getElementById(id);

  const TOM = () => ({ namn: '', ur: '', handling: null, summa: '', urval: 'alla', visad: false });
  const state = TOM();
  let visning = null;
  let omgang = 0;      // en till för varje fil, och när den stängs: den som läses klart efter det är för sen

  // ── Läsa in ───────────────────────────────────────────────────────────────

  /**
   * SHA-256 av filen. Samma fil ger samma summa i morgon, och en fil som fått
   * en enda byte ändrad gör det inte. Bolagsverket skickar tillbaka samma summa
   * när en handling kommit in.
   *
   * @param {Uint8Array} bytes
   * @returns {Promise<string>} tom där webbläsaren inte räknar den
   */
  async function sha256(bytes) {
    if (!(window.crypto && window.crypto.subtle)) return '';
    const summa = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(summa, b => b.toString(16).padStart(2, '0')).join('');
  }

  /** Årsredovisningen ur en zip: den största sidan i den. */
  async function urZip(bytes) {
    const sidor = L.zipfiler(bytes).filter(fil => /\.x?html?$/i.test(fil.namn) && !/(^|\/)(__MACOSX|\.)/.test(fil.namn));
    if (!sidor.length) throw new L.Lasfel('Zip-filen har ingen .xhtml- eller .html-fil i sig.');
    let vald = null;
    for (const fil of sidor) {
      const innehall = await fil.las();
      if (!vald || innehall.length > vald.innehall.length) vald = { namn: fil.namn, innehall };
    }
    return vald;
  }

  /**
   * Läs in en fil och granska den.
   *
   * @param {File} fil
   */
  async function las(fil) {
    if (S.forStor(fil, 64)) return;
    const min = ++omgang;
    let bytes = new Uint8Array(await fil.arrayBuffer());
    let ur = '';
    try {
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
        if (/\.docx$/i.test(fil.name)) throw new L.Lasfel('En Word-fil har inga taggar att granska. Välj årsredovisningens .xhtml-fil.');
        const vald = await urZip(bytes);
        ({ innehall: bytes } = vald);
        ur = vald.namn;
      } else if (/^%PDF/.test(new TextDecoder('latin1').decode(bytes.subarray(0, 4)))) {
        throw new L.Lasfel('En PDF har inga taggar att granska. Välj årsredovisningens .xhtml-fil.');
      }
    } catch (error) {
      if (min !== omgang) return;
      if (!(error instanceof L.Lasfel)) throw error;
      showFailureBanner(error.message, 'error');
      return;
    }
    const summa = await sha256(bytes);
    if (min !== omgang) return;
    Object.assign(state, TOM(), { namn: fil.name, ur, handling: C.oppna(bytes), summa });
    visning.tom();
    $('fil-visning').open = false;
    rita();
  }

  // ── Rita ──────────────────────────────────────────────────────────────────

  function rita() {
    ritaFilen();
    granska();
    ritaTaggar();
  }

  const faktum = (namn) => {
    const f = state.handling.fakta.find(g => g.namn === namn);
    return f ? f.text : '';
  };

  function ritaFilen() {
    const ruta = $('file-summary');
    const h = state.handling;
    ruta.hidden = !h;
    $('fil-knappar').hidden = !h;
    $('fil-visning').hidden = !h || !h.doc;
    if (!h) { ruta.innerHTML = ''; return; }
    $('export-knapp').disabled = !h.doc;
    const [from, tom2] = [faktum('RakenskapsarForstaDag'), faktum('RakenskapsarSistaDag')];
    const rad = (namn, varde) => (varde ? `<dt>${namn}</dt><dd>${varde}</dd>` : '');
    ruta.innerHTML = `<dl class="ar-facts">
      ${rad('Fil', `${esc(state.namn)}${state.ur ? `, ${esc(state.ur)}` : ''} <span class="ar-note-inline">${esc(kvotFormatBytes(h.bytes.length))}</span>`)}
      ${rad('Företag', esc([faktum('ForetagetsNamn'), faktum('Organisationsnummer')].filter(Boolean).join(', ')))}
      ${rad('Räkenskapsår', from && tom2 ? esc(`${from} – ${tom2}`) : '')}
      ${rad('Kontrollsumma', state.summa ? `<code class="ar-summa">${esc(state.summa)}</code> <span class="ar-note-inline">SHA-256</span>` : '')}
    </dl>`;
  }

  const NIVA = Object.freeze({ error: 'Fel', warn: 'Se över', info: 'Att veta', ok: 'I ordning' });

  function granska() {
    const ruta = $('findings');
    if (!state.handling) {
      ruta.innerHTML = '<p class="ar-empty">Här står vad kontrollen hittar när en fil är inläst.</p>';
      $('findings-count').textContent = '';
      return;
    }
    const svar = C.granska(state.handling, { orgnr: $('orgnr').value, typ: $('typ').value });
    const niva = (namn) => svar.filter(s => s.niva === namn);
    const [fel, over, veta, ok] = ['error', 'warn', 'info', 'ok'].map(niva);
    $('findings-count').textContent = [fel.length ? `${fel.length} fel` : 'Inga fel', over.length ? `${over.length} att se över` : '',
      `${ok.length} i ordning`].filter(Boolean).join(', ');
    const oppen = $('findings-ok') && $('findings-ok').open;
    ruta.innerHTML = [...fel, ...over, ...veta].map(rad).join('')
      + (ok.length ? `<details class="ar-mer" id="findings-ok"${oppen ? ' open' : ''}><summary>${ok.length} kontroller gick igenom</summary>${ok.map(rad).join('')}</details>` : '');
  }

  const rad = ({ niva, rubrik, detalj, fakta }) => `<div class="ar-finding ar-${niva}">
    <span class="ar-badge">${NIVA[niva]}</span>
    <div>
      <div class="ar-finding-title">${esc(rubrik)}</div>
      ${detalj ? `<div class="ar-finding-detail">${esc(detalj)}</div>` : ''}
      ${fakta.some(i => !state.handling.fakta[i].dold) ? `<button type="button" class="ar-lank" data-on-click="ar:visa" data-fakta="${fakta.join(' ')}">Visa i handlingen</button>` : ''}
    </div></div>`;

  // ── Taggarna ──────────────────────────────────────────────────────────────

  const URVAL = {
    alla: ['Alla', () => true],
    belopp: ['Belopp', f => f.siffra],
    text: ['Texter', f => !f.siffra && !f.dold],
    dolda: ['Dolda', f => f.dold],
  };

  const arTal = (f) => f.siffra && !Number.isNaN(f.varde);
  const arProcent = (f) => arTal(f) && f.procent;
  /* Ett val ur en lista står som se-mem-base:SprakSvenskaMember. */
  const varde = (f) => (/List$/.test(f.namn) ? f.text.replace(/^[\w-]+:/, '').replace(/Member$/, '')
    : !arTal(f) ? f.text
    : arProcent(f) ? `${L.iProcent(f)} %`
    : f.varde.toLocaleString('sv-SE', { maximumFractionDigits: 2 }));
  const vik = (text) => String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function ritaTaggar() {
    const fakta = state.handling ? state.handling.fakta : [];
    $('steg-b3').hidden = !fakta.length;
    if (!fakta.length) { $('taggar').innerHTML = ''; return; }
    $('taggar').innerHTML = `
      <div class="ar-verktyg">
        <div class="ar-val" role="group" aria-label="Vilka taggar som visas">
          ${Object.entries(URVAL).map(([namn, [text, galler]]) => `<button type="button" data-urval="${namn}" data-on-click="ar:urval"
            aria-pressed="${namn === state.urval}"><span class="text">${text}</span> <span class="antal">${fakta.filter(galler).length}</span></button>`).join('')}
        </div>
        <input type="text" id="tagg-sok" placeholder="Sök efter namn eller värde" aria-label="Sök bland taggarna" data-on-input="ar:sok" autocomplete="off">
      </div>
      <div class="ar-table-wrap ar-rulle" tabindex="0" role="region" aria-label="Taggarna">
        <table class="ar-table ar-taggar"><thead><tr><th>Uppgift</th><th>År</th><th>Värde</th><th></th></tr></thead><tbody></tbody></table>
      </div>`;
    ritaTaggrader();
  }

  function ritaTaggrader() {
    const { fakta } = state.handling;
    const ord = vik($('tagg-sok').value).split(/\s+/).filter(Boolean);
    const visas = fakta.filter(URVAL[state.urval][1]).filter(f => {
      if (!ord.length) return true;
      const text = vik(`${C.etikett(f)} ${f.namn} ${varde(f)} ${f.siffra ? Math.abs(f.varde) : ''}`).replace(/[\s\u00a0\u202f]+/g, ' ');
      return ord.every(o => text.includes(o) || text.replace(/ /g, '').includes(o));
    });
    $('tagg-antal').textContent = visas.length === fakta.length ? `${fakta.length} taggar` : `${visas.length} av ${fakta.length} taggar`;
    document.querySelector('.ar-taggar th:nth-child(3)').classList.toggle('belopp', state.urval === 'belopp');
    document.querySelector('.ar-taggar tbody').innerHTML = visas.length ? visas.map(f => `<tr>
      <td>${esc(C.etikett(f))} <span class="ar-element">${esc(f.namn)}</span></td>
      <td class="ar">${esc(f.period ? f.period.tom : '')}</td>
      <td class="${f.siffra ? 'belopp' : 'text'}">${esc(varde(f).length > 220 ? varde(f).slice(0, 220) + ' …' : varde(f))}</td>
      <td>${f.dold ? '<span class="ar-note-inline">dold</span>' : `<button type="button" class="ar-lank" data-on-click="ar:visa" data-fakta="${f.index}"
        aria-label="Visa ${esc(C.etikett(f))} i handlingen">Visa</button>`}</td></tr>`).join('')
      : '<tr><td colspan="4">Ingen tagg passar det du söker.</td></tr>';
  }

  /** Visa handlingen, från början första gången. */
  function visaHandlingen() {
    if (!state.handling || !state.handling.doc || !$('fil-visning').open) return;
    if (!state.visad) state.visad = visning.visa(state.handling.text, true);
  }

  // ── Handlingar ────────────────────────────────────────────────────────────

  function csv() {
    const huvud = ['Uppgift', 'Element', 'Från', 'Till', 'Värde', 'Enhet', 'Dold'];
    const rader = state.handling.fakta.map(f => [C.etikett(f), f.qname, f.period ? f.period.from : '', f.period ? f.period.tom : '',
      arProcent(f) ? L.iProcent(f) : arTal(f) ? String(f.varde).replace('.', ',') : f.text, arProcent(f) ? '%' : f.enhet, f.dold ? 'ja' : '']);
    const text = [huvud, ...rader].map(r => r.map(kvotCsvCell).join(';')).join('\r\n');
    /* Med en BOM först läser Excel å, ä och ö rätt. */
    S.spara(new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' }), state.namn.replace(/\.\w+$/, '') + '-taggar.csv');
  }

  const exportera = (slag) => KVOT_ARSRED_EXPORT.exportDocument(state.handling.text, slag, state.namn);

  S.handlingar({
    'ar:recheck': (event, falt) => {
      /* Numret följer bokföringen tills någon skriver ett eget. */
      if (falt && falt.id === 'orgnr' && event.isTrusted) delete falt.dataset.ifylld;
      granska();
    },
    'ar:docx': () => exportera('docx'),
    'ar:pdf': () => exportera('pdf'),
    'ar:csv': csv,
    'ar:clear': () => {
      omgang++;
      Object.assign(state, TOM());
      visning.tom();
      $('fil-visning').open = false;
      rita();
      $('drop-zone').focus();
    },
    'ar:urval': (event, knapp) => {
      state.urval = knapp.dataset.urval;
      for (const el of document.querySelectorAll('#taggar [data-urval]')) el.setAttribute('aria-pressed', String(el === knapp));
      ritaTaggrader();
    },
    'ar:sok': ritaTaggrader,
    'ar:taggar': (event, ruta) => visning.taggar(ruta.checked),
    'ar:visa': (event, knapp) => {
      const platser = knapp.dataset.fakta.split(' ').map(Number);
      $('fil-visning').open = true;
      visaHandlingen();
      visning.nar(() => {
        if (!visning.hitta(platser)) notifyUser('Uppgiften syns inte i handlingen.');
        else $('fil-ram').scrollIntoView({ block: 'nearest' });
      });
    },
  });

  // ── Start ─────────────────────────────────────────────────────────────────

  function init() {
    visning = S.visning('fil-ram');
    S.slappyta('drop-zone', 'file-input', (filer) => las(S.enda(filer)));
    $('fil-visning').addEventListener('toggle', visaHandlingen);
    rita();
  }

  return { init, las };
})();
