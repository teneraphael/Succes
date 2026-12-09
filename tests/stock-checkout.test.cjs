const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

function load(file,mocks={}) {
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
  }).outputText,{exports,require:n=>mocks[n]??require(n),console:{error(){}}});
  return exports;
}
const options=load('src/lib/product-options.ts');
const whatsapp=load('src/lib/whatsapp-order.ts',{'./product-options':options});
const ref='DC-123456-ABCDEF123456';
function harness(user={id:'buyer',displayName:'Client'}) {
  let posts={p:{id:'p',userId:'seller',user:{id:'seller',displayName:'Boutique'},content:'PRODUIT : Chaussures',price:5000,stock:80,variants:[
    {id:'black',combinations:{Couleur:'Noir',Pointure:'42'},price:5000,stock:50},
    {id:'white',combinations:{Couleur:'Blanc',Pointure:'43'},price:6500,stock:30},
  ]},plain:{id:'plain',userId:'seller',user:{id:'seller',displayName:'Boutique'},content:'PRODUIT : Sac',price:2000,stock:7,variants:[]}};
  let orders={};
  let queue=Promise.resolve();
  const tx={
    post:{findUnique:async({where})=>structuredClone(posts[where.id]??null),
      findUniqueOrThrow:async({where})=>structuredClone(posts[where.id]),
      updateMany:async({where,data})=>{
        const p=posts[where.id];if(!p||p.stock<(where.stock?.gte??0))return{count:0};
        p.stock-=data.stock.decrement;return{count:1};},
      update:async({where,data})=>Object.assign(posts[where.id],data)},
    productVariant:{updateMany:async({where,data})=>{
      const v=posts[where.postId].variants.find(v=>v.id===where.id);if(!v||v.stock<where.stock.gte)return{count:0};
      v.stock-=data.stock.decrement;return{count:1};}},
    order:{create:async({data})=>{if(orders[data.id])throw Error('duplicate');
      orders[data.id]={...data,items:structuredClone(data.items.create)};return {id:data.id};}}
  };
  const prisma={$transaction:fn=>{
    const current=queue.then(async()=>{
      const backup=structuredClone({posts,orders});
      try{return await fn(tx)}catch(e){posts=backup.posts;orders=backup.orders;throw e}
    });queue=current.catch(()=>{});return current;
  },order:{findMany:async({where})=>where.id.in.filter(id=>orders[id]?.userId===where.userId).map(id=>({...structuredClone(orders[id]),post:structuredClone(posts[orders[id].postId])}))}};
  const actions=load('src/actions/order.ts',{'@/auth':{validateRequest:async()=>({user})},'@/lib/prisma':{__esModule:true,default:prisma},'next/cache':{revalidatePath(){}},'@/lib/product-options':options,'@/lib/whatsapp-order':whatsapp});
  return {submit:actions.submitWhatsAppOrder,posts:()=>posts,orders:()=>Object.values(orders)};
}
const black={postId:'p',variantId:'black',quantity:10,price:5000};
const white={postId:'p',variantId:'white',quantity:3,price:6500};

test('10 ordered from 50 leaves 40, other variant unchanged and global stock 80 to 70',async()=>{
  const h=harness();
  const r=await h.submit(ref,[black]);
  assert.equal(r.success,true);
  assert.equal(h.posts().p.variants[0].stock,40);
  assert.equal(h.posts().p.variants[1].stock,30);
  assert.equal(h.posts().p.stock,70);
  assert.equal(r.stocks[0].stock,70);
  const url=new URL(r.url);
  assert.equal(url.pathname,'/237687305263');
  assert.match(url.searchParams.get('text'),/Noir · Pointure : 42/);
  assert.match(url.searchParams.get('text'),/Quantité : 10/);
  assert.equal(h.orders()[0].status,'PENDING');
  assert.equal(h.orders()[0].paymentMethod,'WHATSAPP');
  const retry=await h.submit(ref,[black]);
  assert.equal(retry.success,true);
  assert.equal(h.posts().p.stock,70);
  assert.equal(h.orders().length,1);
});

test('cart reserves each exact variant and normal stock in one transaction',async()=>{
  const h=harness();
  const r=await h.submit(ref,[black,white,{postId:'plain',variantId:null,quantity:2,price:2000}]);
  assert.equal(r.success,true);
  assert.equal(h.posts().p.stock,67);
  assert.equal(h.posts().p.variants[0].stock,40);
  assert.equal(h.posts().p.variants[1].stock,27);
  assert.equal(h.posts().plain.stock,5);
  assert.equal(h.orders().length,2);
});

test('concurrent orders cannot oversell and stale or invalid orders never reduce stock',async()=>{
  const h=harness();
  const [a,b]=await Promise.all([h.submit(ref,[{...black,quantity:30}]),h.submit(ref+'B',[{...black,quantity:30}])]);
  assert.equal([a,b].filter(x=>x.success).length,1);
  assert.equal(h.posts().p.variants[0].stock,20);
  assert.equal(h.posts().p.stock,50);
  const r=await h.submit(ref+'C',[white,{...black,quantity:21}]);
  assert.equal(r.success,false);assert.equal(h.posts().p.variants[1].stock,30);assert.equal(h.posts().p.stock,50);
  for(const line of [{...black,price:1},{...black,variantId:'fake'},{...black,variantId:null},{...black,quantity:0}]){
    assert.equal((await h.submit(ref+'D',[line])).success,false);
  }
  assert.equal(h.posts().p.stock,50);
});

test('double-click same reference reserves only once and guests cannot alter inventory',async()=>{
  const h=harness();
  const [a,b]=await Promise.all([h.submit(ref,[black]),h.submit(ref,[black])]);
  assert.equal(a.success,true);assert.equal(b.success,true);
  assert.equal(h.posts().p.stock,70);
  assert.equal(h.orders().length,1);
  assert.equal((await h.submit(ref,[white])).success,false);
  const guest=harness(null);assert.equal((await guest.submit(ref,[black])).success,false);assert.equal(guest.posts().p.stock,80);
});

test('refresh updates exact variant and global stock in cached feeds and gallery',()=>{
  const {updateStockCache}=load('src/components/commerce/use-stock-checkout.ts',{
    '@tanstack/react-query':{},'next/navigation':{},'@/actions/order':{},'@/lib/whatsapp-order':whatsapp,
  });
  const post={id:'p',stock:80,variants:[{id:'black',stock:50,price:5000},{id:'white',stock:30,price:6500}]};
  const stocks=[{postId:'p',stock:70,variants:[{id:'black',stock:40},{id:'white',stock:30}]}];
  const data={pages:[{posts:[post,{id:'other',stock:9}]}]};
  const result=updateStockCache(data,stocks);
  assert.equal(result.pages[0].posts[0].stock,70);
  assert.equal(result.pages[0].posts[0].variants[0].stock,40);
  assert.equal(result.pages[0].posts[0].variants[1].stock,30);
  assert.equal(result.pages[0].posts[1].stock,9);
  assert.equal(updateStockCache(post,stocks).stock,70);
});

test('seller minimum is enforced for each exact variant and ordinary products before stock reservation',async()=>{
  const h=harness();
  h.posts().p.content=options.withMinimumOrderQuantity(h.posts().p.content,10);
  h.posts().plain.content=options.withMinimumOrderQuantity(h.posts().plain.content,3);
  const mixed=await h.submit(ref,[{...black,quantity:9},{...white,quantity:10}]);
  assert.equal(mixed.success,false);
  assert.match(mixed.error,/Quantité minimale : 10/);
  assert.equal(h.posts().p.stock,80);
  const plain=await h.submit(ref+'B',[{postId:'plain',variantId:null,quantity:2,price:2000}]);
  assert.equal(plain.success,false);
  assert.equal(h.posts().plain.stock,7);
  assert.equal(h.orders().length,0);
  const valid=await h.submit(ref+'C',[black,{postId:'plain',variantId:null,quantity:3,price:2000}]);
  assert.equal(valid.success,true);
  assert.equal(h.posts().plain.stock,4);
  assert.equal(h.posts().p.stock,70);
});
