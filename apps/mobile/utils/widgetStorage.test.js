import { describe, expect, test } from "@jest/globals";
import { transformBookingsToWidgetData } from "./widgetStorage.shared";

describe("transformBookingsToWidgetData", () => {
  test.each(["end", "endTime"])("preserves the absolute end from %s for widget expiry", (key) => {
    const end = "2026-12-11T10:30:00.000-05:00";
    const { bookings } = transformBookingsToWidgetData([
      {
        id: 1,
        uid: "booking-1",
        title: "Standup",
        start: "2026-12-11T10:00:00.000-05:00",
        [key]: end,
      },
    ]);

    expect(bookings[0].endTimeISO).toBe(end);
  });
});
