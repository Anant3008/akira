import {compositionSchema} from '../src/composition.js';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { expect, test } from 'vitest';
import { z } from 'zod';

const serverPath = fileURLToPath(new URL('../dist/server.js', import.meta.url));
const shortDeadlineSeconds = 1;
const millisecondsPerSecond = 1000;
const idResult = z.object({ id: z.uuid() });
const artifactIdResult = z.object({ artifactId: z.uuid() });

async function withServer(action: (client: Client) => Promise<void>, dataDir?: string, captureProfile?: string,
  projectRoot?: string) {
  const client = new Client({ name: 'akira-test', version: '0.1.0' });

  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [serverPath],
      env: {
        ...(dataDir && { AKIRA_DATA_DIR: dataDir }),
        ...(captureProfile && { AKIRA_CAPTURE_PROFILE: captureProfile }),
        ...(projectRoot && { AKIRA_PROJECT_ROOT: projectRoot }),
      },
    }));
    await action(client);
  } finally {
    await client.close();
  }
}

test('discovers Akira and calls its status tool over stdio', async () => {
  await withServer(async (client) => {
    expect(client.getServerVersion()?.name).toBe('akira');
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toContain('akira_status');

    const result = await client.callTool({ name: 'akira_status', arguments: {} });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toEqual({ status: 'ready' });
    expect(result.content).toContainEqual({ type: 'text', text: 'Akira MCP server is ready.' });
  });
});

test('reopens a session and its scoped artifact after the server restarts', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'akira-sessions-'));
  const workflow = 'Show how an order is created';
  const label = 'Exploration notes';
  const data = { entryPoint: 'orders service' };

  try {
    let sessionId: string;
    let artifactId: string;
    await withServer(async (client) => {
      const created = await client.callTool({ name: 'akira_create_session', arguments: { workflow } });
      expect(created.structuredContent).toMatchObject({ workflow, phase: 'CREATED', status: 'active' });
      sessionId = idResult.parse(created.structuredContent).id;

      const skipped = await client.callTool({
        name: 'akira_advance_session', arguments: { sessionId, phase: 'RECORDING' },
      });
      expect(skipped.isError).toBe(true);
      const advanced = await client.callTool({
        name: 'akira_advance_session', arguments: { sessionId, phase: 'EXPLORING' },
      });
      expect(advanced.structuredContent).toMatchObject({ phase: 'EXPLORING' });

      const saved = await client.callTool({ name: 'akira_save_artifact', arguments: { sessionId, label, data } });
      expect(saved.isError).not.toBe(true);
      artifactId = artifactIdResult.parse(saved.structuredContent).artifactId;
    }, dataDir);

    await withServer(async (client) => {
      const recent = await client.callTool({ name: 'akira_list_sessions', arguments: {} });
      expect(recent.structuredContent).toMatchObject({ sessions: [{ id: sessionId, workflow }] });
      const reopened = await client.callTool({ name: 'akira_get_session', arguments: { sessionId } });
      expect(reopened.structuredContent).toMatchObject({ phase: 'EXPLORING', artifactIds: [artifactId] });

      const other = await client.callTool({ name: 'akira_create_session', arguments: {} });
      expect(other.structuredContent).toMatchObject({ workflow: null });
      const outOfScope = await client.callTool({
        name: 'akira_get_artifact', arguments: { sessionId: idResult.parse(other.structuredContent).id, artifactId },
      });
      expect(outOfScope.isError).toBe(true);

      const cancelled = await client.callTool({ name: 'akira_cancel_session', arguments: { sessionId } });
      expect(cancelled.structuredContent).toMatchObject({ status: 'cancelled' });
      const rejected = await client.callTool({ name: 'akira_save_artifact', arguments: { sessionId, label, data } });
      expect(rejected.isError).toBe(true);
      const artifact = await client.callTool({ name: 'akira_get_artifact', arguments: { sessionId, artifactId } });
      expect(artifact.structuredContent).toEqual({ id: artifactId, label, data });
    }, dataDir);
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('keeps timed-out sessions readable and prevents further progress', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'akira-sessions-'));
  try {
    await withServer(async (client) => {
      const created = await client.callTool({
        name: 'akira_create_session', arguments: { timeoutSeconds: shortDeadlineSeconds },
      });
      const sessionId = idResult.parse(created.structuredContent).id;
      await setTimeout(shortDeadlineSeconds * millisecondsPerSecond);

      const session = await client.callTool({ name: 'akira_get_session', arguments: { sessionId } });
      expect(session.structuredContent).toMatchObject({ phase: 'CREATED', status: 'timed_out' });
      const rejected = await client.callTool({
        name: 'akira_advance_session', arguments: { sessionId, phase: 'EXPLORING' },
      });
      expect(rejected.isError).toBe(true);
    }, dataDir);
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('builds a whole-project composition with cited architecture and verified runtime scenes', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'akira-capture-'));
  const privateValue = 'fixture-private-value';
  const id = 'demo-order';
  const itemCount = 2;
  const path = '/orders/demo-order';
  let requests = 0;
  const httpServer = createServer((_request, response) => {
    requests += 1;
    response.writeHead(200, { 'content-type': 'application/json', 'set-cookie': `private=${privateValue}` });
    response.end(JSON.stringify({ id, itemCount, internalReference: privateValue, status: privateValue }));
  });

  try {
    httpServer.listen(0, '127.0.0.1');
    await once(httpServer, 'listening');
    const address = httpServer.address();
    if (!address || typeof address === 'string') throw new Error('Expected a local TCP listener.');
    const profile = join(dataDir, 'capture-profile.json');
    const script = fileURLToPath(new URL('../examples/orders/orders.mjs', import.meta.url));
    await writeFile(join(dataDir, 'README.md'), '# Order project\nHTTP and terminal views of the order.\n');
    await writeFile(join(dataDir, 'compose.yaml'), 'services:\n  broker:\n    image: kafka\n  worker:\n    depends_on: [broker]\n');
    const publicFields = { id: [id], status: ['paid'], itemCount: 'number' };
    const identityFields = ['id'];
    await writeFile(profile, JSON.stringify({ actions: {
      'get-order': { kind: 'http', url: `http://127.0.0.1:${address.port}${path}`, publicFields, identityFields },
      'show-order': { kind: 'terminal', script, args: ['show'], publicFields, identityFields },
    } }));

    await withServer(async (client) => {
      const catalog = await client.callTool({ name: 'akira_list_capture_actions', arguments: {} });
      expect(catalog.structuredContent).toEqual({ actions: [
        { name: 'get-order', kind: 'http' }, { name: 'show-order', kind: 'terminal' },
      ] });
      const created = await client.callTool({ name: 'akira_create_session', arguments: {} });
      const sessionId = idResult.parse(created.structuredContent).id;
      const request = { name: 'akira_capture_http', arguments: { sessionId, action: 'get-order' } };
      const tooEarly = await client.callTool(request);
      expect(tooEarly.isError).toBe(true);
      expect(requests).toBe(0);

      await client.callTool({ name: 'akira_advance_session', arguments: { sessionId, phase: 'EXPLORING' } });
      const inventory = await client.callTool({ name: 'akira_inspect_repository', arguments: { sessionId } });
      const { artifactId: repositoryId } = artifactIdResult.parse(inventory.structuredContent);
      expect((await client.callTool({ name: 'akira_get_artifact', arguments: { sessionId, artifactId: repositoryId } }))
        .structuredContent).toMatchObject({ source: 'repository', data: { compose: [{ path: 'compose.yaml', services: [
          { name: 'broker', dependsOn: [] }, { name: 'worker', dependsOn: ['broker'] },
        ] }] } });
      const workflowId = 'show-order';
      const exploration = await client.callTool({ name: 'akira_submit_exploration', arguments: { sessionId, repositoryId,
        exploration: {
          purpose: 'Expose the order through two interfaces', audience: 'Developers', durationSeconds: 10, overviewSeconds: 5,
          components: [{ id: 'api', label: 'HTTP API', files: ['README.md'] },
            { id: 'cli', label: 'Order CLI', files: ['README.md'] }],
          relationships: [], workflows: [{ id: workflowId, label: 'Read order', reason: 'Primary use case',
            actions: [{ kind: 'http', name: 'get-order' }, { kind: 'terminal', name: 'show-order' }] }],
          selectedWorkflowIds: [workflowId],
        },
      } });
      const { artifactId: explorationId } = artifactIdResult.parse(exploration.structuredContent);
      const noStoryboard = await client.callTool({
        name: 'akira_advance_session', arguments: { sessionId, phase: 'PLANNED' },
      });
      expect(noStoryboard.isError).toBe(true);
      const storyboard = await client.callTool({ name: 'akira_submit_storyboard', arguments: { sessionId, storyboard: {
        title: 'Display the demo order',
        explorationId,
        scenes: [
          { id: 'http-order', workflowId, title: 'HTTP lookup succeeds', durationSeconds: 1,
            checks: [{ type: 'value', kind: 'http', action: 'get-order', equals: 200 }] },
          { id: 'same-order', workflowId, title: 'The CLI displays the same order', durationSeconds: 1,
            checks: [{ type: 'shared_identifier',
              left: { kind: 'http', action: 'get-order', field: 'id' },
              right: { kind: 'terminal', action: 'show-order', field: 'id' } }] },
        ],
      } } });
      const { artifactId: storyboardId } = artifactIdResult.parse(storyboard.structuredContent);
      for (const phase of ['PLANNED', 'RECORDING']) {
        const step = await client.callTool({ name: 'akira_advance_session', arguments: {
          sessionId, phase, ...(phase === 'PLANNED' && { artifactId: storyboardId }),
        } });
        expect(step.structuredContent).toMatchObject({ phase });
      }
      const unknown = await client.callTool({
        name: 'akira_capture_http', arguments: { sessionId, action: 'unknown-route' },
      });
      expect(unknown.isError).toBe(true);

      const httpCapture = await client.callTool(request);
      const terminalCapture = await client.callTool({
        name: 'akira_capture_terminal', arguments: { sessionId, action: 'show-order' },
      });
      const httpEvidence = await client.callTool({ name: 'akira_get_artifact', arguments: {
        sessionId, ...artifactIdResult.parse(httpCapture.structuredContent),
      } });
      const terminalEvidence = await client.callTool({ name: 'akira_get_artifact', arguments: {
        sessionId, ...artifactIdResult.parse(terminalCapture.structuredContent),
      } });
      expect(requests).toBe(1);
      expect(httpEvidence.structuredContent).toMatchObject({ data: {
        kind: 'http', request: { method: 'GET', path }, status: 200, body: { id, itemCount },
      } });
      expect(terminalEvidence.structuredContent).toMatchObject({ data: {
        kind: 'terminal', exitCode: 0, stdout: { id, status: 'paid', itemCount }, stderrPresent: false,
      } });
      expect(JSON.stringify([httpEvidence, terminalEvidence])).not.toContain(privateValue);

      const { artifactId: httpId } = artifactIdResult.parse(httpCapture.structuredContent);
      const { artifactId: terminalId } = artifactIdResult.parse(terminalCapture.structuredContent);
      const ordinary = await client.callTool({ name: 'akira_save_artifact', arguments: {
        sessionId, label: 'Manually supplied notes', data: { kind: 'http', action: 'get-order', status: 200 },
      } });
      await client.callTool({ name: 'akira_advance_session', arguments: { sessionId, phase: 'VERIFYING' } });
      const verify = (artifactIds: string[]) => client.callTool({
        name: 'akira_verify_storyboard', arguments: { sessionId, artifactIds },
      });
      const enterEditing = (artifactId: string) => client.callTool({
        name: 'akira_advance_session', arguments: { sessionId, phase: 'EDITING', artifactId },
      });
      const forged = await verify([artifactIdResult.parse(ordinary.structuredContent).artifactId]);
      expect(forged.isError).toBe(true);
      const blocked = await verify([]);
      expect(blocked.structuredContent).toMatchObject({ outcome: 'blocked' });
      expect((await enterEditing(artifactIdResult.parse(blocked.structuredContent).artifactId)).isError).toBe(true);

      const partial = await verify([httpId]);
      expect(partial.structuredContent).toMatchObject({ outcome: 'partial' });
      const { artifactId: partialId } = artifactIdResult.parse(partial.structuredContent);
      const report = await client.callTool({ name: 'akira_get_artifact', arguments: { sessionId, artifactId: partialId } });
      expect(report.structuredContent).toMatchObject({ data: { scenes: [
        { id: 'http-order', verified: true, checks: [{ artifactIds: [httpId], observed: 200 }] },
        { id: 'same-order', verified: false },
      ] } });

      await client.callTool({ name: 'akira_advance_session', arguments: { sessionId, phase: 'RECORDING' } });
      await client.callTool({ name: 'akira_advance_session', arguments: { sessionId, phase: 'VERIFYING' } });
      expect((await enterEditing(partialId)).isError).toBe(true);
      const complete = await verify([httpId, terminalId]);
      expect(complete.structuredContent).toMatchObject({ outcome: 'complete' });
      const incompleteCoverage = await client.callTool({ name: 'akira_verify_storyboard', arguments: {
        sessionId, artifactIds: [httpId, terminalId], coverageGap: 'Queue processing was unavailable in this environment.',
      } });
      expect(incompleteCoverage.structuredContent).toMatchObject({ outcome: 'partial' });
      const { artifactId: verificationId } = artifactIdResult.parse(complete.structuredContent);
      expect((await enterEditing(verificationId)).structuredContent).toMatchObject({ phase: 'EDITING', verificationId });
      const bypass = await client.callTool({
        name: 'akira_advance_session', arguments: { sessionId, phase: 'RENDERING' },
      });
      expect(bypass.isError).toBe(true);
      const composition = await client.callTool({ name: 'akira_compose_demo', arguments: { sessionId } });
      const saved = await client.callTool({ name: 'akira_get_artifact', arguments: {
        sessionId, ...artifactIdResult.parse(composition.structuredContent),
      } });
      expect(saved.structuredContent).toMatchObject({ source: 'composition', data: {
        outcome: 'complete', verificationId, explorationId,
        overview: { durationInFrames: 120, components: [{ id: 'api' }, { id: 'cli' }] },
        scenes: [{ startFrame: 120 }, { startFrame: 144 }],
      } });
      const parent=compositionSchema.parse((saved.structuredContent as {data:unknown}).data);
      const parentId=artifactIdResult.parse(composition.structuredContent).artifactId;
      const edited=await client.callTool({name:'akira_edit_demo',arguments:{sessionId,compositionId:parentId,
        instruction:'Use a cream surface and call the first scene API inspection.',changes:[
          {type:'theme',theme:{surface:'#fffaf0'}},{type:'text',sceneId:parent.scenes[0].id,shotIndex:0,title:'API inspection'}]}});
      expect(edited.isError).not.toBe(true);
      expect(edited.structuredContent).toMatchObject({parentCompositionId:parentId});
      const revised=await client.callTool({name:'akira_get_artifact',arguments:{sessionId,...artifactIdResult.parse(edited.structuredContent)}});
      expect(revised.structuredContent).toMatchObject({source:'composition',data:{revision:{parentCompositionId:parentId},
        direction:{theme:{surface:'#fffaf0'}},scenes:[{shots:[{title:'API inspection'}]},{}]}});
      const unchanged=await client.callTool({name:'akira_get_artifact',arguments:{sessionId,artifactId:parentId}});
      expect(unchanged.structuredContent).toEqual(saved.structuredContent);
      const before=await client.callTool({name:'akira_get_session',arguments:{sessionId}});
      const rejected=await client.callTool({name:'akira_edit_demo',arguments:{sessionId,compositionId:parentId,instruction:'Edit a missing scene',changes:[{type:'text',sceneId:'missing',shotIndex:0,title:'Oops'}]}});
      expect(rejected.isError).toBe(true);
      const after=await client.callTool({name:'akira_get_session',arguments:{sessionId}});
      expect(after.structuredContent).toEqual(before.structuredContent);

    }, dataDir, profile, dataDir);
  } finally {
    httpServer.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('capture retries across server restarts never resend successful or ambiguous POSTs', {timeout:20_000}, async()=>{
  const directory=await mkdtemp(join(tmpdir(),'akira-post-recovery-'));
  let successful=0,ambiguous=0;
  const target=createServer((request,response)=>{
    if(request.url==='/ambiguous'){ambiguous++;request.socket.destroy();return;}
    successful++;response.writeHead(202,{'content-type':'application/json'}).end('{}');
  });
  const call=async(client:Client,name:string,args:Record<string,unknown>)=>{
    const result=await client.callTool({name:'akira_'+name,arguments:args});
    expect(result.isError).not.toBe(true);return result.structuredContent as Record<string,unknown>;
  };
  try {
    target.listen(0,'127.0.0.1');await once(target,'listening');
    const address=target.address();if(!address||typeof address==='string')throw new Error('Expected TCP listener');
    const profile=join(directory,'actions.json');
    await writeFile(profile,JSON.stringify({actions:Object.fromEntries(['submit','ambiguous'].map(name=>[name,{kind:'http',method:'POST',url:`http://127.0.0.1:${address.port}/${name}`,publicFields:{}}]))}));
    let sessionId:string,artifactId:unknown;
    await withServer(async client=>{
      sessionId=(await call(client,'create_session',{workflow:'Recover a POST'})).id as string;
      await call(client,'advance_session',{sessionId,phase:'EXPLORING'});
      const plan=await call(client,'submit_storyboard',{sessionId,storyboard:{title:'POST',scenes:[{id:'post',title:'POST',durationSeconds:3,checks:[{type:'value',kind:'http',action:'submit',equals:202}]}]}});
      await call(client,'advance_session',{sessionId,phase:'PLANNED',artifactId:plan.artifactId});
      await call(client,'advance_session',{sessionId,phase:'RECORDING'});
      artifactId=(await call(client,'capture_http',{sessionId,action:'submit'})).artifactId;
      const unknown=await client.callTool({name:'akira_capture_http',arguments:{sessionId,action:'ambiguous'}});expect(unknown.isError).toBe(true);
    },directory,profile);
    await withServer(async client=>{
      expect((await call(client,'capture_http',{sessionId,action:'submit'})).artifactId).toBe(artifactId);
      const unknown=await client.callTool({name:'akira_capture_http',arguments:{sessionId,action:'ambiguous'}});
      expect(unknown.isError).toBe(true);expect(JSON.stringify(unknown.content)).toContain('unknown');
      const recovery=await call(client,'get_recovery_state',{sessionId});
      expect(recovery.operations).toEqual(expect.arrayContaining([expect.objectContaining({action:'ambiguous',artifactId:null})]));
      const next=await call(client,'capture_http',{sessionId,action:'submit',operationKey:'intentional-second-order'});
      expect(next.artifactId).not.toBe(artifactId);
    },directory,profile);
    expect(successful).toBe(2);expect(ambiguous).toBe(1);
  }finally{target.close();await rm(directory,{recursive:true,force:true});}
});
