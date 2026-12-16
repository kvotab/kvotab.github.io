/*
  dose_coefficients.html: the decay data at hand.

  Each system calculates with its own decay data (ICRP 38 in the ICRP 60
  system, ICRP 107 in the ICRP 103 one), or with decay data made from a
  release of ENSDF: one made on this site (dose_coefficients/data/ensdf/, by
  dose_coefficients/scripts/gen-dose-ensdf.mjs), or one a visitor opens, made in this browser
  (ensdf-make-worker.js) and kept in it (decay-store.js). A choice is '' for
  the system's own, 'ensdf:' and a release's id, or 'open:' and the key
  under which ensdf-sources.js keeps the files opened -- the same key on
  the Chart of Nuclides and Radionuclide Decay Chains, which offer the
  release too. NNDC's archive is offered as well ('nndc:' and an id): its
  server lets no other site read its files, so choosing one says where to
  download it.

  Three menus offer the choice: the settings', the Batch tab's and Radon at
  home's. Each is a part of the page with a decayMenu() (ui-base.js).
*/
import { $, h, progress, status, tell } from './ui-base.js';
import { listFolders, removeFolder, MAKE_VERSION } from './decay-store.js';

export const OWN_DECAY = { 60: 'ICRP 38', 103: 'ICRP 107' };
export const DECAY = { releases: [], opened: [], made: new Map(), archive: null, making: new Map() };
const SRC = () => window.KVOT_ENSDF_SOURCES || null; // ensdf-sources.js: the files opened, and NNDC's archive
export async function loadDecayReleases() {
  try {
    const r = await fetch(new URL('../data/ensdf/index.json', import.meta.url));
    if (r.ok) DECAY.releases = (await r.json()).releases || [];
  } catch { /* the system's own decay data only */ }
  await refreshOpened();
  // NNDC's archive, for the menus' last group, when it comes.
  SRC()?.archive().then((a) => { DECAY.archive = a; refreshDecayMenus(); }, () => {});
}
/** The releases opened in this browser (on any of the ENSDF pages), and the decay data made of them here. */
async function refreshOpened() {
  const transient = DECAY.opened.filter((r) => r.transient);
  try { DECAY.opened = SRC() ? await SRC().IDB.list() : []; } catch { DECAY.opened = []; }
  for (const t of transient) if (!DECAY.opened.some((r) => r.key === t.key)) DECAY.opened.push(t);
  try { DECAY.made = new Map((await listFolders()).map((f) => [f.key, f])); } catch { DECAY.made = new Map(); }
}
export const decayRelease = (decay) => { const m = /^ensdf:(\w+)$/.exec(decay || ''); return m ? DECAY.releases.find((r) => r.id === m[1]) || null : null; };
export const openedOf = (decay) => { const m = /^open:([\s\S]+)$/.exec(decay || ''); return m ? DECAY.opened.find((r) => r.key === m[1]) || null : null; };
/** The decay data of a choice in words: 'ICRP 107', 'ENSDF 2026-09-01'. */
export const decayLabel = (decay, system) => (!decay ? OWN_DECAY[system]
  : decayRelease(decay)?.label || openedOf(decay)?.label || decay.replace(/^open:/, '').split('|')[0]);
export const decayValid = (decay) => !decay || !!decayRelease(decay) || !!openedOf(decay);
export const openedDate = (r) => new Date(r.opened || Date.now()).toISOString().slice(0, 10);
/** A select's options: the system's own decay data, then the releases of ENSDF on this site, opened here, and at NNDC. */
export function decayOptions(system, current) {
  const opt = (value, text) => h('option', { value, selected: value === (current || '') }, text);
  const group = (label, opts) => (opts.length ? h('optgroup', { label }, ...opts) : null);
  const opened = [...DECAY.opened].sort((p, q) => (q.opened || 0) - (p.opened || 0)).map((r) => opt(`open:${r.key}`, `${r.label} (opened ${openedDate(r)})`));
  const have = new Set([...DECAY.releases, ...DECAY.opened].map((r) => r.label));
  const nndc = (DECAY.archive?.releases || []).filter((r) => !have.has(r.label))
    .map((r) => opt(`nndc:${r.id}`, `${r.label}${r.missing ? ' (incomplete)' : r.files.length > 1 ? ` (${r.files.length} parts)` : ''}`));
  return [opt('', `${OWN_DECAY[system]}, the system’s own`),
    group('ENSDF on this site', DECAY.releases.map((r) => opt(`ensdf:${r.id}`, r.label))),
    group('ENSDF opened in this browser', opened),
    group('ENSDF at NNDC: download, then open', nndc)].filter(Boolean);
}
/* The menus again, after the releases at hand change. */
export const refreshDecayMenus = () => tell('decayMenu');

/* Decay data made in this browser from a release opened: in a worker of
   their own, once; kept for the next visit. */
let makeWorker = null, makeSeq = 0;
const makeJobs = new Map();
function makeDecay(files, key) {
  if (!makeWorker) {
    makeWorker = new Worker(new URL('./ensdf-make-worker.js', import.meta.url), { type: 'module' });
    makeWorker.onmessage = (ev) => {
      const m = ev.data || {}, job = makeJobs.get(m.id);
      if (!job) return;
      if (m.type === 'progress') { job.progress(m); return; }
      makeJobs.delete(m.id);
      if (m.type === 'made') job.resolve(m); else job.reject(new Error(m.message || 'the decay data could not be made'));
    };
    makeWorker.onerror = (ev) => {
      ev.preventDefault();
      for (const [id, job] of makeJobs) { makeJobs.delete(id); job.reject(new Error(ev.message || 'the worker that makes decay data failed to start')); }
      makeWorker = null;
    };
  }
  const names = files.map((f) => f.name).join(', ');
  const t0 = performance.now();
  return new Promise((resolve, reject) => {
    const id = ++makeSeq;
    makeJobs.set(id, {
      resolve: (m) => { progress(null); resolve({ ...m, s: (performance.now() - t0) / 1000 }); },
      reject: (err) => { progress(null); reject(err); },
      progress: (m) => {
        const what = m.stage === 'reading' ? `reading ${m.done} of ${m.total} files`
          : m.stage === 'sorting' ? `picking the decay data sets (${m.done} of ${m.total} files)` : 'computing the radiations';
        status(`Making decay data from ${names}: ${what}…`);
        progress(m.stage === 'reading' ? 0.45 * m.done / m.total : m.stage === 'sorting' ? 0.45 + 0.45 * m.done / m.total : 0.95);
      },
    });
    makeWorker.postMessage({ id, type: 'make', files, key });
  });
}
/** Make sure the decay data of a choice can be read by the calculation workers (made, and by this version). */
export function ensureDecay(decay) {
  const rec = openedOf(decay);
  if (!rec) return Promise.resolve();
  const made = DECAY.made.get(rec.key);
  if (made && made.version === MAKE_VERSION) return Promise.resolve();
  if (!DECAY.making.has(rec.key)) {
    DECAY.making.set(rec.key, makeDecay(rec.files, rec.key)
      .then(async (m) => {
        await refreshOpened();
        status(`${rec.label}: decay data made in ${m.s.toFixed(0)} s, ${m.nuclides.toLocaleString('en')} radionuclides; kept in this browser.`, 'ok');
      })
      .finally(() => DECAY.making.delete(rec.key)));
  }
  return DECAY.making.get(rec.key);
}

/* Files a visitor opens: a release zip (or its parts) or ENSDF text. They are
   kept where the ENSDF pages keep theirs, and their decay data are made: the
   choice that names them, or null where they could not be. */
export async function openRelease(list) {
  const files = [...(list || [])].filter((f) => f && f.size);
  if (!files.length) return null;
  closeGet();
  const total = files.reduce((t, f) => t + f.size, 0);
  const limit = kvotFileTooLarge({ name: files.length === 1 ? files[0].name : 'The selection', size: total }, 1024 ** 3);
  if (limit.tooLarge) { status(limit.reason, 'error'); return null; }
  let m;
  try {
    m = await makeDecay(files, null);
  } catch (err) {
    status(`Could not make decay data from ${files.map((f) => f.name).join(', ')}: ${err.message}`, 'error');
    return null;
  }
  const rec = { key: m.key, label: m.label, names: files.map((f) => f.name), size: total, opened: Date.now(), files };
  try { await SRC()?.IDB.put(rec); } catch { rec.transient = true; }
  if (!SRC()) rec.transient = true;
  if (rec.transient) DECAY.opened.push(rec);
  await refreshOpened();
  status(`${m.label}: decay data made in ${m.s.toFixed(0)} s, ${m.nuclides.toLocaleString('en')} radionuclides${rec.transient ? '; this browser keeps no files for the page, so open it again next time' : '; kept in this browser, here and on the ENSDF pages'}.`, 'ok');
  return `open:${m.key}`;
}

/* A release opened is no longer kept: here, on the ENSDF pages, nor its decay
   data. What was kept of it, or null if it was not a release opened. */
export async function forgetRelease(decay) {
  const rec = openedOf(decay);
  if (!rec) return null;
  try { if (!rec.transient) await SRC()?.IDB.remove(rec.key); } catch { /* gone already */ }
  try { await removeFolder(rec.key); } catch { /* none kept */ }
  DECAY.opened = DECAY.opened.filter((r) => r.key !== rec.key);
  await refreshOpened();
  return rec;
}

/* A release of NNDC's archive that is not to hand: where to download it, and
   how to open it once it is here. */
function showGet(id) {
  const a = DECAY.archive, rel = a?.releases.find((r) => r.id === id);
  if (!rel) return;
  const many = rel.files.length > 1;
  const dash = (range) => range.replace('-', '–');
  const link = (f, i) => [h('a', { href: a.base + f, target: '_blank', rel: 'noopener noreferrer', download: '' }, f.split('/').pop()),
    rel.parts ? h('span', { class: 'dc-get-dim' }, ` A = ${dash(rel.parts[i])}`) : null];
  $('dcGetTitle').textContent = `${rel.label} from NNDC`;
  $('dcGetBody').replaceChildren(
    h('p', {}, 'This release is not on this site. Download it from NNDC’s archive and open it here: the page reads it in your browser and makes its decay data, in some ten seconds, and uploads nothing. It cannot fetch the release for you, as NNDC’s server does not let other sites read its files.'),
    h('ol', {},
      h('li', {}, many ? `Download its ${rel.files.length} parts, one for each range of mass numbers:` : 'Download ', many ? h('ul', {}, rel.files.map((f, i) => h('li', {}, ...link(f, i)))) : link(rel.files[0], 0)),
      h('li', {}, 'Choose ', h('b', {}, `Open the downloaded ${many ? 'files' : 'file'}…`), many ? ' and pick the parts together' : '', `, or drop ${many ? 'them' : 'it'} on the page.`)),
    rel.missing ? h('p', { class: 'dc-get-warn' }, `NNDC lists no part of this release for A = ${rel.missing.map(dash).join(', ')}, so it will have no nuclides there.`) : '',
    h('p', { class: 'dc-get-dim' }, 'It is then kept in this browser, in the Decay data menus and on the Chart of Nuclides and Radionuclide Decay Chains, until you choose Forget.'));
  $('dcGetOpen').textContent = `Open the downloaded ${many ? 'files' : 'file'}…`;
  if (!$('dcGet').open) $('dcGet').showModal();
}
export function closeGet() {
  if ($('dcGet').open) $('dcGet').close();
}
/* A menu's choice of a release at NNDC is no choice of decay data: the menu
   goes back to what it had, and the page says where to get the release. */
export function archiveChosen(sel, current) {
  if (!sel.value.startsWith('nndc:')) return false;
  const id = sel.value.slice(5);
  sel.value = current;
  showGet(id);
  return true;
}
