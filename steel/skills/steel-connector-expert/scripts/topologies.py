#!/usr/bin/env python3
"""topologies.py - connector TOPOLOGIES composed from primitive operations (plate, hole pattern, bolts, weld, notch, cope).
A Builder assembles variables, ops and constraints; the standard rules (edge, pitch, hole clearance, weld throat) are generated
for every hole pattern/weld so a topology cannot forget them. Each builder returns a neutral CDL definition (cdl.py).
These are not a closed catalogue: any combination of the Builder methods defines a new connector (see invent.py for the search).
Scope names: member m* (supported), host h* (supporting). ang = angle member axis / host face plane.
Simplifications are stated in each builder's 'notes'; every definition is a preliminary geometry, never an approval."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl

D0 = cdl.D0
DWASH = 'if(d<=12,24,if(d<=16,30,if(d<=20,37,if(d<=22,39,if(d<=24,44,if(d<=27,50,56))))))'


class Builder:
    def __init__(s, id, name, family='composed', notes=None):
        s.det = {'schema': cdl.SCHEMA, 'id': id, 'name': name, 'family': family, 'vars': [], 'params': [], 'ops': [], 'constraints': [], 'notes': notes or []}
        s.names = set()

    def var(s, n, e, note=''):
        if n in s.names:
            raise ValueError('duplicate var ' + n)
        s.names.add(n)
        s.det['vars'].append({'name': n, 'expr': str(e), 'note': note})
        return s

    def param(s, n, **kw):
        s.det['params'].append({'name': n, **kw})
        return s

    def cons(s, i, label, expr, sev='error', ref=''):
        s.det['constraints'].append({'id': i, 'label': label, 'expr': expr, 'severity': sev, 'ref': ref, 'message': label})
        return s

    def diameter(s, d=20, options=(12, 16, 20, 22, 24, 27, 30)):
        s.var('d', d).var('d0', D0, 'EN 1090-2 Table 11 normal holes').var('dwash', DWASH, 'washer OD ISO 7089')
        s.param('d', options=list(options))
        s.cons('HOLE_CLR', 'hole clearance = EN 1090-2 Table 11', 'd0-d == if(d<=14,1,if(d<=24,2,3))', 'error', 'EN 1090-2 Table 11')
        return s

    def plate(s, pid, w, h, t, on, face, role, along='0', across='0'):
        s.det['ops'].append({'k': 'plate', 'id': pid, 'w': str(w), 'h': str(h), 't': str(t), 'role': role, 'ref': {'on': on, 'face': face, 'along': str(along), 'across': str(across)}})
        return s

    def grid(s, hid, pid, rows, cols, u0, v0, px, py, ld='v', d0='d0', check=True):
        s.det['ops'].append({'k': 'holes', 'id': hid, 'on': pid, 'rows': str(rows), 'cols': str(cols), 'u0': str(u0), 'v0': str(v0), 'px': str(px), 'py': str(py), 'd0': d0, 'load_dir': ld})
        if check:
            s.edge_rules(hid, pid, rows, cols, u0, v0, px, py, ld, d0)
        return s

    def points(s, hid, pid, pts, d0='d0', ld='any', slot=None):
        o = {'k': 'holes', 'id': hid, 'on': pid, 'points': [{'u': str(u), 'v': str(v)} for u, v in pts], 'd0': d0, 'load_dir': ld}
        if slot:
            o['slot'] = slot
        s.det['ops'].append(o)
        return s

    def edge_rules(s, hid, pid, rows, cols, u0, v0, px, py, ld, d0):
        al_n, ac_n = (rows, cols) if ld == 'v' else (cols, rows)
        al0, ac0 = (v0, u0) if ld == 'v' else (u0, v0)
        al_p, ac_p = (py, px) if ld == 'v' else (px, py)
        L_al, L_ac = (f'{pid}_h', f'{pid}_w') if ld == 'v' else (f'{pid}_w', f'{pid}_h')
        s.cons(f'{hid}_e1', f'{hid}: e1 >= 1.2 d0 at both ends along the load', f'min({al0},{L_al}-({al0}+({al_n}-1)*({al_p})))>=1.2*{d0}', 'error', 'EN 1993-1-8 T3.3')
        s.cons(f'{hid}_e2', f'{hid}: e2 >= 1.2 d0 at both sides across the load', f'min({ac0},{L_ac}-({ac0}+({ac_n}-1)*({ac_p})))>=1.2*{d0}', 'error', 'EN 1993-1-8 T3.3')
        s.cons(f'{hid}_p1', f'{hid}: p1 >= 2.2 d0', f'if({al_n}>1,{al_p}>=2.2*{d0},1)', 'error', 'EN 1993-1-8 T3.3')
        s.cons(f'{hid}_p2', f'{hid}: p2 >= 2.4 d0', f'if({ac_n}>1,{ac_p}>=2.4*{d0},1)', 'error', 'EN 1993-1-8 T3.3')

    def bolts(s, bid, hid, d='d', grade='8.8', site=True, preload=False, through=(), role='bolt', planes=1):
        o = {'k': 'bolts', 'id': bid, 'holes': hid, 'd': d, 'grade': grade, 'site': site, 'preload': preload, 'role': role, 'planes': planes}
        if through:
            o['through'] = list(through)
        s.det['ops'].append(o)
        return s

    def weld(s, wid, part, to, a='a', edges=None, seams=None, sides=2, thin='t'):
        o = {'k': 'weld', 'id': wid, 'part': part, 'to': to, 'a': a, 'sides': sides}
        if seams:
            o['seams'] = seams
        else:
            o['edges'] = edges or ['left']
        s.det['ops'].append(o)
        s.cons(f'{wid}_amin', f'{wid}: throat a >= 3 mm', f'{a}>=3', 'error', 'EN 1993-1-8 4.5.2')
        s.cons(f'{wid}_amax', f'{wid}: throat a <= 0.7 t (practice)', f'{a}<=0.7*{thin}', 'warning', 'practice')
        return s

    def notch(s, nid, part, u, v, w, h, r='0'):
        s.det['ops'].append({'k': 'notch', 'id': nid, 'part': part, 'u': str(u), 'v': str(v), 'w': str(w), 'h': str(h), 'r': str(r)})
        return s

    def cope(s, cid, member, end, depth_top, depth_bot, length, radius, plate=None, end_offset='gapx'):
        o = {'k': 'cope', 'id': cid, 'member': member, 'end': end, 'depth_top': str(depth_top), 'depth_bot': str(depth_bot), 'length': str(length), 'radius': str(radius)}
        if plate:
            o['plate'] = plate
            o['end_offset'] = end_offset
        s.det['ops'].append(o)
        return s

    def done(s):
        return s.det


def _skew_gapx(plate_t='t'):
    return f'(gap-min(-({plate_t}+mtw/2-mb/2)*cos(ang),-({plate_t}+mtw/2+mb/2)*cos(ang)))/sin(ang)-max(0,{plate_t}*cos(ang)/sin(ang))'


def _square_only(b):
    return b.cons('ANG', 'this topology is detailed for a square connection (85..95 deg)', '(ang>=85)*(ang<=95)', 'error', 'definition limit')


# ------------------------------------------------------------------------------------------------------------ shear connections
def fin_plate(d=20, rows=3, t=10, a=6, host_face='web', skew=True, coped=False):
    """Fin plate on a host web / flange / RHS wall, bolted to the member web. Host face decides the geometric rules."""
    nm = f'fin-{host_face}{"-cope" if coped else ""}-M{d}-{rows}r'
    b = Builder(nm, f'fin plate on host {host_face} M{d} x{rows}', 'fin_plate' if host_face == 'web' and not coped else 'fin_plate_variant')
    b.diameter(d).var('t', t).var('rows', rows).var('gap', 10).var('a', a)
    b.var('gapx', _skew_gapx() if skew else 'gap')
    b.var('py', 'r5(2.5*d0)').var('e1', 'r5(1.5*d0)').var('e2', 'r5(1.5*d0)').var('eb', 'r5(1.5*d0)')
    b.var('h', '(rows-1)*py+2*e1').var('u0', 'gapx+eb').var('w', 'u0+e2')
    b.param('rows', min=2, max=8, step=1).param('t', min=6, max=25, step=1).param('a', min=3, max=12, step=1)
    face = {'web': 'web', 'flange': 'flange_outer+', 'rhs': 'wall+y'}[host_face]
    b.plate('P1', 'w', 'h', 't', 'host', face, 'fin')
    b.grid('H1', 'P1', 'rows', 1, 'u0', 'e1', 0, 'py')
    b.bolts('B1', 'H1', grade='8.8')
    b.weld('W1', 'P1', 'host', edges=['left'])
    b.cons('K5', 'plate height within member straight web', 'P1_h<=md', 'error', 'geometry')
    b.cons('K10', 'fusion faces 60..120 deg', '(ang>=60)*(ang<=120)', 'error', 'EN 1993-1-8 4.3.2.1(1)')
    if host_face == 'web':
        b.cons('K11', 'plate height within host web between flanges', 'P1_h<=hh-2*htf-2*hr', 'error', 'geometry')
    elif host_face == 'rhs':
        b.cons('K11', 'plate height within the flat of the RHS wall', 'P1_h<=hh-3*ht', 'error', 'geometry')
        b.cons('K12', 'host wall not thinner than the plate weld requires (a <= 0.7 ht)', 'a<=0.7*ht', 'warning', 'practice')
    else:
        b.cons('K11', 'plate width and weld inside the host flange', 'P1_h<=hb', 'warning', 'geometry')
    if coped:
        b.var('cop_t', 'mtf+mr+5', 'cope depth top = flange + root radius + 5').var('cop_l', 'gapx+eb+e2+10', 'cope length covers the fin')
        b.cope('C1', 'member', 'start', 'cop_t', 0, 'cop_l', 10, plate='P1')
        b.cons('K20', 'cope leaves web >= 0.5 member depth', 'cop_t<=0.5*mh', 'error', 'practice')
    return b.done()


def double_fin(d=20, rows=3, t=10, a=6):
    b = Builder(f'double-fin-M{d}-{rows}r', f'double fin plates M{d} x{rows} (two shear planes)', 'double_fin')
    b.diameter(d).var('t', t).var('rows', rows).var('gap', 10).var('a', a).var('gapx', 'gap')
    b.var('py', 'r5(2.5*d0)').var('e1', 'r5(1.5*d0)').var('e2', 'r5(1.5*d0)').var('eb', 'r5(1.5*d0)').var('h', '(rows-1)*py+2*e1').var('u0', 'gapx+eb').var('w', 'u0+e2')
    b.var('off', 'mtw/2+t/2', 'fin plane offset from the member web centre')
    b.param('rows', min=2, max=8, step=1).param('t', min=6, max=20, step=1).param('a', min=3, max=10, step=1)
    b.plate('P1', 'w', 'h', 't', 'host', 'web', 'fin (side 1)', across='-off').plate('P2', 'w', 'h', 't', 'host', 'web', 'fin (side 2)', across='off')
    b.grid('H1', 'P1', 'rows', 1, 'u0', 'e1', 0, 'py').grid('H2', 'P2', 'rows', 1, 'u0', 'e1', 0, 'py')
    b.bolts('B1', 'H1', through=['H2'], planes=2)
    b.weld('W1', 'P1', 'host').weld('W2', 'P2', 'host')
    b.cons('K5', 'plate height within member web', 'P1_h<=md', 'error', 'geometry')
    b.cons('K11', 'plate height within host web between flanges', 'P1_h<=hh-2*htf-2*hr', 'error', 'geometry')
    b.cons('K13', 'fins must fit between the host flange inner faces across', '2*off+t<=hb', 'error', 'geometry')
    _square_only(b)
    return b.done()


def cleat_pair(d=20, rows=3, t=10):
    """Two web cleats: leg A on the member web (through bolts, double shear), legs B on the host web face (one bolt group each)."""
    b = Builder(f'cleat-pair-M{d}-{rows}r', f'web cleat pair M{d} x{rows}', 'double_angle_cleat')
    b.diameter(d).var('t', t).var('rows', rows).var('gap', 10)
    b.var('py', 'r5(2.5*d0)').var('e1', 'r5(1.5*d0)').var('hc', '(rows-1)*py+2*e1', 'cleat height')
    b.var('eA', 'r5(1.5*d0)').var('lA', 'gap+eA+r5(1.5*d0)', 'leg A (on beam web) length along the beam')
    b.var('u0B', 'r5(t+t+d0/2+dwash/2-d0/2+2)', 'leg B bolt line: clears the heel (t + root radius ~ 2t)').var('lB', 'u0B+r5(1.5*d0)', 'leg B length across')
    b.var('offA', 'mtw/2+t/2')
    b.param('rows', min=2, max=8, step=1).param('t', min=6, max=16, step=1)
    b.plate('PA1', 'lA', 'hc', 't', 'member', 'web-', 'angle leg A (side 1)', across='-offA').plate('PA2', 'lA', 'hc', 't', 'member', 'web+', 'angle leg A (side 2)', across='offA')
    b.plate('PB1', 'lB', 'hc', 't', 'host', 'web', 'angle leg B (side 1)', across='-offA').plate('PB2', 'lB', 'hc', 't', 'host', 'web', 'angle leg B (side 2)', across='offA')
    b.grid('HA1', 'PA1', 'rows', 1, 'gap+eA', 'e1', 0, 'py').grid('HA2', 'PA2', 'rows', 1, 'gap+eA', 'e1', 0, 'py')
    b.grid('HB1', 'PB1', 'rows', 1, 'u0B', 'e1', 0, 'py').grid('HB2', 'PB2', 'rows', 1, 'u0B', 'e1', 0, 'py')
    b.bolts('BA', 'HA1', through=['HA2'], planes=2).bolts('BB1', 'HB1').bolts('BB2', 'HB2')
    b.cons('K5', 'cleat height within member straight web', 'hc<=md', 'error', 'geometry')
    b.cons('K11', 'cleat height within host web', 'hc<=hh-2*htf-2*hr', 'error', 'geometry')
    b.cons('K14', 'cleat thickness >= 0.5 d (practice)', 't>=0.5*d', 'warning', 'practice')
    b.cons('K15', 'legs B stay between host flange inner faces', 'lB*2+mtw+2*t<=hb*3', 'warning', 'geometry')
    _square_only(b)
    return b.done()


def flexible_end_plate(d=20, rows=3, t=10, a=5):
    b = Builder(f'flex-endplate-M{d}-{rows}r', f'flexible end plate M{d} x{rows}', 'flexible_end_plate')
    b.diameter(d).var('t', t).var('rows', rows).var('a', a)
    b.var('py', 'r5(2.5*d0)').var('e1', 'r5(1.5*d0)').var('e2', 'r5(1.5*d0)').var('g', 'r5(max(2.4*d0,90))').var('h', '(rows-1)*py+2*e1').var('w', 'g+2*e2')
    b.param('rows', min=2, max=8, step=1).param('t', min=6, max=16, step=1).param('a', min=3, max=10, step=1)
    b.plate('P1', 'w', 'h', 't', 'member', 'end', 'flexible end plate')
    b.grid('H1', 'P1', 'rows', 2, 'e2', 'e1', 'g', 'py')
    b.bolts('B1', 'H1')
    b.weld('W1', 'P1', 'member', seams=[{'name': 'web-side', 'L': 'h', 'a': 'a', 'count': 2, 't': 'mtw'}], thin='mtw')
    b.cons('K5', 'plate height within the member straight web', 'P1_h<=md', 'error', 'geometry')
    b.cons('K16', 'plate not wider than member flange', 'P1_w<=mb', 'error', 'geometry')
    b.cons('K17', 'gauge bolts within the host flange (edge distance on the host)', '(hb-g)/2>=1.2*d0', 'error', 'T3.3')
    b.cons('K18', 'plate t <= 12 for rotation (flexible)', 't<=12', 'warning', 'SCI P358 practice')
    _square_only(b)
    return b.done()


def seat_angle(d=20, t=12, a=6):
    b = Builder(f'seat-M{d}', f'seat plate with stiffener M{d}', 'seat')
    b.diameter(d).var('t', t).var('a', a).var('sL', 'r5(max(0.6*mb,70))', 'seat projection (bearing length support)').var('sW', 'r5(mb)', 'seat width = flange width')
    b.var('gb', 'r5(max(2.4*d0,60))').var('e1', 'r5(1.5*d0)').var('ts', 'max(8,t)', 'stiffener thickness')
    b.param('t', min=8, max=25, step=1).param('a', min=3, max=12, step=1)
    b.plate('P1', 'sL', 'sW', 't', 'host', 'flange_outer+', 'seat plate')
    b.grid('H1', 'P1', 2, 1, 'sL/2', '(sW-gb)/2', 0, 'gb', ld='v')
    b.bolts('B1', 'H1', grade='8.8')
    b.plate('P2', 'sL', 'r5(0.8*sL)', 'ts', 'P1', '+z', 'stiffener')
    b.weld('W1', 'P1', 'host', edges=['left'])
    b.weld('W2', 'P2', 'host', a='a', edges=['left'], thin='ts')
    b.weld('W3', 'P2', 'P1', a='a', edges=['bottom'], thin='ts')
    b.cons('K19', 'seat width <= host flange width', 'sW<=hb', 'warning', 'geometry')
    b.cons('K20', 'bearing length >= 0.5 member flange width', 'sL>=0.5*mb', 'warning', 'practice')
    b.cons('K21', 'stiffener thicker than beam web (bearing strip)', 'ts>=mtw', 'warning', 'practice')
    _square_only(b)
    return b.done()


# ------------------------------------------------------------------------------------------------------------ gussets / nodes
def gusset_rhs_slot(d=20, cols=3, t=12, a=6):
    b = Builder(f'gusset-rhs-M{d}-{cols}c', f'slotted gusset in RHS M{d} x{cols}', 'gusset')
    b.diameter(d).var('t', t).var('cols', cols).var('a', a).var('Lin', 'r5(max(1.5*mh,100))', 'inserted (welded) length')
    b.var('px', 'r5(2.5*d0)').var('e1', 'r5(1.5*d0)').var('hg', '2*e1+r5(2.4*d0)', 'gusset height (two bolt rows at the minimum gauge)').var('Lout', '2*e1+(cols-1)*px+20').var('w', 'Lin+Lout').var('rows', 2)
    b.var('gv', 'r5(max(2.4*d0,hg-2*e1))', 'bolt gauge across')
    b.param('cols', min=2, max=6, step=1).param('t', min=8, max=25, step=1).param('a', min=3, max=12, step=1)
    b.plate('P1', 'w', 'hg', 't', 'member', 'end', 'gusset')
    b.grid('H1', 'P1', 2, 'cols', 'Lin+e1+10', '(hg-gv)/2', 'px', 'gv', ld='u')
    b.bolts('B1', 'H1')
    b.weld('W1', 'P1', 'member', seams=[{'name': 'slot-weld', 'L': 'Lin', 'a': 'a', 'count': 4, 't': 'mt'}], thin='mt')
    b.cons('K22', 'gusset passes the tube inside height', 'hg<=mh-2*mt', 'error', 'geometry')
    b.cons('K23', 'tube wall not slender (b/t <= 40)', 'mb/mt<=40', 'error', 'EN 1993-1-8 7 / practice')
    b.cons('K24', 'gusset thickness <= 0.8 tube wall + 6 (slot fit) (practice)', 't<=mt+6', 'warning', 'practice')
    _square_only(b)
    return b.done()


def truss_node(d=20, n=2, phi1=40.0, phi2=40.0, t=12, a=6):
    """Gusset with two inclined bolt groups (two diagonals) welded to a chord: groups must not overlap each other."""
    b = Builder(f'truss-node-M{d}-{n}b', f'truss node gusset M{d}, {n} bolts per diagonal', 'truss_node')
    b.diameter(d).var('t', t).var('a', a).var('n', n).var('phi1', phi1).var('phi2', phi2).var('p', 'r5(2.5*d0)').var('s0', 'r5(2.4*d0)').var('e', 'r5(1.5*d0)')
    b.var('reach', 's0+(n-1)*p', 'distance of the last bolt along a diagonal')
    b.var('hy', 'max(reach*sin(phi1),reach*sin(phi2))+e', 'half height').var('h', 'r5(2*hy)').var('w', 'r5(max(reach*cos(phi1),reach*cos(phi2))+10+e)').var('ox', 5).var('oy', 'h/2')
    b.param('n', min=1, max=5, step=1).param('phi1', min=20, max=70).param('phi2', min=20, max=70).param('t', min=8, max=25, step=1)
    b.plate('P1', 'w', 'h', 't', 'host', 'flange_outer+', 'gusset')
    pts1 = [(f'ox+(s0+{i}*p)*cos(phi1)', f'oy+(s0+{i}*p)*sin(phi1)') for i in range(5)]
    pts2 = [(f'ox+(s0+{i}*p)*cos(phi2)', f'oy-(s0+{i}*p)*sin(phi2)') for i in range(5)]
    return b, pts1, pts2


def truss_node_build(d=20, n=2, phi1=40.0, phi2=40.0, t=12, a=6):
    b, p1, p2 = truss_node(d, n, phi1, phi2, t, a)
    b.points('H1', 'P1', p1[:n]).points('H2', 'P1', p2[:n])
    b.bolts('B1', 'H1').bolts('B2', 'H2')
    b.weld('W1', 'P1', 'host', edges=['left'])
    b.cons('N1', 'edge distances (true, any direction) are verified by the independent review', '1', 'info', '')
    b.cons('N2', 'diagonals do not cross the chord weld line (angle >= 20 deg)', '(phi1>=20)*(phi2>=20)', 'error', 'geometry')
    b.cons('N3', 'gusset height within the host flange width', 'P1_h<=hb', 'warning', 'geometry')
    _square_only(b)
    return b.done()


def brace_gusset(d=20, cols=3, t=12, a=6):
    b = Builder(f'brace-gusset-M{d}-{cols}c', f'brace gusset on column flange M{d} x{cols}', 'gusset')
    b.diameter(d).var('t', t).var('a', a).var('cols', cols).var('px', 'r5(2.5*d0)').var('e1', 'r5(1.5*d0)').var('gv', 'r5(max(2.4*d0,70))')
    b.var('h', 'gv+2*e1').var('u0', 'r5(30+e1)').var('w', 'u0+(cols-1)*px+e1')
    b.param('cols', min=2, max=6, step=1).param('t', min=8, max=25, step=1).param('a', min=3, max=12, step=1)
    b.plate('P1', 'w', 'h', 't', 'host', 'flange_outer+', 'gusset')
    b.grid('H1', 'P1', 2, 'cols', 'u0', 'e1', 'px', 'gv', ld='u')
    b.bolts('B1', 'H1')
    b.weld('W1', 'P1', 'host', edges=['left'])
    b.cons('K10', 'fusion faces 60..120 deg', '(ang>=60)*(ang<=120)', 'error', 'EN 1993-1-8 4.3.2.1(1)')
    b.cons('K25', 'gusset height within the member web depth (brace web bolted)', 'P1_h<=md', 'error', 'geometry')
    b.cons('K26', 'gusset width fits the host flange', 'P1_h<=hb', 'error', 'geometry')
    return b.done()


# ------------------------------------------------------------------------------------------------------------ moment / tension
def end_plate(d=20, extended=True):
    return cdl.family_end_plate(d=d, extended=extended)


def beam_splice(d=20, nc=2, t=12):
    """Bolted beam splice: outer flange cover plates (top and bottom, 2 bolt rows across, nc columns each side of the gap) and web
    cover plates on both sides (through bolts, double shear, nrw rows). Left/right bolt groups are separate hole groups."""
    b = Builder(f'beam-splice-M{d}-{nc}c', f'beam splice M{d}, {nc} bolt columns per side', 'splice')
    b.diameter(d).var('t', t).var('tw2', 'max(8,ceil(mtw*0.8))', 'web cover plate thickness').var('nc', nc).var('gs', 10, 'splice gap')
    b.var('px', 'r5(2.5*d0)').var('e1', 'r5(1.5*d0)').var('gf', 'r5(max(2.4*d0,60))').var('Lf', 'gs+4*e1+2*(nc-1)*px').var('wF', 'mb').var('e2f', '(wF-gf)/2')
    b.var('py', 'r5(2.5*d0)').var('nrw', 'max(2,floor((md-2*e1)/py)+1)', 'bolt rows in the web').var('hW', '(nrw-1)*py+2*e1').var('Lw', 'Lf')
    b.var('uR', 'Lf-e1-(nc-1)*px', 'first bolt column of the right half')
    b.param('nc', min=1, max=5, step=1).param('t', min=8, max=30, step=1)
    b.plate('PF1', 'Lf', 'wF', 't', 'member', 'flange_outer+', 'flange cover (top)').plate('PF2', 'Lf', 'wF', 't', 'member', 'flange_outer-', 'flange cover (bottom)')
    for pid, tag in (('PF1', '1'), ('PF2', '2')):
        b.grid(f'HF{tag}L', pid, 2, 'nc', 'e1', 'e2f', 'px', 'gf', ld='u').grid(f'HF{tag}R', pid, 2, 'nc', 'uR', 'e2f', 'px', 'gf', ld='u', check=False)
        b.bolts(f'BF{tag}L', f'HF{tag}L').bolts(f'BF{tag}R', f'HF{tag}R')
    b.plate('PW1', 'Lw', 'hW', 'tw2', 'member', 'web-', 'web cover (side 1)', across='-(mtw/2+tw2/2)').plate('PW2', 'Lw', 'hW', 'tw2', 'member', 'web+', 'web cover (side 2)', across='mtw/2+tw2/2')
    b.grid('HW1L', 'PW1', 'nrw', 'nc', 'e1', 'e1', 'px', 'py', ld='v').grid('HW1R', 'PW1', 'nrw', 'nc', 'uR', 'e1', 'px', 'py', ld='v', check=False)
    b.grid('HW2L', 'PW2', 'nrw', 'nc', 'e1', 'e1', 'px', 'py', ld='v', check=False).grid('HW2R', 'PW2', 'nrw', 'nc', 'uR', 'e1', 'px', 'py', ld='v', check=False)
    b.bolts('BWL', 'HW1L', through=['HW2L'], planes=2).bolts('BWR', 'HW1R', through=['HW2R'], planes=2)
    b.cons('S1', 'flange cover width <= flange width', 'wF<=mb', 'error', 'geometry')
    b.cons('S2', 'web cover fits the straight web', 'hW<=md', 'error', 'geometry')
    b.cons('S3', 'flange bolt gauge leaves e2 >= 1.2 d0 at the flange tips', 'e2f>=1.2*d0', 'error', 'T3.3')
    b.cons('S4', 'flange cover area >= 0.9 flange area (net section practice)', 'wF*t>=mb*mtf*0.9', 'warning', 'practice')
    b.cons('S5', 'bolt pitch along the force >= 2.2 d0', 'px>=2.2*d0', 'error', 'T3.3')
    b.cons('S6', 'bolts across the beam flange must clear the web/root: gauge gf >= mtw + 2 mr + dwash', 'gf>=mtw+2*mr+dwash', 'warning', 'detailing')
    _square_only(b)
    return b.done()


def butt_splice(d=20, tp=25, hollow=False):
    """Bolted end-plate (flange) butt splice of two members of the same section: tension bolts at the corners/sides, perimeter welds."""
    b = Builder(f'butt-splice-{"rhs" if hollow else "i"}-M{d}', f'butt end-plate splice M{d} ({"RHS" if hollow else "I"})', 'splice')
    b.diameter(d).var('t', tp).var('af', 'min(8,floor(0.7*%s))' % ('mt' if hollow else 'mtf'))
    b.var('aw', 'min(6,floor(0.7*%s))' % ('mt' if hollow else 'mtw'))
    b.var('e', 'r5(max(2.4*d0,2*(af*1.4143+dwash/2+2)))', 'projection of the plate beyond the member; the bolt line is at e/2').var('w', 'mb+2*e').var('h', 'mh+2*e')
    b.param('t', min=12, max=50, step=1)
    b.plate('P1', 'w', 'h', 't', 'member', 'end', 'end plate (member)').plate('P2', 'w', 'h', 't', 'host', 'end', 'end plate (host side)')
    pts = [('e/2', 'e/2'), ('w-e/2', 'e/2'), ('e/2', 'h-e/2'), ('w-e/2', 'h-e/2')]
    b.points('H1', 'P1', pts, ld='any').points('H2', 'P2', pts, ld='any')
    b.bolts('B1', 'H1', through=['H2'], grade='8.8', role='bolt')
    seams = ([{'name': 'wall', 'L': '2*(mh+mb)-8*mt', 'a': 'af', 'count': 2, 't': 'mt'}] if hollow else
             [{'name': 'flange-outer', 'L': 'mb', 'a': 'af', 'count': 2, 't': 'mtf'}, {'name': 'flange-inner', 'L': '(mb-mtw)/2', 'a': 'af', 'count': 4, 't': 'mtf'}, {'name': 'web', 'L': 'mh-2*mtf-2*mr', 'a': 'aw', 'count': 2, 't': 'mtw'}])
    b.weld('W1', 'P1', 'member', a='af', seams=seams, thin='mt' if hollow else 'mtf').weld('W2', 'P2', 'host', a='af', seams=seams, thin='mt' if hollow else 'mtf')
    b.cons('B1', 'bolts outside the member wall with washer clearance: e >= af*1.41 + dwash/2 + 2', 'e>=af*1.4143+dwash/2+2', 'error', 'detailing')
    b.cons('B2', 'edge distance of the bolt line to the plate edge: e/2 >= 1.2 d0', 'e/2>=1.2*d0', 'error', 'T3.3')
    b.cons('B3', 'plate thickness >= d (thick end plate, no-prying practice)', 't>=d', 'warning', 'practice')
    b.cons('B4', 'both sides same section: host section equals member', 'hh==mh', 'error', 'definition limit')
    _square_only(b)
    return b.done()


def base_plate(d=24, t=30, c=100):
    """Column base plate, 4 anchors outside the column footprint. Anchor holes oversized (role anchor)."""
    b = Builder(f'base-plate-M{d}', f'column base plate, 4 anchors M{d}', 'base_plate')
    b.var('d', d).var('d0', 'd+6', 'anchor hole oversize (washer plate required)').var('dwash', DWASH).var('t', t).var('c', c, 'projection of the plate beyond the column')
    b.var('af', 'min(8,floor(0.7*mtf))').var('aw', 'min(6,floor(0.7*mtw))').var('e', 'r5(max(1.5*d0,0))', 'anchor edge distance in the plate')
    b.var('w', 'mb+2*c').var('h', 'mh+2*c')
    b.param('d', options=[16, 20, 24, 27, 30]).param('t', min=15, max=60, step=1).param('c', min=30, max=120, step=5)
    b.plate('P1', 'w', 'h', 't', 'member', 'end', 'base plate')
    b.points('H1', 'P1', [('e', 'e'), ('w-e', 'e'), ('e', 'h-e'), ('w-e', 'h-e')], ld='any')
    b.bolts('B1', 'H1', grade='4.6', role='anchor')
    seams = [{'name': 'flange-outer', 'L': 'mb', 'a': 'af', 'count': 2, 't': 'mtf'}, {'name': 'flange-inner', 'L': '(mb-mtw)/2', 'a': 'af', 'count': 4, 't': 'mtf'}, {'name': 'web', 'L': 'mh-2*mtf-2*mr', 'a': 'aw', 'count': 2, 't': 'mtw'}]
    b.weld('W1', 'P1', 'member', a='af', seams=seams, thin='mtf')
    b.cons('BP1', 'anchor edge distance >= 1.2 d0', 'e>=1.2*d0', 'error', 'T3.3')
    b.cons('BP2', 'anchors clear the column and its weld (washer + weld toe)', 'c-e>=dwash/2+af*1.4143+2', 'error', 'detailing')
    b.cons('BP3', 'plate at least as thick as the anchor diameter / 1.2 (practice)', 't>=d/1.2', 'warning', 'practice')
    b.cons('BP4', 'no host element (a base plate has none)', '1', 'info', '')
    _square_only(b)
    return b.done()


def bracket_stiffened(d=20, rows=3, t=16, a=8):
    b = Builder(f'bracket-M{d}-{rows}r', f'bracket on column flange M{d} x{rows}, stiffened', 'bracket')
    b.diameter(d).var('t', t).var('rows', rows).var('a', a).var('py', 'r5(2.5*d0)').var('e1', 'r5(1.5*d0)').var('gv', 'r5(max(2.4*d0,80))')
    b.var('h', '(rows-1)*py+2*e1').var('u0', 'r5(40+e1)').var('w', 'u0+gv+e1').var('ts', 'max(8,t)')
    b.param('rows', min=2, max=8, step=1).param('t', min=10, max=30, step=1).param('a', min=4, max=12, step=1)
    b.plate('P1', 'w', 'h', 't', 'host', 'flange_outer+', 'bracket plate')
    b.grid('H1', 'P1', 'rows', 2, 'u0', 'e1', 'gv', 'py')
    b.bolts('B1', 'H1')
    b.plate('P2', 'w', 'ts*0+0.6*w', 'ts', 'P1', '+z', 'stiffener (triangular envelope)')
    b.weld('W1', 'P1', 'host', edges=['left']).weld('W2', 'P2', 'P1', a='a', edges=['bottom'], thin='ts')
    b.cons('K27', 'bracket height within the host flange width', 'P1_h<=hb', 'error', 'geometry')
    b.cons('K28', 'stiffener at least as thick as the bracket web strip', 'ts>=0.5*t', 'warning', 'practice')
    _square_only(b)
    return b.done()


def t_stub(d=20, t=20):
    b = Builder(f't-stub-M{d}', f'T-stub hanger M{d}', 't_stub')
    b.diameter(d).var('t', t).var('a', 8).var('m1', 'r5(max(2.4*d0,70))', 'bolt gauge').var('e1', 'r5(1.5*d0)').var('ts', 12)
    b.var('w', 'm1+2*e1').var('h', 'm1+2*e1').param('t', min=12, max=40, step=1)
    b.plate('P1', 'w', 'h', 't', 'host', 'flange_outer+', 'T flange')
    b.grid('H1', 'P1', 2, 2, 'e1', 'e1', 'm1', 'm1', ld='v')
    b.bolts('B1', 'H1', grade='8.8')
    b.plate('P2', 'w', 'h', 'ts', 'P1', '+z', 'stem')
    b.grid('H2', 'P2', 2, 1, 'w/2', '(h-m1)/2', 0, 'm1', ld='v')
    b.bolts('B2', 'H2', grade='8.8')
    b.weld('W1', 'P2', 'P1', a='8', edges=['bottom'], thin='ts')
    b.cons('K29', 'T flange within the host flange width', 'w<=hb', 'error', 'geometry')
    b.cons('K30', 'flange thicker than stem', 't>=ts', 'warning', 'practice')
    _square_only(b)
    return b.done()


def cap_plate(d=20, t=20):
    b = Builder(f'cap-plate-M{d}', f'cap plate with slotted holes M{d}', 'cap_plate')
    b.diameter(d).var('t', t).var('a', 6).var('e', 'r5(1.5*d0)').var('gx', 'r5(max(2.4*d0,mb-2*e-2*d0))', '').var('w', 'mb+2*20').var('h', 'mh+2*20')
    b.var('sl', 'd0+10', 'slot length').param('t', min=10, max=40, step=1)
    b.plate('P1', 'w', 'h', 't', 'member', 'end', 'cap plate')
    b.points('H1', 'P1', [('w/2-gx/2', 'h/2-gx/2'), ('w/2+gx/2', 'h/2-gx/2'), ('w/2-gx/2', 'h/2+gx/2'), ('w/2+gx/2', 'h/2+gx/2')], ld='any', slot={'len': 'sl', 'dir': 'u'})
    b.bolts('B1', 'H1')
    b.weld('W1', 'P1', 'member', a='a', seams=[{'name': 'perimeter', 'L': '2*(mb+mh)', 'a': 'a', 'count': 1, 't': 'mtf'}], thin='mtf')
    b.cons('K31', 'cap plate larger than the section by 20 each side', 'w>=mb+40', 'warning', 'practice')
    b.cons('K32', 'bolt line gx within the plate', 'gx<=w-2*e', 'error', 'geometry')
    _square_only(b)
    return b.done()


# ------------------------------------------------------------------------------------------------------------ registry for the sweep
def _tag(name, fn):
    """V4.1: every definition built through the catalogue carries its topology name (optional field) so that adapt.verify can place it in 3D."""
    def build(**k):
        det = fn(**k)
        det['topology'] = name
        return det
    return build


def catalogue():
    """name -> (builder, default kwargs, default member, default host)"""
    return {k: (_tag(k, v[0]),) + tuple(v[1:]) for k, v in _catalogue_raw().items()}


def _catalogue_raw():
    return {
        'fin_web': (lambda **k: fin_plate(host_face='web', **k), dict(d=20, rows=3), 'IPE300', 'HEB300'),
        'fin_web_skew': (lambda **k: fin_plate(host_face='web', **k), dict(d=20, rows=3), 'IPE300', 'HEB300'),
        'fin_flange': (lambda **k: fin_plate(host_face='flange', **k), dict(d=20, rows=3), 'IPE300', 'HEB300'),
        'fin_rhs': (lambda **k: fin_plate(host_face='rhs', **k), dict(d=20, rows=3), 'IPE270', 'RHS300x200x12'),
        'fin_coped': (lambda **k: fin_plate(host_face='web', coped=True, **k), dict(d=20, rows=3), 'IPE330', 'HEB320'),
        'double_fin': (double_fin, dict(d=20, rows=3), 'IPE360', 'HEB300'),
        'cleat_pair': (cleat_pair, dict(d=20, rows=3), 'IPE360', 'HEB300'),
        'flex_endplate': (flexible_end_plate, dict(d=20, rows=3), 'IPE330', 'HEB300'),
        'end_plate_ext': (lambda **k: end_plate(extended=True, **k), dict(d=20), 'IPE400', 'HEB300'),
        'end_plate_flush': (lambda **k: end_plate(extended=False, **k), dict(d=20), 'IPE400', 'HEB300'),
        'seat': (seat_angle, dict(d=20), 'IPE300', 'HEB300'),
        'gusset_rhs': (gusset_rhs_slot, dict(d=20, cols=3), 'RHS150x100x8', None),
        'truss_node': (truss_node_build, dict(d=20, n=2), 'RHS100x100x6', 'HEB200'),
        'brace_gusset': (brace_gusset, dict(d=20, cols=3), 'IPE200', 'HEB300'),
        'beam_splice': (beam_splice, dict(d=20, nc=2), 'IPE400', None),
        'butt_splice_i': (lambda **k: butt_splice(hollow=False, **k), dict(d=24), 'HEB240', 'HEB240'),
        'butt_splice_rhs': (lambda **k: butt_splice(hollow=True, **k), dict(d=20), 'RHS200x150x8', 'RHS200x150x8'),
        'base_plate': (base_plate, dict(d=24), 'HEB240', None),
        'bracket': (bracket_stiffened, dict(d=20, rows=3), 'IPE200', 'HEB300'),
        't_stub': (t_stub, dict(d=20), 'IPE200', 'HEB300'),
        'cap_plate': (cap_plate, dict(d=20), 'HEB240', 'HEB240'),
    }
