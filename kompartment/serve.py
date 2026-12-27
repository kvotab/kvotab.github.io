#!/usr/bin/env python3
"""
Development server for Kompartment -- and the way to run a model on an engine
on this machine rather than in the browser.

`python3 -m http.server` sends only Last-Modified, with no Cache-Control and no
ETag. Browsers are then free to reuse JavaScript modules they already hold --
and a Worker keeps its own module cache on top of the page's, so edited code can
keep running for a surprisingly long time. That produces confusing failures
where the page reports something the source on disk no longer says.

This server sends `Cache-Control: no-store` for everything, so a plain refresh
always picks up the current files.

    python3 serve.py [port] [--engine browser|python|julia|cpp] [--python PATH] [--julia PATH]
                     [--cpp PATH] [--no-python] [--no-julia] [--no-cpp] [--setup]

Defaults to port 8080. Serves the directory the script lives in, to this
machine only.

## Engines

The page solves its models in the browser. Served from here, it can also hand
a run -- Run, a probabilistic run, and the analyses that solve the model: a
tornado, a sensitivity design, a replayed realisation, a calibration, dy/dp,
Check the run of a run an engine holds, made where it is held (`check-run`, the
run by its id), and an edit worked out over its states there (`re-evaluate`,
held in its place) -- one no engine holds for the page any more is answered 410,
and the page deals with it itself --
to the Python engine (`python/kompartment`), the Julia one (`julia/`) or the
C++ one (`cpp/`), chosen in the page beside Run; `--engine` says which the page
starts on. What an engine does not do, it refuses at once, and the page does it
itself -- the C++ engine does all of these, and leaves to the page a model
whose solver it does not have.

What each engine needs -- Python 3.9 or newer with NumPy and SciPy, numba for
speed; Julia 1.10 or newer with the packages of `julia/`; the C++ engine's
program, built once from `cpp/` with CMake and a C++ compiler -- is checked at
every start, and what is missing is said with how to get it. At a terminal the
server offers to set it up: a Python of the engine's own (a virtual environment
at ~/.kompartment/python, nothing installed into anybody's own Python), Julia by
its official installer, Julia's packages installed and compiled, and the C++
engine built into ~/.kompartment/cpp (and built again when its source has
changed). A question
answered no is not asked again; `--setup` sets up whatever is missing without
asking. See enginesetup.py. Each engine is a process of its
own, started the first time it is asked for and kept: a line of JSON a message,
jobs in and progress out (see python/kompartment/service.py) -- as many jobs at
once as the engine says it takes, the rest queued (Julia and C++ take one a
thread, so scenarios run beside each other there; Python one at a time). A run
comes back
as the archive *Save with results* writes, which the page reads the way it
reads a file somebody opened.

A run the page asks to be kept (`"keep": true`) comes back without its states:
the engine holds it, and the page asks for the series it shows as it shows them
(`/engine/runs/<id>/series`), and for the whole run only to keep it beside or
work an edit out over it where the engine cannot (`/engine/runs/<id>/archive`).
A run saved with its results is put together here, from what the page sends --
the model, the data file it carries, its account of the run and a sample -- and
the engine's archive of the run, and fetched once by the ticket it is kept under
(`/engine/runs/<id>/save`, then `/engine/saves/<ticket>`). A probabilistic
run kept the same way comes back without its realisations: the page asks for
its bands, for every realisation of a series, for one time across them all and
for one realisation (`/engine/runs/<id>/bands`, `realisations`, `column` and
`realisation`); a save put together here takes its series from the engine's
archive of it, and the page asks for the whole sample only to save it where
nothing is put together here (a run solved in the page, a server from before
this). An engine holds one
run and one sample a page -- a scenario run beside the chosen one asks as a page
of its own -- the page's next of each replaces it, and one let go of by the
page, left unasked about for two hours, or held by an engine since restarted,
is gone: the page then says to run it again. A page that goes lets go of all it
had held, and stops what it had asked for and not yet had
(`/engine/clients/<client>/forget`). While a page waits on an engine it says it
is still there (`/engine/clients/<client>/alive`) -- its worker, which asks
after the job, cannot while it works on something else -- and a job is taken
for one whose page went without a word only when neither has been heard of for
two minutes. Since the engine holds the sample,
the size a sample may come to is drawn from this machine's memory, which
`/engine/info` says (`memory`), rather than from what a tab may hold.

A results file opened in the page goes to the engine the page has chosen rather
than into the tab, where this server says it takes one (`opens` in
`/engine/info`): the page hands the file over as it lies on disk
(`/engine/files`, written here to disk as it arrives, never held), and asks the
engine to open the run in it and then the probabilistic run beside it -- `open`
jobs, `part` "run" or "sample", the file by the id it was handed over under,
whose path only this server tells the engine. The engine reads each against its
build of the page's model, as the page reads one, and holds it as it holds one
it made, in place of the page's last; the page reads only the model. A run
opened beside the page's own (Open a run…, `beside` in the job's options, which
`opens` lists) is held as a run kept beside is, replacing none, and the sample
beside it only until its bands are read. The file is let go of once they are
open (`/engine/files/<id>/forget`), when its page goes, or when nothing has
asked for it for ten minutes.

The engines answer only the page this server served. Every request under
`/engine/` carries a token the server writes into that page -- but for the
fetch of a file put together to save, which a download makes without a header
of its own: its ticket, good for one fetch, is the secret -- and must come from
this machine under this server's own name: a model is code to an engine, and
any other web page open in the same browser could otherwise send it one. The
token is a new one each time the server is started. A page that was open then is
told that its token is the reason it is refused, and reads the new one out of
the page served now (src/sim/engineserver.js).
"""

import collections
import http.server
import json
import os
import re
import secrets
import shutil
import socket
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import zlib

# A few types the stdlib guesses wrongly or not at all on some systems.
EXTRA_TYPES = {
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".json": "application/json",
    ".css": "text/css",
    ".svg": "image/svg+xml",
    ".eco": "application/zip",
}

ROOT = os.path.dirname(os.path.abspath(__file__))

# What the engines need, and help getting it, beside this file.
sys.path.insert(0, ROOT)
import enginesetup  # noqa: E402

#: How large a model a page may send: the largest assessment as JSON is a few
#: tens of megabytes.
MOST_BODY = 512 * 1024 * 1024

#: How large a save a page may send (`save_request`): the model and the data file it carries, and
#: a sample saved with the run, which the page caps at a gigabyte (`MOST_SAMPLE_BYTES` in
#: src/io/dataset.js).
MOST_SAVE_BODY = MOST_BODY + 1024 * 1024 * 1024

#: How much of what a request sends is read before it is turned away: of more, the answer goes first
#: (`_turn_away`).
MOST_UNHEARD = 1024 * 1024

#: How long somebody who is being turned away may send nothing before the rest is not waited for.
UNHEARD_FOR = 10.0

#: How often, in seconds, the system asks of a connection that is silent whether its other end is still
#: there (`ask_after`).
ASKED_EVERY = 10

#: What a request is turned away with that carries another token than this server's, or none.
NO_TOKEN = "the request does not carry this server's token"
#: And one made under a name that is not this machine's own.
NOT_ITS_NAME = "this server answers only to its own name"

#: A job nobody has asked about for this long, from a page that has not said it is
#: still there either (`Engines.alive`), is one whose page went without a word: it
#: is stopped, so that a tab that died does not leave an engine solving for nobody.
#: A page that closes stops its jobs at once (`Engines.let_go_of_client`), so this
#: is only for one that could not. Long, because a page's worker cannot ask after
#: a job while it works on something else -- bringing an assessment's run over from
#: an engine is a minute of it -- and a hidden tab's own timers, which say the page
#: is there, run once a minute.
UNWATCHED = 120.0

#: How often jobs nobody asks about, and runs nobody needs, are looked for.
SWEEP_EVERY = 5.0

#: How long a finished job's archive is kept for its page to fetch.
KEPT_FOR = 600.0

#: How long a stopped job has to stop before its engine is ended and started again.
GRACE = 2.0

#: A run an engine holds for its page is let go of once nobody has asked about it for this long.
KEPT_RUN_FOR = 7200.0

#: How much deflated data the page's reader inflates in one archive (`MAX_ARCHIVE_INFLATED` in
#: src/io/zip.js): an entry that would take a file past it is stored, as the page's own writer
#: stores it, so that what is saved here opens there.
INFLATE_ALLOWANCE = 256 * 1024 * 1024

#: How long a file put together for the page to save waits to be fetched (`/engine/saves/<ticket>`).
SAVE_KEPT_FOR = 600.0

#: How large a results file a page may hand over for an engine to open (`/engine/files`): what the
#: page's writer and this one write at most, since an archive past 4 GB needs ZIP64, which neither
#: writes.
MOST_FILE_BODY = 4 * 1024 * 1024 * 1024

#: How long a file handed over for an engine to open waits for a job that opens it.
FILE_KEPT_FOR = 600.0

#: The entries of a run's archive, in the order the page writes them (`datasetEntries`).
RUN_META = "results/meta.json"

#: A sample's series, as many as it keeps of every realisation, double or single (`sampleEntries`):
#: the one entry of a sample a save takes from the engine that holds it.
SAMPLE_SERIES = ("results/sample/series.f64", "results/sample/series.f32")

#: The fields of a run's meta, in the page's order; the page's account of the save is the
#: first of each pair -- what the file is called inside, the model's name, when, how long the
#: run took as the page tells it, and the run log -- and the engine's the rest.
META_KEYS = ("format", "kind", "model", "name", "stamp", "times", "states", "outputs", "signature", "stats",
             "timing", "recorders", "log")
PAGE_META = ("model", "name", "stamp", "timing", "log")

#: How long an engine has to answer a question about a run it holds: the whole of
#: the largest assessment's run, written out, takes a while.
ASK_TIMEOUT = 900.0

def machine_memory():
    """This machine's memory in bytes, or None where it cannot be told: what the
    page draws the limits of a sample an engine holds from (`engineLimits` in
    src/sim/probabilistic.js), since the engine, not the tab, holds it."""
    try:
        return int(os.sysconf("SC_PAGE_SIZE")) * int(os.sysconf("SC_PHYS_PAGES"))
    except (ValueError, OSError, AttributeError):
        return None


MEMORY = machine_memory()

#: What a page asks about a held probabilistic run, besides its archive: the
#: fields each question takes, and what each must be.
SAMPLE_QUESTIONS = {
    "bands": ("percentiles", "mask"),
    "realisations": ("series",),
    "column": ("series", "at"),
    "realisation": ("series", "index"),
}

#: What a page asks of a held run besides its series: what the diagram's blocks hold and its
#: lines carry of one nuclide (`holdings`), what moves between a scene's shapes
#: (`scene-flows`), a chain read by place for a Profile part (`profile`), and one nuclide's
#: account over the run for *Where it goes* (`account`) -- worked out by the engine where the
#: run is, so that a run of an assessment's size is not sent over for a picture.
READINGS = ("holdings", "scene-flows", "profile", "account")

#: The questions a page asks as it draws, which the console is not told about.
ASKED_OFTEN = ("/series", *(f"/{q}" for q in SAMPLE_QUESTIONS), *(f"/{q}" for q in READINGS))


class Job:
    """One run asked of an engine, and what has been heard of it."""

    def __init__(self, kind, engine, client, model, options, out):
        self.id = secrets.token_hex(8)
        self.kind = kind
        self.engine = engine
        self.client = client
        self.model = model
        self.options = options
        self.out = out
        # A run whose engine holds it for its page, its archive without the states
        # -- or a sample, without its realisations (never a tornado's or a design's);
        # either one opened from a file.
        asked = isinstance(options, dict) and options.get("keep") is True
        self.keep = asked and (kind in ("run", "replay", "re-evaluate", "open") or kind == "probabilistic"
                               and not options.get("tornado") and not options.get("gsa"))
        # Which of the two a page's held run is: its next of the same kind replaces it. A file's
        # run, or its sample, opened beside the page's own (`beside`) is kept beside them instead,
        # as a run kept beside is (`keep_beside`): nothing replaces it.
        self.slot = "kept" if kind == "open" and asked and options.get("beside") is True \
            else "sample" if kind == "probabilistic" or kind == "open" and asked and options.get("part") == "sample" \
            else "run"
        # The engine's process it ran in: a held run lasts as long as that does.
        self.generation = None
        self.state = "queued"
        self.stage = None
        self.progress = {}
        self.error = None
        self.ms = None
        self.seen = time.time()
        self.finished = None
        # Asked to stop, so that an engine ended for it was ended on purpose.
        self.stopping = False
        # Why it was stopped, where it was: its page asked ("asked"), the page asked
        # for a newer one of its kind ("replaced"), the page went ("gone"), or nothing
        # was heard of the page for `UNWATCHED` ("unwatched"). The page tells a Stop of
        # its own from one it did not ask for by it.
        self.why = None

    def status(self):
        return {
            "id": self.id, "kind": self.kind, "engine": self.engine, "state": self.state,
            "stage": self.stage, **self.progress, "error": self.error, "ms": self.ms, "why": self.why,
        }

    def end(self, state):
        self.state = state
        self.finished = time.time()
        # The model is a model's worth of text, and nothing needs it once run.
        self.model = None


class Engine:
    """A long-lived engine process, its queue, and the job it is on."""

    def __init__(self, name, argv, env, why=None):
        self.name = name
        self.argv = argv
        self.env = env
        # Why it cannot be used, where it cannot; None while it may be.
        self.why = why
        self.proc = None
        self.ready = None
        self.queue = collections.deque()
        # The jobs it is on, by id: as many at once as it says it takes.
        self.running = {}
        self.lock = threading.RLock()
        self.restarts = 0
        # Bumped at every start: what a process held, a later one does not.
        self.generation = 0
        # Questions asked of it and not yet answered, by id: what each waits on.
        self.questions = {}

    def info(self):
        with self.lock:
            if self.why:
                state = "unavailable"
            elif self.proc is None:
                state = "stopped"
            elif self.ready is None:
                state = "starting"
            else:
                state = "busy" if self.running else "idle"
            return {"available": self.why is None, "why": self.why, "state": state, "detail": self.ready,
                    "queued": len(self.queue), "running": len(self.running), "concurrent": self.capacity()}

    def capacity(self):
        """How many jobs the engine takes at once: what it said when it was ready, one if nothing."""
        try:
            return max(1, int((self.ready or {}).get("concurrent") or 1))
        except (TypeError, ValueError):
            return 1

    def start(self):
        """Starts the process if it is not running. Called with the lock held."""
        if self.proc is not None or self.why:
            return
        try:
            proc = subprocess.Popen(
                self.argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                env=self.env, cwd=ROOT, text=True, encoding="utf-8", bufsize=1,
            )
        except OSError as e:
            self.why = f"could not be started: {e}"
            return
        self.proc = proc
        self.ready = None
        self.generation += 1
        threading.Thread(target=self._read, args=(proc,), daemon=True).start()
        threading.Thread(target=self._relay, args=(proc,), daemon=True).start()

    def _relay(self, proc):
        """What the engine prints: to this server's console, labelled."""
        for line in proc.stderr:
            sys.stderr.write(f"  [{self.name}] {line}")

    def _read(self, proc):
        for line in proc.stdout:
            try:
                event = json.loads(line)
            except ValueError:
                sys.stderr.write(f"  [{self.name}] {line}")
                continue
            self._heard(proc, event)
        # The process has gone: whatever it was on is lost, and the next job
        # starts it again.
        with self.lock:
            if self.proc is not proc:
                return
            self.proc = None
            self.ready = None
            jobs = list(self.running.values())
            self.running.clear()
            for job in jobs:
                if job.state != "running":
                    continue
                if job.stopping:
                    job.end("cancelled")
                else:
                    job.error = {"name": "EngineError", "message": f"The {self.name} engine stopped during the run.",
                                 "block": None, "hint": "Its console output, where the server runs, may say why."}
                    job.end("error")
            asked = list(self.questions.values())
            self.questions.clear()
            if self.queue:
                self.start()
        for waiter in asked:
            waiter["reply"] = {"event": "error", "name": "EngineError",
                               "message": f"The {self.name} engine stopped before it answered."}
            waiter["done"].set()

    def _heard(self, proc, event):
        with self.lock:
            if self.proc is not proc:
                return
            if event.get("event") == "ready":
                self.ready = {k: v for k, v in event.items() if k != "event"}
                self._pump()
                return
            waiter = self.questions.get(event.get("id"))
            if waiter is not None:
                if event.get("event") in ("done", "error"):
                    del self.questions[event["id"]]
                    waiter["reply"] = event
                    waiter["done"].set()
                return
            job = self.running.get(event.get("id"))
            if job is None:
                return
            kind = event.get("event")
            if kind == "stage":
                job.stage = event.get("stage")
            elif kind == "progress":
                job.progress = {k: event[k] for k in ("fraction", "at", "done", "total", "part", "detail") if k in event}
            elif kind in ("done", "error", "cancelled"):
                del self.running[job.id]
                if job.state == "running":
                    if kind == "error":
                        job.error = {k: event.get(k) for k in ("name", "message", "block", "hint")}
                    job.ms = event.get("ms")
                    job.end(kind)
                elif kind == "done" and job.keep:
                    # Let go of for its page while the engine finished it (see
                    # `cancel`): a run the engine kept for nobody.
                    self.tell("forget", job.generation, run=job.id)
                self._pump()

    def _pump(self):
        """The next jobs, as many as the engine takes at once. Called with the lock held."""
        if self.ready is None or self.proc is None:
            return
        while self.queue and len(self.running) < self.capacity():
            job = self.queue.popleft()
            if job.state != "queued":
                continue
            job.state = "running"
            job.stage = "starting"
            job.generation = self.generation
            self.running[job.id] = job
            try:
                self.proc.stdin.write(json.dumps({
                    "op": "job", "id": job.id, "kind": job.kind, "model": job.model,
                    "options": job.options, "out": job.out,
                }) + "\n")
                self.proc.stdin.flush()
            except (OSError, ValueError) as e:
                job.error = {"name": "EngineError", "message": f"The {self.name} engine could not be reached: {e}",
                             "block": None, "hint": None}
                job.end("error")
                self.running.pop(job.id, None)
                continue
            job.model = None

    def submit(self, job):
        with self.lock:
            if self.why:
                job.error = {"name": "EngineError", "message": f"The {self.name} engine {self.why}.",
                             "block": None, "hint": None}
                job.end("error")
                return
            self.queue.append(job)
            if self.proc is None:
                self.start()
            self._pump()

    def cancel(self, job):
        with self.lock:
            if job.state == "queued":
                job.end("cancelled")
                return
            if job.state != "running" or self.running.get(job.id) is not job or self.proc is None:
                return
            job.stopping = True
            proc = self.proc
            try:
                proc.stdin.write(json.dumps({"op": "cancel", "id": job.id}) + "\n")
                proc.stdin.flush()
            except (OSError, ValueError):
                pass

        def end_if_still():
            # A job stops at its next progress report -- a probabilistic run's
            # realisations each at theirs -- and one that has not stopped by now
            # has its process ended, and the next job starts it again, every run
            # and sample it held gone with it -- where every job it is on is being
            # stopped.
            # Where others are not, this one is let go of for its page, and the
            # engine finishes it in its own time.
            with self.lock:
                if self.running.get(job.id) is not job or self.proc is not proc:
                    return
                if all(j.stopping for j in self.running.values()):
                    self.restarts += 1
                    try:
                        proc.kill()
                    except OSError:
                        pass
                else:
                    job.end("cancelled")

        threading.Timer(GRACE, end_if_still).start()

    def ask(self, op, generation, timeout=ASK_TIMEOUT, **fields):
        """A question about a run this engine holds, and its answer: the engine's
        ``done`` or ``error``, or an ``error`` of this server's when the engine that
        held it is gone or does not answer."""
        qid = secrets.token_hex(8)
        waiter = {"done": threading.Event(), "reply": None}
        with self.lock:
            if self.proc is None or self.ready is None or self.generation != generation:
                return {"event": "error", "name": "Gone", "gone": True,
                        "message": f"The {self.name} engine has been restarted since the run and no longer "
                                   "holds it. Run it again."}
            if op in READINGS and op not in (self.ready.get("readings") or ()):
                # An engine built before it was asked this drops the question and never answers: said
                # at once, in the words the page's worker takes for bringing the run over instead.
                return {"event": "error", "name": "ArgumentError",
                        "message": f"'{op}' is not something this engine is asked: the {self.name} engine was "
                                   "built before it could be."}
            self.questions[qid] = waiter
            try:
                self.proc.stdin.write(json.dumps({"op": op, "id": qid, **fields}) + "\n")
                self.proc.stdin.flush()
            except (OSError, ValueError) as e:
                self.questions.pop(qid, None)
                return {"event": "error", "name": "EngineError",
                        "message": f"The {self.name} engine could not be reached: {e}"}
        if not waiter["done"].wait(timeout):
            with self.lock:
                self.questions.pop(qid, None)
            return {"event": "error", "name": "EngineError",
                    "message": f"The {self.name} engine did not answer within {timeout:.0f} s."}
        return waiter["reply"]

    def tell(self, op, generation, **fields):
        """A word to the engine that needs no answer, if the process it is for still runs."""
        with self.lock:
            if self.proc is None or self.generation != generation:
                return
            try:
                self.proc.stdin.write(json.dumps({"op": op, "id": secrets.token_hex(8), **fields}) + "\n")
                self.proc.stdin.flush()
            except (OSError, ValueError):
                pass

    def stop(self):
        with self.lock:
            proc = self.proc
            self.proc = None
        if proc is not None:
            try:
                proc.stdin.close()
                proc.wait(timeout=3)
            except (OSError, subprocess.TimeoutExpired, ValueError):
                proc.kill()


class Gone(LookupError):
    """A run no engine holds for the page any more: what asked about it does it itself."""


class Engines:
    """Every engine there is, and every job asked of one."""

    def __init__(self, engines, default, folder, explicit=False):
        self.engines = engines
        self.default = default
        # Whether --engine said it: then the page starts on it whatever it
        # remembered choosing last time.
        self.explicit = explicit
        self.folder = folder
        self.jobs = {}
        # The runs engines hold for their pages, by job id.
        self.kept = {}
        # When each page last said it was there (`alive`), by client.
        self.heard = {}
        # Files put together for a page to save, by ticket: fetched once (`take_save`).
        self.saves = {}
        # Results files pages handed over for an engine to open (`put_file`), by id.
        self.files = {}
        self.lock = threading.Lock()
        threading.Thread(target=self._sweep, daemon=True).start()

    def info(self):
        with self.lock:
            held = len(self.kept)
        # What Save -> Model with results takes from where an engine holds it (`save_request`): a run,
        # and a sample saved with it. A page asks for the sample's series from here only where this says
        # so: a server from before would take a save naming a sample for one without it, and write the
        # file without the series. And what an engine opens of a results file a page hands over
        # (`put_file`, `open` jobs): a page hands one over only where this says so -- and opens one
        # beside its own run only where it says `beside`: a server from before would hold it in
        # place of the run on show.
        return {"default": self.default, "explicit": self.explicit, "held": held, "memory": MEMORY,
                "saves": ["run", "sample"], "opens": ["run", "sample", "beside"],
                "engines": {n: e.info() for n, e in self.engines.items()}}

    def submit(self, kind, engine, client, model, options):
        if engine not in self.engines:
            raise ValueError(f"There is no engine called '{engine}' here.")
        if kind not in ("run", "probabilistic", "replay", "calibrate", "local-sensitivity", "check-run", "re-evaluate",
                        "open"):
            raise ValueError(f"'{kind}' is not a kind of job the engines run.")
        if kind == "open":
            # The run, or the probabilistic run, in a results file this page handed over: the
            # engine is told where the file lies, and by this server alone -- a path the page
            # gives is not taken.
            if not isinstance(options, dict) or options.get("part") not in ("run", "sample"):
                raise ValueError("An open job opens a file's run or its probabilistic run: 'part' is "
                                 "\"run\" or \"sample\".")
            path = self.file_for(str(options.get("file") or ""), client)
            if path is None:
                raise Gone("The file to open is no longer here: open it again.")
            options = {**{k: v for k, v in options.items() if k != "path"}, "path": path}
        if kind in ("check-run", "re-evaluate"):
            # A check of a run an engine holds for this page, or an edit worked out
            # over its states, made where it is held: one let go of, held for
            # another page, by another engine or by an engine since restarted is
            # the page's to deal with.
            r = self.held(str(options.get("run") or "") if isinstance(options, dict) else "")
            if r is None or r["client"] != client or r["engine"] != engine \
                    or r["generation"] != self.engines[engine].generation:
                raise Gone("No engine holds that run for this page any more, so the page checks it itself.")
        job = Job(kind, engine, client, model, options, None)
        job.out = os.path.join(self.folder, f"{job.id}.zip")
        # A page asks for one run of a kind at a time: a new one replaces the
        # one it was waiting for, as it does in the browser.
        with self.lock:
            older = [j for j in self.jobs.values()
                     if j.client == client and j.kind == kind and j.state in ("queued", "running")]
            self.jobs[job.id] = job
        for j in older:
            self.cancel(j, "replaced")
        self.engines[engine].submit(job)
        return job

    def get(self, job_id):
        with self.lock:
            job = self.jobs.get(job_id)
        if job is not None:
            job.seen = time.time()
        return job

    def cancel(self, job, why="asked"):
        with self.lock:
            if job.state in ("queued", "running") and job.why is None:
                job.why = why
        self.engines[job.engine].cancel(job)

    def alive(self, client):
        """A page saying it is still there: its jobs, and its scenarios', are not
        taken for a gone page's however long its worker is too busy to ask after
        them."""
        with self.lock:
            self.heard[client] = time.time()

    def take(self, job):
        """The archive of a finished job, read once and then let go of. A run its
        engine holds is the page's from now on, in place of the page's last one
        of the same kind: a sample does not replace the run it is drawn over."""
        try:
            with open(job.out, "rb") as f:
                data = f.read()
        except OSError:
            # Its engine lets go of a run whose page cannot have it.
            self.forget(job)
            raise
        self.forget(job, taken=True)
        if job.keep:
            with self.lock:
                # One opened beside is held as one kept beside: under `<page>#kept`, replacing none.
                beside = job.slot == "kept"
                client = f"{job.client.split('#', 1)[0]}#kept" if beside else job.client
                older = [] if beside else [k for k, r in self.kept.items()
                                           if r["client"] == job.client and r["slot"] == job.slot]
                self.kept[job.id] = {"engine": job.engine, "client": client, "generation": job.generation,
                                     "slot": job.slot, "seen": time.time()}
            for k in older:
                self.let_go(k)
        return data

    def forget(self, job, taken=False):
        with self.lock:
            self.jobs.pop(job.id, None)
        try:
            os.remove(job.out)
        except OSError:
            pass
        # Held by its engine for a page that never came for it.
        if job.keep and not taken and job.state == "done":
            self.engines[job.engine].tell("forget", job.generation, run=job.id)

    def held(self, run_id):
        """The run an engine holds under this id, if one does: its record, marked as asked about."""
        with self.lock:
            r = self.kept.get(run_id)
            if r is not None:
                r["seen"] = time.time()
            return r

    def let_go(self, run_id):
        """The run held under this id let go of; its engine told to let go of it once no id
        is left that it is held under -- the run on show it was kept from, or a run kept
        beside (`keep_beside`)."""
        with self.lock:
            r = self.kept.pop(run_id, None)
            if r is None:
                return
            held_as = r.get("of", run_id)
            still = any(k == held_as or v.get("of") == held_as for k, v in self.kept.items())
        if not still:
            self.engines[r["engine"]].tell("forget", r["generation"], run=held_as)

    def keep_beside(self, run_id):
        """The run an engine holds under `run_id` kept beside its page's next runs, under an
        id of its own: `<page>#kept`, slot "kept", which no later run of the page replaces,
        which lives while its page is heard from, and which the page's going lets go of. The
        id, or None where no engine holds the run."""
        with self.lock:
            r = self.kept.get(run_id)
            if r is None or r["slot"] not in ("run", "kept"):
                return None
            kept = secrets.token_hex(8)
            self.kept[kept] = {"engine": r["engine"], "client": f"{r['client'].split('#', 1)[0]}#kept",
                               "generation": r["generation"], "slot": "kept", "seen": time.time(),
                               "of": r.get("of", run_id)}
        return kept

    def let_go_of_client(self, client):
        """Every run and sample held for a page that has gone, and for the
        scenarios it ran beside (`<client>#<scenario>`), let go of, and every job
        of theirs not yet done stopped: how many of each."""
        def mine(c):
            return c == client or c.startswith(f"{client}#")

        with self.lock:
            gone = [k for k, r in self.kept.items() if mine(r["client"])]
            going = [j for j in self.jobs.values() if mine(j.client) and j.state in ("queued", "running")]
            files = [k for k, f in self.files.items() if mine(f["client"])]
            self.heard.pop(client, None)
        for k in gone:
            self.let_go(k)
        for j in going:
            self.cancel(j, "gone")
        for k in files:
            self.drop_file(k)
        return len(gone), len(going)

    def ask(self, run_id, op, **fields):
        """A question about a held run: ``(answer, path)``, the engine's answer and
        where it wrote what it was asked for. None when no engine holds the run."""
        r = self.held(run_id)
        if r is None:
            return None
        path = os.path.join(self.folder, secrets.token_hex(8))
        # A run kept beside is asked of under the id its engine holds it by.
        reply = self.engines[r["engine"]].ask(op, r["generation"], run=r.get("of", run_id), out=path, **fields)
        if reply.get("gone"):
            self.let_go(run_id)
        return reply, path

    def _sweep(self):
        while True:
            time.sleep(SWEEP_EVERY)
            now = time.time()
            with self.lock:
                jobs = list(self.jobs.values())
                heard = dict(self.heard)
            for job in jobs:
                # Asked after, or its page heard from -- a scenario's page is the one
                # it ran beside (`<client>#<scenario>`).
                page = job.client.split("#", 1)[0]
                last = max(job.seen, heard.get(job.client, 0.0), heard.get(page, 0.0))
                if job.state in ("queued", "running") and now - last > UNWATCHED:
                    self.cancel(job, "unwatched")
                elif job.finished is not None and now - job.finished > KEPT_FOR:
                    self.forget(job)
            with self.lock:
                stale = [k for k, s in self.saves.items() if now - s["made"] > SAVE_KEPT_FOR]
                # A file handed over that no job opening it waits for, and nothing has asked
                # for since `FILE_KEPT_FOR` -- one queued behind a long run is still wanted.
                wanted = {j.options.get("file") for j in jobs
                          if j.kind == "open" and j.state in ("queued", "running") and isinstance(j.options, dict)}
                unopened = [k for k, f in self.files.items() if k not in wanted and now - f["seen"] > FILE_KEPT_FOR]
            for k in stale:
                self.drop_save(k)
            for k in unopened:
                self.drop_file(k)
            with self.lock:
                # A run kept beside lives while its page is heard from, asked about or not.
                idle = [k for k, r in self.kept.items()
                        if now - max(r["seen"], heard.get(r["client"].split("#", 1)[0], 0.0) if r["slot"] == "kept" else 0.0)
                        > KEPT_RUN_FOR]
            for k in idle:
                self.let_go(k)

    def keep_save(self, path, name):
        """A file put together for a page to save, kept for one fetch: its ticket."""
        ticket = secrets.token_hex(16)
        with self.lock:
            self.saves[ticket] = {"path": path, "name": name, "made": time.time()}
        return ticket

    def take_save(self, ticket):
        """The file a ticket is for, which the caller deletes once it is sent; None for no such ticket."""
        with self.lock:
            return self.saves.pop(ticket, None)

    def drop_save(self, ticket):
        s = self.take_save(ticket)
        if s is not None:
            try:
                os.remove(s["path"])
            except OSError:
                pass

    def put_file(self, client, source, length):
        """A results file a page hands over for an engine to open, `length` bytes of `source`,
        written to disk as they arrive rather than held -- an assessment's is a gigabyte: the id it
        is kept under. ValueError where fewer arrive; OSError where the disk will not take it."""
        fid = secrets.token_hex(16)
        path = os.path.join(self.folder, f"{fid}.file")
        left = length
        try:
            with open(path, "wb") as f:
                while left > 0:
                    chunk = source.read(min(left, 1 << 20))
                    if not chunk:
                        raise ValueError(f"the file stopped after {length - left:,} of its {length:,} bytes")
                    f.write(chunk)
                    left -= len(chunk)
        except BaseException:
            try:
                os.remove(path)
            except OSError:
                pass
            raise
        with self.lock:
            self.files[fid] = {"path": path, "client": client, "seen": time.time()}
        return fid

    def file_for(self, fid, client):
        """Where the file a page handed over under `fid` lies, if that page did: marked as asked
        for. None for no such file, or another page's."""
        with self.lock:
            f = self.files.get(fid)
            if f is None or f["client"] != client:
                return None
            f["seen"] = time.time()
            return f["path"]

    def drop_file(self, fid):
        """A file handed over let go of: whether there was one."""
        with self.lock:
            f = self.files.pop(fid, None)
        if f is None:
            return False
        try:
            os.remove(f["path"])
        except OSError:
            pass
        return True

    def close(self):
        for e in self.engines.values():
            e.stop()
        shutil.rmtree(self.folder, ignore_errors=True)


# The engines and the page's token, made in `main` and read by every request.
ENGINES = None
TOKEN = None
PORT = None


def ask_after(connection):
    """Has the system ask, each time `connection` has been silent for `ASKED_EVERY` seconds, whether its
    other end is still there, and end the read that waits for one that is not.

    A page that goes while it sends is not always heard to go: on macOS the word of it is lost where much of
    what it sent is still on its way, and the read would wait for the rest until the server is stopped, with
    what had come held or on the disk all that time. Nor is a silent page one that has gone: it sends nothing
    for as long as the file it hands over is itself being fetched, from another machine or a folder kept in
    the cloud.
    """
    # Python has a name for the first of the three on macOS only from 3.10 on.
    first = 0x10 if sys.platform == "darwin" else getattr(socket, "TCP_KEEPIDLE", None)
    try:
        connection.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
        for option, value in ((first, ASKED_EVERY), (getattr(socket, "TCP_KEEPINTVL", None), ASKED_EVERY),
                              (getattr(socket, "TCP_KEEPCNT", None), 3)):
            if option is not None:
                connection.setsockopt(socket.IPPROTO_TCP, option, value)
    except OSError:
        pass  # it has gone already, and the first read of it says so


class Sent:
    """What a request sends, read as it comes: `left` is how much of it has not been."""

    def __init__(self, source, length):
        self.source = source
        self.left = length

    def read(self, size):
        chunk = self.source.read(min(size, self.left))
        self.left -= len(chunk)
        return chunk


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        **EXTRA_TYPES,
    }
    # Keep-alive. The page and its worker load some 270 modules, and under the
    # stdlib's HTTP/1.0 each was a connection of its own -- enough of them at
    # once that some were never accepted, a module failed to load with
    # ERR_CONNECTION_TIMED_OUT, and the worker reported only that it had
    # failed. Every response here carries a Content-Length, which is what
    # HTTP/1.1 needs to reuse a connection.
    protocol_version = "HTTP/1.1"

    def setup(self):
        super().setup()
        ask_after(self.connection)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        # The two headers a <meta> tag cannot carry. index.html holds the rest
        # of the policy, where it is next to the reasons for each entry;
        # anything serving this in earnest should send that one as a header
        # too, and these with it.
        # 'self', not 'none': the page next to this one (kompartment.html on
        # the site) frames the tool, and that is same-origin.
        self.send_header("Content-Security-Policy", "frame-ancestors 'self'")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, fmt, *args):
        # One line per request, without the noisy timestamp prefix -- and none
        # for a page asking how its run is going five times a second.
        if self.path.startswith("/engine/jobs/") and "GET" in (self.requestline or "") \
                and not self.path.endswith("/archive"):
            return
        if self.path.startswith("/engine/runs/") and self.path.endswith(ASKED_OFTEN):
            return
        if self.path.startswith("/engine/clients/") and self.path.endswith("/alive"):
            return
        sys.stderr.write("  %s\n" % (fmt % args))

    # --- the page, with the engines' token in it ---------------------------

    def _its_name(self):
        """What to say to a request made under another name than this machine's own, or None.

        A page elsewhere can point a name of its own at 127.0.0.1 and then read what is
        answered as if it were this one, so the name is looked at before anything is: a file
        as well as an engine. Its port is not: a tunnel to this machine has one of its own.
        """
        name = re.sub(r":\d+$", "", (self.headers.get("Host") or "").strip().lower())
        return None if name in ("127.0.0.1", "localhost") else NOT_ITS_NAME

    def do_HEAD(self):
        why = self._its_name()
        if why:
            self.send_error(403, why)
            return
        super().do_HEAD()

    def do_GET(self):
        why = self._its_name()
        if why:
            self._refuse(why)
            return
        path = self.path.split("?", 1)[0]
        if path.startswith("/engine/"):
            self._engine_get(path)
            return
        if path in ("/", "/index.html") and ENGINES is not None:
            self._page()
            return
        super().do_GET()

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path.startswith("/engine/"):
            self._engine_post(path)
            return
        self.send_error(405)

    def _page(self):
        """index.html, telling the page the engines are here and how to ask them."""
        with open(os.path.join(ROOT, "index.html"), "rb") as f:
            html = f.read()
        tag = f'<meta name="kompartment-engines" content="{TOKEN}">'.encode()
        html = html.replace(b"<head>", b"<head>\n" + tag, 1)
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(html)))
        self.end_headers()
        self.wfile.write(html)

    # --- the engines ---------------------------------------------------------

    def _json(self, code, body, headers=None):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        if self.close_connection:
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(data)

    def _allowed(self, token=True):
        """From this machine, under this server's own name, with the page's token -- but for a
        file a page saves (`token` false), which it fetches by a download that carries no header
        of its own: the ticket it was given is the secret, good for one fetch.

        The name matters as much as the token: a page elsewhere can point a
        name of its own at 127.0.0.1 and then ask as if it were this one.
        """
        names = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
        if self.headers.get("Host") not in names:
            return NOT_ITS_NAME
        origin = self.headers.get("Origin")
        if origin is not None and origin not in {f"http://{n}" for n in names}:
            return "the request came from another page"
        if token and (not TOKEN or not secrets.compare_digest(self.headers.get("X-Kompartment-Token", ""), TOKEN)):
            return NO_TOKEN
        return None

    def _turn_away(self, code, why, left=None, headers=None):
        """Answers a request with why it is not done, where its body -- or `left` bytes of it -- has not
        been read.

        What it sends is read all the same, and thrown away: a browser looks for the answer once it has
        sent what it had to, and to one that is still sending, a connection that closes is a server that
        cannot be reached. A little is read first, and the connection goes on being used. Of more the
        answer goes first, for one who listens while sending and can stop, and the connection is not
        used again.
        """
        if left is None:
            left = int(self.headers.get("Content-Length") or 0)
        if left > MOST_UNHEARD:
            self.close_connection = True
            self._json(code, {"error": why}, headers)
            self._unheard(left)
        else:
            self._unheard(left)
            self._json(code, {"error": why}, headers)

    def _unheard(self, left):
        """Reads the `left` bytes a request still sends, for nobody. One who goes, or sends nothing for
        `UNHEARD_FOR` seconds, is left, and the connection is not used again."""
        self.connection.settimeout(UNHEARD_FOR)
        try:
            while left > 0:
                got = len(self.rfile.read1(min(left, 1 << 20)))
                if not got:
                    self.close_connection = True
                    return
                left -= got
        except OSError:
            self.close_connection = True
        finally:
            self.connection.settimeout(None)

    def _refuse(self, why):
        """Turns a request away, and says in a header where its token is the reason: it may come from a
        page that a server before this one served."""
        self._turn_away(403, why, headers={"X-Kompartment-Refused": "token"} if why == NO_TOKEN else None)

    def _engine_get(self, path):
        m = re.fullmatch(r"/engine/saves/([0-9a-f]{32})", path)
        if m:
            why = self._allowed(token=False)
            if why:
                self._refuse(why)
                return
            self._send_save(m.group(1))
            return
        why = self._allowed()
        if why:
            self._refuse(why)
            return
        if path == "/engine/info":
            self._json(200, ENGINES.info())
            return
        m = re.fullmatch(r"/engine/runs/([0-9a-f]+)/archive", path)
        if m:
            self._held_answer(ENGINES.ask(m.group(1), "archive"), "application/zip")
            return
        m = re.fullmatch(r"/engine/jobs/([0-9a-f]+)(/archive)?", path)
        job = ENGINES.get(m.group(1)) if m else None
        if job is None:
            self._json(404, {"error": "there is no such job — it may have finished long ago"})
            return
        if not m.group(2):
            # With the engine's own state, so that a job waiting for an engine
            # still loading says so rather than that it is queued.
            self._json(200, {**job.status(), "engineState": ENGINES.engines[job.engine].info()["state"]})
            return
        if job.state != "done":
            self._json(409, {"error": f"the job is {job.state}, not done"})
            return
        try:
            data = ENGINES.take(job)
        except OSError as e:
            self._json(410, {"error": f"the archive is gone: {e}"})
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _send_save(self, ticket):
        """A file put together for the page to save, sent as it lies on disk and then let go of."""
        s = ENGINES.take_save(ticket)
        if s is None:
            self._json(404, {"error": "That file is no longer waiting to be saved: save again."})
            return
        try:
            size = os.path.getsize(s["path"])
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Length", str(size))
            name = re.sub(r'[^A-Za-z0-9._ -]', "_", s["name"] or "results.zip")
            self.send_header("Content-Disposition", f'attachment; filename="{name}"')
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            with open(s["path"], "rb") as f:
                shutil.copyfileobj(f, self.wfile, 1 << 20)
        except OSError:
            pass
        finally:
            try:
                os.remove(s["path"])
            except OSError:
                pass

    def _engine_post(self, path):
        why = self._allowed()
        if why:
            self._refuse(why)
            return
        length = int(self.headers.get("Content-Length") or 0)
        if path == "/engine/files":
            self._put_file(length)
            return
        saving = re.fullmatch(r"/engine/runs/[0-9a-f]+/save", path) is not None
        if length > (MOST_SAVE_BODY if saving else MOST_BODY):
            self._turn_away(413, "the file to save is larger than this server takes" if saving
                            else "the model is larger than this server takes")
            return
        body = self.rfile.read(length) if length else b""
        if path == "/engine/jobs":
            try:
                ask = json.loads(body or b"{}")
                model = ask.get("model")
                text = model if isinstance(model, str) else json.dumps(model)
                job = ENGINES.submit(ask.get("kind"), ask.get("engine"), str(ask.get("client") or ""),
                                     text, ask.get("options") or {})
            except Gone as e:
                self._json(410, {"error": str(e), "gone": True})
                return
            except (ValueError, TypeError) as e:
                self._json(400, {"error": str(e)})
                return
            self._json(202, job.status())
            return
        m = re.fullmatch(r"/engine/saves/([0-9a-f]{32})/forget", path)
        if m:
            ENGINES.drop_save(m.group(1))
            self._json(200, {"forgotten": m.group(1)})
            return
        m = re.fullmatch(r"/engine/files/([0-9a-f]{32})/forget", path)
        if m:
            ENGINES.drop_file(m.group(1))
            self._json(200, {"forgotten": m.group(1)})
            return
        m = re.fullmatch(r"/engine/runs/([0-9a-f]+)/save", path)
        if m:
            self._save_run(m.group(1), body)
            return
        m = re.fullmatch(r"/engine/runs/([0-9a-f]+)/(series|forget|keep|bands|realisations|column|realisation|holdings|scene-flows|profile|account)", path)
        if m and m.group(2) in READINGS:
            try:
                fields = reading_question(m.group(2), json.loads(body or b"{}"))
            except (ValueError, AttributeError, TypeError) as e:
                self._json(400, {"error": str(e)})
                return
            self._held_answer(ENGINES.ask(m.group(1), m.group(2), **fields), "application/octet-stream")
            return
        if m and m.group(2) == "forget":
            ENGINES.let_go(m.group(1))
            self._json(200, {"forgotten": m.group(1)})
            return
        if m and m.group(2) == "keep":
            kept = ENGINES.keep_beside(m.group(1))
            if kept is None:
                self._json(404, {"error": "No engine holds that run any more: it was left unasked about for two hours, "
                                          "or the page has had a newer one since. Run it again."})
            else:
                self._json(200, {"kept": kept})
            return
        if m and m.group(2) in SAMPLE_QUESTIONS:
            try:
                fields = sample_question(m.group(2), json.loads(body or b"{}"))
            except (ValueError, AttributeError, TypeError) as e:
                self._json(400, {"error": str(e)})
                return
            self._held_answer(ENGINES.ask(m.group(1), m.group(2), **fields), "application/octet-stream")
            return
        if m:
            try:
                labels = json.loads(body or b"{}").get("labels")
                if not isinstance(labels, list) or not all(isinstance(x, str) for x in labels):
                    raise ValueError("ask for the series by their labels, a list of text")
            except (ValueError, AttributeError) as e:
                self._json(400, {"error": str(e)})
                return
            self._held_answer(ENGINES.ask(m.group(1), "series", labels=labels), "application/octet-stream")
            return
        m = re.fullmatch(r"/engine/clients/([0-9A-Za-z_-]+)/(forget|alive)", path)
        if m and m.group(2) == "alive":
            ENGINES.alive(m.group(1))
            self._json(200, {"alive": m.group(1)})
            return
        if m:
            forgotten, stopped = ENGINES.let_go_of_client(m.group(1))
            self._json(200, {"forgotten": forgotten, "stopped": stopped})
            return
        m = re.fullmatch(r"/engine/jobs/([0-9a-f]+)/cancel", path)
        job = ENGINES.get(m.group(1)) if m else None
        if job is None:
            self._json(404, {"error": "there is no such job"})
            return
        ENGINES.cancel(job)
        self._json(200, job.status())


    def _put_file(self, length):
        """A results file the page hands over for an engine to open (`?client=` the page), written to
        disk as it arrives: the id it is kept under. Of one that is refused the page hears why, which
        may be that it is to open the file itself (`_turn_away`)."""
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        client = (query.get("client") or [""])[0]
        why = None
        if not re.fullmatch(r"[0-9A-Za-z_-]+", client):
            code, why = 400, "say which page hands the file over (?client=)"
        elif length <= 0:
            code, why = 400, "there is no file in the request"
        elif length > MOST_FILE_BODY:
            code, why = 413, "the file is larger than this server takes: an archive past 4 GB is not one the page writes"
        if why:
            self._turn_away(code, why)
            return
        sent = Sent(self.rfile, length)
        try:
            fid = ENGINES.put_file(client, sent, length)
        except ValueError as e:
            self._turn_away(400, str(e), sent.left)
            return
        except OSError as e:
            self._turn_away(507, f"this machine could not keep the file for the engine: {e}", sent.left)
            return
        self._json(200, {"file": fid, "size": length})

    def _save_run(self, run_id, body):
        """Save -> Model with results of a run an engine holds, put together here: the page's model,
        data file, account of the run and sample, with the run's own entries from the engine's
        archive as they lie in it -- and a sample's series from the archive of the sample, where an
        engine holds that too. Kept for the page to fetch once: `{ticket, bytes, raw}`."""
        try:
            file, meta, before, after, sample = save_request(body)
        except ValueError as e:
            self._json(400, {"error": str(e)})
            return
        written = []

        def let_go():
            for p in written:
                try:
                    os.remove(p)
                except OSError:
                    pass

        # The run's archive, then the sample's: each written out by the engine that holds it.
        for held, what in [(run_id, "run"), *([(sample["run"], "probabilistic run")] if sample else [])]:
            asked = ENGINES.ask(held, "archive")
            if asked is None:
                let_go()
                self._json(404, {"error": f"No engine holds that {what} any more: it was left unasked about for two "
                                          "hours, or the page has had a newer one since. Run it again"
                                          + (", or save without it." if what != "run" else ".")})
                return
            reply, path = asked
            written.append(path)
            if reply.get("event") != "done":
                let_go()
                self._json(410 if reply.get("gone") else 502,
                           {"error": reply.get("message") or f"the engine could not write the {what} out",
                            "name": reply.get("name")})
                return
        out = os.path.join(ENGINES.folder, "save-" + secrets.token_hex(8))
        try:
            size, raw = assemble_save(written[0], out, meta, before, after,
                                      sample=(written[1], sample["size"]) if sample else None)
        except (OSError, ValueError, KeyError) as e:
            try:
                os.remove(out)
            except OSError:
                pass
            self._json(502, {"error": f"The file could not be put together: {e}"})
            return
        finally:
            let_go()
        self._json(200, {"ticket": ENGINES.keep_save(out, file), "bytes": size, "raw": raw})

    def _held_answer(self, asked, kind):
        """What an engine wrote for a question about a run it holds, sent and then let go of."""
        if asked is None:
            self._json(404, {"error": "No engine holds that run any more: it was left unasked about for two hours, "
                                      "or the page has had a newer one since. Run it again."})
            return
        reply, path = asked
        try:
            if reply.get("event") != "done":
                self._json(410 if reply.get("gone") else 502,
                           {"error": reply.get("message") or "the engine could not answer", "name": reply.get("name")})
                return
            with open(path, "rb") as f:
                data = f.read()
        except OSError as e:
            self._json(502, {"error": f"the engine's answer could not be read: {e}"})
            return
        finally:
            try:
                os.remove(path)
            except OSError:
                pass
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def sample_question(op, asked):
    """The fields of a question about a held sample, checked: a series is a whole
    number, a time or a realisation one too, the percentiles numbers, and a mask
    0 or 1 for each realisation (or null, for all of them)."""
    def whole(v):
        return isinstance(v, int) and not isinstance(v, bool) and v >= 0

    fields = {k: asked.get(k) for k in SAMPLE_QUESTIONS[op]}
    if "series" in fields and not (isinstance(fields["series"], list) and all(whole(k) for k in fields["series"])):
        raise ValueError("ask for the series by their numbers, a list of whole numbers from 0")
    for k in ("at", "index"):
        if k in fields and not whole(fields[k]):
            raise ValueError(f"'{k}' is a whole number from 0")
    if op == "bands":
        p = fields["percentiles"]
        if not (isinstance(p, list) and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in p)):
            raise ValueError("the percentiles are a list of numbers")
        mask = fields["mask"]
        if mask is not None and not (isinstance(mask, list) and all(v in (0, 1) for v in mask)):
            raise ValueError("the mask is 0 or 1 for each realisation, or null")
    return fields


def reading_question(op, asked):
    """The fields of a reading asked of a held run, checked: a nuclide or a family is text,
    or null for the engine's choice -- the family with the most at the start, or what is of
    no nuclide; a chain is text, or null for none named; a scene's shapes a list, each with
    what it shows: blocks by name, each perhaps at some of its indices. What the page and the
    engines read as nothing shown --
    a shape, a list of what it shows, a block or an index that is null -- is let through as
    they read it; what none of them could read is refused."""
    if not isinstance(asked, dict):
        raise ValueError("ask with a dictionary of what is asked")
    key = "family" if op in ("holdings", "account") else "nuclide"
    which = asked.get(key)
    if which is not None and not isinstance(which, str):
        raise ValueError(f"'{key}' is text, or null")
    if op in ("holdings", "account"):
        return {"family": which}
    if op == "profile":
        chain = asked.get("chain")
        if chain is not None and not isinstance(chain, str):
            raise ValueError("'chain' is text, or null")
        return {"chain": chain, "nuclide": which}
    shapes = asked.get("shapes")
    if shapes is None:
        shapes = []
    if not isinstance(shapes, list):
        raise ValueError("the shapes are a list")
    for sh in shapes:
        if sh is None:
            continue
        if not isinstance(sh, dict):
            raise ValueError("a shape is a dictionary: its id and what it shows")
        series = sh.get("series")
        if series is not None and not isinstance(series, list):
            raise ValueError("what a shape shows is a list of blocks")
        for ref in series or []:
            if ref is None:
                continue
            if not isinstance(ref, dict):
                raise ValueError("what a shape shows is a list, each a dictionary with its block")
            if not isinstance(ref.get("index") or {}, dict):
                raise ValueError("a shape's index is a dictionary of lists and their indices")
    return {"shapes": shapes, "nuclide": which}


def save_request(body):
    """A save asked of a run an engine holds, as the page sends it: the header's length (four
    bytes, little-endian), the header as JSON -- `{file, meta, sample?, entries: [{name, size,
    after, fromSample?}]}` -- and each entry's bytes after it, in the header's order.
    `(file, meta, before, after, sample)`, `before` and `after` lists of `(name, data)`, the data
    views of the body, not copies -- a sample saved with the run is up to a gigabyte: the page's
    own entries, to go before the run's (the model and the data file it carries) or after them (a
    sample's). Where an engine holds the sample too, its series are not in the body: the entry
    says how many bytes they are (`fromSample`), its data is None, and `sample` is `{run, name,
    size}` -- the id the sample is held under, and what is taken from its archive; None otherwise."""
    if len(body) < 4:
        raise ValueError("ask with the save's header and its entries")
    n = struct.unpack("<I", body[:4])[0]
    try:
        header = json.loads(body[4:4 + n].decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as e:
        raise ValueError(f"the save's header is not JSON: {e}") from None
    if not isinstance(header, dict):
        raise ValueError("the save's header is a dictionary")
    meta = header.get("meta")
    if not isinstance(meta, dict) or not all(k in meta for k in PAGE_META):
        raise ValueError("the save says what the page writes of the run: " + ", ".join(PAGE_META))
    entries = header.get("entries")
    if not isinstance(entries, list):
        raise ValueError("the save's entries are a list")
    held = header.get("sample")
    if held is not None and (not isinstance(held, str) or not re.fullmatch(r"[0-9a-f]+", held)):
        raise ValueError("the sample a save takes its series from is named by the id it is held under")
    def count(v):
        return isinstance(v, int) and not isinstance(v, bool) and v >= 0

    at = 4 + n
    view = memoryview(body)
    before, after, sample = [], [], None
    for e in entries:
        name, size = (e.get("name"), e.get("size")) if isinstance(e, dict) else (None, None)
        if not isinstance(name, str) or not name or name.startswith("/") or ".." in name.split("/"):
            raise ValueError("an entry of the save is named by a path inside the file")
        if name == RUN_META or (name.startswith("results/") and not name.startswith("results/sample/")):
            raise ValueError(f"'{name}' is the run's own, which comes from the engine")
        if "fromSample" in e:
            # The sample's series, from the archive of the sample the engine holds: none of it here.
            if held is None or sample is not None or name not in SAMPLE_SERIES:
                raise ValueError(f"'{name}' cannot come from a sample: a save takes a sample's series, once, "
                                 "from the sample it names")
            if e.get("after") is not True or size != 0 or not count(e.get("fromSample")):
                raise ValueError(f"'{name}' is to come from the sample, after the run's, with none of its bytes here")
            sample = {"run": held, "name": name, "size": e["fromSample"]}
            after.append((name, None))
            continue
        if not count(size) or at + size > len(body):
            raise ValueError(f"'{name}' is not as long as the save says")
        (after if e.get("after") is True else before).append((name, view[at:at + size]))
        at += size
    if at != len(body):
        raise ValueError("the save holds more than its entries")
    if held is not None and sample is None:
        raise ValueError("the save names a sample and takes nothing from it")
    file = header.get("file")
    return (file if isinstance(file, str) else None), meta, before, after, sample


def _finite(v):
    """What JSON can hold of a value: a number that is not finite as null, as `JSON.stringify` writes it."""
    if isinstance(v, float) and not (v == v and abs(v) != float("inf")):
        return None
    if isinstance(v, dict):
        return {k: _finite(x) for k, x in v.items()}
    if isinstance(v, list):
        return [_finite(x) for x in v]
    return v


class _ZipOut:
    """A ZIP archive written entry by entry, as the page's own writer writes one: each entry's
    sizes known before it is written (no data descriptors), and no ZIP64 -- refused past 4 GB,
    as the page refuses."""

    def __init__(self, f, when):
        self.f, self.at, self.central = f, 0, []
        t = time.localtime(when)
        self.time = (t.tm_hour << 11) | (t.tm_min << 5) | (t.tm_sec // 2)
        self.date = (max(0, t.tm_year - 1980) << 9) | (t.tm_mon << 5) | t.tm_mday
        self.inflated = 0     # what the deflated entries come to, inflated

    def add(self, name, method, crc, csize, usize, chunks):
        if max(csize, usize, self.at) > 0xFFFFFFFF:
            raise ValueError(f"'{name}' would take the file past 4 GB, which a ZIP without its 64-bit "
                             "extension cannot hold")
        nb = name.encode("utf-8")
        flags = 0x0800 if any(c > 0x7F for c in nb) else 0
        offset = self.at
        local = struct.pack("<IHHHHHIIIHH", 0x04034B50, 20, flags, method, self.time, self.date, crc, csize, usize,
                            len(nb), 0) + nb
        self.f.write(local)
        self.at += len(local)
        for c in chunks:
            self.f.write(c)
            self.at += len(c)
        if method == 8:
            self.inflated += usize
        self.central.append((nb, flags, method, crc, csize, usize, offset))

    def put(self, name, data, allowance):
        """Bytes of the page's: deflated where that makes them smaller and keeps the file's deflated
        data within what the page's reader inflates (`allowance`); stored otherwise."""
        crc = zlib.crc32(data) & 0xFFFFFFFF
        if self.inflated + len(data) <= allowance:
            co = zlib.compressobj(6, zlib.DEFLATED, -15)
            packed = co.compress(data) + co.flush()
            if len(packed) < len(data):
                self.add(name, 8, crc, len(packed), len(data), [packed])
                return
        self.add(name, 0, crc, len(data), len(data), [data])

    def close(self):
        start = self.at
        for nb, flags, method, crc, csize, usize, offset in self.central:
            rec = struct.pack("<IHHHHHHIIIHHHHHII", 0x02014B50, 20, 20, flags, method, self.time, self.date, crc, csize,
                              usize, len(nb), 0, 0, 0, 0, 0, offset) + nb
            self.f.write(rec)
            self.at += len(rec)
        if len(self.central) > 0xFFFF or start > 0xFFFFFFFF or self.at > 0xFFFFFFFF:
            raise ValueError("the file would be past what a ZIP without its 64-bit extension can hold")
        self.f.write(struct.pack("<IHHHHIIH", 0x06054B50, 0, 0, len(self.central), len(self.central), self.at - start,
                                 start, 0))
        self.at += 22


def _stored_bytes(path, info):
    """An entry of an archive as it lies in it -- compressed or not -- a megabyte at a time."""
    with open(path, "rb") as f:
        f.seek(info.header_offset)
        local = f.read(30)
        if len(local) < 30 or local[:4] != b"PK\x03\x04":
            raise ValueError(f"the engine's archive has no entry where it says '{info.filename}' is")
        n, m = struct.unpack("<HH", local[26:30])
        f.seek(info.header_offset + 30 + n + m)
        left = info.compress_size
        while left > 0:
            chunk = f.read(min(left, 1 << 20))
            if not chunk:
                raise ValueError(f"the engine's archive ends inside '{info.filename}'")
            left -= len(chunk)
            yield chunk


def _inflated_bytes(path, info):
    """A deflated entry of an archive, inflated a few megabytes at a time, and refused where it does
    not inflate to the size and check sum its archive says."""
    d = zlib.decompressobj(-15)
    crc, n = 0, 0
    try:
        for chunk in _stored_bytes(path, info):
            while chunk:
                piece = d.decompress(chunk, 1 << 22)
                chunk = d.unconsumed_tail
                crc, n = zlib.crc32(piece, crc), n + len(piece)
                yield piece
        piece = d.flush()
    except zlib.error as e:
        raise ValueError(f"'{info.filename}' in the engine's archive is damaged: {e}") from None
    crc, n = zlib.crc32(piece, crc), n + len(piece)
    if piece:
        yield piece
    if not d.eof or n != info.file_size or (crc & 0xFFFFFFFF) != info.CRC:
        raise ValueError(f"'{info.filename}' in the engine's archive does not inflate to what the archive says")


def assemble_save(engine_zip, out, meta, before, after, when=None, allowance=INFLATE_ALLOWANCE, sample=None):
    """The file Save -> Model with results writes of a run an engine holds, put together from the
    page's entries and the engine's archive of the run: the page's first -- the model, and the
    data file it carries -- then the run's meta, the engine's with the page's account of the save
    in place of the engine's own (`PAGE_META`), in the page's order of fields; then the run's
    arrays as the engine wrote them, their bytes copied as they lie in its archive, compressed or
    not; then the page's others, a sample's. Where the engine holds the sample too, its series --
    the entry of `after` with no data -- comes from the engine's archive of it (`sample`, the
    archive's path and the size the page has for the series), copied as it lies there; or, where
    the engine deflated it and the file's deflated data would then pass what the page's reader
    inflates, stored, as the page's own writer stores it. What the page writes of the same run,
    entry for entry. The file's size, and what its entries come to uncompressed."""
    import zipfile
    with zipfile.ZipFile(engine_zip) as src:
        infos = src.infolist()
        engine_meta = json.loads(src.read(RUN_META).decode("utf-8"))
    def copied(i):
        if i.compress_type not in (0, 8) or i.flag_bits & 0x1:
            raise ValueError(f"'{i.filename}' is in the engine's archive in a way this server does not copy")
        return i

    run = [copied(i) for i in infos if i.filename.startswith("results/") and i.filename != RUN_META]
    taken = {}
    if sample is not None:
        with zipfile.ZipFile(sample[0]) as src:
            held = {i.filename: i for i in src.infolist()}
        for name, data in after:
            if data is not None:
                continue
            if name not in held:
                raise ValueError(f"the engine's archive of the probabilistic run has no '{name}'")
            if held[name].file_size != sample[1]:
                raise ValueError(f"the probabilistic run the engine holds is not the one the page has: its series "
                                 f"are {held[name].file_size} bytes, the page's {sample[1]}")
            taken[name] = copied(held[name])
    merged = {k: (meta.get(k) if k in PAGE_META else engine_meta.get(k)) for k in META_KEYS}
    # The marks of what was held at zero are an entry of their own, not a statistic (`datasetEntries`).
    if isinstance(merged["stats"], dict):
        merged["stats"] = {k: v for k, v in merged["stats"].items() if k != "held"}
    meta_bytes = json.dumps(_finite(merged), indent=2, ensure_ascii=False, allow_nan=False).encode("utf-8")
    raw = 0
    with open(out, "wb") as f:
        z = _ZipOut(f, time.time() if when is None else when)
        # What the file is made of, as the page says it: the run's numbers and a sample's, not the model.
        for name, data in before:
            z.put(name, data, allowance)
        z.put(RUN_META, meta_bytes, allowance)
        raw += len(meta_bytes)
        for i in run:
            z.add(i.filename, i.compress_type, i.CRC, i.compress_size, i.file_size, _stored_bytes(engine_zip, i))
            raw += i.file_size
        for name, data in after:
            if data is None:
                i = taken[name]
                if i.compress_type == 8 and z.inflated + i.file_size > allowance:
                    z.add(name, 0, i.CRC, i.file_size, i.file_size, _inflated_bytes(sample[0], i))
                else:
                    z.add(name, i.compress_type, i.CRC, i.compress_size, i.file_size, _stored_bytes(sample[0], i))
                raw += i.file_size
                continue
            z.put(name, data, allowance)
            raw += len(data)
        z.close()
        return z.at, raw


class Server(socketserver.ThreadingTCPServer):
    # Restarting the server should not fail because the port is in TIME_WAIT.
    allow_reuse_address = True
    daemon_threads = True
    # The connections waiting to be accepted. The stdlib's 5 is overrun by a
    # browser opening a page's modules in parallel, and on macOS a connection
    # past the backlog is dropped without a word and times out.
    request_queue_size = 128

    def handle_error(self, request, client_address):
        """A page that goes while it is sending or being answered is nothing to tell of; the rest is."""
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)


def python_engine(python, why):
    """The Python engine: this folder's package, run by `python`; `why` it cannot be, where it cannot."""
    env = {**os.environ, "PYTHONPATH": os.pathsep.join(
        p for p in (os.path.join(ROOT, "python"), os.environ.get("PYTHONPATH")) if p)}
    return Engine("python", [python, "-u", "-m", "kompartment.service"], env, why)


def julia_engine(julia, why):
    """The Julia engine: this folder's package, run by `julia` with every core and one more for
    listening; `why` it cannot be, where it cannot."""
    project = os.path.join(ROOT, "julia")
    return Engine("julia", [julia, f"--project={project}", "--threads=auto,1", "-e",
                            "using Kompartment; Kompartment.serve_stdio()"], dict(os.environ), why)


def cpp_engine(program, why):
    """The C++ engine: one program, built from this folder's `cpp/`; `why` it cannot be, where it cannot."""
    return Engine("cpp", [program, "--serve"], dict(os.environ), why)


def start_engines(opts):
    """The engines, after checking what each needs and -- at a terminal, or with
    `--setup` -- setting up what is missing (enginesetup.py); and the lines worth
    saying about them. The engine the page starts on is started now, so its
    first run does not wait for it to load."""
    project = os.path.join(ROOT, "julia")
    packaged = os.path.exists(os.path.join(project, "Project.toml"))
    python, py_why, julia, jl_why, notes = enginesetup.prepare(
        opts["python"], opts["python_asked"], opts["julia"], opts["use_python"], opts["use_julia"] and packaged,
        project, setup=opts["setup"])
    if opts["use_julia"] and not packaged:
        jl_why = f"needs its package in {project}"
    cpp, cpp_why = enginesetup.prepare_cpp(os.path.join(ROOT, "cpp"), opts["cpp"], opts["use_cpp"], setup=opts["setup"])
    engines = {"python": python_engine(python, py_why), "julia": julia_engine(julia, jl_why),
               "cpp": cpp_engine(cpp, cpp_why)}
    found = Engines(engines, opts["engine"], tempfile.mkdtemp(prefix="kompartment-engines-"), opts["explicit"])
    first = engines.get(opts["engine"])
    if first is not None:
        with first.lock:
            first.start()
    return found, notes


def arguments(argv):
    opts = {"port": 8080, "engine": "browser", "explicit": False, "python": sys.executable, "python_asked": False,
            "julia": "julia", "use_python": True, "use_julia": True, "setup": False, "cpp": None, "use_cpp": True}
    it = iter(argv)
    for a in it:
        if a == "--engine":
            opts["engine"] = next(it, "browser")
            opts["explicit"] = True
        elif a == "--python":
            opts["python"] = next(it, sys.executable)
            opts["python_asked"] = True
        elif a == "--setup":
            opts["setup"] = True
        elif a == "--julia":
            opts["julia"] = next(it, "julia")
        elif a == "--cpp":
            opts["cpp"] = next(it, None)
        elif a == "--no-cpp":
            opts["use_cpp"] = False
        elif a == "--no-python":
            opts["use_python"] = False
        elif a == "--no-julia":
            opts["use_julia"] = False
        elif a.isdigit():
            opts["port"] = int(a)
        else:
            raise SystemExit(f"serve.py: what is '{a}'? See the notes at the top of serve.py.")
    if opts["engine"] not in ("browser", "python", "julia", "cpp"):
        raise SystemExit("serve.py: --engine is browser, python, julia or cpp")
    return opts


def main():
    global ENGINES, TOKEN, PORT
    # A line at a time, also into a file or a pipe: what the server says about
    # the engines is read while it runs, not when it stops.
    sys.stdout.reconfigure(line_buffering=True)
    opts = arguments(sys.argv[1:])
    port = PORT = opts["port"]
    os.chdir(ROOT)
    TOKEN = secrets.token_urlsafe(24)

    # Loopback only. `("", port)` binds every interface, and this server hands
    # out the whole project directory with listings on -- so on any shared
    # network (an office, a hotel, a conference) it published these files to
    # every host on the subnet. There is no reason a development server for a
    # single-user editor should be reachable from another machine. Bound before
    # the engines are looked at, so a port in use is said before any setup.
    try:
        httpd = Server(("127.0.0.1", port), NoCacheHandler)
    except OSError as e:
        print(f"Could not listen on port {port}: {e}")
        print(f"Another server may already be running. Try: python3 serve.py {port + 1}")
        sys.exit(1)
    with httpd:
        try:
            ENGINES, notes = start_engines(opts)
            print(f"Kompartment on http://localhost:{port}/")
            print(f"  serving {ROOT} (to this machine only)")
            print("  caching disabled, so a plain refresh picks up edits")
            for name, e in ENGINES.engines.items():
                said = "available" if e.why is None else f"not available: {e.why}"
                print(f"  {name} engine {said}{' (the page starts on it)' if name == opts['engine'] else ''}")
            for note in notes:
                print(f"  {note}")
            print("  Ctrl+C to stop")
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nstopped")
        finally:
            if ENGINES is not None:
                ENGINES.close()


if __name__ == "__main__":
    main()
