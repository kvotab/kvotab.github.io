/* ==========================================================================
   GLOSOR - WHICH VOICE READS

   A browser hands over every voice the system has, in an order of its own:
   often by name, so that the first Spanish one on a Mac is Eddy, who sounds
   like a machine from the eighties, and the good one, Mónica, comes tenth.
   This file puts them in order for a child who is to hear how a word
   sounds, and names them for the setting where another can be chosen. It
   takes the list of voices as an argument, so Node can run it for the tests.
   ========================================================================== */

const FC_VOICES = (() => {
  'use strict';

  /* Voices that are effects, or speak like a machine: Apple's Eloquence and
     the jokes and the first voices of the Mac. Used only where there is no
     other for the language. */
  const POOR = new Set(['eddy', 'flo', 'grandma', 'grandpa', 'reed', 'rocko', 'sandy', 'shelley',
    'albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'deranged', 'fred', 'good news', 'hysterical',
    'jester', 'junior', 'kathy', 'organ', 'pipe organ', 'ralph', 'superstar', 'trinoids', 'whisper', 'wobble', 'zarvox']);

  const tag = v => String(v.lang || '').replace('_', '-').toLowerCase();
  const bareName = v => String(v.name || '').replace(/\s*\(.*$/, '').trim();
  const about = v => `${v.name || ''} ${v.voiceURI || ''}`.toLowerCase();

  /* What a voice is kept by: the name alone is "Daniel" twice where the
     better Daniel has been downloaded too. */
  const idOf = v => String(v.voiceURI || v.name || '');

  const isPoor = v => POOR.has(bareName(v).toLowerCase()) || about(v).includes('eloquence');
  const isBetter = v => /premium|enhanced|förbättrad|natural|neural/.test(about(v));

  /**
   * The voices that speak a language, the one to use first: a voice that
   * sounds like a person before one that does not, then the country the
   * language is wanted from, then the better recording, then the browser's
   * own order.
   *
   * @param {Object[]} voices - as from speechSynthesis.getVoices()
   * @param {string[]} wanted - language tags, the most wanted first
   */
  function ranked(voices, wanted) {
    const country = v => wanted.findIndex(w => tag(v).startsWith(w.toLowerCase()));
    return (voices || []).map((v, i) => ({ v, i, country: country(v) })).filter(x => x.country >= 0)
      .sort((a, b) => isPoor(a.v) - isPoor(b.v) || a.country - b.country || isBetter(b.v) - isBetter(a.v) || a.i - b.i)
      .map(x => x.v);
  }

  /** The voice chosen, if this browser has it, or else the best there is, or null. */
  function pick(voices, wanted, chosen) {
    const list = ranked(voices, wanted);
    return (chosen && list.find(v => idOf(v) === chosen)) || list[0] || null;
  }

  function countryName(v) {
    const m = /^[a-z]{2,3}-([a-z]{2}|\d{3})\b/.exec(tag(v));
    if (!m) return '';
    try {
      return new Intl.DisplayNames(['sv'], { type: 'region' }).of(m[1].toUpperCase());
    } catch (e) {
      return m[1].toUpperCase();
    }
  }

  /** The voices to choose between, as {id, label}: "Daniel (Storbritannien)". */
  function choices(voices, wanted) {
    const seen = new Set();
    return ranked(voices, wanted).filter(v => !isPoor(v)).map((v) => {
      const where = [countryName(v), isBetter(v) ? 'bättre ljud' : ''].filter(Boolean).join(', ');
      return { id: idOf(v), label: bareName(v) + (where ? ` (${where})` : '') };
    }).filter(c => c.id && !seen.has(c.id) && seen.add(c.id));
  }

  return { ranked, pick, choices, idOf, isPoor };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FC_VOICES;
