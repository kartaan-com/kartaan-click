// The zip maker and the release rules, each run on a throwaway copy of this folder: a packed ERP file that
// differs from the live one, and a file left off the zip list, are both refused. Reads the live ERP files.
// Run: node tools/test-zip.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

function tryOn(change, script) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-zip-'));
  fs.cpSync(path.join(__dirname, '..'), dir, { recursive: true, filter: s => !/[\\/](\.git|node_modules)$|\.zip$/.test(s) });
  const edit = (f, g) => fs.writeFileSync(path.join(dir, f), g(fs.readFileSync(path.join(dir, f), 'utf8')));
  change(edit);
  const r = spawnSync(process.execPath, [path.join(dir, 'tools', script)], { encoding: 'utf8' });
  const zipped = fs.readdirSync(dir).some(f => f.endsWith('.zip'));
  fs.rmSync(dir, { recursive: true, force: true });
  return { code: r.status, said: r.stdout + r.stderr, zipped };
}

const clean = tryOn(() => {}, 'check.js');
assert.strictEqual(clean.code, 0, clean.said);

const stale = edit => edit('from-the-erp/button.css', s => s + '.old {}\n');
const zip = tryOn(stale, 'make-zip.js');
assert.ok(zip.code !== 0 && !zip.zipped, 'no zip is built from a stale ERP file');
assert.match(zip.said, /button\.css" is not the live one/);
const rules = tryOn(stale, 'check.js');
assert.strictEqual(rules.code, 1, rules.said);
assert.match(rules.said, /button\.css" is not the live one/);

for (const [left, missed] of [['fonts', /not packaged\s+"fonts\//], ['panel.css', /"panel\.css" is used/], ['self-reload.js', /"self-reload\.js" is used/], ['turn.js', /"turn\.js" is used/]]) {
  const r = tryOn(edit => edit('tools/make-zip.js', s => s.replace(new RegExp(`\n  '${left}',`), '')), 'check.js');
  assert.match(r.said, missed, left);
}
const here = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
for (const f of fs.readdirSync(path.join(__dirname, '..', 'fonts')).filter(n => n.endsWith('.woff2'))) {
  assert.ok(here('panel.css').includes(`url('fonts/${f}')`), `${f} is packed but never used`);
}
console.log('zip checks passed');
