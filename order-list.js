// ─── Kartaan Dispatch — the order list (R981) ───
// One line per order id and platform, Dispatch's own: { by: 'dispatch'|'hand', due, pressed, accepted, made, printed, rtd, why, closed } (times in ms).
// `by` and `due` are kept for the retries and the Drive log still to come (R1004, R1018 B). The "did you get N?" record (kcPrinted) stays what stops a second print.
'use strict';

const KC_ORDERS_KEY = 'kcOrders', KC_ORDERS_KEEP_MS = 14 * 86400000, KC_ORDERS_LOST_MS = 10 * 60 * 1000;
const kcOrderId = id => typeof id === 'string' && id !== '__proto__' && /^[\w-]+$/.test(id);
let kcOrdersQueue = Promise.resolve();

// Every change runs after the one before. Only closed or printed lines are ever dropped: an open one stays however old.
function kcOrdersChange(platform, fn) {
  const run = kcOrdersQueue.then(async () => {
    const all = (await chrome.storage.local.get(KC_ORDERS_KEY))[KC_ORDERS_KEY] || {}, lines = all[platform] || {}, result = fn(lines), now = Date.now();
    for (const id of Object.keys(lines)) { const at = lines[id].closed || lines[id].printed; if (at && now - at > KC_ORDERS_KEEP_MS) delete lines[id]; }
    all[platform] = lines;
    await chrome.storage.local.set({ [KC_ORDERS_KEY]: all });
    return result;
  });
  kcOrdersQueue = run.catch(() => {});
  return run;
}

// Adds these fields to each order's line; what is there already wins.
function kcOrdersNote(platform, ids, fields) {
  return kcOrdersChange(platform, lines => { for (const id of ids) if (kcOrderId(id)) lines[id] = { ...fields, ...lines[id] }; });
}

// Of these ids, the ones whose label Dispatch itself made.
function kcOrdersMade(platform, ids) {
  return kcOrdersChange(platform, lines => ids.filter(id => kcOrderId(id) && lines[id] && lines[id].made));
}

// Ids whose label Dispatch made that are still open: no Yes yet, and still on the to-print tab.
function kcOrdersWaiting(platform) {
  return kcOrdersChange(platform, lines => Object.keys(lines).filter(id => lines[id].made && !lines[id].printed && !lines[id].closed));
}

// The list against the platform's to-print tab (rows = [{ orderId, due, notDownloaded }]). Changes `lines`; says what left the tab (gone)
// and what Accept was pressed on but never arrived (lost). `whole` = every order of the tab was read: only then can one be missing.
function kcOrdersSeen(lines, rows, whole, now) {
  const gone = [], lost = [], seen = new Set();
  for (const row of rows) {
    if (!kcOrderId(row.orderId)) continue;
    seen.add(row.orderId);
    const line = lines[row.orderId] || (lines[row.orderId] = { by: 'hand' }), oldWhy = line.why, oldClosed = line.closed;
    line.accepted = line.accepted || now;
    if (row.due !== null) line.due = row.due;
    delete line.why; delete line.closed;
    if (!row.notDownloaded && !line.made && !line.printed) {
      line.why = 'label made by hand';
      line.closed = oldWhy === line.why && oldClosed ? oldClosed : now;
    }
  }
  if (whole) for (const id of Object.keys(lines)) {
    const line = lines[id];
    if (seen.has(id) || line.closed || line.printed) continue;
    if (line.accepted || line.made) { line.why = 'not on Ready to Ship any more (shipped or cancelled)'; line.closed = now; gone.push(id); }
    else if (line.pressed && now - line.pressed > KC_ORDERS_LOST_MS) { line.why = 'Accept was pressed but it is not on Ready to Ship'; line.closed = now; lost.push(id); }
  }
  return { gone, lost };
}

if (typeof module !== 'undefined') module.exports = { kcOrdersChange, kcOrdersNote, kcOrdersMade, kcOrdersWaiting, kcOrdersSeen };
