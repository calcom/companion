import { beforeEach, expect, jest, test } from "@jest/globals";
import { beginAuthGeneration } from "./calcom/auth";
import {
  readIOSOAuthSession,
  refreshIOSOAuthSession,
  writeIOSOAuthSession,
} from "./ios-oauth-session";

let mockKeychain;
jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "after-first-unlock",
  getItemAsync: async () => mockKeychain,
  setItemAsync: async (_key, value) => {
    mockKeychain = value;
  },
}));

const old = { accessToken: "old-access", refreshToken: "old-refresh", scope: "BOOKING_READ" };
const next = { accessToken: "new-access", refreshToken: "new-refresh" };

beforeEach(async () => {
  beginAuthGeneration();
  await writeIOSOAuthSession({ tokens: old, region: "eu" });
});

test("foreground and background rotation share one request and persist the rotated token", async () => {
  const service = {
    refreshAccessToken: jest.fn().mockResolvedValue(next),
    isTokenExpired: () => false,
  };
  const [first, second] = await Promise.all([
    refreshIOSOAuthSession(service, old.refreshToken),
    refreshIOSOAuthSession(service, old.refreshToken),
  ]);
  expect(first).toEqual({ ...next, scope: old.scope });
  expect(second).toEqual(first);
  await expect(refreshIOSOAuthSession(service, old.refreshToken)).resolves.toEqual(first);
  expect(service.refreshAccessToken).toHaveBeenCalledTimes(1);
  await expect(readIOSOAuthSession()).resolves.toEqual({ tokens: first, region: "eu" });
});

test("does not persist a rotation after the active account changes", async () => {
  const service = {
    refreshAccessToken: async () => {
      beginAuthGeneration();
      return next;
    },
    isTokenExpired: () => false,
  };
  await expect(refreshIOSOAuthSession(service, old.refreshToken)).rejects.toThrow(
    "OAuth session changed"
  );
  await expect(readIOSOAuthSession()).resolves.toEqual({ tokens: old, region: "eu" });
});
