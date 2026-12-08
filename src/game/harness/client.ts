import { readFileSync } from 'node:fs';
import { AgentHarness } from './agentHarness';
import { parseWords, runCommand, type HarnessCommand } from './commands';

/**
 * CLI for agents.
 *
 * Talk to a running server (npm run agent:serve):
 *   npm run agent -- observe
 *   npm run agent -- goto fence --fast
 *   npm run agent -- press interact
 *   npm run agent -- hold throttle=1 steer=-0.4 for=2
 *   npm run agent -- '{"cmd":"menu","action":"accept_freight"}'
 *
 * Or run a whole script offline in a fresh, seeded world (no server needed):
 *   npm run agent -- --script my-run.json [--seed 7]
 *   (my-run.json = array of commands, JSON objects or CLI strings like "goto fence")
 *
 * Add --full to print complete observations instead of the trimmed summary.
 */
const argv = process.argv.slice(2);
const full = argv.includes('--full');
const words = argv.filter((a) => a !== '--full');
const port = Number(process.env.AGENT_PORT ?? 4180);

function toCommand(entry: string | HarnessCommand): HarnessCommand {
  if (typeof entry !== 'string') return entry;
  const trimmed = entry.trim();
  return trimmed.startsWith('{') ? (JSON.parse(trimmed) as HarnessCommand) : parseWords(trimmed.split(/\s+/));
}

/** Drop empty nearby lists / null fields so responses stay small in an agent's context */
function trim(value: unknown): unknown {
  if (full) return value;
  if (Array.isArray(value)) return value.map(trim);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === null || v === undefined) continue;
      if (Array.isArray(v) && v.length === 0) continue;
      out[k] = trim(v);
    }
    return out;
  }
  return value;
}

async function main(): Promise<void> {
  const scriptIdx = words.indexOf('--script');
  if (scriptIdx > -1) {
    const seedIdx = words.indexOf('--seed');
    const seed = seedIdx > -1 ? Number(words[seedIdx + 1]) : 1;
    const entries = JSON.parse(readFileSync(words[scriptIdx + 1], 'utf-8')) as (string | HarnessCommand)[];
    const h = new AgentHarness({ seed });
    for (const entry of entries) {
      const res = runCommand(h, toCommand(entry));
      console.log(JSON.stringify(trim(res)));
      if (!res.ok) process.exitCode = 1;
    }
    h.dispose();
    process.exit();
  }

  const cmd = words.length === 1 && words[0].trim().startsWith('{') ? toCommand(words[0]) : parseWords(words);
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body: JSON.stringify(cmd) });
  } catch {
    console.error(`No harness server on port ${port}. Start one with: npm run agent:serve (run it in the background)`);
    process.exit(2);
  }
  const body = (await res.json()) as { ok?: boolean };
  console.log(JSON.stringify(trim(body)));
  if (body.ok === false) process.exitCode = 1;
}

void main();
