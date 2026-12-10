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
// The Action's token belongs to the project owner but may lack read:org, which gh needs to look an owner up by
// name ("unknown owner type"); "@me" names the token's own account and needs no lookup.
let P = ['--owner', project.owner];
let projectId;
try {
  projectId = ghJson('project', 'view', String(project.number), ...P, '--format', 'json').id;
} catch (e) {
  if (!/unknown owner type/.test(String(e.stderr))) throw e;
  P = ['--owner', '@me'];
  projectId = ghJson('project', 'view', String(project.number), ...P, '--format', 'json').id;
}
const field = ghJson('project', 'field-list', String(project.number), ...P, '--format', 'json').fields.find((f) => f.name === project.field);
if (!field) throw new Error(`board-sync: project has no "${project.field}" field`);
const option = (name) => field.options.find((o) => o.name === name)?.id ?? (() => { throw new Error(`no "${name}" option`); })();

function setStage(url, stage) {
  const item = ghJson('project', 'item-add', String(project.number), ...P, '--url', url, '--format', 'json');
  gh('project', 'item-edit', '--id', item.id, '--project-id', projectId, '--field-id', field.id, '--single-select-option-id', option(stage));
  console.log(`board-sync: ${url.replace(/^.*\/(issues|pull)\//, '#')} → ${stage}`);
}

function archive(url) {
  const item = ghJson('project', 'item-add', String(project.number), ...P, '--url', url, '--format', 'json');
  gh('project', 'item-archive', String(project.number), ...P, '--id', item.id);
  console.log(`board-sync: ${url.replace(/^.*\/(issues|pull)\//, '#')} → archived`);
}

const openPrs = () => ghJson('pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,url,isDraft,closingIssuesReferences');
const prStage = (pr) => (pr.isDraft ? 'In Progress' : 'In Review');

function syncIssue(n, prs = openPrs()) {
  const issue = ghJson('issue', 'view', String(n), '--json', 'url,state,assignees');
  const pr = prs.find((p) => p.closingIssuesReferences.some((i) => i.number === n));
  const stage = issue.state !== 'OPEN' ? 'Done' : pr ? prStage(pr) : issue.assignees.length ? 'Claimed' : 'Backlog';
  setStage(issue.url, stage);
}

function syncPr(n) {
  const pr = ghJson('pr', 'view', String(n), '--json', 'url,state,isDraft,closingIssuesReferences');
  if (pr.state === 'MERGED') setStage(pr.url, 'Done');
  else if (pr.state === 'CLOSED') archive(pr.url);
  else setStage(pr.url, prStage(pr));
  const prs = openPrs();
  for (const i of pr.closingIssuesReferences) syncIssue(i.number, prs);
}

if (process.argv.includes('--all')) {
  const prs = openPrs();
  for (const pr of prs) setStage(pr.url, prStage(pr));
  for (const i of ghJson('issue', 'list', '--state', 'open', '--limit', '300', '--json', 'number')) syncIssue(i.number, prs);
} else {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (event.pull_request) syncPr(event.pull_request.number);
  else if (event.issue) syncIssue(event.issue.number);
}
