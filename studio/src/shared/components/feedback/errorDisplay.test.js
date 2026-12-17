import { describe, expect, test } from 'vitest';
import { technicalRows } from './TechnicalDetails';
import { ApiError, statusMessage } from '../../api/httpClient';

describe('error display', () => {
  test('a failure without a server message still says what happened', () => {
    expect(statusMessage(403)).toMatch(/permission/);
    expect(statusMessage(409)).toMatch(/Reload/);
    expect(statusMessage(502)).toMatch(/not reachable/);
    expect(statusMessage(500)).toMatch(/reference/);
  });

  test('technical details (Admin) list only what the server sent, in a fixed order', () => {
    const e = new ApiError({ status: 400, code: 'REQUIRED_VALUE_MISSING', message: 'A required value was not provided.', technical: { sqlNumber: 515, procedure: 'MobileCode_Screen_Savesp', column: 'ScreenName', table: 'dbo.MobileCode_Screen' } });
    expect(technicalRows(e.technical)).toEqual([
      ['Procedure', 'MobileCode_Screen_Savesp'],
      ['Table / object', 'dbo.MobileCode_Screen'],
      ['Column', 'ScreenName'],
      ['SQL error number', '515'],
    ]);
    expect(technicalRows(new ApiError({ status: 400, message: 'x' }).technical)).toEqual([]);
  });
});
