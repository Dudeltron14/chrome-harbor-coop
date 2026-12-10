#!/usr/bin/env node
// One-time setup for the work board (needs `gh auth refresh -s project`). Safe to re-run: it reuses what exists.
//  1. Creates the "Harbor Heat '86 — Work" project with a Stage field (Backlog, Claimed, In Progress, In Review,
//     Done) and links it to the repo.
//  2. Creates milestones M1–M3 and files every open issue with an [M1]/[M2]/[M3] title prefix under its milestone.
//  3. Writes the project number into .github/work.json and fills the board (board-sync --all).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const ghJson = (...args) => JSON.parse(gh(...args) || 'null');
const configUrl = new URL('../.github/work.json', import.meta.url);
const config = JSON.parse(fs.readFileSync(configUrl, 'utf8'));
const { owner, field: fieldName } = config.project;
const TITLE = "Harbor Heat '86 — Work";
const STAGES = ['Backlog', 'Claimed', 'In Progress', 'In Review', 'Done'];
const repo = ghJson('repo', 'view', '--json', 'nameWithOwner').nameWithOwner;

let project = ghJson('project', 'list', '--owner', owner, '--format', 'json').projects.find((p) => p.title === TITLE);
if (!project) project = ghJson('project', 'create', '--owner', owner, '--title', TITLE, '--format', 'json');
console.log(`project #${project.number}: ${project.url}`);
try {
  gh('project', 'link', String(project.number), '--owner', owner, '--repo', repo);
} catch {
  /* already linked */
}
const fields = ghJson('project', 'field-list', String(project.number), '--owner', owner, '--format', 'json').fields;
if (!fields.some((f) => f.name === fieldName)) {
  gh('project', 'field-create', String(project.number), '--owner', owner, '--name', fieldName, '--data-type', 'SINGLE_SELECT', '--single-select-options', STAGES.join(','));
  console.log(`created field ${fieldName}: ${STAGES.join(' → ')}`);
}

const milestones = ghJson('api', `repos/${repo}/milestones?state=all`).map((m) => m.title);
for (const m of ['M1', 'M2', 'M3']) if (!milestones.includes(m)) gh('api', `repos/${repo}/milestones`, '-f', `title=${m}`);
for (const issue of ghJson('issue', 'list', '--state', 'open', '--limit', '300', '--json', 'number,title,milestone')) {
  const m = /^\[(M\d)\]/.exec(issue.title)?.[1];
  if (m && !issue.milestone) gh('issue', 'edit', String(issue.number), '--milestone', m);
}

config.project.number = project.number;
fs.writeFileSync(configUrl, `${JSON.stringify(config, null, 2)}\n`);
console.log('wrote the project number to .github/work.json; filling the board…');
execFileSync('node', [fileURLToPath(new URL('./board-sync.mjs', import.meta.url)), '--all'], { stdio: 'inherit' });
console.log(`Done. Open ${project.url}, switch the view to Board, and group it by "${fieldName}".`);
