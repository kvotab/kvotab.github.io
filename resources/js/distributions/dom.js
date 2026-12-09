/* ==========================================================================
   distributions.html: ELEMENTS AND SCRIPTS

   The two DOM helpers the page's modules share: an element made from a
   tag, its attributes and its children, and a script added to the page
   when it is first wanted (MathJax for the Help, JSZip and the Excel
   writer for the Sample tab).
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
