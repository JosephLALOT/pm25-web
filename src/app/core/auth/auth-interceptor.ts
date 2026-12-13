import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { Auth } from './auth';

// Adds "Authorization: Bearer …" to the calls of the API's /admin routes, and
// only to them: the token never goes to another host.
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(Auth).accessToken();
  if (!token || !req.url.startsWith(`${environment.apiBaseUrl}/admin/`)) return next(req);
  return next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
};
