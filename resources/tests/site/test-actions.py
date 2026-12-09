"""Prove that every control's declared action reaches its handler, exactly once.

    python3 test-actions.py rb.html
    python3 test-actions.py proj.html

Every element carrying a data-on-<event> attribute is given that event, with a
spy in place of the handler it names, and the spy must fire exactly once.
Firing twice would mean the delegated listener matched both click and change on
one control, the regression this design guards against; a real click on a
checkbox, which emits click and then change, is tried as well.

Where the spy goes depends on the handler registered for the name. rb.html and
proj.html register most of their names as handlers that only forward to the
global function of the same name (`openUrlDialog: () => openUrlDialog()`, or
proj.js's `window[name](event, element)`); for those the spy replaces that
global, which proves the forwarding as well as the dispatch, and a global that
is not there is a failure, "openUrlDialog is not defined" when clicked. Any
other handler is written in place (the site header's kvot:toggleTheme and
kvot:toggleMap, rb.html's openFilePicker, every page's own prefix:name
actions), and the spy replaces it in KVOT_ACTIONS, the registry
kvot-actions.js dispatches from. Either way the real handler never runs:
several open a file picker or start a download.

A handler that calls a local function of its own name, as logn.html's
addDistribution does, reads as a forward to a global that is not there, so the
test is not for logn.html.

It also checks that a name with no handler is reported, and that a throwing
handler is caught, reported, and shows the failure banner. It prints what it
found and ends with one line, ok or what failed; a failure exits with 1. The
page is served on 127.0.0.1:8765 and Chrome's DevTools on 9222, unless
SITE_HTTP_PORT and SITE_CDP_PORT say otherwise.
"""
import asyncio
import json
import os
import sys
import urllib.request

import websockets

from driver import open_page

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))

PROBE = r"""(async () => {
  if (typeof KVOT_ACTIONS === 'undefined') return JSON.stringify({ noRegistry: true });
  const registry = KVOT_ACTIONS;
  const settle = ms => new Promise(r => setTimeout(r, ms));

  // Whether the handler registered for name only forwards to the global
  // function of that name: a bare call of it, or a lookup on window by name
  // when it fires (proj.js). A name like kvot:toggleTheme cannot be a global.
  function forwards(name) {
    if (!/^[A-Za-z_$][\w$]*$/.test(name)) return false;
    const source = Function.prototype.toString.call(registry[name]);
    if (/\bwindow\s*\[/.test(source)) return true;
    const id = name.replace(/\$/g, '\\$');
    return new RegExp('^(?:async\\s*)?(?:\\([^)]*\\)|[A-Za-z_$][\\w$]*)\\s*=>\\s*(?:await\\s+)?' + id + '\\s*\\(').test(source)
      || new RegExp('^(?:async\\s+)?function\\b[^(]*\\([^)]*\\)\\s*\\{\\s*return\\s+(?:await\\s+)?' + id + '\\s*\\(').test(source);
  }

  // Put a stand-in where the action's handler is found: the global a
  // forwarding handler calls, or else the registry entry itself.
  function swap(name, stand) {
    const owner = forwards(name) ? window : registry;
    const original = owner[name];
    owner[name] = stand;
    return { via: owner === window ? 'global' : 'registry', restore: () => { owner[name] = original; } };
  }

  // Every (element, event) pair declared anywhere on the page.
  const declared = [];
  for (const el of document.querySelectorAll('*')) {
    for (const attr of el.attributes) {
      if (attr.name.startsWith('data-on-')) {
        declared.push({ el, on: attr.name.slice('data-on-'.length), name: attr.value });
      }
    }
  }
  const unregistered = [...new Set(declared.filter(d => typeof registry[d.name] !== 'function')
                                           .map(d => d.name))];

  const results = [];
  for (const { el, on, name } of declared) {
    if (typeof registry[name] !== 'function') {
      results.push({ action: name, on, calls: null, error: 'no handler registered' });
      continue;
    }
    if (forwards(name) && typeof window[name] !== 'function') {
      results.push({ action: name, on, calls: null, error: 'its handler forwards to a global ' + name + ', and there is none' });
      continue;
    }
    let calls = 0;
    const spy = swap(name, function () { calls++; });
    try {
      el.dispatchEvent(on === 'click'
        ? new MouseEvent('click', { bubbles: true })
        : new Event(on, { bubbles: true }));
      await settle(30);
    } finally {
      spy.restore();
    }
    results.push({ action: name, on, calls, via: spy.via });
  }

  // A checkbox must not double-fire: a real click emits click, then change.
  const box = document.querySelector('input[type=checkbox][data-on-change]:not([data-on-click])');
  let checkbox = null;
  if (box) {
    const name = box.getAttribute('data-on-change');
    let calls = 0;
    const spy = swap(name, function () { calls++; });
    const was = box.checked;
    try {
      box.click();
      await settle(40);
    } finally {
      spy.restore();
      box.checked = was;
    }
    checkbox = { id: box.id, action: name, calls };
  }

  // An unknown action must be reported, not silently ignored.
  const probe = document.createElement('button');
  probe.setAttribute('data-on-click', 'noSuchActionExists');
  document.body.appendChild(probe);
  const errors = [];
  const origError = console.error;
  console.error = (...args) => { errors.push(args.map(String).join(' ')); };
  try {
    probe.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle(30);
  } finally {
    console.error = origError;
    probe.remove();
  }

  // A throwing handler must be caught and reported, and must show the banner.
  // This stands in for a handler that reaches for something which is not
  // there ("openUrlDialog is not defined"), which arrives as a throw out of
  // the registered handler.
  const thrower = declared.find(d => d.on === 'change' && typeof registry[d.name] === 'function')
    || declared.find(d => typeof registry[d.name] === 'function');
  const thrownErrors = [];
  let throwAction = null;
  if (thrower) {
    throwAction = thrower.name;
    const original = registry[throwAction];
    registry[throwAction] = function () { throw new Error('deliberate test failure'); };
    const origError2 = console.error;
    console.error = (...args) => { thrownErrors.push(args.map(String).join(' ')); };
    try {
      thrower.el.dispatchEvent(thrower.on === 'click'
        ? new MouseEvent('click', { bubbles: true })
        : new Event(thrower.on, { bubbles: true }));
      await settle(60);
    } finally {
      console.error = origError2;
      registry[throwAction] = original;
    }
  }
  const banner = document.getElementById('failureBanner');

  return JSON.stringify({
    total: declared.length,
    viaGlobal: results.filter(r => r.via === 'global').length,
    viaRegistry: results.filter(r => r.via === 'registry').length,
    unregistered,
    firedOnce: results.filter(r => r.calls === 1).length,
    problems: results.filter(r => r.calls !== 1),
    checkbox,
    unknownActionReported: errors.some(e => /No handler registered/.test(e)),
    throwAction,
    throwingHandlerReported: thrownErrors.some(e => /deliberate test failure/.test(e)),
    bannerShown: !!(banner && banner.classList.contains('show')),
    bannerText: banner ? banner.querySelector('.failure-banner-text').textContent : null
  }, null, 1);
})()"""


def judge(r):
    """What failed, as lines; an empty list is a pass."""
    if r.get('noRegistry'):
        return ['the page has no KVOT_ACTIONS: kvot-actions.js did not load']
    problems = []
    if not r.get('total'):
        problems.append('no element declares a data-on-* action')
    if r.get('unregistered'):
        problems.append('data-on-* names with no handler: %s' % r['unregistered'])
    if r.get('problems'):
        problems.append('controls that did not fire exactly once: %s' % r['problems'])
    if r.get('checkbox') and r['checkbox'].get('calls') != 1:
        problems.append('a click on the checkbox #%s fired %s %s times, not once'
                        % (r['checkbox'].get('id'), r['checkbox'].get('action'), r['checkbox'].get('calls')))
    if not r.get('unknownActionReported'):
        problems.append('an unknown action was not reported')
    if not r.get('throwAction'):
        problems.append('no control has a handler, so none could be made to throw')
    elif not r.get('throwingHandlerReported'):
        problems.append('a throwing handler was not reported')
    if r.get('throwAction') and not r.get('bannerShown'):
        problems.append('the failure banner was not shown')
    return problems


async def main():
    page_name = sys.argv[1] if len(sys.argv) > 1 else 'rb.html'
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        url = 'http://127.0.0.1:%d/%s' % (HTTP, page_name)
        tid, page = await open_page(bws, url=url, settle=8)
        raw = await page.ev(PROBE, timeout=180)
        print(raw)
        await bws.send(json.dumps({'id': 99, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))

    try:
        r = json.loads(raw)
    except Exception:
        print('\nFAILED: the probe did not return JSON')
        return 1
    problems = judge(r)
    if problems:
        print('\nFAILED:')
        for p in problems:
            print('  - ' + p)
        return 1
    box = r.get('checkbox')
    print('\nok: %s: all %d controls reached their handler exactly once (%d through a global, %d in the registry)%s; '
          'an unknown action and a throwing handler were both reported'
          % (page_name, r['total'], r['viaGlobal'], r['viaRegistry'],
             ', a checkbox click fired once' if box else ''))
    return 0


sys.exit(asyncio.run(main()))
