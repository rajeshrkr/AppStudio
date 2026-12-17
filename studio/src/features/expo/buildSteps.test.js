import { describe, expect, test } from 'vitest';
import { currentStep, stepStates, ago, duration, isActive } from './buildSteps';

const states = (b) => stepStates(b).map((s) => s.state[0]).join('');

describe('build steps', () => {
  test('follows the build from preparing to APK ready', () => {
    expect(states({ Status: 'Preparing', Phase: 'Preparing the app source' })).toBe('cttttt');
    expect(states({ Status: 'Preparing', Phase: 'Linking the Expo project' })).toBe('dctttt');
    expect(states({ Status: 'Preparing', Phase: 'Uploading the app to Expo' })).toBe('ddcttt');
    expect(states({ Status: 'Queued', EasBuildID: 'b', EasStatus: 'IN_QUEUE' })).toBe('dddctt');
    expect(states({ Status: 'Building', EasBuildID: 'b', EasStatus: 'IN_PROGRESS' })).toBe('ddddct');
    expect(states({ Status: 'Completed', EasBuildID: 'b', EasStatus: 'FINISHED' })).toBe('dddddd');
  });

  test('a failure is shown on the step where it stopped', () => {
    expect(states({ Status: 'Failed', Phase: 'Could not start', EasBuildID: null })).toBe('fttttt');
    expect(states({ Status: 'Failed', Phase: 'Linking the Expo project' })).toBe('dftttt');
    expect(states({ Status: 'Failed', EasBuildID: 'b', EasStatus: 'ERRORED' })).toBe('ddddft');
    expect(states({ Status: 'Cancelled', EasBuildID: 'b', EasStatus: 'CANCELED' })).toBe('ddddft');
    expect(currentStep(null)).toBe(0);
  });

  test('helpers', () => {
    const now = new Date('2026-11-18T10:10:00Z').getTime();
    expect(ago('2026-11-18T10:09:50Z', now)).toBe('10 s ago');
    expect(ago('2026-11-18T10:05:00Z', now)).toBe('5 min ago');
    expect(duration('2026-11-18T10:00:00Z', null, now)).toBe('10 min');
    expect(isActive({ Status: 'Queued' })).toBe(true);
    expect(isActive({ Status: 'Completed' })).toBe(false);
  });
});
