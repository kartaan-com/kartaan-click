'use strict';
// AI drive: an AI app's tools for Dispatch, through the Kartaan Bridge on the same computer (his D1703, D1709).
// Loaded by the service worker and by the Node check.

const AI_OFF = 'Dispatch\'s "Let my AI run Dispatch" switch is off. Ask the seller to turn it on in the Dispatch panel, Tools tab.';
const SHOPS = ['meesho', 'flipkart', 'amazon'], TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const aiRecord = saved => (typeof module !== 'undefined' ? require('./order-list.js').recordView : recordView)(saved);
const aiTurn = saved => (typeof module !== 'undefined' ? require('./order-list.js').turnWaiting : turnWaiting)(saved);
const aiAsks = saved => (typeof module !== 'undefined' ? require('./order-list.js').asksOpen : asksOpen)(saved).map(a => ({ platform: a.platform, print: a.print, printed_at: iso(a.paper), labels: a.labels, what_no_means: a.no }));
const iso = v => v == null ? null : new Date(v).toISOString();
const aiStops = saved => Object.entries(saved.kcPrintStop || {}).map(([p, x]) => ({ platform: p, at: iso(x.at), text: x.text, retrying: !!x.retrying }));   // the last stop of each platform's print (R1219)

function status(saved, version, waiting) {
  const platforms = {};
  for (const p of SHOPS) {
    const c = saved.kcCutoff && saved.kcCutoff[p], t = saved.kcPrintTimes && saved.kcPrintTimes[p];
    platforms[p] = { cutoff: c || null, print_times: (t && t.times) || [], next_print: iso(saved.kcPrintNext && saved.kcPrintNext[p]) };
  }
  const ci = saved.kcCheckin || {}, rec = aiRecord(saved);
  return { version, waiting_for_the_seller_to_leave_the_computer: waiting, waiting_for_its_turn: aiTurn(saved), open_questions: aiAsks(saved), print_stops: aiStops(saved), platforms, order_record: { orders_waiting_to_be_written: rec.waiting, why: rec.why || null }, checkins: { on: ci.enabled === true, next_round: ci.enabled === true ? iso(saved.kcCheckinNext) : null }, update_waiting: saved.kcReloadWaiting ? { why: saved.kcReloadWaiting.why || null, since: iso(saved.kcReloadWaiting.at) } : null };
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
  const old = (await deps.saved()).kcCutoff || {}, mid = a.time.startsWith('00');   // R944: a night time is asked, as the panel's second Save
  if (a.time < '06:00' && a.at_night !== true && (old[a.platform] || {}).time !== a.time) throw new Error(a.time + ' is ' + (a.time === '00:00' ? 'at midnight' : 'at night') + '. If the seller means ' + (mid ? 'noon' : 'the afternoon') + ', send ' + (Number(a.time.slice(0, 2)) + 12) + a.time.slice(2) + '; if night is right, send it again with at_night true.');
  const all = { ...old, [a.platform]: { time: a.time } };
  await deps.putCutoff(all);
  return { platform: a.platform, time: a.time };
}
async function ask(fn, ok) {
  const r = await fn();
  if (!r.ok) throw new Error(r.reason);
  return ok(r);
}

// The tools Dispatch brings in its hello (Bridge 0.1.7, R938-B4): a Bridge then lists only these, so all 8 are here under dispatch_ names
// (Control, 23 Dec, R973-D9). The old click_ names are still answered for a Bridge before 0.1.7; an answer uses the names it was asked by.
const T_NONE = { type: 'object', properties: {}, additionalProperties: false }, T_SHOP = { type: 'string', enum: SHOPS }, RO = { readOnlyHint: true }, ACTS = { readOnlyHint: false, destructiveHint: true };
const aiTool = (name, annotations, description, properties, required) => ({ name: 'dispatch_' + name, annotations, description: 'Kartaan Dispatch: ' + description, inputSchema: properties ? { type: 'object', properties, required, additionalProperties: false } : T_NONE });
const AI_TOOLS = [
  aiTool('status', RO, 'its version, each platform\'s cutoff, print times and next print, whether check-ins are on, the prints waiting for his answer, and anything still waiting. Call it first. Read only.'),
  aiTool('last_runs', RO, 'what the last print runs did, newest first, in plain words. Read only.'),
  aiTool('checkin_log', RO, 'what the last check-in rounds did on each seller site (clicked, stopped at, sign-in needed, skipped), newest first. Read only.'),
  aiTool('set_cutoff', { readOnlyHint: false, destructiveHint: false }, 'set one platform\'s cutoff time (HH:MM, 24-hour) (remind_min is no longer used and is ignored). A time from 00:00 to 05:59 also needs at_night true: ask him first whether he means the night. Changes nothing on any seller page.', { platform: T_SHOP, time: { type: 'string', pattern: '^[0-2]\\d:[0-5]\\d$', maxLength: 5 }, remind_min: { type: 'integer', minimum: 0, maximum: 1439 }, at_night: { type: 'boolean' } }, ['platform', 'time']),
  aiTool('print_now', ACTS, 'make and print one platform\'s labels, the same as the panel\'s Print now. It waits until the seller has left the computer alone for 3 minutes. The seller still answers whether the labels came out. Returns at once; read what happened with dispatch_last_runs.', { platform: T_SHOP }, ['platform']),
  aiTool('answer_print', ACTS, 'answer one open "Did you get N?" question, the same as Yes (got = true) or No (got = false) on the panel. dispatch_status lists them in open_questions, each with its print id and what a No means. It cannot be undone, and it commits the seller: on Flipkart a Yes also presses Mark RTD; a No prints the same labels again at the next print. Ask him first, for this very print, and never guess. Returns at once; read what happened with dispatch_last_runs.', { platform: T_SHOP, print: { type: 'string', pattern: '^\\d{13}$', maxLength: 13 }, got: { type: 'boolean' } }, ['platform', 'print', 'got']),
  aiTool('checkin_now', ACTS, 'do one check-in round now on the seller sites he ticked, the same as the panel\'s button. If his automatic accepting is on, the round also ACCEPTS ORDERS under his own settings, which is a promise to dispatch them: say so to him before calling. It waits until the computer has been left alone for 3 minutes. Returns at once; read what happened with dispatch_checkin_log.'),
  aiTool('settings', ACTS, 'read (no arguments) or set, as on the panel: how many days ahead his automatic accepting takes orders on Meesho and on Flipkart (0 = due today, 1 = today and tomorrow, up to 30; a wider number accepts more orders, so ask him first), and when Flipkart\'s Mark RTD is pressed: after_yes (after he confirms he got the labels, the default) or after_print (straight after printing, even if the printer jammed, so ask him first), and the business name shown after "KD" in every Dispatch pop-up of this Chrome profile (up to 40 letters, empty = just "KD"). Only what is given changes. Changes nothing on any seller page.', { due_within_meesho: { type: 'integer', minimum: 0, maximum: 30 }, due_within_flipkart: { type: 'integer', minimum: 0, maximum: 30 }, flipkart_mark_rtd: { type: 'string', enum: ['after_yes', 'after_print'] }, business_name: { type: 'string', maxLength: 40 } }, []),
  aiTool('amazon_settings', { readOnlyHint: false, destructiveHint: false }, 'read (no arguments) or set his Amazon label settings, as on the panel: lowest package weight in grams (1 to 30000, 0 = keep what Amazon shows), the saved package name as Amazon lists it ("" = keep what Amazon shows), and due_within, how many days ahead Amazon labels are printed by the ship-by date (0 = due today, 1 = today and tomorrow, up to 30; a wider number books more pickups, so ask him first). Grams and pack are set together; only what is given changes. Changes nothing on any seller page.', { grams: { type: 'integer', minimum: 0, maximum: 30000 }, pack: { type: 'string', maxLength: 100 }, due_within: { type: 'integer', minimum: 0, maximum: 30 } }, []),
];
async function aiCall(deps, name, args) {
  const now = /^dispatch_/.test(name), r = await aiCallRun(deps, now && !/_settings$/.test(name) ?'click_' + name.slice(9) : name, args);
  return now ? JSON.parse(JSON.stringify(r).replace(/\bclick_(status|last_runs|checkin_log|set_cutoff|print_now|answer_print|checkin_now)\b/g, 'dispatch_$1')) : r;
}
async function aiCallRun(deps, tool, args) {
  try {
    const state = await deps.getState();
    if (!state || state.on !== true) return { ok: false, error: AI_OFF };   // the switch is only what an AI may start: the Bridge connection stays (R1061)
    let result;
    if (tool === 'click_status') result = status(await deps.saved(), deps.version, await deps.waiting());
    else if (tool === 'click_last_runs') result = { runs: lastRuns(await deps.saved()) };
    else if (tool === 'click_checkin_log') result = { rounds: checkinRows(await deps.saved()) };
    else if (tool === 'click_set_cutoff') result = await setCutoff(deps, args);
    else if (tool === 'dispatch_settings') {   // R973 + R967 (D9): due within per portal and when Mark RTD is pressed, the panel's own checks
      const s = await deps.saved(), acc = s.kcAutoAccept || {}, a = args || {}, days = p => { const d = (acc.dueDays || {})[p]; return Number.isFinite(d) ? d : Number.isFinite(acc.dueWithinDays) ? acc.dueWithinDays : 1; };
      for (const k of ['due_within_meesho', 'due_within_flipkart']) if (a[k] !== undefined && !(Number.isInteger(a[k]) && a[k] >= 0 && a[k] <= 30)) throw new Error(k + ' must be a whole number of days from 0 to 30.');
      if (a.flipkart_mark_rtd !== undefined && !['after_yes', 'after_print'].includes(a.flipkart_mark_rtd)) throw new Error('flipkart_mark_rtd must be after_yes or after_print.');
      const due = { meesho: a.due_within_meesho ?? days('meesho'), flipkart: a.due_within_flipkart ?? days('flipkart') };
      if (a.due_within_meesho !== undefined || a.due_within_flipkart !== undefined) await deps.putAccept({ ...acc, dueDays: due });
      const fk = (s.kcPrintTimes || {}).flipkart || {}, rtd = a.flipkart_mark_rtd ? (a.flipkart_mark_rtd === 'after_print' ? 'print' : 'yes') : fk.rtd;
      if (a.flipkart_mark_rtd) await deps.putPrintTimes({ ...(s.kcPrintTimes || {}), flipkart: { ...fk, rtd } });
      let name = String(s.kcBusiness || '');
      if (a.business_name !== undefined) { const r = (typeof module !== 'undefined' ? require('./order-list.js').businessWith : businessWith)(a.business_name); if (r.error) throw new Error(r.error); name = r.name; await deps.putBusiness(name); }
      result = { due_within_days: due, flipkart_mark_rtd: rtd === 'print' ? 'after_print' : 'after_yes', business_name: name };
    }
    else if (tool === 'dispatch_amazon_settings') {   // his Amazon settings (R943 D15 + D2087): no arguments reads them; grams and pack set both as the panel's Save does; due_within is its own number
      const s = (await deps.saved()).kcAmazon || { grams: null, pack: '' }, a = args || {};
      if (a.due_within !== undefined && !(Number.isInteger(a.due_within) && a.due_within >= 0 && a.due_within <= 30)) throw new Error('due_within must be a whole number of days from 0 to 30.');
      let set = { ...s };
      if (a.grams !== undefined || a.pack !== undefined) { const r = (typeof module !== 'undefined' ? require('./order-list.js').amazonWith : amazonWith)(a.grams === 0 || a.grams === null ? '' : a.grams, a.pack); if (r.error) throw new Error(r.error); set = { ...set, ...r.set }; }
      if (a.due_within !== undefined) set.due = a.due_within;
      if (a.grams !== undefined || a.pack !== undefined || a.due_within !== undefined) await deps.putAmazon(set);
      result = { lowest_weight_grams: set.grams || null, saved_package: set.pack || '', due_within_days: Number.isInteger(set.due) ? set.due : 1 };
    }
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
    return { ok: true, result };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

const aiPlan = saved => ({ plan: SHOPS.map(p => ({ platform: p, print_times: (saved.kcPrintTimes && saved.kcPrintTimes[p] && saved.kcPrintTimes[p].times) || [], next_print: iso(saved.kcPrintNext && saved.kcPrintNext[p]),
  labels_due: Object.values((saved.kcOrders || {})[p] || {}).filter(o => o && !o.made && !o.printed && !o.closed).length })),
  stops: aiStops(saved) });   // and the stops of the last prints (R1219), for the Bridge to pass to his phone   // told to the Bridge (WHATIF gap 1): each platform's print times, next print and labels due (orders Dispatch has seen, no label made yet)

if (typeof module !== 'undefined') module.exports = { aiCall, AI_TOOLS };
else {
  let port = null, helloTimer = null, queue = Promise.resolve();
  const saved = () => chrome.storage.local.get(['kcAmazon', 'kcBusiness', 'kcReloadWaiting', 'kcAutoAccept', 'kcCutoff','kcPrintTimes','kcPrintNext','kcPrintLog','kcCheckin','kcCheckinNext','kcCheckinLog','kcRecord','kcOrders','kcCheckinWaitsPrint','kcPrintQueued','kcPrintStop',...SHOPS.flatMap(p => ['kcPrintRun_' + p, 'kcPrintAsks_' + p])]);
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
    if (await runGet(p)) return { ok: false, reason: 'A print for ' + name + ' is already going or waiting.' };
    if (!printCutoffClean(((await chrome.storage.local.get('kcCutoff')).kcCutoff || {})[p])) return { ok: false, reason: 'There is no cutoff set for ' + name + '. Set one with click_set_cutoff first.' };
    const now = Date.now(), inUse = await computerInUse();
    await chrome.storage.session.set({ [AI_PRINTS]: { ...((await chrome.storage.session.get(AI_PRINTS))[AI_PRINTS] || {}), [p]: now } });
    printSerial(() => printWait(p, now, now)).catch(printLog('ai', 'Something went wrong with the print your AI started: '));
    return { ok: true, waiting: inUse };
  }
  // The seller's answer to one print, handed on by his AI: the same step as the panel's Yes and No. Answers at once.
  async function aiAnswerPrint(p, at, got) {
    if (!(await asksGet(p)).some(a => a.at === at)) return { ok: false, reason: 'That print is already answered, or its id is not one click_status gives.' };
    printSerial(async () => {
      const a = await askAnswer(p, at, got, ' (from your AI app)');
      if (!a.ok) await printNote(p, 'An answer from your AI app was not taken: ' + a.reason);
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
  const profileId = async () => { let id = (await chrome.storage.local.get('kcProfileId')).kcProfileId; if (!id) { id = crypto.randomUUID(); await chrome.storage.local.set({ kcProfileId: id }); } return id; };   // this Chrome profile's own id, made once (Chrome gives an extension no profile name), said in every hello (R1169)
  async function aiOff() { await ciDrop(''); await endAiPrints(); await setState({ ...(await getState()), on: false }); }   // only his press turns the switch off (R1061): the Bridge connection stays
  async function aiOn() { await setState({ ...(await getState()), on: true }); await aiOpen(); }
  async function aiLost(problem, p) {   // a lost connection is a note on the card, never the switch; tried again at the next minute, the note clears once connected
    if (p && port !== p) return; port = null; if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; } if (typeof turnUse === 'function') turnUse(null);
    await setState({ ...(await getState()), problem, version: undefined, apps: undefined }); }
  const tellPlan = async () => { if (port) port.postMessage(aiPlan(await saved())); };   // Bridge v0.1.7 drops a message it does not know (lib.mjs:232-234)
  async function aiOpen() {
    if (port || !(await chrome.permissions.contains({ permissions: ['nativeMessaging'] }))) return;   // never given: his press asks for it
    if (port) return; if (typeof chrome.runtime.connectNative !== 'function') { await aiLost('restart'); return; }   // port: opened while the permission was looked up
    let p; try { p = chrome.runtime.connectNative('com.kartaan.bridge'); } catch (err) { console.log(err); await aiLost('closed'); return; }
    port = p; const deps = { version: chrome.runtime.getManifest().version, getState, saved, waiting, printNow: aiPrintNow, answerPrint: aiAnswerPrint, checkinNow: aiCheckinNow, putCutoff: o => chrome.storage.local.set({ kcCutoff: o }), putAccept: o => chrome.storage.local.set({ kcAutoAccept: o }), putPrintTimes: o => chrome.storage.local.set({ kcPrintTimes: o }), putAmazon: o => chrome.storage.local.set({ kcAmazon: o }), putBusiness: n => n ? chrome.storage.local.set({ kcBusiness: n }) : chrome.storage.local.remove('kcBusiness') };
    p.onMessage.addListener(async m => {
      if (port !== p) return;
      if (m.turn !== undefined) { if (typeof turnHeard === 'function') turnHeard(m); return; }
      if (m.bridge === 'kartaan') {
        if (m.refused) { p.disconnect(); await aiLost('profile', p); return; }   // an old Bridge that takes one profile: tried again at the next minute
        if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
        if (typeof turnUse === 'function') turnUse(p, m.version);
        await setState({ ...(await getState()), version: m.version, apps: Array.isArray(m.apps) ? m.apps.filter(a => typeof a === 'string').slice(0, 10).map(a => a.slice(0, 40)) : undefined, problem: '' });
        tellPlan().catch(err => console.log(err));
        return;
      }
      if (m.tool) queue = queue.then(async () => {
        if (port !== p) return;
        const r = await aiCall(deps, m.tool, m.args); if (port === p) p.postMessage({ id: m.id ?? null, ...r });
      }).catch(err => console.log(err));
    });
    p.onDisconnect.addListener(() => {
      const msg = (chrome.runtime.lastError && chrome.runtime.lastError.message) || '';
      aiLost(msg.indexOf('not found') !== -1 ? 'missing' : msg.indexOf('forbidden') !== -1 ? 'old' : 'closed', p);
    });
    p.postMessage({ tool: '__hello', profile: await profileId(), tools: AI_TOOLS }); helloTimer = setTimeout(() => { if (port === p) { p.disconnect(); aiLost('old', p); } }, 10000);
  }
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && Object.keys(c).some(k => /^(kcPrintTimes|kcPrintNext|kcCutoff|kcPrintStop)$/.test(k) || (k.startsWith('kcPrintRun_') && c[k].newValue === undefined))) tellPlan().catch(err => console.log(err)); });   // new print times, or a print run that ended: told at once; not heard = told again at the next connect
  chrome.alarms.onAlarm.addListener(a => {
    if (a.name === CI_ALARM) { ciTick().catch(err => console.log(err)); return; }
    if (a.name === 'kcAiTick' && !port) aiOpen().catch(err => console.log(err));   // connected again by itself, forever: a Bridge update, restart, sleep or closed helper
  });
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!sender || sender.url !== chrome.runtime.getURL('panel.html') || msg.type !== 'KC_AI_SET') return;
    (msg.on === true ? aiOn() : aiOff()).then(() => sendResponse({ ok: true }), err => sendResponse({ ok: false, reason: err && err.message ? err.message : String(err) })); return true;
  });
  getState().then(async st => { chrome.alarms.get('kcAiTick', a => { if (!a) chrome.alarms.create('kcAiTick', { periodInMinutes: 1 }); }); await setState({ ...st, version: undefined, apps: undefined }); await aiOpen(); }).catch(err => console.log(err)); }   // a restarted worker has not heard the Bridge yet: the old answer is not shown as current
