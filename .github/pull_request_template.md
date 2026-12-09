## Summary
<!-- What does this PR change and why? -->

## Milestone & Design Alignment
- **Milestone:** <!-- Milestone 1 / Milestone 2 / Milestone 3 / Bugfix / Docs -->
- **Related ADR(s) in `docs/DESIGN_DECISIONS.md`:** <!-- e.g., ADR-007, ADR-008 -->
- **Aligned with "Play Your Way" (zero FOMO / no forced hustle dependencies):** Yes / N/A

## Verification Checklist
- [ ] `npm run typecheck` passes (0 errors)
- [ ] `npm run verify:spatial` passes (0 errors)
- [ ] `npm run build` succeeds
- [ ] `npm run test:scenarios` passes (add or update a scenario when you change a gameplay loop)
- [ ] No Sub Rosa / MMO legacy code re-introduced
- [ ] Navigation changes follow ADR-011 (corner GPS minimap replaces `[M]` map + 3D waypoint beam)
- [ ] No secrets or local machine paths (`C:\Users\...`) committed

## Notes for Reviewers / Other Agents
<!-- Any new files, state fields, or follow-ups other agents should know about -->
