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

const config = await load('functions/api/checkout-config.ts');
const sandbox = { CASHFREE_MODE:'sandbox', CASHFREE_TEST_ENABLED:'true',
  CASHFREE_APP_ID:'test-id', CASHFREE_SECRET_KEY:'test-secret' };
for (const [settings, enabled] of [
  [{}, false], [sandbox, true], [{...sandbox,CASHFREE_SECRET_KEY:''},false],
  [{...sandbox,CASHFREE_MODE:'production'},false], [{...sandbox,CASHFREE_TEST_ENABLED:'false'},false]
]) {
  const result = await config.onRequestGet({env:settings}).json();
  assert.deepEqual(result.data,{siteKey:null,sandboxEnabled:enabled});
}
console.log('Checkout method visibility checks passed');
