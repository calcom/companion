import { afterEach, beforeEach, describe, expect, jest, test } from "@jest/globals";

// Render the real route files with RN primitives as host strings; only the
// navigation, network, icon and modal boundaries are mocked.
// Under jest-expo's node preset the route files resolve RN primitives to
// react-native-web exports: replace them with host strings (CallScreen.test.js).
const mockSpinnerRenders = [];
jest.mock("react-native-web/dist/exports/ActivityIndicator", () => ({
  __esModule: true,
  default: () => {
    mockSpinnerRenders.push(1);
    return null;
  },
}));
jest.mock("react-native-web/dist/exports/View", () => ({ __esModule: true, default: "View" }));
jest.mock("react-native-web/dist/exports/Text", () => ({ __esModule: true, default: "Text" }));
jest.mock("react-native-web/dist/exports/TextInput", () => ({
  __esModule: true,
  default: "TextInput",
}));
jest.mock("react-native-web/dist/exports/ScrollView", () => ({
  __esModule: true,
  default: "ScrollView",
}));
jest.mock("react-native-web/dist/exports/FlatList", () => ({
  __esModule: true,
  default: "FlatList",
}));
jest.mock("react-native-web/dist/exports/KeyboardAvoidingView", () => ({
  __esModule: true,
  default: "KeyboardAvoidingView",
}));
jest.mock("react-native-web/dist/exports/TouchableOpacity", () => ({
  __esModule: true,
  default: "TouchableOpacity",
}));
jest.mock("react-native-web/dist/exports/Pressable", () => ({
  __esModule: true,
  default: "Pressable",
}));
jest.mock("react-native-web/dist/exports/Switch", () => ({ __esModule: true, default: "Switch" }));
jest.mock("react-native-web/dist/exports/Platform", () => ({
  __esModule: true,
  default: { OS: "android", select: (o) => o.android ?? o.native ?? o.default },
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("@/components/AppPressable", () => ({ AppPressable: "View" }));
jest.mock("@/components/HeaderButtonWrapper", () => ({
  HeaderButtonWrapper: ({ children }) => children,
}));
jest.mock("@/components/FullScreenModal", () => ({ FullScreenModal: () => null }));

let mockParams = {};
const mockHeader = { options: null };

/** Press the header checkmark: headerRight() is <HeaderButtonWrapper><AppPressable onPress /></HeaderButtonWrapper>. */
/** Host TextInput nodes in the rendered tree (RNTL text queries need native RN). */
function findInputs(screen) {
  const found = [];
  const walk = (node) => {
    if (!node || typeof node === "string") return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (node.type === "TextInput") found.push(node);
    (node.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return found;
}

function pressSave() {
  return mockHeader.options.headerRight().props.children.props.onPress();
}
const mockRouter = { back: jest.fn(), push: jest.fn() };
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
  // Keep the latest header options so a test can press the save button.
  Stack: {
    Screen: ({ options }) => {
      mockHeader.options = options;
      return null;
    },
  },
}));

const mockGetScheduleById = jest.fn();
const mockUpdateSchedule = jest.fn();
jest.mock("@/services/calcom", () => ({
  CalComAPIService: {
    getScheduleById: (...a) => mockGetScheduleById(...a),
    updateSchedule: (...a) => mockUpdateSchedule(...a),
  },
}));
jest.mock("@/utils/alerts", () => ({
  showErrorAlert: jest.fn(),
  showSilentSuccessAlert: jest.fn(),
}));

const { act, render } = require("@testing-library/react-native");
const { showErrorAlert } = require("@/utils/alerts");
const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");
const { queryKeys } = require("@/config/cache.config");

const SCHEDULE = {
  id: 7,
  name: "Working hours",
  timeZone: "UTC",
  isDefault: true,
  availability: [{ days: ["Monday"], startTime: "09:00", endTime: "17:00" }],
  overrides: [{ date: "2026-12-24", startTime: "10:00", endTime: "12:00" }],
};

function createClient() {
  // Same defaults as the app: no refetch on mount, schedules never stale.
  return new QueryClient({
    defaultOptions: {
      queries: { refetchOnMount: false, retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
}

async function renderRoute(Route, client) {
  return render(
    <QueryClientProvider client={client}>
      <Route />
    </QueryClientProvider>
  );
}

/** Puts a 10 minute old copy of the schedule in the cache; returns its timestamp. */
function setOldSchedule() {
  const updatedAt = Date.now() - 10 * 60 * 1000;
  client.setQueryData(queryKeys.schedules.detail(7), SCHEDULE, { updatedAt });
  return updatedAt;
}

let client;
beforeEach(() => {
  mockSpinnerRenders.length = 0;
  mockGetScheduleById.mockImplementation(() => new Promise(() => {}));
  client = createClient();
  client.setQueryData(queryKeys.schedules.detail(7), SCHEDULE);
});
afterEach(() => client.clear());

const ROUTES = [
  ["edit-availability-day", { id: "7", day: "1" }],
  ["edit-availability-name", { id: "7" }],
  ["edit-availability-override", { id: "7" }],
];

describe.each(ROUTES)("%s with the schedule in the cache", (file, params) => {
  test("opens without an API call or a spinner", async () => {
    mockParams = params;
    const Route = require(`@/app/${file}`).default;
    await renderRoute(Route, client);
    // Record the numbers for the bench report.
    console.log(
      `[bench] ${file}: getScheduleById=${mockGetScheduleById.mock.calls.length} spinnerRenders=${mockSpinnerRenders.length}`
    );
    expect(mockGetScheduleById).toHaveBeenCalledTimes(0);
    expect(mockSpinnerRenders).toHaveLength(0);
  });
});

describe.each([
  ["edit-availability-day", { id: "7", day: "1" }],
  ["edit-availability-override", { id: "7" }],
])("%s with an old schedule in the cache", (file, params) => {
  // A save sends the whole availability or overrides array: an old copy (restored from
  // storage after an edit on the web) must not be the base of that save.
  test("loads the schedule again before it shows the form", async () => {
    mockParams = params;
    setOldSchedule();
    const fromServer = { ...SCHEDULE, name: "Changed on the web" };
    mockGetScheduleById.mockResolvedValue(fromServer);
    const Route = require(`@/app/${file}`).default;
    await renderRoute(Route, client);
    expect(mockGetScheduleById).toHaveBeenCalledTimes(1);
    expect(mockSpinnerRenders.length).toBeGreaterThan(0);
    const spinnersWhileLoading = mockSpinnerRenders.length;
    await act(async () => {});
    expect(mockSpinnerRenders).toHaveLength(spinnersWhileLoading);
    expect(client.getQueryData(queryKeys.schedules.detail(7))).toEqual(fromServer);
  });

  test("closes only this sheet when that request fails", async () => {
    mockParams = params;
    setOldSchedule();
    mockGetScheduleById.mockRejectedValue(new Error("offline"));
    const Route = require(`@/app/${file}`).default;
    await renderRoute(Route, client);
    await act(async () => {});
    expect(showErrorAlert).toHaveBeenCalledWith("Error", "Failed to load schedule details");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    // The schedule screen behind the sheet reads the same query: it must not see an error
    expect(client.getQueryState(queryKeys.schedules.detail(7)).status).toBe("success");
  });
});

describe("useUpdateSchedule: a failed save", () => {
  test("keeps the age of the schedule it rolls back to", async () => {
    const { renderHook } = require("@testing-library/react-native");
    const { useUpdateSchedule } = require("@/hooks/useSchedules");
    const oldUpdatedAt = setOldSchedule();
    mockUpdateSchedule.mockRejectedValue(new Error("500"));
    const wrapper = ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = await renderHook(() => useUpdateSchedule(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: 7, updates: { name: "New" } }).catch(() => {});
    });
    const state = client.getQueryState(queryKeys.schedules.detail(7));
    expect(state.data).toEqual(SCHEDULE);
    expect(state.dataUpdatedAt).toBe(oldUpdatedAt);
  });
});

describe("edit-availability-name: a failed save", () => {
  test("keeps the unsaved name in the field after the rollback", async () => {
    mockParams = { id: "7" };
    let rejectSave;
    mockUpdateSchedule.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectSave = reject;
        })
    );
    mockGetScheduleById.mockResolvedValue(SCHEDULE);
    const Route = require("@/app/edit-availability-name").default;
    const screen = await renderRoute(Route, client);
    await act(async () => {});

    expect(findInputs(screen)[0].props.value).toBe("Working hours");
    await act(async () => {
      findInputs(screen)[0].props.onChangeText("Edited name");
    });
    await act(async () => {
      pressSave();
    });
    await act(async () => {
      rejectSave(new Error("500"));
    });

    expect(mockUpdateSchedule).toHaveBeenCalledTimes(1);
    expect(findInputs(screen)[0].props.value).toBe("Edited name");
  });
});

describe("edit-availability-override list: a save from the pushed edit screen", () => {
  test("reaches the list screen, so a later add keeps the edit", async () => {
    mockParams = { id: "7" };
    mockGetScheduleById.mockResolvedValue(SCHEDULE);
    mockUpdateSchedule.mockImplementation((_id, updates) =>
      Promise.resolve({ ...SCHEDULE, ...updates })
    );
    const Route = require("@/app/edit-availability-override").default;
    const screen = await renderRoute(Route, client);
    await act(async () => {});

    // The pushed edit screen saves override 0 through useUpdateSchedule: the
    // server answer lands in the detail cache.
    const edited = {
      ...SCHEDULE,
      overrides: [{ date: "2026-12-24", startTime: "13:00", endTime: "15:00" }],
    };
    await act(async () => {
      client.setQueryData(queryKeys.schedules.detail(7), edited);
    });

    // Add a new override on the list screen (date + default times, then save).
    const dateInput = findInputs(screen).find((n) => n.props.placeholder === "2024-12-25");
    await act(async () => {
      dateInput.props.onChangeText("2026-12-31");
    });
    await act(async () => {
      pressSave();
    });

    expect(mockUpdateSchedule).toHaveBeenCalledTimes(1);
    const sent = mockUpdateSchedule.mock.calls[0][1].overrides;
    expect(sent[0]).toEqual({ date: "2026-12-24", startTime: "13:00", endTime: "15:00" });
    expect(sent).toHaveLength(2);
  });
});
