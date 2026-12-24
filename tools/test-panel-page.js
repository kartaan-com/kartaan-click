// The panel page itself, drawn with a stand-in browser: the five tabs, the cutoff boxes, the Accepting and Check-ins tabs, the three logs and the drift check.
// Run: KC_JSDOM=<folder holding jsdom> node tools/test-panel-page.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.KC_JSDOM ? path.join(process.env.KC_JSDOM, 'node_modules', 'jsdom') : 'jsdom');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const wait = () => new Promise(r => setTimeout(r, 20));

async function page(saved, level = 'granted', ai = {}, grant = true, clipFails = false) {
  Object.assign(saved, ai);
  const dom = new JSDOM(read('panel.html').replace(/<script[^>]*><\/script>/g, ''), { runScripts: 'outside-only' });
  const heard = [], sent = [], asked = [], msgs = [], copied = [], me = { google: [], refuse: false };
  const changed = o => heard.forEach(f => f(Object.fromEntries(Object.keys(o).map(k => [k, {}])), 'local'));
  Object.defineProperty(dom.window.navigator, 'clipboard', { value: { writeText: async t => { if (clipFails) throw new Error('no'); copied.push(t); } } });
  dom.window.chrome = {
    runtime: { getManifest: () => ({ version: '9' }), sendMessage(m, done) { sent.push(m.type); msgs.push(m); if (me.hold) me.hold(done); else if (done) done({ ok: true }); } },
    identity: { getAuthToken: async o => { me.google.push(o); if (me.refuse) throw new Error('The user did not approve access.'); return { token: 'T' }; }, clearAllCachedAuthTokens: async () => { me.google.push('forget'); } },
    permissions: { request: async p => { asked.push(p); return grant; } },
    notifications: { getPermissionLevel: async () => level },
    storage: { onChanged: { addListener: f => heard.push(f) }, local: {
      remove: async k => { delete saved[k]; changed({ [k]: 1 }); },
      get: async () => JSON.parse(JSON.stringify(saved)),
      set: async o => { Object.assign(saved, JSON.parse(JSON.stringify(o))); changed(o); } } },
  };
  dom.window.eval([...read('panel.html').matchAll(/<script src="([^"]+)"/g)].map(m => read(m[1])).join('\n'));
  await wait();
  const d = dom.window.document;
  const tabs = [...d.querySelectorAll('.p-tab')];
  const shown = () => [...d.querySelectorAll('.p-body > .p-stack')].filter(p => !p.hidden).map(p => p.textContent).join('|');
  const box = n => d.querySelector(`[aria-label="${n} cutoff time"]`).closest('.p-platform');
  const said = () => d.querySelector('.p-said').textContent;
  const save = async (n, time) => {
    const [t] = box(n).querySelectorAll('input');
    t.value = time;
    [...box(n).querySelectorAll('button')].find(b => b.textContent === 'Save').click();
    await wait();
  };
  return Object.assign(me, { d, sent, asked, msgs, copied, tabs, session: v => heard.forEach(f => f({ kcAiDrive: { newValue: v } }, 'local')), shown, box, said, save, set: o => dom.window.chrome.storage.local.set(o), elsewhere: k => heard.forEach(f => f({ [k]: {} }, 'sync')) });
}

const heads = host => [...host.querySelectorAll('th')].map(c => c.textContent);
const rows = host => [...host.querySelectorAll('tbody tr')].map(r => ({ cls: r.className, cells: [...r.children].map(c => c.textContent) }));

// The order record line (D1800): Google is asked only from his press, Dispatch is told only after he allowed it.
async function orderRecordLine() {
  const waiting = { kcOrders: { meesho: { 11: { printed: 5 }, 12: { printed: 5 } } } };
  const none = await page({}); assert.doesNotMatch(none.shown(), /Order record/, 'nothing printed yet: no line');
  const p = await page(waiting), line = () => p.d.querySelector('.p-record'), allow = () => [...p.d.querySelectorAll('button')].find(b => b.textContent === 'Allow');
  assert.match(line().textContent, /^2 orders wait to be written\. Allow Google once/); const told = () => p.sent.filter(t => t === 'KC_RECORD_SEND').length; assert.deepStrictEqual([told(), p.google.length], [0, 0]);
  p.refuse = true; allow().click(); await wait();
  assert.match(p.said(), /Google was not allowed: .*not approve/); assert.ok(!allow().disabled); assert.strictEqual(told(), 0);
  p.refuse = false; allow().click(); await wait();
  assert.strictEqual(JSON.stringify(p.google), '[{"interactive":true},{"interactive":true}]'); assert.strictEqual(told(), 1); assert.match(p.said(), /Google is allowed/);
  // The account Chrome used does not own the sheet: Allow is back, and Chrome forgets that account before it asks again.
  p.set({ kcRecord: { held: [], why: require('../order-list.js').recordWhy('Google answered 404'), allowed: true } }); await wait();
  assert.match(line().textContent, /choose the Google account that owns the sheet/); allow().click(); await wait(); assert.strictEqual(JSON.stringify(p.google.slice(2)), '["forget",{"interactive":true}]'); assert.ok(!allow().disabled, 'the same wrong account again: he can press once more');
  p.set({ kcRecord: { held: [], why: '', allowed: true }, kcOrders: {} }); await wait();
  assert.strictEqual(line().textContent, 'Nothing waits to be written.'); assert.ok(line().classList.contains('p-state--yes')); assert.ok(!allow());
}

// The Check-ins tab: moved off the old Settings page. What is shown is what is saved, and nothing leads back there.
// The Tools tab's "Use Dispatch from your AI" card (R051): the press asks the browser permission first, then sends the switch; Stop sends it off with no permission asked.
async function aiCardTab() {
  const words = p => { p.tabs[4].click(); return p.shown(); };
  const off = await page({}, 'granted', {});
  off.tabs[4].click();
  assert.match(words(off), /Use Dispatch from your AI.*Ask your AI app \(like Claude\).*No AI app\? Dispatch works fully without it/);
  const press = (p, label) => { [...p.d.querySelectorAll('button')].find(b => b.textContent === label).click(); return wait(); };
  await press(off, 'Let my AI run Dispatch');
  assert.strictEqual(JSON.stringify(off.asked), '[{"permissions":["nativeMessaging"]}]');
  assert.strictEqual(JSON.stringify(off.msgs.filter(m => m.type === 'KC_AI_SET').map(m => m.on)), JSON.stringify([{ type: 'KC_AI_SET', on: true }].map(m => m.on)));
  const denied = await page({}, 'granted', {}, false);
  await press(denied, 'Let my AI run Dispatch');
  assert.deepStrictEqual(denied.msgs.filter(m => m.type === 'KC_AI_SET'), [], 'no permission, no switch');
  assert.match(words(denied), /Not turned on: the browser permission was not given/);
  const on = await page({}, 'granted', { kcAiDrive: { on: true, version: '0.1.2', apps: ['claude'] } });
  assert.match(words(on), /On — Kartaan Bridge found/); assert.doesNotMatch(words(on), /60 minutes/, 'the switch stays on until he turns it off (D2003)');
  assert.match(words(on), /Paste this into your AI app:.*Look at the Kartaan tools you have, tell me what you can do with Dispatch, and ask me what I want./);
  await press(on, 'Copy'); assert.strictEqual(JSON.stringify(on.copied), '["Look at the Kartaan tools you have, tell me what you can do with Dispatch, and ask me what I want."]'); assert.ok([...on.d.querySelectorAll('button')].some(b => b.textContent === 'Copied'));
  const none = await page({}, 'granted', { kcAiDrive: { on: true, version: '0.1.2', apps: [] } });
  assert.match(words(none), /but no AI app.*Download Claude: claude\.com\/download/); assert.doesNotMatch(words(none), /Paste this into/);
  const stuck = await page({}, 'granted', { kcAiDrive: { on: true, version: '0.1.2', apps: ['claude'] } }, true, true);
  await press(stuck, 'Copy'); assert.ok([...stuck.d.querySelectorAll('button')].some(b => b.textContent === 'Could not copy'), 'a copy that fails says so'); assert.deepStrictEqual(stuck.copied, []);
  await press(on, 'Stop');
  assert.deepStrictEqual(on.asked, []); assert.strictEqual(JSON.stringify(on.msgs.filter(m => m.type === 'KC_AI_SET').map(m => m.on)), JSON.stringify([{ type: 'KC_AI_SET', on: false }].map(m => m.on)));
  on.session({ on: false, problem: 'closed' }); await wait(); assert.match(words(on), /The Kartaan Bridge closed/); assert.ok([...on.d.querySelectorAll('button')].some(b => b.textContent === 'Let my AI run Dispatch'), 'the card redraws when the switch changes');
  const onMissing = await page({}, 'granted', { kcAiDrive: { on: true, problem: 'missing' } });
  assert.match(words(onMissing), /Install the Kartaan Bridge first/); assert.ok([...onMissing.d.querySelectorAll('button')].some(b => b.textContent === 'Stop'), 'on with no Bridge: the note and Stop');
  const missing = await page({}, 'granted', { kcAiDrive: { on: false, problem: 'missing' } });
  assert.match(words(missing), /Install the Kartaan Bridge first.*kartaan\.com\/bridge/);
  assert.deepStrictEqual([...missing.d.querySelectorAll('a')].filter(a => /bridge|claude/.test(a.href)).map(a => a.href + ' ' + a.rel), ['https://kartaan.com/bridge noopener', 'https://claude.com/download noopener']);
}

async function checkinsTab() {
  const fresh = {};
  const c = await page(fresh);
  const $ = (p, id) => p.d.getElementById(id);
  const type = (p, o) => { for (const [id, v] of Object.entries(o)) $(p, id)[typeof v === 'boolean' ? 'checked' : 'value'] = v; };
  const press = async (p, words) => { [...$(p, 'ciRead').closest('.p-two').querySelectorAll('button')].find(b => b.textContent === words).click(); await wait(); };
  const ticks = p => ['ciEnabled', 'ciFlipkart', 'ciMeesho', 'ciAmazon'].map(i => $(p, i).checked);
  const values = p => ['ciMin', 'ciMax', 'ciFrom', 'ciTo', 'ciUrlFlipkart', 'ciUrlMeesho', 'ciUrlAmazon'].map(i => $(p, i).value);
  assert.deepStrictEqual(ticks(c), [false, true, true, true], 'out of the box: off, all three portals');
  assert.deepStrictEqual(values(c), ['20', '60', '9', '21', '', '', '']);
  assert.deepStrictEqual([...$(c, 'ciFrom').options].filter((o, h) => [0, 9, 12, 21].includes(h)).map(o => o.textContent), ['12 midnight', '9 AM', '12 noon', '9 PM']);
  assert.ok($(c, 'ciRead').open, 'Read first is open while check-ins are off');
  assert.strictEqual($(c, 'ciLog').textContent, 'Nothing yet.');
  assert.strictEqual($(c, 'ciCount').textContent, '');
  assert.strictEqual($(c, 'ciNext').textContent, 'Check-ins are off.');
  assert.strictEqual($(c, 'ciCodeShort').textContent, '(Meesho not seen yet)');
  assert.match($(c, 'ciCode').textContent, /^Meesho: not seen yet/);
  assert.ok(!('kcCheckin' in fresh), 'looking at the tab saves nothing');

  await press(c, 'Do one round now');
  assert.strictEqual($(c, 'ciSaved').textContent, 'Switch check-ins on and Save first.');
  assert.ok(!c.sent.includes('CHECKIN_RUN_NOW') && !('kcCheckin' in fresh));

  type(c, { ciEnabled: true, ciAmazon: false, ciMin: '9999', ciMax: '5', ciFrom: '10', ciTo: '19',
    ciUrlFlipkart: ' https://seller.flipkart.com/x ', ciUrlMeesho: 'http://supplier.meesho.com/panel', ciUrlAmazon: 'https://evil.example/orders' });
  await press(c, 'Save');
  assert.deepStrictEqual(fresh.kcCheckin, { enabled: true, minGapMin: 10, maxGapMin: 720, fromHour: 10, toHour: 19,
    sites: { flipkart: true, meesho: true, amazon: false }, urls: { flipkart: 'https://seller.flipkart.com/x', meesho: '', amazon: '' } },
    'gaps kept to 10..720 and the right way round; only a secure address on that portal is kept');
  assert.deepStrictEqual(values(c), ['10', '720', '10', '19', 'https://seller.flipkart.com/x', '', ''], 'the tidied values are shown back');
  assert.strictEqual($(c, 'ciSaved').textContent, 'Saved.');
  assert.ok(c.sent.includes('CHECKIN_RESCHEDULE'));
  assert.strictEqual($(c, 'ciNext').textContent, 'No round scheduled yet — press Save.');
  type(c, { ciMin: '', ciMax: 'x' });
  await press(c, 'Do one round now');
  assert.deepStrictEqual([fresh.kcCheckin.minGapMin, fresh.kcCheckin.maxGapMin], [20, 60], 'blank falls to the usual gap');
  assert.ok(c.sent.includes('CHECKIN_RUN_NOW'));
  assert.match($(c, 'ciSaved').textContent, /^Running/);

  await c.set({ kcCheckinNext: Date.now() + 60000, kcMeeshoCode: 'abc' });
  await wait();
  assert.match($(c, 'ciNext').textContent, /^Next round: \S/);
  assert.strictEqual($(c, 'ciCodeShort').textContent, '(Meesho account picked up)');
  await c.set({ kcCheckin: { enabled: false } });
  await wait();
  assert.strictEqual($(c, 'ciEnabled').checked, false, 'a change saved elsewhere is drawn, so an older form cannot switch it back on');
  assert.strictEqual($(c, 'ciNext').textContent, 'Check-ins are off.');

  const now = Date.now(), min = 60 * 1000;
  await c.set({ kcCheckinLog: [
    { ts: now, site: 'Meesho', done: ['Orders', 'Pending'], reused: true, closed: ['a pop-up'] },
    { ts: now - 1, site: 'flipkart', acceptStart: 'all' }, { ts: now - 2, acceptStart: 3 }, { ts: now - 3, acceptNote: 'no SKUs ticked' },
    { ts: now - 4, idleNote: 'you were busy', idleSkipped: true }, { ts: now - 5, roundError: '<img src=x>' }, { ts: now - 6, skipped: true },
    { ts: now - 7, onItAlready: true }, { ts: now - 8, resumed: true, done: [], stoppedAt: 'On Hold' }, { ts: now - 9, resumed: true, done: ['Orders'] },
    { ts: now - 10, signedOut: true, page: 'Login', at: 'https://x' }, { ts: now - 11, failed: true }, { ts: now - 12, timedOut: true },
    { ts: now - 20 * min, stoppedAt: 'Pending' },
    { ts: now - 16 * 24 * 60 * min, site: 'TOO-OLD' }] });
  await wait();
  const table = $(c, 'ciLog');
  assert.deepStrictEqual(heads(table), ['Date', 'Time', 'Portal', 'What it did', 'How it went']);
  const got = rows(table);
  assert.strictEqual(got.length, 14, 'older than 15 days is not shown');
  assert.deepStrictEqual(got[0].cells.slice(2), ['Meesho', 'Orders → Pending', 'in your own tab · closed on the way: a pop-up']);
  assert.deepStrictEqual(got.slice(1, 5).map(r => r.cells.slice(2)), [['Flipkart', 'started accepting', 'every order that qualifies'],
    ['—', 'started accepting', 'up to 3 order(s)'], ['—', 'accepting', 'no SKUs ticked'], ['—', 'waited', 'you were busy']]);
  assert.deepStrictEqual(got.slice(5, 13).map(r => r.cells[3]), ['—', 'skipped', 'skipped', 'nothing', 'Orders', '—', '—', '—']);
  assert.match(got[5].cells[4], /^the round hit a problem: <img/);
  assert.match(got[8].cells[4], /carried on \(stopped at "On Hold"\)/);
  assert.match(got[10].cells[4], /^NEEDS SIGNING IN.*page: Login — https:\/\/x$/);
  assert.match(got[13].cells[4], /^stopped: could not find "Pending"/);
  assert.deepStrictEqual(got.map(r => r.cls).filter(Boolean).length, 6, 'problem rows are marked');
  assert.strictEqual(table.querySelector('img'), null, 'words off a seller page are text, never markup');
  assert.strictEqual($(c, 'ciCount').textContent, '2 rounds in the last 15 days');
  await c.set({ kcCheckinLog: [{ ts: now, site: 'Amazon', done: [] }] });
  await wait();
  assert.strictEqual($(c, 'ciCount').textContent, '1 round in the last 15 days');
  c.elsewhere('kcCheckinLog');
  await press(c, 'Clear this list');
  assert.ok(!('kcCheckinLog' in fresh));
  assert.strictEqual($(c, 'ciLog').textContent, 'Nothing yet.');

  const kept = await page({ kcCheckin: { enabled: true, minGapMin: 30, maxGapMin: 45, fromHour: 8, toHour: 22, sites: { amazon: false } } });
  assert.deepStrictEqual(ticks(kept), [true, true, true, false], 'what was saved before is shown as it was');
  assert.deepStrictEqual(values(kept).slice(0, 4), ['30', '45', '8', '22']);
  assert.ok(!$(kept, 'ciRead').open, 'Read first is folded once check-ins are on');

  // Addresses he typed on the old page are shown and survive a Save, for all three portals.
  const urls = { flipkart: 'https://seller.flipkart.com/a', meesho: 'https://supplier.meesho.com/b', amazon: 'https://sellercentral.amazon.in/c' };
  const store3 = { kcCheckin: { enabled: true, urls } };
  const typed = await page(store3);
  assert.deepStrictEqual(values(typed).slice(4), Object.values(urls));
  await press(typed, 'Save');
  assert.deepStrictEqual(store3.kcCheckin.urls, urls);
  assert.ok(!/page:/.test(got[13].cells[4]), 'no page words when the round named no page');

  // The old Settings page is gone, and nothing on the panel leads to it.
  assert.ok(![...c.d.querySelectorAll('button')].some(b => b.textContent === 'Settings'));
  assert.ok(!('options_ui' in JSON.parse(read('manifest.json'))));
  for (const f of ['options.html', 'options.js']) assert.ok(!fs.existsSync(path.join(__dirname, '..', f)), f);
  assert.deepStrictEqual([...c.d.querySelectorAll('.p-body > p a')].map(a => a.textContent), ['Manual', 'kartaan.com']);

  // The tab and the part that does the rounds must agree on the saved name and on what "nothing saved" means.
  const defaults = f => new Function('return ' + read(f).match(/const CHECKIN_DEFAULTS = (\{[\s\S]*?\n\});/)[1])();
  assert.deepStrictEqual(defaults('panel-checkins.js'), defaults('background.js'));
  for (const f of ['panel-checkins.js', 'background.js']) assert.match(read(f), /^const CHECKIN_KEY\s*= 'kcCheckin';/m);
}

// The last print runs, as a table too.
async function printRuns() {
  const now = Date.now();
  const p = await page({ kcPrintLog: [{ ts: now, p: 'meesho', text: 'Did not answer', bridge: 'no answer' }, { ts: now - 1, p: 'flipkart', text: '7 labels', bridge: 'ok' }, { ts: now - 2, p: 'amazon', text: '<b>x</b>' }] });
  const table = p.d.querySelector('.p-body > .p-stack:not([hidden]) .p-tablebox');
  assert.deepStrictEqual(heads(table), ['Date', 'Time', 'Platform', 'What happened']);
  assert.deepStrictEqual(rows(table).map(r => [r.cls, ...r.cells.slice(2)]), [['bad', 'Meesho', 'Did not answer'], ['', 'Flipkart', '7 labels'], ['', 'Amazon', '<b>x</b>']]);
  assert.match((await page({})).shown(), /Nothing has printed yet\./);
  // Status says who waits for whom, and nothing when nobody does (R1059).
  const w = (await page({ kcPrintRun_meesho: { waitsFor: 'the check-in to end its step' }, kcCheckinWaitsPrint: { words: 'the Meesho print' } })).d.body.textContent;
  assert.match(w, /WaitingMeesho print waits for the check-in to end its step/); assert.match(w, /WaitingCheck-in round waits for the Meesho print/);
  assert.doesNotMatch((await page({})).d.body.textContent, /print waits for|round waits for/);
}

// The answer card (R975, D1843): there only while a print waits for his answer, first on Printing, and it goes by itself.
async function printAnswers() {
  const at = 1765000000001, paper = Date.now();
  assert.doesNotMatch((await page({ kcPrintRun_meesho: { state: 'waiting', at } })).shown(), /Did you get/);
  const p = await page({ kcPrintAsks_flipkart: [{ at, paper, n: 1 }], kcPrintAsks_meesho: [{ at, n: 12 }] });
  const cards = () => [...p.d.querySelectorAll('.p-body > .p-stack:not([hidden]) .p-card')], card = () => cards()[0];
  const boxes = () => { const c = [...card().querySelector('.p-ask').children].slice(3), r = []; for (let i = 0; i < c.length; i += 3) r.push(c.slice(i, i + 3)); return r; }, press = (i, t) => boxes()[i].find(b => b.textContent === t);
  assert.deepStrictEqual([...card().querySelector('.p-ask').children].slice(0, 3).map(h => h.textContent), ['Platform', 'Got them', 'Did not']);
  assert.match(card().textContent, /^Did you get them\?/);
  assert.strictEqual(boxes()[0][0].textContent, 'Meesho12 labels'); assert.deepStrictEqual(boxes()[0].slice(1).map(b => b.textContent), ['Yes', 'No']);
  assert.strictEqual(boxes()[1][0].textContent, 'Flipkart1 label · Yes also marks them RTD, as today');
  const sentBefore = p.msgs.length; let reply; p.hold = done => { reply = done; };
  press(0, 'Yes').click(); press(0, 'No').click(); await wait(); assert.strictEqual(p.msgs.length, sentBefore + 1);
  const { type, platform, print, got } = p.msgs[p.msgs.length - 1];
  assert.deepStrictEqual([type, platform, print, got], ['KC_PRINT_ANSWER', 'meesho', String(at), true]);
  assert.ok(press(0, 'No').disabled && !press(1, 'No').disabled, 'one answer at a time per print');
  await p.set({ kcPrintLog: [] }); await wait(); assert.ok(press(0, 'Yes').disabled, 'a redraw does not let him press twice');
  reply({ ok: false, reason: 'could not record it' }); await wait(); assert.match(card().textContent, /Meesho: could not record it/); assert.doesNotMatch(card().textContent, /Invalid/); assert.ok(!press(0, 'No').disabled);
  press(0, 'No').click(); assert.strictEqual(p.msgs[p.msgs.length - 1].got, false); reply({ ok: true });
  await p.set({ kcPrintAsks_meesho: null }); await wait(); assert.strictEqual(boxes().length, 1); assert.match(p.shown(), /Meesho: not marked as printed\./);
  press(0, 'Yes').click(); reply({ ok: true, said: 'Mark RTD pressed on 1 of 1 order(s).' }); await p.set({ kcPrintAsks_flipkart: null }); await wait();
  assert.doesNotMatch(p.shown(), /Did you get/); assert.match(p.shown(), /Flipkart: marked as printed\. Mark RTD pressed on 1 of 1/);
  // The worker stopped midway: the question is gone, and what is known is still said.
  await p.set({ kcPrintAsks_flipkart: [{ at, paper, n: 1 }] }); await wait(); press(0, 'Yes').click(); await p.set({ kcPrintAsks_flipkart: null }); await wait(); reply(undefined); await wait();
  assert.match(p.shown(), /Flipkart: Dispatch did not finish\. See "What the last runs did"/);
}

// The Accepting tab: what is shown is what is saved, a bad number falls to the safe value, and nothing is hidden.
async function acceptingTab() {
  const fresh = {};
  const a = await page(fresh);
  const $ = (p, id) => p.d.getElementById(id);
  const values = p => ['autoEnabled', 'autoFlipkart', 'autoMeesho', 'autoOnlyTicked', 'autoBreached'].map(i => $(p, i).checked)
    .concat(['autoDaysMeesho', 'autoDaysFlipkart', 'autoMax', 'autoMaxDay'].map(i => $(p, i).value));
  assert.deepStrictEqual(values(a), [false, false, false, true, true, '1', '1', '', ''], 'out of the box: off, no portal, only ticked, 1 day on each portal');
  assert.ok($(a, 'autoRead').open, 'Read first is open while accepting is off');
  assert.strictEqual($(a, 'acceptLog').textContent, 'Nothing yet.');
  assert.strictEqual($(a, 'acceptCount').textContent, '');
  assert.strictEqual($(a, 'autoCounts').textContent, 'Flipkart 0 tickedMeesho 0 ticked');
  assert.strictEqual($(a, 'autoWarn').textContent, '');
  assert.ok(!('kcAutoAccept' in fresh), 'looking at the tab saves nothing');

  const press = async (p, words) => { [...p.d.getElementById('autoRead').closest('.p-two').querySelectorAll('button')].find(b => b.textContent === words).click(); await wait(); };
  const type = (p, o) => { for (const [id, v] of Object.entries(o)) $(p, id)[typeof v === 'boolean' ? 'checked' : 'value'] = v; };
  await press(a, 'Save');
  assert.deepStrictEqual(fresh.kcAutoAccept, { enabled: false, sites: { flipkart: false, meesho: false }, onlyTickedSkus: true, includeBreached: true, dueWithinDays: 1, dueDays: { meesho: 1, flipkart: 1 }, maxPerRound: null, maxPerDay: null });
  assert.strictEqual($(a, 'autoSaved').textContent, 'Saved — accepting is off.');

  type(a, { autoEnabled: true, autoFlipkart: true, autoDaysMeesho: '99', autoDaysFlipkart: '2.5', autoMax: '900', autoMaxDay: '5000' });
  await press(a, 'Save');
  assert.deepStrictEqual(fresh.kcAutoAccept, { enabled: true, sites: { flipkart: true, meesho: false }, onlyTickedSkus: true, includeBreached: true, dueWithinDays: 1, dueDays: { meesho: 30, flipkart: 2 }, maxPerRound: 500, maxPerDay: 2000 });
  assert.deepStrictEqual(values(a).slice(5), ['30', '2', '500', '2000'], 'the tidied values are shown back');
  assert.match($(a, 'autoSaved').textContent, /check-ins are switched off/);
  assert.match($(a, 'autoWarn').textContent, /nothing will be accepted/, 'on with nothing ticked says so on the tab');

  fresh.kcCheckin = { enabled: true };
  type(a, { autoMeesho: true, autoDaysMeesho: '3', autoDaysFlipkart: '0', autoMax: '-3', autoMaxDay: '', autoBreached: false });
  await press(a, 'Save');
  assert.deepStrictEqual(fresh.kcAutoAccept, { enabled: true, sites: { flipkart: true, meesho: true }, onlyTickedSkus: true, includeBreached: false, dueWithinDays: 1, dueDays: { meesho: 3, flipkart: 0 }, maxPerRound: null, maxPerDay: null });
  assert.match($(a, 'autoSaved').textContent, /Now tick your SKUs.*nothing will be accepted/);
  type(a, { autoOnlyTicked: false, autoDaysMeesho: 'x', autoDaysFlipkart: '-1' });
  await press(a, 'Save');
  assert.strictEqual(fresh.kcAutoAccept.onlyTickedSkus, false);
  assert.deepStrictEqual(fresh.kcAutoAccept.dueDays, { meesho: 1, flipkart: 1 }, 'nonsense or below 0 = 1');
  assert.strictEqual($(a, 'autoSaved').textContent, 'Saved. Warning: it may accept ANY SKU.');

  await a.set({ kcOrdersFilter: { accept: ['a', 'b'], meeshoAccept: ['c'] } });
  await wait();
  assert.strictEqual($(a, 'autoCounts').textContent, 'Flipkart 2 tickedMeesho 1 ticked', 'ticks made on the portal page show up');

  const now = Date.now();
  await a.set({ kcAcceptLog: [
    { ts: now, portal: 'meesho', sku: 'RJ-1', due: '9 Dec' },
    { ts: now - 1000, portal: 'flipkart', accepted: 12 },
    { ts: now - 2000, portal: 'flipkart', finished: true, done: 12, failed: 1 },
    { ts: now - 3000, portal: 'meesho', finished: true, done: 1 },
    { ts: now - 16 * 24 * 60 * 60 * 1000, portal: 'meesho', sku: 'TOO-OLD' }] });
  await wait();
  const table = $(a, 'acceptLog');
  assert.deepStrictEqual(heads(table), ['Date', 'Time', 'Portal', 'SKU', 'Due', 'Result']);
  const got = rows(table);
  assert.strictEqual(got.length, 4, 'older than 15 days is not shown');
  assert.deepStrictEqual(got.map(r => r.cells.slice(2)), [
    ['Meesho', 'RJ-1', '9 Dec', 'accepted'], ['Flipkart', 'an order', '—', 'accepted 12 orders'],
    ['Flipkart', '—', '—', 'finished: 12 order(s) accepted, 1 attempt(s) did not go through'],
    ['Meesho', '—', '—', 'finished: 1 order(s) accepted, 0 attempt(s) did not go through']], 'a run summary names no SKU and no date');
  assert.ok(got[0].cells[0] && got.slice(1).every(r => r.cells[0] === ''), 'the date is written once per day');
  assert.ok(got.every(r => /\d/.test(r.cells[1])), 'every row has its time');
  assert.deepStrictEqual(got.map(r => r.cls), ['', '', 'bad', ''], 'a run with a failed press is marked');
  assert.ok(table.querySelector('.p-table--accept'));
  assert.strictEqual($(a, 'acceptCount').textContent, '13 orders in the last 15 days');
  await a.set({ kcAcceptLog: [{ ts: now, portal: 'meesho', sku: '<img src=x>' }] });
  await wait();
  assert.strictEqual($(a, 'acceptLog').querySelector('img'), null, 'a SKU name is shown as text, never as markup');
  assert.strictEqual($(a, 'acceptCount').textContent, '1 order in the last 15 days');
  fresh.kcAcceptLog = [];
  a.elsewhere('kcAcceptLog');
  await wait();
  assert.strictEqual($(a, 'acceptCount').textContent, '1 order in the last 15 days', 'only a change in local storage redraws');
  await press(a, 'Clear this list');
  assert.ok(!('kcAcceptLog' in fresh));
  assert.strictEqual($(a, 'acceptLog').textContent, 'Nothing yet.');

  const both = { kcAutoAccept: { enabled: true, sites: { meesho: true } } };
  const one = await page(both);
  await one.set({ kcAutoAccept: { enabled: false, sites: { meesho: true } } });  await wait();
  assert.strictEqual($(one, 'autoEnabled').checked, false, 'a change saved elsewhere is drawn');
  type(one, { autoMaxDay: '40' });
  await press(one, 'Save');
  assert.strictEqual(both.kcAutoAccept.enabled, false, 'an older form cannot switch accepting back on');
  const keptSaved = { kcAutoAccept: { enabled: true, sites: { meesho: true }, dueWithinDays: 3, maxPerDay: 40, includeBreached: false } }, kept = await page(keptSaved);
  assert.deepStrictEqual(values(kept), [true, false, true, true, false, '3', '3', '', '40'], 'what was saved before is shown as it was: the older single number on both portals (R973)');
  type(kept, { autoDaysFlipkart: '1' }); await press(kept, 'Save');
  assert.deepStrictEqual(keptSaved.kcAutoAccept.dueDays, { meesho: 3, flipkart: 1 }); assert.strictEqual(keptSaved.kcAutoAccept.dueWithinDays, 3, 'the older number stays, for 1.8.20 and as a fallback');
  const mixed = await page({ kcAutoAccept: { dueWithinDays: 2, dueDays: { meesho: 5 } } });
  assert.deepStrictEqual(values(mixed).slice(5, 7), ['5', '2'], 'a portal with no number of its own shows the older one');
  assert.ok(!$(kept, 'autoRead').open, 'Read first is folded once accepting is on');
  const fk = await page({ kcAutoAccept: { enabled: true, sites: { flipkart: true } } });
  assert.deepStrictEqual(values(fk).slice(1, 3), [true, false]);

  // The panel and the part that accepts must agree on the saved name and on what "nothing saved" means: off.
  const defaults = f => new Function('return ' + read(f).match(/const AUTO_DEFAULTS = (\{[\s\S]*?\n\});/)[1])();
  assert.deepStrictEqual(defaults('panel-accept.js'), { enabled: false, sites: { flipkart: false, meesho: false }, onlyTickedSkus: true, dueWithinDays: 1, includeBreached: true, maxPerRound: null, maxPerDay: null });
  assert.deepStrictEqual(defaults('background.js'), defaults('panel-accept.js'));
  for (const f of ['panel-accept.js', 'background.js']) assert.match(read(f), /^const AUTO_KEY\s*= 'kcAutoAccept';/m);
}

(async () => {
  const saved = { kcCutoff: { meesho: { time: '17:00', remindMin: 30 } }, kcPrintTimes: { flipkart: { times: ['09:00'] } } };
  const p = await page(saved);
  assert.deepStrictEqual(p.tabs.map(t => t.textContent), ['Today', 'Printing', 'Accepting', 'Check-ins', 'Tools']);
  const on = () => p.tabs.filter(t => t.getAttribute('aria-selected') === 'true').map(t => t.textContent).join();
  assert.strictEqual(on(), 'Printing');
  assert.match(p.shown(), /Printing, by platform.*What the last runs did/);
  assert.ok(!/ⓘ Cutoff|At each print time|The cutoff is the time|Shown after "KD"/.test(p.shown()), 'D2100: no explanation stays on the page, each is behind an (i)');
  for (const [i, words] of [[0, /Status.*Label Cropper/], [2, /Let it accept orders for me.*What it accepted for you/], [3, /Portal check-ins.*What the rounds did/], [4, /Copy product details/]]) {
    p.tabs[i].click(); assert.match(p.shown(), words); assert.doesNotMatch(p.shown(), /Printing, by platform/); assert.strictEqual(on(), p.tabs[i].textContent);
  }
  // D2100: on the Tools tab a description is hidden until its (i) is pressed
  { p.tabs[4].click(); const tile = [...p.d.querySelectorAll('.p-platform')].find(t => /Copy product details/.test(t.textContent)), note = tile.querySelector('.p-note'), i = tile.querySelector('.p-platform-name button');
    assert.ok(note.hidden && i.textContent === 'ⓘ'); i.click(); assert.ok(!note.hidden); i.click(); assert.ok(note.hidden);
    const ai = [...p.d.querySelectorAll('.p-platform')].find(t => /Use Dispatch from your AI/.test(t.textContent)), list = ai.querySelector('ul'); assert.ok(list.hidden, 'the intro of the MCP card is behind its (i)'); }
  const dot = () => p.tabs[1].classList.contains('p-tab--dot');
  assert.ok(dot(), 'a platform with print times and no cutoff marks the Printing tab');
  assert.match(p.box('Flipkart').textContent, /Print timesAdd09:00/);
  // D2095: no "Test:" buttons; every platform box has just Print now, and it asks for all.
  assert.doesNotMatch(p.shown(), /Test: /); for (const n of ['Meesho', 'Flipkart', 'Amazon']) assert.deepStrictEqual([...p.box(n).querySelectorAll('.a button')].map(b => b.textContent), ['Print now']);
  { const before = p.msgs.length; [...p.box('Meesho').querySelectorAll('button')].find(b => b.textContent === 'Print now').click();
    assert.deepStrictEqual(p.msgs.slice(before).map(m => [m.type, m.platform, m.only]), [['KC_PRINT_NOW', 'meesho', undefined]]); }
  // D2085: one yellow box per stopped platform at the top, its Print now is the platform box's, and it goes with the stop.
  assert.strictEqual(p.d.querySelectorAll('.p-stop').length, 0, 'no stop, no box');
  await p.set({ kcPrintStop: { meesho: { at: 1, text: 'Labels were not made: it broke. Nothing was printed.', when: 1, tries: 1, retrying: true } } }); await wait();
  { const b = p.d.querySelectorAll('.p-stop'); assert.strictEqual(b.length, 1); assert.match(b[0].textContent, /Meesho stopped.*Labels were not made: it broke\. Nothing was printed\./);
    const before = p.msgs.length; [...b[0].querySelectorAll('button')].find(x => x.textContent === 'Print now').click();
    assert.deepStrictEqual(p.msgs.slice(before).map(m => [m.type, m.platform, m.only]), [['KC_PRINT_NOW', 'meesho', undefined]]); }
  await p.set({ kcPrintStop: {} }); await wait(); assert.strictEqual(p.d.querySelectorAll('.p-stop').length, 0, 'the box goes with the stop');
  const values = n => [p.box(n).querySelector('input').value];
  assert.deepStrictEqual(values('Meesho'), ['17:00'], 'a saved cutoff (an old one with minutes too) is shown, not hidden');
  assert.deepStrictEqual(values('Amazon'), ['']);
  await p.save('Flipkart', '16:00', '20');
  assert.deepStrictEqual(saved.kcCutoff.flipkart, { time: '16:00' });
  assert.strictEqual(p.said(), 'Flipkart: cutoff saved.');
  assert.ok(!dot());
  const type = (n, i, v) => { const b = p.box(n).querySelectorAll('input')[i]; b.value = v; b.dispatchEvent(new b.ownerDocument.defaultView.Event('input')); };
  type('Meesho', 0, '18:00');
  await p.save('Flipkart', '16:00', '20');
  assert.deepStrictEqual(values('Meesho'), ['18:00'], 'typed and unsaved values stay when the boxes are drawn again');
  await p.save('Meesho', '17:00', '30');
  assert.deepStrictEqual(values('Meesho'), ['17:00']);
  await p.save('Flipkart', '', '');
  assert.deepStrictEqual(Object.keys(saved.kcCutoff), ['meesho'], 'emptying both removes only that cutoff');
  assert.strictEqual(p.said(), 'Flipkart: cutoff removed.');
  await p.save('Amazon', '', '');
  assert.strictEqual(p.said(), 'Amazon: Pick a time first.');
  // R944 (his picture, D2067): the cutoff in words beside its box; 00:00 to 05:59 is asked on the first Save and saved on the second
  assert.match(p.box('Meesho').textContent, /Cutoff ⓘSave= 17:00, in the evening/);
  for (const [t, words] of [['00:00', 'at midnight'], ['02:00', 'at night'], ['09:30', 'in the morning'], ['12:00', 'at noon'], ['14:00', 'in the afternoon'], ['', '']]) { type('Amazon', 0, t); assert.strictEqual(p.box('Amazon').querySelector('.wd').textContent, t ? '= ' + t + ', ' + words : '', t); }
  await p.save('Meesho', '02:00', '30');
  assert.strictEqual(p.said(), 'Meesho: 02:00 is at night. If you meant the afternoon, pick 02:00 PM. To keep 02:00 at night, press Save again.'); assert.strictEqual(saved.kcCutoff.meesho.time, '17:00', 'not saved on the first press');
  await p.save('Meesho', '02:00', '30'); assert.strictEqual(saved.kcCutoff.meesho.time, '02:00'); assert.strictEqual(p.said(), 'Meesho: cutoff saved.');
  await p.save('Meesho', '02:00', '10'); assert.strictEqual(saved.kcCutoff.meesho.time, '02:00', 'the night time already saved is not asked again'); assert.strictEqual(p.said(), 'Meesho: cutoff saved.');
  await p.save('Meesho', '14:00', '10'); await p.save('Meesho', '02:00', '10'); assert.strictEqual(saved.kcCutoff.meesho.time, '14:00', 'changed away and back: asked again'); assert.match(p.said(), /^Meesho: 02:00 is at night\./);
  await p.save('Meesho', '17:00', '30');
  await p.save('Flipkart', '00:00', '5'); assert.match(p.said(), /^Flipkart: 00:00 is at midnight\. If you meant noon, pick 12:00 PM\. To keep 00:00 at midnight, press Save again\.$/); assert.ok(!saved.kcCutoff.flipkart);
  await p.save('Flipkart', '00:30', '5'); assert.strictEqual(p.said(), 'Flipkart: 00:30 is at night. If you meant the afternoon, pick 12:30 PM. To keep 00:30 at night, press Save again.');
  await p.save('Flipkart', '12:00', '5'); assert.strictEqual(saved.kcCutoff.flipkart.time, '12:00', 'noon is saved on the first press');
  // R967 (his picture, D2067): Mark RTD's choice only on the Flipkart box, after the labels are confirmed by default, the warning only behind the (i), shown on a press (D2079)
  { const pop = p.d.querySelector('.pop'), i = [...p.box('Flipkart').querySelectorAll('.p-label')].find(l => /^Mark RTD/.test(l.textContent)).querySelector('button');
    assert.ok(pop.hidden && !/Straight after printing: Flipkart is told/.test(p.box('Flipkart').textContent)); i.click(); assert.ok(!pop.hidden); assert.match(pop.textContent, /Straight after printing: Flipkart is told the orders are ready even if the printer jammed or a label was missed\./); i.click(); assert.ok(pop.hidden); }
  const rtd = () => [...p.box('Flipkart').querySelectorAll('input[type=radio]')];
  assert.deepStrictEqual(rtd().map(r => r.checked), [true, false]); assert.ok(!p.box('Meesho').querySelector('input[type=radio]') && !p.box('Amazon').querySelector('input[type=radio]'));
  assert.match(p.box('Flipkart').textContent, /Mark RTD ⓘ after I confirm I got the labels straight after printing/);
  rtd()[1].checked = true; rtd()[1].dispatchEvent(new p.d.defaultView.Event('change')); await wait();
  assert.strictEqual(saved.kcPrintTimes.flipkart.rtd, 'print'); assert.deepStrictEqual(saved.kcPrintTimes.flipkart.times, ['09:00'], 'the print times stay'); assert.strictEqual(p.said(), 'Flipkart: Mark RTD is now pressed straight after printing.');
  assert.deepStrictEqual(rtd().map(r => r.checked), [false, true], 'read back after a redraw');
  rtd()[0].checked = true; rtd()[0].dispatchEvent(new p.d.defaultView.Event('change')); await wait();
  assert.strictEqual(saved.kcPrintTimes.flipkart.rtd, 'yes'); assert.strictEqual(p.said(), 'Flipkart: Mark RTD is now pressed after you confirm you got the labels.');
  // D2094 + D2100: with no name the Printing card has the box and Save; once saved the box is gone from Printing and the name with Change is on the Tools tab; empty removes it
  { const bn = () => p.d.querySelector('[aria-label="Business name"]'), bs = () => bn().closest('.p-row').querySelector('button');
    bn().value = ' Shop A '; bs().click(); await wait(); assert.strictEqual(saved.kcBusiness, 'Shop A'); assert.strictEqual(p.said(), 'Business name saved.');
    const card = () => [...p.d.querySelectorAll('.p-card')].find(c => /^Business name/.test(c.textContent));
    assert.strictEqual(bn(), null, 'no business-name box on the Printing tab once saved'); assert.ok(!/Business name/.test(p.shown().split('Tools')[0]) || card());
    assert.match(card().textContent, /Business nameShop AChangeⓘ/); [...card().querySelectorAll('button')].find(b => b.textContent === 'Change').click();
    assert.strictEqual(bn().value, 'Shop A'); bn().value = ''; bs().click(); await wait(); assert.ok(!('kcBusiness' in saved)); assert.strictEqual(bn().maxLength, 40); assert.ok(!card() || bn(), 'the name card is gone, the Printing box is back'); }
  // R943 D15 (his picture, D2041) + D2087: the Amazon settings sit only in the Amazon box; Save keeps all three, a wrong one is said and not kept; due within is 1 when empty
  const am = p.box('Amazon'), q = k => p.box('Amazon').querySelector('[aria-label="' + k + '"]'), W = 'Amazon lowest weight in grams', K = 'Amazon saved package name', Dw = 'Amazon labels for orders due within this many days';
  assert.ok(!p.box('Meesho').querySelector('[aria-label="' + W + '"]') && !p.box('Flipkart').querySelector('[aria-label="' + Dw + '"]'));
  assert.deepStrictEqual([q(W).value, q(K).value, q(Dw).value], ['', '', '1']); assert.match(am.textContent, /Lowest weightgSaved packageDue within ⓘSave/);
  const amSave = async (g, k, d) => { q(W).value = g; q(K).value = k; q(Dw).value = d; [...p.box('Amazon').querySelectorAll('button')].filter(b => b.textContent === 'Save')[1].click(); await wait(); };
  await amSave('65', ' Box A ', '2'); assert.deepStrictEqual(saved.kcAmazon, { grams: 65, pack: 'Box A', due: 2 }); assert.strictEqual(p.said(), 'Amazon: settings saved.');
  assert.deepStrictEqual([q(W).value, q(K).value, q(Dw).value], ['65', 'Box A', '2']);
  await amSave('0', '', '2'); assert.strictEqual(p.said(), 'Amazon: Lowest weight: a whole number of grams, 1 to 30000, or empty.'); assert.strictEqual(saved.kcAmazon.grams, 65);
  await amSave('65', 'Box A', '31'); assert.strictEqual(p.said(), 'Amazon: Due within: a whole number of days, 0 to 30.'); assert.strictEqual(saved.kcAmazon.due, 2);
  await amSave('', '', ''); assert.deepStrictEqual(saved.kcAmazon, { grams: null, pack: '', due: 1 }, 'emptied = keep what Amazon shows, due within 1');
  await acceptingTab();
  await aiCardTab();
  await checkinsTab();
  await printRuns();
  await printAnswers();
  await orderRecordLine();

  const { drift } = require('./drift.js');
  const live = body => async () => ({ ok: true, status: 200, text: async () => body });
  assert.deepStrictEqual(await drift(() => 'a\r\nb', live('a\nb')), []);
  assert.strictEqual((await drift(() => 'old', live('new'))).filter(x => /is not the live one/.test(x)).length, 2);
  assert.match((await drift(() => '', async () => ({ ok: false, status: 404 })))[0], /could not read https.*HTTP 404/);
  assert.match((await drift(() => { throw new Error('ENOENT'); }, live('')))[0], /could not read "from-the-erp\/tokens.css": ENOENT/);
  console.log('panel page checks passed');
})().catch(e => { console.error(e); process.exit(1); });
