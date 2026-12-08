// Kartaan Click: the Meesho source behind printSources.meesho (R480W part 1). It reads Ready to Ship and says how many
// labels are due by the cutoff. It takes no label and presses nothing; the next part does that.
// A timed print reaches here only after 3 idle minutes (printWait, N063).
'use strict';
const MLW_PAGE_WAIT_MS = 30 * 1000;
const MLW_MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

// "17 Nov" -> that day's start, in the year that puts it nearest to `now`. null if it is not a date.
function mlwDueDay(text, now) {
  const m = /(\d{1,2})\s+([A-Za-z]{3})/.exec(text || '');
  if (!m || !(m[2].toLowerCase() in MLW_MONTHS)) return null;
  const y = new Date(now).getFullYear();
  return [y - 1, y, y + 1].map(yy => new Date(yy, MLW_MONTHS[m[2].toLowerCase()], Number(m[1])).getTime()).sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
}

// Label not downloaded, due on or before the cutoff's day (overdue included), not already printed.
function mlwPick(rows, shipBy, printed, now) {
  const last = new Date(shipBy).setHours(23, 59, 59, 999);
  return rows.filter(r => r.notDownloaded && !printed.includes(r.orderId) && (mlwDueDay(r.due, now) ?? Infinity) <= last).map(r => r.orderId);
}

// What the seller is told: how many are due, or why none is (counts and dates only, no buyer or product text).
function mlwSay(rows, shipBy, printed, now) {
  if (!rows.length) return 'The Ready to Ship list shows no orders.';
  const last = new Date(shipBy).setHours(23, 59, 59, 999), day = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const head = 'The Ready to Ship list shows ' + rows.length + (rows.length === 1 ? ' order' : ' orders') + '; ';
  const due = mlwPick(rows, shipBy, printed, now).length;
  if (due) return head + due + ' due by ' + day(last) + ' with no label yet. Click cannot take the labels yet.';
  const made = rows.filter(r => !r.notDownloaded), left = rows.filter(r => r.notDownloaded), already = left.filter(r => printed.includes(r.orderId)), rest = left.filter(r => !printed.includes(r.orderId));
  const undated = rest.filter(r => mlwDueDay(r.due, now) === null), late = rest.filter(r => (mlwDueDay(r.due, now) ?? -Infinity) > last);
  const part = [];
  if (already.length) part.push(already.length + ' already printed by Click');
  if (made.length) part.push(made.length + ' label already made (not "Not Downloaded")');
  if (late.length) part.push(late.length + ' due after the cutoff day ' + day(last) + ' (earliest ' + day(Math.min(...late.map(r => mlwDueDay(r.due, now)))) + ')');
  if (undated.length) part.push(undated.length + ' with a date Click cannot read ("' + String(undated[0].due).slice(0, 20) + '")');
  return head + 'none is due. ' + part.join('; ') + '.';
}

// `io` holds everything that touches Chrome, so it can be tried without a browser.
async function meeshoLabelWalk(shipBy, io) {
  const found = await io.tab();
  if (!found) throw new Error('open Meesho\'s seller panel in a tab once, signed in, so Click can use it.');
  const tab = await io.toReady(found);
  let r = await io.call(tab.id, { type: 'KC_LABEL_ROWS' });
  // After Click reloads itself the open tab may not answer: put the script back in, once, and ask again.
  if (!r) { await io.revive(tab.id); r = await io.call(tab.id, { type: 'KC_LABEL_ROWS' }); }
  if (!r || !r.ok) throw new Error('the Meesho Ready to Ship page is not as Click knows it (' + (r && r.reason || 'no answer from the page: reload the Meesho tab (F5) and press again') + '). Click stopped.');
  return { files: [], note: mlwSay(r.rows, shipBy, await io.printed(r.rows.map(x => x.orderId)), Date.now()) };
}

// The Meesho tab: one he already has open; his seller id stays in the address.
const mlwReadyUrl = url => url.replace(/\/orders\/[\w-]+.*$/, '/orders/ready-to-ship');
const mlwIo = {
  tab: async () => (await chrome.tabs.query({ url: 'https://supplier.meesho.com/panel/*' })).find(t => /\/orders\//.test(t.url)) || null,
  toReady: async tab => {
    if (/\/orders\/ready-to-ship\b/.test(tab.url)) return tab;
    await chrome.tabs.update(tab.id, { url: mlwReadyUrl(tab.url) });
    for (const t0 = Date.now(); Date.now() - t0 < MLW_PAGE_WAIT_MS;) {
      await new Promise(r => setTimeout(r, 500));
      const now = await chrome.tabs.get(tab.id);
      if (now.status === 'complete' && /\/orders\/ready-to-ship\b/.test(now.url)) return now;
    }
    throw new Error('the Ready to Ship page did not open in time.');
  },
  revive: tabId => chrome.scripting.executeScript({ target: { tabId }, files: ['content/meesho-labels.js'] }).catch(() => {}),
  call: (tabId, msg) => new Promise(res => chrome.tabs.sendMessage(tabId, msg, r => res(chrome.runtime.lastError ? null : r))),
  printed: ids => printedAmong('meesho', ids),
};
if (typeof printSources !== 'undefined') printSources.meesho = shipBy => meeshoLabelWalk(shipBy, mlwIo);

if (typeof module !== 'undefined') module.exports = { meeshoLabelWalk, mlwSay, mlwPick, mlwDueDay, mlwReadyUrl };
