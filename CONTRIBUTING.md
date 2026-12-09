# Contributing to Harbor Heat '86

Welcome! This project is co-developed by a small group of friends and their AI coding agents. To keep `main` always playable and clean, **direct pushes to `main` are blocked** — all changes go through Pull Requests.

---

## Workflow (Humans & AI Agents)

1. **Read the Docs First:**
   - Every agent MUST read [`AGENTS.md`](./AGENTS.md) and [`docs/DESIGN_DECISIONS.md`](./docs/DESIGN_DECISIONS.md) before writing code.
   - Check [`docs/ROADMAP.md`](./docs/ROADMAP.md) to pick an unclaimed task.
2. **Create a Feature Branch:**
   ```bash
   git checkout main
   git pull origin main
   git checkout -b feat/your-feature-name
   ```
   Suggested prefixes: `feat/`, `fix/`, `refactor/`, `docs/`, `chore/`.
3. **Run All Local Checks Before Pushing:**
   ```bash
   npm run typecheck
   npm run verify:spatial
   npm run build
   npm run test:scenarios
   ```
4. **Blind-Review Player-Facing Changes:**
   - Visuals, HUD, motion, sound, feel and map changes are accepted only after a blind reviewer picks them in a randomized A/B (see `AGENTS.md` §2 rule 7).
5. **Open a Pull Request as Soon as the Issue Is Done:**
   - Push your branch and open a **ready** PR against `main`, one issue per PR. Start the next issue on a new branch.
   - Review and playtest other people's open PRs before starting new work.
   - Fill out the PR template (Milestone, ADR alignment, verification results).
   - GitHub Actions CI will automatically run `typecheck`, `verify:spatial`, `test:scenarios`, and `build`.
   - Once CI is green and reviewed, merge into `main`!

---

## Tips for Co-Developing with AI Agents

- Tell your agent: *"Read `AGENTS.md`, `docs/DESIGN_DECISIONS.md`, and `docs/ROADMAP.md` before starting, then work on a new branch for [task]."*
- Keep PRs scoped to a single feature or bugfix so multiple friends' agents don't collide in `simulation.ts` or `hud.ts`.
- If someone is waiting on your branch, ship what's done or tell them to go ahead; never leave them blocked.
- Navigation follows ADR-011 (corner GPS minimap).
