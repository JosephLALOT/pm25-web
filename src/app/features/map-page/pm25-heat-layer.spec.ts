import { FADE_KM, MAX_ALPHA, PLATEAU_KM, colorFor, distanceKm, fadeAlpha, fieldAt, heatImage } from './pm25-heat-layer';

const hanoi = { lat: 21.03, lon: 105.85, pm25: 62 };
const haiphong = { lat: 20.86, lon: 106.68, pm25: 28 };

describe('heatmap field', () => {
  it('uses exactly the category color of the value, like the markers', () => {
    expect(colorFor(5)).toEqual([0, 228, 0]);      // Good
    expect(colorFor(12)).toEqual([255, 255, 0]);   // Moderate: yellow, not green-yellow
    expect(colorFor(35.4)).toEqual([255, 255, 0]);
    expect(colorFor(48.2)).toEqual([255, 126, 0]); // USG
  });

  it('keeps the value of the city near it, despite a far cleaner city', () => {
    const vientiane = { lat: 17.97, lon: 102.6, pm25: 20 };       // Moderate
    const phnomPenh = { lat: 11.56, lon: 104.93, pm25: 5 };       // Good, ~750 km away
    const near = fieldAt([vientiane, phnomPenh], 17.6, 102.6).value; // ~40 km from Vientiane
    expect(colorFor(near)).toEqual([255, 255, 0]);
  });

  it('measures distances in km', () => {
    expect(distanceKm(21.03, 105.85, 20.86, 106.68)).toBeCloseTo(88, -1); // Hanoi – Hai Phong
  });

  it('gives the exact city value on a city and a mix in between', () => {
    expect(fieldAt([hanoi, haiphong], hanoi.lat, hanoi.lon)).toEqual({ value: 62, nearestKm: 0 });
    const mid = fieldAt([hanoi, haiphong], 20.945, 106.265).value;
    expect(mid).toBeGreaterThan(28);
    expect(mid).toBeLessThan(62);
  });

  it('keeps its opacity around a city, then fades out smoothly', () => {
    expect(MAX_ALPHA).toBe(0.6);
    expect(fadeAlpha(0)).toBe(MAX_ALPHA);
    expect(fadeAlpha(PLATEAU_KM)).toBe(MAX_ALPHA);
    expect(fadeAlpha((PLATEAU_KM + FADE_KM) / 2)).toBeCloseTo(MAX_ALPHA / 2);
    expect(fadeAlpha(300)).toBeGreaterThan(fadeAlpha(400));
    expect(fadeAlpha(FADE_KM)).toBe(0);
    expect(fadeAlpha(2 * FADE_KM)).toBe(0);
  });

  it('blends two cities with an inverse distance weighting of power 2', () => {
    const a = { lat: 0, lon: 0, pm25: 10 };
    const b = { lat: 0, lon: 2, pm25: 40 };
    expect(fieldAt([a, b], 0, 0.5).value).toBeCloseTo((9 * 10 + 40) / 10); // distances 1:3, weights 9:1
  });

  it('has no image without cities', () => {
    expect(heatImage([])).toBeNull();
  });
});
