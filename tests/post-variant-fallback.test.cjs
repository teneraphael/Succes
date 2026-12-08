const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const exportsObj = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/post-variant-fallback.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: exportsObj, console: { warn() {} } });
const fallback = exportsObj.postVariantReadFallback;
const params = { model: 'Post', action: 'findMany', args: { where: { stock: 1 }, include: { attributes: true, variants: true, user: true } }, runInTransaction: false };
const missing = { code: 'P2021', message: 'The table public.ProductVariant does not exist' };
test('catalogue uses full variant data when schema exists', async () => {
  const original = [{ id: 'p', variants: [{ id: 'v' }] }];
  assert.equal(await fallback(params, async () => original), original);
});
test('missing commerce table restores catalogue and marks checkout unavailable', async () => {
  let calls = 0;
  const result = await fallback(params, async p => {
    if (++calls === 1) throw missing;
    assert.equal(p.args.include.variants, undefined);
    assert.equal(p.args.include.attributes, undefined);
    assert.equal(p.args.include.user, true);
    assert.equal(p.args.where.stock, 1);
    return [{ id: 'p' }];
  });
  assert.equal(result[0].id, 'p');
  assert.equal(result[0].variantsUnavailable, true);
  assert.equal(result[0].variants.length, 0);
  assert.equal(calls, 2);
});
test('bookmark nested post is also recovered without losing permissions', async () => {
  const p = { ...params, model: 'Bookmark', args: { where: { userId: 'me' }, include: { post: { include: params.args.include } } } };
  let calls = 0;
  const result = await fallback(p, async args => {
    if (++calls === 1) throw missing;
    assert.equal(args.args.where.userId, 'me');
    assert.equal(args.args.include.post.include.variants, undefined);
    return [{ id: 'b', post: { id: 'p' } }];
  });
  assert.equal(result[0].post.variantsUnavailable, true);
});
test('no retry on unrelated errors, writes or transactions', async () => {
  for (const [p,e] of [[params,{code:'P2021', message:'users missing'}],[{...params, action:'create'},missing],[{...params,runInTransaction:true},missing]]) {
    let calls = 0;
    await assert.rejects(async()=>fallback(p, async()=>{calls++; throw e;}));
    assert.equal(calls,1);
  }
});
