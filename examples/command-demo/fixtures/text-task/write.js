const fs = require('node:fs');
const text = fs.readFileSync('notes.txt', 'utf8').replaceAll('TODO', 'DONE');
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/notes.txt', text);
