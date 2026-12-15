import type { RangePreset } from './time';

export const rangeOptions = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last7', label: 'Last 7 days' },
  { value: 'last30', label: 'Last 30 days' },
] satisfies { value: RangePreset; label: string }[];

export interface WorkspaceRoute {
  view: 'overview' | 'entries';
  siteId: string;
  range: RangePreset;
  page: number;
  pageSize: number;
  openOnly: boolean;
}

export const defaultWorkspaceRoute: WorkspaceRoute = {
  view: 'overview', siteId: '', range: 'today', page: 1, pageSize: 10, openOnly: false,
};

export function parseWorkspaceHash(hash: string): WorkspaceRoute | null {
  const [path, query] = hash.split('?', 2);
  if (path !== '#/overview' && path !== '#/entries') return null;
  const view = path === '#/entries' ? 'entries' : 'overview';
  const params = new URLSearchParams(query);
  const size = params.get('pageSize');
  const pageSize = size === '25' || size === '50' ? Number(size) : defaultWorkspaceRoute.pageSize;
  const pageText = params.get('page') ?? '';
  const page = /^[1-9]\d*$/.test(pageText) ? Number(pageText) : 1;
  return {
    view,
    siteId: params.get('site') ?? '',
    range: rangeOptions.find(option => option.value === params.get('range'))?.value ?? defaultWorkspaceRoute.range,
    page: Number.isSafeInteger((page - 1) * pageSize) ? page : 1,
    pageSize,
    openOnly: view === 'entries' && params.get('open') === '1',
  };
}

export function workspaceHash(route: WorkspaceRoute): string {
  const params = new URLSearchParams();
  if (route.siteId) params.set('site', route.siteId);
  if (route.range !== defaultWorkspaceRoute.range) params.set('range', route.range);
  if (route.page !== defaultWorkspaceRoute.page) params.set('page', String(route.page));
  if (route.pageSize !== defaultWorkspaceRoute.pageSize) params.set('pageSize', String(route.pageSize));
  if (route.view === 'entries' && route.openOnly) params.set('open', '1');
  const query = params.toString();
  return `#/${route.view}${query ? `?${query}` : ''}`;
}
