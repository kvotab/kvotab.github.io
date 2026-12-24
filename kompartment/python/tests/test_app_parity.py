"""The package against the application: the same model, the same edit, the same file.

Every test here runs the application's own code (``src/domain/edit.js`` and
friends) through Node beside this package, and compares what the two make of
the model -- as JSON text, so key order counts too.
"""

from __future__ import annotations

import json
import math
import random
import unittest
from typing import Any, Callable, List

from helpers import EXAMPLES, app, differences, example, needs_app

import kompartment as kp
from kompartment import mentions
from kompartment.decay import default_chains, known_nuclides
from kompartment.jsonio import dumps, js_number


@needs_app
class OpeningAFile(unittest.TestCase):
    def test_every_example_opens_as_the_application_opens_it(self):
        for path in sorted(EXAMPLES.glob('*.json')):
            with self.subTest(example=path.name):
                raw = example(path.stem)
                py = kp.Model(raw).raw
                js = app('normalise', model=raw)['model']
                self.assertEqual(differences(py, js), [])
                self.assertEqual(dumps(py), dumps(js))

    def test_an_empty_chain_list_opens_and_is_extended_as_the_application_s(self):
        # `chains: []` is a list the model states -- no decay pairs at all --
        # where an absent one leaves the default pairs in force. A first pair
        # added to it is the only one: nothing is filled in from the default.
        raw = {'name': 'No chains', 'nuclides': ['Sr-90', 'Y-90'], 'chains': [],
               'compartments': [{'name': 'Soil', 'initial': '1'}]}
        m = kp.Model(raw)
        js = app('normalise', model=raw)['model']
        self.assertEqual(dumps(m.raw), dumps(js))
        self.assertEqual(m.decay_chains, [])
        self.assertTrue(m.has_own_chains)
        m.add_decay_pair('Sr-90', 'Y-90')
        js = app('edit', model=raw, ops=[['addDecayPair', 'Sr-90', 'Y-90', 1]])['model']
        self.assertEqual(dumps(m.raw), dumps(js))
        self.assertEqual(m.decay_chains, [('Sr-90', 'Y-90', 1)])

    def test_older_spellings_open_the_same(self):
        raw = {
            'name': 'Old', 'nuclides': ['Cs-137', 'Sr-90'],
            'simulation': {'startTime': 0, 'endTime': 100, 'solver': 'ode15s'},
            'compartments': [
                {'name': 'A', 'initial': {'Cs-137': '5', 'Sr-90': 2}, 'handleDecay': True},
                {'name': 'B', 'default': '3', 'perNuclide': False},
            ],
            'parameters': [{'name': 'k', 'valuesByNuclide': {'Cs-137': 0.1, 'Sr-90': '0.2'}}],
            'transfers': [{'name': 'AB', 'from': 'A', 'to': 'B', 'rate': 'k', 'multiplyByDonor': True}],
            'sources': [{'name': 'In', 'to': 'A', 'rate': '1'}],
            'discrete_events': [], 'aggregates': [],
        }
        py = kp.Model(raw).raw
        js = app('normalise', model=raw)['model']
        self.assertEqual(differences(py, js), [])

    def test_a_single_material_list_is_split_as_the_application_splits_it(self):
        raw = {
            'name': 'One list',
            'index_lists': [{'name': 'Nuclide', 'for_materials': True, 'indices': ['Cs-137', 'I-129']},
                            {'name': 'Element', 'mapping': {'to': 'Nuclide', 'pairs': []}, 'indices': []}],
            'compartments': [{'name': 'A', 'initial': '1', 'index_lists': ['Nuclide']}],
        }
        py = kp.Model(raw).raw
        js = app('normalise', model=raw)['model']
        self.assertEqual(differences(py, js), [])

    def test_a_transfer_s_copies_of_its_donor_setting_go_as_the_application_drops_them(self):
        # The copies an older import kept on each entry: the agreeing ones go,
        # an entry left with nothing goes with them, and one that disagrees stays.
        raw = {
            'name': 'Copies',
            'index_lists': [{'name': 'Objects', 'indices': [{'name': 'A'}, {'name': 'B'}, {'name': 'C'}]}],
            'compartments': [{'name': 'Pond', 'index_lists': ['Objects'], 'initial': '1'}],
            'transfers': [
                {'name': 'Out', 'from': 'Pond', 'to': None, 'index_lists': ['Objects'], 'rate': '0.1',
                 'entries': [{'index': {'Objects': 'A'}, 'rate': '0.2', 'multiply_by_donor': True},
                             {'index': {'Objects': 'B'}, 'multiply_by_donor': True},
                             {'index': {'Objects': 'C'}, 'rate': '3', 'multiply_by_donor': False}]},
                {'name': 'Flux', 'from': 'Pond', 'to': None, 'index_lists': ['Objects'], 'rate': '1',
                 'multiply_by_donor': False, 'entries': [{'index': {'Objects': 'A'}, 'multiply_by_donor': False}]},
            ],
        }
        py = kp.Model(raw).raw
        js = app('normalise', model=raw)['model']
        self.assertEqual(differences(py, js), [])
        self.assertEqual(dumps(py), dumps(js))
        by = {t['name']: t for t in py['transfers']}
        self.assertEqual(by['Out']['entries'], [{'index': {'Objects': 'A'}, 'rate': '0.2'},
                                                {'index': {'Objects': 'C'}, 'rate': '3', 'multiply_by_donor': False}])
        self.assertEqual(by['Flux']['entries'], [])

    def test_a_new_model_is_the_application_s_new_model(self):
        from kompartment.simulation import DEFAULTS
        blank = {
            'name': 'New model', 'description': '', 'simulation': dict(DEFAULTS, end_time=1000),
            'parameters': [], 'compartments': [], 'transfers': [], 'expressions': [], 'inflows': [],
        }
        js = app('normalise', model=blank)['model']
        new = kp.Model.new().raw
        # Dated now, as the application's New dates it -- and beside the name
        # and the description, as that one writes it.
        self.assertRegex(new.pop('created'), r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$')
        self.assertEqual(dumps(new), dumps(js))

    def test_state_counts_agree(self):
        for path in sorted(EXAMPLES.glob('*.json')):
            with self.subTest(example=path.name):
                raw = example(path.stem)
                self.assertEqual(kp.Model(raw).state_count(), app('count', model=raw)['count'])


# Each scenario: an example, the edits as edit.js spells them, and the same
# edits through this package.
Scenario = Callable[[kp.Model], Any]
SCENARIOS: List[Any] = [
    ('four-compartment', 'rename a compartment',
     [['renameBlock', 'C2', 'Middle']], lambda m: m.rename_block('C2', 'Middle')),
    ('four-compartment', 'rename a transfer an equation reads',
     [['renameBlock', 'TCOut', 'Out']], lambda m: m.rename_block('TCOut', 'Out')),
    ('four-compartment', 'rename a parameter',
     [['renameBlock', 'p12', 'k12']], lambda m: m.rename_block('p12', 'k12')),
    ('four-compartment', 'delete a transfer',
     [['deleteBlock', 'T3']], lambda m: m.delete_block('T3')),
    ('four-compartment', 'delete a compartment with its transfers, refused while read',
     [['deleteBlock', 'C4']], lambda m: m.delete_block('C4')),
    ('four-compartment', 'delete two blocks that read each other',
     [['deleteBlocks', ['C4', 'Outflow']]], lambda m: m.delete_blocks(['C4', 'Outflow'])),
    ('four-compartment', 'a sub-system, and a compartment moved into it',
     [['addSystem', {'name': 'Sub'}], ['moveBlock', 'C3', 'Sub']],
     lambda m: (m.add_system('Sub'), m.move_block('C3', 'Sub'))),
    ('four-compartment', 'move, rename and dissolve a sub-system',
     [['addSystem', {'name': 'Sub'}], ['moveBlock', 'C3', 'Sub'], ['moveBlock', 'p34', 'Sub'],
      ['renameSystem', 'Sub', 'Inner'], ['addSystem', {'name': 'Outer'}], ['moveSystem', 'Inner', 'Outer'],
      ['deleteSystem', 'Outer', {'contents': 'move'}]],
     lambda m: (m.add_system('Sub'), m.move_block('C3', 'Sub'), m.move_block('p34', 'Sub'),
                m.rename_system('Sub', 'Inner'), m.add_system('Outer'), m.move_system('Inner', 'Outer'),
                m.delete_system('Outer', contents='move'))),
    ('four-compartment', 'delete a sub-system with its contents, refused while read',
     [['addSystem', {'name': 'Sub'}], ['moveBlock', 'C3', 'Sub'], ['deleteSystem', 'Sub', {'contents': 'delete'}]],
     lambda m: (m.add_system('Sub'), m.move_block('C3', 'Sub'), m.delete_system('Sub', contents='delete'))),
    ('four-compartment', 'a name taken where a block moves is numbered',
     [['addSystem', {'name': 'Sub'}], ['addCompartment', {'name': 'C1', 'system': 'Sub'}], ['moveBlock', 'C1', 'Sub']],
     lambda m: (m.add_system('Sub'), m.add_compartment('C1', system='Sub'), m.move_block('C1', 'Sub'))),
    ('four-compartment', 'a shadowed spelling is refused',
     [['addSystem', {'name': 'Sub'}], ['moveBlock', 'T1', 'Sub'], ['addParameter', {'name': 'p12', 'system': 'Sub'}],
      ['moveBlock', 'C1', 'Sub']],
     lambda m: (m.add_system('Sub'), m.move_block('T1', 'Sub'), m.add_parameter('p12', system='Sub'),
                m.move_block('C1', 'Sub'))),
    ('four-compartment', 'transfers added and re-attached',
     [['addTransfer', 'C4', None, {'rate': '0.1'}], ['addTransfer', 'C1', 'C4', {}],
      ['setConnectionEnd', 'T3', 'to', 'C4'], ['setConnectionEnd', 'T', 'from', 'C2']],
     lambda m: (m.add_transfer('C4', None, '0.1'), m.add_transfer('C1', 'C4'),
                m.set_connection_end('T3', 'to', 'C4'), m.set_connection_end('T', 'from', 'C2'))),
    ('four-compartment', 'every kind of block added',
     [['addCompartment', {'name': 'C5'}], ['addExpression', {'name': 'E1', 'equation': 'C5*2'}],
      ['addParameter', {'name': 'q', 'value': 3}], ['addLookup', {'name': 'L1'}],
      ['addIndexOperation', {'name': 'Tot', 'target': 'C5'}],
      ['addAggregate', {'name': 'All', 'targets': ['C1', 'C2']}],
      ['addFunction', {'name': 'f', 'parameters': ['x', 'y'], 'equation': 'x*y'}],
      ['addRecorder', 'min_max', {'name': 'Peak', 'target': 'E1'}],
      ['addRecorder', 'trigger', {'name': 'Hit', 'first': 'E1', 'second': '5'}],
      ['addRecorder', 'snapshot', {'name': 'Snap', 'target': 'E1', 'trigger': 'Hit'}],
      ['addRecorder', 'running_mean', {'name': 'Avg', 'target': 'E1'}],
      ['addRecorder', 'delay', {'name': 'Late', 'target': 'E1', 'delay': '10'}],
      ['addSource', {'name': 'Feed', 'to': 'C5', 'rate': '1'}],
      ['addWastePackage', {'name': 'Pk'}], ['addDisruption', {'name': 'Ev'}]],
     lambda m: (m.add_compartment('C5'), m.add_expression('E1', 'C5*2'), m.add_parameter('q', 3),
                m.add_lookup('L1'), m.add_index_reduction('Tot', 'C5'),
                m.add_block_reduction('All', ['C1', 'C2']), m.add_function('f', ['x', 'y'], 'x*y'),
                m.add_min_max('Peak', 'E1'), m.add_trigger('Hit', 'E1', '5'),
                m.add_snapshot('Snap', 'E1', 'Hit'), m.add_running_mean('Avg', 'E1'),
                m.add_delay('Late', 'E1', '10'), m.add_inflow('C5', '1', name='Feed'),
                m.add_waste_package('Pk'), m.add_event('Ev'))),
    ('biosphere', 'a new dimension, a compartment on it, and what follows',
     [['addIndexList', {'name': 'Object', 'indices': ['A', 'B']}],
      ['setBlockDimensions', 'Soil', ['Radionuclides', 'Object']]],
     lambda m: (m.add_index_list('Object', ['A', 'B']), m.set_dimensions('Soil', ['Radionuclides', 'Object']))),
    ('biosphere', 'rename a radionuclide',
     [['renameIndex', 'Radionuclides', 'Cs-137', 'Cs137']],
     lambda m: m.rename_index('Radionuclides', 'Cs-137', 'Cs137')),
    ('biosphere', 'remove a material',
     [['removeIndex', 'Contaminants', 'Cs-137']], lambda m: m.remove_index('Contaminants', 'Cs-137')),
    ('biosphere', 'switch a nuclide off',
     [['setIndexEnabled', 'Radionuclides', 'Cs-137', False]],
     lambda m: m.set_index_enabled('Radionuclides', 'Cs-137', False)),
    ('biosphere', 'move a radionuclide, and the material with it',
     [['moveIndex', 'Radionuclides', 'Se-79', 'I-129']],
     lambda m: m.move_index('Radionuclides', 'Se-79', 'I-129')),
    ('biosphere', 'a material that does not decay stays where it is',
     [['addIndex', 'Contaminants', 'Water'], ['moveIndex', 'Contaminants', 'Water', 'Cl-36'],
      ['moveIndex', 'Radionuclides', 'I-129', None], ['moveIndex', 'Contaminants', 'Tc-99', None]],
     lambda m: (m.add_material('Water'), m.move_index('Contaminants', 'Water', 'Cl-36'),
                m.move_index('Radionuclides', 'I-129'), m.index_list('Contaminants').move_index('Tc-99'))),
    ('landscape', 'move an index, one in a sub-set, which keeps an order of its own, and one already there',
     [['moveIndex', 'Object', 'Forest', 'Lake'], ['moveIndex', 'Wetland', 'Mire', 'Lake'],
      ['moveIndex', 'Radionuclides', 'Pb-210', 'I-129'], ['moveIndex', 'Object', 'Lake', 'Mire'],
      ['moveIndex', 'Object', 'Mire', 'Mire']],
     lambda m: (m.move_index('Object', 'Forest', 'Lake'), m.index_list('Wetland').move_index('Mire', 'Lake'),
                m.move_index('Radionuclides', 'Pb-210', 'I-129'), m.move_index('Object', 'Lake', 'Mire'),
                m.move_index('Object', 'Mire', 'Mire'))),
    ('landscape', 'a list worked out from the model is not put in order',
     [['moveIndex', 'Compartments', 'Water', None]], lambda m: m.move_index('Compartments', 'Water')),
    ('landscape', 'an index the list does not hold is refused, as a place',
     [['moveIndex', 'Object', 'Lake', 'Sea']], lambda m: m.move_index('Object', 'Lake', 'Sea')),
    ('landscape', 'an index the list does not hold is refused',
     [['moveIndex', 'Object', 'Sea', None]], lambda m: m.move_index('Object', 'Sea')),
    ('biosphere', 'add nuclides',
     [['addIndex', 'Radionuclides', 'Ra-226'], ['addIndex', 'Radionuclides', 'Xx-999'],
      ['addIndex', 'Contaminants', 'Water']],
     lambda m: (m.add_index('Radionuclides', 'Ra-226'), m.add_index('Radionuclides', 'Xx-999'),
                m.add_material('Water'))),
    ('biosphere', 'per-index values',
     [['setEntryValue', 'Kd', {'Radionuclides': 'I-129'}, 'value', 3.5],
      ['setEntryValue', 'Soil', {'Radionuclides': 'Tc-99'}, 'initial', '5e9'],
      ['setEntryValue', 'Soil', {'Radionuclides': 'I-129'}, 'initial', '7'],
      ['clearEntryValue', 'Soil', {'Radionuclides': 'Tc-99'}, 'initial']],
     lambda m: (m['Kd'].set_value(3.5, at='I-129'), m['Soil'].set_value('5e9', at='Tc-99'),
                m['Soil'].set_value('7', at={'Radionuclides': 'I-129'}), m['Soil'].clear_value('Tc-99'))),
    ('decay-chain', 'decay pairs and half-lives',
     [['addDecayPair', 'Pu-241', 'U-233', 0.5], ['setDecayRatio', 'Pu-241', 'U-233', 0.25],
      ['removeDecayPair', 'Am-241', 'Np-237'], ['setHalfLife', 'Np-237', 1000], ['setHalfLife', 'U-233', 'stable']],
     lambda m: (m.add_decay_pair('Pu-241', 'U-233', 0.5), m.set_decay_ratio('Pu-241', 'U-233', 0.25),
                m.remove_decay_pair('Am-241', 'Np-237'), m.set_half_life('Np-237', 1000),
                m.set_half_life('U-233', 'stable'))),
    ('decay-chain', 'the decay pairs worked out again',
     [['removeDecayPair', 'Am-241', 'Np-237'], ['resetDecayChains'], ['addDecayPair', 'Pu-241', 'U-233', 0.5]],
     lambda m: (m.remove_decay_pair('Am-241', 'Np-237'), m.reset_decay_chains(), m.add_decay_pair('Pu-241', 'U-233', 0.5))),
    ('decay-chain', 'a loop is refused',
     [['addDecayPair', 'Np-237', 'Pu-241', 1]], lambda m: m.add_decay_pair('Np-237', 'Pu-241', 1)),
    ('decay-chain', 'the decay unit',
     [['setDecayUnit', 'mol']], lambda m: setattr(m, 'decay_unit', 'mol')),
    ('scenarios', 'rename the live scenario, and pick another',
     [['renameIndex', 'Climate', 'Present', 'Today'], ['setScenario', 'Drier']],
     lambda m: (m.rename_index('Climate', 'Present', 'Today'), setattr(m, 'scenario', 'Drier'))),
    ('landscape', 'rename an index list',
     [['renameIndexList', 'Object', 'Site']], lambda m: m.rename_index_list('Object', 'Site')),
    ('landscape', 'a list in use cannot be deleted',
     [['deleteIndexList', 'Wetland']], lambda m: m.delete_index_list('Wetland')),
    ('landscape', 'rename a compartment reductions read',
     [['renameBlock', 'Water', 'Lakewater']], lambda m: m.rename_block('Water', 'Lakewater')),
    ('landscape', 'a reduction follows its target',
     [['setBlockDimensions', 'Water', ['Radionuclides']]], lambda m: m.set_dimensions('Water', ['Radionuclides'])),
    ('recorders', 'rename a trigger recorders are driven by',
     [['renameBlock', 'Below_limit', 'Crossing']], lambda m: m.rename_block('Below_limit', 'Crossing')),
    ('recorders', 'rename what the recorders watch',
     [['renameBlock', 'Dose', 'DoseRate']], lambda m: m.rename_block('Dose', 'DoseRate')),
    ('waste-packages', 'rename packages an event fails',
     [['renameBlock', 'Canisters', 'Pkgs']], lambda m: m.rename_block('Canisters', 'Pkgs')),
    ('waste-packages', 'the release moved',
     [['setRelease', 'Canisters', 'Geosphere']], lambda m: m.set_release('Canisters', 'Geosphere')),
    ('waste-packages', 'packages an event acts on cannot be deleted',
     [['deleteBlock', 'Canisters']], lambda m: m.delete_block('Canisters')),
    ('waste-packages', 'a second release is refused',
     [['addTransfer', 'Canisters', 'Biosphere', {}]], lambda m: m.add_transfer('Canisters', 'Biosphere')),
    ('lookup-driver', 'rename a lookup table read as a function',
     [['renameBlock', 'Q_gw', 'Q']], lambda m: m.rename_block('Q_gw', 'Q')),
    ('farfield', 'switch a path release off, refused while read',
     [['setRelease', 'Rock', None]], lambda m: m.set_release('Rock', None)),
    ('farfield', 'rename a path',
     [['renameBlock', 'Rock', 'Path']], lambda m: m.rename_block('Rock', 'Path')),
    ('four-compartment', 'a transport, connected at both ends',
     [['addTransport', {'name': 'Tube'}], ['addTransfer', 'C1', 'Tube', {}], ['addTransfer', 'Tube', 'C4', {}],
      ['addTransportOperation', {'system': 'Tube', 'operation': 'sum'}]],
     lambda m: (m.add_transport('Tube'), m.add_transfer('C1', 'Tube'), m.add_transfer('Tube', 'C4'),
                m.add_transport_operation('Tube', operation='sum'))),
    ('four-compartment', 'a transport part cannot be deleted alone',
     [['addTransport', {'name': 'Tube'}], ['deleteBlock', 'Tube.Begin']],
     lambda m: (m.add_transport('Tube'), m.delete_block('Tube.Begin'))),
    ('four-compartment', 'a transport deleted whole',
     [['addTransport', {'name': 'Tube'}], ['deleteSystem', 'Tube', {'contents': 'delete'}]],
     lambda m: (m.add_transport('Tube'), m.delete_system('Tube', contents='delete'))),
    ('four-compartment', 'a sub-system switched off, and on again',
     [['addSystem', {'name': 'Sub'}], ['setSystemEnabled', 'Sub', False], ['setSystemEnabled', 'Sub', True]],
     lambda m: (m.add_system('Sub'), m.set_system_enabled('Sub', False), m.set_system_enabled('Sub', True))),
]


@needs_app
class EditingAModel(unittest.TestCase):
    def test_the_edits_the_application_makes(self):
        for name, what, ops, edit in SCENARIOS:
            with self.subTest(example=name, edit=what):
                raw = example(name)
                js = app('edit', model=raw, ops=ops)
                m = kp.Model(raw)
                try:
                    edit(m)
                    refused = None
                except kp.EditError as e:
                    refused = str(e)
                if 'error' in js:
                    self.assertIsNotNone(refused, f"the application refused this ({js['error']}); Python did not")
                    continue
                self.assertIsNone(refused, f'Python refused what the application did: {refused}')
                self.assertEqual(differences(m.to_dict(), js['model']), [])

    def test_a_new_list_of_series_starts_where_the_application_starts_it(self):
        # From the shorthand's count where that is one, and from the default where it could not be: a 0
        # typed into the field before the spacing changed is not a grid the model had. Halves round up.
        cases = {0: 250, 1: 250, 1.4: 250, 2.5: 3, 40: 40, 300.5: 301, 100000: 100000, 100001: 250, 1e9: 250,
                 None: 250, '40': 40, 'abc': 250, '': 250}
        for count, want in cases.items():
            for spacing in ('series', 'both'):
                with self.subTest(count=count, spacing=spacing):
                    raw = example('four-compartment')
                    raw['simulation'] = {**raw['simulation'], 'output_points': count}
                    js = app('edit', model=raw, ops=[['setSpacing', spacing]])
                    self.assertNotIn('error', js)
                    m = kp.Model(raw)
                    m.simulation.spacing = spacing
                    self.assertEqual(m.simulation.output_series[0].points, want)
                    self.assertEqual(differences(m.to_dict(), js['model']), [])

    def test_a_transfers_availability_follows_a_rename_and_holds_off_a_delete(self):
        raw = example('biosphere')
        raw['parameters'].append({'name': 'Lim', 'value': 2})
        raw['parameters'].append({'name': 'Cap', 'value': 5})
        raw['transfers'][2]['availability'] = {'scheme': 'limit', 'limit': 'Lim * 2', 'top': 'Cap'}
        js = app('edit', model=raw, ops=[['renameBlock', 'Lim', 'Solubility'], ['renameBlock', 'Cap', 'Capacity']])
        m = kp.Model(raw)
        m.rename_block('Lim', 'Solubility')
        m.rename_block('Cap', 'Capacity')
        self.assertEqual(m['Leaching'].raw['availability']['limit'], 'Solubility * 2')
        self.assertEqual(differences(m.to_dict(), js['model']), [])
        js = app('edit', model=js['model'], opened=True, ops=[['deleteBlock', 'Solubility']])
        self.assertIn('error', js)
        with self.assertRaises(kp.EditError):
            m.delete_block('Solubility')

    def test_an_app_on_the_model_follows_every_rename_as_the_application_s_does(self):
        # The App designer's app names blocks by qualified name and indices by
        # list: renames, moves, sub-system renames, index and list renames all
        # follow into it -- the same walks as src/domain/apps.js.
        raw = example('landscape')
        raw['app'] = {'pages': [{'name': 'Main', 'components': [
            {'id': 'c1', 'type': 'slider', 'target': {'kind': 'value', 'block': 'Kd', 'index': {'Radionuclides': 'Tc-99'}}},
            {'id': 'c2', 'type': 'slider', 'target': {'kind': 'value', 'block': 'discharge', 'factor': True}},
            {'id': 'c3', 'type': 'switch', 'target': {'kind': 'enabled', 'block': 'Discharge'}},
            {'id': 'c4', 'type': 'chart', 'series': [
                {'block': 'Water', 'index': {'Radionuclides': 'I-129', 'Object': 'Lake'}},
                {'block': 'Regolith held', 'index': {'Object': 'Mire'}},
                {'block': 'Downstream', 'index': {'Compartments': 'Water'}},
            ]},
        ]}]}
        ops = [['renameBlock', 'Water', 'Lakewater'], ['renameBlock', 'Regolith', 'Soil'],
               ['renameIndex', 'Radionuclides', 'Tc-99', 'Tc99'], ['renameIndexList', 'Object', 'Site'],
               ['addSystem', {'name': 'Sub'}], ['moveBlock', 'Kd', 'Sub'], ['renameSystem', 'Sub', 'Params']]
        js = app('edit', model=raw, ops=ops)
        self.assertNotIn('error', js)
        m = kp.Model(raw)
        m.rename_block('Water', 'Lakewater')
        m.rename_block('Regolith', 'Soil')
        m.rename_index('Radionuclides', 'Tc-99', 'Tc99')
        m.rename_index_list('Object', 'Site')
        m.add_system('Sub')
        m.move_block('Kd', 'Sub')
        m.rename_system('Sub', 'Params')
        self.assertEqual(differences(m.to_dict(), js['model']), [])
        self.assertEqual(dumps(m.to_dict()['app']), dumps(js['model']['app']))
        parts = {c['id']: c for c in js['model']['app']['pages'][0]['components']}
        self.assertEqual(parts['c1']['target'], {'kind': 'value', 'block': 'Params.Kd', 'index': {'Radionuclides': 'Tc99'}})
        self.assertEqual(parts['c4']['series'], [
            {'block': 'Lakewater', 'index': {'Radionuclides': 'I-129', 'Site': 'Lake'}},
            {'block': 'Soil held', 'index': {'Site': 'Mire'}},
            {'block': 'Downstream', 'index': {'Compartments': 'Lakewater'}},
        ])

    def test_what_names_a_block_outside_the_blocks_follows_as_the_application_s_does(self):
        # The endpoints, the switch times, what a sample varies, the pairs drawn
        # together, the categories, the peaks, the limits and measured data and
        # the chart's saved views: each a list of names -- the same walks as
        # src/domain/mentions.js.
        raw = example('landscape')
        raw['index_lists'].append({'name': 'Soils', 'indices': ['Clay', 'Clay, dry', 'Till [north]']})
        raw['parameters'].append({'name': 'Kx', 'index_lists': ['Object', 'Soils'], 'value': 1,
                                  'pdf': {'kind': 'unif', 'params': {'min': 1, 'max': 2}}})
        raw['parameters'].append({'name': 'share', 'index_lists': ['Compartments'], 'value': 1})
        raw['simulation'].update({
            'endpoints': ['Water', 'Regolith held', 'Gone'], 'switch_times': ['discharge', 100],
            'varied': ['Kd[Tc-99]', 'Kx[Lake][Clay, dry]', 'Kx[Lake][Till [north]]', 'Kx[Lake][Sand]'],
            'correlations': [{'a': 'Kx[Mire][Clay]', 'b': 'Kx[Lake][Clay, dry]', 'r': 0.5}, {'group': 'Kd', 'r': 0.9}],
            'categories': [{'label': 'High', 'output': 'Water [I-129, Lake]', 'stat': 'max', 'op': '>', 'value': 1}]})
        raw['derived'] = [{'name': 'Water peak', 'kind': 'max', 'of': 'Water [Tc-99, Lake]'},
                          {'name': 'Top', 'kind': 'max', 'of': 'Water peak'},
                          {'name': 'Into', 'kind': 'integral', 'of': 'share [Water]'}]
        raw['references'] = [{'kind': 'limit', 'of': 'Water', 'value': 1}, {'kind': 'limit', 'name': 'Set', 'of': 'Water peak', 'value': 2},
                             {'kind': 'data', 'of': 'Water [Tc-99, Lake]', 'points': [[1, 2], [3, 4, 3, 5]]}]
        raw['view'] = {**raw.get('view', {}), 'chart_views': [
            {'name': 'V', 'picks': [{'block': 'Water', 'labels': ['Water [Tc-99, Lake]', 'Water [I-129, Mire]']},
                                    {'block': 'Water peak'}],
             'split': {'Water': {'lines': 'Object', 'others': {'Object': 'panel', 'Radionuclides': 'Tc-99'}}}}]}
        ops = [['renameIndex', 'Radionuclides', 'Tc-99', 'Tc99'], ['renameIndex', 'Object', 'Lake', 'Pond'],
               ['renameIndex', 'Soils', 'Clay, dry', 'Dry clay'], ['renameIndex', 'Soils', 'Till [north]', 'Till'],
               ['renameIndexList', 'Object', 'Site'],
               ['renameBlock', 'Water', 'Lakewater'], ['renameBlock', 'Regolith', 'Soil'],
               ['addSystem', {'name': 'Sub'}], ['moveBlock', 'Kd', 'Sub'], ['moveBlock', 'Kx', 'Sub'],
               ['moveBlock', 'discharge', 'Sub'], ['moveBlock', 'Lakewater', 'Sub'], ['renameSystem', 'Sub', 'Params']]
        js = app('edit', model=raw, ops=ops)
        self.assertNotIn('error', js)
        m = kp.Model(raw)
        for op, *args in ops:
            {'renameIndex': m.rename_index, 'renameIndexList': m.rename_index_list, 'renameBlock': m.rename_block,
             'addSystem': lambda a: m.add_system(a['name']), 'moveBlock': m.move_block,
             'renameSystem': m.rename_system}[op](*args)
        got = m.to_dict()
        self.assertEqual(differences(got, js['model']), [])
        self.assertEqual([dumps(got[k]) for k in ('simulation', 'derived', 'references', 'view')],
                         [dumps(js['model'][k]) for k in ('simulation', 'derived', 'references', 'view')])
        self.assertEqual([r['of'] for r in got['references']],
                         ['Params.Lakewater', 'Water peak', 'Params.Lakewater [Tc99, Pond]'])
        sim = got['simulation']
        self.assertEqual(sim['endpoints'], ['Params.Lakewater', 'Soil held', 'Gone'])
        self.assertEqual(sim['switch_times'], ['Params.discharge', 100])
        self.assertEqual(sim['varied'], ['Params.Kd[Tc99]', 'Params.Kx[Pond][Dry clay]', 'Params.Kx[Pond][Till]',
                                         'Params.Kx[Lake][Sand]'])
        self.assertEqual([[c.get('a'), c.get('b'), c.get('group')] for c in sim['correlations']],
                         [['Params.Kx[Mire][Clay]', 'Params.Kx[Pond][Dry clay]', None], [None, None, 'Params.Kd']])
        self.assertEqual(sim['categories'][0]['output'], 'Params.Lakewater [I-129, Pond]')
        self.assertEqual([d['of'] for d in got['derived']],
                         ['Params.Lakewater [Tc99, Pond]', 'Water peak', 'share [Params.Lakewater]'])
        self.assertEqual(got['view']['chart_views'], [
            {'name': 'V', 'picks': [{'block': 'Params.Lakewater',
                                     'labels': ['Params.Lakewater [Tc99, Pond]', 'Params.Lakewater [I-129, Mire]']},
                                    {'block': 'Water peak'}],
             'split': {'Params.Lakewater': {'lines': 'Site', 'others': {'Site': 'panel', 'Radionuclides': 'Tc99'}}}}])

    def test_a_peak_nobody_named_is_named_again_as_the_application_does_it(self):
        # A `Peak of Water Tc-99 Lake` follows the block and the index in its
        # name, the peak of that peak follows it, and what the app and the chart
        # draw of the two goes with them. One somebody named keeps its name, and
        # is not taken for something a run made of a block called `Water`.
        raw = example('landscape')
        lake = 'Water [Tc-99, Lake]'
        kinds = [{'kind': k, 'of': lake} for k in ('max', 'time_of_max', 'min', 'integral', 'max')]
        # The times and the periods, as a name writes them: ties, text, none.
        kinds += [{'kind': 'at_time', 'of': lake, 'at': at} for at in (
            0, 10000, 99999.96, 100000, 100050, 12345.25, 123456789, 0.001, 0.00098765, 1e-7, 1e21, -250000, '1e4', None, 'x')]
        kinds += [{'kind': 'at_time', 'of': lake}]
        kinds += [{'kind': k, 'of': 'Water [I-129, Mire]', 'period': p} for k in (
            'period_mean', 'period_sum', 'period_change', 'period_rate') for p in (1, 10, 0.5, '100')]
        raw['derived'] = [{'name': 'Water peak', 'kind': 'max', 'of': lake}, {'name': 'Mean', 'kind': 'period_mean', 'of': lake}]
        for unit in ('year', 'd', None):
            with self.subTest(unit=unit):
                raw['simulation']['time_unit'] = unit
                derived = raw['derived'][:2]
                for d in kinds:
                    name, n = mentions.peak_name(raw, d), 2
                    while any(x['name'] == name for x in derived):
                        name, n = f'{mentions.peak_name(raw, d)} ({n})', n + 1
                    derived.append({**d, 'name': name})
                first = next(d['name'] for d in derived if d['name'].startswith('Peak of Water'))
                self.assertEqual(first, 'Peak of Water Tc-99 Lake')
                derived += [{'name': f'Peak time of {first}', 'kind': 'time_of_max', 'of': first},
                            {'name': 'The first', 'kind': 'max', 'of': first}]
                raw['derived'] = derived
                raw['view'] = {**raw.get('view', {}), 'chart_views': [
                    {'name': 'V', 'picks': [{'block': first, 'labels': [first]}, {'block': 'Water peak'}], 'split': {}}]}
                raw['app'] = {'pages': [{'name': 'P', 'components': [
                    {'id': 'c1', 'type': 'chart', 'series': [{'block': first}, {'block': 'Water peak'}, {'block': 'Water held'}]}]}]}
                ops = [['renameBlock', 'Water', 'Lakewater'], ['renameIndex', 'Radionuclides', 'Tc-99', 'Tc99'],
                       ['renameBlock', 'Regolith', 'Soil'], ['addSystem', {'name': 'Sub'}],
                       ['moveBlock', 'Lakewater', 'Sub'], ['renameIndex', 'Object', 'Lake', 'Pond, deep']]
                js = app('edit', model=raw, ops=ops)
                self.assertNotIn('error', js)
                m = kp.Model(raw)
                for op, *args in ops:
                    {'renameIndex': m.rename_index, 'renameBlock': m.rename_block,
                     'addSystem': lambda a: m.add_system(a['name']), 'moveBlock': m.move_block}[op](*args)
                got = m.to_dict()
                self.assertEqual(differences(got, js['model']), [])
                names = [d['name'] for d in got['derived']]
                self.assertEqual(names[:4], ['Water peak', 'Mean', 'Peak of Sub.Lakewater Tc99 Pond deep',
                                             'Peak time of Sub.Lakewater Tc99 Pond deep'])
                self.assertEqual(len(set(names)), len(names))
                self.assertFalse([n for n in names[2:-1] if 'Lakewater' not in n])
                now = 'Peak of Sub.Lakewater Tc99 Pond deep'
                self.assertEqual(got['derived'][-2:], [{'name': f'Peak time of {now}', 'kind': 'time_of_max', 'of': now},
                                                       {'name': 'The first', 'kind': 'max', 'of': now}])
                self.assertEqual(got['view']['chart_views'][0]['picks'], [{'block': now, 'labels': [now]}, {'block': 'Water peak'}])
                self.assertEqual([s['block'] for s in got['app']['pages'][0]['components'][0]['series']],
                                 [now, 'Water peak', 'Sub.Lakewater held'])

    def test_an_index_is_renamed_and_removed_in_every_list_that_holds_it(self):
        # A list and its sub-sets hold one set of indices, and a value is keyed on
        # whichever of them the block is indexed by. Carried into the sub-set's
        # own indices and no further, neither edit left a model that would load.
        raw = {'name': 'Sub', 'nuclides': ['I-129', 'U-238'],
               'index_lists': [{'name': 'Objects', 'indices': ['Lake', 'Mire', 'Field']},
                               {'name': 'Wet', 'sub_set_of': 'Objects', 'indices': ['Lake', 'Mire']},
                               {'name': 'Open', 'sub_set_of': 'Wet', 'indices': ['Lake']},
                               {'name': 'Kind', 'indices': ['Water', 'Land'], 'mapping': {'to': 'Objects', 'pairs': [
                                   {'from': 'Water', 'to': 'Lake'}, {'from': 'Land', 'to': 'Field'}]}}],
               'parameters': [{'name': 'depth', 'index_lists': ['Wet'], 'value': 1, 'entries': [
                                  {'index': {'Wet': 'Lake'}, 'value': 5}, {'index': {'Wet': 'Mire'}, 'value': 0.5}]},
                              {'name': 'area', 'index_lists': ['Open'], 'value': 2, 'entries': [
                                  {'index': {'Open': 'Lake'}, 'value': 9}]}],
               'expressions': [{'name': 'deep', 'index_lists': [], 'equation': 'depth[Lake] * area[Lake]'}]}
        for ops in ([['renameIndex', 'Objects', 'Lake', 'Pond']], [['renameIndex', 'Wet', 'Lake', 'Pond']],
                    [['renameIndex', 'Open', 'Lake', 'Pond']], [['removeIndex', 'Objects', 'Mire']],
                    [['removeIndex', 'Wet', 'Mire']], [['renameIndex', 'Open', 'Lake', 'Field']]):
            with self.subTest(ops=ops):
                js = app('edit', model=raw, ops=ops)
                m = kp.Model(raw)
                try:
                    for op, *args in ops:
                        {'renameIndex': m.rename_index, 'removeIndex': m.remove_index}[op](*args)
                except kp.EditError as e:
                    self.assertEqual(str(e), js.get('error'))
                    continue
                self.assertNotIn('error', js)
                self.assertEqual(differences(m.to_dict(), js['model']), [])
                self.assertEqual(m.check(), kp.Model(js['model']).check())
        m = kp.Model(raw)
        m.rename_index('Open', 'Lake', 'Pond')
        got = m.to_dict()
        self.assertEqual([[index if isinstance(index, str) else index['name'] for index in l['indices']]
                          for l in got['index_lists'][-4:-1]], [['Pond', 'Mire', 'Field'], ['Pond', 'Mire'], ['Pond']])
        self.assertEqual(got['expressions'][0]['equation'], 'depth[Pond] * area[Pond]')
        self.assertEqual(got['index_lists'][-1]['mapping']['pairs'][0], {'from': 'Water', 'to': 'Pond'})

    def test_the_chain_a_profile_is_along_follows_a_rename_as_the_application_s_does(self):
        # A Profile part names the chain it draws -- a far-field path, or a
        # transport by its Begin -- as a series names its block: the bundled
        # far-field example has two of them, and a rename, a move into a
        # sub-system and that sub-system's rename all follow into both.
        raw = example('farfield')
        before = [c['chain'] for c in raw['app']['pages'][0]['components'] if c['type'] == 'profile']
        self.assertEqual(before, [{'block': 'Rock'}, {'block': 'Rock'}])
        ops = [['renameBlock', 'Rock', 'Path'], ['addSystem', {'name': 'Sub'}], ['moveBlock', 'Path', 'Sub'],
               ['renameSystem', 'Sub', 'Geosphere']]
        js = app('edit', model=raw, ops=ops)
        self.assertNotIn('error', js)
        m = kp.Model(raw)
        m.rename_block('Rock', 'Path')
        m.add_system('Sub')
        m.move_block('Path', 'Sub')
        m.rename_system('Sub', 'Geosphere')
        self.assertEqual(differences(m.to_dict(), js['model']), [])
        self.assertEqual(dumps(m.to_dict()['app']), dumps(js['model']['app']))
        after = [c['chain'] for c in m.to_dict()['app']['pages'][0]['components'] if c['type'] == 'profile']
        self.assertEqual(after, [{'block': 'Geosphere.Path'}, {'block': 'Geosphere.Path'}])

    def test_a_shape_that_stands_for_a_sub_system_follows_it_as_the_application_s_does(self):
        # A shape of a scene may name a sub-system by its path, for all it
        # holds: a rename of the sub-system follows into it, as into the
        # names of the blocks inside it, and so does a move into another.
        raw = {
            'name': 'Vault in rock',
            'simulation': {'startTime': 0, 'endTime': 100, 'solver': 'ode15s'},
            'systems': ['Vault'],
            'compartments': [
                {'name': 'Waste', 'system': 'Vault', 'initial': '1'},
                {'name': 'Rock', 'initial': '0'},
            ],
            'transfers': [{'name': 'escape', 'from': 'Vault.Waste', 'to': 'Rock', 'rate': '0.1'}],
            'scenes': [{'name': 'Site', 'shapes': [
                {'id': 'v', 'form': 'box', 'at': [0, 0, 0], 'size': [1, 1, 1], 'series': [{'block': 'Vault'}]},
                {'id': 'w', 'form': 'box', 'at': [2, 0, 0], 'size': [1, 1, 1], 'series': [{'block': 'Vault.Waste'}]},
                {'id': 'r', 'form': 'box', 'at': [4, 0, 0], 'size': [1, 1, 1], 'series': [{'block': 'Rock'}]},
            ]}],
        }
        ops = [['renameSystem', 'Vault', 'Silo'], ['addSystem', {'name': 'Area'}], ['moveSystem', 'Silo', 'Area']]
        js = app('edit', model=raw, ops=ops)
        self.assertNotIn('error', js)
        m = kp.Model(raw)
        m.rename_system('Vault', 'Silo')
        m.add_system('Area')
        m.move_system('Silo', 'Area')
        self.assertEqual(differences(m.to_dict(), js['model']), [])
        shapes = m.to_dict()['scenes'][0]['shapes']
        self.assertEqual([s['series'][0]['block'] for s in shapes], ['Area.Silo', 'Area.Silo.Waste', 'Rock'])

    def test_a_rename_reaches_inside_panels_and_tabs_as_the_application_s_does(self):
        # Parts inside a panel, inside a tab of a set of tabs, and a file
        # nested far deeper than an app is read: both walks stop at the same
        # depth, so what follows a rename is the same part for part.
        deep: Any = {'id': 'z', 'type': 'chart', 'series': [{'block': 'Water', 'index': {'Object': 'Lake'}}]}
        for i in range(12):
            deep = {'id': f'd{i}', 'type': 'panel' if i % 2 else 'tabs', 'components': [deep],
                    'tabs': [{'name': 't', 'components': [deep]}, 'not a tab']}
        raw = example('landscape')
        raw['app'] = {'pages': [{'name': 'Main', 'components': [
            {'id': 'p1', 'type': 'panel', 'title': 'Inputs', 'components': [
                {'id': 'c1', 'type': 'slider', 'target': {'kind': 'value', 'block': 'Kd', 'index': {'Radionuclides': 'Tc-99'}}},
                {'id': 't1', 'type': 'tabs', 'tabs': [
                    {'name': 'One', 'components': [
                        {'id': 'c2', 'type': 'chart', 'series': [{'block': 'Water', 'index': {'Object': 'Lake'}}]}]},
                    {'name': 'Two', 'components': [
                        {'id': 'c3', 'type': 'value', 'series': [{'block': 'Regolith held', 'index': {'Object': 'Mire'}}]}]},
                ]},
            ]},
            deep, 7, None,
        ]}, 'not a page']}
        ops = [['renameBlock', 'Water', 'Lakewater'], ['renameBlock', 'Regolith', 'Soil'],
               ['renameIndex', 'Radionuclides', 'Tc-99', 'Tc99'], ['renameIndexList', 'Object', 'Site']]
        js = app('edit', model=raw, ops=ops)
        self.assertNotIn('error', js)
        m = kp.Model(raw)
        m.rename_block('Water', 'Lakewater')
        m.rename_block('Regolith', 'Soil')
        m.rename_index('Radionuclides', 'Tc-99', 'Tc99')
        m.rename_index_list('Object', 'Site')
        self.assertEqual(dumps(m.to_dict()['app']), dumps(js['model']['app']))
        panel = js['model']['app']['pages'][0]['components'][0]
        tabs = panel['components'][1]['tabs']
        self.assertEqual(panel['components'][0]['target']['index'], {'Radionuclides': 'Tc99'})
        self.assertEqual(tabs[0]['components'][0]['series'], [{'block': 'Lakewater', 'index': {'Site': 'Lake'}}])
        self.assertEqual(tabs[1]['components'][0]['series'], [{'block': 'Soil held', 'index': {'Site': 'Mire'}}])

    def test_an_app_index_that_is_not_a_name_is_passed_over_as_the_application_passes_it(self):
        raw = example('landscape')
        raw['app'] = {'pages': [{'components': [
            {'id': 'c1', 'type': 'chart', 'series': [{'block': 'Water', 'index': {'Object': ['Lake'], 'Radionuclides': 5}}]},
        ]}]}
        js = app('edit', model=raw, ops=[['renameIndex', 'Object', 'Lake', 'Pond'], ['renameIndexList', 'Object', 'Site']])
        self.assertNotIn('error', js)
        m = kp.Model(raw)
        m.rename_index('Object', 'Lake', 'Pond')
        m.rename_index_list('Object', 'Site')
        self.assertEqual(differences(m.to_dict(), js['model']), [])
        self.assertEqual(dumps(m.to_dict()['app']), dumps(js['model']['app']))

    def test_a_sub_system_is_written_once_after_a_rename_move_or_delete(self):
        base = {'name': 'Nested', 'systems': ['Outer', 'Outer.Inner', 'Y'],
                'compartments': [{'name': 'A', 'system': 'Outer.Inner', 'initial': '1'},
                                 {'name': 'B', 'system': 'Y', 'initial': '0'}]}
        for what, ops, edit in [
                ('rename', [['renameSystem', 'Outer', 'Top']], lambda m: m.rename_system('Outer', 'Top')),
                ('move', [['moveSystem', 'Outer', 'Y']], lambda m: m.move_system('Outer', 'Y')),
                ('dissolve', [['deleteSystem', 'Outer']], lambda m: m.delete_system('Outer'))]:
            with self.subTest(edit=what):
                js = app('edit', model=base, ops=ops)
                m = kp.Model(base)
                edit(m)
                systems = js['model']['systems']
                self.assertEqual(len(systems), len(set(systems)), systems)
                self.assertEqual(differences(m.to_dict(), js['model']), [])

    def test_a_sub_system_renamed_or_moved_takes_the_layout_of_those_inside_it(self):
        # A nested sub-system's layout entry -- its node on the diagram, its place on the
        # transfer grid -- is keyed by its path, and goes where the path goes.
        base = {'name': 'Nested', 'systems': ['Outer', 'Outer.Inner', 'Outer.Inner.Deep', 'Y'],
                'compartments': [{'name': 'A', 'system': 'Outer.Inner', 'initial': '1'},
                                 {'name': 'D', 'system': 'Outer.Inner.Deep', 'initial': '0'},
                                 {'name': 'B', 'system': 'Y', 'initial': '0'}],
                'layout': {'Outer': {'x': 1, 'y': 2, 'matrix': 1}, 'Outer.Inner': {'x': 3, 'y': 4, 'matrix': 0},
                           'Outer.Inner.Deep': {'x': 5, 'y': 6}, 'Outer.Inner.A': {'x': 7, 'y': 8, 'matrix': 1},
                           'Y': {'x': 9, 'y': 10, 'matrix': 0}}}
        for what, ops, edit, inner in [
                ('rename', [['renameSystem', 'Outer', 'Top']], lambda m: m.rename_system('Outer', 'Top'), 'Top.Inner'),
                ('move', [['moveSystem', 'Outer', 'Y']], lambda m: m.move_system('Outer', 'Y'), 'Y.Outer.Inner')]:
            with self.subTest(edit=what):
                js = app('edit', model=base, ops=ops)
                self.assertNotIn('error', js)
                m = kp.Model(base)
                edit(m)
                layout = js['model']['layout']
                self.assertEqual(layout.get(inner), {'x': 3, 'y': 4, 'matrix': 0}, layout)
                self.assertEqual(layout.get(inner + '.Deep'), {'x': 5, 'y': 6}, layout)
                self.assertEqual(differences(m.to_dict(), js['model']), [])

    def test_groups_go_where_their_sub_system_goes(self):
        # A group sorts the blocks of one sub-system and changes no id. It goes where its
        # sub-system goes; a block that leaves the sub-system leaves it, and a sub-system that
        # moves leaves the group of the one it left; dissolving a sub-system brings its groups
        # out into the one around it, numbered past those there, and what was in none lands in
        # the group the sub-system sat in.
        base = {'name': 'Grouped', 'systems': ['Outer', 'Outer.Inner', 'Y'],
                'groups': [{'name': 'G', 'system': 'Outer'}, {'name': 'H', 'system': 'Outer', 'group': 'G'},
                           {'name': 'G'}, {'name': 'W', 'system': 'Outer.Inner', 'collapsed': True},
                           {'name': 'Loop', 'system': 'Y', 'group': 'Loop'}],
                'compartments': [{'name': 'A', 'system': 'Outer', 'group': 'H', 'initial': '1'},
                                 {'name': 'B', 'system': 'Outer', 'initial': '0'},
                                 {'name': 'C', 'system': 'Outer.Inner', 'group': 'W', 'initial': '0'},
                                 {'name': 'D', 'system': 'Y', 'group': 'Nowhere', 'initial': '0'}],
                'transfers': [{'name': 'AB', 'from': 'Outer.A', 'to': 'Outer.B', 'rate': '1', 'system': 'Outer',
                               'group': 'H'}],
                'layout': {'Outer': {'x': 1, 'y': 2, 'group': 'G'}, 'Outer.Inner': {'group': 'G'},
                           'Outer.A': {'x': 3, 'y': 4}}}
        for what, ops, edit in [
                ('rename', [['renameSystem', 'Outer', 'Top']], lambda m: m.rename_system('Outer', 'Top')),
                ('move', [['moveSystem', 'Outer', 'Y']], lambda m: m.move_system('Outer', 'Y')),
                ('move the inner one out', [['moveSystem', 'Outer.Inner', '']],
                 lambda m: m.move_system('Outer.Inner', '')),
                ('dissolve', [['deleteSystem', 'Outer']], lambda m: m.delete_system('Outer')),
                ('dissolve the inner one', [['deleteSystem', 'Outer.Inner']],
                 lambda m: m.delete_system('Outer.Inner')),
                ('delete with what is in it', [['deleteSystem', 'Outer', {'contents': 'delete'}]],
                 lambda m: m.delete_system('Outer', contents='delete')),
                ('move a block out', [['moveBlock', 'Outer.A', 'Y']], lambda m: m.move_block('Outer.A', 'Y'))]:
            with self.subTest(edit=what):
                js = app('edit', model=base, ops=ops)
                self.assertNotIn('error', js)
                m = kp.Model(base)
                edit(m)
                self.assertEqual(differences(m.to_dict(), js['model']), [])

    # A model with something of every kind a group edit touches: blocks in and out of
    # groups, a nested sub-system with a shape drawn inside it, transfers and an inflow
    # filed with their donor, a group with a place on the grid's diagonal, a bend and a
    # pipe on the diagram.
    GROUPED = {
        'name': 'Grouping', 'systems': ['Basin', 'Basin.Inner', 'Other'],
        'groups': [{'name': 'Old', 'system': 'Basin', 'matrix': 2, 'x': 40, 'y': 60}],
        'compartments': [{'name': 'Pond', 'system': 'Basin', 'initial': '1'},
                         {'name': 'Well', 'system': 'Basin', 'initial': '0'},
                         {'name': 'Lake', 'system': 'Basin', 'group': 'Old', 'initial': '0'},
                         {'name': 'Deep', 'system': 'Basin.Inner', 'initial': '0'},
                         {'name': 'Sea', 'initial': '0'}],
        'parameters': [{'name': 'k', 'system': 'Basin', 'value': 0.1}],
        'transfers': [{'name': 'Seep', 'from': 'Basin.Pond', 'to': 'Basin.Well', 'rate': 'k', 'system': 'Basin'},
                      {'name': 'Down', 'from': 'Basin.Well', 'to': 'Basin.Inner.Deep', 'rate': '0.2',
                       'system': 'Basin'},
                      {'name': 'Out', 'from': 'Basin.Lake', 'to': 'Sea', 'rate': '0.3', 'system': 'Basin',
                       'group': 'Old'}],
        'inflows': [{'name': 'Rain', 'to': 'Basin.Pond', 'rate': '1', 'system': 'Basin'}],
        'shapes': [{'id': 'sh1', 'figure': 'sticky', 'system': 'Basin.Inner', 'x': 0, 'y': 0, 'w': 100, 'h': 60},
                   {'id': 'sh2', 'figure': 'rect', 'system': 'Basin', 'x': 5, 'y': 5, 'w': 100, 'h': 60}],
        'layout': {'Basin.Pond': {'x': 100, 'y': 100, 'matrix': 0}, 'Basin.Well': {'x': 300, 'y': 100},
                   'Basin.Lake': {'x': 500, 'y': 100}, 'Basin.Inner': {'x': 300, 'y': 300, 'matrix': 1},
                   'Basin.Inner.Deep': {'x': 50, 'y': 50}, 'Basin.k': {'x': 100, 'y': 250},
                   'edge:Basin.Seep': {'x': 200, 'y': 80}, 'edge:Basin.Down@Basin': {'x': 310, 'y': 200},
                   'Sea': {'x': 600, 'y': 400}},
    }

    def test_group_edits_are_the_application_s(self):
        # Every group edit of the API, one after the other, against the application's own:
        # the same model after each.
        steps: List[Any] = [
            (['addGroup', {'name': 'Wells', 'system': 'Basin', 'members': ['Basin.Pond', 'Basin.Well']}],
             lambda m: m.add_group('Wells', 'Basin', members=['Basin.Pond', 'Basin.Well'])),
            (['addGroup', {'system': 'Basin', 'members': ['Basin.Pond']}],
             lambda m: m.add_group(None, 'Basin', members=['Basin.Pond'])),
            (['addGroup', {'name': 'Empty', 'system': 'Basin', 'group': None, 'at': {'x': 33.4, 'y': 50.6}}],
             lambda m: m.add_group('Empty', 'Basin', group=None, position=(33.4, 50.6))),
            (['setGroup', ['Basin.Inner', 'group:Basin.Empty', 'group:Basin.Old'], 'group:Basin.Wells'],
             lambda m: m.set_group(['Basin.Inner', 'group:Basin.Empty', 'group:Basin.Old'], 'group:Basin.Wells')),
            (['setGroup', ['Basin.Well'], None], lambda m: m.set_group('Basin.Well', None)),
            (['setGroup', ['Basin.k'], 'group:Basin.Group'], lambda m: m.set_group(['Basin.k'], 'group:Basin.Group')),
            (['renameGroup', 'group:Basin.Wells', 'Bores'], lambda m: m.rename_group('group:Basin.Wells', 'Bores')),
            (['setGroupCollapsed', 'group:Basin.Bores', True], lambda m: m.set_group_collapsed('group:Basin.Bores')),
            (['setGroupBox', 'group:Basin.Bores', {'x': 10.5, 'y': 20, 'w': 5000, 'h': 10}],
             lambda m: m.set_group_box('group:Basin.Bores', x=10.5, y=20, w=5000, h=10)),
            (['shiftGroup', 'group:Basin.Bores', 15, -5.5], lambda m: m.shift_group('group:Basin.Bores', 15, -5.5)),
            (['setGroupBox', 'group:Basin.Bores', {'w': None}], lambda m: m.set_group_box('group:Basin.Bores', w=None)),
            (['setGroupCollapsed', 'group:Basin.Bores', False],
             lambda m: m.set_group_collapsed('group:Basin.Bores', False)),
            (['addGroup', {'name': 'Top', 'members': ['Sea']}], lambda m: m.add_group('Top', members=['Sea'])),
            (['dissolveGroup', 'group:Basin.Group'], lambda m: m.dissolve_group('group:Basin.Group')),
            (['deleteGroup', 'group:Basin.Bores'], lambda m: m.delete_group('group:Basin.Bores')),
        ]
        m = kp.Model(self.GROUPED)
        for k, (op, edit) in enumerate(steps, 1):
            with self.subTest(step=k, op=op[0]):
                edit(m)
                js = app('edit', model=self.GROUPED, ops=[s[0] for s in steps[:k]])
                self.assertNotIn('error', js)
                self.assertEqual(differences(m.to_dict(), js['model']), [])
                self.assertEqual(dumps(m.to_dict()), dumps(js['model']))
        # Deleting the group took the sub-system in it, and the shape drawn inside that.
        self.assertEqual([sh['id'] for sh in m.raw['shapes']], ['sh2'])
        self.assertNotIn('Basin.Inner', m.systems)

    def test_group_edits_the_application_refuses_are_refused(self):
        for op, edit in [
                (['setGroup', ['Sea'], 'group:Basin.Old'], lambda m: m.set_group(['Sea'], 'group:Basin.Old')),
                (['setGroup', ['Basin.Pond'], 'group:Basin.Nope'], lambda m: m.set_group(['Basin.Pond'], 'group:Basin.Nope')),
                (['setGroup', ['Nothing'], None], lambda m: m.set_group(['Nothing'], None)),
                (['setGroup', ['group:Basin.Old'], 'group:Basin.Old'],
                 lambda m: m.set_group(['group:Basin.Old'], 'group:Basin.Old')),
                (['addGroup', {'name': 'Old', 'system': 'Basin'}], lambda m: m.add_group('Old', 'Basin')),
                (['addGroup', {'name': '2x', 'system': 'Basin'}], lambda m: m.add_group('2x', 'Basin')),
                (['addGroup', {'name': 'G', 'system': 'Nowhere'}], lambda m: m.add_group('G', 'Nowhere')),
                (['addGroup', {'name': 'G', 'members': ['Basin.Lake']}], lambda m: m.add_group('G', members=['Basin.Lake'])),
                (['addGroup', {'name': 'G', 'system': 'Basin', 'members': ['Sea']}],
                 lambda m: m.add_group('G', 'Basin', members=['Sea'])),
                (['renameGroup', 'group:Basin.Old', 'not a name'], lambda m: m.rename_group('group:Basin.Old', 'not a name')),
                (['dissolveGroup', 'group:Nope'], lambda m: m.dissolve_group('group:Nope')),
                (['deleteGroup', 'group:Basin.Nope'], lambda m: m.delete_group('group:Basin.Nope'))]:
            with self.subTest(op=op):
                js = app('edit', model=self.GROUPED, ops=[op])
                self.assertIn('error', js)
                m = kp.Model(self.GROUPED)
                with self.assertRaises(kp.EditError):
                    edit(m)
                # Refused, and nothing changed: a group made for members that cannot go in is taken away again.
                self.assertEqual(dumps(m.to_dict()), dumps(app('normalise', model=self.GROUPED)['model']))
        # A group whose contents are still read from outside is not deleted.
        raw = json.loads(json.dumps(self.GROUPED))
        raw['expressions'] = [{'name': 'Watch', 'equation': 'Basin.Pond'}]
        raw['groups'].append({'name': 'Held', 'system': 'Basin'})
        raw['compartments'][0]['group'] = 'Held'
        js = app('edit', model=raw, ops=[['deleteGroup', 'group:Basin.Held']])
        self.assertIn('error', js)
        with self.assertRaises(kp.EditError):
            kp.Model(raw).delete_group('group:Basin.Held')


@needs_app
class TheSameArithmetic(unittest.TestCase):
    def test_numbers_are_written_as_javascript_writes_them(self):
        rng = random.Random(7)
        values: List[float] = [0.0, -0.0, 1.0, 0.1, 1e21, 1e-7, 1.5e-5, 123456789012345680000.0, 5e-324,
                               1.7976931348623157e308, 100.0, 2 ** 53, 0.000001, 0.0000001, 1e20, 1e22]
        values += [rng.uniform(-1, 1) * 10 ** rng.randint(-30, 30) for _ in range(2000)]
        values += [float(rng.randint(-10 ** 6, 10 ** 6)) for _ in range(200)]
        strings = app('numbers', values=values)['strings']
        for v, s in zip(values, strings):
            self.assertEqual(js_number(v), s, v)

    def test_default_decay_chains(self):
        rng = random.Random(11)
        pool = known_nuclides()
        cases = [['U-238', 'U-234', 'Th-230', 'Ra-226', 'Pb-210', 'Po-210'],
                 ['Pu-241', 'Am-241', 'Np-237', 'U-233', 'Th-229'], ['Cs-137'], ['Xx-1', 'Cs-137']]
        cases += [rng.sample(pool, rng.randint(2, 40)) for _ in range(25)]
        for nuclides in cases:
            for ceiling in (math.inf, 1e6):
                with self.subTest(nuclides=nuclides[:4], ceiling=ceiling):
                    js = app('chains', nuclides=nuclides, ceiling=None if math.isinf(ceiling) else ceiling)['chains']
                    py = default_chains(nuclides, ceiling)
                    self.assertEqual(len(py), len(js))
                    for (p1, d1, b1), (p2, d2, b2) in zip(py, js):
                        self.assertEqual((p1, d1), (p2, d2))
                        self.assertAlmostEqual(b1, b2, delta=1e-15 * max(1.0, abs(b2)))

    def test_review_stamps(self):
        for path in sorted(EXAMPLES.glob('*.json')):
            with self.subTest(example=path.name):
                raw = example(path.stem)
                m = kp.Model(raw)
                js = app('stamps', model=raw)['stamps']
                for b in m.blocks():
                    self.assertEqual(m.review_stamp(b), js[b.qualified_name], b.qualified_name)


@needs_app
class TheSolverCatalogue(unittest.TestCase):
    """The solvers a model may name, what they are called and what each reads,
    as ``src/ode/solvers.js`` has them -- every place this package keeps a copy."""

    def test_the_solvers_are_the_application_s(self):
        from kompartment.engine.runner import SOLVER_LABELS
        from kompartment.engine.solverset import SOLVERS as RUNNABLE
        from kompartment.importers._eco_maps import SOLVER_LABELS as ECO_LABELS
        from kompartment.io.ecoexport import SOLVER_TO_ECO, SOLVER_WHY, SOLVER_EXACT
        from kompartment.simulation import SOLVER_OPTIONS, SOLVERS
        js = app('catalogue')
        self.assertEqual(list(SOLVERS), js['ids'])
        self.assertEqual({k: list(SOLVER_OPTIONS.get(k, ())) for k in SOLVERS}, js['options'])
        for labels in (SOLVER_LABELS, ECO_LABELS):
            self.assertEqual(list(labels.items()), list(js['labels'].items()))
        self.assertEqual(sorted(RUNNABLE), sorted(SOLVERS))
        self.assertEqual(sorted(SOLVER_TO_ECO), sorted(SOLVERS))
        self.assertEqual(sorted(SOLVER_WHY), sorted(set(SOLVERS) - SOLVER_EXACT))
        # Every ported method is the Python solver's, through the one adapter.
        from kompartment.engine.solvers.julia.adapter import ALGORITHMS
        self.assertEqual(sorted(ALGORITHMS), sorted(js['ported']))

    def test_the_switching_solver_s_account_reads_alike(self):
        from kompartment.simulation import add_method_steps, describe_method_steps
        described = [{'stepsBy': {'Tsit5': 1, 'Rosenbrock23': 300}, 'switches': 1},
                     {'stepsBy': {'Vern7': 12}, 'switches': 0}, {'stepsBy': {'Tsit5': 2}},
                     {'stepsBy': {'Tsit5': 33, 'KrylovFBDF': 1, 'FBDF': 2.5}, 'switches': 2}, {'stepsBy': {}},
                     {'nsteps': 3}, {}]
        added = [[{'stepsBy': {'Tsit5': 3}, 'switches': 1}, {'nsteps': 4}, {'stepsBy': {'Tsit5': 2, 'FBDF': 5}}],
                 [{'nsteps': 1}], [{'stepsBy': {}}]]
        js = app('catalogue', describe=described, add=added)
        self.assertEqual([describe_method_steps(s) for s in described], js['described'])
        # This engine's spelling, folded the application's way.

        def spelt(d):
            return {('steps_by' if k == 'stepsBy' else k): v for k, v in d.items()}
        mine = []
        for parts in added:
            into = {}
            for part in parts:
                add_method_steps(into, spelt(part))
            mine.append(into)
        self.assertEqual(mine, [spelt(d) for d in js['added']])


def scene_edit(m: kp.Model, op: List[Any]) -> Any:
    """One edit of a scene, spelt as edit.js spells it, made through this package: by the model's
    own method where the edit can be written as one, and by the function under it where what is
    asked is not something a keyword could carry."""
    from kompartment import scenes as sc
    fn, *a = op
    plain = len(a) > 2 and isinstance(a[2], dict) and all(isinstance(k, str) and k.isidentifier() for k in a[2])
    if fn == 'addScene':
        return m.add_scene(*a)
    if fn == 'renameScene':
        return m.rename_scene(*a)
    if fn == 'removeScene':
        return m.remove_scene(*a)
    if fn == 'duplicateScene':
        return m.duplicate_scene(*a)
    if fn == 'addSceneShape':
        if len(a) == 2:
            return m.add_scene_shape(*a)
        return m.add_scene_shape(a[0], a[1], **a[2]) if plain else sc.add_scene_shape(m.raw, *a)
    if fn == 'updateSceneShape':
        return m.update_scene_shape(a[0], a[1], **a[2]) if plain else sc.update_scene_shape(m.raw, *a)
    if fn == 'reformSceneShape':
        return m.reform_scene_shape(*a)
    if fn == 'removeSceneShapes':
        return m.remove_scene_shapes(*a)
    if fn == 'moveSceneShapes':
        return m.move_scene_shapes(*a)
    if fn == 'duplicateSceneShapes':
        return m.duplicate_scene_shapes(*a)
    if fn == 'repeatSceneShape':
        how = a[2]
        if isinstance(how, dict) and set(how) <= {'count', 'step', 'along'} and 'count' in how and 'step' in how:
            return m.repeat_scene_shape(a[0], a[1], how['count'], how['step'], how.get('along', ''))
        return sc.repeat_scene_shape(m.raw, *a)
    if fn == 'setSceneMap':
        return m.set_scene_map(*a)
    raise AssertionError(f'no scene edit called {fn}')


@needs_app
class Scenes(unittest.TestCase):
    """A scene -- the model drawn as what it stands for -- read and edited as the application's
    src/domain/scenes.js reads and edits one: the same file afterwards, and the same refusals."""

    def both(self, raw: Any, ops: List[List[Any]]) -> Any:
        """The edits made by the application and by this package; the two models, or the two refusals."""
        js = app('edit', model=raw, ops=ops)
        m = kp.Model(raw)
        refused = None
        done = 0
        try:
            for op in ops:
                scene_edit(m, op)
                done += 1
        except kp.EditError as e:
            refused = str(e)
        if 'error' in js:
            self.assertEqual(refused, js['error'])
            self.assertEqual(done, js['at'])
        else:
            self.assertIsNone(refused, f'Python refused what the application did: {refused}')
        self.assertEqual(differences(m.to_dict(), js['model']), [])
        self.assertEqual(dumps(m.to_dict().get('scenes')), dumps(js['model'].get('scenes')))
        return m, js

    def test_a_scene_is_built_as_the_application_builds_it(self):
        raw = example('waste-packages')
        ops = [
            ['addScene'], ['addScene', '  Vault  '], ['addScene', ''],
            ['addSceneShape', 'Vault', 'box'],
            ['addSceneShape', 'Vault', 'box', {'at': [0, 0, -60], 'size': [20, 160.5, 12], 'name': 'Rock'}],
            ['addSceneShape', 'Vault', 'cylinder', {'at': [1.5, -2, -55], 'radius': 0.525, 'height': 4.8,
                                                    'series': [{'block': 'NearField'}]}],
            ['addSceneShape', 'Vault', 'cylinder', {'radius': 2, 'height': 30, 'axis': 'y', 'turn': 30}],
            ['addSceneShape', 'Vault', 'ring', {'radius': 0.9, 'inner': 0.525, 'height': 5, 'colour': 'amber'}],
            ['addSceneShape', 'Vault', 'ring', {'radius': 3}],
            ['addSceneShape', 'Vault', 'outline', {'at': [100, 50, 0], 'height': 2.5,
                                                   'points': [[-10, -5], [12.25, -4], [9, 8], [-7, 6.5]],
                                                   'series': [{'block': 'Biosphere', 'index': {'Radionuclides': 'Cs-137'}},
                                                              {'block': 'Geosphere'}]}],
            ['updateSceneShape', 'Vault', 's2', {'turn': 45, 'colour': 'slate', 'name': ''}],
            ['updateSceneShape', 'Vault', 's2', {'turn': 0, 'colour': '', 'size': [1, 2, 3]}],
            ['updateSceneShape', 'Vault', 's4', {'axis': 'z'}],
            ['updateSceneShape', 'Vault', 's3', {'axis': 'x', 'series': []}],
            ['updateSceneShape', 'Vault', 's5', {'radius': 2, 'inner': 1.25}],
            ['reformSceneShape', 'Vault', 's1', 'cylinder'],
            ['reformSceneShape', 'Vault', 's1', 'ring'],
            ['reformSceneShape', 'Vault', 's3', 'box'],
            ['reformSceneShape', 'Vault', 's4', 'box'],
            ['reformSceneShape', 'Vault', 's5', 'ring'],
            ['moveSceneShapes', 'Vault', ['s1', 's7', 'nope'], [0.1, 0.2, -0.3]],
            ['moveSceneShapes', 'Vault', ['s1'], [0.2, 0.1, 0.3]],
            ['moveSceneShapes', 'Vault', ['s2'], [1e-7, -1e-7, 4.9999995e-7]],
            ['moveSceneShapes', 'Vault', ['s2'], [-2.5e-6, 2.5e-6, -1.5e-6]],
            ['duplicateSceneShapes', 'Vault', ['s7', 's2']],
            ['duplicateSceneShapes', 'Vault', ['s3'], [5, 0, 0.125]],
            ['repeatSceneShape', 'Vault', 's3', {'count': 4, 'step': [0, 6.1, 0]}],
            ['removeSceneShapes', 'Vault', ['s9', 's2', 'nope']],
            ['duplicateScene', 'Vault'], ['duplicateScene', 'Vault'],
            ['renameScene', 'Vault copy', 'The vault, again'],
            ['removeScene', 'Scene 1'],
        ]
        m, js = self.both(raw, ops)
        self.assertEqual([s['name'] for s in js['model']['scenes']], ['Vault', 'Vault copy 2', 'The vault, again', 'Scene 2'])
        self.assertEqual([s['name'] for s in m.scenes], ['Vault', 'Vault copy 2', 'The vault, again', 'Scene 2'])
        # Each step of the way, too: an edit's own answer is the application's file after it.
        for upto in (4, 9, 15, 20, 24, 28):
            with self.subTest(upto=upto):
                self.both(raw, ops[:upto])

    def test_a_row_steps_through_an_index_list_and_ends_where_the_list_does(self):
        raw = example('landscape')
        ops = [
            ['addScene', 'Row'],
            ['addSceneShape', 'Row', 'box', {'series': [{'block': 'Water', 'index': {'Object': 'Lake'}},
                                                        {'block': 'Regolith', 'index': {'Object': 'Mire', 'Radionuclides': 'Tc-99'}},
                                                        {'block': 'Downstream'}]}],
            ['repeatSceneShape', 'Row', 's1', {'count': 10, 'step': [30, 0, 0], 'along': 'Object'}],
            ['repeatSceneShape', 'Row', 's1', {'count': 3, 'step': [0, 0.1, 0], 'along': 'Radionuclides'}],
            ['repeatSceneShape', 'Row', 's2', {'count': 2, 'step': [0, 0, 1]}],
        ]
        m, js = self.both(raw, ops)
        shown = [[(s['block'], s.get('index')) for s in shape.get('series', [])] for shape in m.scenes[-1]['shapes']]
        self.assertEqual(shown[0][0], ('Water', {'Object': 'Lake'}))
        self.assertIn(('Water', {'Object': 'Mire'}), [s[0] for s in shown])
        # One step is all the list has after the Mire, so the row along Object is two long whatever
        # was asked: the shape, and one more. Along the nuclides it is three, and the last row two.
        ids = [shape['id'] for shape in m.scenes[-1]['shapes']]
        self.assertEqual(ids, ['s1', 's3', 's4', 's2', 's5'])
        self.assertEqual([s[1][1] for s in shown], [
            {'Object': 'Mire', 'Radionuclides': 'Tc-99'}, {'Object': 'Mire', 'Radionuclides': 'Ra-226'},
            {'Object': 'Mire', 'Radionuclides': 'Pb-210'}, {'Object': 'Forest', 'Radionuclides': 'Tc-99'},
            {'Object': 'Forest', 'Radionuclides': 'Tc-99'}])

    def test_a_scene_follows_the_model_and_its_part_follows_the_scene(self):
        # The bundled examples carry scenes: a rename of a block, of an index and of a list, and a
        # move into a sub-system, follow into what their shapes show; and a scene's rename into the
        # part of the app that shows it.
        raw = example('landscape')
        ops = [['renameBlock', 'Water', 'Lakewater'], ['renameIndex', 'Object', 'Mire', 'Bog'],
               ['renameIndexList', 'Object', 'Site'], ['addSystem', {'name': 'Sub'}], ['moveBlock', 'Regolith', 'Sub'],
               ['renameSystem', 'Sub', 'Ground'], ['renameScene', 'Landscape', 'From above']]
        js = app('edit', model=raw, ops=ops)
        self.assertNotIn('error', js)
        m = kp.Model(raw)
        m.rename_block('Water', 'Lakewater')
        m.rename_index('Object', 'Mire', 'Bog')
        m.rename_index_list('Object', 'Site')
        m.add_system('Sub')
        m.move_block('Regolith', 'Sub')
        m.rename_system('Sub', 'Ground')
        self.assertEqual(m.rename_scene('Landscape', 'From above'), 'From above')
        self.assertEqual(differences(m.to_dict(), js['model']), [])
        self.assertEqual(dumps(m.to_dict()['scenes']), dumps(js['model']['scenes']))
        shown = [s for shape in m.scenes[0]['shapes'] for s in shape.get('series', [])]
        self.assertIn({'block': 'Lakewater', 'index': {'Site': 'Bog'}}, shown)
        self.assertIn({'block': 'Ground.Regolith', 'index': {'Site': 'Lake'}}, shown)
        part = m.raw['app']['pages'][0]['components'][0]
        self.assertEqual((part['type'], part['scene']), ('scene', 'From above'))

    def test_whatever_a_file_holds_for_scenes_is_read_as_the_application_reads_it(self):
        # Every edit reads the scenes and writes them back whole, so an edit that changes nothing
        # else shows what the reading keeps of a file written by hand, or by something else.
        long = 'n' * 70
        emoji = '\U0001F600' * 40
        shapes: List[Any] = [
            {'form': 'box'}, {'form': 'Box'}, {'form': 'sphere'}, {'form': 5}, 'box', None, 7, [], {},
            {'id': 's3', 'form': 'box', 'at': [1, '2', None], 'size': [0, -1, 2.5]},
            {'id': 's3', 'form': 'box', 'at': 'here', 'size': {'0': 1}},
            {'id': 'a b', 'form': 'box', 'at': [1e9, -1e9, 1.0000001e9], 'size': [1e9, 1e10, 1e-300]},
            {'id': 'ok_id-1', 'form': 'box', 'at': [True, False, 0.5], 'size': [True, 1, 1], 'extra': 1, 'radius': 9},
            {'id': 's' + '9' * 9, 'form': 'box', 'name': long, 'turn': 0, 'colour': 'pink'},
            {'id': 's' + '9' * 10, 'form': 'box', 'name': emoji, 'turn': -0.0, 'colour': 'RED'},
            {'id': 'x' * 41, 'form': 'box', 'name': 7, 'turn': 360, 'colour': 'red'},
            {'form': 'box', 'turn': 360.5}, {'form': 'box', 'turn': -360}, {'form': 'box', 'turn': '30'},
            {'form': 'cylinder'}, {'form': 'cylinder', 'radius': 0, 'height': -1, 'axis': 'z'},
            {'form': 'cylinder', 'radius': 2, 'height': 3, 'axis': 'x', 'inner': 1, 'size': [1, 1, 1]},
            {'form': 'cylinder', 'axis': 'Y'}, {'form': 'cylinder', 'axis': ['x']},
            {'form': 'ring'}, {'form': 'ring', 'radius': 2, 'inner': 2}, {'form': 'ring', 'radius': 2, 'inner': 3},
            {'form': 'ring', 'radius': 2, 'inner': 1.5, 'axis': 'y'}, {'form': 'ring', 'radius': 3, 'inner': '1'},
            {'form': 'outline'}, {'form': 'outline', 'points': [[0, 0], [1, 0]]},
            {'form': 'outline', 'points': [[0, 0], [1, 0], [1, 1]], 'height': 0},
            {'form': 'outline', 'points': [[0, 0], [1], 'p', [1, 0, 5], [None, 1], [1, 1], ['2', 2], [2, 3]]},
            {'form': 'outline', 'points': [[k, k * k % 7] for k in range(450)], 'height': 2},
            {'form': 'box', 'series': 'Water'}, {'form': 'box', 'series': []},
            {'form': 'box', 'series': [{'block': 'Water'}, {'block': ''}, {'block': 5}, 'Water', None, {},
                                       {'block': 'Water', 'index': {}}, {'block': 'Water', 'index': []},
                                       {'block': 'Water', 'index': {'Object': 'Lake', '': 'x', '__proto__': 'y',
                                                                   'N': 5, 'F': 1.5, 'B': True, 'L': ['a'], 'Z': None}},
                                       {'block': 'W' * 450, 'index': {'10': 'a', 'b': 'c', '2': 'd', '01': 'e', '-1': 'f'}},
                                       {'block': 'Water', 'extra': 1, 'index': {f'k{i}': 'v' for i in range(20)}}]},
            {'form': 'box', 'series': [{'block': f'B{i}'} for i in range(40)]},
        ]
        scenes: List[Any] = [
            {'name': 'A', 'shapes': shapes}, {'name': 'A', 'shapes': shapes[:12]}, {'name': ' A ', 'shapes': 'none'},
            {'name': '', 'shapes': []}, {'shapes': [{'form': 'box'}]}, {'name': 5}, {'name': 'Scene 1'}, {'name': long},
            {'name': emoji}, 'a scene', None, 3, [], {'name': '  padded ﻿', 'more': True},
        ]
        for label, value in [('a list of everything', scenes), ('not a list', {'name': 'A'}), ('text', 'scenes'),
                             ('empty', []), ('nothing in it', [None, 5]), ('too many', [{'name': f'S{i}'} for i in range(30)])]:
            with self.subTest(scenes=label):
                raw = example('landscape')
                raw['scenes'] = value
                self.both(raw, [['addScene', 'One more']])
        # A scene of more shapes than one may have keeps the first of them.
        raw = example('landscape')
        raw['scenes'] = [{'name': 'Many', 'shapes': [{'form': 'box', 'at': [k, 0, 0]} for k in range(5003)]}]
        m, js = self.both(raw, [['moveSceneShapes', 'Many', ['s1', 's5000'], [0, 1, 0]]])
        self.assertEqual(len(m.scenes[0]['shapes']), 5000)

    def test_an_edit_of_a_scene_is_refused_in_the_application_s_words(self):
        base = [['addScene', 'V'], ['addSceneShape', 'V', 'box'], ['addSceneShape', 'V', 'ring', {'radius': 2, 'inner': 1}],
                ['addSceneShape', 'V', 'outline', {'points': [[0, 0], [4, 0], [4, 3]]}],
                ['addSceneShape', 'V', 'cylinder', {'series': [{'block': 'Water', 'index': {'Object': 'Lake'}}]}],
                ['addSceneShape', 'V', 'box', {'at': [6e8, 0, 0]}]]
        refusals = [
            ['addScene', 'V'], ['addScene', ' V '], ['renameScene', 'W', 'X'], ['renameScene', 'V', '  '],
            ['renameScene', 'Landscape', 'V'], ['removeScene', 'W'], ['removeScene', 5], ['duplicateScene', None],
            ['addSceneShape', 'W', 'box'], ['addSceneShape', 'V', 'sphere'], ['addSceneShape', 'V', 5],
            ['addSceneShape', 'V', 'outline'], ['addSceneShape', 'V', 'outline', {'points': [[0, 0], [1, 1]]}],
            ['addSceneShape', 'V', 'box', {'radius': 1}], ['addSceneShape', 'V', 'box', {'id': 's9'}],
            ['addSceneShape', 'V', 'cylinder', {'size': [1, 1, 1]}], ['addSceneShape', 'V', 'cylinder', {'inner': 1}],
            ['addSceneShape', 'V', 'box', {'name': 5}], ['addSceneShape', 'V', 'box', {'at': [0, 0]}],
            ['addSceneShape', 'V', 'box', {'at': [0, 0, '1']}], ['addSceneShape', 'V', 'box', {'at': [0, 0, 2e9]}],
            ['addSceneShape', 'V', 'box', {'size': [1, 0, 1]}], ['addSceneShape', 'V', 'box', {'size': 3}],
            ['addSceneShape', 'V', 'cylinder', {'radius': 0}], ['addSceneShape', 'V', 'cylinder', {'radius': '1'}],
            ['addSceneShape', 'V', 'cylinder', {'height': -2}], ['addSceneShape', 'V', 'cylinder', {'axis': 'up'}],
            ['addSceneShape', 'V', 'cylinder', {'axis': 5}],
            ['addSceneShape', 'V', 'ring', {'inner': 0.5}], ['addSceneShape', 'V', 'ring', {'inner': 0.75}],
            ['addSceneShape', 'V', 'ring', {'radius': 1, 'inner': 1}], ['addSceneShape', 'V', 'ring', {'inner': 'a'}],
            ['addSceneShape', 'V', 'outline', {'points': [[0, 0], [1, 1], [2]]}],
            ['addSceneShape', 'V', 'outline', {'points': [[k, k % 3] for k in range(401)]}],
            ['addSceneShape', 'V', 'box', {'turn': 400}], ['addSceneShape', 'V', 'box', {'turn': 'east'}],
            ['addSceneShape', 'V', 'box', {'colour': 'pink'}], ['addSceneShape', 'V', 'box', {'colour': 5}],
            ['addSceneShape', 'V', 'box', {'colour': ['red']}], ['addSceneShape', 'V', 'box', {'colour': {'a': 1}}],
            ['addSceneShape', 'V', 'box', {'series': 'Water'}], ['addSceneShape', 'V', 'box', {'series': [{'block': ''}]}],
            ['addSceneShape', 'V', 'box', {'series': [{'block': f'B{i}'} for i in range(33)]}],
            ['updateSceneShape', 'V', 's9', {'turn': 1}], ['updateSceneShape', 'V', 5, {'turn': 1}],
            ['updateSceneShape', 'V', 's1', {'form': 'ring'}], ['updateSceneShape', 'V', 's1', {'radius': 1}],
            ['updateSceneShape', 'V', 's2', {'radius': 1}], ['updateSceneShape', 'V', 's2', {'radius': 0.5}],
            ['updateSceneShape', 'V', 's2', {'inner': 2}], ['updateSceneShape', 'V', 's3', {'points': []}],
            ['updateSceneShape', 'V', 's3', {'size': [1, 1, 1]}],
            ['reformSceneShape', 'V', 's3', 'box'], ['reformSceneShape', 'V', 's1', 'outline'],
            ['reformSceneShape', 'V', 's1', None], ['reformSceneShape', 'V', 's8', 'ring'],
            ['moveSceneShapes', 'V', ['s1'], [1, 2]], ['moveSceneShapes', 'V', ['s1'], [1, 2, 'x']],
            ['moveSceneShapes', 'V', ['s5'], [6e8, 0, 0]], ['moveSceneShapes', 'W', ['s1'], [1, 2, 3]],
            ['duplicateSceneShapes', 'V', ['s1'], [0, 0]], ['duplicateSceneShapes', 'W', ['s1']],
            ['duplicateSceneShapes', 'V', ['s1', 's5'], [6e8, -6e8, 6e8]],
            ['repeatSceneShape', 'V', 's1', {'count': 1, 'step': [1, 0, 0]}],
            ['repeatSceneShape', 'V', 's1', {'count': 2.5, 'step': [1, 0, 0]}],
            ['repeatSceneShape', 'V', 's1', {'count': 5001, 'step': [1, 0, 0]}],
            ['repeatSceneShape', 'V', 's1', {'count': '3', 'step': [1, 0, 0]}],
            ['repeatSceneShape', 'V', 's1', {'count': 3, 'step': [1, 0]}],
            ['repeatSceneShape', 'V', 's1', {'count': 3, 'step': [1, 0, 0], 'along': 'Nope'}],
            ['repeatSceneShape', 'V', 's1', {'count': 3, 'step': [1, 0, 0], 'along': 'Object'}],
            ['repeatSceneShape', 'V', 's4', {'count': 3, 'step': [1, 0, 0], 'along': 'Radionuclides'}],
            ['repeatSceneShape', 'V', 's9', {'count': 3, 'step': [1, 0, 0]}],
            ['repeatSceneShape', 'V', 's5', {'count': 3, 'step': [3e8, 0, 0]}],
        ]
        said = set()
        for op in refusals:
            with self.subTest(op=json.dumps(op)[:90]):
                raw = example('landscape')
                js = app('edit', model=raw, ops=base + [op])
                self.assertIn('error', js, 'the application took this')
                self.assertEqual(js['at'], len(base))
                self.both(raw, base + [op])
                said.add(js['error'])
        # And these, which look as if they might be refused, are taken by both.
        for op in [['updateSceneShape', 'V', 's2', {'radius': 1.5}], ['repeatSceneShape', 'V', 's1', {'count': 3.0, 'step': [1, 0, 0]}],
                   ['addSceneShape', 'V', 'box', {'colour': None}], ['addSceneShape', 'V', 'box', {'colour': ''}],
                   ['addSceneShape', 'V', 'box', 'not settings'], ['moveSceneShapes', 'V', ['s1'], [1e9, 0, -1e9]],
                   ['repeatSceneShape', 'V', 's4', {'count': 9, 'step': [1, 0, 0], 'along': 'Object'}]]:
            with self.subTest(op=json.dumps(op)[:90]):
                raw = example('landscape')
                self.assertNotIn('error', app('edit', model=raw, ops=base + [op]))
                self.both(raw, base + [op])
        self.assertGreater(len(said), 20)

    def test_the_limits_are_the_application_s(self):
        raw = example('landscape')
        ops = [['addScene', f'S{k}'] for k in range(24)]
        m, js = self.both(raw, ops)
        self.assertEqual(len(m.scenes), 24)
        self.assertIn('at most 24 scenes', js['error'])
        ops = [['addScene', 'Full'], ['addSceneShape', 'Full', 'box'], ['repeatSceneShape', 'Full', 's1', {'count': 5000, 'step': [1, 0, 0]}]]
        m, js = self.both(raw, ops + [['addSceneShape', 'Full', 'box']])
        self.assertIn('at most 5000 shapes', js['error'])
        self.both(raw, ops + [['duplicateSceneShapes', 'Full', ['s7']]])
        self.both(raw, ops + [['repeatSceneShape', 'Full', 's1', {'count': 2, 'step': [0, 1, 0]}]])

    def test_a_map_and_a_shape_drawn_as_its_outline_are_kept_as_the_application_keeps_them(self):
        png = 'data:image/png;base64,iVBORw0KGgo' + 'A' * 40 + '=='
        jpeg = 'data:image/jpeg;base64,/9j/' + 'Bc+/' * 8
        far = [6400000, 1500000, 6402000.125, 1501500]
        raw = example('landscape')
        ops = [
            ['addScene', 'Site'],
            ['addSceneShape', 'Site', 'outline', {'points': [[0, 0], [40, 0], [40, 25]], 'hollow': True,
                                                   'series': [{'block': 'Water', 'index': {'Object': 'Lake'}}]}],
            ['addSceneShape', 'Site', 'box', {'hollow': False, 'colour': 'green'}],
            ['updateSceneShape', 'Site', 's2', {'hollow': True}],
            ['reformSceneShape', 'Site', 's2', 'ring'],
            ['setSceneMap', 'Site', {'src': png, 'box': [-120.5, -80, 130, 95.25], 'pale': 0.5}],
            ['setSceneMap', 'Site', {'grey': True}],
            ['setSceneMap', 'Site', {'pale': 0.9, 'box': far}],
            ['duplicateScene', 'Site'],
            ['setSceneMap', 'Site', {'src': jpeg, 'pale': 0, 'grey': False}],
            ['setSceneMap', 'Site', {}],
            ['setSceneMap', 'Site copy', None],
            ['setSceneMap', 'Site copy', None],
            ['updateSceneShape', 'Site', 's1', {'hollow': False}],
            ['duplicateSceneShapes', 'Site', ['s2'], [5, 0, 0]],
        ]
        m, js = self.both(raw, ops)
        named = {s['name']: s for s in m.scenes}
        # Drawn as it is and in its own colours, a map writes neither.
        self.assertEqual(named['Site']['map'], {'src': jpeg, 'box': far})
        self.assertNotIn('map', named['Site copy'])
        self.assertEqual([(s['form'], s.get('hollow')) for s in named['Site']['shapes']],
                         [('outline', None), ('ring', True), ('ring', True)])
        # The copy took the map as it was, and every step of the way is the application's.
        m, js = self.both(raw, ops[:9])
        self.assertEqual({s['name']: s for s in m.scenes}['Site copy']['map'],
                         {'src': png, 'box': far, 'pale': 0.9, 'grey': True})
        for upto in (2, 5, 6, 7, 10, 12):
            with self.subTest(upto=upto):
                self.both(raw, ops[:upto])
        # What an edit answers: whether the scene has a map after it.
        m = kp.Model(example('landscape'))
        m.add_scene('Mapped')
        self.assertIs(m.set_scene_map('Mapped', {'src': png, 'box': [0, 0, 1, 1]}), True)
        self.assertIs(m.set_scene_map('Mapped', {'pale': 0.25}), True)
        self.assertIs(m.set_scene_map('Mapped', None), False)

    def test_a_map_is_refused_in_the_application_s_words(self):
        from kompartment import scenes as sc
        png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='
        head = 'data:image/png;base64,'
        longest = head + 'A' * (sc.MAP_MOST - len(head))
        base = [['addScene', 'V'], ['addSceneShape', 'V', 'box'], ['addScene', 'W'],
                ['setSceneMap', 'W', {'src': png, 'box': [0, 0, 10, 10]}]]
        refusals = [
            ['setSceneMap', 'V', 'a map'], ['setSceneMap', 'V', [png, [0, 0, 1, 1]]], ['setSceneMap', 'V', 5],
            ['setSceneMap', 'V', True], ['setSceneMap', 'V', {'src': png, 'box': [0, 0, 1, 1], 'opacity': 0.5}],
            ['setSceneMap', 'V', {'url': png}], ['setSceneMap', 'V', {'b': 1, '1': 2}],
            ['setSceneMap', 'V', {'src': png}], ['setSceneMap', 'V', {'box': [0, 0, 1, 1]}], ['setSceneMap', 'V', {}],
            ['setSceneMap', 'V', {'pale': 0.5}], ['setSceneMap', 'Nope', {'src': png, 'box': [0, 0, 1, 1]}],
            ['setSceneMap', 'Nope', None], ['setSceneMap', 5, None], ['setSceneMap', 'Nope', {'pale': 5}],
            ['setSceneMap', 'W', {'src': 'data:image/svg+xml;base64,PHN2Zz4='}],
            ['setSceneMap', 'W', {'src': 'data:image/gif;base64,R0lGODlh'}],
            ['setSceneMap', 'W', {'src': 'https://example.org/map.png'}], ['setSceneMap', 'W', {'src': png + '\n'}],
            ['setSceneMap', 'W', {'src': png + '='}], ['setSceneMap', 'W', {'src': head}],
            ['setSceneMap', 'W', {'src': longest + 'A'}], ['setSceneMap', 'W', {'src': 'data:image/PNG;base64,AAAA'}],
            ['setSceneMap', 'W', {'src': head + 'AA AA'}], ['setSceneMap', 'W', {'src': head + 'AAé'}],
            ['setSceneMap', 'W', {'src': None}], ['setSceneMap', 'W', {'src': 5}],
            ['setSceneMap', 'W', {'box': [0, 0, 10]}], ['setSceneMap', 'W', {'box': [10, 0, 0, 10]}],
            ['setSceneMap', 'W', {'box': [0, 10, 10, 10]}], ['setSceneMap', 'W', {'box': ['0', 0, 10, 10]}],
            ['setSceneMap', 'W', {'box': [0, 0, 2e9, 10]}], ['setSceneMap', 'W', {'box': [False, False, True, True]}],
            ['setSceneMap', 'W', {'box': None}], ['setSceneMap', 'W', {'box': {'west': 0}}],
            ['setSceneMap', 'W', {'box': [0, 0, 10, 10, 20]}],
            ['setSceneMap', 'W', {'pale': -0.1}], ['setSceneMap', 'W', {'pale': 0.95}], ['setSceneMap', 'W', {'pale': 1}],
            ['setSceneMap', 'W', {'pale': '0.5'}], ['setSceneMap', 'W', {'pale': None}], ['setSceneMap', 'W', {'pale': True}],
            ['setSceneMap', 'W', {'grey': 'yes'}], ['setSceneMap', 'W', {'grey': 1}], ['setSceneMap', 'W', {'grey': None}],
            ['setSceneMap', 'W', {'pale': 0.5, 'grey': 'yes'}], ['setSceneMap', 'W', {'src': 5, 'box': 5}],
            ['addSceneShape', 'V', 'box', {'hollow': 'yes'}], ['addSceneShape', 'V', 'box', {'hollow': 1}],
            ['addSceneShape', 'V', 'box', {'hollow': None}], ['updateSceneShape', 'V', 's1', {'hollow': 0}],
        ]
        said = set()
        for op in refusals:
            with self.subTest(op=json.dumps(op)[:90]):
                raw = example('landscape')
                js = app('edit', model=raw, ops=base + [op])
                self.assertIn('error', js, 'the application took this')
                self.assertEqual(js['at'], len(base))
                self.both(raw, base + [op])
                said.add(js['error'])
        # And these, which look as if they might be refused, are taken by both.
        for op in [['setSceneMap', 'W', {'src': longest}], ['setSceneMap', 'W', {'pale': 0.9}],
                   ['setSceneMap', 'W', {'pale': 0}], ['setSceneMap', 'W', {'grey': False}], ['setSceneMap', 'W', {}],
                   ['setSceneMap', 'V', None], ['setSceneMap', 'W', {'box': [-1e9, -1e9, 1e9, 1e9]}],
                   ['setSceneMap', 'W', {'box': [0.5, 0, 0.5000001, 1e-9]}],
                   ['setSceneMap', 'W', {'src': 'data:image/webp;base64,UklGR+/='}],
                   ['setSceneMap', 'V', {'grey': True, 'box': [-5, -5, 5, 5], 'src': png}],
                   ['addSceneShape', 'V', 'outline', {'points': [[0, 0], [1, 0], [1, 1]], 'hollow': True}],
                   ['updateSceneShape', 'V', 's1', {'hollow': False}]]:
            with self.subTest(op=json.dumps(op)[:90]):
                raw = example('landscape')
                self.assertNotIn('error', app('edit', model=raw, ops=base + [op]))
                self.both(raw, base + [op])
        self.assertGreaterEqual(len(said), 10)

    def test_whatever_a_file_holds_for_a_map_is_read_as_the_application_reads_it(self):
        from kompartment import scenes as sc
        png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='
        head = 'data:image/png;base64,'
        ok = [0, 0, 100, 50]
        maps = [
            ('not an object', 'map', None), ('a list', [png, ok], None), ('nothing', None, None), ('empty', {}, None),
            ('no picture', {'box': ok}, None), ('no edges', {'src': png}, None),
            ('an SVG', {'src': 'data:image/svg+xml;base64,PHN2Zz4=', 'box': ok}, None),
            ('a link', {'src': 'https://example.org/map.png', 'box': ok}, None),
            ('a newline after it', {'src': png + '\n', 'box': ok}, None),
            ('three = at its end', {'src': png + '=', 'box': ok}, None),
            ('one over the most', {'src': head + 'A' * (sc.MAP_MOST - len(head) + 1), 'box': ok}, None),
            ('the most', {'src': head + 'A' * (sc.MAP_MOST - len(head)), 'box': ok}, 'kept'),
            ('edges the wrong way', {'src': png, 'box': [100, 0, 0, 50]}, None),
            ('edges of no height', {'src': png, 'box': [0, 50, 100, 50]}, None),
            ('three edges', {'src': png, 'box': [0, 0, 100]}, None),
            ('edges as text', {'src': png, 'box': ['0', 0, 100, 50]}, None),
            ('edges out of reach', {'src': png, 'box': [0, 0, 2e9, 50]}, None),
            ('edges true and false', {'src': png, 'box': [False, False, True, True]}, None),
            ('very pale', {'src': png, 'box': ok, 'pale': 5}, {'src': png, 'box': ok, 'pale': 0.9}),
            ('pale below nothing', {'src': png, 'box': ok, 'pale': -1}, {'src': png, 'box': ok}),
            ('pale as text', {'src': png, 'box': ok, 'pale': '0.5'}, {'src': png, 'box': ok}),
            ('pale as true', {'src': png, 'box': ok, 'pale': True}, {'src': png, 'box': ok}),
            ('grey as text', {'src': png, 'box': ok, 'grey': 'yes'}, {'src': png, 'box': ok}),
            ('grey as one', {'src': png, 'box': ok, 'grey': 1}, {'src': png, 'box': ok}),
            ('all of it, and more', {'grey': True, 'more': 1, 'pale': 0.25, 'box': [-0.5, 1e-3, 1e9, 2], 'src': png},
             {'src': png, 'box': [-0.5, 1e-3, 1e9, 2], 'pale': 0.25, 'grey': True}),
        ]
        hollows = [True, False, 1, 'yes', None, [True]]
        for label, value, kept in maps:
            with self.subTest(map=label):
                raw = example('landscape')
                raw['scenes'] = [{'name': 'A', 'map': value, 'shapes': [{'form': 'box', 'hollow': h} for h in hollows]}]
                m, js = self.both(raw, [['addScene', 'One more']])
                read = m.scenes[0]
                if kept == 'kept':
                    self.assertEqual(read['map'], value)
                elif kept is None:
                    self.assertNotIn('map', read)
                else:
                    self.assertEqual(read['map'], kept)
                # Only true draws a shape as its outline.
                self.assertEqual([s.get('hollow') for s in read['shapes']], [True] + [None] * (len(hollows) - 1))

    def test_a_scene_is_made_from_code_and_counted(self):
        from kompartment import scenes as sc
        m = kp.Model(example('waste-packages'))
        self.assertEqual(m.scenes, [])
        self.assertEqual(m.add_scene('Tunnel'), 'Tunnel')
        first = m.add_scene_shape('Tunnel', 'cylinder', at=(0, 0, -500), radius=0.525, height=4.8, axis='y',
                                  series=[{'block': 'NearField'}])
        made = m.repeat_scene_shape('Tunnel', first, 5, (0, 6, 0))
        self.assertEqual((first, made), ('s1', ['s2', 's3', 's4', 's5']))
        self.assertEqual(m.move_scene_shapes('Tunnel', 's5', (0, 0, 0.25)), 1)
        self.assertEqual(m.scenes[0]['shapes'][4]['at'], [0, 24, -499.75])
        m.update_scene_shape('Tunnel', 's2', name='Second', colour='amber')
        self.assertTrue(m.reform_scene_shape('Tunnel', 's2', 'box'))
        self.assertFalse(m.reform_scene_shape('Tunnel', 's2', 'box'))
        self.assertEqual(m.scenes[0]['shapes'][1]['size'], [1.05, 4.8, 1.05])
        self.assertEqual(m.duplicate_scene_shapes('Tunnel', ['s1'], [2, 0, 0]), ['s6'])
        self.assertEqual(m.remove_scene_shapes('Tunnel', 's6'), 1)
        self.assertEqual(sc.count_scenes(m.raw), (1, 5))
        # What comes back is a copy: the model is changed by its edits.
        m.scenes[0]['shapes'].clear()
        self.assertEqual(len(m.scenes[0]['shapes']), 5)
        # The file is the application's, and a model saved and opened again has the scene.
        js = app('normalise', model=m.to_dict())['model']
        self.assertEqual(dumps(kp.Model(json.loads(m.to_json())).raw['scenes']), dumps(js['scenes']))
        m.remove_scene('Tunnel')
        self.assertNotIn('scenes', m.raw)


if __name__ == '__main__':
    unittest.main()
