// Checks for the panel's Tools card data (panel-tools.js): every state the old pop-up could show.
// Run: node tools/test-panel.js
'use strict';
const assert = require('assert');
const t = require('../panel-tools.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const fmt = ms => 'T' + ms;
const warns = (s, f) => t.acceptWarning({ kcAutoAccept: { enabled: true, sites: { meesho: true }, ...s }, kcOrdersFilter: f });
ok('no warning when off or no portal', () => { assert.strictEqual(warns({ enabled: false }), ''); assert.strictEqual(warns({ sites: {} }), ''); assert.strictEqual(t.acceptWarning({}), ''); });
ok('accept on but nothing ticked warns', () => { assert.match(warns(), /nothing will be accepted/); assert.match(warns({ sites: { flipkart: true } }, {}), /nothing will be accepted/); });
ok('no warning with a ticked SKU on either portal', () => { assert.strictEqual(warns({}, { accept: ['a'] }), ''); assert.strictEqual(warns({}, { meeshoAccept: ['b'] }), ''); });
ok('no warning with never-listed SKUs only', () => { assert.strictEqual(warns({}, { acceptBlock: ['x'] }), ''); assert.strictEqual(warns({}, { meeshoAcceptBlock: ['x'] }), ''); });
ok('no warning when any SKU is allowed', () => assert.strictEqual(warns({ onlyTickedSkus: false }), ''));
ok('update new', () => { const v = t.updateView({ updateAvailable: true, latest: '1.9.0', notes: 'n', url: 'u' }); assert.strictEqual(v.kind, 'new'); assert.strictEqual(v.lines[0], 'Version 1.9.0 is available.'); assert.strictEqual(v.lines[1], 'n'); assert.match(v.lines[2], /^Unzip it over your existing folder/); assert.strictEqual(v.url, 'u'); });
ok('update error with history', () => assert.match(t.updateView({ error: 1, latest: '1.7.0', latestAt: 9 }, () => 'D').lines[0], /Last heard on D — the newest then was 1.7.0/));
ok('update error without history', () => assert.strictEqual(t.updateView({ error: 1 }).lines[0], 'Could not check for updates right now.'));
ok('update up to date, and empty = checking', () => { assert.strictEqual(t.updateView({}).lines[0], 'Up to date.'); assert.strictEqual(t.updateView(null).lines[0], 'Checking for updates…'); });
ok('stop key hint and names', () => { assert.match(t.keyHint('a'), /scanner/); assert.match(t.keyHint('F2'), /Refresh the VMS tab/); assert.strictEqual(t.keyName(' '), 'Space'); assert.strictEqual(t.keyName(undefined), 'Enter'); });
// ── the "Use Dispatch from your AI" card (R051, D1707) ──
ok('AI card: the words the seller reads', () => { const v = t.aiCardView(null); assert.deepStrictEqual(v.intro, ['Ask your AI app (like Claude) to run Dispatch: print labels, check in, tell you what ran', 'Your AI app talks to Dispatch through the Kartaan Bridge, a free helper on this computer', 'Work on seller pages waits for 3 minutes of no use', 'You need an AI app of your choice on this computer (today: Claude) and the Kartaan Bridge', 'No AI app? Dispatch works fully without it']); assert.strictEqual(t.AI_BRIDGE_PAGE, 'kartaan.com/bridge'); assert.deepStrictEqual(t.aiCardView({ on: true, version: '1' }).bullets, ['Now open your AI app and ask it', 'A check-in round your AI starts can accept orders, as your Accepting settings say']);
  for (const problem of ['missing', 'old', 'restart', 'closed', 'profile']) { const v = t.aiCardView({ on: true, problem }), off = t.aiCardView({ problem }); assert.deepStrictEqual(v, { ...off, button: 'stop' }, 'on with a problem: the same note, and Stop (R1061) ' + problem); }
  assert.strictEqual(t.aiCardView({ on: true, problem: 'missing', version: '0.1.7' }).head, 'On — Kartaan Bridge found', 'connected again: the note is gone');
  assert.strictEqual(t.aiCardView({ on: true }).head, 'Looking for the Kartaan Bridge…'); });
ok('AI card: first look is the five lines and the press', () => { const v = t.aiCardView(null); assert.strictEqual(v.intro.length, 5); assert.strictEqual(v.button, 'start'); assert.strictEqual(v.head, ''); assert.strictEqual(v.note, ''); });
ok('AI card: on with a Bridge version', () => { const v = t.aiCardView({ on: true, version: '0.1.1' }); assert.strictEqual(v.head, 'On — Kartaan Bridge found'); assert.strictEqual(v.button, 'stop'); assert.strictEqual(v.bullets.length, 2); });
ok('AI card: on but no answer yet says it is looking, never "found"', () => { const v = t.aiCardView({ on: true }); assert.match(v.head, /Looking/); assert.strictEqual(v.button, 'stop'); });
ok('AI card: Bridge missing or old points to the download, restart line last', () => { for (const p of ['missing', 'old']) { const v = t.aiCardView({ on: false, problem: p }); assert.strictEqual(v.links[0].url, t.AI_BRIDGE_PAGE); assert.ok(v.bullets.includes('Then close Chrome fully and open it again')); assert.strictEqual(v.button, 'start'); } });
ok('AI card: Bridge missing shows both needs, each with its own download; the Bridge too old shows only its own', () => { const m = t.aiCardView({ on: false, problem: 'missing' }); assert.deepStrictEqual(m.links.map(l => l.url), ['kartaan.com/bridge', 'claude.com/download']); assert.ok(m.bullets.some(b => /AI app of your choice.*Claude/.test(b))); assert.deepStrictEqual(t.aiCardView({ on: false, problem: 'old' }).links.map(l => l.url), ['kartaan.com/bridge']); });
ok('AI card: the starter prompt shows only when an AI app may be there', () => { assert.strictEqual(t.AI_PROMPT, 'Look at the Kartaan tools you have, tell me what you can do with Dispatch, and ask me what I want.'); for (const apps of [['claude'], undefined]) assert.strictEqual(t.aiCardView({ on: true, version: '0.1.2', apps }).prompt, t.AI_PROMPT); for (const st of [null, { on: true }, { on: false, problem: 'missing' }, { on: true, version: '0.1.2', apps: [] }]) assert.strictEqual(t.aiCardView(st).prompt, ''); });
ok('AI card: the Bridge found, no AI app on the computer: install one, Claude link', () => { const v = t.aiCardView({ on: true, version: '0.1.2', apps: [] }); assert.match(v.head, /but no AI app/); assert.deepStrictEqual(v.links, [t.AI_CLAUDE]); assert.strictEqual(t.AI_CLAUDE.url, 'claude.com/download'); assert.strictEqual(v.button, 'stop'); });
ok('AI card: other profile, restart, closed are one line under the button state', () => { for (const [p, re] of [['profile', /Another Chrome profile.*Press Stop there first/], ['restart', /Close Chrome fully/], ['closed', /Bridge closed/]]) { const v = t.aiCardView({ on: false, problem: p }); assert.match(v.note, re); assert.strictEqual(v.button, 'start'); } });
ok('AI card: a stopped switch with no problem is the first look', () => assert.deepStrictEqual(t.aiCardView({ on: false, problem: '' }), t.aiCardView(null)));
console.log(n + ' checks passed'); assert.ok(n > 0);

// ── the Printing / Status / last-runs data (panel-print.js) ──
const pr = require('../panel-print.js');
const f = ms => 'T' + ms;
const saved = { kcPrintTimes: { meesho: { times: ['18:00', '09:00'] }, flipkart: { times: ['18:00'] } }, kcCutoff: { meesho: { time: '17:00', remindMin: 30 } },
  kcPrintNext: { meesho: 7 }, kcPrintLog: [{ ts: 3, p: 'flipkart', text: 'Printed 9', bridge: 'ok' }, { ts: 2, p: 'meesho', text: 'Nothing to print.' }, { ts: 1, p: 'meesho', text: 'older' }] };
ok('platform view: times sorted, cutoff, next, newest last run', () => { const v = pr.platformView(saved, 'meesho', f); assert.deepStrictEqual(v.times, ['09:00', '18:00']); assert.strictEqual(v.cutoff, '17:00'); assert.strictEqual(v.next, 'T7'); assert.strictEqual(v.last, 'T2 — Nothing to print.'); assert.strictEqual(v.needsCutoff, false); });
ok('platform with times but no cutoff says so', () => assert.strictEqual(pr.platformView(saved, 'flipkart', f).needsCutoff, true));
ok('platform with nothing saved', () => { const v = pr.platformView({}, 'amazon', f); assert.deepStrictEqual(v.times, []); assert.strictEqual(v.cutoff, null); assert.strictEqual(v.next, '—'); assert.strictEqual(v.last, 'Never printed'); assert.strictEqual(v.needsCutoff, false); });
ok('add time: ok, sorted', () => assert.deepStrictEqual(pr.addTime(['18:00'], '09:30').times, ['09:30', '18:00']));
ok('add time: empty, repeat, seventh', () => { assert.match(pr.addTime([], '').error, /Pick a time/); assert.match(pr.addTime(['09:00'], '09:00').error, /already there/); assert.match(pr.addTime(['01:00', '02:00', '03:00', '04:00', '05:00', '06:00'], '07:00').error, /Up to 6/); });
ok('remove time', () => assert.deepStrictEqual(pr.removeTime(['09:00', '18:00'], '09:00'), ['18:00']));
ok('cropper view: unused, working, failed', () => { assert.strictEqual(pr.cropperView([]).ok, null); assert.strictEqual(pr.cropperView(saved.kcPrintLog).ok, true); assert.match(pr.cropperView([{ bridge: 'the page did not answer' }]).text, /[Dd]id not answer at the last print: the page did not answer/); });
ok('reload view: only for the build it reloaded to', () => { assert.match(pr.reloadView({}, '1.8.0'), /No self-update/); assert.match(pr.reloadView({ kcReloadedTo: { version: '1.8.0', at: 5 } }, '1.8.0'), /Updated by itself to 1.8.0/); assert.match(pr.reloadView({ kcReloadedTo: { version: '1.7.0', at: 5 } }, '1.8.0'), /No self-update/); });
ok('log rows newest first, named platform, marked when the cropper was silent', () => assert.deepStrictEqual(pr.logRows([...saved.kcPrintLog, { ts: 0 }]).map(r => [r.ts, r.platform, r.text, r.bad]), [[3, 'Flipkart', 'Printed 9', false], [2, 'Meesho', 'Nothing to print.', false], [1, 'Meesho', 'older', false]]));
ok('a silent cropper marks the row', () => assert.deepStrictEqual(['ok', 'no answer'].map(b => pr.logRows([{ ts: 1, p: 'meesho', text: 't', bridge: b }])[0].bad), [false, true]));
// The cutoff boxes: both empty = no cutoff, no minutes = 0, bad values save nothing.
ok('cutoff from the panel: saved, 0 minutes, removed', () => { assert.deepStrictEqual(pr.cutoffWith('23:00', ''), { cutoff: { time: '23:00', remindMin: 0 } }); assert.deepStrictEqual(pr.cutoffWith('11:00', '1439'), { cutoff: { time: '11:00', remindMin: 1439 } }); assert.deepStrictEqual(pr.cutoffWith('', ' '), { cutoff: null }); assert.match(pr.cutoffWith('', '30').error, /Pick a time/); });
ok('cutoff from the panel: bad time or minutes save nothing', () => { for (const bad of ['25:00', '9:00']) assert.match(pr.cutoffWith(bad, '').error, /Pick a time/); for (const bad of ['1440', '-1', '1.5']) assert.match(pr.cutoffWith('09:00', bad).error, /0 to 1439/); });
ok('what the panel saves is a cutoff the reminder accepts', () => assert.ok(require('../reminders.js').cutoffClean(pr.cutoffWith('23:00', '').cutoff)));
ok('platform view carries the saved minutes', () => { assert.strictEqual(pr.platformView(saved, 'meesho', f).remindMin, 30); assert.strictEqual(pr.platformView(saved, 'amazon', f).remindMin, ''); });
ok('order record line: hidden, all written, waiting before and after Allow, a CSV record', () => {
  const v = (o, used = true) => pr.recordLine({ waiting: 0, why: '', off: false, allowed: false, ...o }, used);
  assert.strictEqual(v({ off: true, waiting: 3 }), null); assert.deepStrictEqual(v({ off: true, why: 'W' }), { ok: false, text: 'W' }); assert.strictEqual(v({}, false), null);
  assert.deepStrictEqual(v({}), { ok: true, text: 'Nothing waits to be written.' });
  assert.deepStrictEqual(v({ waiting: 13 }, false), { ok: false, allow: true, text: '13 orders wait to be written. Allow Google once, and Dispatch writes them.' });
  assert.deepStrictEqual(v({ waiting: 1, allowed: true, why: 'the computer is offline' }), { ok: false, allow: false, text: '1 order waits to be written: the computer is offline. Dispatch tries again by itself.' });
  assert.strictEqual(v({ waiting: 2, allowed: true }).text, '2 orders wait to be written. Dispatch tries again by itself.');
  for (const why of ['choose the CSV file first', 'the computer is offline']) { assert.strictEqual(v({ waiting: 2, why }).allow, false); assert.ok(v({ waiting: 2, why }).text.includes(why)); }
  assert.strictEqual(v({ waiting: 2, allowed: true, why: require('../order-list.js').RECORD_NOT_ALLOWED }).allow, true);
  const other = v({ waiting: 2, allowed: true, other: true, why: 'W' }); assert.strictEqual(other.allow, true); assert.match(other.text, /written: W\. Press Allow and choose the Google account that owns the sheet/);
});
console.log(n + ' checks passed in all');
assert.strictEqual(n, 35);
