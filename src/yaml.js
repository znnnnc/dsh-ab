// Minimal YAML subset parser: block mappings/sequences, quoted/plain scalars,
// inline arrays, and | / > block scalars. No dependencies.

function stripComment(line) {
  let q = null;
  for (let k = 0; k < line.length; k++) {
    const c = line[k];
    if (q) {
      if (c === '\\' && q === '"') { k++; continue; }
      if (c === q) q = null;
    } else if (c === '"' || c === "'") {
      q = c;
    } else if (c === '#' && (k === 0 || /\s/.test(line[k - 1]))) {
      return line.slice(0, k);
    }
  }
  return line;
}

export function parseScalar(raw) {
  const s = String(raw).trim();
  if (s === '') return '';
  if (s.startsWith('"') && s.endsWith('"') && s.length > 1) {
    try { return JSON.parse(s); } catch { return s.slice(1, -1); }
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length > 1) return s.slice(1, -1).replace(/''/g, "'");
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null' || s === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    if (inner === '') return [];
    return inner.split(',').map((x) => parseScalar(x));
  }
  return s;
}

function splitKey(text) {
  const m = /^((?:"(?:[^"\\]|\\.)*")|(?:'[^']*')|(?:[^:]+?))\s*:(?:\s+(.*))?$/.exec(text);
  if (!m) return null;
  let key = m[1].trim();
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) key = parseScalar(key);
  return { key, val: m[2] === undefined ? undefined : m[2] };
}

const BLOCK_MARKERS = new Set(['|', '|-', '|+', '>', '>-', '>+']);
const isSeqLine = (t) => t === '-' || t.startsWith('- ');

export function parseYaml(text) {
  const raw = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  const lines = [];
  let blockKeyIndent = null;
  for (const r of raw) {
    const expanded = r.replace(/\t/g, '  ');
    const lead = /^(\s*)(.*)$/.exec(expanded);
    const rawIndent = lead[1].length;
    const rawBody = lead[2];
    // Block scalar bodies are literal: keep blank lines, `---`, `#`, and indentation.
    if (blockKeyIndent !== null) {
      if (rawBody.trim() === '') {
        lines.push({ indent: blockKeyIndent + 1, text: '', blank: true });
        continue;
      }
      if (rawIndent > blockKeyIndent) {
        lines.push({ indent: rawIndent, text: rawBody.replace(/\s+$/, '') });
        continue;
      }
      blockKeyIndent = null;
    }
    const cleaned = stripComment(expanded).replace(/\s+$/, '');
    if (!cleaned.trim() || /^---\s*$/.test(cleaned) || /^\.\.\.\s*$/.test(cleaned)) continue;
    const m = /^(\s*)(.*)$/.exec(cleaned);
    const ind = m[1].length;
    const txt = m[2];
    lines.push({ indent: ind, text: txt });
    if (/:\s*[|>][-+]?\s*$/.test(txt)) blockKeyIndent = ind;
  }
  let i = 0;

  function readBlockScalar(keyIndent, marker) {
    const collected = [];
    let blockIndent = null;
    while (i < lines.length && (lines[i].blank || lines[i].indent > keyIndent)) {
      if (lines[i].blank) { collected.push(''); i++; continue; }
      if (blockIndent === null) blockIndent = lines[i].indent;
      collected.push(' '.repeat(Math.max(0, lines[i].indent - blockIndent)) + lines[i].text);
      i++;
    }
    if (!marker.endsWith('+')) {
      while (collected.length && collected[collected.length - 1] === '') collected.pop();
    }
    let out;
    if (marker.startsWith('>')) out = collected.join(' ');
    else out = collected.join('\n');
    if (!marker.endsWith('-')) out += '\n';
    return out;
  }

  function setEntry(obj, key, valRaw, keyIndent) {
    if (BLOCK_MARKERS.has(valRaw)) { obj[key] = readBlockScalar(keyIndent, valRaw); return; }
    if (valRaw === '') {
      if (i < lines.length && lines[i].indent > keyIndent) obj[key] = parseNode(lines[i].indent);
      else obj[key] = null;
      return;
    }
    obj[key] = parseScalar(valRaw);
  }

  function parseMap(indent) {
    const obj = {};
    while (i < lines.length && lines[i].indent === indent && !isSeqLine(lines[i].text)) {
      const kv = splitKey(lines[i].text);
      if (!kv) throw new Error('yaml: cannot parse line: ' + lines[i].text);
      i++;
      setEntry(obj, kv.key, kv.val === undefined ? '' : kv.val, indent);
    }
    return obj;
  }

  function parseSeq(indent) {
    const arr = [];
    while (i < lines.length && lines[i].indent === indent && isSeqLine(lines[i].text)) {
      const rest = lines[i].text === '-' ? '' : lines[i].text.slice(2).trim();
      i++;
      if (rest === '') {
        if (i < lines.length && lines[i].indent > indent) arr.push(parseNode(lines[i].indent));
        else arr.push(null);
        continue;
      }
      const kv = splitKey(rest);
      if (kv) {
        const obj = {};
        setEntry(obj, kv.key, kv.val === undefined ? '' : kv.val, indent + 1);
        while (i < lines.length && lines[i].indent > indent && !isSeqLine(lines[i].text)) {
          const kv2 = splitKey(lines[i].text);
          if (!kv2) throw new Error('yaml: cannot parse line: ' + lines[i].text);
          const keyIndent = lines[i].indent;
          i++;
          setEntry(obj, kv2.key, kv2.val === undefined ? '' : kv2.val, keyIndent);
        }
        arr.push(obj);
      } else {
        arr.push(parseScalar(rest));
      }
    }
    return arr;
  }

  function parseNode(indent) {
    if (i >= lines.length) return null;
    return isSeqLine(lines[i].text) ? parseSeq(indent) : parseMap(indent);
  }

  if (!lines.length) return null;
  const first = parseNode(lines[0].indent);
  if (i < lines.length) throw new Error('yaml: unexpected indentation near: ' + lines[i].text);
  return first;
}
