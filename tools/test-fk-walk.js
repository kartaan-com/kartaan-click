// Checks for the Flipkart label walk (R943 F1): fk-label-walk.js with stand-ins, content/fk-label-walk.js (with the real content/fk-orders.js) on the
// saved real Flipkart To Pack > Pending RTD page. Run: node tools/test-fk-walk.js
// The page part needs jsdom (kept outside the repo: set KC_JSDOM to a folder holding node_modules/jsdom) and the saved page at
// D:\Click-saved-pages\2026-11-17 (order data, never in a repo). Either missing = the page part FAILS, it is not skipped.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
global.mlwDueDay = require('../meesho-label-walk.js').mlwDueDay;
const W = require('../fk-label-walk.js');
const cutTomorrow = (() => { const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(12, 0, 0, 0); return t.getTime(); })();   // the walk reads the real clock: a cutoff at noon tomorrow makes the 'Tomorrow' group due on any day
const day = (d, h = 12) => new Date(2026, 11, d, h, 0).getTime();   // 2026-12-<d>
let n = 0; const ok = name => { n++; console.log('ok ' + name); };
let finished = false;
process.on('exit', code => { if (!finished && !code) { console.error('FAILED: a check never came back'); process.exitCode = 1; } });
const PDF = Buffer.from('%PDF-1.4 label').toString('base64');

// ── dates, picking, what arrived ──
assert.strictEqual(W.fkwDueDay('Dispatch by 12 PM, Today', day(9, 15)), day(9, 0));
assert.strictEqual(W.fkwDueDay('Dispatch by 12 PM, Tomorrow', day(9, 15)), day(10, 0));
assert.strictEqual(W.fkwDueDay('Dispatch by 12 PM, 12 Dec', day(9, 15)), day(12, 0));
assert.strictEqual(W.fkwDueDay('Breached Orders', day(9, 15)), 0);
assert.strictEqual(W.fkwDueDay('Smart Groups', day(9, 15)), null); ok('group names are read: Today, Tomorrow, a date, Breached; anything else is null');
const groups = [{ label: 'Breached Orders', count: 1 }, { label: 'Dispatch by 12 PM, Today', count: 2 }, { label: 'Dispatch by 12 PM, Tomorrow', count: 3 }, { label: 'Dispatch by 12 PM, 14 Dec', count: 4 }, { label: 'Dispatch by 12 PM, Today', count: 0 }, { label: 'Weird', count: 5 }];
assert.deepStrictEqual(W.fkwPick(groups, day(10, 12), day(9, 15)), ['Breached Orders', 'Dispatch by 12 PM, Today', 'Dispatch by 12 PM, Tomorrow']); ok('due by the cutoff day, overdue first, empty and unreadable groups left alone');
assert.deepStrictEqual(W.fkwArrived([{ sku: 'A', count: 1 }, { sku: 'B', count: 2 }], [{ sku: 'A', count: 1 }, { sku: 'B', count: 3 }, { sku: 'C', count: 1 }, { sku: 'C', count: 1 }]), { B: 1, C: 2 }); ok('what arrived on Pending RTD is the difference, by SKU');

// ── the walk, with stand-ins ──
const io = (o = {}) => {
  const calls = [], tab = { id: 7 }; let presses = 0;
  const io0 = {
    calls, tab: async () => tab, toPack: async t => t, idle: async () => true, pause: async () => {}, alive: () => () => {},
    call: async (id, m) => { calls.push(m.type + (m.sub ? ':' + m.sub : '')); if (m.type === 'KC_FK_PRESS') presses++; const x = (o.answer && o.answer(m)) || ({
      KC_FK_SUB: { ok: true }, KC_FK_ROWS: { ok: true, rows: [] }, KC_FK_STATE: { ok: true, groups: [{ label: 'Dispatch by 12 PM, Tomorrow', count: 2 }] }, KC_FK_PRESS: { ok: true, sku: 'S', count: 1 },
    })[m.type]; return m.type === 'KC_FK_STATE' && x && x.labelRows === undefined ? { ...x, labelRows: 10 - presses } : x; },   // each press takes one row off Pending Label
    capture: async () => o.capture ? o.capture() : { done: Promise.resolve({ base64: PDF, via: 'page catch' }), stop: async () => { calls.push('stop'); } },
    after: (t, k) => async outputs => { calls.push('afterPrint'); return 'rtd'; },
  };
  return io0;
};
(async () => {
  // What may be pressed after his Yes: only what arrived, never more than printed, never an order already waiting, nothing when a label was left out.
  { const sk = (n, c = 1) => ({ sku: n, count: c });
    const job = (before, ordersOut, o = {}) => ({ before, ordersOut, leftOut: 0, had: W.fkwHad([], before), ...o });
    assert.deepStrictEqual(W.fkwMarkPlan(job([], 1), [sk('A')]), { mark: { A: 1 }, wait: {}, said: '' });
    assert.deepStrictEqual(W.fkwMarkPlan(job([sk('B')], 1), [sk('B'), sk('A')]).mark, { A: 1 });
    const same = W.fkwMarkPlan(job([sk('X')], 1), [sk('X', 2)]); assert.deepStrictEqual(same.mark, {}); assert.match(same.said, /NOT pressed on X \(other orders of it are already on Pending RTD/);
    const more = W.fkwMarkPlan(job([], 1), [sk('A'), sk('C')]); assert.deepStrictEqual(more.mark, {}); assert.ok(/gained 2 order\(s\) but only 1 label/.test(more.said));
    const out = W.fkwMarkPlan(job([], 1, { leftOut: 1 }), [sk('A')]); assert.deepStrictEqual(out.mark, {}); assert.ok(/left 1 label/.test(out.said));
    assert.deepStrictEqual(W.fkwMarkPlan(job([], 2), []).mark, {}, 'he pressed it himself');
    ok('Mark RTD plan: arrived only, capped at printed, an older order never pressed, a left-out label stops it');
    // Two prints open. Print 1 put A x2 and B there, print 2 put A and C there.
    const two = () => { const one = job([], 3), next = [sk('A', 2), sk('B')], t = job(next, 2, { had: W.fkwHad([one], next) }); return [one, t]; }, page = [sk('A', 3), sk('B'), sk('C')];
    let [a, b] = two(); assert.deepStrictEqual(a.after, [sk('A', 2), sk('B')]); assert.deepStrictEqual(b.had, [], 'print 1 explains what was there');
    let p = W.fkwMarkPlan(a, page, [b]); assert.deepStrictEqual([p.mark, p.wait], [{ B: 1 }, { A: 2 }], 'Yes to print 1 never touches C, and A waits: whose row is whose cannot be told'); assert.match(p.said, /waits on A until you answer the other print/);
    b.owed = W.fkwOwe(undefined, { own: p.wait, ids: ['1', '2', '3'], pressed: 1 });
    assert.deepStrictEqual(W.fkwMarkPlan(b, [sk('A', 3), sk('C')]), { mark: { A: 3, C: 1 }, wait: {}, said: '' }, 'then Yes to print 2 presses all of it');
    [a, b] = two(); p = W.fkwMarkPlan(b, page, [a]); assert.deepStrictEqual([p.mark, p.wait], [{ C: 1 }, { A: 1 }], 'the newer answered first: the same the other way round');
    a.owed = W.fkwOwe(undefined, { own: p.wait, ids: ['4', '5'], pressed: 1 }); assert.deepStrictEqual(W.fkwMarkPlan(a, [sk('A', 3), sk('B')]).mark, { A: 3, B: 1 });
    [a, b] = two(); p = W.fkwMarkPlan(a, page, []); assert.deepStrictEqual([p.mark, p.wait], [{ B: 1 }, {}], 'No to print 2: its A is still there, so A is left to him'); assert.match(p.said, /NOT pressed on A/);
    // He pressed one A by hand while both are open: still nobody knows whose the two that are left are.
    [a, b] = two(); p = W.fkwMarkPlan(a, [sk('A', 2), sk('C')], [b]); assert.deepStrictEqual([p.mark, p.wait], [{}, { A: 2 }]);
    // An order on Pending RTD that no open print explains keeps its SKU off limits, also for a print with a label left out.
    a = job([sk('A')], 1); assert.deepStrictEqual(W.fkwHad([a], [sk('A', 2)]), ['A']); a = job([], 1, { leftOut: 1 }); assert.deepStrictEqual(W.fkwHad([a], [sk('A')]), ['A']);
    const closed = [sk('Z')]; a = job([], 1, { after: closed }); W.fkwHad([a], [sk('A')]); assert.strictEqual(a.after, closed, 'a print already closed by the next one keeps its end');
    assert.deepStrictEqual(W.fkwHad([job([], 1, { after: [], owed: { own: { A: 1 }, ids: ['9'], pressed: 0 } })], [sk('A')]), [], 'what waits from an earlier Yes is explained too');
    assert.deepStrictEqual(W.fkwOwe({ own: { A: 1 }, ids: ['1'], pressed: 2 }, { own: { A: 1, B: 1 }, ids: ['2'], pressed: 3 }), { own: { A: 2, B: 1 }, ids: ['1', '2'], pressed: 5 });
    ok('two Flipkart prints with no answer: each Yes presses only its own orders, a SKU both have waits for the other answer, then all is pressed at once'); }
  { const job = { before: [], labels: 1, ordersOut: 1, leftOut: 0, had: [] };
    const one = io({ answer: m => m.type === 'KC_FK_ROWS' ? { ok: true, rows: [{ sku: 'A', count: 1 }] } : m.type === 'KC_FK_MARK' ? { ok: true, marked: 1 } : null }); one.front = async () => { one.calls.push('front'); };
    assert.deepStrictEqual(await W.fkwMarkAfterYes(job, [], one), { marked: 1, wait: {}, said: 'Mark RTD pressed on 1 of 1 order(s).' }); assert.deepStrictEqual(one.calls, ['front', 'KC_FK_SUB:rtd', 'KC_FK_ROWS', 'KC_FK_MARK']);
    one.calls.length = 0; const w = await W.fkwMarkAfterYes({ ...job, after: [{ sku: 'A', count: 1 }] }, [{ ...job, had: ['A'] }], one); assert.deepStrictEqual([w.marked, w.wait], [0, { A: 1 }]); assert.match(w.said, /^Mark RTD NOT pressed: Mark RTD waits on A until/); assert.ok(!one.calls.includes('KC_FK_MARK'));
    const bad = io({ answer: m => m.type === 'KC_FK_SUB' ? { ok: false, reason: 'could not open the Pending RTD sub-tab' } : null }); const t = await W.fkwMarkAfterYes(job, [], bad);
    assert.ok(/NOT pressed/.test(t.said) && /press it yourself/.test(t.said) && !bad.calls.includes('KC_FK_MARK')); assert.deepStrictEqual([t.marked, t.wait], [0, {}]);
    const lo = io({ answer: m => m.type === 'KC_FK_ROWS' ? { ok: true, rows: [{ sku: 'A', count: 1 }] } : null }); assert.ok(/NOT pressed/.test((await W.fkwMarkAfterYes({ ...job, leftOut: 1 }, [], lo)).said) && !lo.calls.includes('KC_FK_MARK'));
    ok('after his Yes: the Flipkart tab is brought to the front, Mark RTD is pressed once; any fault says so and presses nothing'); }
  // "Test: mark RTD now": only the Pending RTD step, exactly one order, exactly one Mark RTD; anything else presses nothing.
  { const one = io({ answer: m => m.type === 'KC_FK_ROWS' ? { ok: true, rows: [{ sku: 'Bahubali DJ7', count: 1 }] } : m.type === 'KC_FK_MARK' ? { ok: true, marked: 1 } : null });
    const r1 = await W.fkwMarkNow(one); assert.strictEqual(JSON.stringify(r1), '{"ok":true,"marked":1,"sku":"Bahubali DJ7"}');
    assert.deepStrictEqual(one.calls, ['KC_FK_SUB:rtd', 'KC_FK_ROWS', 'KC_FK_MARK']);
    const none = io(); assert.strictEqual((await W.fkwMarkNow(none)).ok, false); assert.ok(!none.calls.includes('KC_FK_MARK'));
    const two = io({ answer: m => m.type === 'KC_FK_ROWS' ? { ok: true, rows: [{ sku: 'A', count: 1 }, { sku: 'B', count: 1 }] } : null }); assert.strictEqual((await W.fkwMarkNow(two)).ok, false); assert.ok(!two.calls.includes('KC_FK_MARK'));
    const grp = io({ answer: m => m.type === 'KC_FK_ROWS' ? { ok: true, rows: [{ sku: 'A', count: 3 }] } : null }); assert.strictEqual((await W.fkwMarkNow(grp)).ok, false); assert.ok(!grp.calls.includes('KC_FK_MARK'));
    ok('mark RTD now: one order gets one Mark RTD; none, two orders or a group of 3 press nothing and say why'); }
  let w = io(); let r = await W.flipkartWalk(cutTomorrow, w, true, 1);
  assert.deepStrictEqual(w.calls, ['KC_FK_SUB:rtd', 'KC_FK_ROWS', 'KC_FK_SUB:label', 'KC_FK_STATE', 'KC_FK_STATE', 'KC_FK_PRESS', 'KC_FK_STATE', 'stop']);
  assert.strictEqual(r.files.length, 1); assert.strictEqual(r.files[0].base64, PDF); assert.strictEqual(r.files[0].name, 'Flipkart_1.pdf'); assert.strictEqual(typeof r.afterPrint, 'function');
  assert.ok(!w.calls.includes('afterPrint') && !w.calls.includes('KC_FK_MARK')); ok('the test print: Pending RTD read first, ONE press, ONE file, and nothing marked RTD by the walk itself');

  w = io({ answer: m => m.type === 'KC_FK_STATE' ? { ok: true, groups: [{ label: 'Dispatch by 12 PM, 20 Dec', count: 2 }] } : undefined });
  { let left = 2; const sent = []; const w2 = io({ answer: m => { if (m.type === 'KC_FK_STATE') return { ok: true, groups: left ? [{ label: 'Dispatch by 12 PM, Tomorrow', count: left }] : [], labelRows: left }; if (m.type !== 'KC_FK_PRESS') return undefined; sent.push(!!m.oneRow); if (!m.oneRow) return { ok: false, reason: 'tick did not work' }; left--; return { ok: true, sku: 'S', count: 1 }; } });
    const f = await W.flipkartWalk(cutTomorrow, w2, true, 0); assert.strictEqual(f.files.length, 2); assert.deepStrictEqual(sent, [false, true, true]); assert.match(f.note, /row by row.*tick did not work/); ok('tick-all not working: nothing was pressed, so row by row, and it says why'); }
  r = await W.flipkartWalk(cutTomorrow, w, true, 1); assert.strictEqual(r.files.length, 0); assert.ok(/none is due by the cutoff/.test(r.note) && !w.calls.includes('KC_FK_PRESS')); ok('nothing due by the cutoff: nothing pressed, the groups are named');
  w = io({ answer: m => m.type === 'KC_FK_STATE' ? { ok: true, groups: [] } : undefined });
  r = await W.flipkartWalk(cutTomorrow, w, true, 1); assert.ok(/shows no orders/.test(r.note) && !w.calls.includes('KC_FK_PRESS')); ok('an empty Pending Label says so, pressing nothing');

  w = io({ capture: () => ({ done: Promise.reject(new Error('the label file did not come in time')), stop: async () => {} }) });
  await assert.rejects(W.flipkartWalk(cutTomorrow, w, true, 1), /Print Labels was pressed on Flipkart \(the order moved to Pending RTD\) but Dispatch could not take the label file/); ok('a label that never comes is an error that says the order moved to Pending RTD, and nothing was marked');
  w = io({ answer: m => m.type === 'KC_FK_STATE' ? { ok: false, reason: 'the To Pack page did not show its orders in time' } : undefined });
  await assert.rejects(W.flipkartWalk(cutTomorrow, w, true, 1), /not as Dispatch knows it/); assert.ok(!w.calls.includes('KC_FK_PRESS')); ok('a page that is not as known stops the walk, pressing nothing');
  w = io(); w.idle = async () => false;
  await assert.rejects(W.flipkartWalk(cutTomorrow, w, false, 1), e => e.used === true); assert.strictEqual(w.calls.length, 0); ok('computer in use: not one page action');
  w = io(); await W.flipkartWalk(cutTomorrow, w, true, 1); ok('Print now by hand does not wait for 3 idle minutes');
  // all, not only one: presses until the group is empty
  { let left = 2, pressed = 0; w = io({ answer: m => m.type === 'KC_FK_STATE' ? { ok: true, groups: left ? [{ label: 'Dispatch by 12 PM, Tomorrow', count: left }] : [] } : m.type === 'KC_FK_PRESS' ? (pressed++, left--, { ok: true, sku: 'S', count: 1 }) : undefined });
    r = await W.flipkartWalk(cutTomorrow, w, true, 0); assert.strictEqual(pressed, 2); assert.strictEqual(r.files.length, 2); assert.deepStrictEqual(r.files.map(f => f.name), ['Flipkart_1.pdf', 'Flipkart_2.pdf']); ok('all orders: one press at a time until the due group is empty, files named in order'); }
  { let k = 0; w = io({ capture: () => ({ done: ++k === 2 ? Promise.reject(new Error('late')) : Promise.resolve({ base64: PDF }), stop: async () => {} }) });
    r = await W.flipkartWalk(cutTomorrow, w, true, 0); assert.strictEqual(r.files.length, 1); assert.ok(/Stopped after 1 label/.test(r.note) && typeof r.afterPrint === 'function'); ok('a fault after the first label: it is handed on, the rest stop, and it says so'); }

  // ── the page-world catch, against a stand-in page ──
  { const posted = []; global.window = { postMessage: (m, o) => posted.push(m), location: { origin: 'https://seller.flipkart.com' } }; global.location = global.window.location;
    class B { constructor(s, t) { this.s = Buffer.from(s); this.size = this.s.length; } slice(a, b) { const x = this.s.subarray(a, b); return { text: async () => x.toString() }; } async arrayBuffer() { return this.s.buffer.slice(this.s.byteOffset, this.s.byteOffset + this.s.length); } }
    global.Blob = B; let made = 0; global.URL = { createObjectURL: () => 'blob:https://seller.flipkart.com/' + (++made) };
    W.fkCatchMain('tok1', 1000); const flush = () => new Promise(r => setTimeout(r, 20));
    URL.createObjectURL(new B('%PDF-1.4 x')); await flush(); assert.strictEqual(posted.length, 1); assert.strictEqual(posted[0].kcFkCatch, 'tok1'); assert.strictEqual(Buffer.from(posted[0].b64, 'base64').toString(), '%PDF-1.4 x');
    URL.createObjectURL(new B('%PDF-1.4 y')); await flush(); assert.strictEqual(posted.length, 1); ok('catch: the first PDF is posted with the token, once; a second needs a new token');
    W.fkCatchMain('tok2', 1000); URL.createObjectURL(new B('<html>')); URL.createObjectURL(new B('%PDF-' + 'x'.repeat(2000))); await flush(); assert.strictEqual(posted.length, 1); ok('catch: a non-PDF and a file over the size cap are ignored');
    W.fkCatchMain(null, 0); URL.createObjectURL(new B('%PDF-1.4 z')); await flush(); assert.strictEqual(posted.length, 1); assert.strictEqual(made, 5); ok('catch: switched off, nothing is posted, and the page still gets its address');
    delete global.window; delete global.location; delete global.Blob; delete global.URL; }

  // ── the page side, on the saved real Pending RTD page ──
  const jsdomDir = process.env.KC_JSDOM, saved = 'D:\\Click-saved-pages\\2026-11-17\\flipkart-to-pack-pending-rtd-2026-11-17.html', savedLabel = 'D:\\Click-saved-pages\\2026-11-17\\flipkart-to-pack-pending-label-EMPTY-2026-11-17.html';
  assert.ok(jsdomDir && fs.existsSync(saved) && fs.existsSync(savedLabel), 'the page part needs KC_JSDOM and the saved pages; it is not skipped');
  const { JSDOM } = require(path.join(jsdomDir, 'node_modules', 'jsdom'));
  const hash = '#dashboard/active-orders?query=' + encodeURIComponent('{"activeShipmentTile":"pendingToPack"}');
  let window, handler, sent = [];
  const load = html => {
    const dom = new JSDOM(html, { url: 'https://seller.flipkart.com/index.html' + hash, runScripts: 'outside-only', pretendToBeVisual: true }); window = dom.window;
    window.Element.prototype.getBoundingClientRect = () => ({ width: 100, height: 30, top: 0, left: 0, right: 100, bottom: 30 });
    window.Element.prototype.scrollIntoView = () => {};
    // jsdom has no innerText; a browser's leaves out an icon's <title>, so this does too (else 'check' and 'package_2' sit in the row text).
    Object.defineProperty(window.HTMLElement.prototype, 'innerText', { configurable: true, get() { const c = this.cloneNode(true); c.querySelectorAll('svg title, script, style').forEach(x => x.remove()); return c.textContent; } });
    window.chrome = { runtime: { id: 'me', onMessage: { addListener: f => { handler = f; } }, sendMessage: m => sent.push(m) }, storage: { onChanged: { addListener() {} }, local: { get: async () => ({}), set: async () => {} } } };
    for (const f of ['../content/kc-accept-rules.js', '../content/fk-orders.js', '../content/fk-label-walk.js']) window.eval(fs.readFileSync(path.join(__dirname, f), 'utf8'));
    return msg => new Promise(res => { if (handler(msg, { id: 'me' }, res) !== true) res(undefined); });
  };
  // On the real page the Print Labels button above the list is greyed out until the box over the table is ticked: the saved page cannot do that itself.
  const bulkOnTick = hits => { const d = window.document, bulk = () => [...d.querySelectorAll('button')].find(b => b.textContent.trim() === 'Print Labels' && !b.closest('table'));
    d.addEventListener('change', e => { if (e.target.closest('[data-testid="grid-component-header-selection"]')) bulk().disabled = !e.target.checked; });
    bulk().addEventListener('click', () => hits.push('bulk')); };
  const html = fs.readFileSync(saved, 'utf8');
  let send = load(html);
  const rows = (await send({ type: 'KC_FK_ROWS' })).rows;
  assert.strictEqual(rows.length, 28); assert.ok(rows.every(r => r.sku && Number.isInteger(r.count) && r.count >= 1)); ok('page: the saved Pending RTD page gives 28 rows with SKU and order count');
  const g = await send({ type: 'KC_FK_STATE' }); assert.strictEqual(JSON.stringify(g.groups), JSON.stringify([{ label: 'Dispatch by 12 PM, Today', count: 28 }])); assert.strictEqual(g.labelRows, 0); ok('page: the group is read by its words and count; no Print Labels row on Pending RTD');
  const bad = await new Promise(res => handler({ type: 'KC_FK_ROWS' }, { id: 'someone-else' }, res) === undefined ? res('ignored') : 0); assert.strictEqual(bad, 'ignored'); ok('page: a message from another extension is ignored');
  // Mark RTD: the first row of the first SKU; the page itself removes the row, as Flipkart does
  { send = load(html); const d = window.document; const trs = () => [...d.querySelectorAll('tbody tr[data-testid^="grid-component-row"]')];
    const first = rows[0].sku; let clicks = 0;
    for (const b of d.querySelectorAll('button')) if (/^mark rtd$/i.test(b.textContent.trim())) b.addEventListener('click', () => { clicks++; b.closest('tr').remove(); });
    const r1 = await send({ type: 'KC_FK_MARK', sku: first, n: 2 }); assert.strictEqual(r1.ok, true); assert.strictEqual(r1.marked, 2); assert.strictEqual(clicks, 2); assert.strictEqual(trs().length, 26); ok('page: Mark RTD on 2 rows of one SKU presses exactly 2 Mark RTD buttons');
    const r0 = await send({ type: 'KC_FK_MARK', sku: 'NO-SUCH-SKU', n: 5 }); assert.strictEqual(r0.marked, 0); assert.strictEqual(clicks, 2); ok('page: a SKU that is not there is never pressed'); }
  { const o = JSON.stringify(sent); assert.ok(!/Mark RTD/.test(o)); }
  // The empty Pending Label page: nothing to print, nothing pressed
  { send = load(fs.readFileSync(savedLabel, 'utf8')); const st = await send({ type: 'KC_FK_STATE' }); assert.strictEqual(st.ok, true); assert.strictEqual(st.labelRows, 0); const p = await send({ type: 'KC_FK_PRESS', pill: null }); assert.strictEqual(p.none, true); ok('page: the empty Pending Label page: no rows, and a press finds nothing to press'); }
  // The real Pending Label page with 2 orders (saved 9 Dec 2026): the group, the rows, and a press that lands on exactly one Print Labels button
  { const p2 = 'D:/Click-saved-pages/2026-12-09/flipkart-to-pack-pending-label-2orders-2026-12-09.html'; assert.ok(fs.existsSync(p2), 'the saved Pending Label page with orders is needed');
    send = load(fs.readFileSync(p2, 'utf8')); const st = await send({ type: 'KC_FK_STATE' });
    assert.strictEqual(st.ok, true); assert.strictEqual(JSON.stringify(st.groups), JSON.stringify([{ label: 'Dispatch by 12 PM, Tomorrow', count: 2 }])); assert.strictEqual(st.labelRows, 2);
    const hits = []; [...window.document.querySelectorAll('button')].filter(b => /^print labels?$/i.test(b.textContent.trim()) && !b.disabled).forEach((b, i) => b.addEventListener('click', () => hits.push(i)));
    bulkOnTick(hits);
    const pr = await send({ type: 'KC_FK_PRESS', pill: null, single: true }); assert.strictEqual(pr.ok, true, JSON.stringify(pr)); assert.ok(pr.sku && pr.count >= 1); assert.strictEqual(JSON.stringify(hits), '[0]', JSON.stringify(hits) + ' ' + JSON.stringify(pr));
    ok('page: the real Pending Label page: one group "Dispatch by 12 PM, Tomorrow" (2), two Print Labels rows, and the test press lands on exactly the first row button');
    hits.length = 0; const all = await send({ type: 'KC_FK_PRESS', pill: null }); assert.strictEqual(all.ok, true, JSON.stringify(all)); assert.strictEqual(all.count, 2); assert.strictEqual(JSON.stringify(hits), '["bulk"]', JSON.stringify(hits));
    assert.ok(window.document.querySelector('[data-testid="grid-component-header-selection"] input').checked);
    ok('page: the real Pending Label page: all orders ticked and the one Print Labels button above the list pressed once, no row button'); }
  for (const [n, pressed] of [[2, true], [1, false]]) {   // live, 11 Dec: the button reads "Print N Labels"
    send = load(fs.readFileSync('D:/Click-saved-pages/2026-12-09/flipkart-to-pack-pending-label-2orders-2026-12-09.html', 'utf8')); await send({ type: 'KC_FK_STATE' });
    const hits = []; bulkOnTick(hits);
    const b = [...window.document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Print Labels' && !x.closest('table'));
    window.document.addEventListener('change', () => { b.textContent = 'Print ' + n + ' Labels'; });
    const r = await send({ type: 'KC_FK_PRESS', pill: null }); assert.strictEqual(r.ok, pressed, JSON.stringify(r)); assert.strictEqual(hits.length, pressed ? 1 : 0);
    ok('page: "Print ' + n + ' Labels" with 2 orders is ' + (pressed ? 'pressed once' : 'not pressed'));
  }

  // His live page, 9 Dec 2026 (Control's read): Active Orders opens on To Accept, which has no sub-tabs; the To Pack tile brings them; Pending RTD with 0 shows
  // "There is nothing pending here!" and picks no colour-free marker. Built from the saved real page, so the rows and the chips are the real ones.
  { const p2 = 'D:/Click-saved-pages/2026-12-09/flipkart-to-pack-pending-label-2orders-2026-12-09.html';
    const mk = () => { send = load(fs.readFileSync(p2, 'utf8')); const d = window.document;
      const chips = [...d.querySelectorAll('button')].filter(b => /^Pending (Label|RTD)/.test(b.textContent.trim())), tile = d.querySelector('[data-testid="tile-pending-to-pack"]');
      assert.ok(tile && chips.length === 2, 'the tile and both chips are on the saved page');
      return { d, tile, label: chips.find(b => /Label/.test(b.textContent)), rtd: chips.find(b => /RTD/.test(b.textContent)), rows: [...d.querySelectorAll('tbody tr')], tbody: d.querySelector('tbody') }; };
    // 1. on To Accept: no chips; the tile must be pressed, then Pending RTD (0 orders) is pressed and shows the empty words
    { const x = mk(), holder = x.label.parentElement, rtdHolder = x.rtd.parentElement; let tilePressed = 0, rtdPressed = 0, labelRows;
      x.label.remove(); x.rtd.remove(); labelRows = x.rows.map(r => r.remove() || r); x.d.querySelectorAll('button').forEach(b => { if (/^print labels?$/i.test(b.textContent.trim())) b.remove(); });
      x.tile.addEventListener('click', () => { tilePressed++; holder.appendChild(x.label); rtdHolder.appendChild(x.rtd); });
      x.rtd.addEventListener('click', () => { rtdPressed++; const m = x.d.createElement('div'); m.textContent = 'Everything is marked Ready to Dispatch. There is nothing pending here!'; x.d.body.appendChild(m); });
      const r = await send({ type: 'KC_FK_SUB', sub: 'rtd' }); assert.strictEqual(r.ok, true, JSON.stringify(r)); assert.strictEqual(tilePressed, 1); assert.strictEqual(rtdPressed, 1);
      const rows = await send({ type: 'KC_FK_ROWS' }); assert.strictEqual(rows.ok, true); assert.strictEqual(rows.rows.length, 0); ok('page: on To Accept the To Pack tile is pressed first, then Pending RTD; its empty words end the wait; zero rows are read'); }
    // 2. Pending RTD (empty words showing) -> Pending Label: the stale empty words of the other sub-tab must not end the wait; the rows must
    { const x = mk(), at = Date.now(); const m = x.d.createElement('div'); m.textContent = 'There is nothing pending here!'; x.d.body.appendChild(m);
      x.rows.forEach(r => r.remove()); x.d.querySelectorAll('button').forEach(b => { if (/^print labels?$/i.test(b.textContent.trim())) b.remove(); });
      let back = null; x.label.addEventListener('click', () => { m.remove(); setTimeout(() => { x.rows.forEach(r => x.tbody.appendChild(r)); back = Date.now(); }, 2500); });
      const r = await send({ type: 'KC_FK_SUB', sub: 'label' }); assert.strictEqual(r.ok, true, JSON.stringify(r)); assert.ok(back, 'it waited until the label rows were back'); ok('page: Pending Label after Pending RTD waits for its own rows, not the empty words of the other sub-tab'); }
    // 3. no tile and no chips: a plain, named failure, nothing pressed
    { const x = mk(); x.label.remove(); x.rtd.remove(); x.tile.remove(); const r = await send({ type: 'KC_FK_SUB', sub: 'rtd' }); assert.strictEqual(r.ok, false); assert.ok(/Pending RTD/.test(r.reason)); ok('page: no To Pack tile and no sub-tabs: it says so and presses nothing'); }
  }
  // More than one page: the saved 28-row page, made to show 20 a page (page 2 holds the other 8). The box is set to 100 first; with the box ignored, the pages are walked.
  for (const sizeWorks of [true, false]) {
    send = load(html); window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' }); const d = window.document;
    const rowSel = 'tr[data-testid^="grid-component-row"]', all = [...d.querySelectorAll(rowSel)].map(r => r.cloneNode(true)), tb = d.querySelector(rowSel).parentElement; assert.strictEqual(all.length, 28);
    const show = (a, b) => { for (const r of [...d.querySelectorAll(rowSel)]) r.remove(); all.slice(a, b).forEach(r => tb.appendChild(r.cloneNode(true))); };
    const trig = [...d.querySelectorAll('[data-testid="trigger-single-select"]')].find(x => /Items/.test(x.textContent)), val = [...trig.querySelectorAll('div')].find(x => /^\d+$/.test(x.textContent.trim())); val.textContent = '20'; show(0, 20);
    const p1 = d.querySelector('[data-testid="page-1"]'), p2 = p1.cloneNode(true); p2.setAttribute('data-testid', 'page-2'); p2.textContent = '2'; p1.after(p2); let size = 20;
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-testid^="page-"]'), l = e.target.closest('label[for="checkMarkOption_page-selector_100"]');
      if (b && size === 20) show(b.getAttribute('data-testid') === 'page-2' ? 20 : 0, b.getAttribute('data-testid') === 'page-2' ? 28 : 20);
      if (l && sizeWorks) { size = 100; val.textContent = '100'; show(0, 28); p2.remove(); }
    }, true);
    assert.strictEqual(JSON.stringify(await send({ type: 'KC_FK_SUB', sub: 'rtd' })), '{"ok":true}');
    const got = (await send({ type: 'KC_FK_ROWS' })).rows; assert.strictEqual(got.reduce((x, r) => x + r.count, 0), rows.reduce((x, r) => x + r.count, 0), 'every order counted');
    assert.strictEqual(size, sizeWorks ? 100 : 20); }
  ok('page: 20 a page: the box is set to 100 first; if that does not take, every page is walked and every order is counted');
  // The live Pending RTD page of 10 Dec 2026 with ONE order on it: its group holds two enabled "Mark RTD" buttons (the group row and a child line "0 Orders - N/A").
  { send = load(fs.readFileSync('D:/Click-saved-pages/2026-12-10/flipkart-to-pack-pending-rtd-1order-2026-12-10.html', 'utf8')); window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
    let clicks = 0; for (const b of window.document.querySelectorAll('button')) if (/^mark rtd$/i.test(b.textContent.trim())) b.addEventListener('click', () => clicks++);
    assert.strictEqual(JSON.stringify((await send({ type: 'KC_FK_SUB', sub: 'rtd' }))), '{"ok":true}');
    assert.strictEqual(JSON.stringify((await send({ type: 'KC_FK_ROWS' })).rows), '[{"sku":"Bahubali DJ7","count":1}]');
    await send({ type: 'KC_FK_MARK', sku: 'Bahubali DJ7', n: 1 }); assert.strictEqual(clicks, 1); ok('page: one order on Pending RTD counts once and gets exactly one Mark RTD press (the live page of 10 Dec)'); }
  // The whole walk on the three real pages saved live on 9 Dec 2026: landing (To Accept) -> To Pack tile -> Pending RTD (empty) -> Pending Label -> one press.
  { const dir = 'D:/Click-saved-pages/2026-12-09/', rd = n => fs.readFileSync(dir + n + '-2026-12-09.html', 'utf8');
    const pages = { landing: rd('flipkart-landing-to-accept'), rtd: rd('flipkart-to-pack-pending-rtd-EMPTY'), label: rd('flipkart-to-pack-pending-label-2orders') };
    send = load(pages.landing); window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });   // jsdom takes ~30 ms a call on these big pages; every element here is visible anyway
    const d = window.document, bodyOf = h => new JSDOM(h).window.document.body.innerHTML, hits = [], seen = [];
    d.addEventListener('click', e => {
      const t = e.target.closest('[data-testid="tile-pending-to-pack"]'), b = e.target.closest('button'), txtB = b ? b.textContent.trim() : '';
      if (t) { seen.push('tile'); d.body.innerHTML = bodyOf(pages.label); }
      else if (/^Pending RTD/.test(txtB)) { seen.push('rtd'); d.body.innerHTML = bodyOf(pages.rtd); }
      else if (/^Pending Label/.test(txtB)) { seen.push('label'); d.body.innerHTML = bodyOf(pages.label); }
      else if (/^print labels?$/i.test(txtB) && !b.disabled) hits.push(txtB);
    }, true);
    d.addEventListener('change', e => { if (e.target.closest('[data-testid="grid-component-header-selection"]')) [...d.querySelectorAll('button')].find(b => b.textContent.trim() === 'Print Labels' && !b.closest('table')).disabled = false; });
    assert.strictEqual(JSON.stringify((await send({ type: 'KC_FK_SUB', sub: 'rtd' }))), '{"ok":true}');
    assert.strictEqual(JSON.stringify((await send({ type: 'KC_FK_ROWS' })).rows), '[]');
    assert.strictEqual(JSON.stringify((await send({ type: 'KC_FK_SUB', sub: 'label' }))), '{"ok":true}');
    const st = await send({ type: 'KC_FK_STATE' }); assert.strictEqual(st.ok, true); assert.strictEqual(st.labelRows, 2); assert.strictEqual(JSON.stringify(st.groups), JSON.stringify([{ label: 'Dispatch by 12 PM, Tomorrow', count: 2 }]));
    const pr = await send({ type: 'KC_FK_PRESS', pill: null }); assert.strictEqual(pr.ok, true); assert.strictEqual(hits.length, 1);
    assert.strictEqual(JSON.stringify(seen), '["tile","rtd","label"]'); ok('page: the real walk on the three saved live pages: landing, To Pack tile, Pending RTD (empty), Pending Label, exactly one Print Labels press'); }
  // A window just opened: the page is drawn a few seconds after it reports loaded (HP, 10 Dec 11:45)
  { const dom = new JSDOM('<body></body>', { url: 'https://seller.flipkart.com/index.html#dashboard/active-orders', runScripts: 'outside-only' }); window = dom.window; window.chrome = { runtime: { id: 'me', onMessage: { addListener: f => { handler = f; } }, sendMessage() {} }, storage: { onChanged: { addListener() {} }, local: { get: async () => ({}), set: async () => {} } } };
    for (const f of ['../content/kc-accept-rules.js', '../content/fk-orders.js', '../content/fk-label-walk.js']) window.eval(fs.readFileSync(path.join(__dirname, f), 'utf8'));
    window.Element.prototype.getBoundingClientRect = () => ({ width: 100, height: 30, top: 0, left: 0, right: 100, bottom: 30 });
    window.Element.prototype.scrollIntoView = () => {};
    setTimeout(() => { window.document.body.innerHTML = '<button>Pending Label<div>0</div></button><button>Pending RTD<div>0</div></button><p>nothing pending in here. Your packing desk is clear</p>'; }, 2000);
    const r = await new Promise(res => handler({ type: 'KC_FK_SUB', sub: 'rtd' }, { id: 'me' }, res)); assert.strictEqual(JSON.stringify(r), '{"ok":true}'); ok('page: a page still drawing is waited for, not given up on'); }
  // No orders at all: the tile says 0 and the page has no sub-tabs (HP, 10 Dec)
  { const dom = new JSDOM('<body><div data-testid="tile-pending-to-pack"><div>0</div><div>To Pack</div></div><p>Your packing desk is clear</p></body>', { url: 'https://seller.flipkart.com/index.html#dashboard/active-orders', runScripts: 'outside-only' }); window = dom.window; window.chrome = { runtime: { id: 'me', onMessage: { addListener: f => { handler = f; } }, sendMessage() {} }, storage: { onChanged: { addListener() {} }, local: { get: async () => ({}), set: async () => {} } } };
    for (const f of ['../content/kc-accept-rules.js', '../content/fk-orders.js', '../content/fk-label-walk.js']) window.eval(fs.readFileSync(path.join(__dirname, f), 'utf8'));
    const r = await new Promise(res => handler({ type: 'KC_FK_SUB', sub: 'rtd' }, { id: 'me' }, res)); assert.strictEqual(JSON.stringify(r), '{"ok":true,"none":true}'); ok('page: To Pack tile at 0: nothing to print, nothing pressed'); }
  { const w = io({ answer: m => m.type === 'KC_FK_SUB' ? { ok: true, none: true } : null }); const r = await W.flipkartWalk(day(9, 12), w, true);
    assert.strictEqual(r.files.length, 0); assert.ok(/0 orders/.test(r.note)); assert.deepStrictEqual(w.calls, ['KC_FK_SUB:rtd']); ok('walk: no orders on To Pack: ends with a note, presses nothing'); }
  // A page that is not To Pack
  { const dom = new JSDOM('<body></body>', { url: 'https://seller.flipkart.com/index.html#dashboard/home', runScripts: 'outside-only' }); window = dom.window; window.chrome = { runtime: { id: 'me', onMessage: { addListener: f => { handler = f; } } } }; window.eval(fs.readFileSync(path.join(__dirname, '../content/fk-label-walk.js'), 'utf8'));
    const r = await new Promise(res => handler({ type: 'KC_FK_STATE' }, { id: 'me' }, res)); assert.strictEqual(r.ok, false); ok('page: without the page script, it says to reload the Flipkart tab'); }
  finished = true; console.log(n + ' checks passed'); process.exit(0);
})().catch(e => { console.error('FAILED', e); process.exitCode = 1; process.exit(1); });
