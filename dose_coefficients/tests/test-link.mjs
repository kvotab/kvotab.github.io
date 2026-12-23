#!/usr/bin/env node
/*
  dose_coefficients.html: what stands after the # of the page's address
  (link.js), in Node.

      node dose_coefficients/tests/test-link.mjs [--verbose]

    - every choice there is goes into an address and comes out of it as it
      was: both systems, every route, form names with signs in them, decay
      data, aerosol sizes, some ages or all, the settings, the tabs
    - what has its default is left out, and what is left out is the default
    - an address of another kind, or a spoilt one, asks for nothing it does
      not say, and for no value that the page has not
    - the lists of values are those of the page's own menus (read from
      dose_coefficients.html)

  Exit status is 0 when every check passes.
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JS = path.resolve(HERE, '../js');
const VERBOSE = process.argv.includes('--verbose');
const { linkOf, linkChoices, TABS, AGE_WORD, CUTOFFS, CUTOFF, RTOLS, RTOL } = await import(path.join(JS, 'link.js'));
const { AGES } = await import(path.join(JS, 'tissues.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok && !VERBOSE || !detail ? '' : `: ${detail}`}`);
  if (!ok) failures.push(label);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---- there and back ----------------------------------------------------------------- */
{
  const bad = [];
  let n = 0;
  for (const system of ['60', '103']) for (const [route, form, amad] of [['ingestion', 'soluble', null], ['inhalation', 'F', '1'], ['inhalation', 'Type M: citrate & oxide; f1=0.1 #2 +50 %', '0.3'], ['injection', 'blood', null], ['external', 'surface', null]]) {
    for (const decay of ['', 'ensdf:260901', 'open:my file.zip|1234 å']) for (const ages of [[...AGES], [365], [100, 7300]]) for (const cutoff of CUTOFFS) for (const rtol of RTOLS) for (const tab of [null, 'coef', 'chain', 'compare']) {
      if (route === 'external' && (cutoff !== CUTOFF || rtol !== RTOL)) continue;
      if (system === '60' && (cutoff !== CUTOFF || (route === 'external' && ages.length < 6))) continue;
      const c = { system, nuclide: 'Am-242m', route, form, decay, amad, ages, cutoff, rtol, tab }, back = linkChoices(`#${linkOf(c)}`);
      n++;
      if (!same(back, { system, decay, nuclide: 'Am-242m', route, form, amad, ages, cutoff, rtol, tab: tab || 'coef', run: true })) bad.push([linkOf(c), back]);
    }
  }
  check(`every choice comes back out of its address as it went in (${n} of them)`, n > 800 && !bad.length, JSON.stringify(bad.slice(0, 2)));
}

/* ---- what has its default is left out ------------------------------------------------- */
{
  const plain = { system: '103', nuclide: 'Cs-137', route: 'ingestion', form: 'soluble', decay: '', amad: null, ages: [...AGES], cutoff: CUTOFF, rtol: RTOL, tab: 'coef' };
  check('a result with nothing but the usual has four things in its address', linkOf(plain) === 'system=103&nuclide=Cs-137&route=ingestion&form=soluble', linkOf(plain));
  check('and such an address asks for the usual, whatever the last visit had', same(linkChoices('system=103&nuclide=Cs-137&route=ingestion&form=soluble'), { system: '103', decay: '', nuclide: 'Cs-137', route: 'ingestion', form: 'soluble', amad: null, ages: [...AGES], cutoff: CUTOFF, rtol: RTOL, tab: 'coef', run: true }));
  check('the ages are in words, youngest first', linkOf({ ...plain, ages: [7300, 100] }).endsWith('&ages=3mo+adult'), linkOf({ ...plain, ages: [7300, 100] }));
  check('a cut-off is the ICRP 103 system’s only, and external exposure has nothing under Calculation', !linkOf({ ...plain, system: '60', cutoff: '0' }).includes('cutoff') && linkOf({ ...plain, cutoff: '0' }).endsWith('&cutoff=0') && !/cutoff|rtol/.test(linkOf({ ...plain, route: 'external', form: 'surface', cutoff: '0', rtol: '1e-8' })));
  check('nor has it ages in the ICRP 60 system, which has the adult’s only', !linkOf({ ...plain, system: '60', route: 'external', form: 'surface', ages: [7300] }).includes('ages') && linkOf({ ...plain, route: 'external', form: 'surface', ages: [7300] }).includes('ages=adult'));
  check('a tab by itself is its name; the first has no address', linkOf({ tab: 'batch' }) === 'tab=batch' && linkOf({ tab: 'coef' }) === '' && linkOf({}) === '' && linkOf({ tab: 'nowhere' }) === '');
}

/* ---- other addresses ------------------------------------------------------------------- */
{
  check('a tab by itself is shown and nothing calculated', same(linkChoices('#tab=radon'), { tab: 'radon' }));
  check('an address that asks for neither is none of these', [null, '', '#', '#help-60', '#tab=nowhere', '#something', '#nuclide='].every((t) => linkChoices(t) === null));
  const odd = linkChoices('#system=103&nuclide=Cs-137&route=ingestion&form=soluble&cutoff=0.5&rtol=abc&ages=2y+pensioner&tab=%3Cb%3E');
  check('a value that the page has not is its default', odd.cutoff === CUTOFF && odd.rtol === RTOL && same(odd.ages, [...AGES]) && odd.tab === 'coef', JSON.stringify(odd));
  const written = linkChoices('#system=103&nuclide=Cs-137&route=ingestion&form=soluble&cutoff=0.0001&rtol=1E-8&ages=ADULT,1y');
  check('a value written another way is the menu’s own', written.cutoff === '1e-4' && written.rtol === '1e-8' && same(written.ages, [365, 7300]), JSON.stringify(written));
}

/* ---- the page’s own lists ----------------------------------------------------------------- */
{
  const html = fs.readFileSync(path.resolve(HERE, '../../dose_coefficients.html'), 'utf8');
  const options = (id) => { const at = html.indexOf(`<select id="${id}"`); return [...html.slice(at, html.indexOf('</select>', at)).matchAll(/<option value="([^"]*)"( selected)?/g)].map((m) => [m[1], !!m[2]]); };
  check('the cut-offs and tolerances are those of the menus, and their defaults what a menu starts at',
    same(options('dcCutoff').map(([v]) => v), CUTOFFS) && options('dcCutoff').find(([, s]) => s)[0] === CUTOFF && same(options('dcRtol').map(([v]) => v), RTOLS) && options('dcRtol').find(([, s]) => s)[0] === RTOL, JSON.stringify([options('dcCutoff'), options('dcRtol')]));
  check('the tabs are those of the page, in its order', same([...html.matchAll(/role="tab"[^>]*data-tab="([^"]+)"/g)].map((m) => m[1]), TABS));
  check('every age of the page has a word of its own', same([...html.slice(html.indexOf('id="dcAges"')).matchAll(/type="checkbox" value="(\d+)"/g)].slice(0, 6).map((m) => Number(m[1])), AGES) && new Set(AGES.map((a) => AGE_WORD[a])).size === AGES.length && AGES.every((a) => /^\w+$/.test(AGE_WORD[a])));
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(`failed: ${failures.join('; ')}`); process.exitCode = 1; }
