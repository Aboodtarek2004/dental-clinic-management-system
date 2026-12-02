import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient, revision } from './api-client';
@Injectable({ providedIn: 'root' })
export class SessionApi {
  private readonly client = inject(ApiClient);
  async current() {
    const res = await firstValueFrom(
      this.client.http.get<{ profileId: string }>(this.client.base + '/me', {
        observe: 'response',
        timeout: 30000,
      }),
    );
    if (!res.body?.profileId) throw new Error('The server returned an invalid employee session.');
    return { profileId: res.body.profileId, revision: revision(res) };
  }
}
