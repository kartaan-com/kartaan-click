// The packed ERP colour and button files must be the live ones (D1661, plan "Look"): an ERP change reaches
// Dispatch with its next release. make-zip.js runs this and builds nothing when it fails.
// Run: node tools/drift.js
'use strict';
const fs   = require('fs');
const path = require('path');

const SHARED = {
  'from-the-erp/tokens.css': 'https://erp.kartaan.com/src/shared/tokens/tokens.css',
  'from-the-erp/button.css': 'https://erp.kartaan.com/src/shared/components/button.css',
};

// What is wrong, one line each; a live file that cannot be read is wrong too. Line endings are not compared.
async function drift(read, get) {
  const lf = s => s.replace(/\r/g, '');
  const problems = [];
  for (const [file, url] of Object.entries(SHARED)) {
    let mine;
    try { mine = lf(read(file)); } catch (e) { problems.push(`could not read "${file}": ${e.message}`); continue; }
    try {
      const r = await get(url, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      if (lf(await r.text()) !== mine) problems.push(`"${file}" is not the live one: ${url}`);
    } catch (e) {
      problems.push(`could not read ${url}: ${e.message}`);
    }
  }
  return problems;
}

if (require.main === module) {
  drift(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), fetch).then(problems => {
    for (const p of problems) console.error(p);
    process.exitCode = problems.length ? 1 : 0;
  });
} else {
  module.exports = { drift };
}
