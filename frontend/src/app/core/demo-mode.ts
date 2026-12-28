import { apiBaseUrl } from '../../environments/data-source';

// Freeze the selection for this window. Other tabs may be editing the other clinic.
const key = 'dental-clinic-os.v2.workspace';
export function selectedSample(): boolean {
  if (apiBaseUrl !== null) return false;
  try {
    return localStorage.getItem(key) === 'sample';
  } catch {
    return false;
  }
}
export const sampleMode = selectedSample();
export const profileKey = sampleMode ? 'dental-profile.sample' : 'dental-profile';
export const fileDatabase = sampleMode ? 'dental-clinic-files-v2-sample' : 'dental-clinic-files-v2';

export function switchDemo(): void {
  if (apiBaseUrl !== null) return;
  localStorage.setItem(key, sampleMode ? 'original' : 'sample');
  // Start at the home route. Do not reuse a detail URL, form, or outstanding requests across clinics.
  window.location.replace(document.baseURI);
}
