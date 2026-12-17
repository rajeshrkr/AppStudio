'use strict';

/**
 * Deterministic Design JSON -> Expo Router project generator (FR-GEN-001..005).
 *
 * input = {
 *   project: { projectId, projectName, currentVersion, appDisplayName, expoSlug, androidPackage,
 *              apiBaseUrlDev, apiBaseUrlTest, themePrimaryColor },
 *   screens: [{ screenId, screenName, status, designVersionNo, design }]
 * }
 * Returns { files: [{ path, content }], manifest, checksum, warnings }. Throws GenerationError with details.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  GENERATOR_VERSION,
  EXPO_DEPENDENCIES,
  OPTIONAL_DEPENDENCIES,
  ASSET_DEPENDENCIES,
  EXPO_BUILD_PROPERTIES_VERSION,
  EXPO_SDK,
  ANDROID_PACKAGE_PATTERN,
  EXPO_SLUG_PATTERN,
} = require('../constants');
const { validateDesign, validateProjectDesigns } = require('../validation/designValidator');
const { findSecret } = require('../validation/secretScanner');
const { validateGatewayBindings, gatewayOperationKeys } = require('../validation/gatewayBindings');
const { GenerationError, stableJson, q, toKebab } = require('./codeUtils');
const { generateScreenFiles, generationSupportIssues } = require('./screenGenerator');
const { iconPaths, normalizeIconName } = require('./iconData');
const { normalizeLocationPolicy, validateLocationPolicy, usesLocationRuntime } = require('../validation/locationPolicy');
const { loadTemplateModule } = require('../shared/templateModule');
const { buildTheme } = loadTemplateModule('appTheme.js');
const { normalizeAppVariables, appVariableErrors, initialAppValues } = loadTemplateModule('appVariables.js');
const { customizationFor } = loadTemplateModule('shared/componentCustomization.js');
const { RN_COMPONENT } = loadTemplateModule('shared/screenRules.js');
const { resourceUses, isResourceRef, resourceKeyOf, RESOURCE_KEY, assetKind, assetExt } = loadTemplateModule('shared/resourceRefs.js');
const { PLUGINS, PLUGIN_KEYS, pluginUses, pluginSetting } = loadTemplateModule('shared/pluginCatalog.js');

/**
 * Project assets (Project Resources) the screens and the landing logo use: [{ key, data: Buffer, category, width,
 * height }] from input.resources (the Studio server reads the WebP files). A missing asset stops the generation.
 */
function projectAssets(input, candidates, errors) {
  const available = new Map((input.resources || []).filter((r) => r && RESOURCE_KEY.test(String(r.key))).map((r) => [r.key, r]));
  const used = new Map();
  const wrongKind = [];
  candidates.forEach((s) =>
    resourceUses(s.design).forEach((u) => {
      if (!used.has(u.key)) used.set(u.key, { field: `/screens/${s.screenId}${u.pointer}`, screen: s.screenName });
      // An Animation plays a Lottie asset; pictures (Image, background) cannot be Lottie.
      const r = available.get(u.key);
      if (r && (u.type === 'Animation') !== (assetKind(r.category) === 'lottie'))
        wrongKind.push({ field: `/screens/${s.screenId}${u.pointer}`, message: u.type === 'Animation' ? `${s.screenName}: "${u.key}" is not a Lottie animation. Choose an asset of the category Animation (Lottie).` : `${s.screenName}: "${u.key}" is a Lottie animation. Show it with the Animation component.` });
    }),
  );
  wrongKind.forEach((e) => errors.push(e));
  (input.screens || []).forEach((s) => {
    const logo = s.landingConfig && s.landingConfig.logoUri;
    if (s.isAppStartScreen && s.status !== 'Inactive' && isResourceRef(logo) && !used.has(resourceKeyOf(logo))) used.set(resourceKeyOf(logo), { field: `/screens/${s.screenId}/landingConfig/logoUri`, screen: s.screenName });
  });
  const out = [];
  [...used.keys()].sort().forEach((key) => {
    const r = available.get(key);
    if (!r || !r.data) {
      const where = used.get(key);
      errors.push({ field: where.field, message: `${where.screen}: the picture "${key}" is not in Project Resources. Ask the Project Manager to upload it, or choose another.` });
      return;
    }
    out.push({ key, category: r.category, kind: assetKind(r.category), ext: assetExt(r.category), width: r.width, height: r.height, data: Buffer.isBuffer(r.data) ? r.data : Buffer.from(String(r.data), 'base64') });
  });
  return out;
}

/** services/resources.js of the app: one require() per packaged asset. */
/**
 * app.json of each plugin: `entry` (its config plugin with the project's permission messages) and `blocked` (Android
 * permissions it would add that the app does not need; some packages add theirs even without an entry).
 * Image Picker: the camera message only when a screen takes photos; no microphone (RECORD_AUDIO).
 */
const PLUGIN_APP_CONFIG = {
  imagePicker: (pl) => ({
    entry: [
      'expo-image-picker',
      {
        photosPermission: pluginSetting('imagePicker', pl.settings, 'photosPermission'),
        cameraPermission: pl.methods.includes('takePhoto') ? pluginSetting('imagePicker', pl.settings, 'cameraPermission') : false,
        microphonePermission: false,
      },
    ],
  }),
  gallery: (pl) => ({
    entry: [
      'expo-media-library',
      {
        photosPermission: pluginSetting('gallery', pl.settings, 'savePhotosPermission'),
        savePhotosPermission: pluginSetting('gallery', pl.settings, 'savePhotosPermission'),
        isAccessMediaLocationEnabled: false,
        granularPermissions: ['photo'],
      },
    ],
    blocked: ['android.permission.ACCESS_MEDIA_LOCATION', 'android.permission.READ_MEDIA_AUDIO', 'android.permission.READ_MEDIA_VIDEO'],
  }),
  // Only the chosen contact is read: no WRITE_CONTACTS.
  contacts: (pl) => ({ entry: ['expo-contacts', { contactsPermission: pluginSetting('contacts', pl.settings, 'contactsPermission') }], blocked: ['android.permission.WRITE_CONTACTS'] }),
  biometrics: (pl) => ({ entry: ['expo-local-authentication', { faceIDPermission: pluginSetting('biometrics', pl.settings, 'faceIDPermission') }] }),
  // Prevent capture uses a window flag; the screenshot listener's media permission is not needed.
  screenProtect: () => ({ blocked: ['android.permission.READ_MEDIA_IMAGES'] }),
  // The system "add event" screen needs no calendar permission (Expo would add both otherwise).
  calendar: () => ({ blocked: ['android.permission.READ_CALENDAR', 'android.permission.WRITE_CALENDAR'] }),
  // App brightness only: the system setting permission is not needed.
  keepAwake: () => ({ blocked: ['android.permission.WRITE_SETTINGS'] }),
};

/** Helper files in services/plugins/ and the plugins that use them. */
const PLUGIN_HELPER_FILES = { dateValue: ['calendar'] };

/** Android permissions a used plugin really needs (never blocked because of another plugin). */
const PLUGIN_NEEDS = {
  gallery: ['android.permission.READ_MEDIA_IMAGES'],
  contacts: ['android.permission.READ_CONTACTS'],
};

/**
 * Plugins the screens call, checked against the ones the project turned on (input.plugins: [{ key, settings }]).
 * Returns [{ key, methods, settings }] sorted by key.
 */
function projectPlugins(input, candidates, errors) {
  const enabled = new Map((Array.isArray(input.plugins) ? input.plugins : []).filter((p) => p && PLUGIN_KEYS.includes(p.key)).map((p) => [p.key, p.settings || {}]));
  const used = new Map();
  candidates.forEach((s) =>
    pluginUses(s.design).forEach((u) => {
      if (!PLUGINS[u.plugin]) return; // reported by the design validator
      if (!enabled.has(u.plugin)) {
        errors.push({ field: `/screens/${s.screenId}${u.pointer}`, message: `${s.screenName}: the plugin "${PLUGINS[u.plugin].label}" is not turned on for this project (Data > Plugins).` });
        return;
      }
      if (!used.has(u.plugin)) used.set(u.plugin, new Set());
      used.get(u.plugin).add(u.method);
    }),
  );
  return [...used].sort(([a], [b]) => a.localeCompare(b)).map(([key, methods]) => ({ key, methods: [...methods].sort(), settings: enabled.get(key) }));
}

const URL_OK = /^https?:\/\/[^\s/?#@]+(:\d+)?(\/[^\s?#]*)?(\?[^\s#]*)?$/;
const PROCEDURE_KEY = /^\d+:([A-Za-z_][A-Za-z0-9_]{0,127})\.([A-Za-z_][A-Za-z0-9_]{0,127})$/;

/**
 * Generic API called directly by the app (Project > Execution Mode: Generic API, apps connect "Directly"):
 * addresses per environment, the mapping, and the procedures the screens call (only allowed project procedures).
 */
function directApiSettings(direct, gatewayKeys, appLogin, errors) {
  const urls = {};
  ['development', 'testing', 'production'].forEach((env) => {
    const u = direct.urls && typeof direct.urls[env] === 'string' ? direct.urls[env].trim() : '';
    if (!u) {
      urls[env] = null;
      return;
    }
    if (!URL_OK.test(u)) errors.push({ field: `/directApi/urls/${env}`, message: `The Generic API URL for ${env} must be http(s)://host[:port]/path.` });
    else if (env === 'production' && !u.startsWith('https://')) errors.push({ field: '/directApi/urls/production', message: 'The production Generic API URL must use https.' });
    urls[env] = u;
  });
  if (!urls.development && !urls.testing && !urls.production)
    errors.push({ field: '/directApi/urls', message: 'Apps call the Generic API directly, but no Generic API URL is set (Project > Execution Mode).' });
  const contract = direct.contract || {};
  const keys = [...gatewayKeys, ...(appLogin && appLogin.tokenOperationKey ? [appLogin.tokenOperationKey] : [])];
  const procedures = {};
  keys.forEach((key) => {
    const m = PROCEDURE_KEY.exec(key);
    if (!m) errors.push({ field: '/directApi', message: `"${key}" is not an allowed stored procedure; only those can be called directly.` });
    else procedures[key] = { schema: m[1], procedure: m[2] };
  });
  if (contract.userTokenHeader && !appLogin)
    errors.push({ field: '/directApi/contract/userTokenHeader', message: `The Generic API needs each user's token ("${contract.userTokenHeader}"), but the project has no App sign-in.` });
  if (contract.userTokenHeader && appLogin && !appLogin.tokenColumn)
    errors.push({ field: '/appLogin/tokenColumn', message: `The Generic API needs each user's token ("${contract.userTokenHeader}"): set the token column in Project > Execution Mode > App sign-in.` });
  return {
    urls,
    contract: {
      method: contract.method || 'POST',
      procedureField: contract.procedureField || 'procedureName',
      includeSchema: contract.includeSchema !== false,
      parametersField: contract.parametersField || 'parameters',
      parametersStyle: contract.parametersStyle === 'array' ? 'array' : 'object',
      arrayNameField: contract.arrayNameField || 'name',
      arrayValueField: contract.arrayValueField || 'value',
      parameterPrefix: contract.parameterPrefix === '@' ? '@' : '',
      extraFields: contract.extraFields || {},
      userTokenHeader: contract.userTokenHeader || '',
      response: contract.response || {},
    },
    procedures,
  };
}

/** App sign-in details the app needs to run the login itself (direct calls). */
const directLogin = (a) => ({
  operationKey: a.operationKey,
  sessionHours: a.sessionHours || 8,
  userIdColumn: a.userIdColumn || 'UserID',
  tokenColumn: a.tokenColumn || '',
  tokenOperationKey: a.tokenOperationKey || '',
  userIdParameter: a.userIdParameter || 'UserID',
  deviceIdParameter: typeof a.deviceIdParameter === 'string' ? a.deviceIdParameter : 'DeviceID',
});

/** DIRECT_API.md: what the company Generic API must check, because no Studio server stands in between. */
function directApiDoc(d, appLogin) {
  const list = [...new Set(Object.values(d.procedures).map((p) => `${p.schema}.${p.procedure}`))].sort();
  const login = appLogin ? directLogin(appLogin) : null;
  const env = Object.entries(d.urls).filter(([, u]) => u).map(([k, u]) => `| ${k} | ${u} |`).join('\n');
  return `# Direct Generic API calls

This app calls the company Generic API **directly** (Project > Execution Mode: Generic API, apps connect "Directly").
No Studio server stands in between at run time, so **the Generic API must do the checks the Studio server would do.**
The app holds no shared key or other secret, because anything inside an APK can be read by whoever has the APK.

| Environment | Generic API |
|---|---|
${env}

Request: \`${d.contract.method}\` JSON \`{ "${d.contract.procedureField}": "${d.contract.includeSchema ? 'schema.' : ''}Procedure", "${d.contract.parametersField}": { ... } }\`${Object.keys(d.contract.extraFields).length ? ` plus ${Object.keys(d.contract.extraFields).map((k) => `"${k}"`).join(', ')}` : ''}.

## The Generic API must

1. **Run only these procedures** (anything else: refuse). A changed or copied app can send any procedure name.
${list.map((p) => `   - \`${p}\``).join('\n')}
${
  login
    ? `2. **Know who is calling.** ${d.contract.userTokenHeader ? `Every call after sign-in carries the user's own token in the \`${d.contract.userTokenHeader}\` header (from the login column \`${login.tokenColumn}\`${login.tokenOperationKey ? ' or the token procedure' : ''}). Check it, and use the user it belongs to.` : '**There is no per-user token**: set one up (Execution Mode > Per-user token header, App sign-in > token column), otherwise the API cannot tell who is calling.'}
3. **Do not trust \`@${login.userIdParameter}\`** sent by the app: it can be changed. Use the user of the token, or refuse when they differ.${login.deviceIdParameter ? ` \`@${login.deviceIdParameter}\` is a per-install ID chosen by the app: use it for logs, not for security.` : ''}
4. The sign-in procedure (\`${login.operationKey.replace(/^\d+:/, '')}\`) is the only one called without a user token: limit attempts (e.g. 5 a minute per user and per IP).`
    : '2. **The app has no sign-in**: every procedure above can be called by anyone who has the address. Make sure they only return data that may be public.'
}
${login ? 5 : 3}. Use **https** outside the office network, set time and size limits, and keep its own log (the Studio App Monitor does not see these calls).

Session on the phone: after a successful sign-in the app keeps the user ID${d.contract.userTokenHeader ? ' and token' : ''} in secure storage for ${login ? login.sessionHours : 0} hours; signing out clears it.
`;
}

/** services/plugins.js: only the adapters of the plugins the screens call. */
function pluginsFile(plugins) {
  const imports = plugins.map((p) => `import * as ${p.key} from './plugins/${p.key}';`);
  return `/**
 * Plugins the app calls ("Call plugin" steps), generated from Data > Plugins: ${plugins.length ? plugins.map((p) => p.key).join(', ') : 'none'}.
 */
${imports.length ? `${imports.join('\n')}\n\n` : ''}export const PLUGIN_ADAPTERS = { ${plugins.map((p) => p.key).join(', ')} };

export async function callPlugin(plugin, method, inputs) {
  const adapter = PLUGIN_ADAPTERS[plugin];
  if (!adapter || typeof adapter[method] !== 'function') throw new Error(\`The plugin "\${plugin}" is not part of this app.\`);
  return adapter[method](inputs || {});
}
`;
}

/** services/animatedImage.jsx when the app has animated pictures. */
const ANIMATED_IMAGE_EXPO = `/**
 * Animated pictures (animated WebP from Project Resources) play with expo-image on Android and iOS (generated).
 */
import { Image } from 'expo-image';

export default function AnimatedImage({ source, resizeMode = 'cover', style, accessibilityLabel, onError }) {
  return <Image source={source} contentFit={resizeMode === 'stretch' ? 'fill' : resizeMode === 'center' ? 'none' : resizeMode} autoplay style={style} accessibilityLabel={accessibilityLabel} onError={onError} />;
}
`;

function resourcesFile(assets) {
  const lines = assets.map((a) => `  ${a.key}: require('../assets/resources/${a.key}.${a.ext || 'webp'}'),`);
  const kinds = assets.filter((a) => a.kind && a.kind !== 'image').map((a) => `  ${a.key}: '${a.kind}',`);
  return `/**
 * Project assets (Project Resources) the screens use, packaged with the app (generated - change them in Project
 * Resources). A design names an asset as "resource:<key>".
 */
export const RESOURCES = {${lines.length ? `\n${lines.join('\n')}\n` : ''}};

/** Moving assets: 'animated' (animated WebP) or 'lottie' (Lottie JSON); others are still pictures. */
export const KINDS = {${kinds.length ? `\n${kinds.join('\n')}\n` : ''}};

export const resourceKind = (key) => KINDS[key] || 'image';

/** Image source of an asset, or null when the app has no such asset. */
export function resourceSource(key) {
  return Object.prototype.hasOwnProperty.call(RESOURCES, key) ? RESOURCES[key] : null;
}

/** Re-render when assets change (only in the Studio). */
export const useResourceVersion = () => 0;
`;
}

/**
 * Component code edited in the component library (customization.source), for the components the screens use:
 * Map(file path -> { source, type, masterComponentIds }). Two different codes for one file stop the generation.
 */
function editedComponentSources(designs, customizations, errors) {
  const out = new Map();
  const visit = (list) =>
    (list || []).forEach((node) => {
      const custom = customizationFor(customizations, node);
      if (custom && typeof custom.source === 'string' && custom.source.trim()) {
        const file = `components/${RN_COMPONENT[node.type] || node.type}.jsx`;
        const seen = out.get(file);
        if (!seen) out.set(file, { source: custom.source, type: node.type, masterComponentIds: new Set([node.masterComponentId]) });
        else if (seen.source !== custom.source)
          errors.push({ field: `/components/${node.type}`, message: `Two library versions of ${node.type} with different edited code are used in this project. Use one version of the component in every screen.` });
        else seen.masterComponentIds.add(node.masterComponentId);
      }
      visit(node.children);
      Object.values(node.slots || {}).forEach(visit);
    });
  designs.forEach((d) => visit(d.components));
  return out;
}

const GENERATOR_ROOT = path.resolve(__dirname, '../..');
/** Reusable app source shared with the Studio canvas. theme/ is regenerated per project. */
const APP_TEMPLATE_DIR = path.join(GENERATOR_ROOT, 'app-template');
const COPIED_TEMPLATE_FOLDERS = ['components', 'services'];
/** Components that need a native library: copied (with the library) only into projects that use them. */
const NATIVE_COMPONENT_FILES = {
  DatePicker: ['components/DatePicker.jsx', 'components/DatePicker.web.jsx'],
  FileUpload: ['components/FileUpload.jsx', 'components/FileUpload.web.jsx', 'components/FileUploadView.jsx'],
  LocationCapture: ['components/LocationCapture.jsx', 'components/LocationCapture.web.jsx', 'components/LocationCaptureView.jsx'],
  Map: ['components/MapView.jsx', 'services/mapGeo.js'],
  Animation: ['components/Animation.jsx'],
};
/** Studio-only twins (canvas / Preview in the browser): never copied into apps. */
// Studio-only files (twins for the browser, the Name field's rule): never copied into apps.
const STUDIO_ONLY_FILES = ['components/MapView.web.jsx', 'components/useInsets.web.js', 'services/appLogStore.web.js', 'services/resources.web.js', 'services/plugins.web.js', 'services/animatedImage.web.jsx', 'components/Animation.web.jsx', 'shared/resourceRefs.js', 'shared/componentNameRules.js'];
/** Location & Tracking runtime files: copied only when the project's location policy is on (Increment 76). */
const LOCATION_SERVICE_FILES = ['services/locationService.js'];
const LOCATION_GATE_FILES = ['components/LocationGate.jsx'];
/** Expo SDK 58 versions (expo@58.0.17 bundledNativeModules.json): tracking needs a background task and a point buffer. */
const TRACKING_DEPENDENCIES = { 'expo-task-manager': '~58.0.12', '@react-native-async-storage/async-storage': '2.2.0' };
const MANIFEST_PATH = 'mobilecode.manifest.json';
const DEFAULT_PRIMARY = '#1a5fd0';

function readStaticTree(dir, prefix) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name);
    const rel = prefix ? `${prefix}/${d.name}` : d.name;
    return d.isDirectory() ? readStaticTree(full, rel) : [{ path: rel, content: fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n') }];
  });
}


function resolveSettings(project, warnings, errors) {
  const slug = project.expoSlug || toKebab(project.projectName);
  if (!project.expoSlug) warnings.push(`Expo slug not set; using "${slug}".`);
  if (!EXPO_SLUG_PATTERN.test(slug)) errors.push({ field: '/project/expoSlug', message: 'Expo slug must be lowercase letters, digits and hyphens.' });

  const androidPackage = project.androidPackage || `com.mobilecode.${slug.replace(/-/g, '')}`;
  if (!project.androidPackage) warnings.push(`Android package not set; using "${androidPackage}". Set a permanent package before distributing the APK.`);
  if (!ANDROID_PACKAGE_PATTERN.test(androidPackage))
    errors.push({ field: '/project/androidPackage', message: 'Android package must be reverse-domain, e.g. com.company.app.' });

  const primary = project.themePrimaryColor || DEFAULT_PRIMARY;
  if (!/^#[0-9a-fA-F]{6}$/.test(primary)) errors.push({ field: '/project/themePrimaryColor', message: 'Theme colour must be #RRGGBB.' });

  const urls = { development: project.apiBaseUrlDev || null, testing: project.apiBaseUrlTest || null, production: project.apiBaseUrlProd || null };
  Object.entries(urls).forEach(([env, url]) => {
    if (env === 'production' && url && !url.startsWith('https://')) errors.push({ field: '/project/apiBaseUrlProd', message: 'Production API must use HTTPS.' });
    if (url && !/^https?:\/\/[^\s/?#@]+(:\d+)?(\/[^\s?#]*)?$/.test(url))
      errors.push({
        field: `/project/apiBaseUrl${env === 'development' ? 'Dev' : env === 'testing' ? 'Test' : 'Prod'}`,
        message: 'Base URL must be http(s)://host[:port][/path] without credentials or query.',
      });
  });

  return {
    displayName: project.appDisplayName || project.projectName,
    slug,
    androidPackage,
    primary: primary.toLowerCase(),
    urls,
    usesCleartext: Object.values(urls).some((u) => u && u.startsWith('http://')),
    version: project.currentVersion || '0.1.0',
  };
}

/** Component types used anywhere in the project. */
const usedTypes = (models) => new Set(models.flatMap((m) => m.components.map((c) => c.type)));

function projectFiles(input, settings, models, warnings) {
  const landing = (input.screens || []).find(s => s.isAppStartScreen && s.screenType === 'AnimatedLanding' && s.status !== 'Inactive');
  const initial = models.find((m) => m.design.screen.isInitial === true);
  const landingConfig = landing?.landingConfig || null;
  // Landing logo: a project asset (still, animated or Lottie), packaged with the app.
  const logoKey = landingConfig && isResourceRef(landingConfig.logoUri) ? resourceKeyOf(landingConfig.logoUri) : null;
  const logoAsset = logoKey ? (settings.assets || []).find((a) => a.key === logoKey) || null : null;
  const findTarget = (id) => {
    const screen = (input.screens || []).find(s => Number(s.screenId) === Number(id) && s.status === 'Active' && s.screenType !== 'AnimatedLanding');
    return screen ? models.find(m => Number(m.entry.screenId) === Number(screen.screenId)) : null;
  };
  const isAuthLanding = landingConfig?.navigationMode === 'auth';
  // App sign-in (Increment 90): the login screen is the one that runs the project's login call.
  const appLogin = input.appLogin && typeof input.appLogin.operationKey === 'string' ? input.appLogin : null;
  const loginScreenModel = appLogin ? models.find((m) => (m.design.dataSources || []).some((d) => d.operationId === appLogin.operationKey)) || initial : null;
  const targetModel = landingConfig && !isAuthLanding ? findTarget(landingConfig.nextScreenId) : null;
  const loginModel = isAuthLanding ? findTarget(landingConfig.loginScreenId) : null;
  const dashboardModel = isAuthLanding ? findTarget(landingConfig.dashboardScreenId) : null;
  if (landingConfig && !isAuthLanding && !targetModel) throw new GenerationError('Animated landing must specify a valid next screen with a saved design.', [{ field: `/screens/${landing.screenId}/landingConfig/nextScreenId`, message: 'Choose an active screen with a saved design.' }]);
  if (isAuthLanding && (!loginModel || !dashboardModel || loginModel.routeName === dashboardModel.routeName)) throw new GenerationError('Conditional landing requires distinct, active Login and Dashboard screens with saved designs.', [{ field: `/screens/${landing.screenId}/landingConfig`, message: 'Choose valid Login and Dashboard screens.' }]);
  if (landingConfig && (!Number.isFinite(Number(landingConfig.durationSeconds)) || Number(landingConfig.durationSeconds) < 1 || Number(landingConfig.durationSeconds) > 10)) throw new GenerationError('Invalid landing duration.', [{ field: `/screens/${landing.screenId}/landingConfig/durationSeconds`, message: 'Duration must be between 1 and 10 seconds.' }]);
  const used = usedTypes(models);
  const dependencies = { ...EXPO_DEPENDENCIES };
  dependencies['expo-secure-store'] = '~58.0.2';
  Object.entries(OPTIONAL_DEPENDENCIES).forEach(([type, deps]) => {
    if (used.has(type)) Object.assign(dependencies, deps);
  });
  // Moving assets: animated WebP plays with expo-image, a Lottie landing logo needs lottie-react-native.
  const assetKinds = new Set((settings.assets || []).map((a) => a.kind));
  if (assetKinds.has('animated')) Object.assign(dependencies, ASSET_DEPENDENCIES.animated);
  if (assetKinds.has('lottie')) Object.assign(dependencies, ASSET_DEPENDENCIES.lottie);
  const device = input.project.deviceSettings || {};
  const allowed = device.permissions || {};
  const reasons = device.reasons || {};
  const permissionText = (key, fallback) => String(reasons[key] || fallback).slice(0,240);
  const required = {
    BarcodeScan: 'camera',
    QRCodeScanner: 'camera',
    BarcodeReader: 'camera',
    LocationCapture: 'location',
  };
  // Map with "Show my location" asks for the location permission.
  const mapsShowUser = models.some((m) => m.components.some((c) => c.type === 'Map' && c.props && c.props.showUserLocation === true));
  if (mapsShowUser && !allowed.location) warnings.push('Map shows the user location: enable the location permission in Project > App Settings.');
  for (const [type, permission] of Object.entries(required)) {
    if (used.has(type) && !allowed[permission]) warnings.push(`${type} requires ${permission} permission: enable it in Project > App Settings.`);
  }
  const plugins = ['expo-router'];
  if (used.has('BarcodeScan')) {
    plugins.push(['expo-camera', { cameraPermission: permissionText('camera','Allow $(PRODUCT_NAME) to scan QR and barcodes.'), recordAudioAndroid: false }]);
  }
  if (used.has('FileUpload') || allowed.gallery) {
    plugins.push(['expo-image-picker', { photosPermission: permissionText('gallery','Allow $(PRODUCT_NAME) to attach photos.'), cameraPermission: false }]);
  }
  if (allowed.contacts) plugins.push(['expo-contacts', { contactsPermission: permissionText('contacts','Allow $(PRODUCT_NAME) to select contacts.') }]);
  const location = settings.location; // { policy, active, routes } (Increment 76)
  const backgroundTracking = location.active && location.policy.tracking.mode !== 'off' && location.policy.tracking.background;
  if (allowed.location || used.has('LocationCapture') || mapsShowUser) plugins.push(['expo-location', { locationWhenInUsePermission: permissionText('location','Allow $(PRODUCT_NAME) to access your location.'), ...(allowed.backgroundLocation ? { locationAlwaysAndWhenInUsePermission: permissionText('backgroundLocation','Allow $(PRODUCT_NAME) to access location in the background.'), isAndroidBackgroundLocationEnabled: true } : {}), ...(backgroundTracking ? { isIosBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: true } : {}) }]);
  if (allowed.microphone) plugins.push(['expo-audio', { microphonePermission: permissionText('microphone','Allow $(PRODUCT_NAME) to record audio.') }]);
  if (allowed.notifications) plugins.push('expo-notifications');
  if (allowed.biometrics) plugins.push(['expo-local-authentication', { faceIDPermission: permissionText('biometrics','Allow $(PRODUCT_NAME) to use Face ID.') }]);
  if (settings.usesCleartext) {
    dependencies['expo-build-properties'] = EXPO_BUILD_PROPERTIES_VERSION;
    plugins.push(['expo-build-properties', { android: { usesCleartextTraffic: true } }]);
  }

  // Versions from expo@58.0.17 bundledNativeModules.json (expo-av is not part of SDK 58; expo-audio replaces it).
  const capabilityDeps = { contacts: ['expo-contacts','~58.0.8'], location: ['expo-location','~58.0.18'], notifications: ['expo-notifications','~58.1.6'], biometrics: ['expo-local-authentication','~58.0.2'], microphone: ['expo-audio','~58.0.10'] };
  Object.entries(capabilityDeps).forEach(([key,[name,version]])=>{ if(allowed[key]) dependencies[name]=version; });
  if (location.active && location.policy.tracking.mode !== 'off') Object.assign(dependencies, TRACKING_DEPENDENCIES);
  // Plugins the screens call (Data > Plugins): their packages and app.json settings (permission messages).
  const blockedPermissions = new Set();
  (settings.plugins || []).forEach((pl) => {
    Object.assign(dependencies, PLUGINS[pl.key].packages);
    const cfg = PLUGIN_APP_CONFIG[pl.key] ? PLUGIN_APP_CONFIG[pl.key](pl) : {};
    (cfg.blocked || []).forEach((x) => blockedPermissions.add(x));
    if (!cfg.entry) return;
    // One entry per config plugin: the plugin's settings replace the one a component (e.g. File Upload) added.
    const at = plugins.findIndex((x) => (Array.isArray(x) ? x[0] : x) === cfg.entry[0]);
    if (at >= 0) plugins.splice(at, 1, cfg.entry);
    else plugins.push(cfg.entry);
  });
  (settings.plugins || []).forEach((pl) => (PLUGIN_NEEDS[pl.key] || []).forEach((x) => blockedPermissions.delete(x)));
  // A permission the project allows in App Settings (e.g. contacts) is never blocked.
  if (allowed.contacts) blockedPermissions.delete('android.permission.WRITE_CONTACTS');
  const packageJson = {
    name: settings.slug,
    version: settings.version,
    private: true,
    main: 'expo-router/entry',
    scripts: {
      start: 'expo start',
      android: 'expo start --android',
      'build:apk': 'eas build --platform android --profile preview',
    },
    dependencies,
  };

  // App Theme (Increment 79): the PM's theme for the whole app (Project > Settings > App Theme). Without one, the
  // legacy "Theme primary colour" setting gives the primary colour, as before.
  const themeTokens = buildTheme(device.appTheme || null, settings.primary);

  const appJson = {
    expo: {
      name: settings.displayName,
      slug: settings.slug,
      version: settings.version,
      scheme: settings.slug,
      orientation: ['portrait','landscape','default'].includes(device.orientation) ? device.orientation : 'portrait',
      userInterfaceStyle: 'light',
      // The window behind the screens (Android draws edge to edge): the theme background, never black during screen
      // changes, keyboard and rotation. Applied by expo-system-ui (also set at start in app/_layout.jsx).
      backgroundColor: themeTokens.colors.background,
      android: {
        package: settings.androidPackage,
        ...(allowed.backgroundLocation ? { permissions: ['ACCESS_BACKGROUND_LOCATION'] } : {}),
        ...(blockedPermissions.size ? { blockedPermissions: [...blockedPermissions].sort() } : {}),
      },
      plugins,
      extra: {
        environment: 'development',
        apiBaseUrls: settings.urls,
        ...(settings.gatewayUrls ? { gatewayBaseUrls: settings.gatewayUrls } : {}),
        mobileCode: {
          projectId: input.project.projectId,
          projectVersion: settings.version,
          generatorVersion: GENERATOR_VERSION,
          ...(appLogin ? { appLogin: settings.directApi ? directLogin(appLogin) : { operationKey: appLogin.operationKey } } : {}),
        },
        // Generic API called directly (Execution Mode "Directly"): addresses, mapping and procedures; never a secret.
        ...(settings.directApi ? { directApi: settings.directApi } : {}),
      },
    },
  };

  const easJson = {
    cli: { version: '>= 16.0.0', appVersionSource: 'local' },
    build: {
      preview: { distribution: 'internal', android: { buildType: 'apk' }, env: { EXPO_PUBLIC_APP_ENV: 'development' } },
      'preview-testing': { distribution: 'internal', android: { buildType: 'apk' }, env: { EXPO_PUBLIC_APP_ENV: 'testing' } },
    },
  };

  const theme = `/** Theme tokens: the project's App Theme (generated - change it in Project > Settings > App Theme). */
export const theme = ${JSON.stringify(themeTokens, null, 2)};

/** Font size scaled by the theme's font size setting. */
export const fs = (size) => Math.round(size * theme.fontScale);
`;

  const stackScreens = models.map((m) => `        <Stack.Screen name=${q(m.routeName)} options={{ title: ${q(m.title)} }} />`).join('\n');
  const gate = location.active && location.policy.requirement !== 'none';
  const layout = `import { useEffect, useMemo } from 'react';
import { KeyboardAvoidingView, Pressable, Text, View } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { Stack, usePathname${appLogin ? ', useRouter' : ''} } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import MessageHost from '../components/MessageHost';
import { theme } from '../theme/theme';
import { logAppError, setLogScreen, startAppLog } from '../services/appLog';
${appLogin ? "import { onSessionEnded } from '../services/appSession';\nimport { showMessage } from '../services/messages';\n" : ''}${location.active ? "// Location & Tracking (project setting): geofence sites, GPS tracking and the steps Start trip / Stop trip / Check location.\nimport '../services/locationService';\n" : ''}${gate ? "import LocationGate from '../components/LocationGate';\n" : ''}
/**
 * A screen that cannot be drawn: the error is logged (sent to the Studio server with this app's project ID) and the
 * user gets a message with a reference and a button to try again, instead of a blank screen.
 */
export function ErrorBoundary({ error, retry }) {
  // Logged once per error (not on every redraw).
  const ref = useMemo(() => logAppError({ type: 'screen-error', message: \`\${error?.name || 'Error'}: \${error?.message || error}\` }), [error]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: theme.colors.background }}>
      <Text style={{ fontSize: 18, fontWeight: '600', color: theme.colors.text, marginBottom: 8 }}>Something went wrong</Text>
      <Text style={{ fontSize: 14, color: theme.colors.muted, textAlign: 'center', marginBottom: 18 }}>
        This screen could not be opened.{ref ? \` Reference: \${ref}\` : ''}
      </Text>
      <Pressable accessibilityRole="button" onPress={retry} style={{ backgroundColor: theme.colors.primary, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 22 }}>
        <Text style={{ color: theme.colors.onPrimary, fontWeight: '600' }}>Try again</Text>
      </Pressable>
    </View>
  );
}

/** Root stack navigator (FR-SET-004: stack navigation) with the message layer used by action steps. */
export default function RootLayout() {
  const pathname = usePathname();
  // App log: errors that never reach the server are kept and sent later (see services/appLog.js).
  useEffect(() => startAppLog(), []);
  useEffect(() => setLogScreen(pathname), [pathname]);
  // The window behind the screens: the theme background, so no black area shows at the bottom.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.colors.background).catch(() => {});
  }, []);
${appLogin ? `  const router = useRouter();
  // The server ended the session (expired, signed out, device blocked): sign in again.
  useEffect(() => onSessionEnded((message) => {
    showMessage({ kind: 'toast', message: message || 'Sign in again.' });
    router.replace(${q(`/${loginScreenModel.routeName}`)});
  }), [router]);
` : ''}  // KeyboardAvoidingView: Android draws edge to edge, so the window no longer shrinks for the keyboard; the padding
  // keeps the focused field and the bottom of the screen above it.
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar style={theme.header.statusBar} />
${gate ? '      <LocationGate>\n' : ''}      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.header.background },
          headerTintColor: theme.header.text,
          headerTitleAlign: theme.header.centerTitle ? 'center' : 'left',
          headerTitleStyle: { fontWeight: '600' },
          contentStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
${stackScreens}
      </Stack>
${gate ? '      </LocationGate>\n' : ''}      <MessageHost />
    </KeyboardAvoidingView>
  );
}
`;

  const index = landingConfig ? `import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

${isAuthLanding ? "import * as SecureStore from 'expo-secure-store';" : ''}
// Logo: a project asset packaged with the app, or (older settings) an https address.
${logoAsset && logoAsset.kind === 'lottie' ? "import LottieView from 'lottie-react-native';\n" : logoAsset && logoAsset.kind === 'animated' ? "import { Image as AnimatedImage } from 'expo-image';\n" : ''}const LOGO = ${logoAsset ? `require('../assets/resources/${logoAsset.key}.${logoAsset.ext}')` : landingConfig && landingConfig.logoUri && !isResourceRef(landingConfig.logoUri) ? `{ uri: ${q(landingConfig.logoUri)} }` : 'null'};
const config = ${JSON.stringify({ ...landingConfig, nextRoute: targetModel ? `/${targetModel.routeName}` : null, loginRoute: loginModel ? `/${loginModel.routeName}` : null, dashboardRoute: dashboardModel ? `/${dashboardModel.routeName}` : null })};
export default function Index() {
  const router = useRouter();
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(config.logoAnimation === 'zoom' ? 0.6 : 1)).current;
  const sloganOpacity = useRef(new Animated.Value(0)).current;
  const sloganY = useRef(new Animated.Value(config.sloganAnimation === 'slide' ? 20 : 0)).current;
  useEffect(() => {
    const animation = Animated.parallel([
      Animated.timing(logoOpacity, { toValue: 1, duration: 750, useNativeDriver: true }),
      Animated.timing(logoScale, { toValue: 1, duration: 750, easing: Easing.out(Easing.back(1.3)), useNativeDriver: true }),
      Animated.timing(sloganOpacity, { toValue: 1, duration: 1100, delay: 350, useNativeDriver: true }),
      Animated.timing(sloganY, { toValue: 0, duration: 900, delay: 350, useNativeDriver: true }),
    ]);
    animation.start();
    let loop;
    if (config.logoAnimation === 'pulse') {
      loop = Animated.loop(Animated.sequence([
        Animated.timing(logoScale, { toValue: 1.08, duration: 600, useNativeDriver: true }),
        Animated.timing(logoScale, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]));
      loop.start();
    }
    if (config.logoAnimation === 'bounce') {
      loop = Animated.loop(Animated.sequence([
        Animated.timing(logoScale, { toValue: 1.13, duration: 350, useNativeDriver: true }),
        Animated.timing(logoScale, { toValue: 1, duration: 350, useNativeDriver: true }),
      ]));
      loop.start();
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      let route = config.nextRoute;
      if (config.navigationMode === 'auth') {
        // Presence of a token is only a routing hint. Protected APIs must verify
        // token validity and authorization; never trust the client-side check.
        let token = null;
        try { token = await SecureStore.getItemAsync('rnlcs_session_token'); } catch (_) { token = null; }
        route = token ? config.dashboardRoute : config.loginRoute;
      }
      if (!cancelled && route) router.replace(route);
    }, config.durationSeconds * 1000);
    return () => { cancelled = true; clearTimeout(timer); animation.stop(); loop?.stop(); };
  }, [router]);
  return <View style={[styles.root, { backgroundColor: config.backgroundColor }]}>
    <Animated.View style={{ opacity: logoOpacity, transform: [{ scale: logoScale }] }}>
      {${logoAsset && logoAsset.kind === 'lottie' ? '<LottieView source={LOGO} autoPlay loop resizeMode="contain" style={styles.logo} />' : logoAsset && logoAsset.kind === 'animated' ? '<AnimatedImage source={LOGO} contentFit="contain" autoplay style={styles.logo} />' : 'config.logoUri ? <Image source={LOGO} resizeMode="contain" style={styles.logo} /> : <Text style={styles.title}>APP</Text>'}}
    </Animated.View>
    <Animated.Text style={[styles.slogan, { opacity: sloganOpacity, transform: [{ translateY: sloganY }] }]}>{config.slogan}</Animated.Text>
  </View>;
}
const styles = StyleSheet.create({ root: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28 }, logo: { width: 190, height: 130 }, title: { color: 'white', fontSize: 36, fontWeight: 'bold' }, slogan: { color: 'white', fontSize: 17, marginTop: 18, textAlign: 'center' } });
` : `import { Redirect } from 'expo-router';
export default function Index() { return <Redirect href=${q(`/${initial.routeName}`)} />; }
`;

  const readme = `# ${settings.displayName}

Generated by React Native Low-Code Studio generator ${GENERATOR_VERSION} (Expo SDK ${EXPO_SDK}) from project ${input.project.projectId} version ${settings.version}.
See \`${MANIFEST_PATH}\` for the screen design versions and the content checksum.

## Run in development
\`\`\`bash
npm install
npx expo start            # scan the QR code with Expo Go, or press "a" for an Android emulator
\`\`\`
API base URLs are set per environment in \`app.json\` → \`expo.extra.apiBaseUrls\`.
To point at another server for a local run: \`EXPO_PUBLIC_API_BASE_URL=http://<your-pc-ip>:<port> npx expo start\`.
On a phone, use your computer's LAN IP address, not \`localhost\`.

## Build an installable Android APK (EAS)
\`\`\`bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview           # Development API
eas build --platform android --profile preview-testing   # Testing API
\`\`\`
${settings.usesCleartext ? '\nPlain-http API URLs are allowed for Dev/Test builds through `expo-build-properties` (Android cleartext traffic). Use https for anything beyond Dev/Test.\n' : ''}
## Project layout
Every screen has two files with the same name, side by side (example: the \`seats\` screen):
- \`screens/seats.jsx\` what the screen shows: its components, read by their Studio name (\`c.seatPicker.value\`)
- \`screens/seats.logic.js\` what it does, in four sections:
  1. Settings: component names, parameters, validation rules
  2. State: what each component shows when the screen opens
  3. Data calls: one function per stored procedure / API, with what it sends and which component gets the answer
  4. Actions: what happens on open, on press, on change - numbered steps with a comment in words above each
- \`app/seats.jsx\` the route (one line; Expo Router needs a file in \`app/\`)

Shared by all screens:
- \`components/\` reusable component source (editable)
- \`services/\` API client, sign-in, action steps (\`actions.js\`, the same code as the Studio preview) and small helpers (\`useScreen\`, \`screenStore\`, \`dataLoader\`, \`steps\`, \`trace\`)
- \`theme/\` theme tokens

## Debugging
- Open the screen's two files: \`screens/<name>.jsx\` for what you see, \`screens/<name>.logic.js\` for what it does.
- Development and Testing builds write every action step and data call to the console (Metro, or \`adb logcat\`):
  \`[seats] ▶ Hold seats\`, \`[seats]   ✓ 1 Validate  2 ms\`, \`[seats]   → bookingHold  ... ✓ 320 ms  MsgCode 0, 1 row\`.
  Only names, results and times are written, never what was typed into fields. Production builds write nothing.
- A step that fails shows its number and message; find the same number in the action in the logic file.

This project contains no database credentials or secrets. Re-exporting from the Studio produces a new, complete project; it never merges into this copy.
`;

  const gitignore = 'node_modules/\n.expo/\ndist/\nweb-build/\n*.log\n.env*.local\nandroid/\nios/\n';

  return [
    { path: 'package.json', content: `${stableJson(packageJson)}\n` },
    { path: 'app.json', content: `${stableJson(appJson)}\n` },
    { path: 'eas.json', content: `${stableJson(easJson)}\n` },
    { path: 'README.md', content: readme },
    ...(settings.directApi ? [{ path: 'DIRECT_API.md', content: directApiDoc(settings.directApi, appLogin) }] : []),
    { path: '.gitignore', content: gitignore },
    { path: 'theme/theme.js', content: theme },
    { path: 'app/_layout.jsx', content: layout },
    {
      path: 'services/locationConfig.js',
      content: `/** Location & Tracking policy (Project > Device Permissions > Location & Tracking), generated. */\nexport const LOCATION_POLICY = ${JSON.stringify(location.policy, null, 2)};\n\n/** Screens that need location when the requirement is "Selected screens". */\nexport const LOCATION_ROUTES = ${JSON.stringify(location.routes)};\n`,
    },
    { path: 'app/index.jsx', content: index },
  ];
}

/** Icons drawn by the reusable components themselves, per component type. */
const BUILT_IN_ICONS = {
  SearchBox: ['search', 'x-circle-fill'],
  Image: ['image'],
  MetricCard: ['arrow-up-right', 'arrow-down-right'],
  Modal: ['x-lg'],
  DatePicker: ['calendar-event', 'clock', 'x-circle-fill'],
  FileUpload: ['cloud-arrow-up', 'file-earmark', 'check-circle', 'exclamation-circle', 'x-lg'],
  LocationCapture: ['geo-alt-fill'],
  TrackingMap: ['shop', 'house-door-fill', 'scooter'],
  IndoorNavigationMap: ['signpost-split', 'door-open', 'building', 'geo-alt-fill', 'arrow-right'],
};
const EDITABLE_GRID_ICONS = ['pencil', 'check-lg', 'arrow-counterclockwise', 'trash', 'plus-lg'];
/** Props that name an icon, per component type. */
const ICON_PROPS = { Icon: 'name', MetricCard: 'icon', Button: 'icon', Text: 'icon', Accordion: 'icon', StatusBadge: 'icon', DisplayField: 'icon' };

/**
 * services/icons.js: only the Bootstrap icons this project uses, as SVG path data (CR-002).
 * Icon names chosen at run time (bound expressions) cannot be embedded and produce a warning.
 */
/**
 * services/appState.js (Increment 81): the app variables every screen shares while the app is open.
 * In memory only (nothing is stored on the phone); Clear session starts them again.
 */
function appStateFile(list) {
  return `import { create } from 'zustand';

/** App variables (Project > App Settings > App variables), generated. Formulas read them as app.<name>. */
const initialValues = () => (${JSON.stringify(initialAppValues(list), null, 2)});

export const useAppState = create((set) => ({
  values: initialValues(),
  setValue: (name, value) => set((s) => ({ values: { ...s.values, [name]: value } })),
  reset: () => set({ values: initialValues() }),
}));
`;
}

function iconsFile(models, warnings) {
  const used = new Set();
  models.forEach((m) =>
    m.components.forEach((c) => {
      (BUILT_IN_ICONS[c.type] || []).forEach((n) => used.add(n));
      if (c.type === 'DataGrid' && c.props && c.props.mode === 'editable') EDITABLE_GRID_ICONS.forEach((n) => used.add(n));
      const key = ICON_PROPS[c.type];
      const value = key && c.props ? c.props[key] : undefined;
      if (typeof value === 'string' && value) used.add(normalizeIconName(value));
      else if (value && typeof value === 'object')
        warnings.push(`${m.title}: ${c.name} chooses its icon at run time; only icons used elsewhere in the app are included.`);
    }),
  );
  const icons = Object.fromEntries(
    [...used]
      .sort()
      .map((n) => [n, iconPaths(n)])
      .filter(([, paths]) => paths),
  );
  return `/** Bootstrap Icons used by this app (generated; 16x16 SVG path data, MIT licence). */
const ICONS = ${stableJson(icons)};

/** Path data for an icon name ("star-fill" or "bi-star-fill"), or null. */
export function useIcon(name) {
  return ICONS[String(name || '').replace(/^bi-/, '')] || null;
}
`;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function generateProject(input) {
  const warnings = [];
  const errors = [];
  if (!input || !input.project) throw new GenerationError('Project data is required.', [{ field: '/project', message: 'Missing project.' }]);

  const settings = resolveSettings(input.project, warnings, errors);
  // Gateway (Phase 3): registry and public URLs come from the Studio server, never from the design.
  const gateway = {
    operations: (input.gateway && input.gateway.operations) || [],
    projectProcedures: (input.gateway && input.gateway.projectProcedures) || [],
    baseUrls: (input.gateway && input.gateway.baseUrls) || {},
  };

  // Published master component policy is mandatory even for direct generator callers.
  const approved = new Map((input.approvedComponents || []).filter(r => r.PublishStatus === 'Published').map(r => [Number(r.ComponentID),r]));
  const adapters = { TextInput:'TextBox', Label:'DisplayField' };
  const checkNodes = (nodes, pointer) => (nodes || []).forEach((node,i) => {
    const path = `${pointer}/${i}`;
    const master = approved.get(node.masterComponentId);
    if (!master || (adapters[master.AdapterKey] || master.AdapterKey) !== node.type || master.SourceType === 'ThirdParty')
      errors.push({field:`${path}/masterComponentId`,message:'An approved, compatible master component is required.'});
    checkNodes(node.children,`${path}/children`);
    Object.entries(node.slots || {}).forEach(([slot,children])=>checkNodes(children,`${path}/slots/${slot}`));
  });
  // App variables (Increment 81): shared by all screens; checked here and in every design that uses them.
  const rawAppVariables = (input.project.deviceSettings || {}).appVariables;
  appVariableErrors(rawAppVariables).forEach((e) => errors.push({ field: `/project/deviceSettings${e.field}`, message: `App variables: ${e.message}` }));
  const appVariables = normalizeAppVariables(rawAppVariables);
  // The project's component library customizations: { [masterComponentId]: { props, addedProps, events, source } }.
  const customizations = input.componentCustomizations || {};
  const candidates = [];
  [...(input.screens || [])]
    .sort((a, b) => a.screenId - b.screenId)
    .forEach((s) => {
      if (s.status === 'Inactive') {
        warnings.push(`Screen "${s.screenName}" is Inactive and was not generated.`);
        return;
      }
      if (!s.design) {
        warnings.push(`Screen "${s.screenName}" has no saved design and was not generated.`);
        return;
      }
      checkNodes(s.design.components, `/screens/${s.screenId}/components`);
      const result = validateDesign(s.design, { appVariables, customizations });
      result.errors.forEach((e) => errors.push({ field: `/screens/${s.screenId}${e.field}`, message: `${s.screenName}: ${e.message}` }));
      if (result.errors.length === 0) {
        generationSupportIssues({ ...s, customizations }).forEach((e) => errors.push(e));
        // Gateway data sources must match the registry and be callable by the app (Phase 3).
        const bindings = validateGatewayBindings(s.design, gateway.operations, { mode: 'export', pointerPrefix: `/screens/${s.screenId}`, projectProcedures: gateway.projectProcedures });
        bindings.errors.forEach((e) => errors.push({ field: e.field, message: `${s.screenName}: ${e.message}` }));
        bindings.warnings.forEach((w) => warnings.push(`${s.screenName}: ${w}`));
      }
      candidates.push(s);
    });
  if (candidates.length === 0) errors.push({ field: '/screens', message: 'No screen with a saved design to generate.' });

  // Location & Tracking (Increment 76): project policy, checked like a data source against the gateway registry.
  const deviceSettings = input.project.deviceSettings || {};
  const policy = normalizeLocationPolicy(deviceSettings.locationPolicy);
  validateLocationPolicy(deviceSettings.locationPolicy, deviceSettings.permissions || {}).forEach((e) =>
    errors.push({ field: `/project/deviceSettings${e.field}`, message: `Location & Tracking: ${e.message}` }),
  );
  const locationActive = usesLocationRuntime(policy) && Boolean((deviceSettings.permissions || {}).location);
  const locationCalls = [];
  if (locationActive && policy.geofence.enabled) locationCalls.push(['geofence', policy.geofence]);
  if (locationActive && policy.tracking.mode !== 'off') locationCalls.push(['tracking', policy.tracking]);
  locationCalls.forEach(([part, cfg]) => {
    const pseudo = { dataSources: [{ kind: 'gateway', operationId: cfg.operationId, inputs: Object.keys(cfg.parameters).map((param) => ({ param })), outputs: [] }] };
    validateGatewayBindings(pseudo, gateway.operations, { mode: 'export', pointerPrefix: `/project/deviceSettings/locationPolicy/${part}`, projectProcedures: gateway.projectProcedures }).errors.forEach((e) =>
      errors.push({ field: e.field.replace('/dataSources/0', ''), message: `Location & Tracking (${part}): ${e.message}` }),
    );
  });
  const locationRoutes = candidates.filter((s) => s.design.screen && s.design.screen.requiresLocation === true).map((s) => s.design.screen.routeName).sort();
  if (locationActive && policy.requirement === 'selectedScreens' && !locationRoutes.length)
    warnings.push('Location & Tracking: "Selected screens" is chosen, but no screen has "Requires location" turned on.');
  settings.location = { policy, active: locationActive, routes: locationRoutes };

  const gatewayKeys = [...new Set([...candidates.flatMap((s) => gatewayOperationKeys(s.design)), ...locationCalls.map(([, cfg]) => cfg.operationId)])].sort();
  const direct = input.directApi && typeof input.directApi === 'object' ? input.directApi : null;
  if (gatewayKeys.length && direct) {
    // Generic API called directly by the app (no Studio server at run time).
    settings.directApi = directApiSettings(direct, gatewayKeys, input.appLogin, errors);
    if (settings.directApi && Object.values(settings.directApi.urls).some((u) => u && u.startsWith('http://'))) settings.usesCleartext = true;
  } else if (gatewayKeys.length) {
    const url = gateway.baseUrls.development;
    if (!url)
      errors.push({ field: '/gateway/baseUrls/development', message: 'The Studio server has no public gateway URL for Development (GATEWAY_PUBLIC_URL_DEV).' });
    else if (!/^https?:\/\/[^\s/?#@]+(:\d+)?(\/[^\s?#]*)?$/.test(url))
      errors.push({ field: '/gateway/baseUrls/development', message: 'The gateway URL must be http(s)://host[:port].' });
    if (!gateway.baseUrls.testing)
      warnings.push('No public gateway URL for Testing (GATEWAY_PUBLIC_URL_TEST); the preview-testing build cannot load gateway data.');
    settings.gatewayUrls = { development: url || null, testing: gateway.baseUrls.testing || null };
    if (Object.values(settings.gatewayUrls).some((u) => u && u.startsWith('http://'))) settings.usesCleartext = true;
  }
  // Project-level rules run alongside per-screen issues so the export check lists every blocker at once.
  if (candidates.length > 0) validateProjectDesigns(candidates, { requireInitial: true }).errors.forEach((e) => errors.push(e));
  const editedSources = editedComponentSources(candidates.map((s) => s.design), customizations, errors);
  const assets = projectAssets(input, candidates, errors);
  settings.assets = assets;
  settings.plugins = projectPlugins(input, candidates, errors);
  if (errors.length) throw new GenerationError('The project cannot be generated until these issues are fixed.', errors);

  const screenOutputs = candidates.map((s) => generateScreenFiles({ ...s, customizations }));
  const models = screenOutputs.map((o) => o.model).sort((a, b) => a.routeName.localeCompare(b.routeName));

  const files = [
    ...projectFiles(input, settings, models, warnings),
    { path: 'services/icons.js', content: iconsFile(models, warnings) },
    { path: 'services/appState.js', content: appStateFile(appVariables) },
    ...COPIED_TEMPLATE_FOLDERS.flatMap((folder) => readStaticTree(path.join(APP_TEMPLATE_DIR, folder), folder)).filter((f) => {
      const types = usedTypes(models);
      if (STUDIO_ONLY_FILES.includes(f.path)) return false;
      // Plugin adapters: only those the screens call; browser versions are for the Studio.
      const adapter = /^services\/plugins\/([A-Za-z0-9]+)(\.web)?\.js$/.exec(f.path);
      if (adapter) {
        if (adapter[2]) return false;
        const owners = PLUGIN_HELPER_FILES[adapter[1]] || [adapter[1]];
        return settings.plugins.some((p) => owners.includes(p.key));
      }
      if (LOCATION_SERVICE_FILES.includes(f.path) && !settings.location.active) return false;
      if (LOCATION_GATE_FILES.includes(f.path) && !(settings.location.active && settings.location.policy.requirement !== 'none')) return false;
      return !Object.entries(NATIVE_COMPONENT_FILES).some(([type, paths]) => !types.has(type) && paths.includes(f.path));
    })
      // A component whose code was edited in the component library: the edited code replaces the standard file.
      .map((f) => (editedSources.has(f.path) ? { path: f.path, content: editedSources.get(f.path).source } : f)),
    ...screenOutputs.flatMap((o) => o.files),
    // Project assets the screens use (WebP, converted by the Studio server) and the file that lists them.
    ...assets.map((a) => ({ path: `assets/resources/${a.key}.${a.ext}`, content: a.data })),
  ]
    .map((f) => (f.path === 'services/resources.js' ? { path: f.path, content: resourcesFile(assets) } : f))
    .map((f) => (f.path === 'services/plugins.js' ? { path: f.path, content: pluginsFile(settings.plugins) } : f))
    // Animated pictures play with expo-image (animated WebP on Android and iOS); without them React Native's Image.
    .map((f) => (f.path === 'services/animatedImage.jsx' && assets.some((a) => a.kind === 'animated') ? { path: f.path, content: ANIMATED_IMAGE_EXPO } : f))
    .sort((a, b) => a.path.localeCompare(b.path));

  // FR-GEN-005: refuse to emit anything that looks like a secret.
  const leaks = files.filter((f) => typeof f.content === 'string').map((f) => ({ f, kind: findSecret(f.content) })).filter((x) => x.kind);
  if (leaks.length) {
    throw new GenerationError(
      'Generated output contains values that look like secrets.',
      leaks.map((x) => ({ field: `/files/${x.f.path}`, message: `Looks like a ${x.kind}.` })),
    );
  }

  const fileHashes = files.map((f) => ({ path: f.path, sha256: sha256(f.content) }));
  const checksum = sha256(fileHashes.map((h) => `${h.path}\u0000${h.sha256}`).join('\n'));
  const manifest = {
    checksum,
    expoSdk: EXPO_SDK,
    files: fileHashes,
    generator: { name: 'rnlcs-generator', version: GENERATOR_VERSION },
    // Generic API called directly: what the company API receives (its team checks these, see DIRECT_API.md).
    ...(settings.directApi
      ? {
          directApi: {
            urls: settings.directApi.urls,
            allowedProcedures: [...new Set(Object.values(settings.directApi.procedures).map((p) => `${p.schema}.${p.procedure}`))].sort(),
            userTokenHeader: settings.directApi.contract.userTokenHeader || null,
          },
        }
      : {}),
    // Components whose code was edited in the component library (the APK uses that code).
    ...(editedSources.size ? { editedComponents: [...editedSources].map(([file, e]) => ({ file, type: e.type, masterComponentIds: [...e.masterComponentIds].sort((a, b) => a - b) })) } : {}),
    project: {
      projectId: input.project.projectId,
      projectName: input.project.projectName,
      projectVersion: settings.version,
      slug: settings.slug,
      androidPackage: settings.androidPackage,
    },
    ...(gatewayKeys.length ? { gatewayOperations: gatewayKeys } : {}),
    ...(settings.plugins.length ? { plugins: settings.plugins.map((p) => ({ key: p.key, methods: p.methods, packages: PLUGINS[p.key].packages })) } : {}),
    ...(assets.length ? { assets: assets.map((a) => ({ key: a.key, category: a.category || null, kind: a.kind, width: a.width || null, height: a.height || null })) } : {}),
    screens: models.map((m) => ({
      screenId: m.entry.screenId,
      screenName: m.entry.screenName,
      routeName: m.routeName,
      designVersionNo: m.entry.designVersionNo ?? null,
      isInitial: m.design.screen.isInitial === true,
    })),
  };
  files.push({ path: MANIFEST_PATH, content: `${stableJson(manifest)}\n` });
  files.sort((a, b) => a.path.localeCompare(b.path));

  return { files, manifest, checksum, warnings, fileName: `${settings.slug}-v${settings.version}-gen${GENERATOR_VERSION}.zip` };
}

module.exports = { generateProject, MANIFEST_PATH };
