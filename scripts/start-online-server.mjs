/**
 * Starts Vux Node.js server detached on port 3456 (if not running) and opens
 * a detached localhost.run SSH HTTPS tunnel, verifying /api/health and updating
 * public/server-discovery.json for GitHub Pages auto-connect.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DISCOVERY_PATH = path.join(ROOT_DIR, 'public', 'server-discovery.json');
const SERVER_PID_PATH = path.join(ROOT_DIR, '.vux-server.pid');
const TUNNEL_PID_PATH = path.join(ROOT_DIR, '.vux-tunnel.pid');
const TUNNEL_LOG_PATH = path.join(ROOT_DIR, '.tunnel.log');

const PORT = Number(process.env.PORT) || 3456;

const waitMs = (ms) => new Promise((r) => setTimeout(r, ms));
const FORCE_RESTART = process.argv.includes('--restart');

function extractTunnelUrl(logText) {
  const pinggyNet = logText.match(/https:\/\/[a-z0-9-]+\.free\.pinggy\.net/i);
  if (pinggyNet) return pinggyNet[0];
  const pinggyLink = logText.match(/https:\/\/[a-z0-9-]+\.(?:a\.free\.pinggy\.link|run\.pinggy-free\.link)/i);
  if (pinggyLink) return pinggyLink[0];
  const lhr = logText.match(/https:\/\/(?:[a-z0-9-]+\.)+lhr\.life/i);
  return lhr ? lhr[0] : '';
}

function killPidFile(pidPath) {
  try {
    if (!fs.existsSync(pidPath)) return;
    const pid = Number(fs.readFileSync(pidPath, 'utf8').trim());
    if (Number.isInteger(pid) && pid > 1) {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // ignore missing process
      }
    }
    fs.rmSync(pidPath, { force: true });
  } catch {
    // ignore cleanup errors
  }
}

async function checkVuxHealth(baseUrl, timeoutMs = 4000) {
  try {
    const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return data?.ok === true && data?.app === 'Vux';
  } catch {
    return false;
  }
}

async function ensureLocalServer() {
  const localUrl = `http://127.0.0.1:${PORT}`;
  if (!FORCE_RESTART && (await checkVuxHealth(localUrl, 1500))) {
    console.log(`LOCAL_SERVER_OK ${localUrl}`);
    return true;
  }

  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT_DIR,
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HOST: '0.0.0.0' }
  });
  child.unref();
  fs.writeFileSync(SERVER_PID_PATH, String(child.pid), 'utf8');

  for (let i = 0; i < 20; i++) {
    await waitMs(250);
    if (await checkVuxHealth(localUrl, 1200)) {
      console.log(`LOCAL_SERVER_STARTED pid=${child.pid} ${localUrl}`);
      return true;
    }
  }
  throw new Error(`Không khởi động được Vux server tại ${localUrl}`);
}

async function trySpawnTunnel(sshArgs, maxChecks = 20) {
  const logFd = fs.openSync(TUNNEL_LOG_PATH, 'w');
  let child;
  try {
    child = spawn('ssh', sshArgs, {
      cwd: ROOT_DIR,
      detached: true,
      stdio: ['ignore', logFd, logFd]
    });
    child.unref();
    fs.writeFileSync(TUNNEL_PID_PATH, String(child.pid), 'utf8');
  } finally {
    fs.closeSync(logFd);
  }

  for (let i = 0; i < maxChecks; i++) {
    await waitMs(500);
    const logText = fs.existsSync(TUNNEL_LOG_PATH) ? fs.readFileSync(TUNNEL_LOG_PATH, 'utf8') : '';
    const candidate = extractTunnelUrl(logText);
    if (candidate && (await checkVuxHealth(candidate, 5000))) {
      console.log(`TUNNEL_VERIFIED ${candidate} pid=${child.pid}`);
      return candidate;
    }
  }

  killPidFile(TUNNEL_PID_PATH);
  return '';
}

async function ensureHttpsTunnel() {
  if (!FORCE_RESTART && fs.existsSync(TUNNEL_LOG_PATH)) {
    const prevLog = fs.readFileSync(TUNNEL_LOG_PATH, 'utf8');
    const prevCandidate = extractTunnelUrl(prevLog);
    if (prevCandidate && (await checkVuxHealth(prevCandidate, 5000))) {
      console.log(`TUNNEL_REUSED ${prevCandidate}`);
      return prevCandidate;
    }
  }

  // Prefer unthrottled Pinggy HTTPS tunnel first, fallback to localhost.run
  const pinggyUrl = await trySpawnTunnel([
    '-p', '443',
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'ServerAliveInterval=30',
    '-o', 'ExitOnForwardFailure=yes',
    '-o', 'ConnectTimeout=8',
    '-T',
    '-R0:127.0.0.1:' + PORT,
    'a.pinggy.io'
  ], 18);
  if (pinggyUrl) return pinggyUrl;

  return trySpawnTunnel([
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'ServerAliveInterval=30',
    '-o', 'ExitOnForwardFailure=yes',
    '-o', 'ConnectTimeout=8',
    '-T',
    '-R', `80:127.0.0.1:${PORT}`,
    'nokey@localhost.run'
  ], 24);
}

async function main() {
  if (FORCE_RESTART) {
    killPidFile(TUNNEL_PID_PATH);
    killPidFile(SERVER_PID_PATH);
    fs.rmSync(TUNNEL_LOG_PATH, { force: true });
    await waitMs(350);
  }
  await ensureLocalServer();
  const tunnelUrl = await ensureHttpsTunnel();

  const discovery = {
    serverUrl: tunnelUrl || '',
    updatedAt: tunnelUrl ? new Date().toISOString() : null
  };
  fs.writeFileSync(DISCOVERY_PATH, `${JSON.stringify(discovery, null, 2)}\n`, 'utf8');

  if (tunnelUrl) {
    console.log(`DISCOVERY_UPDATED ${tunnelUrl}`);
  } else {
    console.log('TUNNEL_UNAVAILABLE fallback_to_standalone_web');
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
