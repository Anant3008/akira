#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { loadCaptureProfile } from './capture.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const usage = `Akira local setup

Usage:
  akira doctor [options]
  akira init [options]

Options:
  --harness <codex|claude>  Harness to configure (default: codex)
  --project <path>          Project to explore (default: current directory)
  --data-dir <path>         Session and export directory (default: <project>/.akira)
  --profile <path>          Capture profile to validate and configure
  --chrome <path>           Chrome or Chromium executable for browser capture
  -h, --help                Show this help`;

type Options = { harness: 'codex' | 'claude'; project: string; dataDir: string; profile?: string; chrome?: string };

function parse(args: string[]): { command: string; options: Options } {
  const command = args.shift() ?? '';
  if (command === '-h' || command === '--help') return { command: 'help', options: {} as Options };
  const values: Record<string, string> = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') return { command: 'help', options: {} as Options };
    if (!['--harness', '--project', '--data-dir', '--profile', '--chrome'].includes(arg)) {
      throw new Error(`Unknown option: ${arg}`);
    }
    const value = args[++i];
    if (!value || value.startsWith('--')) throw new Error(`Expected a value after ${arg}.`);
    values[arg.slice(2)] = value;
  }
  const harness = values.harness ?? 'codex';
  if (harness !== 'codex' && harness !== 'claude') throw new Error('--harness must be codex or claude.');
  const project = resolve(values.project ?? process.cwd());
  return {
    command,
    options: {
      harness,
      project,
      dataDir: resolve(values['data-dir'] ?? join(project, '.akira')),
      ...(values.profile && { profile: resolve(values.profile) }),
      ...(values.chrome && { chrome: resolve(values.chrome) }),
    },
  };
}

async function exists(path: string) {
  try { await access(path, constants.F_OK); return true; } catch { return false; }
}

function shellQuote(value: string) {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

function environment(options: Options) {
  return [
    ['AKIRA_PROJECT_ROOT', options.project],
    ['AKIRA_DATA_DIR', options.dataDir],
    ...(options.profile ? [['AKIRA_CAPTURE_PROFILE', options.profile]] : []),
    ...(options.chrome ? [['AKIRA_CHROME_PATH', options.chrome]] : []),
  ].map(([key, value]) => `--env ${shellQuote(`${key}=${value}`)}`).join(' ');
}

async function doctor(options: Options) {
  const checks: Array<[string, boolean, string]> = [
    ['Node.js 24+', Number(process.versions.node.split('.')[0]) >= 24, 'Install Node.js 24 or later.'],
    ['Akira MCP server build', await exists(join(root, 'dist', 'server.js')), 'Run npm run build from the Akira checkout.'],
    ['Project directory', await exists(options.project), 'Choose an existing directory with --project.'],
    ['Data directory parent', await exists(dirname(options.dataDir)), 'Create the parent directory or choose another --data-dir.'],
  ];
  const harness = options.harness === 'codex' ? 'codex' : 'claude';
  checks.push([`${options.harness} CLI`, spawnSync(harness, ['--version'], { stdio: 'ignore' }).status === 0,
    `Install ${options.harness} CLI and make sure ${harness} is on PATH.`]);
  let kinds = new Set<string>();
  if (options.profile) {
    try {
      kinds = new Set(loadCaptureProfile(options.profile).list().map((action) => action.kind));
      checks.push(['Capture profile', true, '']);
    } catch (error) {
      checks.push(['Capture profile', false, error instanceof Error ? error.message : 'Check the profile JSON and schema.']);
    }
  }
  if (options.chrome) {
    let executable = false;
    try { await access(options.chrome, constants.X_OK); executable = true; } catch { /* report below */ }
    checks.push(['Chrome executable', executable, 'Check the executable path passed to --chrome.']);
  }
  if (kinds.has('browser')) {
    const browser = options.chrome ?? process.env.AKIRA_CHROME_PATH ?? chromium.executablePath();
    checks.push(['Chrome or Playwright Chromium', await exists(browser),
      'Install Playwright Chromium with npx playwright install chromium, or pass --chrome.']);
    const ffmpeg = spawnSync('ffmpeg', ['-encoders'], { encoding: 'utf8' });
    checks.push(['FFmpeg with VP9', ffmpeg.status === 0 && ffmpeg.stdout.includes('libvpx-vp9'),
      'Install FFmpeg with the libvpx-vp9 encoder.']);
    checks.push(['ffprobe', spawnSync('ffprobe', ['-version'], { stdio: 'ignore' }).status === 0,
      'Install ffprobe (usually included with FFmpeg).']);
  }
  if (kinds.has('docker_inspect') || kinds.has('docker_logs') || kinds.has('docker_events')) {
    const socket = process.env.AKIRA_DOCKER_SOCKET ?? '/var/run/docker.sock';
    let available = false;
    try { await access(socket, constants.R_OK | constants.W_OK); available = true; } catch { /* report below */ }
    checks.push(['Docker socket', available, `Start Docker or grant socket access / set AKIRA_DOCKER_SOCKET (checked ${socket}).`]);
  }
  for (const [name, ok, fix] of checks) console.log(`${ok ? '✓' : '✗'} ${name}${ok || !fix ? '' : ` — ${fix}`}`);
  return checks.every(([, ok]) => ok);
}

async function main() {
  let parsed: ReturnType<typeof parse>;
  try { parsed = parse(process.argv.slice(2)); } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(`\n${usage}`);
    process.exitCode = 2;
    return;
  }
  const { command, options } = parsed;
  if (command === 'help') { console.log(usage); return; }
  if (command !== 'doctor' && command !== 'init') {
    console.error(`Unknown command: ${command || '(missing)'}`);
    console.error(`\n${usage}`);
    process.exitCode = 2;
    return;
  }
  if (command === 'doctor') {
    if (!await doctor(options)) process.exitCode = 1;
    return;
  }
  const server = join(root, 'dist', 'server.js');
  const env = environment(options);
  const prefix = options.harness === 'codex' ? 'codex mcp add akira' : 'claude mcp add --transport stdio akira';
  console.log(`${prefix} ${env} -- ${shellQuote(process.execPath)} ${shellQuote(server)}`);
}

void main();
