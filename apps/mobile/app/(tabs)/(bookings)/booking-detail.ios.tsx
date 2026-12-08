import { useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { isLiquidGlassAvailable } from "expo-glass-effect";
import { type Href, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useMemo, useRef } from "react";
import { useColorScheme } from "react-native";
import { BookingDetailScreen } from "@/components/screens/BookingDetailScreen";
import { useAuth } from "@/contexts/AuthContext";
import { useEventTypeById } from "@/hooks";
import { useBookingByUid } from "@/hooks/useBookings";
import { showErrorAlert, showInfoAlert, showSuccessAlert } from "@/utils/alerts";
import { getMeetingUrl } from "@/utils/booking";
import { type BookingActionsResult, getBookingActions } from "@/utils/booking-actions";
import { getBookingForCacheUpdate, updateBookingCaches } from "@/utils/booking-cache";
import { openInDefaultBrowser } from "@/utils/browser";
import { buildVideoCallHref, parseCalVideoLink } from "@/utils/cal-video-links";

// Empty actions result for when no booking is loaded
const EMPTY_ACTIONS: BookingActionsResult = {
  reschedule: { visible: false, enabled: false },
  rescheduleRequest: { visible: false, enabled: false },
  cancel: { visible: false, enabled: false },
  changeLocation: { visible: false, enabled: false },
  addGuests: { visible: false, enabled: false },
  viewRecordings: { visible: false, enabled: false },
  meetingSessionDetails: { visible: false, enabled: false },
  markNoShow: { visible: false, enabled: false },
};

// Type for action handlers exposed by BookingDetailScreen
type ActionHandlers = {
  openRescheduleModal: () => void;
  openEditLocationModal: () => void;
  openAddGuestsModal: () => void;
  openViewRecordingsModal: () => void;
  openMeetingSessionDetailsModal: () => void;
  openMarkNoShowModal: () => void;
  handleCancelBooking: () => void;
};

// Get month name from date string
const getMonthName = (dateString: string | undefined): string => {
  if (!dateString) return "Back";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "Back";
  return date.toLocaleDateString("en-US", { month: "long" });
};

export default function BookingDetailIOS() {
  const { uid, source } = useLocalSearchParams<{ uid: string; source?: string }>();
  const { userInfo } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const colorScheme = useColorScheme();
  const openedFromNotification = source === "notification";

  // Use React Query hook for booking data - single source of truth
  const {
    data: booking,
    isLoading,
    error,
    refetch,
    isRefetching,
    isPlaceholderData,
  } = useBookingByUid(uid);
  const eventTypeId = booking?.eventTypeId ?? booking?.eventType?.id;
  const { data: eventType } = useEventTypeById(eventTypeId);
  const enrichedBooking = useMemo(() => {
    if (!booking || !eventType) return booking;

    return {
      ...booking,
      eventType: {
        ...booking.eventType,
        id: booking.eventType?.id ?? eventType.id,
        title: booking.eventType?.title ?? eventType.title,
        slug: booking.eventType?.slug ?? eventType.slug,
        price: booking.eventType?.price ?? eventType.price,
        metadata: booking.eventType?.metadata ?? eventType.metadata,
      },
    };
  }, [booking, eventType]);

  // Ref to store action handlers from BookingDetailScreen
  const actionHandlersRef = useRef<ActionHandlers | null>(null);

  // Callback to receive action handlers from BookingDetailScreen
  const handleActionsReady = useCallback((handlers: ActionHandlers) => {
    actionHandlersRef.current = handlers;
  }, []);

  // Get the month name from booking start date for back button
  const monthName = useMemo(() => {
    const startTime = enrichedBooking?.start || enrichedBooking?.startTime;
    return getMonthName(startTime);
  }, [enrichedBooking?.start, enrichedBooking?.startTime]);
  const backTitle = openedFromNotification ? "Bookings" : monthName;

  // Get meeting URL for Join button
  const meetingUrl = useMemo(() => getMeetingUrl(enrichedBooking ?? null), [enrichedBooking]);

  // Handle join meeting
  const handleJoinMeeting = useCallback(() => {
    if (!meetingUrl) return;
    // Cal Video rooms open natively; every other provider opens in the browser.
    const calVideoLink = parseCalVideoLink(meetingUrl);
    if (calVideoLink) {
      router.push(buildVideoCallHref(calVideoLink) as Href);
      return;
    }
    openInDefaultBrowser(meetingUrl, "meeting link");
  }, [meetingUrl, router]);

  const handleBackToBookings = useCallback(() => {
    // A list's copy shown while the detail loads is not written back as the detail
    const bookingForCacheUpdate = getBookingForCacheUpdate(
      queryClient,
      uid,
      isPlaceholderData ? undefined : enrichedBooking
    );
    if (bookingForCacheUpdate) {
      updateBookingCaches(queryClient, bookingForCacheUpdate);
    }
    router.replace({
      pathname: "/(tabs)/(bookings)",
      params: { sync: Date.now().toString() },
    });
  }, [enrichedBooking, isPlaceholderData, queryClient, router, uid]);

  // Handle copy meeting link
  const handleCopyMeetingLink = useCallback(async () => {
    if (meetingUrl) {
      await Clipboard.setStringAsync(meetingUrl);
      showSuccessAlert("Copied", "Meeting link copied to clipboard");
    }
  }, [meetingUrl]);

  // Compute actions using centralized gating (same as BookingDetailScreen)
  const actions = useMemo(() => {
    if (!enrichedBooking) return EMPTY_ACTIONS;
    return getBookingActions({
      booking: enrichedBooking,
      eventType: undefined, // EventType not available in this context
      currentUserId: userInfo?.id,
      currentUserEmail: userInfo?.email,
      isOnline: true, // Assume online for now
    });
  }, [enrichedBooking, userInfo?.id, userInfo?.email]);

  // Invoke a handler by name - only accesses ref at invocation time (event handler)
  // This avoids creating closures that capture the ref during render
  const invokeHandler = useCallback((handlerName: keyof ActionHandlers, errorMessage: string) => {
    const handlers = actionHandlersRef.current;
    if (handlers?.[handlerName]) {
      (handlers[handlerName] as () => void)();
    } else {
      showErrorAlert("Error", errorMessage);
    }
  }, []);

  // Define and filter booking actions
  // Actions store handler metadata instead of closures to avoid capturing ref during render
  const bookingActionsSections = useMemo(() => {
    // Define all actions with handler metadata (not closures)
    const allEditEventActions = [
      {
        id: "reschedule",
        label: "Reschedule Booking",
        icon: "calendar" as const,
        handlerName: "openRescheduleModal" as const,
        errorMessage: "Unable to reschedule. Please try again.",
        gatingKey: "reschedule" as const,
      },
      {
        id: "edit-location",
        label: "Edit Location",
        icon: "location" as const,
        handlerName: "openEditLocationModal" as const,
        errorMessage: "Unable to edit location. Please try again.",
        gatingKey: "changeLocation" as const,
      },
      {
        id: "add-guests",
        label: "Add Guests",
        icon: "person.badge.plus" as const,
        handlerName: "openAddGuestsModal" as const,
        errorMessage: "Unable to add guests. Please try again.",
        gatingKey: "addGuests" as const,
      },
    ];

    const allAfterEventActions = [
      {
        id: "view-recordings",
        label: "View Recordings",
        icon: "video" as const,
        handlerName: "openViewRecordingsModal" as const,
        errorMessage: "Unable to view recordings. Please try again.",
        gatingKey: "viewRecordings" as const,
      },
      {
        id: "session-details",
        label: "Meeting Session Details",
        icon: "info.circle" as const,
        handlerName: "openMeetingSessionDetailsModal" as const,
        errorMessage: "Unable to view session details. Please try again.",
        gatingKey: "meetingSessionDetails" as const,
      },
      {
        id: "mark-no-show",
        label: "Mark as No-Show",
        icon: "eye.slash" as const,
        handlerName: "openMarkNoShowModal" as const,
        errorMessage: "Unable to mark no-show. Please try again.",
        gatingKey: "markNoShow" as const,
      },
    ];

    const allStandaloneActions = [
      {
        id: "report",
        label: "Report Booking",
        icon: "flag" as const,
        handlerName: null,
        errorMessage: null,
        customHandler: () => {
          showInfoAlert("Report Booking", "Report booking functionality is not yet available");
        },
        destructive: true,
        gatingKey: null,
      },
      {
        id: "cancel",
        label: "Cancel Event",
        icon: "xmark.circle" as const,
        handlerName: "handleCancelBooking" as const,
        errorMessage: "Unable to cancel. Please try again.",
        destructive: true,
        gatingKey: "cancel" as const,
      },
    ];

    // Filter actions based on gating logic
    const filterAction = (action: { gatingKey: keyof typeof actions | null }) => {
      if (action.gatingKey === null) return true;
      const gating = actions[action.gatingKey];
      return gating.visible && gating.enabled;
    };

    return {
      editEvent: allEditEventActions.filter(filterAction),
      afterEvent: allAfterEventActions.filter(filterAction),
      standalone: allStandaloneActions.filter(filterAction),
    };
  }, [actions]);

  return (
    <>
      <Stack.Screen
        options={{
          title: "Booking", // This appears in long-press navigation history
          headerBackTitle: backTitle, // This shows on the back button
          headerBackButtonDisplayMode: "default",
          headerTitle: "", // Hide the title in the header bar itself
          headerShadowVisible: false,
          headerTransparent: true,
        }}
      />

      <Stack.Header
        style={{ backgroundColor: "transparent", shadowColor: "transparent" }}
        blurEffect={isLiquidGlassAvailable() ? undefined : "light"}
      />
      {openedFromNotification ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button
            accessibilityLabel="Back to bookings"
            onPress={handleBackToBookings}
            tintColor={colorScheme === "dark" ? "#FFF" : "#000"}
          >
            <Stack.Toolbar.Icon sf="chevron.backward" />
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : (
        <Stack.Screen.BackButton displayMode="default">{backTitle}</Stack.Screen.BackButton>
      )}

      <Stack.Toolbar placement="right">
        {/* Actions Menu */}
        <Stack.Toolbar.Menu>
          <Stack.Toolbar.Icon sf="ellipsis" />

          {/* Copy Meeting Link - only show if there's a meeting URL */}
          {meetingUrl && (
            <Stack.Toolbar.MenuAction icon="doc.on.doc" onPress={handleCopyMeetingLink}>
              Copy Meeting Link
            </Stack.Toolbar.MenuAction>
          )}

          {/* Edit Event Section */}
          <Stack.Toolbar.Menu inline title="Edit Event">
            {bookingActionsSections.editEvent.map((action) => (
              <Stack.Toolbar.MenuAction
                key={action.id}
                icon={action.icon}
                onPress={() => invokeHandler(action.handlerName, action.errorMessage)}
              >
                {action.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>

          {/* After Event Section */}
          <Stack.Toolbar.Menu inline title="After Event">
            {bookingActionsSections.afterEvent.map((action) => (
              <Stack.Toolbar.MenuAction
                key={action.id}
                icon={action.icon}
                onPress={() => invokeHandler(action.handlerName, action.errorMessage)}
              >
                {action.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>

          {/* Danger Zone Submenu */}
          <Stack.Toolbar.Menu inline title="Danger Zone">
            {bookingActionsSections.standalone.map((action) => (
              <Stack.Toolbar.MenuAction
                key={action.id}
                icon={action.icon}
                onPress={() => {
                  if (action.customHandler) {
                    action.customHandler();
                  } else if (action.handlerName && action.errorMessage) {
                    invokeHandler(action.handlerName, action.errorMessage);
                  }
                }}
                destructive
              >
                {action.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar.Menu>

        {meetingUrl && (
          <Stack.Toolbar.Button
            onPress={handleJoinMeeting}
            variant="prominent"
            tintColor={colorScheme === "dark" ? "#FFF" : "#000"}
          >
            Join
          </Stack.Toolbar.Button>
        )}
      </Stack.Toolbar>

      <BookingDetailScreen
        booking={enrichedBooking}
        isLoading={isLoading}
        error={error ?? null}
        refetch={refetch}
        // Not the pull-to-refresh spinner while the first load runs behind a list's copy
        isRefetching={isRefetching && !isPlaceholderData}
        onActionsReady={handleActionsReady}
      />
    </>
  );
}
