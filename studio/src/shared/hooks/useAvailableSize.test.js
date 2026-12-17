import { describe, expect, test } from 'vitest';
import { fitCanvasPhone, fitPhone } from './useAvailableSize';

describe('phone fits a laptop screen', () => {
  test('Preview: readable size, phone shortened to the space left; full height on a tall screen', () => {
    const laptop = fitPhone({ deviceWidth: 393, deviceHeight: 852, availableWidth: 800, availableHeight: 400 });
    expect(laptop.scale).toBeGreaterThanOrEqual(0.55);
    expect(laptop.scale).toBeLessThanOrEqual(0.85);
    expect((laptop.visibleHeight + 16) * laptop.scale).toBeLessThanOrEqual(400.5);
    expect(laptop.visibleHeight).toBeLessThan(852);
    const desktop = fitPhone({ deviceWidth: 393, deviceHeight: 852, availableWidth: 900, availableHeight: 900 });
    expect(desktop).toEqual({ scale: 0.85, visibleHeight: 852 });
  });

  test('Designer: phone fills the canvas height, drawn smaller on short canvases', () => {
    const short = fitCanvasPhone({ deviceWidth: 393, canvasWidth: 600, canvasHeight: 460 });
    expect(short.zoom).toBe(0.8);
    expect((short.bodyMinHeight + 44 + 12) * short.zoom).toBeLessThanOrEqual(460 - 20 + 1);
    expect(fitCanvasPhone({ deviceWidth: 393, canvasWidth: 600, canvasHeight: 900 }).zoom).toBe(1);
    expect(fitCanvasPhone({ deviceWidth: 768, canvasWidth: 600, canvasHeight: 900 }).zoom).toBeLessThan(0.8);
  });
});
