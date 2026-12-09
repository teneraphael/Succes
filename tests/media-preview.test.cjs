const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(relative, mocks = {}, globals = {}) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  }}).outputText;
  vm.runInNewContext(code, { exports, require: name => mocks[name] ?? require(name), ...globals });
  return exports;
}
const preview = load('src/lib/media-preview.ts');

test('recognizes images and videos chosen on mobile without reliable MIME types', () => {
  assert.equal(preview.mediaMimeType({ name: 'photo.JPG', type: '' }), 'image/jpeg');
  assert.equal(preview.mediaMimeType({ name: 'photo.webp', type: 'application/octet-stream' }), 'image/webp');
  assert.equal(preview.mediaMimeType({ name: 'video.MOV', type: '' }), 'video/quicktime');
  assert.equal(preview.mediaMimeType({ name: 'video.mp4', type: 'video/mp4' }), 'video/mp4');
  assert.equal(preview.mediaMimeType({ name: 'photo', type: 'image/png' }), 'image/png');
  assert.equal(preview.mediaMimeType({ name: 'not-media.pdf', type: 'application/pdf' }), '');
  assert.equal(preview.mediaMimeType({ name: 'unknown.constructor', type: '' }), '');
});

test('uses the local file, then alternatives without retrying failed previews', () => {
  const candidates = ['blob:local', 'data:image/png;base64,abc', 'https://example.test/preview'];
  assert.equal(preview.selectPreviewSource(candidates, []), candidates[0]);
  assert.equal(preview.selectPreviewSource(candidates, [candidates[0]]), candidates[1]);
  assert.equal(preview.selectPreviewSource(candidates, candidates.slice(0,2)), candidates[2]);
  assert.equal(preview.selectPreviewSource(candidates, candidates), undefined);
  assert.equal(preview.selectPreviewSource([null, '', undefined, candidates[2]], []), candidates[2]);
});

test('renders preview controls on touch, retries image failures, and uses video poster fallback', async () => {
  const { JSDOM } = require('jsdom');
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const { act } = React;
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://dealcity.app' });
  const oldWindow = global.window;
  const oldDocument = global.document;
  const oldAct = global.IS_REACT_ACT_ENVIRONMENT;
  global.window = dom.window;
  global.document = dom.window.document;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const revoked = [];
  const URL = {
    createObjectURL: file => 'blob:' + file.name,
    revokeObjectURL: url => revoked.push(url),
  };
  const Studio = load('src/components/posts/editor/AttachmentStudio.tsx', {
    '@/lib/media-preview': preview,
  }, { URL, FileReader: dom.window.FileReader }).default;
  const root = createRoot(dom.window.document.querySelector('#root'));
  try {
    const file = new dom.window.File(['test photo'], 'photo.png', {type: 'image/png'});
    const attachment = { file, customId: 'image', isUploading: true, previewUrl: 'https://example.test/photo.png' };
    const render = async a => act(async () => root.render(React.createElement(Studio, {key: a.customId, attachment: a, onRemove() {}})));
    const error = async element => act(async () => {
      element.dispatchEvent(new dom.window.Event('error'));
      await new Promise(resolve => setTimeout(resolve, 20));
    });
    await render(attachment);
    const doc = dom.window.document;
    assert.equal(doc.querySelector('img').getAttribute('src'), 'blob:photo.png');
    assert.equal(doc.querySelector('img').style.filter, '');
    assert.ok(doc.querySelector('[aria-label="Retirer le média"]'));
    await error(doc.querySelector('img'));
    // FileReader is asynchronous, including after the effect runs.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); });
    assert.match(doc.querySelector('img').getAttribute('src'), /^data:image\/png;base64,/);
    await error(doc.querySelector('img'));
    assert.equal(doc.querySelector('img').getAttribute('src'), attachment.previewUrl);
    const video = { file: new dom.window.File(['test video'], 'movie.webm', {type:'video/webm'}), customId:'video', isUploading:false, previewUrl:'https://example.test/movie.webm', thumbnailUrl:'https://example.test/poster.jpg' };
    await render(video);
    assert.ok(doc.querySelector('video').playsInline);
    assert.ok(doc.querySelector('video').controls);
    assert.equal(doc.querySelector('video').poster, video.thumbnailUrl);
    await error(doc.querySelector('video'));
    assert.equal(doc.querySelector('video').getAttribute('src'), video.previewUrl);
    await error(doc.querySelector('video'));
    assert.equal(doc.querySelector('img').getAttribute('src'), video.thumbnailUrl);
    await error(doc.querySelector('img'));
    assert.match(doc.body.textContent, /Aperçu indisponible/);
    assert.ok(revoked.includes('blob:photo.png'));
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    global.window = oldWindow;
    global.document = oldDocument;
    global.IS_REACT_ACT_ENVIRONMENT = oldAct;
  }
});

test('recognizes phone HEIC when wrongly labeled, and keeps aspect ratio without enlarging', () => {
  const heic = Buffer.from("AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAVZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABegABAAAAAAAAANUAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA1mlwcnAAAAC3aXBjbwAAAHhodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQArQgEBA3AAAAMAkAAAAwAAAwAeoCCBhZbqSSmubgIaDAgAAAMAyAAAAwAIQGIAAQAHRAHBcrAiQAAAABNjb2xybmNseAABAA0ABoAAAAAUaXNwZQAAAAAAAABAAAAAYAAAABBwaXhpAAAAAAMICAgAAAAXaXBtYQAAAAAAAAABAAEEgQIDBAAAAN1tZGF0AAAA0SgBrwT42/LpOu3/5MP///5Xruy/yYmkmrm6hn4PxkjS/hzz//Qd1PCOKXqekrsM/9YKrKMGVoNzYp38VxKe42YqlylO7W5a1YJIsgvntNOFkYCK0HnplwpQO/eP7NwmJ3unS3k5pQHkSaZ7UF34uuxQaQVVLlKd2ty2m/wAe1x2239W7NFCGzTfpJTN9Z5b6jxHzI9QZp+feuidMrQsAhYlZLKU/7eHYS3o9PkNWM7RcHO61x+jtcqX4s2T6JuytQ8QH/1gqsowZWg06i8T1C/+", "base64");
  assert.equal(preview.isHeifImage(heic), true);
  assert.equal(preview.mediaMimeType({name:'IMG_20261209.HEIC',type:'image/jpeg'}),'image/heic');
  assert.equal(preview.mediaMimeType({name:'IMG_20261209.TIF',type:''}),'image/tiff');
  assert.equal(JSON.stringify(preview.resizedPhotoDimensions(4000,3000)),JSON.stringify({width:2560,height:1920}));
  assert.equal(JSON.stringify(preview.resizedPhotoDimensions(64,96)),JSON.stringify({width:64,height:96}));
});

test('server really converts HEIC, TIFF, rotated JPEG, AVIF, transparent PNG and refuses corrupt images', async () => {
  const sharp = require('sharp');
  const {normalizePhoto} = load('src/lib/normalize-photo.ts', {
    './media-preview':preview, sharp:{__esModule:true,default:sharp},
    'heic-decode':{__esModule:true,default:require('heic-decode')},
  }, {Buffer});
  const logo = await sharp({create:{width:100,height:40,channels:4,background:'#ffffff'}}).png().toBuffer();
  const realHeic = Buffer.from("AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAVZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABegABAAAAAAAAANUAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA1mlwcnAAAAC3aXBjbwAAAHhodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQArQgEBA3AAAAMAkAAAAwAAAwAeoCCBhZbqSSmubgIaDAgAAAMAyAAAAwAIQGIAAQAHRAHBcrAiQAAAABNjb2xybmNseAABAA0ABoAAAAAUaXNwZQAAAAAAAABAAAAAYAAAABBwaXhpAAAAAAMICAgAAAAXaXBtYQAAAAAAAAABAAEEgQIDBAAAAN1tZGF0AAAA0SgBrwT42/LpOu3/5MP///5Xruy/yYmkmrm6hn4PxkjS/hzz//Qd1PCOKXqekrsM/9YKrKMGVoNzYp38VxKe42YqlylO7W5a1YJIsgvntNOFkYCK0HnplwpQO/eP7NwmJ3unS3k5pQHkSaZ7UF34uuxQaQVVLlKd2ty2m/wAe1x2239W7NFCGzTfpJTN9Z5b6jxHzI9QZp+feuidMrQsAhYlZLKU/7eHYS3o9PkNWM7RcHO61x+jtcqX4s2T6JuytQ8QH/1gqsowZWg06i8T1C/+", "base64");
  const heic = await normalizePhoto(realHeic, logo);
  assert.equal(heic.type,'image/jpeg');
  const metadata = await sharp(heic.buffer).metadata();
  assert.equal(metadata.format,'jpeg');
  assert.equal(metadata.width,64);
  assert.equal(metadata.height,96);
  const stats = await sharp(heic.buffer).stats();
  assert.ok(stats.channels[0].max>100 && stats.channels[2].max>100);
  const rotated = await sharp({create:{width:4000,height:3000,channels:3,background:'#fa3300'}}).jpeg().withMetadata({orientation:6}).toBuffer();
  const normalized = await normalizePhoto(rotated,logo);
  const rotatedMeta = await sharp(normalized.buffer).metadata();
  assert.equal(rotatedMeta.width,1920);
  assert.equal(rotatedMeta.height,2560);
  assert.equal(rotatedMeta.orientation,undefined);
  const image=sharp({create:{width:50,height:30,channels:3,background:'purple'}});
  for (const source of [await image.clone().tiff().toBuffer(),await image.clone().avif().toBuffer()]) {
    const result=await normalizePhoto(source,logo);
    assert.equal((await sharp(result.buffer).metadata()).format,'jpeg');
  }
  const transparent=await sharp({create:{width:50,height:30,channels:4,background:'#ff000080'}}).png().toBuffer();
  const png=await normalizePhoto(transparent);
  assert.equal(png.type,'image/webp');
  assert.equal((await sharp(png.buffer).metadata()).hasAlpha,true);
  await assert.rejects(normalizePhoto(Buffer.from('not a valid image')));
});
