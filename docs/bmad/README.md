# BMAD-METHOD documents — AgroMind Climate Coach

This folder holds the project's [BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD)
(Breakthrough Method for Agile AI-Driven Development) planning artefacts.
BMAD splits AI-assisted development into specialised agent roles —
**Analyst**, **Product Manager**, **Architect**, **Scrum Master / Developer**
— each owning one document, so planning happens before code and every
story traces back to a requirement.

These documents describe the real, shipped AgroMind platform (live at
https://agromind-climate-coach.vercel.app, API at
https://agromind-api-ngj2.onrender.com). They are kept in sync with the
binding project rules in [`../../PROJECT_RULES.md`](../../PROJECT_RULES.md)
and the full PRD in [`../PRD.md`](../PRD.md); where they disagree, those
win.

| BMAD role | Document | Owns |
|---|---|---|
| Analyst | [`project-brief.md`](./project-brief.md) | Problem, users, market/data reality, success criteria |
| Product Manager | [`prd.md`](./prd.md) | Requirements summary, epics, scope boundaries |
| Architect | [`architecture.md`](./architecture.md) | System design, stack, data flows, deployment |
| Scrum Master / Developer | [`stories.md`](./stories.md) | Epics broken into implementable stories with acceptance criteria |

## How the roles are used here

1. **Analyst** frames the problem from field reality (fragmented price,
   weather and advice sources; Bangla-first, low-end Android, slow rural
   connections) and records what data actually exists — including the
   uncomfortable parts (no live official price API, no BMD API).
2. **PM** turns the brief into requirements with explicit non-goals and
   honesty constraints (no fabricated data, provenance on every figure).
3. **Architect** designs the smallest system that satisfies the PRD and
   degrades honestly when optional services are unconfigured.
4. **Developer** stories are implemented additively, one verified slice at
   a time (build + tests + remote-tree verification before anything is
   called done — see `.claude/skills/verify-then-push/`).

Companion AI-DLC artefacts in this repo: [`../../AGENTS.md`](../../AGENTS.md)
(agent guidance), `../../.claude/skills/` (Claude Skills),
`../../specs/` (Spec-Kit style feature specs), `../../.cursor/rules/`
(Cursor rules), and [`../../memory-bank/`](../../memory-bank/)
(Cline Memory Bank).
