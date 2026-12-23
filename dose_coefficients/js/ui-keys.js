/*
  dose_coefficients.html: the keys that work wherever the keyboard is.

    Enter, in the nuclide field      what is typed there, calculated (a suggestion that the
                                     arrow keys are at is taken instead: ui-suggest.js)
    Ctrl+Enter, or Command+Enter     Calculate; on the Batch tab, the batch
    /                                to the nuclide field; on the Batch tab to its radionuclides,
                                     on the Help tab to its search

  Not with Alt (AltGr, on some keyboards, is Ctrl and Alt), not under an open
  window of the page's, and / not while something is being typed. The Help lists
  these with the keys of the tabs, the menus and its own search (The keys).
*/
import { $, state } from './ui-base.js';
import { nuclideChanged, settled } from './ui-settings.js';

/* Where / goes on a tab that has a field of its own to look for something in. */
const FIELD = { batch: 'dcBatchText', help: 'dcHelpFind' };
const typing = (el) => !!el?.closest?.('input:not([type="radio"]):not([type="checkbox"]):not([type="range"]):not([type="button"]), textarea, select, [contenteditable]');

/** calculate(): what Calculate does. */
export function setupKeys(calculate) {
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.isComposing || document.querySelector('dialog[open]')) return;
    const command = e.ctrlKey || e.metaKey;
    if (e.key === 'Enter' && command) {
      e.preventDefault();
      if (state.tab === 'batch') $('dcBatchRun')?.click();
      else { if (e.target === $('dcNuclide')) nuclideChanged(); if (settled()) calculate(); }
    } else if (e.key === 'Enter' && e.target === $('dcNuclide') && !e.shiftKey) {
      e.preventDefault();
      nuclideChanged();
      if (settled()) calculate();
    } else if (e.key === '/' && !command && !typing(e.target)) {
      const field = $(FIELD[state.tab] || 'dcNuclide');
      if (!field) return;
      e.preventDefault();
      const folded = field.closest('details:not([open])');
      if (folded) folded.open = true;
      field.focus();
      if (field.tagName === 'TEXTAREA') field.setSelectionRange(field.value.length, field.value.length); else field.select();
    }
  });
}
