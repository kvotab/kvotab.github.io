/* ==========================================================================
   BOKSTÄVER: WHAT IS SAID ABOUT A LETTER

   bokstaver-judge.js finds what was done; this puts it into Swedish, for
   somebody of nine or thirteen: one thing at a time, what to do rather than
   what was wrong, and never a word about the person.

   The sentences are put together from the letter itself: the name of the part
   ("stapeln", "den övre bågen"), where it begins and which way it goes, so a
   letter that is redrawn in bokstaver-glyphs.js is explained the new way
   without anything being changed here.

   Pure: no page, no browser. Node runs it in tests/test-say.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const GL = node ? require('./bokstaver-glyphs.js') : root.BK_GLYPHS;
  const J = node ? require('./bokstaver-judge.js') : root.BK_JUDGE;

  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const FIGURE = ['nolla', 'etta', 'tvåa', 'trea', 'fyra', 'femma', 'sexa', 'sjua', 'åtta', 'nia'];

  /** "ett a", "ett stort A", "en fyra". */
  function called(ch) {
    if (/[0-9]/.test(ch)) return 'en ' + FIGURE[+ch];
    return ch === ch.toLowerCase() ? 'ett ' + ch : 'ett stort ' + ch;
  }
  /** "a:et", "stora A", "fyran": the letter as something already spoken of. */
  function theOne(ch) {
    if (/[0-9]/.test(ch)) { const w = FIGURE[+ch]; return w.slice(0, -1) + 'an'; }
    return ch === ch.toLowerCase() ? 'lilla ' + ch : 'stora ' + ch;
  }

  // ── Where, and which way ─────────────────────────────────────────────────

  /** Two parts in one breath: "det första och det andra snedstrecket", "stapeln och magen". */
  function both(a, b) {
    const x = a.split(' '), y = b.split(' ');
    return `${x.length > 1 && y.length > 1 && x[x.length - 1] === y[y.length - 1] ? x.slice(0, -1).join(' ') : a} och ${b}`;
  }
  /** One before the other: "Ta det vänstra benet först och det högra sedan." */
  function after(a, b) {
    const x = a.split(' '), y = b.split(' ');
    return `Ta ${a} först och ${x.length > 1 && y.length > 1 && x[x.length - 1] === y[y.length - 1] ? y.slice(0, -1).join(' ') : b} sedan.`;
  }

  /** Where in a letter a point is: "uppe till höger", "längst ner". */
  function where(q, box) {
    const v = (q.y - box.y0) / Math.max(box.h, 1), h = (q.x - box.x0) / Math.max(box.w, 1);
    const row = box.h < 40 ? 1 : v < 0.36 ? 0 : v > 0.68 ? 2 : 1, col = box.w < 40 ? 1 : h < 0.36 ? 0 : h > 0.64 ? 2 : 1;
    return [['uppe till vänster', 'högst upp', 'uppe till höger'], ['till vänster', 'mitt på', 'till höger'], ['nere till vänster', 'längst ner', 'nere till höger']][row][col];
  }

  /** A direction of eight, from the angle of a movement; y grows downwards. */
  function compass(dx, dy) {
    const a = Math.atan2(-dy, dx) * 180 / Math.PI, k = Math.round(((a + 360) % 360) / 45) % 8;
    return ['right', 'upright', 'up', 'upleft', 'left', 'downleft', 'down', 'downright'][k];
  }
  const WHOLE = {        // of a straight line, all the way
    right: 'från vänster till höger', left: 'från höger till vänster', up: 'nerifrån och upp', down: 'uppifrån och ner',
    upright: 'snett upp åt höger', upleft: 'snett upp åt vänster', downright: 'snett ner åt höger', downleft: 'snett ner åt vänster',
  };
  const FIRST = {        // of a bend, as it sets out
    right: 'åt höger', left: 'åt vänster', up: 'uppåt', down: 'neråt',
    upright: 'upp åt höger', upleft: 'upp åt vänster', downright: 'ner åt höger', downleft: 'ner åt vänster',
  };

  /** How a part goes, from its place in the letter: "Stapeln ska gå uppifrån och ner." */
  function goes(part, laid, box) {
    const M = laid.plain || laid, a = part.from, b = part.to, dx = M.x[b] - M.x[a], dy = M.y[b] - M.y[a];
    if (Math.hypot(dx, dy) > part.length * 0.9) {
      // A stem that leans a little is still a stem.
      const steep = Math.abs(dy) > 3 * Math.abs(dx);
      return `${cap(part.name)} ska gå ${WHOLE[steep ? (dy > 0 ? 'down' : 'up') : compass(dx, dy)]}.`;
    }
    const k = Math.min(b, a + 4);
    return `${cap(part.name)} ska börja ${where({ x: M.x[a], y: M.y[a] }, box)} och gå ${FIRST[compass(M.x[k] - M.x[a], M.y[k] - M.y[a])]}.`;
  }

  // ── The dots and the ring ────────────────────────────────────────────────

  function marks(ch) {
    const low = ch.toLowerCase();
    if (low === 'å') return { all: 'ringen', one: 'ringen' };
    return low === 'i' || low === 'j' ? { all: 'pricken', one: 'pricken' } : { all: 'prickarna', one: 'en prick' };
  }

  // ── The faults ───────────────────────────────────────────────────────────

  const WHY = {
    start: 'Nästan alla bokstäver börjar uppe. När starten alltid är densamma slipper handen tänka efter, och då går det fort.',
    turn: 'När rundlar och staplar alltid går åt samma håll lär sig handen dem utantill. Då blir de lika varandra, även när du skriver fort.',
    order: 'Med samma ordning varje gång hamnar delarna rätt mot varandra, och pennan får kortare väg.',
    lift: 'Varje gång pennan lyfts tappar du fart. Det är där den mesta tiden går.',
    bar: 'Från vänster till höger är pennan redan på väg mot nästa bokstav.',
    bars: 'Stapeln visar var tvärstrecket ska sitta.',
    marks: 'Prickar och ringar är lättast att sätta rätt när resten står där.',
  };

  /*
    One fault in words: what to do, why, and what to show, which is the start,
    a part of the letter, or nothing.
  */
  function fault(q, v) {
    const M = v.laid && (v.laid.M.plain || v.laid.M), ch = v.char, box = M && M.box, m = marks(ch);
    const out = { kind: q.kind, why: WHY[q.kind] || '', show: null, text: '' };
    // Which part of the letter as it is taught, for that is the one that is shown. Another way of writing it that is just as
    // good may be made of other strokes: there the part goes by its name.
    const at = part => {
      if (!v.which) return { stroke: M.strokes[part.stroke].index, part: M.strokes[part.stroke].parts.findIndex(p => p.at === part.at) };
      const all = v.glyph.strokes.flatMap((s, stroke) => s.parts.map((p, k) => ({ stroke, part: k, name: p.name }))), same = all.find(p => p.name === part.name);
      return same ? { stroke: same.stroke, part: same.part } : null;
    };
    switch (q.kind) {
      case 'start': {
        const did = where(q.from, box), should = where({ x: M.x[0], y: M.y[0] }, box);
        out.show = 'start';
        if (did === should) {
          const dx = q.at.x - q.from.x, dy = q.at.y - q.from.y;
          const more = Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 'högre upp' : 'längre ner') : dx > 0 ? 'längre åt höger' : 'längre åt vänster';
          out.text = `Börja lite ${more}, vid den gröna pricken.`;
        } else out.text = `Du började ${did}. Börja ${should}, vid den gröna pricken.`;
        break;
      }
      case 'turn': out.show = at(q.part); out.text = goes(q.part, M, box); break;
      case 'order': case 'bars': out.show = at(q.first); out.text = after(q.first.name, q.then.name); break;
      case 'lift':
        out.show = at(q.next);
        out.text = q.part.at === q.next.at ? `Lyft inte pennan mitt i ${q.part.name}.`
          : q.part.name === q.next.name ? 'Lyft inte pennan. Den ska gå tillbaka samma väg.'
          : `Lyft inte pennan mellan ${both(q.part.name, q.next.name)}. Det är ett enda drag.`;
        break;
      case 'bar': out.show = at(q.part); out.text = `Dra ${q.part.name} från vänster till höger.`; break;
      case 'marks': out.text = `${cap(m.all)} kommer sist.`; break;
      case 'lost':
        out.text = q.mark ? `${cap(q.missing < q.want ? m.one : m.all)} saknas.` : `${cap(q.part.name)} saknas.`;
        if (!q.mark) out.show = at(q.part);
        break;
      case 'extra': out.text = !q.mark ? 'Det blev ett streck för mycket.' : m.all === 'ringen' ? 'Rita ringen i ett enda drag.' : 'Det är en prick för mycket.'; break;
      default: out.text = q.looks ? `Det ser mer ut som ${called(q.looks)}.` : `Det där ser inte riktigt ut som ${called(ch)}.`;
    }
    return out;
  }

  /*
    What is said when a letter has been written: a short head, one sentence of
    what to do, why, and what to show. `v` is what judge() gave.

    What does not look like the letter comes before the way it was written, and
    a start in the wrong place is explained by the part that went backwards, if
    one did: that is the reason, not a second fault.
  */
  function explain(v) {
    if (v.way === 'right') return { head: 'Rätt väg!', text: '', why: '', show: null, kind: 'right' };
    if (v.onlyMarks && v.faults.some(q => q.mark)) {
      const f = fault(v.faults.find(q => q.mark), v);
      return { head: 'Nästan klar', ...f };
    }
    let list = v.faults;
    if (v.way === 'none') {
      const not = list.filter(q => J.NOT_IT.has(q.kind));
      const best = not.find(q => q.looks) || not.find(q => q.kind === 'lost' && !v.faults.some(o => o.kind === 'shape' || (o.kind === 'extra' && !o.mark))) || not.find(q => q.kind === 'extra' && q.mark) || not.find(q => q.kind === 'shape') || not[0];
      const f = best && v.laid ? fault(best, v) : { kind: 'shape', text: `Det där ser inte riktigt ut som ${called(v.char)}.`, why: '', show: null };
      return { head: 'Prova igen', ...f };
    }
    if (v.way === 'other') {
      list = list.filter(q => J.WAY.has(q.kind));
      const turn = list.find(q => q.kind === 'turn'), order = list.find(q => q.kind === 'order'), start = list.find(q => q.kind === 'start');
      // Begun at the wrong end: where to begin says it all, and is easier to do something about than a direction or an order.
      const first = turn && turn.part.stroke === 0 && turn.part.at === 0 && !turn.part.bar;
      const pick = (order && !(order.same && start) && order) || (start && (first || order) ? start : turn) || start;
      const f = fault(pick, v);
      if (pick === start && (first || order)) f.text = f.text.replace(', vid den gröna pricken.', ` och gå ${heading(v.laid.M.strokes[0].parts[0], v)}.`);
      return { head: 'En annan väg', ...f };
    }
    return { head: 'Rätt väg!', ...fault(list[0], v) };
  }
  /** Which way a part sets out, alone: "neråt", "åt vänster". */
  function heading(part, v) {
    const M = v.laid.M.plain || v.laid.M, k = Math.min(part.to, part.from + 5);
    return FIRST[compass(M.x[k] - M.x[part.from], M.y[k] - M.y[part.from])];
  }

  // ── How it looks ─────────────────────────────────────────────────────────

  /** What could be neater, in words, from the first of neat().list. */
  function tip(n, ch) {
    if (!n || !n.list.length) return '';
    const r = GL.reach(ch), roof = r && r.top === 'loft' ? 'den översta linjen' : 'mittlinjen', q = n.list[0];
    switch (q.kind) {
      case 'low': return 'Den hamnade under linjen. Ställ den på linjen.';
      case 'high': return 'Den svävar lite. Ställ den på linjen.';
      case 'tail': return 'Låt svansen gå längre ner under linjen.';
      case 'small': return `Gör den lite högre. Den ska nå ${roof}.`;
      case 'tall': return `Lite lägre. Den ska stanna vid ${roof}.`;
      case 'wide': return 'Gör den lite smalare.';
      case 'narrow': return 'Gör den lite bredare.';
      case 'leanright': return 'Den lutar åt höger. Försök hålla den rakare.';
      case 'leanleft': return 'Den lutar åt vänster. Försök hålla den rakare.';
      case 'open': return 'Stäng rundeln.';
      default: return 'Titta på förebilden igen och försök härma formen.';
    }
  }

  /** The words said while a letter is made, one for each movement: "runt – upp – ner". */
  const rhythm = g => g.strokes.flatMap(s => s.parts.map(p => p.say)).join(' – ');

  const api = { called, theOne, where, goes, fault, explain, tip, rhythm, marks, cap };
  if (node) module.exports = api;
  root.BK_SAY = api;
})(typeof window !== 'undefined' ? window : globalThis);
