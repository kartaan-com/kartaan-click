// Kartaan Click: Meesho "Ready to Ship", the page side (R480W part 1). Reads the list; presses nothing.
// Known from the saved page of 17 Nov 2026: a table headed Product Details | Sub-order ID | ... | Dispatch Date/SLA | Action,
// "Order ID: 123…" in Product Details, "Not Downloaded" beside a row's Label button. Anything missing is named, never guessed.
'use strict';
(function () {
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) return;
  if (globalThis.__kcMeeshoLabels === chrome.runtime.onMessage) return;   // put in twice (after Click reloads itself): listen once
  globalThis.__kcMeeshoLabels = chrome.runtime.onMessage;
  const txt = el => ((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim();
  const HEADS = { details: /^product details$/i, sub: /^sub-order id$/i, due: /^dispatch date/i, action: /^action$/i };

  function check() {
    if (!/^\/panel\/.*\/orders\/ready-to-ship\b/.test(location.pathname)) return { ok: false, reason: 'this is not the Ready to Ship page' };
    const t = [...document.querySelectorAll('table')].find(x => [...x.querySelectorAll('thead th')].some(h => HEADS.due.test(txt(h))));
    if (!t) return { ok: false, reason: 'the orders table with a Dispatch Date column is missing' };
    const heads = [...t.querySelectorAll('thead th')].map(txt), cols = {};
    for (const k of Object.keys(HEADS)) {
      cols[k] = heads.findIndex(h => HEADS[k].test(h));
      if (cols[k] < 0) return { ok: false, reason: 'the "' + k + '" column heading is missing or renamed' };
    }
    return { ok: true, t, cols };
  }

  // The page fills its table a few seconds after the tab opens (seen live 18 Nov): only a missing table is waited for.
  async function ready(waitMs) {
    for (const t0 = Date.now(); ; await new Promise(r => setTimeout(r, 300))) {
      const c = check();
      if (c.ok || !/orders table/.test(c.reason) || Date.now() - t0 >= waitMs) return c;
    }
  }

  function rowsOf(c) {
    if (!c.ok) return c;
    const rows = [];
    for (const tr of c.t.querySelectorAll('tbody tr')) {
      const cells = tr.querySelectorAll('td');
      if (cells.length <= Math.max(...Object.values(c.cols))) continue;   // a one-cell row is not an order
      const id = /Order ID:\s*(\d+)/.exec(txt(cells[c.cols.details]));
      if (!id) return { ok: false, reason: 'a row has no order id' };
      rows.push({ orderId: id[1], due: txt(cells[c.cols.due]), notDownloaded: /not downloaded/i.test(txt(cells[c.cols.action])) });
    }
    return { ok: true, rows };
  }

  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (!msg || sender.id !== chrome.runtime.id || msg.type !== 'KC_LABEL_ROWS') return;
    ready(msg.waitMs === undefined ? 20000 : msg.waitMs).then(r => respond(rowsOf(r)));
    return true;
  });
})();
