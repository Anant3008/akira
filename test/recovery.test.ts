import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {expect,test} from 'vitest';
import {SessionStore} from '../src/session-store.js';

function setup() {
 const root=mkdtempSync(join(tmpdir(),'akira-recovery-')),store=new SessionStore(root);
 const id=store.create('Recovery',3600).id;store.advance(id,'EXPLORING');
 const storyboardId=store.saveArtifact(id,'Plan',{}, {source:'storyboard'});
 store.advance(id,'PLANNED',storyboardId);store.advance(id,'RECORDING');
 return {root,store,id,storyboardId};
}
function rendering(context:ReturnType<typeof setup>) {
 const {store,id,storyboardId}=context;store.advance(id,'VERIFYING');
 const verificationId=store.saveArtifact(id,'Verified',{outcome:'complete',storyboardId,recordingAttempt:1},{source:'verification'});
 store.advance(id,'EDITING',verificationId);
 const compositionId=store.saveArtifact(id,'Composition',{storyboardId,verificationId},{source:'composition'});
 store.beginRender(id,compositionId);return compositionId;
}
test('a persisted capture claim prevents replay after restart and concurrent claims',()=>{
 const c=setup();try {
  expect(c.store.claimCapture(c.id,'http:submit','http','submit')).toBeNull();
  const reopened=new SessionStore(c.root);
  expect(()=>reopened.claimCapture(c.id,'http:submit','http','submit')).toThrow('unknown');
 }finally{rmSync(c.root,{recursive:true,force:true});}
});
test('saved evidence is reused and key reuse cannot change the capture intent',()=>{
 const c=setup();try {
  c.store.claimCapture(c.id,'submit','http','submit');
  const artifactId=c.store.saveArtifact(c.id,'submit',{kind:'http',action:'submit',operationKey:'submit',recordingAttempt:1,storyboardId:c.storyboardId},{source:'capture',operationKey:'submit',recordingAttempt:1});
  const reopened=new SessionStore(c.root);
  expect(reopened.claimCapture(c.id,'submit','http','submit')).toBe(artifactId);
  expect(()=>reopened.claimCapture(c.id,'submit','http','other')).toThrow('different');
 }finally{rmSync(c.root,{recursive:true,force:true});}
});
test('capture reconciliation repairs a crash between artifact rename and DB commit',()=>{
 const c=setup();try {
  c.store.claimCapture(c.id,'submit','http','submit');
  const artifactId=c.store.saveArtifact(c.id,'submit',{kind:'http',action:'submit',operationKey:'submit',recordingAttempt:1,storyboardId:c.storyboardId},{source:'capture'});
  expect(new SessionStore(c.root).claimCapture(c.id,'submit','http','submit')).toBe(artifactId);
 }finally{rmSync(c.root,{recursive:true,force:true});}
});
test('expired render workers are fenced and a ready export survives restart',()=>{
 const c=setup();try {
  const compositionId=rendering(c),owner=c.store.claimRender(c.id,compositionId);
  expect(()=>new SessionStore(c.root).claimRender(c.id,compositionId)).toThrow('another worker');
  const db=new DatabaseSync(join(c.root,'sessions.sqlite'));
  db.prepare('UPDATE render_leases SET expiresAt = 0 WHERE sessionId = ?').run(c.id);db.close();
  const reopened=new SessionStore(c.root),newOwner=reopened.claimRender(c.id,compositionId);
  expect(()=>c.store.renewRender(c.id,owner)).toThrow('ownership');
  const stage=join(c.root,'stage');mkdirSync(stage);writeFileSync(join(stage,'demo.mp4'),'rendered');
  expect(()=>c.store.checkpointRender(c.id,compositionId,owner,stage)).toThrow('ownership');
  const checkpoint=reopened.checkpointRender(c.id,compositionId,newOwner,stage);
  reopened.releaseRender(c.id,newOwner);
  const recovered=new SessionStore(c.root),recoveredOwner=recovered.claimRender(c.id,compositionId);
  expect(recovered.renderRecovery(c.id).checkpointAvailable).toBe(true);
  recovered.finishRender(c.id,compositionId,checkpoint,recoveredOwner);
  expect(recovered.get(c.id).status).toBe('completed');
  expect(recovered.beginRender(c.id,compositionId).status).toBe('completed');
 }finally{rmSync(c.root,{recursive:true,force:true});}
});
test('an export renamed before the completion transaction is recovered without rendering',()=>{
 const c=setup();try {
  const compositionId=rendering(c),owner=c.store.claimRender(c.id,compositionId);
  const stage=join(c.root,'stage');mkdirSync(stage);writeFileSync(join(stage,'demo.mp4'),'rendered');
  const checkpoint=c.store.checkpointRender(c.id,compositionId,owner,stage);
  const destination=c.store.exportPath(c.id,compositionId);renameSync(checkpoint,destination);
  const recovered=new SessionStore(c.root);
  expect(recovered.finishRender(c.id,compositionId)).toBe(destination);
  expect(recovered.get(c.id).status).toBe('completed');
 }finally{rmSync(c.root,{recursive:true,force:true});}
});
test('explicit recovery extends an expired deadline but preserves cancellation',()=>{
 const c=setup();try {
  const db=new DatabaseSync(join(c.root,'sessions.sqlite'));db.prepare('UPDATE sessions SET deadlineAt = 0 WHERE id = ?').run(c.id);db.close();
  const reopened=new SessionStore(c.root);
  expect(reopened.resume(c.id,60)).toMatchObject({status:'active',phase:'RECORDING',storyboardId:c.storyboardId});
  reopened.cancel(c.id);expect(()=>reopened.resume(c.id,60)).toThrow('timed-out');
 }finally{rmSync(c.root,{recursive:true,force:true});}
});

test('SIGKILL after a POST leaves a durable claim that prevents a second POST', {timeout:15_000},async()=>{
 const c=setup();let requests=0;
 const target=createServer((_request,response)=>{requests++;response.writeHead(202).end('{}');});
 try {
  target.listen(0,'127.0.0.1');await once(target,'listening');
  const address=target.address();if(!address||typeof address==='string')throw new Error('Expected TCP listener');
  const moduleUrl=new URL('../dist/session-store.js',import.meta.url).href;
  const script=`import {SessionStore} from ${JSON.stringify(moduleUrl)};
    const store=new SessionStore(process.argv[1]);store.claimCapture(process.argv[2],'submit','http','submit');
    const response=await fetch(process.argv[3],{method:'POST'});await response.text();process.kill(process.pid,'SIGKILL');`;
  await expect(promisify(execFile)(process.execPath,['--input-type=module','-e',script,c.root,c.id,`http://127.0.0.1:${address.port}/`])).rejects.toMatchObject({signal:'SIGKILL'});
  expect(requests).toBe(1);
  expect(()=>new SessionStore(c.root).claimCapture(c.id,'submit','http','submit')).toThrow('unknown');
  expect(requests).toBe(1);
 }finally{target.close();rmSync(c.root,{recursive:true,force:true});}
});

test('renderDemo publishes a finished checkpoint on restart without launching a renderer',async()=>{
 const c=setup();
 try {
  const {composeDemo}=await import('../src/composition.js');
  const {storyboardSchema,verifyStoryboard}=await import('../src/storyboard.js');
  const {renderDemo,exportFiles}=await import('../src/render.js');
  const plan=storyboardSchema.parse({title:'Recovery',scenes:[{id:'api',title:'API',durationSeconds:3,checks:[{type:'value',kind:'http',action:'lookup',equals:200}]}]});
  const data={kind:'http',action:'lookup',status:200,body:{},identifiers:{},storyboardId:c.storyboardId};
  const captureId=c.store.saveArtifact(c.id,'Capture',data,{source:'capture'}),captures=[{id:captureId,data}];
  c.store.advance(c.id,'VERIFYING');const report={...verifyStoryboard(plan,captures),storyboardId:c.storyboardId,recordingAttempt:1};
  const verificationId=c.store.saveArtifact(c.id,'Verification',report,{source:'verification'});c.store.advance(c.id,'EDITING',verificationId);
  const composition=composeDemo(c.storyboardId,verificationId,plan,report,undefined,captures);
  const compositionId=c.store.saveArtifact(c.id,'Composition',composition,{source:'composition'});c.store.beginRender(c.id,compositionId);
  const owner=c.store.claimRender(c.id,compositionId),stage=join(c.root,'stage');mkdirSync(stage);
  for(const name of exportFiles)writeFileSync(join(stage,name),'checkpoint sentinel');
  c.store.checkpointRender(c.id,compositionId,owner,stage);c.store.releaseRender(c.id,owner);
  const reopened=new SessionStore(c.root),result=await renderDemo(reopened,c.id,compositionId,new AbortController().signal);
  expect(result.files).toEqual(exportFiles);expect(reopened.get(c.id).status).toBe('completed');
  expect(await renderDemo(reopened,c.id,compositionId,new AbortController().signal)).toEqual(result);
 }finally{rmSync(c.root,{recursive:true,force:true});}
});
