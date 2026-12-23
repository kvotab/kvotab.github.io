/*
  dose_coefficients.html: pointing, with a finger.

  What the page says while the mouse is over a thing (its words, the others
  it goes with, the values of a chart) it says of a thing that is tapped, and
  goes on until something else is: a finger lies over what it points at, and
  is gone as soon as it is lifted. A finger that moves the page has not
  tapped. A pen is taken for a finger: not every pen is felt before it
  touches.
*/

const SAYS = '[data-tip], [data-t], [data-part]';
const SLIP = 10; // px a finger may slide and still have tapped
const listeners = [];
let down = null; // where a finger went down

/** Whether an event is a finger's. Its coming and going say nothing: its taps do (onTap). */
export const byFinger = (ev) => ev.pointerType === 'touch' || ev.pointerType === 'pen';

/** Calls back at every tap, with what was tapped and the event. */
export const onTap = (f) => { listeners.push(f); };

/** Whether a tap here does something of its own: a control in use, a link, or the words beside one. */
export const works = (t) => !!t.closest('a[href], summary, :is(button, input, select, textarea):enabled') || t.closest('label')?.control?.disabled === false;

/* What a finger means: what is under its middle, or, where that has nothing to
   say, the nearest that has within a finger's width (an arrow is a line). */
const AROUND = [0, 5, 10].flatMap((r) => (r ? [0, 1, 2, 3, 4, 5, 6, 7] : [0]).map((k) => [r * Math.cos(k * Math.PI / 4), r * Math.sin(k * Math.PI / 4)]));
function meant({ clientX, clientY, target }) {
  const at = ([dx, dy]) => document.elementFromPoint(clientX + dx, clientY + dy);
  const under = at([0, 0]) || target;
  if (works(under)) return under;
  return AROUND.map(at).find((t) => t?.closest(SAYS) && !works(t)) || under;
}

document.addEventListener('pointerdown', (ev) => { down = byFinger(ev) ? ev : null; }, true);
document.addEventListener('pointerup', (ev) => { // (there is none when the finger moves the page)
  if (!down || Math.hypot(ev.clientX - down.clientX, ev.clientY - down.clientY) > SLIP) return;
  const t = meant(ev);
  for (const f of listeners) f(t, ev);
}, true);
