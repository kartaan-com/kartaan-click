// Checks for R1059: a check-in round, an accept run and a print never work on a portal page at the same time.
// The whole worker (background.js and everything it loads) runs against a stand-in Chrome with a clock the test moves.
// Run: node tools/test-turn.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..'), MIN = 60000, START = new Date(2026, 11, 15, 10, 0).getTime();

async function world(over = {}) {
  let now = START, seq = 0;
  const timers = new Map(), local = { kcCheckin: { enabled: true }, kcCutoff: { meesho: { time: '20:00', remindMin: 0 }, flipkart: { time: '20:00', remindMin: 0 } }, ...over.local }, session = { ...over.session }, alarms = {}, listeners = [], events = [];
  const clone = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
  const ev = () => ({ addListener() {}, removeListener() {} });
  const area = o => ({
    get: async k => { const r = {}; for (const x of k == null ? Object.keys(o) : typeof k === 'object' && !Array.isArray(k) ? Object.keys(k) : [].concat(k)) if (x in o) r[x] = clone(o[x]); return r; },
    set: async v => { Object.assign(o, clone(v)); }, remove: async k => { for (const x of [].concat(k)) delete o[x]; },
  });
  let win = 100;
  const anyChrome = base => new Proxy(base, { get: (t, k) => k in t ? t[k] : (t[k] = /^on[A-Z]/.test(String(k)) ? ev() : async () => undefined) });
  const chrome = {
    runtime: anyChrome({ id: 'self', getURL: p => 'chrome-extension://self/' + p, getManifest: () => ({ version: '1.8.12' }), lastError: undefined, getPlatformInfo: f => f && f({}), connectNative: () => { throw new Error('none'); } }),
    storage: { local: area(local), session: area(session), onChanged: ev() },
    action: anyChrome({ setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} }),
    alarms: { clear: async n => { delete alarms[n]; }, get: (n, f) => { const a = alarms[n] && { scheduledTime: alarms[n] }; if (f) f(a); return Promise.resolve(a); },
      create: (n, i) => { alarms[n] = i.when !== undefined ? i.when : now + (i.delayInMinutes || i.periodInMinutes) * MIN; }, onAlarm: { addListener: f => listeners.push(f) } },
    idle: { queryState: async () => over.active && over.active() ? 'active' : 'idle' },
    windows: anyChrome({ create: async o => { const id = ++win; events.push(['open', o.url, now]); return { id, tabs: [{ id: id + 1000, windowId: id, url: o.url }] }; }, remove: async id => { events.push(['close', id, now]); const w = local.kcClickWins || {}; for (const k of Object.keys(w)) if (w[k] === id) delete w[k]; }, update: async () => ({}), get: async () => { throw new Error('gone'); } }),
    tabs: anyChrome({ query: async () => [], create: async o => { events.push(['tab', o.url, now]); return { id: 1, url: o.url }; } }),
  };
  const notices = {};
  for (const k of ['notifications', 'downloads', 'identity', 'action', 'scripting', 'permissions', 'contextMenus', 'sidePanel', 'webRequest', 'webNavigation', 'declarativeNetRequest', 'management']) chrome[k] = anyChrome(k === 'notifications' ? { getAll: async () => clone(notices), create: async (id, opts) => { notices[id || ''] = opts; events.push(['notice', id || '', now]); }, clear: async id => { delete notices[id]; } } : {});
  class D extends Date { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } }
  const add = (f, ms, every) => { const id = ++seq; timers.set(id, { f, at: now + (ms || 0), every }); return id; };
  let c; const on = { round: 0, print: 0, accept: 0 }, clash = [];
  const settle = async () => { for (let i = 0; i < 60; i++) await new Promise(r => setImmediate(r)); };
  // A fresh copy of the worker with the same saved records, as when Chrome wakes it for an alarm.
  const boot = async () => {
  timers.clear(); listeners.length = 0;
  c = vm.createContext({ chrome, console: { log() {}, warn() {}, error() {} }, Date: D, URL, navigator: { onLine: true }, fetch: async () => { throw new Error('no net'); }, crypto: globalThis.crypto, TextEncoder, TextDecoder, structuredClone, AbortController, AbortSignal,
    setTimeout: (f, ms) => add(f, ms), clearTimeout: i => timers.delete(i), setInterval: (f, ms) => add(f, ms, ms), clearInterval: i => timers.delete(i) });
  c.self = c; c.globalThis = c;
  c.importScripts = (...fs_) => { for (const f of fs_) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), c, { filename: f }); };
  c.importScripts('background.js'); standIns();
  };
  const run = s => vm.runInContext(s, c);
  // Moves the clock, firing timers and alarms in order. `each` is asked after every step.
  const go = async (ms, each) => {
    const end = now + ms;
    for (;;) {
      await settle(); if (each) each(now);
      const t = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0], a = Object.entries(alarms).sort((x, y) => x[1] - y[1])[0];
      const next = Math.min(t ? t[1].at : Infinity, a ? a[1] : Infinity);
      if (next > end) break;
      now = Math.max(now, next);
      if (a && a[1] === next) { delete alarms[a[0]]; if (over.sleeps && !timers.size) await boot(); for (const l of listeners) l({ name: a[0], scheduledTime: a[1] }); }
      else { if (t[1].every) t[1].at = now + t[1].every; else timers.delete(t[0]); t[1].f(); }
    }
    now = end; await settle();
  };
  // Portal visits and the print's own work are stand-ins: each says when it starts and ends.
  const enter = (k, what) => { on[k]++; if (on.print && (on.round || on.accept)) clash.push(what); events.push([k + '+', what, now]); };
  const leave = (k, what) => { on[k]--; events.push([k + '-', what, now]); };
  const standIns = () => { c.enter = enter; c.leave = leave;
  run(`visitOnce = async key => { enter('round', key); await new Promise(r => setTimeout(r, ${over.visitMs || 30000})); leave('round', key); return { site: key, done: [] }; };
       startAcceptPasses = ${over.accept ? 'startAcceptPasses' : 'async () => {}'};
       ${over.before ? '' : "acceptBeforePrint = async () => '';"}
       for (const p of ['meesho', 'flipkart']) printSources[p] = async () => { enter('print', p); await new Promise(r => setTimeout(r, 60000)); leave('print', p); return []; };`); };
  await boot(); await settle();
  return { run, go, local, alarms, events, clash, on, settle, now: () => now, at: (k, w) => (events.find(e => e[0] === k && (!w || e[1] === w)) || [])[2],
    status: () => [...run('turnWaiting')(clone(local))], log: () => (local.kcCheckinLog || []).map(e => e.idleNote || e.acceptNote || e.site).join(' | ') };
}
const printNow = (w, p) => { const r = w.run(`printNow('${p}')`); r.catch(() => {}); return r; };
const round = (w, force = true) => { w.run(`runCheckinRound(${force})`).catch(e => { throw e; }); };
const times = (p, t) => ({ kcPrintTimes: { [p]: { times: [].concat(t) } } });
const tests = [];
const test = (name, f) => tests.push([name, f]);

test('a print pressed during a check-in waits for that visit only, then the rest of the round comes after it', async () => {
  const w = await world(); round(w); await w.go(5000);
  assert.strictEqual(w.on.round, 1); printNow(w, 'meesho'); await w.go(3000);
  assert.deepStrictEqual(w.status(), ['Meesho print waits for the check-in to end its step']);
  await w.go(5 * MIN);
  assert.strictEqual(w.clash.length, 0);
  assert.strictEqual(w.events.filter(e => e[0] === 'round+' && e[2] < w.at('print+')).length, 1, 'one visit before the print, not the whole round');
  const after = w.events.filter(e => e[0] === 'round+' && e[2] >= w.at('print-'));
  assert.ok(after.length >= 2, 'the round is done again after the print');
  assert.ok(w.at('print+') - START < 60000, 'waited for the step only');
  assert.deepStrictEqual(w.status(), []); assert.strictEqual(w.local.kcPrintRun_meesho, undefined);
  assert.match(w.log(), /waited for the Meesho print/);
});
test('no round starts while a print runs; one he asked for runs after it without waiting for a quiet computer', async () => {
  let active = false; const w = await world({ active: () => active });
  printNow(w, 'meesho'); await w.go(5000); assert.strictEqual(w.on.print, 1);
  active = true; round(w); await w.go(1000);
  assert.strictEqual(w.on.round, 0); assert.deepStrictEqual(w.status(), ['Check-in round waits for the Meesho print']);
  assert.strictEqual(w.local.kcCheckinRunning, undefined, 'the lock is given back');
  await w.go(3 * MIN); assert.ok(w.at('round+') >= w.at('print-')); assert.strictEqual(w.clash.length, 0);
  assert.strictEqual((w.log().match(/waited for/g) || []).length, 1, 'one line for the whole wait, not one a minute');
});
test('a timed round goes back to its own rules after the print: it still waits for a quiet computer', async () => {
  let active = false; const w = await world({ active: () => active });
  printNow(w, 'meesho'); await w.go(5000); round(w, false); await w.go(1000); active = true;
  await w.go(5 * MIN); assert.strictEqual(w.at('round+'), undefined);
  active = false; await w.go(2 * MIN); assert.ok(w.at('round+'));
});
test('a timed round that came while a print ran has its next time set, and says what it waited for', async () => {
  const w = await world({ local: { kcCheckinNext: START - 1000 } }); printNow(w, 'meesho'); await w.go(1000); w.local.kcCheckinNext = START - 1000;
  round(w, false); await w.go(500); assert.ok(w.local.kcCheckinNext > w.now());
});
test('a round still waiting for a print when its next time comes is dropped with the true reason', async () => {
  const w = await world({ active: () => true, local: { kcPrintRun_meesho: { at: START, state: 'waiting', since: START } } });
  w.local.kcPrintRun_meesho = { at: START, state: 'waiting', since: START }; w.alarms.kcPrintWait_meesho = START + 600 * MIN;
  round(w, false); await w.go(500); w.run('roundWhenComputerFree(false)'); await w.go(500);
  assert.match(w.log(), /skipped — it waited for the Meesho print/);
});
test('a print waiting for the computer keeps rounds out', async () => {
  let active = true; const w = await world({ active: () => active, local: times('meesho', '10:20') });
  await w.go(21 * MIN); assert.strictEqual((w.local.kcPrintRun_meesho || {}).state, 'waiting');
  round(w); await w.go(2 * MIN); assert.strictEqual(w.at('round+'), undefined);
  active = false; await w.go(6 * MIN); assert.ok(w.at('print+') < w.at('round+')); assert.strictEqual(w.clash.length, 0);
});
test('a round due 9 minutes before a print time waits; 11 minutes before it runs', async () => {
  let w = await world({ local: times('meesho', '10:09') }); round(w); await w.go(1000);
  assert.deepStrictEqual(w.status(), ['Check-in round waits for the 10:09 Meesho print']);
  await w.go(15 * MIN); assert.ok(w.at('print+') < w.at('round+'));
  w = await world({ local: times('meesho', '10:11') }); round(w); await w.go(1000); assert.strictEqual(w.on.round, 1);
});
test('a print time that has just come keeps rounds out; one 6 minutes past does not', async () => {
  const w = await world(), say = async next => { w.local.kcPrintNext = next; return w.run('printTurn()'); };
  assert.strictEqual(await say({ meesho: START - 4 * MIN }), 'the 09:56 Meesho print');
  assert.strictEqual(await say({ meesho: START - 6 * MIN }), '');
  assert.strictEqual(await say({ amazon: START + MIN }), 'the 10:01 Amazon print');   // R943 D15: Amazon prints too
  assert.strictEqual(await say(undefined), '');
});
test('two print times 5 minutes apart run one after the other with no check-in between', async () => {
  const w = await world({ local: { kcPrintTimes: { meesho: { times: ['10:20'] }, flipkart: { times: ['10:25'] } } } });
  await w.go(20 * MIN + 30000); round(w); await w.go(15 * MIN);
  const last = w.events.filter(e => e[0] === 'print-').pop()[2];
  assert.strictEqual(w.events.filter(e => e[0] === 'print+').length, 2);
  assert.ok(!w.events.some(e => e[0] === 'round+' && e[2] > START + 10 * MIN && e[2] < last)); assert.ok(w.events.some(e => e[0] === 'round+' && e[2] >= last)); assert.strictEqual(w.clash.length, 0);
});
test('three print times a minute apart all print, however long the first is held; Status names the ones behind it', async () => {
  const w = await world({ local: { kcOrdersBot: acceptRun(), kcPrintTimes: { meesho: { times: ['10:01'] }, flipkart: { times: ['10:02'] }, amazon: { times: ['10:03'] } }, kcCutoff: Object.fromEntries(['meesho', 'flipkart', 'amazon'].map(p => [p, { time: '20:00', remindMin: 0 }])) } });
  w.run("printSources.amazon = async () => { enter('print', 'amazon'); leave('print', 'amazon'); return []; }"); await w.go(4 * MIN, t => { w.local.kcOrdersBot.ts = t; });
  assert.deepStrictEqual(w.status(), ['Meesho print waits for Flipkart accepting to finish', 'Flipkart print waits for the print before it', 'Amazon print waits for the print before it']);
  await w.go(20 * MIN); assert.deepStrictEqual(w.events.filter(e => e[0] === 'print+').map(e => e[1]), ['meesho', 'flipkart', 'amazon']); assert.deepStrictEqual(w.status(), []);
  const v = await world({ local: { kcPrintQueued: ['meesho'] } }); assert.deepStrictEqual(v.status(), [], 'a queue left by a worker that died is gone');
});
test('a Meesho batch already pressed is settled before the run is told to stop', async () => {
  const w = await world({ local: { kcMeeshoBot: acceptRun(), kcMeeshoPending: { n: 5 }, kcClickWins: { meesho: 8 } } }); w.run("endAcceptRun('meesho', 90000)"); await w.go(20000);
  assert.strictEqual(w.local.kcMeeshoBot.running, true); delete w.local.kcMeeshoPending; await w.go(2000); assert.strictEqual(w.local.kcMeeshoBot.running, false); assert.strictEqual(w.at('close'), undefined);
  await w.go(90000); assert.ok(w.at('close'));
  const v = await world({ local: { kcMeeshoBot: acceptRun(), kcMeeshoPending: { n: 5 }, kcClickWins: { meesho: 8 } } }); v.run("endAcceptRun('meesho', 90000)"); await v.go(92000);
  assert.strictEqual(v.local.kcMeeshoBot.running, false, 'one that never settles does not hold a print for ever'); assert.ok(v.at('close'));
});
test('a stuck round: its window is closed first, then the print goes, 10 minutes at most', async () => {
  const w = await world({ visitMs: 60 * MIN, local: { kcClickWins: { flipkart: 7, meesho: 8, amazon: 9 } } });
  round(w); await w.go(2000); printNow(w, 'meesho'); await w.go(12 * MIN);
  const closed = w.events.filter(e => e[0] === 'close').map(e => e[1]);
  for (const id of [7, 8, 9]) assert.ok(closed.includes(id), 'window ' + id);
  assert.strictEqual(w.local.kcCheckinRunning, undefined, 'its lock is given back'); assert.ok(w.at('print+') >= w.at('close')); assert.ok(w.at('print+') - START <= 10 * MIN + 5000 && w.at('print+') - START >= 8 * MIN);
  assert.match(JSON.stringify(w.local.kcPrintLog), /Waited 10 minutes for the check-in to end its step, so that was closed/);
});
const acceptRun = (o = {}) => ({ running: true, auto: true, started: true, startedAt: START, ts: START, done: 0, ...o });
test('an accept run counts until it is finished, not when it starts', async () => {
  const w = await world({ local: { kcOrdersBot: acceptRun() } }); printNow(w, 'meesho'); await w.go(3 * MIN);
  assert.strictEqual(w.at('print+'), undefined); assert.deepStrictEqual(w.status(), ['Meesho print waits for Flipkart accepting to finish']);
  w.local.kcOrdersBot.running = false; await w.go(5000); assert.ok(w.at('print+')); assert.deepStrictEqual(w.status(), [], 'it prints, it waits no more');
});
test('an accept run that does not finish is told to stop, gets time to end its order, and only then loses its window', async () => {
  const w = await world({ local: { kcMeeshoBot: acceptRun(), kcClickWins: { meesho: 8 } } }); let stopped = 0, back = false;
  printNow(w, 'flipkart');
  await w.go(12 * MIN, t => { const s = w.local.kcMeeshoBot; s.ts = t; if (!s.running && !stopped) stopped = t; if (stopped && !back && t > stopped + 20000 && !w.at('close')) { back = true; s.running = true; } });   // its heartbeat writes "running" back once
  assert.ok(back); assert.ok(w.at('close') - stopped >= 85000, 'time to end the press'); assert.ok(w.at('print+') >= w.at('close'));
  assert.strictEqual(w.local.kcMeeshoBot.running, false); assert.ok(w.at('print+') - START <= 10 * MIN + 10000);
});
test("the print's own accept run never goes on under it: stopped after 10 minutes, its window closed; one that never started is closed at once", async () => {
  const auto = { enabled: true, onlyTickedSkus: false, sites: { flipkart: true, meesho: true } };
  for (const [started, from, to] of [[true, 9.9, 10.2], [false, 1.5, 1.7]]) {
    const w = await world({ before: true, local: { kcAutoAccept: auto, kcClickWins: { meesho: 8 } } }); w.local.kcClickWins = { meesho: 8 };
    w.run(`startAcceptRun = async () => chrome.storage.local.set({ kcMeeshoBot: { running: true, auto: true, started: ${started}, startedAt: Date.now(), ts: Date.now() } });`);
    printNow(w, 'meesho'); await w.go(12 * MIN);
    assert.strictEqual(w.local.kcMeeshoBot.running, false); assert.ok(w.at('close', 8) <= w.at('print+'), 'closed first');
    assert.ok(w.at('print+') - START >= from * MIN && w.at('print+') - START <= to * MIN, String((w.at('print+') - START) / MIN));
    assert.match(JSON.stringify(w.local.kcPrintLog), started ? /still going after 10 minutes/ : /did not start accepting/);
  }
});
test('a run whose window closes by itself does not cost the whole step time', async () => {
  const w = await world({ local: { kcOrdersBot: acceptRun(), kcClickWins: { flipkart: 7 } } });
  const p = w.run("endAcceptRun('flipkart', 90000)"); await w.go(3000); delete w.local.kcClickWins.flipkart; await w.go(2000); let done = false; p.then(() => { done = true; }); await w.settle(); assert.ok(done);
});
test('a run he started himself is never stopped and never holds a print', async () => {
  const w = await world({ local: { kcOrdersBot: { ...acceptRun(), auto: undefined }, kcClickWins: { flipkart: 7 } } });
  assert.strictEqual(await w.run('roundBusy()'), ''); await w.run("endAcceptRun('flipkart', 0)");
  assert.strictEqual(w.local.kcOrdersBot.running, true); assert.strictEqual(w.at('close'), undefined);
});
test('a round lock left by a worker that died stops counting after 5 minutes', async () => {
  const w = await world({ local: { kcCheckinRunning: START - 4 * MIN } }); w.local.kcCheckinRunning = START - 4 * MIN;
  assert.ok(await w.run('roundBusy()')); w.local.kcCheckinRunning = START - 6 * MIN; assert.strictEqual(await w.run('roundBusy()'), '');
});
test('a print that comes while the round starts accepting: the next portal is not started and the round comes again', async () => {
  const w = await world({ accept: true, local: { kcAutoAccept: { enabled: true, onlyTickedSkus: false, sites: { flipkart: true, meesho: true } } } });
  w.run("startAcceptRun = async key => { enter('accept', key); printNow('meesho').catch(() => {}); await new Promise(r => setTimeout(r, 1000)); leave('accept', key); };");
  round(w); await w.go(8 * MIN);
  const before = w.events.filter(e => e[0] === 'accept+' && e[2] < w.at('print+')).map(e => e[1]);
  assert.deepStrictEqual(before, ['flipkart']); assert.strictEqual(w.clash.length, 0); assert.ok(w.events.some(e => e[0] === 'round+' && e[2] >= w.at('print-')));
});
test('a print that waits for a quiet computer keeps its place when Chrome puts the worker to sleep (the HP, 15 Dec 20:30)', async () => {
  let active = true; const w = await world({ sleeps: true, active: () => active, local: { ...times('meesho', '10:05') } });
  await w.go(20 * MIN);   // more than 5 minutes past the print time, so the minute-by-minute "looked at again" save is checked
  assert.strictEqual((w.local.kcPrintRun_meesho || {}).state, 'waiting', 'still waiting, not "the computer was off"');
  round(w, false); await w.go(1000); assert.strictEqual(w.on.round, 0, 'no round goes before it');
  active = false; await w.go(10 * MIN);
  assert.ok(w.at('print+'), 'it prints by itself once the computer is quiet'); assert.strictEqual(w.clash.length, 0);
  assert.ok(w.events.filter(e => e[0] === 'round+').every(e => e[2] >= w.at('print-')));
});
test('a waiting print is asked about, not printed, when the computer was really off', async () => {
  const w = await world({ local: { ...times('meesho', '20:00'), kcPrintRun_meesho: { at: START - 20 * MIN, state: 'waiting', since: START - 20 * MIN, seen: START - 6 * MIN, msg: 'x' } } });
  await w.go(3 * MIN); assert.strictEqual(w.local.kcPrintRun_meesho.state, 'offer'); assert.strictEqual(w.at('print+'), undefined);
});
test('a waiting print whose alarm Chrome lost a moment ago goes on waiting', async () => {
  const w = await world({ local: { ...times('meesho', '20:00'), kcPrintRun_meesho: { at: START - 3 * MIN, state: 'waiting', since: START - 3 * MIN, seen: START - MIN, msg: 'x' } } });
  await w.go(2 * MIN); assert.ok(w.at('print+'));
});
test('a waiting print looked at 2 minutes ago and then the browser was opened again: the wait goes on and its pop-up is back', async () => {
  const at = START - 2 * MIN;
  const w = await world({ local: { ...times('meesho', '20:00'), kcPrintRun_meesho: { at, state: 'waiting', since: at, seen: at, msg: 'x' } } });
  await w.go(30000);
  assert.strictEqual(w.local.kcPrintRun_meesho.state, 'waiting');
  assert.ok(w.at('notice', 'kcPrintGo_meesho_' + at), 'its Print now? pop-up is there again');
  assert.strictEqual(w.at('print+'), undefined);
});
test('a worker wake-up for a waiting print looked at 2 minutes ago does not bring its pop-up back', async () => {
  const at = START - 2 * MIN;
  const w = await world({ session: { kcPrintShown: true }, local: { ...times('meesho', '20:00'), kcPrintRun_meesho: { at, state: 'waiting', since: at, seen: at, msg: 'x' } } });
  await w.go(30000);
  assert.strictEqual(w.local.kcPrintRun_meesho.state, 'waiting');
  assert.ok(w.alarms.kcPrintWait_meesho, 'the wait alarm is made again');
  assert.strictEqual(w.at('notice', 'kcPrintGo_meesho_' + at), undefined, 'no pop-up is made');
});
test('a round with no print about runs whole, once', async () => {
  const w = await world(); round(w); await w.go(4 * MIN);
  assert.ok(w.events.filter(e => e[0] === 'round+').length >= 2); assert.strictEqual(new Set(w.events.filter(e => e[0] === 'round+').map(e => e[1])).size, w.events.filter(e => e[0] === 'round+').length);
  assert.strictEqual(w.local.kcCheckinWaitsPrint, undefined);
});
test('trouble reading the print records is written down and never stops a round or leaves it locked', async () => {
  const w = await world(); w.run("printTurn = async () => { throw new Error('x'); }"); round(w); await w.go(4 * MIN);
  assert.ok(w.at('round+')); assert.strictEqual(w.local.kcCheckinRunning, undefined);
});

// R1170-13 (D2002): the Flipkart page hidden at print time: its window and tab to the front, the walk again, 3 times over 10 minutes.
const fronts = w => w.run("chrome.windows.update = async (id, o) => { if (o && o.focused) frontSeen.push(['window', id]); return {}; }; chrome.tabs.update = async (id, o) => { if (o && o.active) frontSeen.push(['tab', id]); return {}; };");
const hiddenWorld = async hiddenTries => {
  const w = await world(); w.run('frontSeen = []'); fronts(w);
  w.run(`hiddenLeft = ${hiddenTries}; walks = 0; printSources.flipkart = async () => { walks++; enter('print', 'flipkart'); leave('print', 'flipkart');
    if (hiddenLeft-- > 0) throw new Error('the Flipkart To Pack page is not as Dispatch knows it (could not open the Pending RTD sub-tab [page: hidden; chips --]). Dispatch stopped.'); return []; };`);
  return w;
};
test('a hidden Flipkart page at print time comes to the front and is tried again: seen on the second try, it walks once more and goes on', async () => {
  const w = await hiddenWorld(1); printNow(w, 'flipkart'); await w.go(12 * MIN);
  assert.strictEqual(w.run('walks'), 2); const f = w.run('frontSeen');
  assert.strictEqual(f.filter(x => x[0] === 'window').length, 1); assert.strictEqual(f.filter(x => x[0] === 'tab').length, 1);
  const tries = w.events.filter(e => e[0] === 'print+').map(e => e[2] - START); assert.ok(tries[1] - tries[0] >= MIN && tries[1] - tries[0] < MIN + 5000, String(tries));
  const lines = (w.local.kcPrintLog || []).filter(e => e.p === 'flipkart'); assert.strictEqual(lines.length, 1); assert.match(lines[0].text, /Nothing to print/); assert.doesNotMatch(JSON.stringify(lines), /hidden/);
});
test('a Flipkart page hidden all three times: today\'s failure after 10 minutes, one line, no new words', async () => {
  const w = await hiddenWorld(9); printNow(w, 'flipkart'); await w.go(15 * MIN);
  assert.strictEqual(w.run('walks'), 4); const tries = w.events.filter(e => e[0] === 'print+').map(e => (e[2] - START) / MIN);
  assert.ok(tries[3] - tries[0] >= 10 && tries[3] - tries[0] < 10.2, String(tries));
  const lines = (w.local.kcPrintLog || []).filter(e => e.p === 'flipkart'); assert.strictEqual(lines.length, 1);
  assert.match(lines[0].text, /^Something went wrong and nothing was printed: the Flipkart To Pack page is not as Dispatch knows it \(could not open the Pending RTD sub-tab \[page: hidden/);
  assert.strictEqual(w.run('frontSeen').filter(x => x[0] === 'window').length, 3);
});
test('a hidden Flipkart page while he uses the computer: a timed print gives up at the first try, nothing to the front; his own Print now still tries 3 times; the accept page the same', async () => {
  const hid = w => w.run("hiddenLeft = 9; walks = 0; printSources.flipkart = async () => { walks++; if (hiddenLeft-- > 0) throw new Error('x [page: hidden; chips --]'); return []; };");
  let used = true; const w = await world({ active: () => used }); w.run('frontSeen = []'); fronts(w); hid(w);
  w.run('frontErr = null; printFront(\'flipkart\', null, printSources.flipkart).catch(e => { frontErr = String(e); })'); await w.go(MIN + 30000);
  assert.strictEqual(w.run('walks'), 1); assert.strictEqual(w.run('frontSeen').length, 0); assert.match(w.run('frontErr'), /page: hidden/, 'given up at the first try, not after 10 minutes');
  used = false; hid(w); w.run('frontErr = null; printFront(\'flipkart\', null, printSources.flipkart).catch(e => { frontErr = String(e); })'); await w.go(11 * MIN); assert.strictEqual(w.run('walks'), 4);
  used = true; hid(w); w.run('frontSeen = []; printFront(\'flipkart\', { id: 5, windowId: 6 }, printSources.flipkart, true).catch(e => { frontErr = String(e); })'); await w.go(11 * MIN);
  assert.strictEqual(w.run('walks'), 4, 'by hand: tried while he is there'); assert.strictEqual(w.run('frontSeen').filter(x => x[0] === 'window').length, 3);
  const auto = { enabled: true, onlyTickedSkus: false, sites: { flipkart: true, meesho: true } };
  for (const [byHand, starts] of [[false, 1], [true, 4]]) {
    const w2 = await world({ active: () => true, before: true, local: { kcAutoAccept: auto, kcClickWins: { flipkart: 7 } } }); w2.run('frontSeen = []'); fronts(w2);
    w2.run('starts = 0; acceptSaid = null; startAcceptRun = async () => { starts++; await chrome.storage.local.set({ kcClickWins: { flipkart: 7 }, kcOrdersBot: { running: true, auto: true, started: false, startedAt: Date.now(), ts: Date.now() } }); };');
    w2.run("acceptBeforePrint('flipkart', " + byHand + ").then(r => { acceptSaid = r; })"); await w2.go(3 * MIN);
    if (!byHand) assert.strictEqual(w2.run('acceptSaid'), 'the orders page did not start accepting', 'timed: given up at the first try');
    await w2.go(20 * MIN); assert.strictEqual(w2.run('starts'), starts, 'byHand ' + byHand); assert.strictEqual(w2.run('frontSeen').length > 0, byHand);
  }
});
test('a Meesho page, or a Flipkart fault that is not a hidden page, is not tried again', async () => {
  const w = await world(); w.run("walks = 0; printSources.meesho = async () => { walks++; throw new Error('x [page: hidden; chips --]'); }; printSources.flipkart = async () => { walks++; throw new Error('the Flipkart To Pack page is not as Dispatch knows it (could not open the Pending RTD sub-tab [page: visible; chips --]).'); };");
  printNow(w, 'meesho'); await w.go(12 * MIN); printNow(w, 'flipkart'); await w.go(12 * MIN);
  // R1219: the page is not walked again within a try; the stop itself is tried once more by itself 5 minutes later, and the second stop is final.
  assert.strictEqual(w.run('walks'), 4); assert.strictEqual((w.local.kcPrintLog || []).length, 4);
  const stops = w.local.kcPrintStop; assert.deepStrictEqual(['meesho', 'flipkart'].map(p => [stops[p].tries, stops[p].retrying]), [[1, false], [1, false]]);
  assert.match(stops.meesho.text, /Press Print now in the Dispatch panel, or print by hand from the Meesho page\.$/);
});
test('R1170-14: the Flipkart accept page that does not start is brought to the front and started again, up to 3 times; Meesho as before', async () => {
  const auto = { enabled: true, onlyTickedSkus: false, sites: { flipkart: true, meesho: true } };
  for (const [startOn, starts, fronted, said] of [[2, 2, 1, false], [99, 4, 3, true]]) {
    const w = await world({ before: true, local: { kcAutoAccept: auto, kcClickWins: { flipkart: 7 } } }); w.run('frontSeen = []'); fronts(w);
    w.run(`starts = 0; startAcceptRun = async () => { starts++; await chrome.storage.local.set({ kcClickWins: { flipkart: 7 }, kcOrdersBot: { running: true, auto: true, started: starts >= ${startOn}, startedAt: Date.now(), ts: Date.now() } }); if (starts >= ${startOn}) setTimeout(() => chrome.storage.local.set({ kcOrdersBot: { running: false } }), 30000); };`);
    printNow(w, 'flipkart'); await w.go(20 * MIN);
    assert.strictEqual(w.run('starts'), starts); assert.strictEqual(w.run('frontSeen').filter(x => x[0] === 'window' && x[1] === 7).length, fronted);
    assert.strictEqual(/did not start accepting/.test(JSON.stringify(w.local.kcPrintLog)), said); assert.ok(w.at('print+'), 'the print still goes');
  }
});
// R1059 (D3) with a stand-in Bridge 0.1.7 queue on the connection: a check-in round and a print never on the seller pages together.
const queued = w => {
  w.run(`qHolder = null; qLine = []; qSaid = [];
    qPort = { postMessage(m) { qSaid.push(m); const cls = k => k === 'print' || k === 'accept' ? 1 : 2; let a;
      if (m.turn === 'done') { if (qHolder && qHolder.run === m.run) qHolder = null; qLine = qLine.filter(x => x.run !== m.run); a = { changed: true }; }
      else if (qHolder && qHolder.run === m.run) a = qLine.some(x => cls(x.kind) < cls(qHolder.kind)) ? { answer: 'give_way', askAgainSec: 20 } : { answer: 'go', askAgainSec: 20 };
      else { if (!qLine.some(x => x.run === m.run)) qLine.push({ run: m.run, kind: m.kind }); qLine.sort((x, y) => cls(x.kind) - cls(y.kind));
        if (!qHolder && qLine[0].run === m.run) { qHolder = qLine.shift(); a = { answer: 'go', askAgainSec: 20 }; } else a = { answer: 'wait', askAgainSec: 5 }; }
      Promise.resolve().then(() => turnHeard({ id: m.id, turn: m.turn, ...a })); } };
    turnUse(qPort, '0.1.7');`);
};
test('with the Bridge queue: a round asks first; a print asked during it waits, the round gives way at its next portal, the print goes, the round comes back', async () => {
  const w = await world({ visitMs: 5 * MIN }); queued(w);
  round(w); await w.go(MIN); assert.ok(w.at('round+')); printNow(w, 'meesho'); await w.go(40 * MIN);
  assert.deepStrictEqual(w.clash, []); const said = w.run('qSaid');
  assert.ok(said.some(m => m.kind === 'checkin') && said.some(m => m.kind === 'print'), 'both asked the queue');
  assert.ok(said.some(m => m.turn === 'done' && /^checkin-/.test(m.run)) && said.some(m => m.turn === 'done' && /^print-/.test(m.run)), 'both handed the turn back');
  const rounds = w.events.filter(e => e[0] === 'round+').map(e => e[2]); assert.ok(w.at('print+') > rounds[0] && rounds.some(t => t > w.at('print+')), 'the round came back after the print');
  assert.strictEqual(w.run('qHolder'), null);
});
test('with the Bridge queue: a print the Bridge refuses for this profile prints nothing and its why is in the run log', async () => {
  const w = await world(); queued(w);
  w.run("qPort.postMessage = m => { qSaid.push(m); Promise.resolve().then(() => turnHeard({ id: m.id, turn: m.turn, answer: 'refused', why: 'Another profile accepts and prints for Shop A on this computer: p-2.' })); };");
  printNow(w, 'meesho'); await w.go(5 * MIN);
  assert.strictEqual(w.at('print+'), undefined); assert.strictEqual(w.local.kcPrintLog[0].text, 'Another profile accepts and prints for Shop A on this computer: p-2.');
  assert.ok(!w.local.kcPrintRun_meesho);
});
test('with the Bridge queue: a print waiting for its turn already has its run record, so a reload in the wait still offers it', async () => {
  const w = await world(); queued(w);
  w.run("qPort.postMessage = m => { qSaid.push(m); Promise.resolve().then(() => turnHeard({ id: m.id, turn: m.turn, answer: 'wait', askAgainSec: 5 })); };");
  printNow(w, 'meesho'); await w.go(MIN);
  assert.strictEqual(w.at('print+'), undefined); assert.strictEqual(w.local.kcPrintRun_meesho && w.local.kcPrintRun_meesho.state, 'printing');
});
test('with the Bridge queue: a round asks as an accept when accepting is on, as a check-in when it is off', async () => {
  for (const [on, kind] of [[true, 'accept'], [false, 'checkin']]) {
    const w = await world({ local: { kcAutoAccept: { enabled: on } } }); queued(w);
    round(w); await w.go(MIN); assert.strictEqual(w.run('qSaid').find(m => m.turn === 'ask').kind, kind);
  }
});
test('with the Bridge queue: "do one round now" pressed while a round waits for its turn runs right after it, not dropped', async () => {
  const w = await world({ visitMs: 2 * MIN }); queued(w);
  w.run("qHolder = { run: 'other', kind: 'print' };");
  round(w, false); await w.go(MIN); round(w, true); await w.go(MIN); assert.strictEqual(w.at('round+'), undefined, 'both wait behind the holder');
  assert.strictEqual(new Set(w.run('qSaid').filter(m => m.turn === 'ask').map(m => m.run)).size, 1, 'one round asks at a time; the pressed one is kept for after');
  w.run('qHolder = null'); await w.go(30 * MIN);
  assert.strictEqual(new Set(w.run('qSaid').filter(m => m.turn === 'ask').map(m => m.run)).size, 2, 'the pressed round asked after the first');
});
test('with the Bridge queue: he sits down while a timed round waits for its turn: no round at "go", it waits for 3 idle minutes again; one he pressed still runs', async () => {
  for (const [force, runs] of [[false, false], [true, true]]) {
    let used = false; const w = await world({ active: () => used }); queued(w);
    w.run("qHolder = { run: 'other', kind: 'print' };"); round(w, force); await w.go(MIN);
    used = true; w.run('qHolder = null'); await w.go(2 * MIN);
    assert.strictEqual(!!w.at('round+'), runs, 'force ' + force);
  }
});

test('with the Bridge queue: a round holding the turn for its accept runs lets go at once for a Print now of this profile', async () => {
  const w = await world(); queued(w); w.run('roundBusy = async () => true;');
  round(w); await w.go(2 * MIN); const r = w.run('qHolder && qHolder.run'); assert.ok(r, 'the round holds the turn');
  printNow(w, 'meesho'); await w.go(30000);
  assert.ok(w.run('qSaid').some(m => m.turn === 'done' && m.run === r), 'handed back within seconds, not after 10 minutes');
});
test('with the Bridge queue: a round told to give way opens no accept runs', async () => {
  const w = await world({ visitMs: 5 * MIN }); queued(w); w.run('acceptPasses = []; startAcceptPasses = async () => { acceptPasses.push(Date.now()); };');
  round(w); await w.go(MIN); printNow(w, 'meesho'); await w.go(40 * MIN);
  assert.ok(w.at('print+')); assert.strictEqual(w.run('acceptPasses').filter(t => t < w.at('print+')).length, 0, 'the cut round opened none before the print'); assert.ok(w.run('acceptPasses').length >= 1, 'the round that came back did');
});

test('with the Bridge queue: a print whose turn was lost and given away waits for it again before the accept step and before the walk', async () => {
  const auto = { enabled: true, onlyTickedSkus: false, sites: { flipkart: true, meesho: true } };
  const w = await world({ before: true, local: { kcAutoAccept: auto, kcClickWins: { meesho: 7 } } }); queued(w);
  w.run("T0 = Date.now(); qPort.postMessage = m => { qSaid.push(m); const t = Date.now() - T0; const a = m.turn === 'done' ? { changed: true } : (t > 30000 && t < 3 * 60000) || (t > 3.5 * 60000 && t < 7 * 60000) ? { answer: 'wait', askAgainSec: 5 } : { answer: 'go', askAgainSec: 20 }; Promise.resolve().then(() => turnHeard({ id: m.id, turn: m.turn, ...a })); };");
  w.run("roundBusy = async () => Date.now() - T0 < 60000 ? 'a check-in round' : ''; acceptAt = null; startAcceptRun = async () => { acceptAt = Date.now() - T0; await chrome.storage.local.set({ kcMeeshoBot: { running: true, auto: true, started: true, startedAt: Date.now(), ts: Date.now() } }); setTimeout(() => chrome.storage.local.set({ kcMeeshoBot: { running: false } }), 3 * 60000); };");
  printNow(w, 'meesho'); await w.go(12 * MIN);
  assert.ok(w.run('acceptAt') >= 3 * MIN, 'accept only after the turn came back: ' + w.run('acceptAt'));
  assert.ok(w.at('print+') - START >= 7 * MIN, 'walk only after the turn came back again: ' + (w.at('print+') - START) / MIN);
});

(async () => {
  let bad = 0;
  for (const [name, f] of tests) { if (process.argv[2] && !name.includes(process.argv[2])) continue; try { await f(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e).split('\n').slice(0, 6).join('\n     ')); } }
  console.log(bad ? bad + ' failed' : 'turn checks: all passed'); process.exit(bad ? 1 : 0);
})();
