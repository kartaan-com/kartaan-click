// ─── Kartaan Click — the panel's Printing, Status and last-runs cards (R496, his D1300) ───
// What each box shows comes from panel-print.js; the page helpers (el, button, tile, state, store) are panel.js's.
'use strict';

const PRINT_KEYS = ['kcAmazon', 'kcPrintTimes', 'kcCutoff', 'kcPrintNext', 'kcPrintLog', 'kcReloadedTo', 'kcRecord', 'kcOrders', 'kcCheckinWaitsPrint', 'kcPrintQueued', 'kcPrintRun_meesho', 'kcPrintRun_flipkart', 'kcPrintRun_amazon', 'kcPrintAsks_meesho', 'kcPrintAsks_flipkart', 'kcPrintAsks_amazon'];
const nameOf = p => p.charAt(0).toUpperCase() + p.slice(1);
const when = ms => new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const COLOUR = { meesho: '--meesho', flipkart: '--flipkart', amazon: '--amazon' };

// One saved print-times record per platform: { times, mode }. The mode is the whole print step's switch (print-flow.js).
async function savePrintTimes(p, patch) {
  const all = (await store('kcPrintTimes')).kcPrintTimes || {};
  all[p] = { ...(all[p] || {}), ...patch };
  await chrome.storage.local.set({ kcPrintTimes: all });
}

const typed = {}, nightAsked = {};   // typed and not saved yet, per platform: a redraw must not wipe it; the night time asked about once
// The cutoff and its reminder, always on the platform's box (his words, 8 Dec). reminders.js follows what is saved here.
function cutoffRow(p, v, said) {
  const input = el('input', 'k-control'); input.type = 'time'; input.value = v.cutoff || ''; input.setAttribute('aria-label', nameOf(p) + ' cutoff time');
  const min = el('input', 'k-control p-min'); min.type = 'number'; min.min = 0; min.max = 1439; min.value = v.remindMin; min.setAttribute('aria-label', nameOf(p) + ' reminder, minutes before');
  if (typed[p]) [input.value, min.value] = typed[p];
  const words = el('span', '', dayPart(input.value));
  for (const box of [input, min]) box.addEventListener('input', () => { typed[p] = [input.value, min.value]; words.textContent = dayPart(input.value); });
  const save = button('Save', 'k-button--quiet k-button--small', async () => {
    const all = (await store('kcCutoff')).kcCutoff || {}, r = cutoffWith(input.value, min.value);
    if (r.error || (!r.cutoff && !all[p])) { said.textContent = nameOf(p) + ': ' + (r.error || 'Pick a time first.'); return; }
    const ask = r.cutoff && (all[p] || {}).time !== r.cutoff.time && nightAsk(nameOf(p), r.cutoff.time);   // a night time is asked once, saved on the second press
    if (ask && nightAsked[p] !== r.cutoff.time) { nightAsked[p] = r.cutoff.time; said.textContent = ask; return; }
    delete nightAsked[p];
    const next = { ...all, [p]: r.cutoff };
    if (!r.cutoff) delete next[p];
    delete typed[p];
    await chrome.storage.local.set({ kcCutoff: next });
    // Notices switched off in the computer's own settings would make the reminder silently vanish, so say so here.
    const muted = r.cutoff && await chrome.notifications.getPermissionLevel() !== 'granted';
    said.textContent = nameOf(p) + (!r.cutoff ? ': cutoff removed.' : muted ? ': saved, but the browser is not allowed to show notices — switch them on in the computer’s settings or no reminder will appear.' : ': cutoff saved.');
  });
  return el('div', 'p-row', null, [el('span', 'p-label', 'Cutoff'), input, words, el('span', '', 'remind me'), min, el('span', '', 'min before'), save]);
}

// The two Amazon settings the walk reads (his picture, D2041). Typed and not saved yet is kept through a redraw, as the cutoff is.
function amazonRows(saved, said) {
  const s = saved.kcAmazon || {}, grams = el('input', 'k-control p-min'), pack = el('input', 'k-control');
  grams.type = 'number'; grams.min = 1; grams.max = 30000; grams.setAttribute('aria-label', 'Amazon lowest weight in grams'); pack.maxLength = 100; pack.setAttribute('aria-label', 'Amazon saved package name');
  [grams.value, pack.value] = typed.amazon || [s.grams || '', s.pack || ''];
  for (const box of [grams, pack]) box.addEventListener('input', () => { typed.amazon = [grams.value, pack.value]; });
  const save = button('Save', 'k-button--quiet k-button--small', async () => {
    const r = amazonWith(grams.value, pack.value);
    if (r.error) { said.textContent = 'Amazon: ' + r.error; return; }
    delete typed.amazon; await chrome.storage.local.set({ kcAmazon: r.set }); said.textContent = 'Amazon: settings saved.';
  });
  return [el('div', 'p-row', null, [el('span', 'p-label', 'Lowest weight'), grams, el('span', '', 'grams')]), el('div', 'p-row', null, [el('span', 'p-label', 'Saved package'), pack, save]),
    el('p', 'p-note', 'Dispatch books the Amazon pickup itself, at the earliest slot, for every Easy Ship order due by the cutoff. A weight below the lowest weight is raised to it. The saved package is picked by its name, as it shows in Amazon\'s Package Dimensions list. Empty = keep what Amazon shows.')];
}

// R967: when Mark RTD is pressed (Flipkart only). Default: after his "Yes, got them", as before.
function rtdRows(saved, said) {
  const now = ((saved.kcPrintTimes || {}).flipkart || {}).rtd === 'print' ? 'print' : 'yes';
  const pick = (v, words) => { const r = el('input'); r.type = 'radio'; r.name = 'kcRtd'; r.checked = v === now;
    r.addEventListener('change', async () => { await savePrintTimes('flipkart', { rtd: v }); said.textContent = 'Flipkart: Mark RTD is now pressed ' + (v === 'print' ? 'straight after printing.' : 'after you confirm you got the labels.'); });
    return el('label', '', null, [r, document.createTextNode(' ' + words)]); };
  return [el('div', 'p-row', null, [el('span', 'p-label', 'Mark RTD'), pick('yes', 'after I confirm I got the labels'), pick('print', 'straight after printing')]),
    el('p', 'p-note', 'Straight after printing: Flipkart is told the orders are ready even if the printer jammed or a label was missed. Check every label is on paper before the courier comes.')];
}

function platformBox(p, saved, said) {
  const v = platformView(saved, p, when);
  const chips = v.times.map(t => el('span', 'p-chip', t, [button('✕', 'k-button--quiet k-button--small', async () => { await savePrintTimes(p, { times: removeTime(v.times, t) }); })]));
  const input = el('input', 'k-control'); input.type = 'time'; input.setAttribute('aria-label', 'add a ' + nameOf(p) + ' print time');
  const add = button('Add', 'k-button--quiet k-button--small', async () => {
    const r = addTime(v.times, input.value);
    if (r.error) { said.textContent = nameOf(p) + ': ' + r.error; return; }
    await savePrintTimes(p, { times: r.times });
  });
  const printButton = (label, cls, only) => { const b = button(label, cls, async () => {
    b.disabled = true; said.textContent = nameOf(p) + ': starting…';
    chrome.runtime.sendMessage({ type: 'KC_PRINT_NOW', platform: p, only }, r => {
      void chrome.runtime.lastError; b.disabled = false;
      said.textContent = r && r.ok ? nameOf(p) + (r.waiting ? ': the Label Cropper is busy — Dispatch tries again in a minute.' : ': print started — see the notice.') : nameOf(p) + ': ' + ((r && r.reason) || 'Dispatch did not answer.');
    });
  }); return b; };
  const now = printButton('Print now', 'k-button--main', 0);
  const testOne = p !== 'amazon' ? [printButton('Test: print one order', 'k-button--quiet', 1)] : [];
  const markNow = p === 'flipkart' ? [button('Test: mark RTD now', 'k-button--quiet', () => {
    said.textContent = 'Flipkart: marking RTD…';
    chrome.runtime.sendMessage({ type: 'KC_FK_MARK_NOW' }, r => { void chrome.runtime.lastError; said.textContent = 'Flipkart: ' + (r && r.ok ? 'Mark RTD pressed on ' + r.marked + ' order (' + r.sku + ').' : ((r && r.reason) || 'Dispatch did not answer.')); });
  })] : [];
  const box = el('div', 'p-platform', null, [el('div', 'p-platform-name', nameOf(p)),
    cutoffRow(p, v, said),
    el('div', 'p-row', null, [el('span', 'p-label', 'Print times'), ...chips, input, add]), ...(p === 'amazon' ? amazonRows(saved, said) : p === 'flipkart' ? rtdRows(saved, said) : []),
    el('div', 'p-kv', null, [el('span', '', 'Next print'), el('span', '', v.next), el('span', '', 'Last print run'), el('span', '', v.last)])].concat(
      v.needsCutoff ? [state('Set the cutoff above first: without it nothing prints.', 'no')] : [], [el('div', 'p-actions', null, [now, ...testOne, ...markNow])]));
  box.style.borderLeft = '4px solid var(' + COLOUR[p] + ')';
  return box;
}

// Google's own window opens only from his press here; Dispatch then asks Chrome for a pass whenever it sends.
function recordRow(saved, said) {
  const v = recordLine(recordView(saved), !!saved.kcRecord);
  if (!v) return [];
  const allow = button('Allow', 'k-button--main k-button--small', async () => {
    allow.disabled = true;
    try {
      if (v.other) await chrome.identity.clearAllCachedAuthTokens();   // Chrome forgets the account it used, so Google asks which one
      await chrome.identity.getAuthToken({ interactive: true });
      chrome.runtime.sendMessage({ type: 'KC_RECORD_SEND' }, () => void chrome.runtime.lastError);
      said.textContent = 'Google is allowed. Dispatch writes the waiting orders now.';
    } catch (e) { said.textContent = 'Google was not allowed: ' + (e && e.message || e); }
    allow.disabled = false;   // a wrong account chosen again changes nothing on the line, so the button must stay usable
  });
  return [el('div', 'p-row', null, [el('span', 'p-label', 'Order record'), el('span', 'p-state p-record ' + (v.ok ? 'p-state--yes' : 'p-state--no'), v.text), ...(v.allow ? [allow] : [])])];
}

function printingCard(saved, said) {
  return el('div', 'p-card', null, [el('h2', 'p-title', 'Printing, by platform'), ...recordRow(saved, said),
    el('p', 'p-note', 'At each print time Dispatch makes the labels for everything due by the next cutoff and prints them. It waits while you are using the computer. If the computer was off at a print time, it asks you instead of printing late.'),
    el('details', 'p-note', null, [el('summary', '', 'ⓘ Cutoff and reminder'), el('p', '', 'The cutoff is the time orders must be ready by. Every day, that many minutes before it, one small notice appears on this computer. It opens no portal page. If the computer was off or asleep then, the notice is skipped, never shown late. Empty both boxes and press Save to remove it.')]),
    el('div', 'p-grid', null, ['meesho', 'flipkart', 'amazon'].map(p => platformBox(p, saved, said))), said]);
}

// The prints that wait for his answer (R975), shown only while one does (his D1843). Yes and No do what the pop-up's do. An answer taken is said in
// `said`, as this card goes with it; one that failed is said here, beside the question that stays.
const asking = new Set(), askFailed = el('p', 'p-said');
function askCard(saved, said) {
  const open = asksOpen(saved);
  if (!open.length) { askFailed.textContent = ''; return []; }
  const box = a => {
    const id = a.platform + a.print, answer = (label, cls, got) => { const b = button(label, cls + ' k-button--small', () => {
      if (asking.has(id)) return;
      asking.add(id); askFailed.textContent = ''; said.textContent = nameOf(a.platform) + ': saving your answer…'; draw();
      chrome.runtime.sendMessage({ type: 'KC_PRINT_ANSWER', platform: a.platform, print: a.print, got }, r => {
        void chrome.runtime.lastError; asking.delete(id);
        const ok = r && r.ok;
        askFailed.textContent = ok ? '' : nameOf(a.platform) + ': ' + ((r && r.reason) || 'Dispatch did not finish. See "What the last runs did".');
        said.textContent = ok ? nameOf(a.platform) + ': ' + (got ? 'marked as printed. ' + (r.said || '') : 'not marked as printed.') : askFailed.textContent; draw();
      });
    }); b.disabled = asking.has(id); return b; };
    const n = el('div', 'p-platform', null, [el('div', 'p-row', null, [el('span', 'p-platform-name', nameOf(a.platform)),
      el('span', '', 'Printed ' + a.labels + (a.labels === 1 ? ' label, ' : ' labels, ') + when(a.paper) + '.'), el('b', '', 'Did you get ' + a.labels + '?'),
      answer('Yes, got them', 'k-button--main', true), answer('No', 'k-button--quiet', false)]), el('p', 'p-note', a.no)]);
    n.style.borderLeft = '4px solid var(' + COLOUR[a.platform] + ')';
    return n;
  };
  return [el('div', 'p-card', null, [el('h2', 'p-title', 'Did you get your labels?'), ...open.map(box), askFailed])];
}

function modeCard(saved) {
  const mode = el('select', 'k-control');
  for (const [k, label] of Object.entries(PRINT_MODE_LABELS)) { const o = el('option', '', label); o.value = k; mode.appendChild(o); }
  const current = ['meesho', 'flipkart', 'amazon'].map(p => ((saved.kcPrintTimes || {})[p] || {}).mode).find(Boolean) || 'silent';
  mode.value = current;
  mode.addEventListener('change', async () => { for (const p of ['meesho', 'flipkart', 'amazon']) await savePrintTimes(p, { mode: mode.value }); });
  return el('div', 'p-card', null, [el('h2', 'p-title', 'How labels reach paper'), mode,
    el('p', 'p-note', 'Straight away needs Chrome started with the kiosk-printing setting; without it Chrome shows its own print box. Up to 6 times a day per platform.')]);
}

function statusCard(saved, res) {
  const cr = cropperView(saved.kcPrintLog);
  const rows = el('div', 'p-kv', null, [el('span', '', 'Label Cropper'), state(cr.text, cr.ok === null ? '' : cr.ok ? 'yes' : 'no'),
    el('span', '', 'Dispatch version'), el('span', '', chrome.runtime.getManifest().version), el('span', '', 'Reload'), el('span', '', reloadView(res, chrome.runtime.getManifest().version)),
    ...turnWaiting(saved).flatMap(line => [el('span', '', 'Waiting'), el('span', '', line)])]);
  return el('div', 'p-card', null, [el('h2', 'p-title', 'Status'), rows]);
}

function runsCard(saved) {
  const rows = logRows(saved.kcPrintLog).map(r => ({ bad: r.bad, cells: [dayOf(r.ts), timeOf(r.ts), r.platform, r.text] }));
  const log = logTable(['Date', 'Time', 'Platform', 'What happened'], rows, 'Nothing has printed yet.');
  return el('div', 'p-card', null, [el('h2', 'p-title', 'What the last runs did'), log,
    el('div', 'p-actions', null, [button('Clear this list', 'k-button--quiet k-button--small', () => chrome.storage.local.remove('kcPrintLog'))])]);
}

// The cards, drawn again whenever the saved records change: Status on Today, the others on Printing.
// `said` is made once by the caller: what a button said back stays on screen when the cards are drawn again.
// Answers whether a platform has print times but no cutoff (the dot on the Printing tab).
async function printingCards(holder, statusHolder, said) {
  const saved = await store(PRINT_KEYS);
  holder.replaceChildren(...askCard(saved, said), printingCard(saved, said), el('div', 'p-grid', null, [modeCard(saved), runsCard(saved)]));
  statusHolder.replaceChildren(statusCard(saved, saved));
  return ['meesho', 'flipkart', 'amazon'].some(p => platformView(saved, p, when).needsCutoff);
}
