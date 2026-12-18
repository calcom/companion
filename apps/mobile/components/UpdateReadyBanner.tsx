import { Ionicons } from "@expo/vector-icons";
import * as Updates from "expo-updates";
import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOtaUpdate } from "@/hooks/useOtaUpdate";

/**
 * Offers a restart once an over-the-air update has downloaded. Without it, the update applies the
 * next time the app is fully closed and reopened. `canRestart` is false wherever a restart would
 * lose something (a call, a check-in, a form); the banner waits until the user is back on a list.
 */
export function UpdateReadyBanner({ canRestart }: { canRestart: boolean }) {
  const { isUpdateReady } = useOtaUpdate();
  const insets = useSafeAreaInsets();
  const [dismissed, setDismissed] = useState(false);
  const [restarting, setRestarting] = useState(false);

  if (Platform.OS === "web" || !isUpdateReady || !canRestart || dismissed) return null;

  const restart = async () => {
    setRestarting(true);
    try {
      await Updates.reloadAsync();
    } catch {
      // The update still applies on the next cold start.
      setRestarting(false);
      setDismissed(true);
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", top: insets.top + 8, left: 12, right: 12 }}
    >
      <View
        accessibilityRole="alert"
        className="flex-row items-center rounded-2xl bg-gray-900 py-2 pl-4 pr-2 dark:bg-gray-100"
        style={{
          shadowColor: "#000000",
          shadowOpacity: 0.15,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 6,
        }}
      >
        <View className="flex-1 pr-2">
          <Text className="text-[15px] font-semibold text-white dark:text-gray-900">
            Update ready
          </Text>
          <Text className="text-[13px] text-gray-300 dark:text-gray-600">
            Restart to get the latest fixes.
          </Text>
        </View>
        <Pressable
          onPress={restart}
          disabled={restarting}
          accessibilityRole="button"
          accessibilityLabel="Restart to update"
          className="h-11 justify-center rounded-full bg-white px-4 active:opacity-80 dark:bg-gray-900"
        >
          <Text className="text-[15px] font-semibold text-gray-900 dark:text-white">
            {restarting ? "Restarting…" : "Restart"}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setDismissed(true)}
          accessibilityRole="button"
          accessibilityLabel="Not now"
          hitSlop={8}
          className="ml-1 h-11 w-11 items-center justify-center"
        >
          <Ionicons name="close" size={20} color="#9CA3AF" />
        </Pressable>
      </View>
    </View>
  );
}
