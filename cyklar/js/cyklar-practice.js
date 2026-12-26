/* ==========================================================================
   UTE OCH CYKLAR - PRACTICE (cyklar-practice.js)

   Two rounds with three made-up players, for one who wants to see how the
   game goes before the others come. The page runs them as it runs a game on
   a phone (cyklar.js), by the same rules; but there is no room, nothing is
   sent anywhere and nothing is kept. In the first round the player knows
   the word and one of the three is out cycling; in the second it is the
   player who is.

   Here is what the made-up players do. Each of them is at the far end of a
   link within the page, where a phone would be: it gets the views that a
   phone gets, and sends what a phone sends. The rules are not told that this
   is practice: the match is given a seed for which they deal the two rounds
   as they are wanted.

     CY_PRACTICE.SETTINGS         the match's settings
     CY_PRACTICE.WHO              the made-up players
     CY_PRACTICE.seed(G, from)    a seed for the match, looked for from `from`
     CY_PRACTICE.pick(lang)       -> pick(), the rounds' words
     new CY_PRACTICE.Bot(k, link, {lang, pace})
                                  the made-up player k, at its end of a link;
                                  pace() gives how long its pauses are, 1 as
                                  they are meant
   ========================================================================== */

const CY_PRACTICE = (() => {
  'use strict';

  const SETTINGS = { rounds: 2, turns: 1, ink: 'some', timer: 0, think: 0 };

  /* ── Lines as if by hand ─────────────────────────────────────────────── */

  // Points along lines from corner to corner, close together, swaying a
  // little: [x, y, x, y, ...] on a board of 1000 x 1000.
  function path(...corners) {
    const out = [corners[0], corners[1]];
    for (let i = 2; i < corners.length; i += 2) {
      const [x0, y0, x1, y1] = corners.slice(i - 2, i + 2);
      const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 16));
      for (let k = 1; k <= n; k++) {
        const off = k < n ? 2.5 * Math.sin(k * 1.3 + i) : 0;
        out.push(Math.round(x0 + ((x1 - x0) * k) / n + off), Math.round(y0 + ((y1 - y0) * k) / n - off));
      }
    }
    return out;
  }

  // A round, or a part of one: from the angle a to b, in turns.
  function round(cx, cy, rx, ry, a, b) {
    const out = [];
    const n = Math.max(8, Math.round((Math.abs(b - a) * 6.3 * (rx + ry)) / 2 / 16));
    for (let k = 0; k <= n; k++) {
      const at = (a + ((b - a) * k) / n) * 2 * Math.PI;
      const sway = 1 + 0.012 * Math.sin(k * 0.9);
      out.push(Math.round(cx + rx * sway * Math.cos(at)), Math.round(cy + ry * sway * Math.sin(at)));
    }
    return out;
  }

  // Waves from x0 to x1, at the height y.
  function waves(x0, x1, y, high, long) {
    const out = [];
    for (let x = x0; x <= x1; x += 12) out.push(x, Math.round(y + high * Math.sin(((x - x0) / long) * 2 * Math.PI)));
    return out;
  }

  /* ── The made-up players ─────────────────────────────────────────────── */

  const eyes = [round(370, 430, 14, 14, 0, 1), round(630, 430, 14, 14, 0, 1)];
  const WHO = [
    { name: 'Kim', color: '#0b7fd4', face: [...eyes, round(500, 560, 190, 150, 0.08, 0.42), path(300, 250, 380, 130, 440, 240, 510, 110, 570, 240, 640, 130, 700, 260)] },
    { name: 'Robin', color: '#2f9e44', face: [round(360, 440, 105, 100, 0, 1), round(640, 440, 105, 100, 0, 1), path(465, 430, 535, 430), path(390, 720, 610, 700)] },
    { name: 'Alex', color: '#f08c00', face: [...eyes, round(500, 600, 150, 110, 0.05, 0.45), round(500, 300, 290, 170, 0.5, 1), path(210, 300, 790, 300, 910, 340)] },
  ];

  function idOf(k) {
    return 'practice-' + (k + 1);
  }

  function isMade(id) {
    return /^practice-\d$/.test(id);
  }

  /* ── The rounds ──────────────────────────────────────────────────────── */

  // cyclist: a made-up player, or 'you'. dealt(order): whether the turns come
  // in an order that the lines go with: a cyclist sees something before they
  // draw. lines: what each draws, within a turn's ink. votes: for whom, in the
  // first ballot and in a second. say: the guess of a made-up cyclist, or
  // whether each of the others lets a guess count.
  const ROUNDS = [
    {
      cat: { sv: 'Djur', en: 'Animals' },
      word: { sv: ['katt', 'kisse', 'katten'], en: ['cat', 'kitty'] },
      cyclist: 2,
      dealt: (order) => order[0] === 0 && order.indexOf(2) < order.indexOf(1),
      lines: [
        [round(500, 520, 145, 125, 0.75, 1.75)],                                  // a head
        [path(385, 440, 372, 312, 462, 400), path(538, 400, 628, 312, 615, 440),  // its ears and whiskers
          path(400, 560, 330, 545), path(400, 590, 332, 602), path(600, 560, 670, 545), path(600, 590, 668, 602)],
        [path(410, 625, 400, 770), path(470, 645, 466, 785), path(535, 645, 540, 785), path(592, 625, 604, 770)],   // legs, for what may be a body
      ],
      votes: [[2, 2, 0], [2, 2, 0]],
      guess: { sv: 'kattunge', en: 'kitten' },
      counts: [() => true, () => false],
    },
    {
      cat: { sv: 'Fordon', en: 'Vehicles' },
      word: { sv: ['segelbåt', 'segelbåten', 'segeljolle'], en: ['sailing boat', 'sailboat', 'yacht'] },
      cyclist: 'you',
      dealt: (order) => order.indexOf('you') >= 2,
      lines: [
        [waves(190, 790, 770, 24, 150)],                                          // the water
        [path(500, 640, 500, 235), path(500, 235, 585, 268, 500, 300)],           // a mast with a flag
        [path(335, 645, 675, 645, 612, 735, 398, 735, 335, 645)],                 // the hull
      ],
      votes: [['you', 2, 1], ['you', 'you', 1]],
      counts: [0, 1, 2].map(() => (guess) => /b[åa]t|boat|se[gj]el|sail|skepp|ship|jolle|dinghy|yacht|skuta|eka/i.test(guess)),
    },
  ];

  function pick(lang) {
    let n = 0;
    return () => {
      const r = ROUNDS[n++];
      if (!r) return null;
      const words = r.word[lang] || r.word.en;
      return { cat: r.cat[lang] || r.cat.en, word: words[0], alts: words.slice(1) };
    };
  }

  // The rounds are tried by the rules themselves, one seed after another
  // (one in some 250 will do), with the player in first and then the three.
  function seed(G, from) {
    const ids = ['you', ...WHO.map((w, k) => idOf(k))];
    const short = (id) => (id === 'you' ? 'you' : ids.indexOf(id) - 1);
    const fits = (m, r) => !!m.cur && m.round === r + 1 && short(m.cur.cyclist) === ROUNDS[r].cyclist && ROUNDS[r].dealt(m.cur.order.map(short));
    for (let n = 0; n < 50000; n++) {
      const s = ((from + n) >>> 0) || 1;
      const m = G.createMatch({ seed: s, settings: SETTINGS });
      for (const id of ids) G.join(m, { id, name: id });
      const words = pick('en');
      G.start(m, words);
      if (!fits(m, 0)) continue;
      m.phase = 'result';
      G.next(m, words);
      if (fits(m, 1)) return s;
    }
    return from;
  }

  /* ── What a made-up player does ──────────────────────────────────────── */

  class Bot {
    constructor(k, link, opts) {
      this.k = k;
      this.link = link;
      this.lang = opts.lang;
      this.pace = opts.pace || (() => 1);
      this.step = '';
      this.timer = null;
      link.onmessage = (msg) => { if (msg.t === 'v') this.see(msg.v); };
      link.onclose = () => clearTimeout(this.timer);
      link.send({ t: 'hi', pid: idOf(k), name: WHO[k].name, color: WHO[k].color, avatar: WHO[k].face, ready: true });
    }

    say(msg) {
      this.link.send(msg);
    }

    after(ms, fn) {
      clearTimeout(this.timer);
      this.timer = setTimeout(fn, ms * this.pace());
    }

    // The game's view of the moment: at each new step of the round, what this
    // player does in it, after a while. What it meant to do in the step
    // before is let go of.
    see(v) {
      const step = [v.deal, v.phase, v.turn, v.ballot].join(':');
      if (step === this.step) return;
      this.step = step;
      clearTimeout(this.timer);
      const { k } = this;
      const r = ROUNDS[v.round - 1];
      if (!r) return;
      if (v.phase === 'reveal') this.after(1200 + 900 * k, () => this.say({ t: 'seen' }));
      else if (v.phase === 'draw' && v.who === idOf(k)) this.after(900, () => this.draw(r.lines[k]));
      else if (v.phase === 'vote') this.after(2600 + 1500 * k, () => this.vote(v, r.votes[v.ballot - 1][k]));
      else if (v.phase === 'guess' && v.role === 'cyclist') this.after(3600, () => this.say({ t: 'guess', text: r.guess[this.lang] || r.guess.en }));
      else if (v.phase === 'judge' && v.role === 'artist') this.after(1600 + 1100 * k, () => this.say({ t: 'judge', yes: r.counts[k](v.guess) }));
      else if (v.phase === 'result' && k === 1) this.after(1300, () => this.say({ t: 'react', k: v.caught ? 1 : 0 }));
    }

    // As a finger does it: a line, a few points at a time, then the next;
    // and done.
    draw(lines) {
      const todo = [];
      for (const pts of lines) {
        todo.push({ t: 'sb', x: pts[0], y: pts[1] });
        for (let i = 2; i < pts.length; i += 4) todo.push({ t: 'sm', p: pts.slice(i, i + 4) });
        todo.push({ t: 'se' });
      }
      const next = () => {
        const msg = todo.shift();
        this.say(msg || { t: 'done' });
        if (msg) this.after(!todo.length ? 600 : msg.t === 'se' ? 240 : 45, next);
      };
      next();
    }

    vote(v, whom) {
      const id = whom === 'you' ? (v.players.find((p) => !isMade(p.id)) || {}).id : idOf(whom);
      const can = v.canVote || [];
      this.say({ t: 'vote', id: can.includes(id) ? id : can[0] });
    }
  }

  return { SETTINGS, WHO, ROUNDS, idOf, isMade, pick, seed, Bot };
})();

if (typeof module !== 'undefined') module.exports = CY_PRACTICE;
