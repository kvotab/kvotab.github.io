"""Units, scales, dates, packed numbers, and which part of an array is looked at
(rb-scales.js), in the chart, in the table of values under it, and in what is
saved of them.

The files are written here with h5py, as NetCDF-4 has them: dimension scales
attached to the datasets along them, CF's attributes, whole numbers that stand
for others. Every value says where it is -- ten a time, one a latitude, a tenth
a longitude -- so that a row or a place taken for another shows. What is looked
at is the same whether a file is in memory or read a piece at a time.

    python3 test-scales.py [maps] [lines] [views] [packed] [dates] [big] [files]

Needs h5py, NumPy and openpyxl.
"""
import asyncio
import csv
import io
import json
import os
import sys
import tempfile

import h5py
import numpy as np
import openpyxl

from page import Browser, check, report

LAT = [-60.0, -30.0, 0.0, 30.0, 60.0]
LON = [0.0, 90.0, 180.0, 270.0]
TIME = [0.0, 31.0, 60.0, 91.0, 121.0, 152.0]
DATES = ['2000-01-01', '2000-02-01', '2000-03-01', '2000-04-01', '2000-05-01', '2000-06-01']
NONE = -999


def value(t, i, j):
    """What there is at a time, a latitude and a longitude, by their places from 0."""
    return round(10 * t + i + j / 10, 6)


def along(f, name, values, **attrs):
    """A scale."""
    scale = f.create_dataset(name, data=values)
    for key, said in attrs.items():
        scale.attrs[key] = said
    scale.make_scale(name)
    return scale


def lies(f, name, scales, data, **attrs):
    """A dataset along scales, one for each of its dimensions; None for one that has none."""
    dataset = f.create_dataset(name, data=data)
    for key, said in attrs.items():
        dataset.attrs[key] = said
    for i, scale in enumerate(scales):
        if scale:
            dataset.dims[i].attach_scale(f[scale])
    return dataset


def climate(path):
    with h5py.File(path, 'w') as f:
        along(f, 'time', TIME, units='days since 2000-01-01', calendar='standard')
        along(f, 'lat', np.array(LAT, 'f4'), units='degrees_north')
        along(f, 'lon', np.array(LON, 'f4'), units='degrees_east', long_name='Longitude')
        t, i, j = np.meshgrid(range(6), range(5), range(4), indexing='ij')
        # (a value is ten times what is stored, less ten: v = s * 0.1 + 10)
        stored = (100 * t + 10 * i + j - 100).astype('i2')
        stored[0, 0, 0] = NONE
        lies(f, 'temperature', ['time', 'lat', 'lon'], stored, units='degC', long_name='Air temperature', scale_factor=0.1, add_offset=10.0, _FillValue=np.int16(NONE))
        lies(f, 'rain', ['time', 'lat', 'lon'], 10.0 * t + i + j / 10, units='kg m-2 s-1')
        lies(f, 'turned', ['lon', 'lat'], np.array([[value(0, i, j) for i in range(5)] for j in range(4)]))
        lies(f, 'mean', ['time'], [10.0 * t for t in range(6)], units='degC', long_name='Mean')
        along(f, 'depth', [0.0, 5.0, 20.0, 100.0], units='m', positive='down')
        along(f, 'station', np.array(['Alfa', 'Bravo <b>', 'Charlie'], dtype=object))
        lies(f, 'salt', ['depth', 'station'], np.arange(12.0).reshape(4, 3), units='1')
        # A dimension of NetCDF-4 without coordinates, and dimensions that have only names
        bare = f.create_dataset('member', data=np.zeros(3, 'f4'))
        bare.make_scale('This is a netCDF dimension but not a netCDF variable.         3')
        lies(f, 'spread', ['member', 'lat'], np.array([[value(0, i, m) for i in range(5)] for m in range(3)]))
        labelled = f.create_dataset('labelled', data=np.arange(24.0).reshape(2, 3, 4))
        for n, name in enumerate(('run', 'row', 'column')):
            labelled.dims[n].label = name
        f.create_dataset('plain', data=np.arange(24.0).reshape(2, 3, 4))
        f.create_dataset('flat', data=np.arange(12.0).reshape(3, 4))


# What the chart, the fields and the table say
WITHIN = r"""
window.__some = (v) => { const a = Array.from(v || [], x => (typeof x === 'number' && Number.isFinite(x) ? Number(x.toPrecision(7)) : x === null || typeof x === 'string' ? x : String(x)));
  return a.length > 8 ? [a.length, ...a.slice(0, 3)] : a; };
window.__shown = (e) => !!e && e.getClientRects().length > 0;
window.__plain = (e) => (e ? e.textContent.replace(/\u200b/g, '').trim() : null);
window.__chart = () => {
  const gd = document.getElementById('plotlyChart');
  if (!__shown(gd) || !gd._fullLayout) return null;
  const l = gd._fullLayout;
  const box = gd.querySelector('.cbtitle, .cb1title-math, [class*="cbtitle"]');
  return {
    traces: gd.data.map(t => (t.type === 'heatmap' ? [t.type, t.name, __some(t.x), __some(t.y), t.z.length > 8 ? [t.z.length, t.z[0].length] : t.z.map(__some)] : [t.type, t.name, __some(t.x), __some(t.y)])),
    titles: ['.xtitle', '.ytitle'].map(c => __plain(gd.querySelector(c))), bar: __plain(box), types: [l.xaxis.type, l.yaxis.type],
    up: l.yaxis.range[1] > l.yaxis.range[0], ticks: [...gd.querySelectorAll('.xaxislayer-above .xtick text')].map(__plain),
    note: __shown(document.getElementById('chartLeftOut')) ? __plain(document.getElementById('chartLeftOut')) : '',
  };
};
window.__fields = (where) => [...document.querySelectorAll(`${where} .rb-view-field`)].filter(__shown).map(f => {
  const select = f.querySelector('select'), number = f.querySelector('input[type=number]');
  return select ? [f.firstChild.textContent.trim(), select.selectedOptions[0].text] : [f.firstChild.textContent.trim(), number.value, f.querySelector('.rb-view-said').textContent.trim()];
});
window.__table = () => {
  const s = document.querySelector('#info .rb-values');
  if (!s) return null;
  return { head: [...s.querySelectorAll('thead th')].map(__plain), rows: [...s.querySelectorAll('tbody tr:not(.rb-values-pad)')].slice(0, 6).map(r => [...r.children].map(__plain)),
           name: __plain(s.querySelector('.rb-values-name')), note: __plain(s.querySelector('.rb-values-note')), sum: [...s.querySelectorAll('.rb-values-summary > span')].map(__plain) };
};
window.__drawn = () => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; };
window.__saved = [];
window.addEventListener('DOMContentLoaded', () => {
  const kept = URL.createObjectURL;
  URL.createObjectURL = (blob) => { if (blob instanceof Blob && /csv|zip/.test(blob.type)) __saved.push(blob); return kept.call(URL, blob); };
  HTMLAnchorElement.prototype.click = function () { if (!this.download) HTMLElement.prototype.click.call(this); };
});
window.__file = async () => {
  for (let i = 0; i < 200 && !__saved.length; i++) await new Promise(r => setTimeout(r, 50));
  if (!__saved.length) return null;
  const bytes = new Uint8Array(await __saved.pop().arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
};
"""


class Reader:
    """Someone at the page, with a file open."""

    def __init__(self, page):
        self.page = page
        self.ev = page.ev

    async def open(self, *paths):
        n = await self.ev('fileOrder.length')
        await self.page.drop(paths)
        await self.page.until(f"fileOrder.length === {n + len(paths)} && document.querySelectorAll('.file-tab').length === {n + len(paths)}"
                              " && document.getElementById('tree').getAttribute('aria-busy') !== 'true'", 'the files open')

    async def go(self, path, key=None):
        """To a dataset, as by a press on its name."""
        await self.ev(f"goToTreeItem({json.dumps(path)}, {json.dumps(key)} || fileOrder[0]).then(() => true)")
        await self.page.until(f"(document.querySelector('#info .rb-path-section .info-content') || {{}}).textContent === {json.dumps(path)}"
                              " && !document.querySelector('#info > .loading')", f'{path} in the panel')
        await self.settled()

    async def settled(self):
        """Until what a press or a letter has set going is drawn: a frame for a slider, then the chart."""
        await self.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')
        await self.page.until('__drawn()', 'the chart drawn')

    async def choose(self, where, label, text):
        """A choice of a list, as it is made."""
        await self.ev(f"""(() => {{
            const s = [...document.querySelectorAll('{where} select')].find(e => e.getAttribute('aria-label').startsWith({json.dumps(label)}));
            s.focus();
            s.value = [...s.options].find(o => o.text === {json.dumps(text)}).value;
            s.dispatchEvent(new Event('change', {{ bubbles: true }}));
        }})()""")
        await self.settled()

    async def type_place(self, where, name, text):
        """A place typed in its field, over what is there."""
        field = f'{where} input[type=number][aria-label="Place along {name}"]'
        await self.page.click(field)
        await self.ev(f"document.querySelector({json.dumps(field)}).select()")
        await self.page.type(text)
        await self.settled()

    async def draw(self, mode):
        await self.page.click(f'#histModeToggle [data-mode="{mode}"]')
        await self.settled()

    async def look(self):
        """The chart and the table as they are."""
        return {'chart': await self.ev('__chart()'), 'fields': await self.ev("__fields('#histView')"),
                'table': await self.ev('__table()'), 'beside': await self.ev("__fields('#info .rb-values-view')")}

    async def saved(self, how):
        await self.ev(f'__saved.length = 0, {how}, true')
        got = await self.ev('__file()')
        return None if got is None else __import__('base64').b64decode(got)


def grid(t):
    """The rows of a map as a chart has them: from the south, west to east."""
    return [[None if (t, i, j) == (0, 0, 0) else value(t, i, j) for j in range(4)] for i in range(5)]


async def of_maps(r, folder):
    print('\nan array along a time, a latitude and a longitude')
    await r.open(folder + '/climate.nc')
    await r.go('/temperature')
    got = await r.look()
    chart = got['chart']
    check('it is a map: a cell at each longitude and latitude, the numbers those that are meant, none where there is none',
          chart['traces'], [['heatmap', 'temperature, time 2000-01-01', LON, LAT, grid(0)]])
    check('  north up, whichever way the rows go in the file', chart['up'])
    check('  its axes say what they are along, and in what', chart['titles'], ['Longitude (°E)', 'lat (°N)'])
    check('  and the colours what they are of', chart['bar'], 'Air temperature (°C)')
    check('  the fields say which dimension is which, and when', got['fields'], [['Rows', 'lat (5)'], ['Columns', 'lon (4)'], ['time', '1', 'of 6 · 2000-01-01']])
    check('  and those of the table the same', got['beside'], got['fields'])
    check('the table has the coordinates beside the values', [got['table']['head'], got['table']['rows'][1]],
          [['#', 'lat (degrees_north)', '0°', '90°E', '180°E', '270°E'], ['2', '-30', '1', '1.1', '1.2', '1.3']])
    check('  with the value that is none', got['table']['rows'][0], ['1', '-60', 'NaN', '0.1', '0.2', '0.3'])
    check('  and what they come to counts it', got['table']['sum'], ['120 values', 'min 0.1', 'max 54.3', 'mean 27.3782', '1 not a number (NaN or infinite)'])

    print('\nat another time')
    await r.type_place('#histView', 'time', '3')
    got = await r.look()
    check('the map is of that time', got['chart']['traces'][0][1:2] + got['chart']['traces'][0][4:], ['temperature, time 2000-03-01', grid(2)])
    check('  said beside the field', got['fields'][2], ['time', '3', 'of 6 · 2000-03-01'])
    check('  and the table is of it too', [got['beside'][2], got['table']['rows'][0]], [['time', '3', 'of 6 · 2000-03-01'], ['1', '-60', '20', '20.1', '20.2', '20.3']])
    await r.page.click('#histView input[type=range]')
    await r.page.key('Home')
    await r.page.key('ArrowRight')
    await r.settled()
    check('the slider goes a time at a time', [(await r.look())['fields'][2], await r.ev("document.querySelector('#histView input[type=range]').value")], [['time', '2', 'of 6 · 2000-02-01'], '2'])
    await r.type_place('#info .rb-values-view', 'time', '5')
    got = await r.look()
    check('typed over the table, the chart follows', [got['chart']['traces'][0][1], got['fields'][2][1]], ['temperature, time 2000-05-01', '5'])
    await r.type_place('#histView', 'time', '9')
    got = await r.look()
    check('a time there is not leaves what is shown', [got['chart']['traces'][0][1], got['fields'][2]], ['temperature, time 2000-05-01', ['time', '9', 'of 6 · 2000-05-01']])
    await r.go('/rain')
    got = await r.look()
    check('another array along the same times is looked at at that time', [got['chart']['traces'][0][1], got['fields'][2][1]], ['rain, time 2000-05-01', '5'])
    check('  a unit of powers has them raised', got['chart']['bar'], 'rain (kg m−2 s−1)')

    print('\nmaps of other kinds')
    await r.go('/turned')
    got = (await r.look())['chart']
    check('one with its longitudes first in the file is the same map', got['traces'], [['heatmap', 'turned', LON, LAT, [[value(0, i, j) for j in range(4)] for i in range(5)]]])
    await r.go('/salt')
    got = (await r.look())['chart']
    check('against a depth, which counts downwards: the surface at the top', [got['traces'][0][3], got['up'], got['titles'][1]], [[0, 5, 20, 100], False, 'depth (m)'])
    check('  and names for columns, as text', [got['ticks'], got['bar']], [['Alfa', 'Bravo <b>', 'Charlie'], 'salt'])
    await r.go('/spread')
    got = await r.look()
    check('a dimension with a name and no coordinates is numbered', [got['chart']['traces'][0][2:4], got['chart']['titles'], got['fields']],
          [[LAT, [1, 2, 3]], ['lat (°N)', 'member'], [['Rows', 'member (3)'], ['Columns', 'lat (5)']]])
    await r.go('/labelled')
    got = await r.look()
    check('dimensions that have names alone: the last two are the rows and the columns', [got['chart']['traces'][0][1], got['chart']['traces'][0][4], got['fields']],
          ['labelled, run 1', [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]], [['Rows', 'row (3)'], ['Columns', 'column (4)'], ['run', '1', 'of 2']]])
    await r.go('/plain')
    got = await r.look()
    check('an array that says nothing is looked at as MATLAB has it, from the top', [got['chart']['traces'][0][1], got['chart']['traces'][0][4], got['chart']['up'], got['fields'][2]],
          ['plain (:, :, 1)', [[0, 4, 8], [12, 16, 20]], False, ['Dimension 3', '1', 'of 4']])
    await r.go('/flat')
    got = await r.look()
    check('and a matrix that says nothing has no fields', [got['fields'], got['beside'], got['chart']['titles']], [[], [], ['Column', 'Row']])


async def of_lines(r, folder):
    print('\na line along a time')
    await r.open(folder + '/climate.nc')
    await r.go('/mean')
    got = await r.look()
    want = [['scatter', 'mean', [946684800000, 949363200000, 951868800000, 954547200000, 957139200000, 959817600000], [0, 10, 20, 30, 40, 50]]]
    check('a series is a line against its dates without being asked', [got['chart']['traces'], got['chart']['types'][0]], [want, 'date'])
    check('  which are on the axis', all(any(year in t for t in got['chart']['ticks']) for year in ('2000',)) and len(got['chart']['ticks']) > 2)
    check('  its titles name both', got['chart']['titles'], ['time', 'Mean (°C)'])
    check('  the table has the dates beside the values', [got['table']['head'], got['table']['rows'][2]], [['#', 'time', 'Value'], ['3', '2000-03-01', '20']])
    check('the X axis can be another', await r.ev("[...document.querySelectorAll('#histXSelect option')].map(o => o.text)"), ['Element', 'time'])
    await r.ev("(() => { const s = document.getElementById('histXSelect'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await r.settled()
    got = await r.ev('__chart()')
    check('  its place, where that is chosen', [got['traces'][0][2], got['types'][0], got['titles'][0]], [[1, 2, 3, 4, 5, 6], 'linear', 'Element'])
    await r.draw('histogram')
    check('  or a histogram', (await r.ev('__chart()'))['traces'][0][0], 'histogram')
    await r.draw('line')

    print('\na line through an array')
    await r.ev('_against = { value: null, key: "" }, true')
    await r.go('/temperature')
    await r.choose('#histView', 'Rows', 'time (6)')
    await r.choose('#histView', 'Columns', 'none: a line')
    got = await r.look()
    check('the rows along the time and no columns: a line, at the first latitude and longitude', [got['chart']['traces'][0][:2], got['chart']['traces'][0][3], got['chart']['types'][0]],
          [['scatter', 'temperature, lat 60°S, lon 0°'], ['NaN', 10, 20, 30, 40, 50], 'date'])
    check('  the fields of the other two', got['fields'], [['Rows', 'time (6)'], ['Columns', 'none: a line'], ['lat', '1', 'of 5 · 60°S'], ['lon', '1', 'of 4 · 0°']])
    check('  the table is of it', [got['table']['head'], got['table']['rows'][1]], [['#', 'time', 'Value'], ['2', '2000-02-01', '10']])
    await r.type_place('#histView', 'lon', '4')
    await r.type_place('#histView', 'lat', '5')
    got = await r.look()
    check('  and at others where they are typed', got['chart']['traces'][0][3], [value(t, 4, 3) for t in range(6)])
    await r.go('/rain')
    got = await r.look()
    check('another array like it is looked at the same way', [got['chart']['traces'][0][1], got['chart']['traces'][0][3]], ['rain, lat 60°N, lon 270°E', [value(t, 4, 3) for t in range(6)]])


async def of_views(r, folder):
    print('\nrows and columns changed')
    await r.open(folder + '/climate.nc')
    await r.go('/rain')
    await r.choose('#histView', 'Rows', 'lon (4)')
    got = await r.look()
    check('the columns taken for the rows change places with them', [got['fields'][:2], got['chart']['traces'][0][2:4]], [[['Rows', 'lon (4)'], ['Columns', 'lat (5)']], [LAT, LON]])
    check('  the values with them', got['chart']['traces'][0][4], [[value(0, i, j) for i in range(5)] for j in range(4)])
    check('  and in the table', got['table']['rows'][1], ['2', '90', '0.1', '1.1', '2.1', '3.1', '4.1'])
    check('  the keyboard stays in the field', await r.ev("[document.activeElement.getAttribute('aria-label'), !!document.activeElement.closest('#histView')]"), ['Rows: which dimension', True])
    await r.choose('#histView', 'Columns', 'time (6)')
    got = await r.look()
    check('against the time', [got['fields'], got['chart']['types'][0], got['chart']['traces'][0][1]],
          [[['Rows', 'lon (4)'], ['Columns', 'time (6)'], ['lat', '1', 'of 5 · 60°S']], 'date', 'rain, lat 60°S'])
    check('  with a cell at each', got['chart']['traces'][0][4], [[value(t, 0, j) for t in range(6)] for j in range(4)])
    await r.choose('#info .rb-values-view', 'Columns', 'none: a line')
    got = await r.look()
    check('chosen over the table, the chart follows', [got['fields'][:2], got['chart']['traces'][0][3]], [[['Rows', 'lon (4)'], ['Columns', 'none: a line']], [0, 0.1, 0.2, 0.3]])
    await r.choose('#histView', 'Columns', 'lon (4)')
    got = await r.look()
    check('the rows of a line taken for its columns: another dimension is its rows', got['fields'][:2], [['Rows', 'time (6)'], ['Columns', 'lon (4)']])

    print('\ntyped in')
    await r.page.click('#histView input[type=number]')
    await r.ev("document.querySelector('#histView input[type=number]').select()")
    await r.page.key('Backspace')
    await r.settled()
    check('an emptied field stays empty, and what is shown stays', [(await r.look())['fields'][2], (await r.ev('__chart()'))['traces'][0][1]], [['lat', '', 'of 5 · 60°S'], 'rain, lat 60°S'])
    await r.page.type('4')
    await r.settled()
    check('  until it has a place', [(await r.look())['fields'][2], await r.ev("document.activeElement.getAttribute('aria-label')")], [['lat', '4', 'of 5 · 30°N'], 'Place along lat'])
    await r.type_place('#histView', 'lat', '03')
    check('  and what is typed stays as it was typed', [(await r.look())['fields'][2], (await r.look())['beside'][2]], [['lat', '03', 'of 5 · 0°'], ['lat', '3', 'of 5 · 0°']])


async def of_packed(r, folder):
    print('\npacked numbers')
    with h5py.File(folder + '/packed.h5', 'w') as f:
        f.create_dataset('time', data=np.arange(5.0)).attrs['unit'] = 'years'
        flow = f.create_dataset('flow', data=np.array([0, 10, 20, -1, 40], 'i4'))
        flow.attrs.update({'scale_factor': np.float32(0.5), 'add_offset': 100.0, 'missing_value': np.int32(-1), 'time_dependent': 'TRUE', 'unit': 'm3'})
        f.create_dataset('bytes', data=np.array([1, 127, -128, -1], 'i1')).attrs['_Unsigned'] = 'true'
        gaps = f.create_dataset('gaps', data=np.array([1, 9.96921e36, 3], 'f4'))
        gaps.attrs['_FillValue'] = 9.96921e36   # (in 64 bits, as some write it, and not the number that is stored)
        whole = f.create_dataset('whole', data=np.array([5, 6, 7], 'i4'))
        whole.attrs['_FillValue'] = np.int32(-2147483647)
    with h5py.File(folder + '/unpacked.h5', 'w') as f:
        f.create_dataset('time', data=np.arange(5.0)).attrs['unit'] = 'years'
        flow = f.create_dataset('flow', data=np.array([100, 105, 110, np.nan, 120]))
        flow.attrs.update({'time_dependent': 'TRUE', 'unit': 'm3'})
    await r.open(folder + '/packed.h5', folder + '/unpacked.h5')
    values = "((p, k = 'packed.h5') => { const v = datasetValues(FileService.get(loadedFiles[k], p)); return [v.constructor.name, ...Array.from(v, x => (Number.isNaN(x) ? 'NaN' : x))]; })"
    check('a number stored is times the factor and plus the offset, and none where it says so', await r.ev(values + "('/flow')"), ['Float64Array', 100, 105, 110, 'NaN', 120])
    check('bytes that are said to have no sign', await r.ev(values + "('/bytes')"), ['Uint8Array', 1, 127, 128, 255])
    check('a number for none, in 32 bits', await r.ev(values + "('/gaps')"), ['Float32Array', 1, 'NaN', 3])
    check('whole numbers with none of those that are none stay whole', await r.ev(values + "('/whole')"), ['Int32Array', 5, 6, 7])
    compared = "(async (k, p) => (await compareRead({ fileKey: k }, [FileService.get(loadedFiles[k], p)])).map(v => Array.from(v, x => (Number.isNaN(x) ? 'NaN' : x))))"
    check('two files compared are compared by what is meant', await r.ev(f"Promise.all([{compared}('packed.h5', '/flow'), {compared}('unpacked.h5', '/flow')])"), [[[100, 105, 110, 'NaN', 120]]] * 2)
    await r.go('/flow')
    got = await r.look()
    line = (got['chart']['traces'] or [[None] * 4])[0]
    check('a chart over time draws them, with a gap', line[3], [100, 105, 110, None, 120] if line[3][3] is None else [100, 105, 110, 'NaN', 120])
    check('  and the script in Python reads them so', 'flow = unpacked("packed.h5", "/flow")' in str(await r.ev("(pyChartScript(document.getElementById('plotlyChart')) || {}).code")))
    script = str(await r.ev("(pyChartScript(document.getElementById('plotlyChart')) || {}).code"))
    start, end = script.index('@functools'), script.index('# The datasets the chart is drawn from.')
    where = {}
    exec('import functools\nfrom pathlib import Path\nimport h5py\nimport numpy as np\n' + f'FOLDER = Path({folder!r})\nTEXT = GRID = MINOR_GRID = ""\nPT = 1\n'
         + 'LogLocator = NullFormatter = AutoMinorLocator = FuncFormatter = None\n' + script[start:end], where)
    check('  as the page does', [None if np.isnan(v) else v for v in where['unpacked']('packed.h5', '/flow')], [100, 105, 110, None, 120])
    check('    those without a sign, and those in 32 bits', [list(where['unpacked']('packed.h5', '/bytes')), [None if np.isnan(v) else v for v in where['unpacked']('packed.h5', '/gaps')]], [[1, 127, 128, 255], [1, None, 3]])


async def of_dates(r, folder):
    print('\ndates')
    times = {
        'hours': ([0, 0.5, 36], 'hours since 2001-02-28 12:00:00', None, ['2001-02-28 12:00', '2001-02-28 12:30', '2001-03-02 00:00']),
        'zone': ([0, 1], 'days since 2000-01-01 00:00 +02:00', None, ['1999-12-31 22:00', '2000-01-01 22:00']),
        'noleap': ([58, 59, 365], 'days since 2004-01-01', 'noleap', ['2004-02-28', '2004-03-01', '2005-01-01']),
        'leap': ([58, 59, 366], 'days since 2004-01-01', 'standard', ['2004-02-28', '2004-02-29', '2005-01-01']),
        'old': ([0, 1], 'days since 1582-10-04', 'gregorian', ['1582-10-14', '1582-10-15']),
        'proleptic': ([0, 1], 'days since 1582-10-04', 'proleptic_gregorian', ['1582-10-04', '1582-10-05']),
        'seconds': ([0, 1.5], 'seconds since 1970-01-01T00:00:00Z', None, ['1970-01-01 00:00:00.000', '1970-01-01 00:00:01.500']),
        'days360': ([0, 30], 'days since 2000-01-01', '360_day', None),
        'months': ([0, 1], 'months since 2000-01-01', None, None),
        'words': ([0, 1], 'days since the flood', None, None),
        'wrong': ([0, 1], 'days since 2000-13-01', None, None),
    }
    with h5py.File(folder + '/dates.nc', 'w') as f:
        for name, (numbers, units, calendar, _) in times.items():
            along(f, name, np.array(numbers, 'f8'), units=units, **({'calendar': calendar} if calendar else {}))
            lies(f, f'by_{name}', [name], np.arange(float(len(numbers))))
    await r.open(folder + '/dates.nc')
    for name, (numbers, units, calendar, dates) in times.items():
        await r.go(f'/by_{name}')
        table = await r.ev('__table()')
        beside = [row[1] for row in table['rows']]
        # (the last day of the old calendar was the 4th, and the day after it the 15th of the new)
        want = dates if dates else [str(n) if n % 1 else str(int(n)) for n in numbers]
        check(f'{units}{", " + calendar if calendar else ""}', [beside, (await r.ev('__chart()'))['types'][0]], [want, 'date' if dates else 'linear'])
        if not dates:
            check('  which stay the numbers they are, with their unit', table['head'][1], f'{name} ({units})')


async def of_big(r, folder):
    print('\nmore than a chart shows each of')
    with h5py.File(folder + '/big.h5', 'w') as f:
        wide = np.add.outer(np.arange(3000, dtype='f4') * 10000, np.arange(2500, dtype='f4'))
        f.create_dataset('wide', data=wide)
        long = np.sin(np.arange(1500000) / 1e5)
        long[777777] = 50
        f.create_dataset('long', data=long)
        parts = f.create_dataset('parts', shape=(200, 700, 600), dtype='f8', chunks=(1, 70, 60), fillvalue=0)
        parts[7, :70, :60] = np.add.outer(np.arange(70) * 1000, np.arange(60))
        parts[:, 3, 2] = np.arange(200)
        for n, name in enumerate(('step', 'row', 'column')):
            parts.dims[n].label = name
    await r.open(folder + '/big.h5')
    await r.go('/wide')
    chart = await r.ev('__chart()')
    check('a matrix of 7,500,000: one row in two', [chart['traces'][0][4], chart['traces'][0][3]], [[1500, 2500], [1500, 1, 3, 5]])
    check('  the cells the values there', await r.ev("[[0, 0], [1, 7], [1499, 2499]].map(([i, j]) => document.getElementById('plotlyChart').data[0].z[i][j])"), [0, 20007, float(np.float32(2998 * 10000 + 2499))])
    check('  and it is said', chart['note'], 'Drawn with one row in 2: 7,500,000 values, more than a screen has room for.')
    await r.go('/long')
    await r.draw('line')
    got = await r.ev("""(() => { const t = document.getElementById('plotlyChart').data[0], y = Array.from(t.y), at = y.indexOf(50);
        return [y.length <= 200000, t.x[at], y.filter(v => v !== 50).every(v => v <= 1), t.x[0], t.x[t.x.length - 1] > 1499900]; })()""")
    check('a line of 1,500,000 has its one peak, where it is', got, [True, 777778, True, 1, True])
    check('  and is said to be drawn by the least and the greatest', (await r.ev('__chart()'))['note'], 'Drawn by the least and the greatest of each 15 values: 1,500,000 values.')
    await r.draw('histogram')

    print('\na dataset too large to be read whole')
    await r.go('/parts')
    await r.type_place('#histView', 'step', '8')
    got = await r.look()
    check('its matrix at a place is read', [await r.ev("[[0, 0], [69, 59], [70, 0], [3, 2]].map(([i, j]) => document.getElementById('plotlyChart').data[0].z[i][j])"), got['chart']['traces'][0][1]],
          [[0, 69059, 0, 7], 'parts, step 8'])
    check('  and is in the table', [got['table']['rows'][3][:4], got['table']['note']], [['4', '3000', '3001', '7'], 'The dataset is 641 MB large, and is read a part at a time.'])
    check('  with nothing said of all its values, and nothing to save them with', [got['table']['sum'], await r.ev("[...document.querySelectorAll('#info button')].map(b => b.textContent.trim()).filter(t => /CSV|Excel/.test(t))")], [[], []])
    await r.choose('#histView', 'Rows', 'step (200)')
    await r.choose('#histView', 'Columns', 'none: a line')
    await r.type_place('#histView', 'row', '4')
    await r.type_place('#histView', 'column', '3')
    await r.draw('line')
    check('a line through it', await r.ev("(() => { const y = document.getElementById('plotlyChart').data[0].y; return [y.length, y[0], y[7], y[199]]; })()"), [200, 0, 7, 199])


async def of_files(r, folder):
    print('\nsaved')
    await r.open(folder + '/climate.nc')
    await r.go('/temperature')
    text = (await r.saved('downloadChartData()')).decode()
    lines = list(csv.reader(io.StringIO(text)))
    check('the chart\'s CSV has the coordinates round the values', [lines[0], lines[1], lines[3]],
          [['temperature, time 2000-01-01'], ['lat / lon', '0', '90', '180', '270'], ['-30', '1', '1.1', '1.2', '1.3']])
    text = (await r.saved("[...document.querySelectorAll('#info .rb-values button')].find(b => /CSV/.test(b.textContent)).click()")).decode()
    lines = list(csv.reader(io.StringIO(text)))
    check('the dataset\'s has all of it, a line for each time and latitude', [len(lines), lines[0], [lines[1 + 5 * 2 + 3][:2], [round(float(v), 6) for v in lines[1 + 5 * 2 + 3][2:]]]],
          [31, ['time', 'lat', '0', '90', '180', '270'], [['2000-03-01', '30'], [value(2, 3, j) for j in range(4)]]])
    await r.go('/mean')
    text = (await r.saved('downloadChartData()')).decode()
    check('a line against dates has them', list(csv.reader(io.StringIO(text)))[:3], [['Series', 'X', 'Y'], ['mean', '2000-01-01', '0'], ['mean', '2000-02-01', '10']])

    print('\nin Excel')
    for path, head, at, want in (('/temperature', ['time', 'lat', 0, 90, 180, 270], 4 + 5 * 2 + 3, ['2000-03-01', 30, 23, 23.1, 23.2, 23.3]), ('/mean', ['time', 'Value'], 4 + 2, ['2000-03-01', 20])):
        await r.go(path)
        book = openpyxl.load_workbook(io.BytesIO(await r.saved("[...document.querySelectorAll('#info button')].find(b => /Excel/.test(b.textContent)).click()")))
        sheet = book['Data']
        cells = [c.value for c in sheet[at]]
        check(f'{path}: its places beside its values, the dates as dates', [[c.value for c in sheet[3]], [str(cells[0])[:10], *[round(float(v), 6) for v in cells[1:]]], sheet.cell(at, 1).is_date], [head, want, True])
    data = await r.saved('downloadChartDataAsExcel()')
    book = openpyxl.load_workbook(io.BytesIO(data))
    sheet = book['Data']
    head = next(row for row in range(1, 12) if sheet.cell(row, 1).value == 'time')
    check('a chart against dates: a column of dates, under their name', [[str(sheet.cell(head + 2 + k, 1).value)[:10] for k in range(6)], sheet.cell(head + 1, 1).value, sheet.cell(head, 2).value], [DATES, None, 'mean'])
    import zipfile
    chart = zipfile.ZipFile(io.BytesIO(data)).read('xl/charts/chart1.xml').decode()
    check('  and an axis that has them', ['yyyy-mm-dd' in chart, 'NaN' in chart, '<c:v>36526</c:v>' in chart], [True, False, True])


async def lazily(browser, folder):
    """The same steps on the same file in memory and read a piece at a time: what is shown must be the same."""
    print('\nread a piece at a time')
    shown = {}
    for how in ('never', 'always'):
        page = await browser.page(before=WITHIN + f"try {{ localStorage.setItem('kvot-rb-lazy', '{how}'); }} catch (e) {{ /* none */ }}")
        await page.ev('waitForH5Wasm().then(() => true)')
        r = Reader(page)
        await r.open(folder + '/climate.nc', *([folder + '/big.h5'] if os.path.exists(folder + '/big.h5') else []))
        got = [await page.ev("fileOrder.map(k => !!lazyStateOf(loadedFiles[k]))")]
        for path in ('/temperature', '/mean', '/salt', '/spread', '/labelled', '/plain', '/turned'):
            await r.go(path, 'climate.nc')
            await page.until('!_previewShown || (_previewShown.entries || [_previewShown]).every(i => i.samples)', 'read')
            await r.settled()
            got.append([path, await r.look()])
        await r.go('/temperature', 'climate.nc')
        await r.type_place('#histView', 'time', '4')
        await r.choose('#histView', 'Columns', 'none: a line')
        got.append(['a line', await r.look()])
        if os.path.exists(folder + '/big.h5'):
            await r.go('/parts', 'big.h5')
            await r.type_place('#histView', 'step', '8')
            await page.until("(document.getElementById('plotlyChart').data || [{}])[0].name === 'parts, step 8' && (__table() || {}).note !== 'Reading…'", 'the part read')
            await r.settled()
            got.append(['a part', await r.look(), await page.ev("document.getElementById('plotlyChart').data[0].z[69][59]")])
        got.append(['compared', await page.ev("(async () => (await compareRead({ fileKey: 'climate.nc' }, [FileService.get(loadedFiles['climate.nc'], '/temperature')])).map(v => Array.from(v).slice(1, 6)))()")])
        got.append(['said', [line for line in page.logs if 'fetched' in line or 'exception' in line]])
        shown[how] = got
        await page.close()
    check('it is', shown['always'][0], [True] * len(shown['always'][0]))
    for own, piece in zip(shown['never'][1:], shown['always'][1:]):
        check(f'{own[0]}: the same chart, fields and table', piece[1:], own[1:])


async def main():
    parts = {'maps': of_maps, 'lines': of_lines, 'views': of_views, 'packed': of_packed, 'dates': of_dates, 'big': of_big, 'files': of_files}
    wanted = sys.argv[1:] or [*parts, 'lazy']
    with tempfile.TemporaryDirectory() as folder:
        climate(folder + '/climate.nc')
        async with Browser() as browser:
            for name in wanted:
                if name == 'lazy':
                    await lazily(browser, folder)
                    continue
                page = await browser.page(before=WITHIN)
                await page.ev('waitForH5Wasm().then(() => true)')
                await parts[name](Reader(page), folder)
                check(f'nothing went wrong unseen ({name})', [line for line in page.logs if line.startswith(('exception', 'error'))], [])
                await page.close()
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
