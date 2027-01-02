/* ==========================================================================
   THE (i) PANELS  (proj.html)

   What the page's (i) buttons tell, by the keys of their places in
   proj.html (data-info-key). kvot-info.js draws them and says how a topic is
   written; proj_init() hands them over. Only `code` and **bold** are marked
   up in them; links are in the page's own text, at its foot.
   ========================================================================== */

var INFO_TOPICS = {

	find: {
		kicker: 'Position',
		title: 'Go to a position',
		lead: 'Paste or type a position in any form, or look for a place or an address. The line under the box says how a position is read, and Enter goes there.',
		sections: [
			{ choices: [
				['Coordinates', 'A latitude and a longitude, in degrees or with minutes and seconds, or a pair in RT 90 or SWEREF 99: `59.329, 18.069`, `N 59° 19\' 45" E 18° 4\' 7"`, `6580745 674571`. A grid\'s numbers may come in either order.'],
				['A link to a map', 'An address copied from Google Maps, OpenStreetMap, Bing, Apple Maps, Min karta or another map that has the position in its address. A short link, such as `maps.app.goo.gl/…`, has none: open it, and copy the address it leads to.'],
				['The name of a place', 'A town, a lake, a church or anything else with a position in Wikidata. Press Enter, and choose from the list.'],
				['An address', 'A street, its number and the town, such as `Storgatan 5, Umeå`, or a postcode. It is looked for in OpenStreetMap, which has most streets in Sweden but not every number. Without the number you get the street, and the page says so.'],
				['A list', 'Several lines pasted at once can be taken as a list of points, further down the page.']
			] },
			{ heading: 'Which zone', text: 'A grid\'s numbers do not say which zone they are in. They are read in the zone chosen in the grid\'s panel, or in the national grid, whichever puts them in its own zone, and otherwise in the local zone they fit. To have them read in a certain one, write its name before them: `SWEREF 99 18 00 6579357 153904`.' },
			{ heading: 'Another place than you meant', text: 'The page tells a name from an address by the look of the words, and if there is none of the one it looks for the other. It looks in Sweden. The last lines of the list look for the other one, or outside Sweden too.' },
			{ heading: 'My position', text: 'Asks your device where it is. The circle on the map is as wide as the answer is unsure.' },
			{ heading: 'What is sent', text: 'The name or the address, to Wikidata or OpenStreetMap, when you press Enter, Go or one of those lines, and nothing while you type. On kvotab.se, OpenStreetMap is asked by way of a server of Kvot AB\'s, which keeps the answers for a month but not who asked. Coordinates and links are read in your browser.' },
			{ heading: 'Keys', list: [
				'`/` puts the keyboard in the box, from anywhere on the page.',
				'The down arrow goes into the list under the box, and Escape shuts it.'
			] }
		]
	},

	wgs84: {
		kicker: 'Position',
		title: 'Latitude and longitude',
		lead: 'The position, written in three ways. Type in any field, and everything else on the page follows.',
		sections: [
			{ heading: 'Writing them', list: [
				'A decimal comma is as good as a point.',
				'N, S, E and W may stand before or after the number, and so may the Swedish O, Ö and V. Without a letter, a minus sign is south or west.',
				'A whole position pasted into any field fills them all, in whichever form it is written.',
				'Enter, or leaving the field, writes out what it was read as. What cannot be read stays as you typed it, with a red edge, and the page says why.',
				'Copy takes the row as a pair that can be pasted back here, and into most maps.'
			] },
			{ heading: 'WGS 84 and SWEREF 99', text: 'GPS gives positions in WGS 84, which follows the whole earth. SWEREF 99 is fixed to the plate that Sweden is on, and the plate moves about 2.5 cm a year. The two have drifted almost a metre apart. This page takes them for the same.' }
		],
		facts: [['Ellipsoid', 'GRS 80'], ['a', '6 378 137 m'], ['1/f', '298.257222101']]
	},

	rt90: {
		kicker: 'Grid',
		title: 'RT 90',
		lead: 'The national grid before SWEREF 99. The general maps of Sweden were drawn in it up to 2006.',
		sections: [
			{ heading: 'X and Y', text: 'X counts metres north from the equator, and Y metres east, with 1 500 000 on the zone\'s own meridian. Both have seven digits.' },
			{ heading: 'The zones', text: [
				'The six zones are one system drawn about six meridians, 2.5 gon (2.25°) apart, so that a map of each part of the country is true to scale. **2.5 gon V** is the national one, and is used for the whole country. V is west, and O east, of the old observatory in Stockholm.',
				'Show zone draws the zone on the map, in the colour beside it, and Whole zone brings all of it into view. The panel turns red when the position is outside the zone: outside Sweden, or for a local zone outside its band of longitude.'
			] },
			{ heading: 'How exact it is', text: 'RT 90 and SWEREF 99 rest on different measurements, and no conversion between them is exact. The page uses the one that Lantmäteriet prescribes, the direct projection. By Lantmäteriet\'s figures it is just under 0.07 m off on average, and just over 0.2 m at most. From one RT 90 zone to another there is no such error.' }
		],
		facts: [['Ellipsoid', 'Bessel 1841'], ['a', '6 377 397.155 m'], ['1/f', '299.1528128']]
	},

	sweref99: {
		kicker: 'Grid',
		title: 'SWEREF 99',
		lead: 'Sweden\'s reference system today. N counts metres north from the equator, and E metres east.',
		sections: [
			{ choices: [
				['SWEREF 99 TM', 'The national grid: one zone for all of Sweden, drawn about 15° E. N has seven digits and E six. Its scale on that meridian is 0.9996, so a kilometre on the ground there is 999.6 m in the grid.'],
				['The twelve local zones', 'Each is drawn about the meridian it is named after: 18 00 is 18° 00′ E. The scale there is 1, so distances in the grid are very nearly those on the ground. Lantmäteriet has assigned each municipality one of them.']
			] },
			{ heading: 'Which zone', text: [
				'The line under the numbers names the local zone where the position is, and Use it chooses that zone. Show zone draws the zone on the map, in the colour beside it, and Whole zone brings all of it into view. The panel turns red when the position is outside the zone.',
				'Sweden is its land and its sea, out to the edge of its economic zone. A local zone is its municipalities, with their lakes and their sea out to the edge of the territorial waters, and beyond that the sea that is nearer to it than to any other. Every place in Sweden is in one local zone.',
				'The borders are simplified to about 200 m. Closer to one than that, the page can be wrong about the zone.'
			] }
		],
		facts: [['Ellipsoid', 'GRS 80'], ['E on the meridian, TM', '500 000 m'], ['E on the meridian, local', '150 000 m']]
	},

	map: {
		kicker: 'Map',
		title: 'The map',
		lead: 'Click the map to put the position there, or drag the marker. A double-click only zooms.',
		sections: [
			{ choices: [
				['Previous', 'Goes back to the position before this one, and on to those before it.'],
				['Copy link', 'Copies an address that opens this page as it is: the position, the two grids chosen, and how far the map is zoomed in.'],
				['Open in', 'Opens the position in Google Maps, OpenStreetMap or, for a place in Sweden, Lantmäteriet\'s Min karta.'],
				['Add to list', 'Puts the position on a line of its own in the list, further down the page.']
			] },
			{ heading: 'The outlines', list: [
				'A solid line is Sweden\'s border, on land and at sea: the national grids are for all that is inside it. No line follows the coast.',
				'A dashed line is a local zone: for RT 90 the part of Sweden in its band of longitude, and for SWEREF 99 its municipalities.',
				'A dotted line is the sea beyond the territorial waters that goes with a local SWEREF 99 zone.',
				'The straight line is the zone\'s central meridian.',
				'Click an outline for the zone\'s parameters.'
			] },
			{ heading: 'What is sent', text: 'The map is drawn by Jawg from OpenStreetMap\'s data, and the satellite images are Esri\'s. Your browser fetches both piece by piece as you look around, so those two can see which area you look at.' }
		]
	},

	list: {
		kicker: 'List',
		title: 'Convert a list',
		lead: 'Paste or type a list with one point on each line, or open a file. It is converted as it changes. For more than 2,000 rows, press Convert, or Ctrl+Enter in the list.',
		sections: [
			{ heading: 'What it reads', list: [
				'Columns with tabs, semicolons, commas or spaces between them. With spaces, a name of several words goes in double quotes.',
				'Numbers with commas or spaces of their own, as in `59,3293, 18,0686` and `6 580 745 674 571`. If they are taken apart in the wrong places, choose what stands between the columns.',
				'Decimal points and decimal commas. Latitude and longitude also with minutes and seconds.',
				'A first line with the columns\' names, or none.',
				'Files up to 5 MB: text such as CSV, Excel, GPX, KML and GeoJSON. Drop one anywhere on the page, if you like.',
				'Blank lines, and lines that start with `#`, are passed over.'
			] },
			{ heading: 'Which columns', text: 'The coordinates are taken from the columns named lat and lon, N and E, or X and Y, or else from the two whose numbers are a place in Sweden. A column that only counts the rows is passed over. The line under the list says how it was split, and the table under that marks the columns that are read. Choose others there if they are wrong.' },
			{ heading: 'Rows and pins', text: 'A row goes by its line in the list everywhere: beside the converted numbers, in the table and on the map. A pin is red where the point is outside a zone. Press a pin, or Show in the table, to make the point the page\'s position.' }
		]
	},

	written: {
		kicker: 'List',
		title: 'The converted list',
		lead: 'How the numbers are written, here and in a file.',
		sections: [
			{ choices: [
				['Between columns', 'What stands between the two numbers. A tab puts them in cells of their own when they are pasted into a spreadsheet.'],
				['Decimal mark', 'A comma suits a Swedish Excel. Commas cannot be both between the columns and in the numbers, so choosing one changes the other.'],
				['Decimals', 'What the last one is worth stands beside it. Minutes and seconds are written as finely as that many decimals of a degree.']
			] },
			{ heading: 'Save as', choices: [
				['CSV and Excel', 'The list\'s own columns, then the converted pair, a status and a note. The status is `valid`, `outside` for a point outside one of the two grids\' zones, or `error`. Where a tab is chosen between the columns, a CSV file has semicolons, since Excel opens a CSV file with tabs as a single column.'],
				['GeoJSON, KML and GPX', 'For map programs, Google Earth and GPS receivers. These always have latitude and longitude, with the rest as information on each point, and only the rows that could be converted.']
			] }
		]
	}
};
