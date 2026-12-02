import { signal } from '@angular/core';
import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiData } from '../../core/api-data';
import { City, CityDetails } from '../../core/models';
import { CityPage } from './city-page';

// jsdom has no canvas: the chart library is replaced by a no-op chart
vi.mock('echarts', () => ({
  init: () => ({ setOption() {}, getDom() {}, resize() {}, dispose() {} }),
}));

const hanoi: City = {
  id: 'hanoi', name: 'Hanoi', station: 'Dragon', country: 'VN', lat: 21.03, lon: 105.85,
  group: 'vietnam', pm25: 48.2, observationTimestamp: '2026-11-15T09:00:00Z', dataFreshness: 'fresh',
};

const base: CityDetails = {
  usAqi: 132, advice: 'Sensitive groups: limit outdoor activity.', modelVersion: '—',
  weather: { condition: 'Cloudy', temperature: 29, humidity: 64, windKmh: 10, windDir: 'SE' },
  history: [{ time: '2026-11-15T08:00:00Z', pm25: 47.1 }, { time: '2026-11-15T09:00:00Z', pm25: 48.2 }],
  forecast: [],
  forecastSource: 'none',
};

// the city page reads this; each test sets it before creating the component
let details: CityDetails = base;

class FakeData {
  cities = signal([hanoi]);
  updatedAt = '16:00';
  city = (id: string) => (id === 'hanoi' ? hanoi : undefined);
  details = (id: string) => (id === 'hanoi' ? details : undefined);
  loadDetails() {}
}

describe('CityPage', () => {
  async function render(d: CityDetails): Promise<{ page: CityPage; text: string }> {
    details = d;
    await TestBed.configureTestingModule({
      imports: [CityPage],
      providers: [provideRouter([]), { provide: ApiData, useClass: FakeData }],
    }).compileComponents();
    const fixture: ComponentFixture<CityPage> = TestBed.createComponent(CityPage);
    fixture.componentRef.setInput('id', 'hanoi');
    await fixture.whenStable();
    return { page: fixture.componentInstance, text: (fixture.nativeElement as HTMLElement).textContent ?? '' };
  }

  it('shows no forecast line or forecast cards without a forecast', async () => {
    const { page, text } = await render(base);
    expect(page).toBeTruthy();
    expect(text).toContain('Hanoi');
    expect(text).toContain('Forecast station: Dragon');
    expect(text).toContain('Sensitive groups: limit outdoor activity.');
    expect(text).toContain('No forecast available.');
    expect(text).not.toContain('Forecast peak');
  });

  it('shows the model forecast, its station and the 6 / 12 / 24 h horizons', async () => {
    const { page, text } = await render({
      ...base, forecastSource: 'model', modelVersion: 'g20-hourly-f3-replay-v1', stationName: 'Dragon',
      forecast: [
        { time: '2026-11-15T10:00:00Z', model: 50.2, cams: 44.0 },
        { time: '2026-11-15T11:00:00Z', model: 61.0, cams: 45.1 },
        { time: '2026-11-15T12:00:00Z', model: 30.5, cams: 40.0 },
      ],
    });
    expect(page.horizons.map(h => h.hours)).toEqual([6, 12, 24]);
    expect(text).toContain('Forecast for station Dragon by model g20-hourly-f3-replay-v1');
    expect(text).toContain('Forecast peak');
    expect(page.peak()?.value).toBe(61.0);
    expect(page.hoursAbove()).toBe(2);
    expect(text).not.toContain('not available');
  });

  it('shows a notice and uses CAMS values when CAMS replaces the model', async () => {
    const { page, text } = await render({
      ...base, forecastSource: 'cams_fallback', fallbackReason: 'model_unavailable',
      forecast: [{ time: '2026-11-15T10:00:00Z', cams: 38.0 }, { time: '2026-11-15T11:00:00Z', cams: 30.0 }],
    });
    expect(text).toContain('Our model forecast is not available for Hanoi right now');
    expect(page.peak()?.value).toBe(38.0);
    expect(page.hoursAbove()).toBe(1);
  });
});
