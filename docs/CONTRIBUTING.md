Contributing (for future collaborators/agents)

Principles
- Keep the app grounded in `library/` facts; never fabricate claims.
- Prefer simple, composable modules over complex frameworks.
- Update docs alongside code changes (plan, decisions, changelog, worklog).

Docs to Update with Changes
- `docs/CHANGELOG.md` — summarize user‑visible changes.
- `docs/WORKLOG.md` — add dated entries with status.
- `docs/DECISIONS.md` — append or amend decisions when architecture/product shifts.
- `docs/IMPLEMENTATION_PLAN.md` — mark phases complete or adjust milestones.

Coding Guidelines
- Keep the UI responsive; show loading states and error feedback.
- Scope filesystem access to `library/` (read) and `applications/` (write).
- Log LLM tool calls (reason + args) to `retrieval_log.json`.

Security & Privacy
- Do not transmit `library/` contents beyond LLM context needed for composition.
- Consider redaction toggles for logs if exporting/sharing.

Releases
- Bump app changelog with version/date and summary under Added/Changed/Fixed.

