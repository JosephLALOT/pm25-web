import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AdminApi, CityCreate } from '../../core/admin-api';

// One result of the Open-Meteo geocoding API, used only to fill the form.
// e.g. { name: 'Da Nang', country_code: 'VN', latitude: 16.07, longitude: 108.22, timezone: 'Asia/Ho_Chi_Minh' }
export interface Place {
  name: string;
  country?: string;
  country_code?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';

// "Add a city" page: POST /admin/cities. The city starts without any data;
// the API then backfills its last 92 days from Open-Meteo (by latitude /
// longitude) and the hourly collection keeps it up to date.
@Component({
  imports: [FormsModule, RouterLink],
  selector: 'app-admin-city-new',
  styleUrl: './admin-city-new.scss',
  templateUrl: './admin-city-new.html',
})
export class AdminCityNew {
  private api = inject(AdminApi);
  private http = inject(HttpClient);
  private router = inject(Router);

  // Search on Open-Meteo, to avoid typing coordinates by hand
  query = '';
  readonly places = signal<Place[]>([]);
  readonly searching = signal(false);
  readonly searchError = signal('');

  form: CityCreate = { slug: '', name: '', country: '', latitude: 0, longitude: 0, timezone: '', is_priority: false };
  private slugEdited = false;
  readonly error = signal('');
  readonly saving = signal(false);

  async search() {
    const q = this.query.trim();
    if (q.length < 2) return;
    this.searching.set(true);
    this.searchError.set('');
    try {
      const res = await firstValueFrom(
        this.http.get<{ results?: Place[] }>(GEOCODING_URL, { params: { name: q, count: 8, language: 'en', format: 'json' } }),
      );
      this.places.set(res.results ?? []);
      if (!res.results?.length) this.searchError.set('No place found.');
    } catch {
      this.searchError.set('Search unavailable: fill the fields by hand.');
    } finally {
      this.searching.set(false);
    }
  }

  pick(p: Place) {
    this.form = {
      ...this.form,
      name: p.name,
      country: p.country_code ?? '',
      latitude: round4(p.latitude),
      longitude: round4(p.longitude),
      timezone: p.timezone ?? '',
    };
    this.slugEdited = false;
    this.form.slug = slugify(p.name);
    this.places.set([]);
  }

  nameChanged() {
    if (!this.slugEdited) this.form.slug = slugify(this.form.name);
  }

  slugChanged() {
    this.slugEdited = true;
  }

  async submit() {
    const city: CityCreate = {
      ...this.form,
      slug: this.form.slug.trim(),
      name: this.form.name.trim(),
      country: this.form.country.trim().toUpperCase(),
      latitude: Number(this.form.latitude),
      longitude: Number(this.form.longitude),
      timezone: this.form.timezone.trim(),
    };
    const invalid = check(city);
    if (invalid) {
      this.error.set(invalid);
      return;
    }
    this.saving.set(true);
    this.error.set('');
    try {
      const created = await this.api.createCity(city);
      await this.router.navigateByUrl('/admin', { state: { created: created.slug } });
    } catch (err) {
      this.error.set((err as Error).message);
    } finally {
      this.saving.set(false);
    }
  }
}

// Same rules as the API, checked first for a quicker message (the API checks again).
export function check(c: CityCreate): string | null {
  if (!/^[a-z0-9-]{1,64}$/.test(c.slug)) return 'Slug: lowercase letters, digits and "-" only.';
  if (!c.name) return 'Name is required.';
  if (!/^[A-Z]{2}$/.test(c.country)) return 'Country: two capital letters, e.g. VN.';
  if (!(c.latitude >= -90 && c.latitude <= 90)) return 'Latitude must be between -90 and 90.';
  if (!(c.longitude >= -180 && c.longitude <= 180)) return 'Longitude must be between -180 and 180.';
  if (!c.timezone) return 'Time zone is required, e.g. Asia/Ho_Chi_Minh.';
  return null;
}

// e.g. 'Hồ Chí Minh City' → 'ho-chi-minh-city', 'Bắc Ninh' → 'bac-ninh'
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}
