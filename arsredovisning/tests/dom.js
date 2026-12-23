/* A document in Node: as much of one as the page's scripts ask for.

   The page reads its files with the browser's own XML parser. A strict one of a
   hundred lines stands in for it here, so that the tests of the documents take
   a second and need no browser: a tag not closed, an attribute without quotes
   or written twice, an entity XML does not know, a prefix nobody declared and a
   control character are errors, as they are in a browser. test-ui.py reads the
   same kinds of file with Chrome's. */
'use strict';

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const XML = 'http://www.w3.org/XML/1998/namespace';
const ILLEGAL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

const siblings = (node) => (node.parentElement ? node.parentElement.childNodes : []);

class Text {
  constructor(data, parent) { this.nodeType = 3; this.data = data; this.parentElement = parent; }
  get textContent() { return this.data; }
  get nextSibling() { return siblings(this)[siblings(this).indexOf(this) + 1] || null; }
}

class Element {
  constructor(name, parent, attributes, spaces) {
    this.nodeType = 1;
    this.nodeName = name;
    this.parentElement = parent;
    this.attributes = attributes;
    this.childNodes = [];
    this.spaces = spaces;
    const [prefix, local] = name.includes(':') ? name.split(':') : ['', name];
    this.localName = local;
    this.namespaceURI = spaces[prefix] || null;
    if (prefix && !this.namespaceURI) throw new SyntaxError(`the prefix ${prefix} is not declared`);
  }
  get children() { return this.childNodes.filter((node) => node.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get textContent() { return this.childNodes.map((node) => node.textContent).join(''); }
  get nextSibling() { return siblings(this)[siblings(this).indexOf(this) + 1] || null; }
  getAttribute(name) { return (this.attributes.find((a) => a.name === name) || { value: null }).value; }
  hasAttribute(name) { return this.getAttribute(name) !== null; }
  getAttributeNS(space, local) {
    const hit = this.attributes.find((a) => a.name.includes(':') && a.name.split(':')[1] === local && this.spaces[a.name.split(':')[0]] === space);
    return hit ? hit.value : null;
  }
  /** closest('table') or closest('*|tbl'): an element's name, whatever its namespace. */
  closest(selector) {
    const local = selector.replace(/^\*\|/, '');
    for (let el = this; el; el = el.parentElement) if (el.localName === local) return el;
    return null;
  }
  *descendants() { for (const child of this.childNodes) if (child.nodeType === 1) { yield child; yield* child.descendants(); } }
  getElementsByTagName(name) { return [...this.descendants()].filter((el) => name === '*' || el.nodeName === name); }
  getElementsByTagNameNS(space, local) {
    return [...this.descendants()].filter((el) => (space === '*' || el.namespaceURI === space) && (local === '*' || el.localName === local));
  }
  querySelectorAll(selector) {
    if (selector !== '[id]') throw new Error(`no selector but [id] here: ${selector}`);
    return [...this.descendants()].filter((el) => el.hasAttribute('id'));
  }
}

/** The document of an XML text. Throws a SyntaxError where a browser would show an error. */
function parse(source) {
  if (ILLEGAL.test(source)) throw new SyntaxError('a character XML does not allow');
  const decode = (text) => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));|&/gi, (all, hex, decimal, name) => {
    const char = hex ? String.fromCodePoint(parseInt(hex, 16)) : decimal ? String.fromCodePoint(Number(decimal)) : NAMED[name];
    if (char === undefined || ILLEGAL.test(char)) throw new SyntaxError(`${all} is no entity`);
    return char;
  });
  const top = new Element('document', null, [], { xml: XML });
  let open = top;
  const TOKEN = /<\?[\s\S]*?\?>|<!--(?:(?!--)[\s\S])*-->|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>[]*>|<\/([^\s>]+)\s*>|<([A-Za-z_][\w.:-]*)((?:\s+[^\s=<>/]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|[^<]+/gy;
  let at = 0;
  while (at < source.length) {
    TOKEN.lastIndex = at;
    const hit = TOKEN.exec(source);
    if (!hit) throw new SyntaxError(`not well formed at ${JSON.stringify(source.slice(at, at + 60))}`);
    at = TOKEN.lastIndex;
    const [all, cdata, close, name, written, empty] = hit;
    if (cdata !== undefined) open.childNodes.push(new Text(cdata, open));
    else if (close !== undefined) {
      if (open === top || open.nodeName !== close) throw new SyntaxError(`</${close}> closes <${open.nodeName}>`);
      open = open.parentElement || top;
    } else if (name !== undefined) {
      if (open === top && top.children.length) throw new SyntaxError('more than one element at the top');
      const attributes = [...written.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, key, a, b]) => ({ name: key, value: decode(a ?? b).replace(/[\t\n\r]/g, ' ') }));
      if (new Set(attributes.map((a) => a.name)).size !== attributes.length) throw new SyntaxError(`an attribute twice in <${name}>`);
      const spaces = { ...open.spaces };
      for (const a of attributes) if (/^xmlns(:|$)/.test(a.name)) spaces[a.name.slice(6)] = a.value;
      for (const a of attributes) if (a.name.includes(':') && !/^xmlns:/.test(a.name) && !spaces[a.name.split(':')[0]]) throw new SyntaxError(`the prefix of ${a.name} is not declared`);
      const el = new Element(name, open === top ? null : open, attributes, spaces);
      (open === top ? top : open).childNodes.push(el);
      if (!empty) open = el;
    } else if (!all.startsWith('<')) {
      if (open === top && all.replace(/^\uFEFF/, '').trim()) throw new SyntaxError('text outside the top element');
      if (/]]>/.test(all)) throw new SyntaxError(']]> in the text');
      if (open !== top) open.childNodes.push(new Text(decode(all).replace(/\r\n?/g, '\n'), open));
    }
  }
  if (open !== top) throw new SyntaxError(`<${open.nodeName}> is not closed`);
  if (!top.children.length) throw new SyntaxError('no element at all');
  top.documentElement = top.children[0];
  return top;
}

/** As in a browser: what cannot be read is a document with a parsererror in it. */
class DOMParser {
  parseFromString(source) {
    try { return parse(source); }
    catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return parse(`<parsererror>${error.message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(ILLEGAL, '')}</parsererror>`);
    }
  }
}

module.exports = { parse, DOMParser };
