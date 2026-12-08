// Checks for Meesho labels part 1 (R480W): the walk with stand-ins, and the page script against the real saved page.
// Run: node tools/test-meesho-walk.js   The page part needs jsdom (set KC_JSDOM to its folder) and the saved page in
// D:\Click-saved-pages (holds order ids, never enters a repo). Either missing = FAILS, it is not skipped.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const W = require('../meesho-label-walk.js');
const day = (d, h = 12) => new Date(2026, 10, d, h, 0).getTime();   // 2026-11-<d>
let n = 0; const ok = name => { n++; console.log('ok ' + name); };

assert.strictEqual(W.mlwDueDay('17 Nov', day(18)), day(17, 0)); assert.strictEqual(W.mlwDueDay('2 Jan', day(18)), new Date(2027, 0, 2).getTime());
assert.strictEqual(W.mlwDueDay('soon', day(18)), null); assert.strictEqual(W.mlwDueDay('3 Foo', day(18)), null); ok('dates: "17 Nov", January seen in November, non-dates');
const rows = [
  { orderId: 'A', due: '17 Nov', notDownloaded: true }, { orderId: 'B', due: '18 Nov', notDownloaded: true },
  { orderId: 'C', due: '19 Nov', notDownloaded: true }, { orderId: 'D', due: '17 Nov', notDownloaded: false },
  { orderId: 'E', due: '16 Nov', notDownloaded: true }, { orderId: 'F', due: '??', notDownloaded: true },
];
assert.deepStrictEqual(W.mlwPick(rows, day(18, 1), ['E'], day(18)), ['A', 'B']); ok('due by the cutoff DAY, label not downloaded, not printed, not undated');
assert.deepStrictEqual(W.mlwPick(rows, day(18, 12), [], day(18)), ['A', 'B', 'E']); ok('overdue orders are included');
assert.strictEqual(W.mlwSay(rows, day(18, 12), ['E'], day(18)), 'The Ready to Ship list shows 6 orders; 2 due by 18 Nov with no label yet. Click cannot take the labels yet.'); ok('due orders: the number is said');
assert.strictEqual(W.mlwSay(rows.slice(2), day(18, 12), ['E'], day(18)), 'The Ready to Ship list shows 4 orders; none is due. 1 already printed by Click; 1 label already made (not "Not Downloaded"); 1 due after the cutoff day 18 Nov (earliest 19 Nov); 1 with a date Click cannot read ("??").');
assert.strictEqual(W.mlwSay([], day(18), [], day(18)), 'The Ready to Ship list shows no orders.');
assert.strictEqual(W.mlwSay([rows[2]], day(18), [], day(18)), 'The Ready to Ship list shows 1 order; none is due. 1 due after the cutoff day 18 Nov (earliest 19 Nov).'); ok('nothing due: the reason is said, per kind');
assert.strictEqual(W.mlwReadyUrl('https://supplier.meesho.com/panel/v3/new/fulfillment/xuptj/orders/pending?x=1'), 'https://supplier.meesho.com/panel/v3/new/fulfillment/xuptj/orders/ready-to-ship'); ok('the Pending address becomes Ready to Ship, seller id kept');

function io(over = {}) {
  const calls = [];
  const base = {
    tab: async () => ({ id: 1 }), toReady: async t => t, printed: async () => ['E'], revive: async () => { calls.push('REVIVE'); },
    answer: () => ({ ok: true, rows }), call: async (id, m) => { calls.push(m.type); return base.answer(m); },
  };
  return Object.assign(base, over, { calls });
}
(async () => {
  let w = io(); let r = await W.meeshoLabelWalk(day(18, 12), w);
  assert.deepStrictEqual(r.files, []); assert.ok(!r.orderIds); assert.deepStrictEqual(w.calls, ['KC_LABEL_ROWS']); assert.ok(r.note.includes('Ready to Ship list shows 6')); ok('reads the rows once and hands back no file');
  await assert.rejects(W.meeshoLabelWalk(day(18), io({ tab: async () => null })), /open Meesho/); ok('no Meesho tab: says so');
  let first = true; w = io({ answer: () => first ? (first = false, null) : { ok: true, rows } }); await W.meeshoLabelWalk(day(18), w);
  assert.deepStrictEqual(w.calls, ['KC_LABEL_ROWS', 'REVIVE', 'KC_LABEL_ROWS']); ok('no answer: the script is put back in once and asked again');
  w = io({ answer: () => null }); await assert.rejects(W.meeshoLabelWalk(day(18), w), /reload the Meesho tab/); assert.strictEqual(w.calls.filter(c => c === 'REVIVE').length, 1); ok('still no answer: says reload, tried once');
  w = io({ answer: () => ({ ok: false, reason: 'the "action" column heading is missing or renamed' }) });
  await assert.rejects(W.meeshoLabelWalk(day(18), w), /not as Click knows it.*action/); assert.ok(!w.calls.includes('REVIVE')); ok('a changed page stops, and is never re-injected');

  const jsdomDir = process.env.KC_JSDOM, saved = 'D:\\Click-saved-pages\\2026-11-17\\meesho-ready-to-ship-label-not-downloaded-2026-11-17.html';
  assert.ok(jsdomDir && fs.existsSync(saved), 'the page part needs KC_JSDOM and the saved page; it is not skipped');
  const { JSDOM } = require(path.join(jsdomDir, 'node_modules', 'jsdom'));
  const at = 'https://supplier.meesho.com/panel/v3/new/fulfillment/xuptj/orders/ready-to-ship';
  let window, listeners, handler;
  const load = (html, url = at) => {
    const dom = new JSDOM(html, { url }); window = dom.window; global.document = window.document; global.location = window.location;
    listeners = 0; global.chrome = { runtime: { id: 'me', onMessage: { addListener: f => { listeners++; handler = f; } } } };
    delete require.cache[require.resolve('../content/meesho-labels.js')]; require('../content/meesho-labels.js');
    return (waitMs = 300) => new Promise(res => handler({ type: 'KC_LABEL_ROWS', waitMs }, { id: 'me' }, res));
  };
  const html = fs.readFileSync(saved, 'utf8');
  let read = load(html); const got = (await read()).rows;
  assert.strictEqual(got.length, 13); assert.ok(got.every(x => /^\d{15,}$/.test(x.orderId) && x.notDownloaded && /^\d+ [A-Z][a-z]{2}/.test(x.due))); ok('page: 13 rows with order id, date, Not Downloaded');
  assert.strictEqual(handler({ type: 'KC_LABEL_ROWS' }, { id: 'other' }, () => assert.fail()), undefined); assert.strictEqual(handler({ type: 'KC_OTHER' }, { id: 'me' }, () => assert.fail()), undefined); ok('page: another sender or message is ignored');
  require.cache[require.resolve('../content/meesho-labels.js')] = undefined; require('../content/meesho-labels.js'); assert.strictEqual(listeners, 1); ok('page: put in twice, listens once');
  let pressed = 0; read = load(html); for (const b of window.document.querySelectorAll('button')) b.addEventListener('click', () => pressed++); await read(); assert.strictEqual(pressed, 0); ok('page: reading presses nothing');
  for (const [name, bad] of [['Dispatch Date/SLA', 'Dispatch Day'], ['Sub-order ID', 'Suborder']]) {
    const r2 = await load(html.split(name).join(bad))(); assert.strictEqual(r2.ok, false, name); assert.ok(/missing/.test(r2.reason));
  }
  ok('page: a renamed heading is named, not guessed');
  assert.ok(/not the Ready to Ship page/.test((await load(html, at.replace('ready-to-ship', 'pending'))()).reason)); ok('page: Pending is not Ready to Ship');
  assert.ok(/no order id/.test((await load(html.split('Order ID:').join('Order:'))()).reason)); ok('page: a row without an order id stops');
  assert.strictEqual((await load(html.replace('Dispatch Date/SLA', 'Dispatch Date/SLA ⓘ'))()).ok, true); ok('page: something after "Dispatch Date" is still that column');
  read = load(html); const tbl = window.document.querySelector('table'), holder = tbl.parentElement, next = tbl.nextSibling; tbl.remove(); setTimeout(() => holder.insertBefore(tbl, next), 700);
  assert.strictEqual((await read(5000)).ok, true); ok('page: a table that appears late is waited for');
  read = load(html); window.document.querySelector('table').remove(); const t0 = Date.now(); const late = await read(600);
  assert.ok(!late.ok && Date.now() - t0 >= 550 && /Dispatch Date column is missing/.test(late.reason)); ok('page: a table that never comes is reported after the wait');
  console.log(n + ' checks passed');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
