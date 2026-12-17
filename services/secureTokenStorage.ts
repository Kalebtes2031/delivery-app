import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { User } from '@/types';

const ACCESS_TOKEN_KEY = 'auth_access_token';
const REFRESH_TOKEN_KEY = 'auth_refresh_token';
const USER_PROFILE_KEY = 'auth_user_profile_secure';

const LEGACY_ACCESS_TOKEN_KEY = 'access';
const LEGACY_REFRESH_TOKEN_KEY = 'refresh';

const SENSITIVE_LEGACY_KEYS = [
  LEGACY_ACCESS_TOKEN_KEY,
  LEGACY_REFRESH_TOKEN_KEY,
  '@auth_user_profile',
  'user_profile',
  'user_credentials',
  'auth_token',
];

let memoryAccessToken: string | null = null;
let memoryRefreshToken: string | null = null;
let memoryUserProfile: User | null = null;
let migrationPromise: Promise<void> | null = null;

async function isSecureStoreAvailable(): Promise<boolean> {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

async function secureGet(key: string): Promise<string | null> {
  if (!(await isSecureStoreAvailable())) {
    if (key === ACCESS_TOKEN_KEY) return memoryAccessToken;
    if (key === REFRESH_TOKEN_KEY) return memoryRefreshToken;
    if (key === USER_PROFILE_KEY) {
      return memoryUserProfile ? JSON.stringify(memoryUserProfile) : null;
    }
    return null;
  }

  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function secureSet(key: string, value: string): Promise<void> {
  if (!(await isSecureStoreAvailable())) {
    if (key === ACCESS_TOKEN_KEY) memoryAccessToken = value;
    else if (key === REFRESH_TOKEN_KEY) memoryRefreshToken = value;
    else if (key === USER_PROFILE_KEY) {
      try {
        memoryUserProfile = JSON.parse(value) as User;
      } catch {
        memoryUserProfile = null;
      }
    }
    return;
  }

  await SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

async function secureDelete(key: string): Promise<void> {
  if (key === ACCESS_TOKEN_KEY) memoryAccessToken = null;
  else if (key === REFRESH_TOKEN_KEY) memoryRefreshToken = null;
  else if (key === USER_PROFILE_KEY) memoryUserProfile = null;

  if (!(await isSecureStoreAvailable())) {
    return;
  }

  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Entry may already be absent.
  }
}

/** Remove any legacy cleartext auth keys from AsyncStorage. */
export async function purgeCleartextSensitiveStorage(): Promise<void> {
  try {
    await AsyncStorage.multiRemove(SENSITIVE_LEGACY_KEYS);
  } catch {
    // Best-effort cleanup.
  }
}

/** One-time, deduplicated migration from legacy AsyncStorage keys into SecureStore. */
export async function migrateLegacyTokens(): Promise<void> {
  if (migrationPromise) {
    return migrationPromise;
  }

  migrationPromise = (async () => {
    const [secureAccess, secureRefresh] = await Promise.all([
      secureGet(ACCESS_TOKEN_KEY),
      secureGet(REFRESH_TOKEN_KEY),
    ]);

    if (secureAccess) memoryAccessToken = secureAccess;
    if (secureRefresh) memoryRefreshToken = secureRefresh;

    if (secureAccess && secureRefresh) {
      await purgeCleartextSensitiveStorage();
      return;
    }

    try {
      const [[, legacyAccess], [, legacyRefresh]] = await AsyncStorage.multiGet([
        LEGACY_ACCESS_TOKEN_KEY,
        LEGACY_REFRESH_TOKEN_KEY,
      ]);

      if (!secureAccess && legacyAccess) {
        await secureSet(ACCESS_TOKEN_KEY, legacyAccess);
        memoryAccessToken = legacyAccess;
      }

      if (!secureRefresh && legacyRefresh) {
        await secureSet(REFRESH_TOKEN_KEY, legacyRefresh);
        memoryRefreshToken = legacyRefresh;
      }
    } catch {
      // Ignore read errors during legacy migration.
    }

    await purgeCleartextSensitiveStorage();
  })();

  return migrationPromise;
}

export async function getAccessToken(): Promise<string | null> {
  if (memoryAccessToken) return memoryAccessToken;
  await migrateLegacyTokens();
  const token = await secureGet(ACCESS_TOKEN_KEY);
  memoryAccessToken = token;
  return token;
}

export async function getRefreshToken(): Promise<string | null> {
  if (memoryRefreshToken) return memoryRefreshToken;
  await migrateLegacyTokens();
  const token = await secureGet(REFRESH_TOKEN_KEY);
  memoryRefreshToken = token;
  return token;
}

export async function setTokens(access: string, refresh?: string): Promise<void> {
  memoryAccessToken = access;
  await secureSet(ACCESS_TOKEN_KEY, access);

  if (refresh !== undefined) {
    memoryRefreshToken = refresh;
    await secureSet(REFRESH_TOKEN_KEY, refresh);
  }

  await purgeCleartextSensitiveStorage();
}

export async function clearTokens(): Promise<void> {
  await Promise.all([
    secureDelete(ACCESS_TOKEN_KEY),
    secureDelete(REFRESH_TOKEN_KEY),
    purgeCleartextSensitiveStorage(),
  ]);
}

export async function getStoredUserProfile(): Promise<User | null> {
  if (memoryUserProfile) return memoryUserProfile;
  const raw = await secureGet(USER_PROFILE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as User;
    memoryUserProfile = parsed;
    return parsed;
  } catch {
    return null;
  }
}

export async function setStoredUserProfile(user: User): Promise<void> {
  memoryUserProfile = user;
  await secureSet(USER_PROFILE_KEY, JSON.stringify(user));
}

export async function removeStoredUserProfile(): Promise<void> {
  await secureDelete(USER_PROFILE_KEY);
}
