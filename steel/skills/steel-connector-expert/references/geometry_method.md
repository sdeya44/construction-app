# Geometry & detailing method (condensed from the 056 knowledge package)

Full originals are in `original_056/` (02 core rules, 03 contract, 10 grammar, 11 constraints,
13 validation gate, 14 known pitfalls, OPERATIONAL_RULES.tsv, PRIMITIVE_GRAMMAR.tsv,
CONFLICT_DECISION_MATRIX.tsv, SELECTED_COMPONENT_EVIDENCE.tsv). Page refs there point to Tekla
COMP 2024 / MOD 2026 catalogues, which are not bundled: treat them as provenance, not as data.

## Contents
1. Vocabulary  2. Composition order  3. Frames & datums  4. Plates  5. Bolts & holes
6. Welds & cuts  7. Constraints & change behaviour  8. Validation gate  9. Known pitfalls

## 1. Vocabulary
- **Member** – real profile (section, local axes, end). Existing members are inputs; the connection
  may only own features explicitly authorised on them (cuts, holes).
- **Part** – plate, angle, stiffener, washer… each with ID, material, shape, thickness, assembly.
- **Reference** – plane, line, point, face, edge. No mass; a coincident infinite plane is *not* contact.
- **Feature** – cut, fit, hole, chamfer, weld, bolt group. Openings are counted per physical ply:
  one bolt through an RHS can drill two walls.
- **Constraint** – equality / inequality / conditional / lookup / approval, with units and source.

## 2. Composition order (dependency DAG)
member geometry → roles & frame → topology branch → contour & fits → cuts & clearances →
bolt stacks & openings → weld paths → assemblies → validation.
When a plate outline depends on its hole pattern (width = e + Σp + e) solve them together; do not
evaluate in order and hide a conflict.

## 3. Frames & datums (math)
- Frame: e1 = unit(member axis u); e2 = unit(n − (n·u)u) for a declared reference n; e3 = e1×e2.
  If n ∥ u, choose another declared reference – never a random world axis.
- Point: P = O + x e1 + y e2 + z e3. Signed distance to plane [Q,n]: n·(P−Q).
- Line/plane: s = n·(Q−P0)/(n·u); n·u = 0 → parallel or coincident (handle explicitly).
- Signed angle a→b about n: atan2(n·(a×b), a·b). Angles to horizontal ≠ angles to host axis.
- Mitre plane: normal = unit(a−b) (axes pointing away from joint); check near-parallel first.
- Sloped line through a thick host has different heights at each parallel plane:
  z(x2) = z(x1) + (x2−x1)·tanα. Each physical line (flange, haunch) has its own α.
- Projected stations: P = O + (s+δ)u + d n; X = a·P → s = (X − d(a·n))/(a·u) − δ. Re-project to
  check the residual. Constant offsets cancel in pitch differences, not in absolute stations.
- Every datum records: owner + feature, origin, signed direction, evaluation plane, thickness side,
  intent (e.g. "outer face of column flange", not just "column").
Scripts: `geometry.py` → joint_frame, line_plane, signed_angle, mitre_normal, projected_station.

## 4. Plates
- Flat plate = ordered 2D polygon (+ arcs) + thickness extruded to a declared side.
- Rect bolt-controlled width: B = e_left + Σp + e_right. With B fixed it becomes a feasibility check.
- Validate: positive area, no self-intersection, holes fully inside, centre-to-actual-edge distance
  (not to the bounding box on clipped corners), ligament between holes, acute corners/necks.
- Clearances (fabrication) ≠ modelling overshoot ≠ design edge distance.
Script: `geometry.validate_plate`, `sketch.plate_svg`; 3D plate prisms, collisions, bolt traces through
plies and weld-seam candidates: `plate_assembly.py`; oblique member cuts: `member_fit.py`;
parametric variable closure with locks: `parametrics.py` (see tools_geometry.md).

## 5. Bolts & holes
- Patterns: grid (pitch lists), explicit coordinates, circle (n, R, start angle φ0 is an input).
- Trace each bolt axis through the FINAL solids; list plies head→nut. Count holes per ply, not per
  member. Reject a bolt hitting an unselected part or with no wrench access.
- Grip = sum of plies + gaps; bolt length is then chosen from stock (steel_data.bolt_length) – never
  from grip alone without nut/washer/protrusion.
- Hole types: normal, oversize, short/long slot (EN 1090-2) – per ply.
- Existing/fixed holes (e.g. anchors in concrete) are constraints, not variables.

## 6. Welds & cuts
- Weld = two real surfaces (or one seam), path after all cuts, side, size prefix (a throat / z leg /
  s penetration), type, preparation, shop/site, intermittent pattern. Never weld across air or a gap
  not approved. Length = sum of real path segments.
- Fit (end trim changes member length) ≠ cut/notch (local removal) ≠ split (new part).
- Cut owner, retained side and cut volume always explicit. Notch radius at re-entrant corners.
- Shop vs site assemblies explicit; never invent a site weld to remove a clash.

## 7. Constraints & change behaviour
Priority: approved fixed inputs > project explicit geometry > exact catalogue lookup >
documented example default (concept only) > unknown.
Plane-system solvability: rank(A) < rank([A|d]) → BLOCKED; rank < 3 → UNDERDETERMINED; = 3 → UNIQUE
(`geometry.plane_rank`).
On change:
- profile size → re-bind faces by role (web/flange/wall), recompute contours, re-trace bolts, re-cut,
  recompute welds. Face vanished → family ineligible.
- profile family (I → RHS) → different plies/walls; usually a new topology – report, don't force.
- angle → frames, cut planes, contacts and singularities re-evaluated; a plate that must stay level
  cannot silently rotate.
- bolt count / thickness → rebuild hole features, grip, slot width if linked.
Never shrink approved edge distance, thickness or weld to make a conflict disappear – report it.

## 8. Validation gate (compact form of 056 §13)
Report each item as PASS / FAIL / UNKNOWN / NOT TESTED with the number behind it:
1. Input revision frozen; every number traceable to it.
2. Datums complete (owner, origin, direction, plane, thickness side).
3. Formula domain checked before use (angle range, symmetry, non-zero denominators).
4. Active bound named for every max/min with the slack of the others.
5. Behaviour across the approved range: transitions/singularities found, or sampling limits stated.
6. Precision: raw vs rounded kept; constraints re-checked on rounded values.
7. Ownership & contact: who is cut, which face, actual overlap (coincident plane ≠ contact).
8. Contours: area, angles, ligaments, holes inside.
9. Final plies per bolt, true hole-to-edge distance, grip, access; weld path after cuts.
10. Evidence level stated: concept arithmetic < analytic check < verified solids < independent review
    < approved for fabrication. Never claim a higher level than the evidence.
For a normal design answer give this as a short checklist table; produce the full 30-field evidence
rows (original_056/13 §C) only when the user asks for an audit-level record.

## 9. Known pitfalls (from the 056 audit)
- Stale labels after an input change (e.g. "bolt governs" from an old revision).
- Using a rounded angle to compute the station of an exact transition root.
- Using in-plane height instead of out-of-plane width for a slot-in-tube check.
- B ≤ bc is not enough for a footprint check when offsets/rotation exist.
- Axial station difference ≠ true perpendicular distance to an inclined edge.
- hc − 2tfc depends on both hc and tfc – don't claim "only changes with tf".
- Gauge thresholds are profile- and bolt-specific, never a constant.
