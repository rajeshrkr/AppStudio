'use strict';

const JSZip = require('jszip');

/** Fixed timestamp so identical input produces a byte-identical ZIP (FR-GEN-001). */
const FIXED_DATE = new Date(Date.UTC(2000, 0, 1, 0, 0, 0));

async function buildZip(result, rootFolder) {
  const zip = new JSZip();
  const root = rootFolder || result.fileName.replace(/\.zip$/, '');
  result.files.forEach((f) => {
    zip.file(`${root}/${f.path}`, f.content, { date: FIXED_DATE, createFolders: false, unixPermissions: 0o644 });
  });
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 }, platform: 'UNIX' });
}

module.exports = { buildZip };
