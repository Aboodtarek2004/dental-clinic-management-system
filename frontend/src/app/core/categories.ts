import type { ClinicData } from './models';
import { searchText } from './i18n/search';

// Match the stored key and its Arabic label even if the user switches languages.
export const categoryNames = {
  expenses: {
    Rent: 'إيجار',
    Electricity: 'كهرباء',
    Water: 'مياه',
    Internet: 'إنترنت',
    Maintenance: 'صيانة',
    Salaries: 'رواتب',
    Other: 'أخرى',
  },
  inventory: {
    Consumables: 'مواد استهلاكية',
    Restorative: 'مواد ترميمية',
    PPE: 'معدات الوقاية الشخصية',
    Sterilisation: 'التعقيم',
  },
} as const;
export type CategoryKind = keyof typeof categoryNames;
export const categoryLimit = 100;

export function cleanCategory(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}
export function validCategory(value: string): boolean {
  return (
    typeof value === 'string' && !!searchText(value) && cleanCategory(value).length <= categoryLimit
  );
}
export function categoryLabel(kind: CategoryKind, value: string, language: string) {
  const labels: Readonly<Record<string, string>> = categoryNames[kind];
  return language === 'ar' && Object.hasOwn(labels, value) ? labels[value] : value;
}

/** Build each list from clinic data, including categories used before a category list existed. */
export class CategoryList {
  private readonly names = new Map<string, string>();
  readonly options: string[];
  constructor(
    data: ClinicData,
    readonly kind: CategoryKind,
  ) {
    const defaults = categoryNames[kind];
    for (const [name, ar] of Object.entries(defaults)) {
      this.names.set(searchText(name), name);
      this.names.set(searchText(ar), name);
    }
    const custom = new Set<string>();
    const add = (value: string) => {
      const key = searchText(value);
      if (!key || this.names.has(key)) return;
      const name = cleanCategory(value);
      this.names.set(key, name);
      custom.add(name);
    };
    data.customCategories?.[kind]?.forEach(add);
    for (const row of data[kind]) add(row.category);
    this.options = [...Object.keys(defaults), ...[...custom].sort((a, b) => a.localeCompare(b))];
  }
  find(value: string) {
    return this.names.get(searchText(value));
  }
  resolve(value: string) {
    return this.find(value) ?? cleanCategory(value);
  }
}

// Commit with the record so cancellation or a failed payment cannot create an unused option.
export function withCategory(data: ClinicData, kind: CategoryKind, name: string): ClinicData {
  const list = data.customCategories?.[kind] ?? [];
  if (Object.hasOwn(categoryNames[kind], name) || list.includes(name)) return data;
  return { ...data, customCategories: { ...data.customCategories, [kind]: [...list, name] } };
}
