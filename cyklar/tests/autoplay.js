/* A phone that plays by itself, for the tests: run in a phone's page of
   cyklar.html (as an async function body). It shows its code, waits to be
   let in, gives its name, then does what its screen asks of it, with
   pointer events as a finger would: holds the card and says it has seen
   it, draws a line on its turns and ends them, votes, guesses, judges.
   It says what it did through log(): webkit.messageHandlers.log in Safari's
   engine (test-webkit.py), console.log elsewhere. Gives back a summary when
   the match is over or after `budget` ms.

   NAME and BUDGET may be set before it runs. */
const log = (s) => {
  try { window.webkit.messageHandlers.log.postMessage(String(s)); } catch (e) { console.log(String(s)); }
};
const errors = [];
addEventListener('error', (e) => { errors.push(String(e.message)); log('PAGE ERROR ' + e.message + ' @' + e.filename + ':' + e.lineno); });
const NAME = window.AUTO_NAME || 'Safari';
const BUDGET = window.AUTO_BUDGET || 240000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (f()) return true; } catch (e) { /* not yet */ }
    await sleep(50);
  }
  return false;
};
const $ = (id) => document.getElementById(id);
function pointer(el, type, x, y) {
  el.dispatchEvent(new PointerEvent(type, {
    pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1,
  }));
}
function middle(el) {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}

log('ENGINE ' + navigator.userAgent);
log('RTC ' + typeof RTCPeerConnection);
if (!CY.inspect().connected) {
  // not in yet: show the code, wait to be let in, give the name
  if (!await until(() => CY.inspect().answer, 30000)) return JSON.stringify({ stuck: 'no answer', screen: CY.inspect().screen });
  log('ANSWER ' + CY.inspect().answer);
  if (!await until(() => CY.inspect().connected && CY.inspect().screen === 'profile', 90000)) {
    return JSON.stringify({ stuck: 'no contact', screen: CY.inspect().screen, note: $('cy-ph-connote').textContent });
  }
  log('CONNECTED');
  $('cy-ph-nameinput').value = NAME;
  $('cy-ph-ready').click();
  await until(() => CY.inspect().screen === 'wait', 10000);
  log('WAITING');
}

const did = new Set();
const end = Date.now() + BUDGET;
const card = [];
let drew = 0;
while (Date.now() < end) {
  const i = CY.inspect();
  const v = i.v;
  if (!v || i.lost) { if (i.lost) return JSON.stringify({ stuck: 'lost', errors }); await sleep(100); continue; }
  if (v.phase === 'final') {
    log('FINAL ' + JSON.stringify((v.standings || []).map((e) => [e.name, e.score])));
    break;
  }
  const key = [v.phase, v.round, v.turn, v.ballot, i.screen].join(':');
  if (did.has(key)) { await sleep(100); continue; }
  if (i.screen === 'reveal' && !v.seen.includes(i.pid)) {
    const c = $('cy-ph-card');
    const [x, y] = middle(c);
    pointer(c, 'pointerdown', x, y);
    const text = $('cy-ph-cardface').innerText.replace(/\s+/g, ' ');
    const shown = c.classList.contains('cy-shown');
    pointer(c, 'pointerup', x, y);
    card.push(text);
    log(`CARD round ${v.round} (${v.role}, shown ${shown}): ${text}`);
    await sleep(80);
    $('cy-ph-seen').click();
  } else if (i.screen === 'board' && v.phase === 'draw' && v.who === i.pid) {
    await sleep(300);
    const b = $('cy-ph-board');
    const r = b.getBoundingClientRect();
    const pts = [[0.3, 0.3], [0.4, 0.4], [0.5, 0.45], [0.6, 0.4], [0.7, 0.3]].map(([u, w]) => [r.left + u * r.width, r.top + w * r.height]);
    pointer(b, 'pointerdown', pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) { await sleep(30); pointer(b, 'pointermove', x, y); }
    pointer(b, 'pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1]);
    drew++;
    log(`DREW round ${v.round} turn ${v.turn}: board ${Math.round(r.width)}x${Math.round(r.height)}, ink left ${Math.round(CY.inspect().ink)}`);
    await sleep(600);
    $('cy-ph-done').click();
  } else if (i.screen === 'vote' && !v.myVote && (v.canVote || []).length) {
    const first = document.querySelector('#cy-ph-votes .cy-votebtn');
    if (!first) { await sleep(100); continue; }
    first.click();
    await until(() => $('cy-ph-voteok'), 3000);
    $('cy-ph-voteok').click();
    log(`VOTED round ${v.round} ballot ${v.ballot}`);
  } else if (i.screen === 'guess' && v.role === 'cyclist' && !$('cy-ph-guessform').hidden) {
    $('cy-ph-guessinput').value = 'something';
    $('cy-ph-guessform').requestSubmit();
    log(`GUESSED round ${v.round}`);
  } else if (i.screen === 'judge' && v.myJudge == null) {
    await until(() => CY.inspect().since >= CY.test.holds, 3000);   // (a press just as the question comes does not count)
    $('cy-ph-yes').click();
    log(`JUDGED round ${v.round}`);
  } else if (i.screen === 'result') {
    log(`RESULT round ${v.round}: ${$('cy-ph-respoints').textContent}`);
  } else {
    await sleep(100);
    continue;
  }
  did.add(key);
  await sleep(100);
}
const i = CY.inspect();
return JSON.stringify({ screen: i.screen, phase: i.v && i.v.phase, cards: card.length, drew, pic: i.pic.length, errors });
