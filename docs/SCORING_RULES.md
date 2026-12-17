# Scoring rules

Organizer delegated the choice on 2026-12-13.

- Submission score = round(maxScore × passedWeight / totalWeight), including public and hidden tests. Test weights must be positive integers. Half points round upward.
- A participant keeps the **best judged score per challenge**. Later weaker or failed submissions do not lower it.
- Total score is the sum of published challenges in the current event. A challenge is solved when its full positive maximum score is reached.
- No attempt or AI usage penalty. Attempts count accepted submission snapshots, including failed judging jobs; retries with the same request ID count once.
- Compile errors receive zero. Individual timeouts and runtime errors receive no test credit. Infrastructure interruptions are marked failed and may be resubmitted.
- Ties: earlier time of the last score improvement, then participant display name. The score improvement time is the server acceptance time of the submission that earned it, so queue delays do not penalize participants. Exact ties share competition ranks (1, 2, 2, 4).
- The server accepts submissions only during the configured competition window, while the event is neither paused nor ended. Work accepted before the deadline may finish judging afterward.
- Hidden inputs, expected outputs, names, IDs and program output remain private. Participants see anonymized test statuses and durations.
