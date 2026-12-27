"""The API on its own: building, editing, reading back and writing out a model."""

from __future__ import annotations

import gzip
import json
import math
import tempfile
import unittest
import zipfile
from pathlib import Path

from helpers import EXAMPLES, example, needs_app

import kompartment as kp
from kompartment import distributions as dist


def two_boxes() -> kp.Model:
    m = kp.Model.new('Two boxes')
    m.add_nuclides(['Cs-137', 'Sr-90'])
    m.add_compartment('Soil', initial='1e10')
    m.add_compartment('Well')
    m.add_parameter('k', 0.05, unit='1/year')
    m.add_transfer('Soil', 'Well', rate='k')
    return m


class Building(unittest.TestCase):
    def test_a_model_from_nothing(self):
        m = two_boxes()
        self.assertEqual(m.nuclides, ['Cs-137', 'Sr-90'])
        self.assertEqual(m.materials, ['Cs-137', 'Sr-90'])
        self.assertEqual(m['Soil'].index_lists, ['Radionuclides'])
        self.assertEqual(m['k'].index_lists, [])
        t = m['Soil_Well']
        self.assertIsInstance(t, kp.Transfer)
        self.assertEqual((t.source, t.target, t.rate, t.multiply_by_donor), ('Soil', 'Well', 'k', True))
        self.assertEqual(t.unit, '1/year')
        self.assertEqual(m.state_count(), 4)
        self.assertEqual(m.check(), [])

    def test_default_names_follow_the_application(self):
        m = kp.Model.new()
        self.assertEqual(m.add_compartment().name, 'C')
        self.assertEqual(m.add_compartment().name, 'C1')
        self.assertEqual(m.add_expression().name, 'E')
        self.assertEqual(m.add_parameter().name, 'p')
        self.assertEqual(m.add_transfer('C', None).name, 'T')
        self.assertEqual(m.add_transfer('C', 'C1').name, 'C_C1')
        self.assertEqual(m.add_transfer('C', 'C1').name, 'C_C11')

    def test_names_are_checked(self):
        m = two_boxes()
        for bad in ('1abc', 'a-b', 'exp', '__proto__', 'Soil', ''):
            with self.subTest(name=bad), self.assertRaises(kp.EditError):
                m.add_parameter(bad, 1)

    def test_a_failed_add_leaves_nothing_behind(self):
        m = two_boxes()
        before = m.to_json()
        with self.assertRaises(kp.EditError):
            m.add_parameter('q', 'not a number')
        with self.assertRaises(kp.EditError):
            m.add_lookup('L', points=[[0, 1], ['x', 2]])
        with self.assertRaises(kp.EditError):
            m.add_index_reduction('R', 'Nothing')
        self.assertEqual(m.to_json(), before)

    def test_per_index_values(self):
        m = two_boxes()
        soil = m['Soil']
        soil.set_value('5e9', at='Cs-137')
        soil.set_entry('Sr-90', initial='2', abstol=1e-3)
        self.assertEqual(soil.value_at('Cs-137'), '5e9')
        self.assertEqual(soil.value_at({'Radionuclides': 'Sr-90'}), '2')
        self.assertEqual(soil.value_at('Sr-90', key='abstol'), 1e-3)
        self.assertEqual(soil.value, '1e10')
        self.assertEqual(soil.overrides(), [({'Radionuclides': 'Cs-137'}, '5e9'), ({'Radionuclides': 'Sr-90'}, '2')])
        soil.clear_value('Cs-137')
        self.assertEqual(soil.value_at('Cs-137'), '1e10')
        with self.assertRaises(kp.EditError):
            soil.set_value('1', at='U-238')
        with self.assertRaises(kp.EditError):
            soil.set_value('1', at='Cs-137', key='rate')
        self.assertEqual(soil.combinations(), [{'Radionuclides': 'Cs-137'}, {'Radionuclides': 'Sr-90'}])

    def test_two_dimensions(self):
        m = two_boxes()
        m.add_index_list('Object', ['Lake', 'Mire'])
        followed = m.set_dimensions('Soil', ['Radionuclides', 'Object'])
        self.assertIn('Soil_Well', followed)
        # The ends no longer correspond, so the flux takes the union and would
        # have to sum over Object at Well: the application's rule.
        self.assertEqual(m['Soil_Well'].index_lists, ['Radionuclides', 'Object'])
        kd = m.add_parameter('Kd', 0, index_lists=['Radionuclides', 'Object'])
        kd.set_value(0.03, at={'Radionuclides': 'Cs-137', 'Object': 'Lake'})
        kd.set_value(0.01, at=('Sr-90', 'Mire'))
        self.assertEqual(kd.value_at(('Cs-137', 'Lake')), 0.03)
        self.assertEqual(kd.value_at(('Cs-137', 'Mire')), 0)
        self.assertEqual(len(kd.combinations()), 4)
        kd.set_value(1, at='Lake')  # one index names its list when only one list has it
        self.assertEqual(kd.value_at(('Sr-90', 'Lake')), 1)
        with self.assertRaises(kp.EditError):
            m.set_dimensions('Kd', ['Radionuclides', 'Contaminants'])  # a sub-set and its root

    def test_a_transfer_kept_to_a_part_of_what_its_ends_share(self):
        m = kp.Model.new('Objects')
        m.add_index_list('Object', ['Lake', 'Mire', 'Forest'])
        m.add_index_list('Wetland', ['Lake', 'Mire'], subset_of='Object')
        for name in ('A', 'B'):
            m.add_compartment(name, initial='1', index_lists=['Object'])
        t = m.add_transfer('A', 'B', '1', name='T')
        for at in ('Mire', 'Forest'):
            t.set_value('0.5', at=at)
        m.set_dimensions('T', ['Wetland'])
        self.assertEqual((t.index_lists, t.overrides()), (['Wetland'], [({'Wetland': 'Mire'}, '0.5')]))
        m.settle()
        self.assertEqual(t.index_lists, ['Wetland'])
        for dims in ([], ['Object', 'Radionuclides']):
            with self.assertRaises(kp.EditError):
                m.set_dimensions('T', dims)
        t.index_lists = ['Object']
        self.assertEqual(t.overrides(), [({'Object': 'Mire'}, '0.5')])
        m.set_dimensions('B', ['Wetland'])
        self.assertEqual((t.index_lists, m.check()), (['Wetland'], []))

    def test_a_list_an_inflow_is_added_up_over_stays_when_the_model_is_opened(self):
        raw = {'name': 'Rain', 'index_lists': [{'name': 'Site', 'indices': ['North', 'South']}],
               'compartments': [{'name': 'Lake', 'initial': '0', 'index_lists': []}],
               'inflows': [{'name': 'Rain', 'to': 'Lake', 'rate': '1', 'index_lists': ['Site'], 'sum_extra_indices': True,
                            'entries': [{'index': {'Site': 'South'}, 'rate': '5'}]}],
               'simulation': {'start_time': 0, 'end_time': 4, 'output_points': 3, 'spacing': 'linear', 'solver': 'dp45'}}
        m = kp.Model.from_dict(raw)
        self.assertEqual(m['Rain'].overrides(), [({'Site': 'South'}, '5')])
        self.assertAlmostEqual(m.run()['Lake'][-1], 24, places=6)
        self.assertEqual(kp.Model.from_json(m.to_json())['Rain'].index_lists, ['Site'])

    def test_distributions(self):
        m = two_boxes()
        p = m['k']
        p.distribution = dist.log_triangular(0.01, 0.1, 0.05)
        self.assertEqual(p.distribution['kind'], 'logt')
        with self.assertRaises(dist.DistributionError):
            dist.log_uniform(-1, 1)
        with self.assertRaises(dist.DistributionError):
            dist.uniform(2, 1)
        m.set_dimensions('k', ['Radionuclides'])
        p.set_distribution('norm', at='Cs-137', mean=0.05, sd=0.01, trmin=0)
        self.assertEqual(p.distribution_at('Cs-137')['params'], {'mean': 0.05, 'sd': 0.01})
        self.assertEqual(p.distribution_at('Sr-90')['kind'], 'logt')
        self.assertIn('log-triangular', dist.describe(p.distribution))

    def test_lookups(self):
        m = two_boxes()
        q = m.add_lookup('Q', [[0, 1], [100, 2]], interpolation='nearest', argument='x')
        self.assertEqual(q.points, [[0, 1], [100, 2]])
        self.assertEqual(q.argument, 'x')
        flat = m.add_lookup('Flat')
        self.assertEqual(flat.points, [[0, 0], [1000, 0]])
        with self.assertRaises(kp.EditError):
            q.interpolation = 'cubic'
        q.set_point_distribution(1, 'unif', min=1.5, max=2.5)
        self.assertEqual(q.points[1][2]['kind'], 'unif')

    def test_every_kind(self):
        m = two_boxes()
        m.add_expression('Conc', 'Well / 10')
        m.add_index_reduction('Total', 'Conc')
        m.add_block_reduction('Both', ['Soil', 'Well'], operation='max')
        m.add_function('twice', ['x'], 'x * 2')
        m.add_trigger('High', 'Conc', '1e3')
        m.add_min_max('Peak', 'Conc', reset_trigger='High')
        m.add_running_mean('Mean', 'Conc', start_trigger='High')
        m.add_snapshot('Snap', 'time', 'High', initial='-1')
        m.add_delay('Late', 'Conc', 100)
        path = m.add_farfield('Rock', n_f=10, kd_m='0.1')
        m.set_release('Rock', 'Well')
        pk = m.add_waste_package('Pkgs', failure='weibull', fail_start=1000, fail_scale=5e4, fail_shape=2,
                                 inventory='1e12')
        m.add_compartment('Near')
        pk.set_release('Near')
        ev = m.add_event('Quake', timing='poisson', rate='1e-5')
        ev.add_fail_action('Pkgs', 0.05)
        ev.add_move_action('Well', None, '0.5')
        self.assertEqual(path.n_f, 10)
        self.assertEqual(path.release.target, 'Well')
        self.assertTrue(path.release.is_release)
        self.assertEqual(m['Total'].index_lists, [])
        self.assertEqual(m['Total'].over, 'Radionuclides')
        self.assertEqual(m['Peak'].index_lists, ['Radionuclides'])
        self.assertEqual(m['Snap'].index_lists, [])
        self.assertEqual(m.check(), [])
        with self.assertRaises(kp.EditError):
            m.add_transfer('Rock', 'Near')  # one release per path

    def test_a_path_needs_no_radionuclides_and_starts_with_the_new_numerics(self):
        # A model with no radionuclides has a path indexed by nothing, and it
        # may be indexed by any list after that: a path per chemical species.
        m = kp.Model.new()
        m.simulation.update(end_time=1000, output_points=20, rtol=1e-9, abstol=1e-20)
        path = m.add_farfield('Rock')
        self.assertEqual(path.index_lists, [])
        self.assertEqual((path.o_b, path.n_b, path.grid, path.surface), (4, '', 'matched', 'f'))
        # How the wetted surface is given, and a count of extra cells worked out or given.
        path.surface = 'aperture'
        path.aperture = '1e-3'
        path.n_b = 3
        self.assertEqual(path.n_b, 3)
        path.n_b = ''
        self.assertEqual(path.n_b, '')
        with self.assertRaises(kp.EditError):
            path.surface = 'width'
        with self.assertRaises(kp.EditError):
            path.grid = 'fine'
        m.add_compartment('Out')
        m.add_inflow('Rock', rate='1')
        m.set_release('Rock', 'Out')
        self.assertEqual(m.check(), [])
        res = m.run()
        held = res.series('Rock held')
        out = res.series('Out')
        self.assertAlmostEqual(float(held[-1] + out[-1]), 1000.0, delta=1e-4)

    def test_a_sorption_on_the_coating_below_zero_is_refused(self):
        # K_d,f is a volume of water per unit of wetted surface: zero for none,
        # never less -- refused as it is set, written as a number, wherever it
        # is set; an equation is refused where it works out below zero.
        m = kp.Model.new()
        with self.assertRaises(kp.EditError) as caught:
            m.add_farfield('Rock', kd_f=-0.1)
        self.assertEqual(str(caught.exception), 'Rock: kd_f must be zero or positive (got -0.1)')
        path = m.add_farfield('Rock')
        for bad in ('-1e-7', -2, ' -3 '):
            with self.subTest(value=bad), self.assertRaises(kp.EditError):
                path.kd_f = bad
        for good in (0, '1e-3', 'Kd_coat', '-Kd_coat', ''):
            path.kd_f = good
        self.assertEqual(path.kd_f, '')
        m.add_index_list('Species', ['A', 'B'])
        path.index_lists = ['Species']
        with self.assertRaises(kp.EditError):
            path.set_value('-1', at='A')
        with self.assertRaises(kp.EditError):
            path.set_entry('B', kd_f=-1)
        path.set_value('0.5', at='A')
        self.assertEqual(path.value_at('A'), '0.5')
        # And the rest of the rock's settings alike.
        for key in ('kd_m', 'de_m', 'eps_m', 'rho_m'):
            with self.subTest(key=key):
                with self.assertRaises(kp.EditError) as caught:
                    setattr(path, key, '-1e-3')
                self.assertEqual(str(caught.exception), f'Rock: {key} must be zero or positive (got -1e-3)')
                setattr(path, key, '1e-3')
        # One that got into the file another way is reported, and refused as
        # the model is loaded.
        path.kd_f = '0'
        path.entries[0]['kd_f'] = '-0.5'
        said = 'the sorption on the fracture coating K_d,f must be zero or positive (got -0.5 at A)'
        self.assertEqual(m.check(), [f'Rock: {said}'])
        from kompartment.engine import ValidationError as Refused
        with self.assertRaises(Refused) as loaded:
            m.project()
        self.assertEqual(str(loaded.exception), f'Rock: {said}')

    def test_a_path_saved_before_the_new_numerics_keeps_its_own(self):
        # A file that says nothing about the outlet or the layers meant the
        # reference implementation's, and is read that way.
        raw = {'name': 'old', 'nuclides': ['Cs-135'],
               'farfields': [{'name': 'Rock', 'index_lists': ['Radionuclides'], 'tw': '50', 'f': '1e5'}]}
        m = kp.Model(raw)
        path = m['Rock']
        self.assertEqual((path.o_b, path.n_b, path.grid, path.surface), (1, 0, 'reference', 'f'))

    def test_an_empty_chain_list_means_no_decay_chains(self):
        raw = {'name': 'No chains', 'nuclides': ['Sr-90', 'Y-90'], 'chains': [],
               'simulation': {'end_time': 100, 'output_points': 5},
               'compartments': [{'name': 'Soil', 'initial': '1'}]}
        m = kp.Model(raw)
        self.assertEqual(m.decay_chains, [])
        self.assertTrue(m.has_own_chains)
        self.assertEqual(json.loads(m.to_json())['chains'], [])
        self.assertEqual(m.run()['Soil [Y-90]'][-1], 0.0)  # no ingrowth
        m.reset_decay_chains()
        self.assertGreater(m.run()['Soil [Y-90]'][-1], 0.0)

    def test_the_decay_pairs_are_the_ones_a_run_uses(self):
        # Through a nuclide that is switched off, and not through one that
        # outlives the ceiling. An edit writes down what is in force, so
        # editing one pair must not bring in another or lose one.
        def in_a_run(m):
            d = kp.engine.Project(m.raw).decay_model()
            return {(d['names'][p['index']], n) for n, ps in zip(d['names'], d['parents']) for p in ps}

        m = kp.Model.new()
        m.add_nuclides(['U-238', 'U-234', 'Th-230', 'Cs-137', 'Ba-137m'])
        m.set_index_enabled('Radionuclides', 'U-234', False)
        shown = {p[:2] for p in m.decay_chains}
        self.assertEqual(shown, {('U-238', 'Th-230'), ('Cs-137', 'Ba-137m')})
        self.assertEqual(shown, in_a_run(m))
        m.set_decay_ratio('Cs-137', 'Ba-137m', 0.9)
        self.assertEqual({p[:2] for p in m.decay_chains}, shown)
        self.assertEqual(in_a_run(m), shown)

        m = kp.Model.new()
        m.add_nuclides(['U-236', 'Ra-228', 'Cs-137', 'Ba-137m'])
        self.assertIn(('U-236', 'Ra-228'), {p[:2] for p in m.decay_chains})
        m.simulation['decay_ceiling'] = 1e10  # Th-232 is a sink then
        self.assertEqual({p[:2] for p in m.decay_chains}, {('Cs-137', 'Ba-137m')})
        self.assertEqual(in_a_run(m), {('Cs-137', 'Ba-137m')})
        m.set_decay_ratio('Cs-137', 'Ba-137m', 0.9)
        self.assertEqual(in_a_run(m), {('Cs-137', 'Ba-137m')})

        # Indices written as plain names, as the guide writes them.
        m = kp.Model({'index_lists': [
            {'name': 'Contaminants', 'for_contaminants': True, 'indices': ['U-234', 'Th-230']},
            {'name': 'Radionuclides', 'for_nuclides': True, 'sub_set_of': 'Contaminants', 'indices': ['U-234', 'Th-230']}]})
        self.assertEqual([p[:2] for p in m.decay_chains], [('U-234', 'Th-230')])

    def test_decay(self):
        m = kp.Model.new()
        m.add_nuclides(['U-238', 'U-234', 'Th-230'])
        pairs = {p[:2]: p[2] for p in m.decay_chains}
        self.assertAlmostEqual(pairs[('U-238', 'U-234')], 1, places=6)  # through Th-234 and Pa-234m
        self.assertIn(('U-234', 'Th-230'), pairs)
        self.assertFalse(m.has_own_chains)
        self.assertAlmostEqual(m.half_life('U-238'), 4.468e9, delta=1e7)
        with self.assertRaises(kp.EditError):
            m.add_decay_pair('Th-230', 'U-238')  # a loop
        m.set_decay_ratio('U-238', 'U-234', 0.99)
        self.assertTrue(m.has_own_chains)
        m.reset_decay_chains()
        self.assertFalse(m.has_own_chains)
        m.add_nuclides(['Xx-1'])
        self.assertEqual(m.half_life('Xx-1'), math.inf)
        m.set_half_life('Xx-1', 12.5)
        self.assertEqual(m.half_life('Xx-1'), 12.5)
        m.remove_nuclide('Xx-1')
        self.assertNotIn('Xx-1', m.raw.get('half_lives', {}))
        m.add_material('Water', unit='m3')
        self.assertEqual(m.material_unit('Water'), 'm3')
        with self.assertRaises(kp.EditError):
            m.set_material_unit('U-238', 'kg')
        m.decay_unit = 'mol'
        self.assertEqual(m.material_unit('U-238'), 'mol')

    def test_scenarios(self):
        m = two_boxes()
        m.add_scenarios(['Base', 'Wet'])
        self.assertEqual(m.scenario, 'Base')
        m.scenario = 'Wet'
        m.index_list('Scenarios').rename_index('Wet', 'Humid')
        self.assertEqual(m.scenario, 'Humid')
        with self.assertRaises(kp.EditError):
            m.scenario = 'Dry'

    def test_a_scenario_is_called_by_the_text_of_its_name(self):
        # The years the scenarios are of, as a script writes them: each is a run of its own.
        m = kp.Model({
            'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 3, 'spacing': 'linear'},
            'index_lists': [{'name': 'Year', 'for_scenarios': True,
                             'indices': [{'name': 2030}, {'name': 2050}, {'name': 2100, 'enabled': False}]}],
            'parameters': [{'name': 'rain', 'index_lists': ['Year'], 'value': 1,
                            'entries': [{'index': {'Year': 2030}, 'value': 3}, {'index': {'Year': 2050}, 'value': 5}]}],
            'compartments': [{'name': 'A', 'initial': 'rain', 'index_lists': []}]})
        self.assertEqual({name: r['A'][0] for name, r in m.run_scenarios().items()}, {'2030': 3, '2050': 5})
        self.assertEqual({name: r['A'][0] for name, r in m.run_scenarios(['2050']).items()}, {'2050': 5})
        for asked, begins in ((None, 3), ('2030', 3), (2050, 5), ('2050', 5), ('2100', 3), ('1990', 3)):
            with self.subTest(asked=asked):
                self.assertEqual(kp.Model({**m.to_dict(), 'scenario': asked}).run()['A'][0], begins)
        m.scenario = '2050'
        self.assertEqual((m.scenario, m.run()['A'][0]), (2050, 5))
        with self.assertRaisesRegex(kp.EditError, r"'2100' is not a scenario in this model \(2030, 2050\)"):
            m.scenario = '2100'

    def test_sub_systems_and_transports(self):
        m = two_boxes()
        m.add_system('Near')
        self.assertEqual(m.add_system('Near'), 'Near1')  # numbered, as the application does
        m.move_block('Soil', 'Near')
        self.assertEqual(m['Near.Soil_Well'].system, 'Near')  # a transfer lives with its donor
        self.assertEqual(m['Near.Soil'].qualified_name, 'Near.Soil')
        m.rename_system('Near', 'Nearfield')
        self.assertEqual(m['Nearfield.Soil_Well'].source, 'Nearfield.Soil')
        tube = m.add_transport('Tube', number='10')
        m.add_transfer('Nearfield.Soil', tube)
        self.assertEqual(m.transports, ['Tube'])
        with self.assertRaises(kp.EditError):
            m.delete_block('Tube.Begin')
        with self.assertRaises(kp.EditError):
            m.delete_system('Tube')  # its parts cannot be let out
        m.delete_system('Tube', contents='delete')
        self.assertNotIn('Tube', m.systems)
        m.set_system_enabled('Nearfield', False)
        self.assertFalse(m['Nearfield.Soil'].effectively_enabled)
        self.assertEqual(m.check(), [])

    def test_groups(self):
        # Edits that match the application's are compared with it in test_app_parity.py; here
        # is what only the package says.
        m = two_boxes()
        m.add_system('Near')
        m.move_blocks(['Soil', 'Well'], 'Near')
        wells = m.add_group('Wells', 'Near', members='Near.Soil')  # one name will do for a list
        self.assertEqual(wells, kp.group_id('Near', 'Wells'))
        self.assertEqual(kp.split_group_id(wells), ('Near', 'Wells'))
        self.assertTrue(kp.is_group_id(wells) and not kp.is_group_id('Near.Wells'))
        self.assertEqual(m.groups, [wells])
        self.assertEqual(m.group_of('Near.Soil_Well'), wells)  # filed with its donor, it came along
        self.assertEqual(m.group_box(wells), {'x': None, 'y': None, 'w': None, 'h': None})
        for bad in [lambda: m.set_group_box(wells, x='left'), lambda: m.set_group_box(wells, x=math.nan),
                    lambda: m.set_group_box(wells, depth=3), lambda: m.shift_group(wells, math.inf, 0),
                    lambda: m.shift_group(wells, True, 0)]:
            with self.assertRaises(kp.EditError):
                bad()
        self.assertEqual(m.group_box(wells), {'x': None, 'y': None, 'w': None, 'h': None})
        with self.assertRaisesRegex(kp.EditError, "as in 'group:Near.Wells'"):
            m.rename_group('Near.Wells', 'Bores')  # a group is named by its id
        # Ids stay as they were: a group is no namespace.
        self.assertEqual(sorted(m.names()), ['Near.Soil', 'Near.Soil_Well', 'Near.Well', 'k'])
        self.assertEqual(m.check(), [])

    def test_a_refusal_over_several_transport_parts_names_the_first_given(self):
        # In the order given, as the application names it. A set's order follows the string
        # hashes, which change from one process to the next, so the part named changed too.
        from itertools import permutations
        for order in permutations(['Begin', 'End', 'N']):
            m = two_boxes()
            m.add_transport('Tube')
            with self.assertRaises(kp.EditError) as caught:
                m.delete_blocks([f'Tube.{part}' for part in order])
            self.assertTrue(str(caught.exception).startswith(f"'{order[0]}' is the transport"),
                            (order, str(caught.exception)))

    def test_follows_availability_operands(self):
        # The application's own rename misses these; this package does not.
        m = two_boxes()
        m.add_parameter('Lim', 5)
        m['Soil_Well'].set_availability('limit', limit='Lim * 2')
        m.rename_block('Lim', 'Solubility')
        self.assertEqual(m['Soil_Well'].availability['limit'], 'Solubility * 2')
        with self.assertRaises(kp.EditError):
            m.delete_block('Solubility')

    def test_review(self):
        m = two_boxes()
        m.review_tracking = True
        m.record_review('k', by='me', reviewer='you', at='2026-01-01T00:00:00.000Z')
        m.record_review('Soil_Well', at='2026-01-01T00:00:00.000Z')
        status = m.review_status()
        self.assertEqual(status['k'], 'approved')
        self.assertEqual(status['Soil_Well'], 'review')  # it reads Soil and Well, never reviewed
        m['k'].value = 0.06
        self.assertEqual(m.review_status()['k'], 'stale')

    def test_a_review_is_of_what_lies_inside_too(self):
        m = two_boxes()
        m.review_tracking = True
        m['k'].raw['pdf'] = {'type': 'lognormal', 'params': {'gm': 0.05, 'gsd': 2}}
        m.record_review('k', at='2026-01-01T00:00:00.000Z')
        now = m['k'].raw['qa']['stamp']
        self.assertIn('"pdf":{"params":{"gm":0.05,"gsd":2},"type":"lognormal"}', now)
        m['k'].raw['pdf']['params']['gsd'] = 10
        self.assertEqual(m.review_status()['k'], 'stale')
        m['k'].raw['pdf'] = {'params': {'gsd': 2, 'gm': 0.05}, 'type': 'lognormal'}
        self.assertEqual(m.review_status()['k'], 'approved')  # the order of the keys is nobody's review

        # A stamp of an older file says nothing of it. An approval that holds as far as that file could tell gets the
        # stamp it would have been given now when the model is opened; one that had lapsed does not.
        older = now.replace('{"params":{"gm":0.05,"gsd":2},"type":"lognormal"}', '{}')
        self.assertNotEqual(older, now)
        for value, want in ((m['k'].raw['value'], 'approved'), (0.5, 'stale')):
            raw = m.to_dict()
            k = next(b for b in raw['parameters'] if b['name'] == 'k')
            k['qa']['stamp'], k['value'] = older, value
            opened = kp.Model(raw)
            self.assertEqual(opened.review_status()['k'], want)
            opened['k'].raw['pdf']['params']['gsd'] = 3
            self.assertEqual(opened.review_status()['k'], 'stale')

    def test_view_shapes_derived(self):
        m = two_boxes()
        m.view.show_parameters = True
        self.assertTrue(m.view.show_parameters)
        with self.assertRaises(kp.EditError):
            m.view.connection_label = 'bold'
        self.assertEqual((m.view.chart_time_scale, m.view.chart_value_scale), ('log', 'log'))
        m.view.set(chart_time_scale='linear', chart_value_scale='linear')
        self.assertEqual(m.raw['view']['chart_value_scale'], 'linear')
        with self.assertRaises(kp.EditError):
            m.view.chart_time_scale = 'loglog'
        s = m.add_shape('sticky', 10, 20, text='Look here')
        self.assertEqual((s.fill, s.text_font, s.text), ('amber', 'scribble', 'Look here'))
        with self.assertRaises(kp.EditError):
            s.update(fill='pink')
        s.delete()
        self.assertEqual(m.shapes, [])
        m.add_derived('Peak dose', 'max', 'Well [Cs-137]')
        with self.assertRaises(kp.EditError):
            m.add_derived('Annual', 'period_mean', 'Well [Cs-137]')
        m['Soil'].position = (100, 50.4)
        self.assertEqual(m['Soil'].position, (100, 50))
        m.rename_block('Soil', 'Topsoil')
        self.assertEqual(m['Topsoil'].position, (100, 50))

    def test_simulation_settings(self):
        m = two_boxes()
        sim = m.simulation
        sim.update(end_time=1e6, rtol=1e-6, solver='radau5', max_order=3)
        self.assertEqual((sim.end_time, sim.rtol, sim.solver), (1e6, 1e-6, 'radau5'))
        for key, value in (('rtol', 0), ('solver', 'euler'), ('time_unit', 'week'), ('spacing', 'cubic'),
                           ('output_points', 1), ('max_order', 7), ('max_order', 2.5), ('min_order', '1.5'),
                           ('max_steps', 1000.5), ('max_jac_age', 2.5), ('below_tol_run', '0.5'), ('split', 'maybe')):
            with self.subTest(key=key, value=value), self.assertRaises(kp.EditError):
                sim.set(key, value)
        # An order is a whole number, however it is written.
        sim.set('min_order', 2.0)
        self.assertEqual(sim.get('min_order'), 2)
        self.assertIs(type(sim.get('min_order')), int)
        sim.spacing = 'series'
        self.assertEqual(sim.output_series[0].kind, 'log')
        sim.add_output_series('times', times=[5, 1, 3])
        self.assertEqual(sim.output_series[1].times, [1, 3, 5])
        # A count no grid could be spread over -- a 0 typed into the field before the spacing changed --
        # starts a new list at the default rather than at the run's two ends. Halves round up.
        for count, want in ((0, 250), (1.4, 250), (2.5, 3), (40, 40), (1e9, 250), (None, 250), ('abc', 250)):
            with self.subTest(count=count):
                raw = two_boxes().to_dict()
                raw.setdefault('simulation', {})['output_points'] = count
                m = kp.Model(raw)
                m.simulation.spacing = 'both'
                self.assertEqual(m.simulation.output_series[0].points, want)


class Editing(unittest.TestCase):
    def test_rename_follows_every_reference(self):
        m = kp.Model(example('recorders'))
        m.rename_block('Dose', 'DoseRate')
        self.assertEqual(m['Peak_dose'].target, 'DoseRate')
        self.assertEqual(m['Below_limit'].first, 'DoseRate')
        m.rename_block('Below_limit', 'Crossing')
        self.assertEqual(m['Year_below_limit'].trigger, 'Crossing')
        self.assertEqual(m['Mean_dose_after'].start_trigger, 'Crossing')
        self.assertEqual(m.references_to('Crossing'), ['Mean_dose_after', 'Year_below_limit'])

    def test_delete_refuses_while_read(self):
        m = kp.Model(example('four-compartment'))
        with self.assertRaises(kp.EditError) as ctx:
            m.delete_block('C4')
        self.assertIn('Outflow', ctx.exception.detail)
        self.assertEqual(sorted(m.delete_blocks(['C4', 'Outflow'])), ['C4', 'Outflow', 'TCOut'])

    def test_index_edits_reach_equations(self):
        m = kp.Model(example('biosphere'))
        m.add_expression('Only', 'Soil[I-129] * 2', index_lists=[])
        m.rename_index('Radionuclides', 'I-129', 'I129')
        self.assertEqual(m['Only'].equation, 'Soil[I129] * 2')
        self.assertIn('I129', m.materials)

    def test_an_index_moves_and_whatever_names_it_stays(self):
        # The order is the order of a block's values along the list; a value set
        # for an index, a sub-set's members and the other list of the materials'
        # pair name it, and stay with it.
        m = kp.Model(example('landscape'))
        m.add_parameter('K', 1, index_lists=['Object'])
        m['K'].set_value(5, at='Mire')
        self.assertTrue(m.move_index('Object', 'Forest', 'Lake'))
        self.assertEqual(m.index_list('Object').indices, ['Forest', 'Lake', 'Mire'])
        self.assertEqual(m.index_list('Wetland').indices, ['Lake', 'Mire'])
        self.assertEqual([c['Object'] for c in m.index_combinations(['Object'])], ['Forest', 'Lake', 'Mire'])
        self.assertEqual((m['K'].value_at('Mire'), m['K'].value_at('Forest')), (5, 1))
        self.assertFalse(m.move_index('Object', 'Lake', 'Mire'))
        self.assertFalse(m.index_list('Object').move_index('Forest', 'Forest'))
        self.assertTrue(m.index_list('Object').move_index('Forest'))
        self.assertEqual(m.index_list('Object').indices, ['Lake', 'Mire', 'Forest'])
        self.assertTrue(m.index_list('Wetland').move_index('Mire', 'Lake'))
        self.assertEqual((m.index_list('Wetland').indices, m.index_list('Object').indices),
                         (['Mire', 'Lake'], ['Lake', 'Mire', 'Forest']))
        for args in (('Object', 'Sea'), ('Object', 'Lake', 'Sea'), ('Compartments', 'Water'), ('Nope', 'Lake')):
            with self.subTest(args=args), self.assertRaises(kp.EditError):
                m.move_index(*args)

        b = kp.Model(example('biosphere'))
        b.add_material('Water')
        self.assertTrue(b.move_index('Contaminants', 'Water', 'I-129'))
        self.assertTrue(b.move_index('Radionuclides', 'Se-79', 'I-129'))
        self.assertEqual(b.index_list('Radionuclides').indices, ['Se-79', 'I-129', 'Cl-36', 'Tc-99'])
        self.assertEqual(b.materials, ['Water', 'Se-79', 'I-129', 'Cl-36', 'Tc-99'])
        self.assertEqual(b.raw['nuclides'], ['Se-79', 'I-129', 'Cl-36', 'Tc-99'])
        self.assertTrue(b.move_index('Contaminants', 'I-129'))
        self.assertEqual(b.index_list('Radionuclides').indices, ['Se-79', 'Cl-36', 'Tc-99', 'I-129'])
        self.assertEqual(b.materials, ['Water', 'Se-79', 'Cl-36', 'Tc-99', 'I-129'])

    def test_move_blocks_is_all_or_nothing(self):
        m = kp.Model(example('four-compartment'))
        m.add_system('Sub')
        before = m.to_json()
        with self.assertRaises(kp.EditError):
            m.move_blocks(['C3', 'Nothing'], 'Sub')
        self.assertEqual(m.to_json(), before)


class Files(unittest.TestCase):
    def test_every_example_round_trips(self):
        for path in sorted(EXAMPLES.glob('*.json')):
            with self.subTest(example=path.name):
                m = kp.Model.load(path)
                again = kp.Model.from_json(m.to_json())
                self.assertEqual(again.to_json(), m.to_json())

    def test_json_gz_and_zip(self):
        m = two_boxes()
        with tempfile.TemporaryDirectory() as d:
            for name in ('m.json', 'm.json.gz', 'm.zip'):
                p = m.save(Path(d) / name)
                self.assertEqual(kp.Model.load(p).to_json(), m.to_json(), name)
            self.assertEqual(gzip.decompress((Path(d) / 'm.json.gz').read_bytes())[:1], b'{')
            with zipfile.ZipFile(Path(d) / 'm.zip') as z:
                self.assertEqual(z.namelist(), ['two-boxes.json'])

    def test_unnormalised_is_left_exactly(self):
        raw = {'name': 'x', 'nuclides': ['Cs-137'], 'compartments': [{'name': 'A', 'initial': '1'}]}
        m = kp.Model(raw, normalise=False)
        self.assertEqual(json.loads(kp.dumps(m.raw)), raw)

    def test_copy_is_independent(self):
        m = two_boxes()
        c = m.copy()
        c.rename_block('Soil', 'Topsoil')
        self.assertIn('Soil', m)
        self.assertNotIn('Soil', c)


class Checking(unittest.TestCase):
    def test_check_finds_what_raw_edits_break(self):
        m = two_boxes()
        m.raw['expressions'].append({'name': 'Bad', 'equation': 'Nothing * 2 +', 'index_lists': []})
        m.raw['transfers'][0]['to'] = 'Nowhere'
        m['Soil'].raw['index_lists'] = ['Radionuclides', 'Missing']
        problems = m.check()
        self.assertTrue(any("'Nothing'" in p for p in problems), problems)
        self.assertTrue(any('Nowhere' in p for p in problems), problems)
        self.assertTrue(any('Missing' in p for p in problems), problems)

    @needs_app
    def test_validate_through_the_application(self):
        m = two_boxes()
        self.assertEqual(m.validate(), [])
        m.add_expression('Bad', 'exp(1, 2)', index_lists=[])
        with self.assertRaises(kp.ValidationError) as ctx:
            m.validate()
        self.assertTrue(any('exp' in p for p in ctx.exception.problems))

    @needs_app
    def test_every_example_validates(self):
        for path in sorted(EXAMPLES.glob('*.json')):
            with self.subTest(example=path.name):
                kp.Model.load(path).validate()


if __name__ == '__main__':
    unittest.main()
