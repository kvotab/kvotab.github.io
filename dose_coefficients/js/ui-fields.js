/*
  dose_coefficients.html: fields for typed numbers.

  A field for a number is a text field: a number field of a browser takes a
  comma for nothing at all or for no decimal mark (0,2 became 2), and says so
  to no one. What is typed is read by numbers.js, never written back while it
  is typed, and a field that is left with no number, or with one outside its
  limits (data-min, data-max), is marked (aria-invalid). The up and down
  arrows step a field that has a step (data-step).
*/
import { readNumber } from './numbers.js';

/**
 * What a number field has: its number, null where it is empty, NaN where
 * what is typed is no number or is outside the field's limits. `left`: the
 * field has been left, so that one with no number is marked.
 */
export function fieldValue(el, left = false) {
  const text = el.value.trim();
  const v = text ? readNumber(text) : null;
  const ok = v === null || (v >= Number(el.dataset.min ?? -Infinity) && v <= Number(el.dataset.max ?? Infinity)); // NaN is neither
  if (ok) el.removeAttribute('aria-invalid');
  else if (left) el.setAttribute('aria-invalid', 'true');
  return ok ? v : NaN;
}
/** The limits of a field in words: 'from 0 to 1', 'of 0 or more'. */
export const fieldLimits = (el) => (el.dataset.max != null ? `from ${el.dataset.min ?? 0} to ${el.dataset.max}` : el.dataset.min != null ? `of ${el.dataset.min} or more` : '');

document.addEventListener('keydown', (e) => {
  const step = Number(e.target.dataset?.step);
  if (!(step > 0) || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.metaKey || e.ctrlKey || e.altKey) return;
  const v = readNumber(e.target.value);
  if (!Number.isFinite(v)) return;
  e.preventDefault();
  // To the next whole step, as a number field goes: 0.42 by 0.05 is 0.45 and 0.4.
  const k = v / step, up = e.key === 'ArrowUp';
  const next = up ? Math.floor(k + 1e-9) + 1 : Math.ceil(k - 1e-9) - 1;
  const { min = -Infinity, max = Infinity } = e.target.dataset;
  e.target.value = String(Number(Math.min(Number(max), Math.max(Number(min), next * step)).toPrecision(12)));
  e.target.dispatchEvent(new Event('input', { bubbles: true }));
});
