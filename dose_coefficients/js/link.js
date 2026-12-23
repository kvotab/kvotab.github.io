/*
  dose_coefficients.html: what stands after the # of the page's address.

  A result's choices, so that a link opens the page on it and calculates; the
  tab it is seen on; or a tab by itself. (A place of the Help, #help-60, is
  ui-help.js's.) What a choice has by default is left out, and a link that
  leaves it out means the default, whatever the visitor's last visit had.

      system=103&nuclide=Cs-137&route=ingestion&form=soluble
      ...&decay=ensdf:260901   other decay data than the system's own
      ...&amad=5               the aerosol size, µm
      ...&ages=1y+adult        the ages, where not all six
      ...&cutoff=0&rtol=1e-8   the settings under Calculation
      ...&tab=chain            the tab, where not Coefficients
      tab=batch                a tab by itself: nothing is calculated

  Pure (no page): dose_coefficients/tests/test-link.mjs runs it in Node.
*/
import { AGES } from './tissues.js';

export const TABS = ['coef', 'retention', 'model', 'chain', 'compare', 'batch', 'risk', 'radon', 'help'];
/** An age as an address writes it. */
export const AGE_WORD = { 100: '3mo', 365: '1y', 1825: '5y', 3650: '10y', 5475: '15y', 7300: 'adult' };
/* The settings' lists under Calculation, as their options' values are, and the default of each. */
export const CUTOFFS = ['0', '1e-5', '1e-4', '1e-3'], CUTOFF = '1e-4';
export const RTOLS = ['1e-4', '1e-6', '1e-8'], RTOL = '1e-6';
const oneOf = (list, text, otherwise) => (text != null && text !== '' ? list.find((v) => Number(v) === Number(text)) : null) ?? otherwise;

/**
 * The address of a result, or of a tab.
 * @param {{system, nuclide, route, form, decay?, amad?, ages?: number[], cutoff?, rtol?, tab?}} c
 */
export function linkOf(c) {
  const p = new URLSearchParams();
  if (c.nuclide) {
    const external = c.route === 'external';
    for (const k of ['system', 'nuclide', 'route', 'form']) p.set(k, c[k]);
    if (c.decay) p.set('decay', c.decay);
    if (c.amad) p.set('amad', String(c.amad));
    // External exposure has nothing under Calculation, and in the ICRP 60 system the adult's age only.
    if (c.ages && !(external && c.system === '60') && AGES.some((a) => !c.ages.includes(a))) p.set('ages', AGES.filter((a) => c.ages.includes(a)).map((a) => AGE_WORD[a]).join(' '));
    if (!external) {
      if (c.system === '103' && c.cutoff != null && oneOf(CUTOFFS, c.cutoff, CUTOFF) !== CUTOFF) p.set('cutoff', oneOf(CUTOFFS, c.cutoff, CUTOFF));
      if (c.rtol != null && oneOf(RTOLS, c.rtol, RTOL) !== RTOL) p.set('rtol', oneOf(RTOLS, c.rtol, RTOL));
    }
  }
  if (c.tab && c.tab !== 'coef' && TABS.includes(c.tab)) p.set('tab', c.tab);
  return p.toString();
}

/** What an address asks for: a result's choices ({..., run: true}), a tab by itself ({tab}), or null where it asks for neither. */
export function linkChoices(text) {
  const p = new URLSearchParams(String(text ?? '').replace(/^#/, ''));
  const tab = TABS.includes(p.get('tab')) ? p.get('tab') : null;
  if (!p.get('nuclide')) return tab ? { tab } : null;
  const words = (p.get('ages') || '').toLowerCase().split(/[\s,]+/);
  const ages = AGES.filter((a) => words.includes(AGE_WORD[a]));
  return {
    system: p.get('system'), decay: p.get('decay') || '', nuclide: p.get('nuclide'), route: p.get('route'), form: p.get('form'), amad: p.get('amad'),
    ages: ages.length ? ages : [...AGES], cutoff: oneOf(CUTOFFS, p.get('cutoff'), CUTOFF), rtol: oneOf(RTOLS, p.get('rtol'), RTOL),
    tab: tab || 'coef', run: true,
  };
}
