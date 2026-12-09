const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { JSDOM } = require('jsdom');
const { createRoot } = require('react-dom/client');
const { act } = React;

function load(file, mocks = {}) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  }}).outputText;
  vm.runInNewContext(code, { exports, window: global.window, document: global.document, sessionStorage: global.window?.sessionStorage,
    crypto: require('node:crypto'), require: name => mocks[name] ?? require(name) });
  return exports;
}

test('direct and intercepted galleries share the same checkout, with the selected variant and DealCity number', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://dealcity.app' });
  const old = [global.window, global.document, global.IS_REACT_ACT_ENVIRONMENT];
  global.window = dom.window; global.document = dom.window.document; global.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById('root'));
  try {
    const options = load('src/lib/product-options.ts');
    const whatsapp = load('src/lib/whatsapp-order.ts', {'./product-options': options});
    const lang = {useLanguage: () => ({lang: 'fr'})};
    const variants = load('src/components/commerce/PublishedVariants.tsx', {
      '@/lib/product-options': options, '@/components/LanguageProvider': lang,
      '@/lib/utils': {cn: (...args) => args.filter(Boolean).join(' ')},
    });
    const passthrough = ({children}) => React.createElement(React.Fragment, null, children);
    const added = [];
    const requests = [];
    let sessionUser = null;
    const orders = load('src/components/commerce/OrderButton.tsx', {
      '@/lib/product-options': options, '@/lib/whatsapp-order': whatsapp,
      '@/components/LanguageProvider': lang,
      '@/app/(main)/SessionProvider': {useSession: () => ({user: sessionUser})},
      './Cart': {useCart: () => ({add: item => { added.push(item); return true; }})},
      './PublishedVariants': variants,
      './use-stock-checkout':{useStockCheckout:()=>({busy:false,error:'',clearError(){},checkout:async(reference,items,en,onSuccess)=>{requests.push({reference,items});}})},
      '@/components/ui/use-toast': {useToast: () => ({toast: () => {}})},
      '@/components/ui/dialog': {
        Dialog: ({open, onOpenChange, children}) => open ? React.createElement('section', {'role':'dialog'}, children, React.createElement('button', {onClick:()=>onOpenChange(false)}, 'Fermer la commande')) : null,
        DialogContent: passthrough, DialogTitle: passthrough, DialogDescription: passthrough,
      },
    });
    const post = { id: 'shoes', content: 'PRODUIT : Chaussures\nPRIX : 5000 FCFA', stock: 10,
      user: {id:'seller', displayName:'Boutique', phoneNumber:'699123456'},
      attachments: Array.from({length:7}, (_,i) => ({id:String(i),type:'IMAGE',url:'/photo.png'})),
      variants: [{id:'black',combinations:{Couleur:'Noir',Taille:'43'},stock:7,price:5000},
        {id:'blue',combinations:{Couleur:'Bleu',Taille:'42'},stock:3,price:5500}],
    };
    const motionTag = (tag) => ({children, initial, animate, exit, transition, layoutId, ...props}) => React.createElement(tag, props, children);
    const gallery = load('src/components/posts/PostPhotoGallery.tsx', {
      '@/hooks/use-post': {usePost: () => ({data:post,isLoading:false})},
      'next/image': {__esModule:true,default:({fill, priority, unoptimized, ...props})=>React.createElement('img',props)},
      'next/navigation': {useRouter: () => ({back: () => {}})},
      'framer-motion': {motion:{div:motionTag('div'),button:motionTag('button')},LayoutGroup:passthrough},
      '@/components/commerce/OrderButton': orders,
      '@/components/commerce/PublishedVariants': variants,
    });
    const routes = ['photos','(.)photos'].map(route =>
      load('src/app/(main)/posts/[postId]/'+route+'/page.tsx', {'@/components/posts/PostPhotoGallery':gallery}).default);
    assert.equal(routes[0], routes[1]);
    const params = Promise.resolve({postId:post.id});
    await params;
    await act(async () => root.render(React.createElement(routes[1], {params})));
    assert.equal(document.querySelectorAll('img[alt="Chaussures"]').length,7);
    const guestButtons = [...document.querySelectorAll('button')].filter(b => b.textContent.trim()==='Commander');
    assert.equal(guestButtons.length,2);
    for (const button of guestButtons) {
      assert.equal(button.disabled,true);
      assert.match(button.className,/bg-gray-400/);
      await act(async () => button.click());
    }
    assert.equal(document.querySelector('[role="dialog"]'),null);
    assert.equal(requests.length,0);
    sessionUser = {id:'buyer'};
    await act(async () => root.render(React.createElement(routes[1], {params})));
    const buttons = [...document.querySelectorAll('button')];
    const initialOrder = buttons.find(b => b.textContent.trim()==='Commander');
    assert.equal(initialOrder.disabled,false);
    assert.match(initialOrder.className,/bg-\[#6ab344\]/);
    await act(async () => initialOrder.click());
    let initialDialog = document.querySelector('[role="dialog"]');
    assert.equal(initialDialog.querySelector('a'),null);
    assert.equal(initialDialog.querySelector('[aria-label="Quantité"]').disabled,true);
    const blackCard = [...initialDialog.querySelectorAll('[aria-pressed]')].find(b => b.textContent.includes('Noir'));
    await act(async()=>blackCard.click());
    assert.equal(blackCard.getAttribute('aria-pressed'),'true');
    assert.match(initialDialog.textContent,/7 disponibles/);
    await act(async()=>[...initialDialog.querySelectorAll('button')].find(b=>b.textContent==='Ajouter au panier').click());
    assert.equal(added[0].variantId,'black');
    assert.equal(added[0].price,5000);
    assert.equal(added[0].stock,7);
    const blue = buttons.find(b => b.textContent.includes('Bleu'));
    await act(async () => blue.click());
    const orderButtons = [...document.querySelectorAll('button')].filter(b=>b.textContent.trim()==='Commander');
    assert.equal(orderButtons.length,2); // mobile and desktop
    for (const button of orderButtons) {
      await act(async () => button.click());
      const dialog = document.querySelector('[role="dialog"]');
      assert.equal(dialog.querySelectorAll('select').length,0);
      assert.match(dialog.querySelector('[aria-pressed=true]').textContent,/Bleu.*42.*5\s500 FCFA.*Stock : 3/);
      assert.match(dialog.textContent,/3 disponibles/);
      await act(async () => dialog.querySelector('[aria-label="Augmenter la quantité"]').click());
      assert.equal(dialog.querySelector('a'),null); // no unreserved deep link
      await act(async () => [...dialog.querySelectorAll('button')].find(b=>b.textContent==='Commander maintenant').click());
      assert.equal(JSON.stringify(requests.at(-1).items),JSON.stringify([{postId:'shoes',variantId:'blue',quantity:2,price:5500}]));
      await act(async () => dialog.querySelector('[aria-label="Augmenter la quantité"]').click());
      assert.equal(dialog.querySelector('[aria-label="Augmenter la quantité"]').disabled,true);
      assert.equal(dialog.querySelector('[aria-label="Quantité"]').value,'3');
      await act(async () => [...dialog.querySelectorAll('button')].find(b=>b.textContent==='Fermer la commande').click());
    }
    post.content=options.withMinimumOrderQuantity(post.content,5);
    await act(async()=>root.render(React.createElement(routes[1],{params})));
    const orderMinimum = [...document.querySelectorAll('button')].find(b=>b.textContent.includes('Commander') && b.textContent.includes('Min. 5'));
    assert.equal(orderMinimum.disabled,false);
    await act(async()=>orderMinimum.click());
    const minimumDialog=document.querySelector('[role="dialog"]');
    const belowMinimum=[...minimumDialog.querySelectorAll('[aria-pressed]')].find(b=>b.textContent.includes('Bleu'));
    assert.equal(belowMinimum.disabled,true);
    const adequate=[...minimumDialog.querySelectorAll('[aria-pressed]')].find(b=>b.textContent.includes('Noir'));
    await act(async()=>adequate.click());
    const qty=minimumDialog.querySelector('[aria-label="Quantité"]');
    assert.equal(qty.value,'5');
    assert.equal(qty.min,'5');
    assert.equal(minimumDialog.querySelector('[aria-label="Diminuer la quantité"]').disabled,true);
    await act(async()=>[...minimumDialog.querySelectorAll('button')].find(b=>b.textContent==='Ajouter au panier').click());
    assert.equal(added.at(-1).minimumQuantity,5);
    assert.equal(added.at(-1).quantity,5);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    [global.window,global.document,global.IS_REACT_ACT_ENVIRONMENT] = old;
  }
});

test('a logged-out visitor cannot checkout a retained cart; signing in enables checkout', async () => {
  const dom = new JSDOM('<div id="root"></div>', {url:'https://dealcity.app'});
  const old = [global.window,global.document,global.IS_REACT_ACT_ENVIRONMENT];
  global.window=dom.window; global.document=dom.window.document; global.IS_REACT_ACT_ENVIRONMENT=true;
  const root = createRoot(document.getElementById('root'));
  try {
    let user = null;
    const requests = [];
    const item = {postId:'shoes',variantId:'black',title:'Chaussures',options:'Noir',price:5000,stock:7,quantity:2,minimumQuantity:2,seller:'Boutique'};
    window.sessionStorage.setItem('dealcity:cart:v1',JSON.stringify([item]));
    const options = load('src/lib/product-options.ts');
    const whatsapp = load('src/lib/whatsapp-order.ts', {'./product-options':options});
    const passthrough = ({children}) => React.createElement(React.Fragment,null,children);
    const cart = load('src/components/commerce/Cart.tsx', {
      '@/app/(main)/SessionProvider':{useSession:()=>({user})},
      '@/components/LanguageProvider':{useLanguage:()=>({lang:'fr'})},
      '@/lib/whatsapp-order':whatsapp, '@/lib/product-options':options,
      './use-stock-checkout':{useStockCheckout:()=>({busy:false,error:'',clearError(){},checkout:async(...args)=>requests.push(args)})},
      '@/components/ui/dialog':{Dialog:({open,children})=>open?React.createElement('section',{'role':'dialog'},children):null,
        DialogContent:passthrough,DialogTitle:passthrough,DialogDescription:passthrough}
    });
    const view = () => React.createElement(cart.CartProvider,null,React.createElement(cart.CartButton));
    await act(async()=>root.render(view()));
    await act(async()=>document.querySelector('[aria-label="Ouvrir le panier"]').click());
    const confirm = () => [...document.querySelectorAll('button')].find(b=>b.textContent==='Commander auprès de DealCity');
    assert.equal(confirm().disabled,true);
    assert.match(confirm().className,/bg-gray-400/);
    await act(async()=>confirm().click());
    assert.equal(requests.length,0);
    user={id:'buyer'};
    await act(async()=>root.render(view()));
    assert.equal(confirm().disabled,false);
    assert.equal(document.querySelector('[aria-label="−"]').disabled,true);
    assert.match(document.querySelector('[role="dialog"]').textContent,/Min. 2 pièces/);
    await act(async()=>confirm().click());
    assert.equal(requests.length,1);
  } finally {
    await act(async()=>root.unmount());
    dom.window.close();
    [global.window,global.document,global.IS_REACT_ACT_ENVIRONMENT]=old;
  }
});
