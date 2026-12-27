"""Kompartment: every control says what it is.

What a screen reader is told of the page is the browser's accessibility tree, and it is asked here for whatever can be
pressed or typed in and has no name in it: a box that is only "edit text, 0.3" to somebody who cannot see the word
beside it. A box with a word beside it has to be tied to it (`tieLabels` in kompartment/src/ui/parts.js), and one without
says itself what it is.

  - at every place there is, which kompartment_places.py goes to: the tabs, the settings of every kind of block, and the
    windows, empty and filled in;
  - what is only a sign has no name, a multiplication sign being "times", and neither has a box with a title or an
    example in it and no more; and no two boxes of one window have the same, since the keyboard is given back by it when
    the window is drawn again (`refocus` in kompartment/src/ui/modal.js);
  - a window is called by its title;
  - and a press on the word beside a box goes to the box, or ticks it.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
from kompartment_driver import main
from kompartment_places import SHUT, WINDOW, Places

#: What can be pressed or typed in, by the role the tree gives it.
ROLES = {'textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'switch', 'radio', 'slider', 'spinbutton', 'button', 'tab', 'link',
         'menuitem', 'menuitemcheckbox', 'menuitemradio', 'treeitem', 'option', 'ColorWell'}
#: What a control is and where, for the message.
SAYS = """function () { const row = this.closest('.pdf-row, .field, .insp-row, .insp-appearance-row, .appd-row, label, tr') ?? this.parentElement;
  return this.tagName.toLowerCase() + (this.type ? '[' + this.type + ']' : '') + ' ' + String(this.value ?? '').slice(0, 20) + ' in "' + row.textContent.trim().slice(0, 50) + '"'; }"""

#: What the window in front, or the page, shows that is called by a sign alone or by what is no name, and which boxes are
#: called the same. Read off the page and not off the tree, which does not say where it has a name from.
POOR = r"""(() => {
  const front = [...document.querySelectorAll('dialog[open]')].at(-1), BOX = /^(INPUT|SELECT|TEXTAREA)$/;
  const words = (n) => [...n.childNodes].map((c) => c.nodeType === 3 ? c.data
    : c.nodeType !== 1 || BOX.test(c.tagName) || c.getAttribute('aria-hidden') === 'true' ? '' : c.getAttribute('aria-label') ?? words(c)).join(' ');
  const by = (n) => (n.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
  const given = (n) => (by(n) || n.getAttribute('aria-label') || [...(n.labels ?? [])].map(words).join(' ').trim() || (BOX.test(n.tagName) ? '' : words(n))).replace(/\s+/g, ' ').trim();
  const says = (n) => n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/).join('.') : '');
  const out = [], seen = new Set();
  for (const n of (front ?? document.body).querySelectorAll('input:not([type=hidden], [type=file]), select, textarea, button, a[href], summary, [role=button], [role=checkbox], [role=tab], [role=menuitem], [role=treeitem], [role=option], [role=switch], [role=radio], [role=img]')) {
    if (!n.checkVisibility({ visibilityProperty: true })) continue;
    const name = given(n), box = BOX.test(n.tagName);
    if (box && !name) out.push(says(n) + ' has only ' + (n.title ? 'the title ' + n.title.slice(0, 40) : 'the example ' + n.placeholder));
    else if (name && !/[\p{L}\p{N}]/u.test(name)) out.push(says(n) + ' is only the sign ' + name);
    if (front && name && (box || n.hasAttribute('aria-label'))) { if (seen.has(name)) out.push('two are called ' + name); seen.add(name); }
  }
  return [...new Set(out)]; })()"""


class Names(Places):
    """What was looked at, and what of it has no name: each place is one check, and what is badly called another."""

    async def ready(self, page):
        await page.cmd('Accessibility.enable')
        await page.cmd('DOM.enable')

    async def look(self, where):
        nodes = (await self.page.cmd('Accessibility.getFullAXTree'))['result']['nodes']
        there = [n for n in nodes if not n.get('ignored') and (n.get('role') or {}).get('value') in ROLES]
        self.seen += len(there)
        bare = []
        for n in there:
            if ((n.get('name') or {}).get('value') or '').strip():
                continue
            node = (await self.page.cmd('DOM.resolveNode', {'backendNodeId': n['backendDOMNodeId']}))['result']['object']['objectId']
            said = await self.page.cmd('Runtime.callFunctionOn', {'objectId': node, 'returnByValue': True, 'functionDeclaration': SAYS})
            bare.append(said['result']['result'].get('value'))
        self.page.check(there and not bare, '%s: %s' % (where, 'nothing to press' if not there else 'without a name: %s' % '; '.join(sorted(set(map(str, bare)))[:8])))
        poor = await self.page.ev(POOR)
        self.page.check(not poor, '%s: badly called: %s' % (where, '; '.join(poor[:8])))
        title = await self.page.ev("(%s ?? document.createElement('div')).querySelector('.modal-title')?.textContent ?? null" % WINDOW)
        if title:
            called = [(n.get('name') or {}).get('value') for n in nodes if (n.get('role') or {}).get('value') == 'dialog']
            self.page.check(called and called[-1] == title, '%s: the window is called %s, and its title is %s' % (where, called, title))


async def the_words(browser):
    names = Names(browser)
    page = await names.open('biosphere.json', run=False)
    word = lambda text: "[...%s.querySelectorAll('label')].find((l) => l.textContent.trim() === %s)" % (WINDOW, json.dumps(text))
    await names.do('Probabilistic…')
    await page.click(word('Seed'))
    page.check(await page.wait("document.activeElement === %s.control && document.activeElement.value === '1'" % word('Seed'), 5), 'a press on Seed goes to %s' % await page.ev("document.activeElement.outerHTML.slice(0, 120)"))
    await page.click(word('Vary only some'))
    page.check(await page.wait(word('Vary only some') + '.control.checked', 5), 'a press on Vary only some does not tick it')
    await page.key('Escape')
    await page.need(SHUT, 'the window does not close')
    # In the panel: the same, and what is typed after it goes there.
    await page.ev("document.querySelectorAll('details').forEach((d) => { d.open = true; })")
    await page.click("[...document.querySelectorAll('.field > label')].find((l) => l.textContent.startsWith('End'))")
    page.check(await page.wait("document.activeElement?.dataset.sim === 'end_time'", 5), 'a press on End goes to %s' % await page.ev("document.activeElement.outerHTML.slice(0, 120)"))
    await page.quiet()


main(*Names.steps(), the_words)
