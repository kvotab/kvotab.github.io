/* What test-webkit.py runs in proj.html in Safari's engine: the body of an
   async function, which goes through the page once and gives back its checks
   as JSON, [what it is, what it came to, what it should be] each. Nothing is
   given a length of time to happen in: until() asks again until a thing is
   so. */
const checks = [], errors = [];
const $ = id => document.getElementById(id);
const value = id => $(id).value;
const text = id => $(id).textContent;

addEventListener('error', e => errors.push(String(e.message)));
addEventListener('unhandledrejection', e => errors.push('rejected: ' + e.reason));
const say = console.error;
console.error = (...a) => { errors.push(a.map(String).join(' ')); say.apply(console, a); };

/* What f gives once it is something, or what it gives when the time is out. */
async function until(f, seconds = 30) {
	const end = Date.now() + 1000 * seconds;
	for (;;) {
		const got = await f();
		if (got || Date.now() > end) return got;
		await new Promise(done => setTimeout(done, 30));
	}
}
function check(what, got, want = true) {
	/* As it is after JSON, which is how it is given back. */
	checks.push([what, got === undefined ? null : got, want]);
}
async function becomes(what, f, want = true) {
	await until(() => JSON.stringify(f()) === JSON.stringify(want));
	check(what, f(), want);
}
/* The map at rest for three frames. */
const at_rest = () => until(async () => {
	for (let n = 0; n < 3; n++) {
		await new Promise(requestAnimationFrame);
		if (view_wanted || zoom_wanted !== null || map_waking || map_zooming || map._panAnim && map._panAnim._inProgress) return false;
	}
	return true;
});

/* Hands. */
function typed(e, what, kind = 'insertText') {
	e.focus();
	e.value = what;
	e.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: kind, data: what }));
}
function pasted(e, what) {
	e.focus();
	e.select();
	const data = new DataTransfer();
	data.setData('text/plain', what);
	if (e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))) typed(e, what, 'insertFromPaste');
}
function key(e, which) {
	e.dispatchEvent(new KeyboardEvent('keydown', { key: which, bubbles: true, cancelable: true }));
}
function chosen(id, which) {
	$(id).value = which;
	$(id).dispatchEvent(new Event('change', { bubbles: true }));
}
function asked(what) {
	typed($('find_text'), what);
	key($('find_text'), 'Enter');
}

/* As it opens. */
check('the map is made', !!await until(() => window.map));
check('the page opens at its place', [value('lat_dd'), value('x_rt90'), value('n_sweref99')], ['59.329323', '6580911.174', '6580745.518']);
await at_rest();
check('the map has its pictures', await until(() => document.querySelectorAll('#coord-map img.leaflet-tile-loaded').length > 3));
check('nothing is wider than the window', document.documentElement.scrollWidth <= document.documentElement.clientWidth);
if (innerWidth < 700) {
	const fields = [...document.querySelectorAll('.proj-container :is(input, select, textarea)')].filter(e => e.checkVisibility() && e.type !== 'checkbox');
	check('no field that makes a phone zoom in', [fields.length > 12, fields.filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id)], [true, []]);
}

/* The box, and the fields. */
asked('57.70887, 11.97456');
check('a position in the box', [value('lat_dd'), value('long_dd')], ['57.708870', '11.974560']);
await at_rest();
check('... and the map there', map.getCenter().distanceTo([57.70887, 11.97456]) < 1);
asked('https://www.google.com/maps/@59.8586,17.6389,14z');
check('a link to a map', value('lat_dd'), '59.858600');
const rows = () => [...document.querySelectorAll('#find_results li')].map(e => e.innerText.replace(/\s+/g, ' ').trim());
asked('Gränna');
await becomes('a place by its name', rows, ['Gränna tätort i Jönköpings kommun', 'Look for a street address in OpenStreetMap', 'Look outside Sweden too']);
document.querySelector('#find_results button').click();
check('... gone to', [value('lat_dd'), value('long_dd')], ['58.020000', '14.470000']);
asked('Storgatan 5, Provköping');
await becomes('an address, and whom it is from', rows, ['Storgatan 5 123 45 Provköping, Provs län', 'Look for a place with this name in Wikidata', 'Look outside Sweden too', '© OpenStreetMap contributors']);
document.querySelector('#find_results button').click();
check('... gone to', [value('lat_dd'), value('long_dd'), value('find_text')], ['60.000000', '15.000000', 'Storgatan 5, Provköping']);
pasted($('lat_dd'), 'N 59° 19\' 45.56" E 18° 4\' 6.89"');
check('a pair pasted into a field', [latitude.toFixed(4), longitude.toFixed(4)], ['59.3293', '18.0686']);
typed($('x_rt90'), '6 404 685,5');
typed($('y_rt90'), '1271719');
check('typed in RT 90, with blanks and a comma', [latitude.toFixed(2), longitude.toFixed(2)], ['57.71', '11.97']);
$('y_rt90').blur();
typed($('lat_dd'), '59,3x');
$('long_dd').focus();
check('a field left with what is no latitude: it stays, and why is said', [value('lat_dd'), $('lat_dd').getAttribute('aria-invalid'), text('find_status')],
	['59,3x', 'true', 'Latitude "59,3x" cannot be read.']);
typed($('lat_dd'), '57 42 32');
$('long_dd').focus();
check('... another notation than its own is read then', [value('lat_dd'), $('lat_dd').getAttribute('aria-invalid')], ['57.708889', null]);

/* The map. */
await at_rest();
const zoom = map.getZoom(), plus = document.querySelector('[data-on-click="map_zoom_in"]');
plus.click();
plus.click();
plus.click();
await at_rest();
check('Zoom in three times at once', map.getZoom() - zoom, 3);
map.setZoom(map.getZoom() - 1);
go_to(59.6, 18.6, 11);
await at_rest();
check('a place asked for as the map zooms', [map.getZoom(), map.getCenter().distanceTo([59.6, 18.6]) < 100], [11, true]);
document.querySelector('#sweref99 .zone-row .btn').click();
await at_rest();
check('Whole zone', map.getBounds().contains(zone_layers.sweref99.getBounds()));
document.querySelector('#rt90 .btn-link').click();
check('Use it: the local zone', value('proj_rt90'), 'rt90_0.0_gon_v');

/* A menu, where it opens and by keyboard. */
const menu = $('open_menu'), opener = document.querySelector('[popovertarget="open_menu"]');
opener.scrollIntoView({ block: 'center', behavior: 'instant' });
opener.click();
await becomes('Open in opens, in the window and right under its button, or over it', () => {
	const m = menu.getBoundingClientRect(), b = opener.getBoundingClientRect(), under = m.top - b.bottom, over = b.top - m.bottom;
	return [menu.matches(':popover-open'), m.left >= 0 && m.right <= innerWidth && m.top >= 0 && m.bottom <= innerHeight,
		under >= 0 && under < 8 || over >= 0 && over < 8, m.left < b.right && m.right > b.left];
}, [true, true, true, true]);
await becomes('... the keyboard on its first choice', () => document.activeElement.textContent, 'Google Maps');
key(document.activeElement, 'ArrowDown');
check('... and down', document.activeElement.textContent, 'OpenStreetMap');
menu.hidePopover();

/* The list. */
const LIST = 'Namn;Nord;Öst;Djup\nA1;6580911;1628831;12\nB2;6404685;1271719;7\nC3;trettio;1500000;9\nHavet;6100000;1100000;30\nÄngelholm;6236000;1315000;3\n';
chosen('bulk_from', 'rt90_2.5_gon_v');
pasted($('bulk_input'), LIST);
check('a list is converted as it is pasted', [text('import_status'), text('bulk_status')],
	['5 rows, split by semicolons, under a header.', '4 of 5 rows converted, 1 error.']);
check('... as text', text('bulk_output').split('\n').slice(0, 2), ['6580745\t674570', '6400323\t319755']);
check('... with its lines numbered, its columns marked and its table', [text('bulk_lines').trim().split('\n').length,
	[...document.querySelectorAll('#import_preview th[data-role]')].map(th => th.dataset.role), $('results_table').tBodies[0].rows.length],
	[7, ['Name', 'X', 'Y'], 5]);
await at_rest();
check('... and as pins', document.querySelectorAll('#coord-map .bulk-pin').length, 4);

/* Saved as each kind of file, by a stand-in for the browser's own saving, and
   opened again. */
const files = [];
const make = URL.createObjectURL, press = HTMLAnchorElement.prototype.click;
for (const kind of ['csv', 'xlsx', 'geojson', 'kml', 'gpx']) {
	let kept = null, name = '';
	URL.createObjectURL = blob => { kept = blob; return 'blob:none'; };
	HTMLAnchorElement.prototype.click = function () { name = this.download; };
	document.querySelector(`#save_menu [data-kind="${kind}"]`).click();
	await until(() => kept && name);
	files.push(new File([kept || ''], name));
}
URL.createObjectURL = make;
HTMLAnchorElement.prototype.click = press;
check('saved as each kind', files.map(f => [f.name.split('.').pop(), f.size > 100]),
	[['csv', true], ['xlsx', true], ['geojson', true], ['kml', true], ['gpx', true]]);
/* As Excel in Sweden writes it: a byte a letter. */
files.push(new File([Uint8Array.from('Namn;Nord;Öst\r\nÄngelholm;6236000;1315000\r\n', c => c.charCodeAt(0))], 'excel.csv'));
for (const file of files) {
	typed($('bulk_input'), '');
	await until(() => bulkResults.length === 0);
	if (file.name === 'excel.csv') chosen('bulk_from', 'rt90_2.5_gon_v');
	await bulkReadFile(file);
	await until(() => bulkResults.length > 0);
	check(`${file.name} opened`, [bulkResults.filter(r => r.status !== 'error').length, value('bulk_input').includes('Ängelholm')],
		[file.name === 'excel.csv' ? 1 : 4, true]);
}

/* A long one, in the worker. */
let long = '';
for (let i = 0; i < 6000; i++) long += `${6200000 + i * 150} ${1400000 + i * 20}\n`;
chosen('bulk_from', 'rt90_2.5_gon_v');
pasted($('bulk_input'), long);
check('a long list waits for Convert', text('bulk_status'), 'Press Convert for a list of over 2,000 rows.');
let workers = 0;
window.Worker = class extends Worker { constructor(...a) { super(...a); workers++; } };
$('bulk_convert').click();
await becomes('... and is converted in a worker', () => [text('bulk_status'), workers], ['6,000 of 6,000 rows converted; the map shows the first 2,000.', 1]);
$('bulk_clear').click();
check('Clear', [value('bulk_input'), text('bulk_output')], ['', '']);

/* What an (i) opens. */
document.querySelector('[data-info-key="rt90"] button').click();
await becomes('an (i) opens its panel', () => {
	const panel = document.querySelector('.info-panel');
	return !!panel && panel.checkVisibility() && panel.textContent.length > 200;
});
document.querySelector('.info-panel button[aria-label]').click();

$('run_self_tests').click();
await becomes('the page\'s own tests', () => text('test_summary'), '7 of 7 tests passed.');
check('no errors', errors, []);

/* For the picture: the page with a list, from its top. */
pasted($('bulk_input'), LIST);
await at_rest();
scrollTo(0, 0);
await new Promise(requestAnimationFrame);
return JSON.stringify(checks);
