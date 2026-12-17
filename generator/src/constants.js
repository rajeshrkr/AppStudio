'use strict';

/** Generator release. Changing templates MUST bump this (FR-GEN-001 determinism is per generator version). */
const GENERATOR_VERSION = '0.12.2';

/** Supported Design JSON schema versions (DESIGN_JSON_SPEC.md). */
/** 1.1 adds the optional component `style` object (additive, DESIGN_JSON_SPEC §8). */
/** 1.1 adds component style; 1.2 adds the CR-002 components and the OpenModal / CloseModal actions. All additive. */
const SUPPORTED_SCHEMA_VERSIONS = ['1.0', '1.1', '1.2'];
const CURRENT_SCHEMA_VERSION = '1.2';

/** FR-DJ-006 POC limits. */
const LIMITS = Object.freeze({
  MAX_COMPONENTS_PER_SCREEN: 150,
  MAX_SCREENS_PER_PROJECT: 50,
  MAX_DESIGN_BYTES: 1024 * 1024,
  MAX_NESTING_DEPTH: 6,
});

/**
 * Expo SDK 58 compatible dependency set, taken from expo@58.0.17 bundledNativeModules.json
 * (Expo's own compatibility map). Update together with GENERATOR_VERSION.
 */
const EXPO_DEPENDENCIES = Object.freeze({
  expo: '~58.0.17',
  'expo-constants': '~58.0.13',
  'expo-file-system': '~58.0.10', // app log queue (services/appLogStore.js): errors kept while offline
  'expo-linking': '~58.0.14',
  'expo-router': '~58.0.25',
  'expo-status-bar': '~58.0.4',
  'expo-system-ui': '~58.0.7', // window background behind the screens (no black strip at the bottom)
  react: '19.3.0',
  'react-dom': '19.3.0', // Pin to React exactly: avoids npm resolving react-dom@19.3.1 (requires React ^19.3.1).
  'react-native': '0.88.0',
  'react-native-safe-area-context': '~5.10.1',
  'react-native-screens': '~4.30.0',
  'react-native-svg': '15.16.0', // icons and charts (CR-002)
  zustand: '5.0.16',
});

/**
 * Native libraries approved under OD-05 (FRD_FREEZE_RECORD Amendment 3), added to a project only when it uses
 * the component. Versions from the same expo@58.0.17 bundledNativeModules.json.
 */
const OPTIONAL_DEPENDENCIES = Object.freeze({
  DatePicker: { '@react-native-community/datetimepicker': '9.2.1' },
  FileUpload: { 'expo-document-picker': '~58.0.4', 'expo-image-picker': '~58.0.10' },
  BarcodeGenerate: { qrcode: '^1.5.4', jsbarcode: '^3.12.1' },
  BarcodeScan: { 'expo-camera': '~58.0.12' },
  LocationCapture: { 'expo-location': '~58.0.18' },
  // Google Maps on Android; expo-location for "Show my location".
  Map: { 'react-native-maps': '1.29.11', 'expo-location': '~58.0.18' },
});

/** Added only when a configured API base URL uses plain http (Android cleartext for Dev/Test). */
const EXPO_BUILD_PROPERTIES_VERSION = '~58.0.11';
const EXPO_SDK = '58';

const ID_PATTERNS = Object.freeze({
  component: /^cmp_[a-z0-9]{8}$/,
  variable: /^var_[a-z][A-Za-z0-9]*$/,
  dataSource: /^bnd_[a-z0-9]{8}$/,
  workflow: /^wf_[a-z0-9]{8}$/,
  node: /^act_[a-z0-9]{8}$/,
});

const ROUTE_NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CAMEL_NAME_PATTERN = /^[a-z][A-Za-z0-9]*$/;
const ANDROID_PACKAGE_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const EXPO_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

module.exports = {
  GENERATOR_VERSION,
  SUPPORTED_SCHEMA_VERSIONS,
  CURRENT_SCHEMA_VERSION,
  LIMITS,
  EXPO_DEPENDENCIES,
  OPTIONAL_DEPENDENCIES,
  EXPO_BUILD_PROPERTIES_VERSION,
  EXPO_SDK,
  ID_PATTERNS,
  ROUTE_NAME_PATTERN,
  CAMEL_NAME_PATTERN,
  ANDROID_PACKAGE_PATTERN,
  EXPO_SLUG_PATTERN,
};
