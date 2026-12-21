# Constraint closure and intelligent change behavior
The objective is to detail a new connection with live relationships, not to save a collection of coordinates which later fail.

## Types and solving semantics
- **Identity/ownership**: host and participant IDs, part features with unique owner. Topology and fabrication grouping are different graphs.
- **Reference**: point/axis/actual face/plane with local normal, exact direction and semantic role. A projected infinite plane supports math but does not imply contact on a bounded solid.
- **Equality**: explicit equation e.g. plate outer surface = selected flange plane offset; slot width = t+total allowance for verified COMP1549 mode.
- **Inequality**: positive contour, hole contained in actual material, approved edge distance/pitch range, minimum root edge availability, separation. Pure geometry conditions distinguish hole radius clearance from design minima.
- **Conditional**: e.g. two plates only when mode selected, section family restriction, angle range, optional stiffener. Unknown active predicate means no final branch selection.
- **Lookup**: exact catalog key/version with allowed fields and units. A row match on section height alone is not necessarily a uniquely compatible profile.
- **Approval**: bolt count, plate thickness, weld section, structural adequacy, installation constraints not inferred from geometry. User-supplied or engineer-approved data remains fixed unless explicitly revised.

## Solvability
For independent planes n_i·r=d_i, evaluate rank(A) and rank([A|d]) in the actual declared units/tolerance. If inconsistent -> BLOCKED; if rank<3 and position needs full determination -> UNDERDETERMINED, request missing driving relation; if rank=3 -> unique solution subject to other inequalities. A duplicate relation is redundant, not an additional independent constraint. Conceptual examples: x=10,y=20,z=30 unique; x=10,x=12 contradictory; x=10,y=20 unresolved z; x=10,2x=20,y=20 redundant and unresolved z. Three constraints alone do not ensure unique solution. 
Graph constraints may have coupled equations without a simple DAG: e.g. width and number of bolts jointly constrained by pitch and edge distances. Distinguish independent approved values and unknowns. Do not assume a solution merely by evaluating expressions in order; solve unique equations or report degrees of freedom. For topology-dependent reconfiguration, evaluate branch conditions before constructing branch-owned children. 
Use normalized physical tolerance supplied by geometry/measurement context for comparisons; never treat a modeling workaround tolerance (COMP/MOD) as approved manufacturing tolerance.

## Priority and state
1. Fixed legal/project/design/installed inputs and selected physical topology (approved) are non-negotiable.
2. Geometry-derived values, approved parameter relations and exact catalog constraints must simultaneously hold.
3. User-declared optional or adjustable variables can move only in allowed bounds with an explicit report.
4. Conceptual defaults fill only explicitly permitted optional inputs, never approved design values or missing actual section data.
5. If contradictory, do not drop constraints, move bolts, make a plate bigger, cut through another member or change weld without approval. Return a conflict certificate naming exact relation and options.
 
State per variable: fixed / driving / measured / derived / catalog / inactive / unknown / invalid. State per feature: active / suppressed / blocked / stale-owned-to-remove / unknown. State per connection: conceptual feasible within tested constraints / blocked / underdetermined / outside scope / verified geometry (requires real independent test) / approved for fabrication (external). None of the 055 tests qualifies for final two statuses.

## Remapping under changes
- Profile size changes: bind new actual faces by semantic role, recalculate dependent contours/gaps, trace all bolt intervals again, regenerate cut shape, recompute weld interface. If face disappears, fail eligibility.
- Profile family changes: RHS wall intervals differ from I-shaped flange/web intervals. Same exterior size does not guarantee same joining geometry. Reject unintended intersected plies or choose explicitly accepted different topology.
- Angle/rotation changes: local axes and reference planes update, evaluate angle singularities, root/contact bounds, actual member collision. If a plate must remain horizontal while rafter rotates, its face contact may fail; cannot silently rotate plate.
- Bolt count changes: rebuild groups and their hole features, recalculate plate bounds if allowed or block. Hole openings are specific to actual parts and material intervals; do not remove holes in original unowned input member.
- Thickness changes: update physical offset/stack, slot width if linked, cut bounds, grip length, candidate weld position. Do not infer different bolt stock lengths or weld size without catalog and approval.
- Optional feature mode changes: add/remove only connector-owned physical parts and dependent features; existing members and unrelated holes unchanged.

## Conflict register
See EVIDENCE/CONFLICT_DECISION_MATRIX.tsv for precise conditions and recommended next action. A detected BLOCK is success for a negative knowledge test; a passing arithmetic result alone is not proof of real solid feasibility.

## 056 operational closure
Apply mandatory gate 13 A4–A6 for active-bound records, exact ties, transitions, domain coverage, declared precision and fixed-parameter checks. Alignment constraints specify target feature, source line/face, evaluation plane, signed direction and tolerance: the reference alone does not determine intent. See additional conflict rows CF21–CF26 and primitives P31–P36. A finite sample of parameter values is not proof of the full interval; blocked/unknown and NOT TESTED statuses are required when appropriate.
