// ─── Kartaan Dispatch — the order list (R981) ───
// One line per order id and platform, Dispatch's own: { by: 'dispatch'|'hand', due, pressed, accepted, made, printed, rtd, sent, why, closed } (times in ms; sent = { step: when it reached the order record }).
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

// Adds these fields to each order's line; what is there already wins, but a new press of Accept replaces one that did not work.
function kcOrdersNote(platform, ids, fields) {
  return kcOrdersChange(platform, lines => { for (const id of ids) if (kcOrderId(id)) { lines[id] = { ...fields, ...lines[id] }; if (fields.pressed && !lines[id].accepted) lines[id].pressed = fields.pressed; } });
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
    else if (line.pressed && now - line.pressed > KC_ORDERS_LOST_MS) { line.why = 'Accept was pressed but it is not on Ready to Ship'; line.closed = now; delete line.pressed; lost.push(id); }   // that press accepted nothing: its time is not the accepted time
  }
  return { gone, lost };
}

// The steps not in his order record yet, one entry per platform, step and time, accepted first (it makes the row the later ones need).
function kcOrdersSteps(all) {
  const out = [], last = {};
  for (const platform of Object.keys(all || {})) for (const step of ['accepted', 'printed', 'rtd']) for (const [id, line] of Object.entries(all[platform])) {
    const time = step === 'accepted' ? line.accepted && line.pressed : line[step], key = platform + step + time;   // accepted = when it was first SEEN on Ready to Ship: only Dispatch's own press is a true time
    if (!time || (line.sent || {})[step] || !/^[A-Za-z0-9][\w-]{0,63}$/.test(id)) continue;
    if (!last[key] || last[key].orderIds.length === 500) out.push(last[key] = { platform, step, time, orderIds: [] });   // 500: the page's most in one message
    last[key].orderIds.push(id);
  }
  return out;
}

// Why an order is not in his order record, in plain words; '' = this seller keeps no order record. `used`: he does, it was written before.
const RECORD_NOT_ALLOWED = 'press Allow in the Order record line on the Printing tab (Google is not allowed yet)', RECORD_OTHER_ACCOUNT = 'the Google account Chrome uses cannot open your order sheet, or the sheet is gone',
  RECORD_IS_OFF = 'The order record is switched off on the Label Cropper page, so orders are not written.';
function recordWhy(reason, used) {
  const r = String(reason || 'no reason given');
  if (/connect your Google Sheet first/.test(r)) return used ? 'the Label Cropper page has lost your order sheet: open it and connect your Google Sheet again' : '';
  if (/set to Off/.test(r)) return '';
  if (/sign-in has run out/.test(r)) return navigator.onLine === false ? 'the computer is offline' : RECORD_NOT_ALLOWED;
  if (/pass (was not accepted|refused)/.test(r)) return 'Google did not accept the sign-in just now';
  if (/user agent|user activation/i.test(r)) return 'Chrome has to be allowed to write your CSV file again: press Crop labels once on the Label Cropper page and keep that page open';
  if (/Google answered 40[34]/.test(r)) return RECORD_OTHER_ACCOUNT;
  if (/Google answered 400/.test(r)) return 'Google did not accept the new lines (often the sheet has no empty rows left: add some at the bottom)';
  if (/Google answered 429/.test(r)) return 'Google takes no more requests for the moment';
  if (/Google answered 5\d\d/.test(r)) return 'Google has a fault on its own side for the moment';
  if (/Failed to fetch/.test(r)) return 'the computer is offline';
  return /ya29\./.test(r) ? 'no reason given' : r.slice(0, 160);   // a pass is never saved or shown
}

// What the panel and the AI are told: how many orders wait to be written, and why.
function recordView({ kcRecord, kcOrders }) {
  const { held = [], why = '', off = false, allowed, used } = kcRecord || {}, ids = new Set();
  if (off) return { waiting: 0, why: used ? RECORD_IS_OFF : '', off };   // one that was used is never silent: cleared site data also reads as Off
  for (const r of held.flatMap(b => b.rows)) ids.add(r.platform + r.orderId);
  for (const s of kcOrdersSteps(kcOrders)) for (const id of s.orderIds) ids.add(s.platform + id);
  return { waiting: ids.size, why, off, allowed: !!allowed, other: why === RECORD_OTHER_ACCOUNT };
}

// Who waits for whom (R1059), for the panel's Status and MCP: a print for a check-in or accept run to end its step, a round for a print.
function turnWaiting(saved) {
  const prints = ['Meesho', 'Flipkart', 'Amazon'].map(n => [n + ' print waits for ', (saved['kcPrintRun_' + n.toLowerCase()] || {}).waitsFor || ((saved.kcPrintQueued || []).includes(n.toLowerCase()) && 'the print before it')]);
  return [...prints, ['Check-in round waits for ', (saved.kcCheckinWaitsPrint || {}).words]].filter(l => l[1]).map(l => l.join(''));
}

// The prints whose "did you get N?" he has not answered (R975), for the panel and MCP, oldest first. `print` is the question's id.
const askNo = (p, rec) => p === 'flipkart' && rec && rec.rtd === 'print' ? (rec.rtdSaid ? 'Straight after printing: ' + rec.rtdSaid : 'Mark RTD is pressed straight after printing; check Flipkart > Pending RTD for any order still there.') + ' No = not marked as printed; print them again yourself from Downloads > Kartaan Dispatch Labels.'
  : p === 'flipkart' ? 'Yes also presses Mark RTD. No = Mark RTD is not pressed; print them again yourself from Downloads > Kartaan Dispatch Labels.' : 'No = the same labels print again at the next print.';
const asksOpen = saved => ['meesho', 'flipkart', 'amazon'].flatMap(p => (saved['kcPrintAsks_' + p] || []).map(rec => ({ p, rec })))
  .map(({ p, rec }) => ({ platform: p, print: String(rec.at), paper: rec.paper || rec.at, labels: rec.n, no: askNo(p, rec) })).sort((a, b) => a.paper - b.paper);

// The business name that follows "KD" in every pop-up of this Chrome profile (D2094), from the panel or MCP: { name } or { error }. Empty = just "KD".
function businessWith(v) {
  const n = String(v == null ? '' : v).trim();
  return n.length > 40 || /[\u0000-\u001f]/.test(n) ? { error: 'Business name: up to 40 letters, or empty.' } : { name: n };
}

// His two Amazon settings (R943 D15), from the panel or MCP: { set: { grams, pack } } or { error }. Empty = keep what Amazon shows.
function amazonWith(grams, pack) {
  const g = String(grams == null ? '' : grams).trim(), k = String(pack == null ? '' : pack).trim();
  if (g && !(/^\d+$/.test(g) && g >= 1 && g <= 30000)) return { error: 'Lowest weight: a whole number of grams, 1 to 30000, or empty.' };
  if (k.length > 100 || /[\u0000-\u001f]/.test(k)) return { error: 'Saved package: up to 100 letters, as Amazon shows it, or empty.' };
  return { set: { grams: g ? Number(g) : null, pack: k } };
}

// How many days ahead Amazon labels are printed, by the ship-by date (D2087): { days } 0 to 30, empty = 1, or { error }.
function dueWithin(v) {
  const t = String(v == null ? '' : v).trim();
  if (!t) return { days: 1 };
  return /^\d+$/.test(t) && Number(t) <= 30 ? { days: Number(t) } : { error: 'Due within: a whole number of days, 0 to 30.' };
}

if (typeof module !== 'undefined') module.exports = { dueWithin, amazonWith, businessWith, askNo, asksOpen, turnWaiting, kcOrdersChange, kcOrdersNote, kcOrdersMade, kcOrdersWaiting, kcOrdersSeen, kcOrdersSteps, recordWhy, recordView, RECORD_NOT_ALLOWED, RECORD_IS_OFF };
