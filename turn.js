'use strict';
// Asks the Kartaan Bridge's queue before a print, an accept and a check-in round (R1059, D3): one run on this computer's seller pages at a time. No queue (no Bridge,
// one older than 0.1.5, an answer not understood) = Dispatch's own rules (roundBusy, takeRoundLock, printTakeTurn); the Bridge gone while it waits = those after 2 minutes (X18).
const TURN_LOST_MS = 2 * 60 * 1000, TURN_WAIT_MAX_MS = 10 * 60 * 1000, TURN_RENEW_MS = 20000, TURN_ANSWER_MS = 10000, TURN_FIRST = ['print', 'accept'];
let turnPort = null, turnVer = '', turnSeq = 0;
// A Chrome call before every sleep (each at most 20 s): Chrome stops a worker after 30 s with none, and the wait would end with it.
const turnWaits = new Map(), turnSleep = ms => { if (chrome.runtime) chrome.runtime.getPlatformInfo(() => void chrome.runtime.lastError); return new Promise(r => setTimeout(r, ms)); };
const turnOld = v => { const [a, b, c] = String(v || '').split('.').map(Number); return !(a > 0 || b > 1 || (b === 1 && c >= 5)); };   // the queue came with 0.1.5
// ai-drive.js: the connection is there (and the Bridge's version), or gone (p null): what waits for an answer gets none.
function turnUse(p, version) { turnPort = p; turnVer = p ? String(version || '') : ''; if (!p) { for (const f of turnWaits.values()) f(null); turnWaits.clear(); } }
function turnHeard(m) { const f = turnWaits.get(m.id); if (f) { turnWaits.delete(m.id); f(m); } }
function turnSend(msg) {   // one message to the queue; null = no answer
  const p = turnPort, id = ++turnSeq;
  if (!p || turnOld(turnVer)) return Promise.resolve(null);
  return new Promise(res => {
    const t = setTimeout(() => { turnWaits.delete(id); res(null); }, TURN_ANSWER_MS);
    turnWaits.set(id, m => { clearTimeout(t); res(m); });
    try { p.postMessage({ ...msg, id }); } catch (e) { turnWaits.delete(id); clearTimeout(t); res(null); }   // why safe: a closed connection is no answer, as above
  });
}
// Runs work(turn) holding the queue's turn for `kind`, renewed every 20 s, handed back when work ends however it ends. turn.away(): told to give way, or the turn
// was given to another; turn.again(): then asks again until "go". A print or accept refused because another profile prints for this business (D1827 point 6) runs nothing: refused(why).
async function turnHold(kind, work, refused, byPerson) {
  const profile = (await chrome.storage.local.get('kcProfileId')).kcProfileId, who = { run: kind + '-' + Date.now() + '-' + (++turnSeq), ...(typeof profile === 'string' ? { profile } : {}) };
  const ask = holding => turnSend({ turn: 'ask', ...who, kind, minutes: 15, ...(byPerson ? { byPerson: true } : {}), ...(holding ? { holding: true } : {}) });
  let heard = false; const wait = async () => {   // '' = go; 'own' = Dispatch's own rules; anything else = the Bridge's refusal
    if (!turnPort || turnOld(turnVer)) return 'own';
    for (let lostAt = null, t0 = Date.now(); ;) {
      if (Date.now() - t0 > TURN_WAIT_MAX_MS) return 'own';   // never longer than 1.8.15 waited for its turn (printTakeTurn): then its own rules
      const a = await ask(false);
      if (!a || (a.answer === 'no_bridge' && heard)) { lostAt = lostAt || Date.now(); if (Date.now() - lostAt > TURN_LOST_MS) return 'own'; await turnSleep(5000); continue; }   // no_bridge after the Bridge answered (restarting): as gone; before any answer it is not running: own rules at once
      lostAt = null; heard = true;
      if (a.answer === 'go') return '';
      if (a.answer === 'wait') { await turnSleep(Math.min(Math.max(Number(a.askAgainSec) || 5, 1), 20) * 1000); continue; }
      return a.answer === 'refused' && TURN_FIRST.includes(kind) && /^Another profile /.test(String(a.why)) ? String(a.why).slice(0, 300) : 'own';
    }
  };
  let got = await wait(), away = false;
  if (got !== '' && got !== 'own') return refused(got);
  const renew = setInterval(async () => { if (got === '' && (a => a && a.answer !== 'go')(await ask(true))) away = true; }, TURN_RENEW_MS);   // not reached: Dispatch's own rules until it is back
  try {
    return await work({ away: () => away, again: async () => { if (!away) return; away = false; got = await wait(); } });
  } finally { clearInterval(renew); if (got === '') turnSend({ turn: 'done', ...who }); }
}
