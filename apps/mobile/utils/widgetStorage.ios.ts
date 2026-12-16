import { ExtensionStorage } from "@bacons/apple-targets";
import {
  APP_GROUP_IDENTIFIER,
  type BookingInput,
  transformBookingsToWidgetData,
  WIDGET_BOOKINGS_KEY,
  type WidgetData,
} from "./widgetStorage.shared";

const iosStorage = new ExtensionStorage(APP_GROUP_IDENTIFIER);

function updateIOSWidget(widgetData: WidgetData): void {
  iosStorage.set(WIDGET_BOOKINGS_KEY, JSON.stringify(widgetData));
  ExtensionStorage.reloadWidget("UpcomingBookingsWidget");
}

export function writeIOSWidgetBookings(bookings: BookingInput[]): void {
  updateIOSWidget(transformBookingsToWidgetData(bookings));
}

export async function updateWidgetBookings(bookings: BookingInput[]): Promise<void> {
  try {
    writeIOSWidgetBookings(bookings);
  } catch (error) {
    console.warn("Failed to update widget bookings:", error);
  }
}

export async function clearWidgetBookings(): Promise<void> {
  try {
    const emptyData: WidgetData = {
      bookings: [],
      lastUpdated: new Date().toISOString(),
    };
    updateIOSWidget(emptyData);
  } catch (error) {
    console.warn("Failed to clear widget bookings:", error);
  }
}

// Re-export shared utilities
export * from "./widgetStorage.shared";
