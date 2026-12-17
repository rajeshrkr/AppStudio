import { describe, expect, test } from 'vitest';
import { completionPlan } from './completionPlan';

const screens = [
  { ScreenID: 1, ScreenName: 'Login', StatusCode: 'SCREEN_COMPLETED' },
  { ScreenID: 2, ScreenName: 'Home', StatusCode: 'DEVELOPMENT_STARTED' },
  { ScreenID: 3, ScreenName: 'Seats', StatusCode: 'ANALYSIS' },
];

describe('completionPlan', () => {
  test('untested screens get a PASS, unfinished screens are completed', () => {
    const plan = completionPlan(screens, [{ TestID: 5, ScreenID: 1, Result: 'PASS' }]);
    expect(plan.toComplete.map((s) => s.ScreenName)).toEqual(['Home', 'Seats']);
    expect(plan.toTest.map((s) => s.ScreenName)).toEqual(['Home', 'Seats']);
    expect(plan.alreadyCompleted).toBe(1);
    expect(plan.canComplete).toBe(true);
  });

  test('a screen whose latest test failed stops it; a later PASS clears it', () => {
    const failedLast = [
      { TestID: 7, ScreenID: 2, Result: 'FAIL' },
      { TestID: 3, ScreenID: 2, Result: 'PASS' },
    ];
    expect(completionPlan(screens, failedLast).failed.map((s) => s.ScreenName)).toEqual(['Home']);
    expect(completionPlan(screens, failedLast).canComplete).toBe(false);
    const passedLast = [...failedLast, { TestID: 9, ScreenID: 2, Result: 'PASS' }];
    expect(completionPlan(screens, passedLast).canComplete).toBe(true);
  });

  test('no screens: nothing to complete', () => {
    expect(completionPlan([], []).canComplete).toBe(false);
  });
});
