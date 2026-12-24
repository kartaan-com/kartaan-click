// ─── Kartaan Click — the panel page, put together (R496; tabs R909 D3, his D1661): top bar, five tabs, footer ───
'use strict';
const version = el('span', 'p-what', 'Version ' + chrome.runtime.getManifest().version);
version.style.marginLeft = 'auto';
const bar = el('div', 'p-bar', null, [el('span', 'p-brand', 'Kartaan Dispatch'), el('span', 'p-what', 'Accept orders, print labels, ready to dispatch'), version]);
const said = el('p', 'p-said'), printing = el('div', 'p-stack'), status = el('div', 'p-stack');
const TABS = { Today: [status], Printing: [printing], Accepting: [acceptTabNodes()], 'Check-ins': [checkinTabNodes()], Tools: [toolsCard()] };
const pages = Object.entries(TABS).map(([name, kids]) => {
  const tab = el('button', 'p-tab', name); tab.type = 'button';
  const page = el('div', 'p-stack', null, kids);
  tab.addEventListener('click', () => show(name));
  return { name, tab, page };
});
// Printing opens first until Today is built (D6). The page's address does not change, so the icon still finds this tab.
function show(wanted) {
  for (const p of pages) { p.page.hidden = p.name !== wanted; p.tab.setAttribute('aria-selected', String(p.name === wanted)); }
}
const link = (words, href) => Object.assign(el('a', '', words), { href, target: '_blank', rel: 'noopener' });
const foot = el('p', 'p-note', null, [link('Manual', 'https://github.com/kartaan-com/kartaan-click/blob/main/MANUAL.md'), document.createTextNode(' · '), link('kartaan.com', 'https://kartaan.com')]);
const body = el('div', 'p-body', null, [...pages.map(p => p.page), foot]);
document.body.appendChild(el('div', 'p-page', null, [bar, el('div', 'p-tabs', null, pages.map(p => p.tab)), body]));
show('Printing');
startAccepting();
startCheckins();
const draw = () => printingCards(printing, status, said).then(needs => pages[1].tab.classList.toggle('p-tab--dot', needs));
draw();
chrome.storage.local.set({ kcPrintStopSeen: Date.now() });   // the stops are seen now: the mark on the toolbar button goes (R1219)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && PRINT_KEYS.some(k => changes[k])) draw();
});
