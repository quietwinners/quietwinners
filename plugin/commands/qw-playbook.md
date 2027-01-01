---
description: Find Quiet Winners playbooks tailored to your product and bottleneck, or hand off to saving and tidying playbooks when given a link or maintenance action.
argument-hint: <question or topic | save <url-or-text> | quick <note> | batch <file> | site <domain> | fork <id> | evolve <id> | tidy | audit>
disable-model-invocation: true
---

Follow `qw-founder-advisor` to find playbooks that fit the user's product and bottleneck, unless the arguments ask to save, edit, or tidy playbooks.

When the first word is `save`, `quick`, `batch`, `site`, `fork`, `evolve`, `tidy`, or `audit`, or when the arguments are a URL or pasted source to capture, follow `qw-save-playbook` instead:

- `quick`: Quick Capture.
- `batch`, or many items: `references/batch-intake.md`.
- `site`: `references/teardown-handoff.md`.
- `fork`, `evolve`, `audit`: `references/editing-playbooks.md`.
- `tidy`: `references/library-tidy.md`.
- `save`, a link, or pasted text: whichever of `qw-save-playbook`'s Input paths fits, usually Deep Distill.

When the arguments are empty, ask what problem or goal the user wants playbooks for (or whether they want to save a link or experiment).

Arguments: $ARGUMENTS
