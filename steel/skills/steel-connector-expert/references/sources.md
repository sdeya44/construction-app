# Sources used and how far they were checked (December 2026)

Full standards are licensed and not bundled. "Checked" = the specific fact was read on the public
page/PDF listed; anything else in this skill is the author's EN 1993-1-8:2005 knowledge, regression-
tested against the reference values in `scripts/test_all.py`.

| Topic | Source | What was taken | Status |
|---|---|---|---|
| Israeli joints standard | SII standard page ת"י 1225 חלק 1.8 – https://www.sii.org.il/he/lobby/standardization/standard-page?id=4432 | published 29/06/2023, English body + Hebrew changes, grades S235–S460, replaces 1225 part 1 (1998), 3-year parallel validity | checked |
| Israeli general rules | ת"י 1225 חלק 1.1 – https://www.sii.org.il/lobby/standardization/standard-page/?id=4431 | series = 1.1 + 1.8, used with ת"י 412/413/414 | checked |
| EN 1993-1-8:2024 | IDEA StatiCa knowledge base; DIN EN 1993-1-8:2025-04; BCSA (D. Moore) presentation; BSI prA1 project 9025-12296 | 2nd generation: new bearing, HSS weld alternative, pinned joints, threaded holes, S700, publication date | checked (scope only) |
| 2nd-gen bearing formula | Može, Yang, Veljković, JCSR 187 (2021) 106985 (TU Delft repository) | αb = min(e1/d0; p1/d0 − ½; …; 3), km, no e2 term; new block tearing | partly (comparison only) |
| SCI P358 simple joints | https://www.steelconstruction.info/images/a/a9/SCI_P358.pdf | fin-plate Check 1 rules, short/long, 2.73z, weld 0.5tp/0.6tp, Check 10, end-plate weld 0.40/0.48 tw | checked |
| SCI AD 422 | https://newsteelconstruction.com/wp/ad-422-punching-shear-check-for-fin-plates-in-p358 | γM2 in punching check per NA | checked |
| Bolt resistance tables | ArcelorMittal "orange book" https://orangebook.arcelormittal.com | bearing reference value, dm values | checked |
| Rotation capacity | NCCI SN014 example (tp ≤ 13.18 mm for M20 8.8 S235) | confirms 0.36 d √(fub/fy) | checked via example |
| Geometry discipline | user's 056 knowledge package (Tekla COMP/MOD-derived) | datums, ownership, per-ply holes, gates | user source |
| Topology catalog, check matrix, geometry tools | user-supplied universal-steel-connection-expert (057) | C01–C35, D01–D15, parametrics/plate_assembly/member_fit | user source, tests run |

Still to obtain for real projects: purchased ת"י 1225-1.8 with national values; EN 1992-4 or anchor
ETA; purlin manufacturer tables; CIDECT guides for lattice HSS joints; project execution spec.

V3: The statements above are inherited from V2, not independently re-audited against the purchased national/European standards in the V3 distillation. Verify current applicable edition, annex and exact clauses for any actual design. See validation_v3.md.
