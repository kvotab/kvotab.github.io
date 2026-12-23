/* ==========================================================================
   distributions.html: ELEMENTS AND SCRIPTS

   The DOM helpers the page's modules share: an element made from a tag, its
   attributes and its children, a script added to the page when it is first
   wanted (MathJax for the Help, JSZip and the Excel writer for the Sample
   tab), and a text or a table of the page put on the clipboard.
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
  return e;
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

/** A table of the page as text, a tab between its cells: what a spreadsheet pastes into cells. */
export function tableText(table) {
  return [...table.rows].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join('\t')).join('\n');
}
