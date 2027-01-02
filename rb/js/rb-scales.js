/* ==========================================================================
   UNITS, SCALES, DATES AND PACKED NUMBERS

   What a file says of a dataset beside its values, and which part of an
   array is looked at:

     units      what the values are in: `unit`, or `units` as NetCDF and the
                climate and forecast conventions (CF) have it; and what they
                are of, `long_name`
     scales     the dataset along each dimension -- latitudes, depths, times --
                attached to it as HDF5's dimension scales, as NetCDF-4 and h5py
                write them, and the readers here too (easWriteHdf5)
     dates      numbers that count from a day: "days since 1970-01-01", in the
                calendar they are said to count by
     packing    whole numbers that stand for others by `scale_factor` and
                `add_offset`, and the one that stands for none, `_FillValue`
     the view   of an array of three dimensions or more, which two are the rows
                and the columns, and the place in each of the others: the same
                for the chart and for the table of values under it

   Everything here comes from a file, so what is made of it is text: chartText
   where a chart takes it, and textContent on the page.

   Nothing here runs at load time; the file holds declarations only.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/* ── units and names ──────────────────────────────────────────────────── */

/** The names an attribute with a unit goes by. */
const UNIT_NAMES = Object.freeze(['unit', 'units', 'Unit', 'Units']);

/**
 * The unit some attributes say.
 *
 * @param {...function(string): *} reads - What an attribute says by its name, one after another until one has a unit
 * @returns {*} The attribute's value; undefined where none has one, or where it
 *   is the 1 that CF gives what has no unit
 */
function unitFrom(...reads) {
  for (const read of reads) {
    for (const name of UNIT_NAMES) {
      const unit = read(name);
      if (unit !== undefined && unit !== null) return String(unit).trim() === '1' ? undefined : unit;
    }
  }
  return undefined;
}

/**
 * What a dataset's values are in: its own unit, or its group's (getAttrOrGroup).
 *
 * @param {Object} node - h5wasm Dataset or Group, or one of a lazy file
 * @returns {*} As unitFrom has it
 */
function unitOf(node) {
  return unitFrom(name => getAttr(node, name), name => getAttrOrGroup(node, name));
}

/** What a dataset says itself that its values are in: of a time, whose group's unit is that of the series beside it. */
function ownUnitOf(node) {
  return unitFrom(name => getAttr(node, name));
}

/** The symbols CF's writers have for degrees, and how a chart writes them. */
const DEGREE_UNITS = [
  [/^degrees?_?(?:north|N)$/, '°N'], [/^degrees?_?(?:east|E)$/, '°E'], [/^degrees?_?(?:west|W)$/, '°W'], [/^degrees?_?(?:south|S)$/, '°S'],
  [/^(?:degC|deg_C|degrees?_?C|degrees?_Celsius|[Cc]elsius)$/, '°C'], [/^(?:degrees?|arc_?degrees?)$/, '°'],
];

/** The symbols that a figure after them raises: m2 is a square metre, but CO2 is not a square of anything. */
const RAISED_UNITS = /^(?:[munpkcdhM]?m|[munpkM]?s|[munpkM]?g|K|[munpkM]?mol|h|d|day|yr|year|a)$/;

/**
 * A unit as a chart's axis has it, as markup for Plotly: CF's "W m-2" with its
 * exponents raised, degrees_north as °N; any other as the file has it, where
 * m<sup>2</sup> is raised too.
 *
 * @param {*} unit
 * @returns {string}
 */
function unitMarkup(unit) {
  const text = String(unit).trim();
  const degrees = DEGREE_UNITS.find(([is]) => is.test(text));
  if (degrees) return degrees[1];
  const parts = text.split(/[\s.·*]+/);
  const raised = parts.map(part => {
    const m = /^([A-Za-zµ]+)\^?([-−+]?\d{1,2})$/.exec(part);
    if (m && (/^[-−]/.test(m[2]) || RAISED_UNITS.test(m[1]))) return `${m[1]}<sup>${m[2].replace('-', '−').replace('+', '')}</sup>`;
    return /^[A-Za-zµ%°]+$/.test(part) ? part : null;
  });
  return raised.every(Boolean) && raised.some(part => part.includes('<sup>')) ? raised.join(' ') : text;
}

/** A unit after a number, in plain text: 60.5°N, 850 hPa. */
function unitAfter(unit) {
  if (unit === undefined || unit === null || String(unit).trim() === '') return '';
  const degrees = DEGREE_UNITS.find(([is]) => is.test(String(unit).trim()));
  return degrees ? (degrees[1] === '°C' ? ' °C' : degrees[1]) : ` ${String(unit).trim()}`;
}

/** A number with what it is in after it, in plain text: 850 hPa, 60.5°N, 60.5°S where that is below zero, and 0°. */
function numberWithUnit(value, unit) {
  const after = unitAfter(unit);
  const other = { '°N': '°S', '°E': '°W' }[after];
  return other && value <= 0 ? valuesShort(Math.abs(value)) + (value ? other : '°') : valuesShort(value) + after;
}

/** The longest name of what a dataset is of that a chart's axis has room for. */
const AXIS_NAME_MAX = 60;

/**
 * What a dataset is of: its `long_name`, or its `standard_name` in words, or
 * the name it has in the file.
 *
 * @param {Object} node - The dataset
 * @param {string} name - The name it has in the file
 * @returns {string} Plain text
 */
function saidNameOf(node, name) {
  for (const [attribute, words] of [['long_name', s => s], ['standard_name', s => s.replace(/_/g, ' ')]]) {
    const said = getAttr(node, attribute);
    if (typeof said === 'string' && said.trim() && said.trim().length <= AXIS_NAME_MAX) return words(said.trim());
  }
  return name;
}

/**
 * The title of an axis, or of a scale of colours, that has a dataset's values:
 * what they are of and what they are in, "Air temperature (K)". The dataset's
 * unit is left out where its numbers are drawn as dates.
 *
 * @param {Object} node - The dataset
 * @param {string} name - The name it has in the file
 * @param {boolean} [dates]
 * @returns {string} Markup for Plotly
 */
function axisTitleOf(node, name, dates = false) {
  const unit = dates ? '' : unitOf(node);
  const said = unit === undefined || unit === null || String(unit).trim() === '' ? '' : ` (${unitMarkup(unit)})`;
  return chartText(saidNameOf(node, name)) + said;
}


/* ── dates ────────────────────────────────────────────────────────────── */

/** What a step of a time is, in milliseconds, by the words for it. */
const TIME_STEPS = [
  [/^(?:microseconds?|microsecs?|[uµ]s)$/i, 1e-3], [/^(?:milliseconds?|millisecs?|msecs?|ms)$/i, 1],
  [/^(?:seconds?|secs?|s)$/i, 1000], [/^(?:minutes?|mins?)$/i, 60000], [/^(?:hours?|hrs?|h)$/i, 3600000],
  [/^(?:days?|d)$/i, 86400000], [/^weeks?$/i, 604800000],
];
const DAY_MS = 86400000;

/** The days from 1 March of the year 0 to a date, every fourth year a leap year, but for those that `leaps` takes away. */
function daysOf(year, month, day, leaps) {
  const y = month <= 2 ? year - 1 : year;
  return y * 365 + Math.floor(y / 4) - leaps(y) + Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
}

/** The days from 1970-01-01 to a date of the calendar in use, reckoned backwards too. */
function gregorianDays(year, month, day) {
  return daysOf(year, month, day, y => Math.floor(y / 100) - Math.floor(y / 400)) - 719468;
}

/** The same to a date of the calendar before it, whose 5 October 1582 was the new one's 15th. */
function julianDays(year, month, day) {
  return daysOf(year, month, day, () => 0) - 719470;
}

/** The days before each month of a year without a leap day. */
const MONTHS_FROM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];

/**
 * How numbers that count from a day become dates.
 *
 * @param {*} units - "days since 1970-01-01 00:00:00", as CF writes it
 * @param {*} [calendar] - CF's name of the calendar they count by; none: the one in use
 * @returns {(function(number): number)|null} A number as milliseconds from the
 *   beginning of 1970, UTC; null where they are no dates, or count by a
 *   calendar with days that ours has not: those stay numbers
 */
function dateClock(units, calendar) {
  if (typeof units !== 'string') return null;
  const said = /^\s*(\S+)\s+since\s+([+-]?\d{1,4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2})(?::(\d{1,2})(?::(\d{1,2}(?:\.\d*)?))?)?)?\s*(Z|UTC|GMT|[+-]\d{1,2}(?::?\d{2})?)?\s*$/i.exec(units);
  const step = said && (TIME_STEPS.find(([is]) => is.test(said[1])) || [])[1];
  if (!step) return null;
  const [year, month, day] = [said[2], said[3], said[4]].map(Number);
  const [hour, minute, second] = [said[5], said[6], said[7]].map(x => Number(x || 0));
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 24 || minute > 59 || second >= 61) return null;
  let clock = ((hour * 60 + minute) * 60 + second) * 1000;
  const zone = /^([+-])(\d{1,2}):?(\d{2})?$/.exec(said[8] || '');
  if (zone) clock -= (zone[1] === '-' ? -1 : 1) * (Number(zone[2]) * 60 + Number(zone[3] || 0)) * 60000;

  const by = typeof calendar === 'string' && calendar.trim() ? calendar.trim().toLowerCase() : 'standard';
  if (by === 'noleap' || by === '365_day') {
    const first = year * 365 + MONTHS_FROM[month - 1] + day - 1;
    return (n) => {
      const days = first + (n * step + clock) / DAY_MS;
      const whole = Math.floor(days);
      if (!Number.isFinite(whole)) return NaN;
      const of = Math.floor(whole / 365);
      const at = whole - of * 365;
      const m = MONTHS_FROM.findIndex((from, i) => at >= from && at < MONTHS_FROM[i + 1]);
      return Math.round((gregorianDays(of, m + 1, at - MONTHS_FROM[m] + 1) + days - whole) * DAY_MS);
    };
  }
  const old = ['standard', 'gregorian'].includes(by) && (year < 1582 || (year === 1582 && (month < 10 || (month === 10 && day < 15))));
  if (!old && !['standard', 'gregorian', 'proleptic_gregorian'].includes(by)) return null;
  const first = (old ? julianDays(year, month, day) : gregorianDays(year, month, day)) * DAY_MS + clock;
  return (n) => {
    const at = Math.round(first + n * step);
    // (within the dates a browser has)
    return Math.abs(at) <= 8.64e15 ? at : NaN;
  };
}

/** The dates in some milliseconds, all written as the one that needs most: 2000-03-01, or with its time. */
function dateWriter(values) {
  let to = 10;
  for (const ms of values) {
    if (!Number.isFinite(ms)) continue;
    if (ms % 1000) { to = 23; break; }
    if (ms % 60000) to = Math.max(to, 19);
    else if (ms % DAY_MS) to = Math.max(to, 16);
  }
  return (ms) => {
    if (!Number.isFinite(ms)) return '';
    const text = new Date(ms).toISOString();
    const more = text.length - 24;   // (a year before 0 or after 9999 has a sign and six figures)
    return text.slice(0, to + more).replace('T', ' ');
  };
}


/* ── packed numbers ───────────────────────────────────────────────────── */

/** An attribute's one number, or its numbers; none where it is something else. */
function attributeNumbers(node, name) {
  const value = getAttr(node, name);
  if (typeof value === 'number' || typeof value === 'bigint') return [Number(value)];
  return ArrayBuffer.isView(value) ? Array.from(value, Number) : [];
}

/**
 * How a dataset's numbers are packed, as CF has it.
 *
 * @param {Object} node - The dataset
 * @returns {{scale: number, offset: number, none: number[], unsigned: boolean}|null}
 *   Null where they are as they are stored
 */
function packingOf(node) {
  if (!node || !node.attrs || !isRealNumbers(node)) return null;
  const [scale = 1] = attributeNumbers(node, 'scale_factor');
  const [offset = 0] = attributeNumbers(node, 'add_offset');
  const none = [...new Set([...attributeNumbers(node, '_FillValue'), ...attributeNumbers(node, 'missing_value')])].filter(Number.isFinite);
  const unsigned = String(getAttr(node, '_Unsigned')).toLowerCase() === 'true' && /[bhi]$/.test(node.dtype);
  if (!Number.isFinite(scale) || !Number.isFinite(offset)) return null;
  return scale !== 1 || offset !== 0 || none.length || unsigned ? { scale, offset, none, unsigned } : null;
}

/** How many decimals a number is written with. */
function decimalsOf(number) {
  const [, after = '', power = '0'] = /^-?\d*\.?(\d*)(?:e([-+]\d+))?$/.exec(String(number)) || [];
  return Math.max(0, after.length - Number(power));
}

/** Past so many, numbers unpacked from 16 bits or fewer are kept in half the room, which holds every digit they have. */
const UNPACK_SMALL = 10000000;

/** The list that numbers of a type are kept in, by the letter of its dtype; any other number is kept as a double. */
const LIST_OF_TYPE = Object.freeze({ b: Int8Array, B: Uint8Array, h: Int16Array, H: Uint16Array, i: Int32Array, I: Uint32Array, f: Float32Array });

/** A dataset's single number as a list of one, of the type it is stored in: how it is packed is told by that. */
function listOfOne(dtype, number) {
  const List = typeof number === 'bigint' ? (/Q$/.test(dtype) ? BigUint64Array : BigInt64Array) : LIST_OF_TYPE[dtype.slice(-1)] || Float64Array;
  return List.of(number);
}

/**
 * A dataset's values as the numbers they stand for, those that stand for none
 * NaN.
 *
 * @param {Object} node - The dataset
 * @param {*} stored - Its values as they are stored (storedValues)
 * @returns {*} The same where they are not packed
 */
function unpackedValues(node, stored) {
  const packing = packingOf(node);
  if (!packing || stored === null || stored === undefined) return stored;
  const one = typeof stored === 'number' || typeof stored === 'bigint';
  if (!one && !ArrayBuffer.isView(stored)) return stored;
  const { scale, offset, none, unsigned } = packing;
  const list = one ? listOfOne(node.dtype, stored) : stored;
  let from = list;
  if (unsigned) {
    const as = { Int8Array: Uint8Array, Int16Array: Uint16Array, Int32Array: Uint32Array }[list.constructor.name];
    if (as) from = new as(list.buffer, list.byteOffset, list.length);
  }
  // (one stored in 32 bits is said in 64, or the other way round: the same number in the fewer)
  const missing = new Set(none);
  if (list instanceof Float32Array) for (const v of none) missing.add(Math.fround(v));
  if (unsigned) for (const v of none) if (v < 0) missing.add(v + 256 ** list.BYTES_PER_ELEMENT);
  const plain = scale === 1 && offset === 0;
  if (plain && !Array.prototype.some.call(from, v => missing.has(Number(v)))) return one ? from[0] : from;
  const small = list.BYTES_PER_ELEMENT <= 2 && from.length > UNPACK_SMALL;
  const out = new (small || (plain && list instanceof Float32Array) ? Float32Array : Float64Array)(from.length);
  // (whole numbers times 0.1 have one decimal, and not the 1.0999999999999996 that the sum comes to)
  const decimals = list instanceof Float32Array || list instanceof Float64Array ? Infinity : Math.max(decimalsOf(scale), decimalsOf(offset));
  const parts = decimals <= 12 ? 10 ** decimals : 0;
  for (let i = 0; i < from.length; i++) {
    const v = Number(from[i]);
    const sum = v * scale + offset;
    out[i] = missing.has(v) ? NaN : parts && Math.abs(sum) * parts < Number.MAX_SAFE_INTEGER ? Math.round(sum * parts) / parts : sum;
  }
  return one ? out[0] : out;
}

/** How a dataset's numbers are packed, in words; '' where they are not. */
function packingText(node) {
  const packing = packingOf(node);
  if (!packing) return '';
  const { scale, offset, none, unsigned } = packing;
  const said = [];
  if (scale !== 1 || offset !== 0) {
    const sum = offset === 0 ? '' : offset < 0 ? ` − ${valuesShort(-offset)}` : ` + ${valuesShort(offset)}`;
    said.push(`Each number is what is stored${scale === 1 ? '' : ` × ${valuesShort(scale)}`}${sum}.`);
  }
  if (unsigned) said.push('They are stored without a sign.');
  if (none.length) said.push(`Where ${none.map(v => valuesShort(v).replace('-', '−')).join(' or ')} is stored there is no value, which is NaN here.`);
  return said.join(' ');
}


/* ── scales ───────────────────────────────────────────────────────────── */

/**
 * What an array is along in one of its dimensions.
 *
 * @typedef {Object} Axis
 * @property {number} n - Its length
 * @property {number} dim - Which of the dataset's dimensions it is, from 0
 * @property {string} name - What the file calls it, '' where it says nothing
 * @property {string|null} path - The dataset with its coordinates, null where there is none
 * @property {string} [way] - 'X' eastwards or across and 'Y' northwards or up a map, where the coordinates say so
 */

/** What NetCDF-4 calls a dimension that has no coordinates: the scale it writes has no values worth the name. */
const NETCDF_NO_COORDINATES = /^This is a netCDF dimension but not a netCDF variable/;

/** Whether a scale goes across a map or up it, as CF has it: by its `axis`, its unit or its name. */
function wayOf(scale, name) {
  const axis = getAttr(scale, 'axis');
  if (axis === 'X' || axis === 'Y') return axis;
  const unit = String(unitOf(scale) ?? '');
  if (DEGREE_UNITS[1][0].test(unit) || /^(?:lon|longitude|x)$/i.test(name)) return 'X';
  if (DEGREE_UNITS[0][0].test(unit) || /^(?:lat|latitude|y)$/i.test(name)) return 'Y';
  return undefined;
}

/** What each dataset looked at is along: file object -> path -> scalesOf's answer */
const _scales = new WeakMap();

/**
 * What a dataset is along in each of its dimensions, one longer than one or
 * not. Asked of the file once.
 *
 * @param {Object} node - The dataset
 * @param {Object} file - Its file
 * @returns {{name: string, path: string|null, way: (string|undefined)}[]}
 */
function scalesOf(node, file) {
  const dims = Array.isArray(node && node.shape) ? node.shape.length : 0;
  const plain = () => Array.from({ length: dims }, () => ({ name: '', path: null }));
  if (!dims || !file || !node.attrs || !('DIMENSION_LIST' in node.attrs || 'DIMENSION_LABELS' in node.attrs)) return plain();
  if (!_scales.has(file)) _scales.set(file, new Map());
  const known = _scales.get(file);
  if (known.has(node.path)) return known.get(node.path);
  const found = plain();
  try {
    const labels = (lazyStateOf(node) ? node.labels : node.get_dimension_labels()) || [];
    for (let i = 0; i < dims; i++) {
      const paths = (lazyStateOf(node) ? (node.scales || [])[i] : node.get_attached_scales(i)) || [];
      for (const path of paths) {
        const scale = FileService.get(file, path);
        const said = getAttr(scale, 'NAME');
        const name = String(path).split('/').pop();
        const bare = typeof said === 'string' && NETCDF_NO_COORDINATES.test(said);
        const length = scale && Array.isArray(scale.shape) ? scale.shape.reduce((n, d) => n * Number(d), 1) : 0;
        if (bare || length !== Number(node.shape[i])) {
          if (!found[i].name) found[i].name = name;
          continue;
        }
        found[i] = { name, path, way: wayOf(scale, name) };
        break;
      }
      if (!found[i].name && typeof labels[i] === 'string') found[i].name = labels[i];
    }
  } catch (e) { ignoreFailure('scalesOf', e); }
  known.set(node.path, found);
  return found;
}

/**
 * The dimensions of a dataset that count, those longer than one, and what it
 * is along in each.
 *
 * @param {Object} node - The dataset
 * @param {Object} file - Its file
 * @returns {Axis[]}
 */
function axesOf(node, file) {
  const dims = Array.isArray(node && node.shape) ? node.shape.map(Number) : [];
  const scales = scalesOf(node, file);
  const own = String(node.path || '');
  // (a scale is along itself, which says nothing of it)
  return dims.map((n, dim) => ({ n, dim, ...scales[dim], ...(scales[dim].path === own ? { path: null } : {}) })).filter(axis => axis.n > 1);
}

/**
 * A dataset as places along an axis.
 *
 * @typedef {Object} Places
 * @property {number[]|null} values - Numbers; of dates, the milliseconds that Plotly's axis of dates takes
 * @property {string[]|null} names - Words, where it has those in place of numbers
 * @property {boolean} date
 * @property {string} hover - How a chart writes one of the dates
 * @property {boolean} inOrder - Whether each is past the one before it, so that cells can stand by them
 * @property {boolean} down - Whether they count downwards, as depths do
 * @property {string} title - As an axis has it (axisTitleOf)
 * @property {function(number): string} text - The place i, from 0, in words: 60.5°N, 2000-03-01
 */

/** The datasets read as places: file object -> path -> placesOf's answer */
const _places = new WeakMap();

/**
 * The places a dataset gives, read once; null where it is not of numbers or
 * words, or cannot be read. Of a file read a piece at a time its values have
 * been fetched before (rbPrepareLazy): undefined where they have not.
 *
 * @param {string} fileKey
 * @param {string|null} path
 * @returns {Places|null|undefined}
 */
function placesOf(fileKey, path) {
  const file = loadedFiles[fileKey];
  if (!file || !path) return null;
  if (!_places.has(file)) _places.set(file, new Map());
  const known = _places.get(file);
  if (known.has(path)) return known.get(path);
  const lazy = lazyStateOf(file);
  if (lazy && (!lazy.known(path) || (!lazy.values.has(path) && !lazy.unread.has(path)))) return undefined;

  let places = null;
  try {
    const node = FileService.get(file, path);
    const read = datasetValues(node);
    if (read && typeof read === 'object' && read.length !== undefined) {
      const name = String(path).split('/').pop();
      if (Array.isArray(read) && read.every(v => typeof v === 'string')) {
        places = { values: null, names: read, date: false, inOrder: false, down: false, title: axisTitleOf(node, name), text: (i) => read[i] };
      } else if (isRealNumbers(node)) {
        const clock = dateClock(getAttr(node, 'units') ?? getAttr(node, 'unit'), getAttr(node, 'calendar'));
        const plain = plainDigits(node, read) || (v => v);
        const values = Array.from(read, clock ? v => clock(Number(v)) : v => plain(Number(v)));
        const rises = values.length > 1 && values[1] > values[0];
        const inOrder = values.length > 1 && values.every((v, i) => Number.isFinite(v) && (i === 0 || (rises ? v > values[i - 1] : v < values[i - 1])));
        const unit = clock ? '' : unitOf(node);
        const written = clock ? dateWriter(values) : null;
        places = {
          values, names: null, date: !!clock, inOrder,
          hover: !clock ? '' : values.some(ms => ms % 60000) ? '%Y-%m-%d %H:%M:%S' : values.some(ms => ms % DAY_MS) ? '%Y-%m-%d %H:%M' : '%Y-%m-%d',
          down: String(getAttr(node, 'positive')).toLowerCase() === 'down',
          title: axisTitleOf(node, name, !!clock),
          text: (i) => (written ? written(values[i]) : Number.isFinite(values[i]) ? numberWithUnit(values[i], unit) : 'NaN'),
        };
      }
    }
  } catch (e) { ignoreFailure('placesOf', e); }
  known.set(path, places);
  return places;
}


/* ── which part of an array is looked at ──────────────────────────────── */

/**
 * Which two dimensions of an array are the rows and the columns, and the
 * place in each of the others. By their number among those longer than one
 * (axesOf); `cols` is -1 where only a line along the rows is looked at.
 *
 * @typedef {Object} View
 * @property {number} rows
 * @property {number} cols
 * @property {number[]} at - For each dimension its place, from 0
 */

/** The views of the arrays looked at, by a dataset's path or a selection: each is as it was left. */
const _views = new Map();
const VIEWS_KEPT = 200;

/** What a reader has last taken for the rows and the columns of an array along the same dimensions. */
const _viewDims = new Map();

/** The place last looked at along each scale: another dataset along it is looked at there too. */
const _viewPlaces = new Map();

/** Those who draw what a view shows: told of a change, for as long as what they draw in is on the page. */
let _viewWatchers = [];

/** What arrays along the same dimensions have in common. */
function viewSort(axes) {
  return axes.map(axis => axis.name || `#${axis.n}`).join('\n');
}

/**
 * The rows and the columns of an array that nobody has chosen any for. A map
 * is as a map is, north up, where the scales say which way they go. Else, of
 * an array whose dimensions have names, and of NumPy's, the last two, which
 * lie closest together in the file: a picture at each place in the others.
 * MATLAB's are the first two, a page at a time, and so are those of an array
 * that says nothing.
 *
 * @param {Axis[]} axes
 * @param {Object} [node] - The dataset
 * @returns {{rows: number, cols: number}}
 */
function viewFirst(axes, node) {
  if (axes.length < 2) return { rows: 0, cols: -1 };
  const [x, y] = ['X', 'Y'].map(way => axes.findIndex(axis => axis.way === way));
  if (x >= 0 && y >= 0) return { rows: y, cols: x };
  const last = axes.some(axis => axis.name) || getAttr(node, 'NumPy_dtype') !== undefined;
  return last ? { rows: axes.length - 2, cols: axes.length - 1 } : { rows: 0, cols: 1 };
}

/**
 * The view of an array: the one it was left with, or, of one not looked at
 * before, its first matrix, along the dimensions chosen last for an array
 * like it, and at the place looked at last along each scale that it shares.
 *
 * @param {string} key - What it is a view of: a dataset's path, or a selection
 * @param {Axis[]} axes
 * @param {Object} [node] - The dataset
 * @returns {View}
 */
function viewOf(key, axes, node) {
  const id = `${key}\n${axes.length}`;
  const known = _views.get(id);
  const place = (axis, at) => Math.min(at ?? 0, axis.n - 1);
  if (known) {
    axes.forEach((axis, i) => { known.at[i] = place(axis, known.at[i]); });
    return known;
  }
  const view = {
    ...(_viewDims.get(viewSort(axes)) || viewFirst(axes, node)),
    at: axes.map(axis => place(axis, axis.path ? _viewPlaces.get(`${axis.path}\n${axis.n}`) : 0)),
  };
  if (_views.size >= VIEWS_KEPT) _views.delete(_views.keys().next().value);
  _views.set(id, view);
  return view;
}

/** The dimensions of an array a view holds at one place: neither its rows nor its columns. */
function viewHeld(axes, view) {
  return axes.map((axis, i) => i).filter(i => i !== view.rows && i !== view.cols);
}

/**
 * Change what is looked at, and draw it wherever it is drawn.
 *
 * @param {View} view
 * @param {Axis[]} axes
 * @param {{rows: number}|{cols: number}|{dim: number, at: number}} change - Which dimension is the rows, or the
 *   columns, or the place in one of the others. A dimension that was the other of the two changes places with it.
 */
function changeView(view, axes, change) {
  if ('dim' in change) {
    const axis = axes[change.dim];
    view.at[change.dim] = Math.min(Math.max(0, change.at), axis.n - 1);
    if (axis.path) _viewPlaces.set(`${axis.path}\n${axis.n}`, view.at[change.dim]);
  } else {
    const { rows, cols } = view;
    if ('rows' in change) {
      view.rows = change.rows;
      if (cols === change.rows) view.cols = rows;
    } else {
      view.cols = change.cols;
      if (rows === change.cols) view.rows = cols >= 0 ? cols : viewHeld(axes, { rows: -1, cols: change.cols })[0];
    }
    _viewDims.set(viewSort(axes), { rows: view.rows, cols: view.cols });
  }
  drawViews();
}

/** Draw what is looked at wherever it is drawn. */
function drawViews() {
  _viewWatchers = _viewWatchers.filter(({ within }) => within.isConnected);
  for (const { draw } of [..._viewWatchers]) draw();
}

/** Look at one place in an array: `at` has it in each of its dimensions, those of the rows and the columns among them. */
function lookAt(view, axes, at) {
  for (const i of viewHeld(axes, view)) {
    view.at[i] = at[i];
    if (axes[i].path) _viewPlaces.set(`${axes[i].path}\n${axes[i].n}`, at[i]);
  }
  drawViews();
}

/** Draw `within` again, with `draw`, when the view changes. One that is drawn for another selection takes its place. */
function watchView(within, draw) {
  _viewWatchers = _viewWatchers.filter(w => w.within.isConnected && w.within !== within);
  _viewWatchers.push({ within, draw });
}

/**
 * How the values of a view lie among an array's: the value at row i and
 * column j is at `from + i * down + j * across`.
 *
 * @param {Axis[]} axes
 * @param {View} view
 * @returns {{rows: number, cols: number, from: number, down: number, across: number}}
 */
function viewSteps(axes, view) {
  const steps = new Array(axes.length);
  for (let i = axes.length - 1, step = 1; i >= 0; i--) { steps[i] = step; step *= axes[i].n; }
  let from = 0;
  for (const i of viewHeld(axes, view)) from += Math.min(view.at[i], axes[i].n - 1) * steps[i];
  return {
    rows: axes[view.rows].n, cols: view.cols < 0 ? 1 : axes[view.cols].n,
    from, down: steps[view.rows], across: view.cols < 0 ? 0 : steps[view.cols],
  };
}

/**
 * What has been read of arrays that are read a part at a time: file object ->
 * what of it -> its values, or the error it could not be read with, and who
 * waits for them. Those looked at last are kept, as many as take no more than
 * so many bytes together.
 */
const _parts = new WeakMap();
const PARTS_BYTES = 256 * 1024 * 1024;

/**
 * Part of an array that is too large to be read whole (readInParts), read
 * once, and kept for a while.
 *
 * @param {Object} node - The dataset
 * @param {Object} file - Its file
 * @param {number[][]} ranges - For each of its dimensions from where, to where and by what step
 * @param {function} later - Called when it has come, or cannot, where it has to be waited for
 * @returns {ArrayLike<number>|null} Null while it is waited for
 * @throws {Error} Where it cannot be read, as it says until it is asked for anew (partsAnew)
 */
function partOf(node, file, ranges, later) {
  if (!_parts.has(file)) _parts.set(file, new Map());
  const parts = _parts.get(file);
  const what = JSON.stringify([node.path, ranges]);
  const known = parts.get(what);
  if (known) {
    // (the last looked at is the last to go)
    parts.delete(what);
    parts.set(what, known);
    if (known.error) throw known.error;
    // (the chart and the table look at the same part, and one of them has asked for it)
    if (!known.values) known.waiting.push(later);
    return known.values;
  }
  const part = { values: null, error: null, waiting: [later] };
  parts.set(what, part);
  let bytes = 0;
  for (const [other, { values }] of [...parts].reverse()) {
    bytes += values ? values.byteLength || 8 * values.length : 0;
    if (bytes > PARTS_BYTES) parts.delete(other);
  }
  const lazy = lazyStateOf(node);
  if (!lazy) {
    try {
      part.values = unpackedValues(node, storedPart(node, ranges));
    } catch (e) {
      part.error = e;
      throw e;
    }
    return part.values;
  }
  lazy.call('part', { fid: lazy.fid, path: node.path, ranges }).then((read) => {
    part.values = unpackedValues(node, storedValues({ metadata: node.metadata, value: read }));
  }).catch((e) => {
    part.error = e instanceof Error ? e : new Error(String(e));
  }).then(() => {
    for (const tell of part.waiting.splice(0)) tell();
  });
  return null;
}

/** Forget the parts of a file that could not be read, so that they are read anew when they are asked for. */
function partsAnew(file) {
  const parts = _parts.get(file) || new Map();
  for (const [what, part] of [...parts]) if (part.error) parts.delete(what);
}

/**
 * The values a view shows of an array, a row after another.
 *
 * @param {{values: ArrayLike|null, axes: Axis[], from: {fileKey: string, path: string}}} of - The array: its
 *   values, or null where it is read a part at a time
 * @param {View} view
 * @param {number[]} [thin] - Of its rows and its columns, one in how many
 * @param {function} [later] - Called when they have come, where they have to be waited for
 * @returns {{samples: number[], rows: number, cols: number}|null} Null while they are waited for
 */
function viewValues({ values, axes, from }, view, thin = [1, 1], later = () => {}) {
  const { rows: all, cols: across, from: first, down, across: over } = viewSteps(axes, view);
  const rows = Math.ceil(all / thin[0]);
  const cols = Math.ceil(across / thin[1]);
  const samples = new Array(rows * cols);
  if (values) {
    for (let i = 0, k = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) samples[k++] = Number(values[first + i * thin[0] * down + j * thin[1] * over]);
    }
    return { samples, rows, cols };
  }
  const file = loadedFiles[from.fileKey];
  const node = FileService.get(file, from.path);
  if (!node) return null;
  const ranges = node.shape.map(n => [0, Number(n), 1]);
  axes.forEach((axis, i) => {
    ranges[axis.dim] = i === view.rows ? [0, axis.n, thin[0]] : i === view.cols ? [0, axis.n, thin[1]] : [view.at[i], view.at[i] + 1, 1];
  });
  const part = partOf(node, file, ranges, later);
  if (!part) return null;
  // (in the file's order: with the columns first where they are the dimension before)
  const turned = view.cols >= 0 && view.rows > view.cols;
  for (let i = 0, k = 0; i < rows; i++) for (let j = 0; j < cols; j++) samples[k++] = Number(part[turned ? j * rows + i : i * cols + j]);
  return { samples, rows, cols };
}

/** What a dimension is called on the page: its name in the file, or its number, from 1. */
function axisName(axis) {
  return axis.name || `Dimension ${axis.dim + 1}`;
}

/**
 * Where a view is in the dimensions it holds at one place, after the name of
 * what is drawn: "time 2000-03-01, level 850 hPa", and of an array that says
 * nothing of its dimensions as MATLAB has it, (:, :, 5).
 *
 * @param {string} fileKey
 * @param {Axis[]} axes
 * @param {View} view
 * @returns {string} Plain text; '' where it holds none
 */
function viewPlaceText(fileKey, axes, view) {
  const held = viewHeld(axes, view);
  if (!held.length) return '';
  const place = (i) => Math.min(view.at[i], axes[i].n - 1);
  if (!axes.some(axis => axis.name)) return `(${axes.map((axis, i) => (held.includes(i) ? place(i) + 1 : ':')).join(', ')})`;
  return held.map(i => {
    const places = placesOf(fileKey, axes[i].path);
    return `${axisName(axes[i])} ${places ? places.text(place(i)) : place(i) + 1}`;
  }).join(', ');
}

/**
 * The fields that say what is looked at of an array: which dimension is the
 * rows and which the columns, and for each of the others its place, with the
 * coordinate there. Made anew where the array or its rows and columns are
 * others, and otherwise only kept in step, so that a field is never redrawn
 * under the hands that type in it.
 *
 * @param {HTMLElement} host - What they are put in
 * @param {Object} of
 * @param {string} of.fileKey - Whose coordinates are said
 * @param {Axis[]} of.axes
 * @param {View} of.view
 * @param {boolean} [of.slide] - With a slider for each place, where there is room
 */
function showViewFields(host, { fileKey, axes, view, slide = false }) {
  const held = viewHeld(axes, view);
  const like = JSON.stringify([fileKey, view.rows, view.cols, axes.map(axis => [axis.name, axis.path, axis.n])]);
  if (host.dataset.like !== like || host._view !== view) {
    const make = (tag, className, label, ...within) => {
      const element = document.createElement(tag);
      if (className) element.className = className;
      if (label) element.setAttribute('aria-label', label);
      element.append(...within);
      return element;
    };
    const fields = [];
    const choose = (word, now, others, take) => {
      const select = make('select', '', `${word}: which dimension`);
      select.append(...others.map(([value, text]) => new Option(text, String(value), false, value === now)));
      select.addEventListener('change', () => changeView(view, axes, take(Number(select.value))));
      fields.push(make('label', 'rb-view-field', '', `${word} `, select));
    };
    const all = axes.map((axis, i) => [i, `${axisName(axis)} (${valuesCount(axis.n)})`]);
    choose('Rows', view.rows, all, (rows) => ({ rows }));
    if (axes.length > 1) choose('Columns', view.cols, [...all, [-1, 'none: a line']], (cols) => ({ cols }));
    for (const i of held) {
      const { n } = axes[i];
      const input = (type, label) => {
        const field = make('input', '', label);
        Object.assign(field, { type, min: '1', max: String(n), value: String(view.at[i] + 1) });
        field.dataset.dim = String(i);
        return field;
      };
      const take = (text) => {
        const at = Math.round(Number(text));
        // (what is half typed, or past the end, leaves what is shown as it is)
        if (text !== '' && at >= 1 && at <= n) changeView(view, axes, { dim: i, at: at - 1 });
      };
      const field = input('number', `Place along ${axisName(axes[i])}`);
      field.addEventListener('input', () => take(field.value));
      // (left with what is no place, it says the nearest that is one; or with nothing, the one that is shown)
      field.addEventListener('change', () => {
        if (field.value !== '') take(String(Math.min(Math.max(1, Math.round(Number(field.value))), n)));
        field.value = String(view.at[i] + 1);
      });
      const within = [field];
      if (slide) {
        // As it is drawn along: once for each frame, however many places it has passed
        const slider = input('range', `Slide along ${axisName(axes[i])}`);
        let frame = 0;
        slider.addEventListener('input', () => {
          if (!frame) frame = requestAnimationFrame(() => { frame = 0; take(slider.value); });
        });
        // (the arrow keys go on from where it was let go; Safari does not give them to it by itself)
        slider.addEventListener('click', () => slider.focus({ preventScroll: true }));
        within.unshift(slider);
      }
      const said = make('span', 'rb-view-said');
      said.dataset.dim = String(i);
      fields.push(make('label', 'rb-view-field', '', `${axisName(axes[i])} `, ...within, said));
    }
    // (the field that was chosen in is made anew with the others: the keyboard stays there)
    const focused = [...host.querySelectorAll('select, input')].indexOf(document.activeElement);
    host.replaceChildren(...fields);
    host.dataset.like = like;
    host._view = view;
    if (focused >= 0) (host.querySelectorAll('select, input')[focused] || host.querySelector('select')).focus({ preventScroll: true });
  }
  for (const input of host.querySelectorAll('input[data-dim]')) {
    const at = String(view.at[Number(input.dataset.dim)] + 1);
    if (input.value !== at && input !== document.activeElement) input.value = at;
  }
  for (const said of host.querySelectorAll('.rb-view-said')) {
    const i = Number(said.dataset.dim);
    const places = placesOf(fileKey, axes[i].path);
    said.textContent = ` of ${valuesCount(axes[i].n)}${places ? ` · ${places.text(view.at[i])}` : ''}`;
  }
}
