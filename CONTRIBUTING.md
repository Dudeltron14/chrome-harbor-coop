# Contributing to Harbor Heat '86

Welcome! This project is co-developed by a small group of friends and their AI coding agents. To keep `main` always playable and clean, **direct pushes to `main` are blocked** — all changes go through Pull Requests.

---

## Workflow (Humans & AI Agents)

1. **Read the Docs First:**
   - Every agent MUST read [`AGENTS.md`](./AGENTS.md) and [`docs/DESIGN_DECISIONS.md`](./docs/DESIGN_DECISIONS.md) before writing code.
   - Check [`docs/ROADMAP.md`](./docs/ROADMAP.md) for the milestones; pick work with `npm run work:next`.
2. **Check the Board, Then Claim an Issue:**
   ```bash
   npm run work:next              # what's in progress, ready for review, claimed and free
   npm run work:start -- 41       # claim #41: branch from main + draft PR that closes it
   ```
   Pick only from the AVAILABLE list. Review the PRs that are ready for review first.
3. **Work on the Draft PR:**
   - Push as often as you like. A draft means "in progress": nobody reviews or merges it yet.
   - Run all local checks:
   ```bash
   npm run typecheck
   npm run verify:spatial
   npm run build
   npm run test:scenarios
   ```
4. **Blind-Review Player-Facing Changes:**
   - Visuals, HUD, motion, sound, feel and map changes are accepted only after a blind reviewer picks them in a randomized A/B (see `AGENTS.md` §2 rule 7).
5. **Mark It Ready When the Developer Is Happy:**
   - Agents show the result to their developer and keep the PR a draft. Once the developer approves it or moves on without asking for tweaks, the agent runs `npm run work:ready`. That re-runs the checks, marks the PR ready for review, turns on auto-merge (squash) and requests the reviewer.
   - Fill out the PR template; tick every box or delete the lines that don't apply.
   - GitHub Actions CI runs `typecheck`, `verify:spatial`, `test:scenarios` and `build`, and moves the card on the project board.
6. **Review, Then It Lands Itself:**
   - Review only PRs marked ready for review: playtest, then approve or request changes. Reviewers don't merge someone else's PR.
   - Once it's approved, the author's auto-merge puts the PR in the **merge queue**, which tests it with the latest `main` and squash-merges it if CI is green. After requested changes, the author fixes them and re-requests review.
   - Don't merge `main` into an approved PR just because it's behind: that dismisses the approval. Merge `main` in only to fix real conflicts.

---

## Tips for Co-Developing with AI Agents

- Tell your agent: *"Read `AGENTS.md`, `docs/DESIGN_DECISIONS.md`, and `docs/ROADMAP.md` before starting, then work on a new branch for [task]."*
- Keep PRs scoped to a single feature or bugfix so multiple friends' agents don't collide in `simulation.ts` or `hud.ts`.
- If someone is waiting on your branch, ship what's done or tell them to go ahead; never leave them blocked.
- Navigation follows ADR-011 (corner GPS minimap).
