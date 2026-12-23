// ─── Kartaan Click — the panel's Tools card: everything the old pop-up showed and did ───
//
// The words and states came from the old toolbar pop-up (R496, his D1301). The pure functions below take the saved records and hand back what
// to show, so tests can check every state with no browser. The page draws them (panel.js).
'use strict';

const STOP_KEY_SETTING = 'kcVmsStopKey';
const DEFAULT_STOP_KEY = 'Enter';

// Space has no visible character, so it needs a name of its own on screen.
const keyName = k => (k === ' ' ? 'Space' : k || DEFAULT_STOP_KEY);

// Accepting on for a portal, only ticked SKUs, and no SKU ticked or marked never: it accepts nothing, so say so.
function acceptWarning(res) {
  const s = res.kcAutoAccept || {}, f = res.kcOrdersFilter || {};
  if (!s.enabled || !(s.sites && (s.sites.flipkart || s.sites.meesho)) || s.onlyTickedSkus === false) return '';
  const listed = [f.accept, f.meeshoAccept, f.acceptBlock, f.meeshoAcceptBlock].some(l => (l || []).length);
  return listed ? '' : 'On, but no SKUs ticked — nothing will be accepted';
}

// The update line: { kind: 'new'|'muted', lines: [text...], url? }. Text only; a version that came down from a web address is never markup.
function updateView(info, dateOf) {
  if (!info) return { kind: 'muted', lines: ['Checking for updates…'] };
  if (info.updateAvailable && info.latest) {
    const lines = ['Version ' + info.latest + ' is available.'];
    if (info.notes) lines.push(info.notes);
    lines.push('Unzip it over your existing folder, then press the reload arrow on this extension. Keeping the same folder keeps your settings.');
    return { kind: 'new', lines, url: info.url };
  }
  if (info.error) return { kind: 'muted', lines: [(info.latest && info.latestAt)
    ? 'Could not check for updates. Last heard on ' + dateOf(info.latestAt) + ' — the newest then was ' + info.latest + '.'
    : 'Could not check for updates right now.'] };
  return { kind: 'muted', lines: ['Up to date.'] };
}

// A plain letter or digit is a poor stop key: the barcode scanner types those into the page.
const keyHint = key => /^[a-z0-9]$/i.test(key)
  ? 'Saved — but your scanner types letters and numbers, so this one could fire by accident. Enter or a function key is safer.'
  : 'Saved. Refresh the VMS tab to use it.';

// ─── The "Use Dispatch from your AI" card (R051, his D1703 + D1707). The words live here only, so a check can read each one. ───
const AI_BRIDGE_PAGE = 'kartaan.com/bridge';
const AI_INTRO = [
  'Ask your AI app (like Claude) to run Dispatch: print labels, check in, tell you what ran',
  'Your AI app talks to Dispatch through the Kartaan Bridge, a free helper on this computer',
  'Work on seller pages waits for 3 minutes of no use',
  'You need an AI app of your choice on this computer (today: Claude) and the Kartaan Bridge',
  'No AI app? Dispatch works fully without it',
];
const AI_ON = [
  'Now open your AI app and ask it',
  'A check-in round your AI starts can accept orders, as your Accepting settings say',
];
const AI_RESTART_LINE = 'Then close Chrome fully and open it again';
const AI_CLAUDE = { words: 'Claude', url: 'claude.com/download' };   // each maker's own download page; only apps proven to take a local connection are named
const AI_PROMPT = 'Look at the Kartaan tools you have, tell me what you can do with Dispatch, and ask me what I want.';

// What the card shows for the saved switch state { on, version, problem } (null = never pressed).
// Returns { intro, head, headMode, bullets, links: [{ words, url }], prompt, button: 'start'|'stop', note }.
function aiCardView(st) {
  const s = st || {};
  const base = { intro: AI_INTRO, head: '', headMode: '', bullets: [], links: [], prompt: '', button: 'start', note: '' };
  if (s.on === true) {
    if (!s.version && s.problem) return { ...aiCardView({ problem: s.problem }), button: 'stop' };   // on, but the Bridge is not reached: the same note, tried again by itself (R1061)
    if (!s.version) return { ...base, head: 'Looking for the Kartaan Bridge…', headMode: 'idle', button: 'stop' };
    // The Bridge says which AI apps it found. An older Bridge says nothing (apps unknown): then the prompt is shown, as before.
    if (Array.isArray(s.apps) && s.apps.length === 0) return { ...base, head: 'On — Kartaan Bridge found, but no AI app', headMode: 'on', bullets: ['Install an AI app of your choice on this computer. Today that is Claude.'], links: [AI_CLAUDE], button: 'stop' };
    return { ...base, head: 'On — Kartaan Bridge found', headMode: 'on', bullets: AI_ON, prompt: AI_PROMPT, button: 'stop' };
  }
  switch (s.problem) {
    case 'missing': return { ...base, head: 'Install the Kartaan Bridge first', bullets: ['Free, install once', AI_RESTART_LINE, 'And an AI app of your choice on this computer. Today that is Claude.'], links: [{ words: 'Kartaan Bridge', url: AI_BRIDGE_PAGE }, AI_CLAUDE] };
    case 'old': return { ...base, head: 'Your Kartaan Bridge is too old for Dispatch', bullets: [AI_RESTART_LINE], links: [{ words: 'Kartaan Bridge', url: AI_BRIDGE_PAGE }] };
    case 'profile': return { ...base, note: 'Another Chrome profile on this computer has the AI switch on. Press Stop there first.' };
    case 'restart': return { ...base, note: 'Chrome cannot reach the Kartaan Bridge yet. Close Chrome fully and open it again.' };
    case 'closed': return { ...base, note: 'The Kartaan Bridge closed. Press the button to try again.' };
    default: return base;
  }
}

if (typeof module !== 'undefined') module.exports = { acceptWarning, updateView, keyHint, keyName, STOP_KEY_SETTING, aiCardView, AI_BRIDGE_PAGE, AI_CLAUDE, AI_PROMPT };
