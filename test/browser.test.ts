import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';
import { captureBrowser } from '../src/browser-capture.js';

const browserTestTimeoutMs = 15_000;
const execute = promisify(execFile);
const minimumRecordedFrames = 12;

test.skipIf(!process.env.AKIRA_CHROME_PATH)('records moving browser video and blocks requests to a different origin',
  { timeout: browserTestTimeoutMs }, async () => {
    let otherOriginRequests = 0;
    const otherOrigin = createServer((_request, response) => {
      otherOriginRequests += 1;
      response.writeHead(204).end();
    });
    const server = createServer((_request, response) => {
      const address = otherOrigin.address();
      if (!address || typeof address === 'string') throw new Error('Expected a local origin.');
      response.writeHead(200, { 'content-type': 'text/html' }).end(`<style>#screen { height: 240px; }</style><main id="screen">
        <button id="show" onclick="document.querySelector('#result').hidden = false">View order</button>
        <p id="result" hidden>paid</p><img src="http://127.0.0.1:${address.port}/pixel" alt="">
      </main>`);
    });
    const scratch = await mkdtemp(join(tmpdir(), 'akira-browser-test-'));
    try {
      otherOrigin.listen(0, '127.0.0.1');
      await once(otherOrigin, 'listening');
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected a local origin.');
      const captured = await captureBrowser({ url: new URL(`http://127.0.0.1:${address.port}`),
        region: '#screen', mask: [], fields: { status: '#result' }, steps: [{ click: '#show', waitFor: '#result' }],
      }, JSON.parse, AbortSignal.timeout(browserTestTimeoutMs));
      expect(captured.fields).toEqual({ status: 'paid' });
      const video = join(scratch, 'capture.webm');
      await writeFile(video, captured.recording);
      const { stdout } = await execute('ffmpeg', ['-v', 'error', '-i', video, '-f', 'framemd5', '-']);
      const hashes = stdout.split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split(',').at(-1));
      expect(hashes.length).toBeGreaterThan(minimumRecordedFrames);
      expect(new Set(hashes).size).toBeGreaterThan(2);
      expect(otherOriginRequests).toBe(0);
    } finally {
      server.close();
      otherOrigin.close();
      await rm(scratch, { recursive: true, force: true });
    }
  });
