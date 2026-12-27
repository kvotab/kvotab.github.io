/**
 * What a model has in it that somebody may be looking for an example of.
 *
 * Read off the model rather than written beside each example, so that it is
 * true of the example as it is.
 */

import { hasDistributions } from './edit.js';

const any = (...lists) => lists.some((list) => list?.length);

/** Each with the word it goes by, in the order they are offered. */
export const SHOWS = [
	{ id: 'decay', label: 'Radioactive decay', has: (m) => any(m.nuclides) || (m.index_lists ?? []).some((l) => l.for_contaminants) },
	{
		id: 'indices',
		label: 'Index lists',
		has: (m) => (m.index_lists ?? []).some((l) => !l.for_contaminants && !l.for_scenarios && !l.sub_set_of),
	},
	{ id: 'scenarios', label: 'Scenarios', has: (m) => (m.index_lists ?? []).some((l) => l.for_scenarios) },
	{ id: 'uncertain', label: 'Distributions', has: hasDistributions },
	{ id: 'lookups', label: 'Lookup tables', has: (m) => any(m.lookups) },
	{ id: 'events', label: 'Triggers and events', has: (m) => any(m.triggers, m.events) },
	{ id: 'recorders', label: 'Recorders', has: (m) => any(m.min_maxes, m.running_means, m.snapshots, m.delays) },
	{ id: 'farfield', label: 'Far-field path', has: (m) => any(m.farfields) },
	{ id: 'waste', label: 'Waste packages', has: (m) => any(m.waste_packages) },
	{ id: 'dydt', label: 'dy/dt terms', has: (m) => (m.compartments ?? []).some((c) => String(c.dydt ?? '').trim() !== '') },
	{ id: 'app', label: 'An app', has: (m) => !!m.app },
];

/** The ids of what a model shows, in the order of the list above. */
export const whatItShows = (model) => SHOWS.filter((s) => s.has(model ?? {})).map((s) => s.id);
