// Checks for pdf-drop.js: pages removed from a label file by an incremental update.
// Run: node tools/test-pdf-drop.js   (no saved page needed: the file is built here, shaped as Meesho's: classic xref, /Pages tree)
'use strict';
const assert = require('assert');
const { kcDropPages } = require('../pdf-drop.js');
let n = 0; const ok = name => { n++; console.log('ok ' + name); };

// objects: [number, body]. A real classic xref with right offsets.
function pdf(objs) {
  let s = '%PDF-1.7\n'; const at = [];
  for (const [num, body] of objs) { at[num] = s.length; s += num + ' 0 obj\n' + body + '\nendobj\n'; }
  const x = s.length, size = Math.max(...objs.map(o => o[0])) + 1;
  s += 'xref\n0 ' + size + '\n0000000000 65535 f \n';
  for (let i = 1; i < size; i++) s += at[i] === undefined ? '0000000000 00000 f \n' : String(at[i]).padStart(10, '0') + ' 00000 n \n';
  s += 'trailer\n<</ID [<aa><bb>]/Info 3 0 R/Root 1 0 R/Size ' + size + '>>\nstartxref\n' + x + '\n%%EOF\n';
  return Buffer.from(s, 'latin1').toString('base64');
}
// The page order as a reader sees it: the newest copy of each object, walked from the root.
function order(base64) {
  const s = Buffer.from(base64, 'base64').toString('latin1'), obj = {};
  for (const m of s.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) obj[m[1]] = m[2];
  const walk = num => {
    const o = obj[num];
    if (!/\/Type\s*\/Pages/.test(o)) return [Number(num)];
    const kids = [.../\/Kids\s*\[([^\]]*)\]/.exec(o)[1].matchAll(/(\d+) 0 R/g)].flatMap(k => walk(k[1]));
    assert.strictEqual(Number(/\/Count (\d+)/.exec(o)[1]), kids.length, 'Count of object ' + num);
    return kids;
  };
  return walk('2');
}
const page = '<</Type/Page/Parent 2 0 R>>';
const flat = pdf([[1, '<</Type/Catalog/Pages 2 0 R>>'], [2, '<</Count 4/Kids[4 0 R 5 0 R 6 0 R 7 0 R]/Type/Pages>>'], [3, '<</Producer(x)>>'], [4, page], [5, page], [6, page], [7, page]]);
const nested = pdf([[1, '<</Type/Catalog/Pages 2 0 R>>'], [2, '<</Type/Pages/Count 4/Kids[8 0 R 9 0 R]/MediaBox[0 0 10 10]>>'], [3, '<<>>'], [4, page], [5, page], [6, page], [7, page],
  [8, '<</Type/Pages/Parent 2 0 R/Count 2/Kids[4 0 R 5 0 R]>>'], [9, '<</Type/Pages/Parent 2 0 R/Count 2/Kids[6 0 R 7 0 R]>>']]);

for (const [name, file] of [['flat', flat], ['nested', nested]]) {
  assert.deepStrictEqual(order(file), [4, 5, 6, 7]);
  assert.deepStrictEqual(order(kcDropPages(file, [2])), [4, 6, 7]); assert.deepStrictEqual(order(kcDropPages(file, [1, 4])), [5, 6]); assert.deepStrictEqual(order(kcDropPages(file, [3, 4])), [4, 5]);
  const out = Buffer.from(kcDropPages(file, [2]), 'base64').toString('latin1'), was = Buffer.from(file, 'base64').toString('latin1');
  assert.ok(out.startsWith(was), 'the first copy is left as it was');
  const sx = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(out)[1]); assert.strictEqual(out.substr(sx, 4), 'xref');
  for (const m of out.slice(sx).matchAll(/(\d+) 1\n(\d{10}) 00000 n /g)) assert.ok(out.slice(Number(m[2])).startsWith(m[1] + ' 0 obj'), 'offset of object ' + m[1]);
  assert.deepStrictEqual(order(kcDropPages(kcDropPages(file, [2]), [1])), [6, 7]); ok(name + ': the asked pages are gone, the others stay in order, also a second time');
}
assert.strictEqual(kcDropPages(flat, []), flat); assert.strictEqual(kcDropPages(flat, [5]), null); assert.strictEqual(kcDropPages(flat, [0]), null); assert.strictEqual(kcDropPages(flat, [1, 2, 3, 4]), null);
assert.strictEqual(kcDropPages(Buffer.from('%PDF-1.7\nnot a pdf').toString('base64'), [1]), null); assert.strictEqual(kcDropPages('!!!', [1]), null); ok('a wrong page, an empty result or another shape of file gives null');
console.log(n + ' checks passed');
