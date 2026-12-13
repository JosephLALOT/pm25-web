import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AdminCity } from '../../core/admin-api';
import { AdminPage } from './admin-page';

const url = `${environment.apiBaseUrl}/admin/cities`;
const city = (slug: string, is_active = true): AdminCity => ({
  slug, name: slug, country: 'VN', latitude: 21, longitude: 105, timezone: 'Asia/Ho_Chi_Minh',
  is_priority: false, is_active, created_at: '2026-11-01T10:00:00Z',
});

describe('AdminPage', () => {
  let fixture: ComponentFixture<AdminPage>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminPage);
  });

  afterEach(() => http.verify());

  const rows = () => (fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr');

  it('lists the cities of the API', async () => {
    http.expectOne(url).flush({ items: [city('hanoi'), city('yangon', false)] });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(rows().length).toBe(2);
    expect(fixture.componentInstance.activeCount()).toBe(1);
  });

  it('shows the API error', async () => {
    http.expectOne(url).flush({ error: { code: 'FORBIDDEN', message: 'role admin required' } }, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();
    expect(fixture.componentInstance.error()).toContain('403');
  });

  it('deactivates with DELETE, reactivates with PATCH, then reloads', async () => {
    http.expectOne(url).flush({ items: [city('hanoi')] });
    await fixture.whenStable();
    const page = fixture.componentInstance;

    const off = page.setActive('hanoi', false);
    const del = http.expectOne(`${url}/hanoi`);
    expect(del.request.method).toBe('DELETE');
    del.flush(null, { status: 204, statusText: 'No Content' });
    await Promise.resolve();
    await new Promise(r => setTimeout(r));
    http.expectOne(url).flush({ items: [city('hanoi', false)] });
    await off;
    expect(page.cities()[0].is_active).toBe(false);

    const on = page.setActive('hanoi', true);
    const patch = http.expectOne(`${url}/hanoi`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ is_active: true });
    patch.flush(city('hanoi'));
    await new Promise(r => setTimeout(r));
    http.expectOne(url).flush({ items: [city('hanoi')] });
    await on;
    expect(page.cities()[0].is_active).toBe(true);
  });

  it('collects now and shows the result', async () => {
    http.expectOne(url).flush({ items: [city('hanoi')] });
    await fixture.whenStable();
    const page = fixture.componentInstance;
    const done = page.collectNow();
    const req = http.expectOne(`${environment.apiBaseUrl}/admin/collection-runs`);
    expect(req.request.method).toBe('POST');
    req.flush({ id: 7, status: 'partial', items: [
      { city_slug: 'hanoi', api: 'air_quality', status: 'success', rows_upserted: 96 },
      { city_slug: 'hanoi', api: 'weather', status: 'failed', rows_upserted: 0 },
    ] }, { status: 201, statusText: 'Created' });
    await done;
    expect(page.collectResult()).toBe('Collection #7: partial, 96 rows saved, 1 failed item(s).');
  });
});
