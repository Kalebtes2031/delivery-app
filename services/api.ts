import axios from 'axios';
import Config from '@/constants/Config';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from '@/services/secureTokenStorage';
import type { DeliveryAssignment, DeliveryStatus, LoginResponse, User, DeliveryReviewsResponse, DriverEarningItem, DriverEarningsSummary, DriverPayout } from '@/types';

// ── Axios Instance ──

const api = axios.create({
  baseURL: Config.API_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ── Request Interceptor: Attach JWT ──

api.interceptors.request.use(
  async (config) => {
    const token = await getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// ── Response Interceptor: Auto-refresh on 401 (with concurrent refresh lock) ──

let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) {
      await clearTokens();
      throw new Error('SESSION_EXPIRED');
    }

    const { data } = await axios.post(
      `${Config.API_URL}/auth/jwt/refresh/`,
      { refresh: refreshToken },
    );

    if (!data?.access) {
      throw new Error('No access token in response');
    }

    await setTokens(data.access, data.refresh);
    return data.access as string;
  })();

  try {
    return await refreshPromise;
  } catch {
    await clearTokens();
    throw new Error('SESSION_EXPIRED');
  } finally {
    refreshPromise = null;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status !== 401 || originalRequest?._retry) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      const newAccessToken = await refreshAccessToken();
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      return Promise.reject(refreshError);
    }
  },
);

// ── Authentication ──

export const login = async (username: string, password: string) => {
  return api.post<LoginResponse>('/auth/jwt/create/', { username, password });
};

export const getMe = async () => {
  return api.get<User>('/auth/users/me/');
};

// ── Deliveries ──

/**
 * Fetch deliveries.
 * Now supports pagination + AbortSignal so the client can:
 *  - avoid downloading the entire delivery history
 *  - cancel in-flight requests on unmount / rapid refresh
 */
export const getDeliveries = async (
  status?: DeliveryStatus,
  opts?: { page?: number; page_size?: number; signal?: AbortSignal },
) => {
  const params: Record<string, any> = {};
  if (status) params.status = status;
  if (opts?.page) params.page = opts.page;
  if (opts?.page_size) params.page_size = opts.page_size;

  return api.get<DeliveryAssignment[]>('/deliveries/', {
    params,
    signal: opts?.signal,
  });
};

export const getDriverStats = async () => {
  return api.get<{ earnings: string; cash_on_hand: string; assigned_orders: number; pending_orders: number; total_orders: number }>('/deliveries/stats/');
};

// Driver Earnings (Per-order delivery fee tracking with period and payment method filters)
export const getDriverEarnings = async (params?: { period?: string; payment_method?: string }) => {
  return api.get<DriverEarningItem[]>('/deliveries/earnings/', { params });
};

// Driver Earnings Summary (Aggregated totals, payment breakdown, net COD settlement)
export const getDriverEarningsSummary = async () => {
  return api.get<DriverEarningsSummary>('/deliveries/earnings/summary/');
};

// Driver Payouts
export const getDriverPayouts = async (params?: { status?: string }) => {
  return api.get<DriverPayout[]>('/deliveries/payouts/', { params });
};

export const getDriverPayoutDetail = async (id: number) => {
  return api.get<DriverPayout>(`/deliveries/payouts/${id}/`);
};

export const confirmDriverPayout = async (id: number) => {
  return api.post<{ message: string; payout: DriverPayout }>(`/deliveries/payouts/${id}/confirm/`);
};

export const disputeDriverPayout = async (id: number, reason: string) => {
  return api.post<{ message: string; payout: DriverPayout }>(`/deliveries/payouts/${id}/dispute/`, { reason });
};

// COD orders the driver has delivered (supports filter: 'pending' | 'settled' | 'all')
export const getCashOnHandOrders = async (status?: string) => {
  const params = status ? { status } : {};
  return api.get<DeliveryAssignment[]>('/deliveries/cash-on-hand/', { params });
};

/**
 * Fetch a single delivery detail.
 * Now accepts an optional AbortSignal so screens can cancel on unmount.
 */
export const getDeliveryDetail = async (
  id: number,
  opts?: { signal?: AbortSignal },
) => {
  return api.get<DeliveryAssignment>(`/deliveries/${id}/`, {
    signal: opts?.signal,
  });
};

export const updateDeliveryStatus = async (id: number, status: DeliveryStatus, decline_reason?: string, action?: string) => {
  return api.patch<DeliveryAssignment>(`/deliveries/${id}/status/`, { status, decline_reason, action });
};

export const toggleDeliveryStatus = async () => {
  return api.post<{ is_online: boolean; message: string }>('/deliveries/toggle-status/');
};

// ── User Profile & Security ──

export const updateProfile = async (data: any) => {
  // If data contains an image, we should ideally use FormData
  // but if it's just text fields, JSON is fine.
  // Djoser /auth/users/me/ handles both.
  const headers = data instanceof FormData 
    ? { 'Content-Type': 'multipart/form-data' } 
    : {};
    
  return api.patch<User>('/auth/users/me/', data, { headers });
};

// ── Ratings & Reviews ──

// Ratings & reviews the authenticated driver received from customers
export const getMyDeliveryReviews = async () => {
  return api.get<DeliveryReviewsResponse>('/reviews/my-delivery-reviews/');
};

export const changePassword = async (currentPassword: string, newPassword: string) => {
  return api.post('/auth/users/set_password/', {
    current_password: currentPassword,
    new_password: newPassword,
  });
};
// ── Password Reset (OTP Flow) ──

export const requestPasswordResetOtp = async (email: string) => {
  return api.post('/users/auth/password-reset-otp/request/', { email });
};

export const validatePasswordResetOtp = async (data: {
  email: string;
  otp: string;
}) => {
  return api.post('/users/auth/password-reset-otp/validate/', data);
};

export const confirmPasswordResetOtp = async (data: {
  email: string;
  otp: string;
  new_password: string;
}) => {
  return api.post('/users/auth/password-reset-otp/confirm/', data);
};

// ── Notifications (FCM) ──
export const registerDevice = (
  fcm_token: string,
  platform: 'android' | 'ios' | 'web',
  app: 'customer' | 'delivery' | 'admin',
) => api.post('/notifications/devices/', { fcm_token, platform, app });

export const unregisterDevice = (fcm_token: string) =>
  api.delete('/notifications/devices/', { data: { fcm_token } });

export const getNotifications = (params?: { page?: number; page_size?: number }) =>
  api.get('/notifications/', { params });

export const getUnreadCount = () =>
  api.get<{ unread: number }>('/notifications/unread-count/');

export const markNotificationsRead = (ids?: number[]) =>
  api.post('/notifications/mark-read/', ids ? { ids } : {});

export default api;