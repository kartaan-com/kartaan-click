// Checks for order-list.js, Dispatch's own order list (R981). Run: node tools/test-order-list.js
'use strict';
const assert = require('assert'), mem = {};
global.chrome = { storage: { local: { get: async k => ({ [k]: mem[k] }), set: async o => Object.assign(mem, o) } } };
const { kcOrdersChange, kcOrdersNote, kcOrdersMade, kcOrdersSeen } = require('../order-list.js');
let n = 0;
const check = async (name, fn) => { try { await fn(); n++; console.log('ok ' + name); } catch (e) { console.error(e); process.exit(1); } };
const reset = () => { for (const k of Object.keys(mem)) delete mem[k]; };
(async () => {
await check('what is there wins', async () => {
  reset();
  await kcOrdersChange('meesho', l => { l.x = { due: 2, by: 'hand' }; });
  await kcOrdersNote('meesho', ['x'], { due: 1, by: 'dispatch' });
  const l = (await chrome.storage.local.get('kcOrders'))['kcOrders'].meesho;
  assert.equal(l.x.due, 2); assert.equal(l.x.by, 'hand');
});
await check('bad ids refused', async () => {
  reset();
  await kcOrdersNote('meesho', ['good-id', '__proto__', 'bad id', 123, 'x/y'], { by: 'hand' });
  const l = (await chrome.storage.local.get('kcOrders'))['kcOrders'].meesho;
  assert.deepEqual(Object.keys(l), ['good-id']); assert(!Object.prototype.hasOwnProperty.call(l, '__proto__'));
});
await check('two notes at once both kept', async () => {
  reset();
  const p1 = kcOrdersNote('meesho', ['a'], { due: 1 }), p2 = kcOrdersNote('meesho', ['b'], { due: 2 });
  await Promise.all([p1, p2]);
  const l = (await chrome.storage.local.get('kcOrders'))['kcOrders'].meesho;
  assert.equal(l.a.due, 1); assert.equal(l.b.due, 2);
});
await check('old closed/printed line deleted, old open line kept', async () => {
  reset();
  const old = Date.now() - 15 * 86400000;
  await kcOrdersChange('meesho', l => { l.closedOld = { closed: old }; l.printedOld = { printed: old }; l.openOld = { due: 1 }; });
  await kcOrdersNote('meesho', ['new'], { by: 'hand' });
  const l = (await chrome.storage.local.get('kcOrders'))['kcOrders'].meesho;
  assert(!l.closedOld); assert(!l.printedOld); assert(l.openOld);
});
await check('hand row vs dispatch row', async () => {
  const l = { d: { by: 'dispatch', due: 9 } };
  kcOrdersSeen(l, [{ orderId: 'd', due: 5, notDownloaded: false }, { orderId: 'h', due: null, notDownloaded: true }, { orderId: '__proto__', due: 1, notDownloaded: false }], false, 1000);
  assert.equal(l.d.by, 'dispatch'); assert.equal(l.d.accepted, 1000); assert.equal(l.d.due, 5); assert.equal(l.d.why, 'label made by hand'); assert.equal(l.d.closed, 1000);
  assert.equal(l.h.by, 'hand'); assert.equal(l.h.accepted, 1000); assert.equal(l.h.due, undefined); assert.equal(l.h.why, undefined); assert.equal(l.h.closed, undefined);
  assert(!Object.prototype.hasOwnProperty.call(l, '__proto__'));
});
await check('due null keeps the old due', async () => {
  const l = { a: { due: 7 } };
  kcOrdersSeen(l, [{ orderId: 'a', due: null, notDownloaded: true }], false, 1000);
  assert.equal(l.a.due, 7);
  kcOrdersSeen(l, [{ orderId: 'a', due: 8, notDownloaded: true }], false, 2000);
  assert.equal(l.a.due, 8);
});
await check('hand-made label closed once and keeps its time', async () => {
  const l = { a: {} };
  kcOrdersSeen(l, [{ orderId: 'a', due: null, notDownloaded: false }], false, 1000);
  assert.equal(l.a.why, 'label made by hand'); assert.equal(l.a.closed, 1000);
  kcOrdersSeen(l, [{ orderId: 'a', due: null, notDownloaded: false }], false, 2000);
  assert.equal(l.a.closed, 1000);
});
await check('gone, lost (and not lost within 10 minutes), nothing closed when whole is false', async () => {
  const now = 10000000, l = { g: { accepted: 1 }, l: { pressed: now - 11 * 60000 }, r: { pressed: now - 5 * 60000 } };
  const res = kcOrdersSeen(l, [], true, now);
  assert.deepEqual(res.gone, ['g']); assert.deepEqual(res.lost, ['l']);
  assert.equal(l.g.closed, now); assert.equal(l.g.why, 'not on Ready to Ship any more (shipped or cancelled)');
  assert.equal(l.l.closed, now); assert.equal(l.l.why, 'Accept was pressed but it is not on Ready to Ship');
  assert.equal(l.r.closed, undefined);
  const l2 = { n: { accepted: 1 } }, res2 = kcOrdersSeen(l2, [], false, now);
  assert.deepEqual(res2.gone, []); assert.deepEqual(res2.lost, []); assert.equal(l2.n.closed, undefined);
});
await check('a lost line reopens', async () => {
  const now = 10000000, l = { x: { pressed: now - 11 * 60000, why: 'Accept was pressed but it is not on Ready to Ship', closed: now } };
  kcOrdersSeen(l, [{ orderId: 'x', due: null, notDownloaded: true }], false, now + 1000);
  assert.equal(l.x.why, undefined); assert.equal(l.x.closed, undefined); assert.equal(l.x.accepted, now + 1000);
});
await check('the accepted time is the press that worked: a failed one is replaced, or forgotten when the order is called lost', async () => {
  reset();
  const { kcOrdersSteps } = require('../order-list.js'), all = () => mem.kcOrders, seen = id => kcOrdersChange('meesho', l => kcOrdersSeen(l, [{ orderId: id, due: null, notDownloaded: true }], false, 900));
  await kcOrdersNote('meesho', ['a'], { pressed: 100 }); await kcOrdersNote('meesho', ['a'], { pressed: 500 }); await seen('a'); await kcOrdersNote('meesho', ['a'], { pressed: 950 });
  assert.deepEqual(kcOrdersSteps(all()), [{ platform: 'meesho', step: 'accepted', time: 500, orderIds: ['a'] }]);
  await kcOrdersNote('meesho', ['b'], { pressed: 100 }); await kcOrdersChange('meesho', l => kcOrdersSeen(l, [{ orderId: 'a', due: null, notDownloaded: true }], true, 11 * 60000)); await seen('b');
  assert.equal(all().meesho.b.accepted, 900); assert.deepEqual(kcOrdersSteps(all())[0].orderIds, ['a']);
});
await check('Google\'s refusals in plain words', async () => {
  const { recordWhy } = require('../order-list.js');
  assert.match(recordWhy('Google answered 400'), /no empty rows left/); assert.match(recordWhy('Google answered 429'), /no more requests for the moment/);
  for (const c of [500, 503]) assert.match(recordWhy('Google answered ' + c), /fault on its own side/);
  assert.match(recordWhy('Google answered 403'), /cannot open your order sheet/); assert.equal(recordWhy('Google answered 418'), 'Google answered 418');
});
await check('who waits for whom', async () => {
  const { turnWaiting } = require('../order-list.js');
  assert.deepEqual(turnWaiting({}), []); assert.deepEqual(turnWaiting({ kcPrintRun_meesho: { state: 'printing' } }), []);
  assert.deepEqual(turnWaiting({ kcPrintRun_flipkart: { waitsFor: 'the check-in to end its step' }, kcPrintRun_amazon: { waitsFor: 'x' }, kcCheckinWaitsPrint: { words: 'the 13:45 Meesho print' } }),
    ['Flipkart print waits for the check-in to end its step', 'Amazon print waits for x', 'Check-in round waits for the 13:45 Meesho print']);
});
await check('made ids', async () => {
  reset();
  const p = kcOrdersNote('meesho', ['a', 'b'], { made: 1 });
  const made = await kcOrdersMade('meesho', ['a', 'b', 'bad id']);
  await p;
  assert.deepEqual(made, ['a', 'b']);
});
await check('a thrown fn does not block the next change', async () => {
  reset();
  let failed = false;
  try { await kcOrdersChange('meesho', () => { throw new Error('boom'); }); } catch (e) { failed = true; }
  assert(failed);
  await kcOrdersNote('meesho', ['a'], { due: 1 });
  const l = (await chrome.storage.local.get('kcOrders'))['kcOrders'].meesho;
  assert.equal(l.a.due, 1);
});
console.log(`${n} checks passed`);
})();
