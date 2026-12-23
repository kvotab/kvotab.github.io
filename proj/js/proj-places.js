/* ==========================================================================
   PLACES AND ADDRESSES BY NAME  (proj.html)

   What the box at the top (proj-find.js) looks for when its text is no
   position: a place in Wikidata, or an address in OpenStreetMap. The likelier
   of the two is asked first, and the other where that one has nothing or when
   the visitor asks for it; in Sweden, or anywhere when that is asked for. It
   is the one thing in the box that leaves the browser: the words, when Enter,
   Go or a line of the list is pressed, and never while typing.

   OpenStreetMap is asked by way of the Nominatim server that its foundation
   runs, which has rules (operations.osmfoundation.org/policies/nominatim):
   only when a visitor asks, and not as one types; at most one question a
   second, by all of a site's visitors together; no question asked again; and
   OpenStreetMap credited beside its answers. README.md in proj/ says what they
   ask of whoever runs the page.
   ========================================================================== */

var PLACE_SEARCH = 'https://www.wikidata.org/w/api.php';

/* Addresses are asked of the proxy in proxy/, which asks Nominatim for all of
   the site's visitors together. It answers the page at ADDRESS_PROXY_FOR and
   no copy of it: a copy asks Nominatim itself, as the page does too while
   ADDRESS_PROXY is empty. */
var ADDRESS_PROXY = 'https://kvot-address-search.kvotab.workers.dev/search';
var ADDRESS_PROXY_FOR = 'https://kvotab.se';
var ADDRESS_SEARCH = ADDRESS_PROXY && location.origin === ADDRESS_PROXY_FOR ? ADDRESS_PROXY : 'https://nominatim.openstreetmap.org/search';

/* In milliseconds: how long an answer is waited for, and the least there is
   between two questions to Nominatim. */
var SEARCH_WAIT = 12000;
var ADDRESS_PAUSE = 1100;

var LONGEST_NAME = 200;
var FINDS_SHOWN = 10;

/* The two that are asked, and the words about each. */
var SEARCHES = {
	place: { ask: ask_wikidata, other: 'address', from: 'Wikidata', what: 'place', one: 'One place', many: 'places',
		offer: 'Look for a place with this name' },
	address: { ask: ask_nominatim, other: 'place', from: 'OpenStreetMap', what: 'address', one: 'One match', many: 'matches',
		offer: 'Look for a street address' }
};

/* The answers there have been, by question, so that none is asked twice; the
   question on its way, which another one stops; and when Nominatim was asked
   last. */
var name_answers = {};
var name_question = null;
var nominatim_asked = -Infinity;

/* ── What the words look like ──────────────────────────────────────────── */

var POSTCODE_IN_WORDS = /(?:^|[\s,])(?:SE?[-\s])?[1-9]\d{2}\s?\d{2}(?!\d)/i;
var STREET_WORD = /(?:gatan|gata|vägen|väg|gränden|gränd|torget|torg|allén|allé|esplanaden|avenyn|\p{L}stigen|\p{L}stig)(?!\p{L})/iu;
var ROAD_NUMBER = /(?:^|\s)(?:riks|läns|europa)?väg\s+\d/i;

/* The house number in an address, such as 5 or 5 B; '' where there is none. A
   postcode is none, nor is the number of a road. */
function house_number_in(words) {
	if (ROAD_NUMBER.test(words)) return '';
	var m = /\p{L}[.']?\s+(\d{1,4}(?:\s?[a-zåäö])?)(?![\p{L}\d])/iu.exec(words.replace(POSTCODE_IN_WORDS, ' '));
	return m ? m[1] : '';
}

/* Whether words are sooner an address than the name of a place: they have a
   house number, a postcode, or a word that streets end in. */
function looks_like_address(words) {
	return house_number_in(words) !== '' || POSTCODE_IN_WORDS.test(words) || STREET_WORD.test(words);
}

/* ── Asking ────────────────────────────────────────────────────────────── */

function stop_asking() {
	if (name_question && name_question.stop) name_question.stop.abort();
	name_question = null;
}

function look_for(words) {
	if (words.length > LONGEST_NAME) find_say('That is too long to be the name of a place or an address.', true);
	else look_up(words, looks_like_address(words) ? ['address', 'place'] : ['place', 'address'], false);
}

/* Looks for words by kinds, 'place' and 'address' or one of them, in their
   order and until one has something. */
async function look_up(words, kinds, anywhere) {
	var question = name_question = {}, asked = [], finds = [];
	find_say('Looking for \u201c' + words + '\u201d\u2026');
	try {
		while (!finds.length && asked.length < kinds.length) {
			asked.push(kinds[asked.length]);
			finds = await finds_of(asked[asked.length - 1], words, anywhere, question);
			if (name_question !== question) return;
		}
		offer_finds(words, asked, anywhere, finds);
	} catch (err) {
		if (name_question !== question) return;	/* another question took its place */
		ignoreFailure('proj:places', err);
		find_say(no_answer_words(words, asked, anywhere), true);
		show_find_list(other_searches(words, asked, anywhere, false));
	} finally {
		if (name_question === question) name_question = null;
	}
}

async function finds_of(kind, words, anywhere, question) {
	var key = kind + (anywhere ? ' anywhere: ' : ' in Sweden: ') + words.toLowerCase();
	if (!name_answers[key]) {
		var stop = question.stop = new AbortController();
		var late = setTimeout(function () { stop.abort(new Error('no answer in time')); }, SEARCH_WAIT);
		try {
			name_answers[key] = await SEARCHES[kind].ask(words, anywhere, stop.signal);
		} finally {
			clearTimeout(late);
		}
	}
	return name_answers[key];
}

/*
  What is found, by either: [{ name, what, lat, lon, zoom }], the best first:
  its name, what tells it from others of that name, where it is, and how close
  the map goes. An address has its town and its text for the box too, and
  street where only the street was found and not the number.
*/

/* What is wide is looked at from further off than a town or a house. */
var WIDE_PLACE = /^(?:sjö|insjö|län|landskap|kommun|ö |ögrupp|älv|flod|nationalpark|hav|land |stat )/i;

/* Wikidata's items that have the words and a position (P625), those in
   Sweden (P17: Q34) unless anywhere, in the search's own order. */
async function ask_wikidata(name, anywhere, signal) {
	var words = name.replace(/["':|~*?\\]/g, ' ').replace(/\s+/g, ' ').trim();
	var query = new URLSearchParams({
		action: 'query', format: 'json', formatversion: '2', origin: '*',
		generator: 'search', gsrnamespace: '0', gsrlimit: '8',
		gsrsearch: words + ' haswbstatement:P625' + (anywhere ? '' : ' haswbstatement:P17=Q34'),
		prop: 'coordinates|entityterms', colimit: '50', wbetterms: 'label|description', wbetlanguage: 'sv'
	});
	var response = await fetch(PLACE_SEARCH + '?' + query, { signal: signal, credentials: 'omit' });
	if (!response.ok) throw new Error('Wikidata: HTTP ' + response.status);
	var answer = await response.json();
	if (answer.error) throw new Error('Wikidata: ' + answer.error.code);
	var pages = (answer.query && answer.query.pages) || [];
	return pages.sort(function (a, b) { return a.index - b.index; }).map(function (page) {
		/* The craters of the Moon have positions too. */
		var at = (page.coordinates || []).filter(function (c) { return (c.globe || 'earth') === 'earth' && on_earth(c.lat, c.lon); })[0];
		var terms = page.entityterms || {}, what = (terms.description && terms.description[0]) || '';
		return at && { name: (terms.label && terms.label[0]) || name, what: what, lat: at.lat, lon: at.lon, zoom: WIDE_PLACE.test(what) ? 9 : 13 };
	}).filter(Boolean);
}

/* OpenStreetMap's addresses and streets, and what else has the words, from
   Nominatim. As many as it gives are asked for, since a street comes in
   pieces (address_finds). A question given up while it waits for its turn is
   never sent: fetch sends nothing for a signal that has been given. */
async function ask_nominatim(words, anywhere, signal) {
	var wait = nominatim_asked + ADDRESS_PAUSE - performance.now();
	if (wait > 0) await new Promise(function (go) { setTimeout(go, wait); });
	nominatim_asked = performance.now();
	var query = new URLSearchParams({ q: words, format: 'jsonv2', addressdetails: '1', limit: '40', 'accept-language': 'sv' });
	if (!anywhere) query.set('countrycodes', 'se');
	var response = await fetch(ADDRESS_SEARCH + '?' + query, { signal: signal, credentials: 'omit' });
	if (!response.ok) throw new Error('Nominatim: HTTP ' + response.status);
	return address_finds(await response.json(), words);
}

/* ── Nominatim's answers ───────────────────────────────────────────────── */

/* Its answers as finds. A street is in as many pieces as it has on the map,
   a square is there as itself and as the streets about it, and a house again
   for every shop in it: each is one find, where the house itself is. */
function address_finds(answers, words) {
	var number = house_number_in(words), as_address = looks_like_address(words), finds = [], by_key = {};
	answers.forEach(function (answer) {
		var lat = Number(answer.lat), lon = Number(answer.lon);
		if (!on_earth(lat, lon)) return;
		var find = describe_address(answer, as_address), box = (answer.boundingbox || []).map(Number), before = by_key[find.key];
		find.lat = lat;
		find.lon = lon;
		find.shop = !!answer.name;
		if (before) {
			before.box = before.box.map(function (edge, i) { return i % 2 ? Math.max(edge, box[i]) : Math.min(edge, box[i]); });
			if (before.shop && !find.shop) Object.assign(before, find);
			return;
		}
		find.box = box;
		find.street = !!number && (answer.category === 'highway' || answer.type === 'square') && !(answer.address || {}).house_number && find.name.indexOf(number) < 0;
		/* A town is a point with a box about it that is larger than the town. */
		find.town_like = answer.category === 'place' && answer.place_rank > 16;
		by_key[find.key] = find;
		finds.push(find);
	});
	finds.forEach(function (find) { find.zoom = Math.max(find.town_like ? 13 : 0, zoom_to_see(find.box)); });
	return finds;
}

/* The name of one answer, what tells it from others of that name, its text for
   the box, and a key that is the same for what is one address. */
function describe_address(answer, as_address) {
	var a = answer.address || {}, shown = String(answer.display_name || '').split(', ');
	var town = a.city || a.town || a.village || a.hamlet || a.municipality || '';
	var street = a.road || a.square || (a.house_number ? a.hamlet || a.isolated_dwelling || a.farm || a.village || '' : '');
	if (a.house_number) street = (street + ' ' + a.house_number).trim();
	var name = (as_address && a.house_number ? street : answer.name || street) || shown[0];
	/* A region named after the town says nothing more. */
	var region = [a.municipality, a.county || a.state].filter(function (part) { return part && part !== name && !(town && part.indexOf(town) === 0); })[0];
	var parts = [
		street !== name && street,
		town !== name && ((answer.place_rank >= 28 && a.postcode ? a.postcode + ' ' : '') + town),
		region,
		a.country_code !== 'se' && a.country
	].filter(Boolean);
	return { name: name, what: parts.join(', ') || shown.slice(1).join(', '), town: town, text: name + (town && town !== name ? ', ' + town : ''),
		key: [name, street, town, a.municipality, a.country_code].join('|') };
}

/* How close the map can go and have all of a box in view: its south, north,
   west and east edge, in degrees. A degree of longitude is half one of
   latitude in Sweden, and the map is wider than it is high. */
function zoom_to_see(box) {
	var zoom = Math.floor(Math.log2(Math.min(280 / (box[1] - box[0]), 700 / (box[3] - box[2]))));
	return Number.isNaN(zoom) ? 15 : Math.max(4, Math.min(17, zoom));
}

/* ── What is said and offered ──────────────────────────────────────────── */

function offer_finds(words, asked, anywhere, finds) {
	var number = house_number_in(words), kind = asked[asked.length - 1];
	find_say(finds.length ? finds_words(words, kind, anywhere, finds) : nothing_words(words, asked, anywhere) + '.');
	var choices = finds.slice(0, FINDS_SHOWN).map(function (find) {
		return { name: find.name, what: (find.street ? 'the street, ' : '') + find.what, choose: function () {
			go_to(find.lat, find.lon, find.zoom);
			byId('find_text').value = find.text || find.name;
			find_say(find.name + (find.what ? ', ' + find.what : '') + ': ' + find.lat.toFixed(5) + ', ' + find.lon.toFixed(5) + '.' +
				(find.street ? ' That is a point on the street: OpenStreetMap does not have number ' + number + '.' : ''));
		} };
	}).concat(other_searches(words, asked, anywhere, finds.length > 0));
	show_find_list(choices, finds.length > 0 && kind === 'address');
	/* Enter again takes the first, and the arrow keys go through the rest; but
	   a keyboard put to work elsewhere while the answer came stays there. */
	var at = document.activeElement;
	var elsewhere = at && at.matches('a, button, input, select, textarea, [tabindex="0"]') && !at.closest('.find');
	if (choices.length && !elsewhere) byId('find_results').querySelector('button').focus();
}

/* The last lines of the list: the search that has not been asked, and both of
   them, or the one that found something, outside Sweden. */
function other_searches(words, asked, anywhere, found) {
	var kind = asked[asked.length - 1], other = SEARCHES[kind].other, choices = [];
	if (asked.indexOf(other) < 0) {
		choices.push({ name: SEARCHES[other].offer, what: 'in ' + SEARCHES[other].from, more: true, choose: function () { look_up(words, [other], anywhere); } });
	}
	if (!anywhere) {
		choices.push({ name: 'Look outside Sweden too', more: true, choose: function () { look_up(words, found ? [kind] : asked, true); } });
	}
	return choices;
}

function finds_words(words, kind, anywhere, finds) {
	var search = SEARCHES[kind], more = finds.length > FINDS_SHOWN, one = finds.length === 1;
	var streets = finds.every(function (find) { return find.street; });
	/* An address without its town is found in some of the towns that have it. */
	var in_a_town = kind === 'place' || !looks_like_address(words) || POSTCODE_IN_WORDS.test(words) || finds.some(function (find) {
		return find.town && words.toLowerCase().indexOf(find.town.replace(/ kommun$/, '').toLowerCase()) >= 0;
	});
	return (one ? search.one : (more ? 'The first ' + FINDS_SHOWN : finds.length) + ' ' + search.many) + (anywhere ? '' : ' in Sweden') +
		', from ' + search.from + (streets ? (one ? ': the street' : ': streets with this name') + ', but not number ' + house_number_in(words) : '') + '.' +
		(more ? ' Write the town as well to find the right one.' : in_a_town ? '' : ' For another town, write its name as well.');
}

function nothing_words(words, asked, anywhere) {
	return (asked.length > 1 ? 'Neither a place nor an address' : 'No ' + SEARCHES[asked[0]].what) + (anywhere ? '' : ' in Sweden') +
		' was found for \u201c' + words + '\u201d';
}

/* The last one asked did not answer; one before it had nothing. */
function no_answer_words(words, asked, anywhere) {
	var silent = 'he search for ' + (asked[asked.length - 1] === 'address' ? 'addresses' : 'places') + ' does not answer right now. ' +
		'Try again in a while; coordinates and links need no search.';
	return asked.length > 1 ? nothing_words(words, asked.slice(0, 1), anywhere) + ', and t' + silent : 'T' + silent;
}
