import 'dotenv/config';
import {prisma} from '../lib/prisma.js';
// One-time import of the two previously hardcoded cards; never run on startup.
const cards=[
 {id:'legacy-middle-fragrance',title:"Plus qu'un parfum, une émotion",description:'Senteurs fruitées, florales ou chaleureuses à votre image.',imageUrl:'/images/image copy 13.png',link:'/shop/parfum'},
 {id:'legacy-middle-erborian',title:'Avant-première Erborian',description:'Triple Care BB Milk. Testez ce soin 3-en-1 : sérum, hydratant et base de teint.',imageUrl:'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=800&q=85',link:'/shop/soin'},
];
const result=await prisma.$transaction(async tx=>{
 const existing=await tx.banner.findMany({where:{placement:'PROMO_MIDDLE'}});
 if(existing.length)return {imported:false,reason:'Existing Promo milieu banners preserved',ids:existing.map(b=>b.id)};
 const created=[];
 for(const [index,card] of cards.entries())created.push(await tx.banner.create({data:{...card,placement:'PROMO_MIDDLE',buttonText:'Découvrir',position:index+1,isActive:true}}));
 return {imported:true,ids:created.map(b=>b.id)};
});
console.log(JSON.stringify(result));await prisma.$disconnect();
