// Checks for toolbar.js: the icon, the right-click menu and Copy product details. Run: node tools/test-toolbar.js
'use strict';
const assert = require('assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const URL_ = 'chrome-extension://self/panel.html';
let open = [], log = [], menus = [], notices = [], reader = { ok: true, text: 'BLOCK' }, copied = true, injectFails = false, injected = [];
const listeners = {};
const on = n => ({ addListener: f => { listeners[n] = f; } });
const chrome = {
  runtime: {
    lastError: undefined, getURL: p => 'chrome-extension://self/' + p,
    getContexts: async q => { assert.deepStrictEqual(JSON.parse(JSON.stringify(q)), { contextTypes: ['TAB'], documentUrls: [URL_] }); return open; },
    onInstalled: on('installed'), onStartup: on('startup'),
  },
  action: { onClicked: on('icon') },
  tabs: { create: async o => log.push(['create', o.url]), update: async (id, o) => log.push(['tab', id, o.active]) },
  windows: { update: async (id, o) => log.push(['window', id, o.focused]) },
  contextMenus: { onClicked: on('menu'), removeAll: cb => { menus = []; cb(); }, create: (o, cb) => { menus.push(o); cb(); } },
  scripting: { executeScript: async o => {
    if (injectFails === true || (injectFails === 'copy' && o.func)) throw new Error('cannot access');
    injected.push(o);
    return [{ result: o.files ? reader : copied }];
  } },
  notifications: { clear: async id => notices.push(['clear', id]), create: async (id, o) => notices.push(['create', id, o.message]) },
};
const tick = () => new Promise(r => setTimeout(r, 5));

(async () => {
  // As the browser runs it (no `module`): every listener is wired.
  vm.runInNewContext(read('toolbar.js'), { chrome, console, setTimeout });
  for (const n of ['icon', 'menu', 'installed', 'startup']) assert.ok(listeners[n], n);

  // No panel open: one is opened.
  listeners.icon(); await tick();
  assert.deepStrictEqual(log, [['create', URL_]]);
  // A panel already open: that tab and its window come forward, no second copy.
  log = []; open = [{ tabId: 7, windowId: 3 }]; listeners.icon(); await tick();
  assert.deepStrictEqual(log, [['tab', 7, true], ['window', 3, true]]);
  // Two quick presses open one panel; a later press works again.
  log = []; open = []; listeners.icon(); listeners.icon(); await tick();
  assert.deepStrictEqual(log, [['create', URL_]]);
  listeners.icon(); await tick();
  assert.strictEqual(log.length, 2);

  // The menu: made on install and on startup, one item, only on the three shops (never a seller portal).
  for (const n of ['installed', 'startup']) {
    listeners[n](); assert.strictEqual(menus.length, 1, n);
  }
  const m = menus[0];
  assert.strictEqual(m.title, 'Kartaan Dispatch: Copy product details');
  assert.deepStrictEqual([...m.contexts], ['page', 'selection', 'image']);
  assert.deepStrictEqual([...m.documentUrlPatterns], [
    'https://www.amazon.in/*', 'https://amazon.in/*', 'https://www.meesho.com/*', 'https://meesho.com/*',
    'https://www.flipkart.com/*', 'https://flipkart.com/*']);

  // Choosing it reads that page, copies on that page, and says so.
  listeners.menu({ menuItemId: m.id }, { id: 9 }); await tick();
  assert.strictEqual(injected.length, 2);
  assert.strictEqual(injected[0].target.tabId, 9);
  assert.deepStrictEqual([...injected[0].files], ['content/product-reader.js']);
  assert.strictEqual(injected[1].target.tabId, 9);
  assert.deepStrictEqual([...injected[1].args], ['BLOCK']);
  assert.deepStrictEqual(notices, [['clear', 'kcCopyNotice'], ['create', 'kcCopyNotice', 'Copied, now paste it into your chat.']]);
  // Another menu item, or no tab: nothing happens.
  injected = []; listeners.menu({ menuItemId: 'other' }, { id: 9 }); listeners.menu({ menuItemId: m.id }); await tick();
  assert.strictEqual(injected.length, 0);

  // Every way it can fail says why, and copies nothing it did not read.
  const { copyDetails } = require('../toolbar.js');
  global.chrome = chrome;
  const cases = [[null, /Could not read/], [{ ok: false, reason: 'blocked' }, /robot check/],
    [{ ok: false, reason: 'no-product' }, /does not show a product/], [{ ok: false, reason: 'wrong-site' }, /Amazon\.in, Meesho or Flipkart first/]];
  for (const [r, say] of cases) {
    reader = r; injected = [];
    assert.match(await copyDetails({ id: 1 }), say);
    assert.strictEqual(injected.length, 1, 'nothing copied');
  }
  reader = { ok: true, text: 'BLOCK' }; copied = false;
  assert.match(await copyDetails({ id: 1 }), /Could not copy/);
  injectFails = true;
  assert.strictEqual(await copyDetails({ id: 1 }), 'Could not read this page.');
  // Read worked, copying threw: it says the copy failed, not the read.
  injectFails = 'copy';
  assert.match(await copyDetails({ id: 1 }), /Could not copy/);

  // The copy step itself, as the page runs it: the clipboard first, the older way if that is refused.
  const page = { navigator: { clipboard: { writeText: async t => { page.wrote = t; } } }, document: null };
  const src = read('toolbar.js').match(/async function copyOnPage[\s\S]*?\r?\n}/)[0];
  assert.strictEqual(await vm.runInNewContext('(' + src + ')', page)('X'), true);
  assert.strictEqual(page.wrote, 'X');
  const ta = { select() { page.selected = true; }, remove() { page.removed = true; } };
  page.navigator.clipboard.writeText = async () => { throw new Error('not focused'); };
  page.document = { createElement: () => ta, body: { appendChild: x => { page.added = x; } }, execCommand: c => c === 'copy' };
  assert.strictEqual(await vm.runInNewContext('(' + src + ')', page)('Y'), true);
  assert.strictEqual(ta.value, 'Y'); assert.ok(page.added === ta && page.selected && page.removed, 'only text on the page can be selected');

  // The manifest and the files agree: no pop-up, the menu permission is asked, background.js loads the file.
  const man = JSON.parse(read('manifest.json'));
  assert.ok(man.action && !man.action.default_popup, 'no pop-up, or the icon press never reaches Dispatch');
  assert.ok(man.permissions.includes('contextMenus') && man.permissions.includes('clipboardWrite'));
  assert.ok(read('background.js').includes("importScripts('toolbar.js')"));
  assert.ok(!fs.existsSync(path.join(root, 'popup.html')) && !fs.existsSync(path.join(root, 'popup.js')));
  console.log('toolbar checks: all passed');
})().catch(e => { console.error(e); process.exit(1); });
