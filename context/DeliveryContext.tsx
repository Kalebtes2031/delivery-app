import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  useEffect,
} from 'react';
import {
  getDeliveries,
  getDriverStats,
  getDeliveryDetail,
  updateDeliveryStatus,
} from '@/services/api';
import type { DeliveryAssignment, DeliveryStatus } from '@/types';
import type { DriverStats } from '@/constants/deliveryConstants';

// ── Timings ──
const STALE_MS = 30_000;          // full list + stats refresh window
const STATS_STALE_MS = 60_000;    // stats change slowly
const DETAIL_STALE_MS = 10_000;   // detail cache window
const PAGE_SIZE = 30;             // delivery list page size

// ── Context Interface ──

interface RefreshOptions {
  force?: boolean;
}

interface DeliveryContextType {
  // State
  deliveries: DeliveryAssignment[];
  driverStats: DriverStats;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;

  // Actions
  refreshDeliveries: (status?: DeliveryStatus) => Promise<void>;
  refreshStats: () => Promise<void>;
  refreshAll: (options?: RefreshOptions) => Promise<void>;
  resetDeliveryState: () => void;
  getDeliveryById: (
    id: number,
    options?: { force?: boolean },
  ) => Promise<DeliveryAssignment>;
  advanceStatus: (id: number, nextStatus: DeliveryStatus) => Promise<DeliveryAssignment>;
}

const DEFAULT_STATS: DriverStats = {
  earnings: '0.00',
  cash_on_hand: '0.00',
  assigned_orders: 0,
  pending_orders: 0,
  total_orders: 0,
};

const DeliveryContext = createContext<DeliveryContextType>({
  deliveries: [],
  driverStats: DEFAULT_STATS,
  isLoading: true,
  isRefreshing: false,
  error: null,
  refreshDeliveries: async () => {},
  refreshStats: async () => {},
  refreshAll: async () => {},
  resetDeliveryState: () => {},
  getDeliveryById: async () => ({} as DeliveryAssignment),
  advanceStatus: async () => ({} as DeliveryAssignment),
});

// ── Provider ──

export function DeliveryProvider({ children }: { children: React.ReactNode }) {
  const [deliveries, setDeliveries] = useState<DeliveryAssignment[]>([]);
  const [driverStats, setDriverStats] = useState<DriverStats>(DEFAULT_STATS);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cache for individual delivery details (keyed by id)
  const [detailCache, setDetailCache] = useState<Record<number, DeliveryAssignment>>({});

  // Refs
  const inFlightRef = useRef<Promise<void> | null>(null);
  const lastFetchedAtRef = useRef<number>(0);
  const statsFetchedAtRef = useRef<number>(0);
  const detailFetchedAtRef = useRef<Record<number, number>>({});
  const abortRef = useRef<AbortController | null>(null);

  // Abort any in-flight deliveries request on provider unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // ── Fetch all deliveries (paginated; optionally filtered by status) ──
  const refreshDeliveries = useCallback(async (status?: DeliveryStatus) => {
    // Cancel the previous deliveries request if still pending
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    try {
      setError(null);
      const { data } = await getDeliveries(status, {
        page: 1,
        page_size: PAGE_SIZE,
        signal: abortRef.current.signal,
      });

      // Handle both plain array (pagination disabled) and paginated envelope
      const list = Array.isArray(data) ? data : (data as any).results || [];

      // Sort newest-first on a COPY (never mutate the API response array)
      const sorted = [...list].sort(
        (a: DeliveryAssignment, b: DeliveryAssignment) =>
          new Date(b.assigned_at).getTime() - new Date(a.assigned_at).getTime(),
      );

      setDeliveries(sorted);
    } catch (err: any) {
      // Ignore aborts — they're intentional (rapid refresh / unmount)
      if (
        err?.name === 'CanceledError' ||
        err?.name === 'AbortError' ||
        err?.code === 'ERR_CANCELED'
      ) {
        return;
      }

      const message =
        err.response?.data?.detail || err.message || 'Failed to load deliveries';
      setError(message);
      console.error('[DeliveryContext] Failed to fetch deliveries:', message);
    }
  }, []);

  // ── Fetch driver performance stats (with own stale window) ──
  const refreshStats = useCallback(async (force = false) => {
    if (!force && statsFetchedAtRef.current > 0) {
      if (Date.now() - statsFetchedAtRef.current < STATS_STALE_MS) {
        return;
      }
    }

    try {
      const { data } = await getDriverStats();
      setDriverStats(data);
      statsFetchedAtRef.current = Date.now();
    } catch (err) {
      console.error('[DeliveryContext] Failed to fetch stats:', err);
    }
  }, []);

  // ── Fetch deliveries + stats (deduplicated + staleTime) ──
  // Deliveries block the spinner; stats are fire-and-forget so pull-to-refresh
  // is only as slow as the deliveries endpoint.
  const refreshAll = useCallback(
    async (options?: RefreshOptions) => {
      const force = options?.force ?? false;

      if (inFlightRef.current) {
        return inFlightRef.current;
      }

      if (
        !force &&
        lastFetchedAtRef.current > 0 &&
        Date.now() - lastFetchedAtRef.current < STALE_MS
      ) {
        return;
      }

      const request = (async () => {
        setIsRefreshing(true);
        try {
          // Stats run in parallel, but don't block the spinner
          void refreshStats(force);
          // Only deliveries gate the UI
          await refreshDeliveries();
          lastFetchedAtRef.current = Date.now();
        } catch (err) {
          console.error('[DeliveryContext] refreshAll failed:', err);
        } finally {
          setIsLoading(false);
          setIsRefreshing(false);
          inFlightRef.current = null;
        }
      })();

      inFlightRef.current = request;
      return request;
    },
    [refreshDeliveries, refreshStats],
  );

  const resetDeliveryState = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;

    inFlightRef.current = null;
    lastFetchedAtRef.current = 0;
    statsFetchedAtRef.current = 0;
    detailFetchedAtRef.current = {};

    setDeliveries([]);
    setDriverStats(DEFAULT_STATS);
    setDetailCache({});
    setError(null);
    setIsLoading(true);
    setIsRefreshing(false);
  }, []);

  // ── Get a single delivery by ID (cache-first, then fetch) ──
  const getDeliveryById = useCallback(
    async (
      id: number,
      options?: { force?: boolean },
    ): Promise<DeliveryAssignment> => {
      const cached =
        detailCache[id] || deliveries.find((d) => d.id === id);
      const fetchedAt = detailFetchedAtRef.current[id] ?? 0;

      // Cache hit and fresh → no network round-trip
      if (
        !options?.force &&
        cached &&
        Date.now() - fetchedAt < DETAIL_STALE_MS
      ) {
        return cached;
      }

      try {
        const { data } = await getDeliveryDetail(id);
        setDetailCache((prev) => ({ ...prev, [id]: data }));
        detailFetchedAtRef.current[id] = Date.now();
        return data;
      } catch (err) {
        // If the network fails but we have cached data, return it
        if (cached) return cached;
        throw err;
      }
    },
    [deliveries, detailCache],
  );

  // ── Advance a delivery's status (server-confirmed) ──
  const advanceStatus = useCallback(
    async (
      id: number,
      nextStatus: DeliveryStatus,
    ): Promise<DeliveryAssignment> => {
      // Call API first (server-confirmed, not optimistic)
      const { data: updated } = await updateDeliveryStatus(id, nextStatus);

      // Update the delivery in the main list
      setDeliveries((prev) =>
        prev.map((d) => (d.id === id ? { ...d, status: updated.status } : d)),
      );

      // Update cache
      setDetailCache((prev) => ({ ...prev, [id]: updated }));
      detailFetchedAtRef.current[id] = Date.now();

      // Refresh stats in background (don't block the UI)
      void refreshStats(true);

      return updated;
    },
    [refreshStats],
  );

  return (
    <DeliveryContext.Provider
      value={{
        deliveries,
        driverStats,
        isLoading,
        isRefreshing,
        error,
        refreshDeliveries,
        refreshStats,
        refreshAll,
        resetDeliveryState,
        getDeliveryById,
        advanceStatus,
      }}
    >
      {children}
    </DeliveryContext.Provider>
  );
}

export const useDelivery = () => useContext(DeliveryContext);