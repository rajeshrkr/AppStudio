'use strict';

/**
 * Loads a dependency-free ES module from app-template (services/ or shared/) into the (CommonJS) generator,
 * so the validator uses exactly the code that runs in generated apps and in the Studio preview.
 * Only files without imports are supported; `export` keywords are removed and the exported
 * names are returned. The source is our own template file, never user input.
 */
const fs = require('fs');
const path = require('path');

const TEMPLATE_DIR = path.resolve(__dirname, '../../app-template');
const SERVICES_DIR = path.join(TEMPLATE_DIR, 'services');
const loaded = new Map();

function loadTemplateModule(fileName) {
  if (loaded.has(fileName)) return loaded.get(fileName);
  // "validation.js" is a services file; "shared/screenRules.js" is relative to app-template.
  const source = fs.readFileSync(fileName.includes('/') ? path.join(TEMPLATE_DIR, fileName) : path.join(SERVICES_DIR, fileName), 'utf8');
  if (/^\s*import\s/m.test(source)) throw new Error(`${fileName} must not import other modules to be shared with the generator.`);
  const names = [];
  const body = source.replace(/^export\s+(async\s+function|function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm, (_, kind, name) => {
    names.push(name);
    return `${kind} ${name}`;
  });

  const factory = new Function(`'use strict';\n${body}\nreturn { ${names.join(', ')} };`);
  const exports = Object.freeze(factory());
  loaded.set(fileName, exports);
  return exports;
}

module.exports = { loadTemplateModule };
