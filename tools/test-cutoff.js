// Checks for the cutoff read in cutoff.js: printing needs only the time. Run: node tools/test-cutoff.js
'use strict';
const assert = require('assert');
const { cutoffClean } = require('../cutoff.js');

assert.deepStrictEqual(cutoffClean({ time: '16:30' }), { hour: 16, minute: 30, time: '16:30' }, 'a cutoff with no minutes is a cutoff');
assert.deepStrictEqual(cutoffClean({ time: '16:30', remindMin: 30 }), { hour: 16, minute: 30, time: '16:30' }, 'an older setting with minutes keeps its cutoff');
assert.strictEqual(cutoffClean({ time: '00:00' }).hour, 0);
for (const bad of [null, undefined, {}, { time: '25:00' }, { time: '10:60' }, { time: '1000' }, { time: 1000 }, { remindMin: 5 }]) assert.strictEqual(cutoffClean(bad), null, JSON.stringify(bad));
console.log('cutoff: all passed');
