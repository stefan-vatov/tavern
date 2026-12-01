---
status: reference
scope:
  - focused projects
  - new project
related:
  - ../architecture/project-workflow.md
---

# Focused projects and New Project — human decision

The user asked for a New Project button, and for projects to be marked on a
frontmatter field so a reminder section of marked projects shows at the top of
the interface. The user chose `focused` with a true/false value as the field,
because "active means something else in my system". Existing project notes
migrate with `false` for all, and migration touches project notes only, not the
template file. The new-project template is a Templater template chosen in
Tavern settings, like the daily log template; the user's template asks for the
name and places the note itself. No further rationale was supplied. The current
contract lives on the project-workflow page.
