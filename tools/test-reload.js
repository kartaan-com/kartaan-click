// Checks for self-reload.js and make-stamp.js. Run: node tools/test-reload.js
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), os = require('os'), path = require('path');
const { reloadCandidate, reloadTick, reloadNameOk } = require('../self-reload.js');
const { packagedFiles, makeStamp } = require('../tools/make-stamp.js');

const root = path.join(__dirname, '..');
const sha = b => crypto.createHash('sha256').update(Buffer.from(b)).digest('hex');
const RUNNING = { version: '1.8.0', permissions: ['storage', 'alarms'], host_permissions: ['https://a/*'] };

// A folder of files and a store, standing in for Click's own folder and chrome.storage.
function world(files, running = RUNNING) {
  const store = {}, log = { reloads: 0, told: [] };
  let busy = '', t = 1000;
  const deps = {
    text: async n => { if (!(n in files)) throw new Error('missing ' + n); return files[n]; },
    bytes: async n => { if (!(n in files)) throw new Error('missing ' + n); return Buffer.from(files[n]); },
    sha256: async b => sha(b), running,
    busy: async () => busy, now: () => t,
    get: async k => store[k], set: async (k, v) => { store[k] = v; }, remove: async k => { delete store[k]; },
    reload: () => { log.reloads++; }, tell: async x => { log.told.push(x); },
  };
  return { deps, store, log, setBusy: b => { busy = b; }, advance: ms => { t += ms; } };
}
// A whole new build: files plus the stamp that describes them.
function build(version, extra = {}, perms = RUNNING) {
  const manifest = JSON.stringify({ version, permissions: perms.permissions, host_permissions: perms.host_permissions, ...extra });
  const files = { 'manifest.json': manifest, 'background.js': 'code ' + version };
  const hashes = {}; for (const n of Object.keys(files)) hashes[n] = sha(files[n]);
  files['build-stamp.json'] = JSON.stringify({ version, id: sha(JSON.stringify(hashes)), files: hashes });
  return files;
}

(async () => {
  // A whole new build, computer free: reloads once.
  let w = world(build('1.8.1'));
  assert.strictEqual(await reloadTick(w.deps), 'reloaded'); assert.strictEqual(w.log.reloads, 1);
  assert.strictEqual(w.store.kcReloadedTo.version, '1.8.1');
  // Same stamp again (the loop guard): no second reload.
  assert.strictEqual(await reloadTick(w.deps), 'nothing'); assert.strictEqual(w.log.reloads, 1);

  // R975: the real "why busy" step: a "did you get N?" holds an update for its first hour only; any other open print always does.
  {
    const src = fs.readFileSync(path.join(root, 'self-reload.js'), 'utf8'), body = src.slice(src.indexOf('async function reloadBusy()'), src.indexOf('  const deps = {', src.indexOf('async function reloadBusy()')));
    const no = async () => false, saved = {};
    const busyNow = new Function('computerInUse', 'store', 'chrome', 'flipkartRunInProgress', 'meeshoRunInProgress', 'isArmed',
      'const CHECKIN_LOCK = "l", LOCK_MAX_MS = 1, BRIDGE_TAB = "t", PRINT_RUN = "r_", PRINT_ASKS = "q_", PRINT_PLATFORMS = ["meesho", "flipkart"], _roundInFlight = false, bridgeRunning = false, _folderUntil = 0;' + body + 'return reloadBusy;')(no, { get: async k => ({ [k]: saved[k] }) }, { storage: { session: { get: async () => ({}) } } }, no, no, () => false);
    for (const [state, mins, want] of [['waiting', 61, 'print run'], ['printing', 61, 'print run'], ['offer', 61, 'print run']]) {
      saved.r_flipkart = { state, paper: Date.now() - mins * 60000 }; assert.strictEqual(await busyNow(), want, state + ' ' + mins);
    }
    delete saved.r_flipkart;
    // R949: the open questions are a list; only one under an hour old holds the update, however many older ones wait.
    for (const [mins, want] of [[59, 'print run'], [61, '']]) {
      saved.q_flipkart = [{ at: 1, paper: Date.now() - 600 * 60000 }, { at: 2, paper: Date.now() - mins * 60000 }]; assert.strictEqual(await busyNow(), want, 'question ' + mins);
    }
    saved.q_flipkart = [{ at: Date.now() - 61 * 60000 }]; assert.strictEqual(await busyNow(), '', 'a question with no print time counts from its print time');
  }

  // Same version as running: nothing. No stamp at all (store install): nothing.
  w = world(build('1.8.0')); assert.strictEqual(await reloadTick(w.deps), 'nothing');
  const bare = build('1.8.1'); delete bare['build-stamp.json'];
  w = world(bare); assert.strictEqual(await reloadTick(w.deps), 'nothing'); assert.strictEqual(w.log.reloads, 0);

  // Each safe-moment reason refuses: while he is active, a round, a print run, an accept run.
  for (const why of ['computer in use', 'check-in round', 'print run', 'accept run', 'label cropper run', 'label download']) {
    w = world(build('1.8.1')); w.setBusy(why);
    assert.strictEqual(await reloadTick(w.deps), 'waiting: ' + why); assert.strictEqual(w.log.reloads, 0, why); assert.strictEqual(w.store.kcReloadWaiting.why, why, 'the reason is kept for dispatch_status');
    w.setBusy('');   // the moment he is away and nothing runs, it goes
    assert.strictEqual(await reloadTick(w.deps), 'reloaded'); assert.strictEqual(w.log.reloads, 1);
  }

  // Half-copied folder: a file missing, a file still old, a stamp that is not JSON, an unsafe name: never.
  const ok = build('1.8.1');
  const missing = { ...ok }; delete missing['background.js'];
  const stale = { ...ok, 'background.js': 'code 1.8.0' };
  const garbled = { ...ok, 'build-stamp.json': '{"version":"1.8.1","id":' };
  const evil = build('1.8.1'); const es = JSON.parse(evil['build-stamp.json']); es.files['../x'] = 'aa'; evil['build-stamp.json'] = JSON.stringify(es);
  const noManifest = build('1.8.1'); const ns = JSON.parse(noManifest['build-stamp.json']); delete ns.files['manifest.json']; noManifest['build-stamp.json'] = JSON.stringify(ns);
  const disagree = build('1.8.1'); const ds = JSON.parse(disagree['build-stamp.json']); ds.version = '1.8.2'; disagree['build-stamp.json'] = JSON.stringify(ds);
  for (const [name, f] of Object.entries({ missing, stale, garbled, evil, noManifest, disagree })) {
    w = world(f); assert.strictEqual(await reloadTick(w.deps), 'nothing', name); assert.strictEqual(w.log.reloads, 0, name);
  }

  // A build asking for a new permission never reloads by itself; one notice after an hour.
  w = world(build('1.8.1', {}, { permissions: ['storage', 'alarms', 'tabs'], host_permissions: RUNNING.host_permissions }));
  assert.strictEqual(await reloadTick(w.deps), 'waiting: new permission'); assert.strictEqual(w.log.reloads, 0);
  w = world(build('1.8.1', {}, { permissions: RUNNING.permissions, host_permissions: ['https://a/*', 'https://b/*'] }));
  assert.strictEqual(await reloadTick(w.deps), 'waiting: new permission');
  // New page access through a content script, an optional permission or the cropper page: also never by itself.
  for (const extra of [{ content_scripts: [{ matches: ['https://new/*'] }] }, { optional_permissions: ['tabs'] }, { externally_connectable: { matches: ['https://x/*'] } }]) {
    w = world(build('1.8.1', extra)); assert.strictEqual(await reloadTick(w.deps), 'waiting: new permission'); assert.strictEqual(w.log.reloads, 0);
    assert.strictEqual(w.log.told.length, 1, 'told at once');
  }
  // Fewer permissions is fine.
  w = world(build('1.8.1', {}, { permissions: ['storage'], host_permissions: RUNNING.host_permissions }));
  assert.strictEqual(await reloadTick(w.deps), 'reloaded');

  // Blocked an hour: ONE notice, still no reload; then it goes when free.
  w = world(build('1.8.1')); w.setBusy('computer in use');
  await reloadTick(w.deps); w.advance(59 * 60 * 1000); await reloadTick(w.deps); assert.strictEqual(w.log.told.length, 0);
  w.advance(2 * 60 * 1000); await reloadTick(w.deps); await reloadTick(w.deps);
  assert.strictEqual(w.log.told.length, 1); assert.strictEqual(w.log.reloads, 0);

  // Survivors of the first proving run: a stamp of the wrong shape, an unsafe name whose hash is RIGHT, and the
  // waiting note being cleared by a reload.
  for (const bad of ['[]', '{"version":1,"id":"x","files":{}}', '{"version":"1.8.1","id":"x"}', '{"version":"1.8.1","id":"x","files":null}']) {
    w = world({ ...ok, 'build-stamp.json': bad }); assert.strictEqual(await reloadCandidate(w.deps, null), null, bad);
  }
  const trav = build('1.8.1'); const ts = JSON.parse(trav['build-stamp.json']); trav['../x'] = 'outside'; ts.files['../x'] = sha('outside'); trav['build-stamp.json'] = JSON.stringify(ts);
  assert.strictEqual(await reloadCandidate(world(trav).deps, null), null, 'unsafe name with a right hash');
  const noMan = { 'a.js': 'x' }; noMan['build-stamp.json'] = JSON.stringify({ version: '1.8.1', id: 'x', files: { 'a.js': sha('x') } });
  assert.strictEqual(await reloadCandidate(world(noMan).deps, null), null, 'stamp without manifest.json');
  w = world(build('1.8.1')); w.setBusy('print run'); await reloadTick(w.deps); assert.ok(w.store.kcReloadWaiting);
  w.setBusy(''); await reloadTick(w.deps); assert.strictEqual(w.store.kcReloadWaiting, undefined);

  // A rollback (lower version) reaches Chrome too.
  w = world(build('1.7.9')); assert.strictEqual(await reloadTick(w.deps), 'reloaded');

  // Names: plain relative paths only.
  for (const bad of ['../a', '/a', 'a/../b', 'a b', '', 'a\\b', 5, null]) assert.ok(!reloadNameOk(bad), String(bad));
  for (const good of ['manifest.json', 'content/vms-awb.js', 'icons/icon16.png']) assert.ok(reloadNameOk(good), good);
  console.log('self-reload logic: all passed');

  // The stamp maker, on the real packaged files: whole, agrees with the manifest, and the packaged list is what it hashes.
  const names = packagedFiles(root);
  assert.ok(names.includes('self-reload.js') && names.includes('content/kc-stale.js') && names.includes('manifest.json'));
  assert.ok(!names.some(n => n.includes('build-stamp') || n.startsWith('tools/')));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-stamp-'));
  for (const n of names) { fs.mkdirSync(path.dirname(path.join(tmp, n)), { recursive: true }); fs.copyFileSync(path.join(root, n), path.join(tmp, n)); }
  const s = makeStamp(tmp, names);
  assert.strictEqual(s.version, JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')).version);
  assert.strictEqual(s.id, makeStamp(root, names).id);
  fs.appendFileSync(path.join(tmp, 'background.js'), ' ');   // one changed byte changes the id
  assert.notStrictEqual(makeStamp(tmp, names).id, s.id);
  // And the real stamp, read back by the real checker, is accepted as whole when the running version differs.
  fs.copyFileSync(path.join(root, 'background.js'), path.join(tmp, 'background.js'));
  fs.writeFileSync(path.join(tmp, 'build-stamp.json'), JSON.stringify(s));
  const real = world({}, { version: '0.0.1', permissions: [], host_permissions: [] });
  real.deps.text = async n => fs.readFileSync(path.join(tmp, n), 'utf8'); real.deps.bytes = async n => fs.readFileSync(path.join(tmp, n));
  const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  real.deps.running = { ...man, version: '0.0.1' };
  const c = await reloadCandidate(real.deps, null);
  assert.deepStrictEqual(c, { version: s.version, id: s.id });
  // The command line writes the same stamp into the folder; with no folder it refuses.
  const cli = path.join(root, 'tools', 'make-stamp.js'), cp = require('child_process');
  assert.notStrictEqual(cp.spawnSync(process.execPath, [cli]).status, 0, 'no folder given');
  fs.rmSync(path.join(tmp, 'build-stamp.json'));   // so the file read back is the command's own
  const out = cp.spawnSync(process.execPath, [cli, tmp], { encoding: 'utf8' });
  assert.strictEqual(out.status, 0); assert.ok(/stamp written: version \d/.test(out.stdout), out.stdout);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'build-stamp.json'), 'utf8')), s);
  // A test file beside the build may keep its own notes, never write into the lists the seller reads (R1044).
  fs.writeFileSync(path.join(tmp, 'probe-x.js'), "chrome.storage.local.set({ kcTestNotes: [] });"); assert.strictEqual(cp.spawnSync(process.execPath, [cli, tmp]).status, 0);
  fs.writeFileSync(path.join(tmp, 'probe-x.js'), "printNote('meesho', 'TEST');"); const no = cp.spawnSync(process.execPath, [cli, tmp], { encoding: 'utf8' }); assert.strictEqual(no.status, 1); assert.match(no.stderr, /probe-x\.js/);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('stamp: all passed');
})().catch(e => { console.error(e); process.exit(1); });
