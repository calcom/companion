// Over-the-air updates: when the app may offer to restart into a downloaded update.
// See docs/ota-updates.md.

/** How often a foreground check may run. The native launch check covers cold starts. */
export const OTA_CHECK_INTERVAL_MS = 30 * 60 * 1000;

export function shouldCheckForUpdate(now: number, lastCheckAt: number): boolean {
  return now - lastCheckAt >= OTA_CHECK_INTERVAL_MS;
}

/**
 * A restart reloads the whole app, so only offer it where nothing is lost: a tab's own list
 * (route segments like ["(tabs)", "(bookings)"]) or the login screen. Never in a call, a
 * check-in, a detail screen or a form sheet.
 */
export function canOfferRestart({
  segments,
  isAuthenticated,
  isGuestCall,
}: {
  segments: readonly string[];
  isAuthenticated: boolean;
  isGuestCall: boolean;
}): boolean {
  if (isGuestCall) return false;
  if (!isAuthenticated) return true;
  return segments[0] === "(tabs)" && segments.length <= 2;
}
