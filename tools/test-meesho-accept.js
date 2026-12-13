// Checks for the wait after "Accept Order" (R981): content/meesho-orders.js's own runBatch and settleBatch, taken out of the file
// and run with stand-ins. Run: node tools/test-meesho-accept.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../content/meesho-orders.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = re => { const m = re.exec(src); assert.ok(m, 'not found: ' + re); return m[0]; };
const code = [/^async function runBatch[\s\S]*?\n}\n/m, /^async function settleBatch[\s\S]*?\n}\n/m, /^function pageText[\s\S]*?\n}\n/m, /^const saidAccepted.*$/m].map(cut).join('\n');

// pages: what the page shows at each look after "Accept Order"; the last one stays.
function world(pages, pend) {
  let now = 0, looks = 0;
  const logs = [], store = pend ? { P: pend } : {}, noted = [], panel = { style: { display: '' } };
  const box = { checked: false }, row = { sku: 'S', due: '1 Jan', cb: box };
  const c = {
    panel, PEND_KEY: 'P', PORTAL: 'meesho', PACE: { rowWaitMs: 10, confirmWaitMs: 10 }, MAX_BATCH_FAILS: 3,
    document: { body: { get innerText() { const t = pages[Math.min(looks++, pages.length - 1)]; return (panel.style.display === 'none' ? '' : ' 9 Orders accepted successfully ') + t; } } },
    chrome: { storage: { local: { get: async k => ({ [k]: store[k] }), set: async o => Object.assign(store, o), remove: async k => { delete store[k]; } } } },
    location: { reload: () => { c.reloaded = { looks, pend: store.P }; } },
    Date: { now: () => now }, sleep: async ms => { now += ms; }, rand: a => a,
    waitFor: async (fn, ms) => { for (const end = now + ms; ;) { const v = await fn(); if (v) return v; if (now > end) return null; now += 250; } },
    log: async l => { logs.push(l); }, stop: async (s, l) => { logs.push(l); }, humanClick: async () => {}, toggleBox: async x => { x.checked = !x.checked; },
    strayTicks: () => [], bulkAcceptButtons: () => [{}], acceptOrderButton: () => ({}), okayButtons: () => [], rowsNow: () => [], dumpOverlays: async () => {},
    readRows: () => ({ rows: [], error: null }), pendingCount: () => 0, txt: () => 'Accept', setState: async () => {}, tellTheRoundLog: () => {},
    getState: async () => ({ running: true }), onPendingTab: () => true, signedOut: () => false,
    rowCheckbox: r => r.cb,
    RULES: { decide: () => ({ ok: true }), settings: async () => ({ enabled: true, sites: { meesho: true } }), noteAccepted: async (p, sku, at, n) => { noted.push(n); return { forSku: n, total: n }; } },
  };
  vm.createContext(c); vm.runInContext(code, c);
  return { c, logs, store, noted, row, panel, looks: () => looks, clock: () => now };
}
const press = async w => { return w.c.runBatch({ dryRun: false, done: 0, limit: 100 }, { rows: [w.row] }, [w.row], { tally: {} }); };

let n = 0; const ok = name => { n++; console.log('ok ' + name); };
(async () => {
  // runBatch takes the batch from the rows it is given; the "N/M Orders Selected" line must match it.
  const sel = ' 1/1 Orders Selected ';
  let w = world([sel, 'Processing... 10%', 'Processing... 40%', 'Processing... 90%', '1 Order accepted successfully']);
  assert.strictEqual(await press(w), 'reload');
  assert.ok(w.c.reloaded && w.c.reloaded.looks >= 5, 'no reload while Processing'); assert.strictEqual(w.c.reloaded.pend.said, '1'); assert.strictEqual(w.panel.style.display, '');
  ok('the page is not reloaded at "Processing...": Meesho\'s answer is waited for and kept, read with Dispatch\'s panel hidden');
  w = world([sel, 'Processing... 10%', 'the list']); assert.strictEqual(await press(w), 'reload'); assert.strictEqual(w.c.reloaded.pend.said, undefined); assert.ok(w.clock() < 60000);
  ok('the box closed without words: reload at once, nothing made up');
  w = world([sel, 'Processing... 10%']); assert.strictEqual(await press(w), 'reload'); assert.ok(w.clock() >= 180000); assert.ok(w.logs.some(l => /no answer in 3 minutes/.test(l)));
  ok('still Processing after 3 minutes: said, then reloaded');
  // After the reload the toast may be gone: the answer heard before counts.
  w = world(['the list'], { at: 0, n: 2, bySku: { S: 2 }, skuBefore: { S: 2 }, before: null, said: '2' });
  w.c.pendingCount = () => null; w.c.readRows = () => ({ rows: [{}], error: null }); w.c.Date.now = () => 1;
  w.store.P.at = 1;
  assert.strictEqual(await w.c.settleBatch({}), 'next'); assert.deepStrictEqual(w.noted, [2]);
  ok('the answer heard before the reload counts the batch when the page no longer shows it');
  console.log(n + ' checks passed');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
