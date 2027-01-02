import type { AppView } from '../types';

export interface Route {
  view: AppView;
  /** Second path segment: the opened value on list pages, or the article on help pages. */
  param: string | null;
}

const APP_VIEWS: readonly AppView[] = [
  'today',
  'calendar',
  'tasks',
  'assistant',
  'types',
  'categories',
  'priorities',
  'people',
  'help',
  'trash',
  'settings',
  'profile',
  'about',
];

const VIEWS_WITH_PARAM: readonly AppView[] = ['types', 'categories', 'priorities', 'people', 'help'];

function toView(value: string | null | undefined): AppView | undefined {
  return APP_VIEWS.find((v) => v === value?.toLowerCase());
}

function decodeSegment(segment: string | undefined): string | null {
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export function buildPath(view: AppView, param: string | null = null): string {
  return param === null ? `/${view}` : `/${view}/${encodeURIComponent(param)}`;
}

/** Also accepts the older `/?view=calendar` links used by notifications and app shortcuts. */
export function parseRoute(pathname: string, search = ''): Route {
  const [first, second] = pathname.split('/').filter(Boolean);
  const view = toView(first);
  if (view) {
    return { view, param: VIEWS_WITH_PARAM.includes(view) ? decodeSegment(second) : null };
  }
  return { view: toView(new URLSearchParams(search).get('view')) ?? 'today', param: null };
}
