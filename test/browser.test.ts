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

test.skipIf(!process.env.AKIRA_CHROME_PATH)('captures an approved browser POST once with filtered evidence and cursor telemetry',
  { timeout: browserTestTimeoutMs }, async () => {
    let posts = 0, forbidden = 0;
    const server = createServer((request, response) => {
      if (request.method === 'POST') {
        if (request.url !== '/orders/demo') forbidden++;
        else posts++;
        return response.writeHead(202, { 'content-type': 'application/json' }).end(JSON.stringify({ orderId: 'demo', secret: 'private' }));
      }
      response.writeHead(200, { 'content-type': 'text/html' }).end(`<main id="screen" style="width:900px;height:400px;background:#faf5e9;color:#203040">
        <button id="create" style="background:#315474" onclick="Promise.all([fetch('/forbidden',{method:'POST'}).catch(()=>{}),fetch('/orders/demo',{method:'POST'}).then(r=>r.json()).then(o=>document.querySelector('#result').textContent=o.orderId)])">Create</button><p id="result"></p></main>`);
    });
    try {
      server.listen(0, '127.0.0.1'); await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected local server.');
      const captured = await captureBrowser({ url: new URL(`http://127.0.0.1:${address.port}`), region: '#screen', mask: [],
        fields: { orderId: '#result' }, cursor: 'presentation', identityFields: ['orderId'],
        requests: [{ action: 'submit', method: 'POST', path: '/orders/demo' }], steps: [{ click: '#create' }],
      }, text => { const value = JSON.parse(text); return { orderId: value.orderId }; }, AbortSignal.timeout(browserTestTimeoutMs));
      expect(posts).toBe(1); expect(forbidden).toBe(0);
      expect(captured.httpExchanges).toHaveLength(1);
      expect(captured.httpExchanges[0]).toMatchObject({ action: 'submit', method: 'POST', status: 202, body: { orderId: 'demo' }, identifiers: { orderId: 'demo' } });
      expect(JSON.stringify(captured.httpExchanges)).not.toContain('private');
      expect(captured.cursorMode).toBe('presentation');
      expect(captured.visualTheme).toMatchObject({surface:'#faf5e9',foreground:'#203040',accent:'#315474'});
      expect(captured.cursorPath.some(p => p.action === 'click')).toBe(true);
      expect(captured.cursorPath.every((p, i, points) => i === 0 || p.timeMs >= points[i-1].timeMs)).toBe(true);
    } finally { server.close(); }
  });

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

test.skipIf(!process.env.AKIRA_CHROME_PATH)('records paced typing, scroll events and masked media in one journey',
  { timeout: 30_000 }, async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html' }).end(`<style>
        body{margin:0;background:white}#screen{width:1000px;height:500px;background:white;position:relative}
        #secret{position:absolute;left:850px;top:10px;width:100px;height:80px;background:red}
        #feed{height:150px;width:500px;overflow:auto;background:#ddd}
      </style><main id="screen"><div id="secret">private</div>
        <div id="feed" onscroll="document.querySelector('#position').textContent='scrolled'"><div style="height:900px">Posts</div></div>
        <p id="position">top</p><input id="message"><button id="send" onclick="document.querySelector('#result').textContent=document.querySelector('#message').value">Send</button>
        <p id="result"></p></main>`);
    });
    const scratch = await mkdtemp(join(tmpdir(), 'akira-journey-test-'));
    try {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected a local origin.');
      const captured = await captureBrowser({ url: new URL(`http://127.0.0.1:${address.port}`), region: '#screen', mask: ['#secret'],
        fields: { message: '#result', position: '#position' }, steps: [{ scroll: '#feed', deltaY: 320 }, { fill: '#message', text: 'Hello there' }, { click: '#send' }],
      }, JSON.parse, AbortSignal.timeout(25_000));
      expect(captured.fields).toEqual({ message: 'Hello there', position: 'scrolled' });
      expect(captured.stepTimes.map(step => step.kind)).toEqual(['scroll', 'fill', 'click']);
      const typing = captured.stepTimes[1];
      expect(typing.actionMs - typing.startMs).toBeGreaterThan(700);
      expect(captured.stepTimes.every(step => step.x >= 0 && step.x <= 1 && step.y >= 0 && step.y <= 1)).toBe(true);
      expect(captured.resultObservedMs).toBeGreaterThanOrEqual(captured.stepTimes[2].actionMs);
      const video = join(scratch, 'capture.webm');
      await writeFile(video, captured.recording);
      const { stdout } = await execute('ffmpeg', ['-v', 'error', '-i', video, '-vf', 'crop=2:2:900:40,scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
      // Every sampled pixel in the masked red block must instead be white.
      expect([...stdout].every(channel => channel > 230)).toBe(true);
    } finally {
      server.close();
      await rm(scratch, { recursive: true, force: true });
    }
  });
