// ─── Kartaan Click — the panel's Printing, Status and last-runs cards (R496, his D1300) ───
// What each box shows comes from panel-print.js; the page helpers (el, button, tile, state, store) are panel.js's.
'use strict';

const PRINT_KEYS = ['kcBusiness', 'kcAmazon', 'kcPrintTimes', 'kcCutoff', 'kcPrintNext', 'kcPrintLog', 'kcReloadedTo', 'kcRecord', 'kcOrders', 'kcCheckinWaitsPrint', 'kcPrintQueued', 'kcPrintStop', 'kcPrintRun_meesho', 'kcPrintRun_flipkart', 'kcPrintRun_amazon', 'kcPrintAsks_meesho', 'kcPrintAsks_flipkart', 'kcPrintAsks_amazon'];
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
// The cutoff: label, time, Save, then the time in words under it (R944). Its cells go straight into the box's grid (panel.css .n).
function cutoffCells(p, v, said) {
  const input = el('input', 'k-control'); input.type = 'time'; input.value = v.cutoff || ''; input.setAttribute('aria-label', nameOf(p) + ' cutoff time');
  if (typed[p] !== undefined) input.value = typed[p];
  const words = el('span', 'wd', v.needsCutoff && !input.value ? 'Set the cutoff above first: without it nothing prints.' : dayPart(input.value));
  input.addEventListener('input', () => { typed[p] = input.value; words.textContent = dayPart(input.value); });
  const save = button('Save', 'k-button--quiet k-button--small', async () => {
    const all = (await store('kcCutoff')).kcCutoff || {}, r = cutoffWith(input.value);
    if (r.error || (!r.cutoff && !all[p])) { said.textContent = nameOf(p) + ': ' + (r.error || 'Pick a time first.'); return; }
    const ask = r.cutoff && (all[p] || {}).time !== r.cutoff.time && nightAsk(nameOf(p), r.cutoff.time);   // a night time is asked once, saved on the second press
    if (ask && nightAsked[p] !== r.cutoff.time) { nightAsked[p] = r.cutoff.time; said.textContent = ask; return; }
    delete nightAsked[p];
    const next = { ...all, [p]: r.cutoff };
    if (!r.cutoff) delete next[p];
    delete typed[p];
    await chrome.storage.local.set({ kcCutoff: next });
    said.textContent = nameOf(p) + (r.cutoff ? ': cutoff saved.' : ': cutoff removed.');
  });
  return [el('span', 'p-label', 'Cutoff'), input, save, el('span'), words];
}

// R967: when Mark RTD is pressed (Flipkart only). Default: after his "Yes, got them", as before. D2079: what "straight after printing" means is behind the (i).
function rtdCells(saved, said, pop) {
  const now = ((saved.kcPrintTimes || {}).flipkart || {}).rtd === 'print' ? 'print' : 'yes';
  const pick = (v, words) => { const r = el('input'); r.type = 'radio'; r.name = 'kcRtd'; r.checked = v === now;
    r.addEventListener('change', async () => { await savePrintTimes('flipkart', { rtd: v }); said.textContent = 'Flipkart: Mark RTD is now pressed ' + (v === 'print' ? 'straight after printing.' : 'after you confirm you got the labels.'); });
    return el('label', '', null, [r, document.createTextNode(' ' + words)]); };
  const i = button('ⓘ', 'i', () => { pop.hidden = !pop.hidden; }); i.title = 'What straight after printing means';
  return [el('span', 'p-label', 'Mark RTD ', [i]), el('span', 'rd', null, [pick('yes', 'after I confirm I got the labels'), pick('print', 'straight after printing')])];
}

// The press behind every "Print now": the same print as at a print time, started by hand.
function printPress(p, label, cls, only, said) {
  const b = button(label, cls, async () => {
    b.disabled = true; said.textContent = nameOf(p) + ': starting…';
    chrome.runtime.sendMessage({ type: 'KC_PRINT_NOW', platform: p, only }, r => {
      void chrome.runtime.lastError; b.disabled = false;
      said.textContent = r && r.ok ? nameOf(p) + (r.waiting ? ': the Label Cropper is busy — Dispatch tries again in a minute.' : ': print started — see the notice.') : nameOf(p) + ': ' + ((r && r.reason) || 'Dispatch did not answer.');
    });
  }); return b;
}
// R1219 / D2085: one box for each platform whose print stopped, until a print for it works.
const stopBoxes = (saved, said) => Object.entries(saved.kcPrintStop || {}).map(([p, x]) => el('div', 'p-stop', null, [el('h3', 'p-stop-name', nameOf(p) + ' stopped'), el('p', '', x.text), printPress(p, 'Print now', 'k-button--main', 0, said)]));

// His Amazon settings (D2041 weight and package, D2087 due within), as rows of the Amazon box's grid: label, box, then a word or Save. Typed and not saved yet is kept through a redraw, as the cutoff is.
function amazonCells(saved, said) {
  const s = saved.kcAmazon || {}, grams = el('input', 'k-control'), pack = el('input', 'k-control'), due = el('input', 'k-control');
  grams.type = 'number'; grams.min = 1; grams.max = 30000; grams.setAttribute('aria-label', 'Amazon lowest weight in grams'); pack.maxLength = 100; pack.setAttribute('aria-label', 'Amazon saved package name');
  due.type = 'number'; due.min = 0; due.max = 30; due.setAttribute('aria-label', 'Amazon labels for orders due within this many days'); due.title = 'Labels are printed only for orders that must ship within this many days (0 = today, 1 = today and tomorrow). Later orders are left for a later print.';
  [grams.value, pack.value, due.value] = typed.amazon || [s.grams || '', s.pack || '', Number.isInteger(s.due) ? s.due : 1];
  for (const box of [grams, pack, due]) box.addEventListener('input', () => { typed.amazon = [grams.value, pack.value, due.value]; });
  const save = button('Save', 'k-button--quiet k-button--small', async () => {
    const r = amazonWith(grams.value, pack.value), d = dueWithin(due.value);
    if (r.error || d.error) { said.textContent = 'Amazon: ' + (r.error || d.error); return; }
    delete typed.amazon; await chrome.storage.local.set({ kcAmazon: { ...r.set, due: d.days } }); said.textContent = 'Amazon: settings saved.';
  });
  return [el('span', 'p-label', 'Lowest weight'), grams, el('span', 'l', 'grams'), el('span', 'p-label', 'Saved package'), pack, el('span'), el('span', 'p-label', 'Due within'), due, save,
    el('span', 'wd', 'Labels only for orders due within this many days; the pickup is booked at the earliest slot. Empty weight or package = keep what Amazon shows.')];
}

function platformBox(p, saved, said, pop) {
  const v = platformView(saved, p, when);
  const chips = v.times.map(t => el('span', 'p-chip', t, [button('✕', 'k-button--quiet k-button--small', async () => { await savePrintTimes(p, { times: removeTime(v.times, t) }); })]));
  const input = el('input', 'k-control'); input.type = 'time'; input.setAttribute('aria-label', 'add a ' + nameOf(p) + ' print time');
  const add = button('Add', 'k-button--quiet k-button--small', async () => {
    const r = addTime(v.times, input.value);
    if (r.error) { said.textContent = nameOf(p) + ': ' + r.error; return; }
    await savePrintTimes(p, { times: r.times });
  });
  const printButton = (label, cls, only) => printPress(p, label, cls, only, said);
  const now = printButton('Print now', 'k-button--main w', 0);
  const testOne = p !== 'amazon' ? [printButton('Test: print one order', 'k-button--quiet', 1)] : [];
  const markNow = p === 'flipkart' ? [button('Test: mark RTD now', 'k-button--quiet', () => {
    said.textContent = 'Flipkart: marking RTD…';
    chrome.runtime.sendMessage({ type: 'KC_FK_MARK_NOW' }, r => { void chrome.runtime.lastError; said.textContent = 'Flipkart: ' + (r && r.ok ? 'Mark RTD pressed on ' + r.marked + ' order (' + r.sku + ').' : ((r && r.reason) || 'Dispatch did not answer.')); });
  })] : [];
  const box = el('div', 'p-platform n' + (p === 'amazon' ? ' amz' : ''), null, [el('div', 'p-platform-name', nameOf(p)), ...cutoffCells(p, v, said),
    el('span', 'p-label', 'Print times'), input, add, el('span', 'c', null, chips),
    el('span', 'l', 'Next print'), el('span', 'v', v.next), el('span', 'l', 'Last print run'), el('span', 'v', v.last),
    ...(p === 'flipkart' ? rtdCells(saved, said, pop) : p === 'amazon' ? amazonCells(saved, said) : [el('span', 'e')]), el('div', 'a', null, [now, ...testOne, ...markNow])]);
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

// The business name after "KD" in every pop-up of this Chrome profile (D2094): one box and Save; empty = just "KD". Typed and not saved yet is kept through a redraw.
function businessRow(saved, said) {
  const box = el('input', 'k-control'); box.maxLength = 40; box.setAttribute('aria-label', 'Business name'); box.value = typed.business ?? saved.kcBusiness ?? '';
  box.addEventListener('input', () => { typed.business = box.value; });
  const save = button('Save', 'k-button--main k-button--small', async () => {
    const r = businessWith(box.value);
    if (r.error) { said.textContent = r.error; return; }
    delete typed.business; await (r.name ? chrome.storage.local.set({ kcBusiness: r.name }) : chrome.storage.local.remove('kcBusiness')); said.textContent = 'Business name saved.';
  });
  return [el('div', 'p-row', null, [el('span', 'p-label', 'Business name'), box, save]), el('p', 'p-note', 'Shown after "KD" in every Dispatch pop-up from this Chrome profile. Empty = the pop-ups say just "KD". Up to 40 letters.')];
}

function printingCard(saved, said) {
  const pop = el('p', 'pop', 'Straight after printing: Flipkart is told the orders are ready even if the printer jammed or a label was missed. Check every label is on paper before the courier comes.'); pop.hidden = true;
  return el('div', 'p-card', null, [...stopBoxes(saved, said), el('h2', 'p-title', 'Printing, by platform'), ...businessRow(saved, said), ...recordRow(saved, said),
    el('p', 'p-note', 'At each print time Dispatch makes the labels for everything due by the next cutoff and prints them. It waits while you are using the computer. If the computer was off at a print time, it asks you instead of printing late.'),
    el('details', 'p-note', null, [el('summary', '', 'ⓘ Cutoff'), el('p', '', 'The cutoff is the time orders must be ready by. Empty the box and press Save to remove it.')]),
    el('div', 'p-grid', null, ['meesho', 'flipkart', 'amazon'].map(p => platformBox(p, saved, said, pop))), pop, said]);
}

// The prints that wait for his answer (R975), shown only while one does (his D1843). Yes and No do what the pop-up's do. An answer taken is said in
// `said`, as this card goes with it; one that failed is said here, beside the question that stays.
const asking = new Set(), askFailed = el('p', 'p-said');
function askCard(saved, said) {
  const open = asksOpen(saved);
  if (!open.length) { askFailed.textContent = ''; return []; }
  const rowsOf = a => {
    const id = a.platform + a.print, answer = (label, cls, got) => { const b = button(label, cls, () => {
      if (asking.has(id)) return;
      asking.add(id); askFailed.textContent = ''; said.textContent = nameOf(a.platform) + ': saving your answer…'; draw();
      chrome.runtime.sendMessage({ type: 'KC_PRINT_ANSWER', platform: a.platform, print: a.print, got }, r => {
        void chrome.runtime.lastError; asking.delete(id);
        const ok = r && r.ok;
        askFailed.textContent = ok ? '' : nameOf(a.platform) + ': ' + ((r && r.reason) || 'Dispatch did not finish. See "What the last runs did".');
        said.textContent = ok ? nameOf(a.platform) + ': ' + (got ? 'marked as printed. ' + (r.said || '') : 'not marked as printed.') : askFailed.textContent; draw();
      });
    }); b.disabled = asking.has(id); return b; };
    const who = el('div', 'p-ask-who', null, [el('b', '', nameOf(a.platform)), el('span', 'p-note', a.labels + (a.labels === 1 ? ' label' : ' labels') + (open.filter(x => x.platform === a.platform).length > 1 ? ' · printed ' + when(a.paper) : '') + (a.platform === 'flipkart' ? ' · Yes also marks them RTD, as today' : ''))]);
    who.title = a.no;
    return [who, answer('Yes', 'k-button--main', true), answer('No', 'k-button--ordinary', false)];
  };
  const head = ['Platform', 'Got them', 'Did not'].map(t => el('span', 'p-note p-ask-head', t));
  return [el('div', 'p-card', null, [el('h2', 'p-title', 'Did you get them?'), el('div', 'p-ask', null, [...head, ...open.flatMap(rowsOf)]), askFailed])];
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
