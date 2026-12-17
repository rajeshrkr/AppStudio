#!/usr/bin/env node
'use strict';

/**
 * CLI: generate an Expo project ZIP from a project JSON file (same shape the Studio export uses).
 * Usage: node bin/generate.js --input ../samples/demo-project.json --out ../generated-artifacts [--folder]
 */
const fs = require('fs');
const path = require('path');
const { generateProject, buildZip, GenerationError } = require('../src');

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const input = JSON.parse(fs.readFileSync(path.resolve(arg('input')), 'utf8'));
  const outDir = path.resolve(arg('out') || '.');
  fs.mkdirSync(outDir, { recursive: true });

  const result = generateProject(input);
  result.warnings.forEach((w) => console.warn(`warning: ${w}`));

  if (process.argv.includes('--folder')) {
    const root = path.join(outDir, result.fileName.replace(/\.zip$/, ''));
    fs.rmSync(root, { recursive: true, force: true });
    result.files.forEach((f) => {
      const target = path.join(root, f.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, f.content);
    });
    console.log(`Wrote folder ${root}`);
  }
  const zipPath = path.join(outDir, result.fileName);
  fs.writeFileSync(zipPath, await buildZip(result));
  console.log(`Wrote ${zipPath}\nchecksum ${result.checksum}\nfiles ${result.files.length}`);
}

main().catch((err) => {
  if (err instanceof GenerationError) {
    console.error(err.message);
    err.details.forEach((d) => console.error(`  ${d.field}: ${d.message}`));
  } else {
    console.error(err);
  }
  process.exit(1);
});
