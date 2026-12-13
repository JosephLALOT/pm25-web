import { CityDetails, FORECAST_HOURS } from '../../core/models';
import { chartWindow } from './chart-window';

const HOUR = 3_600_000;
const LAST = Date.parse('2026-11-01T00:00:00Z'); // last observation

// 72 past hours ending at LAST, then h+1 → h+24
const details: CityDetails = {
  usAqi: 100,
  advice: '',
  modelVersion: '1.0.0',
  weather: { condition: 'Sunny', temperature: 27, humidity: 70, windKmh: 6, windDir: 'NE' },
  history: Array.from({ length: 72 }, (_, k) => ({ time: new Date(LAST - (71 - k) * HOUR).toISOString(), pm25: 40 + k % 5 })),
  forecast: Array.from({ length: FORECAST_HOURS }, (_, k) => ({ time: new Date(LAST + (k + 1) * HOUR).toISOString(), model: 42, cams: 41 })),
  forecastSource: 'model',
};

describe('chartWindow', () => {
  it('shows as much history as forecast', () => {
    for (const hours of [6, 12, 24]) {
      const w = chartWindow(details, hours);
      expect(w.forecast.length).toBe(hours);
      expect(w.start).toBe(LAST - hours * HOUR);
      // one point per hour, the last observation included
      expect(w.history.length).toBe(hours + 1);
      expect(Date.parse(w.history[0].time)).toBe(w.start);
    }
  });

  it('zooms in as the horizon gets shorter', () => {
    const span = (hours: number) => {
      const w = chartWindow(details, hours);
      return Date.parse(w.forecast[w.forecast.length - 1].time) - w.start;
    };
    expect(span(6)).toBeLessThan(span(12));
    expect(span(12)).toBeLessThan(span(24));
  });

  it('can show a forecast window before OpenAQ history is available', () => {
    const d = { ...details, history: [] };
    const w = chartWindow(d, 6);
    expect(w.history).toEqual([]);
    expect(w.forecast).toHaveLength(6);
    expect(w.start).toBe(Date.parse(d.forecast[0].time));
  });
});
