import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

// A city as GET /admin/cities returns it (pm25-platform contracts/openapi.yaml, AdminCity).
export interface AdminCity {
  slug: string;         // e.g. 'hanoi', cannot be changed
  name: string;         // e.g. 'Hanoi'
  country: string;      // ISO code, e.g. 'VN'
  latitude: number;     // e.g. 21.0285
  longitude: number;    // e.g. 105.8542
  timezone: string;     // IANA name, e.g. 'Asia/Ho_Chi_Minh'
  is_priority: boolean; // Hanoi area, listed first
  is_active: boolean;   // inactive cities are no longer collected nor listed publicly
  created_at: string;   // ISO date
}

// Result of POST /admin/collection-runs (CollectionRun, items reduced to what the page shows)
export interface CollectionRun {
  id: number;
  status: 'running' | 'success' | 'partial' | 'failed';
  error_message?: string;
  items: { city_slug: string; api: string; status: string; rows_upserted: number }[];
}

// Body of POST /admin/cities (CityCreate)
export type CityCreate = Omit<AdminCity, 'is_active' | 'created_at'>;

// Back-office calls of the API. The bearer token is added by authInterceptor.
// Every method rejects with a readable message (the API's error.message when
// there is one).
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private http = inject(HttpClient);
  private base = `${environment.apiBaseUrl}/admin/cities`;

  // GET /admin/cities: every city, active or not
  async listCities(): Promise<AdminCity[]> {
    const res = await call(this.http.get<{ items: AdminCity[] }>(this.base));
    return res.items;
  }

  // POST /admin/cities: the API then fetches the last 92 days of the city in the background
  createCity(c: CityCreate): Promise<AdminCity> {
    return call(this.http.post<AdminCity>(this.base, c));
  }

  // POST /admin/collection-runs: collects the last day of every active city now (a few seconds)
  collectNow(): Promise<CollectionRun> {
    return call(this.http.post<CollectionRun>(`${environment.apiBaseUrl}/admin/collection-runs`, {}));
  }

  // DELETE /admin/cities/{slug} (soft delete) or PATCH { is_active: true }
  async setActive(slug: string, active: boolean): Promise<void> {
    const url = `${this.base}/${encodeURIComponent(slug)}`;
    if (active) await call(this.http.patch<AdminCity>(url, { is_active: true }));
    else await call(this.http.delete<void>(url));
  }
}

async function call<T>(req: Observable<T>): Promise<T> {
  try {
    return await firstValueFrom(req);
  } catch (err) {
    throw new Error(errorMessage(err));
  }
}

// e.g. 409 { error: { message: 'City already exists: hanoi' } } → 'City already exists: hanoi'
export function errorMessage(err: unknown): string {
  if (!(err instanceof HttpErrorResponse)) return String(err);
  if (err.status === 0) return 'Cannot reach the API (is it running on ' + environment.apiBaseUrl + '?).';
  if (err.status === 401) return 'Not signed in for the API (401): check DEV_ADMIN_TOKEN on the API side.';
  if (err.status === 403) return 'Admin role required (403).';
  if (err.status === 409) return err.error?.error?.message ?? 'Conflict (409).';
  return err.error?.error?.message ?? `Error ${err.status}`;
}
