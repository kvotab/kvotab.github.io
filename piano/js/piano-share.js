/* ==========================================================================
   PIANO - WHAT IS SENT, AND WHAT IS MOVED

   A family's devices can share what is done in piano.html (piano-family.js).
   Without that it stays in the browser, and what is to go to another goes in
   an address, after the # - a part of it that is never sent to the site - or
   in a file:

     #lat=...      one of the player's own songs, sent to somebody;
     #kopia=...    all that has been done, for another device of one's own;
     a file        the same, to keep or to move.

   An address or a file is what somebody else says: piano-write.js unpacks it
   or says that it is damaged, piano-game.js's validate keeps what is a song
   or a store, and nothing is taken in without a yes. A copy is joined with
   what there is (merge), the better of each, so it takes nothing away.

   PN_SHARE(kit) is made by piano.js; kit is what it hands out there.
   ========================================================================== */

const PN_SHARE = kit => {
  'use strict';

  const S = PN_SONGS;
  const G = PN_GAME;
  const W = PN_WRITE;
  const { h } = PN_DRAW;
  const $ = x => document.getElementById(`pn-${x}`);

  const FILE_MOST = 2e6;           // bytes: a copy is far smaller
  const page = () => location.href.split('#')[0];
  let link = '';
  let name = '';

  /* ── Sent ─────────────────────────────────────────────────────────────── */

  function show(title, text, address, what) {
    link = address;
    name = what;
    $('share-title').textContent = title;
    $('share-text').textContent = text;
    $('share-link').value = link;
    $('share-state').textContent = '';
    $('share-send').hidden = !navigator.share;
    kit.openDialog('pn-share');
  }

  async function song(id) {
    const s = kit.store.own.find(x => x.id === id);
    if (!s) return;
    const packed = await W.pack([s.title, s.text, s.time, s.pickup, s.bpm]);
    show('Dela låten', `Den som öppnar länken får ”${s.title}” bland sina egna låtar. Hela låten ligger i länken.`, `${page()}#lat=${packed}`, s.title);
  }

  /* All that has been done, as somebody else may have it: the marks are this
     browser's own. */
  const copy = () => Object.assign({}, kit.store, { mark: undefined, ownMark: undefined });

  async function copyLink() {
    const packed = await W.pack(copy());
    show('Flytta till en annan skärm', 'Öppna länken på den andra enheten. Då förs det du har klarat ihop med det som finns där. Allt ligger i länken, så skicka den bara till dig själv.',
      `${page()}#kopia=${packed}`, 'Pianoskolan');
  }

  async function toClipboard() {
    const field = $('share-link');
    try {
      await navigator.clipboard.writeText(link);
    } catch (e) {
      // Not allowed, or an old browser: the way it was done before.
      field.focus();
      field.select();
      if (!document.execCommand('copy')) { $('share-state').textContent = 'Det gick inte att kopiera. Markera länken och kopiera den själv.'; return; }
    }
    $('share-state').textContent = 'Länken är kopierad.';
  }

  async function send() {
    try {
      await navigator.share({ title: name, url: link });
    } catch (e) {
      if (!e || e.name !== 'AbortError') $('share-state').textContent = 'Det gick inte att dela. Kopiera länken i stället.';
    }
  }

  /* ── Taken in ─────────────────────────────────────────────────────────── */

  const DAMAGED = 'Länken är inte hel. Be om en ny, och kopiera hela länken.';

  async function fromAddress() {
    const m = /^#(lat|kopia)=(.*)$/.exec(location.hash);
    if (!m) return;
    // Out of the address at once: opened again, the page would ask again.
    history.replaceState(history.state, '', page());
    let value;
    try {
      value = await W.unpack(m[2]);
    } catch (e) {
      kit.toast(DAMAGED);
      return;
    }
    if (m[1] === 'lat') takeSong(value);
    else takeCopy(value, kit.toast);
  }

  function takeSong(value) {
    const { store } = kit;
    const [title, text, time, pickup, bpm] = Array.isArray(value) ? value : [];
    const s = G.validate({ own: [{ title, text, time, pickup, bpm }] }).own[0];
    const p = s ? S.parse(s.text, { time: s.time, pickup: s.pickup }) : null;
    const n = p ? S.sounding(p.notes) : [];
    if (n.length < 2 || p.problems.length || n.some(x => x.midi < 48 || x.midi > 89) || !s.title.trim()) {
      kit.toast('I länken finns ingen låt som sidan kan läsa.');
      return;
    }
    const same = store.own.find(x => x.title === s.title && x.text === s.text);
    if (same) { kit.songPage.open(same.id); return; }
    if (store.own.length >= G.MOST_OWN) {
      kit.toast(`Det finns redan ${G.MOST_OWN} egna låtar. Ta bort någon och öppna länken igen.`);
      return;
    }
    kit.ask(`Lägga till ”${s.title}”?`, `Någon har delat en egen låt på ${n.length} toner med dig.`, 'Lägg till', 'Nej tack', () => {
      s.id = `own-${Date.now().toString(36)}`;
      kit.change(all => {
        all.own.push(s);
        G.award(all, { xmas: kit.xmasCount(all) }, kit.today());
      }, true);
      kit.songPage.open(s.id);
    });
  }

  function takeCopy(value, say) {
    if (!value || typeof value !== 'object' || value.v !== 1) { say('Det där är ingen kopia från Pianoskolan.'); return; }
    const other = G.validate(value);
    const lessons = Object.keys(other.lessons).length;
    kit.ask('Föra ihop med kopian?',
      `Kopian har ${kit.many(lessons, 'klar lektion', 'klara lektioner')}, ${other.xp} poäng och ${kit.many(other.own.length, 'egen låt', 'egna låtar')}. Det bästa från båda behålls, så inget här går förlorat.`,
      'För ihop', 'Nej tack', () => {
        const done = kit.change(s => {
          kit.store = G.merge(s, other);
          G.award(kit.store, { xmas: kit.xmasCount(kit.store) }, kit.today());
          return true;
        });
        if (!done) return;
        if ($('settings').open) $('settings').close();
        kit.goHome();
        kit.toast('Klart! Nu finns allt från kopian här.', 'good');
      });
  }

  /* ── A file ───────────────────────────────────────────────────────────── */

  const fileSay = text => { $('copy-state').textContent = text; };

  function saveFile() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(copy())], { type: 'application/json' }));
    const file = `pianoskolan-${kit.today()}.json`;
    const a = h('a', { href: url, download: file });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    fileSay(`Sparad som ${file}.`);
  }

  async function openFile(e, elem) {
    const f = elem.files && elem.files[0];
    if (!f) return;
    let value = null;
    try {
      if (f.size <= FILE_MOST) value = JSON.parse(await f.text());
    } catch (err) { /* said below: not a copy */ }
    // The same file may be chosen once more.
    elem.value = '';
    fileSay('');
    takeCopy(value, fileSay);
  }

  const actions = {
    'pn:shareCopy': toClipboard,
    'pn:shareSend': send,
    'pn:copySave': saveFile,
    'pn:copyOpen': () => $('copy-file').click(),
    'pn:copyFile': openFile,
    'pn:copyLink': copyLink,
  };

  return { song, fromAddress, actions };
};
