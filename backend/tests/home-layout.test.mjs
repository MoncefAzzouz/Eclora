import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {prisma} from '../dist/lib/prisma.js';
import {homeSectionsRouter} from '../dist/routes/content.js';
import {requireAdmin,signToken} from '../dist/middleware/auth.js';
import {errorHandler} from '../dist/middleware/error.js';
import {homeLayout} from '../dist/lib/home-layout.js';
test('home layout preserves banner positions and reconciles added, deleted and hidden sections',()=>{
 assert.deepEqual(homeLayout({},['one','two']),['hero','dual','brands','distributors','section:one','middle','section:two']);
 assert.deepEqual(homeLayout({homepageOrder:['middle','section:two','deleted','hero','hero']},['one','two','new']),['middle','section:two','hero','dual','brands','distributors','section:one','section:new']);
});
test('layout saves only known unique blocks and preserves other page settings',async()=>{
 let settings={id:1,pages:{contact:{phone:'123'},about:{title:'About'}},payCod:true};
 const originals={upsert:prisma.storeSettings.upsert,find:prisma.storeSettings.findUniqueOrThrow,update:prisma.storeSettings.update,sections:prisma.homeSection.findMany,transaction:prisma.$transaction,user:prisma.adminUser.findUnique};
 prisma.storeSettings.upsert=async()=>settings;prisma.storeSettings.findUniqueOrThrow=async()=>settings;prisma.storeSettings.update=async({data})=>settings={...settings,...data};prisma.homeSection.findMany=async()=>[{id:'one'}];prisma.$transaction=async fn=>fn(prisma);prisma.adminUser.findUnique=async()=>({id:'owner',role:'OWNER',isActive:true});
 const app=express();app.use(express.json());app.use('/sections',requireAdmin,homeSectionsRouter);app.use(errorHandler);const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/sections/layout`;const headers={Authorization:`Bearer ${signToken({id:'owner'})}`,'Content-Type':'application/json'};
 try{const order=['middle','section:one','hero','dual','brands','distributors'];assert.equal((await fetch(base,{method:'PUT',headers,body:JSON.stringify(order)})).status,200);assert.deepEqual(await (await fetch(base,{headers})).json(),order);assert.equal(settings.pages.contact.phone,'123');assert.equal(settings.payCod,true);for(const body of [['hero','hero'],['invented']])assert.equal((await fetch(base,{method:'PUT',headers,body:JSON.stringify(body)})).status,400);assert.equal((await fetch(base,{method:'PUT',headers:{'Content-Type':'application/json'},body:'[]'})).status,401);
 }finally{server.close();prisma.storeSettings.upsert=originals.upsert;prisma.storeSettings.findUniqueOrThrow=originals.find;prisma.storeSettings.update=originals.update;prisma.homeSection.findMany=originals.sections;prisma.$transaction=originals.transaction;prisma.adminUser.findUnique=originals.user;}
});
