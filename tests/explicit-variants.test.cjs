const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks={}) {
  const exports = {};
  const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{exports,require:n=>mocks[n]??require(n)});
  return exports;
}
const options=load('src/lib/product-options.ts');
const explicit=[
  {combinations:{Couleur:'Rouge',Taille:'XL'},price:5500,stock:6},
  {combinations:{Couleur:'Noir',Taille:'XXL'},price:6500,stock:4},
];
const plain=x=>JSON.parse(JSON.stringify(x));

test('publication persists only the two explicitly selected rows and derives filter attributes',async()=>{
  const writes={};
  const tx={
    post:{create:async ({data})=>{writes.post=data;return {id:'p'}}},
    productVariant:{createMany:async ({data})=>{writes.variants=data;}},
    productAttribute:{createMany:async ({data})=>{writes.attributes=data;}},
  };
  const prisma={__esModule:true,default:{$transaction:fn=>fn(tx),post:{findUnique:async()=>({id:'p'})}}};
  const actions=load('src/components/posts/editor/actions.ts',{
    '@/lib/product-options':options,'@/auth':{validateRequest:async()=>({user:{id:'owner'}})},
    '@/lib/prisma':prisma,'@/lib/types':{getPostDataInclude:()=>({})},
    '@/lib/validation':{createPostSchema:{parse:x=>x}},'@/lib/post-categories':{getPostCategory:x=>x},
    '@/lib/seller-creator-access':{canPublishForSeller:()=>false},
  });
  await actions.submitPost({content:'PRODUIT : Sac',category:'MODE',mediaIds:[],stock:10,minimumQuantity:4,variants:explicit});
  assert.equal(options.minimumOrderQuantity(writes.post.content),4);
  assert.equal(writes.post.stock,10);
  assert.equal(writes.post.price,5500);
  assert.deepEqual(plain(writes.variants),explicit.map(v=>({postId:'p',...v})));
  assert.equal(writes.attributes.length,2);
  await assert.rejects(actions.submitPost({content:'PRODUIT : Sac',mediaIds:[],stock:10,minimumQuantity:0,variants:explicit}),/quantité minimale/);
  await assert.rejects(actions.submitPost({content:'PRODUIT : Sac',mediaIds:[],stock:10,variants:[{combinations:{XL:'Rouge',XXL:'Noir'},price:5500,stock:10}]}),/options valides/);
});

test('existing malformed post can be corrected only by its owner with explicit inventory',async()=>{
  const writes=[];
  let owner='owner', orderItems=0;
  const tx={
    post:{findUnique:async()=>({userId:owner,content:' PRODUIT : Sac\n PRIX : 5500 FCFA\n QUANTITÉ GLOBALE : 10',variants:[{id:'old',combinations:{XL:'Rouge',XXL:'Noir'},_count:{orderItems}}]}),
      update:async arg=>writes.push(['post',arg])},
    productVariant:{deleteMany:async arg=>writes.push(['delete',arg]),create:async arg=>writes.push(['create',arg]),update:async arg=>writes.push(['update',arg])},
    productAttribute:{deleteMany:async()=>{},createMany:async()=>{}},
  };
  const actions=load('src/app/(main)/seller/articles/actions.ts',{
    '@/lib/product-options':options,'@/auth':{validateRequest:async()=>({user:{id:'owner'}})},
    '@/lib/prisma':{__esModule:true,default:{$transaction:fn=>fn(tx)}},
    'next/cache':{revalidatePath:()=>{}},
  });
  owner='other'; await assert.rejects(actions.updatePostVariants('p',explicit),/Non autorisé/); assert.equal(writes.length,0);
  owner='owner'; orderItems=1; await assert.rejects(actions.updatePostVariants('p',explicit),/commande enregistrée/); assert.equal(writes.length,0);
  orderItems=0; await actions.updatePostVariants('p',explicit);
  assert.deepEqual(plain(writes[0]),['delete',{where:{postId:'p',id:{in:['old']}}}]);
  assert.equal(writes.filter(w=>w[0]==='create').length,2);
  const data=writes.find(w=>w[0]==='post')[1].data;
  assert.equal(data.stock,10);
  assert.equal(data.price,5500);
});

test('minimum quantity is canonical, defaults to one, and ignores description text',()=>{
  const content=' PRODUIT : Sac\n PRIX : 5000 FCFA\n\n DESCRIPTION :\nQUANTITÉ MINIMALE : 99\nTexte';
  assert.equal(options.minimumOrderQuantity(content),1);
  const updated=options.withMinimumOrderQuantity(content,10);
  assert.equal(options.minimumOrderQuantity(updated),10);
  assert.match(updated,/DESCRIPTION :\nQUANTITÉ MINIMALE : 99\nTexte/);
  const changed=options.withMinimumOrderQuantity(updated,4);
  assert.equal(options.minimumOrderQuantity(changed),4);
  assert.equal(options.minimumOrderQuantity(options.withMinimumOrderQuantity(changed,1)),1);
  for(const bad of [0,-1,1.2,100001,NaN]) assert.throws(()=>options.withMinimumOrderQuantity(content,bad),/quantité minimale/);
});

test('only the seller can update a published minimum and republishing preserves it',async()=>{
  let post={userId:'owner',price:5000,content:'PRODUIT : Sac'};
  const actions=load('src/app/(main)/seller/articles/actions.ts',{
    '@/lib/product-options':options,'@/auth':{validateRequest:async()=>({user:{id:'owner'}})},
    '@/lib/prisma':{__esModule:true,default:{post:{findUnique:async()=>post,update:async({data})=>{post={...post,...data}}}}},
    'next/cache':{revalidatePath(){}},
  });
  await actions.updatePost('p',post.content,false,5);
  assert.equal(options.minimumOrderQuantity(post.content),5);
  await actions.updatePost('p',post.content,true);
  assert.equal(options.minimumOrderQuantity(post.content),5);
  await assert.rejects(actions.updatePost('p',post.content,false,0),/quantité minimale/);
  post.userId='other';
  await assert.rejects(actions.updatePost('p',post.content,false,2),/Non autorisé/);
  assert.equal(options.minimumOrderQuantity(post.content),5);
});
