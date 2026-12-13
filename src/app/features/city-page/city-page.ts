import { Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import * as echarts from 'echarts';
import { ApiData } from '../../core/api-data';
import { CATEGORIES, CityDetails, FORECAST_HOURS, ForecastPoint, categoryOf } from '../../core/models';
import { chartWindow } from './chart-window';

@Component({
  imports: [RouterLink, RouterLinkActive, DecimalPipe, DatePipe],
  selector: 'app-city-page',
  styleUrl: './city-page.scss',
  templateUrl: './city-page.html',
})
export class CityPage {
  private data = inject(ApiData);

  // filled by the router: /city/hanoi → id() === 'hanoi'
  readonly id = input.required<string>();

  readonly cities = this.data.cities;
  readonly updatedAt = this.data.updatedAt;

  readonly city = computed(() => this.data.city(this.id()));
  readonly details = computed(() => this.data.details(this.id()));
  readonly category = computed(() => {
    const c = this.city();
    return c ? categoryOf(c.pm25) : undefined;
  });

  readonly last24 = computed(() => {
    const values = (this.details()?.history ?? []).slice(-24).map(p => p.pm25);
    if (values.length === 0) return undefined;
    const sum = values.reduce((total, v) => total + v, 0);
    return { avg: sum / values.length, min: Math.min(...values), max: Math.max(...values) };
  });

  // next 24 hours with the served value: the model, or CAMS when the model could not answer
  readonly next24 = computed(() =>
    (this.details()?.forecast ?? [])
      .slice(0, 24)
      .map(p => ({ time: p.time, value: served(p) }))
      .filter((p): p is { time: string; value: number } => p.value !== undefined),
  );

  readonly peak = computed(() => {
    const points = this.next24();
    if (points.length === 0) return undefined;
    const top = points.reduce((best, p) => (p.value > best.value ? p : best));
    return { value: top.value, time: top.time, cat: categoryOf(top.value) };
  });

  readonly hoursAbove = computed(() => this.next24().filter(p => p.value > 35.4).length);

  // ---------------------------------------------------------------- chart

  // horizon buttons, up to the model's last step (h+24). e.g. { hours: 12, label: '12 h' }
  readonly horizons = [6, 12, FORECAST_HOURS].map(hours => ({ hours, label: `${hours} h` }));
  readonly horizon = signal(FORECAST_HOURS); // selected horizon, in hours

  // CAMS curve next to our model: hidden until the user turns it on in the
  // legend. Kept here because each redraw replaces the chart options.
  readonly showCams = signal(false);

  // the <div #chart> of the HTML (may not exist if the city is unknown)
  private chartEl = viewChild<ElementRef<HTMLDivElement>>('chart');
  private chart?: echarts.ECharts;

  constructor() {
    // fetch current values and history of the city shown (once per city)
    effect(() => this.data.loadDetails(this.id()));

    // redraw every time the div, the city or the horizon changes
    effect(() => {
      const el = this.chartEl()?.nativeElement;
      const d = this.details();
      const hours = this.horizon();
      if (!el || !d) return;

      // the div changed (e.g. after a "not found" page): start over
      if (this.chart && this.chart.getDom() !== el) {
        this.chart.dispose();
        this.chart = undefined;
      }
      if (!this.chart) {
        this.chart = echarts.init(el);
        this.chart.on('legendselectchanged', (e: any) => {
          if (e.name === CAMS) this.showCams.set(e.selected[CAMS]);
        });
      }
      this.chart.setOption(this.buildOption(d, hours, this.showCams()), true);
    });

    // follow the window size, and clean up when leaving the page
    const onResize = () => this.chart?.resize();
    window.addEventListener('resize', onResize);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('resize', onResize);
      this.chart?.dispose();
    });
  }

  private buildOption(d: CityDetails, hours: number, showCams: boolean): echarts.EChartsOption {
    // colors from the CSS variables, so the chart follows light / dark mode
    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue('--ink').trim();
    const muted = css.getPropertyValue('--muted').trim();
    const line = css.getPropertyValue('--line').trim();

    // zoom: the shorter the horizon, the less history, so the forecast is drawn bigger
    const { forecast, history, start } = chartWindow(d, hours);
    const last = d.history[d.history.length - 1];
    const lastObservation = last?.time;

    // [time, value] pairs, the format ECharts expects on a time axis. Hours
    // without a value are left out (e.g. no model line in CAMS fallback).
    const measured = history.map(p => [p.time, p.pm25]);
    const bridge = (points: (string | number)[][]) => last ? bridged(points, last.time, last.pm25) : points;
    const model = bridge(forecast.filter(p => p.model !== undefined).map(p => [p.time, p.model!]));
    const cams = bridge(forecast.filter(p => p.cams !== undefined).map(p => [p.time, p.cams!]));

    // without the model, CAMS is the forecast: always shown at first
    const camsVisible = model.length === 0 || showCams;

    // top of the y axis: highest visible value + 15 %, rounded to 10
    const top = Math.max(1, ...[...measured, ...model, ...(camsVisible ? cams : [])].map(p => p[1] as number));
    const yMax = Math.ceil((top * 1.15) / 10) * 10;

    return {
      animation: false,
      grid: { left: 48, right: 16, top: 24, bottom: 56 },
      xAxis: {
        type: 'time',
        min: start,
        axisLabel: { color: muted },
        axisLine: { lineStyle: { color: line } },
      },
      yAxis: {
        type: 'value',
        name: 'µg/m³',
        max: yMax,
        nameTextStyle: { color: muted },
        axisLabel: { color: muted },
        splitLine: { lineStyle: { color: line } },
      },
      legend: {
        bottom: 0,
        data: model.length > 0 ? [OPENAQ, 'Our model', CAMS] : [OPENAQ, CAMS],
        selected: { [CAMS]: camsVisible },
        textStyle: { color: ink },
      },
      tooltip: {
        trigger: 'axis',
        formatter: (params: any) => {
          // at the last observation, the forecasts only repeat the measured value
          const list = (Array.isArray(params) ? params : [params])
            .filter((p: any) => p.seriesName === OPENAQ || lastObservation === undefined || p.value[0] !== lastObservation);
          if (list.length === 0) return '';
          const time = list[0].value[0] as string;
          const lines = list.map(p => `${p.marker} ${p.seriesName}: <b>${p.value[1]}</b> µg/m³`);
          const label = new Date(time).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
          return [`<b>${label}</b>`, ...lines].join('<br>');
        },
      },
      series: [
        {
          name: OPENAQ,
          type: 'line',
          data: measured,
          showSymbol: false,
          lineStyle: { width: 2.5, color: ink },
          itemStyle: { color: ink },
          // vertical line at the last observation: measured on the left, forecast on the right
          markLine: {
            symbol: 'none',
            label: { formatter: 'last OpenAQ obs.', color: ink },
            lineStyle: { color: ink, type: 'solid' },
            data: lastObservation ? [{ xAxis: lastObservation }] : [],
          },
          // category bands in the background
          markArea: {
            silent: true,
            data: CATEGORIES
              .map((c, i) => ({ from: i === 0 ? 0 : CATEGORIES[i - 1].max, to: Math.min(c.max, yMax), color: c.color }))
              .filter(b => b.from < yMax) // only the bands visible on the chart
              .map(b => [
                { yAxis: b.from, itemStyle: { color: b.color, opacity: 0.08 } },
                { yAxis: b.to },
              ]) as any,
          },
        },
        {
          name: 'Our model',
          type: 'line',
          data: model,
          showSymbol: false,
          lineStyle: { width: 2.5, type: 'dashed', color: ink },
          itemStyle: { color: ink },
        },
        {
          name: CAMS,
          type: 'line',
          data: cams,
          showSymbol: false,
          lineStyle: { width: 2, type: 'dotted', color: muted },
          itemStyle: { color: muted },
        },
      ],
    };
  }
}

// Legend name of the CAMS curve, also used to follow its toggle
const CAMS = 'CAMS forecast';
const OPENAQ = 'OpenAQ measurements';

// Start the forecast curve at the last observation so it connects even when
// OpenAQ is delayed. Only the endpoints are shown; no intermediate values are invented.
// e.g. bridged([['12:00', 50]], '09:00', 48) → [['09:00', 48], ['12:00', 50]]
export function bridged(points: (string | number)[][], lastTime: string, lastValue: number): (string | number)[][] {
  if (points.length === 0) return points;
  const gap = Date.parse(points[0][0] as string) - Date.parse(lastTime);
  return gap > 0 ? [[lastTime, lastValue], ...points] : points;
}

// Value shown for a forecast hour: the model, or CAMS when the model is missing.
// e.g. served({ time, model: 51, cams: 47.2 }) → 51   served({ time, cams: 47.2 }) → 47.2
export function served(p: ForecastPoint): number | undefined {
  return p.model ?? p.cams;
}
