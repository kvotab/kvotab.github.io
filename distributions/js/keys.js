/* ==========================================================================
   distributions.html: THE KEYBOARD

     the tabs        one stop of the Tab key; Left, Right, Home and End go
                     along them
     a number        Up and Down change its last figure by one, with Shift
                     by ten
     a table's head  Enter or Space on a column that can be ranked by does
                     what a click does
     wherever it is  what a key goes to is brought wholly in sight
     a phone's own   while it is up the site's footer is not there

   stepped() is the arithmetic of the second, on the number as it is
   written: 0.25 goes to 0.26, 10 to 11, 1.5e-3 to 1.6e-3.
   ========================================================================== */

import { countText } from './format.js';

/**
 * A number as typed, its last figure moved by so many: the text it becomes,
 * or null when the text is no number.
 */
export function stepped(text, by) {
  const m = /^\s*([-+−–]?)(\d*)(?:([.,])(\d*))?(?:([eE])([-+−–]?\d+))?\s*$/.exec(String(text ?? ''));
  if (!m || !(m[2] || m[4])) return null;
  const [, sign, whole, mark = '.', part = '', e = '', power = ''] = m;
  const minus = sign && sign !== '+';
  /* whole numbers of the last figure: exact far past what anyone types */
  let v = BigInt(`${whole || '0'}${part}`) * (minus ? -1n : 1n) + BigInt(by);
  const neg = v < 0n;
  if (neg) v = -v;
  const digits = v.toString().padStart(part.length + 1, '0');
  const cut = digits.length - part.length;
  return `${neg ? '-' : ''}${digits.slice(0, cut)}${part.length ? `${mark}${digits.slice(cut)}` : ''}${e}${power}`;
}

/* A phone's keyboard leaves little to be seen, and the site's footer would stand over the lowest of it, the very field one
   types in: the page has the class ds-typing meanwhile. It goes a moment after the field is left, so that nothing comes
   under the finger that has pressed something else. */
function setupTyping() {
  const html = document.documentElement;
  const coarse = window.matchMedia('(hover: none) and (pointer: coarse)');
  let leaving = 0;
  const look = () => {
    clearTimeout(leaving);
    const at = document.activeElement;
    if (coarse.matches && at && at.matches('input:not([type="checkbox"], [type="radio"], [type="file"]), textarea')) html.classList.add('ds-typing');
    else if (html.classList.contains('ds-typing')) leaving = setTimeout(() => html.classList.remove('ds-typing'), 400);
  };
  document.addEventListener('focusin', look);
  document.addEventListener('focusout', look);
}

/* What a key takes the keyboard to is brought wholly in sight, in every box that scrolls round it. A browser leaves
   alone what shows in part: a heading of which 32 px stand out from under a column that stays, or in Firefox a link that
   shows a row of pixels under the tabs. Nothing moves after a press, or it would go from under the finger; and the tabs,
   which are always in sight, have openTab to draw them sideways. */
function setupInSight() {
  let going = false;
  document.addEventListener('keydown', (ev) => { going = /^(Tab|Arrow|Home|End)/.test(ev.key); }, true);
  document.addEventListener('pointerdown', () => { going = false; }, true);
  document.addEventListener('focusin', (ev) => {
    const at = ev.target;
    if (!going || at.closest('.ds-tabbar')) return;
    /* the browser first: what is not in sight at all it puts in the middle */
    requestAnimationFrame(() => { if (at === document.activeElement) at.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  });
}

export function setupKeys({ openTab }) {
  setupTyping();
  setupInSight();
  const bar = document.querySelector('.ds-tabs');
  bar.addEventListener('keydown', (ev) => {
    const tabs = [...bar.querySelectorAll('[role="tab"]')].filter((b) => b.offsetParent);
    const at = tabs.indexOf(document.activeElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[ev.key];
    if (at < 0 || to === undefined || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    ev.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    openTab(next.dataset.tab);
    next.focus();
  });
  document.getElementById('dsRoot').addEventListener('keydown', (ev) => {
    const input = ev.target;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && input.matches('input[inputmode="decimal"], input[inputmode="numeric"], input[data-signed]') && !input.readOnly) {
      /* a count has no decimals to step: 1,000 goes to 999 */
      const text = input.inputMode === 'numeric' ? countText(input.value) : input.value;
      const next = stepped(text, (ev.key === 'ArrowUp' ? 1 : -1) * (ev.shiftKey ? 10 : 1));
      if (next === null) return;
      ev.preventDefault();
      input.value = next;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && input.matches('th.sortable')) { ev.preventDefault(); input.click(); }
  });
}
