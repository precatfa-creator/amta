import type { CustomTaxonomyOptions, Language, ScheduleItem } from '../types';
import {
  ITEM_CATEGORIES,
  ITEM_PRIORITIES,
  ITEM_TYPES,
  getCategoryLabel,
  getCategoryStyle,
  getPriorityDot,
  getPriorityLabel,
  getTypeLabel,
} from './i18n';

/** Item attributes that have their own list page and can be filtered by. */
export type FacetKey = 'type' | 'category' | 'priority' | 'person';
export type ListView = 'types' | 'categories' | 'priorities' | 'people';
export type FacetFilters = Partial<Record<FacetKey, string>>;

interface ListConfig {
  facet: FacetKey;
  /** Where custom values are stored in settings. People exist only through items. */
  customField: keyof CustomTaxonomyOptions | null;
  builtin: readonly string[];
}

export const LIST_CONFIG: Record<ListView, ListConfig> = {
  types: { facet: 'type', customField: 'types', builtin: ITEM_TYPES },
  categories: { facet: 'category', customField: 'categories', builtin: ITEM_CATEGORIES },
  priorities: {
    facet: 'priority',
    customField: 'priorities',
    builtin: [...ITEM_PRIORITIES].reverse(),
  },
  people: { facet: 'person', customField: null, builtin: [] },
};

export function isListView(view: string): view is ListView {
  return Object.prototype.hasOwnProperty.call(LIST_CONFIG, view);
}

/** Custom values are deduplicated case-insensitively, so they must be compared that way too. */
export function sameValue(a: string | undefined, b: string | undefined): boolean {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

export function matchesFacets(item: ScheduleItem, facets: FacetFilters): boolean {
  return (Object.keys(facets) as FacetKey[]).every(
    (key) => facets[key] === undefined || sameValue(item[key], facets[key])
  );
}

export function getFacetLabel(facet: FacetKey, value: string, lang: Language): string {
  if (facet === 'type') return getTypeLabel(value, lang);
  if (facet === 'category') return getCategoryLabel(value, lang);
  if (facet === 'priority') return getPriorityLabel(value, lang);
  return value;
}

export function getFacetDot(facet: FacetKey, value: string): string | undefined {
  if (facet === 'category') return getCategoryStyle(value).dot;
  if (facet === 'priority') return getPriorityDot(value);
  return undefined;
}

/** Built-in values, then custom ones, then any value only found on items. */
export function getFacetValues(
  view: ListView,
  items: ScheduleItem[],
  customOptions: CustomTaxonomyOptions
): string[] {
  const { facet, customField, builtin } = LIST_CONFIG[view];
  const custom = (customField && customOptions[customField]) || [];
  const used = items.filter((i) => !i.deleted).map((i) => i[facet]);
  const values = new Map<string, string>();
  for (const raw of [...builtin, ...custom, ...used]) {
    const value = raw?.trim();
    if (value && !values.has(value.toLowerCase())) values.set(value.toLowerCase(), value);
  }
  return [...values.values()];
}

export interface FacetRow {
  value: string;
  label: string;
  open: number;
  overdue: number;
  total: number;
  isBuiltin: boolean;
}

export function buildFacetRows(
  view: ListView,
  items: ScheduleItem[],
  customOptions: CustomTaxonomyOptions,
  overdueIds: ReadonlySet<string>,
  lang: Language
): FacetRow[] {
  const { facet, builtin } = LIST_CONFIG[view];
  return getFacetValues(view, items, customOptions).map((value) => {
    const matching = items.filter((i) => !i.deleted && sameValue(i[facet], value));
    return {
      value,
      label: getFacetLabel(facet, value, lang),
      open: matching.filter((i) => i.status === 'scheduled').length,
      overdue: matching.filter((i) => overdueIds.has(i.id)).length,
      total: matching.length,
      isBuiltin: builtin.includes(value),
    };
  });
}

/** True when `name` is already taken, including by a built-in label in either language. */
export function isNameTaken(
  facet: FacetKey,
  values: string[],
  name: string,
  renamingFrom?: string
): boolean {
  return values.some(
    (value) =>
      !(renamingFrom !== undefined && sameValue(value, renamingFrom)) &&
      [value, getFacetLabel(facet, value, 'en'), getFacetLabel(facet, value, 'ar')].some((n) =>
        sameValue(n, name)
      )
  );
}

/** Returns only the changed items. */
export function renameFacetValue(
  items: ScheduleItem[],
  facet: FacetKey,
  from: string,
  to: string,
  nowIso: string
): ScheduleItem[] {
  return items
    .filter((i) => !i.deleted && sameValue(i[facet], from))
    .map((i) => ({
      ...i,
      [facet]: to,
      // The server ignores updates older than its copy, which could happen if this clock is behind.
      updatedAt: nowIso > i.updatedAt ? nowIso : i.updatedAt,
    }));
}
