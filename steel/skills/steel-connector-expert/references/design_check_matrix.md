# Limit state and engineering evidence matrix

Build a separate evidence row for each applicable mode, component, direction and combination. Add project-specific checks; do not mark NOT_APPLICABLE without explicit rationale tied to physical topology and project requirements. This is a completeness checklist; the scripted checks are mapped in the last section. Formulas: ec3_design.md.

| Group ID | Check subtypes | Necessary inputs / evidence |
|---|---|---|
| D01 BASIS | jurisdiction, standard edition/annex, action set and load combinations, steel/filler/bolts/anchors, execution | project basis, authoritative standard clauses, approved product data, thickness/material trace, load coordinate frames |
| D02 EQUILIBRIUM | force and moment equilibrium, signed local transfer, eccentricity, all reversal cases | signed six-vector at each interface, lever arms, transfer model, load paths and stability constraints |
| D03 BOLT | shear per plane, tension, combined tension/shear, bearing per ply and direction, slip SLS/ULS as applicable, punching/pull-through, thread position, long joints, packing, prying and group distribution | bolt grade/product, As vs shank, hole size/type, actual ply thickness/fu, pitch and true directional edges, pretension and friction factors, load allocation |
| D04 PLATE | gross yielding, net rupture, block tearing paths, shear and bending, combined effects, local/lateral buckling, contact/bearing, effective widths, edge/stress concentration | post-cut polygon and hole/slot geometry, thickness/material, all potential failure paths, lateral restraints, real pressure/load distribution |
| D05 WELD | effective area and length, directional stress/interaction, base metal, weld type/process, group force distribution, eccentricity, fatigue if required | seam path after cuts, throat and effective length, material/filler, orientation, WPS, load distribution |
| D06 CONNECTED_MEMBER | net section, web/flange shear/tension/compression, local web bearing and crippling, buckling, reduced section after notch/slot/cut, outstanding leg/shear lag | actual section dimensions/material, removed region, contact, unbraced length, boundary conditions, stress distribution |
| D07 SUPPORT | local flange/web bending, punching/bearing, panel shear, web compression/tension and buckling, local HSS wall modes, supporting member force path | actual host cross section and loading, bearing zone/stiffener/continuity, panel and interaction, support conditions |
| D08 MOMENT | component resistance and stiffness, bolt-row individual AND group behavior, prying, compression/tension zones, compression and tension transfer, panel, haunch/haunch toe, ductility, reversal | verified component method domain, effective lengths, tension-row lever arms, force distribution and deformation; both members; consistent analysis classification |
| D09 BRACE | net section and shear lag, member eccentricity/buckling, gusset yielding/rupture/shear/block, free-edge and out-of-plane buckling, combined shear/tension, host transfer, reversal | real gusset geometry and restrained boundary, effective width/length verified method, work point, actual slotted walls and weld seams, compression demand |
| D10 HSS | chord face plastification, chord sidewall failure, punching, chord shear, local yielding, branch effective width, gap/overlap and multipoint interactions, chord stress | real profiles and t/radii, chord/branch material and forces, geometric ratios/angle/branch spacing inside exact method domain |
| D11 COLD_FORMED | thin-wall bearing and tear-out, pull-over/pullout, local/distortional buckling, lap/cleat/fastener system, uplift and secondary restraint | actual cold-formed shape, lip/bends, thickness and manufacturer tested tables, appropriate standard and product installation |
| D12 BASE_AND_ANCHOR | plate bending and bearing, column-to-plate transfer, grout, anchors steel tension/shear/interactions, concrete edge/group/breakout/pullout/pryout/splitting, shear key/friction, reinforcement/foundation | actual foundation geometry and concrete, approved anchor type/depth/spacing, cracked state, edge distances, grout/washer details, load path into foundation |
| D13 SERVICE_STIFFNESS | rotation capacity and stiffness, joint classification consistent with analysis, service displacement/slip, fatigue where relevant | SLS and stiffness targets, deformation model/test, connection flexibility effect on structural system |
| D14 SPECIAL | fatigue category, seismic capacity design/overstrength and cyclic ductility, fire, impact, progressive collapse/tying, thermal movement, corrosion, extreme/erection | project determination of applicable actions, detail-specific standard and qualified procedures; if not established mark unknown |
| D15 EXECUTION | constructability and tolerances, bolt assembly and access, weld prep/quality/WPS, galvanizing/drainage, inspection and assembly sequence | project execution specification, standard, product and actual model geometry, verified inspection/review |

Family-specific overlay:
- C01–C05 and C25: D09, D10 if applicable, D06/D07 especially; pin/clevis adds pin bending/shear/bearing, lug tearout and terminal/thread; tension-only cannot transfer compression.
- C06–C08, C15–C19 moment path: D08; all connected and support local checks, fatigue if cyclic, erection; no isolated row check as overall.
- C09–C14: simple joints still require D07 and rotation/ductility; cope has reduced member section and stability.
- C20–C21: D12 cannot be omitted; D08 if fixity, D14 if seismic/other; verify foundation independent of steel anchor.
- C22–C24: D11/actual manufacturer system plus D13, D14 as applicable.
- C26–C29: D10, one-sided product approvals for C29 and weld/host transfer.
- C30–C35: identify specific force paths and add extra checks; D14 for cyclic, fatigue, movement or extreme; if outside domain request qualified analysis.

## Which D-groups the scripts cover
| Script function | Covers (partly) | Always still open |
|---|---|---|
| fin_plate / flexible_end_plate / double_angle_cleat | D03, D04, D05, D06, D07 (if support_t), tying if N_tie | D13 rotation by detailing rules only, D14, D15 |
| end_plate_moment / apex_end_plate | D03, D04 (T-stubs), D05 (rule), D07 (column flange/web), D08 rows+groups | D13 stiffness Sj, reversal run, D14 |
| bolted_lap / bracket | D03, D04 | eccentric splice share, slip if required |
| base_plate_pinned | D03, D04, D05, D12 steel side | D12 concrete side (EN 1992-4), shear key |
| brace_gusset_slotted / angle_brace | D03, D04, D05, D09 (partly) | brace buckling, host local (D07/D10) |
| purlin_cleat | D03, D11 bearing (EN 1993-1-3) | manufacturer system |
| beam_on_cap | D06 web patch loading | uplift T-stub, restraint |
