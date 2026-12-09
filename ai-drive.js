'use strict';
// AI drive: read-only tools for an AI app through the local helper.
// Loaded by the service worker and by the Node check.

const AI_OFF = 'Dispatch\'s "Let my AI run Dispatch" switch is off. Ask the seller to turn it on in the Dispatch panel, Tools tab.', AI_IDLE_MS = 60 * 60 * 1000;
const iso = v => v == null ? null : new Date(v).toISOString();

function status(saved, version, state, now) {
  const platforms = {};
  for (const p of ['meesho', 'flipkart', 'amazon']) {
    const c = saved.kcCutoff && saved.kcCutoff[p], t = saved.kcPrintTimes && saved.kcPrintTimes[p];
    platforms[p] = { cutoff: c || null, print_times: (t && t.times) || [], next_print: iso(saved.kcPrintNext && saved.kcPrintNext[p]) };
  }
  const ci = saved.kcCheckin || {};
  return { version, minutes_left: Math.max(0, Math.ceil((AI_IDLE_MS - (now - (state.lastCall || 0))) / 60000)), platforms, checkins: { on: ci.enabled === true, next_round: ci.enabled === true ? iso(saved.kcCheckinNext) : null } };
}

const lastRuns = saved => (Array.isArray(saved.kcPrintLog) ? saved.kcPrintLog : []).slice(0, 20).map(e => ({ at: iso(e && e.ts), platform: e && e.p, what: e && e.text }));
const checkinLog = saved => (Array.isArray(saved.kcCheckinLog) ? saved.kcCheckinLog : []).slice(0, 30).map(e => {
  const r = { at: iso(e && e.ts), site: e && e.site, clicked: (e && e.done) || [] };
  const names = { stoppedAt: 'stopped_at', signedOut: 'signed_out', timedOut: 'timed_out', failed: 'failed', skipped: 'skipped', onItAlready: 'seller_was_on_it', idleNote: 'note', roundError: 'error' };
  for (const k in names) if (e && e[k]) r[names[k]] = e[k];
  return r;
});

async function aiCall(deps, tool, args) {
  try {
    const state = await deps.getState();
    if (!state || state.on !== true) return { ok: false, error: AI_OFF };
    const now = deps.now();
    if (now - (state.lastCall || 0) > AI_IDLE_MS) {
      await deps.off('');
      return { ok: false, error: AI_OFF + ' (60 minutes with no request)' };
    }
    let result;
    if (tool === 'click_status') result = status(await deps.saved(), deps.version, state, now);
    else if (tool === 'click_last_runs') result = { runs: lastRuns(await deps.saved()) };
    else if (tool === 'click_checkin_log') result = { rounds: checkinLog(await deps.saved()) };
    else return { ok: false, error: 'Dispatch has no tool called that.' };
    await deps.setState({ ...state, lastCall: now });
    return { ok: true, result };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

if (typeof module !== 'undefined') module.exports = { aiCall };
else {
  let port = null, helloTimer = null, queue = Promise.resolve();
  const saved = () => chrome.storage.local.get(['kcCutoff','kcPrintTimes','kcPrintNext','kcPrintLog','kcCheckin','kcCheckinNext','kcCheckinLog']);
  const getState = async () => (await chrome.storage.session.get('kcAiDrive')).kcAiDrive || null;
  const setState = s => chrome.storage.session.set({ kcAiDrive: s });
  async function aiOff(problem) {
    const p = port; port = null;
    if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
    chrome.alarms.clear('kcAiTick'); if (p) p.disconnect();
    await setState({ on: false, problem });
  }
  async function aiOn() {
    await setState({ on: true, lastCall: Date.now(), problem: '' });
    chrome.alarms.create('kcAiTick', { periodInMinutes: 1 }); aiOpen();
  }
  async function aiOpen() {
    if (port) return; if (typeof chrome.runtime.connectNative !== 'function') { await aiOff('restart'); return; }
    let p; try { p = chrome.runtime.connectNative('com.kartaan.bridge'); } catch (err) { console.log(err); await aiOff('closed'); return; }
    port = p; const deps = { now: () => Date.now(), version: chrome.runtime.getManifest().version, getState, setState, off: aiOff, saved };
    p.onMessage.addListener(async m => {
      if (m.bridge === 'kartaan') {
        if (port !== p) return; if (m.refused) { await aiOff('profile'); return; }
        if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
        const st = await getState(); if (port === p && st && st.on) await setState({ ...st, version: m.version, problem: '' });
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
    if (a.name !== 'kcAiTick') return;
    const st = await getState(); if (!st || !st.on) return;
    if (Date.now() - (st.lastCall || 0) > AI_IDLE_MS) { await aiOff(''); return; }
    if (!port) aiOpen();
  });
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!sender || sender.url !== chrome.runtime.getURL('panel.html') || msg.type !== 'KC_AI_SET') return;
    (msg.on === true ? aiOn() : aiOff('')).then(() => sendResponse({ ok: true }), err => sendResponse({ ok: false, reason: err && err.message ? err.message : String(err) })); return true;
  });
  getState().then(st => { if (st && st.on) aiOpen(); }); }
