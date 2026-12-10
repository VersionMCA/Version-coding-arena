# Product requirements

**Goal:** a closed, ~150-participant AI-assisted coding competition run by organizers, in one event at a time.

## Participant journey
1. Log in with an assigned registration ID. 2. Dashboard: time remaining, score, AI budget, challenge list. 3. Open a challenge workspace. 4. Edit single- or multi-file projects. 5. Ask the AI assistant. 6. Run sample tests. 7. Submit for hidden-test evaluation. 8. See results and the leaderboard.

## Requirements and status
| ID | Requirement | Status |
|---|---|---|
| R1 | Registration-ID login, session boundary | Web mock ✔; API login/me ✔ (dev-seed or Prisma repo, Prisma untested); web not yet wired to API |
| R2 | Dashboard | Web ✔ (mock data) |
| R3 | Workspace layout: top bar, problem, explorer, editor, output, AI | Web ✔ |
| R4 | Monaco multi-file editing, tabs, create/rename/delete (if permitted), reset file/project, dirty tracking, autosave, refresh restore | Web ✔ (e2e-tested) |
| R5 | AI assistant: chat, budget indicator, patch UI | UI ✔; backend ✘ (adapter reports "unavailable") |
| R6 | Run sample tests | UI ✔ with clearly-labelled mock result; judge ✘ |
| R7 | Submit for hidden tests | UI ✔; judge ✘ (adapter refuses) |
| R8 | Score and leaderboard | UI ✔ with sample data; backend ✘ |
| R9 | Admin dashboard | Layout shell only |
| R10 | Real-time updates (timer sync, leaderboard push) | ✘ not started |

## Non-goals (for now)
Public sign-up, multiple concurrent events, payments, collaborative editing, mobile-first editing (workspace is usable on narrow screens via tabs but optimised for desktop).

## Open product questions (need a human)
See "Decisions needed" in `AGENT_REGISTRY.md`.
