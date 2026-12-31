import { build } from 'esbuild';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

async function load(path) {
  const bundle = await build({entryPoints:[path],bundle:true,format:'esm',write:false});
  return import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
}
const db = new DatabaseSync(':memory:');
for (const file of ['0001_initial_schema','0091_coupons','0091_coupons']) {
  db.exec(readFileSync('db/migrations/'+file+'.sql','utf8'));
}
db.exec("INSERT INTO products(id,brand,name,price,stock,category) VALUES('p','test','Phone',100,10,'phone')");
let beforeBatch;
const env = {
  COUPON_ACCESS_ISSUER:'https://test.cloudflareaccess.com',
  COUPON_ACCESS_AUD:'test-app', COUPON_SUPERADMIN_EMAIL:'owner@example.test',
  DB:{
    prepare(sql){
      const statement = (...args) => ({
        bind:statement, first:()=>db.prepare(sql).get(...args),
        all:()=>({results:db.prepare(sql).all(...args)}), run:()=>({meta:db.prepare(sql).run(...args)})
      });
      return statement();
    },
    batch(statements) {
      beforeBatch?.();
      db.exec('BEGIN');
      try { statements.forEach(q=>q.all()); db.exec('COMMIT'); }
      catch(err) { db.exec('ROLLBACK'); throw err; }
    }
  }
};
const now = Math.floor(Date.now()/1000);
const origin = 'https://store.test';
const {publicKey,privateKey} = await generateKeyPair('RS256');
const key = {...await exportJWK(publicKey),kid:'test',alg:'RS256'};
globalThis.fetch = async url => {
  assert.equal(String(url),env.COUPON_ACCESS_ISSUER+'/cdn-cgi/access/certs');
  return Response.json({keys:[key]});
};
const sign = (claims={}, signer=privateKey) => new SignJWT({
  type:'app',sub:'owner',email:env.COUPON_SUPERADMIN_EMAIL,iss:env.COUPON_ACCESS_ISSUER,
  aud:env.COUPON_ACCESS_AUD,iat:now,exp:now+600,...claims
}).setProtectedHeader({alg:'RS256',kid:'test'}).sign(signer);
const token = await sign();
const admin = await load('functions/api/admin/coupons.ts');
function manage(body, jwt=token, headers={}, config=env) {
  return admin.onRequest({env:config,request:new Request(origin+'/api/admin/coupons',{
    method:body?'POST':'GET',body:JSON.stringify(body),headers:{
      'content-type':'application/json',origin,'Cf-Access-Jwt-Assertion':jwt,...headers
    }
  })});
}
const create = {action:'create',code:'test10',kind:'percent',value:10,minimum:100,cap:8,max_uses:1,expires_at:now+3600};
for (const jwt of ['', 'invalid', await sign({email:'staff@example.test'}), await sign({aud:'other'}),
    await sign({iss:'https://other.test'}),await sign({exp:now-5}),await sign({type:'org'}),
    await sign({}, (await generateKeyPair('RS256')).privateKey)]) {
  assert.equal((await manage(undefined,jwt)).status,403);
  assert.equal((await manage({...create,role:'super_admin'},jwt)).status,403);
}
assert.equal((await manage(create,token,{origin:'https://other.test'})).status,403);
assert.equal((await manage(create,token,{'content-type':'text/plain'})).status,403);
assert.equal((await manage(create,token,{}, {DB:env.DB})).status,403);
for (const change of [{value:100},{minimum:-5},{value:1.1},{code:'bad code'},{code:'ßßßß'},
  {max_uses:0},{expires_at:now-1},{kind:'other'},{cap:-1},{action:'delete'}]) {
  assert.equal((await manage({...create,...change})).status,400);
}
assert.equal((await manage(create)).status,201);
assert.equal((await manage({...create,code:'TEST10'})).status,409);
const toggle = {action:'setEnabled',code:'TEST10',enabled:false,revision:1};
assert.equal((await manage(toggle)).status,200);
assert.equal((await manage(toggle)).status,409);
const quotes = await load('functions/api/coupons/quote.ts');
const cart = [{deviceId:'p',price:100,quantity:1}];
const quote = (code,lines=cart) => quotes.onRequestPost({env,request:new Request(origin+'/api/coupons/quote',
  {method:'POST',body:JSON.stringify({code,cart:lines,subtotal:999999})})});
assert.equal((await quote('TEST10')).status,409);
assert.equal((await manage({...toggle,enabled:true,revision:2})).status,200);
assert.equal(db.prepare('SELECT count(*) n FROM coupon_events WHERE actor=?').get(env.COUPON_SUPERADMIN_EMAIL).n,3);
assert.deepEqual((await (await quote(' test10 ',[{...cart[0],price:1}])).json()).data,
  {code:'TEST10',subtotal:100,discount:8,freeShipping:false});
assert.equal((await quote('TEST10',[{...cart[0],quantity:11}])).status,409);
const {onRequestPost} = await load('functions/api/orders/index.ts');
const submit = (props={})=>onRequestPost({env,request:new Request(origin+'/api/orders',{method:'POST',
  body:JSON.stringify({id:'SSM-ORD-'+crypto.randomUUID(),customer_name:'Test',phone:'1234567890',
    address:{pincode:'500001'},payment_method:'cod',delivery_type:'store_pickup',
    coupon:'TEST10',products:cart,total:92,...props})})});
assert.equal((await submit({total:1,discount:99})).status,409);
assert.equal((await submit({coupon:['TEST10']})).status,409);
assert.equal((await submit({coupon:'SAI10',total:90})).status,409);
assert.equal((await submit({discount:99})).status,201);
assert.equal(db.prepare('SELECT discount FROM orders').get().discount,8);
assert.equal((await submit()).status,409);
assert.equal((await quote('TEST10')).status,409);
assert.equal((await (await manage()).json()).data[0].used,1);
const fixed = {...create,kind:'fixed',code:'FLAT',value:25,cap:0};
assert.equal((await manage(fixed)).status,201);
const flatOrder = {coupon:'flat',total:75};
beforeBatch=()=>db.exec("INSERT INTO coupon_redemptions(order_id,code,savings) VALUES('other','FLAT',25)");
assert.equal((await submit(flatOrder)).status,409);
beforeBatch=null;
assert.equal(db.prepare('SELECT count(*) n FROM orders').get().n,1);
assert.equal(db.prepare('SELECT stock FROM products').get().stock,9);
assert.equal((await manage({...fixed,code:'HOLD'})).status,201);
beforeBatch=()=>db.exec("UPDATE coupons SET enabled=0,revision=revision+1 WHERE code='HOLD'");
assert.equal((await submit({...flatOrder,coupon:'HOLD'})).status,409);
beforeBatch=null;
assert.equal(db.prepare('SELECT stock FROM products').get().stock,9);
assert.equal((await manage({...fixed,code:'MORE',minimum:101})).status,201);
assert.equal((await quote('MORE')).status,409);
assert.equal((await manage({...fixed,code:'FREE',value:100})).status,201);
assert.equal((await quote('FREE')).status,409);
assert.equal((await manage({...fixed,code:'SHIP',kind:'shipping',value:0})).status,201);
assert.equal((await submit({coupon:'SHIP',total:100})).status,409);
assert.equal((await submit({coupon:'SHIP',total:100,delivery_type:'home_delivery'})).status,201);
assert.equal(db.prepare("SELECT savings FROM coupon_redemptions WHERE code='SHIP'").get().savings,49);
db.exec("INSERT INTO coupons(code,kind,value,cap,minimum,max_uses,starts_at,expires_at,updated_by) VALUES('PAST','fixed',10,0,0,1,1,2,'test')");
assert.equal((await quote('PAST')).status,409);
const {guard}=await load('functions/_shared/guard.ts');
const request = new Request(origin+'/api/coupons/quote',{method:'POST'});
assert.equal((await guard(request,{})).status,503);
assert.equal((await guard(request,{CHECKOUT_LIMIT:{limit:async()=>({success:false})}})).status,429);
console.log('Coupon permissions, pricing, usage limits and rollback checks passed');
