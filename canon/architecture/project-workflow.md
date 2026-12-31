---
status: reference
scope:
  - 'project notes'
  - 'focus queue'
validation:
  - test/project-note.test.ts
  - test/project-fences.test.ts
  - test/project-library.test.ts
  - test/view.test.ts
  - test/project-focus.test.ts
  - test/project-move.test.ts
  - test/detail-scroll.test.ts
  - test/task-nesting.test.ts
  - test/focus-order.test.ts
  - test/row-shortcuts.test.ts
related:
  - ../decisions/2026-12-01-focused-projects.md
  - ../decisions/2026-12-06-queue-names.md
  - ../standards.md
  - ./persistence.md
---

# Project workflow

Tavern's documented product in the repository README is a local-first
Obsidian project board with task search and a cross-project focus queue. Project
recognition and configured folder rules belong to the standards.

## Project notes and task trees

Project notes accept arbitrary second-level Markdown headings as sections;
the familiar workflow names are examples, not a fixed set of states. A note
without sections is valid, and parsing it does not invent sections.

Fenced code is literal content: its headings and checkbox examples do not become
the project title, sections, or actionable tasks. Parsing and unrelated task
operations retain the raw fenced lines.

Completing a task checks it and moves it to `Done`, creating that section if
needed. Moving or reordering a parent carries its nested task tree and preserves
relative nesting. Item and whole-tree deletion follow the
[shared task-editing contract](task-editing.md). Completing a parent moves the tree but does not automatically check every child.

Task operations preserve surrounding frontmatter and preamble. Blank task
creation is rejected, as are operations on missing tasks. Editor cleanup of
cleared rows follows the shared task-editing contract.
Dropping a task onto itself leaves it unchanged. Positioned moves between
different project notes are rejected.

## Focused projects and new projects

A project note's frontmatter `focused: true` marks it focused; `false` or an
absent field means not focused. Focused projects appear in an informational
strip above the detail pane, spanning Captain's Log when it is shown so both
pane titles stay level; selecting one opens it, and the strip is omitted when
none are focused. A control in the project toolbar toggles the
field in the note. A focused project's sidebar card and the strip's label show
a star marker; the marker changes neither the folder grouping nor the order of
the sidebar. Focus is separate from `Status`, `Category`, and the folder
grouping in the sidebar.

When a Tavern view first loads in a plugin session, project notes in the
configured folders that lack `focused` receive `focused: false` in their
frontmatter. Existing values are never changed, notes that are not Tavern
projects are untouched, and the template file is not edited.

**New project** requires an enabled Templater plugin and a template file chosen
in Tavern settings. Tavern asks Templater to create an `Untitled` note in the
first configured project folder, creating that folder if needed, without
opening it; the template supplies the name and final location. Missing
configuration, a missing template, unavailable Templater, or failed rendering
is a visible error, and no basic note is created. The resulting note is selected
when it is a project note in the configured folders.

## Sidebar sections and moving projects

The global queue, inbox and project cards in the sidebar are buttons in the
keyboard tab order: Enter or Space opens their page exactly as a click does, and
the card of the open page is marked as the current page.

The sidebar groups project notes into sections named after their containing
folder, without ordering prefixes; same-named folders in different groups share
one section. Empty folders beside a folder that holds projects, inside the
configured project folders, also appear as sections so they can receive a
project.

Dragging a project card onto another section moves its note into that
section's folder through Obsidian's file manager, preferring the section's
folder beside the note's current one. Dropping onto the note's own section does
nothing. A missing note, a note of the same name in the destination, or a failed
move is a visible error and leaves the note where it was. Focus-queue selections
and the open project follow a note moved this way.

## Focus queue and search

User-facing text names the queue "Focus queue" and the global page and its
sidebar card "Global queue"; the action that adds a task is "Add to focus
queue". The queue is never called a pin list, a global queue or a global work
queue, as the related queue-names decision records.

The focus queue selects tasks from project notes across the configured folders.
Removing a selection from the queue does not complete or delete its source task.
Editing or completing a queued task acts on its source project note.

The focus queue can be collapsed and expanded without changing its selected
tasks or their order. Its task count remains visible while collapsed.

Selecting a parent includes its nested task tree. The queue persists selected
task references and restores their nesting on reopen; reordering a selected
parent carries its tree as a block. References that no longer resolve are
ignored. Persistence limitations belong to the persistence page.

A queue toggle follows its own task's pressed state: an unqueued task adds its
whole tree, even when part of that tree is already queued, and a queued task
removes its whole tree. A tree that joins the queue forms one block: parts of it
that were queued before join that block, which takes the place of the earliest
of them (or goes last when none was queued), and a selected task inside another
selected tree is shown only in that tree's block. A task shown nested beneath a queued ancestor belongs to
that ancestor's tree and leaves the queue only with it, removed at the
top-level row; a nested focus-queue row therefore has no Remove button and no
queue item in its context menu. On project boards, Available tasks and search
results, such a task's queue toggle reports it as queued (including a child
added to the note after its ancestor was queued) but does nothing, and its
context menu has no queue item.

A task dropped on a focus-queue row lands before or after the top-level block
(a top-level row with its nested rows) that holds that row: the upper half of a
top-level row means before its block, anywhere else in the block means after
it, and the drop line is drawn at exactly that place. A dragged queue row moves
with its queued tree; any other task joins the queue there with its whole tree.
Dropping a block onto itself changes nothing.

Indentation in the focus queue and in search results describes only structure
that is visible in that list. A queued task is indented beneath a queued source
ancestor shown directly above it; otherwise it sits at the top level and its
subtitle names its source parent. Search results are always listed flat, with
the source parent named in the subtitle. Project boards and Available tasks keep
source indentation.

Global task search follows the [task-search contract](task-search.md) and returns task rows across projects, with controls for opening
the source project, completing tasks, and changing queue selection. A project
with no matching tasks does not become a task result merely because its title
matches.

## Task row interactions

Project, available-task, focus-queue, and search-result rows use a dedicated
drag handle as their drag source; a nested focus-queue row has none, since it
moves only with its top-level row. The handle appears on row hover or keyboard
focus and stays visible on touch-only displays. Dragging elsewhere on a row does
not move it. Clicking editable task text, or pressing Enter or Space while it has
keyboard focus, opens the inline editor; keyboard creation,
saving, cancellation, and blank-row cleanup follow the
[shared task-editing contract](task-editing.md). Markdown links in task text remain clickable. Clicking
elsewhere on a search result continues to open its source project.

Pressing Q (either case) while a project, available-task, focus-queue or
search-result row, or a control inside it, has keyboard focus does exactly what
that row's queue toggle or Remove button does: it adds the task's whole tree to
the focus queue or removes it, and the row's queue toggle reports the result
through its pressed state. Holding Q toggles once; its auto-repeat does nothing. Q does nothing when Shift, Ctrl, Alt or Meta is held,
while text is being typed into any input, textarea or editable text (including
the inline task editor), during input-method composition, or while a task
context menu is open, and in those cases the key is passed through untouched. Inbox rows, done (checked) project rows,
nested focus-queue rows, Captain's Log rows and drafts have no queue toggle or
Remove button, and a task queued through a queued ancestor has an inert one, so
Q does nothing on them; the context menus of inbox and done rows offer no queue
item either. Keyboard focus after the toggle
follows the keyboard-focus rules below. The row text and the queue control
announce the shortcut to assistive technology.

Alt+ArrowUp and Alt+ArrowDown move the task row that has keyboard focus, or that
contains the focused control, one place up or down. On project and inbox rows
they do exactly what the row's move up and move down buttons do: the task moves
past its neighbouring sibling (same parent and indentation, same section),
carrying its nested tree; at the first or last sibling nothing changes; a task
never moves into another section or out of its parent. In the focus queue only
top-level rows move, swapping places with the neighbouring top-level row and
carrying their queued tree as a block; nested rows, the first row moving up and
the last row moving down are unchanged. Moving queue rows changes only the
queue's order, never a note. The shortcut follows the same inert cases as Q
(text entry, composition, an open task menu, and any extra Shift, Ctrl or Meta), does nothing on
Available, search-result and Captain's Log rows, and keeps the moved row in
place on screen with keyboard focus on the same control. Because the shortcut
exists, drag handles and the move up and move down buttons stay out of the Tab
order; they remain usable with the pointer.

In task rows and visible project and daily-note text, Obsidian internal links
display their label without wiki-link brackets. They use the active Obsidian
theme's resolved or unresolved link styling and open through Obsidian using
the source note's path. Link aliases and subpaths remain usable. Editing keeps
the original Markdown unchanged unless the user edits it.

## Detail pane stability

Rebuilding the detail pane after an action or a background refresh keeps its
scroll position while the same page stays open. Opening a different page (the
global queue, the inbox, or another project) starts at the top. When a row's own
queue toggle or reorder control causes the rebuild, the pane scrolls so that
row stays where it was, as far as the scroll range allows, and a reorder
control keeps keyboard focus on the moved row. The empty focus queue is one
row tall, so queueing the first task does not move the list below it.

## Keyboard focus

Rebuilding the sidebar, the detail pane, the search results or Captain's Log
keeps keyboard focus on the control that had it, recognised by what it acts on
(the same control of the same task, card, section or button), and moves focus
without scrolling, except that in the detail pane and Captain's Log a
keyboard-focused control that would end up under a stuck header or past the
pane's edge is scrolled just far enough to show its row. When that task has left its list (completed, removed from
the queue, or moved to another section), keyboard focus goes to the same
control on the nearest following row of that list, otherwise the nearest
preceding row, otherwise the list's header or entry field. Focus placed by a
pointer returns only to the exact control and never falls back. Focus outside
the rebuilt pane is never moved. Closing a task menu leaves focus on the row it
was opened from.

## Motion feedback

Switching between the global queue, the inbox and a project with a pointer
uses a brief detail-panel transition; switching from the keyboard (Enter or
Space on a card, chip or button) shows the new page at once. Cards, controls, task rows, and drop targets use short state
transitions. Compact buttons (toolbar, queue, reorder, add-task and log
header buttons, chips) shrink slightly while pressed; rows and cards never
scale. A collapse chevron turns briefly when a pointer toggles its section and
takes its new direction at once when the keyboard does. After a drop, Move to
project…, To Captain's Log or queueing, the destination row or card shows a
brief accent tint that fades out (also under reduced motion, as it only changes
opacity); a new Captain's Log row that is off-screen is scrolled just into
view, and the board itself is not scrolled. A task write that fails marks that
task's row with a fading error tint and one short nudge (no nudge under reduced
motion), and its notice names the task, gives the reason and says what to do
next; a file-system error reads as its plain reason (a permission failure as
"The note is read-only"), never as the raw error with the note's path. Completing a task from a project, Available, focus queue or search row
strikes it through at once and holds it until the write finishes (at least a
quarter second); the row then collapses while the rows below close the gap, or
under reduced motion fades out. Other rows stay usable meanwhile, a failed
write leaves the row in place, and Captain's Log keeps completed rows struck
through where they are. A reordered row that scrolling cannot keep in place,
as at the top of the pane, glides with the row it swapped with for about 160 ms
(no glide under reduced motion). Search and text filtering update immediately. When reduced motion
is requested, movement is removed while opacity and color state cues remain.
