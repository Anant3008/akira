import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { loadCaptureProfile } from '../src/capture.js';

const browser = (requests: unknown[]) => ({kind:'browser',url:'http://127.0.0.1:43142/',region:'#app',fields:{},publicFields:{},requests});
const request = {action:'submit',method:'POST',path:'/orders/demo'};
function profile(actions: Record<string,unknown>) {
  const directory=mkdtempSync(join(tmpdir(),'akira-profile-'));
  try {
    const path=join(directory,'actions.json');writeFileSync(path,JSON.stringify({actions}));
    return loadCaptureProfile(path).list();
  } finally {rmSync(directory,{recursive:true,force:true});}
}
test('browser aliases have exactly one request owner',()=>{
  expect(()=>profile({first:browser([request]),second:browser([request])})).toThrow();
  expect(()=>profile({first:browser([request,{...request,path:'/orders/other'}])})).toThrow();
});
test('browser aliases cannot shadow configured actions',()=>{
  expect(()=>profile({first:browser([request]),submit:{kind:'http',url:'http://127.0.0.1:43142/orders/demo',publicFields:{}}})).toThrow();
});
test('distinct browser aliases remain discoverable',()=>{
  expect(profile({first:browser([request,{...request,action:'lookup',method:'GET'}])})).toEqual([
    {name:'first',kind:'browser'}, {name:'submit',kind:'http',viaBrowser:'first'}, {name:'lookup',kind:'http',viaBrowser:'first'},
  ]);
});
