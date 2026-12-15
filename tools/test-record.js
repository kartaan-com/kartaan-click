// Checks for record-send.js: what waits for the order record is kept, sent with a fresh pass, and never sent twice for nothing.
// Dispatch's own bridge and order list run for real; Chrome, Google and the Cropper page are stand-ins that answer as the page's bridge.js does.
// Run: node tools/test-record.js
'use strict';
const assert = require('assert');
if (typeof navigator === 'undefined') global.navigator = { onLine: true };   // Node 20 has none
const mem = {}, dropped = [], notes = []; let tab = 1, pass = 'P1', page, seen = [], opened = 0, hang = false;
const clone = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
const realTimeout = setTimeout; global.setTimeout = (f, ms) => realTimeout(f, ms === 10000 ? 100 : ms > 1000 ? 4000 : ms);
global.chrome = {
  runtime: { id: 'self', getURL: p => 'chrome-extension://self/' + p, getPlatformInfo: () => {}, onConnectExternal: { addListener() {} }, onMessage: { addListener() {} } },
  storage: { local: { get: async ks => Object.fromEntries([].concat(ks).filter(k => k in mem).map(k => [k, clone(mem[k])])), set: async o => Object.assign(mem, clone(o)) },
    session: { get: async () => ({}), set: async () => {}, remove: async () => {} } },
  tabs: { create: async () => { opened++; const id = ++tab; realTimeout(() => connect(id), 1); return { id }; }, remove: async () => {}, onRemoved: { addListener() {}, removeListener() {} } },
  identity: { getAuthToken: async o => { assert.strictEqual(o.interactive, false, 'never asks him from the background'); if (hang) return new Promise(() => {}); if (!pass) throw new Error('OAuth2 not granted or revoked.'); return { token: pass }; },
    removeCachedAuthToken: async o => { dropped.push(o.token); pass = 'P2'; } },
};
Object.assign(global, require('../cropper-bridge.js'), require('../order-list.js'), { printSerial: f => f(), printNote: async (p, t) => { notes.push(t); } });
const R = require('../record-send.js'); Object.assign(global, R);
// The page: opens its port, hands every message to `page`, sends back what it says. null = it never answers; 'close' = it goes away.
function connect(id) {
  const on = {}, port = { sender: { tab: { id }, frameId: 0, url: 'https://kartaan.com/label-cropper/#from-click' }, disconnect() {}, onMessage: { addListener: f => { on.msg = f; } }, onDisconnect: { addListener: f => { on.gone = f; } },
    postMessage: m => { seen.push(clone(m)); const a = page(m); if (a === 'close') realTimeout(on.gone, 1); else if (a) realTimeout(() => on.msg({ v: 1, id: m.id, ...a }), 1); } };
  bridgeOnConnect(port);
}
const row = (orderId, over) => ({ platform: 'meesho', orderId, qty: 1, name: 'N', price: '120', ...over });
const good = m => m.type === 'record' ? { type: 'record-result', saved: true, added: m.rows.length, updated: 0 } : { type: 'step-result', written: true, count: m.orderIds.length, missing: [] };
const ranOut = { saved: false, reason: 'your Google sign-in has run out; press Crop labels again to sign in' };
const T0 = Date.now() - 3600000, reset = () => { for (const k of Object.keys(mem)) delete mem[k]; mem.kcRecord = { held: [], asked: true }; seen = []; dropped.length = notes.length = 0; pass = 'P1'; page = good; opened = 0; hang = false; };
const view = () => recordView(mem), types = () => seen.map(m => m.step || m.type);
let n = 0; const check = async (name, fn) => { reset(); try { await fn(); n++; console.log('ok ' + name); } catch (e) { console.error('FAIL ' + name + '\n', e); process.exitCode = 1; } };

(async () => {
  await check('a crop carries a fresh pass; what was not written is kept, whole', async () => {
    page = m => ({ type: 'result', outputs: [], rows: [row('11')], report: {}, record: ranOut });
    const r = await bridgeRun({ platform: 'meesho', files: [{ name: 'a.pdf', base64: 'AA==' }] });
    assert.ok(r.ok); assert.strictEqual(r.notRecorded, RECORD_NOT_ALLOWED); assert.strictEqual(seen[0].pass, 'P1'); assert.deepStrictEqual(mem.kcRecord.held[0].rows, [row('11')]);
    assert.deepStrictEqual(view(), { waiting: 1, why: RECORD_NOT_ALLOWED, off: false, allowed: true, other: false });
  });
  await check('no pass, or Google not answering: the crop still goes, without one', async () => {
    for (const how of ['none', 'hang']) { reset(); if (how === 'none') pass = null; else hang = true;
      page = () => ({ type: 'result', outputs: [], rows: [], report: {} });
      assert.ok((await bridgeRun({ platform: 'meesho', files: [{ name: 'a.pdf', base64: 'AA==' }] })).ok); assert.ok(!('pass' in seen[0])); assert.strictEqual(view().allowed, false); }
  });
  await check('rows first, then accepted, printed, rtd, each time its own message; sent once', async () => {
    await recordAnswer(ranOut, [row('11'), row('12')]);
    mem.kcOrders = { meesho: { 11: { pressed: T0, accepted: T0 + 3, printed: T0 + 5 }, 12: { pressed: T0 + 1, accepted: T0 + 3, printed: T0 + 5 }, 13: { accepted: T0 }, 14: { pressed: T0 } }, flipkart: { OD3: { printed: T0, rtd: T0 + 9, made: T0 } } };
    assert.strictEqual(view().waiting, 3);
    await recordSend();
    assert.deepStrictEqual(types(), ['record', 'accepted', 'accepted', 'printed', 'printed', 'rtd']);
    assert.deepStrictEqual([seen[0].rows.length, seen[0].v, seen[3].orderIds, seen[3].time, seen[5].platform], [2, 1, ['11', '12'], T0 + 5, 'flipkart']);
    assert.ok(seen.every(m => m.pass === 'P1')); assert.strictEqual(opened, 1, 'one tab for all');
    assert.deepStrictEqual([view().waiting, view().why, mem.kcRecord.held], [0, '', []]);
    await recordSend(); assert.strictEqual(opened, 1, 'nothing waits: no tab is opened');
    mem.kcOrders.meesho[11].rtd = T0 + 20; await recordSend(); assert.deepStrictEqual([types()[6], seen.length], ['rtd', 7]);
  });
  await check('orders that wait 5 days are said once, two days before they go; nothing is said when they are written', async () => {
    const day = 86400000, refuse = () => ({ saved: false, reason: 'Google answered 400' }), old = () => [{ at: Date.now() - 5.1 * day, rows: [row('1'), row('2')] }, { at: Date.now() - 5.2 * day, rows: [row('3')] }, { at: Date.now() - 4.9 * day, rows: [row('4')] }];
    mem.kcRecord = { held: old(), asked: true, used: true }; page = refuse; await recordSend(); await recordSend();
    assert.deepStrictEqual(notes, ['3 order(s) have waited 5 days for your order record and are dropped after 7: put right what the Order record line on the Printing tab says.']); assert.strictEqual(view().waiting, 4);
    notes.length = 0; mem.kcRecord = { held: old(), asked: true }; page = good; await recordSend(); assert.deepStrictEqual(notes, []);
    mem.kcRecord = { held: old(), asked: true, why: RECORD_NOT_ALLOWED }; pass = null; await recordSend(); assert.strictEqual(notes.length, 1); assert.strictEqual(mem.kcRecord.why, RECORD_NOT_ALLOWED);
  });
  await check('a refused pass is dropped and asked for once more, then everything is kept', async () => {
    for (const reason of ['pass refused', 'the pass was not accepted']) {
      reset(); await recordAnswer(ranOut, [row('11')]); page = m => m.pass === 'P1' ? { saved: false, reason } : good(m);
      await recordSend(); assert.deepStrictEqual([dropped, seen.map(m => m.pass), view().waiting], [['P1'], ['P1', 'P2'], 0]);
      reset(); await recordAnswer(ranOut, [row('11')]); page = () => ({ saved: false, reason });
      await recordSend(); assert.deepStrictEqual([seen.length, view().waiting, view().why], [2, 1, 'Google did not accept the sign-in just now']);
    }
  });
  await check('the page goes away or never answers: nothing counts as written', async () => {
    for (const bad of ['close', null]) {
      reset(); await recordAnswer(ranOut, [row('11')]); mem.kcOrders = { meesho: { 11: { printed: T0 } } }; page = m => m.type === 'record' ? good(m) : bad;
      await recordSend(); assert.strictEqual(view().waiting, 1); assert.deepStrictEqual(mem.kcRecord.held, []); assert.ok(view().why);
      page = good; await recordSend(); assert.strictEqual(view().waiting, 0);
    }
  });
  await check('another account, or the sheet is gone: kept, with the reason in plain words', async () => {
    await recordAnswer(ranOut, [row('11')]); page = () => ({ saved: false, reason: 'Google answered 404' });
    await recordSend(); assert.match(view().why, /cannot open your order sheet/); assert.strictEqual(view().waiting, 1);
  });
  await check('no order record at all: nothing kept, nothing sent; it starts again when he sets one up', async () => {
    for (const reason of ['the order record is set to Off', 'connect your Google Sheet first']) {
      reset(); mem.kcOrders = { meesho: { 11: { printed: T0 } } }; await recordAnswer({ saved: false, reason }, [row('11')]);
      assert.deepStrictEqual([view().waiting, mem.kcRecord.held], [0, []]); await recordSend(); assert.strictEqual(opened, 0);
      await recordAnswer({ saved: true }, []); assert.strictEqual(view().waiting, 1);
    }
    reset(); await recordAnswer(ranOut, [row('11')]); page = () => ({ saved: false, reason: 'the order record is set to Off' }); await recordSend(); assert.ok(view().off);
    assert.deepStrictEqual(notes, [RECORD_IS_OFF + ' Waiting orders dropped: 1.']);
  });
  await check('a record that was used and is off now (cleared site data reads the same): said once in the runs list, and on the panel as long as it is off', async () => {
    const off = { saved: false, reason: 'the order record is set to Off' }; await recordAnswer({ saved: true }, [row('10')]);
    await recordAnswer(off, [row('11')]); await recordAnswer(off, [row('12')]); assert.deepStrictEqual([notes, view().why, view().waiting], [[RECORD_IS_OFF], RECORD_IS_OFF, 0]);
    reset(); mem.kcRecord.used = true; mem.kcOrders = { flipkart: { OD1: { printed: T0 } } }; page = () => ({ written: false, reason: off.reason }); await recordSend(); assert.deepStrictEqual(notes, [RECORD_IS_OFF]);
    await recordAnswer({ saved: true }, [row('13')]); assert.deepStrictEqual([view().why, view().waiting], ['', 1]);
  });
  await check('no record ever: a pass the page could not check is no proof of one, so Off says nothing', async () => {
    for (const reason of ['the pass was not accepted', 'the step message was not understood.']) {
      reset(); mem.kcOrders = { meesho: { 11: { printed: T0 } } }; page = () => ({ written: false, reason }); await recordSend(); assert.ok(view().why);
      await recordAnswer({ saved: false, reason }, [row('12')]); await recordAnswer({ saved: false, reason: 'the order record is set to Off' }, [row('12')]); assert.deepStrictEqual([notes, view().why], [[], '']);
    }
  });
  await check('cropped again but not read in full: the older good row stays; rows that cannot be saved are named', async () => {
    await recordAnswer(ranOut, [row('11')]); await recordAnswer(ranOut, [row('11', { qty: NaN })]); assert.strictEqual(view().waiting, 1);
    const set = chrome.storage.local.set; notes.length = 0; chrome.storage.local.set = async () => { throw new Error('storage full'); };
    try { assert.strictEqual(await recordAnswer(ranOut, [row('12')]), ''); } finally { chrome.storage.local.set = set; }
    assert.match(notes.join(), /^1 order\(s\) could not be kept .*storage full/);
    notes.length = 0; chrome.storage.local.set = async () => { throw new Error('storage full'); };
    try { await recordAnswer({ saved: true }, [row('12')]); } finally { chrome.storage.local.set = set; } assert.deepStrictEqual(notes, [], 'it is in the sheet: nothing to say');
  });
  await check('a record that worked once and lost its sheet: orders are kept and it is said, never switched off by itself', async () => {
    assert.strictEqual(await recordAnswer({ saved: true }, [row('10')]), '');
    assert.match(await recordAnswer({ saved: false, reason: 'connect your Google Sheet first' }, [row('11')]), /lost your order sheet/);
    assert.deepStrictEqual([view().waiting, view().off], [1, false]); page = () => ({ saved: false, reason: 'connect your Google Sheet first' });
    await recordSend(); assert.deepStrictEqual([view().waiting, view().off], [1, false]); assert.match(view().why, /connect your Google Sheet again/);
    reset(); mem.kcOrders = { meesho: { 11: { printed: T0 } } }; page = good; await recordSend(); assert.strictEqual(mem.kcRecord.used, undefined); page = () => ({ saved: false, ...ranOut });
    await recordAnswer(ranOut, [row('11')]); assert.strictEqual(mem.kcRecord.used, true, 'asking to sign in means there is a sheet');
  });
  await check('cropped again: the older row goes, written or not; nothing is called dropped', async () => {
    const many = Array.from({ length: 400 }, (_, i) => row('a' + i)); await recordAnswer(ranOut, many); await recordAnswer(ranOut, many);
    assert.deepStrictEqual([mem.kcRecord.held.length, view().waiting, notes.length], [1, 400, 0]);
    await recordAnswer({ saved: true }, [row('a1')]); assert.strictEqual(view().waiting, 399);
  });
  await check('names and addresses go after 7 days also when Allow is never pressed', async () => {
    pass = null; mem.kcRecord = { held: [{ at: Date.now() - 8 * 86400000, rows: [row('1')] }], why: RECORD_NOT_ALLOWED };
    await recordSend(); assert.deepStrictEqual([mem.kcRecord.held, opened], [[], 0]); assert.match(notes.join(), /1 order\(s\) waited too long/);
  });
  await check('Chrome is not asked for a pass before he pressed Allow; a pass it gave before counts as pressed, and one bad try does not undo it', async () => {
    mem.kcRecord = { held: [] }; hang = true; assert.strictEqual(await recordPass(), undefined); assert.deepStrictEqual(mem.kcRecord, { held: [] }); hang = false;
    mem.kcRecord = { held: [], allowed: true }; pass = null; assert.strictEqual(await recordPass(), undefined); pass = 'P1'; assert.strictEqual(await recordPass(), 'P1');
  });
  await check('why, in his words: offline, a CSV file Chrome has to allow again, the sign-in', async () => {
    const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
    try { assert.strictEqual(recordWhy(ranOut.reason), 'the computer is offline'); } finally { Object.defineProperty(globalThis, 'navigator', nav); }
    assert.strictEqual(recordWhy(ranOut.reason), RECORD_NOT_ALLOWED); assert.match(recordWhy('The request is not allowed by the user agent or the platform'), /CSV file again/);
  });
  await check('the worker: a clock every 30 minutes, not while the computer is used, and his Allow from the panel only', async () => {
    const on = {}, made = [], runs = []; let inUse = true, alarm = null;
    const c = { ...chrome, alarms: { get: async () => alarm, create: (name, o) => { made.push([name, o.periodInMinutes]); }, onAlarm: { addListener: f => { on.alarm = f; } } }, runtime: { ...chrome.runtime, onMessage: { addListener: f => { on.msg = f; } } } };
    const start = () => require('vm').runInNewContext(require('fs').readFileSync(__dirname + '/../record-send.js', 'utf8'), { chrome: c, navigator: {}, console, setTimeout, Promise, printSerial: async f => { if (f.name) runs.push(f.name); else { runs.push('saved in the queue'); await f(); } }, computerInUse: async () => inUse });
    const rest = () => new Promise(r => realTimeout(r, 5));
    start(); await rest(); assert.deepStrictEqual(made, [['kcRecord', 30]]); alarm = {}; start(); await rest(); assert.strictEqual(made.length, 1, 'a clock that runs is left alone');
    await on.alarm({ name: 'kcRecord' }); assert.deepStrictEqual(runs, []); inUse = false; await on.alarm({ name: 'other' }); assert.deepStrictEqual(runs, []); await on.alarm({ name: 'kcRecord' }); assert.deepStrictEqual(runs, ['recordSend']);
    mem.kcRecord = { held: [] }; on.msg({ type: 'KC_RECORD_SEND' }, { url: 'https://kartaan.com/' }); await rest(); assert.deepStrictEqual([runs.length, mem.kcRecord.asked], [1, undefined]);
    on.msg({ type: 'KC_RECORD_SEND' }, { url: 'chrome-extension://self/panel.html' }); await rest(); assert.deepStrictEqual([runs.slice(1), mem.kcRecord.asked], [['saved in the queue', 'recordSend'], true]);
  });
  await check('Allow not pressed: no tab is opened for nothing; after Allow it goes', async () => {
    pass = null; await recordAnswer(ranOut, [row('11')]); await recordSend(); assert.strictEqual(opened, 0); assert.strictEqual(view().allowed, false);
    pass = 'P1'; await recordSend(); assert.strictEqual(view().waiting, 0);
  });
  await check('an order with no row is named once and not tried again; the others are written', async () => {
    mem.kcOrders = { flipkart: { OD1: { printed: T0 }, OD2: { printed: T0 } } }; page = () => ({ written: false, count: 1, missing: ['OD2', 'ya29.x'], reason: 'some orders are not in the record' });
    await recordSend(); assert.match(notes.join(), /1 order.*"printed".*OD2\.$/); assert.strictEqual(view().waiting, 0);
  });
  await check('a row the page would refuse is left out and named, the rest are kept', async () => {
    await recordAnswer(ranOut, [row('11'), row('12', { qty: NaN }), row('')]);
    assert.deepStrictEqual(mem.kcRecord.held[0].rows.map(r => r.orderId), ['11']); assert.strictEqual(notes.length, 2); assert.match(notes[0], /12 could not be kept/);
  });
  await check('500 rows and 7 days at most; the oldest go and the number is said', async () => {
    mem.kcRecord = { held: [{ at: Date.now() - 8 * 86400000, rows: [row('1')] }, { at: T0, rows: Array.from({ length: 499 }, (_, i) => row('a' + i)) }] };
    await recordAnswer(ranOut, [row('x'), row('y')]);
    assert.strictEqual(view().waiting, 500); assert.ok(!JSON.stringify(mem.kcRecord).includes('"a0"')); assert.match(notes.join(), /^2 order\(s\) waited too long/);
  });
  await check('more than 500 orders of one step go in two messages', async () => {
    mem.kcOrders = { meesho: Object.fromEntries(Array.from({ length: 501 }, (_, i) => ['b' + i, { printed: T0 }])) };
    await recordSend(); assert.deepStrictEqual(seen.map(m => m.orderIds.length), [500, 1]);
  });
  await check('a pass is never saved or said', async () => {
    pass = 'ya29.secret'; await recordAnswer(ranOut, [row('11')]); page = () => ({ saved: false, reason: 'bad ya29.secret' }); await recordSend();
    assert.ok(!/ya29|P1/.test(JSON.stringify(mem) + notes)); assert.strictEqual(view().why, 'no reason given');
  });
  console.log(n + ' checks passed');
})();
