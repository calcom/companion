import { osName } from "expo-device";
import { isLiquidGlassAvailable } from "expo-glass-effect";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, useColorScheme, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { EditAvailabilityNameScreenHandle } from "@/components/screens/EditAvailabilityNameScreen.ios";
import EditAvailabilityNameScreenComponent from "@/components/screens/EditAvailabilityNameScreen.ios";
import { getColors } from "@/constants/colors";
import { useScheduleById } from "@/hooks/useSchedules";
import { showErrorAlert } from "@/utils/alerts";

function getPresentationStyle(): "formSheet" | "modal" {
  if (isLiquidGlassAvailable() && osName !== "iPadOS") {
    return "formSheet";
  }
  return "modal";
}

export default function EditAvailabilityNameIOS() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";
  const theme = getColors(isDark);
  // Read from the query cache: the schedule screen has already loaded it.
  const { data: schedule, isLoading, isError } = useScheduleById(id ? Number(id) : undefined);
  const [isSaving, setIsSaving] = useState(false);

  const screenRef = useRef<EditAvailabilityNameScreenHandle>(null);

  useEffect(() => {
    if (!id) {
      showErrorAlert("Error", "Schedule ID is missing");
      router.back();
    } else if (isError) {
      showErrorAlert("Error", "Failed to load schedule details");
      router.back();
    }
  }, [id, isError, router]);

  const handleSave = useCallback(() => {
    screenRef.current?.submit();
  }, []);

  const handleSuccess = useCallback(() => {
    router.back();
  }, [router]);

  const presentationStyle = getPresentationStyle();
  const useGlassEffect = isLiquidGlassAvailable();

  // Clear, not barely tinted: a full-height sheet with a 1%-opaque background loses its content
  // when dragged up or lifted by the keyboard.
  const glassBackground = "transparent";

  return (
    <>
      <Stack.Screen
        options={{
          title: "Edit Name & Timezone",
          presentation: presentationStyle,
          sheetGrabberVisible: true,
          sheetAllowedDetents: [0.7, 1],
          sheetInitialDetentIndex: 0,
          contentStyle: {
            backgroundColor: useGlassEffect ? glassBackground : theme.backgroundSecondary,
          },
        }}
      />

      <Stack.Header />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          onPress={() => router.back()}
          tintColor={theme.backgroundEmphasis}
          variant="prominent"
        >
          <Stack.Toolbar.Icon sf="xmark" />
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <Stack.Title>Edit Name & Timezone</Stack.Title>

      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          onPress={handleSave}
          disabled={isSaving}
          variant="prominent"
          tintColor={theme.text}
        >
          <Stack.Toolbar.Icon sf="checkmark" />
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <View
        style={{
          flex: 1,
          paddingTop: 56,
          paddingBottom: insets.bottom,
        }}
      >
        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color="#007AFF" />
          </View>
        ) : (
          <EditAvailabilityNameScreenComponent
            ref={screenRef}
            schedule={schedule ?? null}
            onSuccess={handleSuccess}
            onSavingChange={setIsSaving}
            transparentBackground={useGlassEffect}
          />
        )}
      </View>
    </>
  );
}
