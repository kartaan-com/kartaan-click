const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { aiCall } = require('../ai-drive.js');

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
  const session = {};
  const localData = options.localData || {};
  const logs = [];
  const alarmCreates = [];
  const alarmClears = [];
  const ports = [];
  let currentPort = null;
  let messageListener = null;
  let alarmListener = null;
  let timerId = 1;
  const timers = [];

  const chrome = {
    storage: {
      session: {
        get: async keys => pick(session, keys),
        set: async obj => { Object.assign(session, obj); }
      },
      local: {
        get: async keys => pick(localData, keys)
      }
    },
    alarms: {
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

  new Function('chrome', 'setTimeout', 'clearTimeout', 'console', source)(chrome, setTimeoutFake, clearTimeoutFake, fakeConsole);

  return {
    chrome, session, localData, ports, fire, logs, alarmCreates, alarmClears,
    get port() { return currentPort; },
    message: (msg, sender, sendResponse) => messageListener(msg, sender, sendResponse),
    alarm: a => alarmListener(a)
  };
}

(async () => {
  try {
    for (const tool of ['click_status', 'click_last_runs', 'click_checkin_log']) {
      let savedCalls = 0, sets = 0, offs = [];
      const deps = {
        now: () => 1000,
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
        version: '1.0.0',
        getState: async () => null,
        setState: async () => {},
        off: async () => {},
        saved: async () => { savedCalls++; return {}; }
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_status', {}), { ok: false, error: AI_OFF });
      assert.strictEqual(savedCalls, 0);
    }

    {
      let savedCalls = 0, sets = 0;
      const offs = [];
      const deps = {
        now: () => 1000 + 60 * 60 * 1000 + 1,
        version: '1.0.0',
        getState: async () => ({ on: true, lastCall: 1000 }),
        setState: async () => { sets++; },
        off: async p => offs.push(p),
        saved: async () => { savedCalls++; return {}; }
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_status', {}), { ok: false, error: AI_OFF + ' (60 minutes with no request)' });
      assert.deepStrictEqual(offs, ['']);
      assert.strictEqual(savedCalls, 0);
      assert.strictEqual(sets, 0);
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
      if (i % 9 === 0) e.idleNote = 'idle' + i;
      if (i % 10 === 0) e.roundError = 'err' + i;
      checkinEntries.push(e);
    }
    const savedFull = {
      kcCutoff: { meesho: { time: '10:00', remindMin: 5 }, flipkart: { time: '11:00', remindMin: 10 } },
      kcPrintTimes: { meesho: { times: ['10:00', '10:30'] }, amazon: { times: ['12:00'] } },
      kcPrintNext: { meesho: 1000, flipkart: 2000, amazon: 3000 },
      kcPrintLog: printLog,
      kcCheckin: { enabled: true },
      kcCheckinNext: 5000,
      kcCheckinLog: checkinEntries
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
      return r;
    });

    {
      const sets = [];
      const deps = {
        now: () => 601000,
        version: '9.9.9',
        getState: async () => ({ on: true, lastCall: 1000 }),
        setState: async s => sets.push(s),
        off: async () => { throw new Error('off called'); },
        saved: async () => savedFull
      };
      const expected = {
        version: '9.9.9',
        minutes_left: 50,
        platforms: {
          meesho: { cutoff: { time: '10:00', remindMin: 5 }, print_times: ['10:00', '10:30'], next_print: iso(1000) },
          flipkart: { cutoff: { time: '11:00', remindMin: 10 }, print_times: [], next_print: iso(2000) },
          amazon: { cutoff: null, print_times: ['12:00'], next_print: iso(3000) }
        },
        checkins: { on: true, next_round: iso(5000) }
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_status', { ignored: true }), { ok: true, result: expected });
      assert.deepStrictEqual(sets, [{ on: true, lastCall: 601000 }]);
    }

    {
      const sets = [];
      const deps = {
        now: () => 601000,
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
      assert.deepStrictEqual(sets, [{ on: true, lastCall: 601000 }]);
    }

    {
      const sets = [];
      const deps = {
        now: () => 601000,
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
      assert.deepStrictEqual(sets, [{ on: true, lastCall: 601000 }]);
    }

    {
      const deps = {
        now: () => 1000,
        version: '1.2.3',
        getState: async () => ({ on: true, lastCall: 1000 }),
        setState: async () => {},
        off: async () => {},
        saved: async () => ({})
      };
      const expected = {
        version: '1.2.3',
        minutes_left: 60,
        platforms: {
          meesho: { cutoff: null, print_times: [], next_print: null },
          flipkart: { cutoff: null, print_times: [], next_print: null },
          amazon: { cutoff: null, print_times: [], next_print: null }
        },
        checkins: { on: false, next_round: null }
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_status', {}), { ok: true, result: expected });
      assert.deepStrictEqual(await aiCall(deps, 'click_last_runs', {}), { ok: true, result: { runs: [] } });
      assert.deepStrictEqual(await aiCall(deps, 'click_checkin_log', {}), { ok: true, result: { rounds: [] } });
    }

    {
      let sets = 0, savedCalls = 0;
      const deps = {
        now: () => 1000,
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
        version: '1',
        getState: async () => ({ on: true, lastCall: 0, extra: 'x' }),
        setState: async s => sets.push(s),
        off: async () => {},
        saved: async () => ({})
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_last_runs', {}), { ok: true, result: { runs: [] } });
      assert.deepStrictEqual(sets, [{ on: true, lastCall: 1234, extra: 'x' }]);
    }

    {
      const deps = {
        now: () => 1,
        version: '1',
        getState: async () => { throw new Error('boom'); },
        setState: async () => {},
        off: async () => {},
        saved: async () => ({})
      };
      assert.deepStrictEqual(await aiCall(deps, 'click_status', {}), { ok: false, error: 'boom' });
    }

    {
      const env = boot();
      await settle();
      let reply = null;
      const ret = env.message({ type: 'KC_AI_SET', on: true }, { url: 'https://evil.example' }, r => { reply = r; });
      assert.strictEqual(ret, undefined);
      await settle();
      assert.strictEqual(env.ports.length, 0);
      assert.strictEqual(env.session.kcAiDrive, undefined);
      assert.strictEqual(reply, null);
    }

    {
      const env = boot();
      await settle();
      let reply = null;
      const ret = env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, r => { reply = r; });
      assert.strictEqual(ret, true);
      await settle();
      assert.deepStrictEqual(reply, { ok: true });
      assert.strictEqual(env.session.kcAiDrive.on, true);
      assert.strictEqual(env.session.kcAiDrive.problem, '');
      assert.strictEqual(typeof env.session.kcAiDrive.lastCall, 'number');
      assert.strictEqual(env.ports.length, 1);
      assert.strictEqual(env.ports[0].host, 'com.kartaan.bridge');
      assert.deepStrictEqual(env.ports[0].posted, [{ tool: '__hello' }]);
      assert.ok(env.alarmCreates.some(a => a.name === 'kcAiTick' && a.info.periodInMinutes === 1));
    }

    {
      const env = boot();
      await settle();
      env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, () => {});
      await settle();
      const p = env.port;
      p.fireMessage({ bridge: 'kartaan', version: '3.4.5' });
      await settle();
      assert.strictEqual(env.session.kcAiDrive.on, true);
      assert.strictEqual(env.session.kcAiDrive.version, '3.4.5');
      assert.strictEqual(env.session.kcAiDrive.problem, '');
      assert.deepStrictEqual(p.posted, [{ tool: '__hello' }]);
      env.fire(10000);
      await settle();
      assert.strictEqual(env.session.kcAiDrive.on, true);
    }

    {
      const env = boot();
      await settle();
      env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, () => {});
      await settle();
      const p = env.port;
      p.fireMessage({ bridge: 'kartaan', version: '0.1.1', refused: 'another-profile' });
      await settle();
      assert.deepStrictEqual(env.session.kcAiDrive, { on: false, problem: 'profile' });
      assert.strictEqual(p.disconnected, true);
      assert.ok(env.alarmClears.includes('kcAiTick'));
    }

    {
      const env = boot();
      await settle();
      env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, () => {});
      await settle();
      const p = env.port;
      env.fire(10000);
      await settle();
      assert.deepStrictEqual(env.session.kcAiDrive, { on: false, problem: 'old' });
      assert.strictEqual(p.disconnected, true);
    }

    for (const [message, problem] of [
      ['Specified native messaging host not found.', 'missing'],
      ['Access to the specified native messaging host is forbidden.', 'old'],
      ['Something else went wrong.', 'closed']
    ]) {
      const env = boot();
      await settle();
      env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, () => {});
      await settle();
      const p = env.port;
      env.chrome.runtime.lastError = { message };
      p.fireDisconnect();
      await settle();
      assert.deepStrictEqual(env.session.kcAiDrive, { on: false, problem });
      assert.strictEqual(p.disconnected, true);
    }

    {
      const env = boot({ noConnectNative: true });
      await settle();
      env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, () => {});
      await settle();
      assert.deepStrictEqual(env.session.kcAiDrive, { on: false, problem: 'restart' });
      assert.strictEqual(env.ports.length, 0);
    }

    {
      const env = boot();
      await settle();
      env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, () => {});
      await settle();
      const p = env.port;
      p.fireMessage({ id: 42, tool: 'click_last_runs', args: { ignored: true } });
      await settle();
      assert.deepStrictEqual(p.posted[1], { id: 42, ok: true, result: { runs: [] } });
      assert.strictEqual(p.posted.length, 2);
    }

    {
      const env = boot();
      await settle();
      env.message({ type: 'KC_AI_SET', on: true }, { url: env.chrome.runtime.getURL('panel.html') }, () => {});
      await settle();
      const p = env.port;
      let reply = null;
      env.message({ type: 'KC_AI_SET', on: false }, { url: env.chrome.runtime.getURL('panel.html') }, r => { reply = r; });
      await settle();
      assert.deepStrictEqual(reply, { ok: true });
      assert.deepStrictEqual(env.session.kcAiDrive, { on: false, problem: '' });
      assert.strictEqual(p.disconnected, true);
      assert.deepStrictEqual(p.posted, [{ tool: '__hello' }]);
      p.fireMessage({ id: 1, tool: 'click_status' });
      await settle();
      assert.deepStrictEqual(p.posted, [{ tool: '__hello' }]);
      assert.ok(env.alarmClears.includes('kcAiTick'));
    }

    console.log('ai-drive: all checks passed');
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
})();
