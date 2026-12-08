// The panel page itself, drawn with a stand-in browser: the five tabs, the cutoff boxes and the drift check.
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
  let changed;
  dom.window.chrome = {
    runtime: { getManifest: () => ({ version: '9' }), sendMessage() {}, openOptionsPage() {} },
    notifications: { getPermissionLevel: async () => level },
    storage: { onChanged: { addListener: f => { changed = f; } }, local: {
      get: async () => JSON.parse(JSON.stringify(saved)),
      set: async o => { Object.assign(saved, JSON.parse(JSON.stringify(o))); changed({ kcCutoff: {} }, 'local'); } } },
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
  return { d, tabs, shown, box, said, save };
}

(async () => {
  const saved = { kcCutoff: { meesho: { time: '17:00', remindMin: 30 } }, kcPrintTimes: { flipkart: { times: ['09:00'] } } };
  const p = await page(saved);
  assert.deepStrictEqual(p.tabs.map(t => t.textContent), ['Today', 'Printing', 'Accepting', 'Check-ins', 'Tools']);
  const on = () => p.tabs.filter(t => t.getAttribute('aria-selected') === 'true').map(t => t.textContent).join();
  assert.strictEqual(on(), 'Printing');
  assert.match(p.shown(), /Printing, by platform.*What the last runs did/);
  assert.match(p.shown(), /ⓘ Cutoff and reminder/);
  for (const [i, words] of [[0, /Status.*Label Cropper/], [2, /Accepting orders.*Settings/], [3, /Portal check-ins.*Settings/], [4, /Copy product details/]]) {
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

  const { drift } = require('./drift.js');
  const live = body => async () => ({ ok: true, status: 200, text: async () => body });
  assert.deepStrictEqual(await drift(() => 'a\r\nb', live('a\nb')), []);
  assert.strictEqual((await drift(() => 'old', live('new'))).filter(x => /is not the live one/.test(x)).length, 2);
  assert.match((await drift(() => '', async () => ({ ok: false, status: 404 })))[0], /could not read https.*HTTP 404/);
  assert.match((await drift(() => { throw new Error('ENOENT'); }, live('')))[0], /could not read "from-the-erp\/tokens.css": ENOENT/);
  console.log('panel page checks passed');
})().catch(e => { console.error(e); process.exit(1); });
