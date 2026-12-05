import {test} from 'node:test';import assert from 'node:assert/strict';import express from 'express';import {prisma} from '../dist/lib/prisma.js';import {shopRouter} from '../dist/routes/storefront.js';import {errorHandler} from '../dist/middleware/error.js';
test('catalogue pagination bounds cards, preserves total, and counts brands across all pages',async(t)=>{
 const previousSettings = prisma.storeSettings.upsert; prisma.storeSettings.upsert = async () => ({ reductions: {} }); t.after(() => { prisma.storeSettings.upsert = previousSettings; });
 const fixture=Array.from({length:49},(_,i)=>({id:String(i),slug:String(i),name:'Product '+i,price:i*100,stock:i%2,shades:[],createdAt:new Date(0),updatedAt:new Date(0),brand:{name:i<30?'Brand A':'Brand B',slug:i<30?'a':'b'},category:{name:'Care',slug:'care'}}));
 const originals={count:prisma.product.count,find:prisma.product.findMany};const calls=[];
 const filtered=w=>fixture.filter(p=>(!w.brand||w.brand.slug.in.includes(p.brand.slug))&&(!w.stock||p.stock>0)&&(!w.price||(!(w.price.gte>p.price)&&!(w.price.lte<p.price))));
 prisma.product.count=async({where})=>filtered(where).length;prisma.product.findMany=async args=>{calls.push(args);const rows=filtered(args.where);if(args.select)return rows.map(p=>({brand:p.brand}));if(args.orderBy[0].price==='desc')rows.reverse();return rows.slice(args.skip,args.skip+args.take);};
 const app=express();app.use(shopRouter);app.use(errorHandler);const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/products`;
 try{const first=await(await fetch(base+'?limit=24')).json(),second=await(await fetch(base+'?limit=24&offset=24')).json();assert.equal(first.total,49);assert.equal(first.products.length,24);assert.equal(second.products.length,24);assert.equal(second.products[0].id,'24');assert.equal(first.products.some(p=>second.products.some(q=>q.id===p.id)),false);
 const facets=await(await fetch(base+'?facets=1&limit=1')).json();assert.deepEqual(facets.brands,[{slug:'a',name:'Brand A',count:30},{slug:'b',name:'Brand B',count:19}]);assert.equal(facets.products.length,1);
 const filteredPage=await(await fetch(base+'?limit=24&brand=b&minPrice=3500&inStock=1&sort=price-desc')).json();assert.equal(filteredPage.total,7);assert.equal(filteredPage.products[0].price,4700);assert(calls.some(a=>a.orderBy?.[1]?.id==='asc'));
 for(const q of ['limit=501','offset=-1','facets=bad'])assert.equal((await fetch(base+'?'+q)).status,400);
 }finally{server.close();prisma.product.count=originals.count;prisma.product.findMany=originals.find;}
});
