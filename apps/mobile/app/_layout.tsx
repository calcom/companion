import "../lib/webRuntimeGuards";
import "../global.css";

import { PortalHost } from "@rn-primitives/portal";
import { isLiquidGlassAvailable } from "expo-glass-effect";
import { Stack, useSegments } from "expo-router";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { useMemo, useState } from "react";
import { Platform, StatusBar, useColorScheme, View } from "react-native";
import { CalComLogo } from "@/components/CalComLogo";
import LoginScreenComponent from "@/components/LoginScreen";
import { NetworkStatusBanner } from "@/components/NetworkStatusBanner";
import { PushNotificationProvider } from "@/components/PushNotificationProvider";
import { UpdateReadyBanner } from "@/components/UpdateReadyBanner";
import { GlobalActionSheet } from "@/components/ui/GlobalActionSheet";
import { GlobalConfirmDialog } from "@/components/ui/GlobalConfirmDialog";
import { GlobalToast } from "@/components/ui/GlobalToast";
import { CalVideoEntry } from "@/components/video-call/CalVideoEntry";
import { WidgetSyncProvider } from "@/components/WidgetSyncProvider";
import { getColors, colors as semanticColors } from "@/constants/colors";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { QueryProvider } from "@/contexts/QueryContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { useIncomingLink } from "@/hooks/useIncomingLink";
import { useWebFallbackForAppLinks } from "@/hooks/useWebFallbackForAppLinks";
import { parseCalVideoLink } from "@/utils/cal-video-links";
import { canOfferRestart } from "@/utils/ota-updates";

function RootLayoutContent() {
  const { isAuthenticated, loading, getFreshAccessToken } = useAuth();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";
  const colors = getColors(isDark);
  // A Cal Video link opened while signed out joins as a guest: a meeting must not need an account.
  const incoming = useIncomingLink();
  useWebFallbackForAppLinks(incoming);
  const [dismissedSeq, setDismissedSeq] = useState<number | null>(null);
  // A new link object each render restarts the booking-link lookup, which loops on Android.
  const incomingUrl = incoming?.url;
  const parsedLink = useMemo(
    () => (incomingUrl ? parseCalVideoLink(incomingUrl) : null),
    [incomingUrl]
  );
  const guestLink =
    !isAuthenticated && incoming && incoming.seq !== dismissedSeq ? parsedLink : null;
  const segments = useSegments();

  // Show Cal.com logo while checking auth state to prevent login flash
  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <StatusBar
          barStyle={isDark ? "light-content" : "dark-content"}
          backgroundColor={colors.background}
        />
        <CalComLogo
          width={120}
          height={26}
          color={isDark ? semanticColors.dark.text : semanticColors.light.text}
        />
      </View>
    );
  }

  const content = isAuthenticated ? (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      {/* A Cal Video call: edge to edge, no header, no swipe-to-dismiss mid-call. A plain push, as
          a fullScreenModal stays on screen on iOS after closing, swallowing every tap. */}
      <Stack.Screen
        name="video-call"
        options={{
          headerShown: false,
          gestureEnabled: false,
          animation: "fade",
          contentStyle: { backgroundColor: "#000000" },
        }}
      />
      {/* A sheet over the tab bar, like the app's other modals. As a fullScreenModal, iOS kept
          it on screen after Done, swallowing every tap. */}
      <Stack.Screen
        name="event-check-in-scanner"
        options={{ presentation: "modal", headerShown: false }}
      />
      <Stack.Screen
        name="profile-sheet"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: Platform.OS === "ios" ? "You" : "Profile",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          // iOS-specific sheet options (ignored on Android)
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.6, 0.9] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable() ? "transparent" : colors.background,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.background,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="meeting-session-details"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Session Details",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          // iOS-specific sheet options (ignored on Android)
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.7, 0.9] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="edit-location"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Edit Location",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.5, 0.7] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="create-cal-event"
        options={{
          headerShown: false,
          presentation: Platform.OS === "ios" ? "modal" : "containedModal",
        }}
      />
      <Stack.Screen name="edit-cal-event" options={{ headerShown: false }} />
      <Stack.Screen
        name="cal-event-invite-guests"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Invite guests",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.7, 1] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="cal-event-message-guests"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Message guests",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [1] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="cal-event-sent-messages"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Sent messages",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.7, 1] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="mark-no-show"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Mark No-Show",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.4, 0.6] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="view-recordings"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Recordings",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.7, 0.9] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="add-guests"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Add Guests",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.6, 0.8] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="reschedule"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Reschedule",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.8, 0.95] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="edit-availability-name"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Edit Name & Timezone",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.5, 0.7] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="edit-availability-hours"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Working Hours",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.7, 1] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="edit-availability-day"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Edit Day",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.6, 0.9] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
      <Stack.Screen
        name="edit-availability-override"
        options={{
          headerShown: true,
          headerTransparent: Platform.OS === "ios",
          headerLargeTitle: false,
          title: "Date Override",
          presentation:
            Platform.OS === "ios"
              ? isLiquidGlassAvailable()
                ? "formSheet"
                : "modal"
              : "containedModal",
          sheetGrabberVisible: Platform.OS === "ios",
          sheetAllowedDetents: Platform.OS === "ios" ? [0.7, 0.9] : undefined,
          sheetInitialDetentIndex: Platform.OS === "ios" ? 0 : undefined,
          contentStyle: {
            backgroundColor:
              Platform.OS === "ios" && isLiquidGlassAvailable()
                ? "transparent"
                : colors.backgroundSecondary,
          },
          headerStyle: {
            backgroundColor: Platform.OS === "ios" ? "transparent" : colors.backgroundSecondary,
          },
          headerBlurEffect:
            Platform.OS === "ios" && isLiquidGlassAvailable()
              ? undefined
              : isDark
                ? "dark"
                : "light",
        }}
      />
    </Stack>
  ) : guestLink ? (
    <CalVideoEntry
      link={guestLink}
      viewerName={null}
      viewerAvatarUrl={null}
      accessToken={null}
      getAccessToken={getFreshAccessToken}
      onClose={() => setDismissedSeq(incoming?.seq ?? null)}
    />
  ) : (
    <LoginScreenComponent />
  );

  const containerClass =
    Platform.OS === "web"
      ? "w-[400px] flex-1 flex-col self-end border-l border-gray-200 dark:border-gray-700 bg-white dark:bg-black"
      : "bg-white dark:bg-black";

  const containerStyle =
    Platform.OS === "web"
      ? {
          width: 400,
          flex: 1,
          display: "flex" as const,
          flexDirection: "column" as const,
        }
      : { flex: 1 };

  return (
    <ThemeProvider value={isDark ? DarkTheme : DefaultTheme}>
      <View
        style={[containerStyle, Platform.OS === "web" && { pointerEvents: "auto" as const }]}
        className={containerClass}
      >
        <StatusBar
          barStyle={isDark ? "light-content" : "dark-content"}
          backgroundColor={colors.background}
        />
        {content}
        {Platform.OS !== "web" && (
          <UpdateReadyBanner
            canRestart={canOfferRestart({
              segments,
              isAuthenticated,
              isGuestCall: guestLink !== null,
            })}
          />
        )}
        <NetworkStatusBanner />
        <PortalHost />
      </View>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <QueryProvider>
      <AuthProvider>
        <ToastProvider>
          <PushNotificationProvider>
            <WidgetSyncProvider>
              <RootLayoutContent />
            </WidgetSyncProvider>
          </PushNotificationProvider>
          <GlobalToast />
          <GlobalConfirmDialog />
          <GlobalActionSheet />
        </ToastProvider>
      </AuthProvider>
    </QueryProvider>
  );
}
