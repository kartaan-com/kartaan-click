// ─── Kartaan Click — print times, the next-cutoff rule, and the print step ───
//
// The seller sets, per platform, one or more print times (D784). At each one Click
// looks at the NEXT cutoff and takes everything that must ship by it (D675), has
// the Label Cropper make the labels (cropper-bridge.js), puts them in front of the
// seller to print, then asks "printed N — got N?" (D782) and only on a yes marks
// the orders printed (D652). Every number is the seller's own setting.
//
// ONE record per platform describes its print run: kcPrintRun_<platform> = { at, state, since?, orderIds? }.
//   at    the print time the run is for; it is also in the pop-up ids, so a tap reaches only its own run
//   state waiting (computer in use) -> printing -> on paper (record removed) or expired (record removed);
//         waitsFor: what it is waiting for while a round or an accept run ends its step (words for the status)
//         or offer ("Print now?", after the computer was off or a print was cut off)
// A print on paper becomes an open question, kcPrintAsks_<platform> = [{ at, paper, orderIds, n, msg, mark? }], oldest first, until he answers
// it (R975). It never holds the next print (R949): ONE pop-up asks about all the open ones of a platform.
// A new print time replaces the old run: its pop-up goes. Nothing ever prints
// by itself after the computer was off: it asks; after a restart, a wait looked at less than 5 minutes ago goes on and prints by itself, only an older one is asked (D664).
//
// Where the label files come from is `printSources[platform](shipBy)`: the walk of
// each platform's panel (round C1b-walk) puts its function there. The source must hand back every order due
// on or before `shipBy`, overdue ones included, and never an order already printed. Every platform has one
// (Meesho, Flipkart and, since R943 D15, Amazon).
//
// Loaded by background.js with importScripts, after cutoff.js and cropper-bridge.js.
'use strict';

const PRINT_KEY     = 'kcPrintTimes';      // { meesho: { times: ['18:00', '09:00'], mode: 'box' }, ... }
const PRINT_PREFIX  = 'kcPrint_';          // one alarm per platform: its next print time
const PRINT_WAIT    = 'kcPrintWait_';      // checks once a minute while the seller is using the computer
const PRINT_RUN     = 'kcPrintRun_';       // + platform: the run record, see above
const PRINT_NEXT    = 'kcPrintNext';       // { platform: the print time its alarm is set for }, to notice an alarm Chrome lost
const PRINT_PDFS    = 'kcPrintPdfs_';      // session storage, + platform_at: the finished PDFs print.html shows
const PRINT_LATE_MS = 5 * 60 * 1000;       // later than this after its time = the computer was off: ask, never print (D664)
const PRINT_WAIT_MS = 2 * 60 * 60 * 1000;  // a print waiting for a free computer gives up after this
const PRINT_WAIT_MSG = 'Time to print. It prints by itself once nobody has used this computer for 3 minutes.';
const PRINT_MEESHO_LEFT = ' Meesho now shows these labels as Downloaded: they are in your Downloads folder (Sub_Order_Labels files), and Dispatch fetches them again at the next print, so do not print them yourself.';
const PRINT_MEESHO_KEPT = ' Dispatch keeps these labels and prints them at the next print (for 6 hours, while the browser stays open; after that it fetches them again), so do not print them yourself.';
const PRINT_FLIPKART_KEPT = ' Flipkart already made these labels (the orders are on Pending RTD) and Dispatch keeps them: they print with the next print, or when you press Print now (for 2 days), so do not print them yourself unless that passes. Nothing was marked.';
const PRINT_STOP    = 'kcPrintStop';       // R1219 { platform: { at, text, when, tries, retrying } }: the last stop of each platform's print, until a print works; the toolbar mark and the Bridge read it
const PRINT_RETRY   = 'kcPrintRetry_';     // + platform: the one automatic new try after a stop
const PRINT_RETRY_MIN = 5;
const PRINT_PORTAL  = { meesho: 'https://supplier.meesho.com/*', flipkart: 'https://seller.flipkart.com/*', amazon: 'https://sellercentral.amazon.in/*' };
const PRINT_SHOWN   = 'kcPrintShown';       // session storage: set once per browser run; gone when the browser closes
const PRINT_LOG     = 'kcPrintLog';        // [{ ts, p, text, bridge? }] newest first, at most 20: what the last runs did (the panel shows it)
const PRINT_PLATFORMS = ['meesho', 'flipkart', 'amazon'];
const printSources  = {};                  // platform -> async (shipBy) => [{ name, base64 }]

const printCutoffClean = typeof module !== 'undefined' ? require('./cutoff.js').cutoffClean : cutoffClean;
const printBusy = typeof module !== 'undefined' ? require('./cropper-bridge.js').BRIDGE_BUSY : BRIDGE_BUSY;

// The seller's print times, cleaned: valid HH:MM only, no repeats, earliest first, at most 6.
function printTimesClean(raw) {
  const ok = (Array.isArray(raw) ? raw : []).filter(t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t));
  return [...new Set(ok)].sort().slice(0, 6);
}

// The latest of these times that has already come round (ms), local time.
function printLatest(times, now) {
  let best = 0;
  for (const t of times) {
    const [h, m] = t.split(':').map(Number);
    const d = new Date(now); d.setHours(h, m, 0, 0);
    if (d.getTime() > now) d.setDate(d.getDate() - 1);
    best = Math.max(best, d.getTime());
  }
  return best;
}

// The next moment (ms) one of these times comes round, strictly after `now`, local time.
function printNextTime(times, now) {
  let best = null;
  for (const t of times) {
    const [h, m] = t.split(':').map(Number);
    for (let day = 0; day <= 1; day++) {
      const d = new Date(now); d.setDate(d.getDate() + day); d.setHours(h, m, 0, 0);
      if (d.getTime() > now) { if (best === null || d.getTime() < best) best = d.getTime(); break; }
    }
  }
  return best;
}

// D675: the next cutoff — everything that must ship by it is printed now. A print time exactly on a cutoff is for THIS cutoff (R480C).
function printShipBy(cutoff, now) {
  const clean = printCutoffClean(cutoff);
  if (!clean) return null;
  const d = new Date(now); d.setHours(clean.hour, clean.minute, 0, 0);
  if (d.getTime() < now) { d.setDate(d.getDate() + 1); d.setHours(clean.hour, clean.minute, 0, 0); }
  return d.getTime();
}

const printSay = (title, message, buttons, id) => chrome.notifications.create(id || '', {
  type: 'basic', iconUrl: 'icons/icon128.png', title: 'Kartaan Dispatch — ' + title, message,
  ...(buttons ? { buttons: buttons.map(t => ({ title: t })), requireInteraction: true } : {}),
});
// Dispatch's order list (order-list.js). It never stops a print: trouble with it is said in the run list.
const printList = async (p, ids, fields) => {
  if (typeof kcOrdersNote !== 'function' || !ids.length) return;
  await kcOrdersNote(p, ids, fields).catch(e => printNote(p, 'The order list could not be written: ' + (e && e.message || e)));
};
// What waits for his order record is sent (record-send.js), queued behind this print. It never stops a print.
const printRecord = () => { if (typeof recordSoon === 'function') recordSoon(); };
// He downloaded a Meesho label file himself: were those orders printed? The ids wait in storage for his answer.
const PRINT_HAND = 'kcPrintHand';
async function printAskHand(ids) {
  await chrome.storage.local.set({ [PRINT_HAND]: ids });
  return printSay('Meesho', 'You downloaded a Meesho label file yourself. Dispatch made labels for ' + ids.length + (ids.length === 1 ? ' order' : ' orders')
    + ' (' + ids.join(', ') + ') and has no Yes for ' + (ids.length === 1 ? 'it' : 'them') + '. Did you print ' + (ids.length === 1 ? 'it' : 'them') + ' yourself?', ['Yes, printed', 'No'], PRINT_HAND);
}
// One line of what a run did, kept for the panel. `bridge` is 'ok' or the cropper's own reason, when the run got as far as asking it.
async function printNote(p, text, bridge) {
  const log = (await chrome.storage.local.get(PRINT_LOG))[PRINT_LOG] || [];
  await chrome.storage.local.set({ [PRINT_LOG]: [{ ts: Date.now(), p, text, ...(bridge ? { bridge } : {}) }, ...log].slice(0, 20) });
}
// Before a print run (D1746): the check-in's own accept step for this platform, waited for, so what it accepts is printed too.
// Returns '' or why it did not run to the end. It never stops the print.
const PRINT_ACCEPT_MAX_MS = 10 * 60 * 1000, PRINT_ACCEPT_START_MS = 90 * 1000;
async function acceptBeforePrint(p, byHand) {
  if (typeof startAcceptRun !== 'function') return '';
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(() => void chrome.runtime.lastError), 20000);
  try {
    const s = await autoSettings();
    if (!s.enabled) return '"Let it accept orders for me" is switched off';
    const off = await acceptOff(p, s);
    if (off) return off[1];
    await startAcceptRun(p, s);
    for (let t0 = Date.now(), tryAt = t0, tries = 0; Date.now() - t0 < PRINT_ACCEPT_MAX_MS - PRINT_ACCEPT_START_MS;) {
      const st = (await chrome.storage.local.get(ACCEPT_STATE_KEY[p]))[ACCEPT_STATE_KEY[p]];
      if (!st || !st.running) return '';
      if (st.started === false && Date.now() - tryAt > PRINT_ACCEPT_START_MS) {
        await endAcceptRun(p, 0);
        if (p !== 'flipkart' || (tries = await printFrontWait(tries, byHand)) < 0) return 'the orders page did not start accepting';
        tries++; await startAcceptRun(p, s); const wid = await ownWindowId(p);   // R1170-13: started again after 1, 4, 5 minutes (D2002), its window and tab to the front
        await printToFront(Number.isInteger(wid) ? (await chrome.tabs.query({ windowId: wid }))[0] || { windowId: wid } : null); t0 = tryAt = Date.now();
      }
      await new Promise(r => setTimeout(r, 2000));
    }
    await endAcceptRun(p, PRINT_ACCEPT_START_MS);   // or it would go on under the print
    return 'accepting was still going after 10 minutes';
  } catch (e) { return String(e && e.message || e); } finally { clearInterval(alive); }
}
// The orders page of a platform in a window this run opens itself (null: no address known yet, or Chrome refused: the old way then, an open tab).
const printOwn = async p => {
  if (typeof openInOwnWindow !== 'function') return null;
  const url = p === 'amazon' ? (typeof AMZ_LIST === 'string' ? AMZ_LIST + 1 : '') : p === 'flipkart' ? (typeof fkwTabUrl === 'string' ? fkwTabUrl : '') : typeof meeshoOrdersUrl === 'function' ? await meeshoOrdersUrl() : '';
  return url ? openInOwnWindow('print_' + p, url) : null;
};
// A hidden Flipkart page at print time (R1170-13, D2002): its tab and window to the front and the walk again, 3 times over 10 minutes, then today's failure.
// A try still stops when he uses the computer (the walk's own 3 idle minutes); a walk that failed made no labels, so nothing prints twice.
const PRINT_FRONT_MIN = [1, 4, 5];
// Waits for try i (1, 4 then 5 minutes, a Chrome call every 20 s so the worker is not stopped): the index of the try it may make, or -1 when none is left.
// A timed print with him at the computer at a try: none is made, nothing comes to the front under his hands (C19), and it gives up as today (he can see the page himself).
async function printFrontWait(i, byHand) {
  if (i >= PRINT_FRONT_MIN.length) return -1;
  for (const end = Date.now() + PRINT_FRONT_MIN[i] * 60000; Date.now() < end;) { chrome.runtime.getPlatformInfo(() => void chrome.runtime.lastError); await new Promise(r => setTimeout(r, Math.min(20000, end - Date.now()))); }
  return !byHand && typeof computerInUse === 'function' && await computerInUse() ? -1 : i;   // his own Print now: his action, tried while he is there (Control, 22 Dec)
}
async function printFront(p, tab, go, byHand) {
  for (let i = 0; ; i++) {
    try { return await go(); } catch (e) {
      if (p !== 'flipkart' || !/page: hidden/.test(String(e && e.message)) || (i = await printFrontWait(i, byHand)) < 0) throw e;
      await printToFront(tab || (await chrome.tabs.query({ url: 'https://seller.flipkart.com/*' }))[0]);
    }
  }
}
async function printToFront(tab) {   // why the catch is safe: the next try says in the run log what the page shows
  try { if (tab && Number.isInteger(tab.windowId)) await chrome.windows.update(tab.windowId, { focused: true }); if (tab && Number.isInteger(tab.id)) await chrome.tabs.update(tab.id, { active: true }); }
  catch (e) { console.log('[Kartaan Dispatch] could not bring the Flipkart page to the front: ' + e); }
}
const printOwnClose = p => typeof closeOwnWindow === 'function' ? closeOwnWindow('print_' + p) : undefined;
const printName = platform => platform.charAt(0).toUpperCase() + platform.slice(1);
const goId = (p, at) => 'kcPrintGo_' + p + '_' + at;      // "Print now?"
// "got N?": one pop-up for all open questions of a platform, named after the newest print and how many it asks about, so a tap answers only what it showed.
const askId = (p, list) => 'kcPrintAsk_' + p + '_' + list[list.length - 1].at + (list.length > 1 ? '_' + list.length : '');

// A run's pop-up, put on screen from its record (the record keeps the words, so it can be shown again after a restart).
const printShow = (p, rec) => printSay(printName(p), rec.msg, ['Print now'], goId(p, rec.at));
const PRINT_ASKS = 'kcPrintAsks_';
const asksGet = async p => (await chrome.storage.local.get(PRINT_ASKS + p))[PRINT_ASKS + p] || [];
const hm = ms => new Date(ms).toTimeString().slice(0, 5);   // 13:45
const asksPut = (p, list) => list.length ? chrome.storage.local.set({ [PRINT_ASKS + p]: list }) : chrome.storage.local.remove(PRINT_ASKS + p);
// The open questions' pop-up (his picture, 15 Dec): one print as it was asked; two or more in one line, Yes for all, No opens the panel.
async function askShow(p) {
  const list = await asksGet(p); if (!list.length) return;
  const many = list.map(a => a.n + ' at ' + hm(a.paper || a.at)), words = list.length === 1 ? list[0].msg
    : 'Printed ' + many.slice(0, -1).join(', ') + ' and ' + many[many.length - 1] + ' — did you get all ' + list.reduce((n, a) => n + a.n, 0) + '?';
  return printSay(printName(p), words, list.length === 1 ? ['Yes, got them', 'No'] : ['Yes, got them all', 'No, open the panel'], askId(p, list));
}
// A print is on paper: its question joins the open ones and the old pop-up goes (one names them all). An order in two belongs to the newest print only.
async function askAdd(p, rec) {
  const old = (await asksGet(p)).filter(a => a.at !== rec.at);   // the same print added twice (the worker stopped between the two writes)
  if (old.length) chrome.notifications.clear(askId(p, old));
  for (const a of old) a.orderIds = a.orderIds.filter(id => !rec.orderIds.includes(id));
  await asksPut(p, [...old, rec]);
  await chrome.storage.local.remove(PRINT_RUN + p);
}

// Everything that changes the print records runs one after another, never two at once.
let printChain = Promise.resolve();
const printSerial = fn => { const job = printChain.then(fn); printChain = job.catch(() => {}); return job; };

const printQueued = new Set();   // platforms whose print time has come while another print has the turn; saved for the status
const queuedSay = () => chrome.storage.local.set({ kcPrintQueued: [...printQueued] });
const runGet = async p => (await chrome.storage.local.get(PRINT_RUN + p))[PRINT_RUN + p];
// A run's pop-ups and PDFs: gone once the run is over or replaced, so none of it can act again.
async function runClean(p, at) {
  chrome.notifications.clear(goId(p, at));
  await chrome.storage.session.remove(PRINT_PDFS + p + '_' + at);
}
// The platform's one record. A different print time replaces the old run.
async function runPut(p, rec) {
  const old = await runGet(p);
  if (old && old.at !== rec.at) await runClean(p, old.at);
  if (rec.state !== 'waiting') await chrome.alarms.clear(PRINT_WAIT + p);
  await chrome.storage.local.set({ [PRINT_RUN + p]: rec.state === 'waiting' ? { ...rec, seen: Date.now() } : rec });   // seen: when a waiting print was last looked at
}
async function runEnd(p) {
  const old = await runGet(p);
  if (old) await runClean(p, old.at);
  await chrome.alarms.clear(PRINT_WAIT + p);
  await chrome.storage.local.remove(PRINT_RUN + p);
}

// A "Print now?" pop-up for this print time. Asked once: the same time again changes nothing.
async function printOffer(p, at, message) {
  const old = await runGet(p);
  if (old && old.at === at && old.state === 'offer') return;
  const rec = { at, state: 'offer', msg: message };
  await runPut(p, rec); await printShow(p, rec);
}

// Which print goes before a check-in round, as words, or '': one that runs or waits first, then one that is due.
async function printTurn() {
  const saved = await chrome.storage.local.get([PRINT_NEXT, ...PRINT_PLATFORMS.map(p => PRINT_RUN + p)]), next = saved[PRINT_NEXT] || {}, now = Date.now();
  const open = PRINT_PLATFORMS.find(p => ['printing', 'waiting'].includes((saved[PRINT_RUN + p] || {}).state));
  const due = PRINT_PLATFORMS.find(p => printSources[p] && next[p] - now <= PRINT_ACCEPT_MAX_MS && now - next[p] <= PRINT_LATE_MS);
  return open ? 'the ' + printName(open) + ' print' : due ? 'the ' + new Date(next[due]).toTimeString().slice(0, 5) + ' ' + printName(due) + ' print' : '';
}

// A print waits here for a round or an accept run to end its step. After 10 minutes that is closed and the print goes.
async function printTakeTurn(p, rec) {
  if (typeof roundBusy !== 'function') return;
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(() => void chrome.runtime.lastError), 20000), start = Date.now(); let last = '';
  try {
    for (let words; (words = await roundBusy());) {
      if (words !== last) await runPut(p, { ...rec, waitsFor: last = words });
      if (Date.now() - start <= PRINT_ACCEPT_MAX_MS - PRINT_ACCEPT_START_MS) { await new Promise(r => setTimeout(r, 2000)); continue; }
      await Promise.all(Object.keys(CHECKIN_SITES).map(async k => { if (ACCEPT_STATE_KEY[k]) await endAcceptRun(k, PRINT_ACCEPT_START_MS); await closeOwnWindow(k); }));
      await releaseRoundLock();
      return await printNote(p, 'Waited 10 minutes for ' + words + ', so that was closed and the print went on.');
    }
  } finally { clearInterval(alive); if (last) await runPut(p, rec); }
}

// The platform's print times, and its next print time; null when it has no times or no cutoff to print for.
const printPlan = (saved, p) => {
  const times = printTimesClean(((saved[PRINT_KEY] || {})[p] || {}).times);
  return { times, due: printCutoffClean((saved.kcCutoff || {})[p]) ? printNextTime(times, Date.now()) : null };
};

// Set (or clear) each platform's next print alarm. The time is also written down: an alarm Chrome lost while the browser was shut is asked about (D664).
async function printSchedule() {
  const saved = await chrome.storage.local.get([PRINT_KEY, 'kcCutoff', PRINT_NEXT]);
  const next = saved[PRINT_NEXT] || {};
  for (const p of PRINT_PLATFORMS) {
    const name = PRINT_PREFIX + p, { due } = printPlan(saved, p);
    if (due === null) {   // switched off: no alarm, and its "Print now?" goes too (a "got N?" stays: it is about labels already out, kcPrintAsks_)
      await chrome.alarms.clear(name); delete next[p];
      const rec = await runGet(p);
      if (rec && (rec.state === 'offer' || rec.state === 'waiting')) await runEnd(p);
      continue;
    }
    const existing = await chrome.alarms.get(name);
    if (existing && existing.scheduledTime <= Date.now()) continue;   // overdue and not fired yet: it fires and is handled, never replaced
    if (!existing && !printQueued.has(p) && next[p] && Date.now() - next[p] > PRINT_LATE_MS) await printOffer(p, next[p], 'The computer was off at the print time. Print now?');
    next[p] = due;
    if (!(existing && existing.scheduledTime === due)) chrome.alarms.create(name, { when: due });
  }
  await chrome.storage.local.set({ [PRINT_NEXT]: next });
}

// The print step, behind one switch: how the finished PDFs reach paper. Both open each PDF in a tab (print.html).
// 'silent' (the default, his R480 ruling) also asks the page to print by itself: with Chrome started with the
// kiosk-printing setting that goes straight to the default printer; without it Chrome shows its own print box, so
// the labels are always in front of him and a print is never lost. 'box' only shows them and waits for him to press Print.
const printTabs = suffix => async (key, outputs) => {
  await chrome.storage.session.set({ [key]: outputs.map(o => o.base64) });
  for (let i = 0; i < outputs.length; i++) await chrome.tabs.create({ url: chrome.runtime.getURL('print.html?k=' + key + '&i=' + i + suffix) });
};
const PRINT_MODES = { silent: printTabs('&s=1'), box: printTabs('') };

// One print for the platform's print time `at`: labels for everything due by the cutoff that print time looks at, put in front of the
// seller, then the count question. `since` is when it first had to wait. Callers hold the print chain.
// `byHand`: he pressed Print now himself (the panel, or the notice button): the source need not wait for 3 idle minutes, as with a check-in round he starts by hand.
// `only` 1: the one-order test print (his D1734): the source takes one order, and labels kept from an earlier try are not used.
// First it asks the Kartaan Bridge's queue (R1059, turn.js); one the Bridge refuses for this profile prints nothing and its why goes in the run log.
async function printStart(p, at, since = Date.now(), byHand = false, only = 0) {
  await runPut(p, { at, state: 'printing', since });   // before the queue: a reload or restart while it waits still finds this print and offers it again
  return typeof turnHold !== 'function' ? printStartRun(p, at, since, byHand, only) : turnHold('print', t => printStartRun(p, at, since, byHand, only, t), async why => { await runEnd(p); await printNote(p, why); }, byHand);
}
// R1219: a stop is not the end (but a one-order test never comes back as a full print). A fault is tried once more by itself, minutes later, after the portal page is reloaded; the stop is kept
// (toolbar mark until a print works, and handed to the Bridge by ai-drive.js) and says plainly what to do. Returns the words said.
async function printStopped(p, at, message) {
  const all = (await chrome.storage.local.get(PRINT_STOP))[PRINT_STOP] || {}, tries = (all[p] || {}).at === at ? all[p].tries : 0, retrying = !tries;
  const text = message + (retrying ? ' Dispatch reloads the ' + printName(p) + ' page and tries once more in ' + PRINT_RETRY_MIN + ' minutes by itself.' : ' Press Print now in the Dispatch panel, or print by hand from the ' + printName(p) + ' page.');
  await chrome.storage.local.set({ [PRINT_STOP]: { ...all, [p]: { at, text, when: Date.now(), tries: tries + (retrying ? 1 : 0), retrying } } });
  if (retrying) chrome.alarms.create(PRINT_RETRY + p, { delayInMinutes: PRINT_RETRY_MIN });
  return text;
}
async function printRetry(p) {
  const rec = ((await chrome.storage.local.get(PRINT_STOP))[PRINT_STOP] || {})[p];
  if (!rec || await runGet(p)) return;   // a print for this platform is going or waiting already
  if (!(await computerInUse())) {   // C19: a page he is using is never reloaded under him
    for (const t of await chrome.tabs.query({ url: PRINT_PORTAL[p] })) await chrome.tabs.reload(t.id);
    await new Promise(r => setTimeout(r, 15000));   // the page loads again
  }
  await printSerial(() => printWait(p, rec.at, Date.now()));
  const now = ((await chrome.storage.local.get(PRINT_STOP))[PRINT_STOP] || {})[p];
  const run = await runGet(p);
  if (now && now.when === rec.when && !(run && run.state === 'waiting')) await printStopClear(p);   // the new try ended with no new stop: nothing more is promised, so the box and the mark go; one still waiting for him to leave the computer has not ended, its stop stays
}
// The mark on the toolbar button: while any platform's stop is kept, until a print for it works (D2085).
async function printMark() {
  const n = Object.keys((await chrome.storage.local.get(PRINT_STOP))[PRINT_STOP] || {}).length;
  await chrome.action.setBadgeText({ text: n ? '!' : '' });
  if (n) await chrome.action.setBadgeBackgroundColor({ color: '#B3261E' });
}
async function printStopClear(p) {
  const all = (await chrome.storage.local.get(PRINT_STOP))[PRINT_STOP] || {};
  if (all[p]) { delete all[p]; await chrome.storage.local.set({ [PRINT_STOP]: all }); }
}
// R1072 (his D1914): a print not over 30 minutes after it got its turn is given up, so later prints and check-ins go on. The clock starts once
// the computer, a round and the Bridge's queue have let it go, and a later wait for the Bridge's turn is added back. Longest real prints seen: ~4 minutes.
const PRINT_GIVE_UP_MS = 30 * 60 * 1000;
async function printStartRun(p, at, since, byHand, only, turn) {
  const limit = { end: Infinity, step: '' }, over = {}; let timer;
  const late = new Promise(res => { const tick = () => { timer = Date.now() >= limit.end ? res(over) : setTimeout(tick, Math.min(60000, Math.max(1000, limit.end - Date.now()))); }; tick(); });
  try {
    const r = await Promise.race([printRunBody(p, at, since, byHand, only, turn, limit), late]);
    if (r !== over) return r;
  } finally { clearTimeout(timer); }
  limit.gone = true;   // the stuck run may still wake: it then prints nothing and says nothing
  const msg = 'Gave up the ' + hm(at) + ' ' + printName(p) + ' print after 30 minutes: it was still at ' + (limit.step || 'its first step') + '. Nothing more was printed. The next prints and check-ins go on.';
  await runEnd(p); await printOwnClose(p); await printNote(p, msg);
  return printSay(printName(p), msg);
}
async function printRunBody(p, at, since, byHand, only, turn, limit) {
  chrome.notifications.clear(goId(p, at));   // a "Print now?" for this time is spent
  const name = printName(p);
  const stop = async (message, bridge, fault) => { if (limit.gone) return; await runEnd(p); const text = fault && !only ? await printStopped(p, at, message) : message; await printNote(p, text, bridge); return printSay(name, text); };   // fault: a stop that may pass, kept and tried once more (printStopped)
  const again = async () => { const t0 = Date.now(); if (turn) await turn.again(); limit.end += Date.now() - t0; };
  // Meesho calls a label "Downloaded" once it is made, so Click never picks that order again: any failure after that says where the labels are.
  let left = '';
  try {
    const saved = await chrome.storage.local.get([PRINT_KEY, 'kcCutoff']);
    const source = printSources[p];
    // The cutoff comes from the latest print time that has come round, not from the moment of the click: a late "Print now" is still for today's orders.
    const shipBy = printShipBy((saved.kcCutoff || {})[p], Math.max(at, printLatest(printPlan(saved, p).times, Date.now())));
    if (shipBy === null) return await stop('There is no cutoff set for ' + name + ', so Dispatch cannot tell what to print. Nothing was printed.');
    // Labels already made are kept when the cropper fails them: making them changes the platform (Meesho stops saying "Not Downloaded"; Flipkart moves the order to
    // Pending RTD), so they are never walked for twice. Meesho: kept labels are used INSTEAD of a walk. Flipkart (R969): a retry of the same print time uses them alone;
    // a later print walks again and prints them too. Flipkart's are kept in storage that outlives a Chrome restart, for 2 days (one print a day must still find them).
    const heldKey = 'kcPrintHeld_' + p, box = p === 'flipkart' ? chrome.storage.local : chrome.storage.session, held = ((await box.get(heldKey))[heldKey]) || null;
    const stash = held && !only && Date.now() - held.ts < (p === 'flipkart' ? 48 : 6) * 3600000 ? held : null, reuse = stash && (p !== 'flipkart' || stash.at === at);
    const spare = only && held;   // the one-order test never writes over, or drops, labels that are being kept
    if (p === 'flipkart' && held && !stash && !only) { await box.remove(heldKey); await printNote(p, 'Flipkart labels kept from an earlier print are over 2 days old and are dropped: print them from Downloads, then press Mark RTD yourself.'); }
    const hold = async g => {
      if (spare || p === 'amazon' || !g || Array.isArray(g) || !g.files || !g.files.length || !(p === 'flipkart' || g.openBox || (g.orderIds && g.orderIds.length))) return false;
      try { await box.set({ [heldKey]: { ts: reuse ? stash.ts : Date.now(), at, got: g } }); }
      catch (e) { console.log('[Kartaan Click] could not keep the labels: ' + e); return false; }   // too big to keep: the real reason is still said
      left = p === 'meesho' ? PRINT_MEESHO_KEPT : PRINT_FLIPKART_KEPT;
      return true;
    };
    await printTakeTurn(p, { at, state: 'printing', since });
    if (turn) await turn.again();   // the Bridge gave the turn away while it was lost: wait for it again before the seller pages
    limit.end = Date.now() + PRINT_GIVE_UP_MS; limit.step = 'the start';
    if (p === 'flipkart' || p === 'meesho') { const why = await acceptBeforePrint(p, byHand); if (why) await printNote(p, 'Before printing, not all orders may be accepted: ' + why); }
    // Flipkart and Meesho: the run opens its OWN maximised window for the orders page (as check-ins do) and closes it when the labels are in, so a seller tab he left open, or none, does not matter.
    await again();
    limit.step = 'the ' + name + ' orders page';
    const own = !reuse ? await printOwn(p) : null;
    // Orders on paper whose question is still open are not fetched again (Meesho picks a label it made and got no Yes for): a No puts them back.
    const open = (await asksGet(p)).flatMap(a => a.orderIds), skip = open.length ? { skip: open } : {};
    let got; try { got = reuse ? stash.got : await printFront(p, own, () => source(shipBy, { byHand, step: s => { limit.step = s; }, ...(only ? { only } : {}), ...skip, ...(own ? { tab: own } : {}) }), byHand); } finally { if (own) await printOwnClose(p); }   // a list of files, or { files, orderIds }: the ids the walk fetched (N9)
    // R969: Flipkart labels kept from an earlier print go with this one; Mark RTD counts from before THEY were made. File names stay unique (a left-out label is named by file).
    if (stash && !reuse && p === 'flipkart' && got && !Array.isArray(got)) got = { ...got, files: stash.got.files.map((f, i) => ({ ...f, name: 'Flipkart_kept_' + (i + 1) + '.pdf' })).concat(got.files), markJob: stash.got.markJob || got.markJob };
    if (p === 'flipkart' && got && got.markJob && !got.afterPrint && typeof fkwIo !== 'undefined') got.afterPrint = fkwIo.after();   // a function is not kept with the labels
    const files = Array.isArray(got) ? got : got && got.files, fetched = got && !Array.isArray(got) && Array.isArray(got.orderIds) ? got.orderIds : null;
    if (!files || files.length === 0) return await stop('Nothing to print.' + (got && got.note ? ' ' + got.note : '') + (open.length ? ' ' + open.length + ' order(s) wait for your answer to an earlier print.' : ''));
    if (p === 'meesho' && fetched && (fetched.length || got.openBox)) left = PRINT_MEESHO_LEFT;
    if (p === 'amazon' && got.booked) left = ' The Amazon pickup is booked; the labels stay on Amazon and Dispatch fetches them again at the next print, so do not book them again.';
    limit.step = 'the Label Cropper';
    let r = await bridgeRun({ platform: p, files }).catch(async e => { await hold(got); throw e; });
    const stored = r.ok || await hold(got);   // whatever the reason (busy, page broke)
    const flipkartLost = p === 'flipkart' && !stored;
    if (!r.ok && r.reason === printBusy && flipkartLost) return await stop('The Label Cropper is busy. ' + files.length + ' Flipkart label file(s) could not be kept: those orders already moved to Pending RTD (Flipkart does that when Print Labels is pressed) and their labels were not printed: print them from Downloads, then press Mark RTD yourself. Nothing was marked.');
    if (!r.ok && r.reason === printBusy) {   // something else is using the cropper: try again in a minute, same record
      await runPut(p, { at, state: 'waiting', since, msg: PRINT_WAIT_MSG });
      return chrome.alarms.create(PRINT_WAIT + p, { delayInMinutes: 1 });
    }
    if (r.ok && !spare) await box.remove(heldKey);
    if (!r.ok && flipkartLost) left = ' The Flipkart order(s) already moved to Pending RTD (Flipkart does that when Print Labels is pressed); their label file(s) are in your Downloads folder. Nothing was marked.';
    if (!r.ok) return await stop('Labels were not made: ' + r.reason + (/[.!?]$/.test(r.reason) ? '' : '.') + ' Nothing was printed.' + left, r.reason, true);
    // Meesho's file may not hold exactly what was ticked: what came is read from it, and only what was not printed before goes to paper.
    // An open question's orders that Meesho put in this file anyway are cut out of it, as orders made outside this print are (handMade).
    const withOpen = g => g && !Array.isArray(g) && open.length ? { ...g, handMade: (g.handMade || []).concat(open) } : g;
    let came = p === 'meesho' && fetched && r.rows.length && typeof mlwCheckFile === 'function' ? await mlwCheckFile(withOpen(got), r, bridgeRun, mlwIo.markMade, kcDropPages) : null;
    const older = !!came && !only && !!(got.openBox || reuse);   // these labels were made earlier: the list itself is not read yet
    if (came && (older || came.missing && came.missing.length && !(got && got.trouble))) {   // another try for the labels that did not come, each in a window of its own (R981); not after Meesho's "Temporary Issue": the rest waits for the next print (D2078)
      const again = async (ids, more) => { const w = await printOwn(p); try { return withOpen(await source(shipBy, { byHand, ...(ids ? { ids } : {}), skip: open.concat(more || []), ...(w ? { tab: w } : {}) })); } finally { if (w) await printOwnClose(p); } };
      came = await mlwRetry(came, again, bridgeRun, mlwIo.markMade, kcDropPages, older);
    }
    if (came) r = came.r;
    if (came && came.none) return await stop('Nothing to print. ' + came.note);
    const mode = ((saved[PRINT_KEY] || {})[p] || {}).mode;
    // R967: "straight after printing" (read now, not at the run's start). Only when printing straight away: with 'box' nothing is on paper until he presses Print.
    const now = !!(got && !Array.isArray(got) && got.markJob) && mode !== 'box' && typeof fkwMarkAfterYes === 'function' && (((await chrome.storage.local.get(PRINT_KEY))[PRINT_KEY] || {})[p] || {}).rtd === 'print';
    await chrome.storage.session.remove((await asksGet(p)).map(a => PRINT_PDFS + p + '_' + a.at));   // the small session store: older prints' files go BEFORE these are written (their tabs read them long ago)
    if (limit.gone) return;
    await (Object.prototype.hasOwnProperty.call(PRINT_MODES, mode) ? PRINT_MODES[mode] : PRINT_MODES.silent)(PRINT_PDFS + p + '_' + at, r.outputs);
    // The platform's own step once the print is sent (Flipkart: save a ready copy). What marks an order done on the platform waits for his Yes below.
    const after = got && !Array.isArray(got) && typeof got.afterPrint === 'function' ? await got.afterPrint(r.outputs, { ordersOut: r.count.ordersOut, leftOut: r.leftOut || [], rtd: now }).catch(e => 'The labels were printed, but the step after it did not finish: ' + (e && e.message || e)) : '';
    // The orders a Yes marks printed are the ones the walk fetched, never the ones the cropper page says it read (N9).
    // A file the cropper left out (leftOut names it) is not printed, so its order is not marked: the walk's files and ids go in the same order.
    const out = new Set((r.leftOut || []).map(x => x && x.file)), kept = fetched && fetched.length === files.length ? fetched.filter((id, i) => !out.has(files[i].name)) : fetched;
    const orderIds = came ? came.orderIds : fetched ? kept.filter(id => typeof id === 'string' && !r.alreadyPrinted.includes(id))
      : r.rows.filter(o => o && typeof o.orderId === 'string' && !r.alreadyPrinted.includes(o.orderId)).map(o => o.orderId);
    const rec = { at, paper: Date.now(), orderIds, n: r.count.ordersOut, ...(got && !Array.isArray(got) && got.markJob ? { mark: { ...got.markJob, ordersOut: r.count.ordersOut, leftOut: (r.leftOut || []).length } } : {}), msg: 'Printed ' + r.count.ordersOut + ' — did you get ' + r.count.ordersOut + '? ' + askNo(p, now ? { rtd: 'print' } : null) + ' ' + r.count.text + (got && !Array.isArray(got) && got.note ? ' ' + got.note : '') + (came && came.note ? ' ' + came.note : '') + (after ? ' ' + after : '') + (r.notRecorded ? ' NOT in your order record yet: ' + r.notRecorded + '. Dispatch sends it again by itself.' : '') };
    // R967: pressed once the print is recorded (a stop mid-press loses no question); his answer then only marks the labels printed.
    const job = rec.mark;
    if (now) { delete rec.mark; rec.rtd = 'print'; }
    await askAdd(p, rec);
    await printList(p, orderIds, { made: Date.now() });
    await printStopClear(p);   // a print that works ends its earlier stop
    await printNote(p, rec.msg + (now ? ' Pressing Mark RTD now, straight after printing; if no line follows, press it yourself on Flipkart > Pending RTD.' : ''), 'ok');
    printRecord();   // after the labels are on paper, never before
    if (now) {
      const marked = await fkwMarkAfterYes({ ...job, late: false }), all = /^Mark RTD pressed on (\d+) of \1 order/.exec(marked);
      if (all && Number(all[1]) === orderIds.length) await printList(p, orderIds, { rtd: Date.now() });
      await printNote(p, 'Straight after printing: ' + marked);
      const list = await asksGet(p), a = list.find(x => x.at === at);   // what the press did, for a No and the question's words
      if (a) { a.rtdSaid = marked; await asksPut(p, list); }
    }
    return askShow(p);
  } catch (e) {
    if (e && e.used) return printWait(p, at, since);   // he came back before any label was made: wait for 3 idle minutes again (N063)
    if (e && e.say) return stop(e.message);   // a walk's whole line (the Amazon walk)
    return stop('Something went wrong and nothing was printed: ' + (e && e.message || e) + left, undefined, true);
  }
}

// At a print time. Computer in use: wait for 3 idle minutes (N063), asking once if he wants it now (D793).
async function printWait(p, at, since) {
  const old = await runGet(p);
  if (!(await computerInUse())) return printStart(p, at, since);
  if (Date.now() - since > PRINT_WAIT_MS) {
    await runEnd(p);
    return printSay(printName(p), 'Print time passed while the computer was in use. Nothing was printed.');
  }
  if (!(old && old.at === at && old.state === 'waiting')) {
    const rec = { at, state: 'waiting', since, msg: PRINT_WAIT_MSG };
    await runPut(p, rec); await printShow(p, rec);
  } else await runPut(p, old);   // looked at again
  chrome.alarms.create(PRINT_WAIT + p, { delayInMinutes: 1 });
}

// An alarm. `firedAt` is when Chrome delivered it, taken before it queued: its lateness does not grow while earlier prints run.
const printFired = (alarm, firedAt) => {
  const isWait = alarm.name.startsWith(PRINT_WAIT);
  const p = alarm.name.slice((isWait ? PRINT_WAIT : PRINT_PREFIX).length);
  if (!isWait) { printQueued.add(p); queuedSay(); }
  return printSerial(async () => {
  if (!isWait) { printQueued.delete(p); await queuedSay(); }
  const late = alarm.scheduledTime !== undefined && firedAt - alarm.scheduledTime > PRINT_LATE_MS;
  const lateMsg = 'The computer was off at the print time. Print now?';   // D664: asks, never prints by itself
  if (isWait) {
    const rec = await runGet(p);
    if (!rec || rec.state !== 'waiting') return;
    return late ? printOffer(p, rec.at, lateMsg) : printWait(p, rec.at, rec.since);
  }
  if (printPlan(await chrome.storage.local.get([PRINT_KEY, 'kcCutoff']), p).due === null) return;   // switched off meanwhile
  const cur = await runGet(p);
  if ([cur, ...await asksGet(p)].some(r => r && r.at === alarm.scheduledTime)) return;   // this very time arrived twice
  await printSchedule();   // the next time is set BEFORE this print, which can take minutes: one that comes round meanwhile queues behind it
  await (late ? printOffer(p, alarm.scheduledTime, lateMsg) : printWait(p, alarm.scheduledTime, firedAt));
  });
};

// The seller's tap on a pop-up. It acts only on the run whose print time is in its id, and only in the state that pop-up is for.
const printClick = (id, button) => printSerial(async () => {
  if (id === PRINT_HAND) {
    const ids = (await chrome.storage.local.get(PRINT_HAND))[PRINT_HAND] || [];
    if (button === 0) { await printedMark('meesho', ids); await printList('meesho', ids, { printed: Date.now() }); }
    if (ids.length) await printNote('meesho', button === 0 ? 'You printed ' + ids.join(', ') + ' yourself: Dispatch will not print them.' : 'Not printed by hand: Dispatch prints ' + ids.join(', ') + ' at the next print.');
    await chrome.storage.local.remove(PRINT_HAND);
    return chrome.notifications.clear(id);
  }
  const m = /^kcPrint(Go|Ask)_([a-z]+)_(\d+)(_\d+)?$/.exec(id);
  if (!m) return;
  const [, kind, p, at] = m;
  if (kind === 'Ask') {   // only the questions that pop-up showed: none when one of them was answered elsewhere meanwhile
    const list = await asksGet(p);
    if (!list.length || askId(p, list) !== id) return chrome.notifications.clear(id);
    if (list.length > 1 && button !== 0) return typeof openPanel === 'function' ? openPanel() : undefined;   // a No to several prints does not say which: the panel has one Yes and No per print
    if (list.length === 1) return askAnswer(p, list[0].at, button === 0);
    // "Yes, got them all": each print marked printed, newest first, then ONE Mark RTD for all of them (Flipkart), counted from before the oldest print.
    const jobs = list.map(a => a.mark).filter(Boolean), sum = k => jobs.reduce((n, j) => n + (j[k] || 0), 0);
    const all = { job: jobs.length ? { ...jobs[0], ordersOut: sum('ordersOut'), leftOut: sum('leftOut') } : null, ids: list.filter(a => a.rtd !== 'print').flatMap(a => a.orderIds) };   // a print pressed straight after printing is not in this press
    for (const a of [...list].reverse()) if (!(await askAnswer(p, a.at, true, '', a === list[0] ? all : { job: null })).ok) return; return;
  }
  const rec = await runGet(p);
  if (!rec || String(rec.at) !== at || !['offer', 'waiting'].includes(rec.state)) return chrome.notifications.clear(id);
  return button === 0 ? printStart(p, rec.at, rec.since, true) : undefined;
});

// His answer to one print, from the pop-up, the panel or MCP (R975): the same for all three. Callers hold the print chain.
// `all` (only "Yes, got them all"): { job: the one Mark RTD for every print, or null on all but the last; ids: every print's orders }.
async function askAnswer(p, at, got, by = '', all = null) {
  const list = await asksGet(p), rec = list.find(a => a.at === at);
  if (!rec) return { ok: false, reason: 'That print is already answered.' };
  // D652: printed means downloaded AND printed, on his word. Marked first; the question goes only once that is recorded.
  if (got) {
    try { await printedMark(p, rec.orderIds); } catch (e) {
      const reason = 'The labels were printed, but Dispatch could not record it (' + (e && e.message || e) + '). Answer again, or they print again next time.';
      await askShow(p);   // the tapped pop-up is gone: bring it back so he can answer again
      await printNote(p, reason);
      await printSay(printName(p), reason);
      return { ok: false, reason };
    }
    await printList(p, rec.orderIds, { printed: rec.paper || Date.now() });   // printed when it went to paper, not when he answered
  }
  chrome.notifications.clear(askId(p, list));
  await chrome.storage.session.remove(PRINT_PDFS + p + '_' + at);
  // Two open Flipkart prints: their orders are on Pending RTD together and nobody can tell them apart. A Yes to the older one hands its Mark RTD on to the
  // next later print, pressed with that one's Yes, counted from before the older print. A No to a print takes the Mark RTD of the older ones away (it could press these).
  const rest = list.filter(a => a !== rec), next = !all && rec.mark && rest.find(a => a.at > at && a.mark);
  if (got && next) next.mark = { ...rec.mark, from: rec.mark.from || rec.paper || rec.at, ordersOut: rec.mark.ordersOut + next.mark.ordersOut, leftOut: (rec.mark.leftOut || 0) + (next.mark.leftOut || 0) };
  const takes = !got && rec.mark && !all ? [rec, ...rest.filter(a => a.at < at && a.mark)].map(a => a.mark.from).filter(Boolean) : [];   // Yes prints whose mark this No takes away
  if (!got && rec.mark && !all) for (const a of rest) if (a.at < at && a.mark) a.mark = null;
  await asksPut(p, rest);
  if (!all) await askShow(p);   // the questions left, if any, in one pop-up again
  const job = all ? all.job : got && next ? null : rec.mark, mark = got && job && typeof fkwMarkAfterYes === 'function';
  if (mark) await printNote(p, 'Answered' + by + ': got them. Pressing Mark RTD now; if no line follows, press it yourself on Flipkart > Pending RTD.');   // Chrome can stop the worker meanwhile
  let marked = mark ? await fkwMarkAfterYes({ ...job, late: Date.now() - (job.from || rec.paper || rec.at) > 3600000 }) : got && next ? 'Mark RTD for these is pressed with your Yes to the later Flipkart print.' : '';
  if (got && rec.rtd === 'print' && (/^Mark RTD pressed on (\d+) of \1 order/.exec(rec.rtdSaid || '') || [])[1] !== String(rec.orderIds.length))   // pressed early, not for every order
    marked = (marked ? marked + ' ' : '') + 'Straight after printing: ' + (rec.rtdSaid || 'Mark RTD may not have been pressed.') + ' Press it yourself on Flipkart > Pending RTD for any order still there.';
  if (got && rec.mark === null) marked = (marked ? marked + ' ' : '') + 'Mark RTD NOT pressed for the print at ' + hm(rec.paper || rec.at) + ': a later Flipkart print was answered No, so these cannot be told apart from it: press it yourself on Flipkart > Pending RTD.';   // Flipkart: Mark RTD only now, on his Yes
  await printNote(p, got ? 'Answered' + by + ': got them. Marked as printed.' + (marked ? ' ' + marked : '') : 'Answered' + by + ': no. Not marked as printed.' + (rec.mark ? ' Mark RTD was not pressed.' : ''));
  const ids = all ? all.ids : rec.orderIds, pressed = /^Mark RTD pressed on (\d+) of \1 order/.exec(marked);   // RTD goes on the list only when every printed order was pressed
  if (pressed && Number(pressed[1]) === ids.length) await printList(p, ids, { rtd: Date.now() });
  printRecord();
  if (marked) await printSay(printName(p), marked);
  if (!got) await printSay(printName(p), 'Not marked as printed. ' + (rec.rtd === 'print' ? 'Straight after printing: ' + (rec.rtdSaid || 'Mark RTD was being pressed; check Flipkart > Pending RTD.') + ' Every order on Flipkart\'s Ready to Dispatch needs its label printed from your Downloads folder before the courier comes.' : p === 'flipkart' ? 'Mark RTD was not pressed: the order(s) wait on Flipkart > Pending RTD.' + (takes.length ? ' Nor for the print(s) from ' + hm(Math.min(...takes)) + ' on that you answered Yes to: press it yourself for those too.' : '') : 'Dispatch prints these labels again at the next print, so do not print them yourself.'));
  return { ok: true, said: marked };
}

// At every worker start: a print that was cut off is asked about; a wait whose alarm is gone is asked only if it was looked at more than 5 minutes ago — a newer one goes on and prints by itself (D664).
async function printRecover() {
  // Closing the browser takes its pop-ups away; the record brings them back, once per browser run (not at every worker wake-up, which would
  // bring back a pop-up he closed on purpose). The mark in session storage goes with the browser.
  const again = !(await chrome.storage.session.get(PRINT_SHOWN))[PRINT_SHOWN];
  const shown = (await chrome.notifications.getAll()) || {};
  for (const p of PRINT_PLATFORMS) {
    try {   // one platform's trouble does not stop the others
      let rec = await runGet(p);
      const moved = rec && rec.state === 'asked'; if (moved) {   // a question Dispatch 1.8.14 or older left on the run record, and the print time it held back
        const { state, pendingAt, ...q } = rec;
        await askAdd(p, { ...q, n: q.n ?? q.orderIds.length }); rec = null;
        if (pendingAt && printPlan(await chrome.storage.local.get([PRINT_KEY, 'kcCutoff']), p).due !== null) await printOffer(p, pendingAt, 'Time to print. Print now?');
      }
      const open = await asksGet(p);
      if (open.length && (again || moved) && !shown[askId(p, open)]) await askShow(p);
      if (!rec) continue;
      if (rec.state === 'printing' && open.some(a => a.at === rec.at)) { await chrome.storage.local.remove(PRINT_RUN + p); if (!shown[askId(p, open)]) await askShow(p); }   // it printed; the worker stopped before its record and pop-up
      else if (rec.state === 'printing') await printOffer(p, rec.at, 'A print at ' + new Date(rec.at).toTimeString().slice(0, 5) + ' did not finish. Print now?');
      else if (rec.state === 'waiting' && !(await chrome.alarms.get(PRINT_WAIT + p))) await (Date.now() - (rec.seen || 0) > PRINT_LATE_MS ? printOffer(p, rec.at, 'The computer was off at the print time. Print now?') : Promise.all([chrome.alarms.create(PRINT_WAIT + p, { delayInMinutes: 1 }), again && !shown[goId(p, rec.at)] && printShow(p, rec)]));   // the alarm that woke this worker is already gone: only a wait nobody looked at for 5 minutes was off
      else if (again && !shown[goId(p, rec.at)]) await printShow(p, rec);
    } catch (e) { printLog('recover', 'Something went wrong bringing back a print question: ')(e); }
  }
  await chrome.storage.session.set({ [PRINT_SHOWN]: true });
}

// Anything that goes wrong outside a print itself is said to the seller too, and written to the console.
const printLog = (what, message) => e => {
  console.log('[Kartaan Click] print ' + what + ': ' + e);
  printSay('print', message + (e && e.message || e));
};
if (typeof chrome !== 'undefined' && chrome.alarms) {
  chrome.alarms.onAlarm.addListener(alarm => {
    const firedAt = Date.now();
    if (alarm.name.startsWith(PRINT_RETRY)) printRetry(alarm.name.slice(PRINT_RETRY.length)).catch(printLog('retry', 'Dispatch could not try the print again: '));
    else if (alarm.name.startsWith(PRINT_PREFIX) || alarm.name.startsWith(PRINT_WAIT)) printFired(alarm, firedAt).catch(printLog('time', 'Something went wrong at the print time: '));
  });
  chrome.notifications.onButtonClicked.addListener((id, button) => { printClick(id, button).catch(printLog('answer', 'Something went wrong with your answer: ')); });
  queuedSay();   // a queue goes with the worker that held it
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[PRINT_STOP]) printMark().catch(printLog('mark', 'Dispatch could not mark its button: '));
    if (area === 'local' && (changes[PRINT_KEY] || changes.kcCutoff)) printSerial(printSchedule).catch(printLog('schedule', 'Dispatch could not set the next print time: '));
  });
  printMark().catch(printLog('mark', 'Dispatch could not mark its button: '));
  printSerial(printRecover).catch(printLog('recover', 'Something went wrong bringing back a print question: '));
  printSerial(printSchedule).catch(printLog('schedule', 'Dispatch could not set the next print time: '));
}

// The panel's "Print now" for one platform: the same print as at a print time, started by hand. Never while that platform's print is going or waiting.
const printNow = (p, only = 0) => printSerial(async () => {
  if (!PRINT_PLATFORMS.includes(p)) return { ok: false, reason: 'Unknown platform.' };
  const old = await runGet(p);
  if (old && ['printing', 'waiting'].includes(old.state)) return { ok: false, reason: 'A print for ' + printName(p) + ' is already going or waiting.' };
  await printStart(p, Date.now(), undefined, true, only);
  const after = await runGet(p);
  return { ok: true, waiting: !!after && after.state === 'waiting' };
});
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.url !== chrome.runtime.getURL('panel.html') || !msg || !['KC_PRINT_NOW', 'KC_PRINT_ANSWER'].includes(msg.type)) return;   // only the panel, not a seller page's script
    (msg.type === 'KC_PRINT_NOW' ? printNow(msg.platform, msg.only === 1 ? 1 : 0) : typeof msg.got !== 'boolean' ? Promise.resolve({ ok: false, reason: 'No answer was given.' }) : printSerial(() => askAnswer(msg.platform, Number(msg.print), msg.got))).then(sendResponse, e => sendResponse({ ok: false, reason: String(e && e.message || e) }));
    return true;
  });
}

if (typeof module !== 'undefined') module.exports = { askAnswer, printAskHand, printTimesClean, printNextTime, printShipBy, printSources, printNow, printRetry };
