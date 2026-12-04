import { afterEach, expect, jest, test } from "@jest/globals";

jest.mock("react-native-web/dist/exports/Platform", () => ({
  __esModule: true,
  default: { OS: "ios" },
}));
jest.mock("@/modules/next-call-live-activity", () => ({
  endLiveActivity: jest.fn(),
  startOrUpdateLiveActivity: jest.fn(),
}));

const { endLiveActivity, startOrUpdateLiveActivity } = require("@/modules/next-call-live-activity");
const {
  clearNextCallLiveActivity,
  dismissNextCallLiveActivity,
  syncNextCallLiveActivity,
} = require("./nextCallLiveActivity");

afterEach(async () => {
  await clearNextCallLiveActivity();
  jest.clearAllMocks();
});

test("dismisses only the booking's activity and doesn't recreate it on sync", async () => {
  const booking = {
    uid: "current",
    title: "Current call",
    startTime: "2026-11-04T09:55:00.000Z",
    endTime: "2026-11-04T10:30:00.000Z",
  };
  const now = new Date("2026-11-04T10:00:00.000Z");
  await syncNextCallLiveActivity([booking], { now });
  expect(startOrUpdateLiveActivity).toHaveBeenCalledWith(
    expect.objectContaining({ uid: booking.uid })
  );

  await dismissNextCallLiveActivity(booking.uid);
  expect(endLiveActivity).toHaveBeenCalledTimes(1);
  expect(endLiveActivity).toHaveBeenCalledWith(booking.uid);

  await syncNextCallLiveActivity([booking], { now });
  expect(startOrUpdateLiveActivity).toHaveBeenCalledTimes(1);

  await syncNextCallLiveActivity([booking, { ...booking, uid: "other" }], { now });
  expect(startOrUpdateLiveActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({ uid: "other" })
  );
});
