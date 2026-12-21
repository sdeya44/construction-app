# V3 validation record (2026-12-20)

Purpose: distill expert methods from 056 into the existing steel-connection-design skill, not import a catalogue in lieu of reasoning. V2 (user-provided steel-connection-design(1).skill) is the baseline. The source checkpoint has not been modified.

## Executed locally (Python 3 standard library)
| Suite | Result | Evidence scope |
|---|---:|---|
| test_all.py | 25 numeric comparisons + logic assertions passed | inherited component regression, not independent re-verification of all formulae |
| test_geometry_tools.py | 27/27 passed | inherited scoped geometry; includes 40 randomized transforms within one test |
| test_reasoning.py | 14/14 passed | scalar bounds and conflicts, locks, projection, analytical roots, impact |
| test_v3_guards.py | 11/11 passed | fail/blocked cases, missing/invalid support, duplicate bolts, spacing, weld, anchor material core, counts |
| test_novel_cases.py | 4/4 passed | composed asymmetric cut/projection and revision; 3 plate plies with locked bolt axes; branch boundary; stale evidence |

81 counted comparisons/test cases plus uncounted assertions. These are authored regression checks, not independent blind tests of a language model. No improvement in Claude's performance is claimed from these results alone. Tests check scoped algorithms and selected regressions, not every allowable connection, numeric input, load, standard or CAD operation.

## Changes and boundaries
- 12 synthesis methods and a traceability map from knowledge checkpoint 056; selection and generation by actual geometry, design intent, constraints, topology and revision dependencies.
- New general-purpose scalar, projection, equation/transition and invalidation helpers; integrated report evidence checks.
- Explicit geometry-only versus structural scope; reject invalid parameters and duplicates where tested; no global PASS out of partial routines.
- Existing 35 topology catalogue entries and 12 preliminary calculation sets retained. No assertion that all of these have a complete solver.
- Actual rolled sections, nonconvex or curved geometries, general Boolean machining, real access/hardware envelopes, assembly sequences, qualified welds, load/stiffness, special cases and complete project-specific code compliance require external data, verified modeling and/or specialist analysis. Some exact product dimensions and proprietary implementation behavior cannot be inferred from general principles.
- Source formulas and standard statements in V2 are retained as inherited knowledge; check licensed/current applicable primary sources and relevant national annex before relying upon them. The full original archives remain separate.
- A future **independent blind** test should present original functional requirements only: e.g. a nonstandard brace/column interface with profile/angle changes and locked existing holes, a mixed-slope roof junction, an asymmetric multi-member gusset, and a retrofit with insufficient envelope. Compare V2 and V3 with the same inputs, score actual feasible geometry, closure, change behavior, load-path completeness and truthful reporting separately; never use the included solved tests as the blind tasks.
