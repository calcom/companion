import { describe, expect, jest, test } from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { queryKeys } from "@/config/cache.config";

// The API client is the test boundary: each test decides when the detail request answers.
const mockGetBookingByUid = jest.fn();
jest.mock("@/services/calcom", () => ({
  CalComAPIService: {
    getBookingByUid: (...args) => mockGetBookingByUid(...args),
  },
}));
jest.mock("@/hooks/useAppStoreRating", () => ({
  RatingTrigger: {},
  requestRating: jest.fn(),
}));

const { act, renderHook, waitFor } = require("@testing-library/react-native");
const { useBookingByUid } = require("./useBookings");

const UID = "booking-1";

function createBooking(overrides = {}) {
  return {
    id: 1,
    uid: UID,
    title: "Intro",
    startTime: "2026-12-03T10:00:00.000Z",
    endTime: "2026-12-03T10:30:00.000Z",
    status: "accepted",
    eventType: { id: 3, slug: "intro" },
    attendees: [{ email: "a@example.com", name: "A", timeZone: "UTC" }],
    ...overrides,
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Each cached query: [queryKey, bookings, updatedAt (default: now)]. */
async function renderDetail(cached) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const [queryKey, bookings, updatedAt] of cached) {
    queryClient.setQueryData(queryKey, bookings, { updatedAt });
  }
  const detail = deferred();
  mockGetBookingByUid.mockReturnValue(detail.promise);
  const wrapper = ({ children }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  const view = await renderHook(() => useBookingByUid(UID), { wrapper });
  return { ...view, detail };
}

const upcoming = queryKeys.bookings.list({ status: ["upcoming"] });
const past = queryKeys.bookings.list({ status: ["past"] });
const range = ["bookings", "between", { afterStart: "2026-12-01", beforeEnd: "2026-12-31" }];

async function expectLoadsAsBefore(cached) {
  const { result, detail } = await renderDetail(cached);
  expect(result.current.isLoading).toBe(true);
  expect(result.current.data).toBeUndefined();
  expect(mockGetBookingByUid).toHaveBeenCalledTimes(1);
  await act(async () => {
    detail.resolve(createBooking());
  });
  await waitFor(() => expect(result.current.data?.uid).toBe(UID));
}

describe("useBookingByUid", () => {
  test("shows the booking from a loaded list at once, then the detail response", async () => {
    const listed = createBooking();
    const { result, detail } = await renderDetail([
      [past, []],
      [upcoming, [listed]],
    ]);

    expect(result.current.isLoading).toBe(false);
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data).toBe(listed);
    expect(mockGetBookingByUid).toHaveBeenCalledTimes(1);
    expect(mockGetBookingByUid).toHaveBeenCalledWith(UID);

    const fresh = createBooking({ title: "Intro (fresh)" });
    await act(async () => {
      detail.resolve(fresh);
    });
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data).toEqual(fresh);
  });

  test("shows the booking from a loaded calendar range", async () => {
    const listed = createBooking();
    const { result } = await renderDetail([[range, [listed]]]);
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data).toBe(listed);
  });

  test("takes the most recently loaded copy when two lists hold the booking", async () => {
    const older = createBooking({ status: "unconfirmed" });
    const newer = createBooking({ status: "accepted" });
    const { result } = await renderDetail([
      [upcoming, [newer], Date.now() - 1000],
      [queryKeys.bookings.list({ status: ["unconfirmed"] }), [older], Date.now() - 60_000],
    ]);
    expect(result.current.data).toBe(newer);
  });

  test("loads as before when the only list is older than the stale time", async () => {
    await expectLoadsAsBefore([[upcoming, [createBooking()], Date.now() - 6 * 60 * 1000]]);
  });

  test("loads as before when the list was invalidated by a change", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(upcoming, [createBooking()]);
    await queryClient.invalidateQueries({ queryKey: upcoming, refetchType: "none" });
    mockGetBookingByUid.mockReturnValue(new Promise(() => {}));
    const wrapper = ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = await renderHook(() => useBookingByUid(UID), { wrapper });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeUndefined();
  });

  test("shows the error, not the list's copy, when the detail request fails", async () => {
    const { result, detail } = await renderDetail([[upcoming, [createBooking()]]]);
    expect(result.current.isPlaceholderData).toBe(true);
    mockGetBookingByUid.mockReset();
    await act(async () => {
      detail.reject(new Error("Booking not found"));
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPlaceholderData).toBe(false);
  });

  test("loads as before for a seated booking: the detail can hide other seats' attendees", async () => {
    const seated = createBooking({
      attendees: [{ email: "a@example.com", name: "A", timeZone: "UTC", seatUid: "seat-1" }],
    });
    await expectLoadsAsBefore([[upcoming, [seated]]]);
  });

  test("loads as before when no list holds the booking", async () => {
    await expectLoadsAsBefore([[past, []]]);
  });
});
