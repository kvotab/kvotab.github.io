# How a sentence about what the family ate is to be read

These are the rules that the sentences in `sentences.json` were read by, and that
`../js/gronsaker-text.js` follows. The page has one field in which a parent writes, dictates to the
phone's keyboard, or pastes a message: "Alla åt gurka och tomat, men Nils åt inte tomat." The reader
says which sorts, and who had each. The page shows that reading, with names and pictures, before
anything is noted. A wrong reading that looks right is the worst that can happen; a question is a
nuisance; a word passed over in silence, when it was food that the page knows, is nearly as bad as a
wrong reading.

A "sort" is one of the 138 vegetables, fruits, berries, nuts and seeds in `../js/gronsaker-veg.js`
(VEG: id, name, other words). DISHES there are dishes (tacos, pizza …) which the page asks about afterwards.
SEVERAL are words for several sorts at once ("frukt", "bär", "bönor", "nötter"), which are asked about.
NOTES are things that do not count but get a line of explanation (potatis, juice).

## 1. Who

1. Nobody is named: those who are ticked, which is everybody when nobody is ticked.
2. Whoever is named as eating has what is told of them, until somebody else is named. Also in the next
   sentence: "Elsa åt en banan. Och en kiwi."
3. "Alla", "vi", "vi alla", "allihop", "samtliga", "hela familjen": everybody in the family. But where
   the word speaks of the food, it says nothing about who: "Nils åt alla sina ärtor", "Elsa åt upp alla
   jordgubbar", "smakade på alla sorter".
4. "De andra", "vi andra", "alla andra", "övriga", "resten av familjen": everybody but those who have
   been named so far in the same train of thought: "Nils åt majs och vi andra åt gurka".
   "Resten" is one or the other: "Elsa åt gurka och resten åt majs" (the others), but "Elsa åt halva
   äpplet, resten åt Nils", "resten av soppan" (the food).
   "Vi" is also only some of them where that is told: after "Elsa och jag var på bio" it is those two,
   until the next meal. And "vi två", "vi tre" are some of a larger family: who is asked, in every text.
5. "Båda", "bägge": the two who were named last, "Elsa åt gurka, Nils åt tomat och båda åt majs".
6. "Han", "hon", "hen", "de", "dem": whoever was named last when only one can be meant (one person in
   the same sentence, or in the one before). When two have been named one by one, it cannot be known
   from the word, since the page knows nobody's pronoun: it is asked. "De" when nobody has been named
   are those who are ticked, if they are several.
7. "Jag", "mig": who that is has been told before (calls.jag), or it is the only one that is ticked, or
   the only one in the family; else it is asked. If the only one that is ticked is named in the same
   text as somebody else than "jag", "jag" is somebody else.
8. Somebody whom nobody in the family is called, and who ate something: asked about, and what they had
   goes to nobody else: "Johan åt broccoli", "Barnen åt morot", "Farmor och farfar åt sparris". With
   calls ({ barnen: [ids] }) it is known. And when "barnen", "lillan" or the like did not have what all
   the others had, "Alla åt gurka men inte barnen": it has to be known who they are, or they are down
   for it. Not where those who had it are named: "Mamma åt gurka men barnen ville inte ha".
9. Somebody who only was there, gave, treated or was visited is neither an eater nor asked about: "hos
   mormor", "av farfar", "med sin kompis", "Mormor bjöd på krusbär" (those who are told of had them),
   "Elsa lekte med Alva och åt äpple" (Elsa). Nor is whoever is only spoken of: "Vi pratade om Elsa och åt
   gurka" (all), "Mamma tyckte synd om Nils och gav honom gurka" (Nils).
10. "Vet inte vad Nils åt" says nothing of what he had, whatever the others were told to have had.
11. Two in the family who are called the same: it is asked which one, in every text. So it is with "Elsa"
    when they are called Elsa A and Elsa B, and with "mamma" when they are Mamma Eva and Mamma Lisa. But
    where one is called Elsa and the other Elsa B, "Elsa" is the first of them.
12. One letter is the one whose name begins with it: "E: gurka, N: majs", "gurka (E, N)", "E och N åt
    gurka". Where two names do, or none, it is asked who it is, once. A small letter is a name only before
    a colon and in brackets. "Macka m gurka", "I skolan", "O Elsa", "vitamin E" and "klass 3 B" name nobody.
13. Whose it was is not who ate it: "Elsas gurka åt Nils", "Nils åt Elsas gurka" (Nils). But "Elsas lunch:
    gurka" (Elsa).

## 2. Who gave it, and who had it

1. Verbs for giving, making and buying (gav, ger, skalade, skar, delade upp, lagade, gjorde, kokade,
   stekte, bakade, bredde, fixade, köpte, hämtade, plockade, serverade, beställde, matade …) do not make
   the doer an eater. Whoever it was for had it, and only they: "Mamma gav Nils en banan", "Mamma
   skalade en morot till Elsa", "Pappa skar gurka åt Elsa och Nils", "Pappa lagade soppa till alla",
   "Mamma matade Nils med banan". But what one orders is one's own: "Pappa beställde pizza med lök
   och Nils tog en vårrulle" (Pappa).
2. With nobody it was for: as if nobody were named (1.1). "Pappa lagade broccoli", "Mamma lade lök i
   såsen": those who are ticked. But "Pappa lagade broccoli, vi andra åt gurka": that was for himself. And
   what was picked, bought or baked is all gone where somebody "åt allihop": "Mamma plockade björnbär.
   Elsa åt nästan allihop" (Elsa). Who cooked had it too where the others "åt också".
3. With a verb of eating as well, the doer had it: "Elsa plockade och åt hallon".
4. "Fick", "tog", "hade" are had by the one who fick, tog, hade: "Elsa fick ett äpple av pappa och en
   banan av mamma" (Elsa, both). "Pappa tog med sig ett äpple till jobbet" (Pappa).
   But what is brought home, or by a guest, is for all: "Pappa hade med sig litchi hem", "Farfar hade med
   sig rädisor".
5. "Elsa delade ett äpple med Nils", "Elsa och Nils delade ett äpple": both.
6. What there was to choose from, "det fanns gurka och tomat", "det serverades", "i skolan var det", is as
   if nobody were named (1.1), until it is told who took something. Then only they had it, and only what
   they took: "Det fanns gurka och tomat, Elsa tog gurka" (gurka, Elsa), "I skolan var det gurka och tomat
   men Elsa åt inte tomaten" (gurka, Elsa: the others were not there). A meal at home is for all: "Till
   middag blev det ärtor, Nils åt bara majs" (ärtor to the others).

## 3. What was not eaten

1. After inte, ej, ingen, inget, inga, aldrig, varken … eller, vägrade, ratade, lämnade, slängde,
   spottade ut, plockade/petade/tog bort, hoppade över, struntade i, ville inte ha: not eaten, by those
   it is said of.
2. If they were given it before in the same text, it is taken from them again: "Alla åt gurka och tomat
   men Nils åt inte tomat", "Vi åt gurka och tomat. Nils ratade tomaten.", "Alla åt broccoli, Nils inte",
   "Alla åt broccoli men Nils vägrade". And the same no again: "Elsa ratade gurkan och det gjorde Nils
   också" (neither of them). So too with "som": "Mamma kokade broccoli som ingen åt" (nothing), "lök som
   Nils inte ville ha" (the others). What is said of one meal takes nothing from another: "Elsa åt gurka
   till lunch men inte till middag" (Elsa).
3. That ends where something else begins, and what comes then counts: "Nils åt ingen gurka, bara
   tomat", "Nils ville inte ha gurka, han åt tomat", "Nils lämnade gurkan och åt tomaten", "Elsa åt en
   macka utan smör, med gurka och paprika" (gurka, paprika), "Elsa åt sallad utan dressing och Nils åt
   gurka". But a list of what was not eaten is a list: "Nils åt inte lök, gurka eller majs" (nothing).
4. Some of it is enough. A bite counts: "smakade på broccolin men gillade den inte" (had it), "åt inte
   upp sin broccoli", "åt inte hela gurkan", "åt inte så mycket, bara lite gurka", "åt nästan
   ingenting, bara majs" (majs), "lämnade halva äpplet", "lämnade lite broccoli", "slängde äpplet efter
   en tugga", "orkade inte hela äpplet". So does whoever says how it tasted, "Elsa tyckte att okran var
   god", unless they would not have it. "Åt majsen och lämnade resten": the majs, and nothing else of
   what all of them had; "ratade gurkan och åt resten": all but the gurka. "Chilin var för stark för
   Nils": he had none.
   "Inte så mycket gurka som Elsa", "lika mycket som Elsa": both of them. But "mer gurka än Elsa" says
   nothing of Elsa, and "ingen åt mer gurka än Nils" nothing of the others.
5. "Inte A utan B", "B istället för A", "hellre B än A": B. "Inte bara A utan också B": both. "Det var
   inte Nils som åt gurkan utan Elsa": Elsa.
6. "Varken Elsa eller Nils åt gurka", "Ingen åt gurka", "Ingen av barnen åt gurka": nobody of them.
   "Ingen utom Elsa åt gurka", "Bara Elsa åt gurka", "Ingen mer än Elsa åt gurka": Elsa. "Inte ens Elsa
   åt gurkan": nor did she.
7. "Vägrade allt utom majs", "åt ingenting utom majs", "ville inte ha något annat än majs": majs, and
   only that.
8. Whoever has said no to something had none when "vi" or "alla" had it: "Nils ville inte ha broccolin,
   så den åt vi upp" (the others).
9. Whoever wanted something had it, unless something else is told: "Elsa ville ha en banan men fick ett
   äpple", "... men åt ett äpple" (äpple), "ville ha en banan men de var slut" (nothing). "Var sugen på" is
   the same. But what somebody wants now has not been had: "Nils är sugen på gurka", "Elsa önskar sig
   jordgubbar". Nor what is still to do, to ask or to see: "Köp gurka!", "Ät din gurka!", "Får jag en
   banan?", "Åt Nils gurkan?", "Om Nils äter gurka får han glass". "Vem åt gurkan? Nils!": Nils.
10. "Elsa åt majs men inte ärtor, Nils tvärtom": Nils had ärtor and no majs.
11. Whoever writes changes their mind: "Elsa åt gurka. Nej, det var Nils" (gurka, Nils), "Elsa åt gurka,
    nej förlåt, tomat" (tomat, Elsa).
12. "Nils var den enda som inte åt gurka", "den enda som inte åt gurka var Nils", "Nils var ensam om att
    inte äta gurka": all the others had it. "Elsa var den enda som åt gurka", "det enda Elsa åt var gurka":
    Elsa, and only that.
13. Yes and no: "Elsa: ja till gurka, nej till tomat", "gurka ja, tomat nej", "Nils sa nej till tomat men ja
    till gurka", "tackade nej till". The no reaches as far as the yes, and not over it.
14. "Alla åt kiwi men Nils är allergisk", "… Nils tål inte det", "… utom Nils som är allergisk": the others.
    "Nils är allergisk mot nötter, han fick banan": banan. By itself it is no meal. But "Elsa är allergisk
    men åt en ändå": she had it.
15. What was not eaten may come first: "Tomaten åt Nils inte" is "Nils åt inte tomaten", and "Alla åt gurka
    och tomat men tomaten åt Nils inte" takes it from him. So does "gurkan som mamma lagade åt Nils inte".
16. "Gurkan är orörd", "gurkan ligger kvar", "det som blev kvar var gurkan": not eaten. But "vi åt ärtor och
    det finns kvar till imorgon" (all), and who "lämnade inget", "lämnade inte en ärta" ate it all. So it is
    where "det blev ingen gurka över". "Gurkan åts upp av Nils": Nils.
17. To like something is to have had it, "Nils gillade gurkan", and not to like it is not: "är inte så
    förtjust i", "är trött på", "har svårt för", "är skeptisk till", "mår illa av".

## 4. Exceptions

1. "Alla utom Nils", "alla förutom Nils", "alla men inte Nils", "alla andra än Nils", "Tomat åt alla
   utom Nils": the others.
2. What is said next of the one who was excepted is about that one: "Alla åt gurka utom Nils som åt
   majs", "… utom Nils, han fick majs istället".
3. A new name after an exception begins anew: "Alla åt gurka utom Elsa, Nils åt tomat" (Nils had both).
4. "Bara", "endast", "enbart", "bara lite", "ville bara ha": of what all of them had at this meal,
   whoever it is said of had only that: "Alla åt gurka och tomat men Nils åt bara gurka". What belongs
   to another meal or another day stays: "Till lunch åt alla gurka. Till middag åt Nils bara majs." And
   of what somebody had been given: "Elsa fick gurka och majs och åt bara majsen" (majs).
5. "Till och med Nils", "t.o.m. Nils", "även Nils" is one of them, and no exception: "Alla åt broccoli - till
   och med Nils" (all of them).

## 5. The same again

"Nils också", "Nils oxå", "Nils med", "även Nils", "och det gjorde Nils med", "Nils samma", "Nils åt
samma sak", "Nils lika så", "Elsa åt en banan och Nils en halv", "Elsa åt två äpplen och Nils ett",
"Nils åt gurka precis som Elsa": the same sorts as what was just told. "Elsa åt majs och halva äpplet,
Nils åt resten": of that which there was a half of. "Samma som vanligt", "samma som i går" says nothing
that can be noted.

## 6. Lists and shorthand

"Elsa: gurka, tomat. Nils: majs" · "Elsa gurka, Nils majs" · "elsa gurka nils majs" (dictated, without
marks) · "Gurka: Elsa, Nils. Tomat: Pappa" · "Gurka (Elsa, Nils), tomat (Pappa)" · "gurka till Elsa,
tomat till Nils" · "gurka för Elsa" · "tomat åt alla" · "Elsa - gurka" · one per line, with or without
bullets · "Elsa o Nils", "Elsa å Nils", "Elsa & Nils", "Elsa/Nils" for och.

## 7. Meals and days

1. A new meal that names nobody ("Lunch: gurka och tomat", "Till middag blev det ärtor") starts anew
   with those who are ticked when several people have been told of one by one. When the whole text has
   been about one person it goes on about that one.
2. Days are given back in `days`: i går, igår, i förrgår, i måndags, på lördagen, förra tisdagen, "23/12",
   "den 23 december", "den 23:e", "den första januari", "2026-12-23", "för två dagar sedan", "dagen före
   nyårsafton", and the holidays, also those that move: julafton, långfredagen, midsommarafton. What is
   "från i går" was eaten today. "10-12 hallon" is no date, and "12.10" may be a time of the day.
3. "I helgen", "häromdagen", "förra veckan", "i julas" is another day than today, and it is not said which:
   it is given back in `when`, as it was written, and has to be asked about. What was eaten is read all the
   same. Not when it is said of something else than the meal: "Elsa har varit sjuk hela veckan. Nu åt hon
   gurka."
4. What is still to come has not been eaten: "på fredag blir det gurka", "nästa vecka äter vi majs". Nor
   has what is bought or made for then: "Vi köpte mango till imorgon", "Mamma bakade äppelpaj, den äter vi
   imorgon", "Pappa skar gurka som Nils ska ha i lunchlådan". But "soppa på morötter, den räcker till
   imorgon" was eaten today too.

## 8. Words

1. A form of a sort's name, and a name with a slip of the finger in it ("morrötter", "brocoli",
   "gurkka"), is that sort. But an ordinary Swedish word, a first name or another food that happens to
   be a letter or two away is never taken for it: badat, spelat, tomten, hallen, klassen, granen,
   handlar, Karin, Tomas.
2. Something made of a sort whose name the page does not know ("tomatsallad", "hallonsylt",
   "äppelkaka") is asked about, with the sort as a suggestion. So is what stands after "ny frukt:" and the
   like, "Ny frukt i dag: tamarillo", and then not which fruit it was.
3. Other food (bread, milk, fish, sweets), and everything else one tells of a day (what one did, where,
   when, how good it was) says nothing and is not asked about, as far as can be told.
4. A dish is given back as a dish, unless it is said what was in it: "tacos med majs och gurka" (majs,
   gurka; nothing is asked). One that is called by something in it has that in it too: "linssoppa med
   morot" (linser, morot).
5. "Sallad" is lettuce, also in "sallad med gurka". Not where it is said what it was made of: "sallad på
   rödkål och äpple" (rödkål, äpple). "Svamp" is champinjoner, unless the same mushrooms are called
   kantareller: "Vi stekte kantareller, men Nils ville inte ha svampen".
