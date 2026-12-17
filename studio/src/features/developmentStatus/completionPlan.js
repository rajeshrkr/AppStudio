/**
 * What "Complete application" will change, worked out from the status page data
 * (same rules as MobileCode_Project_CompleteApplication_sp, which decides for real).
 *
 * @param screens [{ ScreenID, ScreenName, StatusCode }]
 * @param tests   [{ TestID, ScreenID, Result }] (any order)
 * @returns { toComplete, toTest, failed, alreadyCompleted, canComplete }
 *   toComplete: screens that move to Screen Completed
 *   toTest:     screens with no functional test yet (a PASS is recorded for them)
 *   failed:     screens whose latest test is FAIL (these stop the one-click completion)
 */
export function completionPlan(screens = [], tests = []) {
  const latest = new Map();
  tests.forEach((t) => {
    const seen = latest.get(t.ScreenID);
    if (!seen || t.TestID > seen.TestID) latest.set(t.ScreenID, t);
  });
  const toComplete = screens.filter((s) => s.StatusCode !== 'SCREEN_COMPLETED');
  const toTest = screens.filter((s) => !latest.has(s.ScreenID));
  const failed = screens.filter((s) => latest.get(s.ScreenID)?.Result === 'FAIL');
  return {
    toComplete,
    toTest,
    failed,
    alreadyCompleted: screens.length - toComplete.length,
    canComplete: screens.length > 0 && failed.length === 0,
  };
}
