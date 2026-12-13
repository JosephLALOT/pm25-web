import { signal } from '@angular/core';
import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiData } from '../../core/api-data';
import { City, CityDetails } from '../../core/models';
import { CityPage, bridged } from './city-page';

// jsdom has no canvas: the chart library is replaced by a fake chart that
// keeps the last options and the legend toggle handler
const chart = vi.hoisted(() => ({
  option: undefined as any,
  onLegend: undefined as ((e: { name: string; selected: Record<string, boolean> }) => void) | undefined,
}));
vi.mock('echarts', () => ({
  init: () => ({
    setOption(o: any) { chart.option = o; },
    on(_event: string, handler: any) { chart.onLegend = handler; },
    getDom() {}, resize() {}, dispose() {},
  }),
}));

const hanoi: City = {
  id: 'hanoi', name: 'Hanoi', station: 'Dragon', country: 'VN', lat: 21.03, lon: 105.85,
  group: 'vietnam', priority: true, pm25: 48.2, observationTimestamp: '2026-11-15T09:00:00Z', dataFreshness: 'fresh',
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
  async function render(d: CityDetails): Promise<{ page: CityPage; text: string; fixture: ComponentFixture<CityPage> }> {
    details = d;
    await TestBed.configureTestingModule({
      imports: [CityPage],
      providers: [provideRouter([]), { provide: ApiData, useClass: FakeData }],
    }).compileComponents();
    const fixture: ComponentFixture<CityPage> = TestBed.createComponent(CityPage);
    fixture.componentRef.setInput('id', 'hanoi');
    await fixture.whenStable();
    return { page: fixture.componentInstance, text: (fixture.nativeElement as HTMLElement).textContent ?? '', fixture };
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

  const withModel: CityDetails = {
    ...base, forecastSource: 'model', modelVersion: 'g20-hourly-f3-replay-v1', stationName: 'Dragon',
    forecast: [{ time: '2026-11-15T10:00:00Z', model: 50.2, cams: 90.0 }],
  };

  it('hides the CAMS curve next to the model until the legend turns it on', async () => {
    const { fixture } = await render(withModel);
    expect(chart.option.legend.selected).toEqual({ 'CAMS forecast': false });
    expect(chart.option.yAxis.max).toBe(60); // 50.2 + 15 %: the hidden 90 does not count

    chart.onLegend!({ name: 'CAMS forecast', selected: { 'CAMS forecast': true } });
    await fixture.whenStable();
    expect(chart.option.legend.selected).toEqual({ 'CAMS forecast': true });
    expect(chart.option.yAxis.max).toBe(110);
  });

  it('keeps the CAMS choice when the horizon changes', async () => {
    const { page, fixture } = await render(withModel);
    chart.onLegend!({ name: 'CAMS forecast', selected: { 'CAMS forecast': true } });
    page.horizon.set(6);
    await fixture.whenStable();
    expect(chart.option.legend.selected).toEqual({ 'CAMS forecast': true });
  });

  it('joins the forecast curves to the last observation, one hour before them', async () => {
    await render({ ...withModel, forecast: [{ time: '2026-11-15T10:00:00Z', model: 50.2, cams: 44.0 }] });
    const [, model, cams] = chart.option.series;
    expect(model.data).toEqual([['2026-11-15T09:00:00Z', 48.2], ['2026-11-15T10:00:00Z', 50.2]]);
    expect(cams.data).toEqual([['2026-11-15T09:00:00Z', 48.2], ['2026-11-15T10:00:00Z', 44.0]]);

    // the tooltip of the last observation does not repeat it for the forecasts
    const at = (seriesName: string) => ({ seriesName, marker: '', value: ['2026-11-15T09:00:00Z', 48.2] });
    const tip: string = chart.option.tooltip.formatter([at('OpenAQ measurements'), at('Our model'), at('CAMS forecast')]);
    expect(tip).toContain('OpenAQ measurements');
    expect(tip).not.toContain('Our model');
  });

  it('renders forecasts without inventing history when OpenAQ has no data', async () => {
    const { text } = await render({
      ...base, history: [], forecastSource: 'cams_fallback',
      forecast: [{ time: '2026-11-15T10:00:00Z', cams: 38.0 }],
    });
    expect(text).toContain('OpenAQ station history is not available yet');
    const [history, , cams] = chart.option.series;
    expect(history.data).toEqual([]);
    expect(cams.data).toEqual([['2026-11-15T10:00:00Z', 38.0]]);
  });

  it('joins the forecast to the last observation even when OpenAQ is delayed', () => {
    const points = [['2026-11-15T12:00:00Z', 50]];
    expect(bridged(points, '2026-11-15T09:00:00Z', 48)).toEqual([['2026-11-15T09:00:00Z', 48], ...points]);
    expect(bridged(points, '2026-11-15T13:00:00Z', 48)).toEqual(points); // forecast already precedes the observation
    expect(bridged([], '2026-11-15T09:00:00Z', 48)).toEqual([]);
  });

  it('shows the CAMS curve when CAMS replaces the model', async () => {
    await render({ ...base, forecastSource: 'cams_fallback', forecast: [{ time: '2026-11-15T10:00:00Z', cams: 38.0 }] });
    expect(chart.option.legend.selected).toEqual({ 'CAMS forecast': true });
  });
});
