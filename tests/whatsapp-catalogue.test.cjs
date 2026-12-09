const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const crypto = require('node:crypto');

function load(file, mocks = {}) {
  const exports = {};
  const code = fs.readFileSync(path.join(__dirname, '..', 'src/lib', file + '.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, crypto, require: name => mocks[name] ?? require(name) });
  return exports;
}
const options = load('product-options');
const wa = load('whatsapp-order', { './product-options': options });
const filters = load('catalogue-filter', { './post-categories': load('post-categories') });

test('normalizes Cameroon WhatsApp numbers safely', () => {
  for (const value of ['699 123 456', '+237 699 123 456', '00237699123456', 'https://wa.me/237699123456?text=hello', 'https://api.whatsapp.com/send?phone=237699123456&text=hi']) assert.equal(wa.cameroonWhatsAppNumber(value), '237699123456');
  for (const value of ['https://evil.test/237699123456', '123', '+33123456789', 'https://wa.me/c/237699123456']) assert.equal(wa.cameroonWhatsAppNumber(value), null);
});

test('uses publication WhatsApp first, then seller profile phone', () => {
  const user = { id: 'seller', displayName: 'Vendeur', phoneNumber: '677000111' };
  assert.equal(wa.sellerWhatsApp({ content: 'PRODUIT : Sac\n WHATSAPP : +237 699 123 456', user }), '237699123456');
  assert.equal(wa.sellerWhatsApp({ content: 'WHATSAPP : invalide', user }), '237677000111');
  assert.equal(wa.sellerWhatsApp({ content: 'PRODUIT : Sac', user: { ...user, phoneNumber: null, whatsappUrl: 'https://wa.me/237699123456' } }), '237699123456');
});

test('routes a multi-seller cart to DealCity with a reference and seller identities', () => {
  const line = wa.orderLine({ id: 'shoe', content: 'PRODUIT : Chaussures', user: { id: 'vendor-a', displayName: 'Boutique A', phoneNumber: '699123456' } }, 3, 5000, 'Couleur : Bleu · Taille : 42');
  const other = wa.orderLine({ id: 'bag', content: 'PRODUIT : Sac', user: { id: 'vendor-b', displayName: 'Boutique B' } }, 1, 5000, '');
  const reference = wa.createOrderReference();
  assert.match(reference, /^DC-[A-Z0-9]+-[A-F0-9]{12}$/);
  assert.notEqual(reference, wa.createOrderReference());
  const url = new URL(wa.whatsappOrderUrl([line, other], reference));
  assert.equal(url.origin, 'https://wa.me');
  assert.equal(url.pathname, '/237687305263');
  const message = url.searchParams.get('text');
  assert.ok(message.includes(reference));
  assert.match(message, /Chaussures/);
  assert.match(message, /Vendeur : Boutique A/);
  assert.match(message, /ID vendeur : vendor-a/);
  assert.match(message, /Vendeur : Boutique B/);
  assert.match(message, /ID vendeur : vendor-b/);
  assert.doesNotMatch(message, /699123456/);
  assert.match(message, /Couleur : Bleu · Taille : 42/);
  assert.match(message, /Quantité : 3/);
  assert.match(message, /15\s000 FCFA/);
  assert.match(message, /Total : 20\s000 FCFA/);
  assert.match(message, /https:\/\/dealcity.app\/posts\/shoe/);
  assert.match(message, /paiement/);
  assert.equal(new URL(wa.whatsappOrderUrl([other], reference, true)).pathname, '/237687305263');
  assert.equal(wa.whatsappOrderUrl([], reference), null);
  assert.equal(wa.whatsappOrderUrl([line], ''), null);
  assert.equal(wa.whatsappOrderUrl([{ ...line, quantity: 0 }], reference), null);
});

test('category and product search combine and use valid categories only', () => {
  const result = filters.catalogueFilters(new URLSearchParams({ category: 'MODE', product: ' chaussure ' }));
  assert.equal(result.category.equals, 'MODE');
  assert.equal(result.content.contains, 'chaussure');
  assert.equal(result.content.mode, 'insensitive');
  assert.equal(filters.catalogueFilters(new URLSearchParams({ category: 'invalid' })).category, undefined);
});

test('variant filter matches an in-stock combination and facets group actual publication options', () => {
  const result = filters.catalogueFilters(new URLSearchParams({ category: 'MODE', variant: JSON.stringify(['Couleur', 'Bleu']) }));
  assert.equal(result.variants.some.stock.gt, 0);
  assert.equal(result.variants.some.combinations.path[0], 'Couleur');
  assert.equal(result.variants.some.combinations.equals, 'Bleu');
  assert.equal(filters.catalogueFilters(new URLSearchParams({ variant: '{"invalid":true}' })).variants, undefined);
  const facets = filters.groupVariantFacets([{ name: 'Taille', values: ['42', '43'] }, { name: 'Couleur', values: ['Bleu'] }, { name: 'Taille', values: ['43', '44'] }]);
  assert.equal(JSON.stringify(facets), JSON.stringify([{ name: 'Couleur', values: ['Bleu'] }, { name: 'Taille', values: ['42', '43', '44'] }]));
});

test('keeps two variants of the same product distinct in the WhatsApp cart', () => {
  const post = {id:'shoes', content:'PRODUIT : Chaussures',user:{id:'shop',displayName:'Boutique'}};
  const black = wa.orderLine(post,2,5000,'Couleur : Noir · Pointure : 42',{variantId:'black-42',stock:10});
  const white = wa.orderLine(post,1,6500,'Couleur : Blanc · Pointure : 43',{variantId:'white-43',stock:4});
  const url = new URL(wa.whatsappOrderUrl([black,white],wa.createOrderReference()));
  assert.equal(url.pathname,'/237687305263');
  const msg = url.searchParams.get('text');
  assert.match(msg,/Noir · Pointure : 42\nID variante : black-42\nStock lors de la sélection : 10\nQuantité : 2\nPrix unitaire : 5\s000 FCFA/);
  assert.match(msg,/Blanc · Pointure : 43\nID variante : white-43\nStock lors de la sélection : 4\nQuantité : 1\nPrix unitaire : 6\s500 FCFA/);
  assert.match(msg,/Total : 16\s500 FCFA/);
});
