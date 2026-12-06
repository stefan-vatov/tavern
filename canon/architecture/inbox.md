---
status: normative
scope:
  - inbox
validation:
  - test/inbox.test.ts
related:
  - ../decisions/2026-12-06-inbox.md
  - ./project-workflow.md
  - ./task-transfers.md
  - ./persistence.md
---

# Inbox

The inbox holds captured tasks before they are sorted into projects. It is a
task list, not a project.

## Note and creation

The inbox is the Markdown note `Inbox.md` at the root of the first configured
project folder. Its frontmatter `tavern: inbox` identifies it; it uses the
project-note structure, with tasks under second-level sections. A new inbox has
a `# Inbox` title and an empty `## Tasks` section.

When a Tavern view refreshes and nothing exists at that path, Tavern creates the
note, creating its folder if needed. An existing file at that path is never
modified. A creation failure is shown on the inbox page. A file at that path
without `tavern: inbox` is not the inbox; the inbox page says so. A note marked
`tavern: inbox` anywhere else is neither the inbox nor a project. With no
configured project folder there is no inbox.

## Separation from projects

The inbox never appears as a project: it is excluded from the project sidebar,
project counts, the global queue's available tasks, the focus queue, the Move to
project list, and the `focused` frontmatter migration. Inbox rows offer no global
queue controls and the queue menu items are absent from their context menu.

## Viewing and editing

**Inbox** sits below the global queue card in the sidebar. Its card shows the
number of open inbox tasks still to be sorted ("N to sort"), or "Empty" when the
inbox has no open tasks. Selecting it shows the inbox in the detail pane with Captain's Log beside
it, closing the narrow-window navigation overlay. Inbox tasks follow the shared
[task-editing](task-editing.md) contract and the project rules for completion,
reordering, nesting, and drag handles, within the inbox note. Their context menu
offers **To Captain's Log** under the [task-transfer](task-transfers.md) contract.

## Moving tasks to a project

An inbox task's context menu offers **Move to project…**, which lists every
project; it is disabled when there are no projects. Dropping an inbox task's
drag handle on a project card in the sidebar does the same for that project.
Other task drags are not accepted by project cards.

Either action moves the task's whole top-level tree, including checked
descendants and supporting content, into the destination's `Backlog`, creating
that section when needed, and removes it from the inbox. It follows the return
to Backlog rules of the task-transfer contract: existing linked identities
establish representations, linked Captain's Log copies stay linked to the moved
tasks, and failures are visible and must not silently lose the tree.
