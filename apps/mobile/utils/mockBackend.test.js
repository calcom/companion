import { authStorageKey, backendStorageKey, rejectLegacyMockToken, resolveMockOrigin } from "./mockBackend";

describe("mock backend credential isolation", () => {
  it("requires matching native development origins", () => {
    const local = "http://127.0.0.1:4010";
    expect(resolveMockOrigin(true, "ios", local + "/", local)).toBe(local);
    expect(resolveMockOrigin(true, "android", local, undefined)).toBeNull();
    expect(resolveMockOrigin(true, "android", local, "http://localhost:4010")).toBeNull();
    expect(resolveMockOrigin(false, "android", local, local)).toBeNull();
    expect(resolveMockOrigin(true, "web", local, local)).toBeNull();
    expect(resolveMockOrigin(true, "ios", local + "/path", local + "/path")).toBeNull();
  });

  it("keeps all auth markers and cache keys separate from production and other mock origins", () => {
    const a = "http://127.0.0.1:4010";
    const b = "http://127.0.0.1:4011";
    const data = new Map();
    for (const key of ["cal_access_token", "cal_refresh_token", "cal_oauth_tokens", "cal_auth_type", "cal_auth_user_id"]) {
      data.set(authStorageKey(key, null), "production");
      data.set(authStorageKey(key, a), "mock A");
      expect(data.get(authStorageKey(key, b))).toBeUndefined();
      expect(data.get(authStorageKey(key, null))).toBe("production");
      expect(data.get(authStorageKey(key, a))).toBe("mock A");
      expect(authStorageKey(key, a)).toMatch(/^[a-zA-Z0-9_.-]+$/);
    }
    expect(backendStorageKey("query-cache", a)).not.toBe(backendStorageKey("query-cache", b));
    expect(backendStorageKey("query-cache", null)).toBe("query-cache");
  });

  it("rejects unscoped legacy fixture credentials but preserves production credentials", () => {
    const mock = JSON.stringify({ accessToken: "mock_at_123", refreshToken: "mock_rt_456" });
    const real = JSON.stringify({ accessToken: "real", refreshToken: "refresh" });
    expect(rejectLegacyMockToken("cal_oauth_tokens", mock)).toBeNull();
    expect(rejectLegacyMockToken("cal_oauth_tokens", real)).toBe(real);
    expect(rejectLegacyMockToken("cal_refresh_token", "mock_rt_456")).toBeNull();
  });
});
