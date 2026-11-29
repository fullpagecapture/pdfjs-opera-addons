#!/usr/bin/env node
/*
 * End-to-end check of repack.mjs and json-readers.js.
 *
 *   node test/run.mjs <pdfjs-folder>
 *
 * The folder is the one your extension ships: pdf(.min).mjs,
 * pdf.worker(.min).mjs, cmaps/ and standard_fonts/. It is copied, never
 * changed. The copy is repacked, every converted file is decoded back and
 * compared with the original bytes, and headless Chrome draws a test page
 * (test/fonts-pdf.mjs) three ways:
 *
 *   original, pdf.js loading its own files   the baseline
 *   repacked, with json-readers.js           must draw the same
 *   repacked, without the readers            must lose the Japanese line
 *
 * Chrome is looked for in its usual place, or set CHROME=/path/to/chrome.
 */
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { tmpdir, platform } from 'node:os';
import { join, extname, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { repack, listFiles, DATA_TYPES } from '../repack.mjs';
import { fontsPdf } from './fonts-pdf.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const source = process.argv[2];
if (!source) {
  console.error('usage: node test/run.mjs <pdfjs-folder>');
  process.exit(2);
}
const top = readdirSync(source);
const main = ['pdf.min.mjs', 'pdf.mjs'].find((name) => top.includes(name));
const worker = ['pdf.worker.min.mjs', 'pdf.worker.mjs'].find((name) => top.includes(name));
if (!main || !worker || !top.includes('cmaps') || !top.includes('standard_fonts')) {
  console.error(`${source} must hold pdf(.min).mjs, pdf.worker(.min).mjs, cmaps/ and standard_fonts/`);
  process.exit(2);
}

const work = mkdtempSync(join(tmpdir(), 'pdfjs-opera-'));
const original = join(work, 'original');
const repacked = join(work, 'repacked');
cpSync(source, original, { recursive: true });
cpSync(source, repacked, { recursive: true });
const { left } = repack(repacked);
let failed = left.length > 0;

// Every converted file must decode to the bytes it came from.
let converted = 0;
for (const file of listFiles(original)) {
  const ext = extname(file).toLowerCase();
  if (!DATA_TYPES.includes(ext)) continue;
  const rel = relative(original, file);
  const json = join(repacked, rel.slice(0, -ext.length) + '.json');
  const back = Buffer.from(JSON.parse(readFileSync(json, 'utf8')), 'base64');
  if (!back.equals(readFileSync(file))) {
    console.log(`${rel}: the bytes differ after repacking`);
    failed = true;
  }
  converted++;
}
const size = (dir) => listFiles(dir).reduce((sum, file) => sum + statSync(file).size, 0);
console.log(`${converted} data files converted, each decodes to its original bytes.`);
console.log(`Files of other types left: ${left.length ? left.map((file) => relative(repacked, file)).join(', ') : 'none'}.`);
console.log(`Folder size: ${(size(original) / 1e6).toFixed(2)} MB before, ${(size(repacked) / 1e6).toFixed(2)} MB after.`);

writeFileSync(join(work, 'fonts.pdf'), fontsPdf());
cpSync(join(here, 'index.html'), join(work, 'index.html'));
cpSync(join(here, '..', 'json-readers.js'), join(work, 'json-readers.js'));

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.pdf': 'application/pdf',
};
let onResult = null;
const server = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/result') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      res.end();
      if (onResult) onResult(JSON.parse(body));
    });
    return;
  }
  const path = join(work, decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  const stat = statSync(path, { throwIfNoEntry: false });
  if (!path.startsWith(work + sep) || !stat || !stat.isFile()) {
    res.statusCode = 404;
    res.end();
    return;
  }
  res.setHeader('Content-Type', TYPES[extname(path)] || 'application/octet-stream');
  res.end(readFileSync(path));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const chrome = process.env.CHROME || {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
}[platform()] || 'google-chrome';

let profiles = 0;
function draw(folder, mainFile, workerFile, readers) {
  const url = `${origin}/index.html?pdfjs=/${folder}/&main=${mainFile}&worker=${workerFile}&readers=${readers ? 1 : 0}`;
  return new Promise((resolve) => {
    let result = null;
    const proc = spawn(chrome, [
      '--headless=new', '--use-mock-keychain', '--disable-gpu', '--no-first-run',
      '--no-default-browser-check', `--user-data-dir=${join(work, `profile-${profiles++}`)}`, url,
    ], { stdio: 'ignore' });
    const finish = (value) => {
      if (result) return;
      result = value;
      onResult = null;
      clearTimeout(timer);
      proc.kill();
    };
    const timer = setTimeout(() => finish({ error: 'no result within 60 s' }), 60000);
    onResult = finish;
    proc.on('error', (err) => { finish({ error: `cannot start Chrome at ${chrome}: ${err.message}` }); resolve(result); });
    proc.on('exit', () => resolve(result || { error: 'Chrome quit before the page reported' }));
  });
}

const js = (name) => name.replace(/\.mjs$/, '.js');
const drawsAll = (r) => r.squares > 0.7 && r.japanese > 0.12;
const runs = [
  ['original, pdf.js loading its own files', await draw('original', main, worker, false), drawsAll],
  ['repacked, with json-readers.js', await draw('repacked', js(main), js(worker), true), drawsAll],
  ['repacked, without the readers', await draw('repacked', js(main), js(worker), false), (r) => r.japanese < 0.05],
];
server.close();

console.log('\nShare of dark pixels: ZapfDingbats squares (> 0.7 when drawn from FoxitDingbats),');
console.log('Japanese line (> 0.12 when the CMap is read, about 0 when it is missing).\n');
for (const [name, result, expected] of runs) {
  const ok = !result.error && expected(result);
  if (!ok) failed = true;
  const numbers = result.error
    ? result.error
    : `squares ${result.squares.toFixed(2)}  japanese ${result.japanese.toFixed(2)}`;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name.padEnd(40)} ${numbers}`);
}
rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
process.exitCode = failed ? 1 : 0;
