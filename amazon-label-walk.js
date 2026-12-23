// ─── Kartaan Dispatch — the Amazon label walk (R943 D15, his recording of 10 Dec, D674, D677, D1827) ───
//
// The source behind printSources.amazon: books the Amazon Easy Ship pickup of every order due by the cutoff, then fetches this run's labels.
// Amazon has no accept step: booking is it, always done (D1827, no switch). The steps are numbered as in his recording:
//   1 Manage Orders > Easy Ship > Unshipped, every page: the orders with "Ship by date" on or before the cutoff's day (late ones first)
//   2-5 Schedule Orders in Bulk, opened for exactly those orders (never "select all"): his lowest weight and saved package per order (empty =
//     Amazon's own values), "Get handover slots", the earliest slot (none, or after the ship-by date = not booked), "Schedule orders"
//   6-7 Upload Order-Related Files > Schedule Pickup: this run's batch (time and count), refreshed up to 5 minutes, its labels downloaded
// An order Dispatch booked is written down BEFORE "Schedule orders" is pressed and is never booked again; its labels are fetched at every print
// until he says they printed (a failed print fetches them again). Kept: order id, ship-by, booking time. No buyer name or address is kept or logged.
'use strict';

const AMZ_SITE = 'https://sellercentral.amazon.in';
const AMZ_LIST = AMZ_SITE + '/orders-v3/mfn/unshipped/easyship?page=';
const AMZ_FEEDS = AMZ_SITE + '/order-reports-and-feeds/feeds/schedulePickup';
const AMZ_BOOKED = 'kcAmzBooked';          // { orderId: { at: when Dispatch pressed Schedule orders, shipBy } }
const AMZ_WAIT_MS = 5 * 60 * 1000, AMZ_KEEP_MS = 3 * 86400000;
const AMZ_PAGES = ['', 'Unshipped', 'Schedule Orders in Bulk', 'Schedule Orders in Bulk', 'Schedule Orders in Bulk', 'Schedule Orders in Bulk', 'Upload Order-Related Files', 'Upload Order-Related Files'];

// "Fri, 11 Dec, 2026 IST" -> that day's start (ms); "23/12/26, 6:02:10 pm India Standard Time" -> that moment. null when unreadable.
function amzDay(text) {
  const m = /(\d{1,2}) ([A-Z][a-z]{2}),? (\d{4})/.exec(text || ''), d = m && new Date(m[1] + ' ' + m[2] + ' ' + m[3]);
  return d && !isNaN(d) ? d.getTime() : null;
}
function amzWhen(text) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2}):?(\d{2})? ?([ap]m)/i.exec(text || '');
  return m ? new Date(Number(m[3]) % 100 + 2000, m[2] - 1, m[1], Number(m[4]) % 12 + (/p/i.test(m[7]) ? 12 : 0), m[5], m[6] || 0).getTime() : null;
}
const amzPage = n => Object.assign(new Error('Amazon page changed at step ' + n + ' (' + AMZ_PAGES[n] + ' page): nothing was pressed. Nothing was printed.'), { say: true });

// ── run inside the Amazon page (chrome.scripting): each holds everything it uses, reads only ids, dates, counts and Amazon's own words ──
function amzInPage(job, a) {
  const t = s => String(s || '').replace(/\s+/g, ' ').trim(), q = s => document.querySelector(s), all = (s, r) => [...(r || document).querySelectorAll(s)];
  const press = re => { const b = all('button, input[type=submit], kat-button, a').find(x => re.test(t(x.value || x.textContent || x.getAttribute('label')))); if (b && !b.disabled) { b.click(); return true; } return false; };
  const put = (box, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, String(v)); box.dispatchEvent(new Event('input', { bubbles: true })); box.dispatchEvent(new Event('change', { bubbles: true })); };
  if (/\/ap\/(signin|mfa|cvf)/.test(location.pathname) || q('#ap_password, #signInSubmit, #auth-mfa-otpcode, input[name=otpCode], input[name=cvf_captcha_input]')) {
    if (q('#auth-mfa-otpcode, input[name=otpCode], input[name=code], input[name=cvf_captcha_input], img[src*=captcha]')) return { code: true };
    if (job !== 'signin') return { signin: true };
    const box = q('#ap_password') || q('#ap_email'); if (!box) return { code: true };
    box.focus(); box.click();   // Chrome fills what it has saved; Dispatch never types or reads it
    return new Promise(r => setTimeout(() => r({ pressed: press(/^(sign in|continue|login)$/i) }), 1500));
  }
  if (job === 'list') {
    const table = q('#orders-table'), none = /^0 orders/.test(t((q('.total-orders-heading') || {}).textContent));
    if (!table) return none ? { ok: true, rows: [], next: false, total: 0 } : { ok: false };
    const rows = all('tbody tr', table).map(tr => { const s = t(tr.textContent), id = (s.match(/(?<!\d)\d{3}-\d{7}-\d{7}(?!\d)/) || [])[0];   // no \b: the next cell's words follow with no space
      return id && { id, ship: (/Ship by date\s*:\s*([^:]*?\d{4})/.exec(s) || [])[1] || '', cancel: /(buyer|customer) (has )?requested (a )?cancel|cancellation requested/i.test(s) }; }).filter(Boolean);
    const last = q('.a-pagination li.a-last');
    return { ok: true, rows, next: !!last && !last.classList.contains('a-disabled'), total: Number((/^(\d+) orders?/.exec(t((q('.total-orders-heading') || {}).textContent)) || [])[1]) || 0 };
  }
  if (job === 'fill') {   // a = { ids, grams, pack }: per order weight and size; -> { ok, bad: [{ id, why }] }
    const bad = [], add = (id, why) => bad.push({ id, why });
    for (const id of a.ids) {
      const row = all('tr, [class*=row]').reverse().find(r => r.textContent.includes(id) && r.querySelector('input'));
      if (!row) return { ok: false };
      const boxes = all('input[type=text], input[type=number], input:not([type])', row), pick = row.querySelector('select');
      if (boxes.length !== 4 || !pick) return { ok: false };
      const [w, ...size] = boxes, g = Number(w.value);
      if (a.grams && w.value !== '' && g < a.grams) put(w, a.grams);
      if (a.pack) { const o = [...pick.options].find(x => t(x.textContent).startsWith(a.pack)); if (!o) { add(id, 'your saved package "' + a.pack + '" is not in Amazon\'s list'); continue; } pick.value = o.value; pick.dispatchEvent(new Event('change', { bubbles: true })); }
      if (w.value === '' && a.grams) put(w, a.grams);
      if ([w, ...size].some(b => b.value === '')) add(id, 'no weight or size on Amazon\'s page, and none in your Amazon settings');
      else { const warn = all('.a-alert-error, .a-alert-warning, [class*=error], [class*=warning]', row).map(x => t(x.textContent)).find(Boolean); if (warn) add(id, 'Amazon refused the values: "' + warn.slice(0, 160) + '"'); }
    }
    return { ok: true, bad };
  }
  if (job === 'slots') return { ok: press(/^get handover slots$/i) };
  if (job === 'slot') {   // the earliest offered slot: the first option of the slot list
    const pick = all('select').find(s => [...s.options].some(o => /\d{1,2} [A-Z][a-z]{2}/.test(o.textContent)));
    const o = pick && [...pick.options].find(x => /\d{1,2} [A-Z][a-z]{2}/.test(x.textContent));
    if (!o) return { ok: true, none: true };
    pick.value = o.value; pick.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, slot: t(o.textContent) };
  }
  if (job === 'book') return { ok: true, pressed: press(/^schedule orders?$/i) };
  if (job === 'feeds') {
    const table = all('table').find(x => /Batch ID/i.test(x.textContent)); if (!table) return { ok: false };
    return { ok: true, rows: all('tr', table).slice(1).map(tr => { const s = t(tr.textContent), link = re => (all('a', tr).find(x => re.test(t(x.textContent))) || {}).href || '';
      return { when: (/^(\S+, \S+ [ap]m)/i.exec(s) || [])[1] || '', n: Number((/records processed from this upload:\s*(\d+)/i.exec(s) || [])[1]) || 0, done: /Status:\s*Done/i.test(s), labels: link(/download shipping labels/i), report: link(/view processing report/i) }; }) };
  }
  if (job === 'get') {   // a = { href, ids }: the labels as base64, or the report's lines for these orders only
    const u = new URL(a.href, location.href); if (u.origin !== location.origin) return { host: u.host };
    // NET-OK: sellercentral.amazon.in only (same site, checked just above), with his own Amazon sign-in: the labels and report of his own booking.
    return fetch(u, { credentials: 'include' }).then(r => r.arrayBuffer()).then(b => {
      if (!a.ids) { const u8 = new Uint8Array(b); let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return { base64: btoa(s) }; }
      const lines = new TextDecoder().decode(b).split(/\r?\n/); return { why: Object.fromEntries(a.ids.map(id => [id, t(((lines.find(l => l.includes(id)) || '').split('\t').pop()) || '').slice(0, 160)])) };
    });
  }
  return { ok: false };
}

// One Amazon print: { files, orderIds, note } for print-flow.js, or a thrown error whose words (say) are the whole run-log line.
async function amazonWalk(shipBy, io, opts = {}) {
  const step = opts.step || (() => {}), note = [], last = new Date(shipBy).setHours(23, 59, 59, 999);
  let tab = opts.tab || await io.tab(), tried = false;
  const run = async (n, words, url, job, a) => {
    step('step ' + n + ', ' + words);
    if (!opts.byHand && !(await io.idle())) throw Object.assign(new Error('you came back to the computer, so Dispatch stopped.'), { used: true });
    if (url) tab = await io.open(tab, url);
    for (;;) {
      const r = await io.inPage(tab, job, a) || {};
      if (r.code) throw Object.assign(new Error('Amazon asked for a code (Amazon sign-in page). Dispatch does not type codes, so it stopped there. Nothing was booked or printed. Sign in to Amazon Seller Central, then press Print now.'), { say: true });
      if (!r.signin) { if (r.ok === false) throw amzPage(n); return r; }
      if (tried) throw Object.assign(new Error('Signed out of Amazon. Dispatch tried once to sign in with what Chrome has saved, and it did not work (Amazon sign-in page). Nothing was booked or printed. Sign in to Amazon Seller Central, then press Print now.'), { say: true });
      tried = true; await io.inPage(tab, 'signin'); await io.wait(5000); tab = await io.open(tab, url || AMZ_LIST + 1);
    }
  };
  // What Dispatch booked and he has not said printed: its labels are fetched again, it is never booked again.
  const printed = (await io.get('kcPrinted')).amazon || {}, skip = new Set(opts.skip || []);
  const booked = Object.fromEntries(Object.entries(await io.get(AMZ_BOOKED)).filter(([id, b]) => !printed[id] && Date.now() - b.at < AMZ_KEEP_MS));
  await io.set(AMZ_BOOKED, booked);
  // 1 every page of Unshipped
  let rows = [], total = 0;
  for (let n = 1, more = true; more && n <= 50; n++) { const r = await run(1, 'reading Amazon\'s Unshipped list', AMZ_LIST + n, 'list'); rows = rows.concat(r.rows); total = total || r.total; more = r.next; }
  const seen = new Map(rows.map(r => [r.id, r]));
  for (const id of Object.keys(booked)) if (seen.has(id) && seen.get(id).cancel) { note.push('Cancelled, do not pack: ' + id + ' (the buyer cancelled after the pickup was booked).'); delete booked[id]; await io.set(AMZ_BOOKED, booked); }
  const due = [...seen.values()].filter(r => !booked[r.id] && !printed[r.id] && !skip.has(r.id) && !r.cancel && amzDay(r.ship) !== null && amzDay(r.ship) <= last).sort((a, b) => amzDay(a.ship) - amzDay(b.ship));
  const late = due.filter(r => amzDay(r.ship) < new Date().setHours(0, 0, 0, 0)).map(r => r.id);
  const self = (await run(1, 'reading Amazon\'s Self Ship list', AMZ_SITE + '/orders-v3/mfn/unshipped/selfship?page=1', 'list')).total;
  if (opts.only) due.splice(1);
  // 2-5 book them: an order Amazon refuses, or whose ship-by day comes before the earliest slot, is named and the page opened again without it
  let ids = due.map(r => r.id), slot = '';
  const s = (await io.get('kcAmazon')) || {}, url = AMZ_SITE + '/easyship/bulkscheduling?orderIds=', dd = ms => new Date(ms).getDate() + ' ' + new Date(ms).toLocaleString('en', { month: 'short' });
  for (let k = 0; ids.length && !slot; k++) {
    if (k > 2) throw amzPage(3);
    const f = await run(3, 'filling weight and size on Schedule Orders in Bulk', url + ids.join(';') + ';', 'fill', { ids, grams: Number(s.grams) || 0, pack: String(s.pack || '').trim() });
    for (const b of f.bad) note.push('Not booked: ' + b.id + ' (' + b.why + ').');
    if (f.bad.length) { ids = ids.filter(id => !f.bad.some(b => b.id === id)); continue; }
    if (!(await run(4, 'asking Amazon for handover slots', '', 'slots')).ok) throw amzPage(4);
    await io.wait(4000);
    const sl = await run(4, 'picking the earliest handover slot', '', 'slot');
    const dm = !sl.none && (/\d{1,2} [A-Z][a-z]{2}/.exec(sl.slot) || [])[0], y = new Date().getFullYear(), sd = dm && (amzDay(dm + ' ' + y) < Date.now() - 60 * 86400000 ? amzDay(dm + ' ' + (y + 1)) : amzDay(dm + ' ' + y));   // "2 Jan" seen in December is next year
    if (!sl.none && !sd) throw amzPage(4);
    const after = ids.filter(id => sl.none || (!late.includes(id) && sd > amzDay(seen.get(id).ship) + 86399999));   // already late: booked at the earliest slot whatever it is
    for (const id of after) note.push('Not booked: ' + id + (sl.none ? ' (no pickup slot).' : ' (the only pickup slots are after its ship-by date, ' + dd(amzDay(seen.get(id).ship)) + '): book it yourself today.'));
    if (after.length) { ids = ids.filter(id => !after.includes(id)); continue; }
    slot = sl.slot; const at = Date.now();
    await io.set(AMZ_BOOKED, Object.assign(booked, Object.fromEntries(ids.map(id => [id, { at, shipBy: seen.get(id).ship }]))));   // before the press: never booked twice
    if (!(await run(5, 'pressing Schedule orders', '', 'book')).pressed) { for (const id of ids) delete booked[id]; await io.set(AMZ_BOOKED, booked); throw amzPage(5); }
    note.unshift('Booked ' + ids.length + ' for Amazon pickup, earliest slot: ' + slot + '.' + (late.some(id => ids.includes(id)) ? ' Already late, booked first: ' + late.filter(id => ids.includes(id)).join(', ') + '.' : ''));
  }
  if (self) note.push(self + ' Self Ship orders not handled: Dispatch books only Easy Ship.');
  const want = Object.keys(booked).filter(id => !skip.has(id));
  if (!want.length) return { files: [], orderIds: [], note: [!due.length ? 'No Amazon orders are due: Easy Ship Unshipped shows ' + total + ' orders, none to ship by ' + dd(last) + '.' : '', ...note].filter(Boolean).join(' ') };
  // 6-7 each booking's batch: matched by time and count, refreshed until Amazon has made its labels
  const groups = {}; for (const id of want) (groups[booked[id].at] = groups[booked[id].at] || []).push(id);
  const files = [], got = [];
  for (const t0 = Date.now(); Object.keys(groups).length && Date.now() - t0 < AMZ_WAIT_MS; await io.wait(15000)) {
    const fr = await run(6, 'waiting for Amazon to make the labels on the Upload Order-Related Files page', AMZ_FEEDS, 'feeds');
    for (const at of Object.keys(groups)) {
      const b = fr.rows.find(r => r.done && r.labels && Math.abs(amzWhen(r.when) - Number(at)) < 10 * 60000 && r.n <= groups[at].length && r.n > 0);
      if (!b) continue;
      const lab = await run(7, 'downloading the shipping labels', '', 'get', { href: b.labels });
      if (lab.host) throw Object.assign(new Error('The Amazon labels come from ' + lab.host + ', which Dispatch may not open. Nothing was printed.'), { say: true });
      files.push({ name: 'Amazon_' + (files.length + 1) + '.pdf', base64: lab.base64 });
      if (b.n < groups[at].length) {
        const why = b.report ? (await run(7, 'reading the processing report', '', 'get', { href: b.report, ids: groups[at] })).why || {} : {};
        note.push('Records processed ' + b.n + ' of ' + groups[at].length + ': not printed ' + groups[at].filter(id => why[id]).map(id => id + ' (Amazon\'s report says: "' + why[id] + '")').join(', ') + '.');
        got.push(...groups[at].filter(id => !why[id]));
      } else got.push(...groups[at]);
      delete groups[at];
    }
    if (!Object.keys(groups).length) break;
  }
  const waiting = Object.values(groups).flat();
  if (waiting.length && !files.length) throw Object.assign(new Error('Amazon has not made the labels yet for the ' + waiting.length + ' orders booked at ' + new Date(Number(Object.keys(groups)[0])).toTimeString().slice(0, 5) + '. Dispatch looks again at the next print time and does not book them again. Nothing was printed.'), { say: true });
  if (waiting.length) note.push('Amazon has not made the labels yet for ' + waiting.join(', ') + ': Dispatch looks again at the next print time and does not book them again.');
  return { files, orderIds: got, booked: true, note: note.join(' ') };
}

// The real Chrome behind `io`.
const amzIo = {
  tab: () => chrome.tabs.create({ url: AMZ_LIST + 1, active: false }),
  open: async (tab, url) => {
    await chrome.tabs.update(tab.id, { url });
    for (const t0 = Date.now(); Date.now() - t0 < 40000;) { await new Promise(r => setTimeout(r, 700)); const now = await chrome.tabs.get(tab.id); if (now.status === 'complete') { await new Promise(r => setTimeout(r, 2500)); return now; } }
    throw new Error('the Amazon page did not open in time.');
  },
  inPage: async (tab, job, a) => ((await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: amzInPage, args: [job, a || null] }))[0] || {}).result,
  idle: async () => !(await computerInUse()),
  wait: ms => new Promise(r => setTimeout(r, ms)),
  get: async k => (await chrome.storage.local.get(k))[k] || {},
  set: (k, v) => chrome.storage.local.set({ [k]: v }),
};
if (typeof printSources !== 'undefined') printSources.amazon = (shipBy, opts) => amazonWalk(shipBy, amzIo, opts || {});

if (typeof module !== 'undefined') module.exports = { amzDay, amzWhen, amzInPage, amazonWalk };
