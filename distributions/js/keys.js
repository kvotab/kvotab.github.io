/* ==========================================================================
   distributions.html: THE KEYBOARD

     the tabs        one stop of the Tab key; Left, Right, Home and End go
                     along them
     a number        Up and Down change its last figure by one, with Shift
                     by ten
     a table's head  Enter or Space on a column that can be ranked by does
                     what a click does

   stepped() is the arithmetic of the second, on the number as it is
   written: 0.25 goes to 0.26, 10 to 11, 1.5e-3 to 1.6e-3.
   ========================================================================== */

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

export function setupKeys({ openTab }) {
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
    if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && input.matches('input[inputmode="decimal"], input[inputmode="numeric"]') && !input.readOnly) {
      const next = stepped(input.value, (ev.key === 'ArrowUp' ? 1 : -1) * (ev.shiftKey ? 10 : 1));
      if (next === null) return;
      ev.preventDefault();
      input.value = next;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && input.matches('th.sortable')) { ev.preventDefault(); input.click(); }
  });
}
