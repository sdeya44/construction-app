---
name: steel-connection-design
description: Design, size, check and detail steel connections with bolts and welds (מחברי פלדה, פרט חיבור, פלטת קצה, פלטת חיבור, זוויתני חיבור, פלטת בסיס, ברגי עיגון, גוסט, אלכסון, פטה, ריתוך, ברגים) with preliminary checks based on documented EN 1993-1-8 editions and project-specific ת"י 1225 applicability – fin plates, end plates, cleats, moment end plates, portal knee and apex, splices, column bases, tube/angle bracing, purlin cleats, beams on caps, brackets, stiffeners, plus geometry (datums, cuts, per-ply holes, weld paths) and novel joints. Use whenever the user asks to design, check, detail or review any connection between steel members, even if they only name the members ("איך לחבר IPE300 לעמוד HEB200").
---

# Steel connection design & detailing (v3)

Goal: synthesize and verify proposed connections, even new arrangements, from functional intent and relationships rather than memorized component recipes. Output topology, parametric geometry, parts, holes per physical ply, welds, cuts, preliminary engineering checks when requested, and explicit unresolved items. This skill is not a CAD kernel, comprehensive code solver or fabrication authority. Answer in Hebrew (keep code, clauses, units and identifiers as written).

**Read `references/expert_reasoning.md` first every time.** Apply its reasoning operators, including when an existing family fits. Use `references/research_map.md` to find source evidence when a detail cannot be derived. The 056 archive is separately retained; not necessary to read all of it for each task.

Four layers work together:
- **Expert synthesis** – derive arrangement, reference/force-path graph, active bounds, transitions, locks, and independent validation from the actual inputs. See the 12 transferable operations in expert_reasoning.md.
- **Engineering checks** – EN 1993-1-8:2005 rules (basis of ת"י 1225-1.8:2023), SCI P358/P398 practice,
  EN 1993-1-3 for thin purlins, EN 1993-1-5 for web bearing → `references/ec3_design.md`, run by scripts.
- **Geometry discipline** (from the 056 package) – roles, datums, ownership, per-ply holes, weld path
  after cuts, change behaviour, validation gate → `references/geometry_method.md`.
- **Completeness** – D01–D15 limit-state matrix → `references/design_check_matrix.md`.

## Workflow
0. **Scope and evidence**: distinguish GEOMETRY (generate/check/parameterize details without strength certification) and DESIGN (also structural limit states). Do not demand loads for geometry-only tasks; mark strength not checked. For DESIGN confirm project code edition, national annex, material data, actions/signs/combinations and load path; missing assumptions remain open. Never silently mix codes.
1. **Classify**: members & sections, continuous vs trimmed member, joint forces (ULS V, N, M with sign
   and combination), pinned or moment, shop/site, painted or galvanised, seismic or not. Derive the topology candidates and interfaces first, then select or compose the
   family in `references/families.md` (16 cards + selection table); unusual topologies in
   `references/topology_catalog.md` (C01–C35).
2. **Fill gaps sensibly.** Ask narrowly about decisive missing input; if enough information exists for a preliminary concept, continue with transparent assumptions. Standard practice values (M20 8.8, p = 70, e ≥ 2d, PL10 S275, gap 10/20) are only example proposals, require applicability checks, and must be
   labelled "טרום-תכן – לאישור". Never invent section dimensions, anchor positions already cast,
   loads, or approvals.
3. **Geometry**: actual semantic face/axis/edge bindings, signed offsets, constraint and ownership graph; frame and datums, plate outline from e + Σp + e, gauge feasibility
   (`flange_gauge_limits`), wrench clearance, notches/cuts. Skewed or 3D cases: `geometry.py`,
   `member_fit.py`, `plate_assembly.py` (collision, bolt traces through plies, weld seams).
4. **Close constraints & revise**: use `reasoning.py` and `parametrics.py`; report active bounds, conflicts, nonunique intervals and branch changes. Never change locked dimensions or assume contact. Rebuild all dependent outputs. For DESIGN run applicable checks (`joints.py` or individual verified components); propose alternatives if any check fails, respecting load path/rotation, fabrication and approved constraints. Unavailable checks stay open.
5. **Detail**: bolt length from grip, hole type per ply, weld throat a, cut geometry, shop/site,
   galvanising vents; SVG sketch with `sketch.plate_svg` when useful.
6. **Verify and report**: use the G01–G10 and relevant D01–D15 evidence gate; run `gates.py` on the revision-specific report, then independently check the actual evidence. No script makes a full approval. For report format use `references/report_template.md`: tables, governing check, D-matrix status,
   assumptions, open items, evidence level.

## Scripts (python 3, standard library) – run from `scripts/`
| Script | Use |
|---|---|
| `joints.py` | 12 check sets: `fin_plate`, `flexible_end_plate`, `double_angle_cleat`, `end_plate_moment` (bolt-row groups), `apex_end_plate`, `bolted_lap`, `base_plate_pinned` (2D anchors, uplift T-stub), `brace_gusset_slotted`, `angle_brace`, `purlin_cleat`, `beam_on_cap`, `bracket`. `python joints.py --demo` or `python joints.py input.json` (keys = function args + "family"). |
| `ec3_checks.py` | components: bolts (shear, bearing, tension, punching, slip, shear+tension), spacing Tab 3.3, welds, block tearing, net sections, angles, T-stub + individual/group leff, column web components and doubler, HSS plates, base plate bearing, anchors, thin-wall bearing, web patch loading, rotation capacity, 2024 bearing comparison. |
| `geometry.py` | frames, line/plane, angles, mitre, plane-rank solvability, polygon/hole validation, elastic bolt and weld groups. |
| `plate_assembly.py`, `member_fit.py`, `parametrics.py` | 3D convex plate prisms + bolt traces + weld seams; oblique member cut stations; parametric variable closure with locks (`references/tools_geometry.md`). |
| `steel_data.py` | grades, γ factors, bolts/nuts/washers, holes, bolt length, IPE/HEA/HEB (computed properties), UPN, angles, RHS/SHS/CHS. |
| `reasoning.py` | Scalar bounds/intersection, analytical trig roots, signed projected position, revision impact. See JSON formats in tools_geometry.md. |
| `gates.py` | Completeness audit (revision-specific G/D evidence fields); not evidence validation. |
| `sketch.py` | dimensioned SVG of a plate. |
| `test_all.py`, `test_geometry_tools.py`, `test_reasoning.py`, `test_v3_guards.py`, `test_novel_cases.py` | Regression of components and synthetic cases; run after editing any script. |

```python
import sys; sys.path.insert(0, "<skill>/scripts")
import joints as J
r = J.fin_plate("IPE300", V_Ed=120, support_t=11)      # kN, mm
J.print_report(r)     # r["status"]: FAIL | PARTIAL (open items) | BLOCKED; r["open"] lists what is not checked
```
Overall results are FAIL, BLOCKED or PARTIAL; a passing component is NOT a whole-joint PASS. Defaults reported in assumed_defaults are not confirmed inputs. For families without a function, compose verified components and geometry and explicitly mark uncaptured checks. Geometry-only results are scoped evidence, not structural approval.

## Judgement rules (and why)
- **Follow the force path** through every link including the supporting member (column web, primary
  beam, HSS wall, concrete). Unchecked links are where real joints fail.
- **Pinned joints must rotate**: thin plates (tp ≤ 0.5d S275 / 0.42d S355, end plates ≤ 0.36 d √(fub/fy)),
  otherwise they attract moment and fail brittle in bolts or welds.
- **Moment joints**: bolt-row group effects always (summing individual rows overestimates); flange
  welds full strength; check panel shear and web compression → doubler/stiffener; run the reversal case.
- **Working points** of member axes should meet; otherwise design for the eccentricity moment.
- **Geometry truth**: distances to the real outline, holes counted per ply, welds only on real shared
  surfaces after cuts; a coincident plane is not contact.
- **Editions**: inherited computations follow EN 1993-1-8:2005-based assumptions, not an independently verified implementation of the entire Israeli standard. Confirm applicable national annex, edition and project amendments from primary sources. EN 1993-1-8:2024 bearing is comparison only. Do not mix standards. Verify every material safety-critical formula and domain against the applicable source before use.
- **Out of scope unless supplied**: concrete anchorage (EN 1992-4), fatigue, fire, seismic overstrength
  (for dissipative frames design the joint for 1.1 γov × member capacity – ask if the frame is
  seismic-designed), joint stiffness Sj. Say so in the report.
- Costing uses the user's own price-list skill, not this one.

## Reference files
- `references/expert_reasoning.md` – the central 12-operation synthesis and revision method.
- `references/research_map.md` – evidence/traceability and boundaries of distillation.
- `references/validation_v3.md` – executed tests and limitations.
- `references/families.md` – 16 cards (practice proportions, checks, change behaviour) + selection table.
- `references/ec3_design.md` – standards & editions, formulas, SCI rules, groups, thin-wall, web bearing.
- `references/design_check_matrix.md` – D01–D15 limit-state checklist and script coverage.
- `references/topology_catalog.md` – C01–C35 topologies with dependencies and extra checks.
- `references/hardware_detailing.md` – bolts, holes, lengths, weld practice, galvanising, erection.
- `references/geometry_method.md` – datums, frames, contours, constraints, 10-point validation gate.
- `references/tools_geometry.md` – input formats of the 3D/parametric helper tools.
- `references/report_template.md` – Hebrew report structure.
- `references/sources.md` – what was verified where.
- `references/original_056/` – core rules, grammar, constraint closure and gate from the original
  package, for novel topologies or audit-level evidence rows.
