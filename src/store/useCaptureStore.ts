import {create} from 'zustand';
import type {
  AlertItem,
  AppSummary,
  CaptureCounters,
  HttpTransactionSummary,
  InsightsSnapshot,
  PageCursor,
  SessionInfo,
  ThroughputPoint,
} from '../types/capture';
import {DEFAULT_FILTERS, type CaptureFilters} from '../types/filters';
import {nativeBridge} from '../services/nativeBridge';

interface CaptureState {
  session: SessionInfo | null;
  counters: CaptureCounters | null;
  throughput: ThroughputPoint[];
  items: HttpTransactionSummary[];
  nextCursor: PageCursor | null;
  totalMatching: number;
  lastQueryMs: number;
  filters: CaptureFilters;
  apps: AppSummary[];
  alerts: AlertItem[];
  insights: InsightsSnapshot | null;
  isLoadingList: boolean;
  isLoadingMore: boolean;
  errorMessage: string | null;

  // Live arrival UX: highlight newly received rows & show jump-to-top pill when scrolled down
  newIds: Record<number, number>; // id -> expiresAtMs
  lastTopId: number | null;
  unseenNewCount: number;
  topArrivalSeq: number;
  isNearTop: boolean;

  bootstrap: () => Promise<void>;
  refreshFirstPage: (nextFilters?: CaptureFilters) => Promise<void>;
  loadMore: () => Promise<void>;
  setFilters: (patch: Partial<CaptureFilters>) => Promise<void>;
  resetFilters: () => Promise<void>;
  setNearTop: (nearTop: boolean) => void;
  clearUnseenNew: () => void;
  startCapture: (opts: {caEnabled: boolean; ipv6Enabled: boolean; http3Enabled: boolean}) => Promise<void>;
  stopCapture: () => Promise<void>;
  tickTelemetry: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  acknowledgeAlert: (id: string) => Promise<void>;
  setDatasetSize: (size: number) => Promise<void>;
  simulateOsKill: () => Promise<void>;
  simulateDiskFull: () => Promise<void>;
  deleteAll: () => Promise<void>;
}

const MAX_THROUGHPUT_POINTS = 36;
const NEW_HIGHLIGHT_MS = 3200;

function computeArrivals(
  prevTopId: number | null,
  prevItems: HttpTransactionSummary[],
  nextItems: HttpTransactionSummary[],
  existingNewIds: Record<number, number>,
  isNearTop: boolean,
  prevUnseen: number,
  prevSeq: number,
): {
  newIds: Record<number, number>;
  lastTopId: number | null;
  unseenNewCount: number;
  topArrivalSeq: number;
} {
  const now = Date.now();
  const nextNewIds: Record<number, number> = {};
  for (const [k, exp] of Object.entries(existingNewIds)) {
    if (exp > now) {
      nextNewIds[Number(k)] = exp;
    }
  }

  const nextTopId = nextItems[0]?.id ?? null;
  if (prevTopId === null || nextItems.length === 0) {
    return {
      newIds: nextNewIds,
      lastTopId: nextTopId,
      unseenNewCount: isNearTop ? 0 : prevUnseen,
      topArrivalSeq: prevSeq,
    };
  }

  const prevIdSet = new Set(prevItems.map(i => i.id));
  let arrivedCount = 0;
  for (const item of nextItems) {
    if (item.id === prevTopId) break;
    if (!prevIdSet.has(item.id)) {
      nextNewIds[item.id] = now + NEW_HIGHLIGHT_MS;
      arrivedCount++;
    }
  }

  if (arrivedCount === 0) {
    return {
      newIds: nextNewIds,
      lastTopId: nextTopId,
      unseenNewCount: isNearTop ? 0 : prevUnseen,
      topArrivalSeq: prevSeq,
    };
  }

  return {
    newIds: nextNewIds,
    lastTopId: nextTopId,
    unseenNewCount: isNearTop ? 0 : prevUnseen + arrivedCount,
    topArrivalSeq: prevSeq + 1,
  };
}

export const useCaptureStore = create<CaptureState>((set, get) => ({
  session: null,
  counters: null,
  throughput: [],
  items: [],
  nextCursor: null,
  totalMatching: 0,
  lastQueryMs: 0,
  filters: DEFAULT_FILTERS,
  apps: [],
  alerts: [],
  insights: null,
  isLoadingList: false,
  isLoadingMore: false,
  errorMessage: null,

  newIds: {},
  lastTopId: null,
  unseenNewCount: 0,
  topArrivalSeq: 0,
  isNearTop: true,

  bootstrap: async () => {
    try {
      set({isLoadingList: true, errorMessage: null});
      const [session, counters, throughput, apps, alerts, insights, page] = await Promise.all([
        nativeBridge.getSession(),
        nativeBridge.getCounters(),
        nativeBridge.getInitialThroughput(),
        nativeBridge.getApps(),
        nativeBridge.getAlerts(),
        nativeBridge.getInsights(),
        nativeBridge.queryTransactions(get().filters, null, 120),
      ]);
      set({
        session,
        counters,
        throughput,
        apps,
        alerts,
        insights,
        items: page.items,
        nextCursor: page.nextCursor,
        totalMatching: page.totalMatching,
        lastQueryMs: page.queryDurationMs,
        lastTopId: page.items[0]?.id ?? null,
        isLoadingList: false,
      });
    } catch (err) {
      set({
        isLoadingList: false,
        errorMessage: err instanceof Error ? err.message : 'Failed to initialize capture store',
      });
    }
  },

  refreshFirstPage: async nextFilters => {
    const activeFilters = nextFilters ?? get().filters;
    try {
      set({isLoadingList: true, errorMessage: null, filters: activeFilters});
      const page = await nativeBridge.queryTransactions(activeFilters, null, 120);
      set({
        items: page.items,
        nextCursor: page.nextCursor,
        totalMatching: page.totalMatching,
        lastQueryMs: page.queryDurationMs,
        lastTopId: page.items[0]?.id ?? null,
        newIds: {},
        unseenNewCount: 0,
        isLoadingList: false,
      });
    } catch (err) {
      set({
        isLoadingList: false,
        errorMessage: err instanceof Error ? err.message : 'Query failed',
      });
    }
  },

  loadMore: async () => {
    const {nextCursor, isLoadingMore, isLoadingList, filters, items} = get();
    if (!nextCursor || isLoadingMore || isLoadingList) return;
    try {
      set({isLoadingMore: true});
      const page = await nativeBridge.queryTransactions(filters, nextCursor, 120);
      set({
        items: [...items, ...page.items],
        nextCursor: page.nextCursor,
        totalMatching: page.totalMatching,
        lastQueryMs: page.queryDurationMs,
        isLoadingMore: false,
      });
    } catch {
      set({isLoadingMore: false});
    }
  },

  setFilters: async patch => {
    const next = {...get().filters, ...patch};
    await get().refreshFirstPage(next);
  },

  resetFilters: async () => {
    await get().refreshFirstPage(DEFAULT_FILTERS);
  },

  setNearTop: nearTop => {
    if (nearTop && get().unseenNewCount > 0) {
      set({isNearTop: true, unseenNewCount: 0});
    } else if (get().isNearTop !== nearTop) {
      set({isNearTop: nearTop});
    }
  },

  clearUnseenNew: () => {
    set({unseenNewCount: 0, isNearTop: true});
  },

  startCapture: async opts => {
    await nativeBridge.startCapture(opts);
    if (!nativeBridge.isMockMode) {
      await new Promise<void>(resolve => setTimeout(() => resolve(), 600));
    }
    const [session, counters] = await Promise.all([
      nativeBridge.getSession(),
      nativeBridge.getCounters(),
    ]);
    set({session, counters});
  },

  stopCapture: async () => {
    const session = await nativeBridge.stopCapture();
    const counters = await nativeBridge.getCounters();
    set({session, counters});
  },

  tickTelemetry: async () => {
    const sample = await nativeBridge.sampleThroughput();
    const now = Date.now();
    const currentNew = get().newIds;
    const prunedNew: Record<number, number> = {};
    let hadExpiry = false;
    for (const [k, exp] of Object.entries(currentNew)) {
      if (exp > now) prunedNew[Number(k)] = exp;
      else hadExpiry = true;
    }

    set(s => ({
      throughput: [...s.throughput.slice(-(MAX_THROUGHPUT_POINTS - 1)), sample],
      ...(hadExpiry ? {newIds: prunedNew} : {}),
    }));

    if (!nativeBridge.isMockMode) {
      const [session, counters, apps, page] = await Promise.all([
        nativeBridge.getSession(),
        nativeBridge.getCounters(),
        nativeBridge.getApps(),
        nativeBridge.queryTransactions(get().filters, null, 120),
      ]);
      const st = get();
      const arrival = computeArrivals(
        st.lastTopId,
        st.items,
        page.items,
        st.newIds,
        st.isNearTop,
        st.unseenNewCount,
        st.topArrivalSeq,
      );
      set({
        session,
        counters,
        apps,
        items: page.items,
        nextCursor: page.nextCursor,
        totalMatching: page.totalMatching,
        lastQueryMs: page.queryDurationMs,
        ...arrival,
      });
    }
  },

  refreshMeta: async () => {
    const [counters, apps, alerts, insights, session] = await Promise.all([
      nativeBridge.getCounters(),
      nativeBridge.getApps(),
      nativeBridge.getAlerts(),
      nativeBridge.getInsights(),
      nativeBridge.getSession(),
    ]);
    set({counters, apps, alerts, insights, session});
  },

  acknowledgeAlert: async id => {
    await nativeBridge.acknowledgeAlert(id);
    const alerts = await nativeBridge.getAlerts();
    set({alerts});
  },

  setDatasetSize: async size => {
    await nativeBridge.setDatasetSize(size);
    await Promise.all([get().refreshFirstPage(), get().refreshMeta()]);
  },

  simulateOsKill: async () => {
    const session = await nativeBridge.simulateOsKill();
    await get().refreshMeta();
    set({session});
  },

  simulateDiskFull: async () => {
    const session = await nativeBridge.simulateDiskFull();
    await get().refreshMeta();
    set({session});
  },

  deleteAll: async () => {
    await nativeBridge.deleteAllCaptures();
    set({
      items: [],
      nextCursor: null,
      totalMatching: 0,
      lastTopId: null,
      newIds: {},
      unseenNewCount: 0,
    });
    await get().refreshMeta();
  },
}));
