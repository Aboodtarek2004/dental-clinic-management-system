import type { Provider, Policy, Claim } from '../../core/models';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const providers = '/insurance/providers';
const policies = '/insurance/policies';
const claims = '/insurance/claims';

@Injectable({ providedIn: 'root' })
export class InsuranceApi {
  private readonly client = inject(ApiClient);
  listProviders(etag: string) {
    return this.client.list<Provider>(providers, etag);
  }
  listPolicies(etag: string) {
    return this.client.list<Policy>(policies, etag);
  }
  listClaims(etag: string) {
    return this.client.list<Claim>(claims, etag);
  }
  saveProvider(row: Provider, existing: boolean) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(providers, row.id) : providers,
      row,
    );
  }
  savePolicy(row: Policy, existing: boolean) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(policies, row.id) : policies,
      row,
    );
  }
  saveClaim(row: Claim, existing: boolean) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(claims, row.id) : claims,
      row,
    );
  }
}
