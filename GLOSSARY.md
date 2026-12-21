# Trycycle v2 — Domain Glossary

Core domain vocabulary shared across planning, UI, sync, and fatigue math.

- **Muscle Group**: One of the 5 fixed cognitive/physical energy dimensions modeled by Trycycle in canonical spectrum order: `analytical`, `executive`, `social`, `creative`, and `physical` (clustering structured day-job drain on the left and expressive/embodied recovery on the right).
- **Stat Modifier Profile**: A 5-element per-hour rate vector (`-3` heavy drain to `+3` strong refresh, `0` neutral) attached to a Task, TemplateSlot, or TimeBlock describing how an activity affects each Muscle Group.
- **Project (`project` vs. `recurring`)**: A body of work (`active`, `paused`, `backlog`, or `done`). A `project` represents a finite goal with completable tasks; a `recurring` project holds repeatable habits or chores whose tasks remain open across days.
- **Stepping-Stone Task**: A concrete unit of work (`S`, `M`, or `L` T-shirt size) inside a Project, carrying a Stat Modifier Profile, optional `"where I left off"` breadcrumb, and prerequisite links forming an acyclic dependency graph (DAG).
- **Per-Occurrence Recurring Completion**: The pattern used by `recurring` projects where the underlying Task stays open (`done = false`) and each day's completion is recorded on the scheduled `TimeBlock` (`status = 'done'`) and evaluated against optional recurrence cadence.
- **Named Day Template**: A reusable 24-hour schedule skeleton (e.g., _Workday_, _Weekend_, _Day Off_) mapped to default weekdays (`0–6`) and selectable as a 1-click override for any specific calendar date.
- **Strictness (`fixed` vs. `flexible`)**: Scheduling protection on a TemplateSlot or TimeBlock. `fixed` marks immutable anchors (Sleep, Day Job, firm appointments); `flexible` marks soft slots that can be swapped or bumped during planning and replanning.
- **DailyLog**: The per-user, per-calendar-date (`YYYY-MM-DD`) record holding the resolved template (and whether it was overridden), morning check-in baseline stats, optional morning plan snapshot, and evening reconciliation state.
- **TimeBlock**: A scheduled or logged span on a specific date (`role`: `blocked`, `routine`, `project`, or `rest`), supporting midnight-crossing intervals (`endMinute < startMinute`), `planned | done | skipped` status, and an optional link to a Task/Project.
- **Context-Switching Tax**: Extra fatigue drain (and ranking penalty) applied when consecutive non-rest blocks from distinct projects—or from a `blocked` commitment into a project—drain the same Muscle Group within the same day.
- **Context-Saving Bonus**: A time-decaying recommendation boost awarded to a recently worked, unfinished (`done = false`) Stepping-Stone Task once its primary Muscle Group has recovered above threshold, encouraging completion of warm work over scattering across new projects.
