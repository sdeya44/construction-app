# Hardware, profiles & fabrication detailing

Numeric data lives in `scripts/steel_data.py` (one source of truth). This file explains use.

## 1. Bolt sets
| d | As | hole d0 | s (ISO / HV) | k head | nut m (ISO/HV) | washer OD×t |
|---|---|---|---|---|---|---|
| M12 | 84.3 | 13 | 18 / 22 | 7.5 | 10.8 / 10 | 24×2.5 |
| M16 | 157 | 18 | 24 / 27 | 10 | 14.8 / 13 | 30×3 |
| M20 | 245 | 22 | 30 / 32 | 12.5 | 18 / 16 | 37×3 |
| M22 | 303 | 24 | 34 / 36 | 14 | 19.4 / 18 | 39×3 |
| M24 | 353 | 26 | 36 / 41 | 15 | 21.5 / 20 | 44×4 |
| M27 | 459 | 30 | 41 / 46 | 17 | 23.8 / 22 | 50×4 |
| M30 | 561 | 33 | 46 / 50 | 18.7 | 25.6 / 24 | 56×4 |
| M36 | 817 | 39 | 55 / 60 | 22.5 | 31 / 29 | 66×5 |
- Non-preloaded structural: ISO 4014/4017 + ISO 4032 nut, or EN 15048 sets. Preloaded: EN 14399-3 (HR)
  / -4 (HV) with hardened washers (EN 14399-5/6).
- Length: L ≥ grip + washers + nut + ≥ 2 thread pitches protrusion → next stock length
  (`bolt_length`). If the shank must be in the shear plane, check thread length (ISO 4014 b-length).
- Oversize holes: M12 +3, M14–M22 +4, M24 +6, M27+ +8. Short slots: +4/+6/+8/+10 length.
  Long slots: 1.5d. Slotted/oversize in outer plies need hardened plate washers.
- Wrench/socket access (rule of thumb, `wrench_clearance`): axis to obstruction ≥ ~0.5 × socket OD + 3
  (M20 ≈ 30 mm, M24 ≈ 35 mm); hand-tightened nut swing needs more. Verify for the actual tool, and
  check that the bolt can be inserted (length + head clearance) in the erection sequence.

## 2. Sections (computed properties)
- `i_section('IPE'|'HEA'|'HEB', size)` → h, b, tw, tf, r, A, Iy, Iz, Wel, Wpl, Avz, d_web, mass.
  Validated against catalogue masses (< 0.5%). UPN and equal angles: geometry tables.
- `hollow_rect(h,b,t)` EN 10219 cold-formed with corner radius by t; `hollow_circ(D,t)`.
  For hot-finished EN 10210 hollow sections corners are tighter (ro ≈ 1.5t) – pass actual values.
- Gauges: `flange_gauge_limits(sec, d)` gives geometric min (washer clear of root radius) and
  max (e2 ≥ 1.2d0). Typical: IPE 200–300 flange M16–M20 gauge 50–90; HEB 200–300 M20–M24 gauge 100–150.
- Cold-formed purlins (C/Z, t 1.5–3 mm): use manufacturer data – thin-wall rules EN 1993-1-3.

## 3. Welds – practice
- Throat a in drawings (ISO 2553, symbol "a5"); leg z = a√2. Specify both sides, all-round, site
  flag, intermittent "n×l(e)".
- Preferred sizes 3, 4, 5, 6, 8 (multi-pass above 8 → consider PJP/CJP).
- Min by thicker part (practice): ≤6→a3, 6–13→a4, 13–19→a5, >19→a6.
- Avoid welding across rolled-section root radius ends; return 2a round corners where possible;
  weld access holes (r ≥ 25–35) for CJP of flanges.
- Shop welds preferred; site welding needs approval, protection, NDT plan.
- Lamellar tearing risk for T-joints on thick plates (> 25 mm) loaded through thickness → Z-quality
  (EN 10164) – flag.

## 4. Cuts, holes, plates – fabrication
- Edge preparation: sheared/punched holes allowed up to t ≤ d (EXC2) – else drill; thermal-cut edges OK.
- Notch / cope re-entrant radius ≥ 10 mm; stiffener chamfers 15–20 (×45°) to clear root radius.
- Clearances: beam end to support 10–20 mm; between site-erected parts ≥ 10 mm unless bearing.
- Plate thickness standard: 6, 8, 10, 12, 15, 20, 25, 30, 35, 40 mm (check local stock).
- Galvanising: vent/drain holes Ø ≥ 10–12 at ends of closed sections, both ends, diagonally opposite;
  avoid overlapping surfaces > 400 cm² without seal weld; site bolts HDG.
- Tolerances: EN 1090-2 Annex B (essential tolerances), e.g. hole position ±2 mm, member length ±… –
  quote the execution class, do not invent.

## 5. Erection & access checklist
- Can each bolt be inserted and tightened in the actual sequence (beam dropped in from above / slid)?
- Is there a seat or erection bolt for temporary support?
- Site bolts in one direction (heads uniform) where possible; nuts on the accessible side.
- Packing plates and shims available for level tolerances (base plates: grout 25–50).
- Lifting: lifting lugs/holes on heavy assemblies if required.
