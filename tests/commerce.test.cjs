const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks = {}) {
  const exports = {};
  const text = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const source = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(source, { exports, require: name => name in mocks ? mocks[name] : require(name), console: { error() {} } });
  return exports;
}

const options = load('src/lib/product-options.ts');
test('generates unique product combinations and preserves legacy prices', () => {
  const v = options.generateCombinations([{ name: 'Couleur', values: ['Noir', 'Bleu'] }, { name: 'Taille', values: ['M', 'L'] }]);
  assert.equal(v.length, 4);
  assert.equal(new Set(v.map(options.variantKey)).size, 4);
  assert.equal(options.variantKey({ Couleur: 'Noir', Taille: 'M' }), options.variantKey({ Taille: 'M', Couleur: 'Noir' }));
  assert.equal(options.extractProductPrice(' PRODUIT : T-shirt\n PRIX : 2 500 FCFA (Prix fixe)'), 2500);
  assert.equal(options.productPrice({ price: 0, content: ' PRIX : 2 500 FCFA' }), 2500);
  assert.throws(() => options.generateCombinations([{ name: 'A', values: Array(11).fill('a') }, { name: 'B', values: Array(10).fill('b') }]));
});

function harness({ user = { id: 'buyer' }, stock = 5 } = {}) {
  let created = [];
  const product = { id: 'post', userId: 'seller', stock, price: 2000, content: 'PRODUIT : Chaussure', variants: [{ id: 'blue', price: 2500, stock, combinations: { Couleur: 'Bleu', Taille: '42' } }] };
  const tx = {
    post: { findUnique: async ({ where }) => where.id === product.id ? product : null,
      updateMany: async ({ where }) => ({ count: stock >= where.stock.gte ? 1 : 0 }) },
    productVariant: { updateMany: async ({ where }) => ({ count: stock >= where.stock.gte ? 1 : 0 }) },
    order: { create: async ({ data }) => { created.push(data); return { id: 'order-1' }; } },
  };
  const { submitOrder } = load('src/actions/order.ts', {
    '@/lib/prisma': { __esModule: true, default: { $transaction: async fn => { try { return await fn(tx); } catch (e) { created = []; throw e; } } } },
    '@/auth': { validateRequest: async () => ({ user }) },
    'next/cache': { revalidatePath() {} },
    '@/lib/product-options': options,
  });
  const form = new FormData();
  form.set('name', 'Client Test'); form.set('phone', '+237 699 000 000'); form.set('address', 'Douala Bonaberi');
  return { submitOrder, form, created: () => created };
}

const line = { postId: 'post', variantId: 'blue', price: 2500, quantity: 2 };
test('persists a variant order with server-derived price, seller and totals', async () => {
  const h = harness();
  const result = await h.submitOrder(h.form, [line]);
  assert.equal(result.success, true);
  const [order] = h.created();
  assert.equal(order.total, 5000);
  assert.equal(order.totalAmount, 5000);
  assert.equal(order.sellerId, 'seller');
  assert.equal(order.userId, 'buyer');
  assert.equal(order.paymentMethod, 'CASH_ON_DELIVERY');
  assert.equal(order.items.create[0].variantId, 'blue');
  assert.equal(order.items.create[0].optionsLabel, 'Couleur : Bleu · Taille : 42');
});
test('rejects invalid quantity, altered price, wrong variant, insufficient stock and duplicates', async () => {
  for (const items of [[{ ...line, quantity: 0 }], [{ ...line, price: 1 }], [{ ...line, variantId: 'fake' }], [{ ...line, variantId: null }], [{ ...line, quantity: 6 }], [line, line], []]) {
    const h = harness();
    assert.equal((await h.submitOrder(h.form, items)).success, false);
    assert.equal(h.created().length, 0);
  }
});
test('rejects guest and own-product orders', async () => {
  for (const user of [null, { id: 'seller' }]) {
    const h = harness({ user });
    assert.equal((await h.submitOrder(h.form, [line])).success, false);
    assert.equal(h.created().length, 0);
  }
});
