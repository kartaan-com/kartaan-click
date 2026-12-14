// ─── Kartaan Dispatch — sends what still has to be written to the seller's order record (R953) ───
// The Label Cropper page is the only writer. Dispatch hands it a Google pass from Chrome with each message (never kept here) and keeps
// what was not written: order rows in kcRecord = { held: [{ at, rows }], why, off, allowed }, steps as unsent times on its order list.
// Loaded by background.js with importScripts, after print-flow.js.
'use strict';

const RECORD_ALARM = 'kcRecord', RECORD_EVERY_MIN = 30, RECORD_KEEP_MS = 7 * 86400000, RECORD_MAX_ROWS = 500, RECORD_PASS_MS = 10 * 1000;
const recordGet = async () => (await chrome.storage.local.get('kcRecord')).kcRecord || { held: [] };
// Read again before every save, so nothing saved meanwhile is lost.
const recordSet = async patch => chrome.storage.local.set({ kcRecord: { ...(await recordGet()), ...patch } });

// A fresh pass from Chrome, or undefined. Offline says nothing about whether Google was allowed.
async function recordPass() {
  const got = await Promise.race([chrome.identity.getAuthToken({ interactive: false }).catch(() => null), new Promise(r => setTimeout(r, RECORD_PASS_MS))]).catch(() => null);
  const pass = (got && got.token) || undefined;
  if (pass || navigator.onLine !== false) await recordSet({ allowed: !!pass });
  return pass;
}

// Too old or too many: the oldest go, and he is told how many.
async function recordTrim(held) {
  const gone = held.filter(b => Date.now() - b.at > RECORD_KEEP_MS).flatMap(b => b.rows), kept = held.filter(b => Date.now() - b.at <= RECORD_KEEP_MS);
  let over = kept.reduce((n, b) => n + b.rows.length, 0) - RECORD_MAX_ROWS;
  for (const b of kept) if (over > 0) { const cut = b.rows.splice(0, over); gone.push(...cut); over -= cut.length; }
  if (gone.length) await printNote(gone[0].platform, gone.length + ' order(s) waited too long for your order record and were dropped: crop their labels again on the Label Cropper page to write them.');
  return kept.filter(b => b.rows.length);
}

// The page's word after a crop: rows it did not write are kept. Never stops the print.
async function recordAnswer(record, rows) {
  try {
    if (!record) return;
    const why = record.saved ? '' : recordWhy(record.reason);
    if (record.saved) return await recordSet({ off: false });
    if (!why) return await recordSet({ held: [], why: '', off: true });
    // The page refuses a whole message for one row it cannot take, so such a row is left out and named.
    const fits = r => /^[A-Za-z0-9][A-Za-z0-9_./-]{0,63}$/.test(r.orderId) && Number.isSafeInteger(r.qty) && r.qty >= 1 && r.qty <= 100000;
    for (const r of rows) if (!fits(r)) await printNote(r.platform, 'Order ' + r.orderId + ' could not be kept for your order record: its label was not read in full.');
    const held = (await recordGet()).held.concat({ at: Date.now(), rows: rows.filter(fits) });
    await recordSet({ held: await recordTrim(held), why, off: false });
  } catch (e) { console.log('[Kartaan Dispatch] order record: ' + (e && e.message)); }
}

// Everything that waits, in one Cropper tab: rows first, then each step. Stops at the first refusal and keeps the rest.
async function recordSend() {
  const st = await recordGet(), { kcOrders } = await chrome.storage.local.get('kcOrders');
  if (st.off || !recordView({ kcRecord: st, kcOrders }).waiting) return;
  if (!(await recordPass()) && st.why === RECORD_NOT_ALLOWED) return;   // he has not pressed Allow: no tab is opened for nothing
  await recordSet({ held: await recordTrim(st.held) });
  let refused = null;
  const r = await bridgeRun({ talk: async ask => {
    const send = async body => {
      for (let again = false; ; again = true) {
        const pass = await recordPass(), a = await ask({ ...body, ...(pass ? { pass } : {}) });
        if (again || !pass || !/pass (was not accepted|refused)/.test(a.reason)) return a;
        await chrome.identity.removeCachedAuthToken({ token: pass });
      }
    };
    for (const b of (await recordGet()).held) {
      const a = await send({ type: 'record', rows: b.rows, time: b.at });
      if (!a.saved) { refused = a; return; }
      await recordSet({ held: (await recordGet()).held.slice(1) });
    }
    for (const { platform, step, time, orderIds } of kcOrdersSteps(kcOrders)) {
      const a = await send({ type: 'step', platform, step, time, orderIds }), missing = a.missing || [];
      if (!a.written && !missing.length) { refused = a; return; }
      if (missing.length) await printNote(platform, missing.length + ' order(s) are not in your order record, so "' + step + '" was not written for them: ' + missing.join(', ') + '.');
      await kcOrdersChange(platform, lines => { for (const id of orderIds) if (lines[id]) lines[id].sent = { ...lines[id].sent, [step]: Date.now() }; });
    }
  } });
  if (!r.ok && r.reason === BRIDGE_BUSY) return;
  const bad = refused || (r.ok ? null : r), why = bad ? recordWhy(bad.reason) : '';
  await recordSet(bad && !why ? { held: [], why, off: true } : { why });
}
const recordSoon = () => { printSerial(recordSend).catch(e => console.log('[Kartaan Dispatch] order record: ' + (e && e.message))); };

if (typeof module !== 'undefined') module.exports = { recordPass, recordAnswer, recordSend };
else {
  chrome.alarms.get(RECORD_ALARM).then(a => { if (!a) chrome.alarms.create(RECORD_ALARM, { periodInMinutes: RECORD_EVERY_MIN }); });
  chrome.alarms.onAlarm.addListener(async a => { if (a.name === RECORD_ALARM && !(await computerInUse())) recordSoon(); });
  chrome.runtime.onMessage.addListener((msg, sender) => { if (msg && msg.type === 'KC_RECORD_SEND' && sender.url === chrome.runtime.getURL('panel.html')) recordSoon(); });   // he pressed Allow
}
