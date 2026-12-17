'use strict';

/**
 * Hand-written Expo app (as a Project Manager would upload it) for the external-app tests.
 *   externalAppZip({ files, omit, top }) -> Buffer
 * files: extra / replaced files { 'path': text | object (JSON) }, omit: paths to leave out, top: top folder ('' = none).
 */
const JSZip = require('jszip');

const BASE = {
  'package.json': {
    name: 'field-sales',
    version: '1.4.0',
    main: 'expo-router/entry',
    dependencies: { expo: '~54.0.0', 'expo-router': '~6.0.0', react: '19.1.0', 'react-native': '0.81.4' },
  },
  'app.json': { expo: { name: 'Field Sales', slug: 'field-sales', version: '1.4.0', android: { package: 'com.acme.fieldsales' }, plugins: ['expo-router'] } },
  'eas.json': { cli: { version: '>= 16.0.0' }, build: { base: { distribution: 'internal' }, preview: { extends: 'base', android: { buildType: 'apk' } }, production: { android: { buildType: 'app-bundle' } } } },
  'app/index.jsx': "import { Text } from 'react-native';\nexport default function Home() {\n  return <Text>Field Sales</Text>;\n}\n",
  'package-lock.json': { name: 'field-sales', version: '1.4.0', lockfileVersion: 3, packages: { '': { name: 'field-sales' } } },
};

async function externalAppZip({ files = {}, omit = [], top = 'field-sales' } = {}) {
  const zip = new JSZip();
  const all = { ...BASE, ...files };
  Object.entries(all).forEach(([name, content]) => {
    if (omit.includes(name) || content === null) return;
    zip.file(top ? `${top}/${name}` : name, typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content, null, 2));
  });
  return zip.generateAsync({ type: 'nodebuffer' });
}

module.exports = { externalAppZip, BASE };
