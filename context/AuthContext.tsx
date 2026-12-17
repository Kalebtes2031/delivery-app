import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { login as loginApi, getMe, toggleDeliveryStatus } from '@/services/api';
import { useDelivery } from '@/context/DeliveryContext';
import {
  clearTokens,
  getAccessToken,
  getStoredUserProfile,
  migrateLegacyTokens,
  removeStoredUserProfile,
  setStoredUserProfile,
  setTokens,
} from '@/services/secureTokenStorage';
import type { User } from '@/types';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  toggleOnlineStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  login: async () => { },
  logout: async () => { },
  refreshUser: async () => { },
  toggleOnlineStatus: async () => { },
});

function isSessionExpiredError(error: any): boolean {
  return (
    error?.message === 'SESSION_EXPIRED' ||
    error?.response?.status === 401
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { refreshAll, resetDeliveryState } = useDelivery();

  // Check for existing session on mount (cache-first from SecureStore)
  useEffect(() => {
    let isMounted = true;

    const checkAuth = async () => {
      try {
        await migrateLegacyTokens();
        const [token, cachedUser] = await Promise.all([
          getAccessToken(),
          getStoredUserProfile(),
        ]);

        if (!token) {
          await removeStoredUserProfile();
          if (isMounted) setIsLoading(false);
          return;
        }

        // Restore cached profile immediately so app opens without blocking on getMe()
        if (cachedUser && isMounted) {
          setUser(cachedUser);
          setIsLoading(false);
          void refreshAll();
        }

        try {
          const { data } = await getMe();
          if (!isMounted) return;
          setUser(data);
          await setStoredUserProfile(data);
          if (!cachedUser) {
            void refreshAll();
          }
        } catch (error: any) {
          if (!isMounted) return;
          if (isSessionExpiredError(error)) {
            await Promise.all([clearTokens(), removeStoredUserProfile()]);
            resetDeliveryState();
            setUser(null);
          }
          // On transient network errors with a cached profile, keep the session alive.
        }
      } catch {
        console.log('No valid session found');
        await Promise.all([clearTokens(), removeStoredUserProfile()]);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    checkAuth();

    return () => {
      isMounted = false;
    };
  }, [refreshAll, resetDeliveryState]);

  const login = useCallback(async (username: string, password: string) => {
    const { data: tokens } = await loginApi(username, password);
    await setTokens(tokens.access, tokens.refresh);

    // Prefetch deliveries & stats in parallel with getMe() instead of waiting for HomeScreen mount
    void refreshAll({ force: true });

    const { data: userData } = await getMe();
    await setStoredUserProfile(userData);
    setUser(userData);
  }, [refreshAll]);

  const logout = useCallback(async () => {
    await Promise.all([clearTokens(), removeStoredUserProfile()]);
    resetDeliveryState();
    setUser(null);
  }, [resetDeliveryState]);

  const refreshUser = useCallback(async () => {
    try {
      const { data } = await getMe();
      setUser(data);
      await setStoredUserProfile(data);
    } catch {
      console.log('Failed to refresh user');
    }
  }, []);

  const toggleOnlineStatus = useCallback(async () => {
    console.log("Toggle Status Triggered");
    if (!user) {
      console.log("Toggle Failed: No User");
      return;
    }
    try {
      console.log("Calling toggleDeliveryStatus API...");
      await toggleDeliveryStatus();
      console.log("API Success, refreshing user data...");
      await refreshUser();
      console.log("User data refreshed.");
    } catch (error) {
      console.error('Failed to toggle online status:', error);
      throw error;
    }
  }, [user, refreshUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        refreshUser,
        toggleOnlineStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
