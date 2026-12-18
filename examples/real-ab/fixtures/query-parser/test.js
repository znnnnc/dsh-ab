const assert = require('node:assert/strict');
const { parseQuery } = require('./parse.js');

assert.deepEqual(parseQuery('a=1&b=2'), { a: '1', b: '2' });
assert.deepEqual(parseQuery('?a=1&b=2'), { a: '1', b: '2' });
assert.deepEqual(parseQuery('name=hello+world&city=%E5%8C%97%E4%BA%AC'), { name: 'hello world', city: '北京' });
assert.deepEqual(parseQuery('tag=js&tag=ts'), { tag: ['js', 'ts'] });
assert.deepEqual(parseQuery('flag&empty=&x=1'), { flag: '', empty: '', x: '1' });
assert.deepEqual(parseQuery(''), {});
assert.deepEqual(parseQuery('?'), {});

console.log('all tests passed');
