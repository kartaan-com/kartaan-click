// The panel page itself, drawn with a stand-in browser: the five tabs, the cutoff boxes, the Accepting tab and the drift check.
// Run: KC_JSDOM=<folder holding jsdom> node tools/test-panel-page.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.KC_JSDOM ? path.join(process.env.KC_JSDOM, 'node_modules', 'jsdom') : 'jsdom');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const wait = () => new Promise(r => setTimeout(r, 20));

async function page(saved, level = 'granted') {
  const dom = new JSDOM(read('panel.html').replace(/<script[^>]*><\/script>/g, ''), { runScripts: 'outside-only' });
  const heard = [];
  const changed = o => heard.forEach(f => f(Object.fromEntries(Object.keys(o).map(k => [k, {}])), 'local'));
  dom.window.chrome = {
    runtime: { getManifest: () => ({ version: '9' }), sendMessage() {}, openOptionsPage() {} },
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
  const save = async (n, time, min) => {
    const [t, m] = box(n).querySelectorAll('input');
    t.value = time; m.value = min;
    [...box(n).querySelectorAll('button')].find(b => b.textContent === 'Save').click();
    await wait();
  };
  return { d, tabs, shown, box, said, save, set: o => dom.window.chrome.storage.local.set(o), elsewhere: k => heard.forEach(f => f({ [k]: {} }, 'sync')) };
}

// The Accepting tab: what is shown is what is saved, a bad number falls to the safe value, and nothing is hidden.
async function acceptingTab() {
  const fresh = {};
  const a = await page(fresh);
  const $ = (p, id) => p.d.getElementById(id);
  const values = p => ['autoEnabled', 'autoFlipkart', 'autoMeesho', 'autoOnlyTicked', 'autoBreached'].map(i => $(p, i).checked)
    .concat(['autoDays', 'autoMax', 'autoMaxDay'].map(i => $(p, i).value));
  assert.deepStrictEqual(values(a), [false, false, false, true, true, '1', '', ''], 'out of the box: off, no portal, only ticked');
  assert.ok($(a, 'autoRead').open, 'Read first is open while accepting is off');
  assert.strictEqual($(a, 'acceptLog').textContent, 'Nothing yet.');
  assert.strictEqual($(a, 'acceptCount').textContent, '');
  assert.strictEqual($(a, 'autoCounts').textContent, 'Flipkart 0 tickedMeesho 0 ticked');
  assert.strictEqual($(a, 'autoWarn').textContent, '');
  assert.ok(!('kcAutoAccept' in fresh), 'looking at the tab saves nothing');

  const press = async (p, words) => { [...p.d.querySelectorAll('.p-two button')].find(b => b.textContent === words).click(); await wait(); };
  const type = (p, o) => { for (const [id, v] of Object.entries(o)) $(p, id)[typeof v === 'boolean' ? 'checked' : 'value'] = v; };
  await press(a, 'Save');
  assert.deepStrictEqual(fresh.kcAutoAccept, { enabled: false, sites: { flipkart: false, meesho: false }, onlyTickedSkus: true, includeBreached: true, dueWithinDays: 1, maxPerRound: null, maxPerDay: null });
  assert.strictEqual($(a, 'autoSaved').textContent, 'Saved — accepting is off.');

  type(a, { autoEnabled: true, autoFlipkart: true, autoDays: '99', autoMax: '900', autoMaxDay: '5000' });
  await press(a, 'Save');
  assert.deepStrictEqual(fresh.kcAutoAccept, { enabled: true, sites: { flipkart: true, meesho: false }, onlyTickedSkus: true, includeBreached: true, dueWithinDays: 30, maxPerRound: 500, maxPerDay: 2000 });
  assert.deepStrictEqual(values(a).slice(5), ['30', '500', '2000'], 'the tidied values are shown back');
  assert.match($(a, 'autoSaved').textContent, /check-ins are switched off/);
  assert.match($(a, 'autoWarn').textContent, /nothing will be accepted/, 'on with nothing ticked says so on the tab');

  fresh.kcCheckin = { enabled: true };
  type(a, { autoMeesho: true, autoDays: '0', autoMax: '-3', autoMaxDay: '', autoBreached: false });
  await press(a, 'Save');
  assert.deepStrictEqual(fresh.kcAutoAccept, { enabled: true, sites: { flipkart: true, meesho: true }, onlyTickedSkus: true, includeBreached: false, dueWithinDays: 0, maxPerRound: null, maxPerDay: null });
  assert.match($(a, 'autoSaved').textContent, /Now tick your SKUs.*nothing will be accepted/);
  type(a, { autoOnlyTicked: false, autoDays: 'x' });
  await press(a, 'Save');
  assert.strictEqual(fresh.kcAutoAccept.onlyTickedSkus, false);
  assert.strictEqual(fresh.kcAutoAccept.dueWithinDays, 1);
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
  const lines = [...$(a, 'acceptLog').children];
  assert.strictEqual(lines.length, 4, 'older than 15 days is not shown');
  assert.match(lines[0].textContent, /meesho {2}RJ-1 {2}due 9 Dec {2}accepted$/);
  assert.match(lines[1].textContent, /flipkart {2}an order {2}due — {2}accepted 12 orders$/);
  assert.match(lines[2].textContent, /finished: 12 order\(s\) accepted, 1 attempt\(s\) did not go through$/);
  assert.match(lines[2].textContent, /flipkart {2}— {2}due — {2}finished/, 'a run summary names no SKU and no date');
  assert.deepStrictEqual(lines.map(l => l.className), ['', '', 'p-state--no', ''], 'a run with a failed press is marked');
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
  const kept = await page({ kcAutoAccept: { enabled: true, sites: { meesho: true }, dueWithinDays: 3, maxPerDay: 40, includeBreached: false } });
  assert.deepStrictEqual(values(kept), [true, false, true, true, false, '3', '', '40'], 'what was saved before is shown as it was');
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
  assert.match(p.shown(), /ⓘ Cutoff and reminder/);
  for (const [i, words] of [[0, /Status.*Label Cropper/], [2, /Let it accept orders for me.*What it accepted for you/], [3, /Portal check-ins.*Settings/], [4, /Copy product details/]]) {
    p.tabs[i].click(); assert.match(p.shown(), words); assert.doesNotMatch(p.shown(), /Printing, by platform/); assert.strictEqual(on(), p.tabs[i].textContent);
  }
  const dot = () => p.tabs[1].classList.contains('p-tab--dot');
  assert.ok(dot(), 'a platform with print times and no cutoff marks the Printing tab');
  assert.match(p.box('Flipkart').textContent, /Print times09:00/);
  const values = n => [...p.box(n).querySelectorAll('input')].slice(0, 2).map(i => i.value);
  assert.deepStrictEqual(values('Meesho'), ['17:00', '30'], 'a saved cutoff is shown, not hidden');
  assert.deepStrictEqual(values('Amazon'), ['', '']);
  await p.save('Flipkart', '16:00', '20');
  assert.deepStrictEqual(saved.kcCutoff.flipkart, { time: '16:00', remindMin: 20 });
  assert.strictEqual(p.said(), 'Flipkart: cutoff saved.');
  assert.ok(!dot());
  await p.save('Flipkart', '16:00', '2000');
  assert.match(p.said(), /0 to 1439/); assert.strictEqual(saved.kcCutoff.flipkart.remindMin, 20);
  await p.save('Flipkart', '', '20');
  assert.strictEqual(p.said(), 'Flipkart: Pick a time first.'); assert.ok(saved.kcCutoff.flipkart, 'minutes alone do not remove it');
  const type = (n, i, v) => { const b = p.box(n).querySelectorAll('input')[i]; b.value = v; b.dispatchEvent(new b.ownerDocument.defaultView.Event('input')); };
  type('Meesho', 0, '18:00'); type('Meesho', 1, '45');
  await p.save('Flipkart', '16:00', '20');
  assert.deepStrictEqual(values('Meesho'), ['18:00', '45'], 'typed and unsaved values stay when the boxes are drawn again');
  await p.save('Meesho', '17:00', '30');
  assert.deepStrictEqual(values('Meesho'), ['17:00', '30']);
  await p.save('Flipkart', '', '');
  assert.deepStrictEqual(Object.keys(saved.kcCutoff), ['meesho'], 'emptying both removes only that cutoff');
  assert.strictEqual(p.said(), 'Flipkart: cutoff removed.');
  await p.save('Amazon', '', '');
  assert.strictEqual(p.said(), 'Amazon: Pick a time first.');
  const muted = await page({}, 'denied');
  assert.ok(!muted.tabs[1].classList.contains('p-tab--dot'), 'no dot when nothing needs a cutoff');
  await muted.save('Amazon', '10:00', '');
  assert.match(muted.said(), /not allowed to show notices/);

  await acceptingTab();

  const { drift } = require('./drift.js');
  const live = body => async () => ({ ok: true, status: 200, text: async () => body });
  assert.deepStrictEqual(await drift(() => 'a\r\nb', live('a\nb')), []);
  assert.strictEqual((await drift(() => 'old', live('new'))).filter(x => /is not the live one/.test(x)).length, 2);
  assert.match((await drift(() => '', async () => ({ ok: false, status: 404 })))[0], /could not read https.*HTTP 404/);
  assert.match((await drift(() => { throw new Error('ENOENT'); }, live('')))[0], /could not read "from-the-erp\/tokens.css": ENOENT/);
  console.log('panel page checks passed');
})().catch(e => { console.error(e); process.exit(1); });
