#!/usr/bin/env python3
"""חישובי מחברים לפי EN 1993-1-8:2005 עם ערכים מ-references/rules.json (מאומתים מול ה-PDF). טרום-תכן בלבד.
שימוש כספרייה: import calc ; או CLI: python3 calc.py <פונקציה> <ארגומנטים ...>  (ראו test_calc.py)."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from inputs import need
R = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'references', 'rules.json'), encoding='utf-8'))
gM0, gM2, gM3 = R['gamma']['gM0'], R['gamma']['gM2'], R['gamma']['gM3']
fu_b = lambda g: R['bolts']['grades'][g][1]
As = lambda d: R['boltAs']['values'][str(d)]
steel = lambda s: R['steel']['grades'][s]

def Fv_Rd(d, g): return (0.6 if g in R['bolts']['alphaV']['0.6'] else 0.5) * fu_b(g) * As(d) / gM2
def Ft_Rd(d, g): return R['bolts']['k2'] * fu_b(g) * As(d) / gM2
def Fp_C(d, g): return 0.7 * fu_b(g) * As(d)
def Fb_Rd_full(d, d0, t, e1, p1, e2, p2, g, s, hole_factor=1.0):
    """Bearing per bolt, EN 1993-1-8 Table 3.4, with the four distances kept separate.
    e1,p1 = along the load; e2,p2 = perpendicular (None = no such neighbour/edge, factor not limiting).
    End bolt: alpha_d=e1/(3d0); inner bolt: p1/(3d0)-1/4 -> the minimum of those given is used (conservative for either).
    k1 = min(2.8 e2/d0-1.7, 1.4 p2/d0-1.7, 2.5) over the values given. Returns N (0 if outside the formula domain)."""
    need('d', d, positive=True); need('d0', d0, positive=True); need('t', t, positive=True)
    for n_, v_ in (('e1', e1), ('p1', p1), ('e2', e2), ('p2', p2)):
        if v_ is not None: need(n_, v_, positive=True)
    if e1 is None and p1 is None: raise ValueError('bearing: give e1 and/or p1 (alpha_d needs a distance along the load)')
    need('hole_factor', hole_factor, lo=0.0, hi=1.0)
    fu = steel(s)['fu']
    ad = min(([e1 / (3 * d0)] if e1 is not None else []) + ([p1 / (3 * d0) - .25] if p1 is not None else []))
    ab = min(ad, fu_b(g) / fu, 1)
    k1 = min([2.5] + ([2.8 * e2 / d0 - 1.7] if e2 is not None else []) + ([1.4 * p2 / d0 - 1.7] if p2 is not None else []))
    return 0.0 if ab <= 0 or k1 <= 0 else hole_factor * k1 * ab * fu * d * t / gM2
def Fb_Rd(d, d0, t, e, p, g, s, hole_factor=1.0):
    """LEGACY symmetric form: uses the same e for end AND edge distance and the same p for both pitches
    (audit A1: wrong when e1 != e2 or p1 != p2). Kept for backward compatibility; use Fb_Rd_full."""
    return Fb_Rd_full(d, d0, t, e, p, e, p, g, s, hole_factor)
def Fs_Rd(d, g, mu_class='B', ks=1.0, n=1, Ft_Ed=0.0, cat='C'):
    if g not in R['slip']['onlyGrades']: raise ValueError('אי-החלקה: רק 8.8/10.9')
    return ks * n * R['slip']['mu'][mu_class] * (Fp_C(d, g) - .8 * Ft_Ed) / (R['gamma']['gM3ser'] if cat == 'B' else gM3)
def beta_Lf(Lj, d): return 1.0 if Lj <= 15 * d else min(1.0, max(.75, 1 - (Lj - 15 * d) / (200 * d)))
_DM_ORANGE = {12: 18.5, 16: 23.2, 20: 29.2, 24: 35.0, 30: 45.0}   # ArcelorMittal/SCI bolt tables (see ec3_checks._DM_TABLE)
def Bp_Rd(d, tp, s):
    """EN 1993-1-8 Table 3.4. dm = smallest of the ISO 4014 minimum-dimension value (rules.json) and the ArcelorMittal table
    (the two sources differ by up to 7%: audit A7). NaN if d is not in the tables."""
    dm = R['punching']['dm']['values'].get(str(d))
    if dm is None: return math.nan
    dm = min(dm, _DM_ORANGE.get(d, math.inf)); return .6 * math.pi * dm * tp * steel(s)['fu'] / gM2
def weld_fvwd(s): return steel(s)['fu'] / (math.sqrt(3) * steel(s)['betaW'] * gM2)
def weld_Rd(a, L, s): Le = L - 2 * a; return 0.0 if Le < max(30, 6 * a) else weld_fvwd(s) * a * Le
def block_tearing(Ant, Anv, s, ecc=True): g = steel(s); return (.5 if ecc else 1) * g['fu'] * Ant / gM2 + g['fy'] * Anv / (math.sqrt(3) * gM0)
def t_stub(leff1, leff2, m, e, tf, s, sumFt):
    fy = steel(s)['fy']; n = min(e, 1.25 * m); M1 = .25 * leff1 * tf * tf * fy / gM0; M2 = .25 * leff2 * tf * tf * fy / gM0
    F = {1: 4 * M1 / m, 2: (2 * M2 + n * sumFt) / (m + n), 3: sumFt}; mode = min(F, key=F.get); return mode, F[mode], F
def spacing(d0, t=None, exposed=False):
    mn = R['spacing']['min']; out = {'e1_min': mn['e1'] * d0, 'e2_min': mn['e2'] * d0, 'p1_min': mn['p1'] * d0, 'p2_min': mn['p2'] * d0}
    if t: out['p_max'] = min(14 * t, 200); out['e_max'] = (4 * t + 40) if exposed else None
    return out
def hole_clearance(d, kind='normalRound'):
    for r in R['holeClearance'][kind]:
        if d <= r['dMax']: return r['clr']
    return None

def Avc_I(A, b, tf, tw, r, h, eta=1.2): return max(A - 2 * b * tf + (tw + 2 * r) * tf, eta * (h - 2 * tf) * tw)
def omega(beta, beff_twc, Avc):
    w1 = 1 / math.sqrt(1 + 1.3 * (beff_twc / Avc) ** 2); w2 = 1 / math.sqrt(1 + 5.2 * (beff_twc / Avc) ** 2)
    return 1.0 if beta <= .5 else w1 + 2 * (1 - beta) * (1 - w1) if beta < 1 else w1 if beta == 1 else w1 + (beta - 1) * (w2 - w1) if beta < 2 else w2
def column_web(A, b, tf, tw, r, h, s, Mj_kNm, z, tfb, a, beta=1.0, conn='welded', sp=0.0):
    """גזירת פנל ודחיסת ווב (§6.2.6.1-2); kwc=1. מחזיר (Vwp_Rd, Fc_wc_Rd, Ft_wc_Rd|None, F_Ed) ב-N"""
    fy = steel(s)['fy']; E = R['columnWeb']['E']; Av = Avc_I(A, b, tf, tw, r, h); F = Mj_kNm * 1e6 / z
    V = .9 * fy * Av / (math.sqrt(3) * gM0); bc = tfb + 2 * math.sqrt(2) * a + 5 * (tf + r) + (sp if conn == 'endplate' else 0)
    om = omega(beta, bc * tw, Av); dwc = h - 2 * (tf + r); lp = .932 * math.sqrt(bc * dwc * fy / (E * tw * tw)); rho = 1.0 if lp <= .72 else (lp - .2) / lp ** 2
    Fc = min(om * bc * tw * fy / gM0, om * rho * bc * tw * fy / 1.0)
    Ft = None
    if conn == 'welded': bt = tfb + 2 * math.sqrt(2) * a + 5 * (tf + r); Ft = omega(beta, bt * tw, Av) * bt * tw * fy / gM0
    return V, Fc, Ft, F
def Fp_C_table(d, g): return R['execution']['FpC_kN'][g][str(d)]
def weld_quality(exc): return R['execution']['weldQuality']['EXC%d' % exc]
def base_moment_Rd(N, M, FT, FC, zT, zC):
    """טבלה 6.7, צדדים סימטריים. N>0 מתיחה (N), M (N·mm). מחזיר (MRd, שורה)"""
    e = math.inf if N == 0 else M / N; inv = lambda z: 0.0 if math.isinf(e) else z / e
    if N == 0: row = 1 if M >= 0 else 3
    elif N > 0: row = 1 if e > zT else 3 if e <= -zT else 2
    else: row = 1 if e <= -zC else 3 if e > zC else 4
    if row == 1: z = zT + zC; return min(FT * z / (inv(zC) + 1), -FC * z / (inv(zT) - 1)), 1
    if row == 2: z = 2 * zT; return min(FT * z / (inv(zT) + 1), FT * z / (inv(zT) - 1)), 2
    if row == 3: z = zC + zT; return min(-FC * z / (inv(zT) + 1), FT * z / (inv(zC) - 1)), 3
    z = 2 * zC; return min(-FC * z / (inv(zC) + 1), -FC * z / (inv(zC) - 1)), 4
def fjd(fck, kj=1.0): return 2 / 3 * kj * fck / 1.5   # αcc=1.0, γc=1.5 מומלצים (EN 1992-1-1 לא בקבצים)
def column_flange_bending(b, tw, tf, r, s, w, Ft_bolt):
    m = (w - tw) / 2 - .8 * r; e = (b - w) / 2; cp = 2 * math.pi * m; nc = 4 * m + 1.25 * e
    return t_stub(min(cp, nc), nc, m, e, tf, s, 2 * Ft_bolt)
def _union(xs, ccr, c):
    lo, hi = min(xs) - c, max(xs) + c; iv = sorted((max(x - ccr, lo), min(x + ccr, hi)) for x in xs); L = 0.0; cur, end = iv[0]
    for a, b in iv[1:]:
        if a > end: L += end - cur; cur = a
        end = max(end, b)
    return L + end - cur
def anchor_tension(d, g, pos, hef, c_edge, cracked, fck, dh=None):
    """EN 1992-4: פלדה, חרוט בטון, שליפה (אם dh). pos=[(a,p)...]. מחזיר dict ב-N"""
    need('d', d, positive=True); need('grade', g, choices=R['bolts']['grades']); need('hef', hef, positive=True, lo=40); need('c_edge', c_edge, positive=True)
    need('fck', fck, lo=12, hi=90); need('pos', len(pos), lo=1)
    if d not in [int(k) for k in R['boltAs']['values']]: raise ValueError('anchor d=%s not in As table' % d)
    As_ = As(d); fyk, fuk = R['bolts']['grades'][g]; gMs = max(1.2 * fuk / fyk, 1.4); gMc = 1.5
    scr, ccr = 3 * hef, 1.5 * hef
    # exact union of the cone squares: the old product of the two axis projections over-estimates Ac for every non-rectangular
    # layout (staggered, L-shaped, inclined, triangular groups) -> unsafe. Same value for full rectangular grids.
    import anchors as _an
    Ac = _an.cone_area([(q[0], q[1]) for q in pos], ccr, (min(q[0] for q in pos) - c_edge, min(q[1] for q in pos) - c_edge, max(q[0] for q in pos) + c_edge, max(q[1] for q in pos) + c_edge))
    psi_s = min(1, .7 + .3 * min(c_edge, ccr) / ccr); psi_re = min(1, .5 + hef / 200) if hef < 100 else 1
    Nc = (8.9 if cracked else 12.7) * math.sqrt(fck) * hef ** 1.5 * Ac / scr ** 2 * psi_s * psi_re / gMc
    Np = None if not dh else (7.5 if cracked else 10.5) * math.pi / 4 * (dh * dh - d * d) * fck / gMc * len(pos)
    return {'steel': As_ * fuk / gMs * len(pos), 'cone': Nc, 'pullout': Np}
def anchor_shear(d, g, n_tot, hef, fck, cracked, Nc_side, k8=None, c1=None, h=None, c2=1e6, row=(0,), alpha_v=0, t_grout=0.0, k7=None):
    """EN 1992-4 7.2.2: פלדה, pry-out, קצה בטון (אם c1,h). N. row=מיקומי עוגני שורת הקצה לאורך הקצה"""
    need('d', d, positive=True); need('grade', g, choices=R['bolts']['grades']); need('n_tot', n_tot, positive=True, integer=True); need('hef', hef, positive=True)
    need('fck', fck, lo=12, hi=90); need('Nc_side', Nc_side, nonneg=True)
    if c1 is not None: need('c1', c1, positive=True)
    if h is not None: need('h', h, positive=True)
    fyk, fuk = R['bolts']['grades'][g]; gMs = max(fuk / fyk, 1.25) if fuk <= 800 and fyk / fuk <= .8 else 1.5
    k6 = .6 if fuk <= 500 else .5
    # k7 (7.35): single 1; group -> ETA. NOTE: ductile steel k7=1, A5<=8% -> 0.8. Default here 0.8 (conservative assumption).
    k7 = k7 if k7 is not None else (.8 if n_tot > 1 else 1); k8 = k8 or (2 if hef >= 60 else 1)
    need('t_grout', t_grout, nonneg=True)
    f08 = .8 if (hef / d < 5 and fck < 20) else 1.0      # EN 1992-4 7.2.2.3.1(1): hef/d<5 and concrete < C20/25
    lever = t_grout > d / 2 + 1e-9                         # 7.2.2.3.1(2): no-lever-arm formula valid only for t_grout <= d/2
    out = {'steel': None if lever else f08 * k7 * k6 * As(d) * fuk / gMs * n_tot, 'pryout': 2 * k8 * Nc_side, 'edge': None,
           'needs_lever_arm': lever, 'k7': k7, 'f08': f08,
           'note': 'grout %g mm > d/2: steel shear WITHOUT lever arm is not valid, use 7.2.2.3.2 (la, M0Rk,s from ETA)' % t_grout if lever else ''}
    if c1 and h:
        lf = min(hef, 12 * d if d <= 24 else max(8 * d, 300)); k9 = 1.7 if cracked else 2.4
        V0 = k9 * d ** (.1 * math.sqrt(lf / c1)) * lf ** (.1 * (d / c1) ** .2) * math.sqrt(fck) * c1 ** 1.5
        c2c = min(c2, 1.5 * c1); ps = sorted(row); lo, hi = ps[0] - c2c, ps[-1] + c2c; w = 0; cur = -1e18
        for x in ps:
            l, hh = max(x - 1.5 * c1, lo), min(x + 1.5 * c1, hi); w += max(0, hh - max(l, cur)); cur = max(cur, hh)
        a = math.radians(alpha_v); psA = max(1, 1 / math.sqrt(math.cos(a) ** 2 + (.5 * math.sin(a)) ** 2))
        out['edge'] = V0 * w * min(1.5 * c1, h) / (4.5 * c1 * c1) * min(1, .7 + .3 * c2 / (1.5 * c1)) * max(1, math.sqrt(1.5 * c1 / h)) * psA / 1.5
    return out
def anchor_interaction(n_s, v_s, n_c, v_c):
    """EN 1992-4 7.2.3.1: n_s,v_s יחסי פלדה; n_c,v_c מקסימום יחסי בטון. מחזיר ניצולות"""
    return {'steel': n_s ** 2 + v_s ** 2, 'conc': min(n_c ** 1.5 + v_c ** 1.5, (n_c + v_c) / 1.2)}
def anchor_blowout(d, dh, pos, hef, c1, fck, cracked, c2=1e6):
    """EN 1992-4 7.2.1.8 (אומת מול התקן). None אם לא נדרש"""
    need('hef', hef, positive=True); need('c1', c1, positive=True); need('fck', fck, lo=12, hi=90)
    if not dh or c1 > .5 * hef: return None
    Ah = math.pi / 4 * (dh * dh - d * d); n = len(pos); ps = sorted(pos); c2c = min(c2, 2 * c1); lo, hi = ps[0] - c2c, ps[-1] + c2c; w = 0; cur = -1e18
    for x in ps:
        l, h = max(x - 2 * c1, lo), min(x + 2 * c1, hi); w += max(0, h - max(l, cur)); cur = max(cur, h)
    s2 = (ps[-1] - ps[0]) / (n - 1) if n > 1 else 0
    N0 = (8.7 if cracked else 12.2) * c1 * math.sqrt(Ah) * math.sqrt(fck)
    return N0 * w * 4 * c1 / (16 * c1 * c1) * min(1, .7 + .3 * c2 / (2 * c1)) * max(1, math.sqrt(n) + (1 - math.sqrt(n)) * s2 / (4 * c1)) / 1.5
def base_shear(Nc, d, g, n_tot, fits):
    """EN 1993-1-8 6.2.2: Ff=0.2Nc + (fits? n*min(F1,F2)). N"""
    need('Nc', Nc); need('d', d, positive=True); need('grade', g, choices=R['bolts']['grades']); need('n_tot', n_tot, positive=True, integer=True)
    fyb_ = R['bolts']['grades'][g][0]
    if not 235 <= fyb_ <= 640: raise ValueError('alpha_b=0.44-0.0003 fyb only valid for 235<=fyb<=640 (EN 1993-1-8 6.2.2(7)); grade %s fyb=%s' % (g, fyb_))
    fyb, fub = R['bolts']['grades'][g]; A = As(d); F1 = Fv_Rd(d, g)
    F2 = (.44 - .0003 * fyb) * fub * A / 1.25; Fvb = min(F1, F2); Ff = .2 * max(0, Nc)
    return {'Ff': Ff, 'Fvb': Fvb, 'total': Ff + (n_tot * Fvb if fits else 0)}
def fatigue(kind, delta, gMf=1.15, gFf=1.0, d=None):
    """EN 1993-1-9 (8.2): kind bolt_shear|bolt_tension|weld_shear|weld_root; delta = טווח מאמץ שקול 2e6 (MPa). מחזיר ניצולת"""
    need('kind', kind, choices=('bolt_shear','bolt_tension','weld_shear','weld_root')); need('delta', delta, nonneg=True); need('gMf', gMf, lo=1.0); need('gFf', gFf, lo=1.0)
    if kind == 'bolt_tension' and d is not None: need('d', d, positive=True)
    F = R['fatigue']; dc = {'bolt_shear': F['boltShear']['dc'], 'bolt_tension': F['boltTension']['dc'] * (min(1, (30 / d) ** .25) if d else 1), 'weld_shear': F['weldShear']['dc'], 'weld_root': F['weldRoot']['dc']}[kind]
    return gFf * delta / (dc / gMf)
if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] not in globals(): print('פונקציות:', [k for k, v in globals().items() if callable(v) and not k.startswith('_') and k[0].isupper() or k in ('spacing', 'beta_Lf', 'block_tearing', 't_stub', 'weld_Rd', 'hole_clearance')]); sys.exit(1)
    import inspect
    fn = globals()[sys.argv[1]]; names = list(inspect.signature(fn).parameters); STR = {'g', 's', 'mu_class', 'cat', 'kind'}
    args = [a if names[k] in STR else json.loads(a) for k, a in enumerate(sys.argv[2:])]
    print(fn(*args))


# ---------------------------------------------------------------------------------------------------------------------------------
# Input guards (audit A17): every public function rejects NaN/inf/None/bool/negative/zero values, unknown bolt grades and steel
# grades, bolt sizes without a tabulated stress area, welds outside the validity range - also when called directly.
import functools as _ft, inspect as _insp


def _need_grade_b(name, v):
    if v not in R['bolts']['grades']:
        raise ValueError(f'{name}={v!r}: unknown bolt grade (known: {sorted(R["bolts"]["grades"])})')


def _need_grade_s(name, v):
    if v not in R['steel']['grades']:
        raise ValueError(f'{name}={v!r}: unknown steel grade (known: {sorted(R["steel"]["grades"])})')


def _need_d(name, v):
    need(name, v, positive=True)
    if str(int(v)) not in R['boltAs']['values'] or int(v) != v:
        raise ValueError(f'{name}={v!r}: no tabulated bolt size (known: {sorted(int(k) for k in R["boltAs"]["values"])})')


def guard(fn, **kinds):
    """kinds: parameter -> 'pos' | 'nonneg' | 'bgrade' | 'sgrade' | 'bolt_d' | ('range', lo, hi) | ('choices', iterable) | 'optpos'."""
    sig = _insp.signature(fn)

    @_ft.wraps(fn)
    def w(*a, **k):
        bound = sig.bind(*a, **k)
        bound.apply_defaults()
        for n, kind in kinds.items():
            v = bound.arguments[n]
            if kind == 'optpos' and v is None:
                continue
            if kind in ('pos', 'optpos'):
                need(n, v, positive=True)
            elif kind == 'nonneg':
                need(n, v, nonneg=True)
            elif kind == 'bgrade':
                _need_grade_b(n, v)
            elif kind == 'sgrade':
                _need_grade_s(n, v)
            elif kind == 'bolt_d':
                _need_d(n, v)
                bound.arguments[n] = int(v)
            elif isinstance(kind, tuple) and kind[0] == 'range':
                need(n, v, lo=kind[1], hi=kind[2])
            elif isinstance(kind, tuple) and kind[0] == 'choices':
                need(n, v, choices=kind[1])
        return fn(*bound.args, **bound.kwargs)
    return w


Fv_Rd = guard(Fv_Rd, d='bolt_d', g='bgrade')
Ft_Rd = guard(Ft_Rd, d='bolt_d', g='bgrade')
Fp_C = guard(Fp_C, d='bolt_d', g='bgrade')
Bp_Rd = guard(Bp_Rd, d='bolt_d', tp='pos', s='sgrade')
weld_fvwd = guard(weld_fvwd, s='sgrade')
weld_Rd = guard(weld_Rd, a=('range', 3.0, 20.0), L='pos', s='sgrade')       # throat < 3 mm or > 20 mm is outside the practice range of 4.5
spacing = guard(spacing, d0='pos', t='optpos')
hole_clearance = guard(hole_clearance, d='pos', kind=('choices', tuple(R['holeClearance'])))
fjd = guard(fjd, fck=('range', 12.0, 90.0), kj=('range', 0.1, 2.0))
block_tearing = guard(block_tearing, Ant='pos', Anv='pos', s='sgrade')
beta_Lf = guard(beta_Lf, Lj='pos', d='pos')
