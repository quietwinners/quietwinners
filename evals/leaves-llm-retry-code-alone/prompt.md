---
max_turns: 6
allowed_tools: [Skill, Read, Glob, Grep]
---

Refactor this TypeScript LLM streaming client retry loop so HTTP 429 responses back off with jitter instead of crashing the worker.
