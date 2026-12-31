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
    // The workspace starts empty and publishes fresh records after each successful save.
    if (!filters || !store.data().staff.length) return undefined;
    return { url: base + path, params: filters, cache: 'no-store', timeout: 30000 };
  });
}
