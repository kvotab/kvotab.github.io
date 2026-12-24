/**
 * What a report of a model can hold (./report.js), each to be had or not, in
 * the order it stands in one. On its own, for the Save window: it lists these
 * whenever it is opened, and the rest is only fetched when a report is made.
 */
export const REPORT_PARTS = [
	{ key: 'diagrams', label: 'Diagrams', says: 'of the model and of each sub-system' },
	{ key: 'equations', label: 'Equations', says: 'numbered, with what each symbol stands for' },
	{ key: 'data', label: 'Data', says: 'parameters, distributions, lookup tables, limits and measured data' },
	{ key: 'settings', label: 'Settings', says: 'index lists, half-lives, times, solver and tolerances' },
	{ key: 'results', label: 'Results', says: 'the chart as it stands, peaks and totals, and how they stand to the limits' },
];
