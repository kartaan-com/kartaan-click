// Checks for print-flow.js: print times, the next-cutoff rule, and one print run per platform (waiting -> printing -> asked -> answered / expired).
// Run: node tools/test-print.js
// T1-T11 are the third reviewer's cases (REVIEW_R480.md "Third read"); every one was written to fail before the rebuild.
// The stand-ins behave like Chrome: a fired one-time alarm is gone, an overdue alarm fires at start, a pop-up stays until cleared,
// and a worker restart is a fresh copy of the code with the same saved records.
'use strict';
const assert = require('assert');

const store = {}, sess = {}, alarms = {}, said = [], tabs = [], live = {};
let idleActive = false, handlers = {}, off = 0, bridgeCalls = [], bridgeImpl, markImpl, alarmGetBroken = false;
const realNow = Date.now; Date.now = () => realNow() + off;
const setNow = ms => { off = ms - realNow(); };
const clone = v => JSON.parse(JSON.stringify(v));
const badge = { text: '' }, reloadable = [], reloaded = [];
global.chrome = {
  runtime: { id: 'self', getURL: p => 'chrome-extension://self/' + p, onConnectExternal: { addListener: () => {} }, onMessage: { addListener: f => { handlers.msg = f; } } },
  storage: {
    local: {
      get: async keys => { const o = {}; for (const k of [].concat(keys)) if (k in store) o[k] = clone(store[k]); return o; },
      set: async obj => { Object.assign(store, clone(obj)); },
      remove: async keys => { for (const k of [].concat(keys)) delete store[k]; },
    },
    session: {
      set: async o => { Object.assign(sess, o); }, get: async k => (k in sess ? { [k]: sess[k] } : {}),
      remove: async keys => { for (const k of [].concat(keys)) delete sess[k]; },
    },
    onChanged: { addListener: f => { handlers.changed = f; } },
  },
  alarms: {
    clear: async n => { delete alarms[n]; },
    get: async n => { if (alarmGetBroken) throw new Error('alarms gone'); return alarms[n] ? { scheduledTime: alarms[n].when } : undefined; },
    create: (n, i) => { alarms[n] = { when: i.when !== undefined ? i.when : Date.now() + i.delayInMinutes * 60000 }; },
    onAlarm: { addListener: f => { handlers.alarm = f; } },
  },
  notifications: {
    clear: id => { delete live[id]; },
    getAll: async () => Object.fromEntries(Object.keys(live).map(k => [k, true])),
    create: async (id, o) => { if (!o.message) throw new Error('a notification needs a message'); const k = id || 'plain' + said.length; said.push({ id: k, ...o }); live[k] = o; },
    onButtonClicked: { addListener: f => { handlers.button = f; } },
  },
  action: { setBadgeText: async o => { badge.text = o.text; }, setBadgeBackgroundColor: async o => { badge.color = o.color; } },
  tabs: { query: async () => reloadable, reload: async id => { reloaded.push(id); }, create: async o => { tabs.push(o.url); }, remove: async () => {}, onRemoved: { addListener() {}, removeListener() {} } },
};
const B = require('../cropper-bridge.js');
markImpl = B.printedMark;
global.askNo = require('../order-list.js').askNo;
global.printedMark = (...a) => markImpl(...a);
global.BRIDGE_BUSY = B.BRIDGE_BUSY;
let sends = []; global.recordSoon = () => sends.push(tabs.length);
global.computerInUse = async () => idleActive;
global.bridgeRun = async req => { bridgeCalls.push(req); return bridgeImpl(req); };

const settle = (ms = 25) => new Promise(r => setTimeout(r, ms));
const T = (d, h, m) => new Date(2026, 10, d, h, m).getTime();   // 2026-11-<d> h:m local (the 14th is a Saturday)
const cut = { time: '12:00', remindMin: 0 };
const answer = ids => ({ ok: true, outputs: [{ name: 'o', count: ids.length, base64: 'AA==' }], rows: ids.map(orderId => ({ orderId })), report: {}, leftOut: [],
  count: { ordersOut: ids.length, text: 'Labels made for ' + ids.length + ' of ' + ids.length + ' orders.' }, alreadyPrinted: [] });
const modPath = require.resolve('../print-flow.js');
let P, seenBy = [];
// The worker starting: a fresh copy of the code, the saved records and alarms kept.
async function load() {
  delete require.cache[modPath]; P = require(modPath);
  for (const p of ['meesho', 'flipkart', 'amazon']) P.printSources[p] = async by => { seenBy.push([p, by]); return [{ name: 'l.pdf', base64: 'JVBERg==' }]; };
  await settle();
}
async function setup(times = ['18:00'], platforms = ['meesho'], now = T(15, 8, 0)) {
  for (const o of [store, sess, alarms, live]) for (const k of Object.keys(o)) delete o[k];
  said.length = 0; tabs.length = 0; bridgeCalls = []; seenBy = []; idleActive = false; alarmGetBroken = false; markImpl = B.printedMark;
  bridgeImpl = async () => answer(['A', 'B']); setNow(now);
  store.kcCutoff = {}; store.kcPrintTimes = {};
  for (const p of platforms) { store.kcCutoff[p] = cut; store.kcPrintTimes[p] = { times }; }
  await load();
}
// Chrome fires an alarm: it is removed, the browser clock is at `at`, the worker hears it.
async function ring(name, scheduledTime, at = scheduledTime + 1000, ms) { delete alarms[name]; setNow(at); handlers.alarm({ name, scheduledTime }); await settle(ms); }
const main = (p, t, at, ms) => ring('kcPrint_' + p, t, at, ms);
const ASKALL = 'kcPrintAskAll', GOALL = 'kcPrintGoAll';
// A tap on a pop-up. The did-you-get pop-up only opens the panel (openTap); Yes and No are answered in the panel, which is P.askAnswer: here the helper answers every open print.
const click = async (id, b) => {
  if (id === ASKALL && b !== 'open') { for (const p of askFor ? [askFor] : ['meesho', 'flipkart', 'amazon']) for (const a of [...(store['kcPrintAsks_' + p] || [])]) await P.askAnswer(p, a.at, b === 0); return settle(); }
  handlers.button(id, b === 'open' ? 0 : b); await settle();
};
let askFor = '';   // the platform whose pop-up a test last asked for: its prints are the ones answered
const idsOf = p => { askFor = p; const r = store['kcPrintRun_' + p], a = store['kcPrintAsks_' + p]; return [a && a.length && live[ASKALL] && ASKALL, r && ['offer', 'waiting'].includes(r.state) && live[GOALL] && GOALL].filter(Boolean); };
const idOf = p => idsOf(p)[0];
const goIdOf = () => GOALL;
const Q = p => (store['kcPrintAsks_' + p] || []).slice(-1)[0];   // the newest open question of a platform (R949)
const marked = (p, ids) => B.printedAmong(p, ids);
const gate = () => { let go; const wait = new Promise(r => { go = r; }); return { wait, go }; };

let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ' -- ' + String(e.message).split('\n')[0] + ' @' + ((/test-print\.js:(\d+)/.exec(e.stack) || [])[1])); }
}

(async () => {
  await settle(5);
  // ── times and the next cutoff (pure) ──
  await load();
  await check('print times are cleaned', async () => {
    assert.deepStrictEqual(P.printTimesClean(['18:00', '09:00', '18:00', '25:00', 'x', 5, '9:00']), ['09:00', '18:00']);
    assert.deepStrictEqual(P.printTimesClean('nope'), []);
    assert.strictEqual(P.printTimesClean(['01:00', '02:00', '03:00', '04:00', '05:00', '06:00', '07:00']).length, 6);
  });
  await check('next print time, several per day', async () => {
    assert.strictEqual(P.printNextTime(['09:00', '18:00'], T(15, 10, 0)), T(15, 18, 0));
    assert.strictEqual(P.printNextTime(['09:00', '18:00'], T(15, 19, 0)), T(16, 9, 0));
    assert.strictEqual(P.printNextTime(['09:00', '18:00'], T(15, 18, 0)), T(16, 9, 0), 'exactly now is not next');
    assert.strictEqual(P.printNextTime([], T(15, 10, 0)), null);
  });
  await check('next cutoff (D675)', async () => {
    assert.strictEqual(P.printShipBy(cut, T(15, 19, 0)), T(16, 12, 0));
    assert.strictEqual(P.printShipBy(cut, T(15, 9, 0)), T(15, 12, 0));
    assert.strictEqual(P.printShipBy(cut, T(15, 12, 0)), T(15, 12, 0), 'a print time exactly on the cutoff prints for THIS cutoff (R480C)');
    assert.strictEqual(P.printShipBy(cut, T(15, 12, 1)), T(16, 12, 0));
    assert.strictEqual(P.printShipBy({ time: 'x' }, T(15, 9, 0)), null);
  });

  // ── T1 (High): a Yes belongs to ONE print and is never applied to a later one ──
  await check('T1 R949: an open question does not hold the next print; the old pop-up goes, one names both; an old tap marks nothing', async () => {
    await setup(['09:00', '18:00']);
    await main('meesho', T(15, 9, 0)); const id1 = idOf('meesho'); assert.ok(id1, 'run 1 asked');
    bridgeImpl = async () => answer(['C', 'D']); await main('meesho', T(15, 18, 0)); assert.strictEqual(bridgeCalls.length, 2, 'the next print still comes out');
    assert.strictEqual(idOf('meesho'), ASKALL); assert.match(live[ASKALL].message, /Meesho 4\./, 'one pop-up counts both');
    assert.strictEqual(live[ASKALL].title, 'KD'); assert.strictEqual(live[ASKALL].message, 'Printed. Did you get the labels? Meesho 4.'); assert.deepStrictEqual(live[ASKALL].buttons.map(b => b.title), ['Open Dispatch']);
    await click(ASKALL, 'open'); assert.deepStrictEqual(await marked('meesho', ['A', 'B', 'C', 'D']), [], 'a tap on the pop-up answers nothing');
    await click(ASKALL, 0); assert.deepStrictEqual(await marked('meesho', ['A', 'B', 'C', 'D']), ['A', 'B', 'C', 'D'], 'Yes to each print marks both prints');
    assert.ok(!store.kcPrintAsks_meesho && !idsOf('meesho').length);
  });
  await check('T1 R949: one of two answered in the panel: the pop-up asks about the other alone, and its tap answers only that one', async () => {
    await setup(['09:00', '18:00']);
    await main('meesho', T(15, 9, 0)); bridgeImpl = async () => answer(['C']); await main('meesho', T(15, 18, 0)); const both = idOf('meesho');
    const r = await P.askAnswer('meesho', T(15, 9, 0), false); assert.ok(r.ok);
    assert.strictEqual(idOf('meesho'), ASKALL); assert.match(live[ASKALL].message, /Meesho 1\./);
    await click(ASKALL, 'open'); assert.deepStrictEqual(await marked('meesho', ['A', 'B', 'C']), [], 'the pop-up answers nothing');
    await click(ASKALL, 0); assert.deepStrictEqual(await marked('meesho', ['A', 'B', 'C']), ['C']);
  });
  await check('R949: No on the two-print pop-up opens the panel and answers nothing; an order in both prints belongs to the newest only', async () => {
    await setup(['09:00', '18:00']); let opened = 0; global.openPanel = async () => { opened++; };
    await main('meesho', T(15, 9, 0)); bridgeImpl = async () => answer(['B', 'C']); await main('meesho', T(15, 18, 0));
    assert.deepStrictEqual(store.kcPrintAsks_meesho.map(a => a.orderIds), [['A'], ['B', 'C']]);
    await click(ASKALL, 'open'); delete global.openPanel; assert.strictEqual(opened, 1); assert.strictEqual(store.kcPrintAsks_meesho.length, 2, 'nothing answered');
    await P.askAnswer('meesho', T(15, 9, 0), true); assert.deepStrictEqual(await marked('meesho', ['A', 'B', 'C']), ['A'], 'a Yes the next day to the old print marks only its own');
  });
  await check('R949: a question left on the run record by 1.8.14 moves to the list at start, with the print time it held offered', async () => {
    await setup(['09:00', '18:00']); store.kcPrintRun_meesho = { at: T(15, 9, 0), paper: T(15, 9, 1), state: 'asked', orderIds: ['A'], n: 1, msg: 'Printed 1 — did you get 1?', pendingAt: T(15, 18, 0) };
    setNow(T(15, 18, 5)); await load();
    assert.deepStrictEqual(store.kcPrintAsks_meesho, [{ at: T(15, 9, 0), paper: T(15, 9, 1), orderIds: ['A'], n: 1, msg: 'Printed 1 — did you get 1?' }]);
    assert.strictEqual(store.kcPrintRun_meesho.state, 'offer'); assert.ok(live[GOALL] && live[ASKALL], 'both pop-ups up');
  });
  await check('R949 review: the next print never fetches again what an open question printed; after No it does', async () => {
    await setup(['09:00', '18:00', '20:00']); const opts = []; P.printSources.meesho = async (by, o) => { opts.push(o); return [{ name: 'l.pdf', base64: 'JVBERg==' }]; };
    await main('meesho', T(15, 9, 0)); assert.strictEqual(opts[0].skip, undefined, 'nothing open: nothing left out');
    bridgeImpl = async () => answer(['C']); await main('meesho', T(15, 18, 0)); assert.deepStrictEqual(opts[1].skip, ['A', 'B']);
    await P.askAnswer('meesho', T(15, 9, 0), false); bridgeImpl = async () => answer(['D']); await main('meesho', T(15, 20, 0)); assert.deepStrictEqual(opts[2].skip, ['C'], 'No puts A and B back');
    await setup(['09:00', '18:00']); await main('meesho', T(15, 9, 0)); P.printSources.meesho = async () => ({ files: [] }); await main('meesho', T(15, 18, 0));
    assert.match(store.kcPrintLog[0].text, /^Nothing to print\. 2 order\(s\) wait for your answer to an earlier print\.$/);
    await setup(['09:00', '18:00']); await main('meesho', T(15, 9, 0)); let handed; global.mlwIo = { markMade: 'M' }; global.kcDropPages = 'D';
    global.mlwCheckFile = async g => { handed = g.handMade; return { r: answer(['C']), orderIds: ['C'], missing: [], note: '' }; };
    P.printSources.meesho = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], orderIds: ['C'], handMade: ['H'] }); await main('meesho', T(15, 18, 0));
    delete global.mlwCheckFile; delete global.mlwIo; delete global.kcDropPages; assert.deepStrictEqual(handed, ['H', 'A', 'B'], 'what Meesho put in the file from an open question is cut out');
  });
  await check('R949 review: Flipkart, a Yes to the older print alone hands its Mark RTD on to the later one; a No to the later takes it away; "Yes, got them all" presses once for both', async () => {
    let marks = []; global.fkwMarkAfterYes = async job => { marks.push(job); return 'Mark RTD pressed on 3 of 3 order(s).'; };
    const two = async () => {
      await setup(['09:00', '18:00'], ['flipkart']); marks = [];
      P.printSources.flipkart = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], markJob: { before: [{ sku: 'X', count: 0 }], labels: 1 } });
      bridgeImpl = async () => answer(['A', 'B']); await main('flipkart', T(15, 9, 0));
      P.printSources.flipkart = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], markJob: { before: [{ sku: 'X', count: 2 }], labels: 1 } });
      bridgeImpl = async () => answer(['C']); await main('flipkart', T(15, 18, 0));
    };
    await two(); let r = await P.askAnswer('flipkart', T(15, 9, 0), true);
    assert.ok(r.ok && marks.length === 0 && /pressed with your Yes to the later/.test(r.said), r.said); assert.deepStrictEqual(await marked('flipkart', ['A', 'B', 'C']), ['A', 'B']);
    await P.askAnswer('flipkart', T(15, 18, 0), true); assert.strictEqual(marks.length, 1, 'one press for both, with the later Yes');
    assert.deepStrictEqual([marks[0].before, marks[0].ordersOut], [[{ sku: 'X', count: 0 }], 3], 'counted from before the older print');
    await two(); r = await P.askAnswer('flipkart', T(15, 18, 0), false); assert.strictEqual(marks.length, 0);
    r = await P.askAnswer('flipkart', T(15, 9, 0), true); assert.ok(marks.length === 0 && /answered No.*press it yourself/.test(r.said), 'a No to the later: the older Yes presses nothing');
    await two(); await P.askAnswer('flipkart', T(15, 9, 0), true); let from = said.length; await P.askAnswer('flipkart', T(15, 18, 0), false);
    assert.ok(marks.length === 0 && said.slice(from).some(s => /Nor for the print\(s\) from 09:00 on that you answered Yes/.test(s.message)), 'a No to the later names the older Yes it takes away');
    await two(); await P.askAnswer('flipkart', T(15, 9, 0), true); bridgeImpl = async () => answer(['D']); await main('flipkart', T(15, 20, 0)); from = said.length; await P.askAnswer('flipkart', T(15, 20, 0), false);
    assert.ok(said.slice(from).some(s => /Nor for the print\(s\) from 09:00 on/.test(s.message)), 'three prints: a No to the newest names the handed-on Yes too');
    await two(); await P.askAnswer('flipkart', T(15, 18, 0), false); bridgeImpl = async () => answer(['D']); await main('flipkart', T(15, 20, 0)); from = said.length; await click(idOf('flipkart'), 0);
    assert.ok(marks.length === 1 && said.slice(from).some(s => /NOT pressed for the print at 09:00/.test(s.message)), '"Yes, got them all" still names the print it cannot press');
    await two(); const shown = said.length; await click(idOf('flipkart'), 0);
    assert.strictEqual(marks.length, 1, 'one press for both'); assert.deepStrictEqual([marks[0].before, marks[0].ordersOut], [[{ sku: 'X', count: 0 }], 3]);
    assert.deepStrictEqual(await marked('flipkart', ['A', 'B', 'C']), ['A', 'B', 'C']); assert.ok(!said.slice(shown).some(s => /^kcPrintAsk_/.test(s.id)), 'no one-print pop-up in between');
    delete global.fkwMarkAfterYes;
  });
  await check('R949 review: a print whose question was saved but whose record stayed is not called unfinished; the same print is never asked twice; older label files are freed', async () => {
    await setup(['09:00', '18:00']); await main('meesho', T(15, 9, 0)); assert.ok(sess['kcPrintPdfs_meesho_' + T(15, 9, 0)]);
    await main('meesho', T(15, 18, 0)); assert.ok(!sess['kcPrintPdfs_meesho_' + T(15, 9, 0)] && sess['kcPrintPdfs_meesho_' + T(15, 18, 0)], 'the older print\'s files go');
    store.kcPrintRun_meesho = { at: T(15, 18, 0), state: 'printing', since: T(15, 18, 0) }; delete sess.kcPrintShown; await load();
    assert.ok(!store.kcPrintRun_meesho && !said.some(s => /did not finish/.test(s.message)) && live[ASKALL], 'and its pop-up is up');
    store.kcPrintRun_meesho = { ...Q('meesho'), state: 'asked' }; await load(); assert.strictEqual(store.kcPrintAsks_meesho.length, 2, 'moved twice is still one');
  });

  // ── T2 (High): after the computer was off, a waiting print asks, it never prints by itself ──
  await check('T2 a wait alarm that fires hours late asks, does not print', async () => {
    await setup(); idleActive = true;
    await main('meesho', T(15, 18, 0));                       // in use: waits
    assert.ok(alarms.kcPrintWait_meesho); idleActive = false;
    await ring('kcPrintWait_meesho', T(15, 18, 1), T(16, 7, 0));   // next morning: the overdue wait alarm fires
    assert.strictEqual(bridgeCalls.length, 0, 'nothing printed by itself');
    assert.ok(Object.values(live).some(o => /computer was off/.test(o.message) && o.buttons), 'he is asked');
  });
  await check('T2 wait alarm then the next main alarm, both late: one print, on his click, never twice', async () => {
    await setup(); idleActive = true;
    await main('meesho', T(15, 18, 0)); idleActive = false;
    const t1 = T(16, 19, 0);
    await ring('kcPrintWait_meesho', T(15, 18, 1), t1); await main('meesho', T(16, 18, 0), t1);
    assert.strictEqual(bridgeCalls.length, 0);
    const ids = idsOf('meesho');
    assert.strictEqual(ids.length, 1, 'one question for the platform');
    await click(ids[0], 0); assert.strictEqual(bridgeCalls.length, 1);
    await click(ids[0], 0); assert.strictEqual(bridgeCalls.length, 1, 'a second click prints nothing');
  });

  // ── T3 (Medium): lateness is judged when the alarm FIRED, not when its turn came ──
  await check('T3 three platforms at one time, slow runs: all print, no false "computer was off"', async () => {
    await setup(['18:00'], ['meesho', 'flipkart', 'amazon']);
    bridgeImpl = async () => { setNow(Date.now() + 3 * 60000); return answer(['A']); };
    setNow(T(15, 18, 0) + 500);
    for (const p of ['meesho', 'flipkart', 'amazon']) { delete alarms['kcPrint_' + p]; handlers.alarm({ name: 'kcPrint_' + p, scheduledTime: T(15, 18, 0) }); }
    await settle(80);
    assert.deepStrictEqual(bridgeCalls.map(c => c.platform).sort(), ['amazon', 'flipkart', 'meesho']);
    assert.ok(!said.some(s => /computer was off/.test(s.message)));
  });

  // ── T4 (Medium): a print cut off by the browser closing is asked about at the next start ──
  await check('T4 a print that never finished is offered again, with a word, at the next start', async () => {
    await setup();
    bridgeImpl = () => new Promise(() => {});                 // the cropper never answers: the browser closes
    await main('meesho', T(15, 18, 0));
    bridgeImpl = async () => answer(['A', 'B']); await load();   // the next start
    const id = idOf('meesho');
    assert.ok(id && /did not finish/.test(live[id].message), 'asked, with a message');
    assert.strictEqual(bridgeCalls.length, 1, 'nothing printed by itself');
    await click(id, 0); assert.strictEqual(bridgeCalls.length, 2); assert.strictEqual(tabs.length, 1);
  });

  // ── T5 (Medium): a late "Print now" works out the cutoff from the print time that has passed, not the old alarm ──
  await check('T5 after a weekend off, Print now uses Monday\'s cutoff', async () => {
    await setup(['09:00'], ['meesho'], T(14, 8, 0)); alarms.kcPrint_meesho = { when: T(14, 9, 0) }; store.kcPrintNext = { meesho: T(14, 9, 0) };
    await ring('kcPrint_meesho', T(14, 9, 0), T(16, 10, 0));   // the browser was off from Saturday to Monday
    const id = idOf('meesho'); assert.ok(id, 'asked');
    await click(id, 0); assert.deepStrictEqual(seenBy, [['meesho', T(16, 12, 0)]], 'Monday noon, not Saturday noon');
  });

  // ── T6 (Low): the order is marked first; only then does the question go ──
  await check('T6 a failed mark keeps the question and says so', async () => {
    await setup(); await main('meesho', T(15, 18, 0)); const id = idOf('meesho');
    markImpl = async () => { throw new Error('disk full'); };
    await click(id, 0);
    assert.ok(/could not record/.test(said[said.length - 1].message) && !/nothing was printed/.test(said[said.length - 1].message), 'its own message');
    markImpl = B.printedMark; await click(id, 0);
    assert.deepStrictEqual(await marked('meesho', ['A', 'B']), ['A', 'B'], 'the same question still works');
  });

  // ── T7 (Low): switching a platform off takes down its Print now ──
  await check('T7 removing the print times clears a live Print now', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0));
    const id = idOf('meesho'); assert.ok(id, 'Time to print pop-up is up');
    store.kcPrintTimes = {}; handlers.changed({ kcPrintTimes: {} }, 'local'); await settle();
    assert.ok(!live[id], 'pop-up taken down'); await click(id, 0); assert.strictEqual(bridgeCalls.length, 0);
  });
  await check('T7 an overdue alarm for a switched-off platform asks nothing', async () => {
    await setup(); store.kcPrintTimes = {}; await main('meesho', T(15, 17, 0), T(15, 19, 0));
    assert.ok(!said.length && !bridgeCalls.length);
  });

  // ── T8 (Low): a late time is asked about once ──
  await check('T8 a lost alarm then its late alarm: one question', async () => {
    await setup(); setNow(T(15, 18, 30)); store.kcPrintNext = { meesho: T(15, 18, 0) };
    await load();
    await ring('kcPrint_meesho', T(15, 18, 0), T(15, 18, 30));
    assert.strictEqual(said.filter(s => /computer was off/.test(s.message)).length, 1);
  });

  // ── T9 (Low): each run keeps its own PDFs, and they go once it is answered ──
  await check('T9 PDFs are kept per run and removed after the answer', async () => {
    await setup(['18:00'], ['meesho', 'flipkart']);
    await main('meesho', T(15, 18, 0)); await main('flipkart', T(15, 18, 0));
    const keys = () => Object.keys(sess).filter(k => k.startsWith('kcPrintPdfs'));
    assert.strictEqual(keys().length, 2); assert.notStrictEqual(tabs[0], tabs[1]);
    await click(idOf('meesho'), 0); assert.strictEqual(keys().length, 1);
    await click(idOf('flipkart'), 1); assert.strictEqual(keys().length, 0);
  });

  // ── T10 (Low): each failure says what it is ──
  await check('T10 a schedule error is not called "nothing was printed"', async () => {
    await setup(); alarmGetBroken = true; handlers.changed({ kcCutoff: {} }, 'local'); await settle();
    assert.ok(said.length && said.every(s => !/nothing was printed/i.test(s.message)), said.map(s => s.message).join(' | '));
  });

  // ── T11 (Low): no dead code ──
  await check('T11 printRun is gone (only alarms and clicks start a print)', async () => {
    assert.strictEqual(P.printRun, undefined); assert.strictEqual(P.printRunNow, undefined);
  });

  // ── the run, step by step (kept from the earlier design, now on one record) ──
  await check('schedule needs times AND a cutoff; times removed clears the alarm; changes are heard', async () => {
    await setup(['18:00'], ['meesho', 'flipkart']); delete store.kcCutoff.flipkart;
    handlers.changed({ kcCutoff: {} }, 'local'); await settle();
    assert.ok(alarms.kcPrint_meesho && !alarms.kcPrint_flipkart, 'no cutoff, no print alarm');
    store.kcPrintTimes = {}; handlers.changed({ kcPrintTimes: {} }, 'sync'); await settle(); assert.ok(alarms.kcPrint_meesho, 'only local changes count');
    handlers.changed({ kcPrintTimes: {} }, 'local'); await settle(); assert.ok(!alarms.kcPrint_meesho);
  });
  await check('R943 D15: Amazon prints by the same chain and asks "got N?"; the old "cannot fetch labels yet" line is gone', async () => {
    await setup(['18:00'], ['amazon']); await main('amazon', T(15, 18, 0));
    assert.strictEqual(tabs.length, 1); assert.match(Q('amazon').msg, /^Printed 2 — did you get 2\? No = the same labels print again at the next print\./);
    assert.ok(!JSON.stringify(store).includes('cannot fetch') && !('kcNoSourceSaid' in store));
    await setup(['18:00'], ['amazon']); P.printSources.amazon = async () => { throw Object.assign(new Error('Amazon page changed at step 3 (Schedule Orders in Bulk page): nothing was pressed. Nothing was printed.'), { say: true }); };
    await main('amazon', T(15, 18, 0)); assert.strictEqual(store.kcPrintLog[0].text, 'Amazon page changed at step 3 (Schedule Orders in Bulk page): nothing was pressed. Nothing was printed.', 'a walk\'s own line is said whole');
    await setup(['18:00'], ['amazon']); P.printSources.amazon = async () => ({ files: [{ name: 'Amazon_1.pdf', base64: 'JVBERg==' }], orderIds: ['A'], booked: true }); bridgeImpl = async () => ({ ok: false, reason: 'the page broke.' });
    await main('amazon', T(15, 18, 0)); assert.match(store.kcPrintLog[0].text, /Nothing was printed\. The Amazon pickup is booked; the labels stay on Amazon and Dispatch fetches them again at the next print, so do not book them again\./);
    assert.ok(!store.kcPrintHeld_amazon && !sess.kcPrintHeld_amazon, 'Amazon labels are not kept: they are fetched again from Amazon');
  });
  await check('a good run: PDFs in front of him, count asked, nothing marked until Yes; No marks nothing', async () => {
    await setup(); await main('meesho', T(15, 18, 0));
    assert.strictEqual(tabs.length, 1); assert.ok(/^chrome-extension:\/\/self\/print\.html\?k=kcPrintPdfs_meesho_\d+&i=0&s=1$/.test(tabs[0]), 'silent print is the default (R480)');
    const ask = said[said.length - 1]; assert.ok(/Did you get the labels\? Meesho 2\./.test(ask.message) && ask.requireInteraction && ask.title === 'KD');
    assert.deepStrictEqual(ask.buttons, [{ title: 'Open Dispatch' }]);
    assert.deepStrictEqual(await marked('meesho', ['A', 'B']), []); assert.deepStrictEqual(Q('meesho').orderIds, ['A', 'B']);
    await click(idOf('meesho'), 1); assert.deepStrictEqual(await marked('meesho', ['A', 'B']), []);
    assert.ok(/Not marked as printed/.test(said[said.length - 1].message) && !store.kcPrintRun_meesho);
    await main('meesho', T(16, 18, 0)); await click(idOf('meesho'), 0); assert.deepStrictEqual(await marked('meesho', ['A', 'B']), ['A', 'B']);
  });
  await check('an order already printed is not asked about again', async () => {
    await setup(); bridgeImpl = async () => ({ ...answer(['A', 'B']), alreadyPrinted: ['A'] }); await main('meesho', T(15, 18, 0));
    assert.deepStrictEqual(Q('meesho').orderIds, ['B']);
  });
  await check('R480W (N9): a source that returns { files, orderIds } decides which orders a Yes marks, not the cropper page', async () => {
    await setup(); bridgeImpl = async () => answer(['A', 'B', 'Z']);   // the page says it read Z too
    P.printSources.meesho = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], orderIds: ['A', 'B'] }); await main('meesho', T(15, 18, 0));
    assert.deepStrictEqual(Q('meesho').orderIds, ['A', 'B']);
  });
  await check('R480W review: a busy cropper after the walk keeps the fetched labels; the retry does not walk again', async () => {
    await setup(); let walks = 0; P.printSources.meesho = async () => { walks++; return { files: [{ name: 'a.pdf', base64: 'JVBERg==' }], orderIds: ['A'] }; };
    bridgeImpl = async () => ({ ok: false, reason: B.BRIDGE_BUSY }); await main('meesho', T(15, 18, 0));
    bridgeImpl = async f => answer(['A']); await ring('kcPrintWait_meesho', T(15, 18, 1));
    assert.strictEqual(walks, 1); assert.deepStrictEqual(Q('meesho').orderIds, ['A']); assert.ok(!Object.keys(sess).some(k => /^kcPrintHeld/.test(k)), 'kept labels are dropped once used');
  });
  await check('R480W second review: labels already made are used again by ANY later print (Print now, next time), not only the same-time retry', async () => {
    await setup(); let walks = 0; P.printSources.meesho = async () => { walks++; return { files: [{ name: 'a.pdf', base64: 'JVBERg==' }], orderIds: ['A'] }; };
    bridgeImpl = async () => ({ ok: false, reason: B.BRIDGE_BUSY }); await main('meesho', T(15, 18, 0));
    bridgeImpl = async () => ({ ok: false, reason: 'the cropper page broke' }); await main('meesho', T(15, 19, 0));
    assert.ok(Object.keys(sess).some(k => /^kcPrintHeld/.test(k)), 'a failed hand-over keeps the labels');
    bridgeImpl = async () => answer(['A']); await main('meesho', T(15, 20, 0));
    assert.strictEqual(walks, 1); assert.deepStrictEqual(Q('meesho').orderIds, ['A']); assert.ok(!Object.keys(sess).some(k => /^kcPrintHeld/.test(k)));
  });
  await check('R969: Flipkart labels the cropper failed are kept and go with the next print, which walks again; Mark RTD counts from before they were made', async () => {
    await setup(['18:00'], ['flipkart']); let walks = 0;
    P.printSources.flipkart = async () => { walks++; return { files: [{ name: 'Flipkart_1.pdf', base64: 'JVBERg==' }], markJob: { before: [{ sku: 'W' + walks, count: 1 }], labels: 1 } }; };
    bridgeImpl = async () => ({ ok: false, reason: 'the cropper page broke' }); await main('flipkart', T(15, 18, 0));
    assert.ok(store.kcPrintHeld_flipkart, 'kept where a Chrome restart does not lose them'); assert.match(said[said.length - 1].message, /Dispatch keeps them/);
    bridgeImpl = async () => answer(['A', 'B']); await main('flipkart', T(16, 18, 0));
    assert.strictEqual(walks, 2); assert.deepStrictEqual(bridgeCalls[bridgeCalls.length - 1].files.map(f => f.name), ['Flipkart_kept_1.pdf', 'Flipkart_1.pdf']);
    assert.deepStrictEqual(Q('flipkart').mark.before, [{ sku: 'W1', count: 1 }]); assert.ok(!store.kcPrintHeld_flipkart, 'dropped once printed');
  });
  await check('R969: a busy cropper keeps the Flipkart labels and the same-time retry uses them alone', async () => {
    await setup(['18:00'], ['flipkart']); let walks = 0; P.printSources.flipkart = async () => { walks++; return { files: [{ name: 'Flipkart_1.pdf', base64: 'JVBERg==' }], markJob: { before: [], labels: 1 } }; };
    bridgeImpl = async () => ({ ok: false, reason: B.BRIDGE_BUSY }); await main('flipkart', T(15, 18, 0));
    bridgeImpl = async () => answer(['A']); await ring('kcPrintWait_flipkart', T(15, 18, 1));
    assert.strictEqual(walks, 1); assert.ok(Q('flipkart')); assert.ok(!store.kcPrintHeld_flipkart);
  });
  await check('R943: a crop the Cropper could not write to the order record is said in the "did you get N?" line', async () => {
    sends = []; await setup(); bridgeImpl = async () => ({ ...answer(['A', 'B']), notRecorded: require('../order-list.js').RECORD_NOT_ALLOWED }); await main('meesho', T(15, 18, 0));
    assert.match(Q('meesho').msg, /NOT in your order record yet: press Allow in the Order record line on the Printing tab \(Google is not allowed yet\)\. Dispatch sends it again by itself\./);
    assert.deepStrictEqual(sends.splice(0), [1], 'sent once, after the labels are on paper');
    await click(idOf('meesho'), 0); assert.strictEqual(sends.splice(0).length, 1, 'sent again after his Yes');
    await setup(); bridgeImpl = async () => ({ ...answer(['A']), notRecorded: '' }); await main('meesho', T(15, 18, 0)); assert.doesNotMatch(Q('meesho').msg, /order record/, 'a seller with no order record hears nothing');
  });
  await check('R480W review: an order whose file the cropper left out is not marked printed by a Yes', async () => {
    await setup(); P.printSources.meesho = async () => ({ files: [{ name: 'a.pdf', base64: 'JVBERg==' }, { name: 'b.pdf', base64: 'JVBERg==' }], orderIds: ['A', 'B'] });
    bridgeImpl = async () => ({ ...answer(['A']), leftOut: [{ file: 'b.pdf', reason: 'is empty' }] }); await main('meesho', T(15, 18, 0));
    assert.deepStrictEqual(Q('meesho').orderIds, ['A']);
  });
  await check('R480W: nothing to print says why when the source gives a reason', async () => {
    await setup(); P.printSources.meesho = async () => ({ files: [], orderIds: [], note: 'The Ready to Ship list shows 1 order; none was picked. 1 due after the cutoff day.' }); await main('meesho', T(15, 18, 0));
    assert.ok(/Nothing to print\. The Ready to Ship list shows 1 order; none was picked/.test(said[0].message) && !bridgeCalls.length);
  });
  await check('nothing to print / cropper failed: said, nothing opened, nothing asked', async () => {
    await setup(); P.printSources.meesho = async () => []; await main('meesho', T(15, 18, 0));
    assert.ok(/Nothing to print/.test(said[0].message) && !bridgeCalls.length && !store.kcPrintRun_meesho);
    await setup(); bridgeImpl = async () => ({ ok: false, reason: 'the cropper tab was closed.' }); await main('meesho', T(15, 18, 0));
    assert.ok(/not made: the cropper tab was closed/.test(said[0].message) && !tabs.length && !store.kcPrintRun_meesho);
  });
  await check('the print box is still one setting away: mode box opens the tab without the silent flag', async () => {
    await setup(); store.kcPrintTimes.meesho.mode = 'box'; await main('meesho', T(15, 18, 0)); assert.ok(/&i=0$/.test(tabs[0]));
  });
  await check('an unknown print mode falls back to silent print', async () => {
    await setup(); store.kcPrintTimes.meesho.mode = 'constructor'; await main('meesho', T(15, 18, 0)); assert.strictEqual(tabs.length, 1);
  });
  await check('a source that throws: said, record gone, next time still set', async () => {
    await setup(); P.printSources.meesho = async () => { throw new Error('page changed'); }; await main('meesho', T(15, 18, 0));
    assert.ok(/nothing was printed: page changed/.test(said[0].message) && !store.kcPrintRun_meesho && alarms.kcPrint_meesho);
  });
  await check('computer in use: asks once, waits; quiet = prints once; a stray wait prints nothing', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0));
    assert.strictEqual(store.kcPrintRun_meesho.state, 'waiting'); assert.ok(alarms.kcPrintWait_meesho); const n = said.length;
    await ring('kcPrintWait_meesho', T(15, 18, 1)); assert.strictEqual(said.length, n, 'still busy: nothing new said');
    idleActive = false; await ring('kcPrintWait_meesho', T(15, 18, 2)); assert.strictEqual(bridgeCalls.length, 1);
    assert.ok(Q('meesho')); assert.ok(!alarms.kcPrintWait_meesho);
    await ring('kcPrintWait_meesho', T(15, 18, 3)); assert.strictEqual(bridgeCalls.length, 1);
  });
  await check('Print now while waiting prints once; the wait cannot print it again; a double click never marks', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0)); const id = idOf('meesho');
    handlers.button(id, 0); handlers.button(id, 0); await settle();
    assert.strictEqual(bridgeCalls.length, 1); assert.deepStrictEqual(await marked('meesho', ['A', 'B']), [], 'the second click is not a Yes');
    idleActive = false; await ring('kcPrintWait_meesho', T(15, 18, 2)); assert.strictEqual(bridgeCalls.length, 1);
  });
  await check('busy for over 2 hours: gives up, says so, no record', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0));
    await ring('kcPrintWait_meesho', T(15, 20, 59), T(15, 20, 59));
    assert.ok(/Nothing was printed/.test(said[said.length - 1].message) && !store.kcPrintRun_meesho && !live[Object.keys(live).find(i => /^kcPrintGo_/.test(i))]);
  });
  await check('computer was off: asks, never prints, and the next time is set again', async () => {
    await setup(); await main('meesho', T(15, 18, 0), T(15, 18, 20));
    assert.strictEqual(bridgeCalls.length, 0); assert.ok(/computer was off/.test(said[0].message) && said[0].id === GOALL); assert.ok(alarms.kcPrint_meesho);
  });
  await check('another platform is in the cropper: waits a minute on the same record, says nothing', async () => {
    await setup(); bridgeImpl = async () => ({ ok: false, reason: B.BRIDGE_BUSY }); await main('meesho', T(15, 18, 0));
    assert.ok(alarms.kcPrintWait_meesho && store.kcPrintRun_meesho.state === 'waiting' && !tabs.length && !said.length);
    bridgeImpl = async () => answer(['A']); await ring('kcPrintWait_meesho', T(15, 18, 1)); assert.ok(Q('meesho'));
  });
  await check('a print time with a worker restart in the middle of waiting asks instead of printing', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0)); delete alarms.kcPrintWait_meesho; idleActive = false;
    setNow(T(15, 18, 6)); await load(); assert.strictEqual(bridgeCalls.length, 0); assert.ok(idOf('meesho') && /computer was off/.test(live[idOf('meesho')].message));
  });
  await check('a listener error is said and logged', async () => {
    await setup(); const real = console.log; let logged = ''; console.log = m => { logged += m; };
    global.computerInUse = async () => { throw new Error('idle broke'); };
    await main('meesho', T(15, 18, 0)); console.log = real; global.computerInUse = async () => idleActive;
    assert.ok(/print time: Error: idle broke/.test(logged) && said.some(s => /idle broke/.test(s.message)));
  });

  // ── what the proving run found nothing to stop (each of these goes red when its line is taken out) ──
  await check('Print now uses today\'s cutoff, counting a print time later today as yesterday\'s', async () => {
    await setup(['09:00', '18:00']); await main('meesho', T(14, 18, 0), T(16, 10, 0));
    await click(idOf('meesho'), 0); assert.deepStrictEqual(seenBy, [['meesho', T(16, 12, 0)]]);
  });
  await check('ending a run takes its wait alarm away (Print now, and switched off)', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0)); assert.ok(alarms.kcPrintWait_meesho);
    store.kcPrintTimes = {}; handlers.changed({ kcPrintTimes: {} }, 'local'); await settle(); assert.ok(!alarms.kcPrintWait_meesho);
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0)); await click(idOf('meesho'), 0); assert.ok(!alarms.kcPrintWait_meesho);
  });
  await check('a lost alarm is asked about once, at start; the next time is written down; an overdue alarm is left alone', async () => {
    await setup(); assert.strictEqual(store.kcPrintNext.meesho, alarms.kcPrint_meesho.when);
    setNow(T(15, 18, 30)); delete alarms.kcPrint_meesho; store.kcPrintNext = { meesho: T(15, 18, 0) }; await load();
    assert.strictEqual(said.filter(s => /computer was off/.test(s.message)).length, 1);
    await ring('kcPrint_meesho', T(15, 18, 0), T(15, 18, 30)); assert.strictEqual(said.filter(s => /computer was off/.test(s.message)).length, 1, 'its late alarm adds no second question');
    await setup(); alarms.kcPrint_meesho = { when: T(15, 7, 0) }; await load(); assert.strictEqual(alarms.kcPrint_meesho.when, T(15, 7, 0)); assert.ok(!said.length);
  });
  await check('a slow print does not make the next schedule think its time was missed', async () => {
    await setup(); bridgeImpl = async () => { setNow(Date.now() + 6 * 60000); return answer(['A']); };
    await main('meesho', T(15, 18, 0), T(15, 18, 0), 60); assert.ok(!said.some(s => /computer was off/.test(s.message)));
  });
  await check('Print now with the cutoff gone says so; a pop-up id that is not ours does nothing', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0)); store.kcCutoff = {};
    await click(idOf('meesho'), 0); assert.ok(/no cutoff set for Meesho/.test(said[said.length - 1].message) && !bridgeCalls.length);
    const n = said.length; await click('somethingElse', 0); await click('kcPrintGo_meesho_x', 0); assert.strictEqual(said.length, n);
    await setup(); const old = goIdOf(); live[old] = { message: 'Time to print' }; await click(old, 0);
    assert.ok(!live[old] && !bridgeCalls.length, 'a Go pop-up whose print is no longer waiting is closed and prints nothing');
  });

  // ── the second Opus read (N1-N4, N8, N10) ──
  await check('N1 a "got N?" question is shown again after the browser was closed', async () => {
    await setup(); await main('meesho', T(15, 18, 0)); for (const k of Object.keys(live)) delete live[k]; delete sess.kcPrintShown;   // the browser was closed
    await load(); const id = idOf('meesho'); assert.ok(id && /Meesho 2\./.test(live[id].message) && live[id].buttons.length === 1);
    await click(id, 0); assert.deepStrictEqual(await marked('meesho', ['A', 'B']), ['A', 'B']);
  });
  await check('N2 a "Print now?" is shown again after the browser was closed, and not twice while it is up', async () => {
    await setup(); await main('meesho', T(15, 18, 0), T(15, 18, 20)); for (const k of Object.keys(live)) delete live[k]; delete sess.kcPrintShown;
    await load(); assert.ok(idOf('meesho') && /Print now/.test(live[idOf('meesho')].buttons[0].title)); const n = said.length;
    await load(); assert.strictEqual(said.length, n, 'a restart with the pop-up still up says nothing');
  });
  await check('N4 the next print time is set before a long print, so a time that comes meanwhile is not lost', async () => {
    await setup(['18:00', '18:03']); const g = gate(); bridgeImpl = async () => { await g.wait; return answer(['A']); };
    await main('meesho', T(15, 18, 0), T(15, 18, 0)); assert.strictEqual(alarms.kcPrint_meesho.when, T(15, 18, 3), 'still printing, next time already set');
    g.go(); await settle();
  });
  await check('N4 two platforms at one time, 6-minute prints: the second is not called missed', async () => {
    await setup(['18:00'], ['meesho', 'flipkart']); bridgeImpl = async () => { setNow(Date.now() + 6 * 60000); return answer(['A']); };
    setNow(T(15, 18, 0) + 500);
    for (const p of ['meesho', 'flipkart']) { delete alarms['kcPrint_' + p]; handlers.alarm({ name: 'kcPrint_' + p, scheduledTime: T(15, 18, 0) }); }
    await settle(80); assert.strictEqual(bridgeCalls.length, 2); assert.ok(!said.some(s => /computer was off/.test(s.message)));
  });
  await check('N8 the same print time arriving twice prints once', async () => {
    await setup(); await main('meesho', T(15, 18, 0)); await main('meesho', T(15, 18, 0)); assert.strictEqual(bridgeCalls.length, 1);
    assert.ok(Q('meesho'), 'its question is left as it was'); assert.strictEqual(idOf('meesho'), ASKALL);
  });
  await check('N10 a waiting print that starts by itself takes its Print now down', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0)); const id = idOf('meesho'); assert.ok(/^kcPrintGo/.test(id));
    idleActive = false; await ring('kcPrintWait_meesho', T(15, 18, 1)); assert.ok(!live[id]);
  });

  // ── the second Opus read of the fixes (M1-M3) ──
  await check('M1 R949: with two open questions, the next time is set, the same time again prints nothing, and one pop-up comes back after the browser was closed', async () => {
    await setup(['09:00', '18:00']); await main('meesho', T(15, 9, 0)); await main('meesho', T(15, 18, 0));
    assert.strictEqual(bridgeCalls.length, 2); assert.ok(alarms.kcPrint_meesho, 'the next time is set');
    await main('meesho', T(15, 18, 0)); await main('meesho', T(15, 9, 0)); assert.strictEqual(bridgeCalls.length, 2, 'a time already printed is not printed again');
    for (const k of Object.keys(live)) delete live[k]; delete sess.kcPrintShown; setNow(T(15, 20, 0)); await load();
    assert.deepStrictEqual(idsOf('meesho'), [ASKALL], 'one pop-up for both');
    assert.ok(!said.some(s => /computer was off|have not answered/.test(s.message)));
  });
  await check('R949: a late time while a question is open asks Print now and leaves the question as it is', async () => {
    await setup(['09:00', '18:00']); await main('meesho', T(15, 9, 0)); const id1 = idOf('meesho');
    await main('meesho', T(15, 18, 0), T(15, 18, 30));
    assert.ok(live[id1] && live[goIdOf(T(15, 18, 0))] && store.kcPrintRun_meesho.state === 'offer' && Q('meesho').at === T(15, 9, 0));
  });
  await check('F3 the same time arriving twice after an offer does not print by itself', async () => {
    await setup(); await main('meesho', T(15, 18, 0), T(15, 18, 20)); assert.strictEqual(bridgeCalls.length, 0);
    await main('meesho', T(15, 18, 0), T(15, 18, 21)); assert.strictEqual(bridgeCalls.length, 0);
  });
  await check('R2 when the answer cannot be recorded the question comes back', async () => {
    await setup(); await main('meesho', T(15, 18, 0)); const id2 = idOf('meesho');
    markImpl = async () => { throw new Error('disk'); }; await click(id2, 0);
    assert.ok(live[id2] && !!Q('meesho'), 'still answerable');
  });
  await check('R3 a platform switched off while a question was open gets no "Print now?" after the answer', async () => {
    await setup(['09:00', '18:00']); await main('meesho', T(15, 9, 0)); const id1 = idOf('meesho');
    await main('meesho', T(15, 18, 0)); store.kcPrintTimes = {}; handlers.changed({ kcPrintTimes: {} }, 'local'); await settle();
    await click(idOf('meesho'), 0); assert.ok(!store.kcPrintRun_meesho && !store.kcPrintAsks_meesho, 'no offer left behind');
  });
  await check('F4 one broken record does not stop the next print times being set', async () => {
    await setup(); store.kcPrintRun_flipkart = { at: 1, state: 'offer' }; delete sess.kcPrintShown; delete alarms.kcPrint_meesho; await load();
    assert.ok(alarms.kcPrint_meesho);
  });
  await check('M2 a pop-up he closed is not brought back by every worker wake-up, only after the browser was closed', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0));
    for (const k of Object.keys(live)) delete live[k];
    await load(); await load(); await load(); assert.strictEqual(Object.keys(live).length, 0, 'worker restarts alone bring nothing back');
    delete sess.kcPrintShown; await load(); assert.strictEqual(Object.keys(live).length, 1, 'a closed browser does');
  });
  await check('M3 a waiting print started by a busy cropper still has words after a restart', async () => {
    await setup(); bridgeImpl = async () => ({ ok: false, reason: B.BRIDGE_BUSY }); await main('meesho', T(15, 18, 0));
    delete sess.kcPrintShown; await load();   // its wait alarm is still there
    assert.ok(idOf('meesho') && live[idOf('meesho')].message);
  });

  // ── R496: the panel's "Print now" and the list of what the last runs did ──
  const now = platform => new Promise(r => { handlers.msg({ type: 'KC_PRINT_NOW', platform }, { id: 'self', url: 'chrome-extension://self/panel.html' }, r); });
  await check('R496 Print now prints that platform and is written in the runs list', async () => {
    await setup(['18:00'], ['meesho']); setNow(T(15, 10, 0));
    const r = await now('meesho'); assert.deepStrictEqual(r, { ok: true, waiting: false });
    assert.strictEqual(bridgeCalls.length, 1);
    const log = store.kcPrintLog; assert.strictEqual(log[0].p, 'meesho'); assert.strictEqual(log[0].bridge, 'ok'); assert.match(log[0].text, /^Printed 2/);
  });
  await check('R480W: the source is told when HE pressed Print now (no 3-minute wait), and not for a timed print', async () => {
    const opts = [], src = async (by, o) => { const { step, ...rest } = o; assert.strictEqual(typeof step, 'function'); opts.push(rest); return [{ name: 'l.pdf', base64: 'JVBERg==' }]; };
    await setup(['18:00'], ['meesho']); P.printSources.meesho = src; setNow(T(15, 10, 0)); await now('meesho');
    await setup(['18:00'], ['meesho']); P.printSources.meesho = src; await main('meesho', T(16, 18, 0));
    assert.deepStrictEqual(opts, [{ byHand: true }, { byHand: false }]);
  });
  await check('D1734: the test print asks the source for exactly one order, and only the panel value 1 counts', async () => {
    const opts = [], src = async (by, o) => { const { step, ...rest } = o; assert.strictEqual(typeof step, 'function'); opts.push(rest); return [{ name: 'l.pdf', base64: 'JVBERg==' }]; };
    const nowOnly = only => new Promise(r => { handlers.msg({ type: 'KC_PRINT_NOW', platform: 'meesho', only }, { id: 'self', url: 'chrome-extension://self/panel.html' }, r); });
    for (const only of [1, 2, '1', true]) { await setup(['18:00'], ['meesho']); P.printSources.meesho = src; setNow(T(15, 10, 0)); await nowOnly(only); }
    assert.deepStrictEqual(opts, [{ byHand: true, only: 1 }, { byHand: true }, { byHand: true }, { byHand: true }]);
  });
  await check('D1734: labels kept from an earlier busy cropper are not printed by the one-order test (it asks the source for one fresh order)', async () => {
    await setup(['18:00'], ['meesho']); const opts = []; P.printSources.meesho = async (by, o) => { opts.push(o); return { files: [{ name: 'a.pdf', base64: 'JVBERg==' }], orderIds: ['A'] }; };
    bridgeImpl = async () => ({ ok: false, reason: B.BRIDGE_BUSY }); await main('meesho', T(15, 18, 0));
    bridgeImpl = async () => ({ ok: false, reason: 'the cropper page broke' }); await main('meesho', T(15, 19, 0));
    assert.ok(Object.keys(sess).some(k => /^kcPrintHeld/.test(k)), 'labels are kept');
    bridgeImpl = async () => answer(['A']); setNow(T(15, 20, 0));
    await new Promise(r => { handlers.msg({ type: 'KC_PRINT_NOW', platform: 'meesho', only: 1 }, { id: 'self', url: 'chrome-extension://self/panel.html' }, r); });
    assert.deepStrictEqual(opts.map(o => !!o.only), [false, true]);
  });
  await check('R496 Print now is refused while that platform has an open print, and from a stranger', async () => {
    await setup(['18:00'], ['meesho']); setNow(T(15, 10, 0)); await now('meesho');   // a question is open: Print now still prints (R949)
    assert.strictEqual((await now('meesho')).ok, true); assert.strictEqual(bridgeCalls.length, 2);
    store.kcPrintRun_meesho = { at: 1, state: 'waiting', since: Date.now() };
    const again = await now('meesho'); assert.strictEqual(again.ok, false); assert.match(again.reason, /already going or waiting/); assert.strictEqual(bridgeCalls.length, 2);
    let heard = false; handlers.msg({ type: 'KC_PRINT_NOW', platform: 'meesho' }, { id: 'someone-else' }, () => { heard = true; }); await settle();
    assert.strictEqual(heard, false); assert.strictEqual(bridgeCalls.length, 2);
    assert.strictEqual((await now('nope')).ok, false);
  });
  await check('R496 a refusal and the answer are in the runs list; the list keeps 20, newest first', async () => {
    await setup(['18:00'], ['meesho']); setNow(T(15, 10, 0)); bridgeImpl = async () => ({ ok: false, reason: 'the page did not answer' });
    await now('meesho'); assert.strictEqual(store.kcPrintLog[0].bridge, 'the page did not answer');
    bridgeImpl = async () => answer(['A']); await now('meesho'); await click(idOf('meesho'), 0);
    assert.match(store.kcPrintLog[0].text, /Answered: got them/); assert.match(store.kcPrintLog[1].text, /^Printed 1/);
    for (let i = 0; i < 25; i++) { bridgeImpl = async () => answer(['X' + i]); await now('meesho'); await click(idOf('meesho'), 1); }
    assert.strictEqual(store.kcPrintLog.length, 20);
  });

  // ── R480W second review: a Meesho label once made is never fetched again, so every failure says where it is ──
  const made = async () => ({ files: [{ name: 'a.pdf', base64: 'JVBERg==' }], orderIds: ['A'] });
  const last = () => said[said.length - 1].message;
  await check('R975: the question says what No means, and No says what happens next: Meesho prints them again, Flipkart does not', async () => {
    await setup(); await main('meesho', T(15, 18, 0)); await click(idOf('meesho'), 1);
    assert.ok(/prints these labels again at the next print, so do not print them yourself/.test(last()), last());
    await setup(['18:00'], ['flipkart']); await main('flipkart', T(15, 18, 0)); await click(idOf('flipkart'), 1);
    assert.ok(/Mark RTD was not pressed.*Pending RTD/.test(last()) && !/again at the next print/.test(last()), last());
  });
  // What the panel sends; the sender is checked by the worker.
  const PANEL = 'chrome-extension://self/panel.html';
  const answerFrom = (msg, url = PANEL) => new Promise(r => { if (handlers.msg({ type: 'KC_PRINT_ANSWER', ...msg }, { url }, r) !== true) r('not taken'); });
  await check('R975: a Yes in the panel does what the pop-up Yes does: printed, Mark RTD pressed, the pop-up gone; a second answer, an old id and a stranger are refused', async () => {
    const marks = []; global.fkwMarkAfterYes = async job => { marks.push(job); return 'Mark RTD pressed on 1 of 1 order(s).'; };
    await setup(['18:00'], ['flipkart']); P.printSources.flipkart = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], markJob: { before: [], labels: 1 } }); bridgeImpl = async () => answer(['A']);
    await main('flipkart', T(15, 18, 0)); const print = String(Q('flipkart').at), yes = { platform: 'flipkart', print, got: true };
    assert.strictEqual(await answerFrom(yes, 'https://seller.flipkart.com/'), 'not taken');
    assert.strictEqual((await answerFrom({ ...yes, print: String(Number(print) - 1) })).ok, false);
    for (const got of ['true', 1, undefined]) assert.strictEqual((await answerFrom({ ...yes, got })).ok, false);
    assert.strictEqual((await answerFrom({ ...yes, platform: 'other' })).ok, false); assert.strictEqual(marks.length, 0); assert.ok(idOf('flipkart'), 'the question is still up');
    setNow(T(16, 9, 0)); const r = await answerFrom(yes);   // the next day
    assert.deepStrictEqual(r, { ok: true, said: 'Mark RTD pressed on 1 of 1 order(s).' }); assert.strictEqual(marks.length, 1); assert.strictEqual(marks[0].late, true);
    assert.ok(store.kcPrintLog.some(e => /Pressing Mark RTD now; if no line follows/.test(e.text)), 'said before the press');
    assert.deepStrictEqual(await marked('flipkart', ['A']), ['A']); assert.strictEqual(idOf('flipkart'), undefined, 'the pop-up is gone'); assert.strictEqual(Q('flipkart'), undefined);
    assert.deepStrictEqual(await answerFrom(yes), { ok: false, reason: 'That print is already answered.' }); assert.strictEqual(marks.length, 1);
    delete global.fkwMarkAfterYes;
  });
  await check('R967: Mark RTD "straight after printing" is pressed once, at the print; a Yes only marks printed, a No says to print from Downloads', async () => {
    for (const [got, press] of [[true, 'Mark RTD pressed on 1 of 1 order(s).'], [true, 'Mark RTD NOT pressed: the page did not answer.'], [true, 'Mark RTD pressed on 1 of 2 order(s).'], [false, 'Mark RTD pressed on 1 of 1 order(s).'], [false, 'Mark RTD NOT pressed: the page did not answer.']]) {
      const marks = [], list = []; global.fkwMarkAfterYes = async job => { marks.push(job); return press; }; global.kcOrdersNote = async (p, ids, f) => { list.push(Object.keys(f)[0]); };
      await setup(['18:00'], ['flipkart']); let opt;   // chosen while the run fetches its labels: read at the press, not at the run's start
      P.printSources.flipkart = async () => { store.kcPrintTimes.flipkart.rtd = 'print'; return { files: [{ name: 'l.pdf', base64: 'JVBERg==' }], markJob: { before: [], labels: 1 }, afterPrint: async (o, x) => { opt = x; return ''; } }; }; bridgeImpl = async () => answer(['A']);
      await main('flipkart', T(15, 18, 0)); assert.strictEqual(opt.rtd, true, 'the Flipkart step knows Mark RTD is pressed now');
      assert.match(Q('flipkart').msg, /Mark RTD is pressed straight after printing; check Flipkart > Pending RTD/); assert.ok(!/Yes also presses/.test(Q('flipkart').msg), 'the pop-up does not promise a press on Yes');
      assert.strictEqual(marks.length, 1, 'pressed at the print'); assert.strictEqual(marks[0].late, false); assert.strictEqual(Q('flipkart').mark, undefined); assert.strictEqual(Q('flipkart').rtdSaid, press);
      assert.ok(store.kcPrintLog.some(e => /Pressing Mark RTD now, straight after printing; if no line follows/.test(e.text)), 'said before the press');
      assert.ok(store.kcPrintLog.some(e => e.text === 'Straight after printing: ' + press));
      assert.deepStrictEqual(list, /1 of 1/.test(press) ? ['made', 'rtd'] : ['made'], 'RTD on the order list only when every order was pressed');
      assert.match(askNo('flipkart', Q('flipkart')), /^Straight after printing: Mark RTD /, 'the question says what was done');
      const r = await answerFrom({ platform: 'flipkart', print: String(Q('flipkart').at), got });
      assert.strictEqual(r.ok, true); assert.strictEqual(marks.length, 1, 'never pressed twice');
      if (got) { assert.deepStrictEqual(await marked('flipkart', ['A']), ['A']); assert.strictEqual(said.some(s => JSON.stringify(s).includes('Press it yourself on Flipkart > Pending RTD for any order still there')), !/1 of 1/.test(press), 'a Yes after a press that did not finish says so'); }
      else assert.ok(said.some(s => JSON.stringify(s).includes('Not marked as printed. Straight after printing: ' + press + ' Every order on Flipkart')), JSON.stringify(said));
      delete global.fkwMarkAfterYes; delete global.kcOrdersNote;
    }
    { const marks = []; global.fkwMarkAfterYes = async job => { marks.push(job); return 'x'; };   // 'box': nothing is on paper until he presses Print, so it waits for his Yes
      await setup(['18:00'], ['flipkart']); store.kcPrintTimes.flipkart.rtd = 'print'; store.kcPrintTimes.flipkart.mode = 'box';
      P.printSources.flipkart = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], markJob: { before: [], labels: 1 } }); bridgeImpl = async () => answer(['A']);
      await main('flipkart', T(15, 18, 0)); assert.strictEqual(marks.length, 0, 'not pressed before he prints'); assert.ok(Q('flipkart').mark); assert.strictEqual(Q('flipkart').rtd, undefined);
      delete global.fkwMarkAfterYes; }
    const marks = []; global.fkwMarkAfterYes = async job => { marks.push(job); return 'x'; };
    await setup(['18:00'], ['flipkart']); store.kcPrintTimes.flipkart.rtd = 'print'; bridgeImpl = async () => ({ ok: false, reason: 'busy' });
    P.printSources.flipkart = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], markJob: { before: [], labels: 1 } });
    await main('flipkart', T(15, 18, 0)); assert.strictEqual(marks.length, 0, 'a print that did not reach the printer presses nothing');
    await setup(['18:00'], ['flipkart']); P.printSources.flipkart = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], markJob: { before: [], labels: 1 } }); bridgeImpl = async () => answer(['A']);
    await main('flipkart', T(15, 18, 0)); assert.strictEqual(marks.length, 0, 'the default waits for his Yes'); assert.ok(Q('flipkart').mark);
    delete global.fkwMarkAfterYes;
  });
  await check('R967 review: Yes to each of a print pressed straight after printing and one waiting for the Yes puts RTD on the list for the second', async () => {
    const list = []; global.kcOrdersNote = async (p, ids, f) => { list.push([ids.join(), Object.keys(f)[0]]); }; let calls = 0; global.fkwMarkAfterYes = async () => calls++ ? 'Mark RTD pressed on 1 of 1 order(s).' : 'Mark RTD NOT pressed: the page did not answer.';   // the early press fails
    await setup(['13:00', '18:00'], ['flipkart']); store.kcPrintTimes.flipkart.rtd = 'print';
    P.printSources.flipkart = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], markJob: { before: [], labels: 1 } }); bridgeImpl = async () => answer(['A']);
    await main('flipkart', T(15, 13, 0)); store.kcPrintTimes.flipkart.rtd = 'yes'; bridgeImpl = async () => answer(['B']); await main('flipkart', T(15, 18, 0));
    assert.strictEqual(store.kcPrintAsks_flipkart.length, 2); list.length = 0; await click(idOf('flipkart'), 0);
    assert.deepStrictEqual(list.filter(x => x[1] === 'rtd'), [['B', 'rtd']], JSON.stringify(list));
    assert.ok(store.kcPrintLog.some(e => /got them\. Marked as printed\. Straight after printing: Mark RTD NOT pressed/.test(e.text)) && store.kcPrintLog.some(e => /got them\. Marked as printed\. Mark RTD pressed on 1 of 1 order/.test(e.text)), 'the press made on the Yes is said, and the early one that failed');
    delete global.kcOrdersNote; delete global.fkwMarkAfterYes;
  });
  await check('R975: the panel and the pop-up answered at the same moment: one answer counts', async () => {
    await setup(); await main('meesho', T(15, 18, 0)); const id = idOf('meesho'), print = String(Q('meesho').at);
    const first = answerFrom({ platform: 'meesho', print, got: true }); const r = await answerFrom({ platform: 'meesho', print, got: false }); await first; await settle();
    assert.strictEqual(r.ok, false); assert.deepStrictEqual(await marked('meesho', ['A', 'B']), ['A', 'B']);
  });
  await check('R975: an answer from MCP is named in the runs list, a very old print counts as late', async () => {
    for (const [got, want] of [[true, /^Answered \(from your AI app\): got them/], [false, /^Answered \(from your AI app\): no/]]) {
      const marks = []; global.fkwMarkAfterYes = async job => { marks.push(job); return 'x'; };
      await setup(['18:00'], ['flipkart']); store.kcPrintAsks_flipkart = [{ at: Date.now() - 7200000, orderIds: ['A'], n: 1, msg: 'm', mark: { before: [] } }];
      await P.askAnswer('flipkart', Q('flipkart').at, got, ' (from your AI app)'); delete global.fkwMarkAfterYes;
      assert.ok(store.kcPrintLog.every(e => want.test(e.text)), JSON.stringify(store.kcPrintLog)); assert.strictEqual(store.kcPrintLog.length, got ? 2 : 1); if (got) assert.strictEqual(marks[0].late, true);
    }
  });
  await check('R975: a No in the panel marks nothing; a Yes that cannot be recorded keeps the question and says why', async () => {
    await setup(); await main('meesho', T(15, 18, 0)); const ans = got => ({ platform: 'meesho', print: String(Q('meesho').at), got });
    markImpl = async () => { throw new Error('disk full'); }; const r = await answerFrom(ans(true)); markImpl = B.printedMark;
    assert.ok(!r.ok && /disk full/.test(r.reason)); assert.ok(Q('meesho')); assert.ok(idOf('meesho')); assert.ok(/disk full/.test(store.kcPrintLog[0].text));
    assert.strictEqual((await answerFrom(ans(false))).ok, true); assert.deepStrictEqual(await marked('meesho', ['A', 'B']), []); assert.strictEqual(idOf('meesho'), undefined);
  });
  await check('R975: the waiting pop-up says it prints by itself, and is gone once it prints', async () => {
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0)); const id = idOf('meesho');
    assert.ok(/^Print time: Meesho\. Print now, or wait for a quiet computer\?$/.test(live[id].message) && live[id].buttons.map(b => b.title).join() === 'Print now,Wait' && live[id].title === 'KD');
    idleActive = false; const w = Object.keys(alarms).find(a => /Wait/.test(a)); await ring(w, alarms[w].when);
    assert.ok(/Meesho 2\./.test(live[idOf('meesho')].message)); assert.strictEqual(idsOf('meesho').length, 1);
  });
  await check('R480W: labels made, then the cropper fails or the print tab cannot open: the words say where the labels are', async () => {
    await setup(); P.printSources.meesho = made; bridgeImpl = async () => ({ ok: false, reason: 'the cropper page broke.' }); await main('meesho', T(15, 18, 0));
    assert.ok(/not made.*Dispatch keeps these labels/.test(last()) && !/will not fetch them again/.test(last()), 'kept labels are not called Downloads-only: ' + last());
    await setup(); P.printSources.meesho = made; bridgeImpl = async () => { throw new Error('bridge fell over'); }; await main('meesho', T(15, 18, 0));
    assert.ok(/bridge fell over.*Dispatch keeps these labels/.test(last()), last());
    bridgeImpl = async () => answer(['A']);
    await setup(); P.printSources.meesho = made; const was = chrome.tabs.create; chrome.tabs.create = async () => { throw new Error('no tab'); };
    await main('meesho', T(15, 18, 0)); chrome.tabs.create = was; assert.ok(/no tab.*Downloads folder/.test(last()), last());
    await setup(); P.printSources.meesho = async () => { throw new Error('page changed'); }; await main('meesho', T(15, 18, 0)); assert.ok(!/Downloads folder/.test(last()), 'nothing made: no such line');
  });
  await check('R480W: labels too big to keep do not hide the real reason', async () => {
    await setup(); P.printSources.meesho = made; bridgeImpl = async () => ({ ok: false, reason: 'the cropper page broke.' });
    const was = chrome.storage.session.set; chrome.storage.session.set = async o => { if ('kcPrintHeld_meesho' in o) throw new Error('quota'); return was(o); };
    const log = console.log; console.log = () => {}; await main('meesho', T(15, 18, 0)); console.log = log; chrome.storage.session.set = was;
    assert.ok(/the cropper page broke/.test(last()) && !/quota/.test(last()), last());
  });
  await check('R480W: he comes back before the first label of a timed print: it waits again and prints later, not dropped', async () => {
    await setup(); let walks = 0; P.printSources.meesho = async () => { if (!walks++) { idleActive = true; throw Object.assign(new Error('you came back'), { used: true }); } return made(); };
    await main('meesho', T(15, 18, 0)); assert.strictEqual(store.kcPrintRun_meesho.state, 'waiting'); assert.ok(alarms.kcPrintWait_meesho);
    idleActive = false; await ring('kcPrintWait_meesho', T(15, 18, 1)); assert.ok(Q('meesho'));
  });

  await check('R943 F1: the platform step after the print (Flipkart: ready file, Mark RTD) runs once the print is sent, its words join the notice, and a failure of it is said, not lost', async () => {
    await setup(['18:00'], ['flipkart']); bridgeImpl = async () => answer(['A']); let afterWith = null, order = [];
    const tabsCreate = chrome.tabs.create; chrome.tabs.create = async o => { order.push('print'); return tabsCreate(o); };
    P.printSources.flipkart = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], afterPrint: async outs => { order.push('after'); afterWith = outs; return 'Mark RTD pressed on 1 of 1 order(s).'; } });
    await main('flipkart', T(15, 18, 0)); chrome.tabs.create = tabsCreate;
    assert.deepStrictEqual(order.slice(0, 2), ['print', 'after'], JSON.stringify(order)); assert.ok(afterWith && afterWith.length === 1); assert.ok(/Mark RTD pressed on 1 of 1/.test(Q('flipkart').msg), Q('flipkart').msg);
    await setup(['18:00'], ['flipkart']); bridgeImpl = async () => answer(['A']); P.printSources.flipkart = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], afterPrint: async () => { throw new Error('page changed'); } });
    await main('flipkart', T(15, 18, 0)); assert.ok(/printed, but the step after it did not finish: page changed/.test(Q('flipkart').msg), Q('flipkart').msg);
  });
  await check('R943 F1: no print, no after-step: a cropper fault or a print tab that cannot open leaves Mark RTD unpressed', async () => {
    let after = 0; const src = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], afterPrint: async () => { after++; return 'x'; } });
    await setup(['18:00'], ['flipkart']); P.printSources.flipkart = src; bridgeImpl = async () => ({ ok: false, reason: 'the cropper page broke.' }); await main('flipkart', T(15, 18, 0));
    await setup(['18:00'], ['flipkart']); P.printSources.flipkart = src; bridgeImpl = async () => answer(['A']); const was = chrome.tabs.create; chrome.tabs.create = async () => { throw new Error('no tab'); }; await main('flipkart', T(15, 18, 0)); chrome.tabs.create = was;
    assert.strictEqual(after, 0);
  });
  await check('R943 F1: Mark RTD waits for his Yes: Yes presses it (words in the log), No presses nothing and says so', async () => {
    let marks = [];
    global.fkwMarkAfterYes = async job => { marks.push(job); return 'Mark RTD pressed on 1 of 1 order(s).'; };
    const src = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], markJob: { before: [], labels: 1 } });
    await setup(['18:00'], ['flipkart']); P.printSources.flipkart = src; bridgeImpl = async () => answer(['A']);
    await main('flipkart', T(15, 18, 0)); assert.strictEqual(marks.length, 0, 'not before his answer'); const rec = Q('flipkart'); assert.ok(rec); assert.strictEqual(rec.mark.ordersOut, 1); assert.strictEqual(rec.mark.leftOut, 0);
    await click(idOf('flipkart'), 0); assert.strictEqual(marks.length, 1); assert.ok(/Mark RTD pressed on 1 of 1/.test(JSON.stringify(store.kcPrintLog)), JSON.stringify(store.kcPrintLog));
    marks = []; await setup(['18:00'], ['flipkart']); P.printSources.flipkart = src; bridgeImpl = async () => answer(['A']);
    await main('flipkart', T(15, 18, 0)); await click(idOf('flipkart'), 1); assert.strictEqual(marks.length, 0); assert.ok(/Mark RTD was not pressed/.test(JSON.stringify(store.kcPrintLog)), JSON.stringify(store.kcPrintLog));
    delete global.fkwMarkAfterYes;
  });
  await check('R943 F1: each print run opens its own window for Meesho and Flipkart, hands it to the walk, closes it after; no window: the old way', async () => {
    const opened = [], closed = [], got = {};
    global.fkwTabUrl = 'https://seller.flipkart.com/index.html#x'; global.meeshoOrdersUrl = async () => 'https://supplier.meesho.com/panel/v3/new/fulfillment/abc/orders/pending';
    global.openInOwnWindow = async (key, url) => { opened.push([key, url]); return { id: 5, windowId: 9 }; }; global.closeOwnWindow = async key => { closed.push(key); };
    const src = p => async (by, o) => { got[p] = o; return { files: [{ name: 'l.pdf', base64: 'JVBERg==' }] }; };
    for (const p of ['flipkart', 'meesho']) { await setup(['18:00'], [p]); P.printSources[p] = src(p); bridgeImpl = async () => answer(['A']); await main(p, T(15, 18, 0)); assert.deepStrictEqual(got[p].tab, { id: 5, windowId: 9 }); }
    assert.deepStrictEqual(opened.map(x => x[0]), ['print_flipkart', 'print_meesho']); assert.deepStrictEqual(closed, ['print_flipkart', 'print_meesho']);
    await setup(['18:00'], ['flipkart']); P.printSources.flipkart = async () => { throw new Error('the page broke'); }; closed.length = 0; await main('flipkart', T(15, 18, 0)); assert.deepStrictEqual(closed, ['print_flipkart'], 'closed when the walk fails too');
    global.openInOwnWindow = async () => null; await setup(['18:00'], ['flipkart']); P.printSources.flipkart = src('flipkart'); bridgeImpl = async () => answer(['A']); got.flipkart = null; await main('flipkart', T(15, 18, 0)); assert.ok(got.flipkart && got.flipkart.tab === undefined, 'no window: no tab handed on');
    delete global.openInOwnWindow; delete global.closeOwnWindow; delete global.fkwTabUrl; delete global.meeshoOrdersUrl;
  });
  await check('R943 F1 full scale: Meesho and Flipkart fire the same minute with many orders: one after the other, the cropper never busy against itself, each its own question, Flipkart marks only its own after its own Yes', async () => {
    const marks = []; global.fkwMarkAfterYes = async job => { marks.push(job); return 'Mark RTD pressed.'; };
    const ids = (p, n) => Array.from({ length: n }, (_, i) => p + i);
    await setup(['07:00'], ['meesho', 'flipkart'], T(15, 6, 55));
    P.printSources.meesho = async () => ({ files: ids('m', 6).map(i => ({ name: i + '.pdf', base64: 'JVBERg==' })), orderIds: ids('M', 6) });
    P.printSources.flipkart = async () => ({ files: ids('f', 9).map(i => ({ name: i + '.pdf', base64: 'JVBERg==' })), markJob: { before: [{ sku: 'OLD', count: 1 }], labels: 9 } });
    let active = 0, peak = 0; bridgeImpl = async req => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, 5)); active--; return answer(req.platform === 'meesho' ? ids('M', 6) : ids('f', 9)); };
    setNow(T(15, 7, 0) + 1000); handlers.alarm({ name: 'kcPrint_meesho', scheduledTime: T(15, 7, 0) }); handlers.alarm({ name: 'kcPrint_flipkart', scheduledTime: T(15, 7, 0) }); await settle(400);
    assert.strictEqual(peak, 1, 'never two at once'); assert.deepStrictEqual(bridgeCalls.map(c => c.platform), ['meesho', 'flipkart']);
    assert.ok(Q('meesho')); assert.strictEqual(Q('meesho').n, 6); assert.strictEqual(Q('meesho').orderIds.length, 6);
    assert.ok(Q('flipkart')); assert.strictEqual(Q('flipkart').n, 9); assert.strictEqual(marks.length, 0, 'nothing marked before a Yes');
    await click(idOf('meesho'), 0); assert.strictEqual(marks.length, 0, "Meesho's Yes marks nothing on Flipkart");
    await click(idOf('flipkart'), 0); assert.strictEqual(marks.length, 1); assert.strictEqual(marks[0].ordersOut, 9); assert.strictEqual(marks[0].before[0].sku, 'OLD');
    delete global.fkwMarkAfterYes;
  });
  await check('D1746: a print run first accepts on that platform and waits for it to end; switched off or broken, it says so and still prints', async () => {
    const order = []; let on = true, boom = false;
    global.autoSettings = async () => ({ enabled: on }); global.acceptOff = async () => null; global.ACCEPT_STATE_KEY = { flipkart: 'kcOrdersBot', meesho: 'kcMeeshoBot' };
    global.startAcceptRun = async p => {
      if (boom) throw new Error('no page');
      order.push('accept ' + p); store[global.ACCEPT_STATE_KEY[p]] = { running: true, started: true };
      setTimeout(() => { order.push('accepted ' + p); store[global.ACCEPT_STATE_KEY[p]] = { running: false }; }, 50);
    };
    const run = async p => { await setup(['18:00'], [p]); P.printSources[p] = async () => { order.push('labels ' + p); return { files: [{ name: 'l.pdf', base64: 'JVBERg==' }] }; }; bridgeImpl = async () => answer(['A']); await main(p, T(15, 18, 0)); for (let i = 0; i < 60 && !Q(p); i++) await new Promise(r => setTimeout(r, 100)); };
    const said = () => (store.kcPrintLog || []).map(x => x.text).join('|');
    for (const p of ['meesho', 'flipkart']) { order.length = 0; await run(p); assert.deepStrictEqual(order, ['accept ' + p, 'accepted ' + p, 'labels ' + p]); assert.ok(!/accepted:/.test(said())); }
    on = false; order.length = 0; await run('meesho'); assert.deepStrictEqual(order, ['labels meesho']); assert.ok(/not all orders may be accepted: .*switched off/.test(said()), said());
    on = true; boom = true; order.length = 0; await run('flipkart'); assert.deepStrictEqual(order, ['labels flipkart']); assert.ok(/accepted: no page/.test(said()), said());
    delete global.autoSettings; delete global.acceptOff; delete global.startAcceptRun; delete global.ACCEPT_STATE_KEY;
  });
  await check('R982: Meesho\'s file is checked after cropping: the question and a Yes go by what came, not by what was ticked', async () => {
    await setup(); P.printSources.meesho = made; global.mlwIo = { markMade: 'M' }; global.kcDropPages = 'D'; const got = [];
    global.mlwCheckFile = async (...a) => { got.push(a.slice(2)); return { r: answer(['A', 'X']), orderIds: ['A', 'X'], note: 'Meesho also had X.' }; };
    await main('meesho', T(15, 18, 0)); const id = idOf('meesho');
    assert.match(Q('meesho').msg, /did you get 2\?.*Meesho also had X\./); assert.deepStrictEqual(got[0].slice(1), ['M', 'D']);
    await click(id, 0); assert.deepStrictEqual(await marked('meesho', ['A', 'X']), ['A', 'X']);
    await setup(); P.printSources.meesho = made; global.mlwCheckFile = async (g, r) => ({ r, none: true, orderIds: [], note: 'All printed before.' });
    await main('meesho', T(15, 18, 0)); assert.ok(!idOf('meesho') && !tabs.length); assert.match(store.kcPrintLog[0].text, /Nothing to print\. All printed before\./);
    delete global.mlwCheckFile; delete global.mlwIo; delete global.kcDropPages;
  });
  // R1072 (D1914): timers shortened so the 30 minutes pass at once on the moved clock; only waits over 0.9 s are shortened (settle is not)
  const quick = async fn => { const real = global.setTimeout; global.setTimeout = (f, ms, ...a) => real(f, ms > 900 ? 5 : ms, ...a); try { await fn(); } finally { global.setTimeout = real; } };
  await check('R1072: a print stuck 30 minutes is given up with its reason; the next print goes on; the stuck one never prints later', async () => quick(async () => {
    await setup(['18:00', '20:00'], ['amazon']); const stuck = gate(); bridgeImpl = () => stuck.wait;
    await main('amazon', T(15, 18, 0)); assert.ok(!store.kcPrintLog || !store.kcPrintLog.length);
    setNow(T(15, 18, 29)); await settle(60); assert.ok(store.kcPrintRun_amazon, 'not before 30 minutes');
    setNow(T(15, 18, 32)); await settle(60);
    assert.strictEqual(store.kcPrintLog[0].text, 'Gave up the 18:00 Amazon print after 30 minutes: it was still at the Label Cropper. Nothing more was printed. The next prints and check-ins go on.');
    assert.ok(!store.kcPrintRun_amazon, 'its record is gone, so check-ins no longer wait for it');
    stuck.go(answer(['A'])); await settle(60); assert.strictEqual(tabs.length, 0, 'woken later, it prints nothing'); assert.strictEqual(store.kcPrintLog.length, 1, 'and says nothing');
    bridgeImpl = async () => answer(['B']); await main('amazon', T(15, 20, 0), T(15, 20, 0) + 1000, 60); assert.strictEqual(tabs.length, 1, 'the next print goes on');
  }));
  await check('R1072: the walk\'s own step is the reason', async () => quick(async () => {
    await setup(['18:00'], ['amazon']); P.printSources.amazon = (by, o) => { o.step('step 6, waiting for Amazon to make the labels on the Upload Order-Related Files page'); return new Promise(() => {}); };
    await main('amazon', T(15, 18, 0)); setNow(T(15, 18, 31)); await settle(60);
    assert.strictEqual(store.kcPrintLog[0].text, 'Gave up the 18:00 Amazon print after 30 minutes: it was still at step 6, waiting for Amazon to make the labels on the Upload Order-Related Files page. Nothing more was printed. The next prints and check-ins go on.');
  }));
  await check('R1072: time waiting for the Bridge\'s turn or for a busy computer is not counted', async () => quick(async () => {
    await setup(); global.turnHold = (kind, work) => work({ again: async () => { setNow(Date.now() + 40 * 60000); } });
    try { await main('meesho', T(15, 18, 0), T(15, 18, 0) + 1000, 60); } finally { delete global.turnHold; }
    assert.strictEqual(tabs.length, 1); assert.ok(!store.kcPrintLog.some(e => /^Gave up/.test(e.text)));
    await setup(); idleActive = true; await main('meesho', T(15, 18, 0)); setNow(T(15, 19, 10)); idleActive = false;
    await ring('kcPrintWait_meesho', Date.now() - 1000, Date.now(), 60); assert.strictEqual(tabs.length, 1, 'printed after 70 minutes of a busy computer');
    assert.ok(!store.kcPrintLog.some(e => /^Gave up/.test(e.text)));
  }));
  await check('R981: the order list gets made at the question, printed on his Yes, RTD only when every one was pressed; trouble with it never stops a print', async () => {
    const list = []; let paper; global.kcOrdersNote = async (p, ids, f) => { list.push([p, ids.join(), Object.keys(f)[0]]); if (f.printed) paper = f.printed; };
    const run = async (p, said) => { list.length = 0; global.fkwMarkAfterYes = async () => said; await setup(['18:00'], [p]); bridgeImpl = async () => answer(['A', 'B']);
      P.printSources[p] = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], orderIds: ['A', 'B'], ...(p === 'flipkart' ? { markJob: { before: [], labels: 1 } } : {}) });
      await main(p, T(15, 18, 0)); assert.deepStrictEqual(list, [[p, 'A,B', 'made']]); const was = Date.now(); off += 3600000; await click(idOf(p), 0); assert.ok(paper <= was && was - paper < 60000, 'printed = when it went to paper, not his answer an hour later'); };
    await run('meesho', ''); assert.deepStrictEqual(list.slice(1), [['meesho', 'A,B', 'printed']]);
    await run('flipkart', 'Mark RTD pressed on 2 of 2 order(s).'); assert.deepStrictEqual(list.slice(1).map(x => x[2]), ['printed', 'rtd']);
    for (const said of ['Mark RTD pressed on 1 of 2 order(s).', 'Mark RTD pressed on 1 of 1 order(s).', 'Mark RTD NOT pressed: nothing.']) { await run('flipkart', said); assert.deepStrictEqual(list.slice(1).map(x => x[2]), ['printed'], said); }
    global.kcOrdersNote = async () => { throw new Error('disk full'); }; await setup(); bridgeImpl = async () => answer(['A']); await main('meesho', T(15, 18, 0));
    assert.ok(Q('meesho')); assert.ok(store.kcPrintLog.some(e => /order list could not be written: disk full/.test(e.text)));
    delete global.kcOrdersNote; delete global.fkwMarkAfterYes;
  });
  await check('R981: labels that did not come are asked for again in a window of their own, the one-order test too', async () => {
    const asked = [], opened = [], shut = []; global.openInOwnWindow = async () => { opened.push(1); return { id: 5 }; }; global.closeOwnWindow = async k => { shut.push(k); }; global.meeshoOrdersUrl = async () => 'u';
    global.mlwIo = { markMade: 'M' }; global.kcDropPages = 'D'; global.mlwCheckFile = async (g, r) => ({ r, orderIds: ['A'], missing: ['B'], note: '' });
    global.mlwRetry = async (came, walk) => { await walk(came.missing); return { r: answer(['A', 'B']), orderIds: ['A', 'B'], note: 'Got B on another try.' }; };
    const source = async (by, o) => { asked.push(o); return { files: [{ name: 'l.pdf', base64: 'JVBERg==' }], orderIds: ['A', 'B'] }; };
    await setup(); P.printSources.meesho = source; await main('meesho', T(15, 18, 0));
    assert.deepStrictEqual([asked.length, asked[1].ids, asked[1].tab, opened.length, shut.length], [2, ['B'], { id: 5 }, 2, 2]); assert.match(Q('meesho').msg, /did you get 2\?.*Got B on another try\./);
    asked.length = 0; await setup(); P.printSources.meesho = source; setNow(T(15, 10, 0)); await new Promise(r => { handlers.msg({ type: 'KC_PRINT_NOW', platform: 'meesho', only: 1 }, { id: 'self', url: 'chrome-extension://self/panel.html' }, r); }); assert.deepStrictEqual([asked.length, asked[0].only, asked[1].ids], [2, 1, ['B']]);
    for (const k of ['openInOwnWindow', 'closeOwnWindow', 'meeshoOrdersUrl', 'mlwIo', 'kcDropPages', 'mlwCheckFile', 'mlwRetry']) delete global[k];
  });
  await check('R981: orders he says he printed by hand are marked; No leaves them for the next print', async () => {
    const list = []; global.kcOrdersNote = async (p, ids, f) => { list.push([ids.join(), Object.keys(f)[0]]); };
    await setup(); await P.printAskHand(['H1', 'H2']); assert.match(live.kcPrintHand.message, /labels for 2 orders \(H1, H2\)/);
    await click('kcPrintHand', 1); assert.deepStrictEqual([await marked('meesho', ['H1', 'H2']), list, store.kcPrintHand, live.kcPrintHand], [[], [], undefined, undefined]);
    await P.printAskHand(['H1']); await click('kcPrintHand', 0); assert.deepStrictEqual([await marked('meesho', ['H1']), list], [['H1'], [['H1', 'printed']]]);
    assert.match(store.kcPrintLog[0].text, /You printed H1 yourself/); delete global.kcOrdersNote;
  });
  await check('R981: a file taken from an open box is kept when the cropper fails it', async () => {
    await setup(); P.printSources.meesho = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], orderIds: [], openBox: 3 }); bridgeImpl = async () => ({ ok: false, reason: 'the page broke' });
    await main('meesho', T(15, 18, 0)); assert.strictEqual(sess.kcPrintHeld_meesho.got.openBox, 3); assert.match(store.kcPrintLog[0].text, /Labels were not made/);
  });
  await check('R1219: a stop that may pass is kept, said plainly, tried once more by itself after the portal page is reloaded; the second stop is final; a print that works clears it', async () => {
    const real = global.setTimeout; global.setTimeout = (f, ms, ...a) => real(f, ms > 1000 ? 0 : ms, ...a);   // the 15 s wait for the reloaded page
    try {
      await setup(); reloadable.push({ id: 41 }); reloaded.length = 0; bridgeImpl = async () => ({ ok: false, reason: 'the page broke' });
      await main('meesho', T(15, 18, 0));
      let st = store.kcPrintStop.meesho; assert.deepStrictEqual([st.at, st.tries, st.retrying], [T(15, 18, 0), 1, true]);
      assert.match(store.kcPrintLog[0].text, /Labels were not made: the page broke. Nothing was printed\. Dispatch reloads the Meesho page and tries once more in 5 minutes by itself\.$/); assert.ok(alarms.kcPrintRetry_meesho, 'the new try is set');
      handlers.changed({ kcPrintStop: {} }, 'local'); await settle(); assert.strictEqual(badge.text, '!', 'the mark is on the toolbar button');
      await settle(); assert.strictEqual(badge.text, '!', 'opening the panel does not clear it (D2085): it stays until a print works');
      await ring('kcPrintRetry_meesho', T(15, 18, 5)); assert.deepStrictEqual(reloaded, [41], 'the portal page is reloaded first'); assert.strictEqual(bridgeCalls.length, 2, 'and the print is tried again');
      st = store.kcPrintStop.meesho; assert.deepStrictEqual([st.tries, st.retrying], [1, false]); assert.ok(!alarms.kcPrintRetry_meesho, 'only one new try');
      assert.match(store.kcPrintLog[0].text, /Press Print now in the Dispatch panel, or print by hand from the Meesho page\.$/);
      assert.ok(said.some(x => /Press Print now in the Dispatch panel/.test(x.message)), 'said in a notice too');
      bridgeImpl = async () => answer(['A', 'B']); await main('meesho', T(16, 18, 0)); assert.ok(!store.kcPrintStop.meesho, 'a print that works ends the stop'); handlers.changed({ kcPrintStop: {} }, 'local'); await settle(); assert.strictEqual(badge.text, '', 'and the mark goes with it');
    } finally { global.setTimeout = real; reloadable.length = 0; }
  });
  await check('R1219 review: a failed one-order test is not tried again by itself; a retry never reloads a page in use; a retry that ends with no new stop ends the stop', async () => {
    const real = global.setTimeout; global.setTimeout = (f, ms, ...a) => real(f, ms > 1000 ? 0 : ms, ...a);
    try {
      await setup(); bridgeImpl = async () => ({ ok: false, reason: 'the page broke' });
      await P.printNow('meesho', 1); assert.ok(!(store.kcPrintStop || {}).meesho && !alarms.kcPrintRetry_meesho, 'a one-order test that fails sets no new try');
      await setup(); reloadable.push({ id: 41 }); reloaded.length = 0; bridgeImpl = async () => ({ ok: false, reason: 'the page broke' });
      await main('meesho', T(15, 18, 0)); assert.ok(store.kcPrintStop.meesho);
      idleActive = true; bridgeImpl = async () => answer(['A']); await P.printRetry('meesho'); assert.deepStrictEqual(reloaded, [], 'no page is reloaded while he uses the computer'); assert.ok(store.kcPrintStop.meesho && store.kcPrintRun_meesho.state === 'waiting', 'a retry still waiting for him to leave the computer keeps its stop and the mark');
      idleActive = false; store.kcPrintStop.meesho = { ...store.kcPrintStop.meesho, retrying: true }; delete store.kcPrintRun_meesho; P.printSources.meesho = async () => ({ files: [], orderIds: [] });
      await P.printRetry('meesho'); assert.ok(!(store.kcPrintStop || {}).meesho, 'a new try that stops with nothing to print clears the old stop');
      await setup(); reloadable.push({ id: 41 }); reloaded.length = 0; await P.printRetry('meesho'); assert.deepStrictEqual(reloaded, [], 'a retry with no stop kept does nothing');
      store.kcPrintStop = { meesho: { at: T(15, 18, 0), text: 'x', when: 1, tries: 1, retrying: true } }; store.kcPrintRun_meesho = { at: T(15, 18, 0) }; await P.printRetry('meesho'); assert.deepStrictEqual(reloaded, [], 'a retry while a print is going or waiting does nothing'); assert.ok(store.kcPrintStop.meesho, 'and keeps the stop');
      store.kcPrintStop = { meesho: { at: T(15, 18, 0), text: 'x', when: 1, tries: 1, retrying: false } }; handlers.changed({ kcPrintStop: {} }, 'local'); await settle(); assert.strictEqual(badge.color, '#B3261E', 'the mark is red');
    } finally { global.setTimeout = real; reloadable.length = 0; idleActive = false; }
  });
  await check('R981 review: the one-order test never drops or writes over kept Flipkart labels; ones over 2 days old are said', async () => {
    const src = async () => ({ files: [{ name: 't.pdf', base64: 'JVBERg==' }], orderIds: ['T'] });
    for (const ok of [true, false]) {
      await setup(['18:00'], ['flipkart']); P.printSources.flipkart = src; bridgeImpl = async () => (ok ? answer(['T']) : { ok: false, reason: 'broke' });
      store.kcPrintHeld_flipkart = { ts: T(15, 9, 0), at: 1, got: { files: [{ name: 'KEPT.pdf', base64: 'K' }] } }; setNow(T(15, 10, 0));
      await new Promise(r => { handlers.msg({ type: 'KC_PRINT_NOW', platform: 'flipkart', only: 1 }, { id: 'self', url: 'chrome-extension://self/panel.html' }, r); }); await settle();
      assert.strictEqual(store.kcPrintHeld_flipkart.got.files[0].name, 'KEPT.pdf', 'ok=' + ok);
    }
    await setup(['18:00'], ['flipkart']); P.printSources.flipkart = src; bridgeImpl = async () => answer(['T']);
    store.kcPrintHeld_flipkart = { ts: T(12, 9, 0), at: 1, got: { files: [{ name: 'OLD.pdf', base64: 'K' }] } };
    await main('flipkart', T(15, 18, 0)); assert.ok(!store.kcPrintHeld_flipkart); assert.ok(store.kcPrintLog.some(e => /over 2 days old/.test(e.text)));
  });
  await check('R981 review: after an open box the list is read in the same run; the one-order test is not', async () => {
    const asked = []; global.mlwIo = { markMade: 'M' }; global.kcDropPages = 'D'; global.mlwCheckFile = async (g, r) => ({ r, orderIds: ['A'], missing: [], note: '' });
    global.mlwRetry = async (came, walk, c, m, d, older) => { asked.push(older); return came; };
    await setup(); P.printSources.meesho = async () => ({ files: [{ name: 'l.pdf', base64: 'JVBERg==' }], orderIds: [], openBox: 3 }); await main('meesho', T(15, 18, 0));
    assert.deepStrictEqual(asked, [true]);
    for (const k of ['mlwIo', 'kcDropPages', 'mlwCheckFile', 'mlwRetry']) delete global[k];
  });
  await check('D2000/D2088: every title is "KD" then the business name from this profile\'s settings, never "Kartaan Dispatch"; the platform starts the message', async () => {
    await setup(); await main('meesho', T(15, 18, 0));
    assert.ok(said.length && said.every(x => x.title === 'KD'), JSON.stringify(said.map(x => x.title)));
    await setup(); store.kcBusiness = '  Shop A '; idleActive = true; await main('meesho', T(15, 18, 0));
    assert.strictEqual(live[GOALL].title, 'KD · Shop A'); await P.printAskHand(['X']); assert.ok(said.every(x => x.title === 'KD · Shop A' && !/Kartaan Dispatch/.test(x.title + x.message)));
    assert.match(said[said.length - 1].message, /^Meesho: You downloaded/);
  });
  await check('D1771: two platforms due together are one print-time pop-up; Print now prints both; one did-you-get pop-up lists both; Wait prints nothing and closes it', async () => {
    await setup(['18:00'], ['meesho', 'flipkart']); idleActive = true; await main('meesho', T(15, 18, 0)); await main('flipkart', T(15, 18, 0));
    assert.deepStrictEqual(Object.keys(live), [GOALL]); assert.strictEqual(live[GOALL].message, 'Print time: Meesho, Flipkart. Print now, or wait for a quiet computer?');
    assert.deepStrictEqual(live[GOALL].buttons.map(b => b.title), ['Print now', 'Wait']);
    await click(GOALL, 1); assert.strictEqual(Object.keys(live).length, 0); assert.strictEqual(bridgeCalls.length, 0); assert.ok(store.kcPrintRun_meesho && store.kcPrintRun_flipkart, 'the waiting prints still go by themselves');
    idleActive = false; await ring('kcPrintWait_meesho', T(15, 18, 1)); await ring('kcPrintWait_flipkart', T(15, 18, 1));
    assert.strictEqual(bridgeCalls.length, 2); assert.deepStrictEqual(Object.keys(live), [ASKALL]); assert.strictEqual(live[ASKALL].message, 'Printed. Did you get the labels? Meesho 2, Flipkart 2.');
    await setup(['18:00'], ['meesho', 'flipkart']); idleActive = true; await main('meesho', T(15, 18, 0)); await main('flipkart', T(15, 18, 0)); idleActive = false;
    await click(GOALL, 0); assert.strictEqual(bridgeCalls.length, 2); assert.deepStrictEqual(Object.keys(live), [ASKALL]);
    assert.strictEqual(Object.keys(live).length, 1, 'one pop-up for both'); assert.deepStrictEqual((await marked('meesho', ['A', 'B'])).concat(await marked('flipkart', ['A', 'B'])), [], 'nothing answered in the pop-up');
  });
  if (failed) { console.log(failed + ' check(s) failed'); process.exit(1); }
  console.log('print checks: all passed');
  process.exit(0);   // a print a check left hanging still has its 30-minute give-up timer (R1072): it must not hold the check open
})().catch(e => { console.error(e); process.exit(1); });
