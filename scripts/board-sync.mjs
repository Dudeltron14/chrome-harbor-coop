#!/usr/bin/env node
// Keeps the GitHub Projects work board in step with issues and PRs, so nobody edits the board by hand.
// The stage is worked out from GitHub's own state every time, so running it twice changes nothing:
//   issue: closed → Done · has an open PR → that PR's stage · assigned → Claimed · otherwise → Backlog
//   PR:    merged → Done · closed unmerged → archived · draft → In Progress · ready → In Review
// Runs in .github/workflows/project-board.yml on every issue/PR event (needs the PROJECT_TOKEN secret),
// or by hand: `node scripts/board-sync.mjs --all` re-syncs every open issue and PR.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const ghJson = (...args) => JSON.parse(gh(...args) || 'null');
const { project } = JSON.parse(fs.readFileSync(new URL('../.github/work.json', import.meta.url), 'utf8'));
if (!project?.number) {
  console.log('board-sync: no project number in .github/work.json yet; skipping.');
  process.exit(0);
}
// Talks to the Projects API through `gh api graphql`: the `gh project` commands also demand read:org and
// read:discussion scopes, which the Action's PROJECT_TOKEN (repo + project) doesn't need to have.
const graphql = (query, vars) => {
  const args = ['api', 'graphql', '-f', `query=${query}`];
  for (const [k, v] of Object.entries(vars)) args.push(typeof v === 'number' ? '-F' : '-f', `${k}=${v}`);
  return ghJson(...args).data;
};
const owner = graphql(
  `query($login: String!, $number: Int!, $field: String!) { user(login: $login) { projectV2(number: $number) { id
    field(name: $field) { ... on ProjectV2SingleSelectField { id options { id name } } } } } }`,
  { login: project.owner, number: project.number, field: project.field }
).user.projectV2;
const projectId = owner.id;
const field = owner.field;
if (!field) throw new Error(`board-sync: project has no "${project.field}" field`);
const option = (name) => field.options.find((o) => o.name === name)?.id ?? (() => { throw new Error(`no "${name}" option`); })();

function itemFor(contentId) {
  return graphql(`mutation($p: ID!, $c: ID!) { addProjectV2ItemById(input: { projectId: $p, contentId: $c }) { item { id } } }`, {
    p: projectId,
    c: contentId,
  }).addProjectV2ItemById.item.id;
}

function setStage(thing, stage) {
  graphql(
    `mutation($p: ID!, $i: ID!, $f: ID!, $o: String!) { updateProjectV2ItemFieldValue(input: { projectId: $p, itemId: $i, fieldId: $f,
      value: { singleSelectOptionId: $o } }) { projectV2Item { id } } }`,
    { p: projectId, i: itemFor(thing.id), f: field.id, o: option(stage) }
  );
  console.log(`board-sync: #${thing.number} → ${stage}`);
}

function archive(thing) {
  graphql(`mutation($p: ID!, $i: ID!) { archiveProjectV2Item(input: { projectId: $p, itemId: $i }) { item { id } } }`, {
    p: projectId,
    i: itemFor(thing.id),
  });
  console.log(`board-sync: #${thing.number} → archived`);
}

const openPrs = () => ghJson('pr', 'list', '--state', 'open', '--limit', '100', '--json', 'id,number,isDraft,closingIssuesReferences');
const prStage = (pr) => (pr.isDraft ? 'In Progress' : 'In Review');

function syncIssue(n, prs = openPrs()) {
  const issue = ghJson('issue', 'view', String(n), '--json', 'id,number,state,assignees');
  const pr = prs.find((p) => p.closingIssuesReferences.some((i) => i.number === n));
  const stage = issue.state !== 'OPEN' ? 'Done' : pr ? prStage(pr) : issue.assignees.length ? 'Claimed' : 'Backlog';
  setStage(issue, stage);
}

function syncPr(n) {
  const pr = ghJson('pr', 'view', String(n), '--json', 'id,number,state,isDraft,closingIssuesReferences');
  if (pr.state === 'MERGED') setStage(pr, 'Done');
  else if (pr.state === 'CLOSED') archive(pr);
  else setStage(pr, prStage(pr));
  const prs = openPrs();
  for (const i of pr.closingIssuesReferences) syncIssue(i.number, prs);
}

if (process.argv.includes('--all')) {
  const prs = openPrs();
  for (const pr of prs) setStage(pr, prStage(pr));
  for (const i of ghJson('issue', 'list', '--state', 'open', '--limit', '300', '--json', 'number')) syncIssue(i.number, prs);
} else {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (event.pull_request) syncPr(event.pull_request.number);
  else if (event.issue) syncIssue(event.issue.number);
}
