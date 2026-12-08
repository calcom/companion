import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { render } from "@testing-library/react-native";
import React from "react";
import { AvailabilitySlots } from "./AvailabilityListItemParts";

// React Native 0.86 can't load under Node, so this stands in for the parts these tests reach.
jest.mock("react-native", () => ({
  StyleSheet: {
    create: (styles) => styles,
    flatten: (style) =>
      Array.isArray(style) ? Object.assign({}, ...style.flat(Infinity)) : (style ?? {}),
  },
  Text: "Text",
  TouchableOpacity: "TouchableOpacity",
  View: "View",
  useColorScheme: () => "light",
}));
jest.mock("react-native-web/dist/exports/View", () => ({ __esModule: true, default: "View" }));
jest.mock("react-native-web/dist/exports/Text", () => ({ __esModule: true, default: "Text" }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));

let mockHour12 = true;
jest.mock("@/hooks/useUserProfile", () => ({ useHour12: () => mockHour12 }));

const availability = [{ days: ["Monday", "Tuesday"], startTime: "09:00", endTime: "17:30" }];

describe("AvailabilitySlots", () => {
  beforeEach(() => {
    mockHour12 = true;
  });

  test("shows the hours on the 12-hour clock by default", async () => {
    const screen = await render(
      React.createElement(AvailabilitySlots, { availability, scheduleId: 1 })
    );
    expect(screen.getByText("Monday, Tuesday 9:00 AM - 5:30 PM")).toBeTruthy();
  });

  test("shows the hours on the 24-hour clock when the user's time format is 24h", async () => {
    mockHour12 = false;
    const screen = await render(
      React.createElement(AvailabilitySlots, { availability, scheduleId: 1 })
    );
    expect(screen.getByText("Monday, Tuesday 09:00 - 17:30")).toBeTruthy();
  });
});
