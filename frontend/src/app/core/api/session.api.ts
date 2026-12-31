import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from './api-client';
@Injectable({ providedIn: 'root' })
export class SessionApi {
  private readonly client = inject(ApiClient);
  async current() {
    const session = await firstValueFrom(
      this.client.http.get<{ profileId: string; doctorCommissions?: boolean }>(
        this.client.base + '/me',
        {
          cache: 'no-store',
          timeout: 30000,
        },
      ),
    );
    if (!session?.profileId) throw new Error('The server returned an invalid employee session.');
    const { profileId, doctorCommissions = true } = session;
    if (typeof doctorCommissions !== 'boolean') throw new Error('Invalid clinic pay setting.');
    return { profileId, doctorCommissions };
  }
  setDoctorCommissions(enabled: boolean) {
    return this.client.write('PUT', '/settings/doctor-commissions', { enabled });
  }
}
