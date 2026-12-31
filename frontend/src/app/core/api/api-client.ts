import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { apiBaseUrl } from '../../../environments/data-source';
import type { ClinicData } from '../models';

export const API_BASE = new InjectionToken<string | null>('Clinic API base', {
  providedIn: 'root',
  factory: () => apiBaseUrl,
});
export type Collection = Exclude<
  keyof ClinicData,
  'removed' | 'rooms' | 'doctorCommissions' | 'customCategories'
>;
export type Write = { send: (etag: string) => Promise<string>; refresh: Collection[] };

export function revision(response: HttpResponse<unknown>): string {
  const tag = response.headers.get('ETag');
  if (!tag || !/^"[^"]+"$/.test(tag)) throw new Error('The server returned an invalid revision.');
  return tag;
}
export const reloadWorkspace = 'Reload the workspace to check the latest records before saving.';
export function apiError(reason: unknown): Error {
  if (!(reason instanceof HttpErrorResponse))
    return reason instanceof Error ? reason : new Error('The request failed.');
  if (reason.status === 401) return new Error('Sign in to the clinic and reload the workspace.');
  if (reason.status === 403) return new Error('This action is unavailable in your workspace.');
  if (reason.status === 409 || reason.status === 412) return new Error(reloadWorkspace);
  if (reason.status === 0) return new Error('Could not reach the clinic server.');
  if (reason.status >= 400 && reason.status < 500 && typeof reason.error?.detail === 'string') {
    return new Error(reason.error.detail);
  }
  return new Error('The clinic server could not complete the request.');
}

@Injectable({ providedIn: 'root' })
export class ApiClient {
  readonly http = inject(HttpClient);
  readonly base = inject(API_BASE);
  async list<T>(path: string, etag: string, validCodes?: (row: T) => boolean): Promise<T[]> {
    const rows = await firstValueFrom(
      this.http.get<T[]>(this.base + path, {
        headers: { 'If-Match': etag },
        timeout: 30000,
      }),
    );
    if (!Array.isArray(rows)) throw new Error('The server returned an invalid list.');
    if (validCodes && !rows.every(validCodes))
      throw new Error('The server returned an unsupported clinic code.');
    return rows;
  }

  write(
    method: 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    refresh: Collection[] = [],
  ): Write {
    return {
      refresh,
      send: async (etag) =>
        revision(
          await firstValueFrom(
            this.http.request(method, this.base + path, {
              body,
              headers: { 'If-Match': etag },
              observe: 'response',
              timeout: 30000,
            }),
          ),
        ),
    };
  }
  upload<T>(path: string, file: File, fields: Record<string, string> = {}): Promise<T> {
    const form = new FormData();
    form.append('file', file, file.name);
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    return firstValueFrom(this.http.post<T>(this.base + path, form));
  }
  download(path: string): Promise<Blob> {
    return firstValueFrom(this.http.get(this.base + path, { responseType: 'blob' }));
  }
}

export const itemPath = (path: string, id: string) => path + '/' + encodeURIComponent(id);
