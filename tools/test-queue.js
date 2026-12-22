// Checks for turn.js (R1059, D3): Dispatch asks the Kartaan Bridge's queue before a print, an accept and a check-in round.
// A stand-in Bridge on a stand-in connection, and a clock the test moves. Run: node tools/test-queue.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'turn.js'), 'utf8');
const START = Date.UTC(2026, 11, 22, 1, 30);
let n = 0; const ok = name => { n++; console.log('ok ' + name); };

function world({ version = '0.1.7', answer, profile = 'p-1' } = {}) {
  let now = 0, seq = 0; const timers = [];
  const add = (fn, ms, every) => { const id = ++seq; timers.push({ id, fn, at: now + ms, every }); return id; };
  const clear = id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };
  const sent = [];
  const port = { postMessage(m) { sent.push(m); const a = answer(m, now); if (a !== undefined) Promise.resolve().then(() => api.turnHeard({ id: m.id, turn: m.turn, ...a })); } };
  let awake = 0; const chrome = { storage: { local: { get: async () => (profile ? { kcProfileId: profile } : {}) } }, runtime: { getPlatformInfo: f => { awake++; f(); } } };
  const api = new Function('chrome', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', src + '\nreturn { turnUse, turnHeard, turnHold };')(
    chrome, (f, ms) => add(f, ms), clear, (f, ms) => add(f, ms, ms), clear, { now: () => START + now });
  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  // Moves the clock, running each timer when it is due.
  const move = async ms => {
    const end = now + ms;
    for (;;) {
      await flush();
      const t = timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!t) break;
      now = t.at; if (t.every) t.at += t.every; else clear(t.id);
      t.fn(); await flush();
    }
    now = end; await flush();
  };
  if (version !== null) api.turnUse(port, version);
  return { api, sent, port, move, flush, now: () => now, awake: () => awake, asks: () => sent.filter(m => m.turn === 'ask'), dones: () => sent.filter(m => m.turn === 'done') };
}
// A job that runs until told to stop, saying what happened.
const job = () => { const j = { ran: 0, end: null, t: null }; j.work = async t => { j.ran++; j.t = t; await new Promise(r => { j.end = r; }); return 'worked'; }; return j; };

(async () => {
  try {
    { const w = world({ version: null, answer: () => ({ answer: 'go' }) }), j = job(); const r = w.api.turnHold('print', j.work, () => assert.fail('refused')); await w.flush();
      assert.strictEqual(j.ran, 1); assert.strictEqual(w.sent.length, 0); j.end(); assert.strictEqual(await r, 'worked'); await w.move(60000); assert.strictEqual(w.sent.length, 0);
      ok('no Bridge connected: works at once by Dispatch\'s own rules, nothing sent'); }

    for (const v of ['0.1.4', '0.0.9', '', 'x']) { const w = world({ version: v, answer: () => ({ answer: 'go' }) }), j = job(); w.api.turnHold('checkin', j.work); await w.flush();
      assert.strictEqual(j.ran, 1); assert.strictEqual(w.sent.length, 0, v); j.end(); }
    for (const v of ['0.1.5', '0.1.7', '0.2.0', '1.0.0']) { const w = world({ version: v, answer: () => ({ answer: 'go' }) }), j = job(); w.api.turnHold('checkin', j.work); await w.flush();
      assert.strictEqual(w.asks().length, 1, v); j.end(); }
    ok('a Bridge older than 0.1.5 has no queue: Dispatch\'s own rules (X18); 0.1.5 and later are asked');

    { const w = world({ answer: () => ({ answer: 'go', askAgainSec: 20 }) }), j = job(); const r = w.api.turnHold('print', j.work, () => assert.fail('refused'), true); await w.flush();
      const a = w.asks()[0]; assert.deepStrictEqual({ ...a, run: undefined, id: undefined }, { turn: 'ask', run: undefined, id: undefined, profile: 'p-1', kind: 'print', minutes: 15, byPerson: true });
      assert.match(a.run, /^print-\d+-\d+$/); assert.ok(a.run.startsWith('print-' + START + '-')); assert.ok(a.run.length <= 80);
      assert.strictEqual(j.ran, 1);
      await w.move(45000); const renews = w.asks().slice(1);
      assert.strictEqual(renews.length, 2); assert.ok(renews.every(x => x.holding === true && x.run === a.run && x.kind === 'print'));
      assert.deepStrictEqual(renews.map(x => x.id), [...new Set(renews.map(x => x.id))]);
      j.end(); assert.strictEqual(await r, 'worked'); await w.flush();
      assert.deepStrictEqual(w.dones().map(d => ({ ...d, id: undefined })), [{ turn: 'done', run: a.run, profile: 'p-1', id: undefined }]);
      const before = w.sent.length; await w.move(60000); assert.strictEqual(w.sent.length, before, 'nothing renewed after done');
      ok('go: works, renews every 20 s holding the turn, sends done when it ends; a print says it goes first by hand'); }

    { const w = world({ answer: () => ({ answer: 'go' }) }); const r = w.api.turnHold('checkin', async () => { throw new Error('broke'); });
      await assert.rejects(r, /broke/); await w.flush(); assert.strictEqual(w.dones().length, 1);
      const w2 = world({ answer: () => ({ answer: 'go' }) }); assert.strictEqual(await w2.api.turnHold('checkin', async () => 'stopped early'), 'stopped early'); await w2.flush(); assert.strictEqual(w2.dones().length, 1);
      ok('done is sent when the work fails and when it stops early'); }

    { const w = world({ profile: null, answer: () => ({ answer: 'go' }) }); await w.api.turnHold('checkin', async () => 1); await w.flush();
      assert.ok(!('profile' in w.asks()[0]) && !('profile' in w.dones()[0]) && !('business' in w.asks()[0]));
      ok('no profile id yet: the ask leaves it out (the Bridge treats that as today); never a business (Dispatch holds none)'); }

    { let k = 0; const w = world({ answer: m => m.turn === 'ask' ? (++k < 3 ? { answer: 'wait', before: 1, askAgainSec: 5 } : { answer: 'go' }) : {} }), j = job();
      w.api.turnHold('checkin', j.work); await w.flush(); assert.strictEqual(j.ran, 0);
      await w.move(4999); assert.strictEqual(w.asks().length, 1); await w.move(1); assert.strictEqual(w.asks().length, 2);
      await w.move(5000); assert.strictEqual(j.ran, 1); assert.strictEqual(w.asks().length, 3); j.end();
      ok('wait: asks again when the Bridge says, and works only on go'); }

    for (const a of [{ answer: 'maybe' }, { answer: 'given_up' }, { answer: 'refused', why: 'That kind of run is not known.' }, { answer: 'refused', why: 'Only the extension that prints may ask to go first.' }, {}]) {
      const w = world({ answer: m => m.turn === 'ask' ? a : {} }), j = job(); w.api.turnHold('print', j.work, () => assert.fail('refused ' + JSON.stringify(a))); await w.flush();
      assert.strictEqual(j.ran, 1, JSON.stringify(a)); j.end(); await w.flush(); assert.strictEqual(w.dones().length, 0); await w.move(60000); assert.strictEqual(w.asks().length, 1, 'no renew without the turn');
    }
    ok('an answer it does not understand, given up or any other refusal: Dispatch\'s own rules at once (X18)');

    { const w0 = world({ answer: m => m.turn === 'ask' ? { answer: 'no_bridge' } : {} }), j0 = job(); w0.api.turnHold('print', j0.work, () => {}); await w0.flush();
      assert.strictEqual(j0.ran, 1, 'no_bridge before any answer: the Bridge is not running, own rules at once, no 2-minute delay'); j0.end(); await w0.flush();
      let up = false, k = 0; const w = world({ answer: m => m.turn === 'ask' ? (up ? { answer: 'go' } : ++k === 1 ? { answer: 'wait', askAgainSec: 5 } : { answer: 'no_bridge' }) : {} }), j = job();
      w.api.turnHold('print', j.work, () => {}); await w.flush(); await w.move(110000); assert.strictEqual(j.ran, 0, 'no_bridge: waits as for a Bridge gone');
      await w.move(20000); assert.strictEqual(j.ran, 1, 'own rules after 2 minutes'); j.end(); await w.flush(); assert.strictEqual(w.dones().length, 0);
      k = 0; const w2 = world({ answer: m => m.turn === 'ask' ? (up ? { answer: 'go' } : ++k === 1 ? { answer: 'wait', askAgainSec: 5 } : { answer: 'no_bridge' }) : {} }), j2 = job();
      w2.api.turnHold('print', j2.work, () => {}); await w2.flush(); await w2.move(60000); up = true; await w2.move(5000); assert.strictEqual(j2.ran, 1); j2.end(); await w2.flush(); assert.strictEqual(w2.dones().length, 1, 'back within 2 minutes: the queue\'s turn, handed back');
      ok('no_bridge before any answer: own rules at once; after the Bridge answered (helper there, Bridge restarting): as a Bridge gone, own rules after 2 minutes; back before that, the queue again'); }

    { const w = world({ answer: m => m.turn === 'ask' ? { answer: 'wait', askAgainSec: 600 } : {} }), j = job();
      w.api.turnHold('print', j.work, () => {}); await w.flush(); await w.move(20000); assert.ok(w.asks().length >= 2, 'a long askAgainSec is cut to 20 s');
      await w.move(570000); assert.strictEqual(j.ran, 0, 'still waiting under 10 minutes'); assert.ok(w.awake() >= 29, 'a Chrome call before every sleep: ' + w.awake());
      await w.move(40000); assert.strictEqual(j.ran, 1, 'own rules after 10 minutes of wait'); j.end(); await w.flush(); assert.strictEqual(w.dones().length, 0);
      ok('a queue that only ever says wait: never longer than 10 minutes, then Dispatch\'s own rules; the worker kept awake while it waits'); }

    { const w = world({ answer: m => m.turn === 'ask' ? { answer: 'refused', why: 'Another profile accepts and prints for Shop A on this computer: p-2.' } : {} }), refused = [];
      const r = await w.api.turnHold('print', () => assert.fail('printed'), why => { refused.push(why); });
      assert.deepStrictEqual(refused, ['Another profile accepts and prints for Shop A on this computer: p-2.']); assert.strictEqual(r, undefined); assert.strictEqual(w.dones().length, 0);
      const w2 = world({ answer: m => m.turn === 'ask' ? { answer: 'refused', why: 'Another profile accepts and prints for Shop A on this computer: p-2.' } : {} }), j = job();
      w2.api.turnHold('checkin', j.work); await w2.flush(); assert.strictEqual(j.ran, 1, 'a check-in is never stopped by the print rule'); j.end();
      ok('a print refused because another profile prints for this business: nothing runs, the Bridge\'s why is handed on (D1827 point 6)'); }

    { let up = true; const w = world({ answer: m => (up ? { answer: 'wait', askAgainSec: 5 } : undefined) }), j = job();
      w.api.turnHold('print', j.work, () => {}); await w.flush();
      up = false; w.api.turnUse(null); await w.move(5000); w.api.turnUse(w.port, '0.1.7');   // gone while waiting, back with nothing answered
      await w.move(110000); assert.strictEqual(j.ran, 0, 'still waiting under 2 minutes');
      await w.move(30000); assert.strictEqual(j.ran, 1, 'Dispatch\'s own rules after 2 minutes (the next ask that goes unanswered)'); j.end(); await w.flush(); assert.strictEqual(w.dones().length, 0);
      let k = 0; const w2 = world({ answer: () => (++k === 1 ? { answer: 'wait', askAgainSec: 5 } : k < 6 ? undefined : { answer: 'go' }) }), j2 = job();
      w2.api.turnHold('checkin', j2.work); await w2.flush(); await w2.move(100000); assert.strictEqual(j2.ran, 1, 'back within 2 minutes: the queue\'s go'); j2.end(); await w2.flush(); assert.strictEqual(w2.dones().length, 1);
      ok('the Bridge gone while Dispatch waits: Dispatch\'s own rules after 2 minutes; back before that, the queue again'); }

    { let lost = false; const w = world({ answer: m => m.turn === 'ask' ? (m.holding && lost ? { answer: 'wait', askAgainSec: 5 } : { answer: 'go' }) : {} }), j = job();
      w.api.turnHold('print', j.work, () => {}); await w.flush();
      await w.move(20000); assert.strictEqual(j.t.away(), false);
      w.api.turnUse(null); await w.move(20000); assert.strictEqual(j.t.away(), false, 'the Bridge not reached: keeps working by Dispatch\'s own rules');
      w.api.turnUse(w.port, '0.1.7'); lost = true; await w.move(20000); assert.strictEqual(j.t.away(), true, 'the turn was given away');
      lost = false; let back = false; j.t.again().then(() => { back = true; }); await w.flush(); assert.strictEqual(back, true); assert.strictEqual(j.t.away(), false);
      const plain = w.asks().filter(a => !a.holding).length; assert.strictEqual(plain, 2, 'asked again for the turn');
      j.end(); await w.flush(); assert.strictEqual(w.dones().length, 1);
      ok('the Bridge lost while holding, and the turn given away: the step ends and it asks again (never two on one page)'); }

    { // a stand-in of Bridge 0.1.7's queue (src/queue.mjs): print and accept first, a check-in told to give way at its renew
      let holder = null; const line = [], cls = k => (k === 'print' || k === 'accept' ? 1 : 2);
      const q = m => {
        if (m.turn === 'done') { if (holder === m.run) holder = null; const i = line.findIndex(x => x.run === m.run); if (i >= 0) line.splice(i, 1); return { changed: true }; }
        if (holder === m.run) return line.some(x => cls(x.kind) < cls(holderKind)) ? { answer: 'give_way', askAgainSec: 20 } : { answer: 'go', askAgainSec: 20 };
        if (!line.some(x => x.run === m.run)) line.push({ run: m.run, kind: m.kind });
        line.sort((a, b) => cls(a.kind) - cls(b.kind));
        if (!holder && line[0].run === m.run) { holder = m.run; holderKind = m.kind; line.shift(); return { answer: 'go', askAgainSec: 20 }; }
        return { answer: 'wait', askAgainSec: 5 };
      };
      let holderKind = '';
      const w = world({ answer: q }), order = [];
      const round = w.api.turnHold('checkin', async t => { order.push('checkin starts'); while (!t.away()) await new Promise(r => setImmediate(r)); order.push('checkin gives way at the end of its step'); });
      await w.flush();
      const print = w.api.turnHold('print', async () => { order.push('print'); }, () => {});
      await w.move(30000); await round; await w.move(10000); await print; await w.flush();
      assert.deepStrictEqual(order, ['checkin starts', 'checkin gives way at the end of its step', 'print']);
      holder = null; line.length = 0; order.length = 0;
      const w2 = world({ answer: q }); let gate;
      const p2 = w2.api.turnHold('print', async () => { order.push('print'); await new Promise(r => { gate = r; }); }, () => {});
      const c2 = w2.api.turnHold('checkin', async () => { order.push('checkin'); });
      await w2.move(10000); assert.deepStrictEqual(order, ['print']); gate(); await p2; await w2.move(10000); await c2;
      assert.deepStrictEqual(order, ['print', 'checkin']);
      ok('print and check-in asked together: the print goes first; a check-in gives way at a print time and its round comes back after'); }

    assert.ok(n >= 11, 'only ' + n + ' checks ran');
    console.log(n + ' queue checks passed');
  } catch (err) { console.error('FAILED', err); process.exit(1); }
})();
