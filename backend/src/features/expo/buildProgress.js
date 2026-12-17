'use strict';

// Terminal colour codes (ESC [ ... m) in build output.
const ANSI_COLOUR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/**
 * Pure helpers for the build monitor: Expo's build status -> the Studio's status, and the current build step
 * and last log lines from Expo's build log (one JSON object per line: { phase, msg, marker, result, time }).
 */

/** Names of the Android build steps, as the Expo website shows them. */
const PHASE_NAMES = {
  QUEUE: 'Waiting to start',
  SPIN_UP_BUILDER: 'Starting the build machine',
  SET_UP_BUILD_ENVIRONMENT: 'Setting up the build machine',
  BUILDER_INFO: 'Build machine info',
  START_BUILD: 'Start build',
  PREPARE_PROJECT: 'Preparing the project',
  RESTORE_CACHE: 'Restoring cache',
  INSTALL_DEPENDENCIES: 'Installing dependencies (npm install)',
  READ_APP_CONFIG: 'Reading app config',
  READ_PACKAGE_JSON: 'Reading package.json',
  READ_EAS_JSON: 'Reading eas.json',
  RUN_EXPO_DOCTOR: 'Running expo doctor',
  EAS_BUILD_INTERNAL: 'Resolving build configuration',
  PREBUILD: 'Generating the Android project (prebuild)',
  PREPARE_CREDENTIALS: 'Preparing signing credentials',
  CONFIGURE_ANDROID_VERSION: 'Setting the Android version',
  EAGER_BUNDLE: 'Bundling JavaScript',
  FIX_GRADLEW: 'Preparing Gradle',
  RUN_GRADLEW: 'Building the APK (Gradle)',
  SAVE_CACHE: 'Saving cache',
  UPLOAD_APPLICATION_ARCHIVE: 'Uploading the APK',
  UPLOAD_BUILD_ARTIFACTS: 'Uploading build artifacts',
  PREPARE_ARTIFACTS: 'Preparing artifacts',
  CLEAN_UP_CREDENTIALS: 'Cleaning up credentials',
  COMPLETE_BUILD: 'Completing the build',
  FAIL_BUILD: 'Build failed',
};

const phaseName = (code) => PHASE_NAMES[code] || String(code || '').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/** Expo build status -> { status (Studio), terminal, succeeded } */
function mapStatus(easStatus) {
  switch (easStatus) {
    case 'NEW':
    case 'IN_QUEUE':
      return { status: 'Queued', terminal: false };
    case 'IN_PROGRESS':
    case 'PENDING_CANCEL':
      return { status: 'Building', terminal: false };
    case 'FINISHED':
      return { status: 'Completed', terminal: true, succeeded: true };
    case 'ERRORED':
      return { status: 'Failed', terminal: true, succeeded: false };
    case 'CANCELED':
      return { status: 'Cancelled', terminal: true, succeeded: false };
    default:
      return { status: 'Building', terminal: false };
  }
}

/**
 * Expo build log text -> { phase: code of the current (last) step, phaseName, failedPhase, lines: last lines }.
 * Lines that are not JSON are skipped.
 */
function readBuildLog(text, maxLines = 15) {
  const steps = [];
  const lines = [];
  let failedPhase = null;
  String(text || '')
    .split('\n')
    .forEach((raw) => {
      if (!raw.trim()) return;
      let line;
      try {
        line = JSON.parse(raw);
      } catch {
        return;
      }
      const step = line.buildStepDisplayName || line.phase;
      if (step && steps[steps.length - 1] !== step) steps.push(step);
      if ((line.marker === 'END_PHASE' || line.marker === 'end-step') && line.result === 'fail' && !failedPhase) failedPhase = step;
      if (typeof line.msg === 'string' && line.msg.trim() && !line.marker) lines.push(line.msg.replace(ANSI_COLOUR, '').trimEnd());
    });
  const phase = steps[steps.length - 1] || null;
  return { phase, phaseName: phase ? phaseName(phase) : null, failedPhase, lines: lines.slice(-maxLines) };
}

/** "Waiting in the Expo queue (position 3, about 4 min)" */
function queueText(position, waitSeconds) {
  const parts = [];
  if (Number.isFinite(position) && position > 0) parts.push(`position ${position}`);
  if (Number.isFinite(waitSeconds) && waitSeconds > 0) parts.push(`about ${Math.max(1, Math.round(waitSeconds / 60))} min`);
  return `Waiting in the Expo build queue${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

module.exports = { mapStatus, readBuildLog, phaseName, queueText, PHASE_NAMES };
