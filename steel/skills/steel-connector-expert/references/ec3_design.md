# Connection design rules – EN 1993-1-8 (basis of ת"י 1225) 

All formulas are implemented in `scripts/ec3_checks.py`; complete joint check sets in
`scripts/joints.py`. Units N, mm, MPa. Reference values verified in `test_all.py`:
ArcelorMittal bearing table (M20 8.8 S355 t10 → 96.5 kN), NCCI SN014 rotation limit (13.2 mm).

## Contents
1. Standards, editions & partial factors  2. Materials  3. Bolts  4. Spacing  5. Welds  6. Plates & blocks
7. T-stub & moment joints  8. Hollow sections  9. Column bases  10. Simple-joint practice (SCI) · 10a moment groups · 10b thin-walled · 10c web patch loading
11. Out of scope

## 1. Standards, editions & partial factors
- **Israel:** ת"י 1225 חלק 1.8 "תכן מבנים מפלדה: תכן מחברים" (published 29/06/2023, English body with
  Hebrew national changes) together with ת"י 1225 חלק 1.1 (general rules). It replaces ת"י 1225 חלק 1
  (1998); SII states both are valid for 3 years from publication in Reshumot (July 2023), then 1.8 only.
  Steel grades S235–S460. Because it was published in 2023 it is based on the first-generation
  EN 1993-1-8 (2005+AC2009) – an inference; confirm national values in the purchased copy.
- **EN 1993-1-8:2024** (second generation, published 27/03/2024, national adoption by Sept 2027):
  new bearing formula (no e2/p2 factor, higher resistance, optional deformation limit), new block
  tearing, nominally pinned joints added, bolts in threaded holes, steels up to S700. An amendment
  (prA1) revises bearing of bolt groups in cleats. This skill uses 2005 rules by default;
  `bearing_2024_background()` gives a comparison value only.
- Partial factors (recommended EN values; set the project NA in `steel_data.GAMMA`):
  γM0 = 1.0, γM1 = 1.0, γM2 = 1.25 (bolts, welds, net section, bearing), γM3 = 1.25 ULS / 1.1 SLS,
  γM5 = 1.0, γc = 1.5. (UK NA uses γM2 = 1.1 for net-section/material checks in SCI P358 – do not
  copy UK values into an Israeli design without the national annex.)
- Loads: ULS combinations per ת"י 412 / 414 (wind), ת"י 413 (seismic). Use signed actions at a
  defined joint point; move moments with M_Q = M_P + (P − Q) × F; check every combination incl.
  reversal (wind uplift on light roofs) – do not mix worst scalars from different combinations.
- Execution: EN 1090-2 / ת"י 1225 חלק 2 series; execution class EXC2 typical for buildings.
- Bolts with threads not to EN 1090 (e.g. cut-thread anchor rods): resistances × 0.85 (3.6.1(3)).

## 2. Materials (EN 10025-2, t ≤ 40 / 40–80 mm)
| Grade | fy | fu | βw |
|---|---|---|---|
| S235 | 235/215 | 360 | 0.80 |
| S275 | 275/255 | 430/410 | 0.85 |
| S355 | 355/335 | 490/470 | 0.90 |
Bolt grades: 4.6 (240/400), 5.6 (300/500), 8.8 (640/800), 10.9 (900/1000).

## 3. Bolts (Table 3.4)
- Shear per plane: Fv,Rd = αv fub A / γM2; αv = 0.6 (4.6, 5.6, 8.8, or shank in plane),
  0.5 (4.8, 5.8, 6.8, 10.9 threads in plane). A = As if threads in plane.
- Bearing: Fb,Rd = k1 αb fu d t / γM2
  αb = min(αd; fub/fu; 1); αd = e1/3d0 (end), p1/3d0 − ¼ (inner);
  k1 = min(2.8 e2/d0 − 1.7; 1.4 p2/d0 − 1.7; 2.5) edge, min(1.4 p2/d0 − 1.7; 2.5) inner.
  Oversize ×0.8, slot ⟂ load ×0.6. Single lap, one bolt: Fb ≤ 1.5 fu d t/γM2 + washers both sides.
- Tension: Ft,Rd = 0.9 fub As / γM2 (0.63 countersunk). Punching: Bp,Rd = 0.6π dm tp fu / γM2
  (dm conservative: M12 18.5, M16 23.2, M20 29.2, M24 35.0, M30 45.0 mm as in ArcelorMittal/SCI tables).
- Combined: Fv,Ed/Fv,Rd + Ft,Ed/(1.4 Ft,Rd) ≤ 1.
- Slip (category B/C): Fs,Rd = ks n μ (Fp,C − 0.8Ft,Ed)/γM3, Fp,C = 0.7 fub As;
  μ = 0.5 (A, blasted), 0.4 (B), 0.3 (C, wire brushed), 0.2 (D untreated).
- Long joints Lj > 15d: βLf = 1 − (Lj−15d)/200d, 0.75–1.0. Packing > d/3: βp = 9d/(8d+3tp).
- Categories: A bearing (default), B slip SLS, C slip ULS, D non-preloaded tension, E preloaded tension.
  Preload / slip only with 8.8/10.9 HV/HR sets (EN 14399) and tightening per EN 1090-2.

## 4. Spacing (Table 3.3)
| | min | max (exposed / general) |
|---|---|---|
| e1, e2 | 1.2 d0 | 4t + 40 (exposed) |
| p1 | 2.2 d0 | min(14t, 200) |
| p2 | 2.4 d0 | min(14t, 200) |
| slot e3, e4 | 1.5 d0 | |
Practical values for full bearing: e ≈ 1.5d0, p ≈ 3d0 (M20: e = 35–40, p = 70).
Hole d0 (EN 1090-2): M12–M14 d+1; M16–M24 d+2; M27+ d+3. Base-plate anchors: d+6 typical + plate washer.

## 5. Welds (§4.5)
- Throat a ≥ 3 mm; effective length ≥ max(30 mm, 6a); end craters: Leff = L − 2a unless returned.
- Simplified: fvw,d = fu / (√3 βw γM2); Fw,Rd = fvw,d · a per mm. Ignores direction → conservative
  (transverse fillets are 1.225× stronger by the directional method).
- Directional: √(σ⊥² + 3(τ⊥² + τ∥²)) ≤ fu/(βw γM2) and σ⊥ ≤ 0.9 fu/γM2.
- Full-strength double fillet on a plate in tension (directional): a ≥ 0.46t (S235), 0.48t (S275),
  0.58t (S355) – computed by `full_strength_fillet`.
- Practical min by thicker part (workmanship, AISC J2.4 leg): ≤6 → 3, 6–13 → 5, 13–19 → 6, >19 → 8 mm leg.
  Max a ≈ 0.7 t thinner.
- Weld group under eccentric load: line method (`geometry.weld_group_elastic`) → f_max/a ≤ fvw,d.
- Long lap welds > 150a: βLw,1 = 1.2 − 0.2Lj/(150a) ≤ 1.0.
- Butt welds full penetration = parent strength; partial penetration treated as deep fillet.
- WPS/WPQR, welder qualification, NDT extent per execution class – fabrication documents.

## 6. Plates, net sections, blocks
- Tension: Nt,Rd = min(A fy/γM0; 0.9 Anet fu/γM2).
- Shear gross: A fy/(√3 γM0) – fin plates use 1.27 reduction (SCI) for bending interaction.
- Shear net: Anv fu/(√3 γM2).
- Block tearing (2005): concentric Veff = fu Ant/γM2 + fy Anv/(√3γM0); eccentric 0.5 fu Ant/γM2 + …
- Angles by one leg: 1 bolt 2(e2−0.5d0)t fu/γM2; 2 bolts β2 Anet fu/γM2 (β2 0.4–0.7); 3+ bolts β3 (0.5–0.7).
- Gusset: Whitmore width = 2 L tan30° (+ width at first row); compression → column buckling of the
  Whitmore strip, curve c, K ≈ 0.65 braced / 1.2+ for sway-prone free edges.

## 7. T-stub & moment end plates (§6.2.4–6.2.7)
- Mode 1: FT,1 = 4 Mpl,1/m; Mode 2: (2 Mpl,2 + n ΣFt,Rd)/(m+n); Mode 3: ΣFt,Rd.
  Mpl = 0.25 Σleff tf² fy/γM0; n = min(emin, 1.25m). No prying if Lb > Lb* = 8.8 m³ As nb/(Σleff tf³) →
  FT,1-2 = 2 Mpl,1/m.
- leff individual row: cp 2πm, nc 4m + 1.25e. Extended row: cp min(2πmx, πmx + w, πmx + 2e);
  nc min(4mx + 1.25ex, e + 2mx + 0.625ex, 0.5bp, 0.5w + 2mx + 0.625ex). Row next to flange/stiffener:
  nc = αm, α from Fig 6.11 (4.45–8; script uses 4.45 if unknown → conservative).
- Other components: column web shear Vwp = 0.9 fy Avc/(√3 γM0); column web compression (ω, kwc, ρ);
  column web tension; beam flange compression Fc,fb = Mc,Rd/(h − tf); beam web tension.
- Mj,Rd = Σ hr Ftr,Rd, rows from top limited cumulatively by compression/shear caps; rows with
  Ftr > 1.9 Ft,Rd → lower rows triangular (6.2.7.2(9)).
- Classification: stiffness Sj vs 25 EIb/Lb (rigid, braced frames) / 0.5 EIb/Lb (nominally pinned) –
  compute Sj per 6.3 when frame analysis needs it (not scripted – state as open item).

## 8. Hollow sections (§7)
- Validity ranges (Table 7.1/7.8) must be checked before any formula: b0/t0, β, gap/overlap.
- Longitudinal plate on CHS: N1,Rd = 5 kp fy0 t0² (1 + 0.25η)/γM5, η = h1/d0.
- Longitudinal plate on RHS (Table 7.13): N1,Rd = fy0 t0²/(1−β1) · (2h1/b0 + 4√(1−β1))/γM5.
- Slotted tube onto gusset: 4 weld lines, slot = tg + 2 mm typical, slot-end drilled hole, shear lag
  U = 1 − x̄/L (x̄ = D/π CHS); L ≥ 1.3D gives U ≈ 1 (AISC practice – EC3 silent).
- Lattice K/N/T/X joints (chord face failure, punching, brace failure): use Tables 7.2–7.12 –
  not scripted; compute by hand with the same γM5 and report as such.

## 9. Column bases (§6.2.5, 6.2.8)
- fjd = βj α fcd, βj = 2/3, α = √(Ac1/Ac0) ≤ 3 (1.0 if pedestal unknown). fcd = fck/1.5.
- c = tp √(fy/(3 fjd γM0)); effective T/H area limited by plate edges.
- Shear: friction Cf,d = 0.2 × N compression + anchor bolts αb fub As/γM2 (αb = 0.44 − 0.0003 fyb);
  shear key if needed.
- Moment bases: T-stub in tension (anchors) + compression T-stub – compute per 6.2.8.3, not scripted.
- Concrete side (breakout, pull-out, pry-out, edge, splitting) → EN 1992-4 / ACI 318 Ch.17:
  always flagged OUT OF SCOPE unless supplied.

## 10. Simple-joint practice (SCI P358 "green book", verified against the public PDF)
- Fin plates (Check 1): tp and beam tw ≤ 0.50d (S275) / 0.42d (S355); hp ≥ 0.6 hb; all end/edge
  distances on plate and web ≥ 2d; gap 10 mm (beams ≤ 610 mm) / 20 mm (deeper); M20 8.8 in 22 holes.
- Fin plate short/long: short if tp/zp ≥ 0.15 (zp = support face → first bolt line); long plates need
  LTB check and should not be used with laterally unrestrained beams. Bending not critical if hp ≥ 2.73z.
- Fin plate welds (Check 8): throat a ≥ 0.5tp (S275) / 0.6tp (S355), both sides.
- Supporting element (Check 10): local shear V ≤ hp t_s fy,s/(√3 γM0); punching tp ≤ t_s fu,s/fy,p
  (script applies γM0/γM2 extra – conservative).
- Partial-depth end plates: web welds a ≥ 0.40 tw (S275) / 0.48 tw (S355); S275 plates > 12 mm fail
  rotation capacity with M20 – consistent with EN 1993-1-8 6.4.2: t ≤ 0.36 d √(fub/fy).
- Bolt-group bearing for fin plates uses vertical/horizontal interaction (vector), not resultant only.
- Tying checks use γM,u = 1.1 (SCI) on fu – only if robustness ties are required.

## 10a. Moment end plates – bolt-row groups (Tables 6.4/6.6)
Individual-row resistances summed are NOT conservative. For every set of consecutive rows in the same
zone, the group resistance (T-stub with Σleff) limits the rows: Ftr ≤ Fgroup − Σ(rows above in group).
End plate rows below the tension flange: first row in group cp = πm + p, nc = 0.5p + αm − (2m + 0.625e);
inner rows cp = 2p, nc = p; end row cp = πm + p, nc = 2m + 0.625e + 0.5p. Column flange (unstiffened):
end rows πm + p / 2m + 0.625e + 0.5p, inner 2p / p. Extended row is not grouped with rows below the
flange on the end-plate side. Implemented in `endplate_group_leff` + `joints.end_plate_moment`.
Shear in tension rows: Fv,Ed ≤ Fv,Rd (1 − Ft,Ed/(1.4 Ft,Rd)).

## 10b. Thin-walled (cold-formed purlins, t < 3 mm) – EN 1993-1-3 §8
Bearing Fb = 2.5 αb kt fu d t/γM2, αb = min(1, e1/3d), kt = (0.8t + 1.5)/2.5 (t ≤ 1.25) else 1.0;
ductility Fv,Rd ≥ 1.2 Fb,Rd. Distances e1 ≥ d0, e2 ≥ 1.5d0, p ≥ 3d0. Use manufacturer system data.

## 10c. Web patch loading (beam over column, seats) – EN 1993-1-5 §6
Fcr = 0.9 kF E tw³/hw (kF = 6 interior); ly = ss + 2tf(1 + √(m1 + m2)); χF = 0.5/λF ≤ 1;
FRd = χF ly tw fyw/γM1 (`web_bearing_interior`).

## 11. Out of scope (always state when relevant)
Concrete anchorage, fatigue (EN 1993-1-9), seismic capacity design (ת"י 413 / EN 1998 – overstrength
of connections!), fire, brittle fracture/lamellar tearing selection (EN 1993-1-10), stiffness
classification unless computed, second-order frame effects. Seismic: in moment frames/braced frames
for ductility class DCM/DCH the connection must be designed for 1.1 γov × member capacity, not the
analysis force – ask whether the structure is seismic-designed.
