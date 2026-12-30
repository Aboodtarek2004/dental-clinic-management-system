import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient, revision } from './api-client';
@Injectable({ providedIn: 'root' })
export class SessionApi {
  private readonly client = inject(ApiClient);
  async current() {
    const res = await firstValueFrom(
      this.client.http.get<{ profileId: string; doctorCommissions?: boolean }>(
        this.client.base + '/me',
        {
          observe: 'response',
          timeout: 30000,
        },
      ),
    );
    if (!res.body?.profileId) throw new Error('The server returned an invalid employee session.');
    const { profileId, doctorCommissions = true } = res.body;
    if (typeof doctorCommissions !== 'boolean') throw new Error('Invalid clinic pay setting.');
    return { profileId, doctorCommissions, revision: revision(res) };
  }
  setDoctorCommissions(enabled: boolean) {
    return this.client.write('PUT', '/settings/doctor-commissions', { enabled });
  }
}
