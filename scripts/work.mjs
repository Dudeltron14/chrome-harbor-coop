#!/usr/bin/env node
// Work board helper for humans and agents (AGENTS.md rule 6). Short output on purpose: it is read by agents.
//   npm run work:next             what's in progress, what's ready for review, what's free to take
//   npm run work:start -- <issue> [--fix] [--worktree <dir>]
//                                  claim the issue, branch from main, open a DRAFT PR that closes it
//   npm run work:ready            after the developer approved the result: re-run the gates, mark the PR
//                                  ready for review, turn on auto-merge (squash) and request the reviewer.
//                                  The PR then merges itself once it is approved and CI passes.
//   npm run work:release -- <issue>  unassign yourself from an issue you are not working on
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const gh = (...args) => run('gh', args);
const ghJson = (...args) => JSON.parse(gh(...args) || 'null');
const git = (...args) => run('git', args);
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  process.exit(1);
};
const config = JSON.parse(fs.readFileSync(new URL('../.github/work.json', import.meta.url), 'utf8'));
const milestoneOf = (issue) => issue.milestone?.title ?? /^\[(M\d)\]/.exec(issue.title)?.[1] ?? 'M?';
const shortTitle = (t) => (t.length > 78 ? `${t.slice(0, 75)}…` : t);

function openPrs() {
  return ghJson('pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title,author,isDraft,closingIssuesReferences,reviewDecision');
}

function next() {
  const prs = openPrs();
  const issues = ghJson('issue', 'list', '--state', 'open', '--limit', '300', '--json', 'number,title,assignees,milestone');
  const covered = new Set(prs.flatMap((p) => p.closingIssuesReferences.map((i) => i.number)));
  const closes = (p) => (p.closingIssuesReferences.length ? ` → closes ${p.closingIssuesReferences.map((i) => `#${i.number}`).join(', ')}` : '');
  const drafts = prs.filter((p) => p.isDraft);
  const ready = prs.filter((p) => !p.isDraft);
  const claimed = issues.filter((i) => i.assignees.length && !covered.has(i.number));
  const free = issues
    .filter((i) => !i.assignees.length && !covered.has(i.number))
    .sort((a, b) => milestoneOf(a).localeCompare(milestoneOf(b)) || a.number - b.number);
  const out = [];
  out.push(`IN PROGRESS (draft PRs: someone is working; don't touch) ${drafts.length}`);
  for (const p of drafts) out.push(`  #${p.number} @${p.author.login} ${shortTitle(p.title)}${closes(p)}`);
  out.push(`READY FOR REVIEW (review these before starting new work) ${ready.length}`);
  for (const p of ready) out.push(`  #${p.number} @${p.author.login} ${(p.reviewDecision || 'REVIEW_REQUIRED').toLowerCase()} ${shortTitle(p.title)}`);
  out.push(`CLAIMED (assigned, no PR yet) ${claimed.length}`);
  for (const i of claimed) out.push(`  #${i.number} @${i.assignees.map((a) => a.login).join(',@')} ${shortTitle(i.title)}`);
  out.push(`AVAILABLE ${free.length}`);
  for (const i of free.slice(0, 12)) out.push(`  #${i.number} ${milestoneOf(i)} ${shortTitle(i.title.replace(/^\[M\d\]\s*/, ''))}`);
  if (free.length > 12) out.push(`  …${free.length - 12} more: gh issue list --search "no:assignee"`);
  console.log(out.join('\n'));
}

function start(args) {
  const n = Number(args.find((a) => /^\d+$/.test(a)));
  if (!n) fail('usage: npm run work:start -- <issue> [--fix] [--worktree <dir>]');
  const me = gh('api', 'user', '--jq', '.login');
  const issue = ghJson('issue', 'view', String(n), '--json', 'number,title,state,assignees');
  if (issue.state !== 'OPEN') fail(`#${n} is ${issue.state.toLowerCase()}`);
  const others = issue.assignees.map((a) => a.login).filter((l) => l !== me);
  if (others.length) fail(`#${n} is claimed by @${others.join(', @')}. Pick another (npm run work:next).`);
  const pr = openPrs().find((p) => p.closingIssuesReferences.some((i) => i.number === n));
  if (pr) fail(`#${n} already has PR #${pr.number} by @${pr.author.login}.`);

  const slug = issue.title.replace(/^\[M\d\]\s*/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');
  const branch = `${args.includes('--fix') ? 'fix' : 'feat'}/${n}-${slug}`;
  const wtIndex = args.indexOf('--worktree');
  const dir = wtIndex >= 0 ? path.resolve(args[wtIndex + 1] ?? fail('--worktree needs a directory')) : null;
  git('fetch', '-q', 'origin', 'main');
  if (dir) {
    git('worktree', 'add', '-q', '-b', branch, dir, 'origin/main');
  } else {
    if (git('status', '--porcelain')) fail('uncommitted changes here: commit or stash them, or use --worktree <dir>');
    git('switch', '-q', '-c', branch, 'origin/main');
  }
  const inDir = (...a) => run('git', dir ? ['-C', dir, ...a] : a);
  inDir('commit', '-q', '--allow-empty', '-m', `Start #${n}: ${issue.title}`);
  inDir('push', '-q', '-u', 'origin', branch);
  gh('issue', 'edit', String(n), '--add-assignee', '@me');

  const template = fs.readFileSync(new URL('../.github/pull_request_template.md', import.meta.url), 'utf8');
  const bodyFile = path.join(os.tmpdir(), `work-pr-${n}.md`);
  fs.writeFileSync(bodyFile, `Closes #${n}\n\n${template}`);
  const url = gh('pr', 'create', '--draft', '--base', 'main', '--head', branch, '--title', `${issue.title.replace(/^\[M\d\]\s*/, '')} (#${n})`, '--body-file', bodyFile);
  console.log(`✓ Claimed #${n}. Branch ${branch}${dir ? ` in ${dir}` : ''}. Draft PR: ${url}`);
  console.log('  Work on the draft. When the gates pass, show the developer; run npm run work:ready only after they approve.');
}

// Is `ref` behind its PR's base? A PR into a preview branch is checked against that branch, not main (#151).
// Expects origin/<base> to be fetched. Returns the refusal message, or null when the branch has the base's tip.
export function behindBase(base, ref = 'HEAD') {
  const behind = spawnSync('git', ['merge-base', '--is-ancestor', `origin/${base}`, ref]).status !== 0;
  return behind ? `branch is behind ${base}: merge origin/${base}, re-test, push, then run this again` : null;
}

function ready(args) {
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const pr = ghJson('pr', 'view', '--json', 'number,isDraft,body,author,url,baseRefName');
  if (!pr) fail(`no PR for branch ${branch}`);
  if (git('status', '--porcelain')) fail('uncommitted changes: commit and push them first');
  git('fetch', '-q', 'origin', pr.baseRefName, branch);
  if (git('rev-parse', 'HEAD') !== git('rev-parse', `origin/${branch}`)) fail('local branch and origin differ: push (or pull) first');
  const behind = behindBase(pr.baseRefName);
  if (behind) fail(behind);
  if (!/\b(closes|fixes|resolves) #\d+/i.test(pr.body)) fail('PR body needs "Closes #<issue>"');
  const unticked = pr.body.split('\n').filter((l) => /^\s*- \[ \]/.test(l));
  if (unticked.length) fail(`PR template has unticked boxes (tick them, or delete lines that don't apply):\n${unticked.join('\n')}`);

  if (!args.includes('--skip-gates')) {
    for (const gate of ['typecheck', 'verify:spatial', 'build', 'test:scenarios']) {
      const r = spawnSync(`npm run ${gate}`, { encoding: 'utf8', shell: true }); // one string: npm is a .cmd on Windows
      if (r.status !== 0) fail(`npm run ${gate} failed:\n${`${r.stdout}\n${r.stderr}`.trim().split('\n').slice(-15).join('\n')}`);
      console.log(`✓ ${gate}`);
    }
  }
  if (pr.isDraft) gh('pr', 'ready', String(pr.number));
  // The author lands their own PR: it merges itself once approved and CI passes. Reviewers only approve.
  const autoMerge = !args.includes('--no-auto-merge'); // --no-auto-merge: for testing the flow
  if (autoMerge) gh('pr', 'merge', String(pr.number), '--auto', '--squash');
  const reviewers = args.includes('--no-reviewer') ? [] : config.reviewers?.[pr.author.login] ?? []; // --no-reviewer: for testing the flow
  if (reviewers.length) gh('pr', 'edit', String(pr.number), '--add-reviewer', reviewers.join(','));
  console.log(`✓ #${pr.number} is ready for review${reviewers.length ? `; requested @${reviewers.join(', @')}` : ''}${autoMerge ? '; auto-merge (squash) is on: it lands once approved and CI passes' : ''}. ${pr.url}`);
}

function release(args) {
  const n = Number(args.find((a) => /^\d+$/.test(a)));
  if (!n) fail('usage: npm run work:release -- <issue>');
  gh('issue', 'edit', String(n), '--remove-assignee', '@me');
  console.log(`✓ Released #${n}. Close its draft PR too if you won't come back to it: gh pr close <pr>`);
}

const [cmd, ...rest] = process.argv.slice(2);
const commands = { next, start, ready, release };
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) { // run as a script, not imported (tests)
  if (!commands[cmd]) fail('usage: node scripts/work.mjs next | start <issue> | ready | release <issue>');
  try {
    commands[cmd](rest);
  } catch (e) {
    fail(String(e.stderr || e.message).trim().split('\n').slice(-8).join('\n'));
  }
}
