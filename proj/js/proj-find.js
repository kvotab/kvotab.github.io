/* ==========================================================================
   THE BOX AT THE TOP  (proj.html)

   One field for a position in any form: a pair of coordinates, a link to a
   map, the name of a place or an address. What it holds is read by
   read_position() in proj-read.js. A position pasted is gone to at once; one
   being typed is said under the field as it would be read, and gone to with
   Enter. Text that is no position is a name or an address, and Enter looks
   for it: proj-places.js.

   The list under the field has places and addresses to choose from, the local
   zones that a pair could be in, or the offer to take several lines pasted as
   a list. byId(), set_lat_long() and the grids chosen are in proj.js.
   ========================================================================== */

/* The line under the field; as_error for what went wrong. */
function find_say(text, as_error) {
	var line = byId('find_status');
	/* The same words again are not read out again. */
	if (line.textContent !== text) line.textContent = text;
	line.classList.toggle('error', !!as_error);
}

/* The page gone to a position: in its fields, and in the middle of the map,
   which keeps its zoom if that is close enough to see the place. */
function go_to(lat, lon, zoom) {
	set_lat_long(lat, lon);
	map_set_view(lat, lon, zoom || Math.max(map_zoom() || 0, PLACE_ZOOM));
}

/* What read_position() made of a text, taken for the page's position. A pair
   in a local zone chooses the zone, so that the panel has the pair as given. */
function take_reading(found) {
	if (found.projection && !grid_params(found.projection).national) choose_zone(found.projection);
	go_to(found.lat, found.lon);
	find_say(reading_words(found));
}

function reading_words(found) {
	var words;
	if (found.source === 'grid') {
		var names = found.projection ? axis_names(found.projection) : ['N', 'E'];
		words = (found.link ? 'From the link, in ' : 'Read as ') + found.name + ': ' +
			names[0] + ' ' + found.pair[0] + ', ' + names[1] + ' ' + found.pair[1] + '.';
	} else {
		words = (found.source === 'link' ? 'From the link: latitude ' : found.swapped ? 'Read as longitude and latitude, in that order: latitude '
			: 'Read as latitude ') + found.lat.toFixed(6) + ', longitude ' + found.lon.toFixed(6) + '.';
	}
	return words + (in_sweden(found.lat, found.lon) ? '' : ' That is outside Sweden.');
}

/* ── The field ─────────────────────────────────────────────────────────── */

function find_typed(event, input) {
	no_more_answers();
	close_find_list();
	var found = read_position(input.value, chosen_grids());
	if (was_pasted(event)) take_text(input.value, found);
	else find_say(found && found.lat !== undefined ? reading_words(found) + ' Press Enter to go there.' : '');
}

function find_key(event, input) {
	var first = byId('find_results').querySelector('button');
	if (event.key === 'Enter' && !event.isComposing) {
		event.preventDefault();
		find_go();
	} else if (event.key === 'ArrowDown' && first) {
		event.preventDefault();
		first.focus();
	} else if (event.key === 'Escape' && first) {
		event.preventDefault();
		close_find_list();
	}
}

/* Enter, or Go. */
function find_go() {
	var text = byId('find_text').value.trim();
	no_more_answers();
	close_find_list();
	if (!text) {
		find_say('Paste coordinates or a link to a map here, or type the name of a place or an address.');
		byId('find_text').focus();
		return;
	}
	var found = read_position(text, chosen_grids());
	if (found) take_text(text, found);
	else look_for(text);
}

/* A text read: gone to, chosen among, said to be wrong; or a name or an
   address, which is not looked for before Enter. */
function take_text(text, found) {
	if (!found) find_say(!/\S/.test(text) ? '' : looks_like_address(text) ? 'Press Enter to look for this address.' : 'Press Enter to look for a place with this name.');
	else if (found.error) find_say(found.error, true);
	else if (found.choose) offer_zones(found);
	else take_reading(found);
}

/* Several lines of points pasted, and not one position, are offered as a
   list. */
function find_pasted(event) {
	var text = event.clipboardData ? event.clipboardData.getData('text/plain') : '';
	var found = read_position(text, chosen_grids());
	if (!looks_like_a_list(text) || (found && !found.error)) return;
	var lines = text.split(/\r?\n/).filter(isDataLine).length;
	event.preventDefault();
	find_say('That is ' + lines.toLocaleString('en') + ' lines.');
	show_find_list([{ name: 'Take them as a list of points', what: 'and convert them all, further down', choose: function () {
		bulkTakeText(text);
	} }]);
}

/* ── The list under it ─────────────────────────────────────────────────── */

/* Choices under the field: [{ name, what, choose, more }]; more is for the
   searches that go further, which stand apart from what was found. credit is
   true where that comes from OpenStreetMap, which is credited under them. */
function show_find_list(choices, credit) {
	var list = byId('find_results');
	list.textContent = '';
	choices.forEach(function (choice) {
		var button = document.createElement('button'), name = document.createElement('b'), what = document.createElement('span');
		button.type = 'button';
		name.textContent = choice.name;
		what.textContent = choice.what || '';
		button.append(name, ' ', what);
		button.addEventListener('click', function () {
			close_find_list();
			choice.choose();
		});
		var item = document.createElement('li');
		if (choice.more) item.className = 'find-more';
		item.append(button);
		list.append(item);
	});
	if (credit) {
		var line = document.createElement('li'), link = document.createElement('a');
		line.className = 'find-credit';
		link.href = 'https://www.openstreetmap.org/copyright';
		link.target = '_blank';
		link.rel = 'noopener noreferrer';
		link.textContent = 'OpenStreetMap contributors';
		line.append('\u00a9 ', link);
		list.append(line);
	}
	list.hidden = !choices.length;
}

function close_find_list() {
	var list = byId('find_results');
	list.hidden = true;
	list.textContent = '';
}

/* The arrow keys in the list; up from its first choice, and Escape, go back
   to the field. */
function find_list_key(event) {
	var buttons = Array.from(byId('find_results').querySelectorAll('button')), at = buttons.indexOf(document.activeElement);
	if (event.key === 'ArrowDown' && at < buttons.length - 1) buttons[at + 1].focus();
	else if (event.key === 'ArrowUp' && at > 0) buttons[at - 1].focus();
	else if (event.key === 'ArrowUp' || event.key === 'Escape') {
		byId('find_text').focus();
		if (event.key === 'Escape') close_find_list();
	} else return;
	event.preventDefault();
}

/* A pair that is a place in several of the local zones. */
function offer_zones(found) {
	find_say('These numbers are a place in ' + found.choose.length + ' local zones. Which zone are they from?');
	show_find_list(found.choose.map(function (zone) {
		return { name: grid_name(zone.projection), what: zone.lat.toFixed(4) + ', ' + zone.lon.toFixed(4), choose: function () {
			take_reading({ lat: zone.lat, lon: zone.lon, source: 'grid', name: grid_name(zone.projection),
				projection: zone.projection, pair: found.pair });
		} };
	}));
}

/* ── Start ─────────────────────────────────────────────────────────────── */

/* The / key goes to the field from anywhere but where text is typed, out of
   an open menu too. A press outside the box shuts its list, and so does the
   keyboard as it leaves the box: the list lies over what comes next. */
var TEXT_IS_TYPED = 'input:not([type="checkbox"], [type="radio"], [type="button"], [type="file"], [type="range"]), textarea, [contenteditable]';

function init_find() {
	byId('find_text').addEventListener('paste', find_pasted);
	document.addEventListener('keydown', function (event) {
		if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
		if (event.target.closest && event.target.closest(TEXT_IS_TYPED)) return;
		event.preventDefault();
		if ('popover' in HTMLElement.prototype) document.querySelectorAll('.menu:popover-open').forEach(function (menu) { menu.hidePopover(); });
		byId('find_text').focus();
		byId('find_text').select();
	});
	document.addEventListener('pointerdown', function (event) {
		if (!event.target.closest || !event.target.closest('.find')) close_find_list();
	});
	document.querySelector('.find').addEventListener('focusout', function (event) {
		if (event.relatedTarget && !event.relatedTarget.closest('.find')) close_find_list();
	});
}
