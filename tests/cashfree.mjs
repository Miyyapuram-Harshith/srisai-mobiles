import { build } from 'esbuild';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';

const bundle = await build({entryPoints:['functions/api/payments/[action].ts'],bundle:true,format:'esm',write:false});
const {onRequestPost} = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const db = new DatabaseSync(':memory:');
for (const file of ['migrations/0001_initial_schema','seed/0001_initial_data','migrations/0090_cashfree_sandbox','migrations/0091_coupons']) {
  db.exec(readFileSync('db/'+file+'.sql','utf8'));
}
const env = {CASHFREE_MODE:'sandbox',CASHFREE_APP_ID:'test',CASHFREE_SECRET_KEY:'test',
  DB:{prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args)})})}};
const id=crypto.randomUUID();
const input={id,cart:[{deviceId:'apple-iphone-15-pro-max',quantity:1}],pickup:true,paise:14890000};
const call=(action,body,headers={})=>onRequestPost({env,params:{action},request:new Request('https://example.org/api/payments/'+action,
  {method:'POST',headers:{origin:'https://example.org',...headers},body:JSON.stringify(body)})});
let amount=1;
globalThis.fetch=async(url,options)=>{
  assert.ok(url.startsWith('https://sandbox.cashfree.com/pg/orders'));
  if(options.method==='POST') assert.equal(options.headers['x-idempotency-key'],id);
  return Response.json({order_id:id,payment_session_id:'session',order_amount:amount,order_currency:'INR',order_status:'PAID'});
};
assert.equal((await call('create',input)).status,503);
env.CASHFREE_TEST_ENABLED='true';
assert.equal((await call('create',{...input,paise:1})).status,409);
for(let i=0;i<2;i++) assert.equal((await call('create',input)).status,200);
assert.equal((await call('verify',{id})).status,502);
const event={type:'PAYMENT_SUCCESS_WEBHOOK',data:{order:{order_id:id}}};
assert.equal((await call('webhook',event)).status,401);
amount=148900;
const ts=String(Date.now());
const signature=createHmac('sha256','test').update(ts+JSON.stringify(event)).digest('base64');
for(let i=0;i<2;i++) assert.equal((await call('webhook',event,{'x-webhook-timestamp':ts,'x-webhook-signature':signature})).status,200);
assert.equal((await (await call('verify',{id})).json()).data.paid,true);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cashfree_sandbox WHERE paid_at IS NOT NULL').get().n,1);
assert.equal(db.prepare('SELECT stock FROM products WHERE id=?').get(input.cart[0].deviceId).stock,5);

const old=String(Date.now()-600000);
const stale=createHmac('sha256','test').update(old+JSON.stringify(event)).digest('base64');
assert.equal((await call('webhook',event,{'x-webhook-timestamp':old,'x-webhook-signature':stale})).status,401);
db.exec("INSERT INTO flash_sales(id,product_id,start_time,end_time,discount_percentage) VALUES('active','apple-iphone-15-pro-max',datetime('now','-1 hour'),datetime('now','+1 hour'),10)");
const salePrice=Math.round(db.prepare("SELECT price FROM products WHERE id='apple-iphone-15-pro-max'").get().price*.9)*100;
assert.equal((await call('create',{...input,id:crypto.randomUUID(),paise:1})).status,409);
assert.equal((await call('create',{...input,paise:salePrice})).status,409);
console.log('Sandbox checkout checks passed');
const saleId=crypto.randomUUID();
globalThis.fetch=async(_,options)=>{
  assert.equal(JSON.parse(options.body).order_amount,salePrice/100);
  return Response.json({order_id:saleId,payment_session_id:'sale-session'});
};
assert.equal((await call('create',{...input,id:saleId,paise:salePrice})).status,200);

db.exec("INSERT INTO coupons(code,kind,value,minimum,cap,max_uses,expires_at,updated_by) VALUES('FLAT','fixed',50,100,0,1,unixepoch()+3600,'test')");
const withCoupon = {...input,id:crypto.randomUUID(),coupon:'FLAT',paise:salePrice-5000};
assert.equal((await call('create',{...withCoupon,coupon:'INVALID'})).status,409);
assert.equal((await call('create',{...withCoupon,paise:100})).status,409);
globalThis.fetch=async(_,options)=>{
  assert.equal(JSON.parse(options.body).order_amount,withCoupon.paise/100);
  return Response.json({order_id:withCoupon.id,payment_session_id:'coupon-session'});
};
assert.equal((await call('create',withCoupon)).status,200);
assert.equal(db.prepare('SELECT count(*) AS n FROM coupon_redemptions').get().n,0);
console.log('Sandbox coupon checks passed');
