const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(relative, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', relative), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, require: name => mocks[name] ?? require(name) });
  return exports;
}
const options = load('src/lib/product-options.ts');
const post = {
  id: 'p1', content: 'PRODUIT : chaussures\n PRIX : 5000 FCFA', price: 5000,
  variants: [
    {id:'black-42', combinations:{Couleur:'Noir', Taille:'42'}, stock:0, price:5000},
    {id:'black-43', combinations:{Couleur:'Noir', Taille:'43'}, stock:7, price:6000},
    {id:'blue-42', combinations:{Couleur:'Bleu', Taille:'42'}, stock:3, price:5500},
  ],
};

test('keeps real per-combination stock, including zero, and requires an explicit available variant', () => {
  const list = options.publishedVariants(post.variants);
  assert.equal(list.length, 3);
  assert.equal(list[0].stock, 0);
  assert.equal(list[1].stock, 7);
  assert.equal(list[2].stock, 3);
  assert.equal(options.selectedPublishedVariant(list), null);
  assert.equal(options.selectedPublishedVariant(list, 'blue-42').id, 'blue-42');
  assert.equal(options.selectedPublishedVariant(list, 'black-42'), null);
  assert.equal(options.publishedVariants([{id:'bad', combinations:[], stock:5, price:1}]).length, 0);
  assert.equal(options.selectedPublishedVariant([]), null);
});

test('published post renders a horizontal strip with exact stock and selectable combinations', async () => {
  const { JSDOM } = require('jsdom');
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const { act } = React;
  const dom = new JSDOM('<div id="root"></div>', {url:'https://dealcity.app'});
  const old = [global.window, global.document, global.IS_REACT_ACT_ENVIRONMENT];
  global.window = dom.window; global.document = dom.window.document; global.IS_REACT_ACT_ENVIRONMENT = true;
  const ui = load('src/components/commerce/PublishedVariants.tsx', {
    '@/lib/product-options':options,
    '@/components/LanguageProvider':{useLanguage:()=>({lang:'fr'})},
    '@/lib/utils':{cn:(...args)=>args.filter(Boolean).join(' ')},
  });
  const root = createRoot(document.getElementById('root'));
  function Wrapper({product}) {
    const selection = ui.usePublishedVariants(product);
    return React.createElement(React.Fragment, null,
      React.createElement(ui.default,{post:product,selection}),
      React.createElement('output',null,selection.selected?.id)
    );
  }
  try {
    await act(async()=>root.render(React.createElement(Wrapper,{product:post})));
    const list = document.querySelector('[role="group"]');
    assert.match(list.className,/flex-nowrap/);
    assert.match(list.className,/overflow-x-auto/);
    const buttons = list.querySelectorAll('button');
    assert.equal(buttons.length,3);
    assert.match(buttons[0].textContent,/Noir.*42.*Rupture \(0\)/);
    assert.ok(buttons[0].disabled);
    assert.match(buttons[1].textContent,/Noir.*43.*Stock : 7/);
    assert.match(buttons[2].textContent,/Bleu.*42.*5\s500 FCFA.*Stock : 3/);
    assert.match(buttons[1].textContent,/6\s000 FCFA.*Stock : 7/);
    assert.equal(document.querySelector('output').textContent,'');
    assert.equal(buttons[1].getAttribute('aria-pressed'),'false');
    await act(async()=>buttons[2].click());
    assert.equal(buttons[2].getAttribute('aria-pressed'),'true');
    assert.equal(document.querySelector('output').textContent,'blue-42');
    await act(async()=>root.render(React.createElement(Wrapper,{product:{...post,variantsUnavailable:true}})));
    assert.match(document.body.textContent,/Stock des variantes temporairement indisponible/);
    assert.equal(document.querySelectorAll('button').length,0);
  } finally {
    await act(async()=>root.unmount());
    dom.window.close();
    [global.window,global.document,global.IS_REACT_ACT_ENVIRONMENT] = old;
  }
});

test('seller enters independent variants, not a Cartesian product, and malformed size-key data cannot be ordered', () => {
  const result = options.variantsFromDrafts([
    {options:[{name:'Couleur',value:'Rouge'},{name:'Taille',value:'XL'}],price:'5500',stock:'10'},
    {options:[{name:'Couleur',value:'Noir'},{name:'Taille',value:'XXL'}],price:'6500',stock:'4'},
  ]);
  assert.equal(result.variants.length,2);
  assert.equal(JSON.stringify(result.variants), JSON.stringify([
    {combinations:{Couleur:'Rouge',Taille:'XL'},price:5500,stock:10},
    {combinations:{Couleur:'Noir',Taille:'XXL'},price:6500,stock:4},
  ]));
  assert.equal(JSON.stringify(result.attributes),JSON.stringify([
    {name:'Couleur',values:['Rouge','Noir']},{name:'Taille',values:['XL','XXL']},
  ]));
  const old = {id:'mixed',combinations:{XL:'Rouge',XXL:'Noir'},price:5500,stock:10};
  assert.equal(options.publishedVariants([old]).length,0);
  const draft = options.variantDraftsFromPublished([old],5500);
  assert.throws(()=>options.variantsFromDrafts(draft),/options/);
  assert.throws(()=>options.validateExplicitVariants([{combinations:old.combinations,price:5500,stock:10}]),/options valides/);
  assert.throws(()=>options.validateExplicitVariants([result.variants[0],result.variants[0]]),/identiques/);
  assert.throws(()=>options.variantsFromDrafts([{options:[{name:'Couleur',value:'Noir'}],price:'5500',stock:''}]),/stock/);
});
