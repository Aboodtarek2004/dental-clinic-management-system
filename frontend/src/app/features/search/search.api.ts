import { featureQuery } from '../../core/api/feature-query';
import type { MessageKey } from '../../core/i18n/arabic';
interface SearchResult {
  title: string;
  detail: string;
  path: string[];
  params?: Record<string, string>;
}
export interface SearchGroup {
  label: MessageKey;
  icon: string;
  records: SearchResult[];
}

export const searchQuery = (term: () => string, language: () => string) =>
  featureQuery<SearchGroup[]>('/search', () =>
    term() ? { q: term(), language: language() } : undefined,
  );
