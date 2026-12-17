/**
 * Steps of an Expo APK build for the monitor, from the build row (Status, Phase) the server keeps up to date.
 * Status: Preparing -> Queued -> Building -> Completed | Failed | Cancelled.
 */
export const STEPS = [
  { key: 'export', label: 'Prepare app source' },
  { key: 'link', label: 'Link Expo project' },
  { key: 'upload', label: 'Upload to Expo' },
  { key: 'queue', label: 'Wait in queue' },
  { key: 'build', label: 'Build on Expo' },
  { key: 'done', label: 'APK ready' },
];

export const ACTIVE = ['Preparing', 'Queued', 'Building'];
export const isActive = (build) => Boolean(build && ACTIVE.includes(build.Status));

/** Index of the step the build is at (for a failed build: where it stopped). */
export function currentStep(build) {
  if (!build) return 0;
  const phase = String(build.Phase || '');
  if (build.Status === 'Completed') return STEPS.length - 1;
  if (build.Status === 'Queued') return 3;
  if (build.Status === 'Building' || build.EasBuildID) return build.EasStatus && build.EasStatus !== 'IN_QUEUE' && build.EasStatus !== 'NEW' ? 4 : 3;
  if (/link/i.test(phase)) return 1;
  if (/upload/i.test(phase)) return 2;
  return 0;
}

/** [{ key, label, state: 'done' | 'current' | 'failed' | 'todo' }] */
export function stepStates(build) {
  const at = currentStep(build);
  const stopped = build && ['Failed', 'Cancelled'].includes(build.Status);
  return STEPS.map((s, i) => {
    if (build?.Status === 'Completed') return { ...s, state: 'done' };
    if (i < at) return { ...s, state: 'done' };
    if (i === at) return { ...s, state: stopped ? 'failed' : 'current' };
    return { ...s, state: 'todo' };
  });
}

/** "12 s ago", "3 min ago" */
export function ago(value, now = Date.now()) {
  if (!value) return '';
  const s = Math.max(0, Math.round((now - new Date(value).getTime()) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

/** Minutes between start and finish (or now). */
export function duration(start, end, now = Date.now()) {
  if (!start) return '';
  const m = Math.max(0, Math.round(((end ? new Date(end).getTime() : now) - new Date(start).getTime()) / 60000));
  return m < 1 ? 'under 1 min' : `${m} min`;
}

export const ENVIRONMENT_OF_PROFILE = { preview: 'Development API', 'preview-testing': 'Testing API' };
/** "Development API" for Studio builds; an external app's own eas.json profile is shown by name (it may also be "preview"). */
export const profileLabel = (profile, external) => (external ? `profile ${profile}` : ENVIRONMENT_OF_PROFILE[profile] || profile);
