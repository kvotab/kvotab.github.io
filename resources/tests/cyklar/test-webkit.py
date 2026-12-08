#!/usr/bin/env python3
"""cyklar.html with a phone in Safari's engine, on macOS.

The big screen and two phones are Chrome tabs, as in test-ui.py; the third
phone is a WKWebView (webkit-phone.swift, built here with swiftc) that
plays by itself (autoplay.js), and so do the two Chrome phones. The Safari
phone joins as a phone does: the big screen's camera is shown its code.
They then play a match of three rounds over a WebRTC channel between the
two browsers. Checked: Safari's engine has what the phone needs, the
channel opens, the match ends, every phone did its part (cards, lines,
votes), the lines drawn in WebKit reached the big screen, and no page
reported an error.

Same server and Chrome as test-ui.py (ports 8872 and 9372). Needs Xcode's
command line tools (swiftc). CY_SHOTS=<folder> keeps the phone's snapshot.
"""
import asyncio
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('cytest', os.path.join(HERE, 'test-ui.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
check = T.check


def build():
    out = os.path.join(tempfile.gettempdir(), 'cyklar-webkit-phone')
    src = os.path.join(HERE, 'webkit-phone.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        subprocess.run(['swiftc', '-O', src, '-o', out], check=True)
    return out


async def run():
    binary = build()
    auto = os.path.join(HERE, 'autoplay.js')
    with open(auto, encoding='utf-8') as f:
        auto_src = f.read()
    shots = os.environ.get('CY_SHOTS') or tempfile.gettempdir()
    br = T.Browser()
    await br.start()
    proc = None
    try:
        tv = await T.big_screen(br, settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        await T.camera_on(tv)
        ada = await T.join(br, tv, 'Ada')
        bo = await T.join(br, tv, 'Bo', touch=True)
        offer = await tv.js("CY.inspect().offer")
        png = os.path.join(shots, 'webkit-phone.png')
        proc = await asyncio.create_subprocess_exec(binary, T.URL + '#j=' + offer, auto, png, '390x664',
                                                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        lines = []

        async def reader():
            while True:
                raw = await proc.stdout.readline()
                if not raw:
                    return
                line = raw.decode('utf-8', 'replace').rstrip()
                lines.append(line)
                print('   webkit:', line[:160])
                if line.startswith('LOG ANSWER '):
                    await tv.js(f"__cam.show({json.dumps(line[len('LOG ANSWER '):])})")
                elif line == 'LOG CONNECTED':
                    await tv.js("__cam.show(null)")

        task = asyncio.ensure_future(reader())
        joined = await tv.until("CY.inspect().players.some(p => p.name === 'Safari')", 120)
        check("Safari's engine has WebRTC", any(l == 'LOG RTC function' for l in lines), True)
        check('the phone in Safari\'s engine joins the big screen in Chrome', joined, True)
        if not joined:
            return
        await ada.click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 5)
        for ph in (ada, bo):
            await ph.call('Runtime.evaluate', {'expression': f"(async () => {{ {auto_src} }})().then(r => {{ window.__auto = r; }})", 'awaitPromise': False})
        end = time.monotonic() + 240
        nexted = set()
        while time.monotonic() < end:
            s = await tv.state()
            if s['phase'] == 'final':
                break
            if s['phase'] == 'result' and s['round'] not in nexted:
                nexted.add(s['round'])
                await asyncio.sleep(0.5)
                await ada.click_on('#cy-ph-next')
            await asyncio.sleep(0.3)
        s = await tv.state()
        check('the match of three rounds ends', (s['phase'], s['round']), ('final', 3))
        sid = [p['id'] for p in s['players'] if p['name'] == 'Safari'][0]
        hist = await tv.js("CY.test.tv().m.history.map(h => h.strokes.map(st => [st.id, st.pts.length]))")
        mine = [n for rnd in hist for (pid, n) in rnd if pid == sid]
        check("the lines drawn in Safari's engine reached the big screen, one a round, whole", (len(mine), all(n >= 8 for n in mine)), (3, True))
        await asyncio.wait_for(task, 30)
        await proc.wait()
        result = next((json.loads(l[len('RESULT '):]) for l in lines if l.startswith('RESULT ')), {})
        logs = [l[4:] for l in lines if l.startswith('LOG ')]
        check('... the Safari phone held its card each round, drew, voted, saw each result',
              (sum(l.startswith('CARD') for l in logs), sum(l.startswith('DREW') for l in logs) >= 3,
               sum(l.startswith('VOTED') for l in logs) >= 3, sum(l.startswith('RESULT') for l in logs)), (3, True, True, 3))
        check('... the card showed while held', all('shown true' in l for l in logs if l.startswith('CARD')), True)
        boards = [int(l.split('board ')[1].split('x')[0]) for l in logs if l.startswith('DREW')]
        check('... its board nearly the phone\'s width (360 px or more of 390)', all(b >= 360 for b in boards), True)
        check('... and it ended on the final screen with no errors', (result.get('screen'), result.get('errors')), ('final', []))
        for ph in (ada, bo):
            r = await ph.js("window.__auto ? JSON.parse(window.__auto) : null")
            check(f'{ph.name} (Chrome) played along to the end', (r or {}).get('screen'), 'final')
        for p in (tv, ada, bo):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        if proc and proc.returncode is None:
            proc.kill()
        await br.end()


async def main():
    try:
        await run()
    except Exception as e:
        import traceback
        traceback.print_exc()
        check('ran to its end', repr(e)[:200], None)
    print(f'\n{T.checks - len(T.failures)}/{T.checks} checks passed')
    if T.failures:
        print('failed:\n  ' + '\n  '.join(T.failures))
        sys.exit(1)


asyncio.run(main())
