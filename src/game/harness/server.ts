import { createServer } from 'node:http';
import { AgentHarness } from './agentHarness';
import { HELP, runCommand, type HarnessCommand } from './commands';

/**
 * Persistent play session for agents whose tools are one-shot (e.g. a Bash tool call per move).
 *
 *   npm run agent:serve                 # starts on http://127.0.0.1:4180 (AGENT_PORT / --port to change)
 *   npm run agent -- observe            # CLI client (see client.ts)
 *   curl -s 127.0.0.1:4180 -d '{"cmd":"goto","target":"fence"}'
 *
 * Binds to localhost only. Simulation time only advances when a command asks it to.
 */
const argPort = process.argv.indexOf('--port');
const port = Number(argPort > -1 ? process.argv[argPort + 1] : process.env.AGENT_PORT ?? 4180);
const argSeed = process.argv.indexOf('--seed');
const seed = argSeed > -1 ? Number(process.argv[argSeed + 1]) : undefined;

const harness = new AgentHarness({ seed });

const server = createServer((req, res) => {
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  if (req.method === 'GET') {
    send(200, { ...HELP, endpoint: `POST JSON commands to http://127.0.0.1:${port}/` });
    return;
  }
  if (req.method !== 'POST') {
    send(405, { ok: false, error: 'Use POST with a JSON command body.' });
    return;
  }

  let raw = '';
  req.on('data', (chunk) => {
    raw += chunk;
    if (raw.length > 64_000) req.destroy();
  });
  req.on('end', () => {
    let parsed: HarnessCommand | HarnessCommand[];
    try {
      parsed = JSON.parse(raw || '{"cmd":"observe"}');
    } catch {
      send(400, { ok: false, error: 'Body must be JSON, e.g. {"cmd":"observe"}' });
      return;
    }
    // Arrays run as a batch; only the last response keeps its full observation.
    if (Array.isArray(parsed)) {
      const out = parsed.map((c) => runCommand(harness, c));
      out.slice(0, -1).forEach((r) => delete r.obs);
      send(200, out);
    } else {
      send(200, runCommand(harness, parsed));
    }
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Chrome Harbor agent harness listening on http://127.0.0.1:${port} (seed: ${seed ?? 'random'})`);
});

const shutdown = () => {
  harness.dispose();
  server.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
