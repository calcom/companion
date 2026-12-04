/** Mock routing and storage share one native-development-only origin. */
import { Platform } from "react-native";

function normalizeOrigin(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function resolveMockOrigin(
  development: boolean,
  platform: string,
  appUrl?: string,
  apiUrl?: string
): string | null {
  if (!development || !["ios", "android"].includes(platform)) return null;
  const app = normalizeOrigin(appUrl);
  const api = normalizeOrigin(apiUrl);
  return app && app === api ? app : null;
}

export const mockOrigin = resolveMockOrigin(
  typeof __DEV__ !== "undefined" && __DEV__,
  Platform.OS,
  process.env.EXPO_PUBLIC_CAL_APP_URL,
  process.env.EXPO_PUBLIC_CAL_API_URL
);

const AUTH_KEYS = new Set([
  "cal_access_token",
  "cal_refresh_token",
  "cal_oauth_tokens",
  "cal_auth_type",
  "cal_auth_user_id",
]);

// The canonical URL origin is ASCII; hex is injective and SecureStore-safe.
export function backendStorageKey(key: string, origin: string | null): string {
  if (!origin) return key;
  const encoded = Array.from(origin, (char) => char.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  return `cal_mock_${encoded}_${key}`;
}

export function authStorageKey(key: string, origin: string | null = mockOrigin): string {
  return AUTH_KEYS.has(key) ? backendStorageKey(key, origin) : key;
}

/** Reject legacy fixture tokens that predate the isolated storage namespace. */
export function rejectLegacyMockToken(key: string, value: string | null): string | null {
  if (!value) return value;
  if (key === "cal_access_token" || key === "cal_refresh_token") {
    return /^mock_(at|rt)_/.test(value) ? null : value;
  }
  if (key === "cal_oauth_tokens") {
    try {
      const tokens = JSON.parse(value);
      if (/^mock_(at|rt)_/.test(tokens?.accessToken ?? "") ||
          /^mock_(at|rt)_/.test(tokens?.refreshToken ?? "")) return null;
    } catch {
      return null;
    }
  }
  return value;
}
