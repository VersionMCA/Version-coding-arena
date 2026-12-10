# Scoring rules (DRAFT — needs organizer approval)

Contract: `ScoringPolicy` in `apps/api/src/modules/scoring/scoring.contract.ts`. Must be pure, deterministic and unit-tested.

## Proposed policy
- Submission score = `round(maxScore × passedWeight / totalWeight)` over **all** tests (public + hidden), weights from `TestCase.weight`.
- A participant's score per challenge = **best** judged submission (alternative: latest — decide). The in-app copy currently says "Only your latest submission counts" in the C++ mock challenge text; align with the decision.
- Total = sum over challenges. Tie-break on leaderboard: earlier time of last score improvement wins; then name.
- Compile error / timeout on all tests = 0.
- No penalty for attempts or AI use (optional: small AI-usage tie-break) — decide.

## Leaderboard ranking
Competition ranking (1,2,2,4). Cache per few seconds. Optional freeze in final N minutes (admin).
