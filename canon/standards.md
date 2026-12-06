---
status: normative
scope:
  - tavern
validation:
  - .ai/harder-to-fool/check_sync.py
  - test/theme.test.ts
---

# Tavern standards

The human-supplied Development Rules in the repository-root `AGENTS.md` are
incorporated here by reference, without changing their requirements. That
section remains the owner of the rules for plugin identity, project recognition
and configured folders, lightweight startup, lifecycle cleanup, the Node/Electron
boundary, network calls and telemetry, and settings defaults and persistence.

No additional coding standard, dependency restriction, performance limit, or
platform guarantee is inferred from the current implementation. A new standard
needs an explicit human requirement.

The repository-root `AGENTS.md` also owns the adopted Harder to Fool protocol
and its repository-specific decision-record locations. Build and release CI
require its drift check to pass against the vendored Code and the inlined
agent block.

## Theme

By explicit human decision, Tavern renders with the active Obsidian theme.
Every colour in its stylesheet is derived only from Obsidian's theme variables:
used directly, mixed only with each other, `transparent` or `currentColor`
through `color-mix()`, or derived from one theme variable through relative
colour syntax (such as `oklch(from var(--text-accent) …)`) that keeps at least
one of that variable's channels. A light or dark theme and the user's accent
colour therefore apply to Tavern as they apply to Obsidian, including a change
made while Tavern is open. The stylesheet holds no colour literals: no hex
values, no colour functions such as `rgb()` or `hsl()` with literal channels or
an origin that is not a theme variable, and no named colours other than
`transparent` and `currentColor`.

Tavern's text uses the user's Obsidian interface font (`--font-interface`).
The stylesheet sets no font stack of its own; the Obsidian monospace font
(`--font-monospace`) is used only where the content is code or raw Markdown.
