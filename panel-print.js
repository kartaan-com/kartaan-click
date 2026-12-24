// ─── Kartaan Click — the panel's printing data: per-platform view, print-times edits, status, last runs ───
// Pure functions over the saved records (kcCutoff, kcPrintTimes, kcPrintNext, kcPrintLog), so tests check every state with no browser.
// A print time is saved only through addTime below (valid HH:MM, no repeats, at most 6, earliest first); print-flow.js's own
// printTimesClean still cleans whatever is read back before it acts, so a bad record cannot make a print.
'use strict';

const PRINT_MODE_LABELS = { silent: 'Print straight away', box: 'Show the labels and let me press Print' };

// What one platform's box shows. `fmt(ms)` writes a moment as the seller reads it.
function platformView(saved, p, fmt) {
  const times = [...((((saved.kcPrintTimes || {})[p]) || {}).times || [])].sort();
  const cut = (saved.kcCutoff || {})[p];
  const last = (saved.kcPrintLog || []).find(e => e && e.p === p);
  const next = (saved.kcPrintNext || {})[p];
  return {
    times,
    cutoff: cut && typeof cut.time === 'string' ? cut.time : null,
    remindMin: cut && cut.remindMin != null ? cut.remindMin : '',
    next: next ? fmt(next) : '—',
    last: last ? fmt(last.ts) + ' — ' + last.text : 'Never printed',
    needsCutoff: times.length > 0 && !(cut && typeof cut.time === 'string'),
  };
}

// Add one print time to a platform's list: { times } or { error } in the seller's words.
function addTime(times, value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value || '')) return { error: 'Pick a time first.' };
  if (times.includes(value)) return { error: value + ' is already there.' };
  if (times.length >= 6) return { error: 'Up to 6 times a day per platform.' };
  return { times: [...times, value].sort() };
}
const removeTime = (times, value) => times.filter(t => t !== value);

// A platform's cutoff from its two boxes. Both empty = no cutoff (null); no minutes = 0 (the notice comes at the cutoff).
function cutoffWith(time, min) {
  const m = String(min).trim();
  if (!time && !m) return { cutoff: null };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: 'Pick a time first.' };
  if (!/^\d*$/.test(m) || Number(m) > 1439) return { error: 'Minutes before: 0 to 1439.' };
  return { cutoff: { time, remindMin: Number(m) } };
}

// R944: the cutoff in words beside its box, and the question a time from 00:00 to 05:59 gets before it is saved.
function dayPart(t) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t || '')) return '';
  const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return '= ' + t + ', ' + (m === 0 ? 'at midnight' : m < 360 ? 'at night' : m < 720 ? 'in the morning' : m === 720 ? 'at noon' : m < 1020 ? 'in the afternoon' : 'in the evening');
}
function nightAsk(name, t) {
  if (!dayPart(t) || t >= '06:00') return '';
  const mid = t === '00:00', when = mid ? 'at midnight' : 'at night';
  return name + ': ' + t + ' is ' + when + '. If you meant ' + (mid ? 'noon, pick 12:00 PM' : 'the afternoon, pick ' + (t < '01:00' ? '12' + t.slice(2) : t) + ' PM') + '. To keep ' + t + ' ' + when + ', press Save again.';
}

// The cropper line: what the last run that reached it found. It is not asked about by itself: nothing is sent to it except to make labels.
function cropperView(log) {
  const e = (log || []).find(x => x && x.bridge);
  if (!e) return { ok: null, text: 'Not used yet — it is checked when a print runs' };
  return e.bridge === 'ok' ? { ok: true, text: 'Working — answered at the last print' } : { ok: false, text: 'Did not answer at the last print: ' + e.bridge };
}

// Reload (R474's record kcReloadedTo { version, at }): shown only while this build is the one it reloaded to.
function reloadView(res, version) {
  const r = res && res.kcReloadedTo;
  return r && r.at && r.version === version ? 'Updated by itself to ' + r.version + ' at ' + new Date(r.at).toLocaleString() : 'No self-update since this build was loaded';
}

// The order record line (his D1800), from order-list.js's recordView; null for a seller with no order record. `allow`: the Allow button goes with it.
function recordLine({ waiting, why, off, allowed, other }, used) {
  if (off) return why ? { ok: false, text: why } : null;   // he had one, and it is off now
  if (!waiting && !used) return null;
  if (!waiting) return { ok: true, text: 'Nothing waits to be written.' };
  const n = waiting + (waiting === 1 ? ' order waits' : ' orders wait') + ' to be written', allow = /^press Allow/.test(why) || (!why && !allowed);   // any other reason needs no Allow, so it is shown
  if (other) return { ok: false, allow: true, other, text: n + ': ' + why + '. Press Allow and choose the Google account that owns the sheet.' };
  return { ok: false, allow, text: allow ? n + '. Allow Google once, and Dispatch writes them.' : n + (why ? ': ' + why : '') + '. Dispatch tries again by itself.' };
}

// The runs list, newest first, as table rows: marked when the Label Cropper did not answer.
const logRows = log => (log || []).filter(e => e && e.text).map(e => ({ ts: e.ts, platform: e.p.charAt(0).toUpperCase() + e.p.slice(1), text: e.text, bad: !!e.bridge && e.bridge !== 'ok' }));

if (typeof module !== 'undefined') module.exports = { cutoffWith, dayPart, nightAsk, platformView, addTime, removeTime, cropperView, reloadView, recordLine, logRows, PRINT_MODE_LABELS };
