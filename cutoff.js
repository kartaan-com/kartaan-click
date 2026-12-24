// ─── Kartaan Dispatch — the cutoff ───────────────────────────────────────────
// The time orders must be ready by, saved per platform as { time: 'HH:MM' } in kcCutoff. Printing reads it here and needs only the time:
// an older saved setting that still carries reminder minutes keeps its cutoff (the minutes are ignored).
// Loaded by background.js with importScripts.
'use strict';

// Clean one platform's saved setting; null when it is not a usable one.
function cutoffClean(raw) {
  if (!raw || typeof raw.time !== 'string') return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(raw.time);
  return m ? { hour: Number(m[1]), minute: Number(m[2]), time: raw.time } : null;
}

if (typeof module !== 'undefined') module.exports = { cutoffClean };
