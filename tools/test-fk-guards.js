// The Flipkart steps that could miss an order or take one twice (R981): small made-up pages, so it runs in seconds.
// The saved real pages are in test-fk-walk.js. Run: node tools/test-fk-guards.js   (needs jsdom: set KC_JSDOM to its folder)
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const { JSDOM } = require(path.join(process.env.KC_JSDOM || '.', 'node_modules', 'jsdom'));
global.mlwDueDay = require('../meesho-label-walk.js').mlwDueDay;
const W = require('../fk-label-walk.js');
let n = 0, finished = false; const ok = name => { n++; console.log('ok ' + name); };
process.on('exit', code => { if (!finished && !code) { console.error('FAILED: a check never came back'); process.exitCode = 1; } });

// ── the page script, on a made-up page; its helpers (fk-orders.js) are stood in for ──
const script = fs.readFileSync(path.join(__dirname, '../content/fk-label-walk.js'), 'utf8');
function page(body) {
  const dom = new JSDOM('<body>' + body + '</body>', { url: 'https://seller.flipkart.com/index.html', runScripts: 'outside-only' }), w = dom.window, d = w.document;
  let handler; const sent = [], clicks = [], shown = [];
  w.chrome = { runtime: { id: 'me', onMessage: { addListener: f => { handler = f; } }, sendMessage: m => sent.push(m) } };
  const all = s => [...d.querySelectorAll(s)], txt = el => el.textContent.replace(/\s+/g, ' ').trim();
  const api = {
    MODES: { label: 'L', pack: 'P' }, txt, isVisible: () => true, sleep: async () => {}, confirmModalIfAny: async () => {},
    waitFor: async f => { for (let i = 0; i < 3; i++) { const v = f(); if (v) return v; await new Promise(r => setImmediate(r)); } return null; },
    actionRowButtons: mode => all('[data-row="' + mode + '"]').filter(el => !el.closest('[hidden]')).map(el => { const node = el.closest(el.dataset.box || '.g'); return { el, sku: el.dataset.sku, count: el.dataset.count ? Number(el.dataset.count) : null, ctx: { node, text: txt(node) } }; }),
    sectionPills: () => all('.pill'), pillLabel: t => t.replace(/\s*\(\d+\)\s*$/, ''),
    humanClick: async el => { clicks.push(el.id || el.tagName); el.click(); },
    pageButtons: () => all('.page'), gotoPage: async (mode, i) => { shown.push(i); all('[data-page]').forEach(p => { p.hidden = Number(p.dataset.page) !== i; }); return true; },
  };
  w.__kcFkApi = api;
  w.eval(script);
  const send = msg => new Promise(res => handler(msg, { id: 'me' }, res));
  return { w, d, send, sent, clicks, shown };
}
const chips = '<button>Pending Label 3</button><button>Pending RTD 3</button>';
const row = (mode, id, sku, count, words = '') => '<div class="g">' + words + '<button id="' + id + '" data-row="' + mode + '" data-sku="' + sku + '"' + (count ? ' data-count="' + count + '"' : '') + '>go</button></div>';
const tickBox = '<div data-testid="grid-component-header-selection"><input type="checkbox" id="all"></div>';
const bulkPage = (label, rows) => page(chips + tickBox + '<table><tbody><tr><td><button id="intable">Print Labels</button></td></tr></tbody></table><button id="bulk">' + label + '</button>' + rows);

(async () => {
  { const p = page(chips + '<div class="w">' + row('L', 'a', 'S', 1) + '<button data-row="L" data-sku="S" data-count="1" data-box=".w">child</button></div>' + row('L', 'b', 'T', 0, '2 Orders ') + row('L', 'c', 'U', 0));
    const st = await p.send({ type: 'KC_FK_STATE' }); assert.strictEqual(st.labelRows, 3, JSON.stringify(st)); }
  ok('a child line that reads its whole group is not a second order');

  { const p = bulkPage('Print 2 Labels', row('L', 'a', 'S', 1) + row('L', 'b', 'T', 0, '2 Orders '));
    const r = await p.send({ type: 'KC_FK_PRESS' }); assert.strictEqual(r.ok, false); assert.ok(!p.clicks.includes('bulk') && !p.clicks.includes('intable') && !p.clicks.includes('a'), p.clicks.join()); }
  ok('a button that says fewer labels than the orders on the list is not pressed');
  for (const ticked of [false, true]) {
    const p = bulkPage('Print 3 Labels', row('L', 'a', 'S', 1) + row('L', 'b', 'T', 0, '2 Orders ')); p.d.getElementById('all').checked = ticked;
    const r = await p.send({ type: 'KC_FK_PRESS' }); assert.deepStrictEqual([r.ok, r.count], [true, 3]); assert.deepStrictEqual(p.clicks, ticked ? ['bulk'] : ['all', 'bulk']); assert.strictEqual(p.d.getElementById('all').checked, true);
  }
  ok('all orders: ticked once, the button above the list pressed once, no row button');

  { const p = bulkPage('Print Labels', row('L', 'a', 'S', 2)); const r = await p.send({ type: 'KC_FK_PRESS', single: true }); assert.strictEqual(r.ok, false); assert.deepStrictEqual(p.clicks, []); }
  { const p = bulkPage('Print Labels', row('L', 'a', 'S', 1) + row('L', 'b', 'T', 1)); const r = await p.send({ type: 'KC_FK_PRESS', single: true }); assert.deepStrictEqual([r.ok, r.sku, r.count, p.clicks], [true, 'S', 1, ['a']]); }
  { const p = bulkPage('Print Labels', row('L', 'a', 'S', 1) + row('L', 'b', 'T', 1)); await p.send({ type: 'KC_FK_PRESS', oneRow: true }); assert.deepStrictEqual(p.clicks, ['a']); }
  { const p = page(chips); assert.deepStrictEqual({ ...(await p.send({ type: 'KC_FK_PRESS' })) }, { ok: true, none: true }); }
  ok('one row: a group of 2 is refused for the test print, one press on the first row only, nothing on an empty list');

  { const p = page(chips + '<div class="pill" id="p1">Today (1)</div><div class="pill" id="p2">Tomorrow (1)</div><div id="list">' + row('L', 'a', 'S', 1) + '</div>');
    p.d.getElementById('p2').addEventListener('click', () => { p.d.getElementById('list').innerHTML = row('L', 'b', 'T', 1); });
    const r = await p.send({ type: 'KC_FK_PRESS', pill: 'Tomorrow', oneRow: true }); assert.deepStrictEqual([r.sku, p.clicks], ['T', ['p2', 'b']]);
    const no = await p.send({ type: 'KC_FK_PRESS', pill: 'Next week', oneRow: true }); assert.strictEqual(no.ok, false); assert.deepStrictEqual(p.clicks, ['p2', 'b']); }
  ok('the named group is opened before its press, and a group that is not there presses nothing');

  const pages = (a, b) => page(chips + '<span class="page">1</span><span class="page">2</span><div data-page="0">' + a + '</div><div data-page="1" hidden>' + b + '</div>');
  { const p = pages(row('P', 'a', 'S', 1), row('P', 'b', 'T', 2)); const r = await p.send({ type: 'KC_FK_ROWS' });
    assert.strictEqual(JSON.stringify(r.rows), '[{"sku":"S","count":1},{"sku":"T","count":2}]'); assert.deepStrictEqual(p.shown, [0, 1, 0]); }
  ok('every page of the list is counted once, then back to page 1');

  const mark = (p, ...ids) => ids.forEach(id => p.d.getElementById(id).addEventListener('click', e => e.target.closest('.g').remove()));
  { const p = page(chips + row('P', 'x', 'S', 3) + row('P', 'o', 'OTHER', 1) + row('P', 'a', 'S', 1) + row('P', 'b', 'S', 1) + row('P', 'c', 'S', 1)); mark(p, 'x', 'o', 'a', 'b', 'c');
    const r = await p.send({ type: 'KC_FK_MARK', sku: 'S', n: 2 }); assert.deepStrictEqual([r.marked, p.clicks], [2, ['a', 'b']]); }
  ok('mark RTD: exactly the number asked, never a group bigger than what is left, never another SKU');
  { const p = pages(row('P', 'a', 'OTHER', 1), row('P', 'b', 'S', 1)); mark(p, 'a', 'b'); const r = await p.send({ type: 'KC_FK_MARK', sku: 'S', n: 1 }); assert.deepStrictEqual([r.marked, p.clicks], [1, ['b']]); }
  ok('mark RTD: a row on another page is found there');
  { const p = page(chips + row('P', 'a', 'S', 1) + row('P', 'b', 'S', 1)); const r = await p.send({ type: 'KC_FK_MARK', sku: 'S', n: 2 }); assert.deepStrictEqual([r.ok, r.marked, p.clicks], [false, 0, ['a']]); }
  ok('mark RTD: a press that does nothing stops it, no second press');

  { const p = page(chips), say = t => p.w.dispatchEvent(new p.w.MessageEvent('message', { data: { kcFkCatch: t, b64: 'JVBERi0x', size: 6 }, source: p.w }));
    say('t1'); assert.strictEqual(p.sent.length, 0); await p.send({ type: 'KC_FK_ARM', token: 't1' }); say('other'); say('t1'); say('t1'); assert.strictEqual(p.sent.length, 1); }
  ok('one press, one label: a second copy of the same file is not taken');

  // ── the walk ──
  const io = press => { const calls = [], o = {
    tab: async () => ({ id: 7 }), toPack: async t => t, idle: async () => true, pause: async () => {}, after: () => () => {},
    call: async (id, m) => { calls.push(m.type); return m.type === 'KC_FK_STATE' ? { ok: true, labelRows: 2, groups: [{ label: 'Dispatch by 12 PM, Today', count: 2 }] } : m.type === 'KC_FK_PRESS' ? press : { ok: true, rows: [] }; },
    capture: async () => ({ done: Promise.resolve({ base64: 'JVBERi0x' }), stop: async () => {} }),
  }; o.calls = calls; return o; };
  const cut = Date.now() + 86400000, pressed = o => o.calls.filter(c => c === 'KC_FK_PRESS').length, real = global.setTimeout;
  global.setTimeout = f => real(f, 0);
  try { const o = io({ ok: true, sku: 'S', count: 2 }), r = await W.flipkartWalk(cut, o, true, 0); assert.deepStrictEqual([pressed(o), r.files.length], [1, 1]); assert.match(r.note, /did not leave Pending Label/); }
  finally { global.setTimeout = real; }
  ok('orders that stay on Pending Label after the press are never pressed again');
  { const o = io({ ok: true, none: true }), r = await W.flipkartWalk(cut, o, true, 0); assert.deepStrictEqual([pressed(o), r.files.length], [1, 0]); }
  ok('a press that finds no row takes no file and ends');
  { const posted = [], made = () => 'blob:x', had = { window: global.window, location: global.location, URL: global.URL, Blob: global.Blob };
    class B { constructor() { this.size = 9; } slice() { return { text: async () => '%PDF-' }; } async arrayBuffer() { return new Uint8Array([37, 80, 68, 70]).buffer; } }
    Object.assign(global, { window: { postMessage: m => posted.push(m) }, location: { origin: 'x' }, URL: { createObjectURL: made }, Blob: B });
    W.fkCatchMain('t', 1000); URL.createObjectURL(new B()); URL.createObjectURL(new B()); await new Promise(r => real(r, 20));
    Object.assign(global, had); assert.strictEqual(posted.length, 1); }
  ok('two files made at once for one press: one is handed back');
  { const had = { chrome: global.chrome }, out = [{ base64: 'JVBERg==' }]; global.chrome = { downloads: { download: async () => 1 } };
    const after = W.fkwIo.after(1, 1); assert.match(await after(out), /Mark RTD is pressed only when you answer Yes\.$/); assert.ok(!/answer Yes/.test(await after(out, { rtd: true })));
    global.chrome = { downloads: { download: async () => { throw new Error('full'); } } }; assert.match(await after(out), /answer Yes\.$/); assert.ok(!/answer Yes/.test(await after(out, { rtd: true })));
    Object.assign(global, had); }
  ok('the ready-copy words leave out "only when you answer Yes" when Mark RTD is pressed straight after printing');
  finished = true; console.log(n + ' checks passed'); process.exit(0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
