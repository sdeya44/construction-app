# Connection family cards

Each card: use → topology → preliminary proportions (common practice, label them "טרום-תכן") →
checks (script) → detailing → what changes when profile/angle change.
"Proportions" are starting points to iterate with the scripts, never final design values.

## Contents
F01 slotted tube brace→gusset · F02 portal knee (end plate + haunch) · F03 apex/ridge ·
F04 beam splice (cover plates / end plates) · F05 fin plate · F06 column base · F07 purlin/girt cleat ·
F08 flexible end plate · F09 double-angle web cleats · F10 beam-to-beam (notched) · F11 beam on
column cap · F12 column splice · F13 angle/flat bracing to gusset · F14 truss joints ·
F15 bracket/corbel · F16 stiffeners & web doublers · Choosing a family
More topologies (pins, seats, stairs, movement joints, HSS lattice, blind bolts…): topology_catalog.md (C01–C35).

---
## F01 Hollow-section brace → gusset (slotted or tongue plate)
- Use: X/K bracing, wind bracing in sheds, roof bracing. Gusset welded to column/rafter, or bolted to a
  cleat welded to host.
- Topology: brace end slotted (slot = tg + 2), gusset inserted, 4 fillet lines; or cap plate + tongue
  plate welded in brace end and bolted to gusset (galvanising friendly).
- Proportions: tg 10–15; Lw ≥ 1.0–1.3 D; a = 3.5–5 (≤ 0.7t tube… practical ≤ tube t for wall burn-through);
  gusset bolts M16–M20, 2–3 bolts; gusset edge chamfer 30–45° to clear flange.
- Checks: `joints.brace_gusset_slotted` (welds, net section + shear lag, Whitmore tension/buckling,
  bolts, block). Host: plate-to-face (EC3 7.13 longitudinal plate for RHS host).
- Detailing: drill Ø(slot width) at slot end; seal plate / end cap for exterior & galvanising vent
  holes Ø10–12 if closed; working points of brace, column and beam axes meet (else add eccentric moment).
- Changes: angle → gusset outline/clearance to flange (keep ≥ 20 mm), Whitmore and free length;
  tube size → slot walls, x̄, weld length.

## F02 Portal knee – column to rafter, bolted end plate + haunch
- Topology: rafter + haunch (cut from same/larger IPE, or 3-plate built-up) welded to end plate;
  end plate bolted to column flange; column compression stiffener opposite haunch flange; column cap
  plate; optional diagonal (Morris) stiffener when web shear governs.
- Proportions: haunch depth ≈ rafter depth (total ≈ 2h), length ≈ span/10 (≥ 1.5h);
  end plate tp ≈ 20–25 (M24) / 15–20 (M20), extended 1 row above flange in heavier knees;
  gauge 90–100 (M20) / 100–140 (M24); row pitch 70–90.
- Checks: `joints.end_plate_moment` (rows + bolt-row GROUPS per Tab 6.4/6.6, column flange/web,
  panel shear, web compression, shear with tension interaction). Then: doubler (`column_web_doubler`),
  compression stiffener, haunch toe, reversal case (rows from the other flange).
- Detailing: compression stiffener aligned with haunch bottom flange line (its own slope!), cap plate
  horizontal or parallel to rafter – state which. Weld access holes. Kerf for haunch cut from profile.
- Changes: slope → end plate plane, haunch contact line, stiffener heights (each line its own slope);
  column size → gauge feasibility (`flange_gauge_limits`), web shear.

## F03 Apex / ridge haunch
- Topology: two rafters with haunches, end plates bolted together (plate–plate). Symmetric, same
  profile. Plane vertical (bisector).
- Proportions: haunch depth 0.5–1.0 h, end plates like F02; bolts in tension at bottom (sagging) –
  check reversal (wind uplift) with top rows.
- Checks: `joints.apex_end_plate` (end plates with groups, flange compression, shear). For a
  haunched apex pass the haunched depth as a section dict. Run the uplift (reversal) case too.
- Changes: roof angle changes plate cut angle and bolt row levels.

## F04 Beam splice
- Cover-plate (bolted) splice: flange plates outer (+ inner pairs) + web plates both sides. Flanges
  take M/(h−tf) ± N/2; web takes V + its share of M + eccentricity moment.
- End-plate splice: like F03 with two end plates (moment).
- Checks: `joints.bolted_lap` per flange (N = M/(h−tf)) and per web (with `bracket` for eccentric V);
  net sections, βLf for long joints, packing if thickness mismatch (βp).
- Detailing: gap 6–10 mm between member ends; packs for depth mismatch; site bolts preloaded if
  slip-critical or deflection-sensitive.

## F05 Fin plate (shear tab)
- Use: simple beam-to-column/beam shear joints. Plate welded shop to support, bolted site to beam web.
- Proportions (SCI P358): PL10 S275 (M20) / PL12 (M24), hp ≥ 0.6 hb, single line M20 8.8 p = 70,
  all end/edge distances ≥ 2d (e1 = 40, e2 = 50 plate / 50 web), gap 10 (hb ≤ 610) / 20 mm;
  welds both sides a ≥ 0.5tp (S275) / 0.6tp (S355).
- Checks: `joints.fin_plate` (detailing rules, eccentric bolt group, bearing interaction, plate shear/
  block/bending, long-plate LTB flag, beam web, weld rule, support local shear + punching with
  support_t, tying with N_tie).
- Detailing: top of plate 40–60 below top of beam flange; for notched secondaries check notch.
- Changes: deeper beam → more rows; long plate (z > tp/0.15) → LTB check / stiffener.

## F06 Column base
- Pinned: plate + 4 anchors (2 for light), no stiffeners; fixed: thicker plate, anchors outside
  flanges, stiffeners as needed.
- Proportions: plate = column + 50–100 each side; tp 15–25 pinned, 25–50 fixed; anchors M20–M24 5.6/8.8,
  holes d+6 + plate washer welded on site; grout 25–50 mm non-shrink; levelling nuts or shims.
- Checks: `joints.base_plate_pinned` (anchors as 2D list, bearing area method, friction + anchors,
  uplift: anchor tension ×0.85 cut threads, shear+tension, base-plate T-stub with Lb* prying check,
  welds). Fixed base by T-stubs (6.2.8.3) by hand. Concrete anchorage EN 1992-4 = OUT OF SCOPE.
- Changes: column size → effective area and weld; anchor positions fixed after casting → never
  "move" them in a revision without approval.

## F07 Purlin / girt cleat (cold-formed C/Z or IPE purlins)
- Topology: angle cleat or bent plate welded/bolted to rafter top flange; purlin bolted 2 × M12/M16
  through web; laps over supports per manufacturer; sag rods/anti-sag bars.
- Proportions: cleat height ≈ purlin depth − 20…40, thickness 6–10, bolts M12/M16 4.6/8.8; holes per
  manufacturer punching (often 14/18 mm). For hot-rolled IPE purlins: cleat L80–L100 or PL8 fin.
- Checks: `joints.purlin_cleat` (EN 1993-1-3 thin-wall bearing + ductility rule, bolt shear, cleat
  weak-axis bending from down-slope force, cleat welds by line method).
- Use the manufacturer's system tables (lap length, hole pattern) – card intentionally partial.

## F08 Flexible (partial-depth) end plate
- Plate welded to beam web only, bolted to support. Good for beam-column and beam-beam.
- Proportions: PL10 (M20) / PL12 (M24), hp ≥ 0.6 hb, width 150–200, gauge 90–140, p 70, e1 40.
- Checks: `joints.flexible_end_plate`. Support: column flange/web bearing, primary web.
- Changes: wider gauge reduces rotation capacity requirement issues; thicker plate → ductility fails.

## F09 Double-angle web cleats
- Two angles L90×90×8–10 (M20) bolted (or one leg welded) to beam web and support.
- Checks: `joints.double_angle_cleat` (beam-side double shear with eccentricity, bearing web/angles,
  support-side bolts, angle shear gross/net/block, beam web, support bearing with support_t).
- Detailing: cleat length ≥ 0.6 hb; angle back-to-back gap = tw.

## F10 Beam-to-beam with notched secondary
- Secondary top flange notched to clear primary flange: notch depth = primary tf + r + 5…10,
  length = (primary b − tw)/2 + 10…15; radius ≥ 10 at re-entrant corner.
- Checks: notched section shear & bending (Wel of tee), local web buckling of notch (SCI P358),
  connection by F05/F08/F09 on primary web; double notch when both flanges clash.
- Changes: depth of primary changes notch; top-of-steel levels must match – state.

## F11 Beam on column cap (continuous or simply supported over column)
- Cap plate welded to column top, beam bolted down (4 × M16–M20); beam web stiffeners above column
  flanges if bearing/web crippling demands.
- Checks: `joints.beam_on_cap` (EN 1993-1-5 §6 patch loading, uplift bolts); cap T-stub and
  restraint remain open items.

## F12 Column splice
- Bearing type (ends machined/sawn, end plates or division plate) with nominal cover plates, or
  full-strength cover-plate splice for tension/moment.
- Checks: if net tension or moment → cover plates by `bolted_lap`; bearing splices: plates sized for
  25% axial (practice) and tying; gap/packs for section change (division plate tp ≥ 25 typical).

## F13 Angle or flat bracing bolted to gusset
- Single angle one leg bolted: `joints.angle_brace` (bolts, net section β2/β3, gross, block tearing,
  gusset Whitmore); compression → Annex BB effective slenderness (open item). Flats: tension only.
- Proportions: M16–M20, 2–3 bolts in line at p = 2.5–3 d0, e1 ≥ 1.5 d0, gusset tg ≥ angle t.
- Turnbuckles/rod bracing: rod thread As, clevis per manufacturer.

## F14 Truss joints
- Angle trusses: members bolted/welded to gusset; working lines intersect at one point; weld balance
  for angles (heel/toe weld lengths in ratio of distances).
- RHS/CHS lattice (welded directly): EN 1993-1-8 §7 Tables 7.8–7.12 (gap K, N, T, X) – validity first.
- Detailing: gap g ≥ t1 + t2 for gap joints; overlap 25–100% for overlap joints.

## F15 Bracket / corbel
- Plate or Tee bracket bolted/welded to column flange; eccentric shear.
- Checks: bolts `joints.bracket` (in-plane) or bolt group in tension+shear (out-of-plane, use
  `geometry.bolt_group_tension_moment` + `combined_shear_tension`); weld group `weld_group_elastic`;
  bracket plate bending and buckling of free edge (b/t ≤ 14ε practice).

## F16 Stiffeners & web doublers
- Compression stiffener opposite beam flange when column web compression/crippling fails; full or
  partial depth, pairs, thickness ≥ beam flange tf (practice), chamfer 15–20 mm for root radius.
- Tension stiffener when column flange T-stub governs.
- Web doubler (supplementary web plate) when Vwp fails: ts ≥ tw, welds per EN 1993-1-8 6.2.6.1(6-13).
- Diagonal (Morris) stiffener for portal knees with high shear.

---
## Choosing a family
| Situation | First choice | Alternative |
|---|---|---|
| Simple beam reaction ≤ ~200 kN | F05 fin plate | F08 end plate, F09 cleats |
| Simple heavy reaction | F08 end plate (full depth) | double fin |
| Moment beam-column | F02 extended end plate | welded flanges + web cleat (shop) |
| Portal knee / apex | F02 / F03 | welded knee + site splice |
| Tube bracing | F01 slotted gusset | tongue plate + cap |
| Angle bracing | F13 | — |
| Column base pinned / fixed | F06 | embedded column (concrete design) |
| Member continuity | F04 / F12 | full-penetration butt weld (shop only) |
Ask (only if unknown and decisive): forces (V, N, M at the joint, ULS), profiles, steel grade,
bolt preference (8.8 standard), galvanised or painted, site welding allowed?, seismic design?
