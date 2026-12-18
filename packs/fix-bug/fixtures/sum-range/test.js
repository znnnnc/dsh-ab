const assert = require('node:assert');
const { sumRange } = require('./math.js');

assert.strictEqual(sumRange(1, 4), 10);
assert.strictEqual(sumRange(3, 3), 3);
assert.strictEqual(sumRange(-2, 2), 0);
assert.strictEqual(sumRange(5, 1), 0);
console.log('all tests passed');
