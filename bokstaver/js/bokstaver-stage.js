/* ==========================================================================
   BOKSTÄVER: THE STAGE

   Everything that is written, is written here: a sheet of paper that fills
   the window to its lower edge, and above it a narrow strip with what to do
   and the buttons for it. Nothing to press lies under the hand that writes.

   An exercise is a function that waits for what the writer does:

     const s = Stage.begin({ title, steps, me, note })
     s.say('Följ spåret', 'Börja vid den gröna pricken.')
     const pad = s.paper({ layout, paint, down, move, up })
     await s.until(new Promise(…))
     s.note(me => S.mark(me, …))
     s.end()

   What has been done is put down through note(), and is kept at once: me is
   for reading.

   Leaving the stage in the middle makes every until() throw Stage.QUIT, so
   an exercise need not look out for it: what it had begun simply stops.
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, button, swapped, anew } = root.BK_DOM, { Pad } = root.BK_PAD, GL = root.BK_GLYPHS, S = root.BK_STORE, D = root.BK_DRAW;
  const QUIT = { quit: true };
  let stage = null;

  class Stage {
    constructor(opt) {
      this.opt = opt; this.me = opt.me; this.note = opt.note; this.steps = opt.steps || 0; this.at = 0; this.pad = null; this.timers = new Set(); this.over = false;
      this.style = S.styleOf(this.me); this.left = this.me.left; this.hard = S.hardOf(this.me);
      this.left$ = new Promise((ok, no) => { this.drop = no; });
      this.left$.catch(() => {});
      $('stage').hidden = false; $('stage').dataset.hand = this.left ? 'left' : 'right';
      document.documentElement.classList.add('bk-deep');
      $('title').textContent = opt.title || '';
      this.tall = {}; this.turned = () => { this.tall = {}; this.hold(); };
      window.addEventListener('resize', this.turned);
      this.words([]); this.tools([]); this.buttons([]); this.say('', ''); this.step(0);
      $('strip').hidden = true; $('stage-help').hidden = opt.help === false;
      swapped();
      // For the keyboard and a screen reader: what was pressed is gone, and this is where it goes on.
      $('stage').focus({ preventScroll: true });
    }

    glyph(ch) { return GL.glyph(ch, this.style); }

    // ── What is said ──────────────────────────────────────────────────────

    /** A head and a line under it. `kind` is 'good', 'other' or nothing. */
    say(head, text = '', kind = '') {
      const box = $('say');
      box.dataset.kind = kind;
      $('say-head').textContent = head; $('say-text').textContent = text;
      this.hold();
    }
    /*
      The paper must not move under the pen because a text is a line longer
      than the one before: what stands above it keeps the most room it has
      needed, until the window is another.
    */
    hold() {
      for (const id of ['say', 'acts']) {
        const e = $(id);
        e.style.minHeight = '';
        this.tall[id] = Math.max(this.tall[id] || 0, Math.ceil(e.getBoundingClientRect().height));
        e.style.minHeight = this.tall[id] + 'px';
      }
    }
    /** The words that go with the movements: [{ say }], the first of a new stroke marked. */
    words(list) {
      this.said = list;
      $('rhythm').replaceChildren(...list.map(p => h('li', { class: p.lift ? 'is-lift' : null, text: p.say })));
      $('rhythm').hidden = !list.length;
      this.hold();
    }
    word(i) { [...$('rhythm').children].forEach((li, k) => { li.classList.toggle('is-now', k === i); li.classList.toggle('is-past', k < i); }); }

    // ── Buttons ───────────────────────────────────────────────────────────

    buttons(list) {
      const acts = $('acts'), was = acts.textContent;
      anew(acts, () => acts.replaceChildren(...list.filter(Boolean).map(button)), () => acts.querySelector('.bk-btn-go:not(:disabled)') || $('stage'));
      this.hold();
      if (was && was !== acts.textContent) swapped();
    }
    tools(list) { anew($('tools'), () => $('tools').replaceChildren(...list.filter(Boolean).map(button)), () => $('stage')); }
    /** Buttons to choose between, one of which is pressed: resolves to its value. */
    choose(list) {
      return this.until(new Promise(ok => this.buttons(list.map(b => ({ ...b, act: () => ok(b.value) })))));
    }

    // ── How far it has come ───────────────────────────────────────────────

    step(i, part = 0) {
      this.at = i;
      const box = $('steps'), n = this.steps;
      box.hidden = !n;
      if (!n) return;
      if (box.children.length !== n) box.replaceChildren(...Array.from({ length: n }, () => h('i', {}, h('b'))));
      [...box.children].forEach((e, k) => { e.firstChild.style.width = (k < i ? 100 : k === i ? Math.round(part * 100) : 0) + '%'; });
      box.setAttribute('aria-valuenow', String(Math.round((i + part) / n * 100)));
    }

    // ── Paper ─────────────────────────────────────────────────────────────

    /** A new sheet, instead of the one that was there. */
    paper(opt) {
      if (this.pad) this.pad.end();
      this.pad = new Pad($('pad'), {
        ignored: () => this.finger(),
        ...opt,
      });
      this.pad.setInk(this.me.ink);
      $('strip').hidden = true;
      swapped();
      return this.pad;
    }
    /** A finger where a pen is used: said once, for whoever has laid the pen aside. */
    finger() {
      if (this.told || performance.now() - root.BK_PAD.hand.last < 8000 || (this.touches = (this.touches || 0) + 1) < 3) return;
      this.told = true;
      root.BK_DOM.toast('Här skriver bara pennan, så att handen kan vila på papperet.', { label: 'Skriv med fingret', act: () => root.BK_PAD.useFinger(true) });
    }
    /** What lies at the lower edge of the paper: results, not buttons. */
    strip(...kids) { $('strip').replaceChildren(...kids); $('strip').hidden = !kids.length; }

    // ── Waiting ───────────────────────────────────────────────────────────

    until(p) { return Promise.race([p, this.left$]); }
    after(ms, fn) { const t = setTimeout(() => { this.timers.delete(t); if (!this.over) fn(); }, ms); this.timers.add(t); return t; }
    cancel(t) { clearTimeout(t); this.timers.delete(t); }
    pause(ms) { return this.until(new Promise(ok => this.after(ms, ok))); }

    // ── The end ───────────────────────────────────────────────────────────

    /** Takes the stage away. An exercise that is still waiting is broken off. */
    end() {
      if (this.over) return;
      this.over = true;
      for (const t of this.timers) clearTimeout(t);
      if (this.pad) this.pad.end();
      this.pad = null;
      window.removeEventListener('resize', this.turned);
      this.drop(QUIT);
      if (stage === this) {
        stage = null;
        $('stage').hidden = true;
        document.documentElement.classList.remove('bk-deep');
      }
    }

    static begin(opt) { if (stage) stage.end(); stage = new Stage(opt); return stage; }
    static get now() { return stage; }
  }
  Stage.QUIT = QUIT;

  // The colours are read anew when the theme is changed, on the screen too.
  new MutationObserver(() => { D.newColours(); if (stage && stage.pad) { stage.pad.setInk(stage.me.ink); stage.pad.paint(); } document.dispatchEvent(new Event('bk:theme')); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  root.BK_STAGE = Stage;
})(window);
