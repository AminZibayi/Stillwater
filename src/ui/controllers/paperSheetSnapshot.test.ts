// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { capturePaperSheetTextures } from './paperSheetSnapshot';

describe('capturePaperSheetTextures', () => {
  it('caps texture dimensions at maxDimension while preserving aspect ratio', () => {
    const result = capturePaperSheetTextures({
      sheetEl: null,
      width: 960,
      height: 1280,
      title: 'Dawn Reflections',
      body: 'Calm water remembers every oar stroke.',
      maxDimension: 640,
    });

    expect(result.height).toBe(640);
    expect(result.width).toBe(480);
    expect(result.front.width).toBe(480);
    expect(result.front.height).toBe(640);
    expect(result.back.width).toBe(480);
    expect(result.back.height).toBe(640);
  });

  it('degrades cleanly when image elements are absent or incomplete', () => {
    const incompleteImg = document.createElement('img');
    const result = capturePaperSheetTextures({
      sheetEl: document.createElement('div'),
      width: 320,
      height: 400,
      kicker: 'Field Notes',
      title: 'Lantern Cove',
      backgroundImage: incompleteImg,
      previewImage: incompleteImg,
    });

    expect(result.width).toBe(320);
    expect(result.height).toBe(400);
    expect(result.front).toBeInstanceOf(HTMLCanvasElement);
    expect(result.back).toBeInstanceOf(HTMLCanvasElement);
  });
});
