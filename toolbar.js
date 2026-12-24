// ─── Kartaan Dispatch — the toolbar icon and the right-click menu (R909 D2, his D1333) ───
// Pressing the icon opens the panel, or brings forward the one already open. Copy product details is on the
// right-click menu of a shop page: choosing it gives Dispatch (activeTab) that one page, for that one press.
// Loaded by background.js with importScripts.
'use strict';

const COPY_MENU = 'kcCopyDetails';
const COPY_NOTICE = 'kcCopyNotice';
const SHOP_PAGES = ['amazon.in', 'meesho.com', 'flipkart.com'].flatMap(h => ['www.', ''].map(w => 'https://' + w + h + '/*'));

// One at a time: a second press before the first tab exists must not open a second panel.
let opening = null;
const openPanel = () => opening || (opening = showPanel().finally(() => { opening = null; }));

async function showPanel() {
  const url = chrome.runtime.getURL('panel.html');
  const [open] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
  if (!open) return chrome.tabs.create({ url });
  await chrome.tabs.update(open.tabId, { active: true });
  return chrome.windows.update(open.windowId, { focused: true });
}

function makeCopyMenu() {
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({
    id: COPY_MENU, title: 'Kartaan Dispatch: Copy product details',
    contexts: ['page', 'selection', 'image'], documentUrlPatterns: SHOP_PAGES,   // not 'link': it copies this page, not the linked one
  }, () => { const e = chrome.runtime.lastError; if (e) console.log('[Kartaan Dispatch] menu: ' + e.message); }));
}

// Runs INSIDE the product page (the background has no clipboard), so it uses nothing from this file.
// `clipboardWrite` is what lets it write: without it Chrome refuses 5 seconds after the right-click.
async function copyOnPage(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* the older way below */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  return ok;
}

async function copyDetails(tab) {
  let failed = 'Could not read this page.';
  try {
    const target = { tabId: tab.id };
    const [run] = await chrome.scripting.executeScript({ target, files: ['content/product-reader.js'] });
    const r = run && run.result;
    if (!r || !r.ok) {
      return !r ? 'Could not read this page.'
        : r.reason === 'blocked' ? 'This page is showing a robot check. Finish it yourself, then choose it again.'
        : r.reason === 'no-product' ? 'This page does not show a product. Open one product page and try again.'
        : 'Open a product page on Amazon.in, Meesho or Flipkart first.';
    }
    failed = 'Could not copy. Click the page once, then choose it again.';
    const [copy] = await chrome.scripting.executeScript({ target, func: copyOnPage, args: [r.text] });
    return copy && copy.result ? 'Copied, now paste it into your chat.' : failed;
  } catch (e) {
    console.log('[Kartaan Dispatch] copy: ' + e);
    return failed;
  }
}

// What happened is always said, in a Chrome notice. Cleared first, so a second copy shows again.
async function copyAndSay(tab) {
  const message = await copyDetails(tab);
  await chrome.notifications.clear(COPY_NOTICE);
  await chrome.notifications.create(COPY_NOTICE, { type: 'basic', iconUrl: 'icons/icon128.png', title: typeof kdTitle === 'function' ? await kdTitle() : 'KD', message });
}

if (typeof module !== 'undefined') {
  module.exports = { copyDetails };
} else {
  chrome.action.onClicked.addListener(() => { openPanel().catch(e => console.log('[Kartaan Dispatch] open panel: ' + e)); });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === COPY_MENU && tab) copyAndSay(tab).catch(e => console.log('[Kartaan Dispatch] copy: ' + e));
  });
  chrome.runtime.onInstalled.addListener(makeCopyMenu);
  chrome.runtime.onStartup.addListener(makeCopyMenu);
}
