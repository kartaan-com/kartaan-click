const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { aiCall, AI_TOOLS } = require('../ai-drive.js');

const AI_OFF = 'Dispatch\'s "Let my AI run Dispatch" switch is off. Ask the seller to turn it on in the Dispatch panel, Tools tab.';
const iso = v => new Date(v).toISOString();
const source = fs.readFileSync(path.join(__dirname, '..', 'ai-drive.js'), 'utf8');
const settle = async (n = 10) => {
  for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r));
};

function pick(store, keys) {
  if (typeof keys === 'string') return keys in store ? { [keys]: store[keys] } : {};
  if (Array.isArray(keys)) {
    const out = {};
    for (const k of keys) if (k in store) out[k] = store[k];
    return out;
  }
  if (keys && typeof keys === 'object') {
    const out = {};
    for (const k of Object.keys(keys)) out[k] = k in store ? store[k] : keys[k];
    return out;
  }
  return { ...store };
}

function boot(options = {}) {
  const session = options.session || {};
  const localData = options.localData || {};
  const logs = [];
  const alarmCreates = [];
  const alarmClears = [];
  const ports = [];
  let currentPort = null;
  let messageListener = null;
  let alarmListener = null, changedListener = null;
  let timerId = 1;
  const timers = [];

  const chrome = {
    storage: {
      session: {
        get: async keys => pick(session, keys),
        set: async obj => { Object.assign(session, obj); },
        remove: async k => { delete session[k]; }
      },
      local: {
        get: async keys => pick(localData, keys),
        set: async obj => { Object.assign(localData, obj); },
        remove: async k => { delete localData[k]; }
      },
      onChanged: { addListener: fn => { changedListener = fn; } }
    },
    permissions: { contains: async q => (assert.deepStrictEqual(q, { permissions: ['nativeMessaging'] }), options.permission !== false) },
    alarms: {
      get: (name, cb) => { cb(undefined); },
      create: (name, info) => { alarmCreates.push({ name, info }); },
      clear: name => { alarmClears.push(name); },
      onAlarm: { addListener: fn => { alarmListener = fn; } }
    },
    runtime: {
      connectNative: host => {
        const p = {
          posted: [],
          onMessage: { addListener(fn) { this.fn = fn; } },
          onDisconnect: { addListener(fn) { this.fn = fn; } },
          disconnected: false,
          postMessage(m) { this.posted.push(m); },
          fireMessage(m) { this.onMessage.fn(m); },
          fireDisconnect() { this.onDisconnect.fn(); },
          disconnect() { this.disconnected = true; }
        };
        p.host = host;
        ports.push(p);
        currentPort = p;
        return p;
      },
      lastError: undefined,
      getURL: p => 'chrome-extension://test/' + p,
      getManifest: () => ({ version: '1.2.3' }),
      onMessage: { addListener: fn => { messageListener = fn; } }
    }
  };
  if (options.noConnectNative) chrome.runtime.connectNative = undefined;

  const setTimeoutFake = (fn, ms) => {
    const id = timerId++;
    timers.push({ id, fn, ms, cleared: false });
    return id;
  };
  const clearTimeoutFake = id => {
    const t = timers.find(t => t.id === id);
    if (t) t.cleared = true;
  };
  const fire = ms => {
    for (const t of timers.slice()) {
      if (!t.cleared && t.ms === ms) {
        t.cleared = true;
        t.fn();
      }
    }
  };
  const fakeConsole = { log: (...args) => { logs.push(args); } };

  // The service worker's other files share one scope with this one; a check stands in for what the test needs of them.
  const globals = { recordView: require('../order-list.js').recordView, turnWaiting: require('../order-list.js').turnWaiting, asksOpen: require('../order-list.js').asksOpen, ...options.globals };
  new Function('chrome', 'setTimeout', 'clearTimeout', 'console', ...Object.keys(globals), source)(chrome, setTimeoutFake, clearTimeoutFake, fakeConsole, ...Object.values(globals));

  return {
    chrome, session, localData, ports, fire, logs, alarmCreates, alarmClears,
    get port() { return currentPort; },
    message: (msg, sender, sendResponse) => messageListener(msg, sender, sendResponse),
    alarm: a => alarmListener(a),
    changed: (c, area = 'local') => changedListener(c, area)
  };
}

(async () => {
  try {
    for (const tool of ['click_status', 'click_last_runs', 'click_checkin_log']) {
      let savedCalls = 0, sets = 0, offs = [];
      const deps = {
        now: () => 1000,
        waiting: async () => [],
        version: '1.0.0',
        getState: async () => ({ on: false }),
        setState: async () => { sets++; },
        off: async p => offs.push(p),
        saved: async () => { savedCalls++; return {}; }
      };
      assert.deepStrictEqual(await aiCall(deps, tool, {}), { ok: false, error: AI_OFF });
      assert.strictEqual(savedCalls, 0);
      assert.strictEqual(sets, 0);
      assert.deepStrictEqual(offs, []);
    }

    {
      let savedCalls = 0;
      const deps = {
        now: () => 1000,
        waiting: async () => [],
        version: '1.0.0',
        getState: async () => null,
        setState: async () => {},
        off: async () => {},
        saved: async () => { savedCalls++; return {}; }
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_status', {}), { ok: false, error: AI_OFF });
      assert.strictEqual(savedCalls, 0);
    }

    {   // D2003: no time limit. A switch left on with no call for 3 days (an old lastCall from 1.8.15 included) still answers, and nothing is written
      let sets = 0;
      const deps = { waiting: async () => [], version: '1.0.0', getState: async () => ({ on: true, lastCall: Date.now() - 3 * 86400000, tick: Date.now() - 3 * 86400000 }), setState: async () => { sets++; }, saved: async () => ({}) };
      const r = await aiCall(deps, 'click_status', {});
      assert.strictEqual(r.ok, true); assert.ok(!('minutes_left' in r.result)); assert.strictEqual(sets, 0);
    }

    const printLog = [];
    for (let i = 1; i <= 25; i++) printLog.push({ ts: i * 1000, p: 'p' + i, text: 't' + i, page: 'page' + i, at: 'stored-at', closed: true });
    const checkinEntries = [];
    for (let i = 1; i <= 35; i++) {
      const e = { ts: i * 2000, site: 's' + i, done: i % 2 ? ['a'] : [], page: 'page' + i, at: 'stored-at', closed: true, reused: true, resumed: true };
      if (i % 3 === 0) e.stoppedAt = 'stop' + i;
      if (i % 4 === 0) e.signedOut = true;
      if (i % 5 === 0) e.timedOut = true;
      if (i % 6 === 0) e.failed = 'fail' + i;
      if (i % 7 === 0) e.skipped = true;
      if (i % 8 === 0) e.onItAlready = true;
      if (i % 9 === 0) e.acceptNote = 'note' + i;
      if (i % 10 === 0) e.acceptStart = i;
      if (i % 9 === 0) e.idleNote = 'idle' + i;
      if (i % 10 === 0) e.roundError = 'err' + i;
      checkinEntries.push(e);
    }
    const savedFull = {
      kcCutoff: { meesho: { time: '10:00', remindMin: 5 }, flipkart: { time: '11:00', remindMin: 10 } },
      kcPrintTimes: { meesho: { times: ['10:00', '10:30'] }, amazon: { times: ['12:00'] } },
      kcPrintNext: { meesho: 1000, flipkart: 2000, amazon: 3000 },
      kcPrintLog: printLog,
      kcCheckin: { enabled: true }, kcReloadWaiting: { at: 7000, why: 'computer in use' },
      kcCheckinNext: 5000,
      kcCheckinLog: checkinEntries,
      kcRecord: { held: [{ at: 1, rows: [{ platform: 'meesho', orderId: '11' }] }], why: 'the computer is offline' },
      kcOrders: { meesho: { 11: { printed: 5 }, 12: { printed: 5 } } }
    };
    const expectedRuns = printLog.slice(0, 20).map(e => ({ at: iso(e.ts), platform: e.p, what: e.text }));
    const expectedRounds = checkinEntries.slice(0, 30).map(e => {
      const r = { at: iso(e.ts), site: e.site, clicked: e.done || [] };
      if (e.stoppedAt) r.stopped_at = e.stoppedAt;
      if (e.signedOut) r.signed_out = e.signedOut;
      if (e.timedOut) r.timed_out = e.timedOut;
      if (e.failed) r.failed = e.failed;
      if (e.skipped) r.skipped = e.skipped;
      if (e.onItAlready) r.seller_was_on_it = e.onItAlready;
      if (e.idleNote) r.note = e.idleNote;
      if (e.roundError) r.error = e.roundError;
      if (e.acceptNote) r.accept_note = e.acceptNote;
      if (e.acceptStart) r.accept_limit = e.acceptStart;
      return r;
    });

    {
      const sets = [];
      const deps = {
        now: () => 601000,
        waiting: async () => [],
        version: '9.9.9',
        getState: async () => ({ on: true, lastCall: 1000 }),
        setState: async s => sets.push(s),
        off: async () => { throw new Error('off called'); },
        saved: async () => savedFull
      };
      const expected = {
        version: '9.9.9',
        open_questions: [],
        print_stops: [],
        waiting_for_the_seller_to_leave_the_computer: [],
        waiting_for_its_turn: [],
        platforms: {
          meesho: { cutoff: { time: '10:00', remindMin: 5 }, print_times: ['10:00', '10:30'], next_print: iso(1000) },
          flipkart: { cutoff: { time: '11:00', remindMin: 10 }, print_times: [], next_print: iso(2000) },
          amazon: { cutoff: null, print_times: ['12:00'], next_print: iso(3000) }
        },
        order_record: { orders_waiting_to_be_written: 2, why: 'the computer is offline' },
        checkins: { on: true, next_round: iso(5000) }, update_waiting: { why: 'computer in use', since: iso(7000) }
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_status', { ignored: true }), { ok: true, result: expected });
      assert.deepStrictEqual(sets, []);
    }

    {
      const sets = [];
      const deps = {
        now: () => 601000,
        waiting: async () => [],
        version: '9.9.9',
        getState: async () => ({ on: true, lastCall: 1000 }),
        setState: async s => sets.push(s),
        off: async () => { throw new Error('off called'); },
        saved: async () => savedFull
      };
      const r = await aiCall(deps, 'click_last_runs', {});
      assert.deepStrictEqual(r, { ok: true, result: { runs: expectedRuns } });
      assert.strictEqual(r.result.runs.length, 20);
      assert.ok(!('page' in r.result.runs[0]));
      assert.ok(!('closed' in r.result.runs[0]));
      assert.notStrictEqual(r.result.runs[0].at, 'stored-at');
      assert.deepStrictEqual(sets, []);
    }

    {
      const sets = [];
      const deps = {
        now: () => 601000,
        waiting: async () => [],
        version: '9.9.9',
        getState: async () => ({ on: true, lastCall: 1000 }),
        setState: async s => sets.push(s),
        off: async () => { throw new Error('off called'); },
        saved: async () => savedFull
      };
      const r = await aiCall(deps, 'click_checkin_log', {});
      assert.deepStrictEqual(r, { ok: true, result: { rounds: expectedRounds } });
      assert.strictEqual(r.result.rounds.length, 30);
      assert.ok(!('page' in r.result.rounds[0]));
      assert.ok(!('closed' in r.result.rounds[0]));
      assert.ok(!('reused' in r.result.rounds[0]));
      assert.ok(!('resumed' in r.result.rounds[0]));
      assert.strictEqual(r.result.rounds[0].at, iso(checkinEntries[0].ts));
      assert.deepStrictEqual(sets, []);
    }

    {
      const deps = {
        now: () => 1000,
        waiting: async () => [],
        version: '1.2.3',
        getState: async () => ({ on: true, lastCall: 1000 }),
        setState: async () => {},
        off: async () => {},
        saved: async () => ({})
      };
      const expected = {
        version: '1.2.3',
        waiting_for_the_seller_to_leave_the_computer: [],
        waiting_for_its_turn: [], open_questions: [], print_stops: [],
        platforms: {
          meesho: { cutoff: null, print_times: [], next_print: null },
          flipkart: { cutoff: null, print_times: [], next_print: null },
          amazon: { cutoff: null, print_times: [], next_print: null }
        },
        order_record: { orders_waiting_to_be_written: 0, why: null }, checkins: { on: false, next_round: null }, update_waiting: null
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_status', {}), { ok: true, result: expected });
      assert.deepStrictEqual((await aiCall({ ...deps, saved: async () => ({ kcPrintStop: { meesho: { at: 5000, text: 'Labels were not made.', retrying: false } } }) }, 'dispatch_status', {})).result.print_stops, [{ platform: 'meesho', at: new Date(5000).toISOString(), text: 'Labels were not made.', retrying: false }], 'R1219: a stop is in the status');
      assert.deepStrictEqual(await aiCall(deps, 'click_last_runs', {}), { ok: true, result: { runs: [] } });
      assert.deepStrictEqual(await aiCall(deps, 'click_checkin_log', {}), { ok: true, result: { rounds: [] } });
    }

    {
      let sets = 0, savedCalls = 0;
      const deps = {
        now: () => 1000,
        waiting: async () => [],
        version: '1',
        getState: async () => ({ on: true, lastCall: 0 }),
        setState: async () => { sets++; },
        off: async () => {},
        saved: async () => { savedCalls++; return {}; }
      };
      assert.deepStrictEqual(await aiCall(deps, 'bogus', {}), { ok: false, error: 'Dispatch has no tool called that.' });
      assert.strictEqual(sets, 0);
      assert.strictEqual(savedCalls, 0);
    }

    {
      const sets = [];
      const deps = {
        now: () => 1234,
        waiting: async () => [],
        version: '1',
        getState: async () => ({ on: true, lastCall: 0, extra: 'x' }),
        setState: async s => sets.push(s),
        off: async () => {},
        saved: async () => ({})
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_last_runs', {}), { ok: true, result: { runs: [] } });
      assert.deepStrictEqual(sets, []);   // a call writes nothing: no time limit to keep (D2003)
    }

    {
      const deps = {
        now: () => 1,
        waiting: async () => [],
        version: '1',
        getState: async () => { throw new Error('boom'); },
        setState: async () => {},
        off: async () => {},
        saved: async () => ({})
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_status', {}), { ok: false, error: 'boom' });
    }

    const PANEL = { url: 'chrome-extension://test/panel.html' }, press = async (env, on) => { let got; env.message({ type: 'KC_AI_SET', on }, PANEL, r => { got = r; }); await settle(30); assert.ok(got, 'the panel is answered'); return got; };   // no answer = a red check, never a silent stop
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

    {   // his press on the panel turns the switch on and off, and the panel is answered (proving survivor ai-drive.js:181)
      const env = boot(); await settle();
      assert.deepStrictEqual(await press(env, true), { ok: true }); await settle(); assert.strictEqual(env.localData.kcAiDrive.on, true);
      assert.deepStrictEqual(await press(env, false), { ok: true }); await settle(); assert.strictEqual(env.localData.kcAiDrive.on, false);
    }

    {   // a message on an old connection, after a new one was made, is never acted on (proving survivor ai-drive.js:153)
      const env = boot(); await settle();
      const old = env.ports[0]; env.chrome.runtime.lastError = { message: 'Native host has exited.' }; old.fireDisconnect(); await settle();
      env.chrome.runtime.lastError = undefined; env.alarm({ name: 'kcAiTick' }); await settle(); assert.strictEqual(env.ports.length, 2);
      const before = old.posted.length; old.fireMessage({ id: 7, tool: 'click_status', args: {} }); old.fireMessage({ bridge: 'kartaan', version: '9.9.9' }); await settle();
      assert.strictEqual(old.posted.length, before); assert.notStrictEqual(env.localData.kcAiDrive && env.localData.kcAiDrive.version, '9.9.9');
    }

    {   // only the panel page can press the switch
      const env = boot(); await settle();
      let reply = null;
      assert.strictEqual(env.message({ type: 'KC_AI_SET', on: true }, { url: 'https://evil.example' }, r => { reply = r; }), undefined);
      await settle();
      assert.notStrictEqual(env.localData.kcAiDrive.on, true); assert.strictEqual(reply, null);
    }

    {   // R1061: connected whenever the permission is given, switch off included; the hello says which profile (R1169), the same id after a reload
      const env = boot(); await settle();
      assert.strictEqual(env.ports.length, 1); assert.strictEqual(env.ports[0].host, 'com.kartaan.bridge');
      const hello = env.ports[0].posted[0];
      assert.deepStrictEqual(Object.keys(hello), ['tool', 'profile', 'tools']); assert.strictEqual(hello.tool, '__hello'); assert.deepStrictEqual(hello.tools, AI_TOOLS, 'Dispatch brings its tools (Bridge 0.1.7)');
      assert.match(hello.profile, UUID); assert.ok(hello.profile.length <= 60 && !/[\u0000-\u001f\u007f]/.test(hello.profile));
      assert.strictEqual(env.localData.kcProfileId, hello.profile);
      const again = boot({ localData: env.localData }); await settle();
      assert.deepStrictEqual(again.ports[0].posted[0], { tool: '__hello', profile: hello.profile, tools: AI_TOOLS }, 'the same profile id after a reload');
      assert.ok(env.alarmCreates.some(a => a.name === 'kcAiTick' && a.info.periodInMinutes === 1), 'the one-minute alarm runs with the switch off too');
      const other = boot(); await settle();
      assert.notStrictEqual(other.ports[0].posted[0].profile, hello.profile, 'another Chrome profile makes its own id');
    }

    {   // the permission never given: nothing connects, no note; his press is what asks for it
      const env = boot({ permission: false }); await settle();
      env.alarm({ name: 'kcAiTick' }); await settle();
      assert.strictEqual(env.ports.length, 0); assert.ok(!env.localData.kcAiDrive || !env.localData.kcAiDrive.problem);
    }

    {   // his press: on, over the connection already there; no lastCall kept (D2003)
      const env = boot(); await settle();
      env.port.fireMessage({ bridge: 'kartaan', version: '0.1.7' }); await settle();
      assert.deepStrictEqual(await press(env, true), { ok: true }); await settle();
      assert.strictEqual(env.localData.kcAiDrive.on, true); assert.strictEqual(env.localData.kcAiDrive.version, '0.1.7'); assert.strictEqual(env.localData.kcAiDrive.problem, '');
      assert.ok(!('lastCall' in env.localData.kcAiDrive)); assert.strictEqual(env.ports.length, 1, 'no second connection');
      env.fire(10000); await settle();
      assert.strictEqual(env.ports[0].disconnected, false, 'a hello answered: the 10 s timer does nothing');
    }

    // Every way the connection is lost leaves the switch as he left it, says the existing note, and connects again at the next minute; the note clears then
    const lose = {
      refused: (env, p) => p.fireMessage({ bridge: 'kartaan', version: '0.1.1', refused: 'another-profile' }),
      silent: env => env.fire(10000),
      missing: (env, p) => { env.chrome.runtime.lastError = { message: 'Specified native messaging host not found.' }; p.fireDisconnect(); },
      forbidden: (env, p) => { env.chrome.runtime.lastError = { message: 'Access to the specified native messaging host is forbidden.' }; p.fireDisconnect(); },
      closed: (env, p) => { env.chrome.runtime.lastError = { message: 'Native host has exited.' }; p.fireDisconnect(); },
    }, note = { refused: 'profile', silent: 'old', missing: 'missing', forbidden: 'old', closed: 'closed' };
    for (const on of [true, false]) for (const how of Object.keys(lose)) {
      const env = boot({ localData: { kcAiDrive: { on } } }); await settle();
      const p = env.port; p.fireMessage({ bridge: 'kartaan', version: '0.1.7', apps: ['claude'] }); await settle();
      if (how === 'silent') { const q = env.port; env.chrome.runtime.lastError = undefined; q.fireDisconnect(); await settle(); env.alarm({ name: 'kcAiTick' }); await settle(); }   // a fresh connection whose hello never comes
      lose[how](env, env.port); await settle();
      assert.strictEqual(env.localData.kcAiDrive.on, on, how + ': the switch stays ' + on);
      assert.strictEqual(env.localData.kcAiDrive.problem, note[how], how);
      assert.strictEqual(env.localData.kcAiDrive.version, undefined, how + ': not shown as connected');
      if (how === 'refused' || how === 'silent') assert.strictEqual(env.port.disconnected, true);
      assert.ok(!env.alarmClears.includes('kcAiTick'), how + ': the alarm stays');
      const before = env.ports.length; env.chrome.runtime.lastError = undefined;
      env.alarm({ name: 'kcAiTick' }); await settle();
      assert.strictEqual(env.ports.length, before + 1, how + ': connected again at the next minute');
      env.port.fireMessage({ bridge: 'kartaan', version: '0.1.8' }); await settle();
      assert.deepStrictEqual([env.localData.kcAiDrive.on, env.localData.kcAiDrive.problem, env.localData.kcAiDrive.version], [on, '', '0.1.8'], how + ': back, note gone');
      env.alarm({ name: 'kcAiTick' }); await settle();
      assert.strictEqual(env.ports.length, before + 1, 'connected: the alarm opens no second connection');
    }

    {   // Bridge never installed: one quiet note every minute, never a pop-up, never the switch
      const env = boot({ localData: { kcAiDrive: { on: true } } }); await settle();
      for (let i = 0; i < 3; i++) { env.chrome.runtime.lastError = { message: 'Specified native messaging host not found.' }; env.port.fireDisconnect(); await settle(); env.alarm({ name: 'kcAiTick' }); await settle(); }
      assert.strictEqual(env.ports.length, 4); assert.deepStrictEqual([env.localData.kcAiDrive.on, env.localData.kcAiDrive.problem], [true, 'missing']);
      assert.strictEqual(env.chrome.notifications, undefined, 'no pop-up can be made from here');
    }

    {   // Chrome cannot reach native messaging yet (permission just given): the restart note, the switch as it was
      const env = boot({ noConnectNative: true, localData: { kcAiDrive: { on: true } } }); await settle();
      assert.deepStrictEqual([env.localData.kcAiDrive.on, env.localData.kcAiDrive.problem], [true, 'restart']); assert.strictEqual(env.ports.length, 0);
    }

    {   // a lost connection that is replaced: the old one's late disconnect changes nothing
      const env = boot(); await settle();
      const old = env.port; env.chrome.runtime.lastError = { message: 'Native host has exited.' }; old.fireDisconnect(); await settle();
      env.chrome.runtime.lastError = undefined; env.alarm({ name: 'kcAiTick' }); await settle();
      env.port.fireMessage({ bridge: 'kartaan', version: '0.1.7' }); await settle();
      old.fireDisconnect(); await settle();
      assert.strictEqual(env.localData.kcAiDrive.problem, '');
    }

    {   // switch on: a tool call is answered; switch off: refused with AI_OFF, the connection stays
      const env = boot({ localData: { kcAiDrive: { on: true } } }); await settle();
      const p = env.port; p.fireMessage({ bridge: 'kartaan', version: '0.1.7' }); await settle();
      p.fireMessage({ id: 42, tool: 'click_last_runs', args: { ignored: true } }); await settle();
      assert.deepStrictEqual(p.posted.find(m => m.id === 42), { id: 42, ok: true, result: { runs: [] } });
      assert.deepStrictEqual(await press(env, false), { ok: true }); await settle();
      assert.strictEqual(env.localData.kcAiDrive.on, false); assert.strictEqual(p.disconnected, false, 'Stop keeps the Bridge connection');
      p.fireMessage({ id: 43, tool: 'click_status' }); await settle();
      assert.deepStrictEqual(p.posted.find(m => m.id === 43), { id: 43, ok: false, error: AI_OFF });
      assert.ok(!env.alarmClears.includes('kcAiTick'));
    }

    {   // R1061: no call path but his press sets on: false (aiOff is called only from the panel's KC_AI_SET); the switch is never kept in session storage (D1749)
      const code = source.replace(/\/\/.*$/gm, '');
      assert.deepStrictEqual(code.match(/on:\s*false/g), ['on: false']); assert.match(code, /async function aiOff\(\) \{[^}]*on: false \}\); \}/);
      assert.deepStrictEqual(code.match(/aiOff\(/g).length, 2, 'declared once, called once'); assert.match(code, /msg\.on === true \? aiOn\(\) : aiOff\(\)/);
      assert.doesNotMatch(code, /storage\.session\.[a-z]+\(\{?\s*kcAiDrive/);
    }

    // Stop pressed while a call is running stays Stop: a call writes nothing to the switch
    {
      let state = { on: true }, release;
      const gate = new Promise(r => { release = r; });
      const deps = { waiting: async () => { await gate; return []; }, version: '1', getState: async () => state, saved: async () => ({}) };
      const running = aiCall(deps, 'click_status', {});
      state = { on: false, problem: '' }; release();
      assert.strictEqual((await running).ok, true);
      assert.deepStrictEqual(state, { on: false, problem: '' });
    }

    // a worker that wakes up has not heard the Bridge yet: the old version and apps are cleared until its hello comes, switch on or off
    for (const on of [true, false]) {
      const env = boot({ localData: { kcAiDrive: { on, version: '0.1.1', apps: ['claude'], problem: '' } } }); await settle();
      assert.deepStrictEqual(env.localData.kcAiDrive, { on, version: undefined, apps: undefined, problem: '' });
      env.port.fireMessage({ bridge: 'kartaan', version: '0.1.2', apps: [] }); await settle();
      assert.deepStrictEqual([env.localData.kcAiDrive.on, env.localData.kcAiDrive.version, env.localData.kcAiDrive.apps], [on, '0.1.2', []]);
    }
    // the Bridge's hello says which AI apps it found: kept as a short list of words; an older Bridge says nothing (apps unknown)
    for (const [sent, kept] of [[['claude'], ['claude']], [[], []], [undefined, undefined], ['claude', undefined], [[1, 'claude'], ['claude']], [Array.from({ length: 12 }, (_, i) => 'a' + i), Array.from({ length: 10 }, (_, i) => 'a' + i)], [['x'.repeat(100)], ['x'.repeat(40)]]]) {
      const env = boot(); await settle();
      env.port.fireMessage({ bridge: 'kartaan', version: '0.1.2', apps: sent }); await settle();
      assert.deepStrictEqual(env.localData.kcAiDrive.apps, kept, 'apps ' + JSON.stringify(sent));
    }

    {   // WHATIF gap 1: the print times and labels due, told when connected and at once when they change or a print run ends
      const local = { kcPrintTimes: { amazon: { times: ['07:00'] } }, kcPrintNext: { amazon: 5000 }, kcOrders: { meesho: { a: { accepted: 1 }, b: { made: 2 }, c: { printed: 3 }, d: { closed: 4 }, e: { pressed: 5 } } }, kcPrintStop: { flipkart: { at: 7000, text: 'Labels were not made.', retrying: true, tries: 1, when: 7500 } } };
      const env = boot({ localData: local }); await settle();
      const p = env.port, plans = () => p.posted.filter(m => m.plan);
      assert.strictEqual(plans().length, 0, 'not before the Bridge answered');
      p.fireMessage({ bridge: 'kartaan', version: '0.1.7' }); await settle();
      assert.deepStrictEqual(plans(), [{ plan: [
        { platform: 'meesho', print_times: [], next_print: null, labels_due: 2 },
        { platform: 'flipkart', print_times: [], next_print: null, labels_due: 0 },
        { platform: 'amazon', print_times: ['07:00'], next_print: iso(5000), labels_due: 0 }],
        stops: [{ platform: 'flipkart', at: iso(7000), text: 'Labels were not made.', retrying: true }] }]);   // R1219: a stop is handed to the Bridge with the plan
      assert.ok(!('id' in plans()[0]) && !('tool' in plans()[0]) && !('turn' in plans()[0]), 'a message Bridge 0.1.7 drops: no id, tool or turn');
      env.localData.kcPrintTimes = { amazon: { times: ['08:00'] } };
      env.changed({ kcPrintTimes: { newValue: env.localData.kcPrintTimes } }); await settle();
      assert.deepStrictEqual(plans()[1].plan[2].print_times, ['08:00'], 'new times sent at once');
      env.changed({ kcPrintNext: { newValue: {} } }); env.changed({ kcCutoff: { newValue: {} } }); env.changed({ kcPrintRun_meesho: { oldValue: {} } }); env.changed({ kcPrintStop: { newValue: {} } }); await settle();
      assert.strictEqual(plans().length, 6, 'next print, cutoff, a print run that ended and a stop');
      env.changed({ kcPrintRun_meesho: { newValue: { state: 'printing' } } }); env.changed({ kcCheckinLog: { newValue: [] } }); env.changed({ kcPrintTimes: { newValue: {} } }, 'sync'); await settle();
      assert.strictEqual(plans().length, 6, 'a run still going, another key, another storage area: nothing sent');
      env.chrome.runtime.lastError = { message: 'Native host has exited.' }; p.fireDisconnect(); await settle();
      env.changed({ kcPrintTimes: { newValue: {} } }); await settle();
      assert.strictEqual(plans().length, 6, 'not connected: nothing sent, no note');
      env.chrome.runtime.lastError = undefined; env.alarm({ name: 'kcAiTick' }); await settle();
      env.port.fireMessage({ bridge: 'kartaan', version: '0.1.7' }); await settle();
      assert.strictEqual(env.port.posted.filter(m => m.plan).length, 1, 'told again at the next connect');
    }

    {   // the Bridge's queue answers go to turn.js; it hears the connection and the Bridge's version, and that it is gone
      const heard = [], used = [];
      const env = boot({ globals: { turnHeard: m => heard.push(m), turnUse: (p, v) => used.push([!!p, v]) } }); await settle();
      env.port.fireMessage({ bridge: 'kartaan', version: '0.1.7' }); await settle();
      env.port.fireMessage({ id: 7, turn: 'ask', answer: 'go' }); await settle();
      assert.deepStrictEqual(heard, [{ id: 7, turn: 'ask', answer: 'go' }]); assert.ok(!env.port.posted.some(m => m.id === 7), 'not taken for a tool call');
      env.chrome.runtime.lastError = { message: 'Native host has exited.' }; env.port.fireDisconnect(); await settle();
      assert.deepStrictEqual(used, [[true, '0.1.7'], [false, undefined]]);
    }

    // ── the acting tools (1.8.9) ──
    const act = (extra = {}, state = { on: true, lastCall: 0 }) => {
      const calls = [], sets = [];
      const deps = {
        now: () => 1000, waiting: async () => [], version: '1', getState: async () => state, setState: async s => sets.push(s), off: async () => {},
        saved: async () => ({ kcCutoff: { meesho: { time: '17:00', remindMin: 30 } } }),
        putCutoff: async o => calls.push(['cutoff', o]),
        printNow: async p => { calls.push(['print', p]); return { ok: true, waiting: false }; },
        checkinNow: async () => { calls.push(['checkin']); return { ok: true, waiting: true }; },
        ...extra
      };
      return { deps, calls, sets };
    };
    {
      const a = act();
      assert.deepStrictEqual(await aiCall(a.deps, 'click_set_cutoff', { platform: 'flipkart', time: '16:30', remind_min: 20 }), { ok: true, result: { platform: 'flipkart', time: '16:30' } }, 'remind_min is accepted and ignored');
      assert.deepStrictEqual(a.calls, [['cutoff', { meesho: { time: '17:00', remindMin: 30 }, flipkart: { time: '16:30' } }]], 'the other platform keeps its cutoff');
      for (const bad of [{ platform: 'x', time: '16:30', remind_min: 1 }, { platform: 'meesho', time: '24:00', remind_min: 1 }, { platform: 'meesho', time: '9:00', remind_min: 1 }, { platform: 'meesho', time: ['09:00'], remind_min: 1 }, null]) {
        const b = act(); const r = await aiCall(b.deps, 'click_set_cutoff', bad);
        assert.strictEqual(r.ok, false, JSON.stringify(bad)); assert.deepStrictEqual(b.calls, []);
      }
      { const n = act(); assert.strictEqual((await aiCall(n.deps, 'dispatch_set_cutoff', { platform: 'meesho', time: '09:00' })).ok, true, 'no remind_min needed'); assert.deepStrictEqual(n.calls, [['cutoff', { meesho: { time: '09:00' } }]]); }
      // R944: 00:00 to 05:59 needs at_night true, as the panel's second Save; a night time already saved is not asked again
      for (const [t, says] of [['02:00', '02:00 is at night. If the seller means the afternoon, send 14:00; if night is right, send it again with at_night true.'], ['00:00', '00:00 is at midnight. If the seller means noon, send 12:00; if night is right, send it again with at_night true.'], ['05:59', /send 17:59;/]]) {
        const n = act(); const r = await aiCall(n.deps, 'dispatch_set_cutoff', { platform: 'meesho', time: t, remind_min: 5 });
        assert.strictEqual(r.ok, false); if (typeof says === 'string') assert.strictEqual(r.error, says); else assert.match(r.error, says); assert.deepStrictEqual(n.calls, []);
        const y = act(); assert.strictEqual((await aiCall(y.deps, 'dispatch_set_cutoff', { platform: 'meesho', time: t, remind_min: 5, at_night: true })).ok, true); assert.strictEqual(y.calls.length, 1);
      }
      for (const t of ['06:00', '12:00', '14:00']) assert.strictEqual((await aiCall(act().deps, 'dispatch_set_cutoff', { platform: 'meesho', time: t, remind_min: 5 })).ok, true, t);
      const kept = act({ saved: async () => ({ kcCutoff: { meesho: { time: '02:00', remindMin: 30 } } }) }); assert.strictEqual((await aiCall(kept.deps, 'dispatch_set_cutoff', { platform: 'meesho', time: '02:00', remind_min: 10 })).ok, true, 'the night time already saved, a new reminder');
      assert.strictEqual((await aiCall(act().deps, 'dispatch_set_cutoff', { platform: 'meesho', time: '2', remind_min: 5, at_night: true })).error, 'time must be HH:MM, 24-hour.');
    }
    {   // R973 + R967: dispatch_settings reads and sets what the panel does, with its checks; only what is given changes
      const st = (acc, pt) => { const z = act({ saved: async () => ({ kcAutoAccept: acc, kcPrintTimes: pt }), putAccept: async o => z.calls.push(['accept', o]), putPrintTimes: async o => z.calls.push(['times', o]) }); return z; };
      let z = st(undefined, undefined);
      assert.deepStrictEqual((await aiCall(z.deps, 'dispatch_settings', {})).result, { due_within_days: { meesho: 1, flipkart: 1 }, flipkart_mark_rtd: 'after_yes', business_name: '' }); assert.deepStrictEqual(z.calls, [], 'reading changes nothing');
      z = st({ enabled: true, dueWithinDays: 2 }, { flipkart: { times: ['09:00'] } });
      assert.deepStrictEqual((await aiCall(z.deps, 'dispatch_settings', { due_within_meesho: 3 })).result, { due_within_days: { meesho: 3, flipkart: 2 }, flipkart_mark_rtd: 'after_yes', business_name: '' }, 'the older single number carries over to the other portal');
      assert.deepStrictEqual(z.calls, [['accept', { enabled: true, dueWithinDays: 2, dueDays: { meesho: 3, flipkart: 2 } }]]);
      { const n = act({ saved: async () => ({ kcBusiness: 'Shop A' }), putBusiness: async v => n.calls.push(['name', v]) });   // D2094: read, set, empty = just KD, over 40 refused
        assert.strictEqual((await aiCall(n.deps, 'dispatch_settings', {})).result.business_name, 'Shop A'); assert.deepStrictEqual(n.calls, []);
        assert.strictEqual((await aiCall(n.deps, 'dispatch_settings', { business_name: '  Shop B ' })).result.business_name, 'Shop B'); await aiCall(n.deps, 'dispatch_settings', { business_name: '' });
        assert.deepStrictEqual(n.calls, [['name', 'Shop B'], ['name', '']]); assert.strictEqual((await aiCall(n.deps, 'dispatch_settings', { business_name: 'x'.repeat(41) })).ok, false); assert.strictEqual(n.calls.length, 2); }
      { const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'ai-drive.js'), 'utf8'), keys = (src.match(/const saved = \(\) => chrome\.storage\.local\.get\(\[([^\]]*)\]/) || [])[1] || ''; assert.ok(keys.includes("'kcBusiness'"), 'the worker read of saved settings must include kcBusiness, or business_name reads back empty'); }
      z = st({ dueDays: { meesho: 0, flipkart: 4 } }, { flipkart: { times: ['09:00'], mode: 'box' } });
      assert.deepStrictEqual((await aiCall(z.deps, 'dispatch_settings', { flipkart_mark_rtd: 'after_print' })).result, { due_within_days: { meesho: 0, flipkart: 4 }, flipkart_mark_rtd: 'after_print', business_name: '' });
      assert.deepStrictEqual(z.calls, [['times', { flipkart: { times: ['09:00'], mode: 'box', rtd: 'print' } }]], 'the print times and mode stay');
      for (const bad of [{ due_within_meesho: 31 }, { due_within_flipkart: -1 }, { due_within_meesho: 1.5 }, { due_within_meesho: '2' }, { flipkart_mark_rtd: 'now' }]) {
        z = st({}, {}); assert.strictEqual((await aiCall(z.deps, 'dispatch_settings', bad)).ok, false, JSON.stringify(bad)); assert.deepStrictEqual(z.calls, []);
      }
      const off = act({}, { on: false }); assert.deepStrictEqual(await aiCall(off.deps, 'dispatch_settings', { due_within_meesho: 3 }), { ok: false, error: AI_OFF });
    }
    {
      const a = act();
      const r = await aiCall(a.deps, 'click_print_now', { platform: 'meesho' });
      assert.strictEqual(r.ok, true); assert.strictEqual(r.result.started, true); assert.strictEqual(r.result.waiting_for_the_seller_to_leave_the_computer, false); assert.deepStrictEqual(a.calls, [['print', 'meesho']]);
      const bad = act(); assert.strictEqual((await aiCall(bad.deps, 'click_print_now', { platform: 'ebay' })).ok, false); assert.deepStrictEqual(bad.calls, []);
      const no = act({ printNow: async () => ({ ok: false, reason: 'A print for Meesho is already open. The seller has to answer it first.' }) });
      assert.deepStrictEqual(await aiCall(no.deps, 'click_print_now', { platform: 'meesho' }), { ok: false, error: 'A print for Meesho is already open. The seller has to answer it first.' });
      assert.deepStrictEqual(no.sets, [], 'a refused ask does not count as a request');
      const c = act(); const cr = await aiCall(c.deps, 'click_checkin_now', {});
      assert.strictEqual(cr.result.queued, true); assert.strictEqual(cr.result.waiting_for_the_seller_to_leave_the_computer, true); assert.deepStrictEqual(c.calls, [['checkin']]);
      const cn = act({ checkinNow: async () => ({ ok: false, reason: 'Check-ins are off.' }) });
      assert.deepStrictEqual(await aiCall(cn.deps, 'click_checkin_now', {}), { ok: false, error: 'Check-ins are off.' });
      for (const t of ['click_set_cutoff', 'click_print_now', 'click_checkin_now']) { const off = act({}, { on: false }); assert.deepStrictEqual(await aiCall(off.deps, t, { platform: 'meesho', time: '10:00', remind_min: 1 }), { ok: false, error: AI_OFF }); assert.deepStrictEqual(off.calls, [], t + ' does nothing while the switch is off'); }
      // R973-D9 (Control, 23 Dec): the 8 tools brought in the hello, all dispatch_, inside Bridge 0.1.7's limits; the old click_ names answer as before
      assert.deepStrictEqual(AI_TOOLS.map(t => t.name), ['dispatch_status', 'dispatch_last_runs', 'dispatch_checkin_log', 'dispatch_set_cutoff', 'dispatch_print_now', 'dispatch_answer_print', 'dispatch_checkin_now', 'dispatch_settings', 'dispatch_amazon_settings']); assert.strictEqual(AI_TOOLS[7].annotations.destructiveHint, true, 'setting after_print takes away his check: it acts');
      const words = { object: ['properties', 'required', 'additionalProperties'], string: ['pattern', 'maxLength', 'enum'], integer: ['minimum', 'maximum'], boolean: [] };
      for (const t of AI_TOOLS) {
        assert.ok(t.description.length <= 1000 && !/[\u0000-\u001f]/.test(t.description) && !/click_/.test(t.description), t.name);
        assert.ok(!(t.annotations.readOnlyHint && t.annotations.destructiveHint), t.name);
        for (const s of [t.inputSchema, ...Object.values(t.inputSchema.properties)]) for (const k of Object.keys(s)) assert.ok(k === 'type' || words[s.type].includes(k), t.name + ' ' + k);
        for (const s of Object.values(t.inputSchema.properties)) if (s.pattern) assert.ok(s.maxLength && !/[|]/.test(s.pattern), t.name);
      }
      assert.ok(JSON.stringify(AI_TOOLS).length < 65536);
      { const d = act(), c = act(); const rd = await aiCall(d.deps, 'dispatch_print_now', { platform: 'meesho' }), rc = await aiCall(c.deps, 'click_print_now', { platform: 'meesho' });
        assert.deepStrictEqual(d.calls, c.calls); assert.match(rd.result.next, /dispatch_last_runs/); assert.match(rc.result.next, /click_last_runs/, 'an old name gets the old words'); }
      assert.strictEqual((await aiCall(act().deps, 'dispatch_answer_print', { platform: 'meesho', print: 'x', got: true })).error, 'print must be the id dispatch_status gives in open_questions.');
      assert.deepStrictEqual(await aiCall(act().deps, 'dispatch_nothing', {}), { ok: false, error: 'Dispatch has no tool called that.' });
      // R943 D15: his two Amazon settings, read and set by MCP with the panel's own checks; nothing while the switch is off
      const am = act({ putAmazon: async o => am.calls.push(['amazon', o]) });
      assert.deepStrictEqual(await aiCall(am.deps, 'dispatch_amazon_settings', {}), { ok: true, result: { lowest_weight_grams: null, saved_package: '', due_within_days: 1 } });
      assert.deepStrictEqual(await aiCall(am.deps, 'dispatch_amazon_settings', { grams: 65, pack: ' Box A ' }), { ok: true, result: { lowest_weight_grams: 65, saved_package: 'Box A', due_within_days: 1 } });
      assert.deepStrictEqual(am.calls, [['amazon', { grams: 65, pack: 'Box A' }]]);
      const set = act({ saved: async () => ({ kcAmazon: { grams: 65, pack: 'Box A' } }) });
      assert.deepStrictEqual((await aiCall(set.deps, 'dispatch_amazon_settings', null)).result, { lowest_weight_grams: 65, saved_package: 'Box A', due_within_days: 1 });
      for (const bad of [{ grams: 1.5 }, { grams: 30001 }, { grams: 'x' }, { pack: 'a'.repeat(101) }, { pack: 'a\nb' }, { due_within: -1 }, { due_within: 31 }, { due_within: 1.5 }]) {
        const b = act({ putAmazon: async o => b.calls.push(o) }); assert.strictEqual((await aiCall(b.deps, 'dispatch_amazon_settings', bad)).ok, false, JSON.stringify(bad)); assert.deepStrictEqual(b.calls, []);
      }
      { const d = act({ putAmazon: async o => d.calls.push(o), saved: async () => ({ kcAmazon: { grams: 65, pack: 'Box A' } }) }); // D2087: its own number; weight and package stay
        assert.deepStrictEqual((await aiCall(d.deps, 'dispatch_amazon_settings', { due_within: 3 })).result, { lowest_weight_grams: 65, saved_package: 'Box A', due_within_days: 3 }); assert.deepStrictEqual(d.calls, [{ grams: 65, pack: 'Box A', due: 3 }]); }
      const amOff = act({ putAmazon: async o => amOff.calls.push(o) }, { on: false }); assert.deepStrictEqual(await aiCall(amOff.deps, 'dispatch_amazon_settings', { grams: 65 }), { ok: false, error: AI_OFF }); assert.deepStrictEqual(amOff.calls, []);
      const w = act({ waiting: async () => ['check-in round'] });
      assert.deepStrictEqual((await aiCall(w.deps, 'click_status', {})).result.waiting_for_the_seller_to_leave_the_computer, ['check-in round']);
    }

    // the worker side: the AI's print and check-in, with the other files' parts stood in
    {
      const local = { kcCutoff: { meesho: { time: '17:00', remindMin: 30 } } }, started = [], said = [], logged = [], rounds = [], answered = [], notes = []; let late = false;
      let runs = {}, inUse = false, enabled = true, locked = false, lastAt = 0, boom = false; const ended = [];
      const globals = {
        PRINT_PLATFORMS: ['meesho', 'flipkart', 'amazon'], printName: p => p[0].toUpperCase() + p.slice(1),
        runGet: async p => runs[p] || null, printCutoffClean: c => !!(c && c.time),
        computerInUse: async () => inUse, printSerial: fn => Promise.resolve().then(fn), printWait: async (p, at, since) => { started.push([p, at === since]); lastAt = at; }, runEnd: async p => { ended.push(p); delete runs[p]; },
        asksGet: async p => local['kcPrintAsks_' + p] || [],
        askAnswer: async (p, at, got, by) => { answered.push([p, at, got, by]); return late ? { ok: false, reason: 'That print is already answered.' } : { ok: true }; }, printNote: async (p, t) => { notes.push(t); },
        printLog: () => () => {}, checkinSettings: async () => ({ enabled }), CHECKIN_LOCK: 'lock', LOCK_MAX_MS: 300000, _roundInFlight: false,
        checkinLog: async e => logged.push(e), runCheckinRound: (force, note) => { rounds.push([force, note]); return boom ? Promise.reject(new Error('boom')) : undefined; }
      };
      const env = boot({ localData: local, globals });
      await settle();
      env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, () => {});
      await settle();
      env.port.fireMessage({ bridge: 'kartaan', version: '0.1.1' });
      await settle();
      const call = async (id, tool, args) => { env.port.fireMessage({ id, tool, args }); await settle(); return env.port.posted[env.port.posted.length - 1]; };
      // print: refused with no cutoff, refused while a print is going or waiting, otherwise started through printWait (the 3-minute wait), at once
      assert.deepStrictEqual(await call(1, 'click_print_now', { platform: 'flipkart' }), { id: 1, ok: false, error: 'There is no cutoff set for Flipkart. Set one with click_set_cutoff first.' });
      runs.meesho = { state: 'printing' };
      assert.match((await call(2, 'click_print_now', { platform: 'meesho' })).error, /already going or waiting/);
      runs = {}; inUse = true;
      const pr = await call(3, 'click_print_now', { platform: 'meesho' });
      assert.strictEqual(pr.ok, true); assert.strictEqual(pr.result.waiting_for_the_seller_to_leave_the_computer, true); assert.deepStrictEqual(started, [['meesho', true]]);
      // cutoff: saved under the panel's own key and shape
      assert.strictEqual((await call(4, 'click_set_cutoff', { platform: 'amazon', time: '12:15', remind_min: 0 })).ok, true);
      assert.deepStrictEqual(local.kcCutoff.amazon, { time: '12:15' });
      // check-in: refused when off or a round runs; else one ask with its own one-minute alarm; none twice
      enabled = false; assert.match((await call(5, 'click_checkin_now', {})).error, /Check-ins are off/);
      enabled = true; local.lock = Date.now(); assert.match((await call(6, 'click_checkin_now', {})).error, /round is running/);
      delete local.lock;
      const before = env.alarmCreates.length;
      const ci = await call(7, 'click_checkin_now', {});
      assert.strictEqual(ci.ok, true); assert.ok(env.session.kcAiCheckinAsk); assert.deepStrictEqual(env.alarmCreates.slice(before).map(a => [a.name, a.info.delayInMinutes]), [['kcAiCheckin', 1]]);
      assert.match((await call(8, 'click_checkin_now', {})).error, /already waiting/);
      assert.deepStrictEqual((await call(9, 'click_status', {})).result.waiting_for_the_seller_to_leave_the_computer, ['check-in round']);
      // the alarm: computer in use -> waits another minute; free -> the round, forced, once
      await env.alarm({ name: 'kcAiCheckin' }); await settle();
      assert.deepStrictEqual(rounds, []); assert.strictEqual(env.alarmCreates[env.alarmCreates.length - 1].name, 'kcAiCheckin');
      inUse = false; boom = true; await env.alarm({ name: 'kcAiCheckin' }); await settle(); boom = false;   // a round that throws is caught, not left unhandled
      assert.deepStrictEqual(rounds, [[true, 'started by your AI']]); assert.strictEqual(env.session.kcAiCheckinAsk, undefined);
      await env.alarm({ name: 'kcAiCheckin' }); await settle(); assert.strictEqual(rounds.length, 1, 'no ask, no round');
      // a print that is going (printing) is not "waiting"; one that is waiting is listed by name
      runs = { meesho: { state: 'printing' } }; assert.deepStrictEqual((await call(20, 'click_status', {})).result.waiting_for_the_seller_to_leave_the_computer, []);
      Object.assign(env.localData, { kcPrintRun_flipkart: { waitsFor: 'the check-in to end its step' }, kcCheckinWaitsPrint: { words: 'the Meesho print' } });
      assert.deepStrictEqual([...(await call(20, 'click_status', {})).result.waiting_for_its_turn], ['Flipkart print waits for the check-in to end its step', 'Check-in round waits for the Meesho print']);
      // R975: the open questions are read, oldest first, and answered by id; a print already answered, a wrong id and a loose value are refused
      Object.assign(env.localData, { kcPrintAsks_flipkart: [{ at: 1765000000002, paper: 1765000000200, n: 8 }], kcPrintAsks_meesho: [{ at: 1765000000001, paper: 1765000000100, n: 12 }] });
      const open = (await call(50, 'click_status', {})).result.open_questions;
      assert.deepStrictEqual(open.map(q => [q.platform, q.print, q.labels, q.printed_at]), [['meesho', '1765000000001', 12, new Date(1765000000100).toISOString()], ['flipkart', '1765000000002', 8, new Date(1765000000200).toISOString()]]);
      assert.match(open[1].what_no_means, /Mark RTD is not pressed/);
      delete env.localData.kcPrintAsks_flipkart;   // answered on the panel meanwhile (R949: the questions are their own list)
      for (const [args, why] of [[{ platform: 'other', print: '1765000000001', got: true }, /platform must be/], [{ platform: 'meesho', print: 1765000000001, got: true }, /print must be/], [{ platform: 'meesho', print: '1765000000001', got: 'yes' }, /got must be/],
        [{ platform: 'meesho', print: '1765000000009', got: true }, /already answered/], [{ platform: 'flipkart', print: '1765000000002', got: true }, /already answered/], [undefined, /platform must be/]]) assert.match((await call(51, 'click_answer_print', args)).error, why);
      assert.deepStrictEqual(answered, []);
      assert.strictEqual((await call(52, 'click_answer_print', { platform: 'meesho', print: '1765000000001', got: false })).ok, true); assert.deepStrictEqual(answered, [['meesho', 1765000000001, false, ' (from your AI app)']]); assert.deepStrictEqual(notes, []);
      late = true; await call(53, 'click_answer_print', { platform: 'meesho', print: '1765000000001', got: true }); await settle(); assert.match(notes[0], /was not taken: That print is already answered/); late = false;
      delete env.localData.kcPrintAsks_meesho; env.localData.kcPrintRun_flipkart = {};
      runs = { meesho: { state: 'waiting' } }; assert.deepStrictEqual((await call(21, 'click_status', {})).result.waiting_for_the_seller_to_leave_the_computer, ['Meesho print']); runs = {};
      // the ask's own alarm is cleared when the round starts
      await call(22, 'click_checkin_now', {}); const cleared = env.alarmClears.length; await env.alarm({ name: 'kcAiCheckin' }); await settle();
      assert.ok(env.alarmClears.slice(cleared).includes('kcAiCheckin'), 'a started ask clears its alarm'); assert.strictEqual(rounds.length, 2);
      // a waiting ask: given up after 30 minutes (still waiting at 29), dropped when the switch is off, skipped when check-ins were turned off meanwhile
      const ask = async (minsAgo, over = {}) => { env.session.kcAiCheckinAsk = Date.now() - minsAgo * 60000; const n = rounds.length, l = logged.length; Object.assign(globalThis.__x = {}, over); await env.alarm({ name: 'kcAiCheckin' }); await settle(); return { started: rounds.length - n, logged: logged.slice(l), waits: env.session.kcAiCheckinAsk !== undefined }; };
      inUse = true;
      let r = await ask(29.5); assert.deepStrictEqual([r.started, r.logged.length, r.waits], [0, 0, true], 'still waiting at 29.5 minutes');
      r = await ask(30.5); assert.strictEqual(r.started, 0); assert.strictEqual(r.waits, false); assert.match(r.logged[0].idleNote, /computer was in use for 30 minutes/);
      inUse = false; enabled = false; r = await ask(1); assert.strictEqual(r.started, 0); assert.strictEqual(r.waits, false); assert.match(r.logged[0].idleNote, /switched off while your AI/); enabled = true;
      const live = env.localData.kcAiDrive; env.localData.kcAiDrive = { on: false }; r = await ask(1); assert.deepStrictEqual([r.started, r.waits], [0, false], 'a switch that is off starts no round'); env.localData.kcAiDrive = live;
      // a print the AI started and that still waits is ended when the switch goes off; one already open, or not the AI's, is left
      inUse = true; await call(30, 'click_print_now', { platform: 'meesho' }); runs = { meesho: { state: 'waiting', at: lastAt }, flipkart: { state: 'waiting', at: 5 } };
      // a waiting ask is dropped when the switch is turned off, and its round never starts
      await call(10, 'click_checkin_now', {}); assert.ok(env.session.kcAiCheckinAsk);
      env.message({ type: 'KC_AI_SET', on: false }, { url: env.chrome.runtime.getURL('panel.html') }, () => {}); await settle();
      assert.strictEqual(env.session.kcAiCheckinAsk, undefined); await env.alarm({ name: 'kcAiCheckin' }); await settle(); assert.strictEqual(rounds.length, 2);
      assert.deepStrictEqual(ended, ['meesho'], "Stop ends the AI's waiting print only"); assert.strictEqual(env.session.kcAiPrints, undefined);
      // ...and not a print that is going, or a waiting one that is no longer the AI's (a timed print took its place)
      for (const other of [{ state: 'printing', mark: 0 }, { state: 'waiting', mark: 1 }]) {
        ended.length = 0; runs = {}; inUse = true;
        env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, () => {}); await settle();
        env.port.fireMessage({ bridge: 'kartaan', version: '0.1.1' }); await settle();
        await call(40, 'click_print_now', { platform: 'meesho' }); runs = { meesho: { state: other.state, at: lastAt + other.mark } };
        env.message({ type: 'KC_AI_SET', on: false }, { url: env.chrome.runtime.getURL('panel.html') }, () => {}); await settle();
        assert.deepStrictEqual(ended, [], 'Stop leaves a ' + other.state + ' print alone');
      }
    }

    // The pieces that must agree across files
    {
      const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
      assert.ok(manifest.optional_permissions.includes('nativeMessaging') && !manifest.permissions.includes('nativeMessaging'), 'nativeMessaging is optional, asked on the press');
      const reload = fs.readFileSync(path.join(__dirname, '..', 'self-reload.js'), 'utf8'), ask = /CI_ASK = '([^']+)'/.exec(source)[1];
      assert.ok(reload.includes("get('" + ask + "')).") && reload.includes("'ask from your AI'"), 'self-reload waits while an ask from the AI is pending');
    }

    // The worker's files share one scope: a top-level name declared in two of them stops the second from loading at all.
    {
      const bg = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');
      const files = ['background.js', ...[...bg.matchAll(/importScripts\('([^']+)'\)/g)].map(m => m[1])];
      const seen = new Map();
      for (const f of files) for (const m of fs.readFileSync(path.join(__dirname, '..', f), 'utf8').matchAll(/^(?:async\s+)?(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm)) {
        assert.ok(!seen.has(m[1]) || seen.get(m[1]) === f, 'worker scripts declare "' + m[1] + '" twice: ' + seen.get(m[1]) + ' and ' + f);
        seen.set(m[1], f);
      }
      assert.ok(files.includes('ai-drive.js') && seen.size > 100, 'the scope check looked at ' + files.length + ' files and ' + seen.size + ' names');
    }

    console.log('ai-drive: all checks passed');
    { // D1749: on before a reload or a Chrome restart means on after it, with its minute timer again
      const env = boot({ localData: { kcAiDrive: { on: true, lastCall: Date.now() - 600000, problem: '' } } }); await settle();
      assert.strictEqual(env.localData.kcAiDrive.on, true); assert.strictEqual(env.ports.length, 1); assert.ok(env.alarmCreates.some(a => a.name === 'kcAiTick'));
      const off = boot({ localData: { kcAiDrive: { on: false, problem: '' } } }); await settle();
      assert.strictEqual(off.localData.kcAiDrive.on, false); assert.strictEqual(off.ports.length, 1, "off: still connected (R1061)");
    }
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
})();
