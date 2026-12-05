import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ApiData } from '../../core/api-data';
import { MapPage } from './map-page';

describe('MapPage', () => {
  let component: MapPage;
  let fixture: ComponentFixture<MapPage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MapPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(MapPage);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows the heatmap by default and toggles it with the button', () => {
    const el: HTMLElement = fixture.nativeElement;
    const button = el.querySelector<HTMLButtonElement>('.heat-toggle')!;
    expect(component.showHeat()).toBe(true);
    expect(el.querySelector('.heat-note')?.textContent).toContain('interpolated');

    button.click();
    fixture.detectChanges();
    expect(component.showHeat()).toBe(false);
    expect(button.textContent).toContain('Show heatmap');
    expect(el.querySelector('.heat-note')).toBeNull();
  });

  it('keeps only the priority cities with the button', () => {
    const data = TestBed.inject(ApiData);
    data.cities.set([
      { id: 'hanoi', name: 'Hanoi', station: 'Hanoi', country: 'VN', lat: 21, lon: 105.8, group: 'vietnam',
        priority: true, pm25: 30, observationTimestamp: '', dataFreshness: 'fresh' },
      { id: 'bangkok', name: 'Bangkok', station: 'Bangkok', country: 'TH', lat: 13.7, lon: 100.5, group: 'other',
        priority: false, pm25: 25, observationTimestamp: '', dataFreshness: 'fresh' },
    ]);
    expect(component.sorted().map(c => c.id)).toEqual(['hanoi', 'bangkok']);

    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('.priority-toggle')!.click();
    fixture.detectChanges();
    expect(component.sorted().map(c => c.id)).toEqual(['hanoi']);
    expect(el.textContent).not.toContain('Other countries');
  });
});
