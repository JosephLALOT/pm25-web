import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AdminApi, AdminCity } from '../../core/admin-api';
import { Auth } from '../../core/auth/auth';

// Back-office, first tab: cities, from GET /admin/cities.
// Users, collection runs and model versions will come as other tabs.
@Component({
  imports: [DatePipe, RouterLink],
  selector: 'app-admin-page',
  styleUrl: './admin-page.scss',
  templateUrl: './admin-page.html',
})
export class AdminPage {
  private api = inject(AdminApi);
  private router = inject(Router);
  readonly auth = inject(Auth);

  readonly cities = signal<AdminCity[]>([]);
  readonly activeCount = computed(() => this.cities().filter(c => c.is_active).length);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly busySlug = signal<string | null>(null);

  // slug of the city just created (router state from the "Add a city" page), highlighted
  readonly created = signal<string | null>(history.state?.created ?? null);

  constructor() {
    void this.reload();
  }

  async reload() {
    this.loading.set(true);
    try {
      this.cities.set(await this.api.listCities());
      this.error.set('');
    } catch (err) {
      this.error.set((err as Error).message);
    } finally {
      this.loading.set(false);
    }
  }

  // "Collect now": POST /admin/collection-runs
  readonly collecting = signal(false);
  readonly collectResult = signal('');

  async collectNow() {
    this.collecting.set(true);
    this.collectResult.set('');
    try {
      const run = await this.api.collectNow();
      const rows = run.items.reduce((n, it) => n + it.rows_upserted, 0);
      const failed = run.items.filter(it => it.status === 'failed').length;
      this.collectResult.set(
        `Collection #${run.id}: ${run.status}, ${rows} rows saved` + (failed ? `, ${failed} failed item(s)` : '') + '.',
      );
    } catch (err) {
      this.collectResult.set((err as Error).message);
    } finally {
      this.collecting.set(false);
    }
  }

  async setActive(slug: string, active: boolean) {
    this.busySlug.set(slug);
    try {
      await this.api.setActive(slug, active);
      await this.reload();
    } catch (err) {
      this.error.set((err as Error).message);
    } finally {
      this.busySlug.set(null);
    }
  }

  async logout() {
    this.auth.logout();
    await this.router.navigateByUrl('/');
  }
}
