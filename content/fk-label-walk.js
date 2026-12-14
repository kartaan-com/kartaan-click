// ─── Kartaan Dispatch — the Flipkart label walk, page side (R943 F1) ───
//
// What the background worker's walk (fk-label-walk.js) asks of the Flipkart To Pack page. It reuses fk-orders.js as it is: the same row finder
// and clicks that print labels and mark RTD by hand (MODES.label, MODES.pack), handed over in window.__kcFkApi. Nothing here runs by itself.
// Flipkart makes the label as a blob: address inside the page, so the bytes come back two ways (the first to arrive wins): the page-world
// catch below (armed only for one press, one-time token), and a read of the blob: address Chrome is saving.
'use strict';
(() => {
  if (window.__kcFkWalk) return;
  window.__kcFkWalk = true;
  const A = () => window.__kcFkApi;
  const pills = () => A().sectionPills().map(p => ({ el: p, text: A().txt(p) }));
  const groupsOf = () => pills().map(p => ({ label: A().pillLabel(p.text), count: Number((/\((\d+)\)\s*$/.exec(p.text) || [])[1] || 0) }));
  // A row is a group of orders: its text says 'N Order(s)' before the SKU. A row whose count cannot be read is left out, never guessed as one.
  const countIn = r => r.count !== null ? r.count : Number((/(\d{1,3})\s+Orders?\b/i.exec(r.ctx.text) || [])[1]) || null;
  // One order group can hold a second "Mark RTD" in a child line ("0 Orders — N/A", seen on the live page of 10 Dec 2026): that line reads
  // the whole group's box, which holds the group's own row, so a box that holds another row is dropped, or one order would count twice.
  const rowsOf = mode => { const all = A().actionRowButtons(mode).map(r => ({ ...r, count: countIn(r) })); return all.filter(r => !all.some(o => o !== r && r.ctx.node !== o.ctx.node && r.ctx.node.contains(o.ctx.node))); };
  // The Pending Label / Pending RTD chips share the page; the chip is the element that reads exactly "Pending RTD 28" (innermost).
  const chip = name => {
    const re = new RegExp('^' + name + '\\s*\\d*$', 'i');
    const all = [...document.querySelectorAll('div, span, li, button, a')].filter(e => A().isVisible(e) && A().txt(e).length < 30 && re.test(A().txt(e)));
    const inner = all.filter(e => !all.some(o => o !== e && e.contains(o)))[0];
    return inner ? (inner.closest('button') || inner) : null;   // the chip is a button holding the words and the count: press the button
  };
  // What each sub-tab says when it has no orders (seen: Pending Label on the saved page of 17 Nov, Pending RTD on the live page 9 Dec 2026).
  const EMPTY = { label: /packing desk is clear/i, rtd: /nothing pending (in )?here|Everything is marked Ready to Dispatch/i };
  const emptyOf = sub => EMPTY[sub].test(document.body.textContent.replace(/\s+/g, ' '));
  const emptyHere = () => emptyOf('label') || emptyOf('rtd');
  // Opening Active Orders lands on To Accept, which has no Pending Label / Pending RTD sub-tabs: press the To Pack tile first.
  async function toPackTab() {
    const both = () => chip('Pending Label') && chip('Pending RTD'), toPackTile = () => document.querySelector('[data-testid="tile-pending-to-pack"]');
    const tile = await A().waitFor(() => (both() ? 'both' : toPackTile()), 25000);   // a window just opened has not drawn the page yet (HP, 10 Dec 11:45)
    if (tile === 'both') return true;
    if (!tile) return false;
    await A().humanClick(tile, { native: true });
    return !!(await A().waitFor(() => chip('Pending Label') && chip('Pending RTD'), 20000));
  }
  // The To Pack tile reads '<count> To Pack'. At 0 the page has no sub-tabs to open (HP, 10 Dec 11:45 and 12:50, no orders): there is nothing to print.
  const tileCount = () => { const t = document.querySelector('[data-testid="tile-pending-to-pack"]'), m = t && /(\d+)\s*To Pack/i.exec(A().txt(t)); return m ? Number(m[1]) : null; };
  async function noneToPack() {
    await A().waitFor(() => tileCount() !== null || (chip('Pending Label') && chip('Pending RTD')), 25000);
    if (tileCount() !== 0) return false;
    await A().sleep(6000);   // a count still loading may read 0 for a moment
    return tileCount() === 0;
  }
  async function ready() {
    if (!(await toPackTab())) return false;
    return !!(await A().waitFor(() => pills().length || rowsOf(A().MODES.label).length || rowsOf(A().MODES.pack).length || emptyHere(), 25000));
  }
  // What the page showed when a sub-tab would not open, so the card says why: only counts and yes/no, never any text of the page.
  const seenNow = () => ' [page: ' + (document.visibilityState || '?') + '; chips ' + (chip('Pending Label') ? 'L' : '-') + (chip('Pending RTD') ? 'R' : '-') +
    '; tile ' + (tileCount() === null ? '-' : tileCount()) + '; Mark RTD rows ' + rowsOf(A().MODES.pack).length + '; Print Labels rows ' + rowsOf(A().MODES.label).length + '; dialog ' + (document.querySelector('[role="dialog"], [class*="modal" i]') ? 'yes' : 'no') +
    '; empty words label ' + (emptyOf('label') ? 'yes' : 'no') + ', rtd ' + (emptyOf('rtd') ? 'yes' : 'no') + ']';
  // Flipkart lists 20 rows a page; his own walk sets 100 first (FACTS, 18 Nov). Flipkart keeps the choice, so this presses only when the box does not already say 100.
  async function pageSize100() {
    const trig = [...document.querySelectorAll('[data-testid="trigger-single-select"]')].find(b => /^Items\s*\/\s*page/i.test(A().txt(b)));   // several dropdowns share this id (the shop selector too)
    if (!trig || /100\s*$/.test(A().txt(trig))) return;
    await A().humanClick(trig, { native: true });
    const opt = await A().waitFor(() => document.querySelector('label[for="checkMarkOption_page-selector_100"]'), 5000);
    if (!opt) return;
    await A().humanClick(opt, { native: true });
    await A().sleep(1500);
    await A().waitFor(() => /100\s*$/.test(A().txt(trig)) && (rowsOf(A().MODES.label).length || rowsOf(A().MODES.pack).length), 10000);
  }
  // Every row of every page (more than 100 orders is more than one page), then back to page 1.
  async function rowsAllPages(mode) {
    const n = A().pageButtons().length;
    if (n <= 1) return rowsOf(mode);
    let all = [];
    for (let i = 0; i < n; i++) { if (!(await A().gotoPage(mode, i))) break; all = all.concat(rowsOf(mode)); }
    await A().gotoPage(mode, 0);
    return all;
  }
  async function toSub(sub) {   // 'label' | 'rtd'
    const mode = sub === 'label' ? A().MODES.label : A().MODES.pack;
    if (!(await toPackTab())) return false;
    if (rowsOf(mode).length) { await pageSize100(); return true; }
    const c = chip(sub === 'label' ? 'Pending Label' : 'Pending RTD');
    if (!c) return false;
    await A().humanClick(c, { native: true });   // Flipkart marks the chosen sub-tab only by colour, so the page is judged by what it then shows
    await A().sleep(1500);
    const shown = !!(await A().waitFor(() => rowsOf(mode).length || emptyOf(sub), 15000));
    if (shown && rowsOf(mode).length) await pageSize100();
    return shown;
  }

  // Page-world catch, token and page-to-page messages (see fk-label-walk.js, fkCatchMain). One label, one token, used once.
  let token = null;
  window.addEventListener('message', e => {
    const d = e.data;
    if (e.source !== window || !d || !token || d.kcFkCatch !== token || typeof d.b64 !== 'string' || !/^JVBER/.test(d.b64)) return;
    token = null;
    chrome.runtime.sendMessage({ type: 'KC_FK_BYTES', size: d.size, base64: d.b64 });
  });

  // A blob: address made by this page, only; the bytes go back to Dispatch, nowhere else. At most 25 MB.
  async function readBlob(url) {
    if (typeof url !== 'string' || !url.startsWith('blob:' + location.origin + '/')) return { ok: false, reason: 'not a blob address of this page' };
    // NET-OK: nowhere. `url` is a blob: address of a file this page itself made, checked above; the read stays in the browser.
    const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
    if (buf.length > 25 * 1024 * 1024) return { ok: false, reason: 'the file is too big' };
    let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
    return { ok: true, base64: btoa(s) };
  }

  const stat = rows => rows.map(r => ({ sku: r.sku, count: r.count }));

  // His own way (D1743): tick the box over the table, then the one Print Labels button above it (greyed out until something is ticked).
  async function pressAll(rows) {
    const box = document.querySelector('[data-testid="grid-component-header-selection"] input[type="checkbox"]');
    if (!box) return { ok: false, reason: 'the box that ticks all orders is not on the page, so nothing was pressed' };
    if (!box.checked) await A().humanClick(box, { native: true });
    // Live, 11 Dec: the button carries a count ("Print 1 Labels"). A count that is not all the orders is not pressed.
    const total = rows.reduce((n, r) => n + (r.count || 1), 0), all = b => { const m = A().txt(b).match(/^print (?:(\d+) )?labels?\b/i); return !!m && (!m[1] || Number(m[1]) === total); };
    const bulk = await A().waitFor(() => [...document.querySelectorAll('button')].find(b => all(b) && !b.closest('table') && !b.disabled), 8000);
    if (!bulk) return { ok: false, reason: 'ticking all orders did not switch on the Print Labels button above the list; page: box ' + (box.checked ? 'ticked' : 'not ticked') + ', buttons ' + JSON.stringify([...document.querySelectorAll('button')].filter(b => /print/i.test(A().txt(b))).slice(0, 5).map(b => A().txt(b).slice(0, 30) + (b.disabled ? ' off' : ' on') + (b.closest('table') ? ' row' : ''))) };
    await A().humanClick(bulk, { native: true });   // one click event only: a second press could make the labels twice
    return { ok: true, count: total };
  }

  async function handle(msg) {
    if (!A()) return { ok: false, reason: 'the Flipkart page script is not loaded: reload the Flipkart tab' };
    if (msg.type === 'KC_FK_STATE') {
      if (!(await ready())) return { ok: false, reason: 'the To Pack page did not show its orders in time' };
      return { ok: true, groups: groupsOf(), labelRows: rowsOf(A().MODES.label).length };
    }
    if (msg.type === 'KC_FK_SUB' && await noneToPack()) return { ok: true, none: true };
    if (msg.type === 'KC_FK_SUB') return (await toSub(msg.sub)) ? { ok: true } : { ok: false, reason: 'could not open the ' + (msg.sub === 'label' ? 'Pending Label' : 'Pending RTD') + ' sub-tab' + seenNow() };
    if (msg.type === 'KC_FK_ROWS') return { ok: true, rows: stat(await rowsAllPages(A().MODES.pack)) };
    if (msg.type === 'KC_FK_ARM') { token = typeof msg.token === 'string' ? msg.token : null; return { ok: true }; }
    if (msg.type === 'KC_LABEL_BLOB') return readBlob(msg.url);
    if (msg.type === 'KC_FK_PRESS') {   // all labels of the group named (or of the only group on screen) in one go (D1743); `single` (the test print): its first row only
      const all = pills();
      if (msg.pill && all.length > 1) {
        const p = all.find(x => A().pillLabel(x.text) === msg.pill);
        if (!p) return { ok: false, reason: 'the group "' + msg.pill + '" is not on the page' };
        await A().humanClick(p.el, { native: true });
        await A().sleep(1800);
        await A().waitFor(() => rowsOf(A().MODES.label).length, 15000);
      }
      const rows = rowsOf(A().MODES.label), row = rows[0];
      if (!row) return { ok: true, none: true };
      if (!msg.single && !msg.oneRow) return pressAll(rows);
      if (msg.single && row.count !== 1) return { ok: false, reason: 'the first row is a group of ' + row.count + ' orders, not one, so nothing was pressed' };
      const out = { ok: true, sku: row.sku, count: row.count };
      await A().humanClick(row.el, { native: true });   // one click event only: a second press could make a second label
      return out;
    }
    if (msg.type === 'KC_FK_MARK') {   // Mark RTD on rows of this SKU until `n` orders are marked; each row's own count is checked first
      let left = Number(msg.n) || 0, marked = 0;
      for (let guard = 0; guard < 60 && left > 0; guard++) {
        const pick = () => rowsOf(A().MODES.pack).find(r => r.sku === msg.sku && r.count !== null && r.count <= left);
        let row = pick();
        for (let i = 0, n = row ? 0 : A().pageButtons().length; i < n && !row; i++) if (await A().gotoPage(A().MODES.pack, i)) row = pick();   // not on this page: the other pages
        if (!row) break;
        const before = rowsOf(A().MODES.pack).length;
        await A().humanClick(row.el, { native: true });
        await A().confirmModalIfAny();
        if (!(await A().waitFor(() => rowsOf(A().MODES.pack).length < before || emptyOf('rtd'), 20000))) return { ok: false, reason: 'Mark RTD did not take effect on the page', marked };
        marked += row.count; left -= row.count;
        await A().sleep(800);
      }
      return { ok: true, marked };
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (!msg || sender.id !== chrome.runtime.id || typeof msg.type !== 'string' || !/^KC_(FK_|LABEL_BLOB)/.test(msg.type)) return;
    handle(msg).then(respond, e => respond({ ok: false, reason: String(e && e.message || e) }));
    return true;
  });
})();
