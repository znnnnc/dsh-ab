const assert = require('node:assert/strict');
const { parseCsv } = require('./parse.js');

const cases = [
  ['empty text returns no rows', '', []],
  ['basic rows', 'a,b\nc,d', [['a', 'b'], ['c', 'd']]],
  ['trailing newline is not a row', 'a,b\nc,d\n', [['a', 'b'], ['c', 'd']]],
  ['CRLF row separators', 'a,b\r\nc,d\r\n', [['a', 'b'], ['c', 'd']]],
  ['blank line is one empty field', 'a\n\nb', [['a'], [''], ['b']]],
  ['empty fields preserved', 'a,,b\n,,\n', [['a', '', 'b'], ['', '', '']]],
  ['quoted comma', 'a,"b,c",d', [['a', 'b,c', 'd']]],
  ['escaped quotes', '"say ""hi""",x', [['say "hi"', 'x']]],
  ['quoted newline kept', '"line1\nline2",x\ny,z', [['line1\nline2', 'x'], ['y', 'z']]],
  ['quoted CRLF normalised to LF', 'a,"x\r\ny"', [['a', 'x\ny']]],
  ['whitespace and mid-field quote kept', ' a , b"c ', [[' a ', ' b"c ']]],
  ['empty quoted field', '"",a', [['', 'a']]],
];

let failed = 0;
for (const [name, input, expected] of cases) {
  let actual;
  try {
    actual = parseCsv(input);
  } catch (e) {
    failed++;
    console.error(`FAIL: ${name}\n  threw ${e && e.message ? e.message : e}`);
    continue;
  }
  try {
    assert.deepEqual(actual, expected);
  } catch {
    failed++;
    console.error(`FAIL: ${name}\n  input    ${JSON.stringify(input)}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`);
  }
}

if (failed) {
  console.error(`${failed}/${cases.length} cases failed`);
  process.exit(1);
}
console.log(`all ${cases.length} cases passed`);
