# Stride achievement contracts

Journey creation accepts an achievement with `title`, `description`, `stone` and either the existing `condition` and `threshold` fields or a `criteria` object from the picker. For example, `{"title":"Halfway","stone":"tidemark","criteria":{"kind":"progress","measure":"percent","value":50}}` follows the journey target when it changes. Existing version-one thresholds remain absolute. Version two supports count and quantity journeys.

## Evidence and corrections

A qualifying log uses its effective activity timestamp. Backdating, edits and deletions replay that journey's history. Equal instants use event ID order. Offset-bearing timestamps order by instant, and naive times use their wall-clock coordinates on the same axis. Calendar rules group events by their recorded local date, with earliest-instant and then ID order inside each date. Weeks begin Monday, months begin on the first. Progress is capped at the requirement and includes the first crossing timestamp and contributing event ID when earned.

| Criteria | Meaning |
|---|---|
| `progress`, `single_log`, `log_count` | Cumulative amount, largest individual quantity, or number of entries. A remaining-value goal uses target minus remaining, floored at zero. Progress goals require a qualifying entry. Count percentages round up to the next whole chapter. |
| `personal_best`, `period_total` | The first quantity entry sets the record. Each strictly higher entry improves it once. Period totals sum within a single calendar day, week, or month. |
| `activity`, `weekly_rhythm` | Count distinct or consecutive occupied periods. Weekly rhythm requires the specified number of distinct active days in each of the consecutive weeks. It qualifies on the required active day of the last week. The saved progress also includes the Monday and active-day count for the week of the last evaluation. |
| `since_start`, `before_target` | Accumulate from the start date. Start is day one. Both the last day of the start window and the target date minus days early are inclusive. |
| `ahead_of_schedule` | Start date is 0% elapsed and target date is 100%. Compare the log's calendar day to the elapsed percentage strictly. Reaching the goal on the exact cutoff day is too late. |
| `on_pace` | Test full Monday–Sunday weeks within the planned dates. At Sunday's close, cumulative progress must meet the target times elapsed planned days divided by total planned days, counting both endpoints. Prior progress can cover an inactive week. Evidence is Monday midnight and the last contributing log. A journey finish ends the checkpoint period. |
| `finish_active_days`, `finish_streak` | Reaching the journey target earns these awards if the final window qualifies. The final window includes the completion day. A finish streak must reach that day. Only activity through the qualifying log counts. While open, progress shows the window at the last evaluation. |
| `anniversary` | Requires activity on the specified calendar anniversary. February 29 maps to February 28 in a non-leap anniversary year. |
| `comeback`, `comeback_streak`, `comeback_activity` | A return needs a prior active day and the required number of intervening empty days. Return is day one of the new streak or activity window. The first qualifying recovery supplies the evidence. |
| `chapter`, `chapter_sequence` | Creation takes one-based ordinals and stores the ordered milestone IDs. Names may repeat. Unrelated chapter completions may interleave. The selected chapters must complete in their original order. |

Editing a target recalculates typed percentage and remaining-value goals. Quantity and repeating count targets must cover the recorded total. A named count route takes its target from its chapter list. Appending a chapter extends that target and reopens a completed route. Recorded chapters keep their titles and positions until their logs are removed. Editing or clearing a target date recalculates schedule eligibility. Amount thresholds retain their units and values. Completion uses the first log to reach the goal or the chronologically last required named chapter. Replaying a journey can change that evidence or return it to Active if the target is no longer met.

New journeys are planned until explicitly started. Starting records the action timestamp and sets the journey's start date. Pausing opens a timestamped interval. Resuming closes it and recompiles with the updated calendar. Relative-date achievement rules, streaks and pace skip inactive days. A pause day with recorded activity still counts, and the resume day is available for activity. The anniversary criterion uses its exact calendar date. Archiving an Active journey opens a pause. Restoring an unfinished journey leaves it Paused, and restoring a completed journey leaves it Completed. Archive and restore keep the completion evidence and rewards.

Journey totals use decimal addition before converting to the API's numeric representation. The compiler saves the running total and last event as a checkpoint in the source transaction. Chronological appends advance that checkpoint. Backdates, edits, deletes and target or chapter changes replay the full history in event order.

## HTTP handoff

All routes below use the authenticated owner session under `/api/v1`.

- `GET /moments/balance` returns the signed balance.
- `GET /moments/history?limit=50&before_id=123` returns `items` newest posting ID first. Follow `next_before_id` until null. The cursor is exclusive and the limit is 1–200.
- `GET /stride/journeys/{id}/achievements` returns the current journey boost in basis points, the achievement reward at that boost, progress and effective target, and configured achievements in position order. Each achievement includes its criterion, progress and target, completion evidence and `moments_earned`. The value is zero without a live award. The Moments history endpoint carries the posting policy.
- `GET /stride/achievements` retains the existing badge response and fallback/global behavior. New catalog definitions use the existing nullable legacy condition and threshold fields.
- `GET /stride/achievements/collection` returns configured and built-in trophies with their reward details and recorded unlock dates when available.
- `POST /stride/journeys/review-achievements` validates a draft with the creation rules. `GET /stride/journeys/{id}/achievement-preview` evaluates proposed path steps with the saved criteria. Both are read-only.
- Stride activity pages, calendar years, and rewind previews have dedicated read endpoints. Rewind confirmation rechecks the previewed checkpoint IDs inside the write transaction.
- `POST /stride/journeys/{id}/achievements/refresh` evaluates the local calendar as of the action and returns 204. Progress mutations, completion/reopening, and target changes also evaluate applicable rules. Advancing the clock alone leaves the last projection in place until a trigger. GET requests only read it. Existing weekly rhythm definitions acquire their weekly activity snapshot on the next evaluation.
- Stride JSON exports from the API and CLI use format version 3 when they contain a typed catalog criterion. Exports with only legacy criteria keep format version 2 and their existing fields.

Every award uses the boost at its first qualifying log or lifecycle checkpoint. Achievement evidence, posting linkage, reversal and reinstatement share the source transaction. Losing eligibility clears the active link and reverses the original amount. A changed qualifying boost reverses the live award and reinstates the entitlement at the compiled amount.

## Implementation map

Production paths below are relative to `src/momentum/`.

| Responsibility | Files |
|---|---|
| Catalog types, validation and replay | `stride/domain/journey_compiler.py`, `stride/domain/catalog_criteria.py`, `stride/domain/catalog_evaluation.py`, `stride/domain/achievement_evaluation.py`, `stride/domain/models.py`, `stride/domain/rules.py` |
| Creation, lifecycle evidence, corrections, and reads | `stride/services/journey_service.py`, `stride/services/progress_service.py`, `stride/services/reward_service.py`, `stride/services/achievement_service.py`, `stride/services/export_service.py` |
| Storage and composition | `storage/migrations.py`, `stride/repositories/journey_repository.py`, `stride/repositories/achievement_repository.py`, `app/context.py` |
| Moments lookup, history and current boost | `moments/domain/stride_policy.py`, `moments/repositories/moments_repository.py`, `moments/services/moments_service.py` |
| HTTP contracts and authentication wiring | `api/router.py`, `api/dependencies.py`, `stride/api/router.py`, `stride/api/schemas.py`, `moments/api/__init__.py`, `moments/api/router.py`, `moments/api/schemas.py` |

Executable examples are in `tests/stride/domain/test_catalog_evaluation.py`. Validation, HTTP and reward reconciliation coverage are in `tests/stride/domain/test_catalog_criteria.py`, `tests/api/test_achievement_catalog.py` and `tests/integration/test_stride_rewards.py`, respectively.
