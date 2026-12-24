// ─── Kartaan Click — Meesho label walk, the page side (round R480W) ───
//
// Reads the seller's "Ready to Ship" list and takes the labels of the orders asked for in ONE go (D1743):
//   tick their rows, press the "Label" button above the list -> the "Ready to Ship Labels" dialog says "Generating labels...", then
//   "Labels generated successfully for N orders" with a "Download Manifest" box and a "Label" button
//   -> press that "Label" button: the dialog closes and Chrome saves Sub_Order_Labels_<uuid>.pdf.
// Catching the file is the worker's job (meesho-label-walk.js); this file only reads and presses.
// The list is known from the saved page of 17 Nov 2026: a table headed
//   (box) | Product Details | Sub-order ID | SKU ID | Meesho ID | Quantity | Size | Dispatch Date/SLA | Action
// with the order id as "Order ID: 123…" in the Product Details cell and "Not Downloaded" beside the row's Label button.
// A heading, button or word that is not there = the page is not the one Click knows, and the answer says which.
'use strict';
(function () {
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) return;
  if (globalThis.__kcMeeshoLabels === chrome.runtime.onMessage) return;   // put in twice into the same page (Click does that after its own reload): listen once, or a press is made twice
  globalThis.__kcMeeshoLabels = chrome.runtime.onMessage;
  const txt = el => ((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const HEADS = { details: /^product details$/i, sub: /^sub-order id$/i, due: /^dispatch date/i, action: /^action$/i };
  const DONE = /Labels generated successfully for (\d+) orders?/i;
  const labelButton = root => [...root.querySelectorAll('button')].find(b => txt(b) === 'Label') || null;

  function table() { return [...document.querySelectorAll('table')].find(t => [...t.querySelectorAll('thead th')].some(h => HEADS.due.test(txt(h)))) || null; }

  // What the page shows when the table is not found: facts only (address path, headings, counts, tab names), never order, buyer or product text.
  function shape() {
    const cut = (x, n) => txt({ textContent: x }).slice(0, n);
    return {
      path: location.pathname,
      tables: document.querySelectorAll('table').length,
      heads: [...document.querySelectorAll('table')].slice(0, 3).map(t => [...t.querySelectorAll('thead th')].slice(0, 12).map(h => cut(txt(h), 30)).join(' | ')),
      rows: document.querySelectorAll('tbody tr').length,
      roles: { table: document.querySelectorAll('[role=table]').length, grid: document.querySelectorAll('[role=grid]').length, row: document.querySelectorAll('[role=row]').length },
      iframes: document.querySelectorAll('iframe').length,
      tabs: [...document.querySelectorAll('[role=tab]')].slice(0, 12).map(x => cut(txt(x), 30) + (x.getAttribute('aria-selected') === 'true' ? ' *' : ''))
    };
  }

  // { ok, t, cols } or { ok:false, reason, seen } saying what is not as expected and what the page did show.
  function check() {
    if (!/^\/panel\/.*\/orders\/ready-to-ship\b/.test(location.pathname)) return { ok: false, reason: 'this is not the Ready to Ship page' };
    const t = table();
    if (!t) return { ok: false, reason: 'the orders table with a Dispatch Date column is missing', seen: shape() };
    const heads = [...t.querySelectorAll('thead th')].map(txt), cols = {};
    for (const k of Object.keys(HEADS)) {
      cols[k] = heads.findIndex(h => HEADS[k].test(h));
      if (cols[k] < 0) return { ok: false, reason: 'the "' + k + '" column heading is missing or renamed', seen: shape() };
    }
    return { ok: true, t, cols };
  }

  // The order rows as { tr, orderId, sub, due, action }; a one-cell row (seen on the saved page) is not an order.
  function orderRows(c) {
    const out = [];
    for (const tr of c.t.querySelectorAll('tbody tr')) {
      const cells = tr.querySelectorAll('td');
      if (cells.length <= Math.max(...Object.values(c.cols))) continue;
      const id = /Order ID:\s*(\d+)/.exec(txt(cells[c.cols.details]));
      if (!id) return null;
      out.push({ tr, orderId: id[1], sub: txt(cells[c.cols.sub]), due: txt(cells[c.cols.due]), action: cells[c.cols.action] });
    }
    return out;
  }

  // The page fills its table a few seconds after the tab opens (seen live 18 Nov): wait for it before deciding the page differs.
  // Only a missing table is waited for: a page that is not Ready to Ship at all, or a table with a wrong heading, is final at once.
  async function ready(waitMs) {
    const noneMs = Math.min(waitMs, 10000);   // 16 Dec: the tab must stay (0) for 10 s straight, but never past the wait we were asked for
    for (let t0 = Date.now(), noneSince = 0; ; await sleep(300)) {
      const c = check(), d = doneDialog();
      // 14 Dec: the labels of an earlier run wait in their box, over an empty list, until the box's Label is pressed.
      if (d) return { ok: false, openBox: Number(DONE.exec(txt(d.line))[1]), reason: 'labels made before are waiting in an open box' };
      if (c.ok || !/orders table/.test(c.reason)) return c;
      // 16 Dec: only a missing table on Ready to Ship whose tab has said (0) at every look for 10 s is an empty list; any other tab number, or none, is today's error.
      noneSince = tabCount() === 0 ? (noneSince || Date.now()) : 0;
      if (noneSince && Date.now() - noneSince >= noneMs) return { ok: false, none: true, reason: 'The Ready to Ship list shows no orders.' };
      if (Date.now() - t0 >= waitMs) return c;
    }
  }

  // 14 Dec, live: the tab said 21 and the page held 16 rows. The list scrolls inside its own box, so it is walked from the top to its end.
  // The tab's own number, "Ready to Ship (13)", says how many there should be (R981). Not always shown.
  const tabCount = () => { const m = [...document.querySelectorAll('[role="tab"], button[id^="tab-"]')].map(e => /^ready to ship\s*\((\d+)\)/i.exec(txt(e))).find(Boolean); return m ? Number(m[1]) : null; };
  function scroller(t) {
    for (let e = t.parentElement; e; e = e.parentElement) if (e.clientHeight > 0 && e.scrollHeight - e.clientHeight > 4 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY))) return e;
    return null;
  }
  // Calls `visit` for the rows on the page at each stop, until the end of the list stays quiet. Rows may be added
  // as the list is scrolled, or swapped out (only the ones in view kept): both are met by visiting at every stop. null = a row could not be read.
  async function sweep(need, visit) {
    const seen = new Set(), first = check(), box = first.ok ? scroller(first.t) : null;
    if (box) { box.scrollTop = 0; await sleep(300); }
    for (let quiet = 0, t0 = Date.now(); ; ) {
      const c = check(), rs = c.ok ? orderRows(c) : null, before = seen.size;
      for (const r of rs || []) { seen.add(r.sub); visit(r, c); }
      if (rs && !box) return seen;
      const end = !box || box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
      quiet = end && seen.size === before ? quiet + 1 : 0;
      // The list is always walked to its end (the tab may count orders while the list has a row per parcel); short of `need`, the end is waited on longer.
      if (!box || quiet >= (seen.size >= need ? 1 : 4) || Date.now() - t0 > 45000) return rs ? seen : null;
      if (end && quiet) box.scrollTop = Math.max(0, box.scrollTop - 200);   // a list that loads more at its end may need the end met again
      box.scrollTop = end && !quiet ? box.scrollHeight : box.scrollTop + Math.max(100, Math.floor(box.clientHeight * 0.8));
      await sleep(quiet ? 800 : 400);
    }
  }
  // What stands below the list when it stays short of the tab's number: counts and button words only.
  function foot(c, read, tab) {
    const words = [...document.querySelectorAll('button')].filter(b => !c.t.contains(b) && (c.t.compareDocumentPosition(b) & 4)).map(b => txt(b).replace(/\d{4,}/g, '#').slice(0, 20)).filter(Boolean).slice(0, 8);
    const box = scroller(c.t);
    return 'Foot of the list: ' + read + ' of ' + tab + ' rows met; ' + (box ? 'scrolled to ' + Math.round(box.scrollTop + box.clientHeight) + ' of ' + box.scrollHeight : 'it does not scroll') + '; buttons below: ' + (words.join(', ') || 'none') + '.';
  }

  // Every row of the checked table: its order id, sub-order id, dispatch date as shown, and whether its label is still "Not Downloaded".
  async function rowsOf(c) {
    if (!c.ok) return c;
    const tab = tabCount(), rows = new Map();
    const seen = await sweep(tab === null ? Infinity : tab, r => rows.set(r.sub, { orderId: r.orderId, sub: r.sub, due: r.due, notDownloaded: /not downloaded/i.test(txt(r.action)) }));
    if (!seen) return { ok: false, reason: 'a row has no order id' };
    const short = tab !== null && rows.size < tab, now = check();
    return { ok: true, tab, rows: [...rows.values()], ...(short && now.ok ? { foot: foot(now, rows.size, tab) } : {}) };
  }

  // The dialog that says "Labels generated successfully": from that line, up to the first box that holds a "Label" button.
  function doneDialog() {
    // Only branches that hold the words are entered: reading every element took 3.7 s a pass in a background tab (seen 8 Dec).
    const lines = [];
    (function find(el) { for (const c of el.children) if (/Labels\s*generated/i.test(c.textContent)) { if (DONE.test(txt(c))) lines.push(c); find(c); } })(document.body);
    lines.reverse();   // innermost first: each one is tried, so a toast with the same words cannot hide the dialog
    for (const line of lines) for (let e = line; e && e !== document.body; e = e.parentElement) {
      if (e.querySelector('table')) break;   // reached the page itself (these words were in a toast): not the dialog, and never a row's Label
      if (labelButton(e)) return { line, box: e };
    }
    return null;
  }

  // D2078: when Meesho cannot make some labels it opens "Temporary Issue with Label Generation" over the list; its "Got it" lets the labels it did make through.
  function trouble() {
    for (const b of document.querySelectorAll('button')) if (/^got it$/i.test(txt(b))) for (let e = b.parentElement; e && e !== document.body && !e.querySelector('table'); e = e.parentElement) if (/Temporary Issue with Label Generation/i.test(txt(e))) return b;
    return null;
  }

  // Tick exactly the rows of these sub-order ids (and no other), press the "Label" button above the list once, and wait until the dialog says the labels are ready.
  // `pressed` says the button was pressed, so Meesho may have made the labels even when the answer is not ok.
  async function bulk(subs, waitMs) {
    const c = check();
    if (!c.ok) return c;
    if (doneDialog()) return { ok: false, reason: 'a "Labels generated successfully" box is already open from before; close it first' };
    // Every row is met first, also the ones further down the list.
    const tick = r => r.tr.querySelector('input[type="checkbox"]');
    let noBox = false;
    const all = await sweep(tabCount() ?? Infinity, r => { if (!tick(r)) noBox = true; });
    if (!all) return { ok: false, reason: 'a row has no order id' };
    const gone = subs.find(s => !all.has(s));
    if (gone !== undefined) return { ok: false, reason: 'sub-order ' + gone + ' is not in the list' };
    if (noBox) return { ok: false, reason: 'a row\'s tick box is missing' };
    // Meesho remembers ticks (R982: it made more labels than were ticked): clear every one first; the table's own box clears those this list does not show.
    const selected = () => { const m = /(\d+)\s*\/\s*\d+\s*Orders? Selected/i.exec(txt(document.body)); return m ? Number(m[1]) : null; };
    await sweep(all.size, r => { if (tick(r).checked) tick(r).click(); });
    await sleep(300);
    const head = (check().t || c.t).querySelector('thead input[type="checkbox"]');
    if (head && selected() > 0) { head.click(); await sleep(500); head.click(); await sleep(500); }
    await sweep(all.size, r => { if (tick(r).checked !== subs.includes(r.sub)) tick(r).click(); });
    await sleep(500);
    const on = new Set(); let wrong = false;
    const met = await sweep(all.size, r => { const box = tick(r), want = subs.includes(r.sub); if (!box || box.checked !== want) wrong = true; else if (want) on.add(r.sub); });
    const shown = selected();
    if (!met || wrong || subs.some(s => !on.has(s))) return { ok: false, reason: 'ticking the rows did not take' };
    const btn = [...document.querySelectorAll('button')].find(b => txt(b) === 'Label' && !b.closest('table') && !b.disabled);
    if (!btn) return { ok: false, reason: 'the "Label" button above the list is missing' };
    btn.click();
    let passed = false;
    for (const t0 = Date.now(); Date.now() - t0 < waitMs; await sleep(300)) {
      const g = trouble(); if (g) { g.click(); passed = true; await sleep(500); }
      const d = doneDialog();
      if (!d && !g && Date.now() - t0 > 3000 && /Temporary Issue with Label Generation/i.test(txt(document.body))) return { ok: false, pressed: true, reason: 'Meesho showed "Temporary Issue with Label Generation" but no "Got it" button was found on it' };
      if (!d) continue;
      // A different count never stops the print (R982, R983): the file is taken and what it holds is read from it.
      return { ok: true, said: Number(DONE.exec(txt(d.line))[1]), ...(shown === null ? {} : { selected: shown }), ...(passed ? { trouble: true } : {}) };
    }
    return { ok: false, pressed: true, reason: passed ? 'Meesho showed "Temporary Issue with Label Generation" and then made no labels' : 'the "Labels generated successfully" message did not come in time' };
  }

  // Press the dialog's Label button (Download Manifest stays unticked) and wait for the dialog to close.
  async function save(waitMs) {
    const d = doneDialog();
    if (!d) return { ok: false, reason: 'the "Labels generated successfully" dialog is not showing' };
    const manifest = d.box.querySelector('input[type="checkbox"]');
    if (manifest && manifest.checked) manifest.click();
    labelButton(d.box).click();
    for (const t0 = Date.now(); Date.now() - t0 < waitMs; await sleep(300)) if (!doneDialog()) return { ok: true };
    return { ok: false, reason: 'the dialog did not close after pressing Label' };
  }

  // The label Chrome is saving may be a blob: address, which only this page can read, or a file of this same site. Only those; the bytes go back to Click, nowhere else.
  async function readBlob(url) {
    if (typeof url !== 'string' || !(url.startsWith('blob:' + location.origin + '/') || url.startsWith(location.origin + '/'))) return { ok: false, reason: 'not an address of this page' };
    // NET-OK: nowhere. `url` is a blob: address of a file this page itself made, checked above; the read stays in the browser.
    const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
    return { ok: true, base64: btoa(s) };
  }

  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (!msg || sender.id !== chrome.runtime.id) return;
    if (msg.type === 'KC_LABEL_CHECK') { ready(msg.waitMs === undefined ? 20000 : msg.waitMs).then(r => respond(r.ok ? { ok: true } : r)); return true; }
    else if (msg.type === 'KC_LABEL_ROWS') { ready(msg.waitMs === undefined ? 20000 : msg.waitMs).then(rowsOf).then(respond, e => respond({ ok: false, reason: String(e && e.message || e) })); return true; }
    else if (msg.type === 'KC_LABEL_BULK' && Array.isArray(msg.subs) && msg.subs.length) { bulk(msg.subs, msg.waitMs || 60000).then(respond); return true; }
    else if (msg.type === 'KC_LABEL_BLOB') { readBlob(msg.url).then(respond, e => respond({ ok: false, reason: String(e && e.message || e) })); return true; }
    else if (msg.type === 'KC_LABEL_SAVE') { save(msg.waitMs || 15000).then(respond); return true; }
  });
})();
