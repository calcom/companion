import { beforeEach, expect, jest, test } from "@jest/globals";
import { beginAuthGeneration } from "@/services/calcom/auth";
import { readIOSOAuthSession, refreshIOSOAuthSession } from "@/services/ios-oauth-session";
import { fetchWithTimeout } from "@/utils/network";
import { writeIOSWidgetBookings } from "@/utils/widgetStorage.ios";
import { refreshIOSWidgetBookings } from "./ios-widget-refresh";

jest.mock("@/services/ios-oauth-session", () => ({
  readIOSOAuthSession: jest.fn(),
  refreshIOSOAuthSession: jest.fn(),
}));
jest.mock("@/services/oauthService", () => ({
  createCalComOAuthService: () => ({ isTokenExpired: () => false }),
}));
jest.mock("@/utils/network", () => ({ fetchWithTimeout: jest.fn() }));
jest.mock("@/utils/region", () => ({ getCalApiUrl: (region) => `https://${region}.example.test` }));
jest.mock("@/utils/widgetStorage.ios", () => ({ writeIOSWidgetBookings: jest.fn() }));

const session = { region: "eu", tokens: { accessToken: "access", refreshToken: "refresh" } };
const booking = {
  uid: "new-booking",
  start: "2099-01-01T10:00:00Z",
  end: "2099-01-01T11:00:00Z",
  hosts: [{ id: 1 }],
};
const success = (data) => ({ ok: true, json: async () => ({ data }) });

beforeEach(() => {
  readIOSOAuthSession.mockReset().mockResolvedValue(session);
  refreshIOSOAuthSession.mockReset();
  fetchWithTimeout.mockReset();
});

test("updates the widget from the server without an app cache, keeping only active participant bookings", async () => {
  fetchWithTimeout
    .mockResolvedValueOnce(
      success([
        booking,
        { ...booking, uid: "other", hosts: [{ id: 2 }] },
        { ...booking, uid: "ended", end: "2000-01-01T11:00:00Z" },
      ])
    )
    .mockResolvedValueOnce(success({ id: 1, email: "host@example.test" }));

  await refreshIOSWidgetBookings();

  expect(fetchWithTimeout.mock.calls[0][0]).toBe(
    "https://eu.example.test/v2/bookings?status=upcoming&sortStart=asc&take=50"
  );
  expect(writeIOSWidgetBookings).toHaveBeenCalledWith([booking]);
});

test("renews once on 401 and applies an empty successful result", async () => {
  const tokens = { accessToken: "renewed", refreshToken: "rotated" };
  refreshIOSOAuthSession.mockResolvedValueOnce(tokens);
  readIOSOAuthSession.mockResolvedValueOnce(session).mockResolvedValueOnce({ ...session, tokens });
  fetchWithTimeout
    .mockResolvedValueOnce({ status: 401 })
    .mockResolvedValueOnce(success([]))
    .mockResolvedValueOnce(success({ id: 1 }));

  await refreshIOSWidgetBookings();

  expect(refreshIOSOAuthSession).toHaveBeenCalledTimes(1);
  expect(fetchWithTimeout.mock.calls[1][1].headers.Authorization).toBe("Bearer renewed");
  expect(writeIOSWidgetBookings).toHaveBeenCalledWith([]);
});

test("does not write the old account's bookings after an auth change", async () => {
  fetchWithTimeout.mockResolvedValueOnce(success([booking])).mockImplementationOnce(() => {
    beginAuthGeneration();
    return success({ id: 1 });
  });

  await refreshIOSWidgetBookings();

  expect(writeIOSWidgetBookings).not.toHaveBeenCalled();
});

test("leaves the existing widget snapshot in place when offline or signed out", async () => {
  fetchWithTimeout.mockRejectedValueOnce(new Error("Offline"));
  await expect(refreshIOSWidgetBookings()).rejects.toThrow("Offline");

  readIOSOAuthSession.mockResolvedValueOnce(null);
  await refreshIOSWidgetBookings();
  expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
  expect(writeIOSWidgetBookings).not.toHaveBeenCalled();
});
