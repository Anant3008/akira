import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const execute = promisify(execFile);
const cli = new URL('../dist/cli.js', import.meta.url).pathname;

describe('Akira CLI', () => {
  it('prints an MCP registration command with safely quoted absolute paths', async () => {
    const project = "/tmp/akira demo/O'Neil";
    const { stdout } = await execute(process.execPath, [cli, 'init', '--project', project]);
    expect(stdout).toContain("'AKIRA_PROJECT_ROOT=/tmp/akira demo/O'\\''Neil'");
    expect(stdout).toContain('codex mcp add akira');
    expect(stdout).toContain("'AKIRA_DATA_DIR=/tmp/akira demo/O'\\''Neil/.akira'");
  });

  it('returns a setup failure for an invalid capture profile', async () => {
    await expect(execute(process.execPath, [cli, 'doctor', '--profile', '/tmp/akira-missing-profile.json']))
      .rejects.toMatchObject({ code: 1, stdout: expect.stringContaining('Capture profile') });
  });
});
