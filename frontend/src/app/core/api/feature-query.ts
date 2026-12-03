import { inject } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { API_BASE } from './api-client';
import { ClinicStore } from '../clinic-store';

// Created in the component's injection context so navigation cancels pending requests.
export function featureQuery<T>(path: string, params: () => Record<string, string> | undefined) {
  const base = inject(API_BASE);
  if (base === null) return undefined;
  const store = inject(ClinicStore);
  return httpResource<T>(() => {
    const filters = params();
    const etag = store.revision();
    return filters && etag
      ? { url: base + path, params: filters, headers: { 'If-Match': etag }, timeout: 30000 }
      : undefined;
  });
}
