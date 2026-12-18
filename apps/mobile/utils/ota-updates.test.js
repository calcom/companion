import { canOfferRestart, OTA_CHECK_INTERVAL_MS, shouldCheckForUpdate } from "./ota-updates";

describe("shouldCheckForUpdate", () => {
  it("waits a full interval after the last check", () => {
    expect(shouldCheckForUpdate(1_000 + OTA_CHECK_INTERVAL_MS - 1, 1_000)).toBe(false);
    expect(shouldCheckForUpdate(1_000 + OTA_CHECK_INTERVAL_MS, 1_000)).toBe(true);
  });
});

describe("canOfferRestart", () => {
  const signedIn = { isAuthenticated: true, isGuestCall: false };

  it.each([
    [["(tabs)"]],
    [["(tabs)", "(bookings)"]],
    [["(tabs)", "(events)"]],
  ])("offers a restart on a tab's own list %j", (segments) => {
    expect(canOfferRestart({ ...signedIn, segments })).toBe(true);
  });

  it.each([
    [["video-call"]],
    [["event-check-in-scanner"]],
    [["(tabs)", "(events)", "event-check-in"]],
    [["(tabs)", "(bookings)", "booking-detail"]],
    [["create-cal-event"]],
    [["reschedule"]],
  ])("waits on %j, where a restart would lose something", (segments) => {
    expect(canOfferRestart({ ...signedIn, segments })).toBe(false);
  });

  it("offers a restart on the login screen", () => {
    expect(canOfferRestart({ segments: [], isAuthenticated: false, isGuestCall: false })).toBe(
      true
    );
  });

  it("never interrupts a guest's call", () => {
    expect(canOfferRestart({ segments: [], isAuthenticated: false, isGuestCall: true })).toBe(
      false
    );
  });
});
