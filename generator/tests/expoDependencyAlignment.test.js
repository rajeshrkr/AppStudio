'use strict';
const { EXPO_DEPENDENCIES } = require('../src/constants');

describe('Expo dependency alignment for EAS npm ci', () => {
  test('React and React DOM are pinned to the exact same version', () => {
    expect(EXPO_DEPENDENCIES.react).toMatch(/^\d+\.\d+\.\d+$/);
    expect(EXPO_DEPENDENCIES['react-dom']).toBe(EXPO_DEPENDENCIES.react);
  });
});
