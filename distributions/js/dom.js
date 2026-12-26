/* ==========================================================================
   distributions.html: ELEMENTS AND SCRIPTS

   The DOM helpers the page's modules share: an element made from a tag, its
   attributes and its children, a script added to the page when it is first
   wanted (MathJax for the Help, JSZip for a workbook), and a text or a table
   of the page put on the clipboard.
   ========================================================================== */

/**
 * An element. `class`, `text`, `value` and `checked` are set as the DOM
 * keeps them, every other key as an attribute (true as an empty one);
 * null, undefined and false leave an attribute or a child out.
 */
export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('data-')) e.setAttribute(k, v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) e.append(c);
  return tag === 'input' ? signed(e) : e;
}

/* An iPhone's pad of digits has no minus sign and no e, so that neither −3 nor 1e-5 can be typed on it. */
const SIGNLESS = typeof navigator !== 'undefined' && /iPhone|iPod/.test(navigator.userAgent || '');

/** A field for a number: on an iPhone the whole keyboard, but where it is always a plain one (data-plain: a percentage). */
export function signed(input) {
  if (SIGNLESS && input.getAttribute('inputmode') === 'decimal' && !input.hasAttribute('data-plain')) {
    for (const [k, v] of Object.entries({ inputmode: 'text', 'data-signed': '', autocapitalize: 'off', autocorrect: 'off' })) input.setAttribute(k, v);
  }
  return input;
}

/** The cell that a table's row is of: a screen reader says it with each of the row's numbers. */
export const rowHead = (...content) => el('th', { scope: 'row' }, ...content);

/* The boxes that may be too narrow for what is in them, and those of them that had a scroll bar when last looked at. */
const boxes = new Set();
const barred = new WeakSet();

/**
 * Safari counts a sideways scroll bar that takes room into what is round its
 * box one layout late. Until the next one what follows lies over the bar, and
 * it moves away under the first press. So that layout is made here, for those
 * that have such a bar, or had one.
 */
function layAgain(some) {
  const late = some.filter((b) => {
    const was = barred.has(b);
    const is = b.offsetHeight > b.clientHeight + 4;
    if (is) barred.add(b); else barred.delete(b);
    return is || was;
  });
  for (const px of late.length ? ['1px', ''] : []) {
    for (const b of late) b.style.paddingBottom = px;
    for (const b of late) void b.parentElement.offsetHeight;
  }
}

/* The box that something is in, or is. */
function boxOf(e) {
  while (e && !boxes.has(e)) e = e.parentElement;
  return e;
}
const boxesOf = (seen) => [...new Set([...new Set(seen.map((x) => x.target))].map(boxOf))].filter(Boolean);

/* The Tab key stops at a box for as long as it is too narrow, by the name of its table. */
function stop(b) {
  const table = b.querySelector(':scope > table');
  const attributes = { tabindex: 0, ...(table ? { role: 'group', 'aria-label': table.getAttribute('aria-label') } : {}) };
  const narrow = b.scrollWidth > b.clientWidth + 1;
  for (const [k, v] of Object.entries(attributes)) { if (narrow) b.setAttribute(k, v); else b.removeAttribute(k); }
}

let sized = null;
let filled = null;

/**
 * A box whose table or formula may be wider than itself, and scrolls then. The
 * Tab key stops at such a box in Chrome and in Firefox and not in Safari, where
 * its end is then out of the keyboard's reach: so it is made a stop.
 */
export function scrolls(box) {
  if (!sized) {
    sized = new ResizeObserver((seen) => {
      const some = boxesOf(seen);
      some.forEach(stop);
      /* sizes that are changed while they are being told of are an error: so in the next frame */
      requestAnimationFrame(() => layAgain(some));
    });
    filled = new MutationObserver((seen) => {
      const some = boxesOf(seen);
      some.forEach(stop);   /* what is in it now may be wider and the box as large as before */
      for (const b of some) barred.add(b);   /* a bar may have come and gone while the box was filled */
      layAgain(some);
    });
  }
  boxes.add(box);
  const table = box.querySelector(':scope > table');
  for (const e of table ? [box, table] : [box]) sized.observe(e);
  filled.observe(box, { childList: true, subtree: true });
}

/**
 * A classic script added to the page; resolves when it has run. With an
 * integrity hash it is fetched by CORS and checked against it. The caller
 * keeps the promise, so that a script is added once.
 */
export function loadScript(src, integrity = '') {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    if (integrity) { s.integrity = integrity; s.crossOrigin = 'anonymous'; }
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`${src} could not be loaded`));
    document.head.append(s);
  });
}

/**
 * A text on the clipboard; rejects when the browser does not let the page.
 * One still being made (a promise) is announced at the press itself, which
 * is when Safari asks what is coming.
 */
export async function copyText(text) {
  const clip = navigator.clipboard;
  if (!clip) throw new Error('no clipboard');
  if (typeof text !== 'string' && typeof window.ClipboardItem === 'function' && clip.write) {
    return clip.write([new window.ClipboardItem({ 'text/plain': Promise.resolve(text).then((t) => new Blob([t], { type: 'text/plain' })) })]);
  }
  return clip.writeText(await text);
}

const cellText = (c) => c.textContent.replace(/\s+/g, ' ').trim();

/** A table of the page as text, a tab between its cells: what a spreadsheet pastes into cells. */
export function tableText(table) {
  return [...table.rows].map((r) => [...r.cells].map(cellText).join('\t')).join('\n');
}

/** The same as its texts: { head, rows }. */
export function tableCells(table) {
  const texts = (rows) => [...rows].map((r) => [...r.cells].map(cellText));
  return { head: texts(table.tHead ? table.tHead.rows : [])[0] || null, rows: [...table.tBodies].flatMap((b) => texts(b.rows)) };
}
