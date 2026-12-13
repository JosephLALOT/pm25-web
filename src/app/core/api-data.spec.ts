import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { environment } from '../../environments/environment';
import { ApiData, compass, condition, toForecast } from './api-data';

describe('ApiData', () => {
  let data: ApiData;
  let http: HttpTestingController;
  const base = environment.apiBaseUrl;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    data = TestBed.inject(ApiData);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('maps /overview to cities and skips cities without data', async () => {
    const done = data.load();
    http.expectOne(`${base}/overview`).flush({
      items: [
        { slug: 'hanoi', name: 'Hanoi', country: 'VN', latitude: 21.03, longitude: 105.85, is_priority: true,
          station_name: 'Dragon', time: '2026-11-15T09:00:00Z', pm2_5: 27.8, stale: false },
        { slug: 'bangkok', name: 'Bangkok', country: 'TH', latitude: 13.76, longitude: 100.5,
          time: '2026-11-15T06:00:00Z', pm2_5: 20.1, stale: true },
        // no data yet: the contract omits time and pm2_5
        { slug: 'manila', name: 'Manila', country: 'PH', latitude: 14.6, longitude: 120.98, stale: true },
      ],
    });
    await done;

    expect(data.cities().map(c => c.id)).toEqual(['hanoi', 'bangkok']);
    expect(data.city('hanoi')).toMatchObject({ station: 'Dragon', group: 'vietnam', priority: true, pm25: 27.8, dataFreshness: 'fresh' });
    expect(data.city('bangkok')).toMatchObject({ station: '', group: 'other', priority: false, dataFreshness: 'stale' });
  });

  it('loads current + history + forecast once per city', () => {
    data.loadDetails('hanoi');
    data.loadDetails('hanoi'); // already loading: no second request
    http.expectOne(`${base}/cities/hanoi/current`).flush({
      city_slug: 'hanoi', us_aqi: 139, advice: 'Sensitive groups: limit outdoor activity.', stale: false,
      weather: { time: '2026-11-15T09:00:00Z', temperature_c: 28.6, relative_humidity_pct: 64,
                 wind_speed_kmh: 10.4, wind_direction_deg: 124, weather_code: 3 },
    });
    http.expectOne(`${base}/cities/hanoi/history?hours=72`).flush({
      city_slug: 'hanoi',
      points: [
        { time: '2026-11-15T08:00:00Z', pm2_5: 29.9 },
        { time: '2026-11-15T09:00:00Z', pm2_5: 31.2, us_aqi: 92 },
      ],
    });
    http.expectOne(`${base}/cities/hanoi/forecast?horizon=24h`).flush({
      city_slug: 'hanoi', generated_at: '2026-11-15T09:00:00Z', unit: 'µg/m³',
      source: 'model', model_version: 'g20-hourly-f3-replay-v1', station_name: 'Dragon',
      points: [
        { time: '2026-11-15T10:00:00Z', horizon_h: 1, pm2_5: 33.4, category: 'moderate', cams_pm2_5: 30.1 },
        { time: '2026-11-15T11:00:00Z', horizon_h: 2, pm2_5: 35.0, category: 'moderate' },
      ],
    });

    const d = data.details('hanoi')!;
    expect(d.usAqi).toBe(139);
    expect(d.weather).toEqual({ condition: 'Cloudy', temperature: 29, humidity: 64, windKmh: 10, windDir: 'SE' });
    expect(d.history).toEqual([
      { time: '2026-11-15T08:00:00Z', pm25: 29.9 },
      { time: '2026-11-15T09:00:00Z', pm25: 31.2 },
    ]);
    expect(d.forecastSource).toBe('model');
    expect(d.modelVersion).toBe('g20-hourly-f3-replay-v1');
    expect(d.stationName).toBe('Dragon');
    expect(d.forecast).toEqual([
      { time: '2026-11-15T10:00:00Z', model: 33.4, cams: 30.1 },
      { time: '2026-11-15T11:00:00Z', model: 35.0, cams: undefined },
    ]);

    data.loadDetails('hanoi'); // loaded: no request
  });

  it('maps a city without data or weather', () => {
    data.loadDetails('manila');
    http.expectOne(`${base}/cities/manila/current`).flush({ city_slug: 'manila', stale: true });
    http.expectOne(`${base}/cities/manila/history?hours=72`).flush({ city_slug: 'manila', points: [] });
    http.expectOne(`${base}/cities/manila/forecast?horizon=24h`).flush({
      city_slug: 'manila', generated_at: '2026-11-15T09:00:00Z', unit: 'µg/m³',
      source: 'cams_fallback', fallback_reason: 'city_not_covered', points: [],
    });

    const d = data.details('manila')!;
    expect(d.history).toEqual([]);
    expect(d.advice).toBe('');
    expect(d.forecastSource).toBe('cams_fallback');
    expect(d.forecast).toEqual([]);
  });

  it('still shows the city when its forecast fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    data.loadDetails('hanoi');
    http.expectOne(`${base}/cities/hanoi/current`).flush({ city_slug: 'hanoi', us_aqi: 80, stale: false });
    http.expectOne(`${base}/cities/hanoi/history?hours=72`).flush({ city_slug: 'hanoi', points: [] });
    http.expectOne(`${base}/cities/hanoi/forecast?horizon=24h`)
      .flush({ error: { code: 'INTERNAL', message: 'internal error' } }, { status: 500, statusText: 'Error' });

    const d = data.details('hanoi')!;
    expect(d.usAqi).toBe(80);
    expect(d.forecastSource).toBe('none');
    expect(d.forecast).toEqual([]);
  });

  it('puts the CAMS value in cams when CAMS replaces the model', () => {
    const f = toForecast({
      source: 'cams_fallback', fallback_reason: 'model_unavailable',
      points: [{ time: '2026-11-15T10:00:00Z', horizon_h: 1, pm2_5: 41.5, cams_pm2_5: 41.5 }],
    });
    expect(f.forecastSource).toBe('cams_fallback');
    expect(f.fallbackReason).toBe('model_unavailable');
    expect(f.forecast).toEqual([{ time: '2026-11-15T10:00:00Z', model: undefined, cams: 41.5 }]);
  });

  it('has no model info until the API serves /model/info', () => {
    expect(data.modelInfo).toBeNull();
  });

  it('converts weather codes and wind directions', () => {
    expect([0, 2, 45, 61, 95].map(condition)).toEqual(['Sunny', 'Cloudy', 'Cloudy', 'Rainy', 'Rainy']);
    expect([0, 44, 124, 180, 350].map(compass)).toEqual(['N', 'NE', 'SE', 'S', 'N']);
  });
});
