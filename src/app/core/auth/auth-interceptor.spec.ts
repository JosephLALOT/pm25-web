import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { Auth, FAKE_ADMIN } from './auth';
import { authInterceptor } from './auth-interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let ctrl: HttpTestingController;
  const base = environment.apiBaseUrl;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
  });

  afterEach(() => ctrl.verify());

  it('sends the token to the admin routes once signed in', async () => {
    await TestBed.inject(Auth).login(FAKE_ADMIN.email, FAKE_ADMIN.password);
    http.get(`${base}/admin/cities`).subscribe();
    const req = ctrl.expectOne(`${base}/admin/cities`);
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${environment.devAdminToken}`);
    req.flush({ items: [] });
  });

  it('never sends it to public routes or other hosts', async () => {
    await TestBed.inject(Auth).login(FAKE_ADMIN.email, FAKE_ADMIN.password);
    http.get(`${base}/overview`).subscribe();
    http.get('https://geocoding-api.open-meteo.com/v1/search').subscribe();
    expect(ctrl.expectOne(`${base}/overview`).request.headers.has('Authorization')).toBe(false);
    expect(ctrl.expectOne(r => r.url.startsWith('https://geocoding')).request.headers.has('Authorization')).toBe(false);
  });

  it('sends nothing when signed out', () => {
    http.get(`${base}/admin/cities`).subscribe();
    expect(ctrl.expectOne(`${base}/admin/cities`).request.headers.has('Authorization')).toBe(false);
  });
});
