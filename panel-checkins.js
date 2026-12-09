// ─── Kartaan Dispatch — the panel's Check-ins tab (R909 D5) ───
// It only reads and writes settings. All the deciding and the clicking happen in background.js and
// content/checkin.js. `$`, `LOG_DAYS` and `withinRecord` are panel-accept.js's, declared once for the page.
// Built from nodes, never markup: the words a round could not find come off a seller's own page.
'use strict';

const CHECKIN_KEY  = 'kcCheckin';
const CHECKIN_LOG  = 'kcCheckinLog';
const CHECKIN_NEXT = 'kcCheckinNext';

const CHECKIN_DEFAULTS = {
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

function checkinTabNodes() {
  const t = (s) => document.createTextNode(s);
  const check = (id, cls) => { const c = el('input', cls); c.type = 'checkbox'; c.id = id; return c; };
  const hourName = (h) => h === 0 ? '12 midnight' : h === 12 ? '12 noon' : (h % 12) + (h < 12 ? ' AM' : ' PM');
  const hourSelect = (id) => {
    const s = el('select', 'k-control');
    s.id = id;
    for (let h = 0; h < 24; h++) {
      const o = el('option', undefined, hourName(h));
      o.value = String(h);
      s.appendChild(o);
    }
    return s;
  };
  const labelledCheck = (id, words) => {
    const l = el('label');
    l.appendChild(check(id));
    l.appendChild(t(words));
    return l;
  };
  const urlRow = (label, id, placeholder) => {
    const input = el('input', 'k-control');
    input.type = 'url';
    input.id = id;
    input.placeholder = placeholder;
    input.setAttribute('aria-label', label + ' orders page address');
    return el('div', 'p-row', undefined, [el('div', 'p-label', label), input]);
  };

  const warn = el('details', 'p-banner p-banner--setup', undefined, [
    el('summary', undefined, undefined, [el('strong', undefined, 'Read this before switching it on.')]),
    el('p', undefined, 'The platforms count how often you open your orders because they are trying to measure you. If this does the looking for you, the number stops being about you — and a platform that looked closely could take that view. It is your shop and your call; this is here so you make it knowingly.'),
    el('p', undefined, 'The gap between rounds is random and so is the pause between clicks, and that is deliberate — a burst of instant clicks at the same minute every hour does not look like a person at the screen. Nothing is faked and nothing is hidden, but it is written to resemble you.'),
    el('p', undefined, 'It only works while your browser is open. If a portal wants you to sign in, it presses that portal’s own Log in button once — never if there is anywhere on the page to type a password, a phone number or a code, and it never types anything itself. If that does not get in, it leaves the tab open asking you to, and picks that portal up the moment you do.')
  ]);
  warn.id = 'ciRead';

  const enabledLabel = el('label');
  enabledLabel.appendChild(check('ciEnabled', 'p-switch'));
  enabledLabel.appendChild(t(' Portal check-ins'));

  const minInput = el('input', 'k-control');
  minInput.type = 'number';
  minInput.id = 'ciMin';
  minInput.min = '10';
  minInput.max = '720';

  const maxInput = el('input', 'k-control');
  maxInput.type = 'number';
  maxInput.id = 'ciMax';
  maxInput.min = '10';
  maxInput.max = '720';

  const howOften = el('div', 'p-row', undefined, [
    el('div', 'p-label', 'How often'),
    t('every'),
    minInput,
    t('to'),
    maxInput,
    t('minutes'),
    el('span', 'p-note', '(random each time, never under 10)')
  ]);

  const howOftenInfo = el('details', 'p-note', undefined, [
    el('summary', undefined, 'ⓘ How often'),
    el('p', undefined, 'A different, random gap each time, somewhere between those two. Ten minutes is the closest together rounds will go; anything less is a lot of visits a day for a platform to look at.')
  ]);

  const workingHours = el('div', 'p-row', undefined, [
    el('div', 'p-label', 'Working hours'),
    t('only between'),
    hourSelect('ciFrom'),
    t('and'),
    hourSelect('ciTo')
  ]);

  const workingHoursInfo = el('details', 'p-note', undefined, [
    el('summary', undefined, 'ⓘ Working hours'),
    el('p', undefined, 'No round starts outside these hours. The one exception is “Do one round now”, which runs when you press it whatever the time.')
  ]);

  const portals = el('div', 'p-row', undefined, [
    el('div', 'p-label', 'Which portals'),
    labelledCheck('ciFlipkart', 'Flipkart'),
    labelledCheck('ciMeesho', 'Meesho'),
    labelledCheck('ciAmazon', 'Amazon')
  ]);

  const roundInfo = el('details', 'p-note', undefined, [
    el('summary', undefined, 'ⓘ What a round clicks through'),
    el('p', undefined, 'Flipkart — To Accept, then To Pack, back to To Accept.'),
    el('p', undefined, 'Meesho — Orders, then On Hold, Pending, Ready to Ship.'),
    el('p', undefined, 'Amazon — Manage Orders, then Pending, Unshipped.')
  ]);

  const codeShort = el('span');
  codeShort.id = 'ciCodeShort';
  const code = el('p');
  code.id = 'ciCode';
  const advanced = el('details', 'p-note', undefined, [
    el('summary', undefined, undefined, [t('Advanced: orders page addresses '), codeShort]),
    el('p', undefined, 'You should not need to touch these. Flipkart and Amazon have built-in addresses, and Meesho’s — which contains a code belonging to your own account — is picked up on its own the first time you are on your Meesho panel. Fill a box in only if a round is landing on the wrong page. Anything that is not a secure address on that portal’s own site is ignored.'),
    code,
    urlRow('Flipkart', 'ciUrlFlipkart', 'https://seller.flipkart.com/...'),
    urlRow('Meesho', 'ciUrlMeesho', 'https://supplier.meesho.com/panel/...'),
    urlRow('Amazon', 'ciUrlAmazon', 'https://sellercentral.amazon.in/orders-v3')
  ]);

  const next = el('span', 'p-note');
  next.id = 'ciNext';
  const saved = el('span', 'p-state p-state--yes');
  saved.id = 'ciSaved';

  const settings = el('div', 'p-card', undefined, [
    el('h2', 'p-title', undefined, [enabledLabel]),
    el('p', 'p-note', 'Opens each portal behind what you are doing, clicks through the order tabs the way you would, and leaves the tab open. Off until you switch it on.'),
    howOften,
    howOftenInfo,
    workingHours,
    workingHoursInfo,
    portals,
    roundInfo,
    advanced,
    el('div', 'p-row', undefined, [
      button('Save', 'k-button--main', saveCheckin),
      button('Do one round now', 'k-button--quiet', runCheckinNow),
      next
    ]),
    saved
  ]);

  const log = el('div');
  log.id = 'ciLog';
  const count = el('div', 'p-note');
  count.id = 'ciCount';
  const logCard = el('div', 'p-card', undefined, [
    el('h2', 'p-title', 'What the rounds did (15 days)'),
    el('p', 'p-note', 'Every round of the last 15 days, newest first. If a round stopped early, the words it could not find are named here.'),
    log,
    count,
    el('div', 'p-actions', undefined, [
      button('Clear this list', 'k-button--quiet k-button--small', clearRounds)
    ])
  ]);

  return el('div', 'p-two', undefined, [
    el('div', 'p-stack', undefined, [warn, settings]),
    logCard
  ]);
}

function fillCheckin(s) {
  $('ciEnabled').checked = !!s.enabled;
  $('ciMin').value    = s.minGapMin;
  $('ciMax').value    = s.maxGapMin;
  $('ciFrom').value  = String(s.fromHour);
  $('ciTo').value    = String(s.toHour);
  $('ciFlipkart').checked = !!s.sites.flipkart;
  $('ciMeesho').checked   = !!s.sites.meesho;
  $('ciAmazon').checked   = !!s.sites.amazon;
  $('ciUrlFlipkart').value = s.urls.flipkart || '';
  $('ciUrlMeesho').value   = s.urls.meesho   || '';
  $('ciUrlAmazon').value   = s.urls.amazon   || '';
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
// which is the very thing the warning on this tab is about. Ten minutes is well
// below anything useful and still nowhere near looking like a machine.
const MIN_GAP = 10;

function collectCheckin() {
  const num = (el, dflt) => {
    const n = parseInt(el.value, 10);
    return Number.isFinite(n) && n > 0 ? Math.min(n, 720) : dflt;
  };
  let lo = Math.max(MIN_GAP, num($('ciMin'), CHECKIN_DEFAULTS.minGapMin));
  let hi = Math.max(MIN_GAP, num($('ciMax'), CHECKIN_DEFAULTS.maxGapMin));
  if (hi < lo) { const t = lo; lo = hi; hi = t; }

  return {
    enabled:   $('ciEnabled').checked,
    minGapMin: lo,
    maxGapMin: hi,
    fromHour:  parseInt($('ciFrom').value, 10),
    toHour:    parseInt($('ciTo').value, 10),
    sites: {
      flipkart: $('ciFlipkart').checked,
      meesho:   $('ciMeesho').checked,
      amazon:   $('ciAmazon').checked,
    },
    urls: {
      flipkart: cleanUrl('flipkart', $('ciUrlFlipkart').value),
      meesho:   cleanUrl('meesho',   $('ciUrlMeesho').value),
      amazon:   cleanUrl('amazon',   $('ciUrlAmazon').value),
    },
  };
}

async function showNext() {
  const when = (await chrome.storage.local.get(CHECKIN_NEXT))[CHECKIN_NEXT];
  const s    = { ...CHECKIN_DEFAULTS, ...((await chrome.storage.local.get(CHECKIN_KEY))[CHECKIN_KEY] || {}) };
  if (!s.enabled)  { $('ciNext').textContent = 'Check-ins are off.'; return; }
  if (!when)       { $('ciNext').textContent = 'No round scheduled yet — press Save.'; return; }
  $('ciNext').textContent = 'Next round: ' + new Date(when).toLocaleString();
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
function describeRound(e) {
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
  $('ciCodeShort').textContent = code ? '(Meesho account picked up)' : '(Meesho not seen yet)';
  $('ciCode').textContent = code
    ? 'Meesho: your account was picked up automatically — rounds go straight to your orders page.'
    : 'Meesho: not seen yet. Open your Meesho orders page once in this browser and it '
      + 'sorts itself out; until then a Meesho round lands on the Meesho home page.';
}

// A round is one sweep of all the portals, so every line written close together
// belongs to the same one.
//
// TEN minutes, not five. A round that goes well takes about a minute — but each
// portal is allowed 75 seconds before it gives up, so three portals all timing out
// runs past four minutes before the accepting lines are even written, and five
// would have counted that as two rounds. Ten is still no longer than the smallest
// gap the Check-ins tab allows between rounds, so two real rounds can never merge.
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

async function showRounds() {
  const all  = withinRecord((await store(CHECKIN_LOG))[CHECKIN_LOG] || []);
  const rows = all.map(e => {
    const p = describeRound(e);
    return { bad: p.bad, cells: [dayOf(e.ts), timeOf(e.ts), e.site ? nameOf(e.site) : '—', p.did, p.note || ''] };
  });
  $('ciLog').replaceChildren(logTable(['Date', 'Time', 'Portal', 'What it did', 'How it went'], rows, 'Nothing yet.'));
  const n = countRounds(all);
  $('ciCount').textContent = n ? n + ' round' + (n === 1 ? '' : 's') + ' in the last ' + LOG_DAYS + ' days' : '';
}

async function saveCheckin() {
  const s = collectCheckin();
  await chrome.storage.local.set({ [CHECKIN_KEY]: s });
  fillCheckin(s);                            // show the tidied-up values back
  chrome.runtime.sendMessage({ type: 'CHECKIN_RESCHEDULE' }, () => {
    void chrome.runtime.lastError;
    showNext();
  });
  $('ciSaved').textContent = 'Saved.';
  setTimeout(() => { $('ciSaved').textContent = ''; }, 2500);
}

// A round on demand, so a new setup can be proved in half a minute instead of
// waiting to see whether it ever fires. It ignores the hours on purpose — you
// asked for it, so it runs.
async function runCheckinNow() {
  const s = collectCheckin();
  if (!s.enabled) { $('ciSaved').textContent = 'Switch check-ins on and Save first.'; return; }
  await chrome.storage.local.set({ [CHECKIN_KEY]: s });
  $('ciSaved').textContent = 'Running — the list fills in as each portal reports.';
  chrome.runtime.sendMessage({ type: 'CHECKIN_RUN_NOW' }, () => {
    void chrome.runtime.lastError;
  });
}

async function clearRounds() {   // the listener below redraws the list
  await chrome.storage.local.remove(CHECKIN_LOG);
}

// The saved answers into the boxes. Also run when they change (another panel window),
// so an old form can never switch check-ins back on when it is saved.
async function loadCheckin() {
  const saved = (await store(CHECKIN_KEY))[CHECKIN_KEY] || {};
  fillCheckin({
    ...CHECKIN_DEFAULTS, ...saved,
    sites: { ...CHECKIN_DEFAULTS.sites, ...(saved.sites || {}) },
    urls:  { ...CHECKIN_DEFAULTS.urls,  ...(saved.urls  || {}) },
  });
  return saved;
}

// Called once the tab is on the page. The Read-first box stays open while check-ins are off.
// A round answers straight away and then gets on with it, so the tab watches for each portal
// reporting in rather than waiting on one long answer.
async function startCheckins() {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[CHECKIN_LOG]) showRounds();
    if (changes[CHECKIN_KEY]) loadCheckin();
    if (changes[CHECKIN_KEY] || changes[CHECKIN_NEXT]) showNext();
    if (changes.kcMeeshoCode) showMeeshoCode();
  });
  $('ciRead').open = !(await loadCheckin()).enabled;
  await showNext();
  await showMeeshoCode();
  await showRounds();
}
