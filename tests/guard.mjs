import {build} from 'esbuild';
import assert from 'node:assert/strict';

async function load(entry) {
  const result=await build({entryPoints:[entry],bundle:true,format:'esm',write:false});
  return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
}
const {guard}=await load('functions/_shared/guard.ts');
const checkout=new Request('https://store.test/api/orders',{method:'POST',headers:{'X-Turnstile-Token':'test'}});
const env={TURNSTILE_SECRET:'test',TURNSTILE_SITE_KEY:'site'};
assert.equal((await guard(checkout,{...env,CHECKOUT_LIMIT:{limit:async()=>({success:false})}})).status,429);
assert.equal((await guard(new Request(checkout.url,{method:'POST'}),env)).status,403);
for (const [hostname,action,ok] of [['other.test','checkout',false],['store.test','login',false],['store.test','checkout',true]]) {
  globalThis.fetch=async()=>Response.json({success:true,hostname,action});
  assert.equal((await guard(checkout,env))?.status,ok?undefined:403);
}
const audit=await load('functions/api/audit-logs/index.ts');
assert.equal((await audit.onRequestDelete()).status,405);
const media=await load('functions/api/storage/[[key]].ts');
assert.equal((await media.onRequestGet({env:{STORAGE:{}},params:{key:['private','file.jpg']}})).status,400);
console.log('Rate limiting, checkout verification, audit and media checks passed');
