import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = path.dirname(fileURLToPath(import.meta.url));
const API_TARGET = process.env.STUDIO_API_TARGET || 'http://localhost:4000';

/**
 * The Studio canvas renders the SAME React Native component source that ships in generated apps
 * (generator/app-template), through react-native-web. The component catalog is shared the same way.
 */
/**
 * Generated apps get a per-project services/icons.js (only the icons they use). In the Studio, the shared
 * components' `../services/icons` import resolves to the full Bootstrap Icons set instead.
 */
const studioIcons = {
  name: 'rnlcs-studio-icons',
  enforce: 'pre',
  resolveId(source, importer) {
    if (source === '../services/icons' && importer && /\/generator\/app-template\/components\//.test(importer.replace(/\\/g, '/').split('?')[0])) {
      return path.resolve(here, 'src/features/screenDesigner/canvas/studioIcons.js');
    }
    return null;
  },
};

export default defineConfig({
  plugins: [studioIcons, react()],
  // Expo's API client is reused in the browser preview. Vite replaces only these
  // compile-time Expo environment references; do not expose Node process or secrets.
  define: {
    'process.env.EXPO_PUBLIC_APP_ENV': JSON.stringify('development'),
    'process.env.EXPO_PUBLIC_API_BASE_URL': JSON.stringify(''),
    'process.env.EXPO_PUBLIC_GATEWAY_BASE_URL': JSON.stringify(''),
  },
  resolve: {
    alias: [
      // Use DOM SVG primitives in the Studio preview; keep native SVG in generated Expo apps.
      { find: /^react-native-svg$/, replacement: path.resolve(here, 'src/shared/stubs/reactNativeSvgWeb.jsx') },
      { find: /^react-native$/, replacement: 'react-native-web' },
      // react-native-svg's web build asks for React Native's asset registry; react-native-web provides the same API.
      { find: '@react-native/assets-registry/registry', replacement: 'react-native-web/dist/modules/AssetRegistry' },
      // App Theme (Increment 79): app components import '../theme/theme'; in the Studio it follows the viewed project.
      { find: /^\.\.\/theme\/theme$/, replacement: path.resolve(here, 'src/shared/stubs/previewTheme.js') },
      { find: '@app-template/theme/theme', replacement: path.resolve(here, 'src/shared/stubs/previewTheme.js') },
      { find: '@app-template', replacement: path.resolve(here, '../generator/app-template') },
      // The app's API client reads app.json through expo-constants; inside the Studio it has no config.
      { find: /^expo-constants$/, replacement: path.resolve(here, 'src/shared/stubs/expoConstants.js') },
      { find: /^expo-secure-store$/, replacement: path.resolve(here, 'src/shared/stubs/expoSecureStore.js') },
      { find: '@catalog', replacement: path.resolve(here, '../generator/src/catalog') },
    ],
    // Files outside /studio (app-template) must use the Studio's single copy of these packages.
    dedupe: ['react', 'react-dom', 'react-native-web'],
    extensions: ['.web.js', '.web.jsx', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
  },
  optimizeDeps: { include: ['react-native-web'], exclude: ['react-native-svg'] },
  server: {
    port: 5173,
    fs: { allow: [path.resolve(here, '..')] },
    proxy: { '/api': { target: API_TARGET, changeOrigin: true } },
  },
  preview: {
    port: 4173,
    proxy: { '/api': { target: API_TARGET, changeOrigin: true } },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.js'],
    // *.node.test.js files use Node's own test runner (node --test), not Vitest.
    exclude: ['src/**/*.node.test.js', 'node_modules/**'],
  },
});
