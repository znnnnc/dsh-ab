#!/usr/bin/env node
// Publish dsh-ab to npm without the npm CLI: build the tarball with node:zlib,
// build the registry metadata, then PUT it with NPM_TOKEN.
//
//   node scripts/publish.mjs --dry-run        # local only: tarball + metadata + manifest
//   NPM_TOKEN=xxx node scripts/publish.mjs    # real publish to the registry
//
// Options: --dry-run, --out <dir> (default: dist), --tag <dist-tag> (default: latest),
//          --registry <url> (default: https://registry.npmjs.org), --otp <code> (or NPM_OTP).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const opts = { dryRun: false, out: 'dist', tag: 'latest', registry: 'https://registry.npmjs.org', otp: process.env.NPM_OTP || '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--out' || a === '--tag' || a === '--registry' || a === '--otp') {
      const v = argv[++i];
      if (!v) fail(`option ${a} needs a value`);
      opts[a.slice(2)] = v;
    } else if (a === '--help' || a === '-h') {
      console.log('usage: node scripts/publish.mjs [--dry-run] [--out dist] [--tag latest] [--registry https://registry.npmjs.org] [--otp 123456]');
      process.exit(0);
    } else fail(`unknown option: ${a}`);
  }
  return opts;
}

function fail(message) {
  console.error(`publish: ${message}`);
  process.exit(1);
}

const posix = (p) => p.split(path.sep).join('/');

function collectFiles(root, entries) {
  const seen = new Set();
  const files = [];
  const skip = new Set(['node_modules', '.git', '.DS_Store', 'dist', '.dsh']);
  function add(abs) {
    const rel = posix(path.relative(root, abs));
    if (seen.has(rel)) return;
    seen.add(rel);
    files.push({ abs, rel });
  }
  function walk(abs) {
    const st = fs.statSync(abs);
    if (st.isFile()) add(abs);
    else if (st.isDirectory()) {
      for (const name of fs.readdirSync(abs).sort()) {
        if (skip.has(name)) continue;
        walk(path.join(abs, name));
      }
    }
  }
  for (const entry of entries) {
    const abs = path.join(root, entry);
    if (!fs.existsSync(abs)) fail(`files entry not found: ${entry}`);
    walk(abs);
  }
  files.sort((a, b) => a.rel.localeCompare(b.rel));
  return files;
}

function octal(value, width) {
  return value.toString(8).padStart(width - 1, '0') + '\0';
}

function rawHeader(name, size, mtime) {
  const h = Buffer.alloc(512, 0);
  h.write(name, 0, 100, 'utf8');
  h.write(octal(0o644, 8), 100, 8, 'ascii');
  h.write(octal(0, 8), 108, 8, 'ascii');
  h.write(octal(0, 8), 116, 8, 'ascii');
  h.write(octal(size, 12), 124, 12, 'ascii');
  h.write(octal(mtime, 12), 136, 12, 'ascii');
  h.write('        ', 148, 8, 'ascii');
  h.write('0', 156, 1, 'ascii');
  h.write('ustar\0', 257, 6, 'ascii');
  h.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return h;
}

function entryHeader(fullName, size, mtime) {
  if (Buffer.byteLength(fullName) <= 100) return rawHeader(fullName, size, mtime);
  const cut = fullName.lastIndexOf('/', 155 + 99);
  if (cut > 0 && Buffer.byteLength(fullName.slice(0, cut)) <= 155 && Buffer.byteLength(fullName.slice(cut + 1)) <= 100) {
    const h = rawHeader(fullName.slice(cut + 1), size, mtime);
    h.write(fullName.slice(0, cut), 345, 155, 'utf8');
    return h;
  }
  // Too long even with the prefix field: PAX extended header carrying the path.
  const body = `path=${fullName}\n`;
  let n = Buffer.byteLength(body) + 2; // one digit + one space
  let rec;
  for (;;) {
    rec = `${n} ${body}`;
    const actual = Buffer.byteLength(rec);
    if (actual === n) break;
    n = actual;
  }
  const payload = Buffer.from(rec, 'utf8');
  const pax = Buffer.concat([rawHeader('PaxHeaders/' + path.posix.basename(fullName).slice(0, 60), payload.length, mtime), payload, Buffer.alloc((512 - (payload.length % 512)) % 512)]);
  return Buffer.concat([pax, rawHeader(path.posix.basename(fullName).slice(0, 100), size, mtime)]);
}

function buildTarball(files, prefix = 'package/') {
  const chunks = [];
  let unpackedSize = 0;
  for (const f of files) {
    const data = fs.readFileSync(f.abs);
    const st = fs.statSync(f.abs);
    const mtime = Math.floor(st.mtimeMs / 1000);
    const full = prefix + f.rel;
    chunks.push(entryHeader(full, data.length, mtime));
    chunks.push(data);
    const pad = (512 - (data.length % 512)) % 512;
    if (pad) chunks.push(Buffer.alloc(pad, 0));
    unpackedSize += data.length;
  }
  chunks.push(Buffer.alloc(1024, 0));
  return { tar: Buffer.concat(chunks), unpackedSize };
}

function verifyTarball(tarGz, expectedCount) {
  const tar = zlib.gunzipSync(tarGz);
  const names = [];
  let off = 0;
  while (off + 512 <= tar.length) {
    const name = tar.subarray(off, off + 100).toString('utf8').replace(/\0.*$/, '');
    if (!name) break;
    const size = parseInt(tar.subarray(off + 124, off + 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    const prefix = tar.subarray(off + 345, off + 500).toString('utf8').replace(/\0.*$/, '');
    if (!name.startsWith('PaxHeaders/')) names.push(prefix ? `${prefix}/${name}` : name);
    off += 512 + Math.ceil(size / 512) * 512;
  }
  if (names.length !== expectedCount) fail(`tarball self-check: expected ${expectedCount} entries, read ${names.length}`);
  if (!names.includes('package/package.json')) fail('tarball self-check: package/package.json missing');
  for (const n of names) if (!n.startsWith('package/')) fail(`tarball self-check: entry outside package/: ${n}`);
  return names;
}

function buildMetadata(pkg, readme, tgz, tarballUrl, integrity, shasum, fileCount, unpackedSize) {
  const version = pkg.version;
  const manifest = { ...pkg };
  delete manifest.devDependencies;
  manifest._id = `${pkg.name}@${version}`;
  manifest.dist = { integrity, shasum, tarball: tarballUrl, fileCount, unpackedSize };
  return {
    _id: pkg.name,
    name: pkg.name,
    description: pkg.description,
    'dist-tags': { latest: version },
    versions: { [version]: manifest },
    readme,
    readmeFilename: 'README.md',
    license: pkg.license,
    maintainers: [],
    _attachments: {
      [`${pkg.name}-${version}.tgz`]: {
        content_type: 'application/octet-stream',
        data: tgz.toString('base64'),
        length: tgz.length,
      },
    },
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  if (!pkg.name || !pkg.version) fail('package.json needs name and version');
  if (pkg.private) fail('package.json is marked private');

  const entries = ['package.json', ...(pkg.files || [])];
  const files = collectFiles(ROOT, entries);
  const { tar, unpackedSize } = buildTarball(files);
  const tgz = zlib.gzipSync(tar, { level: 9 });
  const names = verifyTarball(tgz, files.length);

  const outDir = path.resolve(ROOT, opts.out);
  fs.mkdirSync(outDir, { recursive: true });
  const tgzName = `${pkg.name}-${pkg.version}.tgz`;
  const tgzPath = path.join(outDir, tgzName);
  fs.writeFileSync(tgzPath, tgz);

  const shasum = crypto.createHash('sha1').update(tgz).digest('hex');
  const integrity = 'sha512-' + crypto.createHash('sha512').update(tgz).digest('base64');
  const base = opts.registry.replace(/\/+$/, '');
  const tarballUrl = `${base}/${pkg.name}/-/${tgzName}`;
  const readme = fs.existsSync(path.join(ROOT, 'README.md')) ? fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') : '';
  const metadata = buildMetadata(pkg, readme, tgz, tarballUrl, integrity, shasum, files.length, unpackedSize);
  metadata['dist-tags'] = { [opts.tag]: pkg.version };

  console.log(`package:   ${pkg.name}@${pkg.version} (tag: ${opts.tag})`);
  console.log(`tarball:   ${tgzPath}`);
  console.log(`size:      ${tgz.length} bytes gzip, ${unpackedSize} bytes unpacked, ${files.length} files`);
  console.log(`shasum:    ${shasum}`);
  console.log(`integrity: ${integrity}`);
  console.log('contents:');
  for (const f of files) console.log(`  package/${f.rel}  (${fs.statSync(f.abs).size} B)`);
  console.log(`tarball self-check: OK (${names.length} entries, all under package/)`);

  if (opts.dryRun) {
    const metaPath = path.join(outDir, `${pkg.name}-${pkg.version}.publish.json`);
    fs.writeFileSync(metaPath, JSON.stringify(metadata, null, 2));
    console.log(`metadata:  ${metaPath}`);
    console.log(`registry:  ${base} (PUT 目标，dry-run 未发送)`);
    console.log('dry-run: no network request was made. Re-run without --dry-run (and with NPM_TOKEN set) to publish.');
    return;
  }

  const token = process.env.NPM_TOKEN;
  if (!token) fail('NPM_TOKEN is not set. Create an npm access token (Automation or Publish type) and set NPM_TOKEN, or run with --dry-run.');
  const url = `${base}/${encodeURIComponent(pkg.name)}`;
  const headers = {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    accept: 'application/json',
  };
  if (opts.otp) headers['npm-otp'] = opts.otp;

  // A version that already exists on the registry must be merged with the existing packument.
  let existing = null;
  try {
    const g = await fetch(url, { headers: { accept: 'application/json' } });
    if (g.ok) existing = await g.json();
  } catch {
    // GET failure is not fatal: a brand-new package answers 404 anyway.
  }
  let body = metadata;
  if (existing && existing.versions) {
    if (existing.versions[pkg.version]) fail(`${pkg.name}@${pkg.version} already exists on the registry; bump version in package.json first`);
    body = {
      ...existing,
      ...metadata,
      versions: { ...existing.versions, [pkg.version]: metadata.versions[pkg.version] },
      'dist-tags': { ...(existing['dist-tags'] || {}), [opts.tag]: pkg.version },
      _attachments: { ...(existing._attachments || {}), ...metadata._attachments },
    };
    if (existing._rev) body._rev = existing._rev;
  }
  console.log(`PUT ${url} ...`);
  let res;
  try {
    res = await fetch(url, { method: 'PUT', headers, body: JSON.stringify(body) });
  } catch (err) {
    fail(`network error: ${err.message}`);
  }
  const responseText = await res.text();
  if (!res.ok) {
    console.error(`registry answered ${res.status} ${res.statusText}`);
    console.error(responseText.slice(0, 2000));
    process.exit(1);
  }
  console.log(`published: ${pkg.name}@${pkg.version} (HTTP ${res.status})`);
  console.log(`check: https://www.npmjs.com/package/${pkg.name}`);
  console.log(`try:   npx ${pkg.name} --help`);
}

main().catch((err) => fail(err && err.stack ? err.stack : String(err)));
