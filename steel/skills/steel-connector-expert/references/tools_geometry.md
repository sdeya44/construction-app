# Geometry / parametric helper tools

Python 3 standard library, run from `scripts/`. Scoped helpers, not a CAD kernel.

## Parametrics
JSON for scripts/parametrics.py:
{
 "parameters":{
   "w":{"role":"input","value":100,"unit":"mm","source":"synthetic","min":1},
   "edge":{"role":"fixed","value":25,"unit":"mm","source":"synthetic"},
   "pitch":{"role":"derived","expr":"w-2*edge","unit":"mm","source":"synthetic","min":1}
 },
 "changes":{"w":120},
 "constraints":[{"id":"clear","left":"pitch","op":">=","right":"20","tol":0.000001}]
}
Roles input (editable), fixed, derived (expression). Unit/source mandatory; units are metadata, not algebraically enforced. Expressions only scalars and whitelist math; rad/deg conversions explicit. Results RESOLVED_SCALAR_ONLY, FAIL or BLOCKED, not full constraint/geometry solving. Coupled equations require solving closure separately. Discrete optimization/lookup and symbolic dimensions not automatic.

## Explicit plate primitives
Run python scripts/examples_geometry.py for synthetic lap with 2 plates and 2 bolts, rotated and resized. Programmatically import model from scripts/examples_geometry.py, then save as JSON. Model:
- units='mm', revision stable string; plates list: id, origin, x and y orthogonal vectors, 2-D strictly convex CCW polygon, t>0; local +z=x cross y, prism from z=0 to t. World coordinates emitted for both faces.
- bolts: unique id, start, direction, length of trace segment (NOT catalogue length), diameter, plies ordered, holes mapping plate ID -> {type:'round',diameter,edge_min} where edge_min is supplied project/manufacturing centreline requirement, not a verified code value. Trace full normal intersections with all plates, report entries/exits and grip span; existing/nonselected ply collisions and overlaps flagged. Check positive ligaments only, code-required spacing not derived.
- welds: id, a/b owners, start/end 3D. Verify straight shared segment on surfaces, at least one owner edge; reject hole intersection or overlapping solids. Candidate seam only, not weld-solid geometry, preparation or accessibility.
Unsupported: holes/Boolean cuts in collision volumes, nonconvex or curved solids, true rolled profiles, inclined bores/slots, actual hardware volumes, wrench and erection sweep, dimensional tolerances, general CAD, load transfer. Results SCOPED_GEOMETRY_ONLY, FAIL or BLOCKED. Use CAD evidence for remaining checks. Do not pass a tapered or curved profile to plate assembly by approximating it as a solid block without explicit limitations.

## Member fit
scripts/member_fit.py accepts explicit axis, section orientation and cut plane:
{"units":"mm","revision":"synthetic","origin":[0,0,0],"axis":[0.8660254037844386,0,0.5],"section_y":[0,1,0],"plane_point":[100,0,0],"plane_normal":[1,0,0],"retain":"positive_station","station_limits":[0,1000],"section_kind":"sharp_rhs","width":80,"height":80,"wall":4,"source":"synthetic"}
Or section_kind='declared_vertices', contours list of {id,vertices:[[y,z],...]}. Uses line-plane interpolation to output cut contour vertices/stations at each longitudinal generator, plane residual and retained generator length. For sharp idealized RHS only or explicitly supplied straight-contour sampling, not rolled corner curves. Source must be given. Test actual section boundaries/cut volume, finite host, contact, slot & weld separately. Near-parallel and out-of-length cuts blocked/failed; no strength implications.

## Regression
python scripts/test_geometry_tools.py (27 tests: parametric closure, locks, cycles, plate collisions, bolt traces, weld seams, member fit, randomized transformed revisions).

## Expert reasoning helpers (v3)
Run `python scripts/reasoning.py input.json` or import the functions; units are explicit in bounds and the caller's consistent vector coordinates. These solve only the stated relations.
- Scalar bounds: `{"op":"bounds","unit":"mm","bounds":[{"id":"edge","side":"lower","value":70,"unit":"mm"},{"id":"host","side":"upper","value":95,"unit":"mm"}]}`. Optional fixed scalar `"fixed":80` and `"tol":1e-8`. Returns interval and active IDs, no arbitrary selected value.
- Transition equation: `{"op":"trig_roots","A":1,"B":0,"C":0.5,"lo_deg":0,"hi_deg":180}`. Roots 30 and 150 degrees; independently verify branch predicates, singularities and any other constraints.
- Projection: `{"op":"projection","O":[0,0,0],"O0":[0,0,0],"a":[1,0,0],"u":[0.8,0,0.6],"n":[-0.6,0,0.8],"X":100,"d":10,"delta":5}`. Unit vectors. Returns station and world point with residual. Near zero denominator blocks.
- Revision impact: `{"op":"impact","graph":{"slope":[],"cut":["slope"],"drawing":["cut"],"locked_host":[]},"changes":["slope"],"locked":["locked_host"]}`. Lists invalidated nodes in dependency order, does not regenerate solids; cycles or locked input changes block.

## Completeness
`python scripts/gates.py report.json` receives `{"scope":["GEOMETRY","DESIGN"],"revision":"r1","checks":[{"id":"G01_INPUTS","status":"PASS","revision":"r1","evidence":"relative path or reproducible calculation ID","result":"observed versus required","method":"independent method"}]}`. Geometry alone requires G01–G10; design also D01–D15. PASS requires detailed actual evidence, method, result fields; NOT_APPLICABLE needs rationale and evidence and is unavailable for mandatory checks. Missing/stale/failed rows prevent completion. Even EVIDENCE_FIELDS_COMPLETE_REVIEW_REQUIRED is only a form check and no approval. Read original_056/13_MANDATORY_VALIDATION_GATE_056.md to know what evidence each category requires.
