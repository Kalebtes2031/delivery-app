import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import {
  getDeliveries,
  getDriverStats,
  getDeliveryDetail,
  updateDeliveryStatus,
} from '@/services/api';
import type { DeliveryAssignment, DeliveryStatus } from '@/types';
import type { DriverStats } from '@/constants/deliveryConstants';

const STALE_MS = 30_000;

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
  getDeliveryById: (id: number) => Promise<DeliveryAssignment>;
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
  const inFlightRef = useRef<Promise<void> | null>(null);
  const lastFetchedAtRef = useRef<number>(0);

  // ── Fetch all deliveries (optionally filtered by status) ──
  const refreshDeliveries = useCallback(async (status?: DeliveryStatus) => {
    try {
      setError(null);
      const { data } = await getDeliveries(status);
      // Handle both plain array (pagination disabled) and paginated envelope
      const list = Array.isArray(data) ? data : (data as any).results || [];
      // Sort by assigned_at descending (newest first) — matches backend ordering
      const sorted = list.sort(
        (a: DeliveryAssignment, b: DeliveryAssignment) =>
          new Date(b.assigned_at).getTime() - new Date(a.assigned_at).getTime()
      );
      setDeliveries(sorted);
    } catch (err: any) {
      const message = err.response?.data?.detail || err.message || 'Failed to load deliveries';
      setError(message);
      console.error('[DeliveryContext] Failed to fetch deliveries:', message);
    }
  }, []);

  // ── Fetch driver performance stats ──
  const refreshStats = useCallback(async () => {
    try {
      const { data } = await getDriverStats();
      setDriverStats(data);
    } catch (error) {
      console.error('[DeliveryContext] Failed to fetch stats:', error);
    }
  }, []);

  // ── Fetch both deliveries and stats in parallel (deduplicated + staleTime) ──
  const refreshAll = useCallback(async (options?: RefreshOptions) => {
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
        await Promise.all([refreshDeliveries(), refreshStats()]);
        lastFetchedAtRef.current = Date.now();
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = request;
    return request;
  }, [refreshDeliveries, refreshStats]);

  const resetDeliveryState = useCallback(() => {
    inFlightRef.current = null;
    lastFetchedAtRef.current = 0;
    setDeliveries([]);
    setDriverStats(DEFAULT_STATS);
    setDetailCache({});
    setError(null);
    setIsLoading(true);
    setIsRefreshing(false);
  }, []);

  // ── Get a single delivery by ID (cache-first, then fetch) ──
  const getDeliveryById = useCallback(async (id: number): Promise<DeliveryAssignment> => {
    // Check if we already have it in the list
    const existing = deliveries.find((d) => d.id === id) || detailCache[id];
    
    // Always fetch fresh from API to get full detail (vendor_order_detail etc.)
    try {
      const { data } = await getDeliveryDetail(id);
      // Update cache
      setDetailCache((prev) => ({ ...prev, [id]: data }));
      return data;
    } catch (error) {
      // If fetch fails but we have cached data, return it
      if (existing) return existing;
      throw error;
    }
  }, [deliveries, detailCache]);

  // ── Advance a delivery's status (server-confirmed) ──
  const advanceStatus = useCallback(async (
    id: number,
    nextStatus: DeliveryStatus
  ): Promise<DeliveryAssignment> => {
    // Call API first (server-confirmed, not optimistic)
    const { data: updated } = await updateDeliveryStatus(id, nextStatus);

    // Update the delivery in the main list
    setDeliveries((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: updated.status } : d))
    );

    // Update cache
    setDetailCache((prev) => ({ ...prev, [id]: updated }));

    // Refresh stats in background (don't block the UI)
    refreshStats();

    return updated;
  }, [refreshStats]);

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
