import { lighten, PHOTO, placeImage, UNTOUCHED } from './photo-file';

describe('The cut of a photo', () => {
  const edges = (image: { width: number; height: number }, change = {}) => {
    const retouch = { ...UNTOUCHED, ...change };
    const { scale, x, y } = placeImage(image, retouch);
    const isOnSide = retouch.turns % 2 !== 0;
    const width = (isOnSide ? image.height : image.width) * scale;
    const height = (isOnSide ? image.width : image.height) * scale;
    return {
      left: x - width / 2,
      right: x + width / 2,
      top: y - height / 2,
      bottom: y + height / 2,
    };
  };

  it('always fills the photo', () => {
    for (const image of [
      { width: 4000, height: 3000 },
      { width: 100, height: 900 },
      { width: 35, height: 45 },
    ])
      for (const turns of [0, 1, 2, 3])
        for (const side of [-1, 0, 1])
          for (const zoom of [0.5, 1, 3]) {
            const change = { turns, zoom, across: side, down: -side };
            const { left, right, top, bottom } = edges(image, change);
            expect(left).toBeLessThanOrEqual(0.001);
            expect(top).toBeLessThanOrEqual(0.001);
            expect(right).toBeGreaterThanOrEqual(PHOTO.width - 0.001);
            expect(bottom).toBeGreaterThanOrEqual(PHOTO.height - 0.001);
          }
  });

  it('keeps the side that the person wants', () => {
    const wide = { width: 900, height: 450 };
    expect(edges(wide, { across: -1 }).left).toBeCloseTo(0);
    expect(edges(wide, { across: 1 }).right).toBeCloseTo(PHOTO.width);
  });

  it('changes the light without going beyond black and white', () => {
    expect(lighten(100, UNTOUCHED)).toBe(100);
    expect(lighten(250, { brightness: 50, contrast: 0 })).toBe(255);
    expect(lighten(5, { brightness: -50, contrast: 0 })).toBe(0);
    expect(lighten(28, { brightness: 0, contrast: 50 })).toBe(0);
    expect(lighten(128, { brightness: 0, contrast: 50 })).toBe(128);
  });
});
