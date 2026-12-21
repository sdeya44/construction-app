# Universal geometry-detailing grammar (055)
**Neutral research, not software and not a structural design standard.** A connection is an ordered, constrained composition of physical parts, reference objects and joining/cutting features. A named catalog template is one possible composition, not the definition of a connection. The object model here is a proposed engineering knowledge organization. Math and synthetic tests are independently identifiable from documented Tekla behavior.

## Part / feature / datum distinction
- **Member**: real profile solid, locally oriented section, end definitions, material/section provenance. Existing members are inputs; their owner is not the connector. The connector may own explicitly authorized features cut into members.
- **Physical part**: plate, angle, tube, stiffener, washer, nut, sleeve. Every part has independent ID, material, exact shape, thickness/section and assembly ownership. Real weld material can be represented when sufficient approved data exists; a candidate path is not a physical weld.
- **Reference object**: plane, line, point, centerline, actual face, edge, section boundary, projected plane. It has no mass and does not automatically define a physical contact.
- **Feature**: cut, fit, hole, chamfer, conditional weld, bolt group or assembly linkage; record exact target(s) and generated object ownership. Distinguish feature (one group or through operation) from openings per physical interval and part. A single RHS can contribute two wall plies to one bolt.
- **Constraint**: typed shape/topology relation, equation, inequality, exact lookup or validity test; has units, source, direction, active condition, permissible change and conflict policy.

## Composition order
1. Define intended physical load-transfer arrangement and joining concept without calculating strength. Explicitly choose attached/continuous members, approved connection family or new topology, who moves/cuts, shop versus site. No unsupported geometry secretly converted to another connection family.
2. Establish nondegenerate local coordinate frames and exact attachment faces. Resolve semantic references (web/flange/wall) against new section, not old surface IDs by index. A frame should move with intended member and selected side; distinguish orientation of bolt normal from member axis.
3. Choose a base topology of actual parts. Add optional reinforcement only with approved or documented condition; never invent strength-dependent stiffener quantity or size.
4. Define independent variables, derived formulae, fixed inputs and constraints BEFORE placing outline. Some parts derive bounds from holes, some holes from approved part boundaries; solve against both rather than silently changing fixed requirements. Store exact dependencies.
5. Place part contours using actual face/plane contacts. Model contoured flat plates as plane polygons+extrusion; if curved/bent or cut from profile, choose appropriate additional geometry operation. Set fit planes and trim retained side. 
6. Create boolean features against actual selected targets. Through-cuts, blind cuts, slots, notches and hole openings are independent. For an RHS slot, distinguish two physical walls and a single owned part; avoid drilling opposite wall by blind search.
7. Place bolting and weld features after geometry references are determined; because hole patterns may also drive plate outline, necessary coupled equations can be solved jointly. Hole centers, bolt axis, ordered plies, gap, hole type, thickness and hardware selection are separate. Any unexpected intersected material blocks change. Path for each weld tied to real contact/intersection edge; mark path-only when size/root gap/prep not verified.
8. Group actual fabrication assemblies, preserve shared IDs, intended mating pairs, shop/site and existing object ownership. Ensure candidate feature removal deletes only owned features. 
9. Verify all activated constraints: geometric inequalities, contact and gap, physically valid contours, target-specific material, hole alignment through all intended plies, access, duplicate/unowned operations; verify exact stock/section data where relevant. Record any untested check as UNKNOWN.
10. Issue a concept specification or blocked result, not a fabrication release, with supportable geometry and known gaps. On change, evaluate constraints again and output differential part/feature identities and acceptance status.

## Universal primitives
The accompanying TSV is an explicit composition vocabulary. Primitives are not proprietary commands. Each primitive requires specified inputs and yields a neutral feature, with an acceptance assertion and evidence. Combinations may create novel connections. If a new topology requires something not included (e.g. forming process/certified welded lap), add an evidence-backed operation rather than forcing a substitute.
 
## Source-derived versus proposed
Documented primitive behavior: MOD 363–424, 440–453, 731–750; constraint binding: MOD 898–981 plus 049–051 mechanism evidence; local component examples COMP 147–150, 497, 790, 891, 1054, 1549–1550, 2182, 2605. All previous source evidence preserved in package. New composition sequence, typed datum remapping, state statuses and closure policy are neutral synthesis. They are not reverse-engineered Tekla algorithms.
