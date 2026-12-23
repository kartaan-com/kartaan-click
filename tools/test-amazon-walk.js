// Checks for the Amazon label walk (R943 D15): amazon-label-walk.js with a stand-in Amazon (every order, name and number made up), and its
// in-page reader on stand-in pages shaped like the saved Unshipped page of 10 Dec (jsdom: set KC_JSDOM to a folder holding node_modules/jsdom).
// Run: node tools/test-amazon-walk.js
'use strict';
const assert = require('assert');
const path = require('path');
const W = require('../amazon-label-walk.js');

const day = s => new Date(s).getTime();
const NOW = Date.now(), TODAY = new Date(NOW).setHours(0, 0, 0, 0), D = n => new Date(TODAY + n * 86400000);
const shipText = n => { const d = D(n); return d.toLocaleDateString('en-GB', { weekday: 'short' }) + ', ' + d.getDate() + ' ' + d.toLocaleString('en', { month: 'short' }) + ', ' + d.getFullYear() + ' IST'; };
const feedTime = ms => { const d = new Date(ms), h = d.getHours(); return d.getDate() + '/' + (d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(2) + ', ' + ((h % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0') + ' ' + (h < 12 ? 'am' : 'pm') + ' India Standard Time'; };

// A stand-in Amazon: pages of Unshipped rows, what the bulk page answers, the batches the feeds page shows.
function site(o) {
  const s = { pages: o.pages, self: o.self || 0, bad: o.bad || [], slot: o.slot === undefined ? 'Thu, ' + D(1).getDate() + ' ' + D(1).toLocaleString('en', { month: 'short' }) + ', 11:00 AM - 2:15 PM' : o.slot,
    signin: o.signin || 0, code: !!o.code, changed: o.changed || 0, feeds: o.feeds || null, store: { kcPrinted: o.printed || {}, kcAmazon: o.settings || {}, kcAmzBooked: o.booked || {} },
    jobs: [], urls: [], fills: [], waits: 0, booking: null, storeAtPress: null };
  let url = '';
  const io = {
    tab: async () => ({ id: 1 }),
    open: async (tab, u) => { url = u; s.urls.push(u); return tab; },
    idle: async () => !o.used,
    wait: async () => { s.waits++; },
    get: async k => JSON.parse(JSON.stringify(s.store[k] || {})),
    set: async (k, v) => { s.store[k] = JSON.parse(JSON.stringify(v)); },
    inPage: async (tab, job, a) => {
      s.jobs.push(job);
      if (s.code) return { code: true };
      if (s.signin && job !== 'signin') { return { signin: true }; }
      if (job === 'signin') { s.signin--; return { pressed: true }; }
      const step = { list: 1, fill: 3, slots: 4, slot: 4, book: 5, feeds: 6, get: 7 }[job];
      if (s.changed === step) return job === 'book' ? { ok: true, pressed: false } : { ok: false };
      if (job === 'list') {
        if (/selfship/.test(url)) return { ok: true, rows: [], next: false, total: s.self };
        const n = Number(/page=(\d+)/.exec(url)[1]), rows = s.pages[n - 1] || [];
        return { ok: true, rows, next: n < s.pages.length, total: s.pages.flat().length };
      }
      if (job === 'fill') { s.fills.push({ url, ...a }); return { ok: true, bad: s.bad.filter(b => a.ids.includes(b.id)) }; }
      if (job === 'slots') return { ok: true };
      if (job === 'slot') return s.slot ? { ok: true, slot: s.slot } : { ok: true, none: true };
      if (job === 'book') { s.storeAtPress = JSON.parse(JSON.stringify(s.store.kcAmzBooked)); s.booking = Date.now(); return { ok: true, pressed: true }; }
      if (job === 'feeds') return { ok: true, rows: (s.feeds || (() => []))(s) };
      if (job === 'get') return a.ids ? { why: Object.fromEntries(a.ids.map(id => [id, o.report && o.report[id] || ''])) } : o.host ? { host: o.host } : { base64: 'JVBERi0' + a.href };
    },
  };
  return { s, io };
}
const row = (id, n, extra) => ({ id, ship: shipText(n), cancel: false, ...extra });
const ready = (n, extra) => s => s.booking ? [{ when: feedTime(s.booking), n, done: true, labels: '/labels/1', report: '/report/1', ...extra }] : [];
const walk = (st, opts = {}) => W.amazonWalk(day(D(1)), st.io, opts);

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check('reads every page, books only the orders due, late ones first, never select-all', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 3), row('402-0000000-0000002', 1)], [row('402-0000000-0000003', -1), row('402-0000000-0000004', 5)]], feeds: ready(2) });
  const r = await walk(st);
  assert.deepStrictEqual(st.s.urls.filter(u => /easyship\?page=/.test(u)).map(u => u.slice(-1)), ['1', '2']);
  assert.strictEqual(st.s.fills.length, 1);
  assert.ok(st.s.fills[0].url.endsWith('orderIds=402-0000000-0000003;402-0000000-0000002;'), st.s.fills[0].url);
  assert.deepStrictEqual(r.orderIds.sort(), ['402-0000000-0000002', '402-0000000-0000003']);
  assert.ok(/^Booked 2 for Amazon pickup, earliest slot: Thu, \d+ \w+, 11:00 AM - 2:15 PM\. Already late, booked first: 402-0000000-0000003\./.test(r.note), r.note);
  assert.strictEqual(r.files.length, 1); assert.ok(r.booked);
});

check('nothing due: the one line, nothing pressed', async () => {
  const st = site({ pages: [[row('402-0000000-0000004', 5)]] });
  const r = await walk(st);
  assert.deepStrictEqual(r.files, []);
  assert.ok(/^No Amazon orders are due: Easy Ship Unshipped shows 1 orders, none to ship by \d+ \w+\.$/.test(r.note), r.note);
  assert.ok(!st.s.jobs.includes('fill') && !st.s.jobs.includes('book') && !st.s.jobs.includes('feeds'));
});

check('Self Ship orders are said once, never handled', async () => {
  const st = site({ pages: [[]], self: 2 });
  const r = await walk(st);
  assert.strictEqual(r.note.split('Self Ship').length - 1, 1);
  assert.ok(/2 Self Ship orders not handled: Dispatch books only Easy Ship\./.test(r.note));
});

check('settings go to the bulk page; a left-out order is named and the page is opened again without it', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 1), row('402-0000000-0000002', 1)]], settings: { grams: 65, pack: 'Box A' }, bad: [{ id: '402-0000000-0000002', why: 'your saved package "Box A" is not in Amazon\'s list' }], feeds: ready(1) });
  const r = await walk(st);
  assert.strictEqual(st.s.fills[0].grams, 65); assert.strictEqual(st.s.fills[0].pack, 'Box A');
  assert.ok(st.s.fills[1].url.endsWith('orderIds=402-0000000-0000001;'));
  assert.ok(r.note.includes('Not booked: 402-0000000-0000002 (your saved package "Box A" is not in Amazon\'s list).'));
  assert.deepStrictEqual(r.orderIds, ['402-0000000-0000001']);
});

check('empty settings: Amazon\'s own values kept (nothing sent to change them)', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 1)]], feeds: ready(1) });
  await walk(st);
  assert.strictEqual(st.s.fills[0].grams, 0); assert.strictEqual(st.s.fills[0].pack, '');
});

check('no slot, or only after the ship-by date: not booked, named, nothing pressed', async () => {
  for (const [slot, words] of [[null, '(no pickup slot).'], ['Mon, ' + D(4).getDate() + ' ' + D(4).toLocaleString('en', { month: 'short' }) + ', 11:00 AM - 2:15 PM', 'the only pickup slots are after its ship-by date']]) {
    const st = site({ pages: [[row('402-0000000-0000001', 1)]], slot });
    const r = await walk(st);
    assert.ok(r.note.includes('Not booked: 402-0000000-0000001') && r.note.includes(words), r.note);
    assert.ok(!st.s.jobs.includes('book') && !Object.keys(st.s.store.kcAmzBooked).length);
  }
});

check('the booking is written down before Schedule orders is pressed, and never booked twice', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 1)]], feeds: ready(1) });
  await walk(st);
  assert.ok(st.s.storeAtPress['402-0000000-0000001'], 'written before the press');
  const again = site({ pages: [[row('402-0000000-0000001', 1)]], booked: st.s.store.kcAmzBooked, feeds: s2 => [{ when: feedTime(st.s.booking), n: 1, done: true, labels: '/labels/1', report: '' }] });
  const r = await walk(again);
  assert.ok(!again.s.jobs.includes('fill') && !again.s.jobs.includes('book'), 'not booked again');
  assert.deepStrictEqual(r.orderIds, ['402-0000000-0000001'], 'its label fetched again (a print that failed)');
});

check('printed (his Yes) = dropped from the bookings; an open question is not fetched', async () => {
  const booked = { '402-0000000-0000001': { at: NOW - 60000 }, '402-0000000-0000002': { at: NOW - 60000 } };
  const st = site({ pages: [[]], booked, printed: { amazon: { '402-0000000-0000001': NOW } }, feeds: () => [{ when: feedTime(NOW - 60000), n: 2, done: true, labels: '/l', report: '' }] });
  const r = await walk(st, { skip: ['402-0000000-0000002'] });
  assert.deepStrictEqual(Object.keys(st.s.store.kcAmzBooked), ['402-0000000-0000002']);
  assert.deepStrictEqual(r.files, []);
});

check('only this run\'s batch is taken among several', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 1)]], feeds: s => [{ when: feedTime(NOW - 86400000), n: 1, done: true, labels: '/old', report: '' }, { when: feedTime(s.booking || NOW), n: 1, done: true, labels: '/new', report: '' }] });
  const r = await walk(st);
  assert.strictEqual(r.files[0].base64, 'JVBERi0/new');
});

check('fewer processed than booked: the rest named with Amazon\'s report words, only the processed marked', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 1), row('402-0000000-0000002', 1)]], feeds: ready(1), report: { '402-0000000-0000002': 'Order is cancelled' } });
  const r = await walk(st);
  assert.ok(r.note.includes('Records processed 1 of 2: not printed 402-0000000-0000002 (Amazon\'s report says: "Order is cancelled").'), r.note);
  assert.deepStrictEqual(r.orderIds, ['402-0000000-0000001']);
});

check('labels not made in 5 minutes: the one line, and the next print fetches them without booking again', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 1)]], feeds: () => [] });
  const real = Date.now; let t = real(); Date.now = () => (t += 20000);
  try { await assert.rejects(walk(st), e => e.say && /^Amazon has not made the labels yet for the 1 orders booked at \d\d:\d\d\. Dispatch looks again at the next print time and does not book them again\. Nothing was printed\.$/.test(e.message)); }
  finally { Date.now = real; }
  const next = site({ pages: [[row('402-0000000-0000001', 1)]], booked: st.s.store.kcAmzBooked, feeds: () => [{ when: feedTime(st.s.store.kcAmzBooked['402-0000000-0000001'].at), n: 1, done: true, labels: '/l', report: '' }] });
  const r = await walk(next);
  assert.ok(!next.s.jobs.includes('book')); assert.strictEqual(r.files.length, 1);
});

check('buyer cancelled after the booking: "Cancelled, do not pack"', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 1, { cancel: true })]], booked: { '402-0000000-0000001': { at: NOW - 60000 } } });
  const r = await walk(st);
  assert.ok(r.note.includes('Cancelled, do not pack: 402-0000000-0000001 (the buyer cancelled after the pickup was booked).'));
  assert.ok(!st.s.store.kcAmzBooked['402-0000000-0000001']);
});

check('a page not as recorded: "Amazon page changed at step N", nothing pressed after it', async () => {
  for (const n of [1, 3, 4, 5, 6]) {
    const st = site({ pages: [[row('402-0000000-0000001', 1)]], changed: n, feeds: ready(1) });
    await assert.rejects(walk(st), e => e.say && e.message.startsWith('Amazon page changed at step ' + n + ' (') && e.message.endsWith('page): nothing was pressed. Nothing was printed.'));
    if (n < 5) assert.ok(!st.s.jobs.includes('book'));
    if (n === 5) assert.deepStrictEqual(st.s.store.kcAmzBooked, {}, 'a press that did not happen is not kept as a booking');
  }
});

check('signed out: one try with what Chrome saved; in = goes on; still out = the line; a code = stops', async () => {
  const ok = site({ pages: [[]], signin: 1 });
  await walk(ok);
  assert.strictEqual(ok.s.jobs.filter(j => j === 'signin').length, 1);
  const out = site({ pages: [[]], signin: 5 });
  await assert.rejects(walk(out), e => e.say && /^Signed out of Amazon\. Dispatch tried once/.test(e.message));
  assert.strictEqual(out.s.jobs.filter(j => j === 'signin').length, 1);
  const code = site({ pages: [[]], code: true });
  await assert.rejects(walk(code), e => e.say && /^Amazon asked for a code \(Amazon sign-in page\)/.test(e.message));
  assert.ok(!code.s.jobs.includes('signin'));
});

check('a label file from another site: stops and names it', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 1)]], feeds: ready(1), host: 'files.example.com' });
  await assert.rejects(walk(st), e => e.say && e.message.includes('files.example.com'));
});

check('he comes back to the computer: stops (a timed print)', async () => {
  const st = site({ pages: [[]] }); st.io.idle = async () => false;
  await assert.rejects(walk(st), e => e.used);
  await walk(st, { byHand: true });
});

check('the step reached is told to the print (for the give-up line)', async () => {
  const st = site({ pages: [[row('402-0000000-0000001', 1)]], feeds: ready(1) }), steps = [];
  await walk(st, { step: s => steps.push(s) });
  assert.ok(steps.includes('step 6, waiting for Amazon to make the labels on the Upload Order-Related Files page'));
});

check('dates as Amazon writes them', () => {
  assert.strictEqual(W.amzDay('Fri, 11 Dec, 2026 IST'), new Date(2026, 11, 11).getTime());
  assert.strictEqual(W.amzDay('soon'), null);
  assert.strictEqual(W.amzWhen('10/12/26, 9:51:30 pm India Standard Time'), new Date(2026, 11, 10, 21, 51, 30).getTime());
  assert.strictEqual(W.amzWhen('1/1/27, 12:05:00 am India Standard Time'), new Date(2027, 0, 1, 0, 5, 0).getTime());
});

// The in-page reader on stand-in pages (made-up orders; the shape of the saved Unshipped page).
async function pagePart() {
  if (!process.env.KC_JSDOM) throw new Error('the page part needs KC_JSDOM; it is not skipped');
  const { JSDOM } = require(path.join(process.env.KC_JSDOM, 'node_modules', 'jsdom'));
  const inPage = (html, job, a, href) => { const dom = new JSDOM(html, { url: href || 'https://sellercentral.amazon.in/orders-v3/mfn/unshipped/easyship?page=1' });
    for (const k of ['document', 'location', 'HTMLInputElement', 'Event']) global[k] = dom.window[k]; return W.amzInPage(job, a); };
  const list = '<div class="total-orders-heading"><span>2 orders</span></div><table id="orders-table"><thead><tr><th data-test-id="oth-cb"><input type="checkbox"></th></tr></thead><tbody>'
    + '<tr><td><input type="checkbox"></td><td><a href="/orders-v3/order/402-0000000-0000001">402-0000000-0000001</a><div><span>Buyer name</span>: <a>Test Buyer</a></div></td><td><div><span>Ship by date</span>: Fri, 11 Dec, 2026 IST</div><div><span>Deliver by date</span>: Thu, 24 Dec, 2026 IST</div></td></tr>'
    + '<tr><td><input type="checkbox"></td><td>402-0000000-0000002</td><td><div>Buyer requested cancellation</div><div><span>Ship by date</span>: Sat, 12 Dec, 2026 IST</div></td></tr></tbody></table>'
    + '<ul class="a-pagination"><li class="a-disabled">Previous</li><li class="a-last"><a>Next</a></li></ul>';
  const l = inPage(list, 'list');
  assert.deepStrictEqual(l, { ok: true, rows: [{ id: '402-0000000-0000001', ship: 'Fri, 11 Dec, 2026', cancel: false }, { id: '402-0000000-0000002', ship: 'Sat, 12 Dec, 2026', cancel: true }], next: true, total: 2 });
  assert.ok(!JSON.stringify(l).includes('Test Buyer'), 'no buyer name leaves the page');
  assert.strictEqual(inPage(list.replace('class="a-last"', 'class="a-disabled a-last"'), 'list').next, false);
  assert.deepStrictEqual(inPage('<div class="total-orders-heading"><span>0 orders</span></div>', 'list'), { ok: true, rows: [], next: false, total: 0 });
  assert.deepStrictEqual(inPage('<div>something else</div>', 'list'), { ok: false });
  assert.deepStrictEqual(inPage('<form><input id="ap_password" type="password"><input id="signInSubmit" type="submit"></form>', 'list', null, 'https://sellercentral.amazon.in/ap/signin'), { signin: true });
  assert.deepStrictEqual(inPage('<input id="auth-mfa-otpcode">', 'list', null, 'https://sellercentral.amazon.in/ap/mfa'), { code: true });
  // the bulk page: weight, three sizes, the package list
  const bulk = (w, l2, pack) => '<table><tr><td>402-0000000-0000001</td><td><input type="text" value="' + w + '"> g</td><td><select><option value="">Package Dimensions</option><option value="p1">Box A (8.9 x 7.1 x 2.7 cm)</option></select>'
    + '<input type="text" value="' + l2 + '"><input type="text" value="7"><input type="text" value="3">' + (pack || '') + '</td></tr></table>';
  let doc; const fill = (html, a) => { const r = inPage(html, 'fill', { ids: ['402-0000000-0000001'], grams: 0, pack: '', ...a }); doc = global.document; return r; };
  assert.deepStrictEqual(fill(bulk(40, 9), { grams: 65 }), { ok: true, bad: [] }); assert.strictEqual(doc.querySelector('input').value, '65', 'raised to his lowest weight');
  fill(bulk(80, 9), { grams: 65 }); assert.strictEqual(doc.querySelector('input').value, '80', 'never lowered');
  fill(bulk(40, 9), {}); assert.strictEqual(doc.querySelector('input').value, '40', 'no setting: Amazon\'s value kept');
  fill(bulk(40, 9), { pack: 'Box A' }); assert.strictEqual(doc.querySelector('select').value, 'p1');
  assert.ok(/saved package "Keeper" is not in Amazon's list/.test(fill(bulk(40, 9), { pack: 'Keeper' }).bad[0].why));
  assert.ok(/no weight or size/.test(fill(bulk(40, ''), {}).bad[0].why));
  assert.ok(/Amazon refused the values: "Value outside the recommended range"/.test(fill(bulk(40, 9, '<div class="a-alert-error">Value outside the recommended range</div>'), {}).bad[0].why));
  assert.deepStrictEqual(fill('<table><tr><td>402-0000000-0000001</td><td><input></td></tr></table>', {}), { ok: false }, 'a different page shape presses nothing');
  // the feeds page
  const feeds = '<table><tr><th>Date &amp; Time</th><th>Batch ID</th><th>Status/Results</th><th>Actions</th></tr><tr><td>23/12/26, 6:02:10 pm India Standard Time</td><td>51620020797</td><td>Status: Done Number of records processed from this upload: 3</td><td><a href="/rep">View Processing Report</a><a href="/lab">Download Shipping Labels</a></td></tr></table>';
  const f = inPage(feeds, 'feeds', null, 'https://sellercentral.amazon.in/order-reports-and-feeds/feeds/schedulePickup');
  assert.deepStrictEqual(f, { ok: true, rows: [{ when: '23/12/26, 6:02:10 pm', n: 3, done: true, labels: 'https://sellercentral.amazon.in/lab', report: 'https://sellercentral.amazon.in/rep' }] });
  assert.strictEqual(W.amzWhen(f.rows[0].when), new Date(2026, 11, 23, 18, 2, 10).getTime());
  assert.deepStrictEqual(inPage(feeds, 'get', { href: 'https://files.example.com/x.pdf' }), { host: 'files.example.com' });
  return 6;
}

(async () => {
  let n = 0;
  for (const [name, fn] of checks) { try { await fn(); n++; } catch (e) { console.error('FAILED ' + name + '\n', e); process.exit(1); } }
  try { n += await pagePart(); } catch (e) { console.error('FAILED the page part\n', e); process.exit(1); }
  if (!n) { console.error('FAILED: no check ran'); process.exit(1); }
  console.log('amazon walk: ' + n + ' checks passed');
})();
