// The settings page for portal check-ins. It only reads and writes settings —
// all the deciding and the clicking happen in background.js and
// content/checkin.js. A separate file rather than a <script> block inside the
// page because extensions are not allowed to run script written inline.

'use strict';

const KEY  = 'kcCheckin';
const LOG  = 'kcCheckinLog';
const NEXT = 'kcCheckinNext';

const DEFAULTS = {
  enabled:   false,
  minGapMin: 20,
  maxGapMin: 60,
  fromHour:  9,
  toHour:    21,
  sites:     { flipkart: true, meesho: true, amazon: true },
  urls:      { flipkart: '', meesho: '', amazon: '' },
};

// Which portal each address box belongs to, so the same address can never be
// saved against the wrong portal.
const PORTAL_HOSTS = {
  flipkart: 'seller.flipkart.com',
  meesho:   'supplier.meesho.com',
  amazon:   'sellercentral.amazon.in',
};

const $ = id => document.getElementById(id);

// "9 AM", "12 noon", "9 PM" — the way somebody says a time out loud, rather than
// the 24-hour clock, which is easy to misread when setting working hours.
function hourName(h) {
  if (h === 0)  return '12 midnight';
  if (h === 12) return '12 noon';
  return (h % 12) + (h < 12 ? ' AM' : ' PM');
}

for (const sel of [$('fromHour'), $('toHour')]) {
  for (let h = 0; h < 24; h++) {
    const o = document.createElement('option');
    o.value = String(h);
    o.textContent = hourName(h);
    sel.appendChild(o);
  }
}

function fill(s) {
  $('enabled').checked = !!s.enabled;
  $('minGap').value    = s.minGapMin;
  $('maxGap').value    = s.maxGapMin;
  $('fromHour').value  = String(s.fromHour);
  $('toHour').value    = String(s.toHour);
  $('siteFlipkart').checked = !!s.sites.flipkart;
  $('siteMeesho').checked   = !!s.sites.meesho;
  $('siteAmazon').checked   = !!s.sites.amazon;
  $('urlFlipkart').value = s.urls.flipkart || '';
  $('urlMeesho').value   = s.urls.meesho   || '';
  $('urlAmazon').value   = s.urls.amazon   || '';
}

// An address is kept only if it is a secure address on that portal's own site.
// Anything else — a typo, a link pasted from somewhere else — is dropped rather
// than saved, so a round can never be sent off to another website.
function cleanUrl(key, raw) {
  const v = (raw || '').trim();
  if (!v) return '';
  try {
    const u = new URL(v);
    if (u.protocol === 'https:' && u.hostname === PORTAL_HOSTS[key]) return u.href;
  } catch (e) { /* not an address at all */ }
  return '';
}

// Reads the boxes back. A typed number can be blank or nonsense, and the two gaps
// can be the wrong way round, so both are straightened out here rather than
// letting a bad pair reach the scheduler.
// Rounds are never put closer together than this. A minute apart would be thirty
// rounds an hour on each of three portals — hundreds of automatic visits a day,
// which is the very thing the warning on this page is about. Ten minutes is well
// below anything useful and still nowhere near looking like a machine.
const MIN_GAP = 10;

function collect() {
  const num = (el, dflt) => {
    const n = parseInt(el.value, 10);
    return Number.isFinite(n) && n > 0 ? Math.min(n, 720) : dflt;
  };
  let lo = Math.max(MIN_GAP, num($('minGap'), DEFAULTS.minGapMin));
  let hi = Math.max(MIN_GAP, num($('maxGap'), DEFAULTS.maxGapMin));
  if (hi < lo) { const t = lo; lo = hi; hi = t; }

  return {
    enabled:   $('enabled').checked,
    minGapMin: lo,
    maxGapMin: hi,
    fromHour:  parseInt($('fromHour').value, 10),
    toHour:    parseInt($('toHour').value, 10),
    sites: {
      flipkart: $('siteFlipkart').checked,
      meesho:   $('siteMeesho').checked,
      amazon:   $('siteAmazon').checked,
    },
    urls: {
      flipkart: cleanUrl('flipkart', $('urlFlipkart').value),
      meesho:   cleanUrl('meesho',   $('urlMeesho').value),
      amazon:   cleanUrl('amazon',   $('urlAmazon').value),
    },
  };
}

async function showNext() {
  const when = (await chrome.storage.local.get(NEXT))[NEXT];
  const s    = { ...DEFAULTS, ...((await chrome.storage.local.get(KEY))[KEY] || {}) };
  if (!s.enabled)  { $('next').textContent = 'Check-ins are off.'; return; }
  if (!when)       { $('next').textContent = 'No round scheduled yet — press Save.'; return; }
  $('next').textContent = 'Next round: ' + new Date(when).toLocaleString();
}

// The name and address of the page the round was actually looking at. This is the
// line that says whether a step failed because the words are wrong or because the
// portal had put a completely different page in front of us.
function whereLine(e) {
  // ⚠️ NO LINE BREAK HERE ANY MORE. This used to start with "\n" and rely on the
  // log being a <pre>. It is a table cell now, where a newline renders as an
  // ordinary space and the line silently ran into the one before it.
  if (!e.page && !e.at) return '';
  return ' · page: ' + [e.page, e.at].filter(Boolean).join(' — ');
}

// One round, split into the four columns of the table rather than run together
// into a sentence. `bad` shades the row so a problem is visible without reading
// every line of a fortnight's rounds.
function describe(e) {
  // ⚠️ THE ACCEPT LINES NEED THEIR OWN BRANCHES OR THEY FALL THROUGH TO THE
  // DEFAULT AND SHOW "nothing", which reads as "the round did nothing" when the
  // truth is "no SKUs are ticked yet" or "a run had stalled and was cleared".
  // Anything added to the accept side must be given a branch here.
  if (e.acceptStart != null)
    return { did: 'started accepting', note: e.acceptStart === 'all' ? 'every order that qualifies' : 'up to ' + e.acceptStart + ' order(s)' };

  if (e.acceptNote)
    return { did: 'accepting', note: e.acceptNote };

  if (e.idleNote)
    return { did: 'waited', note: e.idleNote };

  if (e.roundError)
    return { did: '—', note: 'the round hit a problem: ' + e.roundError, bad: true };

  if (e.skipped)
    return { did: 'skipped', note: 'the order panel was mid-run on this portal' };

  if (e.onItAlready)
    return { did: 'skipped', note: 'you were on it yourself at the time' };

  if (e.resumed)
    return {
      did:  (e.done && e.done.length) ? e.done.join(' → ') : 'nothing',
      note: 'you signed in, so it carried on'
            + (e.stoppedAt ? ' (stopped at "' + e.stoppedAt + '")' : ''),
      bad:  !!e.stoppedAt,
    };

  if (e.signedOut)
    return {
      did:  '—',
      note: 'NEEDS SIGNING IN. Its tab is open and waiting for you; sign in there and'
            + ' it picks that portal up by itself. The others carried on.' + whereLine(e),
      bad:  true,
    };

  if (e.failed)
    return { did: '—', note: 'the tab could not be opened', bad: true };

  if (e.timedOut)
    return { did: '—', note: 'the page never answered. Its tab has been left open so you'
                            + ' can see what it was doing.', bad: true };

  const notes = [];
  if (e.reused) notes.push('in your own tab');
  if (e.closed && e.closed.length) notes.push('closed on the way: ' + e.closed.join(', '));
  if (e.stoppedAt) notes.push('stopped: could not find "' + e.stoppedAt + '" on the page'
                              + whereLine(e));
  return {
    did:  (e.done && e.done.length) ? e.done.join(' → ') : 'nothing',
    note: notes.join(' · '),
    bad:  !!e.stoppedAt,
  };
}

// Whether the Meesho account code has been picked up yet. Worth saying out loud:
// until it has, a Meesho round lands on the front door instead of the orders page.
async function showMeeshoCode() {
  const code = (await chrome.storage.local.get('kcMeeshoCode')).kcMeeshoCode;
  const el   = $('meeshoCode');
  if (!el) return;
  el.textContent = code
    ? 'Meesho: your account was picked up automatically — rounds go straight to your orders page.'
    : 'Meesho: not seen yet. Open your Meesho orders page once in this browser and it '
      + 'sorts itself out; until then a Meesho round lands on the Meesho home page.';
}

// ── the record: fifteen days of runs, shown as a table ──────────────────────
//
// Records are pruned to fifteen days as each one is written. They are filtered
// again here, so a browser that has not done a round for a month shows an honest
// empty table rather than last month's.
const LOG_DAYS = 15;

function withinRecord(all) {
  const cutoff = Date.now() - LOG_DAYS * 24 * 60 * 60 * 1000;
  return (Array.isArray(all) ? all : [])
    .filter(e => e && typeof e.ts === 'number' && e.ts >= cutoff);
}

const dayOf  = d => d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' });
const timeOf = d => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

// Built with createElement and textContent, never innerHTML: every cell carries
// text that came off a seller's own page — SKU names, the words a round could not
// find — and none of it is ours to trust as markup.
function renderTable(hostId, headers, rows, empty) {
  const host = $(hostId);
  if (!host) return;
  host.textContent = '';
  if (!rows.length) { host.className = 'log empty'; host.textContent = empty; return; }
  host.className = 'log';

  const table = document.createElement('table');
  table.className = 'rec';

  const thead = document.createElement('thead');
  const hrow  = document.createElement('tr');
  for (const h of headers) {
    const th = document.createElement('th');
    th.textContent = h;
    hrow.appendChild(th);
  }
  thead.appendChild(hrow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  let lastDay = null;
  for (const r of rows) {
    const tr = document.createElement('tr');
    if (r.bad) tr.className = 'bad';
    r.cells.forEach((text, i) => {
      const td = document.createElement('td');
      // The date is written once per day rather than against every row — a
      // fortnight of rounds is otherwise a column of the same date repeated.
      td.textContent = (i === 0 && text === lastDay) ? '' : text;
      tr.appendChild(td);
    });
    lastDay = r.cells[0];
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  host.appendChild(table);
}

// ⚠️ A LINE IS NOT A ROUND, AND A LINE IS NOT AN ORDER. The round log holds one
// line per PORTAL per round, plus accept notes, so counting lines said "300 rounds"
// where a hundred happened. The accept log holds a "finished:" summary line as well
// as one line per order, so nine accepted orders read as twelve — on the one page
// whose whole job is to say what it committed you to. Both are counted properly
// below and this only prints the number it is handed.
function countLine(id, n, word) {
  const el = $(id);
  if (!el) return;
  el.textContent = n
    ? n + ' ' + word + (n === 1 ? '' : 's') + ' in the last ' + LOG_DAYS + ' days'
    : '';
}

// A round is one sweep of all the portals, so every line written close together
// belongs to the same one.
//
// TEN minutes, not five. A round that goes well takes about a minute — but each
// portal is allowed 75 seconds before it gives up, so three portals all timing out
// runs past four minutes before the accepting lines are even written, and five
// would have counted that as two rounds. Ten is still no longer than the smallest
// gap the settings page allows between rounds, so two real rounds can never merge.
function countRounds(all) {
  // A round that was dropped while waiting for the computer never ran.
  const times = all.filter(e => !e.idleSkipped).map(e => e.ts).sort((a, b) => b - a);
  let rounds = 0, last = null;
  for (const t of times) {
    if (last === null || last - t > 10 * 60 * 1000) rounds++;
    last = t;
  }
  return rounds;
}

async function showLog() {
  const all  = withinRecord((await chrome.storage.local.get(LOG))[LOG] || []);
  const rows = all.map(e => {
    const d = new Date(e.ts);
    const p = describe(e);
    return { bad: p.bad, cells: [dayOf(d), timeOf(d), e.site || '—', p.did, p.note || ''] };
  });
  renderTable('log', ['Date', 'Time', 'Portal', 'What it did', 'How it went'], rows,
              'Nothing yet.');
  countLine('logCount', countRounds(all), 'round');
}

$('save').addEventListener('click', async () => {
  const s = collect();
  await chrome.storage.local.set({ [KEY]: s });
  fill(s);                                   // show the tidied-up values back
  chrome.runtime.sendMessage({ type: 'CHECKIN_RESCHEDULE' }, () => {
    void chrome.runtime.lastError;
    showNext();
  });
  $('saved').textContent = 'Saved.';
  setTimeout(() => { $('saved').textContent = ''; }, 2500);
});

// A round on demand, so a new setup can be proved in half a minute instead of
// waiting to see whether it ever fires. It ignores the hours on purpose — you
// asked for it, so it runs.
$('runNow').addEventListener('click', async () => {
  const s = collect();
  if (!s.enabled) { $('saved').textContent = 'Switch check-ins on and Save first.'; return; }
  await chrome.storage.local.set({ [KEY]: s });
  $('saved').textContent = 'Running — the list below fills in as each portal reports.';
  chrome.runtime.sendMessage({ type: 'CHECKIN_RUN_NOW' }, () => {
    void chrome.runtime.lastError;
  });
});

// The round answers straight away and then gets on with it, so this page watches
// for each portal reporting in rather than waiting on one long answer. A slow
// portal used to leave "Running…" sitting there with nothing to look at.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[LOG])  showLog();
  if (changes[NEXT]) showNext();
  if (changes.kcMeeshoCode) showMeeshoCode();
});

$('clearLog').addEventListener('click', async () => {
  await chrome.storage.local.remove(LOG);
  showLog();
});

chrome.storage.local.get(KEY).then(res => {
  const saved = res[KEY] || {};
  fill({
    ...DEFAULTS, ...saved,
    sites: { ...DEFAULTS.sites, ...(saved.sites || {}) },
    urls:  { ...DEFAULTS.urls,  ...(saved.urls  || {}) },
  });
  showNext();
  showLog();
  showMeeshoCode();
});

