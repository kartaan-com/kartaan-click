// ─── Kartaan Dispatch — the Flipkart label walk (R943 F1) ───
//
// The source behind printSources.flipkart: gives print-flow.js the label files of the Flipkart orders due by the cutoff, and a step to run
// once they are printed. Flipkart's flow (his D668/D671, 9 Dec 2026): accepted orders sit on To Pack -> Pending Label; Print Labels makes the
// label AND moves the order to Pending RTD by itself; Mark RTD is pressed there, only after the label was printed.
//   1 the seller's Flipkart tab goes to To Pack (a tab he already has open, else one is opened); anything unlike what Dispatch knows = stop
//   2 Pending RTD is read first (what is there already), then Pending Label: the "Dispatch by" groups due on or before the cutoff day
//   3 Print Labels is pressed on one row at a time (as by hand); the label's bytes are caught, two ways (see content/fk-label-walk.js)
//   4 afterPrint (print-flow.js calls it once the print is sent with no fault): the cropped file is saved, then Mark RTD on exactly the
//     orders that arrived on Pending RTD during this run (before/after, by SKU). Nothing before the print: a fault earlier leaves them unmarked.
// Flipkart rows carry no order id on screen, so a run is identified by its rows (SKU + count), and Flipkart's own move off Pending Label is
// what stops a second print. `only` 1 = the test print (his D1734): exactly the first row of the first due group.
// Before every page action of a timed print the computer must have been left alone for 3 minutes (N063); a print he starts himself does not wait.
'use strict';

const FKW_FILE_WAIT_MS = 60 * 1000;
const FKW_MAX_FILE = 25 * 1024 * 1024;
const FKW_FOLDER = 'Kartaan Dispatch Labels';

// "Dispatch by 12 PM, Tomorrow" / "... Today" / "... 12 Dec" / "Breached Orders" -> that day's start (ms); null when unreadable.
function fkwDueDay(label, now) {
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  if (/^breached/i.test(label || '')) return 0;
  if (/\btoday\b/i.test(label || '')) return d0.getTime();
  if (/\btomorrow\b/i.test(label || '')) return d0.getTime() + 86400000;
  return typeof mlwDueDay === 'function' ? mlwDueDay(label, now) : null;
}

// The groups (as the page names them) due on or before the cutoff's day, with something in them, oldest first.
function fkwPick(groups, shipBy, now) {
  const last = new Date(shipBy).setHours(23, 59, 59, 999);
  return groups.filter(g => g.count > 0 && (fkwDueDay(g.label, now) ?? Infinity) <= last)
    .sort((a, b) => fkwDueDay(a.label, now) - fkwDueDay(b.label, now)).map(g => g.label);
}

// Orders that arrived on Pending RTD between `before` and `after` (rows as [{sku,count}]): { sku: n }, only where n > 0.
function fkwArrived(before, after) {
  const tot = rows => rows.reduce((m, r) => (m[r.sku] = (m[r.sku] || 0) + (r.count || 0), m), {});
  const b = tot(before), a = tot(after), out = {};
  for (const s of Object.keys(a)) if (a[s] - (b[s] || 0) > 0) out[s] = a[s] - (b[s] || 0);
  return out;
}

// The page-world catch (injected into the page itself, so it must hold everything it uses). Wraps URL.createObjectURL: a Blob that starts "%PDF-",
// within the size cap, is read and posted back to the page's own script with the token, once. token null = off.
function fkCatchMain(token, cap) {
  if (window.__kcFkSet) { window.__kcFkSet(token); return; }
  let tok = token;
  window.__kcFkSet = t => { tok = t; };
  const orig = URL.createObjectURL;
  URL.createObjectURL = function (obj) {
    const url = orig.apply(this, arguments);
    try {
      if (tok && obj instanceof Blob && obj.size > 0 && obj.size <= cap) {
        const t = tok;
        obj.slice(0, 5).text().then(h => h === '%PDF-' && obj.arrayBuffer().then(buf => {
          if (tok !== t) return;
          const u8 = new Uint8Array(buf); let s = '';
          for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
          tok = null;
          window.postMessage({ kcFkCatch: t, size: u8.length, b64: btoa(s) }, location.origin);
        })).catch(() => {});
      }
    } catch (e) { /* never stops the page's own download */ }
    return url;
  };
}

async function flipkartWalk(shipBy, io, byHand = false, only = 0) {
  const done = io.alive ? io.alive() : () => {};
  try { return await flipkartWalkRun(shipBy, io, byHand, only); } finally { done(); }
}
async function flipkartWalkRun(shipBy, io, byHand, only) {
  const stopIfUsed = async () => { if (!byHand && !(await io.idle())) throw Object.assign(new Error('you came back to the computer, so Dispatch stopped.'), { used: true }); };
  const ask = async (tabId, msg) => {
    await stopIfUsed();
    const r = await io.call(tabId, msg);
    if (!r || r.ok === false) throw new Error('the Flipkart To Pack page is not as Dispatch knows it (' + (r && r.reason || 'no answer from the page: reload the Flipkart tab and press again') + '). Dispatch stopped.');
    return r;
  };
  await stopIfUsed();
  const tab = await io.toPack(await io.tab());
  if (io.revive && !(await io.call(tab.id, { type: 'KC_FK_ROWS' }))) await io.revive(tab.id);
  await ask(tab.id, { type: 'KC_FK_SUB', sub: 'rtd' });
  const before = (await ask(tab.id, { type: 'KC_FK_ROWS' })).rows;
  await ask(tab.id, { type: 'KC_FK_SUB', sub: 'label' });
  const files = [];
  let st = await ask(tab.id, { type: 'KC_FK_STATE' });
  const due = fkwPick(st.groups, shipBy, Date.now());
  if (!due.length) return { files, note: st.groups.length ? 'Flipkart Pending Label shows ' + st.groups.map(g => g.label + ' (' + g.count + ')').join(', ') + '; none is due by the cutoff.' : 'Flipkart Pending Label shows no orders.' };
  for (let n = 0; n < (only === 1 ? 1 : 200); n++) {
    st = await ask(tab.id, { type: 'KC_FK_STATE' });
    const label = fkwPick(st.groups, shipBy, Date.now())[0];
    if (!label) break;
    const cap = await io.capture(tab.id);
    try {
      const r = await ask(tab.id, { type: 'KC_FK_PRESS', pill: st.groups.length > 1 ? label : null });
      if (r.none) break;
      try { files.push({ ...(await cap.done), name: 'Flipkart_' + (n + 1) + '.pdf' }); }
      catch (e) { throw new Error('Print Labels was pressed on Flipkart (the order moved to Pending RTD) but Dispatch could not take the label file (' + (e && e.message || e) + ').'); }
    } catch (e) {
      if (!files.length) throw e;
      return { files, afterPrint: io.after(tab, before, files.length), note: 'Stopped after ' + files.length + ' label(s): ' + (e && e.message || e) };
    } finally { await cap.stop(); }
    if (only !== 1) await io.pause();
  }
  return { files, afterPrint: io.after(tab, before, files.length) };
}

// The real Chrome behind `io`.
const fkwTabUrl = 'https://seller.flipkart.com/index.html#dashboard/active-orders?query=' + encodeURIComponent('{"activeShipmentTile":"pendingToPack"}');
const fkwOrders = url => /active-orders/i.test(decodeURIComponent(url || ''));
const fkwIo = {
  tab: async () => {
    const tabs = await chrome.tabs.query({ url: 'https://seller.flipkart.com/*' });
    return tabs.find(t => fkwOrders(t.url)) || tabs[0] || await chrome.tabs.create({ url: fkwTabUrl, active: false });
  },
  toPack: async tab => {
    if (!fkwOrders(tab.url)) await chrome.tabs.update(tab.id, { url: fkwTabUrl });
    let now = tab, retried = false;
    for (const t0 = Date.now(); Date.now() - t0 < 40000;) {
      await new Promise(r => setTimeout(r, 500));
      now = await chrome.tabs.get(tab.id);
      if (now.status === 'complete' && fkwOrders(now.url)) return now;
      // A page address that only changes after the # may be ignored by Flipkart's own page: after 12 s, load the address properly, once.
      if (!retried && Date.now() - t0 > 12000) { retried = true; await chrome.tabs.update(tab.id, { url: fkwTabUrl.replace('index.html#', 'index.html?kc=' + Date.now() + '#') }); }
    }
    throw new Error('the To Pack page did not open in time (the tab showed ' + String(now.url || '?').replace(/[?#].*$/, '') + (/active-orders/i.test(decodeURIComponent(String(now.url || ''))) ? ' with active-orders' : ' without active-orders') + ', ' + now.status + ').');
  },
  revive: tabId => chrome.scripting.executeScript({ target: { tabId }, files: ['content/fk-orders.js', 'content/fk-label-walk.js'] }).catch(e => console.log('[Kartaan Dispatch] could not put the Flipkart script back: ' + e)),
  alive: () => { const t = setInterval(() => chrome.runtime.getPlatformInfo(() => void chrome.runtime.lastError), 20000); return () => clearInterval(t); },
  call: (tabId, msg) => new Promise(res => chrome.tabs.sendMessage(tabId, msg, r => res(chrome.runtime.lastError ? null : r))),
  idle: async () => !(await computerInUse()),
  pause: () => new Promise(r => setTimeout(r, 3000 + Math.random() * 3000)),
  // Watches for the label BEFORE Print Labels is pressed. Two routes, the first to arrive wins: the page-world catch (bytes straight from the page's
  // own Blob), and the blob: address Chrome is saving, read by the page script. The label is still saved to Downloads by Chrome as usual.
  capture: async tabId => {
    const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
    const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    let timer, onBytes, onDl;
    const done = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('the label file did not come in time (it may be in your Downloads folder).')), FKW_FILE_WAIT_MS);
      onBytes = (m, sender) => { if (m && m.type === 'KC_FK_BYTES' && sender.id === chrome.runtime.id && sender.tab && sender.tab.id === tabId && typeof m.base64 === 'string' && /^JVBER/.test(m.base64)) { clearTimeout(timer); resolve({ base64: m.base64, via: 'page catch' }); } };
      onDl = item => {
        if (!/^blob:https:\/\/seller\.flipkart\.com\//.test(item.url || '') || (item.referrer && !item.referrer.startsWith('https://seller.flipkart.com/'))) return;
        fkwIo.call(tabId, { type: 'KC_LABEL_BLOB', url: item.url }).then(r => { if (r && r.ok && /^JVBER/.test(r.base64)) { clearTimeout(timer); resolve({ base64: r.base64, via: 'blob read' }); } });
      };
      chrome.runtime.onMessage.addListener(onBytes);
      chrome.downloads.onCreated.addListener(onDl);
    });
    done.catch(() => {});
    try {
      await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: fkCatchMain, args: [token, FKW_MAX_FILE] });
      await fkwIo.call(tabId, { type: 'KC_FK_ARM', token });
    } catch (e) { /* the blob read still works without the page-world catch */ }
    return { done, stop: async () => {
      clearTimeout(timer); chrome.runtime.onMessage.removeListener(onBytes); chrome.downloads.onCreated.removeListener(onDl);
      await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: fkCatchMain, args: [null, 0] }).catch(() => {});
      await fkwIo.call(tabId, { type: 'KC_FK_ARM', token: null });
    } };
  },
  // Run by print-flow.js once the print is sent with no fault: the cropped file saved, then Mark RTD on what arrived on Pending RTD in this run.
  after: (tab, before, labels) => async outputs => {
    const said = [];
    const stamp = new Date().toLocaleString('sv').replace(/[: ]/g, '-').slice(0, 16);
    try {
      for (let i = 0; i < outputs.length; i++) await chrome.downloads.download({ url: 'data:application/pdf;base64,' + outputs[i].base64, filename: FKW_FOLDER + '/Flipkart-' + stamp + (outputs.length > 1 ? '-' + (i + 1) : '') + '.pdf', conflictAction: 'uniquify', saveAs: false });
      said.push('ready file saved in Downloads > ' + FKW_FOLDER);
    } catch (e) { said.push('could not save the ready file (' + (e && e.message || e) + ')'); }
    const ask = async msg => { const r = await fkwIo.call(tab.id, msg); if (!r || r.ok === false) throw new Error((r && r.reason) || 'no answer from the Flipkart page'); return r; };
    await ask({ type: 'KC_FK_SUB', sub: 'rtd' });
    const arrived = fkwArrived(before, (await ask({ type: 'KC_FK_ROWS' })).rows);
    let marked = 0;
    for (const sku of Object.keys(arrived)) marked += (await ask({ type: 'KC_FK_MARK', sku, n: arrived[sku] })).marked;
    const want = Object.values(arrived).reduce((a, b) => a + b, 0);
    said.push(want ? 'Mark RTD pressed on ' + marked + ' of ' + want + ' order(s) (' + labels + ' label(s) printed)' : 'Mark RTD NOT pressed: no new order showed on Pending RTD (' + labels + ' label(s) printed); press Mark RTD yourself');
    return said.join('; ') + '.';
  },
};
// The panel's "Test: mark RTD now": ONLY the Pending RTD step, on the one order that is there (its label is already printed); nothing is printed.
async function fkwMarkNow(io) {
  const tab = await io.toPack(await io.tab());
  if (io.revive && !(await io.call(tab.id, { type: 'KC_FK_ROWS' }))) await io.revive(tab.id);
  const ask = async msg => { const r = await io.call(tab.id, msg); if (!r || r.ok === false) throw new Error((r && r.reason) || 'no answer from the Flipkart page: reload the Flipkart tab and press again'); return r; };
  await ask({ type: 'KC_FK_SUB', sub: 'rtd' });
  const rows = (await ask({ type: 'KC_FK_ROWS' })).rows;
  if (!rows.length) return { ok: false, reason: 'Pending RTD shows no order, so nothing was pressed.' };
  if (rows.length > 1 || rows[0].count !== 1) return { ok: false, reason: 'Pending RTD shows ' + rows.length + ' group(s) / ' + rows.reduce((a, r) => a + r.count, 0) + ' order(s), not exactly one, so nothing was pressed.' };
  const r = await ask({ type: 'KC_FK_MARK', sku: rows[0].sku, n: 1 });
  return { ok: true, marked: r.marked, sku: rows[0].sku };
}
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.url !== chrome.runtime.getURL('panel.html') || !msg || msg.type !== 'KC_FK_MARK_NOW') return;   // only the panel, not a seller page's script
    fkwMarkNow(fkwIo).catch(e => ({ ok: false, reason: String(e && e.message || e) })).then(async r => {
      if (typeof printNote === 'function') await printNote('flipkart', 'Test mark RTD now: ' + (r.ok ? 'Mark RTD pressed on ' + r.marked + ' order (' + r.sku + ').' : r.reason)).catch(() => {});
      sendResponse(r);
    });
    return true;
  });
}
if (typeof printSources !== 'undefined') printSources.flipkart = (shipBy, opts) => flipkartWalk(shipBy, fkwIo, !!(opts && opts.byHand), opts && opts.only === 1 ? 1 : 0);

if (typeof module !== 'undefined') module.exports = { fkwDueDay, fkwPick, fkwArrived, flipkartWalk, fkwMarkNow, fkCatchMain };
