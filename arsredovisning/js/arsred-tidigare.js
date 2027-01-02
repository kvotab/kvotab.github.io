/* ==========================================================================
   arsred-tidigare.js — förra årets årsredovisning, som förslag

   Filen läses av arsred-lasare.js. Här visas det som hittats, ett förslag per
   rad med var det kommer ifrån, och det som kryssas för läggs in när någon ber
   om det. Ingenting fylls i av sig självt: att gissa ur text och skriva rakt
   in i en handling som ska lämnas in vore fel sorts hjälpsamhet.

   Bär filen taggar jämförs också dess belopp med jämförelseåret här. De ska
   vara desamma, och en skillnad betyder att något konto hör till en annan post
   än i fjol, eller att bokföringen ändrats efteråt.
   ========================================================================== */

const KVOT_ARSRED_TIDIGARE = (() => {
  'use strict';

  const B = KVOT_ARSRED_BYGG;
  const L = KVOT_ARSRED_LASARE;
  const N = KVOT_ARSRED_NOTER;
  const S = KVOT_ARSRED_SIDA;
  const K = KVOT_ARSRED_KALLA;
  const UI = KVOT_ARSRED_BYGG_UI;
  const esc = kvotEscapeHtml;
  const $ = (id) => document.getElementById(id);

  let last = null;       // { namn, handling, forslag, lika, noteringar, annat, inlagt }
  let vantar = null;     // en fil som kom före bokföringen
  let omgang = 0;        // en till för varje fil, och när sidan töms: ett svar på något äldre är för sent

  // ── Läsa ──────────────────────────────────────────────────────────────────

  /** Vad formuläret behöver, till den som letar. */
  function mal() {
    const varde = (id) => $(id).value;
    const period = (namn) => ({ from: varde(`bygg-${namn}-from`), tom: varde(`bygg-${namn}-tom`) });
    return {
      orgnr: varde('bygg-orgnr'),
      foretagsnamn: varde('bygg-foretagsnamn'),
      fg: period('fg'),
      aldre: [2, 3].map(index => ({ index, ...period(`ar${index}`) })).filter(year => year.from && year.tom),
      avskrivning: N.skrivsAv(UI.state.noter).map(({ post, rubrik }) => ({ post, rubrik })),
    };
  }

  /**
   * Läs filen och visa förslagen.
   *
   * @param {File} fil
   */
  async function las(fil) {
    if (!UI.state.book) {
      vantar = fil;
      notifyUser(`${fil.name} läses när bokföringen är inläst. Först då vet sidan vad som fattas.`);
      return;
    }
    if (S.forStor(fil, 64)) return;
    const ruta = $('tidigare-resultat');
    ruta.hidden = false;
    ruta.innerHTML = `<p class="ar-note-inline">Läser ${esc(fil.name)} …</p>`;
    last = null;
    const min = ++omgang;
    try {
      const handling = await L.las(fil);
      if (min !== omgang) return;
      last = { namn: fil.name, handling };
      foresla();
    } catch (error) {
      if (min !== omgang) return;
      if (!(error instanceof L.Lasfel)) reportFailure('arsred-tidigare.las', error, { userMessage: `${fil.name} gick inte att läsa.` });
      ruta.innerHTML = `<p class="ar-bad-mark">${esc(error instanceof L.Lasfel ? error.message : 'Filen gick inte att läsa.')}</p>`;
    }
  }

  /** Bokföringen är inläst: läs filen som väntade på den. */
  async function bokenFinns() {
    const fil = vantar;
    vantar = null;
    if (fil) await las(fil);
  }

  // ── Visa ──────────────────────────────────────────────────────────────────

  const lika = (a, b) => {
    const rent = (text) => String(text || '').replace(/\s+/g, ' ').trim();
    if (rent(a) === rent(b)) return true;
    const [x, y] = [B.tal(a), B.tal(b)];
    return Number.isFinite(x) && x === y;
  };

  /** Det som står i fältet nu. Fälten i noterna finns i minnet. */
  const nu = (id) => ($(id) ? $(id).value : UI.state.minne[id] || '');

  function foresla() {
    const { rader, noteringar, annat, osaker } = L.foresla(last.handling, mal());
    const forslag = rader.map(rad => {
      if (rad.personer) {
        const egna = UI.personer().filter(p => p.efternamn.trim());
        const samma = egna.length === rad.personer.length && egna.every((p, i) => p.efternamn === rad.personer[i].efternamn
          && p.tilltalsnamn === rad.personer[i].tilltalsnamn && p.roll === rad.personer[i].roll);
        return { ...rad, samma, vald: !annat && !osaker && !egna.length };
      }
      /* Det någon skrivit själv står kvar om inget annat sägs. Förvalet om
         redovisningsprinciperna har den lydelse K2 anger. Ur ett annat bolags
         årsredovisning är ingenting valt. */
      return { ...rad, samma: lika(nu(rad.id), rad.varde),
               vald: !annat && !osaker && K.kalla(rad.id) !== 'manuellt' && rad.id !== 'bygg-kommentar-eget-kapital'
                 && !(rad.id === 'bygg-principer' && K.kalla(rad.id) === 'forval') };
    });
    Object.assign(last, { forslag: forslag.filter(f => !f.samma), lika: forslag.filter(f => f.samma).length, noteringar, annat, inlagt: 0 });
    rita();
  }

  const kort = (text) => (text.length > 160 ? text.slice(0, 160).replace(/\s+\S*$/, '') + ' …' : text);
  const antal = (n) => `${n} ${n === 1 ? 'uppgift' : 'uppgifter'}`;

  function rita() {
    const ruta = $('tidigare-resultat');
    ruta.hidden = !last;
    if (!last) { ruta.innerHTML = ''; return; }
    const { namn, handling, forslag, noteringar, inlagt } = last;
    const kvar = forslag.length;
    ruta.innerHTML = `
      <p class="ar-note-inline"><b>${esc(namn)}</b>, ${handling.slag === 'iXBRL' ? 'läst ur taggarna.' : `tolkad ur texten i ${
        handling.slag === 'Word' ? 'Word-filen' : 'PDF-filen'}.`}
        ${inlagt ? `${antal(inlagt)} ${inlagt === 1 ? 'är inlagd' : 'är inlagda'}.` : ''}
        ${last.lika ? `${antal(last.lika)} står redan likadant här.` : ''}
        ${!kvar && !inlagt && !last.lika ? 'Ingenting i den gick att använda.' : ''}</p>
      ${noteringar.length ? `<ul class="ar-problem ar-info-list">${noteringar.map(text => `<li>${esc(text)}</li>`).join('')}</ul>` : ''}
      <div id="tidigare-jamforelse"></div>
      ${kvar ? `<div class="ar-table-wrap"><table class="ar-table tidigare">
        <thead><tr><th><span class="ar-dold">Använd</span></th><th>Uppgift</th><th>Värde</th><th>Källa</th></tr></thead>
        <tbody>${forslag.map((f, i) => `<tr>
          <td><input type="checkbox" id="forslag-${i}" data-index="${i}"${f.vald ? ' checked' : ''} data-on-change="tidigare:valt"></td>
          <td><label for="forslag-${i}">${esc(f.label)}</label></td>
          <td>${esc(kort(f.varde))}</td>
          <td class="ar-note-inline">${esc(f.kalla)}</td></tr>`).join('')}</tbody>
      </table></div>
      <div class="ar-btn-row"><button type="button" class="ar-btn primary" data-on-click="tidigare:anvand">Använd valda</button>
        <span class="ar-note-inline">Det som är tolkat ur text behöver läsas igenom.</span></div>` : ''}`;
    if (!kvar) ruta.querySelector('p').classList.add('ar-sist');
    jamfor();
    valt();
  }

  const kryssade = () => [...document.querySelectorAll('#tidigare-resultat input[data-index]')].filter(ruta => ruta.checked)
    .map(ruta => last.forslag[Number(ruta.dataset.index)]);

  function valt() {
    const knapp = document.querySelector('#tidigare-resultat [data-on-click="tidigare:anvand"]');
    if (knapp) knapp.disabled = !kryssade().length;
  }

  /** Jämförelseåret mot förra årets taggade belopp. Räknas om med kopplingen.
      Ett annat bolags belopp säger inget om det här bolagets. */
  function jamfor() {
    const ruta = $('tidigare-jamforelse');
    if (!ruta || !last || !UI.state.statements) return;
    const svar = last.handling.fakta.length && !last.annat ? L.jamfor(last.handling, $('bygg-fg-tom').value, UI.state.statements) : null;
    if (!svar) { ruta.innerHTML = ''; return; }
    if (!svar.olika.length) {
      ruta.innerHTML = `<p class="ar-ok-mark">Jämförelseåret är detsamma som i filen: ${svar.antal} belopp stämmer.</p>`;
      return;
    }
    const cell = (v) => `<td class="belopp">${B.fmt(v)}</td>`;
    ruta.innerHTML = `<details class="ar-mer" open><summary>${svar.olika.length} av ${svar.antal} belopp för jämförelseåret skiljer sig från filens</summary>
      <p>Hör ett konto till en annan post än förra året syns det här. Ändra kontots post i steg A2, så räknas listan om.</p>
      <div class="ar-table-wrap"><table class="ar-table"><thead><tr><th>Post</th><th class="belopp">I filen</th><th class="belopp">Här</th></tr></thead>
        <tbody>${svar.olika.map(({ namn, dar, har }) => {
          const tecken = B.displaySign(namn);
          return `<tr><th scope="row">${esc(B.labelOf(namn))}</th>${cell(dar * tecken)}${cell(har * tecken)}</tr>`;
        }).join('')}</tbody></table></div></details>`;
  }

  // ── Använda ───────────────────────────────────────────────────────────────

  S.handlingar({
    'tidigare:valt': valt,
    'tidigare:anvand': () => {
      const valda = kryssade();
      if (!valda.length) return;
      const varden = {};
      const kallor = {};
      let folk = null;
      for (const f of valda) {
        if (f.personer) { folk = f.personer; continue; }
        varden[f.id] = f.varde;
        /* Ett taggat värde är detsamma som lämnades in i fjol. Ett tolkat är
           en läsning av prosa. Skillnaden följer med fältet. */
        kallor[f.id] = f.exakt ? 'fjolaret-taggat' : 'fjolaret-text';
      }
      UI.laggIn(varden, folk, kallor);
      UI.efterBokforing();
      last.inlagt += valda.length;
      last.forslag = last.forslag.filter(f => !valda.includes(f)).map(f => ({ ...f, vald: false }));
      rita();
      notifyUser(`${antal(valda.length)} ${valda.length === 1 ? 'är inlagd' : 'är inlagda'}.`, { tone: 'success' });
      KVOT_ARSRED_UTKAST.sparaSnart();
    },
  });

  function tom() {
    omgang++;
    last = null;
    vantar = null;
    rita();
  }

  function init() {
    S.slappyta('tidigare-drop', 'tidigare-file-input', (filer) => las(S.enda(filer)));
  }

  return { init, las, tom, bokenFinns, jamfor };
})();
