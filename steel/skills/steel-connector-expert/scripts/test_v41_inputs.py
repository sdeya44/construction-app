#!/usr/bin/env python3
"""test_v41_inputs.py - V4.1 strict input validation. Reported V4 defect: node3d.build_node3d with rows=1.7 silently became ONE row and returned a passing
result. Every case below must be REFUSED (exception with a code), never converted: counts (bolts, rows, plates), diameters, thicknesses, profile dims, angles,
grades, ids, locked values, unknown dictionary keys. Valid look-alikes (2.0 for a count) must still be accepted."""
import copy, math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl, inputcheck as IC, new_connectors as N, node3d, shed, strength, topologies as T, world3d as W3
from shed_core import ParamError

NAN, INF = float('nan'), float('inf')


def spec():
    return copy.deepcopy(N.SPECS[0])


def node(mut):
    s = spec()
    mut(s)
    return N.build(s, with_loads=False)


class NodeCounts(unittest.TestCase):
    def test_rows_1_7_is_refused_not_made_one_row(self):               # THE reported defect
        with self.assertRaises(IC.InputError) as c:
            node(lambda s: s['elements'][0].__setitem__('rows', 1.7))
        self.assertEqual(c.exception.code, 'NOT_INTEGER')
        self.assertIn('elements[0].rows', c.exception.field)

    def test_bad_counts(self):
        for field in ('rows', 'n'):
            for bad, code in ((1.7, 'NOT_INTEGER'), (0.5, 'NOT_INTEGER'), (True, 'NOT_A_NUMBER'), ('2', 'NOT_A_NUMBER'), (None, 'NOT_A_NUMBER'), (NAN, 'NOT_A_NUMBER'),
                              (INF, 'NOT_A_NUMBER'), (0, 'OUT_OF_RANGE'), (-1, 'OUT_OF_RANGE'), (99, 'OUT_OF_RANGE'), ([2], 'NOT_A_NUMBER')):
                with self.subTest(field=field, bad=repr(bad)):
                    with self.assertRaises(IC.InputError) as c:
                        node(lambda s: s['elements'][0].__setitem__(field, bad))
                    self.assertEqual(c.exception.code, code)

    def test_integer_valued_float_is_a_lossless_equal_of_the_integer(self):
        a = node(lambda s: s['elements'][0].__setitem__('rows', 1.0))
        b = node(lambda s: s['elements'][0].__setitem__('rows', 1))
        self.assertEqual(a['status'], b['status'])
        self.assertEqual(a['info']['elements']['D1']['rows'], 1)


class NodeFields(unittest.TestCase):
    CASES = [('d', NAN), ('d', -3.0), ('d', '16'), ('d', True), ('t', 0.0), ('t', NAN), ('a', INF), ('wb', None), ('wb', -10.0), ('d', 0)]

    def test_scalars(self):
        for k, v in self.CASES:
            with self.subTest(k=k, v=repr(v)):
                with self.assertRaises((IC.InputError, ParamError)):
                    node(lambda s: s['kw'].__setitem__(k, v))

    def test_scalar_out_of_declared_range(self):
        for k, v in (('d', 8.0), ('d', 40.0), ('t', 2.0), ('a', 20.0), ('wb', 10.0)):
            with self.subTest(k=k):
                with self.assertRaises(ParamError):
                    node(lambda s: s['kw'].__setitem__(k, v))

    def test_element_fields(self):
        for k, v in (('axis', (0, 0, 0)), ('axis', (NAN, 0, 1)), ('axis', 'z'), ('axis', (1, 0)), ('at', (NAN, 0)), ('at', (1, 2, 3)), ('side', 'x'), ('side', 1), ('section', 'FOO99'),
                     ('section', ''), ('section', 5), ('section', None), ('length', -5.0), ('length', NAN), ('id', ''), ('id', 7), ('id', ' D1'), ('id', 'D:1'), ('id', 'D.1')):
            with self.subTest(k=k, v=repr(v)):
                with self.assertRaises(IC.InputError):
                    node(lambda s: s['elements'][0].__setitem__(k, v))

    def test_unknown_key_is_refused_not_ignored(self):
        for typo in ('row', 'rowz', 'numbolts', 'N', 'Rows'):
            with self.subTest(typo=typo):
                with self.assertRaises(IC.InputError) as c:
                    node(lambda s: s['elements'][0].__setitem__(typo, 2))
                self.assertEqual(c.exception.code, 'UNKNOWN_FIELD')

    def test_duplicate_and_empty_elements(self):
        def dup(s):
            s['elements'].append(dict(s['elements'][0]))
        with self.assertRaises(IC.InputError) as c:
            node(dup)
        self.assertEqual(c.exception.code, 'DUPLICATE_ID')
        with self.assertRaises(IC.InputError):
            node(lambda s: s.__setitem__('elements', []))
        with self.assertRaises(IC.InputError):
            node(lambda s: s.__setitem__('elements', 'D1'))

    def test_host(self):
        for k, v in (('section', 'HEB0'), ('section', 'NOPE'), ('section', 7), ('origin', (NAN, 0, 0)), ('axis', (0, 0, 0)), ('length', -5.0), ('length', NAN), ('s', NAN), ('face', 5), ('bogus', 1)):
            with self.subTest(k=k, v=repr(v)):
                with self.assertRaises((IC.InputError, ValueError)):
                    node(lambda s: s['host'].__setitem__(k, v))
        with self.assertRaises(ValueError):
            node(lambda s: s['host'].__setitem__('face', 'zz'))

    def test_locked(self):
        s = spec()
        for locked in ({'zz': 1.0}, {'d': NAN}, {'d': '16'}, {'d': True}, {'n:ZZ': 2}, 5, [('d', 16)]):
            with self.subTest(locked=locked):
                with self.assertRaises((IC.InputError, ParamError)):
                    node3d.build_node3d(s['host'], s['elements'], locked=locked, **s['kw'])
        r = node3d.build_node3d(s['host'], s['elements'], locked={'d': 16.0}, **s['kw'])
        self.assertEqual(r['params']['d'], 16.0)


class FreeNodeAndShed(unittest.TestCase):
    def test_free_node(self):
        s = copy.deepcopy(N.SPECS[7])
        self.assertEqual(s['kind'], 'free_node')
        for k, v in (('n', 1.5), ('rows', 1.2), ('dir', NAN), ('dir', '45'), ('side', '*'), ('section', 'ZZZ'), ('id', 'A:1'), ('row', 1)):
            with self.subTest(k=k):
                els = copy.deepcopy(s['elements'])
                els[0][k] = v
                with self.assertRaises(IC.InputError):
                    shed.build_free_node(els, s['host'], **s['kw'])
        els = copy.deepcopy(s['elements'])
        with self.assertRaises(IC.InputError):
            shed.build_free_node(els + [dict(els[0])], s['host'], **s['kw'])
        with self.assertRaises(IC.InputError):
            shed.build_free_node([], s['host'], **s['kw'])
        with self.assertRaises(IC.InputError):
            shed.build_free_node(els, s['host'], d=NAN, **{k: v for k, v in s['kw'].items() if k != 'd'})

    def test_shed_inputs(self):
        for kw in ({'n': 1.7}, {'n': True}, {'n': '2'}, {'ang': NAN}, {'ang': 500.0}, {'t': NAN}, {'t': INF}, {'rows': 0}, {'member': 5}, {'d': 7}, {'bogus': 1}, {'n': 99}):
            with self.subTest(kw=kw):
                with self.assertRaises(ValueError):
                    shed.build('diag_rhs_rhs', **kw)
        with self.assertRaises(ValueError):
            shed.build('diag_rhs_rhs', member='IPE0')
        with self.assertRaises(ParamError) as c:
            shed.build('diag_rhs_rhz')
        self.assertIn("did you mean 'diag_rhs_rhs'", str(c.exception))
        for locked in ({'t': NAN}, {'t': '8'}, {'zz': 1}):
            with self.subTest(locked=locked):
                with self.assertRaises(ParamError):
                    shed.build('diag_rhs_rhs', locked=locked)

    def test_whole_valued_floats_become_exact_integers(self):
        r = shed.build('diag_rhs_rhs', n=3.0)
        self.assertEqual(r['params']['n'], 3)
        self.assertIsInstance(r['params']['n'], int)
        with self.assertRaises(ParamError):
            shed.build('diag_rhs_rhs', n=2.9999)              # not "rounded to 3", not truncated to 2


class CdlAndWorld(unittest.TestCase):
    det = T.fin_plate(host_face='web')

    def test_section_scope_angle(self):
        for ang in (0, 181, NAN, INF, None, '90', True, -5):
            with self.subTest(ang=repr(ang)):
                with self.assertRaises((ValueError, TypeError)):
                    cdl.section_scope('IPE300', 'HEB300', ang)

    def test_cdl_overrides_blocked(self):
        sc = cdl.section_scope('IPE300', 'HEB300', 90)
        for ov in ({'rows': 2.7}, {'rows': NAN}, {'rows': True}, {'rows': '3'}, {'t': -5}, {'d': 21}, {'zz': 1}, {'t': INF}):
            with self.subTest(ov=ov):
                self.assertEqual(cdl.solve(self.det, sc, ov)['status'], 'BLOCKED')
        self.assertEqual(cdl.solve(self.det, sc, {'rows': 3})['status'], 'CONSISTENT')
        self.assertEqual(cdl.solve(self.det, dict(sc, mh=NAN))['status'], 'BLOCKED')
        self.assertEqual(cdl.solve(self.det, dict(sc, mh=-5))['status'], 'BLOCKED')

    def test_profile_dimensions(self):
        for p in ('IPE300x', 'HEA0', 'HEB-5', 'CHS0x5', 'CHS100x0', 'RHS100x50x60', 'C0x65x20x2.5', 'UPN0', 'L0x0x0', 'IPE1e3', 'IPE nan', 'IPE inf', 'FOO100', '', 'RHS100x6'):
            with self.subTest(p=p):
                with self.assertRaises(ValueError):
                    cdl.parse_section(p)

    def test_world_primitives(self):
        rect = W3.rect_polygon(10, 10)
        for t in (NAN, 0, -1, INF, True, '5'):
            with self.subTest(t=repr(t)):
                with self.assertRaises(ValueError):
                    W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), rect, t)
        for h in ({'u': 1, 'v': 1, 'd': 0}, {'u': NAN, 'v': 1, 'd': 5}, {'u': 1, 'v': 1}, {'u': 1, 'v': 1, 'd': -4}):
            with self.subTest(h=h):
                with self.assertRaises(ValueError):
                    W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), rect, 5, holes=[h])
        with self.assertRaises(ValueError):
            W3.Part('A', 'plate', (NAN, 0, 0), (1, 0, 0), (0, 1, 0), rect, 5)
        with self.assertRaises(ValueError):
            W3.Part('A', 'slab', (0, 0, 0), (1, 0, 0), (0, 1, 0), rect, 5)
        W = W3.World()
        for kw in (dict(d=NAN), dict(d=0), dict(length=-5), dict(grade='9.9'), dict(head_at='middle'), dict(plies=[]), dict(direction=(0, 0, 0)), dict(start=(0, NAN, 0)), dict(d0=10)):
            with self.subTest(kw=kw):
                a = dict(bid='b', start=(0, 0, 0), direction=(0, 0, 1), length=50, d=16, plies=['A'])
                a.update(kw)
                with self.assertRaises(ValueError):
                    W.bolt(**a)
        W.bolt('b1', (0, 0, 0), (0, 0, 1), 50, 16, ['A'])
        with self.assertRaises(ValueError):
            W.bolt('b1', (0, 0, 0), (0, 0, 1), 50, 16, ['A'])
        for th in (0, -1, NAN, True):
            with self.assertRaises(ValueError):
                W.weld('w', 'A', 'B', (0, 0, 0), (1, 0, 0), th)

    def test_grades_in_strength(self):
        sc = cdl.section_scope('IPE300', 'HEB300', 90)
        res = cdl.solve(self.det, sc)
        for g in ('S999', '', None, 275):
            with self.subTest(g=g):
                with self.assertRaises((ValueError, KeyError)):
                    strength.check_plate_connection(res, sc, strength.fin_loads(6e4, 60.0), plate_grade=g)


class Primitives(unittest.TestCase):
    def test_primitives(self):
        self.assertEqual(IC.count('n', 2.0), 2)
        self.assertIsInstance(IC.count('n', 2.0), int)
        for bad in (1.7, True, '2', None, NAN, INF, 0):
            with self.assertRaises(IC.InputError):
                IC.count('n', bad)
        with self.assertRaises(IC.InputError):
            IC.real('x', True)
        with self.assertRaises(IC.InputError):
            IC.choice('side', '*', ('+', '-'))
        with self.assertRaises(IC.InputError):
            IC.keys('el', {'rowz': 1}, {'rows'})


if __name__ == '__main__':
    unittest.main(verbosity=1)
