#!/usr/bin/env python3
"""What Orca, the screen reader of Linux, says of a page: a desktop that is on
no screen, Orca and a browser on it, keys pressed as a list of steps tells, and
after each step the words that Orca speaks.

    python3 pylab/tests/orca.py firefox http://127.0.0.1:8811/pylab.html < pylab/tests/orca-tour.txt
    python3 pylab/tests/orca.py chromium http://127.0.0.1:8811/pylab.html      # and steps typed by hand

Nothing is judged here: a person reads what is printed. The steps, one a line:

    # words       a heading
    key a b c     keys, one after the other, by xdotool's names: Return, F6, shift+Tab, ctrl+Home
    type words    letters
    wait 2        seconds, and what is said in them
    quiet 1.2     how long Orca has to have nothing to do before a step is over (0.8 at first)
    js code       run in the page, and its answer; in Chromium only

It ends with its steps (Ctrl+D), and all that it started with it. It keeps to
folders and settings of its own, also where somebody uses Orca. Nothing is
heard: what would sound is sent nowhere.

    --socks PORT  the browser's way to the network, for a machine that has no other
    --log FILE    keep Orca's own log, which says why it says what it says

It is for Linux; a virtual machine will do. Tried on Debian 13 with Orca 48.1,
Chromium 156 and Firefox 153 ESR, whose packages are orca speech-dispatcher
python3-speechd at-spi2-core dbus-user-session libglib2.0-bin
gsettings-desktop-schemas xvfb openbox xdotool chromium firefox-esr and, for the
step js, python3-websockets.
"""
import argparse
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import textwrap
import time
import urllib.request

PROGRAMS = {'chromium': ('chromium', 'chromium-browser', 'google-chrome'), 'firefox': ('firefox-esr', 'firefox')}
# Firefox as it is for a person, but that it asks nothing at its start, and its tree for screen readers is there from the first
FIREFOX = {'browser.shell.checkDefaultBrowser': False, 'browser.aboutwelcome.enabled': False, 'browser.startup.homepage_override.mstone': 'ignore', 'datareporting.policy.dataSubmissionEnabled': False,
           'toolkit.telemetry.reportingpolicy.firstRun': False, 'app.normandy.enabled': False, 'media.volume_scale': '0.0', 'accessibility.force_disabled': -1}
# What Orca speaks, in its log
SPOKEN = re.compile(r"^\d\d:\d\d:\d\d\.\d+ - SPEECH OUTPUT: '(.*?)'(?= \{| \[\{| None| ACSS|\n\d\d:\d\d:\d\d\.|\n\n|\s*\Z)", re.M | re.S)
# ... of a key by itself: not printed
KEYS = re.compile(r'\s*|\S|(left|right) (shift|control|alt)|return|escape|tab|backspace|delete|F\d+|space|left paren|right paren|left bracket|right bracket|left brace|right brace|equals|semicolon|comma|quote|tick|dot|colon|plus|star|slash')

# What it writes there without having anything to do
IDLE = re.compile(r'^\d\d:\d\d:\d\d\.\d+ - (SCRIPT MANAGER: Active script is|[\w ]+: Clearing (local )?cache).*\n?', re.M)


class Desktop:
    def __init__(self, log):
        self.at = tempfile.mkdtemp(prefix='orca-')
        self.log = log or os.path.join(self.at, 'orca.log')
        self.running = []
        self.quiet = 0.8
        for name in ('runtime', 'config', 'data', 'cache', 'orca'):
            os.mkdir(os.path.join(self.at, name), 0o700)
        with open(os.path.join(self.at, 'asound.conf'), 'w') as f:
            f.write('pcm.!default { type null }\nctl.!default { type null }\n')
        self.env = {**os.environ, 'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8', 'XDG_SESSION_TYPE': 'x11', 'XDG_CURRENT_DESKTOP': 'openbox',
                    'DBUS_SESSION_BUS_ADDRESS': f'unix:path={self.at}/bus', 'XDG_RUNTIME_DIR': f'{self.at}/runtime', 'XDG_CONFIG_HOME': f'{self.at}/config', 'XDG_DATA_HOME': f'{self.at}/data',
                    'XDG_CACHE_HOME': f'{self.at}/cache', 'GTK_MODULES': 'gail:atk-bridge', 'ACCESSIBILITY_ENABLED': '1', 'GNOME_ACCESSIBILITY': '1', 'NO_AT_BRIDGE': '0',
                    'PULSE_SERVER': 'unix:/nonexistent', 'PIPEWIRE_REMOTE': '/nonexistent', 'ALSA_CONFIG_PATH': f'{self.at}/asound.conf'}
        self.env.pop('WAYLAND_DISPLAY', None)

    def start(self, *command, **how):
        with open(os.path.join(self.at, os.path.basename(command[0]) + '.out'), 'w') as out:
            p = subprocess.Popen(command, env=self.env, stdin=subprocess.DEVNULL, stdout=out, stderr=out, start_new_session=True, **how)
        self.running.append(p)
        return p

    def wait(self, what, there, secs=30):
        t0 = time.time()
        while not there():
            if time.time() - t0 > secs:
                sys.exit(f'{what} did not come; what it and the others wrote is above\n' if self.written() else f'{what} did not come')
            time.sleep(0.05)

    def written(self):
        for name in sorted(os.listdir(self.at)):
            if name.endswith('.out') and os.path.getsize(os.path.join(self.at, name)):
                print(f'--- {name}\n' + open(os.path.join(self.at, name), errors='replace').read()[-1500:], file=sys.stderr)
        return True

    def open(self):
        """The screen that nobody sees, its bus, a window manager, and Orca."""
        r, w = os.pipe()
        self.start('Xvfb', '-displayfd', str(w), '-screen', '0', '1600x1000x24', '-nolisten', 'tcp', pass_fds=[w])
        os.close(w)
        number = os.read(r, 20).decode().strip()
        if not number:
            sys.exit(f'Xvfb did not start; {self.written() and ""}what it wrote is above')
        self.env['DISPLAY'] = f':{number}'
        self.start('dbus-daemon', '--session', '--nofork', f'--address=unix:path={self.at}/bus')
        self.wait('the bus', lambda: os.path.exists(f'{self.at}/bus'))
        for schema, key in (('org.gnome.desktop.interface', 'toolkit-accessibility'), ('org.gnome.desktop.a11y.applications', 'screen-reader-enabled')):
            subprocess.run(['gsettings', 'set', schema, key, 'true'], env=self.env, check=True)
        self.start('openbox')
        # Orca stops where another one runs, which it looks for by its name: this one has a name of its own. And its log is
        # written line by line: in blocks, as it is otherwise, the last words of a step would come with the next one.
        name = f'orca{number}'
        with open(shutil.which('orca')) as f:
            code = f.read()
        with open(f'{self.at}/{name}', 'w') as f:
            f.write(code.replace("-x orca'", f"-x {name}'").replace("('orca')", f"('{name}')").replace('("orca")', f'("{name}")').replace("open(args.debug_file, 'w')", "open(args.debug_file, 'w', 1)"))
        os.chmod(f'{self.at}/{name}', 0o700)
        self.start(f'{self.at}/{name}', '--user-prefs', f'{self.at}/orca', '--debug-file', self.log)
        self.wait('Orca', lambda: os.path.exists(self.log) and re.search('ORCA: Initialized|SPEECH OUTPUT', self.since(0)))

    def browse(self, browser, url, socks):
        program = next((p for p in map(shutil.which, PROGRAMS[browser]) if p), None) or sys.exit(f'no {browser} here')
        self.profile = os.path.join(self.at, browser)
        os.mkdir(self.profile)
        if browser == 'chromium':
            self.start(program, f'--user-data-dir={self.profile}', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--password-store=basic', '--force-renderer-accessibility', '--remote-debugging-port=0',
                       '--mute-audio', '--disable-gpu', '--window-position=0,0', '--window-size=1600,1000', '--lang=en-US',
                       *([f'--proxy-server=socks5://127.0.0.1:{socks}', '--proxy-bypass-list=127.0.0.1;localhost'] if socks else []), url)
        else:
            more = {'network.proxy.type': 1, 'network.proxy.socks': '127.0.0.1', 'network.proxy.socks_port': socks, 'network.proxy.socks_version': 5, 'network.proxy.socks_remote_dns': True,
                    'network.proxy.no_proxies_on': '127.0.0.1, localhost'} if socks else {}
            with open(os.path.join(self.profile, 'user.js'), 'w') as f:
                f.writelines(f'user_pref({json.dumps(k)}, {json.dumps(v)});\n' for k, v in {**FIREFOX, **more}.items())
            self.start(program, '--profile', self.profile, '--no-remote', '--width', '1600', '--height', '1000', url)
        at = self.size()
        self.wait('a word of Orca on the page', lambda: self.said(at), 60)
        self.tell(self.settled(at, 60, 3))

    # ---- what is said ----

    def size(self):
        return os.path.getsize(self.log)

    def since(self, at):
        with open(self.log, 'rb') as f:
            f.seek(at)
            return f.read().decode('utf-8', 'replace')

    def said(self, at):
        return [w for w in SPOKEN.findall(self.since(at)) if not KEYS.fullmatch(w)]

    def settled(self, at, most=30, quiet=None):
        """What is said from there on, until Orca has had nothing to do for a while: it logs all that it handles, and on a busy machine it comes after."""
        t0 = last = time.time()
        size = at
        while time.time() - t0 < most and time.time() - last <= (quiet or self.quiet):
            time.sleep(0.06)
            if (now := self.size()) != size:
                if IDLE.sub('', self.since(size)).strip():
                    last = time.time()
                size = now
        return self.said(at)

    @staticmethod
    def tell(words):
        for line in textwrap.wrap(' | '.join(' // '.join(x.strip() for x in w.split('\n') if x.strip()) for w in words) or '(nothing)', 170):
            print('     ', line)

    # ---- what is done ----

    def page(self, code):
        """Run in Chromium's page, by its debugging port; its value."""
        from websockets.sync.client import connect
        with open(os.path.join(self.profile, 'DevToolsActivePort')) as f:
            port = f.readline().strip()
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f'http://127.0.0.1:{port}/json') as f:
            to = next(t for t in json.load(f) if t['type'] == 'page')['webSocketDebuggerUrl']
        with connect(to, max_size=None, proxy=None) as ws:
            ws.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': code, 'awaitPromise': True, 'returnByValue': True, 'userGesture': True}}))
            while (r := json.loads(ws.recv())).get('id') != 1:
                pass
        r = r['result']
        return r['exceptionDetails'].get('exception', {}).get('description', r['exceptionDetails']['text']) if 'exceptionDetails' in r else r['result'].get('value')

    def step(self, line):
        verb, _, rest = line.strip().partition(' ')
        if verb == '#':
            print(f'\n== {rest}')
            return
        if verb == 'quiet':
            self.quiet = float(rest)
            return
        at = self.size()
        if verb == 'wait':
            time.sleep(float(rest))
            if said := self.settled(at):
                print(f'  ... {rest}')
                self.tell(said)
            return
        if verb == 'key':
            print(f'  [{rest}]')
            subprocess.run(['xdotool', 'key', '--clearmodifiers', '--delay', '60', *rest.split()], env=self.env)
        elif verb == 'type':
            print(f'  "{rest}"')
            subprocess.run(['xdotool', 'type', '--clearmodifiers', '--delay', '45', '--', rest], env=self.env)
        elif verb == 'js':
            print(f'  js: {rest[:150]}')
            if (value := self.page(rest)) is not None:
                print('      =', json.dumps(value, ensure_ascii=False)[:1500])
        else:
            print(f'  ? {line}')
            return
        said = self.settled(at)
        if said or verb == 'key':
            self.tell(said)

    def close(self):
        for p in reversed(self.running):
            for sign in (signal.SIGTERM, signal.SIGKILL):
                try:
                    os.killpg(p.pid, sign)
                    p.wait(5)
                except (ProcessLookupError, subprocess.TimeoutExpired):
                    pass
        shutil.rmtree(self.at, ignore_errors=True)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('browser', choices=list(PROGRAMS))
    a.add_argument('url')
    a.add_argument('--socks', type=int)
    a.add_argument('--log')
    a = a.parse_args()
    if not sys.platform.startswith('linux'):
        sys.exit('Orca is for Linux')
    sys.stdout.reconfigure(line_buffering=True)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))
    desk = Desktop(a.log)
    try:
        desk.open()
        desk.browse(a.browser, a.url, a.socks)
        for line in sys.stdin:
            if line.strip():
                desk.step(line)
    except KeyboardInterrupt:
        pass
    finally:
        desk.close()


if __name__ == '__main__':
    main()
