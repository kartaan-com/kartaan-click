// Deliberate faults for one round: every added line of the changed program files is taken out in turn and the checks
// must go red. Lives only on the proving branch. Usage: node .github/prove.js <base> <head>
'use strict';
const fs = require('fs');
const { execFileSync, execSync } = require('child_process');
const [base, head] = process.argv.slice(2);
const FILES = ['panel-checkins.js', 'panel-accept.js', 'panel-print.js', 'panel-print-ui.js', 'panel-tools.js', 'panel-start.js', 'panel.js', 'panel.html', 'panel.css', 'tools/make-zip.js', 'manifest.json', 'background.js', 'content/fk-orders.js', 'content/meesho-orders.js'];
const CHECKS = ['tools/test-panel-page.js', 'tools/test-panel.js', 'tools/test-bridge.js', 'tools/check.js'];
const green = () => CHECKS.every(c => {
  try { execFileSync(process.execPath, [c], { stdio: 'ignore', timeout: 90000 }); return true; } catch (e) { return false; }
});
if (!green()) { console.error('the checks are not green before any fault'); process.exit(1); }
let tried = 0;
const survivors = [];
for (const f of FILES) {
  const wanted = [];
  for (const m of execSync(`git diff -U0 ${base} ${head} -- ${f}`).toString().matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    for (let i = 0; i < Number(m[2] === undefined ? 1 : m[2]); i++) wanted.push(Number(m[1]) + i);
  }
  const whole = fs.readFileSync(f, 'utf8');
  const lines = whole.split('\n');
  for (const n of wanted) {
    const line = lines[n - 1].trim();
    if (!line || line.startsWith('//')) continue;
    tried++;
    fs.writeFileSync(f, lines.filter((_, i) => i !== n - 1).join('\n'));
    if (green()) survivors.push(`${f}:${n}  ${line.slice(0, 110)}`);
    fs.writeFileSync(f, whole);
  }
}
if (!tried) { console.error('nothing was tried'); process.exit(1); }
console.log(`lines_tried=${tried} caught=${tried - survivors.length} survivors=${survivors.length}`);
for (const s of survivors) console.log('SURVIVOR ' + s);
