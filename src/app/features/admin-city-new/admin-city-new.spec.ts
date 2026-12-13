import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AdminCityNew, GEOCODING_URL, check, slugify } from './admin-city-new';

const url = `${environment.apiBaseUrl}/admin/cities`;

describe('AdminCityNew', () => {
  let fixture: ComponentFixture<AdminCityNew>;
  let page: AdminCityNew;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminCityNew],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminCityNew);
    page = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('makes slugs from Vietnamese names', () => {
    expect(slugify('Hồ Chí Minh City')).toBe('ho-chi-minh-city');
    expect(slugify('Bắc Ninh')).toBe('bac-ninh');
    expect(slugify('Đà Nẵng')).toBe('da-nang');
  });

  it('fills the form from an Open-Meteo search result', async () => {
    page.query = 'Da Nang';
    const done = page.search();
    const req = http.expectOne(r => r.url === GEOCODING_URL);
    expect(req.request.params.get('name')).toBe('Da Nang');
    req.flush({ results: [{ name: 'Đà Nẵng', country: 'Vietnam', country_code: 'VN', latitude: 16.06778, longitude: 108.22083, timezone: 'Asia/Ho_Chi_Minh' }] });
    await done;

    page.pick(page.places()[0]);
    expect(page.form).toMatchObject({ slug: 'da-nang', name: 'Đà Nẵng', country: 'VN', latitude: 16.0678, longitude: 108.2208, timezone: 'Asia/Ho_Chi_Minh' });
  });

  it('refuses an invalid form without calling the API', async () => {
    page.form = { slug: 'Bad Slug', name: 'X', country: 'VN', latitude: 1, longitude: 1, timezone: 'Asia/Bangkok', is_priority: false };
    await page.submit();
    expect(page.error()).toContain('Slug');
    expect(check({ ...page.form, slug: 'ok', latitude: 95 })).toContain('Latitude');
  });

  it('posts the city and goes back to the list', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.form = { slug: 'da-nang', name: ' Da Nang ', country: 'vn', latitude: 16.07, longitude: 108.22, timezone: 'Asia/Ho_Chi_Minh', is_priority: false };
    const done = page.submit();
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({ slug: 'da-nang', name: 'Da Nang', country: 'VN' });
    req.flush({ ...req.request.body, is_active: true, created_at: '2026-12-05T08:00:00Z' }, { status: 201, statusText: 'Created' });
    await done;
    expect(navigate).toHaveBeenCalledWith('/admin', { state: { created: 'da-nang' } });
  });

  it('shows the API message on a duplicate', async () => {
    page.form = { slug: 'hanoi', name: 'Hanoi', country: 'VN', latitude: 21, longitude: 105, timezone: 'Asia/Ho_Chi_Minh', is_priority: false };
    const done = page.submit();
    http.expectOne(url).flush({ error: { code: 'ALREADY_EXISTS', message: 'City already exists: hanoi' } }, { status: 409, statusText: 'Conflict' });
    await done;
    expect(page.error()).toBe('City already exists: hanoi');
  });
});
