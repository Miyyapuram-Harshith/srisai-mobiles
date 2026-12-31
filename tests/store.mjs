import { build } from 'esbuild';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

async function load(path) {
  const bundle = await build({entryPoints:[path],bundle:true,format:'esm',write:false});
  return import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
}
const db = new DatabaseSync(':memory:');
db.exec(readFileSync('db/migrations/0001_initial_schema.sql','utf8'));
db.exec("INSERT INTO products(id,brand,name,price,stock,category) VALUES('p','test','Phone',100,4,'phone')");
db.exec("INSERT INTO accessories(id,brand,name,price,stock) VALUES('a','test','Case',10,2)");
let beforeBatch;
const env = {DB:{
  prepare(sql){
    return {bind(...values){return {first:()=>db.prepare(sql).get(...values),execute:()=>db.prepare(sql).all(...values)}}};
  },
  batch(queries){
    beforeBatch?.();
    db.exec('BEGIN');
    try { queries.forEach(q=>q.execute()); db.exec('COMMIT'); }
    catch(err){db.exec('ROLLBACK'); throw err;}
  }
}};
const {onRequestPost} = await load('functions/api/orders/index.ts');
const id = () => 'SSM-ORD-'+crypto.randomUUID();
const order = {id:id(), customer_name:'Test',phone:'1234567890',address:{},payment_method:'cod',
  delivery_type:'store_pickup',payment_status:'paid',total:110,
  products:[{deviceId:'p',quantity:1,price:100},{deviceId:'a',quantity:1,price:10}]};
const submit = (props={})=>onRequestPost({env,request:
  new Request('https://store.test/api/orders',{method:'POST',body:JSON.stringify({...order,...props})})});
const stock = () => db.prepare('SELECT stock FROM products').get().stock;
assert.equal((await submit({total:1})).status,409);
assert.equal((await submit({products:[{deviceId:'p',quantity:-1}]})).status,400);
assert.equal((await submit()).status,201);
assert.equal(db.prepare('SELECT payment_status FROM orders').get().payment_status,'pending');
assert.equal((await submit()).status,409);
assert.equal(stock(),3);
assert.equal(db.prepare('SELECT stock FROM accessories').get().stock,1);
beforeBatch=()=>db.exec('UPDATE accessories SET stock=0');
assert.equal((await submit({id:id()})).status,409);
assert.equal(stock(),3);
assert.equal(db.prepare('SELECT count(*) AS n FROM orders').get().n,1);
beforeBatch=null;
db.exec("INSERT INTO flash_sales(id,product_id,start_time,end_time,discount_percentage,stock_limit) VALUES('sale','p',datetime('now','-1 hour'),datetime('now','+1 hour'),10,1)");
assert.equal((await submit({id:id(),products:[{deviceId:'p',price:90,quantity:1}],total:90})).status,201);
assert.equal(db.prepare('SELECT sold_count FROM flash_sales').get().sold_count,1);
const {onRequest} = await load('functions/_middleware.ts');
const request = new Request('https://store.test/api/orders',{method:'POST',headers:{origin:'https://other.test'}});
assert.equal((await onRequest({request})).status,403);
const response = await onRequest({request:new Request(request.url),next:()=>Response.json([])});
assert.equal(response.headers.get('cache-control'),'private, no-store');
const {escapeHtml, escapeCsv} = await load('src/utils/escapeHtml.ts');
assert.equal(escapeCsv('=1+2'), `"'=1+2"`);
assert.equal(escapeHtml('<test>&'),'&lt;test&gt;&amp;');
console.log('Store checkout, rollback, middleware and escaping checks passed');
