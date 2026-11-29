#!/usr/bin/env node
/*
 * Repack a pdf.js folder for addons.opera.com.
 *
 *   node repack.mjs <pdfjs-folder> [--dry-run]
 *
 * addons.opera.com refuses a package holding a file type it does not know,
 * for example "Invalid type on file: lib/pdfjs/standard_fonts/FoxitDingbats.pfb".
 * This changes the folder in place, so run it on the copy that goes into
 * your extension package, never on node_modules:
 *
 *   .bcmap .pfb .ttf .otf   become .json files holding the bytes as one base64 string
 *   .mjs                    renamed to .js, the bytes stay as released
 *   .map                    removed, a store package does not need source maps
 *   no extension            renamed to .txt (LICENSE, LICENSE_FOXIT, ...)
 *
 * The run fails if a file of any other type than .js, .json, .txt, .html,
 * .css, .png or .svg is left. The page reads the .json files through
 * json-readers.js.
 */
import { readdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, statSync, realpathSync } from 'node:fs';
import { join, extname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DATA_TYPES = ['.bcmap', '.pfb', '.ttf', '.otf'];
export const KEPT_TYPES = ['.js', '.json', '.txt', '.html', '.css', '.png', '.svg'];

// Every file under dir, sorted. Hidden files (.DS_Store and the like) are
// left alone: keep them out of the zip you upload.
export function listFiles(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) listFiles(path, out);
    else out.push(path);
  }
  return out;
}

function stepFor(file) {
  const ext = extname(file).toLowerCase();
  if (DATA_TYPES.includes(ext)) return { action: 'json', to: file.slice(0, -ext.length) + '.json' };
  if (ext === '.mjs') return { action: 'rename', to: file.slice(0, -ext.length) + '.js' };
  if (ext === '.map') return { action: 'remove' };
  if (ext === '') return { action: 'rename', to: file + '.txt' };
  return null;
}

export function repack(dir, { dryRun = false } = {}) {
  const root = resolve(dir);
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${dir} is not a folder`);
  const files = listFiles(root);
  const steps = files.map((file) => ({ file, ...stepFor(file) })).filter((step) => step.action);

  // Two files must never end up under one name, as FoxitSerif.pfb and
  // FoxitSerif.ttf would. Nothing is changed when that happens.
  const moved = new Set(steps.map((step) => step.file));
  const names = new Set(files.filter((file) => !moved.has(file)));
  for (const step of steps) {
    if (!step.to) continue;
    if (names.has(step.to)) throw new Error(`${relative(root, step.to)} would be written twice, nothing was changed`);
    names.add(step.to);
  }

  if (!dryRun) {
    for (const step of steps) {
      if (step.action === 'json') {
        writeFileSync(step.to, JSON.stringify(readFileSync(step.file).toString('base64')));
        unlinkSync(step.file);
      } else if (step.action === 'rename') {
        renameSync(step.file, step.to);
      } else {
        unlinkSync(step.file);
      }
    }
  }
  const after = dryRun ? [...names].sort() : listFiles(root);
  const left = after.filter((file) => !KEPT_TYPES.includes(extname(file).toLowerCase()));
  return { root, steps, left };
}

function main(args) {
  const dryRun = args.includes('--dry-run');
  const dirs = args.filter((arg) => !arg.startsWith('--'));
  if (dirs.length !== 1) {
    console.error('usage: node repack.mjs <pdfjs-folder> [--dry-run]');
    return 2;
  }
  const { root, steps, left } = repack(dirs[0], { dryRun });
  const count = (action, one, many) => {
    const n = steps.filter((step) => step.action === action).length;
    return `${n} ${n === 1 ? one : many}`;
  };
  console.log(`${dryRun ? 'Would repack' : 'Repacked'} ${root}: `
    + `${count('json', 'data file', 'data files')} to .json, ${count('rename', 'file', 'files')} renamed, `
    + `${count('remove', 'source map', 'source maps')} removed.`);
  if (left.length) {
    console.error('Files of other types are left, and addons.opera.com may refuse them:');
    for (const file of left) console.error(`  ${relative(root, file)}`);
    return 1;
  }
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
