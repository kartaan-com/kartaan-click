// Checks for the Meesho label walk (R480W): meesho-label-walk.js with stand-ins, and content/meesho-labels.js against the real saved page
// plus a dialog built from the watched walk of 18 Nov (D:\Click-saved-pages\2026-11-18\meesho-generate-label-walk-2026-11-18.md).
// Run: node tools/test-meesho-walk.js     (the page part needs jsdom, kept outside the repo: set KC_JSDOM to its folder, and the saved page
// at D:\Click-saved-pages\2026-11-17, which holds order ids and never enters a repo. Either missing = the page part FAILS, it is not skipped.)
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const W = require('../meesho-label-walk.js');
const day = (d, h = 12) => new Date(2026, 10, d, h, 0).getTime();   // 2026-11-<d>
let n = 0; const ok = name => { n++; console.log('ok ' + name); };
let finished = false;   // an answer that never comes would otherwise end node quietly, with success
process.on('exit', code => { if (!finished && !code) { console.error('FAILED: a check never came back'); process.exitCode = 1; } });

// ── dates, picking, file bytes ──
assert.strictEqual(W.mlwDueDay('17 Nov', day(18)), day(17, 0)); ok('a date shown as "17 Nov" is read');
assert.strictEqual(W.mlwDueDay('2 Jan', day(18)), new Date(2027, 0, 2).getTime()); ok('January seen in November is next year');
assert.strictEqual(W.mlwDueDay('soon', day(18)), null); ok('a non-date is null');
const rows = [
  { orderId: 'A', sub: 'A_1', due: '17 Nov', notDownloaded: true }, { orderId: 'B', sub: 'B_1', due: '18 Nov', notDownloaded: true },
  { orderId: 'C', sub: 'C_1', due: '19 Nov', notDownloaded: true }, { orderId: 'D', sub: 'D_1', due: '17 Nov', notDownloaded: false },
  { orderId: 'E', sub: 'E_1', due: '16 Nov', notDownloaded: true }, { orderId: 'F', sub: 'F_1', due: '??', notDownloaded: true },
];
const ids = (...a) => W.mlwPick(...a).map(r => r.orderId);
assert.deepStrictEqual(ids(rows, day(18, 12), ['E'], day(18)), ['A', 'B']);
assert.deepStrictEqual(ids(rows, day(18, 12), ['E'], day(18), ['D']), ['A', 'B', 'D']); ok('a label Dispatch itself made and never printed is taken again; one made by hand is left'); ok('due by the cutoff day, label not downloaded, not printed, not undated');
assert.deepStrictEqual(ids(rows, day(18, 12), [], day(18)), ['A', 'B', 'E']); ok('overdue orders are included');
assert.deepStrictEqual(ids(rows.concat([{ orderId: 'A', due: '17 Nov', notDownloaded: true }]), day(18, 12), [], day(18)), ['A', 'B', 'E', 'A']); ok('two rows of one order id (a split order) are both picked');
assert.ok(W.mlwMine({ referrer: 'https://supplier.meesho.com/panel/x', url: 'https://storage.googleapis.com/b/Sub_Order_Labels_1.pdf' }) && W.mlwMine({ referrer: '', url: 'data:application/pdf;base64,AA==' }));
assert.ok(!W.mlwMine({ referrer: 'https://evil.example/', url: 'data:application/pdf;base64,AA==' }) && !W.mlwMine({ referrer: 'https://supplier.meesho.com.evil/', url: 'blob:https://x/1' }) && !W.mlwMine({ url: 'https://a.example/x.png' })); ok('a download counts only if it looks like the label and came from the Meesho page'); 
// R480W: when nothing is picked, the words say WHY, order by order counts, no buyer text.
assert.strictEqual(W.mlwWhy(rows, day(18, 12), ['E'], day(18)), 'The Ready to Ship list shows 6 orders; none was picked. 1 already printed by Dispatch; 1 label made, not by Dispatch; 1 due after the cutoff day 18 Nov (earliest 19 Nov); 1 with a date Dispatch cannot read ("??").' );
assert.strictEqual(W.mlwWhy([], day(18, 12), [], day(18)), 'The Ready to Ship list shows no orders.');
assert.strictEqual(W.mlwWhy([{ orderId: 'C', sub: 'C_1', due: '19 Nov', notDownloaded: true }], day(18, 12), [], day(18)), 'The Ready to Ship list shows 1 order; none was picked. 1 due after the cutoff day 18 Nov (earliest 19 Nov).'); ok('nothing picked: the reason is said in words, per kind, with the cutoff day');
const real = fs.readFileSync('D:\\Click-saved-pages\\2026-11-18\\Sub_Order_Labels_86add923-9fe9-4e13-ae1e-e9d040cdbde3.pdf');
assert.ok(W.mlwIsPdf(real.toString('base64'))); assert.strictEqual(W.mlwDataUrlBase64('data:application/pdf;base64,' + real.toString('base64')), real.toString('base64'));
assert.strictEqual(W.mlwDataUrlBase64('data:application/pdf,%25PDF-1'), Buffer.from('%PDF-1').toString('base64')); assert.strictEqual(W.mlwDataUrlBase64('blob:https://x/1'), null);
assert.ok(!W.mlwIsPdf(Buffer.from('<html>').toString('base64'))); ok('a data: address gives the label bytes (the real saved label); a non-PDF is refused');
(async () => {
  const b64 = real.toString('base64'), noBlob = async () => { throw new Error('no blob reader wanted'); };
  assert.deepStrictEqual(await W.mlwFileFrom({ url: 'data:application/pdf;base64,' + b64, filename: 'C:\\Downloads\\Sub_Order_Labels_x.pdf' }, noBlob), { name: 'Sub_Order_Labels_x.pdf', base64: b64 });
  let asked; assert.deepStrictEqual(await W.mlwFileFrom({ url: 'blob:https://supplier.meesho.com/abc' }, async u => { asked = u; return { ok: true, base64: b64 }; }), { name: 'label.pdf', base64: b64 });
  assert.strictEqual(asked, 'blob:https://supplier.meesho.com/abc');
  await assert.rejects(W.mlwFileFrom({ url: 'blob:https://supplier.meesho.com/abc' }, async () => ({ ok: false })), /could not read the label file/);
  await assert.rejects(W.mlwFileFrom({ url: 'blob:https://supplier.meesho.com/abc' }, async () => null), /could not read the label file/);
  await assert.rejects(W.mlwFileFrom({ url: 'data:text/html;base64,PGh0bWw+' }, noBlob), /could not read the label file/);
  ok('a blob: address is read by the page; a failed or non-PDF read says the file is in Downloads');
  // 18 Nov real try: the file WAS saved, then "Failed to fetch". Every read step now says which address kind it was (scheme + host only, never the path or token) and why it failed.
  const was = global.fetch; global.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(W.mlwFileFrom({ url: 'blob:https://supplier.meesho.com/abc' }, async () => ({ ok: false, reason: 'Failed to fetch' })), /Downloads folder.*blob address of supplier\.meesho\.com.*Failed to fetch/);
  await assert.rejects(W.mlwFileFrom({ url: 'https://storage.googleapis.com/b/l/SECRET-TOKEN.pdf?sig=SECRET' }, async () => ({ ok: false, reason: 'not an address of this page' })), e => /https address of storage\.googleapis\.com/.test(e.message) && /Failed to fetch/.test(e.message) && !/SECRET/.test(e.message));
  let asked2 = 0, init2; global.fetch = async (u, i) => { asked2++; init2 = i; return { arrayBuffer: async () => Buffer.from('%PDF-1') }; };
  assert.deepStrictEqual(await W.mlwFileFrom({ url: 'https://supplier.meesho.com/x.pdf', filename: 'a/L.pdf' }, async () => ({ ok: true, base64: b64 })), { name: 'L.pdf', base64: b64 }); assert.strictEqual(asked2, 0);
  assert.strictEqual((await W.mlwFileFrom({ url: 'https://storage.googleapis.com/b/x.pdf?sig=1' }, async () => ({ ok: false, reason: 'no' }))).base64, Buffer.from('%PDF-1').toString('base64')); assert.strictEqual(init2.credentials, 'omit', 'no cookies go to Google storage');
  asked2 = 0; await assert.rejects(W.mlwFileFrom({ url: 'https://cdn.example.com/x.pdf' }, async () => ({ ok: false, reason: 'no' })), /https address of cdn\.example\.com could not be read \(no; Dispatch does not read files from that host\)/); assert.strictEqual(asked2, 0, 'a host that is not Meesho or its label storage is never fetched');
  global.fetch = was; ok('an https label is tried through the page first, then Click; a failed read names the address kind and the reason, never the path');
  let how; global.fetch = async (u, i) => { how = i.redirect; return { arrayBuffer: async () => Buffer.from('%PDF-1') }; };
  await W.mlwFileFrom({ url: 'https://storage.googleapis.com/b/x.pdf' }, async () => ({ ok: false, reason: 'no' })); assert.strictEqual(how, 'error');
  global.fetch = was; ok('Click never follows a label address on to another site');

})().then(() => {})
.catch(e => { console.error('FAILED', e); process.exit(1); });

// ── the walk, with a stand-in for Chrome ──
function io(over = {}) {
  const calls = [], marked = [];
  const base = {
    tab: async () => ({ id: 1, url: 'https://supplier.meesho.com/panel/v3/new/fulfillment/x/orders/ready-to-ship' }), toReady: async t => t,
    call: async (id, m) => { calls.push(m.type + (m.subs ? ':' + m.subs.join(',') : '')); return base.answer(m); },
    answer: m => m.type === 'KC_LABEL_ROWS' ? { ok: true, rows } : { ok: true },
    idle: async () => true, printed: async () => [], made: async () => [], markMade: async i => { marked.push(...i); },
    capture: () => ({ done: Promise.resolve({ name: 'l.pdf', base64: 'JVBERg==' }), stop() { calls.push('STOP'); } }),
  };
  return Object.assign(base, over, { calls, marked });
}
const bulkAnswer = a => m => m.type === 'KC_LABEL_BULK' ? a : (m.type === 'KC_LABEL_ROWS' ? { ok: true, rows } : { ok: true });
(async () => {
  let w = io(); let r = await W.meeshoLabelWalk(day(18, 12), w);
  assert.deepStrictEqual(r.orderIds, ['A', 'B', 'E']); assert.deepStrictEqual(r.files.map(f => f.name), ['Meesho_labels.pdf']); assert.deepStrictEqual(w.marked, ['A', 'B', 'E']);
  assert.deepStrictEqual(w.calls, ['KC_LABEL_CHECK', 'KC_LABEL_ROWS', 'KC_LABEL_BULK:A_1,B_1,E_1', 'KC_LABEL_SAVE', 'STOP']); ok('all due orders ticked and taken in one download, recorded as made by Dispatch');
  { const w2 = io({ answer: bulkAnswer({ ok: true, said: 2, trouble: true }) }), r2 = await W.meeshoLabelWalk(day(18, 12), w2); assert.strictEqual(r2.trouble, true); assert.match(r2.note, /Temporary Issue with Label Generation.*Got it.*The rest wait for the next print/); } ok('walk: after the pop-up the labels made are taken and the rest is said to wait');
  assert.strictEqual(r.note, 'Left on Meesho: 1 with a date Dispatch cannot read; 1 with a label made, not by Dispatch.'); ok('what is left on Meesho is said');
  w = io({ made: async () => ['D'] }); r = await W.meeshoLabelWalk(day(18, 12), w); assert.deepStrictEqual(r.orderIds, ['A', 'B', 'D', 'E']); ok('a label Dispatch made earlier and never printed goes with this one');

  w = io({ answer: m => m.type === 'KC_LABEL_CHECK' ? { ok: false, reason: 'the "action" column heading is missing or renamed' } : { ok: true } });
  await assert.rejects(W.meeshoLabelWalk(day(18), w), /not as Dispatch knows it.*action/); assert.deepStrictEqual(w.calls, ['KC_LABEL_CHECK']); ok('a changed page stops the walk, pressing nothing');
  { let first = true; w = io({ answer: m => (m.type === 'KC_LABEL_CHECK' && first) ? (first = false, null) : (m.type === 'KC_LABEL_ROWS' ? { ok: true, rows } : { ok: true }), revive: async id => { w.calls.push('REVIVE:' + id); } });
    r = await W.meeshoLabelWalk(day(18, 12), w); assert.deepStrictEqual(w.calls.slice(0, 3), ['KC_LABEL_CHECK', 'REVIVE:1', 'KC_LABEL_CHECK']); assert.deepStrictEqual(r.orderIds, ['A', 'B', 'E']); ok('no answer from the page: the script is put back in once and the check is asked again'); }
  { w = io({ answer: () => null, revive: async id => { w.calls.push('REVIVE:' + id); } });
    await assert.rejects(W.meeshoLabelWalk(day(18), w), /no answer from the page.*[Rr]eload the Meesho tab/); assert.deepStrictEqual(w.calls, ['KC_LABEL_CHECK', 'REVIVE:1', 'KC_LABEL_CHECK']); ok('still no answer after that: says plainly to reload the Meesho tab, tried only once'); }
  w = io({ answer: () => null }); await assert.rejects(W.meeshoLabelWalk(day(18), w), /[Rr]eload the Meesho tab/); ok('no answer and nothing to put back: also says reload the Meesho tab');
  { w = io({ answer: m => m.type === 'KC_LABEL_CHECK' ? { ok: false, reason: 'x' } : { ok: true }, revive: async () => { w.calls.push('REVIVE'); } });
    await assert.rejects(W.meeshoLabelWalk(day(18), w), /not as Dispatch knows it \(x\)/); assert.ok(!w.calls.includes('REVIVE')); ok('a page that answers (even badly) is never re-injected'); }
  w = io({ answer: m => m.type === 'KC_LABEL_ROWS' ? { ok: true, rows: [{ orderId: 'C', sub: 'C_1', due: '19 Nov', notDownloaded: true }] } : { ok: true } });
  r = await W.meeshoLabelWalk(day(18, 12), w); assert.deepStrictEqual(r.files, []); assert.deepStrictEqual(r.orderIds, []); assert.match(r.note, /1 due after the cutoff day 18 Nov/); assert.deepStrictEqual(w.calls, ['KC_LABEL_CHECK', 'KC_LABEL_ROWS']); ok('the walk hands the reason back with an empty result, pressing nothing');
  { let made = false; w = io({ idle: async () => !made, answer: m => { if (m.type === 'KC_LABEL_BULK') made = true; return m.type === 'KC_LABEL_ROWS' ? { ok: true, rows } : { ok: true }; } });
    r = await W.meeshoLabelWalk(day(18, 12), w); assert.strictEqual(r.files.length, 1); assert.ok(w.calls.includes('KC_LABEL_SAVE')); ok('he comes back after the labels are made: the dialog Label still goes'); }
  w = io({ capture: () => ({ done: Promise.reject(new Error('the label file did not come in time')), stop() {} }) });
  await assert.rejects(W.meeshoLabelWalk(day(18, 12), w), /made on Meesho but Dispatch could not take the file.*did not come in time.*next print/); assert.deepStrictEqual(w.marked, ['A', 'B', 'E']); ok('labels made but the file not taken: said, and recorded so the next print takes them');
  w = io({ answer: bulkAnswer({ ok: false, pressed: true, reason: 'the message did not come in time' }) });
  await assert.rejects(W.meeshoLabelWalk(day(18, 12), w), /did not come in time.*may be made on Meesho/); assert.deepStrictEqual(w.marked, ['A', 'B', 'E']); ok('a press with no success answer: recorded, they may be made');
  w = io({ answer: bulkAnswer({ ok: false, reason: 'the "Label" button above the list is missing' }) });
  await assert.rejects(W.meeshoLabelWalk(day(18, 12), w), /button above the list is missing/); assert.deepStrictEqual(w.marked, []); assert.ok(!w.calls.includes('KC_LABEL_SAVE')); ok('nothing pressed: nothing recorded as made');
  w = io({ idle: async () => false });
  await assert.rejects(W.meeshoLabelWalk(day(18), w), /came back to the computer/); assert.deepStrictEqual(w.calls, []); ok('computer in use: not one page action');
  w = io({ idle: async () => false }); r = await W.meeshoLabelWalk(day(18, 12), w, true); assert.deepStrictEqual(r.orderIds, ['A', 'B', 'E']); ok('Print now by hand: he is there, so the walk does not wait for 3 idle minutes');
  for (const yes of [0, 1, 2]) { let k = yes; w = io({ idle: async () => k-- > 0 }); await assert.rejects(W.meeshoLabelWalk(day(18, 12), w), e => e.used === true, 'after ' + yes + ' idle checks'); assert.deepStrictEqual(w.marked, []); }
  ok('he comes back before the labels are made: the error says so, nothing pressed');
  { const seen = []; const alive = () => { seen.push('on'); return () => seen.push('off'); };
    await W.meeshoLabelWalk(day(18, 12), io({ alive })); await assert.rejects(W.meeshoLabelWalk(day(18), io({ alive, tab: async () => null }))); assert.deepStrictEqual(seen, ['on', 'off', 'on', 'off']); ok('the worker is kept awake for the walk, and let go after it, also when it fails'); }
  w = io({ tab: async () => null });
  await assert.rejects(W.meeshoLabelWalk(day(18), w), /open Meesho/); ok('no Meesho tab: says so');
  w = io({ printed: async () => ['A', 'B', 'E'] }); r = await W.meeshoLabelWalk(day(18, 12), w);
  assert.deepStrictEqual([r.files, r.orderIds], [[], []]); assert.match(r.note, /3 already printed by Dispatch/); assert.ok(!w.calls.some(c => c.startsWith('KC_LABEL_BULK'))); ok('everything already printed: nothing pressed');

  assert.strictEqual(W.mlwReadyUrl('https://supplier.meesho.com/panel/v3/new/fulfillment/xuptj/orders/pending?x=1'), 'https://supplier.meesho.com/panel/v3/new/fulfillment/xuptj/orders/ready-to-ship'); ok('the Pending address becomes Ready to Ship, seller id kept');

  // ── the page side, on the saved real page ──
  const jsdomDir = process.env.KC_JSDOM, saved = 'D:\\Click-saved-pages\\2026-11-17\\meesho-ready-to-ship-label-not-downloaded-2026-11-17.html';
  assert.ok(jsdomDir && fs.existsSync(saved), 'the page part needs KC_JSDOM and the saved page; it is not skipped');
  const { JSDOM } = require(path.join(jsdomDir, 'node_modules', 'jsdom'));
  let window, handler;
  const load = (html, url = 'https://supplier.meesho.com/panel/v3/new/fulfillment/xuptj/orders/ready-to-ship') => {
    const dom = new JSDOM(html, { url }); window = dom.window;
    global.document = dom.window.document; global.location = dom.window.location;
    global.chrome = { runtime: { id: 'me', onMessage: { addListener: f => { handler = f; } } } };
    delete require.cache[require.resolve('../content/meesho-labels.js')]; require('../content/meesho-labels.js');
    return msg => new Promise(res => { if (handler(msg, { id: 'me' }, res) !== true && !['KC_LABEL_CHECK', 'KC_LABEL_ROWS'].includes(msg.type)) res(undefined); });
  };
  const html = fs.readFileSync(saved, 'utf8');
  let send = load(html);
  assert.deepStrictEqual(await send({ type: 'KC_LABEL_CHECK' }), { ok: true }); ok('page: the saved page is recognised');
  const got = (await send({ type: 'KC_LABEL_ROWS' })).rows;
  assert.strictEqual(got.length, 13); assert.ok(got.every(x => /^\d{15,}$/.test(x.orderId) && x.notDownloaded && /^\d+ [A-Z][a-z]{2}/.test(x.due))); ok('page: 13 rows with order id, date, Not Downloaded');
  for (const [name, bad] of [['Dispatch Date/SLA', 'Dispatch Day'], ['Sub-order ID', 'Suborder']]) {
    send = load(html.split(name).join(bad));
    const r2 = await send({ type: 'KC_LABEL_CHECK', waitMs: 300 }); assert.strictEqual(r2.ok, false, name); console.log('   says: ' + r2.reason);
  }
  ok('page: a renamed heading is named, not guessed');
  send = load(html, 'https://supplier.meesho.com/panel/v3/new/fulfillment/xuptj/orders/pending');
  assert.strictEqual((await send({ type: 'KC_LABEL_CHECK', waitMs: 300 })).ok, false); ok('page: the Pending page is not Ready to Ship');
  // R480W: when the table is not found, the answer carries what the page DID show (no order, buyer or product text) so one failed press tells us its shape.
  send = load(html); window.document.querySelector('table').remove();
  const noTbl = await send({ type: 'KC_LABEL_CHECK', waitMs: 200 });
  assert.ok(noTbl.seen && noTbl.seen.path === '/panel/v3/new/fulfillment/xuptj/orders/ready-to-ship' && noTbl.seen.tables === 0 && typeof noTbl.seen.rows === 'number' && typeof noTbl.seen.iframes === 'number' && Array.isArray(noTbl.seen.tabs));
  send = load(html); { const th = window.document.querySelector('table thead th:nth-child(8)'); th.textContent = 'Ship By'; }
  const renamed = await send({ type: 'KC_LABEL_CHECK', waitMs: 200 });
  assert.ok(renamed.seen && renamed.seen.tables === 1 && renamed.seen.heads[0].includes('Ship By') && renamed.seen.heads[0].includes('Product Details'));
  assert.ok(!JSON.stringify([noTbl, renamed]).includes('Order ID'), 'no order text in what is recorded');
  assert.ok(JSON.stringify(renamed.seen).length < 1500); ok('page: a missed table reports its shape (path, headings, counts, tabs) and no order text');
  w = io({ answer: m => m.type === 'KC_LABEL_CHECK' ? { ok: false, reason: 'the orders table is missing', seen: { path: '/x', tables: 0 } } : { ok: true } });
  await assert.rejects(W.meeshoLabelWalk(day(18), w), /orders table is missing[\s\S]*Seen on the page: \{"path":"\/x","tables":0\}/); ok('the walk puts the page shape into its failure message (which the last-runs list records)');
  { let listeners = 0; const dom = new JSDOM(html, { url: 'https://supplier.meesho.com/panel/v3/new/fulfillment/xuptj/orders/ready-to-ship' }); global.document = dom.window.document; global.location = dom.window.location;
    global.chrome = { runtime: { id: 'me', onMessage: { addListener: () => { listeners++; } } } };
    for (let i = 0; i < 2; i++) { delete require.cache[require.resolve('../content/meesho-labels.js')]; require('../content/meesho-labels.js'); }
    assert.strictEqual(listeners, 1); ok('page: the script put in twice in the same page listens once (a press is never made twice)'); }
  { const was2 = global.fetch; let got2; global.fetch = async u => { got2 = u; return { arrayBuffer: async () => Buffer.from('%PDF-1') }; };
    send = load(html); const here = 'https://supplier.meesho.com/';
    assert.strictEqual((await send({ type: 'KC_LABEL_BLOB', url: here + 'l.pdf' })).ok, true); assert.strictEqual((await send({ type: 'KC_LABEL_BLOB', url: 'blob:' + here + 'u' })).ok, true);
    got2 = null; assert.strictEqual((await send({ type: 'KC_LABEL_BLOB', url: 'https://cdn.example.com/l.pdf' })).ok, false); assert.strictEqual((await send({ type: 'KC_LABEL_BLOB', url: 'blob:https://evil.example/u' })).ok, false); assert.strictEqual(got2, null);
    global.fetch = was2; ok('page: reads its own blob and its own https files only, nothing of another site'); }
  // The live run of 18 Nov: the page fills its table a few seconds after the tab opens, and its heading reads "Dispatch Date/SLA" (maybe with an icon after it).
  send = load(html.replace('Dispatch Date/SLA', 'Dispatch Date/SLA ⓘ'));
  assert.deepStrictEqual(await send({ type: 'KC_LABEL_CHECK', waitMs: 300 }), { ok: true }); ok('page: a heading with something after "Dispatch Date" is still the date column');
  send = load(html); const tbl = window.document.querySelector('table'), holder = tbl.parentElement, next = tbl.nextSibling; tbl.remove();
  setTimeout(() => holder.insertBefore(tbl, next), 700);
  assert.deepStrictEqual(await send({ type: 'KC_LABEL_CHECK', waitMs: 5000 }), { ok: true }); ok('page: the table appearing after a short wait is waited for');
  send = load(html); window.document.querySelector('table').remove(); const t0 = Date.now();
  const late = await send({ type: 'KC_LABEL_CHECK', waitMs: 600 }); assert.strictEqual(late.ok, false); assert.ok(Date.now() - t0 >= 550 && /Dispatch Date column is missing/.test(late.reason)); ok('page: a table that never comes is reported only after the wait');
  send = load(html); window.document.querySelector('table').remove(); setTimeout(() => window.document.body.appendChild(Object.assign(window.document.createElement('p'), { textContent: 'x' })), 100);
  const t1 = Date.now(); const rowsLate = await send({ type: 'KC_LABEL_ROWS', waitMs: 500 }); assert.strictEqual(rowsLate.ok, false); assert.ok(Date.now() - t1 >= 450); ok('page: reading the rows waits for the table too');
  // 16 Dec: with no table, "no orders" is only said while the tab has been (0) at every look; a tab with no number, or one that changes, stays today's error.
  const rtTab = text => {
    const d = window.document;
    for (const x of d.querySelectorAll('[role=tab], button[id^="tab-"]')) if (/^\s*ready to ship/i.test(x.textContent)) x.remove();
    const t = d.createElement('div'); t.setAttribute('role', 'tab'); t.textContent = text; d.body.appendChild(t); return t;
  };
  send = load(html); window.document.querySelector('table').remove(); rtTab('Ready to Ship (0)');
  assert.deepStrictEqual(await send({ type: 'KC_LABEL_CHECK', waitMs: 300 }), { ok: false, none: true, reason: 'The Ready to Ship list shows no orders.' }); ok('page: a missing table and a steady (0) tab are no orders');
  send = load(html); const holder0 = window.document.querySelector('table').parentElement, tbl0 = window.document.querySelector('table'), next0 = tbl0.nextSibling; tbl0.remove(); rtTab('Ready to Ship (0)');
  setTimeout(() => holder0.insertBefore(tbl0, next0), 200);
  const tb0 = Date.now(); const filled = await send({ type: 'KC_LABEL_ROWS', waitMs: 5000 });
  assert.strictEqual(filled.ok, true); assert.strictEqual(filled.rows.length, 13); assert.ok(Date.now() - tb0 < 1500, 'the table is read as soon as it is there'); ok('page: a table that comes while the tab says (0) is read, not called empty');
  send = load(html); window.document.querySelector('table').remove(); const tabC = rtTab('Ready to Ship (0)');
  setTimeout(() => { tabC.textContent = 'Ready to Ship (3)'; }, 150);
  const changed = await send({ type: 'KC_LABEL_CHECK', waitMs: 600 });
  assert.strictEqual(changed.ok, false); assert.strictEqual(changed.none, undefined); assert.match(changed.reason, /Dispatch Date column is missing/); ok('page: a tab that changes off (0) is never no orders');
  send = load(html); window.document.querySelector('table').remove(); rtTab('Ready to Ship');
  const unnumbered = await send({ type: 'KC_LABEL_CHECK', waitMs: 300 });
  assert.strictEqual(unnumbered.ok, false); assert.strictEqual(unnumbered.none, undefined); assert.match(unnumbered.reason, /Dispatch Date column is missing/); ok('page: a tab with no number is never no orders');
  send = load(html); window.document.querySelector('table').remove(); rtTab('Ready to Ship (0)'); window.document.body.insertAdjacentHTML('beforeend', '<div role="dialog"><h3>Labels generated successfully for 21 orders</h3><button>Label</button></div>');
  const boxed = await send({ type: 'KC_LABEL_CHECK', waitMs: 300 });
  assert.deepStrictEqual([boxed.ok, boxed.openBox], [false, 21]); ok('page: an open box over an empty list is still taken first');

  // 14 Dec, live: the labels of an earlier run wait in their box at page load, over an empty list or a full one.
  const openBox = n => window.document.body.insertAdjacentHTML('beforeend', '<div role="dialog"><h3>Labels generated successfully for ' + n + ' orders</h3><button>Label</button></div>');
  for (const table of [false, true]) {
    send = load(html); if (!table) window.document.querySelector('table').remove(); openBox(21);
    const t2 = Date.now(), c = await send({ type: 'KC_LABEL_CHECK', waitMs: 3000 }), r2 = await send({ type: 'KC_LABEL_ROWS', waitMs: 3000 });
    assert.deepStrictEqual([c.ok, c.openBox, r2.openBox], [false, 21, 21]); assert.ok(Date.now() - t2 < 1500, 'an open box is not waited for');
  }
  ok('page: a box open at page load is said at once, with or without the list behind it');

  // 14 Dec, live: the tab said 21, the page held 16 rows. The list scrolls in its own box; rows are added, or swapped, as it goes.
  const longList = (mode, total, tabSays = total) => {
    send = load(html); global.getComputedStyle = window.getComputedStyle.bind(window);
    const d = window.document, t = d.querySelector('table'), body = t.querySelector('tbody'), tmpl = [...body.querySelectorAll('tr')].find(r => r.querySelectorAll('td').length > 5);
    const subOf = i => '9000000' + i + '_1', ticked = new Set();
    const rowAt = i => { const tr = tmpl.cloneNode(true), cells = tr.querySelectorAll('td'), cols = [...t.querySelectorAll('thead th')].map(h => h.textContent.trim());
      cells[cols.findIndex(h => /product details/i.test(h))].textContent = 'Order ID: 9000000' + i; cells[cols.findIndex(h => /sub-order/i.test(h))].textContent = subOf(i);
      const box = tr.querySelector('input[type=checkbox]'); box.checked = ticked.has(subOf(i)); box.addEventListener('change', () => (box.checked ? ticked.add(subOf(i)) : ticked.delete(subOf(i)))); return tr; };
    let top = 0, loaded = 8;
    const draw = () => { const from = mode === 'swapped' ? Math.floor(top / 100) : 0, to = mode === 'swapped' ? Math.min(total, from + 6) : loaded; body.replaceChildren(); for (let i = from; i < to; i++) body.appendChild(rowAt(i)); };
    const box = t.parentElement; box.style.overflowY = 'auto';
    Object.defineProperty(box, 'clientHeight', { get: () => 500 });
    Object.defineProperty(box, 'scrollHeight', { get: () => 100 * (mode === 'swapped' ? total : loaded) });
    Object.defineProperty(box, 'scrollTop', { get: () => top, set: v => { top = Math.max(0, Math.min(v, box.scrollHeight - 500)); if (mode === 'added' && top >= box.scrollHeight - 504) loaded = Math.min(total, loaded + 5); draw(); } });
    for (const x of d.querySelectorAll('[role=tab], button[id^="tab-"]')) if (/^\s*ready to ship/i.test(x.textContent)) x.textContent = 'Ready to Ship (' + tabSays + ')';
    draw(); return { d, ticked, subOf };
  };
  for (const mode of ['added', 'swapped']) {
    const l = longList(mode, 21), got21 = await send({ type: 'KC_LABEL_ROWS', waitMs: 300 });
    assert.deepStrictEqual([got21.tab, got21.rows.length, got21.foot], [21, 21, undefined], mode);
    const want = [l.subOf(1), l.subOf(18)];
    l.d.querySelector('table').insertAdjacentHTML('beforebegin', '<div><button id="bulk">Label</button></div>');
    l.d.getElementById('bulk').addEventListener('click', () => l.d.body.insertAdjacentHTML('beforeend', '<div role="dialog"><h3>Labels generated successfully for 2 orders</h3><button>Label</button></div>'));
    l.ticked.add(l.subOf(12));
    const res = await send({ type: 'KC_LABEL_BULK', subs: want, waitMs: 3000 });
    assert.deepStrictEqual([res.ok, res.said, [...l.ticked].sort()], [true, 2, want.slice().sort()], mode);
  }
  ok('page: a list that fills or swaps rows as it scrolls is read to its end, and exactly the asked rows are ticked, a tick further down cleared');
  { longList('added', 16, 21); const short = await send({ type: 'KC_LABEL_ROWS', waitMs: 300 }); assert.strictEqual(short.rows.length, 16);
    assert.match(short.foot, /^Foot of the list: 16 of 21 rows met; scrolled to 1600 of 1600; buttons below: /); assert.ok(!/9000000/.test(short.foot)); }
  ok('page: a list that stays short of its tab says what stands at its foot, counts and button words only');

  // The dialog, as watched on 18 Nov, opened by the "Label" button above the list that shows once rows are ticked (his saved page of 10 Dec).
  const sub0 = got[0].sub, sub1 = got[1].sub;
  const dialogPage = (gen, after) => {
    send = load(html); const d = window.document;
    d.querySelector('table').insertAdjacentHTML('beforebegin', '<div><button id="bulk">Label</button></div>');
    const pressed = [], made = []; window.__pressed = pressed; window.__made = made;
    d.getElementById('bulk').addEventListener('click', () => {
      made.push([...d.querySelectorAll('tbody input[type=checkbox]')].filter(x => x.checked).length);
      const box = d.createElement('div'); box.setAttribute('role', 'dialog'); box.innerHTML = '<h2>Ready to Ship Labels</h2><p>Generating labels...</p>'; d.body.appendChild(box);
      setTimeout(() => { box.innerHTML = '<h2>Ready to Ship Labels</h2><div><h3>' + gen + '</h3></div><label><input type="checkbox"><h4>Download Manifest</h4></label><button>Label</button>';
        box.querySelector('button').addEventListener('click', () => { pressed.push({ manifest: box.querySelector('input').checked }); if (after) box.remove(); }); }, 50);
    });
  };
  const two = { type: 'KC_LABEL_BULK', subs: [sub0, sub1], waitMs: 3000 };
  // D2078: Meesho's "Temporary Issue with Label Generation" pop-up over the list: Dispatch presses Got it, and the labels Meesho made come through.
  { send = load(html); const d = window.document; d.querySelector('table').insertAdjacentHTML('beforebegin', '<div><button id="bulk">Label</button></div>'); let gotIt = 0;
    d.getElementById('bulk').addEventListener('click', () => { const box = d.createElement('div'); box.setAttribute('role', 'dialog'); box.innerHTML = '<h2>Ready to Ship Labels</h2><h3>Temporary Issue with Label Generation</h3><button>Got it</button>'; d.body.appendChild(box);
      box.querySelector('button').addEventListener('click', () => { gotIt++; box.remove(); d.body.insertAdjacentHTML('beforeend', '<div role="dialog"><h3>Labels generated successfully for 1 order</h3><button>Label</button></div>'); }); });
    const res = await send({ type: 'KC_LABEL_BULK', subs: [sub0, sub1], waitMs: 3000 }); assert.deepStrictEqual([res.ok, res.said, res.trouble, gotIt], [true, 1, true, 1]);
    send = load(html); d.querySelector('table').insertAdjacentHTML('beforebegin', '<div><button id="bulk">Label</button></div>'); d.body.insertAdjacentHTML('beforeend', '<div role="dialog"><h3>Temporary Issue with Label Generation</h3><button>Close</button></div>');
    assert.strictEqual((await send({ type: 'KC_LABEL_BULK', subs: [sub0], waitMs: 600 })).ok, false); }
  { send = load(html); const d = window.document; d.querySelector('table').insertAdjacentHTML('beforebegin', '<div><button id="bulk">Label</button></div>'); d.getElementById('bulk').addEventListener('click', () => d.body.insertAdjacentHTML('beforeend', '<div role="dialog"><h3>Temporary Issue with Label Generation</h3><p>Our courier partners are busy.</p></div>'));
    const r = await send({ type: 'KC_LABEL_BULK', subs: [sub0], waitMs: 6000 }); assert.deepStrictEqual([r.ok, r.pressed], [false, true]); assert.match(r.reason, /no "Got it" button/); }
  ok('page: Meesho\'s "Temporary Issue with Label Generation" pop-up is passed with Got it, and only that pop-up\'s Got it');
  dialogPage('Labels generated successfully for 2 orders', true);
  window.document.querySelectorAll('tbody input[type=checkbox]')[3].click();   // a row ticked before: it must be unticked
  assert.deepStrictEqual(await send(two), { ok: true, said: 2 }); assert.deepStrictEqual(window.__made, [2]); ok('page: exactly the asked rows ticked, the button above the list pressed once, no row button');
  assert.deepStrictEqual(await send({ type: 'KC_LABEL_SAVE', waitMs: 3000 }), { ok: true }); assert.deepStrictEqual(window.__pressed, [{ manifest: false }]); ok('page: the dialog Label pressed once, Download Manifest left unticked, dialog closed');
  dialogPage('Labels generated successfully for 2 orders', true); await send(two);
  [...window.document.querySelectorAll('[role=dialog] input')][0].click();
  await send({ type: 'KC_LABEL_SAVE', waitMs: 3000 }); assert.deepStrictEqual(window.__pressed, [{ manifest: false }]); ok('page: a ticked Download Manifest is cleared before pressing Label');
  dialogPage('Labels generated successfully for 2 orders', false);
  window.document.body.insertAdjacentHTML('beforeend', '<div id="old" role="dialog"><p>Labels generated successfully for 1 order</p><button>Label</button></div>');
  const stale = await send(two); assert.ok(/already open/.test(stale.reason) && !stale.pressed); assert.deepStrictEqual(window.__made, []); ok('page: a success box left open from before stops the press');
  dialogPage('x', false); window.document.body.insertAdjacentHTML('beforeend', '<div class="toast">Labels generated successfully for 1 order</div>');
  let rowPressed = 0; for (const x of window.document.querySelectorAll('tbody button')) x.addEventListener('click', () => rowPressed++);
  const toast = await send({ type: 'KC_LABEL_SAVE', waitMs: 300 }); assert.strictEqual(toast.ok, false); assert.strictEqual(rowPressed, 0); ok('page: the success words in a toast are not a dialog, and no row Label is pressed');
  dialogPage('Labels generated successfully for 2 orders', true); await send(two);
  window.document.body.insertAdjacentHTML('beforeend', '<div class="toast">Labels generated successfully for 2 orders</div>');
  assert.deepStrictEqual(await send({ type: 'KC_LABEL_SAVE', waitMs: 3000 }), { ok: true }); ok('page: a toast with the same words AFTER the real dialog does not hide it');
  for (const said of [5, 1]) { dialogPage('Labels generated successfully for ' + said + ' orders', true); assert.deepStrictEqual(await send(two), { ok: true, said }); }
  ok('page: a dialog for more or fewer orders than ticked does not stop; the number is handed back (R982)');
  // R982: ticks Meesho remembers for rows this list does not show are cleared with the table's own box, and the page's "selected" number is handed back.
  { dialogPage('Labels generated successfully for 2 orders', true);
    const d = window.document, head = d.querySelector('thead input[type="checkbox"]'), p = d.createElement('p'); d.body.appendChild(p);
    let hidden = 3; const all = () => [...d.querySelectorAll('tbody input[type="checkbox"]')];
    const show = () => { p.textContent = (all().filter(x => x.checked).length + hidden) + '/13 Orders Selected'; };
    all().forEach(x => x.addEventListener('click', show)); head.addEventListener('click', () => { const on = head.checked; all().forEach(x => { x.checked = on; }); if (!on) hidden = 0; show(); }); show();
    assert.deepStrictEqual(await send(two), { ok: true, said: 2, selected: 2 }); ok('page: hidden ticks are cleared before ticking, and the selected number is reported'); }
  // A row that will not take its tick, or will not give one up, stops the step before the button: else Meesho makes a wrong label.
  for (const [row, was] of [[0, false], [3, true]]) {
    dialogPage('Labels generated successfully for 2 orders', true);
    const all = [...window.document.querySelectorAll('tbody input[type="checkbox"]')], stuck = all[row];
    stuck.checked = was; stuck.addEventListener('click', e => e.preventDefault());
    const r = await send(two);
    assert.deepStrictEqual([r.ok, r.reason, window.__made], [false, 'ticking the rows did not take', []], 'row ' + row);
  }
  ok('page: a tick that does not take, on a wanted row or an unwanted one, stops before the Label button');
  dialogPage('Something else', true);
  const never = await send({ ...two, waitMs: 700 }); assert.ok(never.pressed && /did not come in time/.test(never.reason)); ok('page: no success message in time stops');
  send = load(html); assert.ok(/is not in the list/.test((await send({ ...two, subs: ['999_1'] })).reason)); assert.ok(/button above the list is missing/.test((await send(two)).reason)); assert.ok(/not showing/.test((await send({ type: 'KC_LABEL_SAVE', waitMs: 500 })).reason)); ok('page: a sub-order not in the list, no button above the list, or no dialog: nothing is pressed');
  // Seen 8 Dec on the saved page in a background tab: reading every element one by one took 3.7 s a pass, so the box was missed.
  { send = load(html); let reads = 0; Object.defineProperty(window.HTMLElement.prototype, 'innerText', { configurable: true, get() { reads++; return this.textContent; } });
    await send({ type: 'KC_LABEL_SAVE', waitMs: 300 }); assert.ok(reads < 5, 'elements read: ' + reads); ok('page: with no success words on the page, the box search reads no element one by one'); }
  // ── lines the first line-by-line run found no check for ──
  { const d = () => window.document, firstRow = () => d().querySelector('tbody button').closest('tr');
    send = load(html); firstRow().innerHTML = firstRow().innerHTML.split('Order ID:').join('Order:');
    assert.deepStrictEqual(await send({ type: 'KC_LABEL_ROWS' }), { ok: false, reason: 'a row has no order id' }); ok('page: a row without an order id is said, not skipped');
    send = load(html, 'https://supplier.meesho.com/panel/v3/new/fulfillment/xuptj/orders/pending');
    assert.match((await send(two)).reason, /not the Ready to Ship page/); ok('page: nothing is pressed on another page');
    send = load(html); firstRow().querySelector('input[type=checkbox]').remove(); assert.match((await send(two)).reason, /tick box is missing/); ok('page: a row without its tick box is said');
    dialogPage('Labels generated successfully for 2 orders', false); await send(two);
    assert.match((await send({ type: 'KC_LABEL_SAVE', waitMs: 400 })).reason, /did not close/); ok('page: a dialog that stays open after Label is said');
    send = load(html); d().querySelector('table').parentElement.insertAdjacentHTML('beforeend', '<div class="toast">Labels generated successfully for 1 order</div>');
    let hits = 0; d().querySelectorAll('tbody button').forEach(b => b.addEventListener('click', () => hits++));
    assert.match((await send({ type: 'KC_LABEL_SAVE', waitMs: 300 })).reason, /not showing/); assert.strictEqual(hits, 0); ok('page: success words beside the table never press a row Label');
    send = load(html); d().body.insertAdjacentHTML('beforeend', '<div><button id="other">Label</button><div role="dialog"><h3>Labels generated successfully for 1 order</h3><button id="own">Label</button></div></div>');
    const pressed = []; for (const x of ['other', 'own']) d().getElementById(x).addEventListener('click', () => pressed.push(x));
    await send({ type: 'KC_LABEL_SAVE', waitMs: 300 }); assert.deepStrictEqual(pressed, ['own']); ok('page: the button pressed is the one of the smallest box with the words');
    send = load(html); let heard = false;
    assert.strictEqual(handler({ type: 'KC_LABEL_ROWS', waitMs: 0 }, { id: 'someone-else' }, () => { heard = true; }), undefined); assert.strictEqual(heard, false);
    for (const type of ['KC_LABEL_CHECK', 'KC_LABEL_ROWS']) assert.strictEqual(handler({ type, waitMs: 0 }, { id: 'me' }, () => {}), true); ok('page: only Dispatch is answered, and the answer line is held open'); }
  // His D1734 test print: only === 1 takes exactly the first picked order; ten times over, as RELEASE-CHECKLIST A6b asks.
  for (let i = 0; i < 10; i++) {
    const t = io(); const one = await W.meeshoLabelWalk(day(18, 12), t, true, 1);
    assert.deepStrictEqual(one.orderIds, ['A']); assert.deepStrictEqual(t.calls.filter(c => c.startsWith('KC_LABEL_BULK')), ['KC_LABEL_BULK:A_1']);
  }
  { const all = io(); assert.deepStrictEqual((await W.meeshoLabelWalk(day(18, 12), all, true, 0)).orderIds, ['A', 'B', 'E']);
    const bad = io(); assert.deepStrictEqual((await W.meeshoLabelWalk(day(18, 12), bad, true, 2)).orderIds, ['A', 'B', 'E']); }
  ok('the one-order test takes exactly one order, ten times; any other value is the normal print');
  // The list shorter than its tab's number is read again, then said; labels made by hand are handed on so they are never printed again.
  { let reads = 0; const t = io({ wait: async () => {}, answer: m => m.type === 'KC_LABEL_ROWS' ? (reads++, { ok: true, tab: 9, rows }) : m.type === 'KC_LABEL_BULK' ? { ok: true, said: 5, selected: 4 } : { ok: true } });
    const got = await W.meeshoLabelWalk(day(18, 12), t); assert.strictEqual(reads, 3); assert.deepStrictEqual(got.handMade, ['D']);
    assert.match(got.note, /said it made 5 labels for the 3 orders ticked \(its page showed 4 selected\)/); assert.match(got.note, /shows 9 on Ready to Ship but Dispatch could read only 6/); }
  { let reads = 0; const t = io({ wait: async () => {}, answer: m => m.type === 'KC_LABEL_ROWS' ? { ok: true, tab: 6, rows: ++reads < 2 ? rows.slice(0, 2) : rows } : { ok: true, said: 3 } });
    const got = await W.meeshoLabelWalk(day(18, 12), t); assert.strictEqual(reads, 2); assert.ok(!/said it made|could read only/.test(got.note)); }
  ok('a page that fills late is read again; a count that still differs is said');
  // What came in Meesho's file decides what is printed (R982, R983).
  { const got = { files: [{ name: 'Meesho_labels.pdf', base64: 'ALL' }], orderIds: ['A', 'B', 'C'], handMade: ['H'] };
    const row = (orderId, page) => ({ orderId, page });
    const run = async (r, over = {}) => { const calls = { made: [], cut: null, crop: null };
      const out = await W.mlwCheckFile(got, r, over.crop || (async req => { calls.crop = req.files[0]; return { ok: true, second: true }; }), async i => { calls.made.push(...i); }, (b, pages) => { calls.cut = [b, pages]; return over.cut === undefined ? 'CUT' : over.cut; });
      return { out, calls }; };
    let { out, calls } = await run({ rows: [row('A', 1), row('B', 2), row('C', 3)], alreadyPrinted: [] });
    assert.deepStrictEqual([out.orderIds, out.note, calls.cut, calls.made], [['A', 'B', 'C'], '', null, ['A', 'B', 'C']]);
    ({ out, calls } = await run({ rows: [row('A', 1), row('P', 2), row('X', 3), row('H', 4)], alreadyPrinted: ['P'] }));
    assert.deepStrictEqual(calls.cut, ['ALL', [2, 4]]); assert.deepStrictEqual(calls.crop, { name: 'Meesho_labels.pdf', base64: 'CUT' }); assert.ok(out.r.second);
    assert.deepStrictEqual(out.orderIds, ['A', 'X']); assert.deepStrictEqual(calls.made, ['A', 'X']);
    assert.deepStrictEqual(out.missing, ['B', 'C']); assert.ok(!/No label came/.test(out.note), 'said only after the other tries'); assert.match(out.note, /also had X, printed too/); assert.match(out.note, /taken out of the file: P, H/);
    const first = { rows: [row('A', 1), row('P', 2)], alreadyPrinted: ['P'] };
    for (const over of [{ cut: null }, { crop: async () => ({ ok: false, reason: 'busy' }) }]) { const x = (await run(first, over)).out; assert.strictEqual(x.r, first); assert.match(x.note, /P were printed before and are in this print again: throw those/); }
    ({ out, calls } = await run({ rows: [row('P', 1), row('H', 2)], alreadyPrinted: ['P'] })); assert.ok(out.none && !calls.cut); assert.deepStrictEqual(out.orderIds, []);
    ok('the file is checked: nothing printed twice, fewer and more labels named, every label made remembered'); }
  // Labels that did not come: the walk again for only those, twice at most (R981).
  { const row = (orderId, page) => ({ orderId, page });
    const first = (missing, none = false) => ({ r: { outputs: none ? ['unwanted'] : ['one'], rows: [], leftOut: [], alreadyPrinted: [], count: { ordersOut: none ? 9 : 1, text: 'first.' } }, orderIds: none ? [] : ['A'], missing, none, note: 'kept words.' });
    const tries = async (came, files, extra = {}) => { const asked = [];
      const walk = async ids => { asked.push(ids); if (extra.walk) return extra.walk(ids); const got = files[asked.length - 1] || []; return { files: got.length ? [got] : [], orderIds: got, note: 'none was picked.' }; };
      const crop = async req => extra.crop || { ok: true, outputs: ['more-' + req.files[0].join('')], rows: req.files[0].map(row), leftOut: [], alreadyPrinted: [], count: { ordersOut: req.files[0].length } };
      return { asked, out: await W.mlwRetry(came, walk, crop, async () => {}, () => null) }; };
    let { asked, out } = await tries(first(['B', 'C']), [['B'], ['C']]);
    assert.deepStrictEqual([asked, out.orderIds, out.r.outputs, out.r.count.ordersOut, out.missing, out.note], [[['B', 'C'], ['C']], ['A', 'B', 'C'], ['one', 'more-B', 'more-C'], 3, [], 'kept words.']);
    ({ asked, out } = await tries(first(['B']), [['Z'], ['Z'], ['B']])); assert.strictEqual(asked.length, 2); assert.match(out.note, /No label came for B after 2 more tries: Dispatch tries again/);
    ({ asked, out } = await tries(first(['B']), [])); assert.strictEqual(asked.length, 1); assert.match(out.note, /for B \(another try stopped: none was picked\.\)/); assert.deepStrictEqual(out.r.outputs, ['one']);
    ({ out } = await tries(first(['B']), [['B']], { crop: { ok: false, reason: 'busy' } })); assert.match(out.note, /another try stopped: busy/); assert.deepStrictEqual(out.orderIds, ['A']);
    ({ out } = await tries(first(['B']), [], { walk: async () => { throw new Error('you came back'); } })); assert.match(out.note, /another try stopped: you came back/); assert.deepStrictEqual(out.r.outputs, ['one']);
    ({ out } = await tries(first(['B'], true), [['B']])); assert.deepStrictEqual([out.none, out.r.outputs, out.r.count.ordersOut, out.orderIds], [false, ['more-B'], 1, ['B']]);
    ({ out } = await tries(first(['B'], true), [])); assert.ok(out.none && !out.orderIds.length);
    ({ asked, out } = await tries(first([]), [])); assert.deepStrictEqual([asked, out.note, out.r.count.text], [[], 'kept words.', 'first.']);
    ok('labels that did not come are asked for twice more, only those; what came is added, what did not is named, nothing in hand is lost'); }
  // The order list is told what the tab shows before anything is picked, and its words go with the run; another try takes only the orders asked for.
  { const calls = []; let t = io({ seen: async (r, whole) => { calls.push({ r, whole }); return ['List words.']; }, printed: async () => ['D'], answer: m => m.type === 'KC_LABEL_ROWS' ? { ok: true, tab: 6, rows } : { ok: true, said: 3 } });
    let got = await W.meeshoLabelWalk(day(18, 12), t); assert.strictEqual(calls[0].whole, true); assert.strictEqual(calls[0].r.length, rows.length); assert.match(got.note, /List words\./);
    assert.strictEqual(calls[0].r.find(x => x.orderId === 'D').notDownloaded, true, 'printed before is not a hand-made label');
    for (const tab of [null, 9]) { t = io({ wait: async () => {}, seen: async (r, whole) => { calls.push({ whole }); return []; }, answer: m => m.type === 'KC_LABEL_ROWS' ? { ok: true, tab, rows } : { ok: true, said: 3 } }); await W.meeshoLabelWalk(day(18, 12), t); assert.strictEqual(calls[calls.length - 1].whole, false); }
    got = await W.meeshoLabelWalk(day(1), io({ seen: async () => ['Lost words.'] })); assert.match(got.note, /none was picked.*Lost words\./);
    got = await W.meeshoLabelWalk(day(18, 12), io(), true, 0, null, ['B']); assert.deepStrictEqual(got.orderIds, ['B']);
    ok('the list sees the whole tab before the pick, a short or unnumbered list is not called whole, and another try takes only its orders'); }
  { const kept = {}; global.chrome = { storage: { local: { get: async k => (k in kept ? { [k]: kept[k] } : {}), set: async o => Object.assign(kept, o) } } };
    Object.assign(global, require('../order-list.js'));
    await W.mlwIo.markMade(['X']); assert.deepStrictEqual(await W.mlwIo.made(['X', 'Y']), ['X']);
    const at = new Date(2026, 10, 18).getTime(), said = await W.mlwIo.seen([{ orderId: 'Y', due: at, notDownloaded: true }], true);
    assert.deepStrictEqual(said, ['No longer on Ready to Ship (shipped or cancelled): X.']); assert.strictEqual(kept.kcOrders.meesho.Y.due, at);
    kept.kcOrders.meesho.Z = { pressed: 1 }; assert.match((await W.mlwIo.seen([], true))[1], /pressed Accept on Z but they are not on Ready to Ship/);
    global.chrome.storage.local.set = async () => { throw new Error('disk full'); }; assert.match((await W.mlwIo.seen([], true))[0], /could not be written: disk full/); delete global.chrome; }
  ok('made by Dispatch is kept on the order list; what left the tab and what never arrived are said, and a list that cannot be written is too');
  { let reads = 0; global.chrome = { tabs: { get: async () => (++reads < 2 ? { id: 3, status: 'loading' } : { id: 3, status: 'complete', url: 'https://supplier.meesho.com/panel/v3/new/fulfillment/abc/orders/ready-to-ship' }), update: async () => { throw new Error('moved a page that was already right'); } } };
    const t = await W.mlwIo.toReady({ id: 3 }); assert.ok(/ready-to-ship/.test(t.url)); delete global.chrome; }
  ok('a window just opened: waits for the tab to have its address');
  // 14 Dec, live: the box is taken before anything is picked; an empty list is waited for and loaded once more, no more than once.
  { const t = io({ reload: async () => { t.calls.push('RELOAD'); }, answer: m => m.type === 'KC_LABEL_CHECK' ? { ok: false, openBox: 21, reason: 'labels made before are waiting in an open box' } : { ok: true } });
    const got = await W.meeshoLabelWalk(day(18, 12), t);
    assert.deepStrictEqual(t.calls, ['KC_LABEL_CHECK', 'KC_LABEL_SAVE', 'STOP']); assert.deepStrictEqual([got.openBox, got.orderIds, got.files.length], [21, [], 1]); }
  ok('a box already open is taken and nothing is ticked');
  { let checks = 0; const t = io({ reload: async () => { t.calls.push('RELOAD'); }, answer: m => m.type === 'KC_LABEL_CHECK' && ++checks === 1 ? { ok: false, reason: 'the orders table is missing' } : m.type === 'KC_LABEL_ROWS' ? { ok: true, rows } : { ok: true } });
    const got = await W.meeshoLabelWalk(day(18, 12), t); assert.deepStrictEqual(t.calls.slice(0, 4), ['KC_LABEL_CHECK', 'RELOAD', 'KC_LABEL_CHECK', 'KC_LABEL_CHECK']); assert.deepStrictEqual(got.orderIds, ['A', 'B', 'E']);
    const u = io({ reload: async () => { u.calls.push('RELOAD'); }, answer: () => ({ ok: false, reason: 'the orders table is missing' }) });
    await assert.rejects(W.meeshoLabelWalk(day(18, 12), u), /orders table is missing/); assert.strictEqual(u.calls.filter(c => c === 'RELOAD').length, 1); }
  ok('a list that stays empty is loaded once more, only once, with nothing pressed');
  // 16 Dec: a page that says "no orders" is believed only after a reload; a table that comes back is used, and a second missing table stays today's error.
  { const seen = [];
    const t = io({ reload: async () => { t.calls.push('RELOAD'); },
      answer: m => m.type === 'KC_LABEL_CHECK' ? { ok: false, none: true, reason: 'The Ready to Ship list shows no orders.' } : { ok: true },
      seen: async (r, whole) => { seen.push([r, whole]); return []; } });
    const got = await W.meeshoLabelWalk(day(18, 12), t);
    assert.deepStrictEqual([got.files, got.orderIds], [[], []]); assert.strictEqual(got.note, 'The Ready to Ship list shows no orders.');
    assert.deepStrictEqual(seen, [[[], true]]); assert.deepStrictEqual(t.calls, ['KC_LABEL_CHECK', 'RELOAD', 'KC_LABEL_CHECK']);
    assert.ok(!t.calls.some(c => c.startsWith('KC_LABEL_ROWS') || c.startsWith('KC_LABEL_BULK') || c === 'KC_LABEL_SAVE')); }
  ok('two no-orders answers with a reload: an empty print with the same words, list seen whole, nothing pressed, rows never asked');
  { const t = io({ answer: m => m.type === 'KC_LABEL_CHECK' ? { ok: false, none: true, reason: 'The Ready to Ship list shows no orders.' } : { ok: true } });
    const got = await W.meeshoLabelWalk(day(18, 12), t);
    assert.deepStrictEqual([got.files, got.orderIds, got.note], [[], [], 'The Ready to Ship list shows no orders.']); assert.deepStrictEqual(t.calls, ['KC_LABEL_CHECK']); }
  ok('with no reload, one no-orders answer is enough');
  { let checks = 0;
    const t = io({ reload: async () => { t.calls.push('RELOAD'); },
      answer: m => {
        if (m.type === 'KC_LABEL_CHECK') { checks++; return checks === 1 ? { ok: false, none: true, reason: 'The Ready to Ship list shows no orders.' } : { ok: true }; }
        if (m.type === 'KC_LABEL_ROWS') return { ok: true, tab: 1, rows: [{ orderId: 'G', sub: 'G_1', due: '17 Nov', notDownloaded: true }] };
        return { ok: true };
      } });
    const got = await W.meeshoLabelWalk(day(18, 12), t);
    assert.deepStrictEqual(got.orderIds, ['G']); assert.strictEqual(got.files.length, 1); assert.deepStrictEqual(t.calls.filter(c => c.startsWith('KC_LABEL_BULK')), ['KC_LABEL_BULK:G_1']); }
  ok('a table that is there after the reload is read and its due order taken');
  { let checks = 0;
    const t = io({ reload: async () => { t.calls.push('RELOAD'); },
      answer: m => m.type === 'KC_LABEL_CHECK' ? (++checks === 1 ? { ok: false, none: true, reason: 'The Ready to Ship list shows no orders.' } : { ok: false, reason: 'the orders table with a Dispatch Date column is missing', seen: { path: '/x', tables: 0 } }) : { ok: true } });
    await assert.rejects(W.meeshoLabelWalk(day(18), t), /not as Dispatch knows it.*Dispatch Date column is missing/);
    assert.deepStrictEqual(t.calls.filter(c => c === 'RELOAD').length, 1); }
  ok('no orders, then still no table with no (0): today\'s error, reloaded only once');
  { const t = io({ answer: m => m.type === 'KC_LABEL_CHECK' ? { ok: true } : m.type === 'KC_LABEL_ROWS' ? { ok: false, none: true, reason: 'The Ready to Ship list shows no orders.' } : { ok: true } });
    await assert.rejects(W.meeshoLabelWalk(day(18), t), /not as Dispatch knows it/);
    assert.ok(!t.calls.some(c => c.startsWith('KC_LABEL_BULK') || c === 'KC_LABEL_SAVE')); }
  ok('a no-orders answer from the rows, not the check, is a fault; nothing pressed');
  { let checks = 0;
    const t = io({ reload: async () => { t.calls.push('RELOAD'); },
      answer: m => m.type === 'KC_LABEL_CHECK' ? (++checks === 1 ? { ok: false, reason: 'the orders table with a Dispatch Date column is missing' } : { ok: false, none: true, reason: 'The Ready to Ship list shows no orders.' }) : { ok: true } });
    await assert.rejects(W.meeshoLabelWalk(day(18), t), /not as Dispatch knows it/);
    assert.strictEqual(t.calls.filter(c => c === 'RELOAD').length, 1);
    assert.ok(!t.calls.some(c => c.startsWith('KC_LABEL_ROWS') || c.startsWith('KC_LABEL_BULK'))); }
  ok('a missing table that reloads into no orders is still a fault; rows never asked, nothing pressed');
  { const row = (orderId, page) => ({ orderId, page }), made = []; let cut;
    const got = { files: [{ name: 'Meesho_labels.pdf', base64: 'ALL' }], orderIds: [], openBox: 4 };
    const out = await W.mlwCheckFile(got, { rows: [row('NEW', 1), row('NEW', 2), row('PRINTED', 3), row('HAND', 4)], alreadyPrinted: ['PRINTED'] },
      async () => ({ ok: true, second: true }), async i => { made.push(...i); }, (b, pages) => { cut = pages; return 'CUT'; }, async () => ['NEW', 'PRINTED']);
    assert.deepStrictEqual([out.orderIds, cut, made, out.missing], [['NEW'], [3, 4], ['NEW'], []]); assert.match(out.note, /waiting on Meesho \(4 in its box\)/); assert.match(out.note, /taken out of the file: PRINTED, HAND/); }
  ok('from an open box only the orders Dispatch made and has not printed go to paper, both parcels of one');
  { const row = (orderId, page) => ({ orderId, page }), cuts = [];
    const came = { r: { outputs: ['one'], rows: [], leftOut: [], alreadyPrinted: [], count: { ordersOut: 1 } }, orderIds: ['A'], missing: ['B'], none: false, note: '' };
    const out = await W.mlwRetry(came, async () => ({ files: ['f'], orderIds: ['B'] }),
      async req => req.files[0] === 'f' ? { ok: false } : { ok: true, outputs: ['only B'], rows: [row('B', 2)], leftOut: [], alreadyPrinted: [], count: { ordersOut: 1 } }, async () => {}, () => null);
    assert.ok(out.missing.length);
    const two = await W.mlwRetry(came, async () => ({ files: [{ name: 'f', base64: 'ALL' }], orderIds: ['B'] }),
      async req => req.files[0].base64 === 'ALL' ? { ok: true, outputs: ['A and B'], rows: [row('A', 1), row('B', 2)], leftOut: [], alreadyPrinted: [], count: { ordersOut: 2 } } : { ok: true, outputs: ['only B'], rows: [row('B', 2)], leftOut: [], alreadyPrinted: [], count: { ordersOut: 1 } },
      async () => {}, (b, pages) => { cuts.push(pages); return 'CUT'; });
    assert.deepStrictEqual([cuts, two.r.outputs, two.r.count.ordersOut, two.orderIds], [[[1]], ['one', 'only B'], 2, ['A', 'B']]); }
  ok('another try never prints again what is already in hand');
  { const kept = {}; let item = { id: 7, filename: 'C:\\Downloads\\Sub_Order_Labels_x.pdf', url: 'https://storage.googleapis.com/b/x.pdf', referrer: 'https://supplier.meesho.com/' };
    global.chrome = { storage: { local: { get: async k => (k in kept ? { [k]: kept[k] } : {}), set: async o => Object.assign(kept, o) } }, downloads: { search: async () => [item], onCreated: { addListener: f => { kept.on = f; }, removeListener() {} } } };
    Object.assign(global, require('../order-list.js'), { printedAmong: async (p, ids) => ids.filter(id => id === 'DONE') });
    await W.mlwIo.markMade(['OPEN', 'DONE']); const asked = [], done = id => W.mlwHandDownload({ id, state: { current: 'complete' } }, async ids => asked.push(ids));
    await done(7); assert.deepStrictEqual(asked, [['OPEN']]);
    await W.mlwHandDownload({ id: 7, state: { current: 'interrupted' } }, async () => asked.push('no')); assert.strictEqual(asked.length, 1);
    item = { ...item, filename: 'C:\\Downloads\\invoice.pdf' }; await done(8); item = { ...item, filename: 'a/Sub_Order_Labels_y.pdf', referrer: 'https://evil.example/' }; await done(9); assert.strictEqual(asked.length, 1);
    item = { ...item, referrer: '' }; await done(13); assert.strictEqual(asked.length, 1, 'a file from nowhere is not asked about'); item = { ...item, referrer: 'https://supplier.meesho.com/' }; const cap = W.mlwIo.capture(1); await done(10); cap.stop(); cap.stop(); assert.strictEqual(asked.length, 1, 'not while Dispatch is taking a file');
    await done(11); assert.strictEqual(asked.length, 2);
    const cap2 = W.mlwIo.capture(1); kept.on({ id: 12, url: 'data:application/pdf;base64,JVBERg==' }); await cap2.done; cap2.stop(); await done(12); assert.strictEqual(asked.length, 2, 'the file Dispatch took itself is not asked about');
    delete global.chrome; delete global.printedAmong; }
  ok('a label file he downloads himself asks about the orders Dispatch made and has no Yes for, and only then');
  // Review, 14 Dec: two parcels, one label; the tab counting orders; the list read after a box.
  { const two = rows.concat([{ orderId: 'A', sub: 'A_2', due: '17 Nov', notDownloaded: true }]);
    const t = io({ answer: m => m.type === 'KC_LABEL_ROWS' ? { ok: true, tab: 7, rows: two } : { ok: true }, seen: async (r, whole) => { t.whole = whole; return []; }, wait: async () => {} });
    const got = await W.meeshoLabelWalk(day(18, 12), t, true, 1); assert.deepStrictEqual([got.orderIds, got.parcels], [['A'], { A: 2 }]);
    assert.strictEqual(t.whole, false, 'seven rows, six orders: an order may be unread'); assert.match(got.note, /7 rows for 6 orders/);
    const out = await W.mlwCheckFile(got, { rows: [{ orderId: 'A', page: 1 }], alreadyPrinted: [] }, async () => ({ ok: true }), async () => {}, () => null);
    assert.deepStrictEqual(out.orderIds, []); assert.match(out.note, /Not every parcel's label came for A/);
    const skipped = await W.meeshoLabelWalk(day(18, 12), io(), true, 0, null, null, ['A']); assert.deepStrictEqual(skipped.orderIds, ['B', 'E']); }
  ok('both parcels are ticked and both labels asked for; rows are not mistaken for orders');
  { const row = (orderId, page) => ({ orderId, page }), asked = [];
    const came = { r: { outputs: ['box'], rows: [], leftOut: [], alreadyPrinted: [], count: { ordersOut: 1, text: 'Labels made for 1 of 2 orders; 1 could not be read.' } }, orderIds: ['A'], missing: [], none: false, note: '' };
    const walk = async (ids, skip) => { asked.push([ids, skip]); return { files: [{ name: 'f', base64: 'x' }], orderIds: ['B'] }; };
    const crop = async () => ({ ok: true, outputs: ['list'], rows: [row('B', 1)], leftOut: [], alreadyPrinted: [], count: { ordersOut: 1, text: 'Labels made for 1 of 1 orders.' } });
    let out = await W.mlwRetry(came, walk, crop, async () => {}, () => null, true);
    assert.deepStrictEqual([asked, out.orderIds, out.r.outputs, out.missing], [[[null, ['A']]], ['A', 'B'], ['box', 'list'], []]); assert.match(out.r.count.text, /2 labels made.*could not be read/);
    out = await W.mlwRetry(came, async () => { throw new Error('you came back'); }, crop, async () => {}, () => null, true);
    assert.deepStrictEqual(out.r.outputs, ['box']); assert.match(out.note, /newer orders were not looked at \(you came back\)/); }
  ok('after labels made earlier the list is read for the rest, in the same run, and a failed read is said');
  // Second read of the fixes: a short order is on paper already, so nothing in this run prints it again.
  { const row = (orderId, page) => ({ orderId, page }), asked = [], cuts = [];
    const came = { r: { outputs: ['box'], rows: [], leftOut: [], alreadyPrinted: [], count: { ordersOut: 1, text: 't.' } }, orderIds: ['A'], short: ['S'], missing: [], none: false, note: '' };
    const walk = async (ids, skip) => { asked.push([ids, skip]); return { files: [{ name: 'f', base64: 'ALL' }], orderIds: ['K'], parcels: { K: 1 } }; };
    const crop = async req => ({ ok: true, outputs: [req.files[0].base64], rows: req.files[0].base64 === 'ALL' ? [row('K', 1), row('S', 2)] : [row('K', 1)], leftOut: [], alreadyPrinted: [], count: { ordersOut: 1, text: 't.' } });
    const out = await W.mlwRetry(came, walk, crop, async () => {}, (b, pages) => { cuts.push(pages); return 'CUT'; }, true);
    assert.deepStrictEqual([asked, cuts, out.r.outputs, out.orderIds, out.missing], [[[null, ['A', 'S']]], [[2]], ['box', 'CUT'], ['A', 'K'], []]); }
  ok('an order counted short is not fetched or printed again in the same run');
  finished = true;
  console.log(n + ' checks passed');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
