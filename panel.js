// ─── Kartaan Click — the panel page (R496, his D1300): the helpers and the Tools card ───
// Built from nodes, never markup: text that came from somewhere else goes on the page as text.
// What each tool shows comes from panel-tools.js.
'use strict';

const el = (tag, cls, text, kids) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  for (const k of kids || []) e.appendChild(k);
  return e;
};
const state = (text, mode) => el('span', 'p-state' + (mode ? ' p-state--' + mode : ''), text);
const button = (text, cls, fn) => { const b = el('button', 'k-button ' + cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
// D2100: a description is never on the page itself: an (i) beside the name shows or hides it.
const withInfo = (name, node) => { node.hidden = true; return [el('div', 'p-platform-name', name + ' ', [button('ⓘ', 'i', () => { node.hidden = !node.hidden; })]), node]; };
const tile = (name, note, kids) => el('div', 'p-platform', null, [...(note ? withInfo(name, el('p', 'p-note', note)) : [el('div', 'p-platform-name', name)]), ...kids]);
const store = keys => chrome.storage.local.get(keys);
const STOP_HINT = 'It only works while a recording is actually running.';

function stopKeyRow() {
  const chip = el('span', 'p-chip', keyName()), note = el('p', 'p-note', STOP_HINT);
  store(STOP_KEY_SETTING).then(res => { chip.textContent = keyName(res[STOP_KEY_SETTING]); });
  const change = button('Change', 'k-button--quiet k-button--small', () => {
    change.disabled = true; chip.textContent = '…'; note.textContent = 'Press the key you want to use. Escape cancels.';
    const onKey = async e => {
      e.preventDefault(); e.stopPropagation(); document.removeEventListener('keydown', onKey, true);
      change.disabled = false;
      if (e.key === 'Escape') { chip.textContent = keyName((await store(STOP_KEY_SETTING))[STOP_KEY_SETTING]); note.textContent = STOP_HINT; return; }
      await chrome.storage.local.set({ [STOP_KEY_SETTING]: e.key });
      chip.textContent = keyName(e.key); note.textContent = keyHint(e.key);
    };
    document.addEventListener('keydown', onKey, true);
  });
  return [el('div', 'p-row', null, [el('span', 'p-label', 'Stop recording with a key'), chip, change]), note];
}

function updateTile() {
  const box = el('div', 'p-banner p-banner--idle', 'Checking for updates…');
  const show = info => {
    const v = updateView(info, ms => new Date(ms).toLocaleDateString());
    box.className = 'p-banner ' + (v.kind === 'new' ? 'p-banner--setup' : 'p-banner--idle'); box.textContent = '';
    for (const line of v.lines) box.appendChild(el('div', '', line));
    if (v.url) { const a = el('a', '', 'Download it'); a.href = v.url; a.target = '_blank'; a.rel = 'noopener'; box.appendChild(a); }
  };
  store('_updateInfo').then(res => { if (res._updateInfo) show(res._updateInfo); });
  chrome.runtime.sendMessage({ type: 'CHECK_UPDATE' }, info => { void chrome.runtime.lastError; if (info) show(info); });
  return tile('Updates', '', [box]);
}

// Every log on the panel is a table. Built from nodes: a cell can carry words off a seller's own page.
// A row is { bad, cells }, the date first: it is written once per day, not on every row.
const dayOf = ms => new Date(ms).toLocaleDateString([], { day: '2-digit', month: 'short' });
const timeOf = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function logTable(heads, rows, empty, cls) {
  if (!rows.length) return el('div', 'p-note', empty);
  let last = null;
  const body = rows.map(r => {
    const cells = r.cells.map((text, i) => el('td', '', i === 0 && text === last ? '' : text));
    last = r.cells[0];
    return el('tr', r.bad ? 'bad' : '', null, cells);
  });
  return el('div', 'p-tablebox', null, [el('table', 'p-table' + (cls ? ' ' + cls : ''), null,
    [el('thead', '', null, [el('tr', '', null, heads.map(h => el('th', '', h)))]), el('tbody', '', null, body)])]);
}

// The "Use Dispatch from your AI" card (R051). The switch lives in the service worker; this shows its saved state and sends the press.
function aiCard() {
  const box = el('div', 'p-platform');
  const list = items => el('ul', 'p-list', null, items.map(t => el('li', '', t)));
  const draw = st => {
    const v = aiCardView(st); box.textContent = '';
    box.append(...withInfo('Use Dispatch from your AI', list(v.intro)));
    if (v.head) box.appendChild(el('div', v.headMode === 'on' ? 'p-state p-state--yes' : 'p-platform-name', v.head));
    if (v.bullets.length) box.appendChild(list(v.bullets));
    for (const l of v.links) { const a = el('a', '', 'Download ' + l.words + ': ' + l.url); a.href = 'https://' + l.url; a.target = '_blank'; a.rel = 'noopener'; box.appendChild(el('p', 'p-note', null, [a])); }
    if (v.prompt) {
      const copy = button('Copy', 'k-button--quiet k-button--small', () => navigator.clipboard.writeText(v.prompt).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Could not copy'; }));
      box.appendChild(el('p', 'p-note', 'Paste this into your AI app:')); box.appendChild(el('div', 'p-row', null, [el('span', 'p-chip', v.prompt), copy]));
    }
    if (v.note) box.appendChild(el('p', 'p-note', v.note));
    const msg = el('p', 'p-note'); box.appendChild(msg);
    // The browser allows the permission prompt only straight from a click, so it is asked on the press itself.
    const press = on => async () => {
      msg.textContent = '';
      if (on && !(await chrome.permissions.request({ permissions: ['nativeMessaging'] }))) { msg.textContent = 'Not turned on: the browser permission was not given.'; return; }
      chrome.runtime.sendMessage({ type: 'KC_AI_SET', on }, r => { void chrome.runtime.lastError; if (!r || r.ok !== true) msg.textContent = 'Could not change the switch' + (r && r.reason ? ': ' + r.reason : '.'); });
    };
    box.appendChild(button(v.button === 'stop' ? 'Stop' : 'Let my AI run Dispatch', v.button === 'stop' ? 'k-button--quiet' : '', press(v.button !== 'stop')));
  };
  chrome.storage.local.get('kcAiDrive').then(r => draw(r.kcAiDrive || null));
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.kcAiDrive) draw(c.kcAiDrive.newValue || null); });
  return box;
}

function toolsCard() {
  return el('div', 'p-card', null, [el('h2', 'p-title', 'Tools'), el('div', 'p-grid', null, [
    tile('VMS packing — auto-clear AWB', 'Stop a recording with a key instead of the mouse, and the AWB box empties itself and takes the cursor, so the next parcel scans straight in.',
      [state('Active on VMS screens', 'yes'), ...stopKeyRow()]),
    tile('Flipkart orders — one click at a time', "For the days when Flipkart's bulk actions don't go through. A panel works down the list for you: mark RTD, print labels, or accept orders. You press Start; it never runs on its own.",
      [state('Active on Flipkart Active Orders', 'yes')]),
    tile('Copy product details', 'On an Amazon.in, Meesho or Flipkart product page, right-click and choose Kartaan Dispatch: Copy product details, then paste into ChatGPT, Gemini or Claude. It reads only that page, only when you choose it.', []),
    aiCard(),
    updateTile(),
  ])]);
}

