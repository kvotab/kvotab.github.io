/* ==========================================================================
   SVENSK TEXT - a shorter wording for a subtitle that is too fast to read

   Plain functions over strings, with no page in them, so test-shorter.js can
   run them in Node. shorten(text, { max }) looks for the wording that keeps
   the most of what is said and still has at most `max` characters.

   What may go is what Swedish subtitling leaves out first: the small words
   that carry tone rather than sense (ju, faktiskt, verkligen, helt enkelt),
   an "och" or an "åh" a sentence starts with, a name the speaker calls out to
   somebody ("Var är bilen, Will?"), a word said twice; and a longer word goes
   for a shorter one that says the same (någonting for något, "för tillfället"
   for "nu"). Netflix's Swedish style guide asks for it in so many words: "a
   condensed translation style is required", names "can be left out once they
   have been clearly established".

   Each rule has a cost, how much is lost by it: under 1 nothing, about 2 a
   shade of tone, 3 and more something somebody might miss. The search takes
   the cheapest steps first (a uniform-cost search over the wordings they lead
   to), so a name goes only where a "ju" was not enough. Nothing here puts a
   sentence in another order or bends a verb, except where a phrase is given
   whole: a rule that could not be sure of its Swedish is not here. A swear
   word is never taken out (the same guide: dialogue "must never be
   censored"), nor a word a denial stands before ("inte riktigt" is not
   "inte").
   ========================================================================== */

const ST_SHORTER = (() => {

  const L = '(?<![\\p{L}\\p{N}-])', R = '(?![\\p{L}\\p{N}-])';          // where a word begins and ends (\b does not know å, ä and ö)
  const START = '(?<=^(?:<[ibu]>)?(?:-\\s?)?|\\n(?:<[ibu]>)?(?:-\\s?)?|[.!?…]["\')]?\\s)';   // where a sentence begins
  const END = '(?=[.!?…,]|\\s*$|\\s*\\n|</)';                             // what may stand after a word that ends a clause
  const SUBJ = '(?:jag|du|han|hon|den|det|vi|ni|de|man)';
  const JOIN = new Set(['men', 'och', 'för', 'så', 'utan', 'eller', 'fast', 'samt', 'då', 'att', 'som', 'om', 'när', 'inte', 'aldrig', 'knappt', 'knappast', 'inget', 'ingen', 'inga', 'ej', 'inte ens', 'icke']);

  const cap = s => s.replace(/^((?:<[ibu]>|["'(-]|\s)*)(\p{Ll})/u, (m, a, b) => a + b.toUpperCase());
  const same = (m, to) => (/^\p{Lu}/u.test(m) ? cap(to) : to);

  const RULES = [];
  // One word or phrase for another that says the same.
  const swap = (cost, from, to, more = {}) => RULES.push({ cost, re: new RegExp((more.at || L) + '(?:' + from + ')' + (more.then ?? R), 'giu'), put: (m, ...g) => same(m, typeof to === 'function' ? to(...g) : to) });
  // A word out of the middle or the end of a clause. Never the first word of one: the verb stands right
  // after it there, and what is left would be a question ("Faktiskt är han här" - "Är han här").
  const drop = (cost, words, more = {}) => RULES.push({ cost, re: new RegExp('(,?)\\s+(?:' + words + ')' + R + (more.then || ''), 'giu'), put: '', mid: true, end: more.end });
  // A word a sentence opens with, and the comma after it; what follows gets the capital.
  const open = (cost, words, more = {}) => RULES.push({ cost, re: new RegExp(START + '(?:' + words + ')' + (more.then || ''), 'gu'), put: '', cap: true, when: more.when });
  // What is said at the end, after a comma, and the mark the sentence then ends with.
  const tag = (cost, words, mark) => RULES.push({ cost, re: new RegExp(',\\s+(?:' + words + ')\\s*\\?', 'giu'), put: mark });

  /* ---------- what will happen, said in the present ---------- */
  // "Kommer att" is the translator's word for every "will"; Swedish mostly says it in the present, with the verb
  // these know: "Hon kommer att gå med oss senare" - "Hon går med oss senare". Not for what one will feel
  // ("jag kommer att sakna dig" is not "jag saknar dig").
  const PRESENT = new Map(('hjälpa:hjälper köpa:köper läsa:läser ringa:ringer åka:åker söka:söker försöka:försöker möta:möter låsa:låser släcka:släcker tända:tänder sända:sänder leda:leder '
    + 'följa:följer välja:väljer sälja:säljer ställa:ställer köra:kör höra:hör göra:gör komma:kommer springa:springer skjuta:skjuter skriva:skriver sitta:sitter ligga:ligger falla:faller '
    + 'hålla:håller vinna:vinner försvinna:försvinner hinna:hinner dricka:dricker äta:äter sova:sover flyga:flyger ljuga:ljuger stjäla:stjäl slå:slår gå:går stå:står få:får se:ser ge:ger ta:tar '
    + 'dra:drar dö:dör bli:blir ske:sker veta:vet säga:säger lägga:lägger sätta:sätter bryta:bryter stänga:stänger hänga:hänger hända:händer vända:vänder använda:använder bränna:bränner '
    + 'glömma:glömmer behöva:behöver ha:har kunna:kan förstå:förstår hitta:hittar lämna:lämnar stanna:stannar betala:betalar döda:dödar fråga:frågar svara:svarar prata:pratar tala:talar titta:tittar '
    + 'vänta:väntar börja:börjar sluta:slutar hämta:hämtar öppna:öppnar klara:klarar ordna:ordnar fixa:fixar skaffa:skaffar förlora:förlorar berätta:berättar visa:visar kosta:kostar jobba:jobbar '
    + 'arbeta:arbetar tillbringa:tillbringar flytta:flyttar kolla:kollar kalla:kallar anklaga:anklagar tvinga:tvingar rädda:räddar erkänna:erkänner skicka:skickar lova:lovar spela:spelar sakna: '
    + 'krossa:krossar förstöra:förstör avslöja:avslöjar bevisa:bevisar').split(' ').map(x => x.split(':')));
  const WHO = '(?: (?:jag|du|han|hon|den|det|vi|ni|de|man)(?: alla| båda)?)?', HOW = '(?: (?:inte|aldrig|alltid|snart|också|väl|nog|bara|genast))?';
  const present = inf => { const w = inf.toLowerCase(); return PRESENT.get(w) || (/.{2}era$/.test(w) ? w + 'r' : /[^s]as$/.test(w) ? w : ''); };
  RULES.push({ cost: 1.2, re: new RegExp(L + `(kommer|håller)(${WHO})(${HOW})( på)? att (\\p{L}+)` + R, 'giu'),
    put: (m, v, who, how, pa, inf) => { const p = present(inf); return !p || (/^h/i.test(v) !== !!pa) || (pa && /^(?:dö|glömma|förlora|falla)$/i.test(inf)) ? null : same(m, p + who + how); } });
  swap(1.3, '((?:det|den|allt|detta) )kommer att vara (?!där|här|hemma|i|på|med|hos|vid|borta|kvar)', a => a + 'blir ', { then: '' });
  const NOT_SHALL = '(?!(?:bli|få|behöva|kunna|ha|sakna|ångra|dö|tänka|märka|vara|förstå|veta|hinna|glömma|förlora|falla|minnas|lyckas|klara)(?![\\p{L}]))';
  swap(1.0, `((?:jag|vi)(?: alla| båda)? )kommer att ${NOT_SHALL}(?=\\p{L})`, a => a + 'ska ', { then: '' });
  swap(1.3, `kommer (jag|vi)( alla| båda)? att ${NOT_SHALL}(?=\\p{L})`, (a, b) => `ska ${a}${b || ''} `, { then: '' });

  /* ---------- the same said shorter ---------- */
  swap(0.6, 'någonting', 'något');
  swap(0.6, 'ingenting', 'inget');
  swap(0.6, 'aldrig någonsin', 'aldrig');
  swap(0.7, 'för (?:närvarande|tillfället|ögonblicket|stunden)|i nuläget|just nu|precis nu', 'nu');
  swap(0.6, 'en gång till', 'igen');
  swap(0.5, 'väldigt (mycket|många|få|lite)', a => a);
  swap(0.6, 'alldeles (för)', a => a);
  swap(0.7, 'tillsammans med', 'med');
  swap(0.7, 'uppenbarligen', 'tydligen');
  swap(0.7, 'fullständigt|fullkomligt|totalt|hundra procent', 'helt', { then: '(?=\\s+\\p{L}{3})' });
  swap(0.7, 'omedelbart|på momangen', 'genast');
  swap(0.6, 'precis som', 'som');
  swap(0.8, '(?:exakt|precis) (vad|hur|var|när|vem|vart|varför|där|samma)', a => a);
  swap(0.8, 'på (?:det|det här|det där) (?:sättet|viset)', 'så', { then: '(?=\\s*[.!?,…])' });
  swap(0.7, 'möjligtvis|möjligen|eventuellt', 'kanske');
  swap(0.8, '(vad|vem|vilka)( fan| i helvete)? (är|var) det som är', (a, f, v) => a + (f || '') + ' ' + v);
  swap(0.8, '(vad|vem|vilka)( fan| i helvete)? är det som (?!är)(?=\\p{L}+r(?![\\p{L}]))', (a, f) => a + (f || '') + ' ', { then: '' });
  swap(0.8, 'vad är det för fel', 'vad är fel');
  swap(0.9, '(vad|vem|var|varför|hur) är det (jag|du|han|hon|vi|ni|de) (\\p{L}{2,}r|vill|ska|kan|måste)', (a, p, v) => `${a} ${v} ${p}`, { then: '(?=\\s*[?]|\\s+\\p{L})' });
  swap(0.7, 'är (?:tvungen|tvungna) att', 'måste');
  swap(1.2, 'var (?:tvungen|tvungna) att', 'måste');
  swap(0.9, 'kommer att vara tvung(?:en|na) att', 'måste');
  swap(0.8, 'får (jag|vi) lov att', a => 'får ' + a);
  swap(0.8, 'tack så (?:hemskt |väldigt |jätte)?mycket', 'tack');
  swap(0.6, 'ända (sedan|sen|från|till|fram till)', a => a);
  swap(0.6, 'varenda', 'varje');
  swap(0.6, 'samtliga', 'alla');
  swap(0.6, 'trots att', 'fast');
  swap(0.6, 'därför att', 'för att', { at: '(?<=[\\p{L},]\\s)' });
  swap(0.7, 'åtminstone (?=\\d|två|tre|fyra|fem|sex|sju|åtta|nio|tio|en gång)', 'minst ', { then: '' });
  swap(0.9, 'ungefär (?=\\d|två|tre|fyra|fem|sex|sju|åtta|nio|tio)', 'cirka ', { then: '' });
  swap(0.7, '(svara(?:r|de|t)?) i telefon(?:en)?', a => a);
  swap(0.7, 'bara en enda', 'en enda');
  swap(0.7, 'klockan (?=\\d)', 'kl. ', { then: '' });
  swap(1.3, 'hela tiden', 'jämt', { then: '(?=\\s*[.!?,…])' });
  swap(1.1, 'så (?:fort|snart|snabbt) som möjligt', 'snarast', { then: '(?=\\s*[.!?,…])' });
  swap(0.9, 'det spelar ingen roll', 'strunt samma', { at: START, then: '(?=\\s*[.!…])' });
  swap(0.8, 'över ?huvud ?taget', '', { at: '\\s+' });
  // "Jag har inte någon bil" - "Jag har ingen bil": the two words side by side are always one.
  swap(0.6, 'inte någon(?:ting)?(?! (?:som|gång|sin|stans|vart|av))', 'ingen', { then: R });
  RULES[RULES.length - 1].put = m => (/ting$/i.test(m) ? 'inget' : 'ingen');
  swap(0.6, 'inte något(?! av)', 'inget');
  swap(0.6, 'inte några(?! av)', 'inga');
  swap(0.5, 'sedan(?! dess)', 'sen');
  swap(1.2, 'fortfarande inte', 'ännu inte');
  swap(0.6, 'båda två', 'båda');
  swap(0.6, 'helt och hållet', 'helt');
  swap(0.6, 'när allt kommer omkring', 'trots allt');
  swap(0.6, 'på (?:ett )?(?:sådant|sånt) sätt (?:så )?att', 'så att');
  swap(0.7, 'någon anledning(?: till)?(?= att)', 'något skäl');
  swap(0.7, 'ingen anledning(?: till)?(?= att)', 'inget skäl');
  swap(0.7, 'en anledning(?: till)?(?= att)', 'ett skäl');
  swap(0.8, '(bestämmer|bestämde|bestämt) (?:sig|mig|dig|er|oss) för att(?= (?!jag|du|han|hon|den|det|vi|ni|de|man|en|ett)(?:inte )?\\p{L}+[aåäö](?![\\p{L}]))', a => ({ 'bestämmer': 'väljer', 'bestämde': 'valde', 'bestämt': 'valt' })[a.toLowerCase()] + ' att');
  swap(0.7, 'håller (du|ni|han|hon|de|vi|jag) på med', a => 'gör ' + a);
  swap(0.7, '(befinner|befann) (?:sig|mig|dig|er|oss)', a => (/^befinner/i.test(a) ? 'är' : 'var'));
  swap(0.8, '(?:jag är glad att (?:få )?|(?:trevligt|roligt|kul) att )(?:träffa|lära känna) (?:dig|er)', 'trevligt att träffas', { at: START });
  swap(0.6, 'telefonnummer', 'nummer'); swap(0.6, 'telefonnumret', 'numret');
  swap(0.6, 'mobiltelefon', 'mobil'); swap(0.6, 'mobiltelefonen', 'mobilen');
  swap(0.6, 'fotografi', 'foto'); swap(0.6, 'fotografiet', 'fotot'); swap(0.6, 'fotografier', 'foton');
  swap(1.0, 'från (?:det här stället|den här platsen)', 'härifrån');
  swap(1.0, 'på (?:det här stället|den här platsen)', 'här');
  swap(1.0, 'inte (?:särskilt|speciellt) (?=\\p{L})', 'inte så ', { then: '' });
  swap(1.2, 'jag skulle säga att', 'jag tror att');
  swap(1.4, '((?:har|hade) (?:du|han|hon|ni|vi|de|någon) )någonsin (?=\\p{L})', a => a, { then: '' });
  // "Ute i skogen" is where "i skogen" is, and "det här huset", seen on the screen, is "huset".
  swap(1.1, '(?:(?:där|här) )?(?:ute|inne|uppe|nere|borta|framme) (?=(?:i|på|hos|vid) (?!stället|väg|gång|fötter|benen|det|den|att|något|bättring|avgift)\\p{L})', '', { then: '' });
  swap(1.8, '(i|på|från|till|med|av|för|om|ur|över|hos|vid|under|genom|mot|lämna|lämnar|hitta|se|ta) (?:den|det|de) (?:här|där) (?!gång|sid|veck|dag|kväll|morgon|natt|tid|sort|typ|sätt|gånger|året|sommar|person)(\\p{L}{2,}(?:en|et|na))', (a, b) => a + ' ' + b);
  // An "att" Swedish does as well without: before a new subject after to think, hope, say; and before
  // the bare verb after to try, begin, dare.
  swap(0.5, '((?:tror|trodde|tror inte|trodde inte|tycker|tyckte|hoppas|hoppades|lovar|svär) )att (?=(?:jag|du|han|hon|den|det|vi|ni|de|man|allt|alla|ingen|någon|något)(?![\\p{L}]))', a => a, { then: '' });
  swap(1.2, '((?:sa|sade|säger|önskar) )att (?=(?:jag|du|han|hon|vi|ni|de|man) (?!inte|aldrig|alltid|redan|också)\\p{L})', a => a, { then: '' });
  swap(0.5, '((?:försök(?:er|te|t|a)?|börja(?:r|de|t)?|sluta(?:r|de|t)?|fortsätt(?:er|a)?|fortsatte|lyckas|lyckades|lyckats|våga(?:r|de|t)?|orka(?:r|de|t)?|hinner|hann|hinna|behöv(?:er|de|t|a)|bruka(?:r|de)?|vägra(?:r|de|t)?|slippa|slipper|slapp) (?:inte )?)att (?=\\p{L})', a => a, { then: '' });
  // "Kommer gå" for "kommer att gå": said by all, and the last resort where the present will not do.
  swap(1.4, `(kommer${WHO}${HOW} )att (?=\\p{L})`, a => a, { then: '' });
  // To have done: "du borde ha sagt det" does without its "ha".
  swap(0.7, '((?:skulle|borde|måste|kunde|kan) (?:jag |du |han |hon |den |det |vi |ni |de |man )?(?:inte |aldrig |nog |väl |ju |lika gärna )?)ha (?=(?:sagt|gjort|sett|varit|kommit|gått|tagit|fått|gett|haft|blivit|hört|vetat|velat|kunnat|ringt|stannat|åkt|lämnat|berättat|hittat|hänt|trott|tänkt|försökt|hjälpt|dödat|vunnit|förlorat|köpt|sålt|skrivit|läst|ätit|druckit|sovit|bett|frågat|svarat|älskat|legat|stått|suttit|slagit|skjutit|glömt|lagt|satt|ställt|hållit|fattat|förstått|väntat|dött)(?![\\p{L}]))', a => a, { then: '' });
  // Asking and offering, a little less roundabout.
  swap(1.2, 'skulle (du|ni|någon) (?:kunna|vilja) (?=\\p{L}+[aeåäö](?![\\p{L}]))', p => `kan ${p} `, { then: '' });
  RULES[RULES.length - 1].put = (m, p) => same(m, (/vilja\s*$/i.test(m) ? 'vill ' : 'kan ') + p + ' ');
  swap(1.2, '(jag|vi) skulle vilja', a => a + ' vill');
  swap(1.1, '(?<!(?<![\\p{L}])att (?:\\p{L}+ )?)skulle (jag |han |hon |den |det |vi |de |man )?(inte )?kunna', (a, b) => ('kan ' + (a || '') + (b || '')).trim());
  swap(1.2, 'kan jag få (?=(?:låna|se|prata|tala|komma|fråga|hjälpa|ta|gå|veta|höra|göra|säga|titta|sitta|ringa|åka|stanna)(?![\\p{L}]))', 'får jag ', { then: '' });
  swap(1.0, 'det här är', 'det är');
  swap(1.0, 'så att (?=(?:jag|du|han|hon|den|det|vi|ni|de|man)(?![\\p{L}]))', 'så ', { then: '', at: '(?<=[\\p{L},]\\s)' });

  /* ---------- the same person doing two things ---------- */
  // "Jag har hört om honom, men jag har aldrig träffat honom": the second "jag har" goes without saying.
  RULES.push({ cost: 0.8, re: new RegExp(START + '((' + SUBJ + ') (är|var|har|hade|kan|kunde|ska|skulle|vill|ville|måste|får|fick)(?= )[^.!?…\\n]*?,? (?:men|och|eller)) \\2 \\3(?= \\p{L})', 'giu'), put: (m, a) => a });
  RULES.push({ cost: 1.0, re: new RegExp(START + '((jag|du|han|hon|vi|ni|de) [^.!?…\\n]*?,? (?:men|och)) \\2(?= (?:är|var|har|hade|kan|kunde|ska|skulle|vill|ville|måste|får|fick|vet|visste|tror|gick|kom|såg|tog|gör|gjorde|blev|blir|sa|går|kommer)(?![\\p{L}]))', 'giu'), put: (m, a) => a });

  /* ---------- said twice ---------- */
  // A sentence's first words said again, or "väldigt, väldigt"; not a word that ends one clause and starts the next.
  RULES.push({ cost: 0.6, re: new RegExp(START + '(\\p{L}+(?: \\p{L}+){0,2})(?:[,.!…] \\1)+(?![\\p{L}\\p{N}-]| inte| aldrig)', 'giu'), put: (m, a) => a });
  RULES.push({ cost: 0.6, re: /(?<![\p{L}\p{N}-])(väldigt|mycket|så|långt|många|aldrig|snälla|verkligen|riktigt)(?:,? \1)+(?![\p{L}\p{N}-])/giu, put: (m, a) => a });

  /* ---------- words that carry tone ---------- */
  drop(0.5, 'liksom', { then: '(?=[ .!?,…])' });
  drop(0.5, 'typ', { then: '(?= (?:som|\\d|hela|alltid|aldrig|bara|alla|en gång|två|tre|fem|tio|hundra|tusen)(?![\\p{L}])|,)' });   // not "min typ" or "en sportig typ"
  drop(1.0, 'eller (?:något|någonting|nåt)(?: sådant| sånt| liknande)?|och så', { then: '(?=\\s*[.!?])' });
  drop(0.9, 'helt enkelt');
  drop(1.0, 'ju');
  drop(1.2, 'verkligen|faktiskt|egentligen');
  drop(1.2, 'väldigt|oerhört|otroligt|extremt|fruktansvärt|förskräckligt', { then: '(?=\\s+\\p{L})' });
  drop(1.4, 'riktigt|alldeles|ganska|fullt', { then: '(?=\\s+\\p{L}{2,})' });
  drop(1.4, 'förstås|såklart|så klart|naturligtvis|självklart|givetvis');
  drop(1.5, 'alltså|förresten|för övrigt|ärligt talat', { end: true });
  drop(1.6, 'absolut|definitivt|säkerligen', { then: '(?=\\s+\\p{L})' });
  drop(1.8, 'i alla fall|i varje fall|trots allt|åtminstone');
  drop(1.8, 'på (?:något|nåt) (?:sätt|vis)');
  drop(2.0, 'förmodligen|antagligen|troligtvis|tydligen', { then: '(?=\\s+\\p{L})' });
  // "Han är nog hemma" and not "bra nog": only after the verb or its subject.
  swap(2.0, '((?:är|var|har|hade|kan|ska|skulle|vill|måste|får|tror|blir|kommer|vet|jag|du|han|hon|det|vi|ni|de) )nog (?!för |att |av )(?=\\p{L})', a => a, { then: '' });
  swap(1.6, '((?:kan|vill|skulle|kunde) (?:du|ni) )snälla (?!och )(?=\\p{L})', a => a, { then: '' });
  swap(1.0, '((?:släpp|lägg|gå|kom|ta|ge|säg|låt|håll|sätt|ställ|kör|vänta|titta|lyssna|svara|sluta|fortsätt|glöm|gör|stå|sitt|var|berätta|skriv|ring|stanna|sträck|tänk) )bara (?=\\p{L})', a => a, { at: START, then: '' });
  drop(2.4, 'då', { then: '(?=\\s*\\?)', end: true });

  /* ---------- how a sentence opens ---------- */
  open(0.8, 'Åh|Oj|Ah|Aha|Nå|Nåväl|Nåja|Tja|Jaha|Jaså|Hmm?|Öh|Äh|Asså|Alltså|Hallå där', { then: '[,!.…]\\s+(?=\\p{L})' });
  open(0.8, 'Jag menar', { then: '(?:,|(?= (?:vad|hur|varför|vem|jag|du|han|hon|vi|de) ))\\s+(?=\\p{L})' });
  open(0.9, 'Faktum är|Saken är den|Grejen är|Poängen är|Det är så|Det är bara det|Sanningen är', { then: '\\s+att\\s+(?=(?:jag|du|han|hon|den|det|vi|ni|de|man)(?![\\p{L}])(?! (?:inte|aldrig|alltid)))' });
  open(1.2, 'Hur som helst|I alla fall|I vilket fall som helst|I varje fall', { then: ',\\s+(?=\\p{L})' });
  open(2.4, 'Snälla|Snälla du|Snälla ni', { then: ',\\s+(?=\\p{L})' });
  open(1.0, 'Okej|Hörru|Hördu|Hör du|Du|Så', { then: '[,.!]\\s+(?=\\p{L})' });
  open(1.0, 'Och', { then: '\\s+(?=(?:jag|du|han|hon|den|det|vi|ni|de|man|nu|då|sen|här|där|vad|var|vem|hur|när|varför|\\p{Lu}\\p{Ll}+)\\s)' });
  open(1.5, 'Men', { then: '\\s+(?=\\p{L})' });
  open(1.1, 'Så', { then: '\\s+(?=(?:jag|du|han|hon|det|vi|ni|de|man|vad|var|vem|hur|när|varför)\\s+(?!är\\s+det\\s*[.!?]|går|gick)\\p{L})' });
  open(1.4, 'Ja|Jo|Visst|Javisst|Precis|Just det', { then: '[,.!]\\s+(?!tack)(?=\\p{L}[^.!?…]{3})' });
  open(1.8, 'Lyssna|Titta|Kolla|Hör på|Vet du vad|Ärligt talat|Förresten|För övrigt', { then: '[,.!?:]\\s+(?=\\p{L})' });
  // A "nej" goes only where the sentence after it says no by itself.
  open(1.8, 'Nej', { then: '[,.!]\\s+(?=[^.!?…\\n]*(?<![\\p{L}])(?:inte|aldrig|ingen|inget|inga|ingenting)(?![\\p{L}]))' });
  open(2.4, 'Var snäll och|Var så snäll och|Var vänlig och', { then: '\\s+(?=\\p{L})' });

  /* ---------- how a sentence ends ---------- */
  tag(1.0, 'eller hur', ', eller?');
  tag(1.4, 'okej|ska vi|förstår du|vet du|hör du', '.');
  tag(1.2, 'va', '?');
  RULES.push({ cost: 1.4, re: /,\s+(?:vet du|förstår du|hör du|hörru|du vet)(?=[.!…])/giu, put: '' });
  RULES.push({ cost: 1.4, re: /(?<=\p{L}+ \p{L}+ (?!det|vad|nu|så|mycket|mer|allt|som|inget|här|där)\p{L}+) vet du(?=[.!…])/giu, put: '' });
  RULES.push({ cost: 2.2, re: /,\s+(?:snälla(?: du| ni)?|är du snäll|tack)(?=[.!…])/giu, put: '' });

  /* ---------- somebody spoken to by name ---------- */
  const CALLED = 'sir|ma\'am|min herre|mina herrar|min dam|frun|herrn|mina damer och herrar|älskling|raring|raringen|gumman|gubben|vännen|min vän|kompis|polarn|grabben|grabbar|hjärtat|sötnos|lilla vän|kära du|kära vän|herr|fröken|damen|chefen|syrran|brorsan';
  const reName = names => {
    const n = [...(names || [])].filter(x => /^\p{Lu}/u.test(x)).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const one = n.length ? `(?:(?:[Mm]rs?|[Mm]s|[Mm]iss|[Dd]r|[Ff]röken|[Hh]err|[Ff]ru|[Dd]oktor|[Ff]arbror|[Tt]ant)\\s+)?(?:${n.join('|')})(?:\\s+(?:${n.join('|')}))?|` : '';
    return `(?:${one}${CALLED}|${CALLED.replace(/(^|\|)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase())})`;
  };
  const nameRules = names => {
    const N = reName(names);
    // Not somebody presented by the name ("Min svärson, Charles Rankin."), nor one in a row of names.
    const OWN = '[Mm]in|[Mm]itt|[Mm]ina|[Dd]in|[Dd]itt|[Dd]ina|[Ss]in|[Vv]år|[Vv]årt|[Vv]åra|[Hh]ans|[Hh]ennes|[Ee]r|[Ee]rt|[Ee]ra|[Dd]eras|[Ee]n|[Ee]tt|[Dd]en';
    const HELLO = '(?:Hej|Hallå|Ja|Jo|Nej|Okej|Tack|Snälla|Lyssna|Titta|Du|Nu|Förlåt|Ursäkta|God morgon|God kväll|God dag|Visst|Kom igen|Vänta|Åh)';
    return [
      { cost: 2.6, re: new RegExp(`(?<!(?<![\\p{L}])(?:${OWN}) \\p{L}{2,}(?: \\p{L}+)?|(?<![\\p{L}])${N}),\\s+${N}(?=[.!?…])`, 'gu'), put: '' },
      { cost: 2.6, re: new RegExp(`(?<=${START}${HELLO}),\\s+${N},(?= )`, 'gu'), put: ',' },
      { cost: 2.6, re: new RegExp(`${START}${N},\\s+(?!${N}(?:,| och ))(?=\\p{L})`, 'gu'), put: '', cap: true },
      { cost: 2.9, re: new RegExp(`${START}${N}[.!…]\\s+(?=\\p{Lu})`, 'gu'), put: '', cap: true },
    ];
  };

  const len = s => Array.from(s.replace(/<[^>]*>|\{\\[^}]*\}|\n/g, '')).length;
  const wordBefore = (s, i) => (/([\p{L}]+),?$/u.exec(s.slice(0, i)) || [])[1] || '';
  // What one rule makes of a text: a list, one wording for each place it fits.
  function steps(text, rule) {
    const out = [];
    rule.re.lastIndex = 0;
    for (let m; (m = rule.re.exec(text));) {
      if (!m[0]) { rule.re.lastIndex++; continue; }
      const i = m.index, before = text.slice(0, i), after = text.slice(i + m[0].length);
      rule.re.lastIndex = i + 1;
      if (rule.mid) {
        const w = wordBefore(text, i).toLowerCase(), comma = m[1] === ',';
        // In the middle of a clause: a word before it that is no conjunction and no denial. After a comma
        // only when the clause ends there too ("Han kom, faktiskt.").
        if (!w || JOIN.has(w) || /[.!?…:-]$/.test(before.trimEnd())) continue;
        if (comma ? !/^\s*[.!?…,]|^\s*$|^\s*\n/.test(after) : /,$/.test(before.trimEnd())) continue;
        if (rule.end && !comma && !/^\s*[.!?…,]|^\s*$|^\s*\n/.test(after)) continue;
      }
      let put = typeof rule.put === 'function' ? rule.put(...m) : rule.put;
      if (put == null) continue;
      let rest = after;
      if (rule.cap || (!put && !before.trim())) { if (put) put = cap(put); else rest = cap(after); }
      const t = (before + put + rest).replace(/ {2,}/g, ' ').replace(/ +([,.!?…])/g, '$1').replace(/^ +| +$/gm, '').replace(/,(?=[.!?…])/g, '');
      if (t !== text && /[\p{L}\p{N}]/u.test(t)) out.push(t);
    }
    return out;
  }

  // The wording of `text` with at most `max` characters that loses the least, or, where the rules cannot
  // reach that far, the shortest they come to. null when there is nothing to take out.
  //   -> { text, chars, fits, cost }
  function shorten(text, { max, names, ok, limit = 600 } = {}) {
    const lines = String(text).split('\n');
    // Two speakers keep a line each; a sentence broken over two lines is one line here.
    const talk = lines.length > 1 && lines.filter(l => /^\s*(?:<[^>]+>\s*)*[-–—]/.test(l)).length >= 2;
    const from = talk ? lines.join('\n') : lines.join(' ').replace(/ {2,}/g, ' ').trim();
    const good = t => len(t) <= max && (!ok || ok(t));
    if (good(from)) return null;
    const rules = RULES.concat(nameRules(names));
    const cost = new Map([[from, 0]]), open_ = [{ t: from, c: 0, n: len(from) }];
    const done = new Set();
    let best = null, tries = 0;
    while (open_.length && tries < limit) {
      let k = 0;
      for (let i = 1; i < open_.length; i++) if (open_[i].c < open_[k].c - 1e-9 || (Math.abs(open_[i].c - open_[k].c) < 1e-9 && open_[i].n < open_[k].n)) k = i;
      const cur = open_.splice(k, 1)[0];
      if (done.has(cur.t)) continue;
      done.add(cur.t);
      tries++;
      if (cur.t !== from) {
        if (good(cur.t)) return { text: cur.t, chars: cur.n, fits: true, cost: Math.round(cur.c * 10) / 10 };
        if (!best || cur.n < best.n) best = cur;
      }
      for (const r of rules) {
        for (const t of steps(cur.t, r)) {
          const c = cur.c + r.cost, n = len(t);
          if (n >= cur.n || done.has(t) || (cost.has(t) && cost.get(t) <= c)) continue;
          cost.set(t, c);
          open_.push({ t, c, n });
        }
      }
    }
    return best ? { text: best.t, chars: best.n, fits: false, cost: Math.round(best.c * 10) / 10 } : null;
  }

  // The words of two texts set against each other: [{ t, k }], k '' in both, '-' only in the first, '+' only
  // in the second. Line breaks are blanks here.
  function compare(a, b) {
    const A = String(a).split(/\s+/).filter(Boolean), B = String(b).split(/\s+/).filter(Boolean);
    const n = A.length, m = B.length, T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = A[i] === B[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    const out = [];
    const put = (t, k) => { const l = out[out.length - 1]; if (l && l.k === k) l.t += ' ' + t; else out.push({ t, k }); };
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && A[i] === B[j]) { put(A[i], ''); i++; j++; }
      else if (i < n && (j >= m || T[i + 1][j] >= T[i][j + 1])) put(A[i++], '-');
      else put(B[j++], '+');
    }
    return out;
  }

  return { shorten, compare, RULES, steps, nameRules };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ST_SHORTER;
