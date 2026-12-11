import * as SecureStore from "expo-secure-store";
import { getAuthGeneration, runAuthTransition } from "@/services/calcom/auth";
import type { CalComOAuthService, OAuthTokens } from "@/services/oauthService";
import type { CalRegion } from "@/utils/region";

const sessionKey = "cal_oauth_tokens";
const keychainOptions = {
  keychainService: "cal-oauth-session",
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export interface IOSOAuthSession {
  tokens: OAuthTokens;
  region: CalRegion;
}

export async function readIOSOAuthSession(): Promise<IOSOAuthSession | null> {
  const raw = await SecureStore.getItemAsync(sessionKey, keychainOptions);
  return raw ? (JSON.parse(raw) as IOSOAuthSession) : null;
}

export async function writeIOSOAuthSession(session: IOSOAuthSession): Promise<void> {
  await SecureStore.setItemAsync(sessionKey, JSON.stringify(session), keychainOptions);
}

export async function removeIOSOAuthSession(): Promise<void> {
  await SecureStore.deleteItemAsync(sessionKey, keychainOptions);
}

let rotation: {
  generation: number;
  result: Promise<OAuthTokens>;
} | null = null;

export async function refreshIOSOAuthSession(
  service: Pick<CalComOAuthService, "refreshAccessToken" | "isTokenExpired">,
  refreshToken: string,
  generation = getAuthGeneration()
): Promise<OAuthTokens> {
  if (generation !== getAuthGeneration()) throw new Error("OAuth session changed");
  if (rotation?.generation === generation) {
    return rotation.result;
  }

  const result = (async () => {
    const current = await readIOSOAuthSession();
    if (!current || generation !== getAuthGeneration()) {
      throw new Error("OAuth session changed");
    }
    const currentRefreshToken = current.tokens.refreshToken;
    if (!currentRefreshToken) throw new Error("No OAuth refresh token");
    if (currentRefreshToken !== refreshToken && !service.isTokenExpired(current.tokens)) {
      return current.tokens;
    }
    const refreshed = await service.refreshAccessToken(currentRefreshToken);
    const tokens = {
      ...refreshed,
      refreshToken: refreshed.refreshToken ?? currentRefreshToken,
      scope: refreshed.scope ?? current.tokens.scope,
    };
    await runAuthTransition(async () => {
      const stored = await readIOSOAuthSession();
      if (
        generation !== getAuthGeneration() ||
        stored?.tokens.refreshToken !== currentRefreshToken
      ) {
        throw new Error("OAuth session changed");
      }
      await writeIOSOAuthSession({ ...current, tokens });
    });
    return tokens;
  })();

  rotation = { generation, result };
  const clearRotation = () => {
    if (rotation?.result === result) rotation = null;
  };
  void result.then(clearRotation, clearRotation);
  return result;
}
