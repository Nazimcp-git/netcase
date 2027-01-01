import type {DecryptState, HttpMethod, Protocol} from './capture';

export type StatusClassFilter = 'ALL' | '2xx' | '3xx' | '4xx' | '5xx' | 'ERR';
export type TimeRangeFilter = 'ALL' | '1m' | '5m' | '15m' | '1h' | '24h';

export interface CaptureFilters {
  search: string;
  appUid: number | null;
  host: string | null;
  method: HttpMethod | 'ALL';
  statusClass: StatusClassFilter;
  protocol: Protocol | 'ALL';
  decryptState: DecryptState | 'ALL';
  timeRange: TimeRangeFilter;
  onlyWarningsOrErrors: boolean;
}

export const DEFAULT_FILTERS: CaptureFilters = {
  search: '',
  appUid: null,
  host: null,
  method: 'ALL',
  statusClass: 'ALL',
  protocol: 'ALL',
  decryptState: 'ALL',
  timeRange: 'ALL',
  onlyWarningsOrErrors: false,
};

export function countActiveFilters(f: CaptureFilters): number {
  let count = 0;
  if (f.search.trim().length > 0) count++;
  if (f.appUid !== null) count++;
  if (f.host !== null) count++;
  if (f.method !== 'ALL') count++;
  if (f.statusClass !== 'ALL') count++;
  if (f.protocol !== 'ALL') count++;
  if (f.decryptState !== 'ALL') count++;
  if (f.timeRange !== 'ALL') count++;
  if (f.onlyWarningsOrErrors) count++;
  return count;
}
