// ─── Kartaan Click — the Meesho label walk (round R480W) ───
//
// The source behind printSources.meesho: gives print-flow.js the label files of every Meesho order due by
// the cutoff that has no label downloaded yet, AND the order ids those files are for (a Yes later marks
// exactly these printed — never what the cropper page says it read, N9).
//   1 the seller's Meesho tab goes to Ready to Ship (a tab he already has open; never a new sign-in)
//   2 the page is checked against what Click knows; anything different = stop, touch nothing, say what
//   3 the orders due by the cutoff and not already printed, whose label is "Not Downloaded" or was made by Dispatch itself and never printed (R961;
//     one made by hand is left and counted), are ticked together and taken in ONE download (D1743): the "Label" button above the list, wait for
//     "Labels generated successfully", the dialog's Label button; Chrome saves Sub_Order_Labels_<uuid>.pdf (it stays in Downloads), its bytes are read from there.
// Before every page action of a timed print the computer must have been left alone for 3 minutes (N063); if he comes back, it stops.
// A print he starts himself (Print now) does not wait: he is there, watching.
'use strict';

const MLW_PAGE_WAIT_MS = 30 * 1000;
const MLW_FILE_WAIT_MS = 20 * 1000;
const MLW_BULK_WAIT_MS = 3 * 60 * 1000;   // many labels take longer to make than one
const MLW_RETRIES = 2;   // labels that did not come are asked for again this many times (R981)
const MLW_MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

// "17 Nov" as the page shows it -> that day's start (ms), in the year that puts it nearest to `now`. null if it is not a date.
function mlwDueDay(text, now) {
  const m = /(\d{1,2})\s+([A-Za-z]{3})/.exec(text || '');
  if (!m || !(m[2].toLowerCase() in MLW_MONTHS)) return null;
  const y = new Date(now).getFullYear();
  return [y - 1, y, y + 1].map(yy => new Date(yy, MLW_MONTHS[m[2].toLowerCase()], Number(m[1])).getTime()).sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
}

// The rows to print: due on or before the cutoff's day (overdue included), not already printed, and label not downloaded or made by Dispatch itself.
function mlwPick(rows, shipBy, printed, now, made = []) {
  const last = new Date(shipBy).setHours(23, 59, 59, 999);
  return rows.filter(r => (r.notDownloaded || made.includes(r.orderId)) && !printed.includes(r.orderId) && (mlwDueDay(r.due, now) ?? Infinity) <= last);
}

// Why nothing was picked, in words: counts per reason (no buyer or product text, only dates), for the 'Nothing to print' line.
function mlwWhy(rows, shipBy, printed, now, made = []) {
  if (!rows.length) return 'The Ready to Ship list shows no orders.';
  const last = new Date(shipBy).setHours(23, 59, 59, 999), day = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const can = r => r.notDownloaded || made.includes(r.orderId), byHand = rows.filter(r => !can(r) && !printed.includes(r.orderId));
  const already = rows.filter(r => printed.includes(r.orderId)), rest = rows.filter(r => can(r) && !printed.includes(r.orderId));
  const undated = rest.filter(r => mlwDueDay(r.due, now) === null), late = rest.filter(r => (mlwDueDay(r.due, now) ?? -Infinity) > last);
  const part = [];
  if (already.length) part.push(already.length + ' already printed by Dispatch');
  if (byHand.length) part.push(byHand.length + ' label made, not by Dispatch');
  if (late.length) part.push(late.length + ' due after the cutoff day ' + day(last) + ' (earliest ' + day(Math.min(...late.map(r => mlwDueDay(r.due, now)))) + ')');
  if (undated.length) part.push(undated.length + ' with a date Dispatch cannot read ("' + String(undated[0].due).slice(0, 20) + '")');
  return 'The Ready to Ship list shows ' + rows.length + (rows.length === 1 ? ' order' : ' orders') + '; none was picked. ' + part.join('; ') + '.';
}

// The bytes of a data: address (what the page hands Chrome for the label), as base64; null for anything else.
function mlwDataUrlBase64(url) {
  const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(url || '');
  if (!m) return null;
  return m[1] ? m[2] : btoa(decodeURIComponent(m[2]));
}
const mlwIsPdf = base64 => typeof base64 === 'string' && /^JVBER/.test(base64);   // "%PDF" in base64

// The walk. `io` holds everything that touches Chrome, so it can be tried without a browser:
//   tab() -> a Meesho panel tab | null;  toReady(tab) -> the tab on Ready to Ship;  call(tabId, msg) -> the page's answer
//   idle() -> true when the computer has been left alone 3 min;  printed(ids) -> those already printed
//   capture() -> { done: Promise<{ name, base64 }>, stop() }, watching for the label download BEFORE the dialog's Label is pressed
//   made(ids) -> those whose label Dispatch itself made;  markMade(ids);  alive() -> keeps Chrome from stopping the worker, returns its own stop
//   seen(rows, whole) -> Dispatch's order list against the rows of the tab; returns the sentences to say;  `ids`: only these orders (another try)
//   only: 1 = the test print (his D1734): exactly the first order of the pick is taken; the rest stay "Not Downloaded".
async function meeshoLabelWalk(shipBy, io, byHand = false, only = 0, ownTab = null, ids = null, skip = []) {
  const done = io.alive ? io.alive() : () => {};
  try { return await meeshoWalkRun(shipBy, io, byHand, only, ownTab, ids, skip); } finally { done(); }
}
// Press Label in the open "Labels generated" box and take the file Chrome saves.
async function mlwTake(tabId, io, ask) {
  const cap = io.capture(tabId);
  try { await ask(tabId, { type: 'KC_LABEL_SAVE' }, true); return { ...(await cap.done), name: 'Meesho_labels.pdf' }; }
  catch (e) { throw new Error('The labels were made on Meesho but Dispatch could not take the file (' + (e && e.message || e) + '). Dispatch takes them at the next print.'); }
  finally { cap.stop(); }
}
async function meeshoWalkRun(shipBy, io, byHand, only, ownTab, ids, skip) {
  const stopIfUsed = async () => { if (!byHand && !(await io.idle())) throw Object.assign(new Error('you came back to the computer, so Dispatch stopped.'), { used: true }); };
  const fail = r => new Error('the Meesho Ready to Ship page is not as Dispatch knows it (' + (r && r.reason || 'no answer from the page: reload the Meesho tab (F5) and press again') + '). Dispatch stopped.' + (r && r.seen ? ' Seen on the page: ' + JSON.stringify(r.seen) : ''));
  const ask = async (tabId, msg, afterPress = false) => {   // afterPress: the labels are already made, so the dialog's Label goes on even if he came back (else the box stays open and they are lost)
    if (!afterPress) await stopIfUsed();
    const r = await io.call(tabId, msg);
    if (!r || (r.ok === false && !(r.none && msg.type === 'KC_LABEL_CHECK'))) throw fail(r);   // "no orders" comes only from the check; every other message throws as before
    return r;
  };
  const found = ownTab || await io.tab();   // ownTab: the window this print run opened itself (print-flow.js)
  if (!found) throw new Error('open Meesho\'s Orders page in a tab once, signed in, so Dispatch can use it.');
  await stopIfUsed();
  const tab = await io.toReady(found);
  // After Click reloads itself, the open Meesho tab can still hold the old script and not answer: put the script back in, once, and ask again.
  if (io.revive && !(await io.call(tab.id, { type: 'KC_LABEL_CHECK' }))) await io.revive(tab.id);
  // 14 Dec: the table stayed empty for 20 s, twice. Wait a minute, then load the page once more and wait again; nothing is pressed yet.
  let read = null, noneBefore = false;   // 16 Dec: with a reload, "no orders" is believed only when one check before and one after both said it
  if (io.reload) {
    let c = await io.call(tab.id, { type: 'KC_LABEL_CHECK', waitMs: 60000 });
    noneBefore = !!(c && c.none);
    if (c && !c.ok && (c.none || /orders table/.test(c.reason))) { await io.reload(tab.id); c = await io.call(tab.id, { type: 'KC_LABEL_CHECK', waitMs: 60000 }); }
    if (c && c.openBox) return { files: [await mlwTake(tab.id, io, ask)], orderIds: [], openBox: c.openBox };   // which orders they are is read from the file (mlwCheckFile)
    if (c && c.none) {
      if (noneBefore) read = { ok: true, tab: 0, rows: [] };
      else throw fail(c);   // a missing table followed by "no orders" after one reload is not two agreeing checks
    }
  }
  if (!read) {
    const c = await ask(tab.id, { type: 'KC_LABEL_CHECK', waitMs: 60000 });
    if (c && c.none) {
      if (io.reload) throw fail(c);   // one "no orders" from the last check is not enough when a reload is available
      read = { ok: true, tab: 0, rows: [] };
    }
  }
  // The list is read again, twice at most, while it shows fewer rows than its tab's number (a page that fills late); what is still missing is said, never passed over.
  if (!read) read = await ask(tab.id, { type: 'KC_LABEL_ROWS' });
  for (let again = 0; again < 2 && read.tab > (read.rows || []).length; again++) { await (io.wait || (ms => new Promise(r => setTimeout(r, ms))))(3000); read = await ask(tab.id, { type: 'KC_LABEL_ROWS' }); }
  const rows = read.rows || [];
  const seenOrders = new Set(rows.map(x => x.orderId)).size;
  const unread = read.tab > rows.length ? 'Meesho shows ' + read.tab + ' on Ready to Ship but Dispatch could read only ' + rows.length + ': look for the rest yourself.' + (read.foot ? ' ' + read.foot : '')
    : read.tab > seenOrders ? 'Meesho shows ' + read.tab + ' on Ready to Ship; Dispatch read ' + rows.length + ' rows for ' + seenOrders + ' orders: check that none is left.' : '';
  const all = rows.map(r => r.orderId), printed = await io.printed(all), made = await io.made(all);
  // An order Dispatch printed before counts as not made by hand, also one printed before the list existed.
  const listed = io.seen ? await io.seen(rows.map(x => ({ orderId: x.orderId, due: mlwDueDay(x.due, Date.now()), notDownloaded: x.notDownloaded || printed.includes(x.orderId) })), read.tab != null && seenOrders >= read.tab) : [];
  const picked = mlwPick(rows, shipBy, printed, Date.now(), made).filter(x => (!ids || ids.includes(x.orderId)) && !skip.includes(x.orderId)), take = only === 1 ? picked.filter(x => x.orderId === picked[0].orderId) : picked;
  if (!take.length) return { files: [], orderIds: [], note: [mlwWhy(rows, shipBy, printed, Date.now(), made), unread, ...listed].filter(Boolean).join(' ') };
  const orderIds = [...new Set(take.map(r => r.orderId))];
  await stopIfUsed();
  const r = await io.call(tab.id, { type: 'KC_LABEL_BULK', subs: take.map(x => x.sub), waitMs: MLW_BULK_WAIT_MS });
  if (r && (r.ok || r.pressed)) await io.markMade(orderIds);
  if (!r || r.ok === false) throw new Error('Dispatch could not make the Meesho labels (' + (r && r.reason || 'no answer from the page') + '). Dispatch stopped.' + (r && r.pressed ? ' They may be made on Meesho: Dispatch takes them at the next print.' : ''));
  const file = await mlwTake(tab.id, io, ask);
  // Never skipped without a word: a date it cannot read, and a label made outside Dispatch.
  const last = new Date(shipBy).setHours(23, 59, 59, 999), left = [];
  const odd = rows.filter(x => x.notDownloaded && mlwDueDay(x.due, Date.now()) === null).length;
  const outside = rows.filter(x => !x.notDownloaded && !made.includes(x.orderId) && !printed.includes(x.orderId) && (mlwDueDay(x.due, Date.now()) ?? Infinity) <= last).length;
  if (odd) left.push(odd + ' with a date Dispatch cannot read');
  if (outside) left.push(outside + ' with a label made, not by Dispatch');
  const handIds = rows.filter(x => !x.notDownloaded && !made.includes(x.orderId) && !printed.includes(x.orderId)).map(x => x.orderId);
  const notes = left.length ? ['Left on Meesho: ' + left.join('; ') + '.'] : [];
  if (r.said !== undefined && (r.said < orderIds.length || r.said > take.length)) notes.push('Meesho said it made ' + r.said + ' labels for the ' + orderIds.length + ' orders ticked' + (r.selected === undefined ? '' : ' (its page showed ' + r.selected + ' selected)') + '.');
  if (r.trouble) notes.push('Meesho showed "Temporary Issue with Label Generation": Dispatch pressed Got it and printed the labels Meesho made. The rest wait for the next print.');
  if (unread) notes.push(unread);
  notes.push(...listed);
  const parcels = {};
  for (const x of take) parcels[x.orderId] = (parcels[x.orderId] || 0) + 1;
  return { files: [file], orderIds, parcels, ...(r.trouble ? { trouble: true } : {}), ...(handIds.length ? { handMade: handIds } : {}), ...(notes.length ? { note: notes.join(' ') } : {}) };
}

// Meesho's one file can hold more, or fewer, labels than were ticked (R982, R983). What came is read from the file (the Label Cropper's
// rows: order number and page); an order printed before, or whose label he made by hand, is cut out of the file and cropped again,
// every label made is remembered so it is never lost, and every difference is named.
// Returns { r: the cropper's answer to print, orderIds: what a Yes marks printed, note, missing: no label came, none: nothing left to print }.
async function mlwCheckFile(got, r, crop, markMade, drop, made = mlwIo.made) {
  const ids = [...new Set(r.rows.map(x => x && x.orderId).filter(Boolean))];
  const mine = got.openBox ? await made(ids) : [], skip = new Set([...r.alreadyPrinted, ...(got.handMade || []), ...(got.openBox ? ids.filter(id => !mine.includes(id)) : [])]);
  const keep = ids.filter(id => !skip.has(id)), bad = ids.filter(id => skip.has(id)), missing = got.orderIds.filter(id => !ids.includes(id));
  const extra = keep.filter(id => !got.orderIds.includes(id));
  await markMade(keep);
  const note = [];
  // An order with two parcels and only one label: it is not counted printed, so it is not lost.
  const short = keep.filter(id => r.rows.filter(x => x && x.orderId === id).length < ((got.parcels || {})[id] || 0));
  if (short.length) note.push('Not every parcel\'s label came for ' + short.join(', ') + ': not counted printed, all its parcels are taken again at the next print, so throw away the one that comes twice (or print the missing one from Meesho by hand).');
  if (got.openBox) note.push('These labels were made earlier and were waiting on Meesho (' + got.openBox + ' in its box).');
  else if (extra.length) note.push('Meesho\'s file also had ' + extra.join(', ') + ', printed too.');
  if (bad.length && !keep.length) return { r, orderIds: [], missing, none: true, note: 'Every label Meesho made was printed or made by hand before (' + bad.join(', ') + ').' };
  if (bad.length) {
    const cut = drop(got.files[0].base64, r.rows.filter(x => x && skip.has(x.orderId)).map(x => x.page));
    const again = cut ? await crop({ platform: 'meesho', files: [{ name: got.files[0].name, base64: cut }] }) : null;
    if (again && again.ok) { r = again; note.push('Not printed twice, taken out of the file: ' + bad.join(', ') + '.'); }
    else note.push(bad.join(', ') + ' were printed before and are in this print again: throw those labels away.');
  }
  return { r, orderIds: keep.filter(id => !short.includes(id)), short, missing, note: note.join(' ') };
}

// Labels that did not come are asked for again, twice at most (R981): `walk(ids)` takes only those orders. `older` = what is in hand was made
// earlier (an open box, or kept from a failed print): first `walk(null, inHand)` reads the list for everything else. Returns `came` with what was
// added; what is still missing is named. A try that goes wrong never loses the labels already in hand.
async function mlwRetry(came, walk, crop, markMade, drop, older = false) {
  let { r, orderIds, missing, none } = came, why = '';
  let inHand = orderIds.concat(came.short || []);   // on paper in this run, the orders counted short too: none of it is printed again
  const notes = came.note ? [came.note] : [];
  const add = async got => {
    const answer = await crop({ platform: 'meesho', files: got.files });
    if (!answer.ok) return answer.reason;
    // Meesho adds earlier orders to a file: whatever is in hand already is cut out, so it is never printed twice.
    const more = await mlwCheckFile({ ...got, handMade: (got.handMade || []).concat(inHand) }, answer, crop, markMade, drop);
    missing = missing.filter(id => !answer.rows.some(x => x && x.orderId === id));
    if (more.none) return '';
    const outputs = (none ? [] : r.outputs).concat(more.r.outputs), n = (none ? 0 : r.count.ordersOut) + more.r.count.ordersOut;
    const warns = [none ? '' : r.count.text, more.r.count.text].filter(t => String(t).includes(';'));   // what the cropper could not read is still said
    r = { ...more.r, outputs, leftOut: (none ? [] : r.leftOut || []).concat(more.r.leftOut || []), count: { ...more.r.count, ordersOut: n, text: [n + ' labels made in more than one go.', ...warns].join(' ') } };
    orderIds = [...new Set(orderIds.concat(more.orderIds))]; inHand = [...new Set(inHand.concat(more.orderIds, more.short || []))]; none = false;
    if (more.note) notes.push(more.note);
    return '';
  };
  if (older) {
    try {
      const got = await walk(null, inHand);
      if (got.files.length) {
        missing = missing.concat(got.orderIds.filter(id => !inHand.includes(id) && !missing.includes(id)));   // `add` takes out the ones that came
        why = await add(got);
      } else if (got.note) notes.push(got.note);
    } catch (e) { notes.push('The newer orders were not looked at (' + (e && e.message || e) + '): press Print now once more.'); }
  }
  for (let t = 0; t < MLW_RETRIES && missing.length && !why; t++) {
    try {
      const got = await walk(missing);
      if (!got.files.length) { why = got.note || 'Meesho gave no label file'; break; }
      why = await add(got);
    } catch (e) { why = String(e && e.message || e); }
  }
  if (missing.length) notes.push('No label came for ' + missing.join(', ') + (why ? ' (another try stopped: ' + why + ')' : ' after ' + MLW_RETRIES + ' more tries') + ': Dispatch tries again at the next print.');
  return { r, orderIds, missing, none, note: notes.join(' ') };
}

// A label file downloaded outside a Dispatch run (he pressed Label himself): Dispatch cannot tell from the file which orders it holds,
// so it asks about the ones whose label it made and never got a Yes for (R981, live 14 Dec). Every other downloaded label is left alone already.
let mlwTaking = 0;            // captures going now
const mlwTaken = new Set();   // download ids Dispatch took itself
async function mlwHandDownload(delta, ask) {
  if (!delta.state || delta.state.current !== 'complete' || mlwTaking || mlwTaken.has(delta.id)) return;
  const [item] = await chrome.downloads.search({ id: delta.id });
  if (!item || !String(item.referrer || '').startsWith('https://supplier.meesho.com/') || !/Sub_Order_Labels/i.test(item.filename || '')) return;
  const open = await kcOrdersWaiting('meesho'), done = await printedAmong('meesho', open);
  const ids = open.filter(id => !done.includes(id));
  if (ids.length) await ask(ids);
}

// The real Chrome behind `io`. The Meesho tab: one he already has; the seller id in the address is his own, taken from there.
const mlwReadyUrl = url => url.replace(/\/orders\/[\w-]+.*$/, '/orders/ready-to-ship');
// Only the kind and the host of an address, never its path or token: 'blob address of supplier.meesho.com'.
const mlwKind = url => { const m = /^(data|blob:https?|https?)[:/]*([^/?#]*)/.exec(url || ''); return m ? (m[1].startsWith('blob') ? 'blob' : m[1].replace(/:$/, '')) + ' address' + (m[2] && m[1] !== 'data' ? ' of ' + m[2] : '') : 'address'; };
// The label Chrome is saving: bytes from its data: address; from the Meesho page itself when it is a blob: address (a blob belongs to
// the page that made it, so only that page's script can read it); fetched when it is a plain https address.
// Meesho serves the label from Google Cloud Storage (a signed link; seen 18 Nov 2026: HostUrl storage.googleapis.com, referrer supplier.meesho.com).
// A download that looks like the label AND came from the Meesho page (a download another tab starts in the same seconds is not taken).
const mlwMine = item => (/^data:|^blob:/.test(item.url || '') || /Sub_Order_Labels/i.test(item.filename || item.url || '')) && (!item.referrer || item.referrer.startsWith('https://supplier.meesho.com/'));
const MLW_FILE_HOSTS = ['supplier.meesho.com', 'storage.googleapis.com'];
const mlwFileFrom = async (item, readBlob) => {
  const url = item.url || '';
  const name = (item.filename || '').split(/[\\/]/).pop() || 'label.pdf';
  let base64 = mlwDataUrlBase64(url), why = '';
  // Seen 18 Nov: the file was saved, then "Failed to fetch". So each read says which kind of address it was and why it failed.
  if (base64 === null && /^(blob:|https:)/.test(url)) {   // the Meesho page reads its own blobs and files first (they belong to it)
    const r = await readBlob(url);
    if (r && r.ok) base64 = r.base64; else why = (r && r.reason) || 'no answer from the page';
  }
  if (!mlwIsPdf(base64) && /^https:/.test(url)) {
    const host = (/^https:\/\/([^/?#]*)/.exec(url) || [])[1];
    if (!MLW_FILE_HOSTS.includes(host)) why += (why ? '; ' : '') + 'Dispatch does not read files from that host';
    else try {   // NET-OK: only Meesho's own site and its label storage (MLW_FILE_HOSTS), and only the address of the label Chrome is saving; the bytes go to the Label Cropper tab, nowhere else.
      const buf = new Uint8Array(await (await fetch(url, { redirect: 'error', credentials: host === 'supplier.meesho.com' ? 'include' : 'omit' })).arrayBuffer());
      base64 = btoa(Array.from(buf, b => String.fromCharCode(b)).join(''));
    } catch (e) { why += (why ? '; ' : '') + 'Dispatch: ' + (e && e.message || e); }
  }
  if (!mlwIsPdf(base64)) throw new Error('Dispatch could not read the label file Chrome saved (it is in your Downloads folder): its ' + mlwKind(url) + ' could not be read' + (why ? ' (' + why + ')' : '') + '.');
  return { name, base64 };
};
const mlwIo = {
  tab: async () => (await chrome.tabs.query({ url: 'https://supplier.meesho.com/panel/*' })).find(t => /\/orders\//.test(t.url)) || null,
  toReady: async tab => {
    // A window just opened by the print run has a tab with no address yet (HP, 10 Dec 11:45): wait for it.
    for (const t0 = Date.now(); (!tab.url || tab.status === 'loading') && Date.now() - t0 < MLW_PAGE_WAIT_MS;) {
      await new Promise(r => setTimeout(r, 500));
      tab = await chrome.tabs.get(tab.id);
    }
    if (!tab.url) throw new Error('the Meesho page did not open in time.');
    if (/\/orders\/ready-to-ship\b/.test(tab.url)) return tab;
    await chrome.tabs.update(tab.id, { url: mlwReadyUrl(tab.url) });
    for (const t0 = Date.now(); Date.now() - t0 < MLW_PAGE_WAIT_MS;) {
      await new Promise(r => setTimeout(r, 500));
      const now = await chrome.tabs.get(tab.id);
      if (now.status === 'complete' && /\/orders\/ready-to-ship\b/.test(now.url)) return now;
    }
    throw new Error('the Ready to Ship page did not open in time.');
  },
  reload: async tabId => {
    await chrome.tabs.reload(tabId);
    await new Promise(r => setTimeout(r, 1000));
    for (const t0 = Date.now(); (await chrome.tabs.get(tabId)).status !== 'complete' && Date.now() - t0 < MLW_PAGE_WAIT_MS;) await new Promise(r => setTimeout(r, 500));
  },
  revive: tabId => chrome.scripting.executeScript({ target: { tabId }, files: ['content/meesho-labels.js'] }).catch(e => console.log('[Kartaan Click] could not put the Meesho script back: ' + e)),
  alive: () => { const t = setInterval(() => chrome.runtime.getPlatformInfo(() => void chrome.runtime.lastError), 20000); return () => clearInterval(t); },   // as cropper-bridge: an idle worker is stopped mid-walk
  call: (tabId, msg) => new Promise(res => chrome.tabs.sendMessage(tabId, msg, r => res(chrome.runtime.lastError ? null : r))),
  idle: async () => !(await computerInUse()),
  printed: ids => printedAmong('meesho', ids),
  made: ids => kcOrdersMade('meesho', ids),
  markMade: ids => kcOrdersNote('meesho', ids, { made: Date.now() }),
  // The list never stops a print: trouble with it is said with the run.
  seen: async (rows, whole) => {
    try {
      const { gone, lost } = await kcOrdersChange('meesho', lines => kcOrdersSeen(lines, rows, whole, Date.now()));
      return [gone.length ? 'No longer on Ready to Ship (shipped or cancelled): ' + gone.join(', ') + '.' : '', lost.length ? 'Dispatch pressed Accept on ' + lost.join(', ') + ' but they are not on Ready to Ship: look at Meesho.' : ''].filter(Boolean);
    } catch (e) { return ['The order list could not be written: ' + (e && e.message || e) + '.']; }
  },
  capture: tabId => {
    let on, timer, live = true;
    mlwTaking++;
    const done = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('the label file did not come in time (it may be in your Downloads folder).')), MLW_FILE_WAIT_MS);
      on = item => { if (mlwMine(item)) { mlwTaken.add(item.id); clearTimeout(timer); mlwFileFrom(item, u => mlwIo.call(tabId, { type: 'KC_LABEL_BLOB', url: u })).then(resolve, reject); } };
      chrome.downloads.onCreated.addListener(on);
    });
    done.catch(() => {});
    return { done, stop: () => { if (live) { live = false; mlwTaking--; } clearTimeout(timer); chrome.downloads.onCreated.removeListener(on); } };
  },
};
if (typeof chrome !== 'undefined' && chrome.downloads && chrome.downloads.onChanged && typeof printAskHand === 'function')
  chrome.downloads.onChanged.addListener(delta => { mlwHandDownload(delta, printAskHand).catch(e => console.log('[Kartaan Click] could not look at the download: ' + e)); });
if (typeof printSources !== 'undefined') printSources.meesho = (shipBy, opts) => meeshoLabelWalk(shipBy, mlwIo, !!(opts && opts.byHand), opts && opts.only === 1 ? 1 : 0, opts && opts.tab, opts && opts.ids, opts && opts.skip);

if (typeof module !== 'undefined') module.exports = { mlwHandDownload, mlwRetry, mlwCheckFile, mlwMine, mlwKind, meeshoLabelWalk, mlwWhy, mlwPick, mlwDueDay, mlwReadyUrl, mlwDataUrlBase64, mlwIsPdf, mlwFileFrom, mlwIo };
