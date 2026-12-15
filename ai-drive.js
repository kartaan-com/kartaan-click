'use strict';
// AI drive: an AI app's tools for Dispatch, through the Kartaan Bridge on the same computer (his D1703, D1709).
// Loaded by the service worker and by the Node check.

const AI_OFF = 'Dispatch\'s "Let my AI run Dispatch" switch is off. Ask the seller to turn it on in the Dispatch panel, Tools tab.', AI_IDLE_MS = 60 * 60 * 1000;
// The alarm ticks every minute while awake, so a longer silence means the computer slept: that time is not idle time (R943, 11 Dec: off every morning).
const aiSlept = (st, now) => { const seen = Math.max(st.tick || 0, st.lastCall || 0); return st.tick && now - seen > 3 * 60 * 1000 ? now - seen : 0; };
const SHOPS = ['meesho', 'flipkart', 'amazon'], TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const aiRecord = saved => (typeof module !== 'undefined' ? require('./order-list.js').recordView : recordView)(saved);
const aiTurn = saved => (typeof module !== 'undefined' ? require('./order-list.js').turnWaiting : turnWaiting)(saved);
const aiAsks = saved => (typeof module !== 'undefined' ? require('./order-list.js').asksOpen : asksOpen)(saved).map(a => ({ platform: a.platform, print: a.print, printed_at: iso(a.paper), labels: a.labels, what_no_means: a.no }));
const iso = v => v == null ? null : new Date(v).toISOString();

function status(saved, version, state, now, waiting) {
  const platforms = {};
  for (const p of SHOPS) {
    const c = saved.kcCutoff && saved.kcCutoff[p], t = saved.kcPrintTimes && saved.kcPrintTimes[p];
    platforms[p] = { cutoff: c || null, print_times: (t && t.times) || [], next_print: iso(saved.kcPrintNext && saved.kcPrintNext[p]) };
  }
  const ci = saved.kcCheckin || {}, rec = aiRecord(saved);
  return { version, waiting_for_the_seller_to_leave_the_computer: waiting, waiting_for_its_turn: aiTurn(saved), open_questions: aiAsks(saved), minutes_left: Math.max(0, Math.ceil((AI_IDLE_MS - (now - (state.lastCall || 0))) / 60000)), platforms, order_record: { orders_waiting_to_be_written: rec.waiting, why: rec.why || null }, checkins: { on: ci.enabled === true, next_round: ci.enabled === true ? iso(saved.kcCheckinNext) : null } };
}

const lastRuns = saved => (Array.isArray(saved.kcPrintLog) ? saved.kcPrintLog : []).slice(0, 20).map(e => ({ at: iso(e && e.ts), platform: e && e.p, what: e && e.text }));
const checkinRows = saved => (Array.isArray(saved.kcCheckinLog) ? saved.kcCheckinLog : []).slice(0, 30).map(e => {
  const r = { at: iso(e && e.ts), site: e && e.site, clicked: (e && e.done) || [] };
  const names = { stoppedAt: 'stopped_at', signedOut: 'signed_out', timedOut: 'timed_out', failed: 'failed', skipped: 'skipped', onItAlready: 'seller_was_on_it', idleNote: 'note', roundError: 'error', acceptNote: 'accept_note', acceptStart: 'accept_limit' };
  for (const k in names) if (e && e[k]) r[names[k]] = e[k];
  return r;
});

// An ask the extension cannot take is said in plain words; aiCall turns the throw into the answer.
async function setCutoff(deps, a) {
  if (!a || !SHOPS.includes(a.platform)) throw new Error('platform must be meesho, flipkart or amazon.');
  if (typeof a.time !== 'string' || !TIME.test(a.time)) throw new Error('time must be HH:MM, 24-hour.');
  if (!Number.isInteger(a.remind_min) || a.remind_min < 0 || a.remind_min > 1439) throw new Error('remind_min must be a whole number from 0 to 1439.');
  const all = { ...((await deps.saved()).kcCutoff || {}), [a.platform]: { time: a.time, remindMin: a.remind_min } };
  await deps.putCutoff(all);
  return { platform: a.platform, time: a.time, remind_min: a.remind_min };
}
async function ask(fn, ok) {
  const r = await fn();
  if (!r.ok) throw new Error(r.reason);
  return ok(r);
}

async function aiCall(deps, tool, args) {
  try {
    const state = await deps.getState();
    if (!state || state.on !== true) return { ok: false, error: AI_OFF };
    const now = deps.now();
    if (now - (state.lastCall || 0) - aiSlept(state, now) > AI_IDLE_MS) {
      await deps.off('');
      return { ok: false, error: AI_OFF + ' (60 minutes with no request)' };
    }
    let result;
    if (tool === 'click_status') result = status(await deps.saved(), deps.version, state, now, await deps.waiting());
    else if (tool === 'click_last_runs') result = { runs: lastRuns(await deps.saved()) };
    else if (tool === 'click_checkin_log') result = { rounds: checkinRows(await deps.saved()) };
    else if (tool === 'click_set_cutoff') result = await setCutoff(deps, args);
    else if (tool === 'click_print_now') {
      if (!args || !SHOPS.includes(args.platform)) throw new Error('platform must be meesho, flipkart or amazon.');
      result = await ask(() => deps.printNow(args.platform), r => ({ started: true, waiting_for_the_seller_to_leave_the_computer: r.waiting, next: 'Read what happened with click_last_runs. The seller still answers whether the labels came out.' }));
    } else if (tool === 'click_answer_print') {
      if (!args || !SHOPS.includes(args.platform)) throw new Error('platform must be meesho, flipkart or amazon.');
      if (typeof args.print !== 'string' || !/^\d{13}$/.test(args.print)) throw new Error('print must be the id click_status gives in open_questions.');
      if (typeof args.got !== 'boolean') throw new Error('got must be true or false.');
      result = await ask(() => deps.answerPrint(args.platform, Number(args.print), args.got), () => ({ started: true, next: 'Read what happened with click_last_runs. On Flipkart, Mark RTD takes about a minute.' }));
    } else if (tool === 'click_checkin_now') result = await ask(() => deps.checkinNow(), r => ({ queued: true, waiting_for_the_seller_to_leave_the_computer: r.waiting, next: 'It starts within a minute once the computer has been left alone for 3 minutes. Read what happened with click_checkin_log.' }));
    else return { ok: false, error: 'Dispatch has no tool called that.' };
    const cur = await deps.getState();   // read again: a Stop pressed while this call ran must stay Stop
    if (cur && cur.on === true) await deps.setState({ ...cur, lastCall: now });
    return { ok: true, result };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

if (typeof module !== 'undefined') module.exports = { aiCall };
else {
  let port = null, helloTimer = null, queue = Promise.resolve();
  const saved = () => chrome.storage.local.get(['kcCutoff','kcPrintTimes','kcPrintNext','kcPrintLog','kcCheckin','kcCheckinNext','kcCheckinLog','kcRecord','kcOrders','kcCheckinWaitsPrint','kcPrintQueued',...SHOPS.map(p => 'kcPrintRun_' + p)]);
  const AI_PRINTS = 'kcAiPrints', CI_ALARM = 'kcAiCheckin', CI_ASK = 'kcAiCheckinAsk', CI_MAX_MS = 30 * 60 * 1000;
  // Everything the AI asked for that is still waiting for the seller to leave the computer alone.
  async function waiting() {
    const out = [];
    if ((await chrome.storage.session.get(CI_ASK))[CI_ASK]) out.push('check-in round');
    for (const p of PRINT_PLATFORMS) { const r = await runGet(p); if (r && r.state === 'waiting') out.push(printName(p) + ' print'); }
    return out;
  }
  // One print, started like the panel's Print now but through printWait: it waits for 3 idle minutes first (printNow does not). Answers at once.
  async function aiPrintNow(p) {
    const name = printName(p);
    if (await runGet(p)) return { ok: false, reason: 'A print for ' + name + ' is already open. The seller has to answer it first.' };
    if (!printCutoffClean(((await chrome.storage.local.get('kcCutoff')).kcCutoff || {})[p])) return { ok: false, reason: 'There is no cutoff set for ' + name + '. Set one with click_set_cutoff first.' };
    const now = Date.now(), inUse = await computerInUse();
    await chrome.storage.session.set({ [AI_PRINTS]: { ...((await chrome.storage.session.get(AI_PRINTS))[AI_PRINTS] || {}), [p]: now } });
    printSerial(() => printWait(p, now, now)).catch(printLog('ai', 'Something went wrong with the print your AI started: '));
    return { ok: true, waiting: inUse };
  }
  // The seller's answer to one print, handed on by his AI: the same step as the panel's Yes and No. Answers at once.
  async function aiAnswerPrint(p, at, got) {
    const r = await runGet(p);
    if (!r || r.state !== 'asked' || r.at !== at) return { ok: false, reason: 'That print is already answered, or its id is not one click_status gives.' };
    printSerial(async () => {
      const a = await askAnswer(p, at, got);
      await printNote(p, a.ok ? 'That answer came from your AI app.' : 'An answer from your AI app was not taken: ' + a.reason);
    }).catch(printLog('answer', 'Something went wrong with your answer: '));
    return { ok: true };
  }
  // One round, started by a one-minute alarm of its own. The round itself is the panel's "do one round now" (it accepts as the Accepting settings say).
  async function aiCheckinNow() {
    const s = await checkinSettings();
    if (!s.enabled) return { ok: false, reason: 'Check-ins are off. The seller turns them on in the Dispatch panel, Check-ins tab.' };
    const held = (await chrome.storage.local.get(CHECKIN_LOCK))[CHECKIN_LOCK];
    if (_roundInFlight || (held && Date.now() - held < LOCK_MAX_MS)) return { ok: false, reason: 'A check-in round is running now.' };
    if ((await chrome.storage.session.get(CI_ASK))[CI_ASK]) return { ok: false, reason: 'A check-in round from your AI is already waiting.' };
    await chrome.storage.session.set({ [CI_ASK]: Date.now() });
    chrome.alarms.create(CI_ALARM, { delayInMinutes: 1 });
    return { ok: true, waiting: await computerInUse() };
  }
  // A print the AI started that is still waiting for the computer to be left alone does not print after the switch is off. One already open (labels made, question asked) is the seller's.
  async function endAiPrints() {
    const mine = (await chrome.storage.session.get(AI_PRINTS))[AI_PRINTS] || {};
    await chrome.storage.session.remove(AI_PRINTS);
    for (const p of Object.keys(mine)) {
      const r = await runGet(p);
      if (r && r.state === 'waiting' && r.at === mine[p]) { await runEnd(p); }
    }
  }
  async function ciDrop(note) {
    chrome.alarms.clear(CI_ALARM); await chrome.storage.session.remove(CI_ASK);
    if (note) await checkinLog({ site: '\u2014', done: [], idleNote: note });
  }
  async function ciTick() {
    const at = (await chrome.storage.session.get(CI_ASK))[CI_ASK]; if (!at) return;
    const st = await getState();
    if (!st || !st.on) return ciDrop('');
    if (Date.now() - at > CI_MAX_MS) return ciDrop('skipped \u2014 your AI asked for a round, but the computer was in use for 30 minutes');
    if (await computerInUse()) { chrome.alarms.create(CI_ALARM, { delayInMinutes: 1 }); return; }
    await ciDrop('');
    if (!(await checkinSettings()).enabled) { await checkinLog({ site: '\u2014', done: [], idleNote: 'skipped \u2014 check-ins were switched off while your AI\'s round waited' }); return; }
    Promise.resolve(runCheckinRound(true, 'started by your AI')).catch(err => console.log(err));
  }
  const getState = async () => (await chrome.storage.local.get('kcAiDrive')).kcAiDrive || null;
  const setState = s => chrome.storage.local.set({ kcAiDrive: s });   // local: the switch stays on through a reload or a Chrome restart (D1749)
  async function aiOff(problem) {
    const p = port; port = null; await ciDrop(''); await endAiPrints();
    if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
    chrome.alarms.clear('kcAiTick'); if (p) p.disconnect();
    await setState({ on: false, problem });
  }
  async function aiOn() {
    await setState({ on: true, lastCall: Date.now(), tick: Date.now(), problem: '' });
    chrome.alarms.create('kcAiTick', { periodInMinutes: 1 }); aiOpen();
  }
  async function aiOpen() {
    if (port) return; if (typeof chrome.runtime.connectNative !== 'function') { await aiOff('restart'); return; }
    let p; try { p = chrome.runtime.connectNative('com.kartaan.bridge'); } catch (err) { console.log(err); await aiOff('closed'); return; }
    port = p; const deps = { now: () => Date.now(), version: chrome.runtime.getManifest().version, getState, setState, off: aiOff, saved, waiting, printNow: aiPrintNow, answerPrint: aiAnswerPrint, checkinNow: aiCheckinNow, putCutoff: o => chrome.storage.local.set({ kcCutoff: o }) };
    p.onMessage.addListener(async m => {
      if (m.bridge === 'kartaan') {
        if (port !== p) return; if (m.refused) { await aiOff('profile'); return; }
        if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
        const st = await getState(); if (port === p && st && st.on) await setState({ ...st, version: m.version, apps: Array.isArray(m.apps) ? m.apps.filter(a => typeof a === 'string').slice(0, 10).map(a => a.slice(0, 40)) : undefined, problem: '' });
        return;
      }
      if (m.tool) queue = queue.then(async () => {
        if (port !== p) return;
        const r = await aiCall(deps, m.tool, m.args); if (port === p) p.postMessage({ id: m.id ?? null, ...r });
      }).catch(err => console.log(err));
    });
    p.onDisconnect.addListener(() => {
      if (port !== p) return;
      const msg = (chrome.runtime.lastError && chrome.runtime.lastError.message) || '';
      if (msg.indexOf('not found') !== -1) aiOff('missing'); else if (msg.indexOf('forbidden') !== -1) aiOff('old'); else aiOff('closed');
    });
    p.postMessage({ tool: '__hello' }); helloTimer = setTimeout(() => { if (port === p) aiOff('old'); }, 10000);
  }
  chrome.alarms.onAlarm.addListener(async a => {
    if (a.name === CI_ALARM) { ciTick().catch(err => console.log(err)); return; }
    if (a.name !== 'kcAiTick') return;
    const st = await getState(); if (!st || !st.on) return;
    const now = Date.now(), lastCall = (st.lastCall || 0) + aiSlept(st, now);
    if (now - lastCall > AI_IDLE_MS) { await aiOff(''); return; }
    await setState({ ...st, lastCall, tick: now });
    if (!port) aiOpen();
  });
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!sender || sender.url !== chrome.runtime.getURL('panel.html') || msg.type !== 'KC_AI_SET') return;
    (msg.on === true ? aiOn() : aiOff('')).then(() => sendResponse({ ok: true }), err => sendResponse({ ok: false, reason: err && err.message ? err.message : String(err) })); return true;
  });
  getState().then(async st => { if (st && st.on) { chrome.alarms.get('kcAiTick', a => { if (!a) chrome.alarms.create('kcAiTick', { periodInMinutes: 1 }); }); await setState({ ...st, version: undefined, apps: undefined }); aiOpen(); } }); }   // a restarted worker has not heard the Bridge yet: the old answer is not shown as current
