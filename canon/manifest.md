---
status: reference
---

# Tavern Canon

- [Standards](standards.md) — read for any repository change, especially project discovery, plugin lifecycle, platform support, privacy, settings, or stylesheet colours and fonts.
- [Follow the Obsidian theme decision](decisions/2026-12-06-follow-obsidian-theme.md) — read for the human choice that Tavern follows the active Obsidian theme, accent colour and font settings with no palette of its own.
- [Releases](architecture/releases.md) — read when changing release generation, validation, version metadata, or published assets.
- [Project workflow](architecture/project-workflow.md) — read when changing project sections, task completion, nested tasks, search, or the focus queue.
- [Queue names decision](decisions/2026-12-06-queue-names.md) — read for the human choice of the names "Focus queue" for the queue and "Global queue" for the global page and its card.
- [Queue shortcut decision](decisions/2026-12-06-queue-shortcut.md) — read for the human choice that Q on a focused task row toggles its focus-queue membership.
- [Focused projects decision](decisions/2026-12-01-focused-projects.md) — read for the human choices of the `focused` field name, migration default and scope, and Templater-based New Project.
- [Inbox](architecture/inbox.md) — read when changing the inbox note, its creation, its sidebar entry and page, or moving inbox tasks into projects.
- [Inbox decision](decisions/2026-12-06-inbox.md) — read for the human choices of a GTD inbox below the global queue, creation in the projects folder, exclusion from the global queue, and dispatch by menu or sidebar drop into Backlog.
- [Task search](architecture/task-search.md) — read for global search matching, prepared source revisions, worker transport/lifetime, pending results, and performance validation.
- [Task editing](architecture/task-editing.md) — read when changing task text editors, keyboard capture, context-menu deletion, empty-row cleanup, or draft continuity.
- [Plain Enter accepts edit decision](decisions/2026-12-06-plain-enter-accepts-edit.md) — read for the human choice that plain Enter accepts a task edit and releases focus while modifier shortcuts stay unchanged.
- [Task keyboard editing decision (history)](decisions/2026-10-24-task-keyboard-editing.md) — read for the historical human choices of task creation shortcuts, the superseded inert plain Enter, and promoting children when an empty parent is removed.
- [Persistent task capture decision](decisions/2026-10-25-persistent-task-capture.md) — read for the human distinction between permanent add-task prompts and removable empty inline drafts.
- [App window](architecture/app-window.md) — read when changing app launch, window reuse, restored views, internal navigation, or local desktop validation.
- [One Tavern app decision](decisions/2026-09-22-one-tavern-app.md) — read for the human decision to keep Tavern and its views in one app window.
- [Persistence](architecture/persistence.md) — read when changing note writes, saved queue state, task identity, or handling vault failures.
- [Daily log](architecture/daily-log.md) — read when changing split-view daily notes, daily task copies, linked task identity, or completion synchronization.
- [Task transfers](architecture/task-transfers.md) — read for To Backlog or To Captain’s Log menus, whole-tree transfer, existing-copy merging, or hidden Notes counterparts.
- [Send to Captain’s Log decision](decisions/2026-10-25-send-to-captains-log.md) — read for the human choices of linked copies, the displayed day, requiring an existing note, and revealing hidden copies in Plan.
- [Return to Backlog decision](decisions/2026-10-25-return-to-backlog.md) — read for the human requirement to return daily trees to the displayed project and merge missing descendants without moving existing project items.
- [Daily carry-forward source decision](decisions/2026-10-27-daily-carry-forward-source.md) — read for the human choice to carry work across gaps between daily notes.
- [Move unresolved to today decision](decisions/2026-11-21-move-unresolved-to-today.md) — read for the human choices of an at-will move from any day, creating a missing today, and showing the action only for days with incomplete tasks.
- [Daily carry-forward decision (history)](decisions/2026-10-25-daily-carry-forward.md) — read for the original previous-day choice and the requirement to retain whole mixed task trees.
- [Daily template decision](decisions/2026-10-25-daily-log-template.md) — read for the human choices of a Tavern template-file setting and stopping on Templater failure.
- [Linked task operations decision](decisions/2026-10-25-linked-task-operations.md) — read for the human requirement that all Tavern item operations and tree additions synchronize, creating missing destinations.
- [Linked daily tasks decision](decisions/2026-10-24-linked-daily-tasks.md) — read for the historical human choices of standard Obsidian block IDs and bidirectional checking and unchecking.

Architecture pages describe established behavior with executable evidence. They
do not supply missing policy or decision rationale.
