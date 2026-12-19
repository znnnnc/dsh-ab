const fs = require('node:fs');
const input = JSON.parse(fs.readFileSync('input.json', 'utf8'));
input.version = '2.0.0';
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/result.json', JSON.stringify(input, null, 2));
