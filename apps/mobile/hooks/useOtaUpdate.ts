import * as Updates from "expo-updates";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { shouldCheckForUpdate } from "@/utils/ota-updates";

/**
 * Downloads over-the-air updates while the app is open and reports when one is ready.
 *
 * The app already checks once at launch (expo-updates' default) and applies a downloaded update
 * on the next cold start. People rarely quit the app, so this also checks when it comes back to
 * the foreground, at most every 30 minutes, and lets the caller offer a restart.
 *
 * Off in development builds, Expo Go and on web, where `Updates.isEnabled` is false.
 */
export function useOtaUpdate(): { isUpdateReady: boolean } {
  const { isUpdatePending } = Updates.useUpdates();
  // The launch check just ran, so the first foreground check can wait a full interval.
  const lastCheckAt = useRef(Date.now());

  useEffect(() => {
    if (!Updates.isEnabled) return;

    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      const now = Date.now();
      if (!shouldCheckForUpdate(now, lastCheckAt.current)) return;
      lastCheckAt.current = now;
      void (async () => {
        try {
          const result = await Updates.checkForUpdateAsync();
          if (result.isAvailable) await Updates.fetchUpdateAsync();
        } catch {
          // Offline or the update server is unreachable: the next foreground tries again.
        }
      })();
    });
    return () => subscription.remove();
  }, []);

  return { isUpdateReady: Updates.isEnabled && isUpdatePending };
}
