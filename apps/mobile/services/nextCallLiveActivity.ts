/**
 * Keeps the iOS "next call" Live Activity in step with the bookings the app knows about.
 *
 * iOS only lets an app start a Live Activity while it is in the foreground, so this module
 * starts it on sync when the next call is within the lead window, and otherwise arms a timer
 * for the moment the window opens in case the app is still open then. Ending and updating
 * work from the background too, so a running activity is cleaned up on the next sync.
 *
 * Known limitation: no timer (JS here, or the native one in NextCallLiveActivityModule) runs
 * while iOS has the app suspended, and there is no push-to-start/end server support. If the
 * phone stays locked through the end of a call, the activity stays on the Lock Screen until
 * the app next runs or iOS retires it (8 hours). It reads "ended" when the app was running at
 * some point after the call started (the stale date then moves to the end time), otherwise
 * "happening now".
 */
import { AppState, type AppStateStatus, Platform } from "react-native";
import { endLiveActivity, startOrUpdateLiveActivity } from "@/modules/next-call-live-activity";
import type { Booking } from "@/services/types/bookings.types";
import { planNextCallLiveActivity } from "@/utils/next-call-live-activity";

/** Timers further out than this are pointless: the app will not stay open that long. */
const MAX_TIMER_MS = 12 * 60 * 60 * 1000;

let timer: ReturnType<typeof setTimeout> | null = null;
const dismissedBookingUids = new Set<string>();

function clearTimer(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

function armTimer(delayMs: number, run: () => void): void {
  clearTimer();
  if (delayMs > MAX_TIMER_MS) return;
  timer = setTimeout(
    () => {
      timer = null;
      run();
    },
    Math.max(0, delayMs)
  );
}

export interface SyncNextCallLiveActivityOptions {
  /**
   * Called when an armed timer fires, so the plan is rebuilt from fresh bookings (a cancelled
   * or rescheduled call must not start an activity). Falls back to re-planning the snapshot.
   */
  resync?: () => Promise<void>;
  now?: Date;
}

export async function syncNextCallLiveActivity(
  bookings: readonly Booking[],
  options: SyncNextCallLiveActivityOptions = {}
): Promise<void> {
  if (Platform.OS !== "ios") return;
  clearTimer();

  const now = options.now ?? new Date();
  const plan = planNextCallLiveActivity(
    bookings.filter((booking) => !dismissedBookingUids.has(booking.uid || String(booking.id))),
    now
  );
  const resync = () => {
    const run =
      options.resync ?? (() => syncNextCallLiveActivity(bookings, { resync: options.resync }));
    run().catch((error) => {
      console.warn("Failed to refresh next-call Live Activity:", error);
    });
  };

  if (plan.action === "show") {
    try {
      await startOrUpdateLiveActivity(plan.payload);
    } catch (error) {
      // Expected when called from the background; the next foreground sync retries.
      console.warn("Failed to start next-call Live Activity:", error);
    }
    // Re-plan once the call ends (or the next call's lead window opens) so the next one is
    // queued. The native module ends the activity itself at the end when the app is alive.
    armTimer(plan.replanAt.getTime() - now.getTime() + 1000, resync);
    return;
  }

  try {
    await endLiveActivity();
  } catch (error) {
    console.warn("Failed to end next-call Live Activity:", error);
  }
  if (plan.action === "wait") {
    armTimer(plan.startAt.getTime() - now.getTime(), resync);
  }
}

/** Dismisses a booking's reminder without letting the next sync recreate it. */
export async function dismissNextCallLiveActivity(uid: string): Promise<void> {
  if (Platform.OS !== "ios") return;
  dismissedBookingUids.add(uid);
  try {
    await endLiveActivity(uid);
  } catch (error) {
    console.warn("Failed to dismiss next-call Live Activity:", error);
  }
}

/** Ends any running activity and drops pending timers (sign-out). */
export async function clearNextCallLiveActivity(): Promise<void> {
  clearTimer();
  dismissedBookingUids.clear();
  if (Platform.OS !== "ios") return;
  await endLiveActivity();
}

/** Re-runs `resync` whenever the app returns to the foreground, where activities can start. */
export function setupNextCallLiveActivityRefresh(resync: () => Promise<void>): () => void {
  if (Platform.OS !== "ios") return () => {};
  const onChange = (state: AppStateStatus) => {
    if (state === "active") {
      resync().catch((error) => {
        console.warn("Failed to refresh next-call Live Activity on foreground:", error);
      });
    }
  };
  const subscription = AppState.addEventListener("change", onChange);
  return () => subscription.remove();
}
