// ─── Kartaan Dispatch — the panel's Accepting tab (R909 D4) ───
// It only reads and writes settings. The deciding is in background.js and content/kc-accept-rules.js,
// and the clicking is in content/fk-orders.js and content/meesho-orders.js.
// Built from nodes, never markup: SKU names and dates come off a seller's own page.
'use strict';

const AUTO_KEY   = 'kcAutoAccept';
const ACCEPT_LOG = 'kcAcceptLog';

// Kept in step with content/kc-accept-rules.js and background.js. All three carry
// it because a page of the extension, a service worker and a content script cannot share
// one file without a build step, and this extension has none on purpose.
const AUTO_DEFAULTS = {
  enabled:         false,
  sites:           { flipkart: false, meesho: false },
  onlyTickedSkus:  true,
  dueWithinDays:   1,
  includeBreached: true,
  maxPerRound:     null,
  maxPerDay:       null,
};

const $ = id => document.getElementById(id);

function acceptTabNodes() {
  const withId = (node, id) => { node.id = id; return node; };
  const tick = (id, cls) => { const c = el('input', cls); c.type = 'checkbox'; c.id = id; return c; };
  const labelled = (box, words) => el('label', '', null, [box, document.createTextNode(' ' + words)]);
  const num = (id, min, max, placeholder) => { const i = el('input', 'k-control'); i.type = 'number'; i.id = id; i.min = min; i.max = max; if (placeholder) i.placeholder = placeholder; return i; };
  const hint = (title, text) => el('details', 'p-note', null, [el('summary', '', title), el('p', '', text)]);

  const warning = withId(el('details', 'p-banner p-banner--setup', null, [
    el('summary', '', null, [el('strong', '', 'Read this one twice.')]),
    el('p', '', 'Accepting orders is the part that acts: it presses Accept. Accepting an order is a promise to dispatch it by a date, and that promise is yours, not this extension’s. A penalty for missing it lands on your account.'),
    el('p', '', 'So it does nothing unless you have said yes three separate times: switch it on here, tick the portal, and tick at least one SKU on that portal’s own orders page. Miss any one of them and it accepts nothing at all and says so in the list of rounds on the Check-ins tab.'),
    el('p', '', 'If it cannot read when an order is due, it leaves that order alone. Always. A date it does not understand is never treated as "probably fine".'),
  ]), 'autoRead');

  const settings = el('div', 'p-card', null, [
    el('h2', 'p-title', null, [labelled(tick('autoEnabled', 'p-switch'), 'Let it accept orders for me')]),
    el('p', 'p-note', 'It runs at the end of each check-in round, so check-ins must be on. Amazon is not here: its orders move on by themselves once payment clears.'),
    el('div', 'p-row', null, [el('span', 'p-label', 'On which portals'),
      labelled(tick('autoFlipkart'), 'Flipkart — the To Accept tab'), labelled(tick('autoMeesho'), 'Meesho — the Pending tab')]),
    el('div', 'p-row', null, [el('span', 'p-label', 'Which SKUs'),
      labelled(tick('autoOnlyTicked'), 'Only the SKUs I have ticked (strongly recommended)'), withId(el('span', 'p-row'), 'autoCounts')]),
    hint('ⓘ How to tick SKUs', 'You tick them on the portal’s own orders page, in the Kartaan Dispatch box there: press Scan SKUs, tick the ones you are happy to take on, put a number beside any you want a daily limit on, then press Save ticks. With this box ticked and nothing ticked there, nothing is accepted — which is the safe way round. Untick this box and, while nothing is ticked, it will accept any SKU. Beside each SKU there is also a never box: a SKU marked never is never taken, and if you use only never (nothing ticked) everything else is accepted.'),
    withId(el('span', 'p-state p-state--no'), 'autoWarn'),
    el('div', 'p-row', null, [el('span', 'p-label', 'How soon due'), el('span', '', 'Accept orders due within'), num('autoDaysMeesho', 0, 30), el('span', '', 'day(s) on Meesho,'), num('autoDaysFlipkart', 0, 30), el('span', '', 'day(s) on Flipkart'),
      labelled(tick('autoBreached'), 'Also accept orders already past their date')]),
    hint('ⓘ How soon due', 'Each portal has its own number. 0 means only what is due today. 1 means today and tomorrow. An order due further out is left for later — there is no reason to take on next week’s deadline today. The ones already past their date are usually the urgent ones. Amazon has no number here: Dispatch does not accept Amazon orders.'),
    el('div', 'p-row', null, [el('span', 'p-label', 'Limits'), el('span', '', 'Never more than'), num('autoMax', 1, 500, 'no limit'),
      el('span', '', 'in one go, and no more than'), num('autoMaxDay', 1, 2000, 'no limit'), el('span', '', 'per portal per day')]),
    hint('ⓘ Limits', 'Leave a box blank for no limit. The daily one is the important one: a round happens every 20 to 60 minutes, so "no more than 20 in one go" on its own would still be several hundred a day. The daily number counts every order accepted on that portal since this morning, including SKUs you left without a limit of their own, and it starts again each day.'),
    el('div', 'p-row', null, [button('Save', 'k-button--main', saveAuto), withId(el('span', 'p-state p-state--yes'), 'autoSaved')]),
  ]);

  const logCard = el('div', 'p-card', null, [
    el('h2', 'p-title', 'What it accepted for you (15 days)'),
    el('p', 'p-note', 'Every order accepted on a round, newest first: what you have been committed to while you were away.'),
    withId(el('div'), 'acceptLog'),
    withId(el('div', 'p-note'), 'acceptCount'),
    el('div', 'p-actions', null, [button('Clear this list', 'k-button--quiet k-button--small', clearAccepts)]),
  ]);

  return el('div', 'p-two', null, [el('div', 'p-stack', null, [warning, settings]), logCard]);
}

function fillAuto(s) {
  $('autoEnabled').checked    = !!s.enabled;
  $('autoFlipkart').checked   = !!s.sites.flipkart;
  $('autoMeesho').checked     = !!s.sites.meesho;
  $('autoOnlyTicked').checked = !!s.onlyTickedSkus;
  $('autoBreached').checked   = !!s.includeBreached;
  oldDays = s.dueWithinDays;   // R973: the older single number, kept as each portal's fallback
  for (const p of ['meesho', 'flipkart']) $('autoDays' + nameOf(p)).value = String(Number.isFinite((s.dueDays || {})[p]) ? s.dueDays[p] : s.dueWithinDays);
  $('autoMax').value          = (Number.isFinite(s.maxPerRound) ? String(s.maxPerRound) : '');
  $('autoMaxDay').value       = (Number.isFinite(s.maxPerDay) ? String(s.maxPerDay) : '');
}

// A typed number can be blank, negative or nonsense, and every one of these ends
// up deciding whether a real order gets accepted. So each is straightened out
// here and the safe value is what a bad one falls back to — never the other way.
let oldDays = AUTO_DEFAULTS.dueWithinDays;
function collectAuto() {
  const days = p => { const d = parseInt($('autoDays' + nameOf(p)).value, 10); return Number.isFinite(d) && d >= 0 ? Math.min(d, 30) : AUTO_DEFAULTS.dueWithinDays; };
  const max  = parseInt($('autoMax').value, 10);
  const perDay = parseInt($('autoMaxDay').value, 10);
  return {
    enabled:         $('autoEnabled').checked,
    sites: {
      flipkart: $('autoFlipkart').checked,
      meesho:   $('autoMeesho').checked,
    },
    onlyTickedSkus:  $('autoOnlyTicked').checked,
    includeBreached: $('autoBreached').checked,
    dueWithinDays:   oldDays,
    // 0 is a real answer here — "only what is due today" — so it is checked for
    // being a number rather than for being truthy.
    dueDays:        { meesho: days('meesho'), flipkart: days('flipkart') },
    maxPerRound:     Number.isFinite(max)  && max  > 0  ? Math.min(max, 500) : null,
    maxPerDay:       Number.isFinite(perDay) && perDay > 0 ? Math.min(perDay, 2000) : null,
  };
}

// How many SKUs are ticked on each portal's own orders page, and the warning when
// accepting is on with nothing ticked.
async function showTicked() {
  const saved = await store([AUTO_KEY, 'kcOrdersFilter']);
  const f = saved.kcOrdersFilter || {};
  $('autoCounts').replaceChildren(
    el('span', 'p-chip', 'Flipkart ' + (f.accept || []).length + ' ticked'),
    el('span', 'p-chip', 'Meesho ' + (f.meeshoAccept || []).length + ' ticked'));
  $('autoWarn').textContent = acceptWarning(saved);
}

// ── the record: fifteen days of accepted orders ─────────────────────────────
//
// Records are pruned to fifteen days as each one is written. They are filtered
// again here, so a browser that has not done a round for a month shows an honest
// empty list rather than last month's.
const LOG_DAYS = 15;

function withinRecord(all) {
  const cutoff = Date.now() - LOG_DAYS * 24 * 60 * 60 * 1000;
  return (Array.isArray(all) ? all : [])
    .filter(e => e && typeof e.ts === 'number' && e.ts >= cutoff);
}

// One accepted order — or the summary line a run writes when it finishes.
function describeAccept(e) {
  if (e.finished) {
    return {
      sku:    '—',
      due:    '—',
      // ⚠️ THE TWO NUMBERS ARE IN DIFFERENT UNITS AND THE WORDS HAVE TO SAY SO.
      // `done` counts ORDERS (a press that took twelve adds twelve); `failed`
      // counts PRESSES, because a press that did not go through committed nothing
      // and its group size is not known to have applied. Calling both "orders"
      // would make a failed group of twelve read as one order.
      result: 'finished: ' + (e.done || 0) + ' order(s) accepted, '
              + (e.failed || 0) + ' attempt(s) did not go through',
      bad:    !!e.failed,
    };
  }
  // ⚠️ ONE LINE IS ONE PRESS, AND ONE PRESS CAN BE TWELVE ORDERS. A Flipkart row is
  // a group — its button says "Accept All 12 Order(s)" — so the number of orders
  // this line committed is `accepted`, never 1. Entries written before this existed
  // have no `accepted`, and one is the honest reading of those.
  const n = ordersIn(e);
  return {
    sku:    e.sku || 'an order',
    due:    e.due || '—',
    result: n > 1 ? 'accepted ' + n + ' orders' : 'accepted',
    bad:    false,
  };
}

// How many ORDERS one accept line stands for. See the warning above.
function ordersIn(e) {
  const n = Number(e && e.accepted);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

async function showAcceptLog() {
  const all = withinRecord((await store(ACCEPT_LOG))[ACCEPT_LOG] || []);
  const rows = all.map(e => {
    const p = describeAccept(e);
    return { bad: p.bad, cells: [dayOf(e.ts), timeOf(e.ts), e.portal ? nameOf(e.portal) : '—', p.sku, p.due, p.result] };
  });
  $('acceptLog').replaceChildren(logTable(['Date', 'Time', 'Portal', 'SKU', 'Due', 'Result'], rows, 'Nothing yet.', 'p-table--accept'));
  // Orders, not lines: the "finished:" summary is a note about the run rather than
  // another order, and each remaining line stands for however many orders that one
  // press took.
  const orders = all.filter(e => !e.finished).reduce((sum, e) => sum + ordersIn(e), 0);
  $('acceptCount').textContent = orders
    ? orders + ' order' + (orders === 1 ? '' : 's') + ' in the last ' + LOG_DAYS + ' days'
    : '';
}

async function saveAuto() {
  const s = collectAuto();
  await chrome.storage.local.set({ [AUTO_KEY]: s });
  fillAuto(s);                                   // show the tidied-up values back

  // ⚠️ ACCEPTING RIDES ON THE CHECK-IN ROUND — it happens at the end of one, so
  // with check-ins switched off no round ever happens and nothing is ever
  // accepted. Somebody who switched this on and walked away would find that out
  // at the end of the day, from an empty list. Say it here instead.
  const checkins = (await store('kcCheckin')).kcCheckin || {};
  $('autoSaved').textContent = !s.enabled
    ? 'Saved — accepting is off.'
    : !checkins.enabled
      ? 'Saved, but nothing will happen yet: accepting runs at the end of a check-in '
        + 'round, and check-ins are switched off (see the Check-ins tab).'
      : (s.onlyTickedSkus
          ? 'Saved. Now tick your SKUs on each portal’s orders page — until you do, '
            + 'nothing will be accepted.'
          : 'Saved. Warning: it may accept ANY SKU.');
  setTimeout(() => { $('autoSaved').textContent = ''; }, 9000);
}

async function clearAccepts() {   // the listener below redraws the list
  await chrome.storage.local.remove(ACCEPT_LOG);
}

// The saved answers into the boxes. Also run when they change (another panel window),
// so an old form can never switch accepting back on when it is saved.
async function loadAuto() {
  const saved = (await store(AUTO_KEY))[AUTO_KEY] || {};
  fillAuto({ ...AUTO_DEFAULTS, ...saved, sites: { ...AUTO_DEFAULTS.sites, ...(saved.sites || {}) } });
  return saved;
}

// Called once the tab is on the page. The Read-first box stays open while accepting is off.
async function startAccepting() {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[ACCEPT_LOG]) showAcceptLog();
    if (changes[AUTO_KEY]) loadAuto();
    if (changes[AUTO_KEY] || changes.kcOrdersFilter) showTicked();
  });
  $('autoRead').open = !(await loadAuto()).enabled;
  await showTicked();
  await showAcceptLog();
}
